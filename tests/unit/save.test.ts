import { describe, expect, it } from 'vitest';
import { createDailyGame } from '../../src/game/daily';
import { createGame, drawOrRecycleStock, moveTableauToTableau } from '../../src/game/rules';
import {
  applySettingsPatch,
  BROKEN_SAVE_KEY,
  CURRENT_SCHEMA,
  createFreshProfile,
  DEFAULT_SETTINGS,
  deleteSolitaireProfile,
  formatBackupFilename,
  hasProfileProgress,
  loadProfile,
  parseBackupJson,
  readSettings,
  restartSameDeal,
  SAVE_KEY,
  saveProfile,
  serializeBackup,
  shouldShowInitialTutorial,
  validateAndMigrateProfile,
  type StorageLike,
} from '../../src/storage/save';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  key(index: number): string | null {
    const keys = Array.from(this.map.keys());
    return keys[index] ?? null;
  }
}

describe('Profil und Spielstand', () => {
  it('speichert und lädt denselben Spielzustand vollständig', () => {
    const storage = new MemoryStorage();
    const profile = createFreshProfile(() => 0);
    profile.currentLevel = 3;
    profile.highestLevel = 4;
    profile.stats['1'] = { played: 3, won: 2, bestTimeMs: 42_000 };
    let game = createGame(3, 1);
    game = drawOrRecycleStock(game)!;
    game.elapsedMs = 15_500;
    profile.game = game;

    saveProfile(profile, storage);
    const loaded = loadProfile(storage, () => 0);

    expect(loaded.recoveredFromBroken).toBe(false);
    expect(loaded.isNewProfile).toBe(false);
    expect(loaded.profile.schema).toBe(CURRENT_SCHEMA);
    expect(loaded.profile.currentLevel).toBe(3);
    expect(loaded.profile.highestLevel).toBe(4);
    expect(loaded.profile.stats['1']).toEqual({ played: 3, won: 2, bestTimeMs: 42_000 });
    expect(loaded.profile.game).toEqual(game);
  });

  it('sichert beschädigtes JSON unter solitaire:save-broken und startet neu auf Stufe 1', () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEY, '{kaputtes json');

    const loaded = loadProfile(storage, () => 0);
    expect(loaded.recoveredFromBroken).toBe(true);
    expect(storage.getItem(BROKEN_SAVE_KEY)).toBe('{kaputtes json');
    expect(loaded.profile.currentLevel).toBe(1);
    expect(loaded.profile.game.level).toBe(1);
    expect(shouldShowInitialTutorial(loaded)).toBe(false);
  });

  it('fängt Spielstände mit fehlenden oder doppelten Karten ab (nicht genau 52 verschiedene Karten)', () => {
    const storage = new MemoryStorage();
    const profile = createFreshProfile(() => 0);
    profile.game = createGame(1, 69);
    // Remove 1 card -> only 51 cards
    profile.game.stock.pop();
    const broken51 = JSON.stringify(profile);
    storage.setItem(SAVE_KEY, broken51);

    const res51 = loadProfile(storage, () => 0);
    expect(res51.recoveredFromBroken).toBe(true);
    expect(storage.getItem(BROKEN_SAVE_KEY)).toBe(broken51);

    // Duplicate card -> 52 entries, but only 51 distinct cards
    const dupProfile = createFreshProfile(() => 0);
    dupProfile.game = createGame(1, 69);
    dupProfile.game.stock[0] = dupProfile.game.stock[1]!;
    const brokenDup = JSON.stringify(dupProfile);
    storage.setItem(SAVE_KEY, brokenDup);

    const resDup = loadProfile(storage, () => 0);
    expect(resDup.recoveredFromBroken).toBe(true);
    expect(storage.getItem(BROKEN_SAVE_KEY)).toBe(brokenDup);
  });

  it('wandelt ältere Schemas (v0 -> v2 und v1 -> v2) verlustfrei um statt sie zu verwerfen', () => {
    const storage = new MemoryStorage();
    let game = createGame(1, 69);
    game = moveTableauToTableau(game, 3, 3, 2)!;
    const legacyV0 = {
      schema: 0,
      currentLevel: 1,
      highestLevel: 2,
      stats: { '1': { played: 2, won: 1, bestTimeMs: 31_000 } },
      game,
    };

    const validatedV0 = validateAndMigrateProfile(legacyV0);
    expect(validatedV0).not.toBeNull();
    expect(validatedV0!.schema).toBe(CURRENT_SCHEMA);
    expect(validatedV0!.highestLevel).toBe(2);
    expect(validatedV0!.stats['1']).toEqual({ played: 2, won: 1, bestTimeMs: 31_000 });
    expect(validatedV0!.extendedStats).toEqual({
      currentStreak: 0,
      bestStreak: 0,
      totalWinTimeMs: 0,
      timedWins: 0,
    });
    expect(validatedV0!.daily).toEqual({
      completedDates: [],
      currentStreak: 0,
      bestStreak: 0,
      bestTimeMs: null,
      activeDateKey: null,
    });
    expect(validatedV0!.savedCampaignGame).toBeNull();
    expect(validatedV0!.game.moves).toBe(1);
    // Legacy profile with progress must not auto-show tutorial
    expect(readSettings(validatedV0!.settings).tutorialSeen).toBe(true);

    storage.setItem(SAVE_KEY, JSON.stringify(legacyV0));
    const loadedV0 = loadProfile(storage, () => 0);
    expect(loadedV0.recoveredFromBroken).toBe(false);
    expect(loadedV0.profile.schema).toBe(CURRENT_SCHEMA);
    expect(loadedV0.profile.game.moves).toBe(1);
    expect(shouldShowInitialTutorial(loadedV0)).toBe(false);
    expect(JSON.parse(storage.getItem(SAVE_KEY)!).schema).toBe(CURRENT_SCHEMA);

    // v1 -> v2 migration
    const storageV1 = new MemoryStorage();
    const legacyV1 = {
      schema: 1,
      currentLevel: 3,
      highestLevel: 5,
      playedSeeds: { '1': [69], '3': [1, 5] },
      stats: {
        '1': { played: 5, won: 4, bestTimeMs: 29_000 },
        '3': { played: 2, won: 1, bestTimeMs: 65_000 },
      },
      settings: {
        language: 'en',
        soundEnabled: false,
        soundVolume: 45,
        tapToMove: true,
        leftHanded: true,
        tutorialSeen: true,
      },
      game: drawOrRecycleStock(createGame(3, 1))!,
    };

    storageV1.setItem(SAVE_KEY, JSON.stringify(legacyV1));
    const loadedV1 = loadProfile(storageV1, () => 0);
    expect(loadedV1.recoveredFromBroken).toBe(false);
    expect(loadedV1.profile.schema).toBe(2);
    expect(loadedV1.profile.currentLevel).toBe(3);
    expect(loadedV1.profile.highestLevel).toBe(5);
    expect(loadedV1.profile.playedSeeds['3']).toEqual([1, 5]);
    expect(loadedV1.profile.stats['1']).toEqual({ played: 5, won: 4, bestTimeMs: 29_000 });
    expect(loadedV1.profile.stats['3']).toEqual({ played: 2, won: 1, bestTimeMs: 65_000 });
    expect(loadedV1.profile.game.moves).toBe(1);
    expect(readSettings(loadedV1.profile.settings)).toMatchObject({
      language: 'en',
      soundEnabled: false,
      soundVolume: 45,
      leftHanded: true,
      theme: 'system',
      tableColor: 'classic-green',
      cardBack: 'blue',
    });
    expect(loadedV1.profile.extendedStats).toEqual({
      currentStreak: 0,
      bestStreak: 0,
      totalWinTimeMs: 0,
      timedWins: 0,
    });
    expect(loadedV1.profile.daily).toEqual({
      completedDates: [],
      currentStreak: 0,
      bestStreak: 0,
      bestTimeMs: null,
      activeDateKey: null,
    });
    expect(loadedV1.profile.savedCampaignGame).toBeNull();
    expect(JSON.parse(storageV1.getItem(SAVE_KEY)!).schema).toBe(2);
  });

  it('validiert savedCampaignGame mit 52-Karten-Prüfung und bereinigt ungültige Werte sicher auf null', () => {
    const campaignGame = drawOrRecycleStock(createGame(2, 18))!;
    const dailyGame = createDailyGame('2026-04-15');

    // Valid savedCampaignGame in Daily mode is preserved
    const validDailyProfile = {
      schema: CURRENT_SCHEMA,
      currentLevel: 2,
      highestLevel: 2,
      playedSeeds: { '2': [18] },
      stats: {},
      extendedStats: { currentStreak: 2, bestStreak: 4, totalWinTimeMs: 90_000, timedWins: 2 },
      daily: {
        completedDates: ['2026-04-14'],
        currentStreak: 1,
        bestStreak: 1,
        bestTimeMs: 50_000,
        activeDateKey: '2026-04-15',
      },
      savedCampaignGame: campaignGame,
      settings: { tutorialSeen: true },
      game: dailyGame,
    };

    const validated = validateAndMigrateProfile(validDailyProfile);
    expect(validated).not.toBeNull();
    expect(validated!.daily.activeDateKey).toBe('2026-04-15');
    expect(validated!.savedCampaignGame).toEqual(campaignGame);
    // Campaign highestLevel must NOT be inflated by the Daily game's level
    expect(validated!.currentLevel).toBe(2);
    expect(validated!.highestLevel).toBe(2);

    // Invalid savedCampaignGame (51 cards) is sanitized to null without discarding profile
    const brokenCampaign = drawOrRecycleStock(createGame(2, 18))!;
    brokenCampaign.stock.pop();
    const sanitized = validateAndMigrateProfile({
      ...validDailyProfile,
      savedCampaignGame: brokenCampaign,
    });
    expect(sanitized).not.toBeNull();
    expect(sanitized!.savedCampaignGame).toBeNull();
    expect(sanitized!.daily.activeDateKey).toBe('2026-04-15');
    expect(sanitized!.game).toEqual(dailyGame);

    // Duplicate card in savedCampaignGame is also sanitized to null
    const dupCampaign = createGame(2, 18);
    dupCampaign.stock[0] = dupCampaign.stock[1]!;
    const sanitizedDup = validateAndMigrateProfile({
      ...validDailyProfile,
      savedCampaignGame: dupCampaign,
    });
    expect(sanitizedDup).not.toBeNull();
    expect(sanitizedDup!.savedCampaignGame).toBeNull();
  });

  it('löscht beim Profil löschen nur Schlüssel mit Präfix solitaire: und behält fremde Schlüssel', () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEY, '{"schema":1}');
    storage.setItem(BROKEN_SAVE_KEY, 'broken');
    storage.setItem('solitaire:updated-from', '1.0.0');
    storage.setItem('mahjong:save', '{"schema":1,"keep":true}');

    deleteSolitaireProfile(storage);

    expect(storage.getItem(SAVE_KEY)).toBeNull();
    expect(storage.getItem(BROKEN_SAVE_KEY)).toBeNull();
    expect(storage.getItem('solitaire:updated-from')).toBeNull();
    expect(storage.getItem('mahjong:save')).toBe('{"schema":1,"keep":true}');
  });
});

describe('Einstellungen, Tutorial-Flag, Neustart und Datensicherung', () => {
  it('liefert sichere Standardwerte und begrenzt ungültige Einstellungswerte beim Lesen', () => {
    expect(readSettings({})).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS).toMatchObject({
      tapToMove: true,
      autoFoundation: false,
      leftHanded: false,
      theme: 'system',
      tableColor: 'classic-green',
      cardBack: 'blue',
    });
    expect(
      readSettings({
        language: 'fr',
        soundEnabled: 'yes',
        soundVolume: 250,
        animations: 'turbo',
        tutorialSeen: 'nope',
        tapToMove: 'invalid',
        autoFoundation: 1,
        leftHanded: null,
        theme: 'neon',
        tableColor: 'pink',
        cardBack: 'rainbow',
      }),
    ).toEqual({
      language: 'system',
      soundEnabled: true,
      soundVolume: 100,
      animations: 'system',
      tutorialSeen: false,
      tapToMove: true,
      autoFoundation: false,
      leftHanded: false,
      theme: 'system',
      tableColor: 'classic-green',
      cardBack: 'blue',
    });
    expect(readSettings({ soundVolume: -20 }).soundVolume).toBe(0);

    const profile = createFreshProfile(() => 0);
    const updated = applySettingsPatch(profile, {
      language: 'en',
      soundEnabled: false,
      soundVolume: 35,
      animations: 'reduced',
      tutorialSeen: true,
      tapToMove: false,
      autoFoundation: true,
      leftHanded: true,
      theme: 'light',
      tableColor: 'royal-blue',
      cardBack: 'red',
    });
    expect(updated).toEqual({
      language: 'en',
      soundEnabled: false,
      soundVolume: 35,
      animations: 'reduced',
      tutorialSeen: true,
      tapToMove: false,
      autoFoundation: true,
      leftHanded: true,
      theme: 'light',
      tableColor: 'royal-blue',
      cardBack: 'red',
    });
    expect(readSettings(profile.settings)).toEqual(updated);

    // Invalid appearance settings inside persisted profile are sanitized on validateAndMigrateProfile
    const invalidAppearance = validateAndMigrateProfile({
      ...profile,
      settings: { theme: 'ultraviolet', tableColor: 'orange', cardBack: 'zebra' },
    });
    expect(invalidAppearance).not.toBeNull();
    expect(readSettings(invalidAppearance!.settings)).toMatchObject({
      theme: 'system',
      tableColor: 'classic-green',
      cardBack: 'blue',
    });
  });

  it('zeigt die Spielanleitung nur bei neuen Profilen ohne Fortschritt automatisch an', () => {
    const storage = new MemoryStorage();
    const freshLoad = loadProfile(storage, () => 0);
    expect(freshLoad.isNewProfile).toBe(true);
    expect(hasProfileProgress(freshLoad.profile)).toBe(false);
    expect(shouldShowInitialTutorial(freshLoad)).toBe(true);

    // Once marked seen and saved, reload must not show it again
    applySettingsPatch(freshLoad.profile, { tutorialSeen: true });
    saveProfile(freshLoad.profile, storage);
    const secondLoad = loadProfile(storage, () => 0);
    expect(secondLoad.isNewProfile).toBe(false);
    expect(shouldShowInitialTutorial(secondLoad)).toBe(false);

    // Existing profile with moves (without tutorialSeen flag) must not show tutorial
    const existingStorage = new MemoryStorage();
    const existing = createFreshProfile(() => 0);
    existing.game = drawOrRecycleStock(createGame(1, 69))!;
    existing.settings = {};
    saveProfile(existing, existingStorage);
    const loadedExisting = loadProfile(existingStorage, () => 0);
    expect(hasProfileProgress(loadedExisting.profile)).toBe(true);
    expect(shouldShowInitialTutorial(loadedExisting)).toBe(false);
  });

  it('startet denselben Startwert neu und zählt Verlust nur bei mindestens einem Zug ohne Doppelzählung', () => {
    const profile = createFreshProfile(() => 0);
    const initialGame = createGame(1, 69);
    profile.game = initialGame;

    // 0 moves -> no stats change, identical deal
    const zeroRestart = restartSameDeal(profile);
    expect(zeroRestart.countedLoss).toBe(false);
    expect(zeroRestart.profile.stats['1']).toEqual({ played: 0, won: 0, bestTimeMs: null });
    expect(zeroRestart.profile.game.seed).toBe(69);
    expect(zeroRestart.profile.game.tableau).toEqual(initialGame.tableau);
    expect(zeroRestart.profile.game.stock).toEqual(initialGame.stock);

    // Make 2 moves, spend hint & time -> restart counts 1 loss and resets everything
    let progressed = moveTableauToTableau(initialGame, 3, 3, 2)!;
    progressed = drawOrRecycleStock(progressed)!;
    progressed.hintsLeft = 2;
    progressed.undosLeft = 10;
    progressed.elapsedMs = 45_000;
    profile.game = progressed;

    const firstRestart = restartSameDeal(profile);
    expect(firstRestart.countedLoss).toBe(true);
    expect(firstRestart.profile.stats['1']).toEqual({ played: 1, won: 0, bestTimeMs: null });
    expect(firstRestart.profile.game.seed).toBe(69);
    expect(firstRestart.profile.game.moves).toBe(0);
    expect(firstRestart.profile.game.elapsedMs).toBe(0);
    expect(firstRestart.profile.game.hintsLeft).toBe(initialGame.hintsLeft);
    expect(firstRestart.profile.game.undosLeft).toBe(initialGame.undosLeft);
    expect(firstRestart.profile.game.history).toEqual([]);
    expect(firstRestart.profile.game.tableau).toEqual(initialGame.tableau);
    expect(firstRestart.profile.game.stock).toEqual(initialGame.stock);

    // Restarting again immediately at 0 moves must NOT double-count
    const secondRestart = restartSameDeal(firstRestart.profile);
    expect(secondRestart.countedLoss).toBe(false);
    expect(secondRestart.profile.stats['1']).toEqual({ played: 1, won: 0, bestTimeMs: null });

    // Already counted finished game must NOT double-count
    const alreadyCounted = restartSameDeal({
      ...firstRestart.profile,
      game: { ...progressed, status: 'lost', countedInStats: true },
    });
    expect(alreadyCounted.countedLoss).toBe(false);
    expect(alreadyCounted.profile.stats['1']).toEqual({ played: 1, won: 0, bestTimeMs: null });

    // Restarting during Daily Challenge must NOT count a campaign loss
    const dailyProfile = createFreshProfile(() => 0);
    dailyProfile.extendedStats = { currentStreak: 3, bestStreak: 3, totalWinTimeMs: 90_000, timedWins: 3 };
    dailyProfile.daily.activeDateKey = '2026-04-15';
    dailyProfile.savedCampaignGame = createGame(1, 69);
    dailyProfile.game = drawOrRecycleStock(createDailyGame('2026-04-15'))!;
    const dailyRestart = restartSameDeal(dailyProfile);
    expect(dailyRestart.countedLoss).toBe(false);
    expect(dailyRestart.profile.extendedStats.currentStreak).toBe(3);
    expect(dailyRestart.profile.game.moves).toBe(0);
  });

  it('exportiert und validiert Datensicherungen inkl. Dateiname und Fehlerfällen', () => {
    expect(formatBackupFilename(new Date(2026, 2, 5))).toBe('solitaire-backup-2026-03-05.json');

    const profile = createFreshProfile(() => 0);
    profile.currentLevel = 2;
    profile.highestLevel = 3;
    profile.stats['1'] = { played: 4, won: 3, bestTimeMs: 28_000 };
    applySettingsPatch(profile, { language: 'en', soundVolume: 40, animations: 'reduced' });
    profile.game = drawOrRecycleStock(createGame(2, 18))!;

    const exported = serializeBackup(profile);
    const imported = parseBackupJson(exported);
    expect(imported).not.toBeNull();
    expect(imported!.currentLevel).toBe(2);
    expect(imported!.stats['1']).toEqual({ played: 4, won: 3, bestTimeMs: 28_000 });
    expect(readSettings(imported!.settings)).toMatchObject({
      language: 'en',
      soundVolume: 40,
      animations: 'reduced',
    });
    expect(imported!.game.seed).toBe(18);
    expect(imported!.game.moves).toBe(1);

    // Invalid inputs must return null
    expect(parseBackupJson('')).toBeNull();
    expect(parseBackupJson('{invalid')).toBeNull();
    expect(parseBackupJson(JSON.stringify({ schema: 99, game: profile.game }))).toBeNull();
    const corrupt = JSON.parse(exported) as typeof profile;
    corrupt.game.stock.pop();
    expect(parseBackupJson(JSON.stringify(corrupt))).toBeNull();
  });
});
