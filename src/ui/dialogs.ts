import type { DailyProgress } from '../game/daily';
import { MAX_LEVEL } from '../game/levels';
import { aggregateStats, type ExtendedStats, type LevelStats } from '../game/stats';
import type { GameState } from '../game/types';
import type { I18nController, LanguageSetting } from '../i18n';
import type {
  AnimationSetting,
  AppSettings,
  CardBackSetting,
  TableColorSetting,
  ThemeSetting,
} from '../storage/save';
import { formatDuration } from './format';

export type { LevelStats } from '../game/stats';

export type UpdateStatus = 'checking' | 'up-to-date' | 'available' | 'offline';

export interface UpdateViewState {
  installedVersion: string;
  status: UpdateStatus;
  availableVersion: string | null;
  availableNotes: string[];
  autoPromptEligible: boolean;
}

export interface InstallViewState {
  isStandalone: boolean;
  canPromptInstall: boolean;
}

export interface ImportPreviewInfo {
  level: number;
  moves: number;
  totalPlayed: number;
}

export interface MenuDailyInfo {
  todayDateKey: string;
  activeDateKey: string | null;
  completedToday: boolean;
  currentStreak: number;
}

export interface DialogCallbacks {
  i18n: I18nController;
  onCloseMenu(): void;
  onOpenSettings(): void;
  onCloseSettings(returnToMenu: boolean): void;
  onUpdateSettings(patch: Partial<AppSettings>): void;
  onVolumePreview(): void;
  onOpenStats(): void;
  onCloseStats(returnToMenu: boolean): void;
  onOpenHowToPlay(): void;
  onCloseHowToPlay(returnToMenu: boolean): void;
  onStartDaily(): void;
  onBackToCampaign(): void;
  onRetryDaily(): void;
  onExportBackup(): void;
  onImportBackupFile(file: File): void;
  onConfirmImportBackup(): void;
  onCancelImportBackup(): void;
  onRequestRestart(): void;
  onConfirmRestart(): void;
  onCancelRestart(): void;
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
  onDismissUpdatePrompt(): void;
}

export type ActiveDialogKind =
  | null
  | 'menu'
  | 'settings'
  | 'stats'
  | 'how-to-play'
  | 'update-prompt'
  | 'confirm-restart'
  | 'confirm-give-up'
  | 'confirm-delete-profile'
  | 'confirm-import'
  | 'stuck'
  | 'won'
  | 'lost';

export interface DialogManager {
  readonly root: HTMLElement;
  readonly toastContainer: HTMLElement;
  getActiveDialog(): ActiveDialogKind;
  openMenu(
    game: GameState,
    dailyInfo: MenuDailyInfo,
    installState: InstallViewState,
    updateState: UpdateViewState,
  ): void;
  refreshMenu(
    game: GameState,
    dailyInfo: MenuDailyInfo,
    installState: InstallViewState,
    updateState: UpdateViewState,
  ): void;
  openSettings(settings: AppSettings): void;
  refreshSettings(settings: AppSettings): void;
  openStats(
    stats: Record<string, LevelStats>,
    extendedStats: ExtendedStats,
    daily: DailyProgress,
    currentLevel: number,
  ): void;
  refreshStats(
    stats: Record<string, LevelStats>,
    extendedStats: ExtendedStats,
    daily: DailyProgress,
    currentLevel: number,
  ): void;
  openHowToPlay(openedFromMenu: boolean): void;
  openUpdatePrompt(updateState: UpdateViewState): void;
  refreshUpdatePrompt(updateState: UpdateViewState): void;
  openConfirmRestart(movesMade: number): void;
  openConfirmGiveUp(isDaily?: boolean): void;
  openConfirmDeleteProfile(): void;
  openConfirmImport(preview: ImportPreviewInfo): void;
  openStuck(undosLeft: number): void;
  openWon(game: GameState): void;
  openDailyWon(game: GameState, dateKey: string, daily: DailyProgress): void;
  openLost(game: GameState): void;
  openDailyLost(game: GameState, dateKey: string): void;
  closeAll(): void;
  handleEscape(): boolean;
  showToast(message: string, durationMs?: number): void;
}

const FOCUSABLE_SELECTOR =
  'button:not(:disabled), [href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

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

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (item) => !item.hidden && item.offsetParent !== null,
  );
}

export function createDialogManager(callbacks: DialogCallbacks): DialogManager {
  const { i18n } = callbacks;
  const root = el('div', 'dialogs-root');
  const backdrop = el('div', 'dialog-backdrop');
  backdrop.hidden = true;
  root.appendChild(backdrop);

  const toastContainer = el('div', 'toast-container');
  toastContainer.setAttribute('aria-live', 'polite');
  toastContainer.setAttribute('aria-atomic', 'true');

  let activeDialog: ActiveDialogKind = null;
  let lastTriggerElement: HTMLElement | null = null;
  let howToPlayFromMenu = false;

  const isClosable = (kind: ActiveDialogKind): boolean =>
    kind === 'menu' ||
    kind === 'settings' ||
    kind === 'stats' ||
    kind === 'how-to-play' ||
    kind === 'update-prompt' ||
    kind === 'confirm-restart' ||
    kind === 'confirm-give-up' ||
    kind === 'confirm-delete-profile' ||
    kind === 'confirm-import';

  // Focus trap inside active modal dialog
  backdrop.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || activeDialog === null) return;
    const panel = backdrop.querySelector<HTMLElement>('.dialog-panel');
    if (!panel) return;
    const focusables = getFocusableElements(panel);
    if (focusables.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusables[0]!;
    const last = focusables[focusables.length - 1]!;
    const active = document.activeElement;

    if (event.shiftKey) {
      if (active === first || !panel.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !panel.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  });

  backdrop.addEventListener('click', (event) => {
    if (event.target !== backdrop) return;
    if (activeDialog === 'menu') {
      callbacks.onCloseMenu();
    } else if (activeDialog === 'settings') {
      callbacks.onCloseSettings(false);
    } else if (activeDialog === 'stats') {
      callbacks.onCloseStats(false);
    } else if (activeDialog === 'how-to-play') {
      callbacks.onCloseHowToPlay(howToPlayFromMenu);
    } else if (activeDialog === 'update-prompt') {
      callbacks.onDismissUpdatePrompt();
    } else if (activeDialog === 'confirm-restart') {
      callbacks.onCancelRestart();
    } else if (activeDialog === 'confirm-give-up') {
      callbacks.onCancelGiveUp();
    } else if (activeDialog === 'confirm-delete-profile') {
      callbacks.onCancelDeleteProfile();
    } else if (activeDialog === 'confirm-import') {
      callbacks.onCancelImportBackup();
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
      : getFocusableElements(panel)[0];
    toFocus?.focus();
  }

  function buildMenuPanel(
    game: GameState,
    dailyInfo: MenuDailyInfo,
    installState: InstallViewState,
    updateState: UpdateViewState,
  ): HTMLElement {
    const panel = el('div', 'dialog-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'menu-dialog-title');
    panel.dataset.testid = 'dialog-menu';

    const header = el('div', 'dialog-header');
    const title = el('h2', 'dialog-title', i18n.t('menuTitle'));
    title.id = 'menu-dialog-title';
    const closeBtn = el('button', 'btn', i18n.t('btnClose'));
    closeBtn.type = 'button';
    closeBtn.dataset.testid = 'btn-menu-close';
    closeBtn.addEventListener('click', () => callbacks.onCloseMenu());
    header.append(title, closeBtn);
    panel.appendChild(header);

    const body = el('div', 'dialog-body');

    // Section 1: Game actions & Daily Challenge
    const gameSec = el('div', 'dialog-section');
    gameSec.appendChild(el('h3', undefined, i18n.t('menuSectionGame')));
    const gameBtnRow = el('div', 'dialog-btn-row');

    const restartBtn = el('button', 'btn', i18n.t('btnRestartGame'));
    restartBtn.type = 'button';
    restartBtn.dataset.testid = 'btn-menu-restart';
    restartBtn.disabled = game.status === 'won' || game.status === 'lost';
    restartBtn.addEventListener('click', () => callbacks.onRequestRestart());

    const giveUpBtn = el('button', 'btn btn-danger', i18n.t('btnGiveUp'));
    giveUpBtn.type = 'button';
    giveUpBtn.dataset.testid = 'btn-menu-give-up';
    giveUpBtn.disabled = game.status === 'won' || game.status === 'lost';
    giveUpBtn.addEventListener('click', () => callbacks.onRequestGiveUp());

    gameBtnRow.append(restartBtn, giveUpBtn);

    if (dailyInfo.activeDateKey !== null) {
      const backCampaignBtn = el('button', 'btn btn-primary', i18n.t('btnBackToCampaign'));
      backCampaignBtn.type = 'button';
      backCampaignBtn.dataset.testid = 'btn-back-to-campaign';
      backCampaignBtn.addEventListener('click', () => callbacks.onBackToCampaign());
      gameBtnRow.appendChild(backCampaignBtn);
    } else {
      const dailyBtn = el('button', 'btn btn-primary', i18n.t('btnMenuDaily'));
      dailyBtn.type = 'button';
      dailyBtn.dataset.testid = 'btn-menu-daily';
      dailyBtn.addEventListener('click', () => callbacks.onStartDaily());
      gameBtnRow.appendChild(dailyBtn);
    }

    gameSec.appendChild(gameBtnRow);

    const dailyHintText =
      dailyInfo.activeDateKey !== null
        ? i18n.t('menuDailyActiveHint', { date: dailyInfo.activeDateKey })
        : dailyInfo.completedToday
          ? i18n.t('menuDailyDoneHint', {
              date: dailyInfo.todayDateKey,
              streak: dailyInfo.currentStreak,
            })
          : i18n.t('menuDailyHint', {
              date: dailyInfo.todayDateKey,
              streak: dailyInfo.currentStreak,
            });
    const dailyHint = el('p', 'install-hint menu-daily-hint', dailyHintText);
    dailyHint.dataset.testid = 'menu-daily-hint';
    gameSec.appendChild(dailyHint);

    body.appendChild(gameSec);

    // Section 2: Settings, Statistics & Help
    const helpSec = el('div', 'dialog-section');
    helpSec.appendChild(el('h3', undefined, i18n.t('menuSectionHelpSettings')));
    const helpBtnRow = el('div', 'dialog-btn-row');

    const settingsBtn = el('button', 'btn', i18n.t('btnSettings'));
    settingsBtn.type = 'button';
    settingsBtn.dataset.testid = 'btn-menu-settings';
    settingsBtn.addEventListener('click', () => callbacks.onOpenSettings());

    const statsBtn = el('button', 'btn', i18n.t('btnOpenStats'));
    statsBtn.type = 'button';
    statsBtn.dataset.testid = 'btn-menu-stats';
    statsBtn.addEventListener('click', () => callbacks.onOpenStats());

    const howToPlayBtn = el('button', 'btn', i18n.t('btnHowToPlay'));
    howToPlayBtn.type = 'button';
    howToPlayBtn.dataset.testid = 'btn-menu-how-to-play';
    howToPlayBtn.addEventListener('click', () => callbacks.onOpenHowToPlay());

    helpBtnRow.append(settingsBtn, statsBtn, howToPlayBtn);
    helpSec.appendChild(helpBtnRow);
    body.appendChild(helpSec);

    // Section 3: Installation (only when NOT running standalone)
    if (!installState.isStandalone) {
      const installSec = el('div', 'dialog-section');
      installSec.dataset.testid = 'menu-install-section';
      installSec.appendChild(el('h3', undefined, i18n.t('menuSectionInstall')));
      if (installState.canPromptInstall) {
        const installBtn = el('button', 'btn btn-install', i18n.t('btnInstall'));
        installBtn.type = 'button';
        installBtn.dataset.testid = 'btn-menu-install';
        installBtn.addEventListener('click', () => callbacks.onInstallClick());
        installSec.appendChild(installBtn);
      } else {
        const hint = el('p', 'install-hint', i18n.t('installAddressBarHint'));
        hint.dataset.testid = 'install-addressbar-hint';
        installSec.appendChild(hint);
      }
      body.appendChild(installSec);
    }

    // Section 4: Updates & Version
    const updateSec = el('div', 'dialog-section');
    updateSec.appendChild(el('h3', undefined, i18n.t('menuSectionUpdates')));

    const versionLine = el('p');
    versionLine.style.margin = '0 0 8px 0';
    versionLine.append(i18n.t('installedVersionLabel'));
    const verStrong = el('strong', undefined, updateState.installedVersion);
    verStrong.dataset.testid = 'installed-version';
    versionLine.appendChild(verStrong);
    updateSec.appendChild(versionLine);

    const statusBox = el('div', 'update-box');
    statusBox.dataset.testid = 'update-status';

    if (updateState.status === 'checking') {
      statusBox.textContent = i18n.t('updateChecking');
    } else if (updateState.status === 'up-to-date') {
      statusBox.textContent = i18n.t('updateUpToDate');
    } else if (updateState.status === 'offline') {
      statusBox.textContent = i18n.t('updateOffline');
    } else if (updateState.status === 'available') {
      const heading = el(
        'div',
        undefined,
        i18n.t('updateAvailable', {
          version: updateState.availableVersion ?? i18n.t('updateFallbackVersion'),
        }),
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

      const applyBtn = el('button', 'btn btn-primary', i18n.t('btnApplyUpdate'));
      applyBtn.type = 'button';
      applyBtn.dataset.testid = 'btn-apply-update';
      applyBtn.addEventListener('click', () => callbacks.onApplyUpdate());
      statusBox.appendChild(applyBtn);
    }

    updateSec.appendChild(statusBox);

    const checkBtn = el('button', 'btn', i18n.t('btnCheckUpdates'));
    checkBtn.type = 'button';
    checkBtn.dataset.testid = 'btn-check-updates';
    checkBtn.disabled = updateState.status === 'checking';
    checkBtn.addEventListener('click', () => callbacks.onCheckUpdates());
    updateSec.appendChild(checkBtn);
    body.appendChild(updateSec);

    // Section 5: Profile reset
    const profileSec = el('div', 'dialog-section');
    profileSec.appendChild(el('h3', undefined, i18n.t('menuSectionProfile')));
    const delBtn = el('button', 'btn btn-danger', i18n.t('btnDeleteProfile'));
    delBtn.type = 'button';
    delBtn.dataset.testid = 'btn-delete-profile';
    delBtn.addEventListener('click', () => callbacks.onRequestDeleteProfile());
    profileSec.appendChild(delBtn);
    body.appendChild(profileSec);

    panel.appendChild(body);
    return panel;
  }

  function buildStatsPanel(
    stats: Record<string, LevelStats>,
    extendedStats: ExtendedStats,
    daily: DailyProgress,
    currentLevel: number,
  ): HTMLElement {
    const agg = aggregateStats(stats, extendedStats);

    const panel = el('div', 'dialog-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'stats-dialog-title');
    panel.dataset.testid = 'dialog-stats';

    const header = el('div', 'dialog-header');
    const title = el('h2', 'dialog-title', i18n.t('statsTitle'));
    title.id = 'stats-dialog-title';

    const headerActions = el('div', 'dialog-header-actions');
    const backBtn = el('button', 'btn', i18n.t('btnBackToMenu'));
    backBtn.type = 'button';
    backBtn.dataset.testid = 'btn-stats-back';
    backBtn.addEventListener('click', () => callbacks.onCloseStats(true));

    const closeBtn = el('button', 'btn', i18n.t('btnClose'));
    closeBtn.type = 'button';
    closeBtn.dataset.testid = 'btn-stats-close';
    closeBtn.addEventListener('click', () => callbacks.onCloseStats(false));

    headerActions.append(backBtn, closeBtn);
    header.append(title, headerActions);
    panel.appendChild(header);

    const body = el('div', 'dialog-body');

    // Overview section
    const overviewSec = el('div', 'dialog-section');
    overviewSec.appendChild(el('h3', undefined, i18n.t('statsSectionOverview')));
    const overviewGrid = el('div', 'stats-summary-grid');
    const overviewItems: ReadonlyArray<readonly [string, string, string]> = [
      [i18n.t('statsTotalPlayed'), String(agg.totalPlayed), 'stats-total-played'],
      [i18n.t('statsTotalWon'), String(agg.totalWon), 'stats-total-won'],
      [i18n.t('statsWinRate'), `${agg.winRatePercent}%`, 'stats-win-rate'],
      [i18n.t('statsCurrentStreak'), String(agg.currentStreak), 'stats-current-streak'],
      [i18n.t('statsBestStreak'), String(agg.bestStreak), 'stats-best-streak'],
      [
        i18n.t('statsAvgWinTime'),
        agg.averageWinTimeMs === null ? '–' : formatDuration(agg.averageWinTimeMs),
        'stats-avg-win-time',
      ],
      [
        i18n.t('statsOverallBestTime'),
        agg.overallBestTimeMs === null ? '–' : formatDuration(agg.overallBestTimeMs),
        'stats-overall-best-time',
      ],
    ];
    for (const [label, value, testId] of overviewItems) {
      const card = el('div', 'summary-item');
      const valEl = el('span', 'summary-value', value);
      valEl.dataset.testid = testId;
      card.append(el('span', 'summary-label', label), valEl);
      overviewGrid.appendChild(card);
    }
    overviewSec.appendChild(overviewGrid);
    body.appendChild(overviewSec);

    // Daily Challenge stats section
    const dailySec = el('div', 'dialog-section');
    dailySec.appendChild(el('h3', undefined, i18n.t('statsSectionDaily')));
    const dailyGrid = el('div', 'stats-summary-grid stats-summary-grid-daily');
    const dailyItems: ReadonlyArray<readonly [string, string, string]> = [
      [i18n.t('statsDailyCompleted'), String(daily.completedDates.length), 'stats-daily-completed'],
      [i18n.t('statsDailyStreak'), String(daily.currentStreak), 'stats-daily-streak'],
      [i18n.t('statsDailyBestStreak'), String(daily.bestStreak), 'stats-daily-best-streak'],
      [
        i18n.t('statsDailyBestTime'),
        daily.bestTimeMs === null ? '–' : formatDuration(daily.bestTimeMs),
        'stats-daily-best-time',
      ],
    ];
    for (const [label, value, testId] of dailyItems) {
      const card = el('div', 'summary-item');
      const valEl = el('span', 'summary-value', value);
      valEl.dataset.testid = testId;
      card.append(el('span', 'summary-label', label), valEl);
      dailyGrid.appendChild(card);
    }
    dailySec.appendChild(dailyGrid);
    body.appendChild(dailySec);

    // Per-level breakdown table
    const levelSec = el('div', 'dialog-section');
    levelSec.appendChild(el('h3', undefined, i18n.t('statsSectionPerLevel')));
    const table = el('table', 'stats-table');
    table.dataset.testid = 'stats-level-table';
    const thead = el('thead');
    const headRow = el('tr');
    for (const label of [
      i18n.t('statsColLevel'),
      i18n.t('statsColPlayed'),
      i18n.t('statsColWon'),
      i18n.t('statsColBestTime'),
    ]) {
      headRow.appendChild(el('th', undefined, label));
    }
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = el('tbody');
    for (const rowData of agg.perLevel) {
      const row = el('tr');
      if (rowData.level === currentLevel) {
        row.classList.add('current-level-row');
      }
      row.appendChild(el('td', undefined, `${rowData.level} · ${i18n.levelName(rowData.level)}`));
      row.appendChild(el('td', undefined, String(rowData.played)));
      row.appendChild(el('td', undefined, String(rowData.won)));
      row.appendChild(
        el(
          'td',
          undefined,
          rowData.bestTimeMs === null ? '–' : formatDuration(rowData.bestTimeMs),
        ),
      );
      tbody.appendChild(row);
    }
    table.appendChild(tbody);
    levelSec.appendChild(table);
    body.appendChild(levelSec);

    panel.appendChild(body);
    return panel;
  }

  function buildSettingsPanel(settings: AppSettings): HTMLElement {
    const panel = el('div', 'dialog-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'settings-dialog-title');
    panel.dataset.testid = 'dialog-settings';

    const header = el('div', 'dialog-header');
    const title = el('h2', 'dialog-title', i18n.t('settingsTitle'));
    title.id = 'settings-dialog-title';

    const headerActions = el('div', 'dialog-header-actions');
    const backBtn = el('button', 'btn', i18n.t('btnBackToMenu'));
    backBtn.type = 'button';
    backBtn.dataset.testid = 'btn-settings-back';
    backBtn.addEventListener('click', () => callbacks.onCloseSettings(true));

    const closeBtn = el('button', 'btn', i18n.t('btnClose'));
    closeBtn.type = 'button';
    closeBtn.dataset.testid = 'btn-settings-close';
    closeBtn.addEventListener('click', () => callbacks.onCloseSettings(false));

    headerActions.append(backBtn, closeBtn);
    header.append(title, headerActions);
    panel.appendChild(header);

    const body = el('div', 'dialog-body');

    const buildSelectRow = <T extends string>(
      id: string,
      testId: string,
      labelText: string,
      currentValue: T,
      options: ReadonlyArray<readonly [T, string]>,
      onChange: (value: T) => void,
    ): HTMLElement => {
      const row = el('div', 'setting-row');
      const label = el('label', 'setting-label', labelText);
      label.htmlFor = id;

      const select = el('select', 'setting-select');
      select.id = id;
      select.dataset.testid = testId;
      for (const [val, optLabel] of options) {
        const opt = el('option', undefined, optLabel);
        opt.value = val;
        if (currentValue === val) opt.selected = true;
        select.appendChild(opt);
      }
      select.addEventListener('change', () => {
        onChange(select.value as T);
      });

      row.append(label, select);
      return row;
    };

    // Language section
    const langSec = el('div', 'dialog-section');
    langSec.appendChild(el('h3', undefined, i18n.t('settingsSectionLanguage')));
    langSec.appendChild(
      buildSelectRow<LanguageSetting>(
        'setting-language',
        'setting-language',
        i18n.t('settingsLanguageLabel'),
        settings.language,
        [
          ['system', i18n.t('settingsOptionSystem')],
          ['de', i18n.t('settingsLanguageDe')],
          ['en', i18n.t('settingsLanguageEn')],
        ],
        (value) => callbacks.onUpdateSettings({ language: value }),
      ),
    );
    body.appendChild(langSec);

    // Appearance section (Theme, Table Color, Card Back)
    const appearanceSec = el('div', 'dialog-section');
    appearanceSec.appendChild(el('h3', undefined, i18n.t('settingsSectionAppearance')));

    appearanceSec.appendChild(
      buildSelectRow<ThemeSetting>(
        'setting-theme',
        'setting-theme',
        i18n.t('settingsThemeLabel'),
        settings.theme,
        [
          ['system', i18n.t('settingsOptionSystem')],
          ['dark', i18n.t('settingsThemeDark')],
          ['light', i18n.t('settingsThemeLight')],
        ],
        (value) => callbacks.onUpdateSettings({ theme: value }),
      ),
    );

    appearanceSec.appendChild(
      buildSelectRow<TableColorSetting>(
        'setting-table-color',
        'setting-table-color',
        i18n.t('settingsTableColorLabel'),
        settings.tableColor,
        [
          ['classic-green', i18n.t('settingsTableClassicGreen')],
          ['royal-blue', i18n.t('settingsTableRoyalBlue')],
          ['burgundy', i18n.t('settingsTableBurgundy')],
          ['slate', i18n.t('settingsTableSlate')],
        ],
        (value) => callbacks.onUpdateSettings({ tableColor: value }),
      ),
    );

    appearanceSec.appendChild(
      buildSelectRow<CardBackSetting>(
        'setting-card-back',
        'setting-card-back',
        i18n.t('settingsCardBackLabel'),
        settings.cardBack,
        [
          ['blue', i18n.t('settingsCardBackBlue')],
          ['red', i18n.t('settingsCardBackRed')],
          ['emerald', i18n.t('settingsCardBackEmerald')],
          ['gold', i18n.t('settingsCardBackGold')],
        ],
        (value) => callbacks.onUpdateSettings({ cardBack: value }),
      ),
    );

    body.appendChild(appearanceSec);

    const buildToggleRow = (
      id: string,
      testId: string,
      labelText: string,
      checked: boolean,
      onText: string,
      offText: string,
      onClick: () => void,
    ): HTMLElement => {
      const row = el('div', 'setting-row');
      const label = el('span', 'setting-label', labelText);
      label.id = `${id}-label`;

      const sw = el('button', 'toggle-switch');
      sw.type = 'button';
      sw.dataset.testid = testId;
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-labelledby', `${id}-label`);
      sw.setAttribute('aria-checked', checked ? 'true' : 'false');
      if (checked) sw.classList.add('checked');

      const thumb = el('span', 'toggle-thumb');
      thumb.setAttribute('aria-hidden', 'true');
      const stateText = el('span', 'toggle-text', checked ? onText : offText);
      sw.append(thumb, stateText);
      sw.addEventListener('click', onClick);

      row.append(label, sw);
      return row;
    };

    // Sound section
    const soundSec = el('div', 'dialog-section');
    soundSec.appendChild(el('h3', undefined, i18n.t('settingsSectionAudio')));

    soundSec.appendChild(
      buildToggleRow(
        'setting-sound',
        'setting-sound-toggle',
        i18n.t('settingsSoundLabel'),
        settings.soundEnabled,
        i18n.t('settingsSoundOn'),
        i18n.t('settingsSoundOff'),
        () => {
          const next = !settings.soundEnabled;
          callbacks.onUpdateSettings({ soundEnabled: next });
          if (next) callbacks.onVolumePreview();
        },
      ),
    );

    const volumeRow = el('div', 'setting-row setting-row-volume');
    const volumeLabel = el('label', 'setting-label', i18n.t('settingsVolumeLabel'));
    volumeLabel.htmlFor = 'setting-volume';

    const sliderWrap = el('div', 'setting-slider-wrap');
    const volumeInput = el('input', 'setting-slider');
    volumeInput.type = 'range';
    volumeInput.id = 'setting-volume';
    volumeInput.dataset.testid = 'setting-sound-volume';
    volumeInput.min = '0';
    volumeInput.max = '100';
    volumeInput.step = '5';
    volumeInput.value = String(settings.soundVolume);
    volumeInput.disabled = !settings.soundEnabled;
    volumeInput.setAttribute('aria-label', i18n.t('settingsVolumeLabel'));

    const volumeVal = el('span', 'setting-slider-value', `${settings.soundVolume}%`);
    volumeVal.dataset.testid = 'setting-sound-volume-value';

    volumeInput.addEventListener('input', () => {
      const val = Number(volumeInput.value);
      volumeVal.textContent = `${val}%`;
      callbacks.onUpdateSettings({ soundVolume: val });
    });
    volumeInput.addEventListener('change', () => {
      callbacks.onVolumePreview();
    });

    sliderWrap.append(volumeInput, volumeVal);
    volumeRow.append(volumeLabel, sliderWrap);
    soundSec.appendChild(volumeRow);
    body.appendChild(soundSec);

    // Animations section
    const animSec = el('div', 'dialog-section');
    animSec.appendChild(el('h3', undefined, i18n.t('settingsSectionMotion')));
    animSec.appendChild(
      buildSelectRow<AnimationSetting>(
        'setting-animations',
        'setting-animations',
        i18n.t('settingsAnimationsLabel'),
        settings.animations,
        [
          ['system', i18n.t('settingsOptionSystem')],
          ['reduced', i18n.t('settingsAnimationsReduced')],
          ['full', i18n.t('settingsAnimationsFull')],
        ],
        (value) => callbacks.onUpdateSettings({ animations: value }),
      ),
    );
    body.appendChild(animSec);

    // Gameplay comfort section
    const gameplaySec = el('div', 'dialog-section');
    gameplaySec.appendChild(el('h3', undefined, i18n.t('settingsSectionGameplay')));

    gameplaySec.appendChild(
      buildToggleRow(
        'setting-tap-to-move',
        'setting-tap-to-move',
        i18n.t('settingsTapToMoveLabel'),
        settings.tapToMove,
        i18n.t('settingsToggleOn'),
        i18n.t('settingsToggleOff'),
        () => {
          callbacks.onUpdateSettings({ tapToMove: !settings.tapToMove });
        },
      ),
    );

    gameplaySec.appendChild(
      buildToggleRow(
        'setting-auto-foundation',
        'setting-auto-foundation',
        i18n.t('settingsAutoFoundationLabel'),
        settings.autoFoundation,
        i18n.t('settingsToggleOn'),
        i18n.t('settingsToggleOff'),
        () => {
          callbacks.onUpdateSettings({ autoFoundation: !settings.autoFoundation });
        },
      ),
    );

    gameplaySec.appendChild(
      buildToggleRow(
        'setting-left-handed',
        'setting-left-handed',
        i18n.t('settingsLeftHandedLabel'),
        settings.leftHanded,
        i18n.t('settingsToggleOn'),
        i18n.t('settingsToggleOff'),
        () => {
          callbacks.onUpdateSettings({ leftHanded: !settings.leftHanded });
        },
      ),
    );

    body.appendChild(gameplaySec);

    // Backup export / import section
    const backupSec = el('div', 'dialog-section');
    backupSec.appendChild(el('h3', undefined, i18n.t('settingsSectionBackup')));
    backupSec.appendChild(el('p', 'install-hint', i18n.t('settingsBackupHint')));

    const backupRow = el('div', 'dialog-btn-row');
    backupRow.style.marginTop = '10px';

    const exportBtn = el('button', 'btn', i18n.t('btnExportBackup'));
    exportBtn.type = 'button';
    exportBtn.dataset.testid = 'btn-export-backup';
    exportBtn.addEventListener('click', () => callbacks.onExportBackup());

    const fileInput = el('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.hidden = true;
    fileInput.dataset.testid = 'input-import-backup';
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (file) {
        callbacks.onImportBackupFile(file);
      }
    });

    const importBtn = el('button', 'btn', i18n.t('btnImportBackup'));
    importBtn.type = 'button';
    importBtn.dataset.testid = 'btn-import-backup';
    importBtn.addEventListener('click', () => fileInput.click());

    backupRow.append(exportBtn, importBtn, fileInput);
    backupSec.appendChild(backupRow);
    body.appendChild(backupSec);

    panel.appendChild(body);
    return panel;
  }

  function buildHowToPlayPanel(): HTMLElement {
    const panel = el('div', 'dialog-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'howto-dialog-title');
    panel.dataset.testid = 'dialog-how-to-play';

    const header = el('div', 'dialog-header');
    const title = el('h2', 'dialog-title', i18n.t('howToPlayTitle'));
    title.id = 'howto-dialog-title';
    const closeBtn = el('button', 'btn', i18n.t('btnClose'));
    closeBtn.type = 'button';
    closeBtn.dataset.testid = 'btn-howto-close';
    closeBtn.addEventListener('click', () => callbacks.onCloseHowToPlay(howToPlayFromMenu));
    header.append(title, closeBtn);
    panel.appendChild(header);

    const body = el('div', 'dialog-body');

    const rulesSec = el('div', 'dialog-section');
    rulesSec.appendChild(el('h3', undefined, i18n.t('howToPlayRulesHeading')));
    const rulesList = el('ul', 'howto-list');
    for (const key of [
      'howToPlayRuleGoal',
      'howToPlayRuleTableau',
      'howToPlayRuleStock',
      'howToPlayRuleLevels',
    ] as const) {
      rulesList.appendChild(el('li', undefined, i18n.t(key)));
    }
    rulesSec.appendChild(rulesList);
    body.appendChild(rulesSec);

    const controlsSec = el('div', 'dialog-section');
    controlsSec.appendChild(el('h3', undefined, i18n.t('howToPlayControlsHeading')));
    const controlsList = el('ul', 'howto-list');
    for (const key of [
      'howToPlayControlMouse',
      'howToPlayControlTouch',
      'howToPlayControlKeyboard',
    ] as const) {
      controlsList.appendChild(el('li', undefined, i18n.t(key)));
    }
    controlsSec.appendChild(controlsList);
    body.appendChild(controlsSec);

    const shortcutsSec = el('div', 'dialog-section');
    shortcutsSec.appendChild(el('h3', undefined, i18n.t('howToPlayShortcutsHeading')));
    const shortcutsList = el('dl', 'shortcuts-grid');
    for (const [keyMsg, descMsg] of [
      ['shortcutUndoKey', 'shortcutUndoDesc'],
      ['shortcutHintKey', 'shortcutHintDesc'],
      ['shortcutPauseKey', 'shortcutPauseDesc'],
      ['shortcutDrawKey', 'shortcutDrawDesc'],
      ['shortcutAutoCompleteKey', 'shortcutAutoCompleteDesc'],
      ['shortcutMenuKey', 'shortcutMenuDesc'],
      ['shortcutEscapeKey', 'shortcutEscapeDesc'],
    ] as const) {
      const dt = el('dt', 'shortcut-key-cell');
      dt.appendChild(el('kbd', 'shortcut-kbd', i18n.t(keyMsg)));
      const dd = el('dd', 'shortcut-desc-cell', i18n.t(descMsg));
      shortcutsList.append(dt, dd);
    }
    shortcutsSec.appendChild(shortcutsList);
    body.appendChild(shortcutsSec);

    panel.appendChild(body);

    const actions = el('div', 'dialog-actions');
    const doneBtn = el('button', 'btn btn-primary', i18n.t('btnHowToPlayDone'));
    doneBtn.type = 'button';
    doneBtn.dataset.testid = 'btn-tutorial-close';
    doneBtn.addEventListener('click', () => callbacks.onCloseHowToPlay(howToPlayFromMenu));
    actions.appendChild(doneBtn);
    panel.appendChild(actions);

    return panel;
  }

  function buildUpdatePromptPanel(updateState: UpdateViewState): HTMLElement {
    const panel = el('div', 'dialog-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'update-prompt-dialog-title');
    panel.dataset.testid = 'dialog-update-prompt';

    const header = el('div', 'dialog-header');
    const title = el('h2', 'dialog-title', i18n.t('updatePromptTitle'));
    title.id = 'update-prompt-dialog-title';
    header.appendChild(title);
    panel.appendChild(header);

    const body = el('div', 'dialog-body');
    const message = updateState.availableVersion
      ? i18n.t('updatePromptBody', { version: updateState.availableVersion })
      : i18n.t('updatePromptBodyFallback');
    body.appendChild(el('p', undefined, message));

    if (updateState.availableNotes.length > 0) {
      const ul = el('ul', 'update-notes');
      for (const note of updateState.availableNotes) {
        ul.appendChild(el('li', undefined, note));
      }
      body.appendChild(ul);
    }

    body.appendChild(el('p', 'install-hint', i18n.t('updatePromptProgressHint')));
    panel.appendChild(body);

    const actions = el('div', 'dialog-actions');
    const laterBtn = el('button', 'btn', i18n.t('btnUpdatePromptLater'));
    laterBtn.type = 'button';
    laterBtn.dataset.testid = 'btn-update-prompt-later';
    laterBtn.addEventListener('click', () => callbacks.onDismissUpdatePrompt());

    const installBtn = el('button', 'btn btn-primary', i18n.t('btnUpdatePromptInstall'));
    installBtn.type = 'button';
    installBtn.dataset.testid = 'btn-update-prompt-install';
    installBtn.addEventListener('click', () => callbacks.onApplyUpdate());

    actions.append(laterBtn, installBtn);
    panel.appendChild(actions);

    return panel;
  }

  return {
    root,
    toastContainer,

    getActiveDialog() {
      return activeDialog;
    },

    openMenu(game, dailyInfo, installState, updateState) {
      const panel = buildMenuPanel(game, dailyInfo, installState, updateState);
      showPanel('menu', panel, '[data-testid="btn-menu-close"]');
    },

    refreshMenu(game, dailyInfo, installState, updateState) {
      if (activeDialog !== 'menu') return;
      const prevTestId =
        document.activeElement instanceof HTMLElement
          ? document.activeElement.dataset.testid
          : undefined;
      const panel = buildMenuPanel(game, dailyInfo, installState, updateState);
      backdrop.innerHTML = '';
      backdrop.appendChild(panel);
      if (prevTestId) {
        panel.querySelector<HTMLElement>(`[data-testid="${prevTestId}"]`)?.focus();
      }
    },

    openSettings(settings) {
      const panel = buildSettingsPanel(settings);
      showPanel('settings', panel, '[data-testid="setting-language"]');
    },

    refreshSettings(settings) {
      if (activeDialog !== 'settings') return;
      const prevTestId =
        document.activeElement instanceof HTMLElement
          ? document.activeElement.dataset.testid
          : undefined;
      const panel = buildSettingsPanel(settings);
      backdrop.innerHTML = '';
      backdrop.appendChild(panel);
      if (prevTestId) {
        panel.querySelector<HTMLElement>(`[data-testid="${prevTestId}"]`)?.focus();
      }
    },

    openStats(stats, extendedStats, daily, currentLevel) {
      const panel = buildStatsPanel(stats, extendedStats, daily, currentLevel);
      showPanel('stats', panel, '[data-testid="btn-stats-back"]');
    },

    refreshStats(stats, extendedStats, daily, currentLevel) {
      if (activeDialog !== 'stats') return;
      const prevTestId =
        document.activeElement instanceof HTMLElement
          ? document.activeElement.dataset.testid
          : undefined;
      const panel = buildStatsPanel(stats, extendedStats, daily, currentLevel);
      backdrop.innerHTML = '';
      backdrop.appendChild(panel);
      if (prevTestId) {
        panel.querySelector<HTMLElement>(`[data-testid="${prevTestId}"]`)?.focus();
      }
    },

    openHowToPlay(openedFromMenu) {
      howToPlayFromMenu = openedFromMenu;
      const panel = buildHowToPlayPanel();
      showPanel('how-to-play', panel, '[data-testid="btn-tutorial-close"]');
    },

    openUpdatePrompt(updateState) {
      const panel = buildUpdatePromptPanel(updateState);
      showPanel('update-prompt', panel, '[data-testid="btn-update-prompt-install"]');
    },

    refreshUpdatePrompt(updateState) {
      if (activeDialog !== 'update-prompt') return;
      const prevTestId =
        document.activeElement instanceof HTMLElement
          ? document.activeElement.dataset.testid
          : undefined;
      const panel = buildUpdatePromptPanel(updateState);
      backdrop.innerHTML = '';
      backdrop.appendChild(panel);
      if (prevTestId) {
        panel.querySelector<HTMLElement>(`[data-testid="${prevTestId}"]`)?.focus();
      }
    },

    openConfirmRestart(movesMade) {
      const panel = el('div', 'dialog-panel');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', 'confirm-restart-title');
      panel.dataset.testid = 'dialog-confirm-restart';

      const header = el('div', 'dialog-header');
      const title = el('h2', 'dialog-title', i18n.t('confirmRestartTitle'));
      title.id = 'confirm-restart-title';
      header.appendChild(title);
      panel.appendChild(header);

      const body = el(
        'div',
        'dialog-body',
        movesMade > 0
          ? i18n.t('confirmRestartBodyWithLoss')
          : i18n.t('confirmRestartBodyNoLoss'),
      );
      panel.appendChild(body);

      const actions = el('div', 'dialog-actions');
      const cancelBtn = el('button', 'btn', i18n.t('btnCancel'));
      cancelBtn.type = 'button';
      cancelBtn.dataset.testid = 'btn-cancel-restart';
      cancelBtn.addEventListener('click', () => callbacks.onCancelRestart());

      const confirmBtn = el(
        'button',
        movesMade > 0 ? 'btn btn-danger' : 'btn btn-primary',
        i18n.t('btnConfirmRestart'),
      );
      confirmBtn.type = 'button';
      confirmBtn.dataset.testid = 'btn-confirm-restart';
      confirmBtn.addEventListener('click', () => callbacks.onConfirmRestart());

      actions.append(cancelBtn, confirmBtn);
      panel.appendChild(actions);

      showPanel('confirm-restart', panel, '[data-testid="btn-cancel-restart"]');
    },

    openConfirmGiveUp(isDaily = false) {
      const panel = el('div', 'dialog-panel');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', 'confirm-giveup-title');
      panel.dataset.testid = 'dialog-confirm-give-up';

      const header = el('div', 'dialog-header');
      const title = el('h2', 'dialog-title', i18n.t('confirmGiveUpTitle'));
      title.id = 'confirm-giveup-title';
      header.appendChild(title);
      panel.appendChild(header);

      const body = el(
        'div',
        'dialog-body',
        isDaily ? i18n.t('confirmGiveUpDailyBody') : i18n.t('confirmGiveUpBody'),
      );
      panel.appendChild(body);

      const actions = el('div', 'dialog-actions');
      const cancelBtn = el('button', 'btn', i18n.t('btnCancel'));
      cancelBtn.type = 'button';
      cancelBtn.dataset.testid = 'btn-cancel-give-up';
      cancelBtn.addEventListener('click', () => callbacks.onCancelGiveUp());

      const confirmBtn = el('button', 'btn btn-danger', i18n.t('btnConfirmGiveUp'));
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
      const title = el('h2', 'dialog-title', i18n.t('confirmDeleteTitle'));
      title.id = 'confirm-delete-title';
      header.appendChild(title);
      panel.appendChild(header);

      const body = el('div', 'dialog-body', i18n.t('confirmDeleteBody'));
      panel.appendChild(body);

      const actions = el('div', 'dialog-actions');
      const cancelBtn = el('button', 'btn', i18n.t('btnCancel'));
      cancelBtn.type = 'button';
      cancelBtn.dataset.testid = 'btn-cancel-delete-profile';
      cancelBtn.addEventListener('click', () => callbacks.onCancelDeleteProfile());

      const confirmBtn = el('button', 'btn btn-danger', i18n.t('btnConfirmDelete'));
      confirmBtn.type = 'button';
      confirmBtn.dataset.testid = 'btn-confirm-delete-profile';
      confirmBtn.addEventListener('click', () => callbacks.onConfirmDeleteProfile());

      actions.append(cancelBtn, confirmBtn);
      panel.appendChild(actions);

      showPanel('confirm-delete-profile', panel, '[data-testid="btn-cancel-delete-profile"]');
    },

    openConfirmImport(preview) {
      const panel = el('div', 'dialog-panel');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', 'confirm-import-title');
      panel.dataset.testid = 'dialog-confirm-import';

      const header = el('div', 'dialog-header');
      const title = el('h2', 'dialog-title', i18n.t('confirmImportTitle'));
      title.id = 'confirm-import-title';
      header.appendChild(title);
      panel.appendChild(header);

      const body = el('div', 'dialog-body');
      body.appendChild(el('p', undefined, i18n.t('confirmImportBody')));
      const summary = el(
        'p',
        'install-hint',
        i18n.t('confirmImportSummary', {
          level: preview.level,
          moves: i18n.moves(preview.moves),
          played: i18n.playedGames(preview.totalPlayed),
        }),
      );
      body.appendChild(summary);
      panel.appendChild(body);

      const actions = el('div', 'dialog-actions');
      const cancelBtn = el('button', 'btn', i18n.t('btnCancel'));
      cancelBtn.type = 'button';
      cancelBtn.dataset.testid = 'btn-cancel-import';
      cancelBtn.addEventListener('click', () => callbacks.onCancelImportBackup());

      const confirmBtn = el('button', 'btn btn-primary', i18n.t('btnConfirmImport'));
      confirmBtn.type = 'button';
      confirmBtn.dataset.testid = 'btn-confirm-import';
      confirmBtn.addEventListener('click', () => callbacks.onConfirmImportBackup());

      actions.append(cancelBtn, confirmBtn);
      panel.appendChild(actions);

      showPanel('confirm-import', panel, '[data-testid="btn-cancel-import"]');
    },

    openStuck(undosLeft) {
      const panel = el('div', 'dialog-panel');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', 'stuck-dialog-title');
      panel.dataset.testid = 'dialog-stuck';

      const header = el('div', 'dialog-header');
      const title = el('h2', 'dialog-title', i18n.t('stuckTitle'));
      title.id = 'stuck-dialog-title';
      header.appendChild(title);
      panel.appendChild(header);

      const body = el('div', 'dialog-body', i18n.t('stuckBody'));
      panel.appendChild(body);

      const actions = el('div', 'dialog-actions-end');
      if (undosLeft > 0) {
        const undoBtn = el('button', 'btn btn-primary', i18n.t('btnUndo', { count: undosLeft }));
        undoBtn.type = 'button';
        undoBtn.dataset.testid = 'btn-stuck-undo';
        undoBtn.addEventListener('click', () => callbacks.onStuckUndo());
        actions.appendChild(undoBtn);
      }

      const giveUpBtn = el('button', 'btn btn-danger', i18n.t('btnGiveUp'));
      giveUpBtn.type = 'button';
      giveUpBtn.dataset.testid = 'btn-stuck-give-up';
      giveUpBtn.addEventListener('click', () => callbacks.onStuckGiveUp());
      actions.appendChild(giveUpBtn);

      panel.appendChild(actions);
      showPanel(
        'stuck',
        panel,
        undosLeft > 0 ? '[data-testid="btn-stuck-undo"]' : '[data-testid="btn-stuck-give-up"]',
      );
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
        isFinalLevel ? i18n.t('wonTitleFinal') : i18n.t('wonTitleNormal'),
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
            ? i18n.t('wonBodyFinal')
            : i18n.t('wonBodyNormal', { level: game.level }),
        ),
      );

      const summary = el('div', 'summary-grid');
      for (const [label, value] of [
        [i18n.t('summaryLevel'), String(game.level)],
        [i18n.t('summaryTime'), formatDuration(game.elapsedMs)],
        [i18n.t('summaryMoves'), String(game.moves)],
      ] as const) {
        const item = el('div', 'summary-item');
        item.append(el('span', 'summary-label', label), el('span', 'summary-value', value));
        summary.appendChild(item);
      }
      body.appendChild(summary);
      panel.appendChild(body);

      const actions = el('div', 'dialog-actions-end');
      if (!isFinalLevel) {
        const nextBtn = el(
          'button',
          'btn btn-primary',
          i18n.t('btnNextLevel', { level: game.level + 1 }),
        );
        nextBtn.type = 'button';
        nextBtn.dataset.testid = 'btn-next-level';
        nextBtn.addEventListener('click', () => callbacks.onNextLevel());
        actions.appendChild(nextBtn);
      }

      const retryBtn = el(
        'button',
        isFinalLevel ? 'btn btn-primary' : 'btn',
        i18n.t('btnRetryLevel', { level: game.level }),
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

    openDailyWon(game, dateKey, daily) {
      const panel = el('div', 'dialog-panel');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', 'won-dialog-title');
      panel.dataset.testid = 'dialog-won';
      panel.dataset.daily = 'true';

      const header = el('div', 'dialog-header');
      const title = el('h2', 'dialog-title', i18n.t('dailyWonTitle'));
      title.id = 'won-dialog-title';
      header.appendChild(title);
      panel.appendChild(header);

      const body = el('div', 'dialog-body');
      body.appendChild(el('p', undefined, i18n.t('dailyWonBody', { date: dateKey })));

      const summary = el('div', 'summary-grid');
      for (const [label, value] of [
        [i18n.t('summaryDate'), dateKey],
        [i18n.t('summaryTime'), formatDuration(game.elapsedMs)],
        [i18n.t('summaryMoves'), String(game.moves)],
        [i18n.t('summaryDailyStreak'), String(daily.currentStreak)],
        [i18n.t('summaryDailyBestStreak'), String(daily.bestStreak)],
      ] as const) {
        const item = el('div', 'summary-item');
        item.append(el('span', 'summary-label', label), el('span', 'summary-value', value));
        summary.appendChild(item);
      }
      body.appendChild(summary);
      panel.appendChild(body);

      const actions = el('div', 'dialog-actions-end');
      const backBtn = el('button', 'btn btn-primary', i18n.t('btnBackToCampaign'));
      backBtn.type = 'button';
      backBtn.dataset.testid = 'btn-back-to-campaign';
      backBtn.addEventListener('click', () => callbacks.onBackToCampaign());
      actions.appendChild(backBtn);

      const retryBtn = el('button', 'btn', i18n.t('btnRetryDaily'));
      retryBtn.type = 'button';
      retryBtn.dataset.testid = 'btn-retry-daily';
      retryBtn.addEventListener('click', () => callbacks.onRetryDaily());
      actions.appendChild(retryBtn);

      panel.appendChild(actions);
      showPanel('won', panel, '[data-testid="btn-back-to-campaign"]');
    },

    openLost(game) {
      const canStepDown = game.level > 1;
      const panel = el('div', 'dialog-panel');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', 'lost-dialog-title');
      panel.dataset.testid = 'dialog-lost';

      const header = el('div', 'dialog-header');
      const title = el('h2', 'dialog-title', i18n.t('lostTitle'));
      title.id = 'lost-dialog-title';
      header.appendChild(title);
      panel.appendChild(header);

      const body = el('div', 'dialog-body');
      body.appendChild(el('p', undefined, i18n.t('lostBody', { level: game.level })));

      const summary = el('div', 'summary-grid');
      for (const [label, value] of [
        [i18n.t('summaryLevel'), String(game.level)],
        [i18n.t('summaryTime'), formatDuration(game.elapsedMs)],
        [i18n.t('summaryMoves'), String(game.moves)],
      ] as const) {
        const item = el('div', 'summary-item');
        item.append(el('span', 'summary-label', label), el('span', 'summary-value', value));
        summary.appendChild(item);
      }
      body.appendChild(summary);
      panel.appendChild(body);

      const actions = el('div', 'dialog-actions-end');
      const retryBtn = el(
        'button',
        'btn btn-primary',
        i18n.t('btnRetryLevel', { level: game.level }),
      );
      retryBtn.type = 'button';
      retryBtn.dataset.testid = 'btn-retry-level';
      retryBtn.addEventListener('click', () => callbacks.onRetryLevel());
      actions.appendChild(retryBtn);

      if (canStepDown) {
        const downBtn = el('button', 'btn', i18n.t('btnPreviousLevel'));
        downBtn.type = 'button';
        downBtn.dataset.testid = 'btn-previous-level';
        downBtn.addEventListener('click', () => callbacks.onPreviousLevel());
        actions.appendChild(downBtn);
      }

      panel.appendChild(actions);
      showPanel('lost', panel, '[data-testid="btn-retry-level"]');
    },

    openDailyLost(game, dateKey) {
      const panel = el('div', 'dialog-panel');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', 'lost-dialog-title');
      panel.dataset.testid = 'dialog-lost';
      panel.dataset.daily = 'true';

      const header = el('div', 'dialog-header');
      const title = el('h2', 'dialog-title', i18n.t('dailyLostTitle'));
      title.id = 'lost-dialog-title';
      header.appendChild(title);
      panel.appendChild(header);

      const body = el('div', 'dialog-body');
      body.appendChild(el('p', undefined, i18n.t('dailyLostBody', { date: dateKey })));

      const summary = el('div', 'summary-grid');
      for (const [label, value] of [
        [i18n.t('summaryDate'), dateKey],
        [i18n.t('summaryTime'), formatDuration(game.elapsedMs)],
        [i18n.t('summaryMoves'), String(game.moves)],
      ] as const) {
        const item = el('div', 'summary-item');
        item.append(el('span', 'summary-label', label), el('span', 'summary-value', value));
        summary.appendChild(item);
      }
      body.appendChild(summary);
      panel.appendChild(body);

      const actions = el('div', 'dialog-actions-end');
      const retryBtn = el('button', 'btn btn-primary', i18n.t('btnRetryDaily'));
      retryBtn.type = 'button';
      retryBtn.dataset.testid = 'btn-retry-daily';
      retryBtn.addEventListener('click', () => callbacks.onRetryDaily());
      actions.appendChild(retryBtn);

      const backBtn = el('button', 'btn', i18n.t('btnBackToCampaign'));
      backBtn.type = 'button';
      backBtn.dataset.testid = 'btn-back-to-campaign';
      backBtn.addEventListener('click', () => callbacks.onBackToCampaign());
      actions.appendChild(backBtn);

      panel.appendChild(actions);
      showPanel('lost', panel, '[data-testid="btn-retry-daily"]');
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
      } else if (activeDialog === 'settings') {
        callbacks.onCloseSettings(false);
      } else if (activeDialog === 'stats') {
        callbacks.onCloseStats(false);
      } else if (activeDialog === 'how-to-play') {
        callbacks.onCloseHowToPlay(howToPlayFromMenu);
      } else if (activeDialog === 'update-prompt') {
        callbacks.onDismissUpdatePrompt();
      } else if (activeDialog === 'confirm-restart') {
        callbacks.onCancelRestart();
      } else if (activeDialog === 'confirm-give-up') {
        callbacks.onCancelGiveUp();
      } else if (activeDialog === 'confirm-delete-profile') {
        callbacks.onCancelDeleteProfile();
      } else if (activeDialog === 'confirm-import') {
        callbacks.onCancelImportBackup();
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
