import './styles/main.css';
import { getLevel, LEVELS, MAX_LEVEL, pickNextSeed } from './game/levels';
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
import { createBoardView } from './ui/board';
import {
  createDialogManager,
  type InstallViewState,
  type LevelStats,
  type UpdateViewState,
} from './ui/dialogs';
import { formatDuration } from './ui/format';

function createInitialStats(): Record<string, LevelStats> {
  const stats: Record<string, LevelStats> = {};
  for (const lvl of LEVELS) {
    stats[String(lvl.level)] = { played: 0, won: 0, bestTimeMs: null };
  }
  return stats;
}

function createInitialPlayedSeeds(): Record<string, number[]> {
  const played: Record<string, number[]> = {};
  for (const lvl of LEVELS) {
    played[String(lvl.level)] = [];
  }
  return played;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function bootstrap(): void {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

  let currentLevel = 1;
  let playedSeeds = createInitialPlayedSeeds();
  let stats = createInitialStats();

  const firstPick = pickNextSeed(1, []);
  playedSeeds['1'] = firstPick.nextPlayedSeeds;
  let game: GameState = createGame(1, firstPick.seed);

  let activeHint: HintMove | null = null;
  let autoCompleting = false;
  let autoCompleteTimer: number | null = null;
  let timerAnchorMs: number | null = document.hidden ? null : Date.now();

  const installState: InstallViewState = { isStandalone: false, canPromptInstall: false };
  const updateState: UpdateViewState = {
    installedVersion: '1.0.0',
    status: 'up-to-date',
    availableVersion: null,
    availableNotes: [],
  };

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
    if (game.status !== 'playing' || document.hidden) {
      timerAnchorMs = null;
      return;
    }
    const now = Date.now();
    if (timerAnchorMs !== null) {
      const delta = Math.max(0, now - timerAnchorMs);
      game.elapsedMs += delta;
    }
    timerAnchorMs = now;
  }

  function recordStatsIfFinished(): void {
    if (game.countedInStats) return;
    if (game.status !== 'won' && game.status !== 'lost') return;
    const key = String(game.level);
    const entry = stats[key] ?? { played: 0, won: 0, bestTimeMs: null };
    entry.played += 1;
    if (game.status === 'won') {
      entry.won += 1;
      entry.bestTimeMs =
        entry.bestTimeMs === null ? game.elapsedMs : Math.min(entry.bestTimeMs, game.elapsedMs);
    }
    stats[key] = entry;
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
    currentLevel = clamped;
    const key = String(clamped);
    const existing = playedSeeds[key] ?? [];
    const picked = pickNextSeed(clamped, existing, excludeSeed);
    playedSeeds[key] = picked.nextPlayedSeeds;
    game = createGame(clamped, picked.seed);
    activeHint = null;
    timerAnchorMs = document.hidden ? null : Date.now();
    dialogs.closeAll();
    board.clearSelection();
    renderAll();
  }

  function applyNextState(next: GameState | null): void {
    if (!next) return;
    flushElapsedTime();
    next.elapsedMs = game.elapsedMs;
    game = next;
    activeHint = null;
    recordStatsIfFinished();
    if (game.status !== 'playing') {
      timerAnchorMs = null;
    }
    renderAll();
    syncStatusDialogs();
  }

  function runAutoComplete(): void {
    if (autoCompleting || !canAutoComplete(game)) return;
    autoCompleting = true;
    activeHint = null;
    board.clearSelection();
    renderAll();

    const step = (): void => {
      if (!autoCompleting) return;
      const move = nextAutoCompleteMove(game);
      if (!move) {
        stopAutoComplete();
        renderAll();
        syncStatusDialogs();
        return;
      }
      flushElapsedTime();
      const next = moveTableauToFoundation(game, move.fromCol);
      if (!next) {
        stopAutoComplete();
        renderAll();
        return;
      }
      next.elapsedMs = game.elapsedMs;
      game = next;
      recordStatsIfFinished();
      if (game.status === 'won') {
        stopAutoComplete();
        timerAnchorMs = null;
        renderAll();
        syncStatusDialogs();
        return;
      }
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
    if (game.status === 'won') {
      dialogs.openWon(game);
    } else if (game.status === 'lost') {
      dialogs.openLost(game);
    } else if (game.status === 'stuck') {
      dialogs.openStuck(game.undosLeft);
    }
  }

  const board = createBoardView({
    onStockClick() {
      applyNextState(drawOrRecycleStock(game));
    },
    onWasteToFoundation() {
      applyNextState(moveWasteToFoundation(game));
    },
    onWasteToTableau(toCol) {
      applyNextState(moveWasteToTableau(game, toCol));
    },
    onTableauToFoundation(fromCol) {
      applyNextState(moveTableauToFoundation(game, fromCol));
    },
    onTableauToTableau(fromCol, cardIndex, toCol) {
      applyNextState(moveTableauToTableau(game, fromCol, cardIndex, toCol));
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
      game = giveUp(game);
      recordStatsIfFinished();
      timerAnchorMs = null;
      dialogs.closeAll();
      renderAll();
      dialogs.openLost(game);
    },
    onCancelGiveUp() {
      dialogs.openMenu(game, stats, installState, updateState);
    },
    onRequestDeleteProfile() {
      dialogs.openConfirmDeleteProfile();
    },
    onConfirmDeleteProfile() {
      playedSeeds = createInitialPlayedSeeds();
      stats = createInitialStats();
      startLevel(1);
    },
    onCancelDeleteProfile() {
      dialogs.openMenu(game, stats, installState, updateState);
    },
    onStuckUndo() {
      const undone = applyUndo(game);
      if (undone) {
        dialogs.closeAll();
        applyNextState(undone);
      }
    },
    onStuckGiveUp() {
      flushElapsedTime();
      game = giveUp(game);
      recordStatsIfFinished();
      timerAnchorMs = null;
      dialogs.closeAll();
      renderAll();
      dialogs.openLost(game);
    },
    onNextLevel() {
      startLevel(Math.min(MAX_LEVEL, currentLevel + 1));
    },
    onRetryLevel() {
      startLevel(currentLevel, game.seed);
    },
    onPreviousLevel() {
      startLevel(Math.max(1, currentLevel - 1));
    },
    onInstallClick() {
      // Wired in Step 4
    },
    onCheckUpdates() {
      // Wired in Step 4
    },
    onApplyUpdate() {
      // Wired in Step 4
    },
  });

  function renderHud(): void {
    const lvlDef = getLevel(game.level);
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
    board.render(game, activeHint, autoCompleting);
  }

  hintBtn.addEventListener('click', () => {
    if (autoCompleting || game.status !== 'playing' || game.hintsLeft <= 0) return;
    if (activeHint) return;
    const hint = findHint(game);
    if (!hint) return;
    game.hintsLeft -= 1;
    activeHint = hint;
    board.clearSelection();
    renderAll();
  });

  undoBtn.addEventListener('click', () => {
    if (autoCompleting) return;
    const undone = applyUndo(game);
    if (undone) {
      dialogs.closeAll();
      applyNextState(undone);
    }
  });

  menuBtn.addEventListener('click', () => {
    flushElapsedTime();
    renderHud();
    dialogs.openMenu(game, stats, installState, updateState);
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
      flushElapsedTime();
      timerAnchorMs = null;
    } else if (game.status === 'playing') {
      timerAnchorMs = Date.now();
    }
  });

  window.setInterval(() => {
    if (game.status === 'playing' && !document.hidden) {
      flushElapsedTime();
      hudTime.textContent = formatDuration(game.elapsedMs);
    }
  }, 500);

  shell.append(topbar, board.viewport, dialogs.root, dialogs.toastContainer);
  appRoot.appendChild(shell);

  renderAll();
  syncStatusDialogs();
}

bootstrap();
