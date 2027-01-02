import { describe, expect, it } from 'vitest';
import {
  aggregateStats,
  createEmptyExtendedStats,
  recordCampaignLoss,
  recordCampaignWin,
  type LevelStats,
} from '../../src/game/stats';

describe('Erweiterte Statistik-Aggregation', () => {
  it('berechnet sichere Standardwerte bei leerer Statistik', () => {
    const agg = aggregateStats({}, createEmptyExtendedStats());
    expect(agg.totalPlayed).toBe(0);
    expect(agg.totalWon).toBe(0);
    expect(agg.winRatePercent).toBe(0);
    expect(agg.currentStreak).toBe(0);
    expect(agg.bestStreak).toBe(0);
    expect(agg.averageWinTimeMs).toBeNull();
    expect(agg.overallBestTimeMs).toBeNull();
    expect(agg.perLevel).toHaveLength(8);
  });

  it('aggregiert Gesamtwerte, Siegrate, Serien, Durchschnitts- und Bestzeit über alle Stufen', () => {
    const levelStats: Record<string, LevelStats> = {
      '1': { played: 4, won: 3, bestTimeMs: 42_000 },
      '2': { played: 2, won: 1, bestTimeMs: 55_000 },
      '5': { played: 4, won: 2, bestTimeMs: 38_000 },
    };
    let ext = createEmptyExtendedStats();
    ext = recordCampaignWin(ext, 42_000);
    ext = recordCampaignWin(ext, 60_000);
    ext = recordCampaignWin(ext, 78_000);
    expect(ext).toEqual({
      currentStreak: 3,
      bestStreak: 3,
      totalWinTimeMs: 180_000,
      timedWins: 3,
    });

    ext = recordCampaignLoss(ext);
    expect(ext.currentStreak).toBe(0);
    expect(ext.bestStreak).toBe(3);

    ext = recordCampaignWin(ext, 60_000);
    expect(ext.currentStreak).toBe(1);
    expect(ext.bestStreak).toBe(3);
    expect(ext.timedWins).toBe(4);
    expect(ext.totalWinTimeMs).toBe(240_000);

    const agg = aggregateStats(levelStats, ext);
    expect(agg.totalPlayed).toBe(10);
    expect(agg.totalWon).toBe(6);
    expect(agg.winRatePercent).toBe(60);
    expect(agg.currentStreak).toBe(1);
    expect(agg.bestStreak).toBe(3);
    expect(agg.averageWinTimeMs).toBe(60_000);
    expect(agg.overallBestTimeMs).toBe(38_000);
    expect(agg.perLevel[0]).toEqual({ level: 1, played: 4, won: 3, bestTimeMs: 42_000 });
    expect(agg.perLevel[4]).toEqual({ level: 5, played: 4, won: 2, bestTimeMs: 38_000 });
    expect(agg.perLevel[7]).toEqual({ level: 8, played: 0, won: 0, bestTimeMs: null });
  });
});
