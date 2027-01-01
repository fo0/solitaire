import { canMoveToFoundation, canMoveToTableau, isWon } from './checks';
import { getSuit, type GameState, type HintMove, type TableauCard } from './types';

const MAX_BFS_STATES = 10_000;

export function getReachableStockCards(
  state: Pick<GameState, 'stock' | 'waste' | 'draw' | 'passes' | 'pass'>,
): { immediate: number | null; fromStock: number[] } {
  const immediate = state.waste.length > 0 ? state.waste[state.waste.length - 1]! : null;
  const fromStock = new Set<number>();

  let stock = [...state.stock];
  let waste = [...state.waste];

  while (stock.length > 0) {
    const count = Math.min(state.draw, stock.length);
    for (let i = 0; i < count; i += 1) {
      waste.push(stock.shift()!);
    }
    if (waste.length > 0) {
      fromStock.add(waste[waste.length - 1]!);
    }
  }

  if ((state.passes === null || state.pass < state.passes) && waste.length > 0) {
    stock = waste;
    waste = [];
    while (stock.length > 0) {
      const count = Math.min(state.draw, stock.length);
      for (let i = 0; i < count; i += 1) {
        waste.push(stock.shift()!);
      }
      if (waste.length > 0) {
        fromStock.add(waste[waste.length - 1]!);
      }
    }
  }

  if (immediate !== null) {
    fromStock.delete(immediate);
  }

  return { immediate, fromStock: [...fromStock] };
}

export function findDirectMeaningfulMove(
  tableau: readonly (readonly TableauCard[])[],
  foundations: readonly (readonly number[])[],
  immediate: number | null,
  fromStock: readonly number[],
): HintMove | null {
  // 1. Any tableau top card onto foundation
  for (let col = 0; col < 7; col += 1) {
    const pile = tableau[col]!;
    if (pile.length === 0) continue;
    const top = pile[pile.length - 1]!;
    if (top.faceUp && canMoveToFoundation(foundations, top.card)) {
      return {
        kind: 'tableau-to-foundation',
        fromCol: col,
        card: top.card,
        suit: getSuit(top.card),
      };
    }
  }

  // 2. Uncover a face-down tableau card by moving the full face-up run
  for (let col = 0; col < 7; col += 1) {
    const pile = tableau[col]!;
    const firstUp = pile.findIndex((c) => c.faceUp);
    if (firstUp > 0) {
      const card = pile[firstUp]!.card;
      for (let toCol = 0; toCol < 7; toCol += 1) {
        if (toCol === col) continue;
        if (canMoveToTableau(tableau[toCol]!, card)) {
          return {
            kind: 'tableau-to-tableau',
            fromCol: col,
            cardIndex: firstUp,
            toCol,
            card,
          };
        }
      }
    }
  }

  // 3. Immediate waste top card onto foundation or tableau
  if (immediate !== null) {
    if (canMoveToFoundation(foundations, immediate)) {
      return {
        kind: 'waste-to-foundation',
        card: immediate,
        suit: getSuit(immediate),
      };
    }
    for (let toCol = 0; toCol < 7; toCol += 1) {
      if (canMoveToTableau(tableau[toCol]!, immediate)) {
        return {
          kind: 'waste-to-tableau',
          card: immediate,
          toCol,
        };
      }
    }
  }

  // 4. Any card reachable from stock (within remaining passes) onto foundation or tableau
  for (const card of fromStock) {
    if (canMoveToFoundation(foundations, card)) {
      return { kind: 'stock' };
    }
    for (let toCol = 0; toCol < 7; toCol += 1) {
      if (canMoveToTableau(tableau[toCol]!, card)) {
        return { kind: 'stock' };
      }
    }
  }

  return null;
}

export function canonicalTableauKey(tableau: readonly (readonly TableauCard[])[]): string {
  const keys = tableau.map((col) => {
    const firstUp = col.findIndex((c) => c.faceUp);
    if (firstUp === -1) return '';
    const downPrefix = firstUp > 0 ? `D${firstUp}:` : '';
    const upCards = col
      .slice(firstUp)
      .map((c) => c.card)
      .join(',');
    return `${downPrefix}${upCards}`;
  });
  keys.sort();
  return keys.join('|');
}

export function findHint(state: GameState): HintMove | null {
  if (isWon(state)) {
    return null;
  }

  const { immediate, fromStock } = getReachableStockCards(state);
  const direct = findDirectMeaningfulMove(state.tableau, state.foundations, immediate, fromStock);
  if (direct) {
    return direct;
  }

  const startTab = state.tableau.map((col) => col.map((c) => ({ ...c })));
  const visited = new Set<string>([canonicalTableauKey(startTab)]);
  const queue: Array<{ tab: TableauCard[][]; firstMove: HintMove | null }> = [
    { tab: startTab, firstMove: null },
  ];

  let head = 0;
  while (head < queue.length && visited.size < MAX_BFS_STATES) {
    const current = queue[head]!;
    head += 1;

    for (let fromCol = 0; fromCol < 7; fromCol += 1) {
      const src = current.tab[fromCol]!;
      const firstUp = src.findIndex((c) => c.faceUp);
      if (firstUp === -1) continue;

      for (let cardIndex = firstUp; cardIndex < src.length; cardIndex += 1) {
        const card = src[cardIndex]!.card;
        for (let toCol = 0; toCol < 7; toCol += 1) {
          if (toCol === fromCol) continue;
          if (!canMoveToTableau(current.tab[toCol]!, card)) continue;

          const nextTab = current.tab.map((col, idx) => {
            if (idx === fromCol) return col.slice(0, cardIndex);
            if (idx === toCol) return [...col, ...src.slice(cardIndex)];
            return col;
          });

          const key = canonicalTableauKey(nextTab);
          if (visited.has(key)) continue;
          visited.add(key);

          const firstMove: HintMove = current.firstMove ?? {
            kind: 'tableau-to-tableau',
            fromCol,
            cardIndex,
            toCol,
            card,
          };

          const meaningful = findDirectMeaningfulMove(
            nextTab,
            state.foundations,
            immediate,
            fromStock,
          );
          if (meaningful) {
            return firstMove;
          }

          queue.push({ tab: nextTab, firstMove });
        }
      }
    }
  }

  return null;
}

export function hasMeaningfulMove(state: GameState): boolean {
  return findHint(state) !== null;
}
