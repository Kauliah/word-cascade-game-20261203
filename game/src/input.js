// Mouse + keyboard input for the tray. Mouse: click or drag across neighbouring
// tiles to chain them; pointer-up ends the drag but keeps the chain until the
// player spells or clears it. Keyboard: arrow keys move a cursor, Space picks
// the tile under it, Enter spells, Backspace drops the last letter.
// One-shot actions (start, pause, mute, help) are queued as flags and taken
// once by the game loop, so a press between frames is never lost or doubled.
import { COLS, ROWS, inBounds, isNeighbour } from './board.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_HELP = 8;
export const ACTION_CLEAR = 16;

const CONFIRM_KEYS = new Set(['Space', 'Enter']);
const PAUSE_KEYS = new Set(['KeyP', 'Escape']);
const MUTE_KEYS = new Set(['KeyM']);
const HELP_KEYS = new Set(['KeyH']);
const CLEAR_KEYS = new Set(['Backspace', 'Delete']);

/**
 * Wire up input on the board element. `hooks` is what the game does with it:
 * pick(row, col) — toggle/add a tile to the chain; spell() — submit the word;
 * clearChain() — drop the whole chain; chainLength() — tiles in the chain;
 * moveCursor(dr, dc) and cursor() — the keyboard cursor; dragEnd() — the
 * mouse drag finished.
 */
export function createInput(boardEl, hooks) {
  let actions = 0;
  let dragging = false;
  let lastDragCell = null;

  function cellFromEvent(event) {
    const tile = event.target.closest('[data-row]');
    if (!tile) return null;
    return { row: Number(tile.dataset.row), col: Number(tile.dataset.col) };
  }

  function startDrag(event) {
    const cell = cellFromEvent(event);
    if (!cell) return;
    dragging = true;
    lastDragCell = cell;
    hooks.pick(cell.row, cell.col, true);
    event.preventDefault();
  }

  function dragTo(event) {
    if (!dragging) return;
    const cell = cellFromEvent(event);
    if (!cell || (lastDragCell && cell.row === lastDragCell.row && cell.col === lastDragCell.col)) return;
    lastDragCell = cell;
    hooks.pick(cell.row, cell.col, false);
  }

  function endDrag() {
    if (!dragging) return;
    dragging = false;
    lastDragCell = null;
    hooks.dragEnd();
  }

  boardEl.addEventListener('pointerdown', startDrag);
  boardEl.addEventListener('pointerover', dragTo);
  window.addEventListener('pointerup', endDrag);
  boardEl.addEventListener('pointerleave', endDrag);

  window.addEventListener('keydown', (event) => {
    const cursor = hooks.cursor();
    if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
      hooks.moveCursor(0, -1);
      event.preventDefault();
    } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
      hooks.moveCursor(0, 1);
      event.preventDefault();
    } else if (event.code === 'ArrowUp' || event.code === 'KeyW') {
      hooks.moveCursor(-1, 0);
      event.preventDefault();
    } else if (event.code === 'ArrowDown' || event.code === 'KeyS') {
      hooks.moveCursor(1, 0);
      event.preventDefault();
    } else if (CONFIRM_KEYS.has(event.code)) {
      if (event.target && event.target.tagName === 'BUTTON' && event.code === 'Space') return;
      if (!event.repeat) {
        if (event.code === 'Enter' && hooks.chainLength() > 0) hooks.spell();
        else if (cursor.active && event.code === 'Space') hooks.pick(cursor.row, cursor.col, false);
        else actions |= ACTION_CONFIRM;
      }
      event.preventDefault();
    } else if (PAUSE_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
      event.preventDefault();
    } else if (MUTE_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (HELP_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_HELP;
    } else if (CLEAR_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CLEAR;
      event.preventDefault();
    }
  });
  window.addEventListener('blur', () => {
    dragging = false;
    lastDragCell = null;
  });

  return {
    /** The queued one-shot actions since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** Is the mouse mid-drag right now? */
    isDragging() {
      return dragging;
    },
  };
}

/** A chain as a lookup set, for the renderer to highlight picked tiles. */
export function chainSet(chain) {
  return new Set(chain.map(({ row, col }) => `${row},${col}`));
}

/** Is `cell` a legal next pick after `chain` (neighbour of the last, not reused)? */
export function canPick(chain, cell) {
  if (!inBounds(cell.row, cell.col)) return false;
  if (chain.some((c) => c.row === cell.row && c.col === cell.col)) return false;
  if (chain.length === 0) return true;
  return isNeighbour(chain[chain.length - 1], cell);
}
