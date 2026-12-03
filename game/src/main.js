// Boot and the one loop: the tray rains on a timer, the player chains words, and
// the renderer paints what is there. Screens: title, play, paused, game over.
// ?seed=N fixes the deal. ?shot=start|play|cascade|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import {
  chainIsWord,
  chainWord,
  clearChain,
  createBoard,
  createRandom,
  findWordOnBoard,
  rainLetter,
} from './board.js';
import { WORD_SET } from './words.js';
import {
  STREAK_WINDOW_MS,
  WORDS_PER_LEVEL,
  levelTarget,
  rainIntervalMs,
  scoreWord,
  streakMultiplier,
} from './scoring.js';
import {
  ACTION_CLEAR,
  ACTION_CONFIRM,
  ACTION_HELP,
  ACTION_MUTE,
  ACTION_PAUSE,
  canPick,
  chainSet,
  createInput,
} from './input.js';
import {
  SCREEN_OVER,
  SCREEN_PAUSED,
  SCREEN_PLAY,
  SCREEN_TITLE,
  createRenderer,
} from './render.js';
import {
  ensureAudio,
  playError,
  playGameOver,
  playGolden,
  playLevelUp,
  playPick,
  playScore,
  toggleMute,
} from './audio.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const doc = document;
const statusEl = doc.getElementById('status');
const renderer = createRenderer(doc);
const appEl = doc.getElementById('app');

/** Fit the fixed 1280x853 stage into any window, keeping its proportions. */
function fitStage() {
  const scale = Math.min(window.innerWidth / 1280, window.innerHeight / 853, 1.15);
  appEl.style.transform = `scale(${scale})`;
}
window.addEventListener('resize', fitStage);
fitStage();

/** A fresh game state. */
function freshState() {
  return {
    grid: createBoard(),
    score: 0,
    level: 1,
    wordsFound: [],
    valid: 0,
    attempts: 0,
    streak: 0,
    lastValidAt: 0,
    bestWord: null,
    longestWord: '',
    chain: [],
    cursor: { row: 4, col: 3, active: false },
    feedback: 'Spell a word to start the cascade.',
    feedbackKind: '',
    falling: new Set(),
    inProgress: false,
    screen: SCREEN_TITLE,
    rainAt: 0,
  };
}

const state = freshState();
let random = createRandom(seed);

/** Derived numbers the HUD shows, from the state. */
function derived() {
  return {
    score: state.score,
    level: state.level,
    streakMultiplier: streakMultiplier(state.streak),
    bestWord: state.bestWord,
    levelTarget: levelTarget(state.level),
    wordsToNextLevel: WORDS_PER_LEVEL - (state.valid % WORDS_PER_LEVEL),
  };
}

function announce(message) {
  statusEl.textContent = message;
}

function setFeedback(html, kind) {
  state.feedback = html;
  state.feedbackKind = kind ?? '';
  renderer.drawFeedback(state.feedback, state.feedbackKind);
}

function drawAll() {
  renderer.drawBoard(state.grid, chainSet(state.chain), state.cursor, state.falling);
  renderer.drawHud(derived());
  renderer.drawWordBox(chainWord(state.grid, state.chain), state.chain.length);
  renderer.drawFoundList(state.wordsFound);
  renderer.drawFeedback(state.feedback, state.feedbackKind);
  renderer.showScreen(state.screen);
  if (state.screen === SCREEN_OVER) {
    renderer.drawGameOver({
      score: state.score,
      wordsFound: state.valid,
      longestWord: state.longestWord,
      bestWord: state.bestWord,
      attempts: state.attempts,
      valid: state.valid,
      level: state.level,
    });
  }
}

function startGame() {
  ensureAudio();
  const keep = state.inProgress && state.screen === SCREEN_TITLE;
  if (!keep) {
    const keptScreen = state.screen;
    Object.assign(state, freshState());
    state.screen = keptScreen;
    random = createRandom(Math.floor(Math.random() * 4294967296));
    for (let i = 0; i < 12; i += 1) rainLetter(state.grid, random);
  }
  state.inProgress = true;
  state.screen = SCREEN_PLAY;
  state.rainAt = 0;
  setFeedback('Spell a word to start the cascade.', '');
  drawAll();
  announce('Playing. Letters are raining in — spell a word before the tray fills.');
}

function endGame() {
  state.screen = SCREEN_OVER;
  state.inProgress = false;
  playGameOver();
  drawAll();
  announce(`Game over. Score ${state.score}, ${state.valid} words found.`);
}

function dropPenaltyLetter() {
  const placed = rainLetter(state.grid, random);
  if (!placed || placed.row === 0) {
    drawAll();
    endGame();
  }
}

/** Submit the chained word: score it, clear it, or shake and penalise. */
function spell() {
  if (state.screen !== SCREEN_PLAY) return;
  if (state.chain.length < 3) {
    setFeedback('Too short — words need at least 3 letters.', 'bad');
    playError();
    return;
  }
  const word = chainWord(state.grid, state.chain);
  state.attempts += 1;
  if (!chainIsWord(state.grid, state.chain)) {
    state.streak = 0;
    setFeedback(
      `<b>${word.toUpperCase()}</b> is not in the dictionary — a penalty letter drops!`,
      'bad',
    );
    renderer.shakeBoard();
    playError();
    state.chain = [];
    drawAll();
    dropPenaltyLetter();
    return;
  }
  const tiles = state.chain.map(({ row, col }) => state.grid[row][col]);
  const now = performance.now();
  state.streak = now - state.lastValidAt <= STREAK_WINDOW_MS ? state.streak + 1 : 1;
  state.lastValidAt = now;
  const scored = scoreWord(tiles, state.streak);
  const { moves } = clearChain(state.grid, state.chain);
  state.falling = new Set(moves.map((m) => m.tile.id));
  state.score += scored.points;
  state.valid += 1;
  state.wordsFound.push({ word, points: scored.points });
  if (!state.bestWord || scored.points > state.bestWord.points) {
    state.bestWord = { word, points: scored.points };
  }
  if (word.length > state.longestWord.length) state.longestWord = word;
  const golden = tiles.some((t) => t.golden);
  const levelled = state.valid % WORDS_PER_LEVEL === 0;
  if (levelled) state.level += 1;
  let message = `<span class="pts">${word.toUpperCase()} +${scored.points}</span>`;
  if (state.streak > 1) message += ` · streak ×${scored.mult.toFixed(2).replace(/\.?0+$/, '')}`;
  if (golden) message += ' · <span class="pts">golden ×3!</span>';
  if (levelled) message += ` · <b>LEVEL ${state.level} — the rain falls faster!</b>`;
  setFeedback(message, 'good');
  playScore();
  if (golden) playGolden();
  if (levelled) playLevelUp();
  state.chain = [];
  drawAll();
  announce(`${word} scored ${scored.points} points. Score ${state.score}.`);
  setTimeout(() => {
    state.falling = new Set();
    if (state.screen === SCREEN_PLAY) renderer.drawBoard(state.grid, chainSet(state.chain), state.cursor, state.falling);
  }, 260);
}

/** Add a tile to the chain (or pull it back off when it is the last one). */
function pick(row, col, fromDrag) {
  if (state.screen !== SCREEN_PLAY) return;
  const last = state.chain[state.chain.length - 1];
  if (last && last.row === row && last.col === col) {
    state.chain.pop();
    drawAll();
    return;
  }
  if (!canPick(state.chain, { row, col })) return;
  if (!state.grid[row][col]) return;
  state.chain.push({ row, col });
  playPick(state.chain.length);
  drawAll();
}

function moveCursor(dr, dc) {
  const cursor = state.cursor;
  if (!cursor.active) {
    cursor.active = true;
    cursor.row = 4;
    cursor.col = 3;
  } else {
    cursor.row = Math.max(0, Math.min(7, cursor.row + dr));
    cursor.col = Math.max(0, Math.min(6, cursor.col + dc));
  }
  if (state.screen === SCREEN_PLAY) renderer.drawBoard(state.grid, chainSet(state.chain), state.cursor, state.falling);
}

function showHelp() {
  if (state.screen === SCREEN_PLAY) {
    state.screen = SCREEN_PAUSED;
    // The title panel doubles as the help panel; the paused overlay stays hidden
    // so it never stacks on top of it. The START button takes the player back.
    const title = doc.getElementById('screen-title');
    title.classList.remove('hidden');
    doc.getElementById('btn-start').textContent = '▶  BACK TO GAME';
    announce('Paused. How to play is showing.');
  }
}

function hideHelp() {
  doc.getElementById('screen-title').classList.add('hidden');
  doc.getElementById('btn-start').textContent = '▶  START PLAYING';
}

const input = createInput(renderer.boardEl, {
  pick,
  spell,
  clearChain: () => {
    state.chain = [];
    drawAll();
  },
  chainLength: () => state.chain.length,
  dragEnd: () => {},
  cursor: () => state.cursor,
  moveCursor,
});

doc.getElementById('btn-spell').addEventListener('click', () => {
  ensureAudio();
  spell();
});
doc.getElementById('btn-clear').addEventListener('click', () => {
  state.chain = [];
  drawAll();
});
doc.getElementById('btn-start').addEventListener('click', () => {
  if (state.inProgress && state.screen === SCREEN_TITLE) {
    hideHelp();
    state.screen = SCREEN_PLAY;
    drawAll();
    return;
  }
  hideHelp();
  startGame();
});
doc.getElementById('btn-again').addEventListener('click', () => startGame());
doc.getElementById('btn-resume').addEventListener('click', () => {
  state.screen = SCREEN_PLAY;
  drawAll();
});
doc.getElementById('btn-pause').addEventListener('click', () => {
  if (state.screen === SCREEN_PLAY) {
    state.screen = SCREEN_PAUSED;
    drawAll();
    announce('Paused.');
  } else if (state.screen === SCREEN_PAUSED) {
    state.screen = SCREEN_PLAY;
    drawAll();
  }
});
doc.getElementById('btn-sound').addEventListener('click', (event) => {
  ensureAudio();
  const muted = toggleMute();
  event.currentTarget.classList.toggle('off', muted);
  event.currentTarget.title = muted ? 'Sound off (M)' : 'Sound on (M)';
});
doc.getElementById('btn-howto').addEventListener('click', showHelp);

/** The screenshot scenes: paint the staged state, never the live loop. */
function runShot(name) {
  const staged = stageShot(name, seed);
  Object.assign(state, staged.state);
  state.screen = staged.screen;
  drawAll();
  let painted = 0;
  (function paint() {
    drawAll();
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  })();
}

/** The live game loop: rain on a timer, streak expiry, one-shot actions. */
function runGame() {
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.25);
    last = now;
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (state.screen === SCREEN_TITLE || state.screen === SCREEN_OVER)) {
      hideHelp();
      startGame();
    } else if (actions & ACTION_PAUSE) {
      if (state.screen === SCREEN_PLAY) {
        state.screen = SCREEN_PAUSED;
        drawAll();
        announce('Paused.');
      } else if (state.screen === SCREEN_PAUSED) {
        hideHelp();
        state.screen = SCREEN_PLAY;
        drawAll();
      }
    }
    if (actions & ACTION_MUTE) {
      const btn = doc.getElementById('btn-sound');
      btn.click();
    }
    if (actions & ACTION_HELP) showHelp();
    if (actions & ACTION_CLEAR) {
      state.chain = [];
      drawAll();
    }
    if (state.screen !== SCREEN_PLAY) return;
    if (state.streak > 0 && now - state.lastValidAt > STREAK_WINDOW_MS) {
      state.streak = 0;
      renderer.drawHud(derived());
    }
    state.rainAt += dt * 1000;
    const interval = rainIntervalMs(state.level);
    if (state.rainAt >= interval) {
      state.rainAt = 0;
      const placed = rainLetter(state.grid, random);
      drawAll();
      if (!placed || placed.row === 0) endGame();
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.screen === SCREEN_PLAY) {
      state.screen = SCREEN_PAUSED;
      drawAll();
      announce('Paused.');
    }
  });
  drawAll();
  announce('Word Cascade. Press Space or click Start to play.');
  requestAnimationFrame(frame);
}

// A small hook for the playtest driver: find a real word on the live tray.
window.__cascade = {
  state,
  findWord: () => findWordOnBoard(state.grid),
  spell,
  isWord: (word) => WORD_SET.has(word.toLowerCase()),
};

if (shot) runShot(shot);
else runGame();
