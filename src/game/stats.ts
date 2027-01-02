import { LEVELS } from './levels';

export interface LevelStats {
  played: number;
  won: number;
  bestTimeMs: number | null;
}

export interface ExtendedStats {
  currentStreak: number;
  bestStreak: number;
  totalWinTimeMs: number;
  timedWins: number;
}

export interface LevelStatsRow {
  level: number;
  played: number;
  won: number;
  bestTimeMs: number | null;
}

export interface AggregatedStats {
  totalPlayed: number;
  totalWon: number;
  winRatePercent: number;
  currentStreak: number;
  bestStreak: number;
  averageWinTimeMs: number | null;
  overallBestTimeMs: number | null;
  perLevel: LevelStatsRow[];
}

export function createEmptyExtendedStats(): ExtendedStats {
  return {
    currentStreak: 0,
    bestStreak: 0,
    totalWinTimeMs: 0,
    timedWins: 0,
  };
}

export function recordCampaignWin(
  extended: Readonly<ExtendedStats>,
  elapsedMs: number,
): ExtendedStats {
  const safeElapsed =
    typeof elapsedMs === 'number' && Number.isFinite(elapsedMs) && elapsedMs >= 0
      ? Math.floor(elapsedMs)
      : 0;
  const currentStreak = extended.currentStreak + 1;
  return {
    currentStreak,
    bestStreak: Math.max(extended.bestStreak, currentStreak),
    totalWinTimeMs: extended.totalWinTimeMs + safeElapsed,
    timedWins: extended.timedWins + 1,
  };
}

export function recordCampaignLoss(extended: Readonly<ExtendedStats>): ExtendedStats {
  return {
    currentStreak: 0,
    bestStreak: extended.bestStreak,
    totalWinTimeMs: extended.totalWinTimeMs,
    timedWins: extended.timedWins,
  };
}

export function aggregateStats(
  stats: Readonly<Record<string, LevelStats>>,
  extended: Readonly<ExtendedStats>,
): AggregatedStats {
  let totalPlayed = 0;
  let totalWon = 0;
  let overallBestTimeMs: number | null = null;
  const perLevel: LevelStatsRow[] = [];

  for (const lvl of LEVELS) {
    const entry = stats[String(lvl.level)] ?? { played: 0, won: 0, bestTimeMs: null };
    totalPlayed += entry.played;
    totalWon += entry.won;
    if (entry.bestTimeMs !== null) {
      overallBestTimeMs =
        overallBestTimeMs === null
          ? entry.bestTimeMs
          : Math.min(overallBestTimeMs, entry.bestTimeMs);
    }
    perLevel.push({
      level: lvl.level,
      played: entry.played,
      won: entry.won,
      bestTimeMs: entry.bestTimeMs,
    });
  }

  const winRatePercent = totalPlayed > 0 ? Math.round((totalWon / totalPlayed) * 100) : 0;
  const averageWinTimeMs =
    extended.timedWins > 0 ? Math.round(extended.totalWinTimeMs / extended.timedWins) : null;

  return {
    totalPlayed,
    totalWon,
    winRatePercent,
    currentStreak: extended.currentStreak,
    bestStreak: extended.bestStreak,
    averageWinTimeMs,
    overallBestTimeMs,
    perLevel,
  };
}
