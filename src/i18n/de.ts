import type { Messages } from './types';

export const de: Messages = {
  // App & meta
  appTitle: 'Klondike Solitaire',
  appDescription: 'Klassisches Klondike Solitaire — offline spielbar.',

  // Topbar / HUD
  hudLevel: 'Stufe {level} · {name}',
  hudMoveSingular: '1 Zug',
  hudMovePlural: '{count} Züge',
  hudPasses: 'Durchläufe: {remaining}',
  hudPassesTitle: 'Durchlauf {pass} von {passes}',
  btnHint: 'Tipp ({count})',
  btnUndo: 'Zurück ({count})',
  btnPauseLabel: 'Spiel pausieren',
  btnResumeLabel: 'Spiel fortsetzen',
  btnInstall: 'Installieren',
  btnMenu: 'Menü',
  menuUpdateBadgeLabel: 'Update verfügbar',

  // Pause overlay
  pauseTitle: 'Pausiert',
  pauseBody: 'Das Spielfeld ist während der Pause verdeckt.',
  btnResume: 'Fortsetzen',

  // Board & cards
  boardAriaLabel: 'Spieltisch',
  btnAutoComplete: 'Fertig legen',
  stockCardsSingular: 'Stapel, 1 Karte',
  stockCardsPlural: 'Stapel, {count} Karten',
  stockRecycle: 'Stapel umdrehen',
  stockEmpty: 'Stapel leer',
  hintBadgeStock: 'Stapel',
  hintBadgeSource: 'Tipp',
  hintBadgeTarget: 'Hierhin',
  wasteCardAria: 'Offener Stapel: {card}',
  foundationEmptyAria: 'Ablage {suit}, leer',
  foundationCardAria: 'Ablage {suit}, {card}',
  tableauEmptyAria: 'Spalte {col}, leer',
  tableauCardAria: '{card}, Spalte {col}',
  tableauCardSelectedSuffix: ', ausgewählt',
  emptyKingSymbol: 'K',

  // Suits & ranks
  suitClub: 'Kreuz',
  suitDiamond: 'Karo',
  suitHeart: 'Herz',
  suitSpade: 'Pik',
  rankAce: 'Ass',
  rankJack: 'Bube',
  rankQueen: 'Dame',
  rankKing: 'König',
  cardNamePattern: '{suit} {rank}',

  // Level names
  levelName1: 'Einsteiger',
  levelName2: 'Leicht',
  levelName3: 'Mittel',
  levelName4: 'Knifflig',
  levelName5: 'Fortgeschritten',
  levelName6: 'Schwer',
  levelName7: 'Sehr schwer',
  levelName8: 'Meister',

  // Menu dialog
  menuTitle: 'Menü',
  btnClose: 'Schließen',
  btnBackToMenu: 'Zurück zum Menü',
  menuSectionGame: 'Aktuelles Spiel',
  btnRestartGame: 'Runde neu starten',
  btnGiveUp: 'Aufgeben',
  menuSectionHelpSettings: 'Einstellungen & Hilfe',
  btnSettings: 'Einstellungen',
  btnHowToPlay: 'Spielanleitung',
  menuSectionInstall: 'App installieren',
  installAddressBarHint:
    'Zum Installieren auf das Installationssymbol in der Adressleiste des Browsers klicken.',
  menuSectionUpdates: 'Version & Updates',
  installedVersionLabel: 'Installierte Version: ',
  updateChecking: 'Suche läuft',
  updateUpToDate: 'App ist aktuell',
  updateOffline: 'Keine Verbindung',
  updateAvailable: 'Version {version} verfügbar',
  updateFallbackVersion: 'neu',
  btnApplyUpdate: 'Jetzt aktualisieren',
  btnCheckUpdates: 'Nach Updates suchen',
  menuSectionStats: 'Statistik',
  statsColLevel: 'Stufe',
  statsColPlayed: 'Gespielt',
  statsColWon: 'Gewonnen',
  statsColBestTime: 'Bestzeit',
  menuSectionProfile: 'Profil',
  btnDeleteProfile: 'Profil löschen',

  // Settings dialog
  settingsTitle: 'Einstellungen',
  settingsSectionLanguage: 'Sprache',
  settingsLanguageLabel: 'Anzeigesprache',
  settingsOptionSystem: 'System',
  settingsLanguageDe: 'Deutsch',
  settingsLanguageEn: 'English',
  settingsSectionAudio: 'Ton',
  settingsSoundLabel: 'Soundeffekte',
  settingsSoundOn: 'An',
  settingsSoundOff: 'Aus',
  settingsVolumeLabel: 'Lautstärke',
  settingsSectionMotion: 'Bewegung',
  settingsAnimationsLabel: 'Animationen',
  settingsAnimationsReduced: 'Reduziert',
  settingsAnimationsFull: 'Voll',
  settingsSectionGameplay: 'Spielkomfort',
  settingsTapToMoveLabel: 'Antippen zum Ablegen',
  settingsAutoFoundationLabel: 'Sichere Karten automatisch ablegen',
  settingsLeftHandedLabel: 'Linkshänder-Layout',
  settingsToggleOn: 'An',
  settingsToggleOff: 'Aus',
  settingsSectionBackup: 'Datensicherung',
  settingsBackupHint:
    'Sichere dein gesamtes Profil als JSON-Datei oder stelle eine frühere Sicherung wieder her.',
  btnExportBackup: 'Sicherung exportieren',
  btnImportBackup: 'Sicherung importieren',

  // How-to-play dialog
  howToPlayTitle: 'Spielanleitung',
  howToPlayRulesHeading: 'Spielregeln',
  howToPlayRuleGoal:
    'Ziel: Lege alle 52 Karten nach Farbe sortiert auf die vier Ablagen — jeweils vom Ass bis zum König.',
  howToPlayRuleTableau:
    'Auslage: Karten werden absteigend in wechselnder Farbe (Rot auf Schwarz, Schwarz auf Rot) gestapelt. Auf leere Spalten darf nur ein König. Freigelegte verdeckte Karten decken sich automatisch auf.',
  howToPlayRuleStock:
    'Stapel: Ziehe neue Karten vom verdeckten Stapel. Ist der Stapel leer, kannst du ihn wieder umdrehen (auf Stufe 8 sind maximal 3 Durchläufe erlaubt).',
  howToPlayRuleLevels:
    'Stufen: Stufen 1–4 ziehen 1 Karte, Stufen 5–8 ziehen 3 Karten. Alle 640 Startwerte sind nachweislich gewinnbar.',
  howToPlayControlsHeading: 'Steuerung',
  howToPlayControlMouse:
    'Maus: Karte ziehen und ablegen oder per Klick auswählen und Ziel anklicken. Doppelklick auf eine oberste Karte legt sie direkt auf die Ablage.',
  howToPlayControlTouch:
    'Touch: Mit dem Finger ziehen und ablegen oder antippen zum Auswählen und Platzieren. Doppeltippen legt direkt auf die Ablage.',
  howToPlayControlKeyboard:
    'Tastatur: Mit Tab/Umschalt+Tab zwischen Stapeln und Karten wechseln, mit Enter oder Leertaste auswählen und ablegen, mit Escape Auswahl oder Dialoge schließen.',
  howToPlayShortcutsHeading: 'Tastenkürzel',
  shortcutUndoKey: 'Z / Strg+Z',
  shortcutUndoDesc: 'Letzten Zug rückgängig machen',
  shortcutHintKey: 'H',
  shortcutHintDesc: 'Tipp anzeigen',
  shortcutPauseKey: 'P',
  shortcutPauseDesc: 'Spiel pausieren oder fortsetzen',
  shortcutDrawKey: 'D / Leertaste',
  shortcutDrawDesc: 'Vom Stapel ziehen oder umdrehen',
  shortcutAutoCompleteKey: 'A',
  shortcutAutoCompleteDesc: 'Fertig legen (wenn verfügbar)',
  shortcutMenuKey: 'M',
  shortcutMenuDesc: 'Menü öffnen oder schließen',
  shortcutEscapeKey: 'Esc',
  shortcutEscapeDesc: 'Dialog schließen, Pause beenden oder Auswahl aufheben',
  btnHowToPlayDone: 'Verstanden',

  // Confirmations
  confirmGiveUpTitle: 'Spiel aufgeben?',
  confirmGiveUpBody:
    'Das laufende Spiel wird als verloren gewertet. Möchtest du wirklich aufgeben?',
  btnCancel: 'Abbrechen',
  btnConfirmGiveUp: 'Ja, aufgeben',

  confirmRestartTitle: 'Runde neu starten?',
  confirmRestartBodyWithLoss:
    'Die Runde wird mit denselben Karten von vorn gestartet. Da bereits Züge gemacht wurden, wird der bisherige Versuch als verloren gewertet.',
  confirmRestartBodyNoLoss: 'Die Runde wird mit denselben Karten von vorn gestartet.',
  btnConfirmRestart: 'Neu starten',

  confirmDeleteTitle: 'Profil wirklich löschen?',
  confirmDeleteBody:
    'Deine aktuelle Stufe, die gesamte Statistik und das laufende Spiel gehen unwiderruflich verloren. Danach startet ein neues Profil auf Stufe 1.',
  btnConfirmDelete: 'Profil endgültig löschen',

  confirmImportTitle: 'Sicherung importieren?',
  confirmImportBody:
    'Dein aktueller Spielstand, deine Statistik und deine Einstellungen werden durch die Sicherungsdatei ersetzt. Möchtest du fortfahren?',
  confirmImportSummary: 'Inhalt: Stufe {level}, {moves}, {played}.',
  playedGamesSingular: '1 gespielte Partie',
  playedGamesPlural: '{count} gespielte Partien',
  btnConfirmImport: 'Ja, importieren',

  // End-of-game & stuck dialogs
  stuckTitle: 'Kein Zug mehr möglich',
  stuckBody:
    'Es gibt keinen sinnvollen Zug mehr. Du kannst den letzten Zug zurücknehmen oder aufgeben.',
  wonTitleFinal: 'Herzlichen Glückwunsch!',
  wonTitleNormal: 'Gewonnen!',
  wonBodyFinal: 'Du hast Stufe 8 (Meister) erfolgreich gemeistert und alle 52 Karten abgelegt!',
  wonBodyNormal: 'Alle 52 Karten auf Stufe {level} abgelegt.',
  summaryLevel: 'Stufe',
  summaryTime: 'Zeit',
  summaryMoves: 'Züge',
  btnNextLevel: 'Weiter zu Stufe {level}',
  btnRetryLevel: 'Stufe {level} nochmal',
  lostTitle: 'Spiel verloren',
  lostBody: 'Stufe {level} konnte diesmal nicht abgeschlossen werden.',
  btnPreviousLevel: 'Eine Stufe runter',

  // Toasts
  toastBrokenSave: 'Beschädigter Spielstand gesichert. Neues Spiel auf Stufe 1 gestartet.',
  toastUpdated: 'Aktualisiert auf Version {version}',
  toastRestarted: 'Runde neu gestartet.',
  toastBackupExported: 'Sicherung wurde heruntergeladen.',
  toastBackupImported: 'Sicherung erfolgreich importiert.',
  toastBackupInvalid: 'Ungültige Sicherungsdatei. Spielstand wurde nicht verändert.',
  toastNoHint: 'Kein Tipp verfügbar.',

  // Screen reader announcements
  srStockDrawn: 'Gezogen: {card}',
  srStockRecycled: 'Stapel umgedreht',
  srMovedToFoundation: '{card} auf Ablage {suit} gelegt',
  srMovedToTableau: '{card} auf Spalte {col} gelegt',
  srCardFlipped: 'Aufgedeckt: {card}',
  srCardSelected: 'Ausgewählt: {card}',
  srSelectionCleared: 'Auswahl aufgehoben',
  srInvalidMove: 'Ungültiger Zug',
  srUndo: 'Zug rückgängig gemacht',
  srAutoComplete: 'Karten werden automatisch fertig gelegt',
  srHintStock: 'Tipp: Vom Stapel ziehen',
  srHintToFoundation: 'Tipp: {card} auf Ablage {suit} legen',
  srHintToTableau: 'Tipp: {card} auf Spalte {col} legen',
  srWon: 'Gewonnen! Alle 52 Karten abgelegt.',
  srStuck: 'Kein Zug mehr möglich.',
  srLost: 'Spiel verloren.',
  srPaused: 'Spiel pausiert.',
  srResumed: 'Spiel fortgesetzt.',
};
