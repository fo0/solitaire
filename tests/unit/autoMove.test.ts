import { describe, expect, it } from 'vitest';
import {
  findBestTapMove,
  findNextSafeFoundationMove,
  isSafeFoundationCard,
} from '../../src/game/autoMove';
import type { GameState } from '../../src/game/types';

function cardId(suit: 0 | 1 | 2 | 3, rank: number): number {
  return suit * 13 + rank;
}

function makeState(overrides: Partial<GameState> = {}): GameState {
  return {
    level: 1,
    seed: 69,
    draw: 1,
    passes: null,
    tableau: [[], [], [], [], [], [], []],
    foundations: [[], [], [], []],
    stock: [],
    waste: [],
    pass: 1,
    history: [],
    hintsLeft: 5,
    undosLeft: 20,
    moves: 0,
    elapsedMs: 0,
    status: 'playing',
    countedInStats: false,
    ...overrides,
  };
}

describe('Auto-Foundation (isSafeFoundationCard & findNextSafeFoundationMove)', () => {
  it('erkennt Asse (Rang 0) und Zweien (Rang 1) immer als sicher, sobald legal ablegbar', () => {
    const emptyFoundations = [[], [], [], []];
    // Ace of Hearts (suit 2, rank 0) -> legal & safe
    expect(isSafeFoundationCard(emptyFoundations, cardId(2, 0))).toBe(true);
    // Two of Hearts (suit 2, rank 1) without Ace -> illegal
    expect(isSafeFoundationCard(emptyFoundations, cardId(2, 1))).toBe(false);

    // Two of Hearts with only Heart Ace present (no black Aces yet) -> still safe
    const heartAceOnly = [[], [], [cardId(2, 0)], []];
    expect(isSafeFoundationCard(heartAceOnly, cardId(2, 1))).toBe(true);
  });

  it('erlaubt Dreien und höher erst, wenn beide Gegenfarben mindestens Rang - 1 erreicht haben', () => {
    // Heart 3 (red, rank 2) needs both black Twos (rank 1 -> length >= 2)
    const oneBlackTwo = [
      [cardId(0, 0), cardId(0, 1)], // Clubs: A, 2 (length 2)
      [],
      [cardId(2, 0), cardId(2, 1)], // Hearts: A, 2 (length 2)
      [cardId(3, 0)], // Spades: only A (length 1)
    ];
    expect(isSafeFoundationCard(oneBlackTwo, cardId(2, 2))).toBe(false);

    const bothBlackTwos = [
      [cardId(0, 0), cardId(0, 1)], // Clubs: length 2
      [],
      [cardId(2, 0), cardId(2, 1)], // Hearts: length 2
      [cardId(3, 0), cardId(3, 1)], // Spades: length 2
    ];
    expect(isSafeFoundationCard(bothBlackTwos, cardId(2, 2))).toBe(true);

    // Club 4 (black, rank 3) needs both red Threes (length >= 3)
    const redMissingThree = [
      [cardId(0, 0), cardId(0, 1), cardId(0, 2)], // Clubs: A, 2, 3
      [cardId(1, 0), cardId(1, 1)], // Diamonds: length 2 (< 3)
      [cardId(2, 0), cardId(2, 1), cardId(2, 2)], // Hearts: length 3
      [],
    ];
    expect(isSafeFoundationCard(redMissingThree, cardId(0, 3))).toBe(false);

    const bothRedThrees = [
      [cardId(0, 0), cardId(0, 1), cardId(0, 2)],
      [cardId(1, 0), cardId(1, 1), cardId(1, 2)],
      [cardId(2, 0), cardId(2, 1), cardId(2, 2)],
      [],
    ];
    expect(isSafeFoundationCard(bothRedThrees, cardId(0, 3))).toBe(true);

    // Black King (suit 0, rank 12) needs both red Queens (length >= 12)
    const almostRedQueens = [
      Array.from({ length: 12 }, (_, r) => cardId(0, r)),
      Array.from({ length: 12 }, (_, r) => cardId(1, r)),
      Array.from({ length: 11 }, (_, r) => cardId(2, r)),
      [],
    ];
    expect(isSafeFoundationCard(almostRedQueens, cardId(0, 12))).toBe(false);

    const bothRedQueens = [
      Array.from({ length: 12 }, (_, r) => cardId(0, r)),
      Array.from({ length: 12 }, (_, r) => cardId(1, r)),
      Array.from({ length: 12 }, (_, r) => cardId(2, r)),
      [],
    ];
    expect(isSafeFoundationCard(bothRedQueens, cardId(0, 12))).toBe(true);
  });

  it('findet den nächsten sicheren Zug (niedrigster Rang zuerst) und ignoriert unsichere oder beendete Zustände', () => {
    // Only an unsafe 3H is legal -> returns null
    const unsafeOnly = makeState({
      foundations: [[cardId(0, 0)], [], [cardId(2, 0), cardId(2, 1)], []],
      tableau: [[{ card: cardId(2, 2), faceUp: true }], [], [], [], [], [], []],
    });
    expect(findNextSafeFoundationMove(unsafeOnly)).toBeNull();

    // Waste has safe 2H (rank 1), tableau col 3 has safe AS (rank 0) -> picks AS first
    const preferLowest = makeState({
      foundations: [[], [], [cardId(2, 0)], []],
      waste: [cardId(2, 1)],
      tableau: [
        [],
        [],
        [],
        [{ card: cardId(3, 0), faceUp: true }],
        [],
        [],
        [],
      ],
    });
    expect(findNextSafeFoundationMove(preferLowest)).toEqual({ kind: 'tableau', col: 3 });

    // Waste safe Ace when tableau has only face-down Ace -> picks waste
    const wasteOnly = makeState({
      waste: [cardId(1, 0)],
      tableau: [[{ card: cardId(0, 0), faceUp: false }], [], [], [], [], [], []],
    });
    expect(findNextSafeFoundationMove(wasteOnly)).toEqual({ kind: 'waste' });

    // Non-playing status -> null
    expect(findNextSafeFoundationMove({ ...wasteOnly, status: 'stuck' })).toBeNull();
  });
});

describe('Single-Tap Auto-Move (findBestTapMove)', () => {
  it('bevorzugt Ablage vor Tableau für einzelne oberste Karten', () => {
    const state = makeState({
      foundations: [[cardId(0, 0)], [], [], []], // AC on foundation
      tableau: [
        [{ card: cardId(0, 1), faceUp: true }], // 2C can go to foundation OR onto 3H in col 1
        [{ card: cardId(2, 2), faceUp: true }], // 3H
        [],
        [],
        [],
        [],
        [],
      ],
    });

    expect(findBestTapMove(state, { kind: 'tableau', col: 0, cardIndex: 0 })).toEqual({
      kind: 'tableau-to-foundation',
      fromCol: 0,
    });
  });

  it('legt einen Stapel (nicht oberste Karte) auf eine nicht-leere Spalte statt auf die Ablage', () => {
    const state = makeState({
      foundations: [[cardId(0, 0), cardId(0, 1)], [], [], []], // AC, 2C
      tableau: [
        [
          { card: cardId(0, 2), faceUp: true }, // 3C (could fit foundation, but has 2H on top!)
          { card: cardId(2, 1), faceUp: true }, // 2H
        ],
        [{ card: cardId(1, 3), faceUp: true }], // 4D (valid target for 3C)
        [],
        [],
        [],
        [],
        [],
      ],
    });

    expect(findBestTapMove(state, { kind: 'tableau', col: 0, cardIndex: 0 })).toEqual({
      kind: 'tableau-to-tableau',
      fromCol: 0,
      cardIndex: 0,
      toCol: 1,
    });
  });

  it('bewegt einen König vom offenen Stapel oder über verdeckten Karten in eine leere Spalte', () => {
    const state = makeState({
      waste: [cardId(3, 12)], // KS
      tableau: [
        [
          { card: cardId(0, 4), faceUp: false },
          { card: cardId(2, 12), faceUp: true }, // KH at cardIndex 1
        ],
        [{ card: cardId(1, 5), faceUp: true }],
        [], // empty col 2
        [],
        [],
        [],
        [],
      ],
    });

    expect(findBestTapMove(state, { kind: 'waste' })).toEqual({
      kind: 'waste-to-tableau',
      toCol: 2,
    });

    expect(findBestTapMove(state, { kind: 'tableau', col: 0, cardIndex: 1 })).toEqual({
      kind: 'tableau-to-tableau',
      fromCol: 0,
      cardIndex: 1,
      toCol: 2,
    });
  });

  it('verschiebt einen König am Spaltenanfang (cardIndex 0) NICHT sinnlos in eine andere leere Spalte', () => {
    const state = makeState({
      tableau: [
        [{ card: cardId(3, 12), faceUp: true }], // KS at cardIndex 0
        [], // empty col 1
        [],
        [],
        [],
        [],
        [],
      ],
    });

    expect(findBestTapMove(state, { kind: 'tableau', col: 0, cardIndex: 0 })).toBeNull();

    // Exception: if that King at index 0 can legally go to its foundation, it SHOULD move there
    const canFinish = makeState({
      foundations: [[], [], [], Array.from({ length: 12 }, (_, r) => cardId(3, r))],
      tableau: [
        [{ card: cardId(3, 12), faceUp: true }], // KS at index 0 -> foundation
        [],
        [],
        [],
        [],
        [],
        [],
      ],
    });
    expect(findBestTapMove(canFinish, { kind: 'tableau', col: 0, cardIndex: 0 })).toEqual({
      kind: 'tableau-to-foundation',
      fromCol: 0,
    });
  });

  it('gibt null zurück, wenn kein gültiger Zug existiert oder Karte verdeckt ist', () => {
    const state = makeState({
      tableau: [
        [
          { card: cardId(0, 0), faceUp: false },
          { card: cardId(3, 10), faceUp: true }, // JS
        ],
        [{ card: cardId(2, 4), faceUp: true }], // 5H
        [],
        [],
        [],
        [],
        [],
      ],
    });

    expect(findBestTapMove(state, { kind: 'tableau', col: 0, cardIndex: 1 })).toBeNull();
    expect(findBestTapMove(state, { kind: 'tableau', col: 0, cardIndex: 0 })).toBeNull();
    expect(findBestTapMove(state, { kind: 'waste' })).toBeNull();
  });
});
