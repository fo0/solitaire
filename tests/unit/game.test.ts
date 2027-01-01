import { describe, expect, it } from 'vitest';
import { dealCards } from '../../src/game/deck';
import { LEVELS, pickNextSeed } from '../../src/game/levels';
import {
  applyNotationMove,
  applyUndo,
  canAutoComplete,
  canMoveToFoundation,
  canMoveToTableau,
  canRecycleStock,
  createGame,
  drawOrRecycleStock,
  isWon,
  moveTableauToFoundation,
  moveTableauToTableau,
  moveWasteToFoundation,
  nextAutoCompleteMove,
} from '../../src/game/rules';
import { findHint, hasMeaningfulMove } from '../../src/game/solver';
import { cardToCode, cardToGermanName, type GameState } from '../../src/game/types';

const SOLUTION_L1_SEED_69 =
  'T3T2:1 T5T3:1 T4T0:1 T2T0:2 T1T2:1 D D D D D D D D D D D WF T5F T5T0:1 T3T0:2 T3T1:1 T5T2:1 D D D D D D D D D D D WF WF D WF D WF WF R D D D D D WF D W6 D D D W3 D D W3 D D D W3 T6T3:2 T6F T6F T6F T6F T6F T4F T2T4:3 T4T3:4 D D D WF T2F D R D D D D D D D D WF W2 T4T2:1 T4F T3F T0F T3F T0F T3F T0F WF T3F D D D D R D D WF T3F D WF D WF T3F T5T3:1 T5F T0F D D D D WF T0F T0F T3F T3F D WF T0F R D D WF T1F T3F WF T1F T2F T3F T2F D D WF T3F T6F WF'.split(
    ' ',
  );

const SOLUTION_L8_SEED_2067 =
  'T2F T2F D D WF W2 W2 D W2 D D W5 D W0 W6 WF D WF T0F T6F W3 T1T3:1 T1F D R D D WF D W2 W4 D D R D W0 W4 T3T4:3 T3T1:1 T3F T3F T0F T4T1:6 T4T2:1 T5T2:2 D D WF WF T0F T6F T6T0:1 T4T0:1 WF T2F T5F W1 W0 T5T0:1 T5T0:1 T5T3:1 T5F T6T3:1 T6T4:1 T6F T6T3:1 T4T0:2 T4F D WF T1F T0F T2F T2F WF WF T1F T0F T1F T0F T1F T2F T0F T6F T1F T2F T0F WF T1F T2F T2F T3F T0F T1F T2F T3F T0F T1F T3F'.split(
    ' ',
  );

function cardId(suit: 0 | 1 | 2 | 3, rank: number): number {
  return suit * 13 + rank;
}

describe('Stufen und Startwerte', () => {
  it('hat 8 Stufen mit je 80 verschiedenen Startwerten und exakten Prüfsummen', () => {
    const expectedSums = [17717, 19617, 27821, 32587, 99142, 110910, 108179, 183211];
    expect(LEVELS).toHaveLength(8);

    LEVELS.forEach((lvl, idx) => {
      expect(lvl.level).toBe(idx + 1);
      expect(lvl.seeds).toHaveLength(80);
      expect(new Set(lvl.seeds).size).toBe(80);
      const sum = lvl.seeds.reduce((acc, s) => acc + s, 0);
      expect(sum).toBe(expectedSums[idx]);
    });
  });

  it('wählt ungespielte Startwerte und beginnt nach 80 Spielen ohne sofortige Wiederholung neu', () => {
    const played = LEVELS[0]!.seeds.slice(0, 79);
    const lastSeed = LEVELS[0]!.seeds[79]!;

    const first = pickNextSeed(1, played, undefined, () => 0);
    expect(first.seed).toBe(lastSeed);
    expect(first.nextPlayedSeeds).toHaveLength(80);

    const wrapped = pickNextSeed(1, first.nextPlayedSeeds, lastSeed, () => 0);
    expect(wrapped.seed).not.toBe(lastSeed);
    expect(wrapped.nextPlayedSeeds).toEqual([wrapped.seed]);
  });
});

describe('Karten geben', () => {
  it('ergibt für Startwert 69 exakt die vorgegebene Auslage und den Stapel', () => {
    const dealt = dealCards(69);
    const tabStr = dealt.tableau
      .map((col) => col.map((c) => cardToCode(c.card)).join(' '))
      .join(' / ');
    const stockStr = dealt.stock.map(cardToCode).join(' ');

    expect(tabStr).toBe(
      'JS / QD 5H / 5S 6S 9C / KH JC 6H 8D / 3C QS 7D 5D TH / 7C 9D 4C 7S 2D 5C / KC 3H 2C AC 2H 4D 9H',
    );
    expect(stockStr).toBe(
      'JD 7H 8H 9S AH 8S TC 6C QC KD AD JH 6D KS TS QH 8C 4H TD 4S 2S AS 3D 3S',
    );

    dealt.tableau.forEach((col, colIdx) => {
      expect(col).toHaveLength(colIdx + 1);
      col.forEach((entry, idx) => {
        expect(entry.faceUp).toBe(idx === col.length - 1);
      });
    });
  });

  it('erzeugt deutsche Kartenbezeichnungen', () => {
    expect(cardToGermanName(cardId(2, 11))).toBe('Herz Dame');
    expect(cardToGermanName(cardId(0, 0))).toBe('Kreuz Ass');
    expect(cardToGermanName(cardId(3, 12))).toBe('Pik König');
  });
});

describe('Lösungen und Deadlock-Prüfung', () => {
  it('spielt Stufe 1, Startwert 69 ohne falsche Deadlock-Meldung zum Sieg', () => {
    let state = createGame(1, 69);
    for (let i = 0; i < SOLUTION_L1_SEED_69.length; i += 1) {
      const token = SOLUTION_L1_SEED_69[i]!;
      expect(hasMeaningfulMove(state), `Vor Zug ${i} (${token})`).toBe(true);
      expect(state.status, `Status vor Zug ${i} (${token})`).toBe('playing');
      const next = applyNotationMove(state, token);
      expect(next, `Zug ${i} (${token}) muss gültig sein`).not.toBeNull();
      state = next!;
    }
    expect(isWon(state)).toBe(true);
    expect(state.status).toBe('won');
  });

  it('spielt Stufe 8, Startwert 2067 ohne falsche Deadlock-Meldung zum Sieg', () => {
    let state = createGame(8, 2067);
    for (let i = 0; i < SOLUTION_L8_SEED_2067.length; i += 1) {
      const token = SOLUTION_L8_SEED_2067[i]!;
      expect(hasMeaningfulMove(state), `Vor Zug ${i} (${token})`).toBe(true);
      expect(state.status, `Status vor Zug ${i} (${token})`).toBe('playing');
      const next = applyNotationMove(state, token);
      expect(next, `Zug ${i} (${token}) muss gültig sein`).not.toBeNull();
      state = next!;
    }
    expect(isWon(state)).toBe(true);
    expect(state.status).toBe('won');
    expect(state.pass).toBe(3);
  });

  it('erkennt reines Hin-und-Her-Legen einer Karte als „kein Zug mehr möglich“', () => {
    const state: GameState = {
      level: 1,
      seed: 69,
      draw: 1,
      passes: null,
      tableau: [
        [
          { card: cardId(2, 7), faceUp: true }, // 8H
          { card: cardId(3, 6), faceUp: true }, // 7S
        ],
        [{ card: cardId(1, 7), faceUp: true }], // 8D
        [],
        [],
        [],
        [],
        [],
      ],
      foundations: [[], [], [], []],
      stock: [],
      waste: [],
      pass: 1,
      history: [],
      hintsLeft: 5,
      undosLeft: 5,
      moves: 0,
      elapsedMs: 0,
      status: 'playing',
      countedInStats: false,
    };

    expect(hasMeaningfulMove(state)).toBe(false);
    expect(findHint(state)).toBeNull();
  });

  it('erkennt sinnvollen Zug erst nach Umlegezug (Breitensuche)', () => {
    // Col 0: 8H, 7S (top) -> 8H could go to foundation if 7S moves to 8D in Col 1!
    const state: GameState = {
      level: 1,
      seed: 69,
      draw: 1,
      passes: null,
      tableau: [
        [
          { card: cardId(2, 7), faceUp: true }, // 8H (needs to go to Heart foundation after 7S moves)
          { card: cardId(3, 6), faceUp: true }, // 7S
        ],
        [{ card: cardId(1, 7), faceUp: true }], // 8D
        [],
        [],
        [],
        [],
        [],
      ],
      foundations: [
        [],
        [],
        [0, 1, 2, 3, 4, 5, 6].map((r) => cardId(2, r)), // Hearts A..7 already on foundation
        [],
      ],
      stock: [],
      waste: [],
      pass: 1,
      history: [],
      hintsLeft: 5,
      undosLeft: 5,
      moves: 0,
      elapsedMs: 0,
      status: 'playing',
      countedInStats: false,
    };

    expect(hasMeaningfulMove(state)).toBe(true);
    const hint = findHint(state);
    expect(hint).toEqual({
      kind: 'tableau-to-tableau',
      fromCol: 0,
      cardIndex: 1,
      toCol: 1,
      card: cardId(3, 6),
    });
  });

  it('erkennt bloßes Stapel-Durchblättern ohne spielbare Karte als Deadlock', () => {
    const state: GameState = {
      level: 1,
      seed: 69,
      draw: 1,
      passes: null,
      tableau: [
        [{ card: cardId(0, 9), faceUp: true }], // 10C
        [],
        [],
        [],
        [],
        [],
        [],
      ],
      foundations: [[], [], [], []],
      stock: [cardId(0, 5), cardId(3, 3)], // 6C, 4S - neither fits foundation nor 10C nor empty col
      waste: [cardId(2, 4)], // 5H
      pass: 1,
      history: [],
      hintsLeft: 5,
      undosLeft: 0,
      moves: 0,
      elapsedMs: 0,
      status: 'playing',
      countedInStats: false,
    };

    expect(hasMeaningfulMove(state)).toBe(false);
    expect(findHint(state)).toBeNull();
  });
});

describe('Einzelregeln', () => {
  it('prüft falsche Farbe, falschen Wert und leere Spalte ohne König', () => {
    const redEight = [{ card: cardId(2, 7), faceUp: true }]; // 8H
    const emptyCol: { card: number; faceUp: boolean }[] = [];

    // Falsche Farbe (rot auf rot)
    expect(canMoveToTableau(redEight, cardId(1, 6))).toBe(false); // 7D on 8H
    // Falscher Wert (schwarz, aber 6 statt 7)
    expect(canMoveToTableau(redEight, cardId(3, 5))).toBe(false); // 6S on 8H
    // Gültig: schwarz 7 auf rot 8
    expect(canMoveToTableau(redEight, cardId(3, 6))).toBe(true); // 7S on 8H

    // Leere Spalte ohne König
    expect(canMoveToTableau(emptyCol, cardId(3, 11))).toBe(false); // QS
    // Leere Spalte mit König
    expect(canMoveToTableau(emptyCol, cardId(3, 12))).toBe(true); // KS
  });

  it('prüft Ablageregeln (Farbe und aufsteigende Reihenfolge)', () => {
    const foundations = [[], [], [cardId(2, 0)], []]; // Heart Ace present
    expect(canMoveToFoundation(foundations, cardId(2, 1))).toBe(true); // Heart 2
    expect(canMoveToFoundation(foundations, cardId(2, 2))).toBe(false); // Heart 3 too early
    expect(canMoveToFoundation(foundations, cardId(1, 1))).toBe(false); // Diamond 2 without Ace
  });

  it('verhindert Umdrehen nach dem letzten erlaubten Durchlauf und zieht weniger als 3 Restkarten', () => {
    const state: GameState = {
      level: 8,
      seed: 2067,
      draw: 3,
      passes: 3,
      tableau: [
        [{ card: cardId(0, 0), faceUp: true }], // AC so game stays playable
        [],
        [],
        [],
        [],
        [],
        [],
      ],
      foundations: [[], [], [], []],
      stock: [cardId(1, 4), cardId(2, 5)], // only 2 cards left (< 3)
      waste: [cardId(3, 9)],
      pass: 3, // already on 3rd (last) pass
      history: [],
      hintsLeft: 1,
      undosLeft: 3,
      moves: 0,
      elapsedMs: 0,
      status: 'playing',
      countedInStats: false,
    };

    const afterDraw = drawOrRecycleStock(state);
    expect(afterDraw).not.toBeNull();
    expect(afterDraw!.stock).toHaveLength(0);
    expect(afterDraw!.waste).toEqual([cardId(3, 9), cardId(1, 4), cardId(2, 5)]);

    // Now stock is empty on pass 3 of 3 -> recycle must be forbidden
    expect(canRecycleStock(afterDraw!)).toBe(false);
    expect(drawOrRecycleStock(afterDraw!)).toBeNull();
  });

  it('deckt verdeckte Karte sofort auf und nimmt mit Zurück auch Ziehen, Umdrehen und Durchlaufzähler zurück', () => {
    let state = createGame(8, 2067);
    // Draw until stock is empty, then recycle
    while (state.stock.length > 0) {
      state = drawOrRecycleStock(state)!;
    }
    expect(state.pass).toBe(1);
    const recycled = drawOrRecycleStock(state)!;
    expect(recycled.pass).toBe(2);
    expect(recycled.stock).toHaveLength(24);
    expect(recycled.waste).toHaveLength(0);

    // Undo recycle restores pass=1 and waste=24, decrements undosLeft, keeps hintsLeft unchanged
    recycled.hintsLeft = 0; // simulate spent hint
    const undone = applyUndo(recycled)!;
    expect(undone.pass).toBe(1);
    expect(undone.stock).toHaveLength(0);
    expect(undone.waste).toHaveLength(24);
    expect(undone.undosLeft).toBe(2);
    expect(undone.hintsLeft).toBe(0); // spent hints never come back

    // Auto-flip test on seed 69: T3T2:1 moves 8D off col 3, exposing 6H
    const s69 = createGame(1, 69);
    expect(s69.tableau[3]![2]!.faceUp).toBe(false);
    const afterMove = moveTableauToTableau(s69, 3, 3, 2)!;
    expect(afterMove.tableau[3]![2]!.faceUp).toBe(true);
  });

  it('legt mit Fertig legen alle übrigen aufgedeckten Karten bis zum Sieg ab', () => {
    const foundations = [0, 1, 2, 3].map((suit) =>
      Array.from({ length: 11 }, (_, rank) => cardId(suit as 0 | 1 | 2 | 3, rank)),
    );
    let state: GameState = {
      level: 1,
      seed: 69,
      draw: 1,
      passes: null,
      tableau: [
        [
          { card: cardId(0, 12), faceUp: true },
          { card: cardId(1, 11), faceUp: true },
        ],
        [
          { card: cardId(1, 12), faceUp: true },
          { card: cardId(0, 11), faceUp: true },
        ],
        [
          { card: cardId(2, 12), faceUp: true },
          { card: cardId(3, 11), faceUp: true },
        ],
        [
          { card: cardId(3, 12), faceUp: true },
          { card: cardId(2, 11), faceUp: true },
        ],
        [],
        [],
        [],
      ],
      foundations,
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
    };

    expect(canAutoComplete(state)).toBe(true);
    while (canAutoComplete(state)) {
      const step = nextAutoCompleteMove(state);
      expect(step).not.toBeNull();
      state = moveTableauToFoundation(state, step!.fromCol)!;
    }
    expect(isWon(state)).toBe(true);
    expect(state.status).toBe('won');
  });

  it('erlaubt Ablegen vom offenen Stapel nur für die oberste passende Karte', () => {
    const state: GameState = {
      level: 1,
      seed: 69,
      draw: 1,
      passes: null,
      tableau: [[{ card: cardId(1, 12), faceUp: true }], [], [], [], [], [], []],
      foundations: [[], [], [], []],
      stock: [],
      waste: [cardId(0, 0), cardId(0, 5)], // Ace buried under 6C
      pass: 1,
      history: [],
      hintsLeft: 5,
      undosLeft: 5,
      moves: 0,
      elapsedMs: 0,
      status: 'playing',
      countedInStats: false,
    };

    expect(moveWasteToFoundation(state)).toBeNull();
  });
});
