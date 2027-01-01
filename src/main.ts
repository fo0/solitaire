import './styles/main.css';
import { getLevel, MAX_LEVEL, pickNextSeed } from './game/levels';
import {
  applyUndo,
  canAutoComplete,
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
import type { GameState, HintMove } from './game/types';
import { createInstallController } from './pwa/install';
import { createUpdateController } from './pwa/updater';
import {
  createFreshProfile,
  deleteSolitaireProfile,
  loadProfile,
  saveProfile,
  type SaveProfile,
} from './storage/save';
import { createBoardView } from './ui/board';
import { createDialogManager } from './ui/dialogs';
import { formatDuration } from './ui/format';

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function bootstrap(): void {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

  const loaded = loadProfile();
  let profile: SaveProfile = loaded.profile;

  let activeHint: HintMove | null = null;
  let autoCompleting = false;
  let autoCompleteTimer: number | null = null;
  let timerAnchorMs: number | null =
    profile.game.status === 'playing' && !document.hidden ? Date.now() : null;
  let persistRequested = false;

  const installController = createInstallController();
  const updateController = createUpdateController();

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
  installTopBtn.textContent = 'Installieren';
  installTopBtn.hidden = true;
  installTopBtn.addEventListener('click', () => {
    void installController.triggerInstall();
  });

  const menuBtn = document.createElement('button');
  menuBtn.type = 'button';
  menuBtn.className = 'btn';
  menuBtn.dataset.testid = 'btn-menu';
  const menuLabel = document.createElement('span');
  menuLabel.textContent = 'Menü';
  const menuBadge = document.createElement('span');
  menuBadge.className = 'menu-update-badge';
  menuBadge.dataset.testid = 'menu-update-badge';
  menuBadge.textContent = '!';
  menuBadge.setAttribute('aria-label', 'Update verfügbar');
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

  function applyNextState(next: GameState | null): void {
    if (!next) return;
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
  }

  function runAutoComplete(): void {
    if (autoCompleting || !canAutoComplete(profile.game)) return;
    autoCompleting = true;
    activeHint = null;
    board.clearSelection();
    renderAll();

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
        saveProfile(profile);
        renderAll();
        syncStatusDialogs();
        return;
      }
      saveProfile(profile);
      renderAll();
      if (prefersReducedMotion()) {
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

  const board = createBoardView({
    onStockClick() {
      applyNextState(drawOrRecycleStock(profile.game));
    },
    onWasteToFoundation() {
      applyNextState(moveWasteToFoundation(profile.game));
    },
    onWasteToTableau(toCol) {
      applyNextState(moveWasteToTableau(profile.game, toCol));
    },
    onTableauToFoundation(fromCol) {
      applyNextState(moveTableauToFoundation(profile.game, fromCol));
    },
    onTableauToTableau(fromCol, cardIndex, toCol) {
      applyNextState(moveTableauToTableau(profile.game, fromCol, cardIndex, toCol));
    },
    onAutoComplete() {
      runAutoComplete();
    },
  });

  const dialogs = createDialogManager({
    onCloseMenu() {
      dialogs.closeAll();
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
      dialogs.openLost(profile.game);
    },
    onCancelGiveUp() {
      dialogs.openMenu(
        profile.game,
        profile.stats,
        installController.getState(),
        updateController.getState(),
      );
    },
    onRequestDeleteProfile() {
      dialogs.openConfirmDeleteProfile();
    },
    onConfirmDeleteProfile() {
      stopAutoComplete();
      deleteSolitaireProfile();
      profile = createFreshProfile();
      saveProfile(profile);
      activeHint = null;
      timerAnchorMs = document.hidden ? null : Date.now();
      dialogs.closeAll();
      board.clearSelection();
      renderAll();
      syncStatusDialogs();
    },
    onCancelDeleteProfile() {
      dialogs.openMenu(
        profile.game,
        profile.stats,
        installController.getState(),
        updateController.getState(),
      );
    },
    onStuckUndo() {
      const undone = applyUndo(profile.game);
      if (undone) {
        dialogs.closeAll();
        applyNextState(undone);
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
    const lvlDef = getLevel(game.level);
    const installState = installController.getState();
    const updateState = updateController.getState();

    hudLevel.textContent = `Stufe ${lvlDef.level} · ${lvlDef.name}`;
    hudTime.textContent = formatDuration(game.elapsedMs);
    hudMoves.textContent = game.moves === 1 ? '1 Zug' : `${game.moves} Züge`;

    if (game.passes !== null) {
      const remaining = Math.max(0, game.passes - game.pass + 1);
      hudPasses.hidden = false;
      hudPasses.textContent = `Durchläufe: ${remaining}`;
      hudPasses.title = `Durchlauf ${game.pass} von ${game.passes}`;
    } else {
      hudPasses.hidden = true;
    }

    hintBtn.textContent = `Tipp (${game.hintsLeft})`;
    hintBtn.disabled = autoCompleting || game.status !== 'playing' || game.hintsLeft <= 0;

    undoBtn.textContent = `Zurück (${game.undosLeft})`;
    undoBtn.disabled =
      autoCompleting ||
      (game.status !== 'playing' && game.status !== 'stuck') ||
      game.undosLeft <= 0 ||
      game.history.length === 0;

    installTopBtn.hidden = !installState.canPromptInstall;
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

  hintBtn.addEventListener('click', () => {
    if (autoCompleting || profile.game.status !== 'playing' || profile.game.hintsLeft <= 0) return;
    if (activeHint) return;
    const hint = findHint(profile.game);
    if (!hint) return;
    flushElapsedTime();
    profile.game.hintsLeft -= 1;
    activeHint = hint;
    board.clearSelection();
    saveProfile(profile);
    renderAll();
  });

  undoBtn.addEventListener('click', () => {
    if (autoCompleting) return;
    const undone = applyUndo(profile.game);
    if (undone) {
      dialogs.closeAll();
      applyNextState(undone);
    }
  });

  menuBtn.addEventListener('click', () => {
    persistNow();
    renderHud();
    dialogs.openMenu(
      profile.game,
      profile.stats,
      installController.getState(),
      updateController.getState(),
    );
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (dialogs.getActiveDialog() !== null) {
        if (dialogs.handleEscape()) {
          event.preventDefault();
        }
      } else if (board.hasSelection()) {
        board.clearSelection();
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

  shell.append(topbar, board.viewport, dialogs.root, dialogs.toastContainer);
  appRoot.appendChild(shell);

  renderAll();
  syncStatusDialogs();

  if (loaded.recoveredFromBroken) {
    dialogs.showToast('Beschädigter Spielstand gesichert. Neues Spiel auf Stufe 1 gestartet.');
  }

  const justUpdatedVersion = updateController.consumeJustUpdatedVersion();
  if (justUpdatedVersion) {
    dialogs.showToast(`Aktualisiert auf Version ${justUpdatedVersion}`);
  }
}

bootstrap();
