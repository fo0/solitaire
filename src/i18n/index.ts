import { getRank, getSuit, type Suit } from '../game/types';
import { de } from './de';
import { en } from './en';
import type { LanguageSetting, Locale, Messages } from './types';

export type { LanguageSetting, Locale, Messages } from './types';

const DICTIONARIES: Record<Locale, Messages> = { de, en };

export function detectSystemLocale(
  languages?: readonly string[] | null,
  language?: string | null,
): Locale {
  const primary =
    (languages && languages.length > 0
      ? languages.find((entry) => typeof entry === 'string' && entry.trim().length > 0)
      : undefined) ??
    language ??
    '';
  return primary.trim().toLowerCase().startsWith('de') ? 'de' : 'en';
}

export function resolveLocale(
  setting: LanguageSetting,
  languages?: readonly string[] | null,
  language?: string | null,
): Locale {
  if (setting === 'de' || setting === 'en') {
    return setting;
  }
  return detectSystemLocale(languages, language);
}

export function getMessages(locale: Locale): Messages {
  return DICTIONARIES[locale];
}

export function formatMessage(
  template: string,
  params: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) =>
    key in params ? String(params[key]) : `{${key}}`,
  );
}

export function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : formatMessage(plural, { count });
}

export function formatMoves(locale: Locale, count: number): string {
  const m = getMessages(locale);
  return pluralize(count, m.hudMoveSingular, m.hudMovePlural);
}

export function formatStockCardsAria(locale: Locale, count: number): string {
  const m = getMessages(locale);
  return pluralize(count, m.stockCardsSingular, m.stockCardsPlural);
}

export function formatPlayedGames(locale: Locale, count: number): string {
  const m = getMessages(locale);
  return pluralize(count, m.playedGamesSingular, m.playedGamesPlural);
}

export function formatSuitName(locale: Locale, suit: Suit): string {
  const m = getMessages(locale);
  switch (suit) {
    case 0:
      return m.suitClub;
    case 1:
      return m.suitDiamond;
    case 2:
      return m.suitHeart;
    case 3:
      return m.suitSpade;
  }
}

export function formatRankName(locale: Locale, rank: number): string {
  const m = getMessages(locale);
  if (rank === 0) return m.rankAce;
  if (rank === 10) return m.rankJack;
  if (rank === 11) return m.rankQueen;
  if (rank === 12) return m.rankKing;
  return String(rank + 1);
}

export function formatCardName(locale: Locale, card: number): string {
  const m = getMessages(locale);
  const suit = formatSuitName(locale, getSuit(card));
  const rank = formatRankName(locale, getRank(card));
  return formatMessage(m.cardNamePattern, { suit, rank });
}

export function getLocalizedLevelName(locale: Locale, level: number): string {
  const m = getMessages(locale);
  switch (level) {
    case 1:
      return m.levelName1;
    case 2:
      return m.levelName2;
    case 3:
      return m.levelName3;
    case 4:
      return m.levelName4;
    case 5:
      return m.levelName5;
    case 6:
      return m.levelName6;
    case 7:
      return m.levelName7;
    case 8:
      return m.levelName8;
    default:
      return m.levelName1;
  }
}

export interface I18nController {
  getLocale(): Locale;
  setLocale(locale: Locale): void;
  t<K extends keyof Messages>(key: K, params?: Record<string, string | number>): string;
  moves(count: number): string;
  stockCards(count: number): string;
  playedGames(count: number): string;
  cardName(card: number): string;
  suitName(suit: Suit): string;
  levelName(level: number): string;
}

export function createI18n(initialLocale: Locale): I18nController {
  let locale: Locale = initialLocale;

  return {
    getLocale() {
      return locale;
    },
    setLocale(next: Locale) {
      locale = next;
    },
    t(key, params) {
      const template = DICTIONARIES[locale][key];
      return params ? formatMessage(template, params) : template;
    },
    moves(count) {
      return formatMoves(locale, count);
    },
    stockCards(count) {
      return formatStockCardsAria(locale, count);
    },
    playedGames(count) {
      return formatPlayedGames(locale, count);
    },
    cardName(card) {
      return formatCardName(locale, card);
    },
    suitName(suit) {
      return formatSuitName(locale, suit);
    },
    levelName(level) {
      return getLocalizedLevelName(locale, level);
    },
  };
}
