import { LEVELS } from './levels';
import { createGame } from './rules';
import type { GameState } from './types';

export interface DailyChallengeSpec {
  dateKey: string;
  level: number;
  seed: number;
}

export interface DailyProgress {
  completedDates: string[];
  currentStreak: number;
  bestStreak: number;
  bestTimeMs: number | null;
  activeDateKey: string | null;
}

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_UTC_DAY = 86_400_000;

interface DailyPoolEntry {
  level: number;
  seed: number;
}

const DAILY_POOL: readonly DailyPoolEntry[] = (() => {
  const pool: DailyPoolEntry[] = [];
  for (const lvl of LEVELS) {
    if (lvl.level >= 3 && lvl.level <= 6) {
      for (const seed of lvl.seeds) {
        pool.push({ level: lvl.level, seed });
      }
    }
  }
  return pool;
})();

function hashDateKey(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Avalanche mixing so adjacent date keys disperse across levels and seeds
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export function createEmptyDailyProgress(): DailyProgress {
  return {
    completedDates: [],
    currentStreak: 0,
    bestStreak: 0,
    bestTimeMs: null,
    activeDateKey: null,
  };
}

export function formatLocalDateKey(date: Date = new Date()): string {
  const y = String(date.getFullYear()).padStart(4, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKeyToUtcDay(dateKey: string): number | null {
  const match = DATE_KEY_RE.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.floor(utcMs / MS_PER_UTC_DAY);
}

export function isValidDateKey(value: unknown): value is string {
  return typeof value === 'string' && parseDateKeyToUtcDay(value) !== null;
}

export function getDailyChallengeSpec(dateKey: string): DailyChallengeSpec {
  const idx = hashDateKey(`solitaire-daily-v1:${dateKey}`) % DAILY_POOL.length;
  const picked = DAILY_POOL[idx]!;
  return {
    dateKey,
    level: picked.level,
    seed: picked.seed,
  };
}

export function createDailyGame(dateKey: string): GameState {
  const spec = getDailyChallengeSpec(dateKey);
  return createGame(spec.level, spec.seed);
}

export function computeDailyStreaks(dates: readonly string[]): {
  completedDates: string[];
  currentStreak: number;
  bestStreak: number;
} {
  const uniqueDays = new Map<number, string>();
  for (const key of dates) {
    const day = parseDateKeyToUtcDay(key);
    if (day !== null && !uniqueDays.has(day)) {
      uniqueDays.set(day, key);
    }
  }

  const sortedDays = Array.from(uniqueDays.keys()).sort((a, b) => a - b);
  const completedDates = sortedDays.map((day) => uniqueDays.get(day)!);

  if (sortedDays.length === 0) {
    return { completedDates, currentStreak: 0, bestStreak: 0 };
  }

  let bestStreak = 1;
  let currentRun = 1;
  for (let i = 1; i < sortedDays.length; i += 1) {
    if (sortedDays[i]! - sortedDays[i - 1]! === 1) {
      currentRun += 1;
    } else {
      currentRun = 1;
    }
    if (currentRun > bestStreak) {
      bestStreak = currentRun;
    }
  }

  return {
    completedDates,
    currentStreak: currentRun,
    bestStreak,
  };
}

export function recordDailyCompletion(
  daily: Readonly<DailyProgress>,
  dateKey: string,
  elapsedMs: number,
): DailyProgress {
  if (!isValidDateKey(dateKey)) {
    return {
      completedDates: [...daily.completedDates],
      currentStreak: daily.currentStreak,
      bestStreak: daily.bestStreak,
      bestTimeMs: daily.bestTimeMs,
      activeDateKey: daily.activeDateKey,
    };
  }

  const safeElapsed =
    typeof elapsedMs === 'number' && Number.isFinite(elapsedMs) && elapsedMs >= 0
      ? Math.floor(elapsedMs)
      : 0;

  const streaks = computeDailyStreaks([...daily.completedDates, dateKey]);
  const bestTimeMs =
    daily.bestTimeMs === null ? safeElapsed : Math.min(daily.bestTimeMs, safeElapsed);

  return {
    completedDates: streaks.completedDates,
    currentStreak: streaks.currentStreak,
    bestStreak: Math.max(daily.bestStreak, streaks.bestStreak),
    bestTimeMs,
    activeDateKey: daily.activeDateKey,
  };
}
