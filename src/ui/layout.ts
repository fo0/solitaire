import type { TableauCard } from '../game/types';

export interface BoardLayoutMetrics {
  cardW: number;
  cardH: number;
  colGap: number;
  rowGap: number;
  boardInnerW: number;
  availTableauH: number;
  wasteFanOffset: number;
}

const MIN_CARD_W = 72;
const MAX_CARD_W = 148;
const WORST_CASE_DOWN_COUNT = 6;
const WORST_CASE_UP_STEPS = 12; // 13 face-up cards = 12 overlaps + 1 full card
const MIN_DOWN_STEP = 6;
const TARGET_MIN_DOWN_FOR_SIZING = 7;
const TARGET_MIN_UP_FOR_SIZING = 19;

export function computeBoardLayout(availW: number, availH: number): BoardLayoutMetrics {
  const safeW = Math.max(320, availW);
  const safeH = Math.max(360, availH);

  const colGap = Math.max(8, Math.min(20, Math.round(safeW * 0.014)));
  const rowGap = safeH < 560 ? 10 : 14;

  const maxCardWByWidth = Math.floor((safeW - 6 * colGap) / 7);

  const reservedWorstCaseH =
    rowGap +
    WORST_CASE_DOWN_COUNT * TARGET_MIN_DOWN_FOR_SIZING +
    WORST_CASE_UP_STEPS * TARGET_MIN_UP_FOR_SIZING;
  const maxCardHByHeight = Math.floor((safeH - reservedWorstCaseH) / 2);
  const maxCardWByHeight = Math.floor((maxCardHByHeight * 2) / 3);

  const unclamped = Math.min(MAX_CARD_W, maxCardWByWidth, maxCardWByHeight);
  const cardW = Math.max(MIN_CARD_W, Math.min(maxCardWByWidth, unclamped));
  const cardH = Math.round(cardW * 1.5);
  const boardInnerW = cardW * 7 + colGap * 6;
  const availTableauH = Math.max(cardH, safeH - cardH - rowGap);
  const wasteFanOffset = Math.max(18, Math.round(cardW * 0.27));

  return {
    cardW,
    cardH,
    colGap,
    rowGap,
    boardInnerW,
    availTableauH,
    wasteFanOffset,
  };
}

export function computeColumnCardTops(
  column: readonly TableauCard[],
  cardH: number,
  availTableauH: number,
): number[] {
  const count = column.length;
  if (count === 0) return [];
  if (count === 1) return [0];

  let nDown = 0;
  let nUp = 0;
  for (const entry of column) {
    if (entry.faceUp) {
      nUp += 1;
    } else {
      nDown += 1;
    }
  }

  const idealDown = Math.max(8, Math.min(16, Math.round(cardH * 0.095)));
  const idealUp = Math.max(24, Math.min(38, Math.round(cardH * 0.24)));

  // Number of vertical steps before the final card:
  // Every face-down card contributes a downStep (since top card is face-up when nUp > 0;
  // if all cards were face-down, last card needs no step after it).
  const downSteps = nUp > 0 ? nDown : Math.max(0, nDown - 1);
  const upSteps = Math.max(0, nUp - 1);

  let downStep = idealDown;
  let upStep = idealUp;

  const idealTotal = downSteps * idealDown + upSteps * idealUp + cardH;
  if (idealTotal > availTableauH) {
    const budgetForSteps = Math.max(0, availTableauH - cardH);

    // 1. Compress face-down cards first down to MIN_DOWN_STEP
    if (downSteps > 0) {
      const neededUp = upSteps * idealUp;
      const availableForDown = budgetForSteps - neededUp;
      downStep = Math.max(MIN_DOWN_STEP, Math.min(idealDown, Math.floor(availableForDown / downSteps)));
    }

    // 2. If still exceeding, compress face-up cards evenly
    const remainingAfterDown = budgetForSteps - downSteps * downStep;
    if (upSteps > 0 && upSteps * upStep > remainingAfterDown) {
      upStep = Math.max(18, Math.floor(remainingAfterDown / upSteps));
    }

    // 3. Last resort if extreme tiny viewport still overflows: tighten downStep further
    const totalAfterUp = downSteps * downStep + upSteps * upStep + cardH;
    if (totalAfterUp > availTableauH && downSteps > 0) {
      const availForDown = Math.max(0, budgetForSteps - upSteps * upStep);
      downStep = Math.max(4, Math.floor(availForDown / downSteps));
    }
  }

  const tops: number[] = [];
  let y = 0;
  for (let i = 0; i < count; i += 1) {
    tops.push(y);
    if (i < count - 1) {
      y += column[i]!.faceUp ? upStep : downStep;
    }
  }
  return tops;
}
