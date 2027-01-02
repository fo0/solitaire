import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium, expect, test, type Page } from '@playwright/test';
import { createEmptyDailyProgress, formatLocalDateKey } from '../../src/game/daily';
import { LEVELS } from '../../src/game/levels';
import { createGame } from '../../src/game/rules';
import { createEmptyExtendedStats } from '../../src/game/stats';
import type { GameState } from '../../src/game/types';
import { CURRENT_SCHEMA, SAVE_KEY, type SaveProfile } from '../../src/storage/save';

const SOLUTION_L1_SEED_69 =
  'T3T2:1 T5T3:1 T4T0:1 T2T0:2 T1T2:1 D D D D D D D D D D D WF T5F T5T0:1 T3T0:2 T3T1:1 T5T2:1 D D D D D D D D D D D WF WF D WF D WF WF R D D D D D WF D W6 D D D W3 D D W3 D D D W3 T6T3:2 T6F T6F T6F T6F T6F T4F T2T4:3 T4T3:4 D D D WF T2F D R D D D D D D D D WF W2 T4T2:1 T4F T3F T0F T3F T0F T3F T0F WF T3F D D D D R D D WF T3F D WF D WF T3F T5T3:1 T5F T0F D D D D WF T0F T0F T3F T3F D WF T0F R D D WF T1F T3F WF T1F T2F T3F T2F D D WF T3F T6F WF'.split(
    ' ',
  );

const MIME_TYPES = new Map<string, string>([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'],
  ['.mjs', 'application/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.ico', 'image/x-icon'],
  ['.json', 'application/json; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
]);

function makeSaveProfile(
  game: GameState,
  settings: SaveProfile['settings'] = { tutorialSeen: true, tapToMove: false },
  overrides: Partial<SaveProfile> = {},
): SaveProfile {
  const playedSeeds: Record<string, number[]> = {};
  const stats: Record<string, { played: number; won: number; bestTimeMs: number | null }> = {};
  for (const lvl of LEVELS) {
    playedSeeds[String(lvl.level)] = lvl.level === game.level ? [game.seed] : [];
    stats[String(lvl.level)] = { played: 0, won: 0, bestTimeMs: null };
  }
  return {
    schema: CURRENT_SCHEMA,
    currentLevel: game.level,
    highestLevel: game.level,
    playedSeeds,
    stats,
    extendedStats: createEmptyExtendedStats(),
    daily: createEmptyDailyProgress(),
    savedCampaignGame: null,
    settings,
    game,
    ...overrides,
  };
}

async function seedSaveAndOpen(page: Page, profile: SaveProfile): Promise<void> {
  await page.goto('./favicon.svg');
  await page.evaluate(
    ({ key, payload }) => {
      window.localStorage.setItem(key, JSON.stringify(payload));
    },
    { key: SAVE_KEY, payload: profile },
  );
  await page.goto('./');
}

async function playUiMove(page: Page, token: string): Promise<void> {
  if (token === 'D' || token === 'R') {
    await page.getByTestId('stock-pile').click();
    return;
  }

  if (token === 'WF') {
    const wasteCard = page.getByTestId('waste-top-card');
    const cardNum = Number(await wasteCard.getAttribute('data-card'));
    const suit = Math.floor(cardNum / 13);
    await wasteCard.click();
    await page.getByTestId(`foundation-${suit}`).click();
    return;
  }

  const wTab = /^W([0-6])$/.exec(token);
  if (wTab) {
    const toCol = Number(wTab[1]);
    await page.getByTestId('waste-top-card').click();
    await clickTableauTarget(page, toCol);
    return;
  }

  const tFound = /^T([0-6])F$/.exec(token);
  if (tFound) {
    const fromCol = Number(tFound[1]);
    const topCard = page.locator(`[data-testid="tableau-col-${fromCol}"] .card`).last();
    const cardNum = Number(await topCard.getAttribute('data-card'));
    const suit = Math.floor(cardNum / 13);
    await topCard.click();
    await page.getByTestId(`foundation-${suit}`).click();
    return;
  }

  const tTab = /^T([0-6])T([0-6]):(\d+)$/.exec(token);
  if (tTab) {
    const fromCol = Number(tTab[1]);
    const toCol = Number(tTab[2]);
    const count = Number(tTab[3]);
    const cards = page.locator(`[data-testid="tableau-col-${fromCol}"] .card`);
    const total = await cards.count();
    const srcCard = cards.nth(total - count);
    if (count > 1) {
      await srcCard.click({ position: { x: 24, y: 10 } });
    } else {
      await srcCard.click();
    }
    await clickTableauTarget(page, toCol);
    return;
  }

  throw new Error(`Unbekannter Zug: ${token}`);
}

async function clickTableauTarget(page: Page, col: number): Promise<void> {
  const cards = page.locator(`[data-testid="tableau-col-${col}"] .card`);
  const count = await cards.count();
  if (count === 0) {
    await page.getByTestId(`tableau-empty-${col}`).click();
  } else {
    await cards.last().click();
  }
}

async function waitForSwController(page: Page): Promise<void> {
  await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return;
    await navigator.serviceWorker.ready;
  });
  const hasController = await page.evaluate(() => navigator.serviceWorker.controller !== null);
  if (!hasController) {
    await page.reload({ waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
  }
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), {
      timeout: 15_000,
    })
    .toBe(true);
}

function startSwitchableServer(initialDir: string): Promise<{
  port: number;
  setDir(nextDir: string): void;
  close(): Promise<void>;
}> {
  let currentDir = path.resolve(initialDir);
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent((req.url || '/').split('?')[0] || '/');
    if (pathname === '/' || pathname === '/solitaire') {
      res.writeHead(302, { Location: '/solitaire/' });
      res.end();
      return;
    }
    if (!pathname.startsWith('/solitaire/')) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const rel = pathname.slice('/solitaire/'.length) || 'index.html';
    let filePath = path.resolve(currentDir, rel);
    if (!filePath.startsWith(currentDir)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      if (rel.includes('.')) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      filePath = path.join(currentDir, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    const headers: Record<string, string> = {
      'Content-Type': MIME_TYPES.get(ext) || 'application/octet-stream',
    };
    if (filePath.endsWith('version.json') || filePath.endsWith('sw.js')) {
      headers['Cache-Control'] = 'no-store';
    }
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Could not determine server port'));
        return;
      }
      resolve({
        port: addr.port,
        setDir(nextDir: string) {
          currentDir = path.resolve(nextDir);
        },
        close() {
          return new Promise<void>((resClose) => server.close(() => resClose()));
        },
      });
    });
  });
}

test.describe('Klondike Solitaire E2E', () => {
  test('plays Seed 69 through the UI to victory and advances to Level 2', async ({ page }) => {
    const profile = makeSaveProfile(createGame(1, 69));
    await seedSaveAndOpen(page, profile);
    await expect(page.getByTestId('hud-level')).toContainText('Stufe 1 · Einsteiger');

    for (const token of SOLUTION_L1_SEED_69) {
      await playUiMove(page, token);
    }

    const wonDialog = page.getByTestId('dialog-won');
    await expect(wonDialog).toBeVisible();
    await expect(page.getByTestId('btn-next-level')).toHaveText('Weiter zu Stufe 2');
    await expect(page.getByTestId('btn-retry-level')).toHaveText('Stufe 1 nochmal');

    await page.getByTestId('btn-next-level').click();
    await expect(wonDialog).toBeHidden();
    await expect(page.getByTestId('hud-level')).toContainText('Stufe 2 · Leicht');
  });

  test('supports drag-and-drop with mouse and touch, and returns invalid drops', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 650 },
      hasTouch: true,
      locale: 'de-DE',
    });
    const page = await context.newPage();

    try {
      const profile = makeSaveProfile(createGame(1, 69));
      await seedSaveAndOpen(page, profile);

      // 1. Mouse drag: col 3 top card (8D) onto col 2 top card (9C)
      const col3Top = page.locator('[data-testid="tableau-col-3"] .card').last();
      const col2Top = page.locator('[data-testid="tableau-col-2"] .card').last();
      const box3 = (await col3Top.boundingBox())!;
      const box2 = (await col2Top.boundingBox())!;

      await page.mouse.move(box3.x + box3.width / 2, box3.y + box3.height / 2);
      await page.mouse.down();
      await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2, { steps: 10 });
      await page.mouse.up();

      await expect(page.locator('[data-testid="tableau-col-2"] .card')).toHaveCount(4);
      await expect(page.locator('[data-testid="tableau-col-3"] .card')).toHaveCount(3);
      await expect(page.getByTestId('hud-moves')).toHaveText('1 Zug');

      // 2. Touch drag via CDP: col 5 top card (5C) onto col 3 top card (6H, newly flipped)
      const col5Top = page.locator('[data-testid="tableau-col-5"] .card').last();
      const col3NewTop = page.locator('[data-testid="tableau-col-3"] .card').last();
      const box5 = (await col5Top.boundingBox())!;
      const box3New = (await col3NewTop.boundingBox())!;

      const cdp = await context.newCDPSession(page);
      const sx = Math.round(box5.x + box5.width / 2);
      const sy = Math.round(box5.y + box5.height / 2);
      const tx = Math.round(box3New.x + box3New.width / 2);
      const ty = Math.round(box3New.y + box3New.height / 2);

      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: sx, y: sy, id: 1 }],
      });
      for (let i = 1; i <= 8; i += 1) {
        const x = Math.round(sx + ((tx - sx) * i) / 8);
        const y = Math.round(sy + ((ty - sy) * i) / 8);
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x, y, id: 1 }],
        });
      }
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
      });

      await expect(page.locator('[data-testid="tableau-col-3"] .card')).toHaveCount(4);
      await expect(page.locator('[data-testid="tableau-col-5"] .card')).toHaveCount(5);
      await expect(page.getByTestId('hud-moves')).toHaveText('2 Züge');
      const scrollY = await page.evaluate(() => window.scrollY);
      expect(scrollY).toBe(0);

      // 3. Invalid drag: col 0 (JS) onto col 1 (5H) -> glides back, counts unchanged
      const col0Top = page.locator('[data-testid="tableau-col-0"] .card').last();
      const col1Top = page.locator('[data-testid="tableau-col-1"] .card').last();
      const box0 = (await col0Top.boundingBox())!;
      const box1 = (await col1Top.boundingBox())!;

      await page.mouse.move(box0.x + box0.width / 2, box0.y + box0.height / 2);
      await page.mouse.down();
      await page.mouse.move(box1.x + box1.width / 2, box1.y + box1.height / 2, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(260);

      await expect(page.locator('[data-testid="tableau-col-0"] .card')).toHaveCount(1);
      await expect(page.locator('[data-testid="tableau-col-1"] .card')).toHaveCount(2);
      await expect(page.getByTestId('hud-moves')).toHaveText('2 Züge');
    } finally {
      await context.close();
    }
  });

  test('defeat on Level 2 offers step down to Level 1, while Level 1 omits it', async ({ page }) => {
    const profile = makeSaveProfile(createGame(2, 18));
    await seedSaveAndOpen(page, profile);
    await expect(page.getByTestId('hud-level')).toContainText('Stufe 2 · Leicht');

    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-menu-give-up').click();
    await expect(page.getByTestId('dialog-confirm-give-up')).toBeVisible();
    await page.getByTestId('btn-confirm-give-up').click();

    await expect(page.getByTestId('dialog-lost')).toBeVisible();
    await expect(page.getByTestId('btn-retry-level')).toHaveText('Stufe 2 nochmal');
    await expect(page.getByTestId('btn-previous-level')).toHaveText('Eine Stufe runter');

    await page.getByTestId('btn-previous-level').click();
    await expect(page.getByTestId('hud-level')).toContainText('Stufe 1 · Einsteiger');

    // Give up on Level 1 -> "Eine Stufe runter" must not appear
    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-menu-give-up').click();
    await page.getByTestId('btn-confirm-give-up').click();

    await expect(page.getByTestId('dialog-lost')).toBeVisible();
    await expect(page.getByTestId('btn-retry-level')).toHaveText('Stufe 1 nochmal');
    await expect(page.getByTestId('btn-previous-level')).toHaveCount(0);
  });

  test('reloading mid-game and with open won dialog preserves state without double-counting stats', async ({
    page,
  }) => {
    const profile = makeSaveProfile(createGame(1, 69));
    await seedSaveAndOpen(page, profile);

    // Play first 3 moves
    for (const token of SOLUTION_L1_SEED_69.slice(0, 3)) {
      await playUiMove(page, token);
    }
    await expect(page.getByTestId('hud-moves')).toHaveText('3 Züge');

    // Reload mid-game -> identical state restored
    await page.reload();
    await expect(page.getByTestId('hud-moves')).toHaveText('3 Züge');
    const midHistoryLen = await page.evaluate(() => {
      const parsed = JSON.parse(window.localStorage.getItem('solitaire:save') || '{}');
      return parsed.game?.history?.length ?? 0;
    });
    expect(midHistoryLen).toBe(3);

    // Play remaining moves to victory
    for (const token of SOLUTION_L1_SEED_69.slice(3)) {
      await playUiMove(page, token);
    }
    await expect(page.getByTestId('dialog-won')).toBeVisible();

    const statsAfterWin = await page.evaluate(() => {
      const parsed = JSON.parse(window.localStorage.getItem('solitaire:save') || '{}');
      return parsed.stats?.['1'];
    });
    expect(statsAfterWin.played).toBe(1);
    expect(statsAfterWin.won).toBe(1);

    // Reload while Won dialog is open -> dialog stays open, stats NOT double-counted
    await page.reload();
    await expect(page.getByTestId('dialog-won')).toBeVisible();
    const statsAfterReload = await page.evaluate(() => {
      const parsed = JSON.parse(window.localStorage.getItem('solitaire:save') || '{}');
      return parsed.stats?.['1'];
    });
    expect(statsAfterReload.played).toBe(1);
    expect(statsAfterReload.won).toBe(1);
  });

  test('deleting profile removes only solitaire: keys and preserves mahjong:save', async ({
    page,
  }) => {
    const profile = makeSaveProfile(createGame(3, 1));
    await seedSaveAndOpen(page, profile);
    await page.evaluate(() => {
      window.localStorage.setItem('mahjong:save', '{"schema":1,"keep":true}');
      window.localStorage.setItem('solitaire:save-broken', 'stale');
    });

    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-delete-profile').click();
    const confirmDialog = page.getByTestId('dialog-confirm-delete-profile');
    await expect(confirmDialog).toBeVisible();
    await expect(confirmDialog).toContainText('Stufe');
    await expect(confirmDialog).toContainText('Statistik');
    await expect(confirmDialog).toContainText('laufende Spiel');

    await page.getByTestId('btn-confirm-delete-profile').click();
    await expect(page.getByTestId('hud-level')).toContainText('Stufe 1 · Einsteiger');

    const storageCheck = await page.evaluate(() => ({
      mahjong: window.localStorage.getItem('mahjong:save'),
      broken: window.localStorage.getItem('solitaire:save-broken'),
      current: window.localStorage.getItem('solitaire:save'),
    }));
    expect(storageCheck.mahjong).toBe('{"schema":1,"keep":true}');
    expect(storageCheck.broken).toBeNull();
    expect(storageCheck.current).toBeTruthy();
  });

  test('updates from Build A to Build B only on user click and preserves game state', async ({
    browser,
  }) => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'solitaire-update-e2e-'));
    const buildADir = path.join(tmpBase, 'build-a');
    const buildBDir = path.join(tmpBase, 'build-b');
    fs.cpSync(path.resolve(process.cwd(), 'dist'), buildADir, { recursive: true });

    const buildResult = spawnSync(
      process.execPath,
      [path.resolve(process.cwd(), 'node_modules/vite/bin/vite.js'), 'build', '--outDir', buildBDir],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          SOLITAIRE_BUILD_VERSION: '9.9.9',
          SOLITAIRE_BUILD_NOTES: JSON.stringify(['Playwright Update-Test erfolgreich']),
        },
        encoding: 'utf8',
      },
    );
    expect(buildResult.status, buildResult.stderr).toBe(0);

    const server = await startSwitchableServer(buildADir);
    const context = await browser.newContext({
      viewport: { width: 1366, height: 650 },
      locale: 'de-DE',
    });
    const page = await context.newPage();

    try {
      const url = `http://127.0.0.1:${server.port}/solitaire/`;
      const profile = makeSaveProfile(createGame(1, 69));
      await page.goto(`${url}favicon.svg`);
      await page.evaluate(
        ({ key, payload }) => {
          window.localStorage.setItem(key, JSON.stringify(payload));
        },
        { key: SAVE_KEY, payload: profile },
      );

      await page.goto(url, { waitUntil: 'networkidle' });
      await waitForSwController(page);

      // Play 2 moves in Build A
      await playUiMove(page, 'T3T2:1');
      await playUiMove(page, 'T5T3:1');
      await expect(page.getByTestId('hud-moves')).toHaveText('2 Züge');

      const pkgVersion = (JSON.parse(fs.readFileSync('package.json', 'utf8')) as { version: string })
        .version;

      // Switch server to Build B
      server.setDir(buildBDir);

      // Open Menu and check for updates
      await page.getByTestId('btn-menu').click();
      await expect(page.getByTestId('installed-version')).toContainText(pkgVersion);
      await page.getByTestId('btn-check-updates').click();

      await expect(page.getByTestId('update-status')).toContainText('Version 9.9.9 verfügbar', {
        timeout: 20_000,
      });
      await expect(page.getByTestId('update-status')).toContainText(
        'Playwright Update-Test erfolgreich',
      );
      await expect(page.getByTestId('btn-apply-update')).toBeVisible();
      await expect(page.getByTestId('menu-update-badge')).toBeVisible();
      await expect(page.getByTestId('dialog-update-prompt')).toHaveCount(0);

      // First reload: centered update popup appears once on page entry; "Später" dismisses it while keeping badge
      await page.reload({ waitUntil: 'networkidle' });
      const updatePrompt = page.getByTestId('dialog-update-prompt');
      await expect(updatePrompt).toBeVisible({ timeout: 15_000 });
      await expect(updatePrompt).toContainText('9.9.9');
      await expect(updatePrompt).toContainText('Playwright Update-Test erfolgreich');
      await page.getByTestId('btn-update-prompt-later').click();
      await expect(updatePrompt).toHaveCount(0);
      await expect(page.getByTestId('menu-update-badge')).toBeVisible();

      // Second reload: popup must NOT appear again (one-time dismissal), Build B still not active until Menu click
      await page.reload({ waitUntil: 'networkidle' });
      await expect(page.getByTestId('menu-update-badge')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId('dialog-update-prompt')).toHaveCount(0);

      await page.getByTestId('btn-menu').click();
      await expect(page.getByTestId('installed-version')).toContainText(pkgVersion);
      await expect(page.getByTestId('btn-apply-update')).toBeVisible({ timeout: 15_000 });

      // Click "Jetzt aktualisieren" -> activates Build B and preserves 2-move state
      await Promise.all([
        page.waitForEvent('load'),
        page.getByTestId('btn-apply-update').click(),
      ]);

      await expect(page.locator('.toast-container')).toContainText('Aktualisiert auf Version 9.9.9');
      await expect(page.getByTestId('hud-moves')).toHaveText('2 Züge');

      await page.getByTestId('btn-menu').click();
      await expect(page.getByTestId('installed-version')).toContainText('9.9.9');
    } finally {
      await context.close();
      await server.close();
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  test('installs Build B directly via the centered update popup and preserves game state', async ({
    browser,
  }) => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'solitaire-update-popup-e2e-'));
    const buildADir = path.join(tmpBase, 'build-a');
    const buildBDir = path.join(tmpBase, 'build-b');
    fs.cpSync(path.resolve(process.cwd(), 'dist'), buildADir, { recursive: true });

    const buildResult = spawnSync(
      process.execPath,
      [path.resolve(process.cwd(), 'node_modules/vite/bin/vite.js'), 'build', '--outDir', buildBDir],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          SOLITAIRE_BUILD_VERSION: '9.9.9',
          SOLITAIRE_BUILD_NOTES: JSON.stringify(['Playwright Update-Test erfolgreich']),
        },
        encoding: 'utf8',
      },
    );
    expect(buildResult.status, buildResult.stderr).toBe(0);

    const server = await startSwitchableServer(buildADir);
    const context = await browser.newContext({
      viewport: { width: 1366, height: 650 },
      locale: 'de-DE',
    });
    const page = await context.newPage();

    try {
      const url = `http://127.0.0.1:${server.port}/solitaire/`;
      const profile = makeSaveProfile(createGame(1, 69));
      await page.goto(`${url}favicon.svg`);
      await page.evaluate(
        ({ key, payload }) => {
          window.localStorage.setItem(key, JSON.stringify(payload));
        },
        { key: SAVE_KEY, payload: profile },
      );

      await page.goto(url, { waitUntil: 'networkidle' });
      await waitForSwController(page);

      // Play 2 moves in Build A
      await playUiMove(page, 'T3T2:1');
      await playUiMove(page, 'T5T3:1');
      await expect(page.getByTestId('hud-moves')).toHaveText('2 Züge');

      // Switch server to Build B and reload with fresh dismissal state
      server.setDir(buildBDir);
      await page.reload({ waitUntil: 'networkidle' });

      const updatePrompt = page.getByTestId('dialog-update-prompt');
      await expect(updatePrompt).toBeVisible({ timeout: 15_000 });
      await expect(updatePrompt).toContainText('9.9.9');
      await expect(updatePrompt).toContainText('Playwright Update-Test erfolgreich');

      // Click "Jetzt installieren" directly in the popup -> activates Build B, shows toast, preserves moves
      await Promise.all([
        page.waitForEvent('load'),
        page.getByTestId('btn-update-prompt-install').click(),
      ]);

      await expect(page.locator('.toast-container')).toContainText('Aktualisiert auf Version 9.9.9');
      await expect(page.getByTestId('hud-moves')).toHaveText('2 Züge');

      await page.getByTestId('btn-menu').click();
      await expect(page.getByTestId('installed-version')).toContainText('9.9.9');
    } finally {
      await context.close();
      await server.close();
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  test('starts completely when reloaded offline with all card WebP images loaded', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 650 },
      locale: 'de-DE',
    });
    const page = await context.newPage();
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    try {
      await page.goto('http://127.0.0.1:4173/solitaire/', { waitUntil: 'networkidle' });
      await waitForSwController(page);

      // Go offline and reload
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });

      await expect(page.getByTestId('hud-level')).toContainText('Stufe 1');
      await expect(page.locator('.tableau-col .card')).toHaveCount(28);

      // Verify all card images loaded cleanly from offline precache
      await expect
        .poll(async () =>
          page.evaluate(() => {
            const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.card img'));
            return imgs.length >= 29 && imgs.every((img) => img.complete && img.naturalWidth > 0);
          }),
        )
        .toBe(true);

      expect(pageErrors).toHaveLength(0);
    } finally {
      await context.close();
    }
  });

  test('is installable (empty Page.getInstallabilityErrors), precaches WebP cards, and excludes version.json from sw.js', async () => {
    const swContent = fs.readFileSync(path.resolve(process.cwd(), 'dist/sw.js'), 'utf8');
    expect(swContent).not.toContain('version.json');
    expect(swContent).toContain('cards/heartQueen.webp');
    expect(swContent).toContain('cards/blueBack.webp');

    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'solitaire-pwa-profile-'));
    const context = await chromium.launchPersistentContext(userDataDir, {
      headless: true,
      viewport: { width: 1366, height: 650 },
    });

    try {
      const page = context.pages()[0] ?? (await context.newPage());
      await page.goto('http://127.0.0.1:4173/solitaire/', { waitUntil: 'networkidle' });
      await waitForSwController(page);

      const cdp = await context.newCDPSession(page);
      const result = (await cdp.send('Page.getInstallabilityErrors')) as {
        installabilityErrors: Array<{ errorId: string; errorArguments: unknown[] }>;
      };

      expect(result.installabilityErrors).toEqual([]);
    } finally {
      await context.close();
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  test('fits without scrollbars, keeps cards >= 72px (2:3) and >= 18px visible in longest 6+13 column across all 4 viewports', async ({
    page,
  }) => {
    const viewports = [
      { width: 1366, height: 650 },
      { width: 1920, height: 960 },
      { width: 800, height: 600 },
      { width: 768, height: 1024 },
    ];

    // Construct a valid 52-card state where Col 6 has 6 face-down + 13 face-up cards (K..A alternating)
    const longestColUp: number[] = [];
    for (let rank = 12; rank >= 0; rank -= 1) {
      const suit = rank % 2 === 0 ? 3 : 2; // S for even ranks (K=12,J=10,...), H for odd ranks (Q=11,10=9,...)
      longestColUp.push(suit * 13 + rank);
    }
    const used = new Set(longestColUp);
    const rest: number[] = [];
    for (let c = 0; c < 52; c += 1) {
      if (!used.has(c)) rest.push(c);
    }
    const col6Down = rest.slice(0, 6).map((card) => ({ card, faceUp: false }));
    const col6 = [...col6Down, ...longestColUp.map((card) => ({ card, faceUp: true }))];
    const remaining = rest.slice(6); // 33 cards

    const game: GameState = {
      level: 8,
      seed: 2067,
      draw: 3,
      passes: 3,
      tableau: [
        [{ card: remaining[0]!, faceUp: true }],
        [
          { card: remaining[1]!, faceUp: false },
          { card: remaining[2]!, faceUp: true },
        ],
        [
          { card: remaining[3]!, faceUp: false },
          { card: remaining[4]!, faceUp: false },
          { card: remaining[5]!, faceUp: true },
        ],
        [
          { card: remaining[6]!, faceUp: false },
          { card: remaining[7]!, faceUp: false },
          { card: remaining[8]!, faceUp: false },
          { card: remaining[9]!, faceUp: true },
        ],
        [
          { card: remaining[10]!, faceUp: false },
          { card: remaining[11]!, faceUp: true },
        ],
        [
          { card: remaining[12]!, faceUp: false },
          { card: remaining[13]!, faceUp: true },
        ],
        col6,
      ],
      foundations: [[], [], [], []],
      stock: remaining.slice(14, 30),
      waste: remaining.slice(30),
      pass: 1,
      history: [],
      hintsLeft: 1,
      undosLeft: 3,
      moves: 5,
      elapsedMs: 65_000,
      status: 'playing',
      countedInStats: false,
    };

    await seedSaveAndOpen(page, makeSaveProfile(game));

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(120);

      const metrics = await page.evaluate(() => {
        const doc = document.documentElement;
        const col6Cards = Array.from(
          document.querySelectorAll<HTMLElement>('[data-testid="tableau-col-6"] .card'),
        );
        const upCards = col6Cards.filter((c) => c.dataset.faceUp === 'true');
        const upRects = upCards.map((c) => c.getBoundingClientRect());
        const minUpDelta = Math.min(
          ...upRects.slice(1).map((r, idx) => r.top - upRects[idx]!.top),
        );
        const lastBottom = upRects[upRects.length - 1]!.bottom;
        const sample = upRects[0]!;
        return {
          overflowX: doc.scrollWidth > doc.clientWidth,
          overflowY: doc.scrollHeight > doc.clientHeight,
          cardWidth: sample.width,
          cardHeight: sample.height,
          minUpDelta,
          lastBottom,
          innerHeight: window.innerHeight,
        };
      });

      expect(metrics.overflowX, `overflowX at ${vp.width}x${vp.height}`).toBe(false);
      expect(metrics.overflowY, `overflowY at ${vp.width}x${vp.height}`).toBe(false);
      expect(metrics.cardWidth, `cardWidth at ${vp.width}x${vp.height}`).toBeGreaterThanOrEqual(72);
      expect(metrics.cardWidth / metrics.cardHeight).toBeCloseTo(2 / 3, 2);
      expect(metrics.minUpDelta, `minUpDelta at ${vp.width}x${vp.height}`).toBeGreaterThanOrEqual(
        18,
      );
      expect(
        metrics.lastBottom,
        `last card inside viewport at ${vp.width}x${vp.height}`,
      ).toBeLessThanOrEqual(metrics.innerHeight + 1);
    }
  });

  test('auto-detects English locale from browser context and shows English UI', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 650 },
      locale: 'en-US',
    });
    const page = await context.newPage();

    try {
      await page.goto('http://127.0.0.1:4173/solitaire/');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByTestId('dialog-how-to-play')).toBeVisible();
      await expect(page.getByTestId('dialog-how-to-play')).toContainText('How to play');

      await page.getByTestId('btn-tutorial-close').click();
      await expect(page.getByTestId('dialog-how-to-play')).toHaveCount(0);

      await expect(page.getByTestId('hud-level')).toContainText('Level 1 · Beginner');
      await expect(page.getByTestId('hud-moves')).toHaveText('0 moves');
      await expect(page.getByTestId('btn-hint')).toHaveText('Hint (5)');
      await expect(page.getByTestId('btn-undo')).toHaveText('Undo (20)');
      await expect(page.getByTestId('btn-menu')).toContainText('Menu');
    } finally {
      await context.close();
    }
  });

  test('switches language in settings immediately and persists across reload', async ({ page }) => {
    const profile = makeSaveProfile(createGame(1, 69));
    await seedSaveAndOpen(page, profile);

    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expect(page.getByTestId('hud-level')).toContainText('Stufe 1 · Einsteiger');

    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-menu-settings').click();
    await expect(page.getByTestId('dialog-settings')).toBeVisible();

    await page.getByTestId('setting-language').selectOption('en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByTestId('dialog-settings')).toContainText('Settings');
    await expect(page.getByTestId('hud-level')).toContainText('Level 1 · Beginner');

    await page.getByTestId('btn-settings-close').click();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByTestId('hud-level')).toContainText('Level 1 · Beginner');

    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-menu-settings').click();
    await page.getByTestId('setting-language').selectOption('de');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expect(page.getByTestId('hud-level')).toContainText('Stufe 1 · Einsteiger');
  });

  test('restarts the same deal and counts a loss only when at least one move was made', async ({
    page,
  }) => {
    const profile = makeSaveProfile(createGame(1, 69));
    await seedSaveAndOpen(page, profile);

    const readTableauCards = () =>
      page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>('.tableau-col .card')).map(
          (el) => `${el.dataset.col}:${el.dataset.card}:${el.dataset.faceUp}`,
        ),
      );

    const initialCards = await readTableauCards();

    await playUiMove(page, 'T3T2:1');
    await playUiMove(page, 'T5T3:1');
    await page.getByTestId('btn-hint').click();
    await expect(page.getByTestId('hud-moves')).toHaveText('2 Züge');
    await expect(page.getByTestId('btn-hint')).toHaveText('Tipp (4)');

    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-menu-restart').click();
    await expect(page.getByTestId('dialog-confirm-restart')).toBeVisible();
    await page.getByTestId('btn-confirm-restart').click();

    await expect(page.getByTestId('hud-moves')).toHaveText('0 Züge');
    await expect(page.getByTestId('btn-hint')).toHaveText('Tipp (5)');
    expect(await readTableauCards()).toEqual(initialCards);

    const statsAfterFirstRestart = await page.evaluate(() => {
      const parsed = JSON.parse(window.localStorage.getItem('solitaire:save') || '{}');
      return parsed.stats?.['1'];
    });
    expect(statsAfterFirstRestart.played).toBe(1);
    expect(statsAfterFirstRestart.won).toBe(0);

    // Restarting again at 0 moves must not count another loss
    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-menu-restart').click();
    await page.getByTestId('btn-confirm-restart').click();

    const statsAfterZeroMoveRestart = await page.evaluate(() => {
      const parsed = JSON.parse(window.localStorage.getItem('solitaire:save') || '{}');
      return parsed.stats?.['1'];
    });
    expect(statsAfterZeroMoveRestart.played).toBe(1);
    expect(statsAfterZeroMoveRestart.won).toBe(0);
  });

  test('exports and imports a profile backup while rejecting invalid files and keeping sibling keys', async ({
    page,
  }) => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'solitaire-backup-e2e-'));
    try {
      const profile = makeSaveProfile(createGame(1, 69));
      await seedSaveAndOpen(page, profile);
      await page.evaluate(() => {
        window.localStorage.setItem('mahjong:save', '{"schema":1,"keep":true}');
      });

      await playUiMove(page, 'T3T2:1');
      await playUiMove(page, 'T5T3:1');
      await expect(page.getByTestId('hud-moves')).toHaveText('2 Züge');

      await page.getByTestId('btn-menu').click();
      await page.getByTestId('btn-menu-settings').click();
      await page.getByTestId('setting-sound-toggle').click();
      await expect(page.getByTestId('setting-sound-toggle')).toHaveAttribute(
        'aria-checked',
        'false',
      );

      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByTestId('btn-export-backup').click(),
      ]);
      expect(download.suggestedFilename()).toMatch(/^solitaire-backup-\d{4}-\d{2}-\d{2}\.json$/);
      const backupPath = path.join(tmpDir, download.suggestedFilename());
      await download.saveAs(backupPath);

      // Change local state by resetting profile
      await page.getByTestId('btn-settings-back').click();
      await page.getByTestId('btn-delete-profile').click();
      await page.getByTestId('btn-confirm-delete-profile').click();
      await expect(page.getByTestId('hud-moves')).toHaveText('0 Züge');

      // Try invalid backup file -> clear error toast, no confirm dialog
      const invalidPath = path.join(tmpDir, 'invalid.json');
      fs.writeFileSync(invalidPath, '{"schema":1,"game":"corrupt"}', 'utf8');

      await page.getByTestId('btn-menu').click();
      await page.getByTestId('btn-menu-settings').click();
      const [badChooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.getByTestId('btn-import-backup').click(),
      ]);
      await badChooser.setFiles(invalidPath);
      await expect(page.locator('.toast-container')).toContainText('Ungültige Sicherungsdatei');
      await expect(page.getByTestId('dialog-confirm-import')).toHaveCount(0);

      // Import valid backup file -> confirm dialog -> restores moves, seed, settings, keeps mahjong:save
      const [goodChooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.getByTestId('btn-import-backup').click(),
      ]);
      await goodChooser.setFiles(backupPath);
      await expect(page.getByTestId('dialog-confirm-import')).toBeVisible();
      await page.getByTestId('btn-confirm-import').click();

      await expect(page.locator('.toast-container')).toContainText(
        'Sicherung erfolgreich importiert',
      );
      await expect(page.getByTestId('hud-moves')).toHaveText('2 Züge');

      const restored = await page.evaluate(() => ({
        save: JSON.parse(window.localStorage.getItem('solitaire:save') || '{}'),
        mahjong: window.localStorage.getItem('mahjong:save'),
      }));
      expect(restored.save.game?.seed).toBe(69);
      expect(restored.save.settings?.soundEnabled).toBe(false);
      expect(restored.mahjong).toBe('{"schema":1,"keep":true}');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('shows tutorial automatically on first start only and skips existing profiles with progress', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 650 },
      locale: 'de-DE',
    });
    const page = await context.newPage();

    try {
      // 1. Fresh start -> tutorial dialog appears automatically
      await page.goto('http://127.0.0.1:4173/solitaire/');
      await expect(page.getByTestId('dialog-how-to-play')).toBeVisible();
      await page.getByTestId('btn-tutorial-close').click();
      await expect(page.getByTestId('dialog-how-to-play')).toHaveCount(0);

      // 2. Reload -> tutorial does not re-open automatically
      await page.reload();
      await expect(page.getByTestId('dialog-how-to-play')).toHaveCount(0);

      // 3. Still reachable manually from menu
      await page.getByTestId('btn-menu').click();
      await page.getByTestId('btn-menu-how-to-play').click();
      await expect(page.getByTestId('dialog-how-to-play')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('dialog-menu')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('dialog-menu')).toHaveCount(0);

      // 4. Existing profile with progress and no tutorialSeen flag must not auto-open tutorial
      const progressed = createGame(1, 69);
      progressed.moves = 2;
      progressed.elapsedMs = 12_000;
      const legacyProfile = makeSaveProfile(progressed, {});
      await page.evaluate(
        ({ key, payload }) => {
          window.localStorage.setItem(key, JSON.stringify(payload));
        },
        { key: SAVE_KEY, payload: legacyProfile },
      );
      await page.reload();
      await expect(page.getByTestId('dialog-how-to-play')).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test('pauses game with obscured overlay, stops timer, and resumes via button, P, or Escape', async ({
    page,
  }) => {
    const game = createGame(1, 69);
    game.elapsedMs = 5_000;
    const profile = makeSaveProfile(game);
    await seedSaveAndOpen(page, profile);

    await expect(page.getByTestId('pause-overlay')).toBeHidden();
    await page.getByTestId('btn-pause').click();

    const overlay = page.getByTestId('pause-overlay');
    await expect(overlay).toBeVisible();
    await expect(page.getByTestId('btn-resume')).toBeFocused();
    await expect(page.getByTestId('btn-hint')).toBeDisabled();
    await expect(page.getByTestId('btn-undo')).toBeDisabled();

    // Board cards are hidden while paused
    const boardVisibility = await page.evaluate(() => {
      const board = document.querySelector<HTMLElement>('.board');
      return board ? window.getComputedStyle(board).visibility : '';
    });
    expect(boardVisibility).toBe('hidden');

    // Elapsed timer does not advance while paused
    const timeWhenPaused = await page.evaluate(() => {
      const parsed = JSON.parse(window.localStorage.getItem('solitaire:save') || '{}');
      return parsed.game?.elapsedMs ?? 0;
    });
    const hudTimeWhenPaused = await page.getByTestId('hud-time').textContent();
    await page.waitForTimeout(1200);
    await expect(page.getByTestId('hud-time')).toHaveText(hudTimeWhenPaused!);
    const timeStillPaused = await page.evaluate(() => {
      const parsed = JSON.parse(window.localStorage.getItem('solitaire:save') || '{}');
      return parsed.game?.elapsedMs ?? 0;
    });
    expect(timeStillPaused).toBe(timeWhenPaused);

    // Resume via Resume button
    await page.getByTestId('btn-resume').click();
    await expect(overlay).toBeHidden();
    await expect(page.getByTestId('btn-hint')).toBeEnabled();

    // Pause via P, resume via P
    await page.keyboard.press('p');
    await expect(overlay).toBeVisible();
    await page.keyboard.press('p');
    await expect(overlay).toBeHidden();

    // Pause via P, resume via Escape
    await page.keyboard.press('p');
    await expect(overlay).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(overlay).toBeHidden();
  });

  test('supports keyboard shortcuts (H, D, Z, P, M) and displays shortcuts legend in How-to-play', async ({
    page,
  }) => {
    const profile = makeSaveProfile(createGame(1, 69));
    await seedSaveAndOpen(page, profile);

    // D draws from stock -> 1 move
    await page.keyboard.press('d');
    await expect(page.getByTestId('hud-moves')).toHaveText('1 Zug');
    await expect(page.getByTestId('waste-top-card')).toBeVisible();

    // Z undoes the draw -> back to 0 moves
    await page.keyboard.press('z');
    await expect(page.getByTestId('hud-moves')).toHaveText('0 Züge');
    await expect(page.getByTestId('waste-top-card')).toHaveCount(0);

    // H triggers a hint -> hintsLeft drops from 5 to 4
    await page.keyboard.press('h');
    await expect(page.getByTestId('btn-hint')).toHaveText('Tipp (4)');
    await expect(page.locator('.hint-source')).toHaveCount(1);

    // P pauses, M opens menu cleanly on top, M closes menu
    await page.keyboard.press('p');
    await expect(page.getByTestId('pause-overlay')).toBeVisible();
    await page.keyboard.press('m');
    await expect(page.getByTestId('dialog-menu')).toBeVisible();

    // Open How-to-play from menu and check keyboard shortcuts legend
    await page.getByTestId('btn-menu-how-to-play').click();
    const howToDialog = page.getByTestId('dialog-how-to-play');
    await expect(howToDialog).toBeVisible();
    await expect(howToDialog).toContainText('Tastenkürzel');
    await expect(howToDialog).toContainText('Strg+Z');

    // Close How-to-play -> back to menu -> M closes menu -> P resumes
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('dialog-menu')).toBeVisible();
    await page.keyboard.press('m');
    await expect(page.getByTestId('dialog-menu')).toHaveCount(0);
    await page.keyboard.press('p');
    await expect(page.getByTestId('pause-overlay')).toBeHidden();
  });

  test('supports single-tap auto-move (tapToMove) and gives feedback without lingering selection when blocked', async ({
    page,
  }) => {
    const profile = makeSaveProfile(createGame(1, 69), {
      tutorialSeen: true,
      tapToMove: true,
    });
    await seedSaveAndOpen(page, profile);

    // Single click on col 3 top card (8D) moves it immediately onto col 2 (9C)
    await page.locator('[data-testid="tableau-col-3"] .card').last().click();
    await expect(page.locator('[data-testid="tableau-col-2"] .card')).toHaveCount(4);
    await expect(page.locator('[data-testid="tableau-col-3"] .card')).toHaveCount(3);
    await expect(page.getByTestId('hud-moves')).toHaveText('1 Zug');
    await expect(page.locator('.card.selected')).toHaveCount(0);

    // Single click on col 0 (JS) which has no legal move -> stays put, no lingering selection
    await page.locator('[data-testid="tableau-col-0"] .card').last().click();
    await expect(page.locator('[data-testid="tableau-col-0"] .card')).toHaveCount(1);
    await expect(page.getByTestId('hud-moves')).toHaveText('1 Zug');
    await expect(page.locator('.card.selected')).toHaveCount(0);
  });

  test('switches to left-handed layout in settings, placing Stock to the right of Foundations', async ({
    page,
  }) => {
    const profile = makeSaveProfile(createGame(1, 69));
    await seedSaveAndOpen(page, profile);

    const stockBefore = (await page.getByTestId('stock-pile').boundingBox())!;
    const found3Before = (await page.getByTestId('foundation-3').boundingBox())!;
    expect(stockBefore.x).toBeLessThan(found3Before.x);

    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-menu-settings').click();
    await expect(page.getByTestId('setting-left-handed')).toHaveAttribute('aria-checked', 'false');
    await page.getByTestId('setting-left-handed').click();
    await expect(page.getByTestId('setting-left-handed')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('btn-settings-close').click();

    const stockAfter = (await page.getByTestId('stock-pile').boundingBox())!;
    const found3After = (await page.getByTestId('foundation-3').boundingBox())!;
    expect(stockAfter.x).toBeGreaterThan(found3After.x);

    // Persists across reload
    await page.reload();
    const stockReloaded = (await page.getByTestId('stock-pile').boundingBox())!;
    const found3Reloaded = (await page.getByTestId('foundation-3').boundingBox())!;
    expect(stockReloaded.x).toBeGreaterThan(found3Reloaded.x);
  });

  test('improved drag-and-drop places a valid foundation card onto its suit even when dropped on another foundation slot', async ({
    page,
  }) => {
    // Construct a valid 52-card deal where Ace of Spades (suit 3, card 39) is on top of col 0
    const aceOfSpades = 3 * 13 + 0; // 39
    const rest: number[] = [];
    for (let c = 0; c < 52; c += 1) {
      if (c !== aceOfSpades) rest.push(c);
    }

    const game: GameState = {
      level: 1,
      seed: 69,
      draw: 1,
      passes: null,
      tableau: [
        [{ card: aceOfSpades, faceUp: true }],
        [{ card: rest[0]!, faceUp: true }],
        [{ card: rest[1]!, faceUp: true }],
        [{ card: rest[2]!, faceUp: true }],
        [{ card: rest[3]!, faceUp: true }],
        [{ card: rest[4]!, faceUp: true }],
        [{ card: rest[5]!, faceUp: true }],
      ],
      foundations: [[], [], [], []],
      stock: rest.slice(6),
      waste: [],
      pass: 1,
      history: [],
      hintsLeft: 5,
      undosLeft: 20,
      moves: 0,
      elapsedMs: 0,
      status: 'playing',
      countedInStats: false,
    };

    await seedSaveAndOpen(page, makeSaveProfile(game));

    const srcCard = page.locator('[data-testid="tableau-col-0"] .card').last();
    const wrongFoundationSlot = page.getByTestId('foundation-0'); // Clubs slot instead of Spades (3)
    const srcBox = (await srcCard.boundingBox())!;
    const targetBox = (await wrongFoundationSlot.boundingBox())!;

    await page.mouse.move(srcBox.x + srcBox.width / 2, srcBox.y + srcBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, {
      steps: 10,
    });
    await page.mouse.up();

    // Ace of Spades should land on foundation-3 (Spades), while foundation-0 stays empty
    await expect(page.locator('[data-testid="foundation-3"] .card')).toHaveCount(1);
    await expect(page.locator('[data-testid="foundation-3"] .card')).toHaveAttribute(
      'data-card',
      String(aceOfSpades),
    );
    await expect(page.locator('[data-testid="foundation-0"] .card')).toHaveCount(0);
    await expect(page.getByTestId('hud-moves')).toHaveText('1 Zug');
  });

  test('auto-foundation moves safe cards after a player move and does not re-trigger after undo', async ({
    page,
  }) => {
    // Stock top card is Ace of Clubs (card 0); tableau has 3C..9C (cards 2..8, no Aces/Twos).
    // With autoFoundation + reduced motion, drawing from stock immediately places Ace of Clubs onto foundation-0.
    const aceOfClubs = 0;
    const tableauCards = [2, 3, 4, 5, 6, 7, 8];
    const used = new Set([aceOfClubs, ...tableauCards]);
    const remainingStock: number[] = [];
    for (let c = 0; c < 52; c += 1) {
      if (!used.has(c)) remainingStock.push(c);
    }

    const game: GameState = {
      level: 1,
      seed: 69,
      draw: 1,
      passes: null,
      tableau: tableauCards.map((card) => [{ card, faceUp: true }]),
      foundations: [[], [], [], []],
      stock: [aceOfClubs, ...remainingStock],
      waste: [],
      pass: 1,
      history: [],
      hintsLeft: 5,
      undosLeft: 20,
      moves: 0,
      elapsedMs: 0,
      status: 'playing',
      countedInStats: false,
    };

    await seedSaveAndOpen(
      page,
      makeSaveProfile(game, {
        tutorialSeen: true,
        tapToMove: false,
        autoFoundation: true,
        animations: 'reduced',
      }),
    );

    await page.getByTestId('stock-pile').click();

    // Draw (move 1) + auto-foundation (move 2) -> Ace of Clubs on foundation-0
    await expect(page.locator('[data-testid="foundation-0"] .card')).toHaveCount(1);
    await expect(page.getByTestId('hud-moves')).toHaveText('2 Züge');

    // Undo puts Ace of Clubs back on waste and MUST NOT re-trigger auto-foundation
    await page.getByTestId('btn-undo').click();
    await expect(page.locator('[data-testid="foundation-0"] .card')).toHaveCount(0);
    await expect(page.getByTestId('waste-top-card')).toHaveAttribute('data-card', String(aceOfClubs));
    await expect(page.getByTestId('hud-moves')).toHaveText('1 Zug');
  });

  test('switches theme, table color, and card back in Settings and persists across reload', async ({
    page,
  }) => {
    const profile = makeSaveProfile(createGame(1, 69));
    await seedSaveAndOpen(page, profile);

    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-menu-settings').click();
    await expect(page.getByTestId('dialog-settings')).toBeVisible();

    // Switch to light theme, royal-blue table, red card back
    await page.getByTestId('setting-theme').selectOption('light');
    await page.getByTestId('setting-table-color').selectOption('royal-blue');
    await page.getByTestId('setting-card-back').selectOption('red');

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('html')).toHaveAttribute('data-table', 'royal-blue');
    await expect(page.locator('html')).toHaveAttribute('data-card-back', 'red');

    // Switch theme to dark and back to light to verify both work
    await page.getByTestId('setting-theme').selectOption('dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByTestId('setting-theme').selectOption('light');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    await page.getByTestId('btn-settings-close').click();

    // Persists across reload
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('html')).toHaveAttribute('data-table', 'royal-blue');
    await expect(page.locator('html')).toHaveAttribute('data-card-back', 'red');

    // Face-down cards still render loaded WebP images
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.card.face-down img'));
          return imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 0);
        }),
      )
      .toBe(true);
  });

  test('displays extended statistics dialog with win rate, streaks, times, and per-level breakdown', async ({
    page,
  }) => {
    const profile = makeSaveProfile(
      createGame(2, 18),
      { tutorialSeen: true, tapToMove: false },
      {
        stats: {
          '1': { played: 3, won: 2, bestTimeMs: 45_000 },
          '2': { played: 1, won: 1, bestTimeMs: 75_000 },
          '3': { played: 0, won: 0, bestTimeMs: null },
          '4': { played: 0, won: 0, bestTimeMs: null },
          '5': { played: 0, won: 0, bestTimeMs: null },
          '6': { played: 0, won: 0, bestTimeMs: null },
          '7': { played: 0, won: 0, bestTimeMs: null },
          '8': { played: 0, won: 0, bestTimeMs: null },
        },
        extendedStats: {
          currentStreak: 2,
          bestStreak: 3,
          totalWinTimeMs: 180_000,
          timedWins: 3,
        },
      },
    );
    await seedSaveAndOpen(page, profile);

    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-menu-stats').click();

    const statsDialog = page.getByTestId('dialog-stats');
    await expect(statsDialog).toBeVisible();
    await expect(page.getByTestId('stats-total-played')).toHaveText('4');
    await expect(page.getByTestId('stats-total-won')).toHaveText('3');
    await expect(page.getByTestId('stats-win-rate')).toHaveText('75%');
    await expect(page.getByTestId('stats-current-streak')).toHaveText('2');
    await expect(page.getByTestId('stats-best-streak')).toHaveText('3');
    await expect(page.getByTestId('stats-avg-win-time')).toHaveText('01:00');
    await expect(page.getByTestId('stats-overall-best-time')).toHaveText('00:45');
    await expect(page.locator('[data-testid="stats-level-table"] tbody tr')).toHaveCount(8);
    await expect(page.getByTestId('stats-level-table')).toContainText('1 · Einsteiger');
    await expect(page.getByTestId('stats-level-table')).toContainText('8 · Meister');
  });

  test('runs Daily Challenge roundtrip, survives reload mid-Daily, and restores saved campaign state losslessly', async ({
    page,
  }) => {
    const profile = makeSaveProfile(createGame(1, 69));
    await seedSaveAndOpen(page, profile);

    // Make 1 move in campaign (Level 1, seed 69)
    await playUiMove(page, 'T3T2:1');
    await expect(page.getByTestId('hud-moves')).toHaveText('1 Zug');
    await expect(page.getByTestId('hud-level')).toContainText('Stufe 1 · Einsteiger');

    // Start Daily Challenge from Menu
    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-menu-daily').click();

    const todayKey = formatLocalDateKey(new Date());
    await expect(page.getByTestId('hud-level')).toHaveText(`Täglich · ${todayKey}`);
    await expect(page.getByTestId('hud-moves')).toHaveText('0 Züge');

    // Make 1 move in Daily (draw from stock)
    await page.getByTestId('stock-pile').click();
    await expect(page.getByTestId('hud-moves')).toHaveText('1 Zug');

    // Reload mid-Daily -> stays in Daily AND preserves savedCampaignGame
    await page.reload();
    await expect(page.getByTestId('hud-level')).toHaveText(`Täglich · ${todayKey}`);
    await expect(page.getByTestId('hud-moves')).toHaveText('1 Zug');

    // Return to campaign via Menu -> original campaign seed & moves are restored
    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-back-to-campaign').click();

    await expect(page.getByTestId('hud-level')).toContainText('Stufe 1 · Einsteiger');
    await expect(page.getByTestId('hud-moves')).toHaveText('1 Zug');

    const restoredSave = await page.evaluate(() =>
      JSON.parse(window.localStorage.getItem('solitaire:save') || '{}'),
    );
    expect(restoredSave.game?.seed).toBe(69);
    expect(restoredSave.game?.moves).toBe(1);
    expect(restoredSave.daily?.activeDateKey).toBeNull();
    expect(restoredSave.savedCampaignGame).toBeNull();
  });
});
