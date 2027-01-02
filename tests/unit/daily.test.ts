import { describe, expect, it } from 'vitest';
import {
  computeDailyStreaks,
  createDailyGame,
  createEmptyDailyProgress,
  formatLocalDateKey,
  getDailyChallengeSpec,
  isValidDateKey,
  parseDateKeyToUtcDay,
  recordDailyCompletion,
} from '../../src/game/daily';
import { getLevel } from '../../src/game/levels';

describe('Tagesherausforderung (Daily Challenge)', () => {
  it('formatiert lokale Datumsangaben als YYYY-MM-DD und validiert Kalenderdaten', () => {
    expect(formatLocalDateKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(formatLocalDateKey(new Date(2026, 11, 31))).toBe('2026-12-31');

    expect(isValidDateKey('2026-04-01')).toBe(true);
    expect(isValidDateKey('2024-02-29')).toBe(true); // Schaltjahr
    expect(isValidDateKey('2025-02-29')).toBe(false); // kein Schaltjahr
    expect(isValidDateKey('2026-02-30')).toBe(false);
    expect(isValidDateKey('2026-13-01')).toBe(false);
    expect(isValidDateKey('26-04-01')).toBe(false);
    expect(isValidDateKey(null)).toBe(false);
  });

  it('liefert für dasselbe Datum deterministisch denselben vorab geprüften Startwert (Stufen 3–6) und variiert über Tage', () => {
    const first = getDailyChallengeSpec('2026-04-15');
    const second = getDailyChallengeSpec('2026-04-15');
    expect(first).toEqual(second);

    const seen = new Set<string>();
    for (let day = 1; day <= 30; day += 1) {
      const dateKey = `2026-04-${String(day).padStart(2, '0')}`;
      const spec = getDailyChallengeSpec(dateKey);
      expect(spec.dateKey).toBe(dateKey);
      expect(spec.level).toBeGreaterThanOrEqual(3);
      expect(spec.level).toBeLessThanOrEqual(6);
      const lvlDef = getLevel(spec.level);
      expect(lvlDef.seeds).toContain(spec.seed);
      seen.add(`${spec.level}:${spec.seed}`);
    }
    expect(seen.size).toBeGreaterThan(20);

    const game = createDailyGame('2026-04-15');
    expect(game.level).toBe(first.level);
    expect(game.seed).toBe(first.seed);
  });

  it('berechnet Serien über aufeinanderfolgende Tage korrekt, setzt bei Lücken zurück und zählt doppelte Tage nicht doppelt', () => {
    let daily = createEmptyDailyProgress();

    // Tag 1
    daily = recordDailyCompletion(daily, '2026-04-01', 90_000);
    expect(daily.completedDates).toEqual(['2026-04-01']);
    expect(daily.currentStreak).toBe(1);
    expect(daily.bestStreak).toBe(1);
    expect(daily.bestTimeMs).toBe(90_000);

    // Doppelter Abschluss am selben Tag: keine Doppelzählung, Bestzeit nur bei Verbesserung
    const dupSlower = recordDailyCompletion(daily, '2026-04-01', 120_000);
    expect(dupSlower.completedDates).toEqual(['2026-04-01']);
    expect(dupSlower.currentStreak).toBe(1);
    expect(dupSlower.bestStreak).toBe(1);
    expect(dupSlower.bestTimeMs).toBe(90_000);

    daily = recordDailyCompletion(daily, '2026-04-01', 75_000);
    expect(daily.completedDates).toEqual(['2026-04-01']);
    expect(daily.currentStreak).toBe(1);
    expect(daily.bestStreak).toBe(1);
    expect(daily.bestTimeMs).toBe(75_000);

    // Tag 2 und Tag 3 -> Serie steigt auf 3
    daily = recordDailyCompletion(daily, '2026-04-02', 80_000);
    daily = recordDailyCompletion(daily, '2026-04-03', 60_000);
    expect(daily.completedDates).toEqual(['2026-04-01', '2026-04-02', '2026-04-03']);
    expect(daily.currentStreak).toBe(3);
    expect(daily.bestStreak).toBe(3);
    expect(daily.bestTimeMs).toBe(60_000);

    // Lücke (2026-04-04 übersprungen), dann 2026-04-05 -> currentStreak = 1, bestStreak bleibt 3
    daily = recordDailyCompletion(daily, '2026-04-05', 100_000);
    expect(daily.completedDates).toEqual(['2026-04-01', '2026-04-02', '2026-04-03', '2026-04-05']);
    expect(daily.currentStreak).toBe(1);
    expect(daily.bestStreak).toBe(3);
    expect(daily.bestTimeMs).toBe(60_000);
  });

  it('behandelt Sommer-/Winterzeit-Umstellungen (DST) und Schaltjahre fehlerfrei per UTC-Tagesrechnung', () => {
    // Frühjahrs-Zeitumstellung (Europa 2026-03-29, 23h-Tag)
    expect(parseDateKeyToUtcDay('2026-03-29')! - parseDateKeyToUtcDay('2026-03-28')!).toBe(1);
    expect(parseDateKeyToUtcDay('2026-03-30')! - parseDateKeyToUtcDay('2026-03-29')!).toBe(1);

    const springDst = computeDailyStreaks(['2026-03-30', '2026-03-28', '2026-03-29', '2026-03-29']);
    expect(springDst).toEqual({
      completedDates: ['2026-03-28', '2026-03-29', '2026-03-30'],
      currentStreak: 3,
      bestStreak: 3,
    });

    // Herbst-Zeitumstellung (Europa 2026-10-25, 25h-Tag)
    const autumnDst = computeDailyStreaks(['2026-10-24', '2026-10-25', '2026-10-26']);
    expect(autumnDst).toEqual({
      completedDates: ['2026-10-24', '2026-10-25', '2026-10-26'],
      currentStreak: 3,
      bestStreak: 3,
    });

    // Schaltjahr-Übergang
    const leap = computeDailyStreaks(['2024-02-28', '2024-02-29', '2024-03-01']);
    expect(leap).toEqual({
      completedDates: ['2024-02-28', '2024-02-29', '2024-03-01'],
      currentStreak: 3,
      bestStreak: 3,
    });
  });
});
