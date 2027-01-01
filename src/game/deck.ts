import type { TableauCard } from './types';

export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffledDeck(seed: number): number[] {
  const random = rng(seed);
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck;
}

export function dealCards(seed: number): { tableau: TableauCard[][]; stock: number[] } {
  const deck = shuffledDeck(seed);
  const tableau: TableauCard[][] = Array.from({ length: 7 }, () => []);
  let idx = 0;
  for (let row = 0; row < 7; row += 1) {
    for (let col = row; col < 7; col += 1) {
      tableau[col]!.push({
        card: deck[idx]!,
        faceUp: col === row,
      });
      idx += 1;
    }
  }
  const stock = deck.slice(idx);
  return { tableau, stock };
}
