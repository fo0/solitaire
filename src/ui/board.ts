import {
  canAutoComplete,
  canDrawStock,
  canMoveToFoundation,
  canMoveToTableau,
  canRecycleStock,
} from '../game/rules';
import {
  cardToAssetName,
  getSuit,
  isRedSuit,
  suitToSymbol,
  type GameState,
  type HintMove,
  type Suit,
} from '../game/types';
import type { I18nController } from '../i18n';
import { computeBoardLayout, computeColumnCardTops, type BoardLayoutMetrics } from './layout';

export type SelectionSource =
  | { kind: 'waste' }
  | { kind: 'tableau'; col: number; cardIndex: number };

export interface BoardCallbacks {
  i18n: I18nController;
  isReducedMotion(): boolean;
  onStockClick(): void;
  onWasteToFoundation(): void;
  onWasteToTableau(toCol: number): void;
  onTableauToFoundation(fromCol: number): void;
  onTableauToTableau(fromCol: number, cardIndex: number, toCol: number): void;
  onAutoComplete(): void;
  onInvalidDrop(): void;
  onSelectionChange?(selectedCard: number | null): void;
}

export interface BoardView {
  readonly viewport: HTMLElement;
  render(state: GameState, hint: HintMove | null, autoCompleting: boolean): void;
  clearSelection(): void;
  hasSelection(): boolean;
  recalculateLayout(): void;
}

interface DropZone {
  kind: 'foundation' | 'tableau';
  index: number;
  rect: DOMRect;
  element: HTMLElement;
}

const DRAG_THRESHOLD_PX = 6;
const DOUBLE_CLICK_MS = 380;

function cardImgUrl(assetName: string): string {
  return `${import.meta.env.BASE_URL}cards/${assetName}.webp`;
}

function overlapArea(
  a: { left: number; top: number; right: number; bottom: number },
  b: DOMRect,
): number {
  const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return x * y;
}

export function createBoardView(callbacks: BoardCallbacks): BoardView {
  const { i18n } = callbacks;

  const viewport = document.createElement('main');
  viewport.className = 'board-viewport';
  viewport.setAttribute('aria-label', i18n.t('boardAriaLabel'));

  const boardEl = document.createElement('div');
  boardEl.className = 'board';
  viewport.appendChild(boardEl);

  const topRow = document.createElement('div');
  topRow.className = 'top-row';

  const stockEl = document.createElement('div');
  stockEl.className = 'pile-slot stock-pile';
  stockEl.dataset.testid = 'stock-pile';
  stockEl.setAttribute('role', 'button');
  stockEl.tabIndex = 0;

  const wasteEl = document.createElement('div');
  wasteEl.className = 'waste-pile';
  wasteEl.dataset.testid = 'waste-pile';

  const spacerEl = document.createElement('div');
  spacerEl.className = 'top-spacer';

  const autoCompleteZone = document.createElement('div');
  autoCompleteZone.className = 'auto-complete-zone';
  autoCompleteZone.hidden = true;
  const autoCompleteBtn = document.createElement('button');
  autoCompleteBtn.type = 'button';
  autoCompleteBtn.className = 'btn btn-primary btn-auto-complete';
  autoCompleteBtn.dataset.testid = 'btn-auto-complete';
  autoCompleteBtn.textContent = i18n.t('btnAutoComplete');
  autoCompleteBtn.addEventListener('click', () => callbacks.onAutoComplete());
  autoCompleteZone.appendChild(autoCompleteBtn);

  const foundationEls: HTMLElement[] = [];
  for (let s = 0; s < 4; s += 1) {
    const fEl = document.createElement('div');
    fEl.className = 'pile-slot foundation-pile';
    fEl.dataset.testid = `foundation-${s}`;
    fEl.dataset.suit = String(s);
    fEl.setAttribute('role', 'button');
    fEl.tabIndex = 0;
    foundationEls.push(fEl);
  }

  topRow.append(stockEl, wasteEl, spacerEl, ...foundationEls, autoCompleteZone);

  const tableauRow = document.createElement('div');
  tableauRow.className = 'tableau-row';
  const tableauColEls: HTMLElement[] = [];
  for (let c = 0; c < 7; c += 1) {
    const colEl = document.createElement('div');
    colEl.className = 'tableau-col';
    colEl.dataset.testid = `tableau-col-${c}`;
    colEl.dataset.col = String(c);
    tableauColEls.push(colEl);
    tableauRow.appendChild(colEl);
  }

  boardEl.append(topRow, tableauRow);

  let currentState: GameState | null = null;
  let currentHint: HintMove | null = null;
  let isAutoCompleting = false;
  let selection: SelectionSource | null = null;
  let layout: BoardLayoutMetrics = computeBoardLayout(1200, 580);
  let suppressClickUntil = 0;
  let lastClickInfo: { key: string; at: number } | null = null;

  // Click background clears selection
  viewport.addEventListener('click', (event) => {
    if (Date.now() < suppressClickUntil) return;
    if (
      event.target === viewport ||
      event.target === boardEl ||
      event.target === tableauRow ||
      event.target === topRow
    ) {
      if (selection) {
        selection = null;
        callbacks.onSelectionChange?.(null);
        renderNow();
      }
    }
  });

  // Stock click / keyboard
  const triggerStock = (): void => {
    if (isAutoCompleting || !currentState || currentState.status !== 'playing') return;
    selection = null;
    callbacks.onStockClick();
  };

  stockEl.addEventListener('click', () => {
    if (Date.now() < suppressClickUntil) return;
    triggerStock();
  });
  stockEl.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      triggerStock();
    }
  });

  // Foundation click / keyboard
  foundationEls.forEach((fEl, suitIndex) => {
    const activateFoundation = (): void => {
      if (isAutoCompleting || !currentState || currentState.status !== 'playing') return;
      if (!selection) return;
      if (selection.kind === 'waste') {
        const top = currentState.waste[currentState.waste.length - 1];
        if (
          top !== undefined &&
          getSuit(top) === suitIndex &&
          canMoveToFoundation(currentState.foundations, top)
        ) {
          selection = null;
          callbacks.onWasteToFoundation();
          return;
        }
      } else {
        const pile = currentState.tableau[selection.col]!;
        if (selection.cardIndex === pile.length - 1) {
          const top = pile[pile.length - 1];
          if (
            top &&
            top.faceUp &&
            getSuit(top.card) === suitIndex &&
            canMoveToFoundation(currentState.foundations, top.card)
          ) {
            const fromCol = selection.col;
            selection = null;
            callbacks.onTableauToFoundation(fromCol);
            return;
          }
        }
      }
      callbacks.onInvalidDrop();
    };

    fEl.addEventListener('click', () => {
      if (Date.now() < suppressClickUntil) return;
      activateFoundation();
    });
    fEl.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        activateFoundation();
      }
    });
  });

  function getSourceCards(state: GameState, source: SelectionSource): number[] {
    if (source.kind === 'waste') {
      const top = state.waste[state.waste.length - 1];
      return top === undefined ? [] : [top];
    }
    return state.tableau[source.col]!.slice(source.cardIndex).map((c) => c.card);
  }

  function getValidTargets(
    state: GameState,
    source: SelectionSource,
  ): {
    foundationSuit: Suit | null;
    tableauCols: number[];
  } {
    const cards = getSourceCards(state, source);
    if (cards.length === 0) {
      return { foundationSuit: null, tableauCols: [] };
    }
    const leadCard = cards[0]!;
    let foundationSuit: Suit | null = null;
    if (cards.length === 1 && canMoveToFoundation(state.foundations, leadCard)) {
      foundationSuit = getSuit(leadCard);
    }

    const tableauCols: number[] = [];
    for (let col = 0; col < 7; col += 1) {
      if (source.kind === 'tableau' && source.col === col) continue;
      if (canMoveToTableau(state.tableau[col]!, leadCard)) {
        tableauCols.push(col);
      }
    }

    return { foundationSuit, tableauCols };
  }

  function sourceKey(source: SelectionSource): string {
    return source.kind === 'waste' ? 'waste' : `t:${source.col}:${source.cardIndex}`;
  }

  function tryMoveSelectionToTableau(toCol: number): boolean {
    if (!currentState || !selection) return false;
    const valid = getValidTargets(currentState, selection);
    if (!valid.tableauCols.includes(toCol)) return false;

    const currentSel = selection;
    selection = null;
    if (currentSel.kind === 'waste') {
      callbacks.onWasteToTableau(toCol);
    } else {
      callbacks.onTableauToTableau(currentSel.col, currentSel.cardIndex, toCol);
    }
    return true;
  }

  function tryAutoFoundation(source: SelectionSource): boolean {
    if (!currentState) return false;
    if (source.kind === 'waste') {
      const top = currentState.waste[currentState.waste.length - 1];
      if (top !== undefined && canMoveToFoundation(currentState.foundations, top)) {
        selection = null;
        callbacks.onWasteToFoundation();
        return true;
      }
      return false;
    }
    const pile = currentState.tableau[source.col]!;
    if (source.cardIndex === pile.length - 1) {
      const top = pile[pile.length - 1];
      if (top && top.faceUp && canMoveToFoundation(currentState.foundations, top.card)) {
        selection = null;
        callbacks.onTableauToFoundation(source.col);
        return true;
      }
    }
    return false;
  }

  function handlePlayableCardActivate(source: SelectionSource): void {
    if (isAutoCompleting || !currentState || currentState.status !== 'playing') return;

    const now = Date.now();
    const leadCard = getSourceCards(currentState, source)[0];
    const key = `${sourceKey(source)}:${leadCard ?? 'none'}`;
    const isRapidRepeat =
      lastClickInfo !== null &&
      lastClickInfo.key === key &&
      now - lastClickInfo.at < DOUBLE_CLICK_MS;
    lastClickInfo = { key, at: now };

    // If rapid second click on same top card -> send to foundation if valid
    if (isRapidRepeat) {
      if (tryAutoFoundation(source)) {
        lastClickInfo = null;
        return;
      }
    }

    // If another card is currently selected and this card's column is a valid target -> move!
    if (selection && source.kind === 'tableau') {
      if (selection.kind === 'waste' || selection.col !== source.col) {
        if (tryMoveSelectionToTableau(source.col)) {
          lastClickInfo = null;
          return;
        }
      }
    }

    // Toggle off if clicking the exact same selected card (slow second click)
    if (selection && sourceKey(selection) === sourceKey(source)) {
      selection = null;
      callbacks.onSelectionChange?.(null);
      renderNow();
      return;
    }

    selection = source;
    callbacks.onSelectionChange?.(leadCard ?? null);
    renderNow();
  }

  function collectDropZones(state: GameState, source: SelectionSource): DropZone[] {
    const valid = getValidTargets(state, source);
    const zones: DropZone[] = [];

    if (valid.foundationSuit !== null) {
      const fEl = foundationEls[valid.foundationSuit]!;
      zones.push({
        kind: 'foundation',
        index: valid.foundationSuit,
        rect: fEl.getBoundingClientRect(),
        element: fEl,
      });
    }

    const boardRect = boardEl.getBoundingClientRect();
    for (const col of valid.tableauCols) {
      const colEl = tableauColEls[col]!;
      const colRect = colEl.getBoundingClientRect();
      const targetEl =
        colEl.querySelector<HTMLElement>('.card:last-of-type') ??
        colEl.querySelector<HTMLElement>('.tableau-empty-slot') ??
        colEl;
      // Generous column drop zone spanning full column height
      const dropRect = new DOMRect(
        colRect.left,
        colRect.top,
        colRect.width,
        Math.max(colRect.height, boardRect.bottom - colRect.top),
      );
      zones.push({
        kind: 'tableau',
        index: col,
        rect: dropRect,
        element: targetEl,
      });
    }

    return zones;
  }

  function attachCardDrag(cardEl: HTMLElement, source: SelectionSource): void {
    cardEl.addEventListener('pointerdown', (downEvent) => {
      if (isAutoCompleting || !currentState || currentState.status !== 'playing') return;
      if (downEvent.pointerType === 'mouse' && downEvent.button !== 0) return;

      const startX = downEvent.clientX;
      const startY = downEvent.clientY;
      const pointerId = downEvent.pointerId;
      const stateSnapshot = currentState;

      let isDragging = false;
      let dragLayer: HTMLElement | null = null;
      let originX = 0;
      let originY = 0;
      let offsetX = 0;
      let offsetY = 0;
      let hiddenOriginals: HTMLElement[] = [];
      let dropZones: DropZone[] = [];
      let hoveredZone: DropZone | null = null;
      let lastX = 0;
      let lastY = 0;

      const startDrag = (): void => {
        isDragging = true;
        const firstRect = cardEl.getBoundingClientRect();
        originX = firstRect.left;
        originY = firstRect.top;
        offsetX = startX - firstRect.left;
        offsetY = startY - firstRect.top;

        // Collect all cards in the dragged stack
        const stackEls: HTMLElement[] = [];
        if (source.kind === 'waste') {
          stackEls.push(cardEl);
        } else {
          const colEl = tableauColEls[source.col]!;
          const allCards = Array.from(colEl.querySelectorAll<HTMLElement>('.card'));
          for (const el of allCards) {
            const idx = Number(el.dataset.cardIndex);
            if (idx >= source.cardIndex) {
              stackEls.push(el);
            }
          }
        }

        dragLayer = document.createElement('div');
        dragLayer.className = 'drag-layer';
        dragLayer.style.setProperty('--card-w', `${layout.cardW}px`);
        dragLayer.style.setProperty('--card-h', `${layout.cardH}px`);

        for (const origEl of stackEls) {
          const rect = origEl.getBoundingClientRect();
          const clone = origEl.cloneNode(true) as HTMLElement;
          clone.classList.remove(
            'selected',
            'selected-head',
            'hint-source',
            'hint-target',
            'valid-target',
          );
          clone.style.position = 'absolute';
          clone.style.left = `${rect.left - firstRect.left}px`;
          clone.style.top = `${rect.top - firstRect.top}px`;
          clone.style.width = `${layout.cardW}px`;
          clone.style.height = `${layout.cardH}px`;
          dragLayer.appendChild(clone);
          origEl.classList.add('drag-source-hidden');
          hiddenOriginals.push(origEl);
        }

        document.body.appendChild(dragLayer);

        dropZones = collectDropZones(stateSnapshot, source);
        for (const zone of dropZones) {
          zone.element.classList.add('valid-target');
        }
      };

      const findBestZone = (
        x: number,
        y: number,
        pointerX: number,
        pointerY: number,
      ): DropZone | null => {
        const dragRect = {
          left: x,
          top: y,
          right: x + layout.cardW,
          bottom: y + layout.cardH,
        };
        let best: DropZone | null = null;
        let bestArea = 0;

        for (const zone of dropZones) {
          const area = overlapArea(dragRect, zone.rect);
          if (area > bestArea) {
            bestArea = area;
            best = zone;
          }
        }

        if (best) return best;

        // Fallback: pointer directly inside a zone
        for (const zone of dropZones) {
          if (
            pointerX >= zone.rect.left &&
            pointerX <= zone.rect.right &&
            pointerY >= zone.rect.top &&
            pointerY <= zone.rect.bottom
          ) {
            return zone;
          }
        }

        return null;
      };

      const onPointerMove = (moveEvent: PointerEvent): void => {
        if (moveEvent.pointerId !== pointerId) return;
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;

        if (!isDragging) {
          if (Math.hypot(dx, dy) <= DRAG_THRESHOLD_PX) return;
          startDrag();
        }

        lastX = moveEvent.clientX - offsetX;
        lastY = moveEvent.clientY - offsetY;
        if (dragLayer) {
          dragLayer.style.transform = `translate3d(${lastX}px, ${lastY}px, 0)`;
        }

        const nextHovered = findBestZone(lastX, lastY, moveEvent.clientX, moveEvent.clientY);
        if (nextHovered !== hoveredZone) {
          hoveredZone?.element.classList.remove('drag-hover');
          nextHovered?.element.classList.add('drag-hover');
          hoveredZone = nextHovered;
        }
      };

      const cleanupListeners = (): void => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
      };

      const clearZoneHighlights = (): void => {
        for (const zone of dropZones) {
          zone.element.classList.remove('valid-target', 'drag-hover');
        }
      };

      const glideBackAndCleanup = (): void => {
        const layerToRemove = dragLayer;
        const originals = hiddenOriginals;
        clearZoneHighlights();

        if (!layerToRemove) {
          originals.forEach((el) => el.classList.remove('drag-source-hidden'));
          return;
        }

        if (callbacks.isReducedMotion()) {
          layerToRemove.remove();
          originals.forEach((el) => el.classList.remove('drag-source-hidden'));
          return;
        }

        layerToRemove.classList.add('returning');
        // Force layout flush so CSS transition runs smoothly
        void layerToRemove.offsetWidth;
        layerToRemove.style.transform = `translate3d(${originX}px, ${originY}px, 0)`;

        window.setTimeout(() => {
          layerToRemove.remove();
          originals.forEach((el) => el.classList.remove('drag-source-hidden'));
        }, 200);
      };

      const onPointerUp = (upEvent: PointerEvent): void => {
        if (upEvent.pointerId !== pointerId) return;
        cleanupListeners();
        if (!isDragging) return;

        suppressClickUntil = Date.now() + 250;
        const finalX = upEvent.clientX - offsetX;
        const finalY = upEvent.clientY - offsetY;
        const target = findBestZone(finalX, finalY, upEvent.clientX, upEvent.clientY);

        if (target) {
          dragLayer?.remove();
          clearZoneHighlights();
          selection = null;
          if (target.kind === 'foundation') {
            if (source.kind === 'waste') {
              callbacks.onWasteToFoundation();
            } else {
              callbacks.onTableauToFoundation(source.col);
            }
          } else {
            if (source.kind === 'waste') {
              callbacks.onWasteToTableau(target.index);
            } else {
              callbacks.onTableauToTableau(source.col, source.cardIndex, target.index);
            }
          }
        } else {
          callbacks.onInvalidDrop();
          glideBackAndCleanup();
        }
      };

      const onPointerCancel = (cancelEvent: PointerEvent): void => {
        if (cancelEvent.pointerId !== pointerId) return;
        cleanupListeners();
        if (!isDragging) return;
        suppressClickUntil = Date.now() + 250;
        glideBackAndCleanup();
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
    });
  }

  function applyLayoutVars(): void {
    const rect = viewport.getBoundingClientRect();
    const styles = window.getComputedStyle(viewport);
    const padX = Number.parseFloat(styles.paddingLeft) + Number.parseFloat(styles.paddingRight);
    const padY = Number.parseFloat(styles.paddingTop) + Number.parseFloat(styles.paddingBottom);
    const availW = Math.max(320, rect.width - padX);
    const availH = Math.max(360, rect.height - padY);
    layout = computeBoardLayout(availW, availH);

    boardEl.style.setProperty('--card-w', `${layout.cardW}px`);
    boardEl.style.setProperty('--card-h', `${layout.cardH}px`);
    boardEl.style.setProperty('--col-gap', `${layout.colGap}px`);
    boardEl.style.setProperty('--row-gap', `${layout.rowGap}px`);
    boardEl.style.setProperty('--board-w', `${layout.boardInnerW}px`);
  }

  function createHintBadge(text: string): HTMLElement {
    const badge = document.createElement('span');
    badge.className = 'hint-badge';
    badge.textContent = text;
    return badge;
  }

  function captureBoardFocus(): string | null {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !boardEl.contains(active)) return null;
    if (active.dataset.testid) {
      return `[data-testid="${active.dataset.testid}"]`;
    }
    if (active.dataset.card) {
      return `.card[data-card="${active.dataset.card}"][tabindex="0"]`;
    }
    return null;
  }

  function renderNow(): void {
    if (!currentState) return;
    const state = currentState;
    const focusRestoreSelector = captureBoardFocus();

    viewport.setAttribute('aria-label', i18n.t('boardAriaLabel'));
    autoCompleteBtn.textContent = i18n.t('btnAutoComplete');

    // Validate selection still exists
    if (selection) {
      if (selection.kind === 'waste' && state.waste.length === 0) {
        selection = null;
      } else if (
        selection.kind === 'tableau' &&
        (selection.cardIndex >= state.tableau[selection.col]!.length ||
          !state.tableau[selection.col]![selection.cardIndex]!.faceUp)
      ) {
        selection = null;
      }
    }

    const validTargets =
      selection && state.status === 'playing' && !isAutoCompleting
        ? getValidTargets(state, selection)
        : { foundationSuit: null as Suit | null, tableauCols: [] as number[] };

    // 1. Auto-complete button
    const showAuto = !isAutoCompleting && canAutoComplete(state);
    autoCompleteZone.hidden = !showAuto;

    // 2. Stock pile
    stockEl.innerHTML = '';
    stockEl.classList.remove('hint-source');
    if (state.stock.length > 0) {
      const cardDiv = document.createElement('div');
      cardDiv.className = 'card face-down playable';
      const img = document.createElement('img');
      img.src = cardImgUrl('blueBack');
      img.alt = '';
      cardDiv.appendChild(img);
      stockEl.appendChild(cardDiv);

      const badge = document.createElement('span');
      badge.className = 'stock-count-badge';
      badge.textContent = String(state.stock.length);
      stockEl.appendChild(badge);
      stockEl.setAttribute('aria-label', i18n.stockCards(state.stock.length));
    } else if (canRecycleStock(state)) {
      const icon = document.createElement('span');
      icon.className = 'stock-empty-icon';
      icon.textContent = '↻';
      stockEl.appendChild(icon);
      stockEl.setAttribute('aria-label', i18n.t('stockRecycle'));
    } else {
      const icon = document.createElement('span');
      icon.className = 'stock-empty-icon exhausted';
      icon.textContent = canDrawStock(state) ? '↻' : '✕';
      stockEl.appendChild(icon);
      stockEl.setAttribute('aria-label', i18n.t('stockEmpty'));
    }

    if (currentHint?.kind === 'stock') {
      stockEl.classList.add('hint-source');
      stockEl.appendChild(createHintBadge(i18n.t('hintBadgeStock')));
    }

    // 3. Waste pile (fanned 3 cards for draw === 3, single top card for draw === 1)
    wasteEl.innerHTML = '';
    if (state.waste.length > 0) {
      const visibleCount = state.draw === 3 ? Math.min(3, state.waste.length) : 1;
      const startIndex = state.waste.length - visibleCount;

      for (let i = startIndex; i < state.waste.length; i += 1) {
        const card = state.waste[i]!;
        const isTop = i === state.waste.length - 1;
        const fanPos = i - startIndex;

        const cardEl = document.createElement('div');
        cardEl.className = isTop ? 'card playable' : 'card';
        cardEl.style.left = `${fanPos * layout.wasteFanOffset}px`;
        cardEl.style.zIndex = String(fanPos + 1);
        cardEl.dataset.card = String(card);

        const img = document.createElement('img');
        img.src = cardImgUrl(cardToAssetName(card));
        img.alt = '';
        cardEl.appendChild(img);

        if (isTop) {
          const isSelected = selection?.kind === 'waste';
          cardEl.dataset.testid = 'waste-top-card';
          cardEl.setAttribute('role', 'button');
          cardEl.tabIndex = 0;
          cardEl.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
          const baseLabel = i18n.t('wasteCardAria', { card: i18n.cardName(card) });
          cardEl.setAttribute(
            'aria-label',
            isSelected ? `${baseLabel}${i18n.t('tableauCardSelectedSuffix')}` : baseLabel,
          );

          if (isSelected) {
            cardEl.classList.add('selected', 'selected-head');
          }

          if (
            currentHint?.kind === 'waste-to-foundation' ||
            currentHint?.kind === 'waste-to-tableau'
          ) {
            cardEl.classList.add('hint-source');
            cardEl.appendChild(createHintBadge(i18n.t('hintBadgeSource')));
          }

          const src: SelectionSource = { kind: 'waste' };
          attachCardDrag(cardEl, src);
          cardEl.addEventListener('click', (event) => {
            event.stopPropagation();
            if (Date.now() < suppressClickUntil) return;
            handlePlayableCardActivate(src);
          });
          cardEl.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              handlePlayableCardActivate(src);
            }
          });
        }

        wasteEl.appendChild(cardEl);
      }
    }

    // 4. Foundations
    foundationEls.forEach((fEl, suitIdx) => {
      const suit = suitIdx as Suit;
      const pile = state.foundations[suit]!;
      fEl.innerHTML = '';
      fEl.classList.remove('valid-target', 'hint-target');

      if (pile.length === 0) {
        const sym = document.createElement('span');
        sym.className = isRedSuit(suit) ? 'foundation-suit-symbol red' : 'foundation-suit-symbol';
        sym.textContent = suitToSymbol(suit);
        fEl.appendChild(sym);
        fEl.setAttribute('aria-label', i18n.t('foundationEmptyAria', { suit: i18n.suitName(suit) }));
      } else {
        const topCard = pile[pile.length - 1]!;
        const cardEl = document.createElement('div');
        cardEl.className = 'card';
        cardEl.dataset.card = String(topCard);
        const img = document.createElement('img');
        img.src = cardImgUrl(cardToAssetName(topCard));
        img.alt = '';
        cardEl.appendChild(img);
        fEl.appendChild(cardEl);
        fEl.setAttribute(
          'aria-label',
          i18n.t('foundationCardAria', {
            suit: i18n.suitName(suit),
            card: i18n.cardName(topCard),
          }),
        );
      }

      if (validTargets.foundationSuit === suit) {
        fEl.classList.add('valid-target');
      }

      if (
        (currentHint?.kind === 'tableau-to-foundation' ||
          currentHint?.kind === 'waste-to-foundation') &&
        currentHint.suit === suit
      ) {
        fEl.classList.add('hint-target');
        fEl.appendChild(createHintBadge(i18n.t('hintBadgeTarget')));
      }
    });

    // 5. Tableau columns
    tableauColEls.forEach((colEl, colIdx) => {
      const column = state.tableau[colIdx]!;
      colEl.innerHTML = '';

      const isColValidTarget = validTargets.tableauCols.includes(colIdx);
      const isColHintTarget =
        (currentHint?.kind === 'tableau-to-tableau' || currentHint?.kind === 'waste-to-tableau') &&
        currentHint.toCol === colIdx;

      if (column.length === 0) {
        const emptySlot = document.createElement('div');
        emptySlot.className = 'tableau-empty-slot';
        emptySlot.dataset.testid = `tableau-empty-${colIdx}`;
        emptySlot.setAttribute('role', 'button');
        emptySlot.tabIndex = 0;
        emptySlot.setAttribute('aria-label', i18n.t('tableauEmptyAria', { col: colIdx + 1 }));
        emptySlot.textContent = i18n.t('emptyKingSymbol');

        if (isColValidTarget) {
          emptySlot.classList.add('valid-target');
        }
        if (isColHintTarget) {
          emptySlot.classList.add('hint-target');
          emptySlot.appendChild(createHintBadge(i18n.t('hintBadgeTarget')));
        }

        const activateEmpty = (): void => {
          if (isAutoCompleting || !currentState || currentState.status !== 'playing') return;
          if (!selection) return;
          if (!tryMoveSelectionToTableau(colIdx)) {
            callbacks.onInvalidDrop();
          }
        };

        emptySlot.addEventListener('click', (event) => {
          event.stopPropagation();
          if (Date.now() < suppressClickUntil) return;
          activateEmpty();
        });
        emptySlot.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            activateEmpty();
          }
        });

        colEl.appendChild(emptySlot);
        return;
      }

      const tops = computeColumnCardTops(column, layout.cardH, layout.availTableauH);

      column.forEach((entry, cardIdx) => {
        const isLast = cardIdx === column.length - 1;
        const cardEl = document.createElement('div');
        cardEl.className = entry.faceUp ? 'card playable' : 'card face-down';
        cardEl.style.top = `${tops[cardIdx]!}px`;
        cardEl.style.zIndex = String(cardIdx + 1);
        cardEl.dataset.col = String(colIdx);
        cardEl.dataset.cardIndex = String(cardIdx);
        cardEl.dataset.card = String(entry.card);
        cardEl.dataset.faceUp = entry.faceUp ? 'true' : 'false';

        const img = document.createElement('img');
        img.src = entry.faceUp ? cardImgUrl(cardToAssetName(entry.card)) : cardImgUrl('blueBack');
        img.alt = '';
        cardEl.appendChild(img);

        if (entry.faceUp) {
          const isSelected =
            selection?.kind === 'tableau' &&
            selection.col === colIdx &&
            cardIdx >= selection.cardIndex;
          const isSelectedHead =
            selection?.kind === 'tableau' &&
            selection.col === colIdx &&
            cardIdx === selection.cardIndex;

          cardEl.setAttribute('role', 'button');
          cardEl.tabIndex = 0;
          cardEl.setAttribute('aria-pressed', isSelectedHead ? 'true' : 'false');
          const baseLabel = i18n.t('tableauCardAria', {
            card: i18n.cardName(entry.card),
            col: colIdx + 1,
          });
          cardEl.setAttribute(
            'aria-label',
            isSelectedHead ? `${baseLabel}${i18n.t('tableauCardSelectedSuffix')}` : baseLabel,
          );

          if (isSelected) {
            cardEl.classList.add('selected');
            if (isSelectedHead) {
              cardEl.classList.add('selected-head');
            }
          }

          if (isLast && isColValidTarget) {
            cardEl.classList.add('valid-target');
          }

          if (
            (currentHint?.kind === 'tableau-to-foundation' &&
              currentHint.fromCol === colIdx &&
              isLast) ||
            (currentHint?.kind === 'tableau-to-tableau' &&
              currentHint.fromCol === colIdx &&
              currentHint.cardIndex === cardIdx)
          ) {
            cardEl.classList.add('hint-source');
            cardEl.appendChild(createHintBadge(i18n.t('hintBadgeSource')));
          }

          if (isLast && isColHintTarget) {
            cardEl.classList.add('hint-target');
            cardEl.appendChild(createHintBadge(i18n.t('hintBadgeTarget')));
          }

          const src: SelectionSource = { kind: 'tableau', col: colIdx, cardIndex: cardIdx };
          attachCardDrag(cardEl, src);
          cardEl.addEventListener('click', (event) => {
            event.stopPropagation();
            if (Date.now() < suppressClickUntil) return;
            handlePlayableCardActivate(src);
          });
          cardEl.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              handlePlayableCardActivate(src);
            }
          });
        } else {
          cardEl.setAttribute('aria-hidden', 'true');
        }

        colEl.appendChild(cardEl);
      });
    });

    if (focusRestoreSelector) {
      boardEl.querySelector<HTMLElement>(focusRestoreSelector)?.focus();
    }
  }

  const resizeObserver = new ResizeObserver(() => {
    applyLayoutVars();
    renderNow();
  });
  resizeObserver.observe(viewport);
  window.addEventListener('resize', () => {
    applyLayoutVars();
    renderNow();
  });

  return {
    viewport,

    render(state, hint, autoCompleting) {
      currentState = state;
      currentHint = hint;
      isAutoCompleting = autoCompleting;
      applyLayoutVars();
      renderNow();
    },

    clearSelection() {
      if (selection) {
        selection = null;
        renderNow();
      }
    },

    hasSelection() {
      return selection !== null;
    },

    recalculateLayout() {
      applyLayoutVars();
      renderNow();
    },
  };
}
