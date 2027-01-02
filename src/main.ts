import './styles/main.css';
import { createSoundController } from './audio/sound';
import { findNextSafeFoundationMove } from './game/autoMove';
import { createDailyGame, formatLocalDateKey, recordDailyCompletion } from './game/daily';
import { MAX_LEVEL, pickNextSeed } from './game/levels';
import {
  applyUndo,
  canAutoComplete,
  canDrawStock,
  cloneGameState,
  createGame,
  drawOrRecycleStock,
  giveUp,
  moveTableauToFoundation,
  moveTableauToTableau,
  moveWasteToFoundation,
  moveWasteToTableau,
  nextAutoCompleteMove,
} from './game/rules';
import { findHint } from './game/solver';
import { recordCampaignLoss, recordCampaignWin } from './game/stats';
import { getRank, getSuit, type GameState, type HintMove } from './game/types';
import { createI18n, resolveLocale } from './i18n';
import { createInstallController } from './pwa/install';
import {
  getUpdatePromptVersionKey,
  readDismissedUpdateVersion,
  shouldShowUpdatePrompt,
  writeDismissedUpdateVersion,
} from './pwa/updatePrompt';
import { createUpdateController } from './pwa/updater';
import {
  applySettingsPatch,
  createFreshProfile,
  deleteSolitaireProfile,
  formatBackupFilename,
  loadProfile,
  parseBackupJson,
  readSettings,
  restartSameDeal,
  saveProfile,
  serializeBackup,
  shouldShowInitialTutorial,
  type AnimationSetting,
  type AppSettings,
  type SaveProfile,
  type ThemeSetting,
} from './storage/save';
import { createBoardView } from './ui/board';
import {
  createDialogManager,
  type ImportPreviewInfo,
  type MenuDailyInfo,
  type UpdateViewState,
} from './ui/dialogs';
import { formatDuration } from './ui/format';

function isReducedMotionActive(setting: AnimationSetting): boolean {
  if (setting === 'reduced') return true;
  if (setting === 'full') return false;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function resolveEffectiveTheme(setting: ThemeSetting): 'dark' | 'light' {
  if (setting === 'dark' || setting === 'light') return setting;
  if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  if (window.matchMedia?.('(prefers-color-scheme: light)').matches) return 'light';
  return 'dark';
}

function getTotalPlayed(profile: SaveProfile): number {
  let total = 0;
  for (const entry of Object.values(profile.stats)) {
    total += entry.played;
  }
  return total;
}

function isFormControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target.isContentEditable;
}

function bootstrap(): void {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

  const loaded = loadProfile();
  let profile: SaveProfile = loaded.profile;
  let settings: AppSettings = readSettings(profile.settings);

  const i18n = createI18n(
    resolveLocale(settings.language, navigator.languages, navigator.language),
  );
  const sound = createSoundController(settings.soundEnabled, settings.soundVolume);

  let activeHint: HintMove | null = null;
  let paused = false;
  let autoCompleting = false;
  let autoCompleteTimer: number | null = null;
  let autoFoundationTimer: number | null = null;
  let timerAnchorMs: number | null =
    profile.game.status === 'playing' && !document.hidden ? Date.now() : null;
  let persistRequested = false;
  let pendingImportProfile: SaveProfile | null = null;
  let lastAnnouncement = '';
  const sessionDismissedVersions = new Set<string>();

  const installController = createInstallController();
  const updateController = createUpdateController();

  // Visually hidden live announcer for screen readers
  const announcer = document.createElement('div');
  announcer.className = 'sr-only';
  announcer.setAttribute('role', 'status');
  announcer.setAttribute('aria-live', 'polite');
  announcer.setAttribute('aria-atomic', 'true');
  announcer.dataset.testid = 'sr-announcer';

  function announce(message: string): void {
    const text = message === lastAnnouncement ? `${message}\u00A0` : message;
    lastAnnouncement = text;
    announcer.textContent = text;
  }

  function applyDocumentSettings(): void {
    const resolved = resolveLocale(settings.language, navigator.languages, navigator.language);
    i18n.setLocale(resolved);
    document.documentElement.lang = resolved;
    document.documentElement.dataset.animations = settings.animations;
    document.documentElement.dataset.theme = resolveEffectiveTheme(settings.theme);
    document.documentElement.dataset.table = settings.tableColor;
    document.documentElement.dataset.cardBack = settings.cardBack;
    const metaDesc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (metaDesc) {
      metaDesc.content = i18n.t('appDescription');
    }
    sound.setConfig(settings.soundEnabled, settings.soundVolume);
  }

  applyDocumentSettings();

  const darkSchemeMedia = window.matchMedia?.('(prefers-color-scheme: dark)');
  darkSchemeMedia?.addEventListener?.('change', () => {
    if (settings.theme === 'system') {
      document.documentElement.dataset.theme = resolveEffectiveTheme('system');
    }
  });

  // Shell DOM
  const shell = document.createElement('div');
  shell.className = 'app-shell';

  const topbar = document.createElement('header');
  topbar.className = 'topbar';

  const infoGroup = document.createElement('div');
  infoGroup.className = 'topbar-info';

  const hudLevel = document.createElement('span');
  hudLevel.className = 'hud-pill hud-level';
  hudLevel.dataset.testid = 'hud-level';

  const hudTime = document.createElement('span');
  hudTime.className = 'hud-pill';
  hudTime.dataset.testid = 'hud-time';

  const hudMoves = document.createElement('span');
  hudMoves.className = 'hud-pill';
  hudMoves.dataset.testid = 'hud-moves';

  const hudPasses = document.createElement('span');
  hudPasses.className = 'hud-pill hud-passes';
  hudPasses.dataset.testid = 'hud-passes';
  hudPasses.hidden = true;

  infoGroup.append(hudLevel, hudTime, hudMoves, hudPasses);

  const actionsGroup = document.createElement('div');
  actionsGroup.className = 'topbar-actions';

  const hintBtn = document.createElement('button');
  hintBtn.type = 'button';
  hintBtn.className = 'btn';
  hintBtn.dataset.testid = 'btn-hint';

  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.className = 'btn';
  undoBtn.dataset.testid = 'btn-undo';

  const pauseBtn = document.createElement('button');
  pauseBtn.type = 'button';
  pauseBtn.className = 'btn btn-pause';
  pauseBtn.dataset.testid = 'btn-pause';

  const installTopBtn = document.createElement('button');
  installTopBtn.type = 'button';
  installTopBtn.className = 'btn btn-install';
  installTopBtn.dataset.testid = 'btn-topbar-install';
  installTopBtn.hidden = true;
  installTopBtn.addEventListener('click', () => {
    void installController.triggerInstall();
  });

  const menuBtn = document.createElement('button');
  menuBtn.type = 'button';
  menuBtn.className = 'btn';
  menuBtn.dataset.testid = 'btn-menu';
  const menuLabel = document.createElement('span');
  const menuBadge = document.createElement('span');
  menuBadge.className = 'menu-update-badge';
  menuBadge.dataset.testid = 'menu-update-badge';
  menuBadge.textContent = '!';
  menuBadge.hidden = true;
  menuBtn.append(menuLabel, menuBadge);

  actionsGroup.append(hintBtn, undoBtn, pauseBtn, installTopBtn, menuBtn);
  topbar.append(infoGroup, actionsGroup);

  function flushElapsedTime(): void {
    if (paused || profile.game.status !== 'playing' || document.hidden) {
      timerAnchorMs = null;
      return;
    }
    const now = Date.now();
    if (timerAnchorMs !== null) {
      const delta = Math.max(0, now - timerAnchorMs);
      profile.game.elapsedMs += delta;
    }
    timerAnchorMs = now;
  }

  function persistNow(): void {
    flushElapsedTime();
    saveProfile(profile);
  }

  function requestPersistentStorageOnce(): void {
    if (persistRequested) return;
    persistRequested = true;
    try {
      void navigator.storage?.persist?.().catch(() => false);
    } catch {
      // Non-fatal if storage.persist is unavailable or rejected
    }
  }

  function isDailyMode(): boolean {
    return profile.daily.activeDateKey !== null;
  }

  function getMenuDailyInfo(): MenuDailyInfo {
    const todayDateKey = formatLocalDateKey(new Date());
    return {
      todayDateKey,
      activeDateKey: profile.daily.activeDateKey,
      completedToday: profile.daily.completedDates.includes(todayDateKey),
      currentStreak: profile.daily.currentStreak,
    };
  }

  function recordStatsIfFinished(): void {
    const game = profile.game;
    if (game.countedInStats) return;
    if (game.status !== 'won' && game.status !== 'lost') return;

    if (profile.daily.activeDateKey !== null) {
      if (game.status === 'won') {
        profile.daily = recordDailyCompletion(
          profile.daily,
          profile.daily.activeDateKey,
          game.elapsedMs,
        );
      }
      game.countedInStats = true;
      return;
    }

    const key = String(game.level);
    const entry = profile.stats[key] ?? { played: 0, won: 0, bestTimeMs: null };
    entry.played += 1;
    if (game.status === 'won') {
      entry.won += 1;
      entry.bestTimeMs =
        entry.bestTimeMs === null ? game.elapsedMs : Math.min(entry.bestTimeMs, game.elapsedMs);
      profile.highestLevel = Math.max(profile.highestLevel, Math.min(MAX_LEVEL, game.level + 1));
      profile.extendedStats = recordCampaignWin(profile.extendedStats, game.elapsedMs);
    } else {
      profile.extendedStats = recordCampaignLoss(profile.extendedStats);
    }
    profile.stats[key] = entry;
    game.countedInStats = true;
  }

  function stopAutoComplete(): void {
    if (autoCompleteTimer !== null) {
      window.clearTimeout(autoCompleteTimer);
      autoCompleteTimer = null;
    }
    autoCompleting = false;
  }

  function stopAutoFoundation(): void {
    if (autoFoundationTimer !== null) {
      window.clearTimeout(autoFoundationTimer);
      autoFoundationTimer = null;
    }
  }

  function pauseGame(): void {
    if (paused || profile.game.status !== 'playing') return;
    flushElapsedTime();
    stopAutoComplete();
    stopAutoFoundation();
    paused = true;
    timerAnchorMs = null;
    board.clearSelection();
    saveProfile(profile);
    renderAll();
    board.focusResumeButton();
    announce(i18n.t('srPaused'));
  }

  function resumeGame(): void {
    if (!paused) return;
    paused = false;
    if (profile.game.status === 'playing' && !document.hidden) {
      timerAnchorMs = Date.now();
    }
    renderAll();
    if (dialogs.getActiveDialog() === null) {
      pauseBtn.focus();
    }
    announce(i18n.t('srResumed'));
  }

  function togglePause(): void {
    if (paused) {
      resumeGame();
    } else {
      pauseGame();
    }
  }

  function scheduleAutoFoundation(): void {
    stopAutoFoundation();
    if (paused || autoCompleting || !settings.autoFoundation || profile.game.status !== 'playing') {
      return;
    }
    if (!findNextSafeFoundationMove(profile.game)) return;

    const executeOneSafeMove = (): boolean => {
      if (paused || autoCompleting || !settings.autoFoundation || profile.game.status !== 'playing') {
        return false;
      }
      const move = findNextSafeFoundationMove(profile.game);
      if (!move) return false;

      let card: number | undefined;
      let next: GameState | null = null;
      if (move.kind === 'waste') {
        card = profile.game.waste[profile.game.waste.length - 1];
        next = moveWasteToFoundation(profile.game);
      } else {
        const col = profile.game.tableau[move.col]!;
        card = col[col.length - 1]?.card;
        next = moveTableauToFoundation(profile.game, move.col);
      }

      if (!next || card === undefined) return false;

      const prevStatus = profile.game.status;
      flushElapsedTime();
      next.elapsedMs = profile.game.elapsedMs;
      profile.game = next;
      activeHint = null;
      recordStatsIfFinished();
      if (profile.game.status !== 'playing') {
        timerAnchorMs = null;
      }
      saveProfile(profile);
      renderAll();
      syncStatusDialogs();

      if (profile.game.status === 'won') {
        sound.play('win');
        announce(i18n.t('srWon'));
        return false;
      }
      sound.play('foundation', { rank: getRank(card) });
      if (prevStatus !== profile.game.status) {
        if (profile.game.status === 'stuck') {
          announce(i18n.t('srStuck'));
        } else if (profile.game.status === 'lost') {
          announce(i18n.t('srLost'));
        }
        return false;
      }
      announce(
        i18n.t('srMovedToFoundation', {
          card: i18n.cardName(card),
          suit: i18n.suitName(getSuit(card)),
        }),
      );
      return true;
    };

    if (isReducedMotionActive(settings.animations)) {
      let guard = 0;
      while (guard < 52 && executeOneSafeMove()) {
        guard += 1;
      }
      return;
    }

    const step = (): void => {
      autoFoundationTimer = null;
      if (!executeOneSafeMove()) return;
      if (
        !paused &&
        !autoCompleting &&
        settings.autoFoundation &&
        profile.game.status === 'playing' &&
        findNextSafeFoundationMove(profile.game)
      ) {
        autoFoundationTimer = window.setTimeout(step, 120);
      }
    };

    autoFoundationTimer = window.setTimeout(step, 120);
  }

  function startLevel(levelNumber: number, excludeSeed?: number): void {
    stopAutoComplete();
    stopAutoFoundation();
    paused = false;
    profile.daily.activeDateKey = null;
    profile.savedCampaignGame = null;
    const clamped = Math.max(1, Math.min(MAX_LEVEL, levelNumber));
    profile.currentLevel = clamped;
    profile.highestLevel = Math.max(profile.highestLevel, clamped);
    const key = String(clamped);
    const existing = profile.playedSeeds[key] ?? [];
    const picked = pickNextSeed(clamped, existing, excludeSeed);
    profile.playedSeeds[key] = picked.nextPlayedSeeds;
    profile.game = createGame(clamped, picked.seed);
    activeHint = null;
    timerAnchorMs = document.hidden ? null : Date.now();
    dialogs.closeAll();
    board.clearSelection();
    saveProfile(profile);
    renderAll();
    syncStatusDialogs();
  }

  function startDailyChallenge(): void {
    stopAutoComplete();
    stopAutoFoundation();
    flushElapsedTime();
    paused = false;
    if (!isDailyMode()) {
      profile.savedCampaignGame = cloneGameState(profile.game);
    }
    const todayDateKey = formatLocalDateKey(new Date());
    profile.daily.activeDateKey = todayDateKey;
    profile.game = createDailyGame(todayDateKey);
    activeHint = null;
    timerAnchorMs = document.hidden ? null : Date.now();
    dialogs.closeAll();
    board.clearSelection();
    saveProfile(profile);
    renderAll();
    syncStatusDialogs();
    announce(i18n.t('srDailyStarted', { date: todayDateKey }));
  }

  function retryDailyChallenge(): void {
    stopAutoComplete();
    stopAutoFoundation();
    paused = false;
    const dateKey = profile.daily.activeDateKey ?? formatLocalDateKey(new Date());
    profile.daily.activeDateKey = dateKey;
    profile.game = createDailyGame(dateKey);
    activeHint = null;
    timerAnchorMs = document.hidden ? null : Date.now();
    dialogs.closeAll();
    board.clearSelection();
    saveProfile(profile);
    renderAll();
    syncStatusDialogs();
  }

  function returnToCampaign(): void {
    stopAutoComplete();
    stopAutoFoundation();
    paused = false;
    if (profile.savedCampaignGame) {
      profile.game = cloneGameState(profile.savedCampaignGame);
      profile.savedCampaignGame = null;
    } else {
      const key = String(profile.currentLevel);
      const existing = profile.playedSeeds[key] ?? [];
      const picked = pickNextSeed(profile.currentLevel, existing);
      profile.playedSeeds[key] = picked.nextPlayedSeeds;
      profile.game = createGame(profile.currentLevel, picked.seed);
    }
    profile.daily.activeDateKey = null;
    activeHint = null;
    timerAnchorMs = profile.game.status === 'playing' && !document.hidden ? Date.now() : null;
    dialogs.closeAll();
    board.clearSelection();
    saveProfile(profile);
    renderAll();
    syncStatusDialogs();
    announce(i18n.t('srReturnedToCampaign', { level: profile.game.level }));
  }

  function applyNextState(
    next: GameState | null,
    options: { triggerAutoFoundation?: boolean } = {},
  ): boolean {
    if (!next) return false;
    stopAutoFoundation();
    const prevStatus = profile.game.status;
    flushElapsedTime();
    next.elapsedMs = profile.game.elapsedMs;
    profile.game = next;
    activeHint = null;
    requestPersistentStorageOnce();
    recordStatsIfFinished();
    if (profile.game.status !== 'playing') {
      paused = false;
      timerAnchorMs = null;
    }
    saveProfile(profile);
    renderAll();
    syncStatusDialogs();

    if (prevStatus !== profile.game.status) {
      if (profile.game.status === 'won') {
        announce(i18n.t('srWon'));
      } else if (profile.game.status === 'stuck') {
        announce(i18n.t('srStuck'));
      } else if (profile.game.status === 'lost') {
        announce(i18n.t('srLost'));
      }
    }

    if (options.triggerAutoFoundation && profile.game.status === 'playing') {
      scheduleAutoFoundation();
    }
    return true;
  }

  function runAutoComplete(): void {
    if (paused || autoCompleting || !canAutoComplete(profile.game)) return;
    stopAutoFoundation();
    autoCompleting = true;
    activeHint = null;
    board.clearSelection();
    announce(i18n.t('srAutoComplete'));
    renderAll();

    const reduced = isReducedMotionActive(settings.animations);
    if (reduced) {
      sound.play('auto-complete');
    }

    const step = (): void => {
      if (!autoCompleting) return;
      const move = nextAutoCompleteMove(profile.game);
      if (!move) {
        stopAutoComplete();
        saveProfile(profile);
        renderAll();
        syncStatusDialogs();
        return;
      }
      flushElapsedTime();
      const next = moveTableauToFoundation(profile.game, move.fromCol);
      if (!next) {
        stopAutoComplete();
        saveProfile(profile);
        renderAll();
        return;
      }
      next.elapsedMs = profile.game.elapsedMs;
      profile.game = next;
      recordStatsIfFinished();
      if (profile.game.status === 'won') {
        stopAutoComplete();
        timerAnchorMs = null;
        sound.play('win');
        announce(i18n.t('srWon'));
        saveProfile(profile);
        renderAll();
        syncStatusDialogs();
        return;
      }
      if (!reduced) {
        sound.play('auto-complete', { rank: getRank(move.card) });
      }
      saveProfile(profile);
      renderAll();
      if (isReducedMotionActive(settings.animations)) {
        step();
      } else {
        autoCompleteTimer = window.setTimeout(step, 35);
      }
    };

    step();
  }

  function syncStatusDialogs(): void {
    const dailyDateKey = profile.daily.activeDateKey;
    if (profile.game.status === 'won') {
      if (dailyDateKey !== null) {
        dialogs.openDailyWon(profile.game, dailyDateKey, profile.daily);
      } else {
        dialogs.openWon(profile.game);
      }
    } else if (profile.game.status === 'lost') {
      if (dailyDateKey !== null) {
        dialogs.openDailyLost(profile.game, dailyDateKey);
      } else {
        dialogs.openLost(profile.game);
      }
    } else if (profile.game.status === 'stuck') {
      dialogs.openStuck(profile.game.undosLeft);
    }
  }

  function openMenuDialog(): void {
    dialogs.openMenu(
      profile.game,
      getMenuDailyInfo(),
      installController.getState(),
      updateController.getState(),
    );
  }

  function triggerStockDraw(): void {
    if (paused || autoCompleting || profile.game.status !== 'playing') return;
    const prev = profile.game;
    const wasDraw = canDrawStock(prev);
    const next = drawOrRecycleStock(prev);
    if (applyNextState(next, { triggerAutoFoundation: true })) {
      if (wasDraw) {
        sound.play('stock-draw');
        const topWaste = profile.game.waste[profile.game.waste.length - 1];
        if (topWaste !== undefined && profile.game.status === 'playing') {
          announce(i18n.t('srStockDrawn', { card: i18n.cardName(topWaste) }));
        }
      } else {
        sound.play('stock-recycle');
        if (profile.game.status === 'playing') {
          announce(i18n.t('srStockRecycled'));
        }
      }
    }
  }

  const board = createBoardView({
    i18n,
    isReducedMotion() {
      return isReducedMotionActive(settings.animations);
    },
    isTapToMove() {
      return settings.tapToMove;
    },
    onStockClick() {
      triggerStockDraw();
    },
    onWasteToFoundation() {
      if (paused) return;
      const card = profile.game.waste[profile.game.waste.length - 1];
      const next = moveWasteToFoundation(profile.game);
      if (applyNextState(next, { triggerAutoFoundation: true }) && card !== undefined) {
        if (profile.game.status === 'won') {
          sound.play('win');
        } else {
          sound.play('foundation', { rank: getRank(card) });
          if (profile.game.status === 'playing') {
            announce(
              i18n.t('srMovedToFoundation', {
                card: i18n.cardName(card),
                suit: i18n.suitName(getSuit(card)),
              }),
            );
          }
        }
      }
    },
    onWasteToTableau(toCol) {
      if (paused) return;
      const card = profile.game.waste[profile.game.waste.length - 1];
      const next = moveWasteToTableau(profile.game, toCol);
      if (applyNextState(next, { triggerAutoFoundation: true }) && card !== undefined) {
        sound.play('card-move');
        if (profile.game.status === 'playing') {
          announce(i18n.t('srMovedToTableau', { card: i18n.cardName(card), col: toCol + 1 }));
        }
      }
    },
    onTableauToFoundation(fromCol) {
      if (paused) return;
      const col = profile.game.tableau[fromCol]!;
      const card = col[col.length - 1]?.card;
      const willFlip = col.length >= 2 && !col[col.length - 2]!.faceUp;
      const flippedCard = willFlip ? col[col.length - 2]!.card : undefined;
      const next = moveTableauToFoundation(profile.game, fromCol);
      if (applyNextState(next, { triggerAutoFoundation: true }) && card !== undefined) {
        if (profile.game.status === 'won') {
          sound.play('win');
        } else {
          sound.play('foundation', { rank: getRank(card) });
          if (willFlip) {
            window.setTimeout(() => sound.play('card-flip'), 65);
          }
          if (profile.game.status === 'playing') {
            const baseMsg = i18n.t('srMovedToFoundation', {
              card: i18n.cardName(card),
              suit: i18n.suitName(getSuit(card)),
            });
            announce(
              flippedCard !== undefined
                ? `${baseMsg}. ${i18n.t('srCardFlipped', { card: i18n.cardName(flippedCard) })}`
                : baseMsg,
            );
          }
        }
      }
    },
    onTableauToTableau(fromCol, cardIndex, toCol) {
      if (paused) return;
      const col = profile.game.tableau[fromCol]!;
      const card = col[cardIndex]?.card;
      const willFlip = cardIndex > 0 && !col[cardIndex - 1]!.faceUp;
      const flippedCard = willFlip ? col[cardIndex - 1]!.card : undefined;
      const next = moveTableauToTableau(profile.game, fromCol, cardIndex, toCol);
      if (applyNextState(next, { triggerAutoFoundation: true }) && card !== undefined) {
        sound.play('card-move');
        if (willFlip) {
          window.setTimeout(() => sound.play('card-flip'), 65);
        }
        if (profile.game.status === 'playing') {
          const baseMsg = i18n.t('srMovedToTableau', {
            card: i18n.cardName(card),
            col: toCol + 1,
          });
          announce(
            flippedCard !== undefined
              ? `${baseMsg}. ${i18n.t('srCardFlipped', { card: i18n.cardName(flippedCard) })}`
              : baseMsg,
          );
        }
      }
    },
    onAutoComplete() {
      runAutoComplete();
    },
    onResume() {
      resumeGame();
    },
    onInvalidDrop() {
      sound.play('invalid-drop');
      announce(i18n.t('srInvalidMove'));
    },
    onSelectionChange(selectedCard) {
      if (selectedCard !== null) {
        announce(i18n.t('srCardSelected', { card: i18n.cardName(selectedCard) }));
      } else {
        announce(i18n.t('srSelectionCleared'));
      }
    },
  });

  const dialogs = createDialogManager({
    i18n,
    onCloseMenu() {
      dialogs.closeAll();
    },
    onOpenSettings() {
      dialogs.openSettings(settings);
    },
    onCloseSettings(returnToMenu) {
      if (returnToMenu) {
        openMenuDialog();
      } else {
        dialogs.closeAll();
      }
    },
    onUpdateSettings(patch) {
      const prevLocale = i18n.getLocale();
      settings = applySettingsPatch(profile, patch);
      if (patch.tapToMove === true) {
        board.clearSelection();
      }
      if (patch.autoFoundation === false) {
        stopAutoFoundation();
      }
      applyDocumentSettings();
      saveProfile(profile);
      renderAll();
      if (
        prevLocale !== i18n.getLocale() ||
        'soundEnabled' in patch ||
        'animations' in patch ||
        'language' in patch ||
        'tapToMove' in patch ||
        'autoFoundation' in patch ||
        'leftHanded' in patch ||
        'theme' in patch ||
        'tableColor' in patch ||
        'cardBack' in patch
      ) {
        dialogs.refreshSettings(settings);
      }
    },
    onVolumePreview() {
      sound.play('hint');
    },
    onOpenStats() {
      dialogs.openStats(profile.stats, profile.extendedStats, profile.daily, profile.currentLevel);
    },
    onCloseStats(returnToMenu) {
      if (returnToMenu) {
        openMenuDialog();
      } else {
        dialogs.closeAll();
      }
    },
    onOpenHowToPlay() {
      dialogs.openHowToPlay(true);
    },
    onCloseHowToPlay(returnToMenu) {
      if (!settings.tutorialSeen) {
        settings = applySettingsPatch(profile, { tutorialSeen: true });
        saveProfile(profile);
      }
      if (returnToMenu) {
        openMenuDialog();
      } else {
        dialogs.closeAll();
      }
    },
    onStartDaily() {
      startDailyChallenge();
    },
    onBackToCampaign() {
      returnToCampaign();
    },
    onRetryDaily() {
      retryDailyChallenge();
    },
    onExportBackup() {
      persistNow();
      const json = serializeBackup(profile);
      const filename = formatBackupFilename(new Date());
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      dialogs.showToast(i18n.t('toastBackupExported'));
    },
    onImportBackupFile(file) {
      void file
        .text()
        .then((text) => {
          const parsed = parseBackupJson(text);
          if (!parsed) {
            const msg = i18n.t('toastBackupInvalid');
            dialogs.showToast(msg);
            announce(msg);
            return;
          }
          pendingImportProfile = parsed;
          const preview: ImportPreviewInfo = {
            level: parsed.game.level,
            moves: parsed.game.moves,
            totalPlayed: getTotalPlayed(parsed),
          };
          dialogs.openConfirmImport(preview);
        })
        .catch(() => {
          const msg = i18n.t('toastBackupInvalid');
          dialogs.showToast(msg);
          announce(msg);
        });
    },
    onConfirmImportBackup() {
      if (!pendingImportProfile) {
        dialogs.openSettings(settings);
        return;
      }
      stopAutoComplete();
      stopAutoFoundation();
      paused = false;
      profile = pendingImportProfile;
      pendingImportProfile = null;
      settings = readSettings(profile.settings);
      applyDocumentSettings();
      activeHint = null;
      timerAnchorMs = profile.game.status === 'playing' && !document.hidden ? Date.now() : null;
      saveProfile(profile);
      dialogs.closeAll();
      board.clearSelection();
      renderAll();
      syncStatusDialogs();
      const msg = i18n.t('toastBackupImported');
      dialogs.showToast(msg);
      announce(msg);
    },
    onCancelImportBackup() {
      pendingImportProfile = null;
      dialogs.openSettings(settings);
    },
    onRequestRestart() {
      dialogs.openConfirmRestart(isDailyMode() ? 0 : profile.game.moves);
    },
    onConfirmRestart() {
      stopAutoComplete();
      stopAutoFoundation();
      flushElapsedTime();
      paused = false;
      const restarted = restartSameDeal(profile);
      profile = restarted.profile;
      activeHint = null;
      timerAnchorMs = document.hidden ? null : Date.now();
      dialogs.closeAll();
      board.clearSelection();
      saveProfile(profile);
      renderAll();
      syncStatusDialogs();
      const msg = i18n.t('toastRestarted');
      dialogs.showToast(msg);
      announce(msg);
    },
    onCancelRestart() {
      openMenuDialog();
    },
    onRequestGiveUp() {
      dialogs.openConfirmGiveUp(isDailyMode());
    },
    onConfirmGiveUp() {
      stopAutoComplete();
      stopAutoFoundation();
      flushElapsedTime();
      paused = false;
      profile.game = giveUp(profile.game);
      recordStatsIfFinished();
      timerAnchorMs = null;
      saveProfile(profile);
      dialogs.closeAll();
      renderAll();
      announce(i18n.t('srLost'));
      syncStatusDialogs();
    },
    onCancelGiveUp() {
      openMenuDialog();
    },
    onRequestDeleteProfile() {
      dialogs.openConfirmDeleteProfile();
    },
    onConfirmDeleteProfile() {
      stopAutoComplete();
      stopAutoFoundation();
      paused = false;
      deleteSolitaireProfile();
      profile = createFreshProfile();
      settings = applySettingsPatch(profile, { tutorialSeen: true });
      applyDocumentSettings();
      saveProfile(profile);
      activeHint = null;
      timerAnchorMs = document.hidden ? null : Date.now();
      dialogs.closeAll();
      board.clearSelection();
      renderAll();
      syncStatusDialogs();
    },
    onCancelDeleteProfile() {
      openMenuDialog();
    },
    onStuckUndo() {
      stopAutoFoundation();
      const undone = applyUndo(profile.game);
      if (undone) {
        dialogs.closeAll();
        if (applyNextState(undone)) {
          sound.play('card-move');
          announce(i18n.t('srUndo'));
        }
      }
    },
    onStuckGiveUp() {
      stopAutoFoundation();
      flushElapsedTime();
      paused = false;
      profile.game = giveUp(profile.game);
      recordStatsIfFinished();
      timerAnchorMs = null;
      saveProfile(profile);
      dialogs.closeAll();
      renderAll();
      announce(i18n.t('srLost'));
      syncStatusDialogs();
    },
    onNextLevel() {
      startLevel(Math.min(MAX_LEVEL, profile.currentLevel + 1));
    },
    onRetryLevel() {
      startLevel(profile.currentLevel, profile.game.seed);
    },
    onPreviousLevel() {
      startLevel(Math.max(1, profile.currentLevel - 1));
    },
    onInstallClick() {
      void installController.triggerInstall();
    },
    onCheckUpdates() {
      void updateController.checkForUpdates(true, 'manual');
    },
    onApplyUpdate() {
      void updateController.applyUpdate(() => {
        persistNow();
      });
    },
    onDismissUpdatePrompt() {
      const versionKey = getUpdatePromptVersionKey(updateController.getState().availableVersion);
      sessionDismissedVersions.add(versionKey);
      writeDismissedUpdateVersion(window.localStorage, versionKey);
      dialogs.closeAll();
    },
  });

  function renderHud(): void {
    const game = profile.game;
    const installState = installController.getState();
    const updateState = updateController.getState();

    hudLevel.textContent =
      profile.daily.activeDateKey !== null
        ? i18n.t('hudDaily', { date: profile.daily.activeDateKey })
        : i18n.t('hudLevel', {
            level: game.level,
            name: i18n.levelName(game.level),
          });
    hudTime.textContent = formatDuration(game.elapsedMs);
    hudMoves.textContent = i18n.moves(game.moves);

    if (game.passes !== null) {
      const remaining = Math.max(0, game.passes - game.pass + 1);
      hudPasses.hidden = false;
      hudPasses.textContent = i18n.t('hudPasses', { remaining });
      hudPasses.title = i18n.t('hudPassesTitle', { pass: game.pass, passes: game.passes });
    } else {
      hudPasses.hidden = true;
    }

    hintBtn.textContent = i18n.t('btnHint', { count: game.hintsLeft });
    hintBtn.disabled = paused || autoCompleting || game.status !== 'playing' || game.hintsLeft <= 0;

    undoBtn.textContent = i18n.t('btnUndo', { count: game.undosLeft });
    undoBtn.disabled =
      paused ||
      autoCompleting ||
      (game.status !== 'playing' && game.status !== 'stuck') ||
      game.undosLeft <= 0 ||
      game.history.length === 0;

    const pauseLabel = paused ? i18n.t('btnResumeLabel') : i18n.t('btnPauseLabel');
    pauseBtn.textContent = paused ? '▶' : '⏸';
    pauseBtn.setAttribute('aria-label', pauseLabel);
    pauseBtn.title = pauseLabel;
    pauseBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
    pauseBtn.disabled = game.status !== 'playing';

    installTopBtn.textContent = i18n.t('btnInstall');
    installTopBtn.hidden = !installState.canPromptInstall;

    menuLabel.textContent = i18n.t('btnMenu');
    menuBadge.setAttribute('aria-label', i18n.t('menuUpdateBadgeLabel'));
    menuBadge.hidden = updateState.status !== 'available';
  }

  function renderAll(): void {
    renderHud();
    board.render(profile.game, activeHint, {
      autoCompleting,
      paused,
      leftHanded: settings.leftHanded,
    });
  }

  installController.subscribe(() => {
    renderHud();
    dialogs.refreshMenu(
      profile.game,
      getMenuDailyInfo(),
      installController.getState(),
      updateController.getState(),
    );
  });

  function maybeShowOrRefreshUpdatePrompt(updateState: UpdateViewState): void {
    const activeDialog = dialogs.getActiveDialog();
    if (activeDialog === 'update-prompt') {
      if (updateState.status === 'available') {
        dialogs.refreshUpdatePrompt(updateState);
      } else if (updateState.status !== 'checking') {
        dialogs.closeAll();
      }
      return;
    }
    if (activeDialog !== null || paused || autoCompleting) {
      return;
    }
    if (
      shouldShowUpdatePrompt(
        updateState,
        readDismissedUpdateVersion(window.localStorage),
        sessionDismissedVersions,
      )
    ) {
      dialogs.openUpdatePrompt(updateState);
    }
  }

  updateController.subscribe((updateState) => {
    renderHud();
    dialogs.refreshMenu(
      profile.game,
      getMenuDailyInfo(),
      installController.getState(),
      updateState,
    );
    maybeShowOrRefreshUpdatePrompt(updateState);
  });

  window.addEventListener('languagechange', () => {
    if (settings.language === 'system') {
      applyDocumentSettings();
      renderAll();
      if (dialogs.getActiveDialog() === 'menu') {
        dialogs.refreshMenu(
          profile.game,
          getMenuDailyInfo(),
          installController.getState(),
          updateController.getState(),
        );
      } else if (dialogs.getActiveDialog() === 'settings') {
        dialogs.refreshSettings(settings);
      } else if (dialogs.getActiveDialog() === 'stats') {
        dialogs.refreshStats(
          profile.stats,
          profile.extendedStats,
          profile.daily,
          profile.currentLevel,
        );
      } else if (dialogs.getActiveDialog() === 'update-prompt') {
        dialogs.refreshUpdatePrompt(updateController.getState());
      }
    }
  });

  function triggerHint(): void {
    if (paused || autoCompleting || profile.game.status !== 'playing' || profile.game.hintsLeft <= 0) {
      return;
    }
    if (activeHint) return;
    const hint = findHint(profile.game);
    if (!hint) {
      const msg = i18n.t('toastNoHint');
      dialogs.showToast(msg);
      announce(msg);
      return;
    }
    flushElapsedTime();
    profile.game.hintsLeft -= 1;
    activeHint = hint;
    board.clearSelection();
    sound.play('hint');
    saveProfile(profile);
    renderAll();

    if (hint.kind === 'stock') {
      announce(i18n.t('srHintStock'));
    } else if (hint.kind === 'tableau-to-foundation' || hint.kind === 'waste-to-foundation') {
      announce(
        i18n.t('srHintToFoundation', {
          card: i18n.cardName(hint.card),
          suit: i18n.suitName(hint.suit),
        }),
      );
    } else {
      announce(
        i18n.t('srHintToTableau', {
          card: i18n.cardName(hint.card),
          col: hint.toCol + 1,
        }),
      );
    }
  }

  function triggerUndo(): void {
    if (paused || autoCompleting) return;
    stopAutoFoundation();
    const undone = applyUndo(profile.game);
    if (undone) {
      dialogs.closeAll();
      if (applyNextState(undone)) {
        sound.play('card-move');
        announce(i18n.t('srUndo'));
      }
    }
  }

  hintBtn.addEventListener('click', () => {
    triggerHint();
  });

  undoBtn.addEventListener('click', () => {
    triggerUndo();
  });

  pauseBtn.addEventListener('click', () => {
    togglePause();
  });

  menuBtn.addEventListener('click', () => {
    persistNow();
    renderHud();
    openMenuDialog();
  });

  document.addEventListener('keydown', (event) => {
    const activeDialog = dialogs.getActiveDialog();

    if (event.key === 'Escape') {
      if (activeDialog !== null) {
        if (dialogs.handleEscape()) {
          event.preventDefault();
        }
      } else if (paused) {
        resumeGame();
        event.preventDefault();
      } else if (board.hasSelection()) {
        board.clearSelection();
        announce(i18n.t('srSelectionCleared'));
        event.preventDefault();
      }
      return;
    }

    if (isFormControl(event.target)) return;

    const key = event.key.toLowerCase();

    // M toggles Menu (open when no dialog, close when menu dialog is open)
    if (key === 'm' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (event.repeat) return;
      if (activeDialog === null) {
        persistNow();
        renderHud();
        openMenuDialog();
        event.preventDefault();
      } else if (activeDialog === 'menu') {
        dialogs.closeAll();
        event.preventDefault();
      }
      return;
    }

    if (activeDialog !== null) return;

    // P toggles Pause / Resume
    if (key === 'p' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (event.repeat) return;
      if (paused || profile.game.status === 'playing') {
        togglePause();
        event.preventDefault();
      }
      return;
    }

    if (paused) return;

    // Ctrl+Z / Cmd+Z / Z -> Undo
    if (key === 'z' && !event.altKey && !event.shiftKey) {
      if (event.repeat) return;
      triggerUndo();
      event.preventDefault();
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) return;

    // H -> Hint
    if (key === 'h') {
      if (event.repeat) return;
      triggerHint();
      event.preventDefault();
      return;
    }

    // D -> Draw / recycle stock
    if (key === 'd') {
      if (event.repeat) return;
      triggerStockDraw();
      event.preventDefault();
      return;
    }

    // Space -> Draw / recycle stock ONLY when focus is on body or board background
    if (event.key === ' ' || event.code === 'Space') {
      const isBackgroundFocus =
        event.target === document.body ||
        event.target === document.documentElement ||
        board.isBackgroundElement(event.target);
      if (isBackgroundFocus) {
        if (!event.repeat) {
          triggerStockDraw();
        }
        event.preventDefault();
      }
      return;
    }

    // A -> Auto-complete when available
    if (key === 'a') {
      if (event.repeat) return;
      if (!autoCompleting && canAutoComplete(profile.game)) {
        runAutoComplete();
        event.preventDefault();
      }
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      persistNow();
      timerAnchorMs = null;
    } else if (!paused && profile.game.status === 'playing') {
      timerAnchorMs = Date.now();
    }
  });

  window.addEventListener('pagehide', () => {
    persistNow();
  });
  window.addEventListener('beforeunload', () => {
    persistNow();
  });

  window.setInterval(() => {
    if (!paused && profile.game.status === 'playing' && !document.hidden) {
      flushElapsedTime();
      hudTime.textContent = formatDuration(profile.game.elapsedMs);
    }
  }, 500);

  shell.append(topbar, board.viewport, dialogs.root, dialogs.toastContainer, announcer);
  appRoot.appendChild(shell);

  renderAll();
  syncStatusDialogs();

  if (loaded.recoveredFromBroken) {
    dialogs.showToast(i18n.t('toastBrokenSave'));
  }

  const justUpdatedVersion = updateController.consumeJustUpdatedVersion();
  if (justUpdatedVersion) {
    dialogs.showToast(i18n.t('toastUpdated', { version: justUpdatedVersion }));
  }

  if (dialogs.getActiveDialog() === null && shouldShowInitialTutorial(loaded)) {
    settings = applySettingsPatch(profile, { tutorialSeen: true });
    saveProfile(profile);
    dialogs.openHowToPlay(false);
  }

  maybeShowOrRefreshUpdatePrompt(updateController.getState());
}

bootstrap();
