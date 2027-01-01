import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from '@playwright/test';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const OUT_DIR = path.resolve(process.cwd(), process.argv[2] || '.screenshots');
fs.mkdirSync(OUT_DIR, { recursive: true });

const VIEWPORTS = [
  { name: '1366x650', width: 1366, height: 650 },
  { name: '1920x960', width: 1920, height: 960 },
  { name: '800x600', width: 800, height: 600 },
  { name: '768x1024', width: 768, height: 1024 },
];

const MIME_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'],
  ['.mjs', 'application/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.json', 'application/json; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
]);

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deal(seed) {
  const random = rng(seed);
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const tableau = Array.from({ length: 7 }, () => []);
  let idx = 0;
  for (let row = 0; row < 7; row++) {
    for (let col = row; col < 7; col++) {
      tableau[col].push({ card: deck[idx++], faceUp: col === row });
    }
  }
  return { tableau, stock: deck.slice(idx) };
}

function baseProfile(game) {
  const stats = {};
  const playedSeeds = {};
  for (let i = 1; i <= 8; i++) {
    stats[String(i)] = { played: i === 1 ? 2 : 0, won: i === 1 ? 1 : 0, bestTimeMs: i === 1 ? 142000 : null };
    playedSeeds[String(i)] = i === game.level ? [game.seed] : [];
  }
  return {
    schema: 1,
    currentLevel: game.level,
    highestLevel: Math.max(2, game.level),
    playedSeeds,
    stats,
    settings: {},
    game,
  };
}

function makeLongestColProfile() {
  const up = [];
  for (let rank = 12; rank >= 0; rank--) {
    const suit = rank % 2 === 0 ? 3 : 2;
    up.push(suit * 13 + rank);
  }
  const used = new Set(up);
  const rest = [];
  for (let c = 0; c < 52; c++) {
    if (!used.has(c)) rest.push(c);
  }
  const col6 = [...rest.slice(0, 6).map((card) => ({ card, faceUp: false })), ...up.map((card) => ({ card, faceUp: true }))];
  const rem = rest.slice(6);
  return baseProfile({
    level: 8,
    seed: 2067,
    draw: 3,
    passes: 3,
    tableau: [
      [{ card: rem[0], faceUp: true }],
      [{ card: rem[1], faceUp: false }, { card: rem[2], faceUp: true }],
      [{ card: rem[3], faceUp: false }, { card: rem[4], faceUp: true }],
      [{ card: rem[5], faceUp: false }, { card: rem[6], faceUp: false }, { card: rem[7], faceUp: true }],
      [{ card: rem[8], faceUp: true }],
      [{ card: rem[9], faceUp: true }],
      col6,
    ],
    foundations: [[], [], [], []],
    stock: rem.slice(10, 30),
    waste: rem.slice(30),
    pass: 1,
    history: [],
    hintsLeft: 1,
    undosLeft: 3,
    moves: 18,
    elapsedMs: 125000,
    status: 'playing',
    countedInStats: false,
  });
}

function makeWonProfile() {
  const foundations = [0, 1, 2, 3].map((suit) => Array.from({ length: 13 }, (_, r) => suit * 13 + r));
  return baseProfile({
    level: 1,
    seed: 69,
    draw: 1,
    passes: null,
    tableau: [[], [], [], [], [], [], []],
    foundations,
    stock: [],
    waste: [],
    pass: 2,
    history: [],
    hintsLeft: 4,
    undosLeft: 19,
    moves: 142,
    elapsedMs: 184000,
    status: 'won',
    countedInStats: true,
  });
}

function makeLostProfile() {
  const d = deal(18);
  return baseProfile({
    level: 2,
    seed: 18,
    draw: 1,
    passes: null,
    tableau: d.tableau,
    foundations: [[], [], [], []],
    stock: d.stock,
    waste: [],
    pass: 1,
    history: [],
    hintsLeft: 2,
    undosLeft: 0,
    moves: 41,
    elapsedMs: 93000,
    status: 'lost',
    countedInStats: true,
  });
}

const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent((req.url || '/').split('?')[0] || '/');
  if (!pathname.startsWith('/solitaire/')) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const rel = pathname.slice('/solitaire/'.length) || 'index.html';
  let filePath = path.resolve(DIST_DIR, rel);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES.get(ext) || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}/solitaire/`;

const browser = await chromium.launch({ headless: true });

const d1 = deal(69);
const l1Profile = baseProfile({
  level: 1,
  seed: 69,
  draw: 1,
  passes: null,
  tableau: d1.tableau,
  foundations: [[], [], [], []],
  stock: d1.stock,
  waste: [],
  pass: 1,
  history: [],
  hintsLeft: 5,
  undosLeft: 20,
  moves: 0,
  elapsedMs: 0,
  status: 'playing',
  countedInStats: false,
});

const d8 = deal(2067);
const l8Profile = baseProfile({
  level: 8,
  seed: 2067,
  draw: 3,
  passes: 3,
  tableau: d8.tableau,
  foundations: [[], [], [], []],
  stock: d8.stock.slice(3),
  waste: d8.stock.slice(0, 3),
  pass: 1,
  history: [],
  hintsLeft: 1,
  undosLeft: 3,
  moves: 1,
  elapsedMs: 12000,
  status: 'playing',
  countedInStats: false,
});

const scenarios = [
  { name: 'level1-start', profile: l1Profile, openMenu: false },
  { name: 'level8-start', profile: l8Profile, openMenu: false },
  { name: 'longest-col', profile: makeLongestColProfile(), openMenu: false },
  { name: 'menu', profile: l1Profile, openMenu: true },
  { name: 'won-dialog', profile: makeWonProfile(), openMenu: false },
  { name: 'lost-dialog', profile: makeLostProfile(), openMenu: false },
];

for (const vp of VIEWPORTS) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  const page = await context.newPage();

  for (const sc of scenarios) {
    await page.goto(`${baseUrl}favicon.svg`);
    await page.evaluate((payload) => {
      window.localStorage.setItem('solitaire:save', JSON.stringify(payload));
    }, sc.profile);
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.waitForTimeout(150);
    if (sc.openMenu) {
      await page.getByTestId('btn-menu').click();
      await page.waitForTimeout(100);
    }
    const file = path.join(OUT_DIR, `${sc.name}_${vp.name}.png`);
    await page.screenshot({ path: file });
  }

  await context.close();
}

await browser.close();
server.close();
console.log(`Captured ${scenarios.length * VIEWPORTS.length} screenshots in ${OUT_DIR}`);
