import { LEVELS, MAX_LEVEL } from '../game/levels';
import type { GameState } from '../game/types';
import { formatDuration } from './format';

export interface LevelStats {
  played: number;
  won: number;
  bestTimeMs: number | null;
}

export type UpdateStatus = 'checking' | 'up-to-date' | 'available' | 'offline';

export interface UpdateViewState {
  installedVersion: string;
  status: UpdateStatus;
  availableVersion: string | null;
  availableNotes: string[];
}

export interface InstallViewState {
  isStandalone: boolean;
  canPromptInstall: boolean;
}

export interface DialogCallbacks {
  onCloseMenu(): void;
  onRequestGiveUp(): void;
  onConfirmGiveUp(): void;
  onCancelGiveUp(): void;
  onRequestDeleteProfile(): void;
  onConfirmDeleteProfile(): void;
  onCancelDeleteProfile(): void;
  onStuckUndo(): void;
  onStuckGiveUp(): void;
  onNextLevel(): void;
  onRetryLevel(): void;
  onPreviousLevel(): void;
  onInstallClick(): void;
  onCheckUpdates(): void;
  onApplyUpdate(): void;
}

export type ActiveDialogKind =
  | null
  | 'menu'
  | 'confirm-give-up'
  | 'confirm-delete-profile'
  | 'stuck'
  | 'won'
  | 'lost';

export interface DialogManager {
  readonly root: HTMLElement;
  readonly toastContainer: HTMLElement;
  getActiveDialog(): ActiveDialogKind;
  openMenu(
    game: GameState,
    stats: Record<string, LevelStats>,
    installState: InstallViewState,
    updateState: UpdateViewState,
  ): void;
  refreshMenu(
    game: GameState,
    stats: Record<string, LevelStats>,
    installState: InstallViewState,
    updateState: UpdateViewState,
  ): void;
  openConfirmGiveUp(): void;
  openConfirmDeleteProfile(): void;
  openStuck(undosLeft: number): void;
  openWon(game: GameState): void;
  openLost(game: GameState): void;
  closeAll(): void;
  handleEscape(): boolean;
  showToast(message: string, durationMs?: number): void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createDialogManager(callbacks: DialogCallbacks): DialogManager {
  const root = el('div', 'dialogs-root');
  const backdrop = el('div', 'dialog-backdrop');
  backdrop.hidden = true;
  root.appendChild(backdrop);

  const toastContainer = el('div', 'toast-container');
  toastContainer.setAttribute('aria-live', 'polite');
  toastContainer.setAttribute('aria-atomic', 'true');

  let activeDialog: ActiveDialogKind = null;
  let lastTriggerElement: HTMLElement | null = null;

  const isClosable = (kind: ActiveDialogKind): boolean =>
    kind === 'menu' || kind === 'confirm-give-up' || kind === 'confirm-delete-profile';

  backdrop.addEventListener('click', (event) => {
    if (event.target !== backdrop) return;
    if (activeDialog === 'menu') {
      callbacks.onCloseMenu();
    } else if (activeDialog === 'confirm-give-up') {
      callbacks.onCancelGiveUp();
    } else if (activeDialog === 'confirm-delete-profile') {
      callbacks.onCancelDeleteProfile();
    }
  });

  function showPanel(kind: ActiveDialogKind, panel: HTMLElement, focusSelector?: string): void {
    if (activeDialog === null && document.activeElement instanceof HTMLElement) {
      lastTriggerElement = document.activeElement;
    }
    activeDialog = kind;
    backdrop.innerHTML = '';
    backdrop.appendChild(panel);
    backdrop.hidden = false;

    const toFocus = focusSelector
      ? panel.querySelector<HTMLElement>(focusSelector)
      : panel.querySelector<HTMLElement>('button:not(:disabled), [tabindex="0"]');
    toFocus?.focus();
  }

  function buildMenuPanel(
    game: GameState,
    stats: Record<string, LevelStats>,
    installState: InstallViewState,
    updateState: UpdateViewState,
  ): HTMLElement {
    const panel = el('div', 'dialog-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'menu-dialog-title');
    panel.dataset.testid = 'dialog-menu';

    const header = el('div', 'dialog-header');
    const title = el('h2', 'dialog-title', 'Menü');
    title.id = 'menu-dialog-title';
    const closeBtn = el('button', 'btn', 'Schließen');
    closeBtn.type = 'button';
    closeBtn.dataset.testid = 'btn-menu-close';
    closeBtn.addEventListener('click', () => callbacks.onCloseMenu());
    header.append(title, closeBtn);
    panel.appendChild(header);

    const body = el('div', 'dialog-body');

    // Section 1: Game actions
    const gameSec = el('div', 'dialog-section');
    gameSec.appendChild(el('h3', undefined, 'Aktuelles Spiel'));
    const giveUpBtn = el('button', 'btn btn-danger', 'Aufgeben');
    giveUpBtn.type = 'button';
    giveUpBtn.dataset.testid = 'btn-menu-give-up';
    giveUpBtn.disabled = game.status === 'won' || game.status === 'lost';
    giveUpBtn.addEventListener('click', () => callbacks.onRequestGiveUp());
    gameSec.appendChild(giveUpBtn);
    body.appendChild(gameSec);

    // Section 2: Installation (only when NOT running standalone)
    if (!installState.isStandalone) {
      const installSec = el('div', 'dialog-section');
      installSec.dataset.testid = 'menu-install-section';
      installSec.appendChild(el('h3', undefined, 'App installieren'));
      if (installState.canPromptInstall) {
        const installBtn = el('button', 'btn btn-install', 'Installieren');
        installBtn.type = 'button';
        installBtn.dataset.testid = 'btn-menu-install';
        installBtn.addEventListener('click', () => callbacks.onInstallClick());
        installSec.appendChild(installBtn);
      } else {
        const hint = el(
          'p',
          'install-hint',
          'Zum Installieren auf das Installationssymbol in der Adressleiste des Browsers klicken.',
        );
        hint.dataset.testid = 'install-addressbar-hint';
        installSec.appendChild(hint);
      }
      body.appendChild(installSec);
    }

    // Section 3: Updates & Version
    const updateSec = el('div', 'dialog-section');
    updateSec.appendChild(el('h3', undefined, 'Version & Updates'));

    const versionLine = el('p');
    versionLine.style.margin = '0 0 8px 0';
    versionLine.append('Installierte Version: ');
    const verStrong = el('strong', undefined, updateState.installedVersion);
    verStrong.dataset.testid = 'installed-version';
    versionLine.appendChild(verStrong);
    updateSec.appendChild(versionLine);

    const statusBox = el('div', 'update-box');
    statusBox.dataset.testid = 'update-status';

    if (updateState.status === 'checking') {
      statusBox.textContent = 'Suche läuft';
    } else if (updateState.status === 'up-to-date') {
      statusBox.textContent = 'App ist aktuell';
    } else if (updateState.status === 'offline') {
      statusBox.textContent = 'Keine Verbindung';
    } else if (updateState.status === 'available') {
      const heading = el(
        'div',
        undefined,
        `Version ${updateState.availableVersion ?? 'neu'} verfügbar`,
      );
      heading.style.fontWeight = '700';
      statusBox.appendChild(heading);

      if (updateState.availableNotes.length > 0) {
        const ul = el('ul', 'update-notes');
        for (const note of updateState.availableNotes) {
          ul.appendChild(el('li', undefined, note));
        }
        statusBox.appendChild(ul);
      }

      const applyBtn = el('button', 'btn btn-primary', 'Jetzt aktualisieren');
      applyBtn.type = 'button';
      applyBtn.dataset.testid = 'btn-apply-update';
      applyBtn.addEventListener('click', () => callbacks.onApplyUpdate());
      statusBox.appendChild(applyBtn);
    }

    updateSec.appendChild(statusBox);

    const checkBtn = el('button', 'btn', 'Nach Updates suchen');
    checkBtn.type = 'button';
    checkBtn.dataset.testid = 'btn-check-updates';
    checkBtn.disabled = updateState.status === 'checking';
    checkBtn.addEventListener('click', () => callbacks.onCheckUpdates());
    updateSec.appendChild(checkBtn);
    body.appendChild(updateSec);

    // Section 4: Statistics
    const statsSec = el('div', 'dialog-section');
    statsSec.appendChild(el('h3', undefined, 'Statistik'));
    const table = el('table', 'stats-table');
    const thead = el('thead');
    const headRow = el('tr');
    for (const label of ['Stufe', 'Gespielt', 'Gewonnen', 'Bestzeit']) {
      headRow.appendChild(el('th', undefined, label));
    }
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = el('tbody');
    for (const lvl of LEVELS) {
      const row = el('tr');
      if (lvl.level === game.level) {
        row.classList.add('current-level-row');
      }
      const st = stats[String(lvl.level)] ?? { played: 0, won: 0, bestTimeMs: null };
      row.appendChild(el('td', undefined, `${lvl.level} · ${lvl.name}`));
      row.appendChild(el('td', undefined, String(st.played)));
      row.appendChild(el('td', undefined, String(st.won)));
      row.appendChild(
        el('td', undefined, st.bestTimeMs === null ? '–' : formatDuration(st.bestTimeMs)),
      );
      tbody.appendChild(row);
    }
    table.appendChild(tbody);
    statsSec.appendChild(table);
    body.appendChild(statsSec);

    // Section 5: Profile reset
    const profileSec = el('div', 'dialog-section');
    profileSec.appendChild(el('h3', undefined, 'Profil'));
    const delBtn = el('button', 'btn btn-danger', 'Profil löschen');
    delBtn.type = 'button';
    delBtn.dataset.testid = 'btn-delete-profile';
    delBtn.addEventListener('click', () => callbacks.onRequestDeleteProfile());
    profileSec.appendChild(delBtn);
    body.appendChild(profileSec);

    panel.appendChild(body);
    return panel;
  }

  return {
    root,
    toastContainer,

    getActiveDialog() {
      return activeDialog;
    },

    openMenu(game, stats, installState, updateState) {
      const panel = buildMenuPanel(game, stats, installState, updateState);
      showPanel('menu', panel, '[data-testid="btn-menu-close"]');
    },

    refreshMenu(game, stats, installState, updateState) {
      if (activeDialog !== 'menu') return;
      const prevTestId =
        document.activeElement instanceof HTMLElement
          ? document.activeElement.dataset.testid
          : undefined;
      const panel = buildMenuPanel(game, stats, installState, updateState);
      backdrop.innerHTML = '';
      backdrop.appendChild(panel);
      if (prevTestId) {
        panel.querySelector<HTMLElement>(`[data-testid="${prevTestId}"]`)?.focus();
      }
    },

    openConfirmGiveUp() {
      const panel = el('div', 'dialog-panel');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', 'confirm-giveup-title');
      panel.dataset.testid = 'dialog-confirm-give-up';

      const header = el('div', 'dialog-header');
      const title = el('h2', 'dialog-title', 'Spiel aufgeben?');
      title.id = 'confirm-giveup-title';
      header.appendChild(title);
      panel.appendChild(header);

      const body = el(
        'div',
        'dialog-body',
        'Das laufende Spiel wird als verloren gewertet. Möchtest du wirklich aufgeben?',
      );
      panel.appendChild(body);

      const actions = el('div', 'dialog-actions');
      const cancelBtn = el('button', 'btn', 'Abbrechen');
      cancelBtn.type = 'button';
      cancelBtn.dataset.testid = 'btn-cancel-give-up';
      cancelBtn.addEventListener('click', () => callbacks.onCancelGiveUp());

      const confirmBtn = el('button', 'btn btn-danger', 'Ja, aufgeben');
      confirmBtn.type = 'button';
      confirmBtn.dataset.testid = 'btn-confirm-give-up';
      confirmBtn.addEventListener('click', () => callbacks.onConfirmGiveUp());

      actions.append(cancelBtn, confirmBtn);
      panel.appendChild(actions);

      showPanel('confirm-give-up', panel, '[data-testid="btn-cancel-give-up"]');
    },

    openConfirmDeleteProfile() {
      const panel = el('div', 'dialog-panel');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', 'confirm-delete-title');
      panel.dataset.testid = 'dialog-confirm-delete-profile';

      const header = el('div', 'dialog-header');
      const title = el('h2', 'dialog-title', 'Profil wirklich löschen?');
      title.id = 'confirm-delete-title';
      header.appendChild(title);
      panel.appendChild(header);

      const body = el(
        'div',
        'dialog-body',
        'Deine aktuelle Stufe, die gesamte Statistik und das laufende Spiel gehen unwiderruflich verloren. Danach startet ein neues Profil auf Stufe 1.',
      );
      panel.appendChild(body);

      const actions = el('div', 'dialog-actions');
      const cancelBtn = el('button', 'btn', 'Abbrechen');
      cancelBtn.type = 'button';
      cancelBtn.dataset.testid = 'btn-cancel-delete-profile';
      cancelBtn.addEventListener('click', () => callbacks.onCancelDeleteProfile());

      const confirmBtn = el('button', 'btn btn-danger', 'Profil endgültig löschen');
      confirmBtn.type = 'button';
      confirmBtn.dataset.testid = 'btn-confirm-delete-profile';
      confirmBtn.addEventListener('click', () => callbacks.onConfirmDeleteProfile());

      actions.append(cancelBtn, confirmBtn);
      panel.appendChild(actions);

      showPanel('confirm-delete-profile', panel, '[data-testid="btn-cancel-delete-profile"]');
    },

    openStuck(undosLeft) {
      const panel = el('div', 'dialog-panel');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', 'stuck-dialog-title');
      panel.dataset.testid = 'dialog-stuck';

      const header = el('div', 'dialog-header');
      const title = el('h2', 'dialog-title', 'Kein Zug mehr möglich');
      title.id = 'stuck-dialog-title';
      header.appendChild(title);
      panel.appendChild(header);

      const body = el(
        'div',
        'dialog-body',
        'Es gibt keinen sinnvollen Zug mehr. Du kannst den letzten Zug zurücknehmen oder aufgeben.',
      );
      panel.appendChild(body);

      const actions = el('div', 'dialog-actions-end');
      if (undosLeft > 0) {
        const undoBtn = el('button', 'btn btn-primary', `Zurück (${undosLeft})`);
        undoBtn.type = 'button';
        undoBtn.dataset.testid = 'btn-stuck-undo';
        undoBtn.addEventListener('click', () => callbacks.onStuckUndo());
        actions.appendChild(undoBtn);
      }

      const giveUpBtn = el('button', 'btn btn-danger', 'Aufgeben');
      giveUpBtn.type = 'button';
      giveUpBtn.dataset.testid = 'btn-stuck-give-up';
      giveUpBtn.addEventListener('click', () => callbacks.onStuckGiveUp());
      actions.appendChild(giveUpBtn);

      panel.appendChild(actions);
      showPanel('stuck', panel, undosLeft > 0 ? '[data-testid="btn-stuck-undo"]' : '[data-testid="btn-stuck-give-up"]');
    },

    openWon(game) {
      const isFinalLevel = game.level >= MAX_LEVEL;
      const panel = el('div', 'dialog-panel');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', 'won-dialog-title');
      panel.dataset.testid = 'dialog-won';

      const header = el('div', 'dialog-header');
      const title = el(
        'h2',
        'dialog-title',
        isFinalLevel ? 'Herzlichen Glückwunsch!' : 'Gewonnen!',
      );
      title.id = 'won-dialog-title';
      header.appendChild(title);
      panel.appendChild(header);

      const body = el('div', 'dialog-body');
      body.appendChild(
        el(
          'p',
          undefined,
          isFinalLevel
            ? 'Du hast Stufe 8 (Meister) erfolgreich gemeistert und alle 52 Karten abgelegt!'
            : `Alle 52 Karten auf Stufe ${game.level} abgelegt.`,
        ),
      );

      const summary = el('div', 'summary-grid');
      for (const [label, value] of [
        ['Stufe', String(game.level)],
        ['Zeit', formatDuration(game.elapsedMs)],
        ['Züge', String(game.moves)],
      ] as const) {
        const item = el('div', 'summary-item');
        item.append(el('span', 'summary-label', label), el('span', 'summary-value', value));
        summary.appendChild(item);
      }
      body.appendChild(summary);
      panel.appendChild(body);

      const actions = el('div', 'dialog-actions-end');
      if (!isFinalLevel) {
        const nextBtn = el('button', 'btn btn-primary', `Weiter zu Stufe ${game.level + 1}`);
        nextBtn.type = 'button';
        nextBtn.dataset.testid = 'btn-next-level';
        nextBtn.addEventListener('click', () => callbacks.onNextLevel());
        actions.appendChild(nextBtn);
      }

      const retryBtn = el(
        'button',
        isFinalLevel ? 'btn btn-primary' : 'btn',
        `Stufe ${game.level} nochmal`,
      );
      retryBtn.type = 'button';
      retryBtn.dataset.testid = 'btn-retry-level';
      retryBtn.addEventListener('click', () => callbacks.onRetryLevel());
      actions.appendChild(retryBtn);

      panel.appendChild(actions);
      showPanel(
        'won',
        panel,
        isFinalLevel ? '[data-testid="btn-retry-level"]' : '[data-testid="btn-next-level"]',
      );
    },

    openLost(game) {
      const canStepDown = game.level > 1;
      const panel = el('div', 'dialog-panel');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', 'lost-dialog-title');
      panel.dataset.testid = 'dialog-lost';

      const header = el('div', 'dialog-header');
      const title = el('h2', 'dialog-title', 'Spiel verloren');
      title.id = 'lost-dialog-title';
      header.appendChild(title);
      panel.appendChild(header);

      const body = el('div', 'dialog-body');
      body.appendChild(
        el('p', undefined, `Stufe ${game.level} konnte diesmal nicht abgeschlossen werden.`),
      );

      const summary = el('div', 'summary-grid');
      for (const [label, value] of [
        ['Stufe', String(game.level)],
        ['Zeit', formatDuration(game.elapsedMs)],
        ['Züge', String(game.moves)],
      ] as const) {
        const item = el('div', 'summary-item');
        item.append(el('span', 'summary-label', label), el('span', 'summary-value', value));
        summary.appendChild(item);
      }
      body.appendChild(summary);
      panel.appendChild(body);

      const actions = el('div', 'dialog-actions-end');
      const retryBtn = el('button', 'btn btn-primary', `Stufe ${game.level} nochmal`);
      retryBtn.type = 'button';
      retryBtn.dataset.testid = 'btn-retry-level';
      retryBtn.addEventListener('click', () => callbacks.onRetryLevel());
      actions.appendChild(retryBtn);

      if (canStepDown) {
        const downBtn = el('button', 'btn', 'Eine Stufe runter');
        downBtn.type = 'button';
        downBtn.dataset.testid = 'btn-previous-level';
        downBtn.addEventListener('click', () => callbacks.onPreviousLevel());
        actions.appendChild(downBtn);
      }

      panel.appendChild(actions);
      showPanel('lost', panel, '[data-testid="btn-retry-level"]');
    },

    closeAll() {
      activeDialog = null;
      backdrop.hidden = true;
      backdrop.innerHTML = '';
      if (lastTriggerElement && document.contains(lastTriggerElement)) {
        lastTriggerElement.focus();
      }
      lastTriggerElement = null;
    },

    handleEscape(): boolean {
      if (!isClosable(activeDialog)) {
        return false;
      }
      if (activeDialog === 'menu') {
        callbacks.onCloseMenu();
      } else if (activeDialog === 'confirm-give-up') {
        callbacks.onCancelGiveUp();
      } else if (activeDialog === 'confirm-delete-profile') {
        callbacks.onCancelDeleteProfile();
      }
      return true;
    },

    showToast(message: string, durationMs = 4500) {
      const toast = el('div', 'toast', message);
      toastContainer.appendChild(toast);
      window.setTimeout(() => {
        toast.remove();
      }, durationMs);
    },
  };
}
