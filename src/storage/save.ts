import { getLevel, LEVELS, MAX_LEVEL, pickNextSeed } from '../game/levels';
import { cloneGameState, createGame } from '../game/rules';
import {
  getRank,
  getSuit,
  type GameState,
  type GameStatus,
  type TableauCard,
  type UndoSnapshot,
} from '../game/types';
import type { LanguageSetting } from '../i18n';
import type { LevelStats } from '../ui/dialogs';

export const SOLITAIRE_PREFIX = 'solitaire:';
export const SAVE_KEY = 'solitaire:save';
export const BROKEN_SAVE_KEY = 'solitaire:save-broken';
export const UPDATED_FROM_KEY = 'solitaire:updated-from';
export const CURRENT_SCHEMA = 1;

const MAX_BACKUP_BYTES = 5 * 1024 * 1024;

export type AnimationSetting = 'system' | 'reduced' | 'full';

export interface AppSettings {
  language: LanguageSetting;
  soundEnabled: boolean;
  soundVolume: number;
  animations: AnimationSetting;
  tutorialSeen: boolean;
  tapToMove: boolean;
  autoFoundation: boolean;
  leftHanded: boolean;
}

export const DEFAULT_SETTINGS: Readonly<AppSettings> = {
  language: 'system',
  soundEnabled: true,
  soundVolume: 60,
  animations: 'system',
  tutorialSeen: false,
  tapToMove: true,
  autoFoundation: false,
  leftHanded: false,
};

export interface ProfileSettings {
  [key: string]: boolean | number | string | null;
}

export interface SaveProfile {
  schema: number;
  currentLevel: number;
  highestLevel: number;
  playedSeeds: Record<string, number[]>;
  stats: Record<string, LevelStats>;
  settings: ProfileSettings;
  game: GameState;
}

export interface LoadProfileResult {
  profile: SaveProfile;
  recoveredFromBroken: boolean;
  isNewProfile: boolean;
}

export interface StorageLike {
  readonly length: number;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCardId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 51;
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isValidStatus(value: unknown): value is GameStatus {
  return value === 'playing' || value === 'stuck' || value === 'won' || value === 'lost';
}

function isLanguageSetting(value: unknown): value is LanguageSetting {
  return value === 'system' || value === 'de' || value === 'en';
}

function isAnimationSetting(value: unknown): value is AnimationSetting {
  return value === 'system' || value === 'reduced' || value === 'full';
}

export function readSettings(raw: ProfileSettings | undefined | null): AppSettings {
  const source = raw ?? {};
  const language: LanguageSetting = isLanguageSetting(source.language)
    ? source.language
    : DEFAULT_SETTINGS.language;
  const soundEnabled: boolean =
    typeof source.soundEnabled === 'boolean' ? source.soundEnabled : DEFAULT_SETTINGS.soundEnabled;
  const soundVolume: number =
    typeof source.soundVolume === 'number' && Number.isFinite(source.soundVolume)
      ? Math.max(0, Math.min(100, Math.round(source.soundVolume)))
      : DEFAULT_SETTINGS.soundVolume;
  const animations: AnimationSetting = isAnimationSetting(source.animations)
    ? source.animations
    : DEFAULT_SETTINGS.animations;
  const tutorialSeen: boolean =
    typeof source.tutorialSeen === 'boolean' ? source.tutorialSeen : DEFAULT_SETTINGS.tutorialSeen;
  const tapToMove: boolean =
    typeof source.tapToMove === 'boolean' ? source.tapToMove : DEFAULT_SETTINGS.tapToMove;
  const autoFoundation: boolean =
    typeof source.autoFoundation === 'boolean'
      ? source.autoFoundation
      : DEFAULT_SETTINGS.autoFoundation;
  const leftHanded: boolean =
    typeof source.leftHanded === 'boolean' ? source.leftHanded : DEFAULT_SETTINGS.leftHanded;

  return {
    language,
    soundEnabled,
    soundVolume,
    animations,
    tutorialSeen,
    tapToMove,
    autoFoundation,
    leftHanded,
  };
}

export function applySettingsPatch(
  profile: SaveProfile,
  patch: Partial<AppSettings>,
): AppSettings {
  const merged = readSettings({
    ...profile.settings,
    ...patch,
  });
  profile.settings = {
    ...profile.settings,
    language: merged.language,
    soundEnabled: merged.soundEnabled,
    soundVolume: merged.soundVolume,
    animations: merged.animations,
    tutorialSeen: merged.tutorialSeen,
    tapToMove: merged.tapToMove,
    autoFoundation: merged.autoFoundation,
    leftHanded: merged.leftHanded,
  };
  return merged;
}

export function hasProfileProgress(profile: SaveProfile): boolean {
  if (profile.currentLevel > 1 || profile.highestLevel > 1) return true;
  if (
    profile.game.moves > 0 ||
    profile.game.elapsedMs > 0 ||
    profile.game.status !== 'playing' ||
    profile.game.history.length > 0
  ) {
    return true;
  }
  for (const entry of Object.values(profile.stats)) {
    if (entry.played > 0 || entry.won > 0) {
      return true;
    }
  }
  let totalSeeds = 0;
  for (const list of Object.values(profile.playedSeeds)) {
    totalSeeds += list.length;
  }
  return totalSeeds > 1;
}

export function shouldShowInitialTutorial(loadResult: LoadProfileResult): boolean {
  if (loadResult.recoveredFromBroken) return false;
  const settings = readSettings(loadResult.profile.settings);
  if (settings.tutorialSeen) return false;
  if (!loadResult.isNewProfile && hasProfileProgress(loadResult.profile)) return false;
  return true;
}

export function restartSameDeal(profile: SaveProfile): {
  profile: SaveProfile;
  countedLoss: boolean;
} {
  const currentGame = profile.game;
  const nextStats: Record<string, LevelStats> = {};
  for (const [k, v] of Object.entries(profile.stats)) {
    nextStats[k] = { played: v.played, won: v.won, bestTimeMs: v.bestTimeMs };
  }

  let countedLoss = false;
  if (currentGame.moves > 0 && !currentGame.countedInStats) {
    const key = String(currentGame.level);
    const entry = nextStats[key] ?? { played: 0, won: 0, bestTimeMs: null };
    entry.played += 1;
    nextStats[key] = entry;
    countedLoss = true;
  }

  const freshGame = createGame(currentGame.level, currentGame.seed);
  return {
    profile: {
      ...profile,
      stats: nextStats,
      game: freshGame,
    },
    countedLoss,
  };
}

export function formatBackupFilename(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `solitaire-backup-${y}-${m}-${d}.json`;
}

export function serializeBackup(profile: SaveProfile): string {
  const payload: SaveProfile = {
    schema: CURRENT_SCHEMA,
    currentLevel: profile.currentLevel,
    highestLevel: profile.highestLevel,
    playedSeeds: profile.playedSeeds,
    stats: profile.stats,
    settings: profile.settings,
    game: cloneGameState(profile.game),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

export function parseBackupJson(rawText: string): SaveProfile | null {
  if (typeof rawText !== 'string' || rawText.length === 0 || rawText.length > MAX_BACKUP_BYTES) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(rawText);
    return validateAndMigrateProfile(parsed);
  } catch {
    return null;
  }
}

function validateCardSet(
  tableau: readonly (readonly TableauCard[])[],
  foundations: readonly (readonly number[])[],
  stock: readonly number[],
  waste: readonly number[],
): boolean {
  const seen = new Set<number>();
  let total = 0;

  for (const col of tableau) {
    for (const entry of col) {
      total += 1;
      if (!isCardId(entry.card) || seen.has(entry.card)) return false;
      seen.add(entry.card);
    }
  }
  for (let suit = 0; suit < 4; suit += 1) {
    const pile = foundations[suit];
    if (!pile) return false;
    for (let idx = 0; idx < pile.length; idx += 1) {
      const card = pile[idx]!;
      total += 1;
      if (!isCardId(card) || seen.has(card)) return false;
      if (getSuit(card) !== suit || getRank(card) !== idx) return false;
      seen.add(card);
    }
  }
  for (const card of stock) {
    total += 1;
    if (!isCardId(card) || seen.has(card)) return false;
    seen.add(card);
  }
  for (const card of waste) {
    total += 1;
    if (!isCardId(card) || seen.has(card)) return false;
    seen.add(card);
  }

  return total === 52 && seen.size === 52;
}

function parseTableau(raw: unknown): TableauCard[][] | null {
  if (!Array.isArray(raw) || raw.length !== 7) return null;
  const result: TableauCard[][] = [];
  for (const col of raw) {
    if (!Array.isArray(col)) return null;
    const parsedCol: TableauCard[] = [];
    for (const entry of col) {
      if (!isRecord(entry) || !isCardId(entry.card) || typeof entry.faceUp !== 'boolean') {
        return null;
      }
      parsedCol.push({ card: entry.card, faceUp: entry.faceUp });
    }
    result.push(parsedCol);
  }
  return result;
}

function parseFoundations(raw: unknown): number[][] | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const result: number[][] = [];
  for (const pile of raw) {
    if (!Array.isArray(pile)) return null;
    const parsedPile: number[] = [];
    for (const card of pile) {
      if (!isCardId(card)) return null;
      parsedPile.push(card);
    }
    result.push(parsedPile);
  }
  return result;
}

function parseCardArray(raw: unknown): number[] | null {
  if (!Array.isArray(raw)) return null;
  const out: number[] = [];
  for (const item of raw) {
    if (!isCardId(item)) return null;
    out.push(item);
  }
  return out;
}

function parseSnapshot(raw: unknown): UndoSnapshot | null {
  if (!isRecord(raw)) return null;
  const tableau = parseTableau(raw.tableau);
  const foundations = parseFoundations(raw.foundations);
  const stock = parseCardArray(raw.stock);
  const waste = parseCardArray(raw.waste);
  if (!tableau || !foundations || !stock || !waste) return null;
  if (!validateCardSet(tableau, foundations, stock, waste)) return null;
  if (typeof raw.pass !== 'number' || !Number.isInteger(raw.pass) || raw.pass < 1) return null;
  if (!isNonNegativeInt(raw.moves)) return null;
  return { tableau, foundations, stock, waste, pass: raw.pass, moves: raw.moves };
}

function createEmptyStats(): Record<string, LevelStats> {
  const stats: Record<string, LevelStats> = {};
  for (const lvl of LEVELS) {
    stats[String(lvl.level)] = { played: 0, won: 0, bestTimeMs: null };
  }
  return stats;
}

function createEmptyPlayedSeeds(): Record<string, number[]> {
  const played: Record<string, number[]> = {};
  for (const lvl of LEVELS) {
    played[String(lvl.level)] = [];
  }
  return played;
}

export function createFreshProfile(randomFn: () => number = Math.random): SaveProfile {
  const playedSeeds = createEmptyPlayedSeeds();
  const picked = pickNextSeed(1, [], undefined, randomFn);
  playedSeeds['1'] = picked.nextPlayedSeeds;
  return {
    schema: CURRENT_SCHEMA,
    currentLevel: 1,
    highestLevel: 1,
    playedSeeds,
    stats: createEmptyStats(),
    settings: {},
    game: createGame(1, picked.seed),
  };
}

function normalizeStats(raw: unknown): Record<string, LevelStats> {
  const base = createEmptyStats();
  if (!isRecord(raw)) return base;
  for (const lvl of LEVELS) {
    const key = String(lvl.level);
    const entry = raw[key];
    if (isRecord(entry)) {
      const played = isNonNegativeInt(entry.played) ? entry.played : 0;
      const won = isNonNegativeInt(entry.won) ? Math.min(played, entry.won) : 0;
      const bestTimeMs =
        typeof entry.bestTimeMs === 'number' &&
        Number.isFinite(entry.bestTimeMs) &&
        entry.bestTimeMs >= 0
          ? Math.floor(entry.bestTimeMs)
          : null;
      base[key] = { played, won, bestTimeMs };
    }
  }
  return base;
}

function normalizePlayedSeeds(raw: unknown): Record<string, number[]> {
  const base = createEmptyPlayedSeeds();
  if (!isRecord(raw)) return base;
  for (const lvl of LEVELS) {
    const key = String(lvl.level);
    const allowed = new Set(lvl.seeds);
    const list = raw[key];
    if (Array.isArray(list)) {
      const deduped: number[] = [];
      const seen = new Set<number>();
      for (const item of list) {
        if (
          typeof item === 'number' &&
          Number.isInteger(item) &&
          allowed.has(item) &&
          !seen.has(item)
        ) {
          seen.add(item);
          deduped.push(item);
        }
      }
      base[key] = deduped;
    }
  }
  return base;
}

function normalizeSettings(raw: unknown): ProfileSettings {
  if (!isRecord(raw)) return {};
  const result: ProfileSettings = {};
  for (const [k, v] of Object.entries(raw)) {
    if (
      typeof v === 'boolean' ||
      (typeof v === 'number' && Number.isFinite(v)) ||
      typeof v === 'string' ||
      v === null
    ) {
      result[k] = v;
    }
  }
  if ('language' in result && !isLanguageSetting(result.language)) {
    result.language = DEFAULT_SETTINGS.language;
  }
  if ('soundEnabled' in result && typeof result.soundEnabled !== 'boolean') {
    result.soundEnabled = DEFAULT_SETTINGS.soundEnabled;
  }
  if ('soundVolume' in result) {
    result.soundVolume =
      typeof result.soundVolume === 'number' && Number.isFinite(result.soundVolume)
        ? Math.max(0, Math.min(100, Math.round(result.soundVolume)))
        : DEFAULT_SETTINGS.soundVolume;
  }
  if ('animations' in result && !isAnimationSetting(result.animations)) {
    result.animations = DEFAULT_SETTINGS.animations;
  }
  if ('tutorialSeen' in result && typeof result.tutorialSeen !== 'boolean') {
    delete result.tutorialSeen;
  }
  if ('tapToMove' in result && typeof result.tapToMove !== 'boolean') {
    result.tapToMove = DEFAULT_SETTINGS.tapToMove;
  }
  if ('autoFoundation' in result && typeof result.autoFoundation !== 'boolean') {
    result.autoFoundation = DEFAULT_SETTINGS.autoFoundation;
  }
  if ('leftHanded' in result && typeof result.leftHanded !== 'boolean') {
    result.leftHanded = DEFAULT_SETTINGS.leftHanded;
  }
  return result;
}

function parseGame(raw: unknown): GameState | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw.level !== 'number' ||
    !Number.isInteger(raw.level) ||
    raw.level < 1 ||
    raw.level > MAX_LEVEL
  ) {
    return null;
  }
  const lvlDef = getLevel(raw.level);

  if (typeof raw.seed !== 'number' || !Number.isInteger(raw.seed) || raw.seed < 0) {
    return null;
  }

  const tableau = parseTableau(raw.tableau);
  const foundations = parseFoundations(raw.foundations);
  const stock = parseCardArray(raw.stock);
  const waste = parseCardArray(raw.waste);
  if (!tableau || !foundations || !stock || !waste) return null;
  if (!validateCardSet(tableau, foundations, stock, waste)) return null;

  const pass = raw.pass;
  if (typeof pass !== 'number' || !Number.isInteger(pass) || pass < 1) return null;
  if (lvlDef.passes !== null && pass > lvlDef.passes) return null;

  const historyRaw = raw.history ?? [];
  if (!Array.isArray(historyRaw)) return null;
  const history: UndoSnapshot[] = [];
  for (const item of historyRaw) {
    const snap = parseSnapshot(item);
    if (!snap) return null;
    history.push(snap);
  }

  if (!isNonNegativeInt(raw.hintsLeft)) return null;
  if (!isNonNegativeInt(raw.undosLeft)) return null;
  if (!isNonNegativeInt(raw.moves)) return null;
  if (typeof raw.elapsedMs !== 'number' || !Number.isFinite(raw.elapsedMs) || raw.elapsedMs < 0) {
    return null;
  }
  if (!isValidStatus(raw.status)) return null;

  const countedInStats =
    typeof raw.countedInStats === 'boolean'
      ? raw.countedInStats
      : raw.status === 'won' || raw.status === 'lost';

  return {
    level: lvlDef.level,
    seed: raw.seed,
    draw: lvlDef.draw,
    passes: lvlDef.passes,
    tableau,
    foundations,
    stock,
    waste,
    pass,
    history,
    hintsLeft: raw.hintsLeft,
    undosLeft: raw.undosLeft,
    moves: raw.moves,
    elapsedMs: Math.floor(raw.elapsedMs),
    status: raw.status,
    countedInStats,
  };
}

/**
 * Validates and losslessly migrates older schema versions to CURRENT_SCHEMA.
 * Returns null if the data is corrupted or incompatible.
 */
export function validateAndMigrateProfile(raw: unknown): SaveProfile | null {
  if (!isRecord(raw)) return null;

  const rawSchema = raw.schema;
  if (
    typeof rawSchema !== 'number' ||
    !Number.isInteger(rawSchema) ||
    rawSchema < 0 ||
    rawSchema > CURRENT_SCHEMA
  ) {
    return null;
  }

  // Migrate schema 0 -> 1 losslessly by filling optional fields that were added in schema 1
  const migrated: Record<string, unknown> =
    rawSchema === 0
      ? {
          ...raw,
          schema: 1,
          playedSeeds: raw.playedSeeds ?? {},
          settings: raw.settings ?? {},
        }
      : raw;

  const game = parseGame(migrated.game);
  if (!game) return null;

  const currentLevel =
    typeof migrated.currentLevel === 'number' &&
    Number.isInteger(migrated.currentLevel) &&
    migrated.currentLevel >= 1 &&
    migrated.currentLevel <= MAX_LEVEL
      ? migrated.currentLevel
      : game.level;

  const highestRaw =
    typeof migrated.highestLevel === 'number' &&
    Number.isInteger(migrated.highestLevel) &&
    migrated.highestLevel >= 1 &&
    migrated.highestLevel <= MAX_LEVEL
      ? migrated.highestLevel
      : currentLevel;

  const highestLevel = Math.max(highestRaw, currentLevel, game.level);
  const stats = normalizeStats(migrated.stats);
  const playedSeeds = normalizePlayedSeeds(migrated.playedSeeds);
  const settings = normalizeSettings(migrated.settings);

  // Ensure current seed is recorded if valid for its level
  const lvlDef = getLevel(game.level);
  const levelKey = String(game.level);
  if (lvlDef.seeds.includes(game.seed) && !playedSeeds[levelKey]!.includes(game.seed)) {
    playedSeeds[levelKey]!.push(game.seed);
  }

  const profile: SaveProfile = {
    schema: CURRENT_SCHEMA,
    currentLevel,
    highestLevel,
    playedSeeds,
    stats,
    settings,
    game,
  };

  // Existing profiles with progress that predate tutorialSeen must not auto-show the tutorial
  if (typeof profile.settings.tutorialSeen !== 'boolean' && hasProfileProgress(profile)) {
    profile.settings.tutorialSeen = true;
  }

  return profile;
}

export function saveProfile(profile: SaveProfile, storage: StorageLike = window.localStorage): void {
  const payload: SaveProfile = {
    schema: CURRENT_SCHEMA,
    currentLevel: profile.currentLevel,
    highestLevel: profile.highestLevel,
    playedSeeds: profile.playedSeeds,
    stats: profile.stats,
    settings: profile.settings,
    game: cloneGameState(profile.game),
  };
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadProfile(
  storage: StorageLike = window.localStorage,
  randomFn: () => number = Math.random,
): LoadProfileResult {
  let raw: string | null = null;
  try {
    raw = storage.getItem(SAVE_KEY);
  } catch {
    return { profile: createFreshProfile(randomFn), recoveredFromBroken: false, isNewProfile: true };
  }

  if (raw === null) {
    const fresh = createFreshProfile(randomFn);
    saveProfile(fresh, storage);
    return { profile: fresh, recoveredFromBroken: false, isNewProfile: true };
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    const validated = validateAndMigrateProfile(parsed);
    if (validated) {
      // Persist migrated schema if upgraded from an older schema version
      if (isRecord(parsed) && parsed.schema !== CURRENT_SCHEMA) {
        saveProfile(validated, storage);
      }
      return { profile: validated, recoveredFromBroken: false, isNewProfile: false };
    }
  } catch {
    // Fall through to broken-save recovery
  }

  // Backup corrupted save under solitaire:save-broken and start fresh
  try {
    storage.setItem(BROKEN_SAVE_KEY, raw);
  } catch {
    // Ignore backup write error
  }
  const fresh = createFreshProfile(randomFn);
  fresh.settings.tutorialSeen = true;
  saveProfile(fresh, storage);
  return { profile: fresh, recoveredFromBroken: true, isNewProfile: false };
}

/**
 * Deletes ONLY keys belonging to Solitaire (prefix "solitaire:").
 * Never calls storage.clear() so sibling apps on fo0.github.io (e.g. mahjong:) stay intact.
 */
export function deleteSolitaireProfile(storage: StorageLike = window.localStorage): void {
  const keysToDelete: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key !== null && key.startsWith(SOLITAIRE_PREFIX)) {
      keysToDelete.push(key);
    }
  }
  for (const key of keysToDelete) {
    storage.removeItem(key);
  }
}
