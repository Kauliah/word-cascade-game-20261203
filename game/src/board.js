// The tray: a 7-column by 8-row grid that letters rain into. A new letter drops
// into a random column and lands on the lowest empty cell; clearing a word lets
// the tiles above fall (gravity cascade). A column that is full when rain tries
// to enter it ends the game: a letter landing in the top row means its column
// is full and the tray has overflowed.
import { WORD_SET } from './words.js';

export const COLS = 7;
export const ROWS = 8;
/** Chance a rained letter is golden (worth triple). */
export const GOLDEN_CHANCE = 0.08;

/** Letter frequencies, weighted like real English, so the tray spells real words. */
const LETTER_BAG =
  'EEEEEEEEEEEEAAAAAAAAAIIIIIIIIIOOOOOOOONNNNNNRRRRRRTTTTTTLLLLSSSSUUUUDDDDGGGBBCCMMPPFFHHVVWWYYKJXQZ';

/** A small seeded generator (mulberry32): the same seed deals the same letters. */
export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let nextTileId = 1;

/** One tile: a letter, whether it is golden, and a stable id for the renderer. */
export function makeTile(letter, golden) {
  return { letter, golden: Boolean(golden), id: nextTileId++ };
}

/** An empty tray: rows of nulls, row 0 at the top. */
export function createBoard() {
  const grid = [];
  for (let r = 0; r < ROWS; r += 1) grid.push(new Array(COLS).fill(null));
  return grid;
}

/** Deal one letter from the bag with the seeded random source. */
export function dealLetter(random) {
  return LETTER_BAG[Math.floor(random() * LETTER_BAG.length)];
}

/**
 * Drop one letter into a random column. Returns the placed tile's {row, col, tile},
 * or null when every column is full (the tray has overflowed).
 */
export function rainLetter(grid, random) {
  const order = [...Array(COLS).keys()];
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (const col of order) {
    for (let row = ROWS - 1; row >= 0; row -= 1) {
      if (grid[row][col] === null) {
        const tile = makeTile(dealLetter(random), random() < GOLDEN_CHANCE);
        grid[row][col] = tile;
        return { row, col, tile };
      }
    }
  }
  return null;
}

/** Is (row, col) inside the tray? */
export function inBounds(row, col) {
  return row >= 0 && row < ROWS && col >= 0 && col < COLS;
}

/** Are two cells neighbours, in any of the 8 directions (diagonals count)? */
export function isNeighbour(a, b) {
  return Math.abs(a.row - b.row) <= 1 && Math.abs(a.col - b.col) <= 1 && !(a.row === b.row && a.col === b.col);
}

/** The word spelled by a chain of cells, in the order they were picked. */
export function chainWord(grid, chain) {
  return chain.map(({ row, col }) => grid[row][col]?.letter ?? '').join('').toLowerCase();
}

/** Is the chained word a real dictionary word (3+ letters)? */
export function chainIsWord(grid, chain) {
  if (chain.length < 3) return false;
  return WORD_SET.has(chainWord(grid, chain));
}

/**
 * Clear the chained tiles from the tray and let everything above fall. Returns the
 * tiles that were cleared (for scoring) and a list of moves {tile, fromRow, toRow}
 * so the renderer can show the cascade.
 */
export function clearChain(grid, chain) {
  const cleared = [];
  for (const { row, col } of chain) {
    const tile = grid[row][col];
    if (tile) cleared.push(tile);
    grid[row][col] = null;
  }
  const moves = applyGravity(grid);
  return { cleared, moves };
}

/** Let tiles fall into empty cells below them. Returns the moves made. */
export function applyGravity(grid) {
  const moves = [];
  for (let col = 0; col < COLS; col += 1) {
    let write = ROWS - 1;
    for (let row = ROWS - 1; row >= 0; row -= 1) {
      if (grid[row][col] !== null) {
        if (write !== row) {
          grid[write][col] = grid[row][col];
          grid[row][col] = null;
          moves.push({ tile: grid[write][col], fromRow: row, toRow: write, col });
        }
        write -= 1;
      }
    }
  }
  return moves;
}

/** How many tiles are on the tray right now. */
export function tileCount(grid) {
  let n = 0;
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) if (grid[row][col]) n += 1;
  }
  return n;
}

/**
 * Find a spellable word on the tray: depth-first search over neighbouring cells,
 * pruning by dictionary prefixes. Returns the longest word found (up to a small
 * search budget), as {word, chain}, or null. Used by the screenshot autopilot
 * and by the in-game hint (the playtest driver).
 */
export function findWordOnBoard(grid) {
  const prefixes = new Set();
  for (const word of WORD_SET) {
    for (let i = 1; i < word.length; i += 1) prefixes.add(word.slice(0, i));
  }
  const found = [];
  const used = new Set();
  let visited = 0;
  const BUDGET = 20000;
  function dfs(row, col, letters, chain) {
    if (found.length >= 12 || visited > BUDGET) return;
    visited += 1;
    const tile = grid[row][col];
    if (!tile) return;
    const next = letters + tile.letter.toLowerCase();
    if (next.length >= 3 && WORD_SET.has(next)) {
      found.push({ word: next, chain: [...chain, { row, col }] });
    }
    if (next.length >= 8 || !prefixes.has(next)) return;
    used.add(`${row},${col}`);
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const nr = row + dr;
        const nc = col + dc;
        if (inBounds(nr, nc) && !used.has(`${nr},${nc}`) && grid[nr][nc]) {
          dfs(nr, nc, next, [...chain, { row, col }]);
          if (found.length >= 12 || visited > BUDGET) {
            used.delete(`${row},${col}`);
            return;
          }
        }
      }
    }
    used.delete(`${row},${col}`);
  }
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      if (grid[row][col]) dfs(row, col, '', []);
      if (found.length >= 12 || visited > BUDGET) break;
    }
    if (found.length >= 12 || visited > BUDGET) break;
  }
  if (found.length === 0) return null;
  found.sort((a, b) => b.word.length - a.word.length);
  return found[0];
}
