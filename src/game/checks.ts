import { getRank, getSuit, isRed, type GameState, type TableauCard } from './types';

export function canMoveToFoundation(foundations: readonly (readonly number[])[], card: number): boolean {
  const foundation = foundations[getSuit(card)];
  if (!foundation) return false;
  return getRank(card) === foundation.length;
}

export function canMoveToTableau(column: readonly TableauCard[], card: number): boolean {
  if (column.length === 0) {
    return getRank(card) === 12;
  }
  const top = column[column.length - 1]!;
  if (!top.faceUp) return false;
  return isRed(card) !== isRed(top.card) && getRank(card) === getRank(top.card) - 1;
}

export function isWon(state: Pick<GameState, 'foundations'>): boolean {
  let count = 0;
  for (const pile of state.foundations) {
    count += pile.length;
  }
  return count === 52;
}
