// Scoring: Scrabble-style letter values, a length bonus for longer words, and a
// streak multiplier for valid words spelled within a few seconds of each other.
// Golden tiles pay triple their letter value before the other bonuses.
export const LETTER_VALUES = {
  A: 1, E: 1, I: 1, O: 1, N: 1, R: 1, T: 1, L: 1, S: 1, U: 1,
  D: 2, G: 2,
  B: 3, C: 3, M: 3, P: 3,
  F: 4, H: 4, V: 4, W: 4, Y: 4,
  K: 5,
  J: 8, X: 8,
  Q: 10, Z: 10,
};

/** How long a streak stays alive between two valid words, in milliseconds. */
export const STREAK_WINDOW_MS = 10000;
/** The streak multiplier tops out at x3. */
export const MAX_STREAK_MULT = 3;
/** Words needed per level; the rain speeds up each level. */
export const WORDS_PER_LEVEL = 5;

/** Value of one tile: its letter value, tripled when the tile is golden. */
export function tileValue(tile) {
  const base = LETTER_VALUES[tile.letter] ?? 1;
  return tile.golden ? base * 3 : base;
}

/** Length bonus: +25% per letter past the third (a 3-letter word pays x1). */
export function lengthBonus(wordLength) {
  return 1 + 0.25 * Math.max(0, wordLength - 3);
}

/** Streak multiplier: x1 at streak 1, +0.25 per extra chained word, capped at x3. */
export function streakMultiplier(streak) {
  return Math.min(MAX_STREAK_MULT, 1 + 0.25 * Math.max(0, streak - 1));
}

/**
 * Score one spelled word. `tiles` are the selected tiles in word order, `streak`
 * is the streak count including this word (1 for a lone word). Returns the points
 * and a readable breakdown for the feedback line.
 */
export function scoreWord(tiles, streak) {
  const letters = tiles.reduce((sum, tile) => sum + tileValue(tile), 0);
  const withLength = Math.round(letters * lengthBonus(tiles.length));
  const mult = streakMultiplier(streak);
  const points = Math.round(withLength * mult);
  return { points, letters, withLength, mult };
}

/** Rain interval in ms at a level: 2.5 s at level 1, 250 ms faster per level, floor 900 ms. */
export function rainIntervalMs(level) {
  return Math.max(900, 2500 - (level - 1) * 250);
}

/** Score target for a level, shown on the progress bar. */
export function levelTarget(level) {
  return level * 400;
}
