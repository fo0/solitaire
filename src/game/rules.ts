import { canMoveToFoundation, canMoveToTableau, isWon } from './checks';
import { dealCards } from './deck';
import { getLevel } from './levels';
import { hasMeaningfulMove } from './solver';
import {
  getRank,
  getSuit,
  type GameState,
  type GameStatus,
  type TableauCard,
  type UndoSnapshot,
} from './types';

export { canMoveToFoundation, canMoveToTableau, isWon } from './checks';

function cloneTableau(tableau: readonly (readonly TableauCard[])[]): TableauCard[][] {
  return tableau.map((col) => col.map((entry) => ({ card: entry.card, faceUp: entry.faceUp })));
}

function cloneFoundations(foundations: readonly (readonly number[])[]): number[][] {
  return foundations.map((pile) => [...pile]);
}

function createSnapshot(state: GameState): UndoSnapshot {
  return {
    tableau: cloneTableau(state.tableau),
    foundations: cloneFoundations(state.foundations),
    stock: [...state.stock],
    waste: [...state.waste],
    pass: state.pass,
    moves: state.moves,
  };
}

export function cloneGameState(state: GameState): GameState {
  return {
    level: state.level,
    seed: state.seed,
    draw: state.draw,
    passes: state.passes,
    tableau: cloneTableau(state.tableau),
    foundations: cloneFoundations(state.foundations),
    stock: [...state.stock],
    waste: [...state.waste],
    pass: state.pass,
    history: state.history.map((snap) => ({
      tableau: cloneTableau(snap.tableau),
      foundations: cloneFoundations(snap.foundations),
      stock: [...snap.stock],
      waste: [...snap.waste],
      pass: snap.pass,
      moves: snap.moves,
    })),
    hintsLeft: state.hintsLeft,
    undosLeft: state.undosLeft,
    moves: state.moves,
    elapsedMs: state.elapsedMs,
    status: state.status,
    countedInStats: state.countedInStats,
  };
}

export function createGame(levelNumber: number, seed: number): GameState {
  const level = getLevel(levelNumber);
  const { tableau, stock } = dealCards(seed);
  const state: GameState = {
    level: level.level,
    seed,
    draw: level.draw,
    passes: level.passes,
    tableau,
    foundations: [[], [], [], []],
    stock,
    waste: [],
    pass: 1,
    history: [],
    hintsLeft: level.hints,
    undosLeft: level.undos,
    moves: 0,
    elapsedMs: 0,
    status: 'playing',
    countedInStats: false,
  };
  state.status = evaluateStatus(state);
  return state;
}

export function canDrawStock(state: Pick<GameState, 'stock'>): boolean {
  return state.stock.length > 0;
}

export function canRecycleStock(
  state: Pick<GameState, 'stock' | 'waste' | 'passes' | 'pass'>,
): boolean {
  return (
    state.stock.length === 0 &&
    state.waste.length > 0 &&
    (state.passes === null || state.pass < state.passes)
  );
}

export function canAutoComplete(state: GameState): boolean {
  if (state.status !== 'playing') return false;
  if (state.stock.length > 0 || state.waste.length > 0) return false;
  if (isWon(state)) return false;
  return state.tableau.every((col) => col.every((c) => c.faceUp));
}

export function nextAutoCompleteMove(state: GameState): { fromCol: number; card: number } | null {
  if (!canAutoComplete(state)) return null;
  let bestCol = -1;
  let bestCard = -1;
  let bestRank = Number.POSITIVE_INFINITY;

  for (let col = 0; col < 7; col += 1) {
    const pile = state.tableau[col]!;
    if (pile.length === 0) continue;
    const top = pile[pile.length - 1]!;
    if (!top.faceUp) continue;
    if (canMoveToFoundation(state.foundations, top.card)) {
      const r = getRank(top.card);
      if (r < bestRank) {
        bestRank = r;
        bestCol = col;
        bestCard = top.card;
      }
    }
  }

  return bestCol === -1 ? null : { fromCol: bestCol, card: bestCard };
}

export function evaluateStatus(state: GameState): GameStatus {
  if (isWon(state)) {
    return 'won';
  }
  if (!hasMeaningfulMove(state)) {
    return state.undosLeft > 0 && state.history.length > 0 ? 'stuck' : 'lost';
  }
  return 'playing';
}

function flipTopIfNeeded(column: TableauCard[]): void {
  if (column.length > 0) {
    const top = column[column.length - 1]!;
    if (!top.faceUp) {
      top.faceUp = true;
    }
  }
}

export function drawOrRecycleStock(state: GameState): GameState | null {
  if (state.status !== 'playing') return null;

  if (canDrawStock(state)) {
    const next = cloneGameState(state);
    next.history.push(createSnapshot(state));
    const count = Math.min(next.draw, next.stock.length);
    for (let i = 0; i < count; i += 1) {
      next.waste.push(next.stock.shift()!);
    }
    next.moves += 1;
    next.status = evaluateStatus(next);
    return next;
  }

  if (canRecycleStock(state)) {
    const next = cloneGameState(state);
    next.history.push(createSnapshot(state));
    next.stock = [...next.waste];
    next.waste = [];
    next.pass += 1;
    next.moves += 1;
    next.status = evaluateStatus(next);
    return next;
  }

  return null;
}

export function moveWasteToFoundation(state: GameState): GameState | null {
  if (state.status !== 'playing') return null;
  if (state.waste.length === 0) return null;
  const card = state.waste[state.waste.length - 1]!;
  if (!canMoveToFoundation(state.foundations, card)) return null;

  const next = cloneGameState(state);
  next.history.push(createSnapshot(state));
  next.waste.pop();
  next.foundations[getSuit(card)]!.push(card);
  next.moves += 1;
  next.status = evaluateStatus(next);
  return next;
}

export function moveWasteToTableau(state: GameState, toCol: number): GameState | null {
  if (state.status !== 'playing') return null;
  if (toCol < 0 || toCol >= 7) return null;
  if (state.waste.length === 0) return null;
  const card = state.waste[state.waste.length - 1]!;
  if (!canMoveToTableau(state.tableau[toCol]!, card)) return null;

  const next = cloneGameState(state);
  next.history.push(createSnapshot(state));
  next.waste.pop();
  next.tableau[toCol]!.push({ card, faceUp: true });
  next.moves += 1;
  next.status = evaluateStatus(next);
  return next;
}

export function moveTableauToFoundation(state: GameState, fromCol: number): GameState | null {
  if (state.status !== 'playing') return null;
  if (fromCol < 0 || fromCol >= 7) return null;
  const src = state.tableau[fromCol]!;
  if (src.length === 0) return null;
  const top = src[src.length - 1]!;
  if (!top.faceUp || !canMoveToFoundation(state.foundations, top.card)) return null;

  const next = cloneGameState(state);
  next.history.push(createSnapshot(state));
  const nextSrc = next.tableau[fromCol]!;
  nextSrc.pop();
  next.foundations[getSuit(top.card)]!.push(top.card);
  flipTopIfNeeded(nextSrc);
  next.moves += 1;
  next.status = evaluateStatus(next);
  return next;
}

export function moveTableauToTableau(
  state: GameState,
  fromCol: number,
  cardIndex: number,
  toCol: number,
): GameState | null {
  if (state.status !== 'playing') return null;
  if (fromCol < 0 || fromCol >= 7 || toCol < 0 || toCol >= 7 || fromCol === toCol) return null;
  const src = state.tableau[fromCol]!;
  if (cardIndex < 0 || cardIndex >= src.length) return null;
  const movingCard = src[cardIndex]!;
  if (!movingCard.faceUp) return null;
  if (!canMoveToTableau(state.tableau[toCol]!, movingCard.card)) return null;

  const next = cloneGameState(state);
  next.history.push(createSnapshot(state));
  const nextSrc = next.tableau[fromCol]!;
  const moved = nextSrc.splice(cardIndex);
  next.tableau[toCol]!.push(...moved);
  flipTopIfNeeded(nextSrc);
  next.moves += 1;
  next.status = evaluateStatus(next);
  return next;
}

export function applyUndo(state: GameState): GameState | null {
  if (state.status !== 'playing' && state.status !== 'stuck') return null;
  if (state.undosLeft <= 0 || state.history.length === 0) return null;

  const next = cloneGameState(state);
  const snap = next.history.pop()!;
  next.tableau = snap.tableau;
  next.foundations = snap.foundations;
  next.stock = snap.stock;
  next.waste = snap.waste;
  next.pass = snap.pass;
  next.moves = snap.moves;
  next.undosLeft -= 1;
  next.status = evaluateStatus(next);
  return next;
}

export function giveUp(state: GameState): GameState {
  const next = cloneGameState(state);
  next.status = 'lost';
  return next;
}

export function applyNotationMove(state: GameState, token: string): GameState | null {
  if (token === 'D') {
    if (!canDrawStock(state)) return null;
    return drawOrRecycleStock(state);
  }
  if (token === 'R') {
    if (!canRecycleStock(state)) return null;
    return drawOrRecycleStock(state);
  }
  if (token === 'WF') {
    return moveWasteToFoundation(state);
  }
  const wasteToTab = /^W([0-6])$/.exec(token);
  if (wasteToTab) {
    return moveWasteToTableau(state, Number(wasteToTab[1]));
  }
  const tabToFound = /^T([0-6])F$/.exec(token);
  if (tabToFound) {
    return moveTableauToFoundation(state, Number(tabToFound[1]));
  }
  const tabToTab = /^T([0-6])T([0-6]):(\d+)$/.exec(token);
  if (tabToTab) {
    const fromCol = Number(tabToTab[1]);
    const toCol = Number(tabToTab[2]);
    const count = Number(tabToTab[3]);
    const cardIndex = state.tableau[fromCol]!.length - count;
    return moveTableauToTableau(state, fromCol, cardIndex, toCol);
  }
  return null;
}
