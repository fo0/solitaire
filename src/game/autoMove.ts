import { canMoveToFoundation, canMoveToTableau } from './checks';
import { getRank, isRed, type GameState, type Suit } from './types';

export type TapSource =
  | { kind: 'waste' }
  | { kind: 'tableau'; col: number; cardIndex: number };

export type TapMove =
  | { kind: 'waste-to-foundation' }
  | { kind: 'waste-to-tableau'; toCol: number }
  | { kind: 'tableau-to-foundation'; fromCol: number }
  | { kind: 'tableau-to-tableau'; fromCol: number; cardIndex: number; toCol: number };

export type SafeFoundationMove =
  | { kind: 'waste' }
  | { kind: 'tableau'; col: number };

/**
 * Determines the best automatic destination for a single-tap/click on a playable card or stack:
 * 1. Foundation (only when tapping a single top card that legally fits its foundation).
 * 2. First non-empty tableau column where the lead card legally fits (excluding source column).
 * 3. First empty tableau column (for Kings), EXCEPT when the King is already at cardIndex 0
 *    of a tableau column (to avoid pointlessly shuffling a King between empty columns).
 * Returns null if no sensible valid move exists.
 */
export function findBestTapMove(state: GameState, source: TapSource): TapMove | null {
  if (state.status !== 'playing') return null;

  let leadCard: number;
  let isSingleTop: boolean;

  if (source.kind === 'waste') {
    if (state.waste.length === 0) return null;
    leadCard = state.waste[state.waste.length - 1]!;
    isSingleTop = true;
  } else {
    if (source.col < 0 || source.col >= 7) return null;
    const pile = state.tableau[source.col]!;
    if (source.cardIndex < 0 || source.cardIndex >= pile.length) return null;
    const entry = pile[source.cardIndex]!;
    if (!entry.faceUp) return null;
    leadCard = entry.card;
    isSingleTop = source.cardIndex === pile.length - 1;
  }

  // 1. Foundation (single top card only)
  if (isSingleTop && canMoveToFoundation(state.foundations, leadCard)) {
    return source.kind === 'waste'
      ? { kind: 'waste-to-foundation' }
      : { kind: 'tableau-to-foundation', fromCol: source.col };
  }

  // 2. Non-empty tableau column
  for (let col = 0; col < 7; col += 1) {
    if (source.kind === 'tableau' && source.col === col) continue;
    const targetCol = state.tableau[col]!;
    if (targetCol.length > 0 && canMoveToTableau(targetCol, leadCard)) {
      return source.kind === 'waste'
        ? { kind: 'waste-to-tableau', toCol: col }
        : { kind: 'tableau-to-tableau', fromCol: source.col, cardIndex: source.cardIndex, toCol: col };
    }
  }

  // 3. Empty tableau column (Kings only), unless already a King sitting at base of a column
  if (!(source.kind === 'tableau' && source.cardIndex === 0)) {
    for (let col = 0; col < 7; col += 1) {
      if (source.kind === 'tableau' && source.col === col) continue;
      const targetCol = state.tableau[col]!;
      if (targetCol.length === 0 && canMoveToTableau(targetCol, leadCard)) {
        return source.kind === 'waste'
          ? { kind: 'waste-to-tableau', toCol: col }
          : {
              kind: 'tableau-to-tableau',
              fromCol: source.col,
              cardIndex: source.cardIndex,
              toCol: col,
            };
      }
    }
  }

  return null;
}

/**
 * Returns true iff `card` can legally move to its foundation AND cannot still be needed
 * in the tableau to support an opposite-color card of rank - 1:
 * - Aces (rank 0) and Twos (rank 1) are always safe.
 * - For rank >= 2 (Three and above), both opposite-color foundations must already have
 *   reached at least `rank - 1` (i.e., foundation length >= rank, since rank 0 -> length 1).
 */
export function isSafeFoundationCard(
  foundations: readonly (readonly number[])[],
  card: number,
): boolean {
  if (!canMoveToFoundation(foundations, card)) return false;
  const rank = getRank(card);
  if (rank <= 1) return true;

  const oppSuits: readonly [Suit, Suit] = isRed(card) ? [0, 3] : [1, 2];
  const opp1 = foundations[oppSuits[0]];
  const opp2 = foundations[oppSuits[1]];
  if (!opp1 || !opp2) return false;
  return opp1.length >= rank && opp2.length >= rank;
}

/**
 * Finds the next safe auto-foundation move from waste or tableau top cards,
 * prioritizing the lowest rank first so Aces/Twos unlock higher cards cleanly.
 */
export function findNextSafeFoundationMove(state: GameState): SafeFoundationMove | null {
  if (state.status !== 'playing') return null;

  let best: SafeFoundationMove | null = null;
  let bestRank = Number.POSITIVE_INFINITY;

  if (state.waste.length > 0) {
    const topWaste = state.waste[state.waste.length - 1]!;
    if (isSafeFoundationCard(state.foundations, topWaste)) {
      best = { kind: 'waste' };
      bestRank = getRank(topWaste);
    }
  }

  for (let col = 0; col < 7; col += 1) {
    const pile = state.tableau[col]!;
    if (pile.length === 0) continue;
    const top = pile[pile.length - 1]!;
    if (!top.faceUp) continue;
    if (isSafeFoundationCard(state.foundations, top.card)) {
      const rank = getRank(top.card);
      if (rank < bestRank) {
        bestRank = rank;
        best = { kind: 'tableau', col };
      }
    }
  }

  return best;
}
