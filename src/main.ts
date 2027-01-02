import './styles/main.css';
import { createSoundController } from './audio/sound';
import { MAX_LEVEL, pickNextSeed } from './game/levels';
import {
  applyUndo,
  canAutoComplete,
  canDrawStock,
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
import { getRank, getSuit, type GameState, type HintMove } from './game/types';
import { createI18n, resolveLocale } from './i18n';
import { createInstallController } from './pwa/install';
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
} from './storage/save';
import { createBoardView } from './ui/board';
import { createDialogManager, type ImportPreviewInfo } from './ui/dialogs';
import { formatDuration } from './ui/format';

function isReducedMotionActive(setting: AnimationSetting): boolean {
  if (setting === 'reduced') return true;
  if (setting === 'full') return false;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function getTotalPlayed(profile: SaveProfile): number {
  let total = 0;
  for (const entry of Object.values(profile.stats)) {
    total += entry.played;
  }
  return total;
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
  let autoCompleting = false;
  let autoCompleteTimer: number | null = null;
  let timerAnchorMs: number | null =
    profile.game.status === 'playing' && !document.hidden ? Date.now() : null;
  let persistRequested = false;
  let pendingImportProfile: SaveProfile | null = null;
  let lastAnnouncement = '';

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
    const metaDesc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (metaDesc) {
      metaDesc.content = i18n.t('appDescription');
    }
    sound.setConfig(settings.soundEnabled, settings.soundVolume);
  }

  applyDocumentSettings();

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

  actionsGroup.append(hintBtn, undoBtn, installTopBtn, menuBtn);
  topbar.append(infoGroup, actionsGroup);

  function flushElapsedTime(): void {
    if (profile.game.status !== 'playing' || document.hidden) {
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

  function recordStatsIfFinished(): void {
    const game = profile.game;
    if (game.countedInStats) return;
    if (game.status !== 'won' && game.status !== 'lost') return;
    const key = String(game.level);
    const entry = profile.stats[key] ?? { played: 0, won: 0, bestTimeMs: null };
    entry.played += 1;
    if (game.status === 'won') {
      entry.won += 1;
      entry.bestTimeMs =
        entry.bestTimeMs === null ? game.elapsedMs : Math.min(entry.bestTimeMs, game.elapsedMs);
      profile.highestLevel = Math.max(profile.highestLevel, Math.min(MAX_LEVEL, game.level + 1));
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

  function startLevel(levelNumber: number, excludeSeed?: number): void {
    stopAutoComplete();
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

  function applyNextState(next: GameState | null): boolean {
    if (!next) return false;
    const prevStatus = profile.game.status;
    flushElapsedTime();
    next.elapsedMs = profile.game.elapsedMs;
    profile.game = next;
    activeHint = null;
    requestPersistentStorageOnce();
    recordStatsIfFinished();
    if (profile.game.status !== 'playing') {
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
    return true;
  }

  function runAutoComplete(): void {
    if (autoCompleting || !canAutoComplete(profile.game)) return;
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
    if (profile.game.status === 'won') {
      dialogs.openWon(profile.game);
    } else if (profile.game.status === 'lost') {
      dialogs.openLost(profile.game);
    } else if (profile.game.status === 'stuck') {
      dialogs.openStuck(profile.game.undosLeft);
    }
  }

  function openMenuDialog(): void {
    dialogs.openMenu(
      profile.game,
      profile.stats,
      installController.getState(),
      updateController.getState(),
    );
  }

  const board = createBoardView({
    i18n,
    isReducedMotion() {
      return isReducedMotionActive(settings.animations);
    },
    onStockClick() {
      const prev = profile.game;
      const wasDraw = canDrawStock(prev);
      const next = drawOrRecycleStock(prev);
      if (applyNextState(next)) {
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
    },
    onWasteToFoundation() {
      const card = profile.game.waste[profile.game.waste.length - 1];
      const next = moveWasteToFoundation(profile.game);
      if (applyNextState(next) && card !== undefined) {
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
      const card = profile.game.waste[profile.game.waste.length - 1];
      const next = moveWasteToTableau(profile.game, toCol);
      if (applyNextState(next) && card !== undefined) {
        sound.play('card-move');
        if (profile.game.status === 'playing') {
          announce(i18n.t('srMovedToTableau', { card: i18n.cardName(card), col: toCol + 1 }));
        }
      }
    },
    onTableauToFoundation(fromCol) {
      const col = profile.game.tableau[fromCol]!;
      const card = col[col.length - 1]?.card;
      const willFlip = col.length >= 2 && !col[col.length - 2]!.faceUp;
      const flippedCard = willFlip ? col[col.length - 2]!.card : undefined;
      const next = moveTableauToFoundation(profile.game, fromCol);
      if (applyNextState(next) && card !== undefined) {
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
      const col = profile.game.tableau[fromCol]!;
      const card = col[cardIndex]?.card;
      const willFlip = cardIndex > 0 && !col[cardIndex - 1]!.faceUp;
      const flippedCard = willFlip ? col[cardIndex - 1]!.card : undefined;
      const next = moveTableauToTableau(profile.game, fromCol, cardIndex, toCol);
      if (applyNextState(next) && card !== undefined) {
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
      applyDocumentSettings();
      saveProfile(profile);
      renderAll();
      if (
        prevLocale !== i18n.getLocale() ||
        'soundEnabled' in patch ||
        'animations' in patch ||
        'language' in patch
      ) {
        dialogs.refreshSettings(settings);
      }
    },
    onVolumePreview() {
      sound.play('hint');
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
      dialogs.openConfirmRestart(profile.game.moves);
    },
    onConfirmRestart() {
      stopAutoComplete();
      flushElapsedTime();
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
      dialogs.openConfirmGiveUp();
    },
    onConfirmGiveUp() {
      stopAutoComplete();
      flushElapsedTime();
      profile.game = giveUp(profile.game);
      recordStatsIfFinished();
      timerAnchorMs = null;
      saveProfile(profile);
      dialogs.closeAll();
      renderAll();
      announce(i18n.t('srLost'));
      dialogs.openLost(profile.game);
    },
    onCancelGiveUp() {
      openMenuDialog();
    },
    onRequestDeleteProfile() {
      dialogs.openConfirmDeleteProfile();
    },
    onConfirmDeleteProfile() {
      stopAutoComplete();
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
      flushElapsedTime();
      profile.game = giveUp(profile.game);
      recordStatsIfFinished();
      timerAnchorMs = null;
      saveProfile(profile);
      dialogs.closeAll();
      renderAll();
      announce(i18n.t('srLost'));
      dialogs.openLost(profile.game);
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
      void updateController.checkForUpdates(true);
    },
    onApplyUpdate() {
      void updateController.applyUpdate(() => {
        persistNow();
      });
    },
  });

  function renderHud(): void {
    const game = profile.game;
    const installState = installController.getState();
    const updateState = updateController.getState();

    hudLevel.textContent = i18n.t('hudLevel', {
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
    hintBtn.disabled = autoCompleting || game.status !== 'playing' || game.hintsLeft <= 0;

    undoBtn.textContent = i18n.t('btnUndo', { count: game.undosLeft });
    undoBtn.disabled =
      autoCompleting ||
      (game.status !== 'playing' && game.status !== 'stuck') ||
      game.undosLeft <= 0 ||
      game.history.length === 0;

    installTopBtn.textContent = i18n.t('btnInstall');
    installTopBtn.hidden = !installState.canPromptInstall;

    menuLabel.textContent = i18n.t('btnMenu');
    menuBadge.setAttribute('aria-label', i18n.t('menuUpdateBadgeLabel'));
    menuBadge.hidden = updateState.status !== 'available';
  }

  function renderAll(): void {
    renderHud();
    board.render(profile.game, activeHint, autoCompleting);
  }

  installController.subscribe(() => {
    renderHud();
    dialogs.refreshMenu(
      profile.game,
      profile.stats,
      installController.getState(),
      updateController.getState(),
    );
  });

  updateController.subscribe(() => {
    renderHud();
    dialogs.refreshMenu(
      profile.game,
      profile.stats,
      installController.getState(),
      updateController.getState(),
    );
  });

  window.addEventListener('languagechange', () => {
    if (settings.language === 'system') {
      applyDocumentSettings();
      renderAll();
      if (dialogs.getActiveDialog() === 'menu') {
        dialogs.refreshMenu(
          profile.game,
          profile.stats,
          installController.getState(),
          updateController.getState(),
        );
      } else if (dialogs.getActiveDialog() === 'settings') {
        dialogs.refreshSettings(settings);
      }
    }
  });

  hintBtn.addEventListener('click', () => {
    if (autoCompleting || profile.game.status !== 'playing' || profile.game.hintsLeft <= 0) return;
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
  });

  undoBtn.addEventListener('click', () => {
    if (autoCompleting) return;
    const undone = applyUndo(profile.game);
    if (undone) {
      dialogs.closeAll();
      if (applyNextState(undone)) {
        sound.play('card-move');
        announce(i18n.t('srUndo'));
      }
    }
  });

  menuBtn.addEventListener('click', () => {
    persistNow();
    renderHud();
    openMenuDialog();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (dialogs.getActiveDialog() !== null) {
        if (dialogs.handleEscape()) {
          event.preventDefault();
        }
      } else if (board.hasSelection()) {
        board.clearSelection();
        announce(i18n.t('srSelectionCleared'));
        event.preventDefault();
      }
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      persistNow();
      timerAnchorMs = null;
    } else if (profile.game.status === 'playing') {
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
    if (profile.game.status === 'playing' && !document.hidden) {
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
}

bootstrap();
