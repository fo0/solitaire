import { describe, expect, it } from 'vitest';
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

  it('wandelt ältere Schemas verlustfrei um statt sie zu verwerfen', () => {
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

    const validated = validateAndMigrateProfile(legacyV0);
    expect(validated).not.toBeNull();
    expect(validated!.schema).toBe(CURRENT_SCHEMA);
    expect(validated!.highestLevel).toBe(2);
    expect(validated!.stats['1']).toEqual({ played: 2, won: 1, bestTimeMs: 31_000 });
    expect(validated!.game.moves).toBe(1);
    // Legacy profile with progress must not auto-show tutorial
    expect(readSettings(validated!.settings).tutorialSeen).toBe(true);

    storage.setItem(SAVE_KEY, JSON.stringify(legacyV0));
    const loaded = loadProfile(storage, () => 0);
    expect(loaded.recoveredFromBroken).toBe(false);
    expect(loaded.profile.schema).toBe(CURRENT_SCHEMA);
    expect(loaded.profile.game.moves).toBe(1);
    expect(shouldShowInitialTutorial(loaded)).toBe(false);
    expect(JSON.parse(storage.getItem(SAVE_KEY)!).schema).toBe(CURRENT_SCHEMA);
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
    });
    expect(readSettings(profile.settings)).toEqual(updated);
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
