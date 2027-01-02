import type { Messages } from './types';

export const en: Messages = {
  // App & meta
  appTitle: 'Klondike Solitaire',
  appDescription: 'Classic Klondike Solitaire — playable offline.',

  // Topbar / HUD
  hudLevel: 'Level {level} · {name}',
  hudMoveSingular: '1 move',
  hudMovePlural: '{count} moves',
  hudPasses: 'Passes: {remaining}',
  hudPassesTitle: 'Pass {pass} of {passes}',
  btnHint: 'Hint ({count})',
  btnUndo: 'Undo ({count})',
  btnPauseLabel: 'Pause game',
  btnResumeLabel: 'Resume game',
  btnInstall: 'Install',
  btnMenu: 'Menu',
  menuUpdateBadgeLabel: 'Update available',

  // Pause overlay
  pauseTitle: 'Paused',
  pauseBody: 'The board is hidden while paused.',
  btnResume: 'Resume',

  // Board & cards
  boardAriaLabel: 'Game board',
  btnAutoComplete: 'Auto-complete',
  stockCardsSingular: 'Stock, 1 card',
  stockCardsPlural: 'Stock, {count} cards',
  stockRecycle: 'Recycle stock',
  stockEmpty: 'Stock empty',
  hintBadgeStock: 'Stock',
  hintBadgeSource: 'Hint',
  hintBadgeTarget: 'Here',
  wasteCardAria: 'Waste pile: {card}',
  foundationEmptyAria: '{suit} foundation, empty',
  foundationCardAria: '{suit} foundation, {card}',
  tableauEmptyAria: 'Column {col}, empty',
  tableauCardAria: '{card}, column {col}',
  tableauCardSelectedSuffix: ', selected',
  emptyKingSymbol: 'K',

  // Suits & ranks
  suitClub: 'Clubs',
  suitDiamond: 'Diamonds',
  suitHeart: 'Hearts',
  suitSpade: 'Spades',
  rankAce: 'Ace',
  rankJack: 'Jack',
  rankQueen: 'Queen',
  rankKing: 'King',
  cardNamePattern: '{rank} of {suit}',

  // Level names
  levelName1: 'Beginner',
  levelName2: 'Easy',
  levelName3: 'Medium',
  levelName4: 'Tricky',
  levelName5: 'Advanced',
  levelName6: 'Hard',
  levelName7: 'Very Hard',
  levelName8: 'Master',

  // Menu dialog
  menuTitle: 'Menu',
  btnClose: 'Close',
  btnBackToMenu: 'Back to menu',
  menuSectionGame: 'Current game',
  btnRestartGame: 'Restart game',
  btnGiveUp: 'Give up',
  menuSectionHelpSettings: 'Settings & help',
  btnSettings: 'Settings',
  btnHowToPlay: 'How to play',
  menuSectionInstall: 'Install app',
  installAddressBarHint:
    "To install, click the install icon in your browser's address bar.",
  menuSectionUpdates: 'Version & Updates',
  installedVersionLabel: 'Installed version: ',
  updateChecking: 'Checking for updates',
  updateUpToDate: 'App is up to date',
  updateOffline: 'Offline',
  updateAvailable: 'Version {version} available',
  updateFallbackVersion: 'new',
  btnApplyUpdate: 'Update now',
  btnCheckUpdates: 'Check for updates',
  menuSectionStats: 'Statistics',
  statsColLevel: 'Level',
  statsColPlayed: 'Played',
  statsColWon: 'Won',
  statsColBestTime: 'Best time',
  menuSectionProfile: 'Profile',
  btnDeleteProfile: 'Delete profile',

  // Settings dialog
  settingsTitle: 'Settings',
  settingsSectionLanguage: 'Language',
  settingsLanguageLabel: 'Display language',
  settingsOptionSystem: 'System',
  settingsLanguageDe: 'Deutsch',
  settingsLanguageEn: 'English',
  settingsSectionAudio: 'Audio',
  settingsSoundLabel: 'Sound effects',
  settingsSoundOn: 'On',
  settingsSoundOff: 'Off',
  settingsVolumeLabel: 'Volume',
  settingsSectionMotion: 'Motion',
  settingsAnimationsLabel: 'Animations',
  settingsAnimationsReduced: 'Reduced',
  settingsAnimationsFull: 'Full',
  settingsSectionGameplay: 'Gameplay',
  settingsTapToMoveLabel: 'Single-tap auto-move',
  settingsAutoFoundationLabel: 'Auto-move safe cards to foundations',
  settingsLeftHandedLabel: 'Left-handed layout',
  settingsToggleOn: 'On',
  settingsToggleOff: 'Off',
  settingsSectionBackup: 'Backup',
  settingsBackupHint:
    'Export your full profile as a JSON file or restore a previously saved backup.',
  btnExportBackup: 'Export backup',
  btnImportBackup: 'Import backup',

  // How-to-play dialog
  howToPlayTitle: 'How to play',
  howToPlayRulesHeading: 'Rules',
  howToPlayRuleGoal:
    'Goal: Move all 52 cards to the four foundations sorted by suit, ascending from Ace to King.',
  howToPlayRuleTableau:
    'Tableau: Stack cards downward in alternating colors (red on black, black on red). Only a King may be placed on an empty column. Uncovered face-down cards flip automatically.',
  howToPlayRuleStock:
    'Stock: Draw cards from the face-down stock pile. When empty, recycle the waste pile back to the stock (Level 8 allows up to 3 passes).',
  howToPlayRuleLevels:
    'Levels: Levels 1–4 draw 1 card, Levels 5–8 draw 3 cards. All 640 deals are verified winnable.',
  howToPlayControlsHeading: 'Controls',
  howToPlayControlMouse:
    'Mouse: Drag and drop cards or click to select and place. Double-click a top card to send it straight to its foundation.',
  howToPlayControlTouch:
    'Touch: Drag and drop with one finger or tap to select and place. Double-tap sends a top card to its foundation.',
  howToPlayControlKeyboard:
    'Keyboard: Move between piles and cards with Tab / Shift+Tab, select or place with Enter or Space, and cancel selection or close dialogs with Escape.',
  howToPlayShortcutsHeading: 'Keyboard shortcuts',
  shortcutUndoKey: 'Z / Ctrl+Z',
  shortcutUndoDesc: 'Undo last move',
  shortcutHintKey: 'H',
  shortcutHintDesc: 'Show hint',
  shortcutPauseKey: 'P',
  shortcutPauseDesc: 'Pause or resume game',
  shortcutDrawKey: 'D / Space',
  shortcutDrawDesc: 'Draw or recycle stock',
  shortcutAutoCompleteKey: 'A',
  shortcutAutoCompleteDesc: 'Auto-complete (when available)',
  shortcutMenuKey: 'M',
  shortcutMenuDesc: 'Open or close menu',
  shortcutEscapeKey: 'Esc',
  shortcutEscapeDesc: 'Close dialog, resume pause, or clear selection',
  btnHowToPlayDone: 'Got it',

  // Confirmations
  confirmGiveUpTitle: 'Give up game?',
  confirmGiveUpBody:
    'The current game will be counted as a loss. Do you really want to give up?',
  btnCancel: 'Cancel',
  btnConfirmGiveUp: 'Yes, give up',

  confirmRestartTitle: 'Restart game?',
  confirmRestartBodyWithLoss:
    'The round will restart from the beginning with the same cards. Since moves have already been made, the current attempt will count as a loss.',
  confirmRestartBodyNoLoss: 'The round will restart from the beginning with the same cards.',
  btnConfirmRestart: 'Restart',

  confirmDeleteTitle: 'Delete profile?',
  confirmDeleteBody:
    'Your current level, all statistics, and the ongoing game will be permanently lost. A new profile will then start at Level 1.',
  btnConfirmDelete: 'Delete profile permanently',

  confirmImportTitle: 'Import backup?',
  confirmImportBody:
    'Your current game, statistics, and settings will be replaced by the backup file. Do you want to continue?',
  confirmImportSummary: 'Contains: Level {level}, {moves}, {played}.',
  playedGamesSingular: '1 game played',
  playedGamesPlural: '{count} games played',
  btnConfirmImport: 'Yes, import',

  // End-of-game & stuck dialogs
  stuckTitle: 'No moves left',
  stuckBody: 'There are no meaningful moves left. You can undo the last move or give up.',
  wonTitleFinal: 'Congratulations!',
  wonTitleNormal: 'You won!',
  wonBodyFinal: 'You mastered Level 8 (Master) and placed all 52 cards on the foundations!',
  wonBodyNormal: 'All 52 cards placed on Level {level}.',
  summaryLevel: 'Level',
  summaryTime: 'Time',
  summaryMoves: 'Moves',
  btnNextLevel: 'Continue to Level {level}',
  btnRetryLevel: 'Play Level {level} again',
  lostTitle: 'Game lost',
  lostBody: 'Level {level} could not be completed this time.',
  btnPreviousLevel: 'Step down one level',

  // Toasts
  toastBrokenSave: 'Corrupted save backed up. Started a new game on Level 1.',
  toastUpdated: 'Updated to version {version}',
  toastRestarted: 'Game restarted.',
  toastBackupExported: 'Backup downloaded.',
  toastBackupImported: 'Backup imported successfully.',
  toastBackupInvalid: 'Invalid backup file. Save data was not changed.',
  toastNoHint: 'No hint available.',

  // Screen reader announcements
  srStockDrawn: 'Drew {card}',
  srStockRecycled: 'Stock recycled',
  srMovedToFoundation: 'Placed {card} on {suit} foundation',
  srMovedToTableau: 'Moved {card} to column {col}',
  srCardFlipped: 'Revealed {card}',
  srCardSelected: 'Selected {card}',
  srSelectionCleared: 'Selection cleared',
  srInvalidMove: 'Invalid move',
  srUndo: 'Move undone',
  srAutoComplete: 'Auto-completing remaining cards',
  srHintStock: 'Hint: Draw from stock',
  srHintToFoundation: 'Hint: Move {card} to {suit} foundation',
  srHintToTableau: 'Hint: Move {card} to column {col}',
  srWon: 'You won! All 52 cards placed.',
  srStuck: 'No moves left.',
  srLost: 'Game lost.',
  srPaused: 'Game paused.',
  srResumed: 'Game resumed.',
};
