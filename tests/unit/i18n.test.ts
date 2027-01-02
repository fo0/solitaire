import { describe, expect, it } from 'vitest';
import {
  createI18n,
  detectSystemLocale,
  formatCardName,
  formatMessage,
  formatMoves,
  formatPlayedGames,
  formatStockCardsAria,
  getLocalizedLevelName,
  getMessages,
  pluralize,
  resolveLocale,
} from '../../src/i18n';

function cardId(suit: 0 | 1 | 2 | 3, rank: number): number {
  return suit * 13 + rank;
}

describe('i18n Spracherkennung und Überschreibung', () => {
  it('erkennt Deutsch bei navigator.languages / navigator.language mit Präfix de', () => {
    expect(detectSystemLocale(['de-DE', 'en-US'], 'en-US')).toBe('de');
    expect(detectSystemLocale(['de'], 'en')).toBe('de');
    expect(detectSystemLocale(['DE-AT'], undefined)).toBe('de');
    expect(detectSystemLocale([], 'de-CH')).toBe('de');
    expect(detectSystemLocale(undefined, 'de')).toBe('de');
  });

  it('fällt bei allen anderen Sprachen auf Englisch zurück', () => {
    expect(detectSystemLocale(['en-US', 'de-DE'], 'de-DE')).toBe('en');
    expect(detectSystemLocale(['en-GB'], 'en-GB')).toBe('en');
    expect(detectSystemLocale(['fr-FR'], 'fr-FR')).toBe('en');
    expect(detectSystemLocale([], 'es-ES')).toBe('en');
    expect(detectSystemLocale(undefined, undefined)).toBe('en');
  });

  it('lässt eine manuelle Auswahl aus den Einstellungen immer vor der Systemerkennung gewinnen', () => {
    expect(resolveLocale('en', ['de-DE'], 'de-DE')).toBe('en');
    expect(resolveLocale('de', ['en-US'], 'en-US')).toBe('de');
    expect(resolveLocale('system', ['de-DE'], 'de-DE')).toBe('de');
    expect(resolveLocale('system', ['en-US'], 'en-US')).toBe('en');
  });
});

describe('i18n Pluralbildung, Formatierung und Vollständigkeit', () => {
  it('bildet Singular und Plural auf Deutsch und Englisch korrekt', () => {
    expect(pluralize(1, '1 Zug', '{count} Züge')).toBe('1 Zug');
    expect(pluralize(0, '1 Zug', '{count} Züge')).toBe('0 Züge');
    expect(pluralize(2, '1 Zug', '{count} Züge')).toBe('2 Züge');

    expect(formatMoves('de', 0)).toBe('0 Züge');
    expect(formatMoves('de', 1)).toBe('1 Zug');
    expect(formatMoves('de', 5)).toBe('5 Züge');

    expect(formatMoves('en', 0)).toBe('0 moves');
    expect(formatMoves('en', 1)).toBe('1 move');
    expect(formatMoves('en', 5)).toBe('5 moves');

    expect(formatStockCardsAria('de', 1)).toBe('Stapel, 1 Karte');
    expect(formatStockCardsAria('de', 24)).toBe('Stapel, 24 Karten');
    expect(formatStockCardsAria('en', 1)).toBe('Stock, 1 card');
    expect(formatStockCardsAria('en', 24)).toBe('Stock, 24 cards');

    expect(formatPlayedGames('de', 0)).toBe('0 gespielte Partien');
    expect(formatPlayedGames('de', 1)).toBe('1 gespielte Partie');
    expect(formatPlayedGames('de', 4)).toBe('4 gespielte Partien');
    expect(formatPlayedGames('en', 0)).toBe('0 games played');
    expect(formatPlayedGames('en', 1)).toBe('1 game played');
    expect(formatPlayedGames('en', 4)).toBe('4 games played');
  });

  it('formatiert Karten- und Stufennamen in beiden Sprachen', () => {
    expect(formatCardName('de', cardId(2, 11))).toBe('Herz Dame');
    expect(formatCardName('en', cardId(2, 11))).toBe('Queen of Hearts');
    expect(formatCardName('de', cardId(0, 0))).toBe('Kreuz Ass');
    expect(formatCardName('en', cardId(0, 0))).toBe('Ace of Clubs');
    expect(formatCardName('en', cardId(3, 12))).toBe('King of Spades');
    expect(formatCardName('en', cardId(1, 6))).toBe('7 of Diamonds');

    expect(getLocalizedLevelName('de', 1)).toBe('Einsteiger');
    expect(getLocalizedLevelName('en', 1)).toBe('Beginner');
    expect(getLocalizedLevelName('de', 8)).toBe('Meister');
    expect(getLocalizedLevelName('en', 8)).toBe('Master');
  });

  it('enthält für alle Schlüssel in DE und EN nicht-leere Texte und ersetzt Platzhalter', () => {
    const deDict = getMessages('de');
    const enDict = getMessages('en');
    const deKeys = Object.keys(deDict).sort();
    const enKeys = Object.keys(enDict).sort();
    expect(deKeys).toEqual(enKeys);

    for (const key of deKeys as Array<keyof typeof deDict>) {
      expect(deDict[key].trim().length, `de.${key}`).toBeGreaterThan(0);
      expect(enDict[key].trim().length, `en.${key}`).toBeGreaterThan(0);
    }

    expect(formatMessage('Level {level} · {name}', { level: 2, name: 'Easy' })).toBe(
      'Level 2 · Easy',
    );

    const i18n = createI18n('de');
    expect(i18n.t('menuTitle')).toBe('Menü');
    i18n.setLocale('en');
    expect(i18n.getLocale()).toBe('en');
    expect(i18n.t('menuTitle')).toBe('Menu');
  });
});
