// DOM rendering: the tray, the scoreboard, the word box, the found list and the
// feedback line. Tiles are absolutely positioned divs keyed by tile id, so the
// cascade (tiles falling after a word clears) animates with a CSS transition
// instead of a re-render. Overlays are plain show/hide.
import { COLS, ROWS } from './board.js';
import { tileValue } from './scoring.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** Tile geometry: the board is 588 x 672, tiles 76 px with an 8 px gutter. */
const TILE = 76;
const GAP = 8;
const ORIGIN = 4;

function tileLeft(col) {
  return ORIGIN + col * (TILE + GAP);
}
function tileTop(row) {
  return ORIGIN + row * (TILE + GAP);
}

export function createRenderer(doc) {
  const $ = (id) => doc.getElementById(id);
  const boardEl = $('board');
  const scoreEl = $('score');
  const levelEl = $('level');
  const streakEl = $('streak');
  const bestWordEl = $('bestword');
  const currentWordEl = $('current-word');
  const feedbackEl = $('feedback');
  const foundListEl = $('found-list');
  const foundCountEl = $('found-count');
  const targetFillEl = $('target-fill');
  const targetTextEl = $('target-text');
  const spellBtn = $('btn-spell');
  const screens = {
    [SCREEN_TITLE]: $('screen-title'),
    [SCREEN_PAUSED]: $('screen-paused'),
    [SCREEN_OVER]: $('screen-over'),
  };
  const overScore = $('over-score');
  const overWords = $('over-words');
  const overLongest = $('over-longest');
  const overBest = $('over-best');
  const overAccuracy = $('over-accuracy');
  const overLevel = $('over-level');

  /** Tile divs by tile id, so a falling tile keeps its element. */
  const tileEls = new Map();

  function makeTileEl(tile, row, col) {
    const el = doc.createElement('div');
    el.className = 'tile' + (tile.golden ? ' golden' : '');
    el.dataset.row = String(row);
    el.dataset.col = String(col);
    el.dataset.tileId = String(tile.id);
    el.setAttribute('role', 'gridcell');
    const letter = doc.createElement('span');
    letter.textContent = tile.letter;
    el.appendChild(letter);
    const val = doc.createElement('span');
    val.className = 'val';
    val.textContent = String(tileValue(tile));
    el.appendChild(val);
    el.style.left = `${tileLeft(col)}px`;
    el.style.top = `${tileTop(row)}px`;
    tileEls.set(tile.id, el);
    boardEl.appendChild(el);
    return el;
  }

  /** Paint the whole tray from the grid, moving existing tiles and adding/removing. */
  function drawBoard(grid, selected, cursor, falling) {
    const seen = new Set();
    for (let row = 0; row < ROWS; row += 1) {
      for (let col = 0; col < COLS; col += 1) {
        const tile = grid[row][col];
        if (!tile) continue;
        seen.add(tile.id);
        let el = tileEls.get(tile.id);
        if (!el) el = makeTileEl(tile, row, col);
        el.dataset.row = String(row);
        el.dataset.col = String(col);
        el.style.left = `${tileLeft(col)}px`;
        el.style.top = `${tileTop(row)}px`;
        const isSelected = selected.has(`${row},${col}`);
        const isCursor = cursor.active && cursor.row === row && cursor.col === col;
        const isFalling = falling && falling.has(tile.id);
        el.classList.toggle('selected', isSelected);
        el.classList.toggle('cursor', isCursor);
        el.classList.toggle('falling', isFalling);
      }
    }
    for (const [id, el] of [...tileEls]) {
      if (!seen.has(id)) {
        el.remove();
        tileEls.delete(id);
      }
    }
  }

  function drawHud(state) {
    scoreEl.textContent = String(state.score);
    levelEl.textContent = String(state.level);
    streakEl.textContent = `×${state.streakMultiplier.toFixed(2).replace(/\.?0+$/, '')}`;
    bestWordEl.textContent = state.bestWord ? `${state.bestWord.word} +${state.bestWord.points}` : '—';
    targetFillEl.style.width = `${Math.min(100, (state.score / state.levelTarget) * 100)}%`;
    targetTextEl.textContent =
      state.level >= 12
        ? `Max level reached · ${state.score} pts`
        : `Level ${state.level + 1} in ${state.wordsToNextLevel} words · ${state.score} / ${state.levelTarget} pts`;
  }

  function drawWordBox(word, chainLength) {
    currentWordEl.innerHTML = '';
    if (word.length === 0) {
      const ph = doc.createElement('span');
      ph.className = 'placeholder';
      ph.textContent = 'pick letters…';
      currentWordEl.appendChild(ph);
    } else {
      const text = doc.createElement('span');
      text.textContent = word.toUpperCase();
      currentWordEl.appendChild(text);
    }
    spellBtn.disabled = chainLength < 3;
  }

  function drawFeedback(message, kind) {
    feedbackEl.className = kind ? kind : '';
    feedbackEl.innerHTML = '';
    const span = doc.createElement('span');
    span.innerHTML = message;
    feedbackEl.appendChild(span);
  }

  function drawFoundList(found) {
    foundListEl.innerHTML = '';
    foundCountEl.textContent = String(found.length);
    for (const entry of [...found].reverse()) {
      const li = doc.createElement('li');
      const word = doc.createElement('b');
      word.textContent = entry.word.toUpperCase();
      const pts = doc.createElement('span');
      pts.textContent = `+${entry.points}`;
      li.appendChild(word);
      li.appendChild(pts);
      foundListEl.appendChild(li);
    }
  }

  function showScreen(screen) {
    for (const [name, el] of Object.entries(screens)) {
      el.classList.toggle('hidden', name !== screen);
    }
  }

  function drawGameOver(stats) {
    overScore.textContent = String(stats.score);
    overWords.textContent = String(stats.wordsFound);
    overLongest.textContent = stats.longestWord ? stats.longestWord.toUpperCase() : '—';
    overBest.textContent = stats.bestWord ? `${stats.bestWord.word.toUpperCase()} +${stats.bestWord.points}` : '—';
    overAccuracy.textContent = stats.attempts > 0 ? `${Math.round((stats.valid / stats.attempts) * 100)}%` : '—';
    overLevel.textContent = String(stats.level);
  }

  function shakeBoard() {
    boardEl.classList.remove('shake');
    void boardEl.offsetWidth;
    boardEl.classList.add('shake');
  }

  return {
    boardEl,
    drawBoard,
    drawHud,
    drawWordBox,
    drawFeedback,
    drawFoundList,
    drawGameOver,
    showScreen,
    shakeBoard,
    spellBtn,
  };
}
