import { describe, expect, it } from 'vitest';
import { createGame, drawOrRecycleStock, moveTableauToTableau } from '../../src/game/rules';
import {
  BROKEN_SAVE_KEY,
  CURRENT_SCHEMA,
  createFreshProfile,
  deleteSolitaireProfile,
  loadProfile,
  SAVE_KEY,
  saveProfile,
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

    storage.setItem(SAVE_KEY, JSON.stringify(legacyV0));
    const loaded = loadProfile(storage, () => 0);
    expect(loaded.recoveredFromBroken).toBe(false);
    expect(loaded.profile.schema).toBe(CURRENT_SCHEMA);
    expect(loaded.profile.game.moves).toBe(1);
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
