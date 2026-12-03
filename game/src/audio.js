// Tiny WebAudio bleeps, generated on the fly — no sound files, no network.
// The context is created on the first user gesture (browsers require that);
// until then every call is a no-op. Mute is a plain flag the game toggles.
let context = null;
let muted = false;

/** Create (or reuse) the audio context; safe to call before any gesture. */
export function ensureAudio() {
  if (context) return context;
  try {
    const Ctor = window.AudioContext ?? window.webkitAudioContext;
    if (!Ctor) return null;
    context = new Ctor();
  } catch {
    context = null;
  }
  return context;
}

/** Is sound currently on? */
export function isMuted() {
  return muted;
}

/** Flip the mute flag; returns the new state (true = muted). */
export function toggleMute() {
  muted = !muted;
  return muted;
}

/** One short sine blip at a frequency, sliding up or down. */
function blip(freqFrom, freqTo, seconds, volume) {
  if (muted) return;
  const ctx = ensureAudio();
  if (!ctx || ctx.state === 'suspended') return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqFrom, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqTo), now + seconds);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + seconds + 0.02);
  } catch {
    // A failed blip must never break the game.
  }
}

/** A tile is picked: a soft tick that rises with the chain length. */
export function playPick(chainLength) {
  blip(420 + chainLength * 40, 520 + chainLength * 40, 0.07, 0.12);
}

/** A word scored: a happy two-note pop. */
export function playScore() {
  blip(520, 780, 0.12, 0.18);
  setTimeout(() => blip(780, 1040, 0.14, 0.15), 70);
}

/** A golden tile was in the word: a bright chime on top of the pop. */
export function playGolden() {
  setTimeout(() => blip(1180, 1560, 0.2, 0.14), 140);
}

/** An invalid word: a low buzz. */
export function playError() {
  blip(180, 110, 0.22, 0.16);
}

/** Level up: a rising three-note arpeggio. */
export function playLevelUp() {
  [523, 659, 784].forEach((freq, i) => {
    setTimeout(() => blip(freq, freq * 1.2, 0.14, 0.15), i * 90);
  });
}

/** Game over: a slow falling phrase. */
export function playGameOver() {
  [392, 330, 262, 196].forEach((freq, i) => {
    setTimeout(() => blip(freq, freq * 0.9, 0.28, 0.14), i * 160);
  });
}
