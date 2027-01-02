export type Locale = 'de' | 'en';
export type LanguageSetting = 'system' | Locale;

export interface Messages {
  // App & meta
  appTitle: string;
  appDescription: string;

  // Topbar / HUD
  hudLevel: string;
  hudDaily: string;
  hudMoveSingular: string;
  hudMovePlural: string;
  hudPasses: string;
  hudPassesTitle: string;
  btnHint: string;
  btnUndo: string;
  btnPauseLabel: string;
  btnResumeLabel: string;
  btnInstall: string;
  btnMenu: string;
  menuUpdateBadgeLabel: string;

  // Pause overlay
  pauseTitle: string;
  pauseBody: string;
  btnResume: string;

  // Board & cards
  boardAriaLabel: string;
  btnAutoComplete: string;
  stockCardsSingular: string;
  stockCardsPlural: string;
  stockRecycle: string;
  stockEmpty: string;
  hintBadgeStock: string;
  hintBadgeSource: string;
  hintBadgeTarget: string;
  wasteCardAria: string;
  foundationEmptyAria: string;
  foundationCardAria: string;
  tableauEmptyAria: string;
  tableauCardAria: string;
  tableauCardSelectedSuffix: string;
  emptyKingSymbol: string;

  // Suits & ranks
  suitClub: string;
  suitDiamond: string;
  suitHeart: string;
  suitSpade: string;
  rankAce: string;
  rankJack: string;
  rankQueen: string;
  rankKing: string;
  cardNamePattern: string;

  // Level names
  levelName1: string;
  levelName2: string;
  levelName3: string;
  levelName4: string;
  levelName5: string;
  levelName6: string;
  levelName7: string;
  levelName8: string;

  // Menu dialog
  menuTitle: string;
  btnClose: string;
  btnBackToMenu: string;
  menuSectionGame: string;
  btnRestartGame: string;
  btnGiveUp: string;
  btnMenuDaily: string;
  btnBackToCampaign: string;
  menuDailyHint: string;
  menuDailyDoneHint: string;
  menuDailyActiveHint: string;
  menuSectionHelpSettings: string;
  btnSettings: string;
  btnHowToPlay: string;
  btnOpenStats: string;
  menuSectionInstall: string;
  installAddressBarHint: string;
  menuSectionUpdates: string;
  installedVersionLabel: string;
  updateChecking: string;
  updateUpToDate: string;
  updateOffline: string;
  updateAvailable: string;
  updateFallbackVersion: string;
  btnApplyUpdate: string;
  btnCheckUpdates: string;

  // Update prompt dialog
  updatePromptTitle: string;
  updatePromptBody: string;
  updatePromptBodyFallback: string;
  updatePromptProgressHint: string;
  btnUpdatePromptInstall: string;
  btnUpdatePromptLater: string;

  menuSectionStats: string;
  statsTitle: string;
  statsSectionOverview: string;
  statsSectionDaily: string;
  statsSectionPerLevel: string;
  statsTotalPlayed: string;
  statsTotalWon: string;
  statsWinRate: string;
  statsCurrentStreak: string;
  statsBestStreak: string;
  statsAvgWinTime: string;
  statsOverallBestTime: string;
  statsDailyCompleted: string;
  statsDailyStreak: string;
  statsDailyBestStreak: string;
  statsDailyBestTime: string;
  statsColLevel: string;
  statsColPlayed: string;
  statsColWon: string;
  statsColBestTime: string;
  menuSectionProfile: string;
  btnDeleteProfile: string;

  // Settings dialog
  settingsTitle: string;
  settingsSectionLanguage: string;
  settingsLanguageLabel: string;
  settingsOptionSystem: string;
  settingsLanguageDe: string;
  settingsLanguageEn: string;
  settingsSectionAppearance: string;
  settingsThemeLabel: string;
  settingsThemeDark: string;
  settingsThemeLight: string;
  settingsTableColorLabel: string;
  settingsTableClassicGreen: string;
  settingsTableRoyalBlue: string;
  settingsTableBurgundy: string;
  settingsTableSlate: string;
  settingsCardBackLabel: string;
  settingsCardBackBlue: string;
  settingsCardBackRed: string;
  settingsCardBackEmerald: string;
  settingsCardBackGold: string;
  settingsSectionAudio: string;
  settingsSoundLabel: string;
  settingsSoundOn: string;
  settingsSoundOff: string;
  settingsVolumeLabel: string;
  settingsSectionMotion: string;
  settingsAnimationsLabel: string;
  settingsAnimationsReduced: string;
  settingsAnimationsFull: string;
  settingsSectionGameplay: string;
  settingsTapToMoveLabel: string;
  settingsAutoFoundationLabel: string;
  settingsLeftHandedLabel: string;
  settingsToggleOn: string;
  settingsToggleOff: string;
  settingsSectionBackup: string;
  settingsBackupHint: string;
  btnExportBackup: string;
  btnImportBackup: string;

  // How-to-play dialog
  howToPlayTitle: string;
  howToPlayRulesHeading: string;
  howToPlayRuleGoal: string;
  howToPlayRuleTableau: string;
  howToPlayRuleStock: string;
  howToPlayRuleLevels: string;
  howToPlayControlsHeading: string;
  howToPlayControlMouse: string;
  howToPlayControlTouch: string;
  howToPlayControlKeyboard: string;
  howToPlayShortcutsHeading: string;
  shortcutUndoKey: string;
  shortcutUndoDesc: string;
  shortcutHintKey: string;
  shortcutHintDesc: string;
  shortcutPauseKey: string;
  shortcutPauseDesc: string;
  shortcutDrawKey: string;
  shortcutDrawDesc: string;
  shortcutAutoCompleteKey: string;
  shortcutAutoCompleteDesc: string;
  shortcutMenuKey: string;
  shortcutMenuDesc: string;
  shortcutEscapeKey: string;
  shortcutEscapeDesc: string;
  btnHowToPlayDone: string;

  // Confirmations
  confirmGiveUpTitle: string;
  confirmGiveUpBody: string;
  confirmGiveUpDailyBody: string;
  btnCancel: string;
  btnConfirmGiveUp: string;

  confirmRestartTitle: string;
  confirmRestartBodyWithLoss: string;
  confirmRestartBodyNoLoss: string;
  btnConfirmRestart: string;

  confirmDeleteTitle: string;
  confirmDeleteBody: string;
  btnConfirmDelete: string;

  confirmImportTitle: string;
  confirmImportBody: string;
  confirmImportSummary: string;
  playedGamesSingular: string;
  playedGamesPlural: string;
  btnConfirmImport: string;

  // End-of-game & stuck dialogs
  stuckTitle: string;
  stuckBody: string;
  wonTitleFinal: string;
  wonTitleNormal: string;
  wonBodyFinal: string;
  wonBodyNormal: string;
  summaryLevel: string;
  summaryTime: string;
  summaryMoves: string;
  btnNextLevel: string;
  btnRetryLevel: string;
  lostTitle: string;
  lostBody: string;
  btnPreviousLevel: string;
  dailyWonTitle: string;
  dailyWonBody: string;
  summaryDate: string;
  summaryDailyStreak: string;
  summaryDailyBestStreak: string;
  dailyLostTitle: string;
  dailyLostBody: string;
  btnRetryDaily: string;

  // Toasts
  toastBrokenSave: string;
  toastUpdated: string;
  toastRestarted: string;
  toastBackupExported: string;
  toastBackupImported: string;
  toastBackupInvalid: string;
  toastNoHint: string;

  // Screen reader announcements
  srStockDrawn: string;
  srStockRecycled: string;
  srMovedToFoundation: string;
  srMovedToTableau: string;
  srCardFlipped: string;
  srCardSelected: string;
  srSelectionCleared: string;
  srInvalidMove: string;
  srUndo: string;
  srAutoComplete: string;
  srHintStock: string;
  srHintToFoundation: string;
  srHintToTableau: string;
  srWon: string;
  srStuck: string;
  srLost: string;
  srPaused: string;
  srResumed: string;
  srDailyStarted: string;
  srReturnedToCampaign: string;
}
