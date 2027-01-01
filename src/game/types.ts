export type Suit = 0 | 1 | 2 | 3;

export interface TableauCard {
  card: number;
  faceUp: boolean;
}

export interface UndoSnapshot {
  tableau: TableauCard[][];
  foundations: number[][];
  stock: number[];
  waste: number[];
  pass: number;
  moves: number;
}

export type GameStatus = 'playing' | 'stuck' | 'won' | 'lost';

export interface GameState {
  level: number;
  seed: number;
  draw: 1 | 3;
  passes: number | null;
  tableau: TableauCard[][];
  foundations: number[][];
  stock: number[];
  waste: number[];
  pass: number;
  history: UndoSnapshot[];
  hintsLeft: number;
  undosLeft: number;
  moves: number;
  elapsedMs: number;
  status: GameStatus;
  countedInStats: boolean;
}

export type HintMove =
  | { kind: 'tableau-to-foundation'; fromCol: number; card: number; suit: Suit }
  | { kind: 'tableau-to-tableau'; fromCol: number; cardIndex: number; toCol: number; card: number }
  | { kind: 'waste-to-foundation'; card: number; suit: Suit }
  | { kind: 'waste-to-tableau'; card: number; toCol: number }
  | { kind: 'stock' };

const RANK_CODES = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K'] as const;
const SUIT_CODES = ['C', 'D', 'H', 'S'] as const;

const SUIT_ASSET_PREFIXES = ['club', 'diamond', 'heart', 'spade'] as const;
const RANK_ASSET_NAMES = [
  'Ace',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'Jack',
  'Queen',
  'King',
] as const;

const SUIT_GERMAN_NAMES = ['Kreuz', 'Karo', 'Herz', 'Pik'] as const;
const SUIT_SYMBOLS = ['♣', '♦', '♥', '♠'] as const;
const RANK_GERMAN_NAMES = [
  'Ass',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'Bube',
  'Dame',
  'König',
] as const;

export function getSuit(card: number): Suit {
  return Math.floor(card / 13) as Suit;
}

export function getRank(card: number): number {
  return card % 13;
}

export function isRed(card: number): boolean {
  const suit = getSuit(card);
  return suit === 1 || suit === 2;
}

export function cardToCode(card: number): string {
  const rank = RANK_CODES[getRank(card)];
  const suit = SUIT_CODES[getSuit(card)];
  return `${rank ?? '?'}${suit ?? '?'}`;
}

export function cardToAssetName(card: number): string {
  const suit = SUIT_ASSET_PREFIXES[getSuit(card)];
  const rank = RANK_ASSET_NAMES[getRank(card)];
  return `${suit}${rank}`;
}

export function cardToGermanName(card: number): string {
  const suit = SUIT_GERMAN_NAMES[getSuit(card)];
  const rank = RANK_GERMAN_NAMES[getRank(card)];
  return `${suit} ${rank}`;
}

export function suitToGermanName(suit: Suit): string {
  return SUIT_GERMAN_NAMES[suit];
}

export function suitToSymbol(suit: Suit): string {
  return SUIT_SYMBOLS[suit];
}

export function isRedSuit(suit: Suit): boolean {
  return suit === 1 || suit === 2;
}
