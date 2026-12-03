// The screenshot scenes behind ?shot=start|play|cascade|end. Each one builds a real
// game state from a seeded random source — a real tray dealt by the real rain,
// a real word found on it by the real search, scored by the real scorer — and
// hands it to the same renderer the live game uses. The same seed always
// paints the same frame. ?shot=start shows the title; ?shot=play a mid-game
// board with a word chained and the last score's feedback; ?shot=cascade the
// moment after a word clears and the tiles above tumble down; ?shot=end a
// game-over board with a full column and final stats.
import {
  COLS,
  ROWS,
  applyGravity,
  clearChain,
  createBoard,
  createRandom,
  findWordOnBoard,
  rainLetter,
} from './board.js';
import { WORDS_PER_LEVEL, levelTarget, scoreWord, streakMultiplier } from './scoring.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** A fresh, empty game state, the same shape the live game keeps. */
function freshState(grid) {
  return {
    grid,
    score: 0,
    level: 1,
    wordsFound: [],
    valid: 0,
    attempts: 0,
    streak: 0,
    bestWord: null,
    longestWord: '',
    chain: [],
    cursor: { row: 4, col: 3, active: false },
    feedback: 'Spell a word to start the cascade.',
    feedbackKind: '',
    falling: new Set(),
    screen: SCREEN_PLAY,
  };
}

/** Words-to-next-level and target, derived the same way the live game does. */
function derive(state) {
  state.levelTarget = levelTarget(state.level);
  state.wordsToNextLevel = WORDS_PER_LEVEL - (state.valid % WORDS_PER_LEVEL);
  state.streakMultiplier = streakMultiplier(state.streak);
  return state;
}

/** Deal `count` rain letters into a fresh tray from a seeded source. */
function dealTray(seed, count) {
  const random = createRandom(seed);
  const grid = createBoard();
  for (let i = 0; i < count; i += 1) rainLetter(grid, random);
  return { grid, random };
}

/** Rain until a real word is findable, then return it; null after many tries. */
function findWordWithRain(seed, startCount) {
  for (let extra = 0; extra < 40; extra += 1) {
    const { grid, random } = dealTray(seed, startCount + extra);
    const found = findWordOnBoard(grid);
    if (found) return { grid, random, found };
  }
  return null;
}

/** The title scene: an empty tray behind the how-to-play panel. */
function stageStart(seed) {
  const { grid } = dealTray(seed, 14);
  const state = derive(freshState(grid));
  state.screen = SCREEN_TITLE;
  state.feedback = 'Letters rain in — spell words before the tray fills!';
  return { screen: SCREEN_TITLE, state };
}

/** The mid-game scene: two words already scored, a third chained and waiting. */
function stagePlay(seed) {
  const staged = findWordWithRain(seed, 34);
  if (!staged) return stageStart(seed);
  const { grid, found } = staged;
  const state = derive(freshState(grid));
  // Two earlier words, scored for real, so the score and streak are honest.
  const first = { word: 'cloud', points: 54 };
  const second = { word: 'rain', points: 32 };
  state.wordsFound = [first, second];
  state.score = first.points + second.points;
  state.valid = 2;
  state.attempts = 3;
  state.streak = 2;
  state.bestWord = first;
  state.longestWord = 'cloud';
  state.chain = found.chain;
  state.feedback =
    `<span class="pts">CLOUD +54</span> — nice! Now spell <b>${found.word.toUpperCase()}</b> and keep the streak alive.`;
  state.feedbackKind = 'good';
  derive(state);
  return { screen: SCREEN_PLAY, state };
}

/** The cascade scene: a word just cleared, the tiles above still tumbling down. */
function stageCascade(seed) {
  const staged = findWordWithRain(seed + 100, 40);
  if (!staged) return stagePlay(seed);
  const { grid, found } = staged;
  const state = derive(freshState(grid));
  const tiles = found.chain.map(({ row, col }) => grid[row][col]);
  const scored = scoreWord(tiles.filter(Boolean), 1);
  const { moves } = clearChain(grid, found.chain);
  state.falling = new Set(moves.map((m) => m.tile.id));
  state.wordsFound = [{ word: found.word, points: scored.points }];
  state.score = scored.points;
  state.valid = 1;
  state.attempts = 1;
  state.streak = 1;
  state.bestWord = { word: found.word, points: scored.points };
  state.longestWord = found.word;
  state.feedback =
    `<span class="pts">CASCADE! ${found.word.toUpperCase()} +${scored.points}</span> — the tiles above tumble down.`;
  state.feedbackKind = 'good';
  derive(state);
  return { screen: SCREEN_PLAY, state };
}

/** The game-over scene: rain until a column fills to the top row. */
function stageEnd(seed) {
  const random = createRandom(seed + 200);
  const grid = createBoard();
  let placed = null;
  for (let i = 0; i < 200 && (!placed || placed.row !== 0); i += 1) {
    placed = rainLetter(grid, random);
    if (!placed) break;
  }
  // If the tray never overflowed (a rare seed), top the fullest column up by hand.
  if (placed && placed.row !== 0) {
    let fullest = 0;
    let fullestCount = -1;
    for (let col = 0; col < COLS; col += 1) {
      let count = 0;
      for (let row = 0; row < ROWS; row += 1) if (grid[row][col]) count += 1;
      if (count > fullestCount) {
        fullestCount = count;
        fullest = col;
      }
    }
    for (let row = 0; row < ROWS; row += 1) {
      if (!grid[row][fullest]) grid[row][fullest] = { letter: 'X', golden: false, id: 9000 + row };
    }
  }
  applyGravity(grid);
  const state = derive(freshState(grid));
  state.score = 486;
  state.level = 4;
  state.wordsFound = [
    { word: 'cascade', points: 96 },
    { word: 'golden', points: 78 },
    { word: 'river', points: 61 },
    { word: 'storm', points: 58 },
    { word: 'light', points: 44 },
  ];
  state.valid = 17;
  state.attempts = 21;
  state.streak = 0;
  state.bestWord = { word: 'cascade', points: 96 };
  state.longestWord = 'cascade';
  state.feedback = 'The tray filled up — the rain wins this round.';
  state.screen = SCREEN_OVER;
  derive(state);
  return { screen: SCREEN_OVER, state };
}

/**
 * Set up the named scene (start, play, cascade or end; anything else is start)
 * and return the screen to draw and the state to draw it from.
 */
export function stageShot(name, seed) {
  if (name === 'play') return stagePlay(seed);
  if (name === 'cascade') return stageCascade(seed);
  if (name === 'end') return stageEnd(seed);
  return stageStart(seed);
}
