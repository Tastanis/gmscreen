// The sounds of a token moving (Brandon, December 3, 2026): "a walking sound effect ... a teleportation like vroom
// sound effect. For the push, like a sliding sound effect, but ... if it contacts something, it should make a sound
// to show you that like poof, it hit something." Made here from noise and tones, so there is nothing to download.
// Off for a page with localStorage vttMoveSounds = "off". A browser lets a page make sound only after it has been
// clicked or typed in once; until then these are silent.

let audio = null, noise = null;
const off = () => { try { return globalThis.localStorage?.getItem('vttMoveSounds') === 'off'; } catch (error) { return false; } };

function context() {
  if (off()) return null;
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Audio) return null;
  try { audio ||= new Audio(); } catch (error) { return null; }
  if (audio.state === 'suspended') audio.resume?.().catch(() => {});
  return audio.state === 'running' ? audio : null;
}

function noiseBuffer(ctx) {
  if (noise && noise.sampleRate === ctx.sampleRate) return noise;
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return noise;
}

// A burst of filtered noise: { at, seconds, from, to (filter Hz), volume, type, q }.
function hiss(ctx, { at = 0, seconds = 0.2, from = 800, to = from, volume = 0.2, type = 'bandpass', q = 1, attack = 0.01 }) {
  const start = ctx.currentTime + at, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  source.buffer = noiseBuffer(ctx); source.loop = true;
  filter.type = type; filter.Q.value = q;
  filter.frequency.setValueAtTime(Math.max(30, from), start); filter.frequency.exponentialRampToValueAtTime(Math.max(30, to), start + seconds);
  gain.gain.setValueAtTime(0.0001, start); gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(attack, seconds / 2)); gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start(start, Math.random() * 0.5); source.stop(start + seconds + 0.05);
}

// A tone that slides: { at, seconds, from, to (Hz), volume, type }.
function tone(ctx, { at = 0, seconds = 0.2, from = 200, to = from, volume = 0.2, type = 'sine', attack = 0.01, wobble = 0 }) {
  const start = ctx.currentTime + at, osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(Math.max(20, from), start); osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + seconds);
  gain.gain.setValueAtTime(0.0001, start); gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(attack, seconds / 2)); gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  if (wobble) { const lfo = ctx.createOscillator(), depth = ctx.createGain(); lfo.frequency.value = wobble; depth.gain.value = from * 0.08; lfo.connect(depth).connect(osc.frequency); lfo.start(start); lfo.stop(start + seconds + 0.05); }
  osc.connect(gain).connect(ctx.destination);
  osc.start(start); osc.stop(start + seconds + 0.05);
}

/** What is heard for each kind of move; `seconds` is how long the walk lasts, `squares` how far it goes. */
export const SOUNDS = {
  // Footfalls for as long as the walk lasts: a soft thud each, about three a second, never more than six.
  step({ seconds = 1, squares = 1 } = {}) {
    const ctx = context(); if (!ctx) return false;
    const steps = Math.max(2, Math.min(6, Math.round(Math.max(squares, seconds * 3))));
    for (let i = 0; i < steps; i += 1) {
      const at = 0.05 + (seconds - 0.2) * i / steps;
      hiss(ctx, { at, seconds: 0.09, from: 420 - (i % 2) * 90, to: 140, volume: 0.16, type: 'lowpass', q: 0.7, attack: 0.004 });
      tone(ctx, { at, seconds: 0.07, from: 95 - (i % 2) * 12, to: 55, volume: 0.1, attack: 0.004 });
    }
    return true;
  },
  // A push or a pull let go: a quick rush of air.
  fling({ seconds = 0.3 } = {}) {
    const ctx = context(); if (!ctx) return false;
    hiss(ctx, { seconds: Math.max(0.2, seconds + 0.08), from: 500, to: 3200, volume: 0.2, q: 1.4, attack: 0.03 });
    hiss(ctx, { seconds: Math.max(0.2, seconds + 0.08), from: 180, to: 700, volume: 0.1, type: 'lowpass', attack: 0.03 });
    return true;
  },
  // Stopped by a wall or a creature: a thump and a puff.
  hit() {
    const ctx = context(); if (!ctx) return false;
    tone(ctx, { seconds: 0.22, from: 150, to: 42, volume: 0.42, attack: 0.003 });
    hiss(ctx, { seconds: 0.16, from: 2400, to: 300, volume: 0.3, type: 'lowpass', attack: 0.003 });
    hiss(ctx, { at: 0.03, seconds: 0.35, from: 900, to: 220, volume: 0.09, q: 0.6, attack: 0.02 });
    return true;
  },
  // Gone: a hum drawn down into nothing.
  vanish() {
    const ctx = context(); if (!ctx) return false;
    tone(ctx, { seconds: 0.36, from: 520, to: 60, volume: 0.2, type: 'sawtooth', attack: 0.02, wobble: 28 });
    tone(ctx, { seconds: 0.36, from: 260, to: 40, volume: 0.22, attack: 0.02 });
    hiss(ctx, { seconds: 0.32, from: 3000, to: 200, volume: 0.1, q: 2.5, attack: 0.02 });
    return true;
  },
  // Back again: the hum rising, and a pop.
  appear() {
    const ctx = context(); if (!ctx) return false;
    tone(ctx, { seconds: 0.2, from: 70, to: 620, volume: 0.2, type: 'sawtooth', attack: 0.03, wobble: 28 });
    tone(ctx, { at: 0.16, seconds: 0.12, from: 880, to: 300, volume: 0.24, attack: 0.003 });
    hiss(ctx, { at: 0.16, seconds: 0.1, from: 4000, to: 1200, volume: 0.12, q: 1, attack: 0.003 });
    return true;
  },
};

/** Plays the sound for a move's moment. Several tokens moving in the same instant are heard as one. */
const lastPlayed = new Map();
export function playMoveSound(event, details = {}, now = globalThis.performance?.now?.() ?? Date.now()) {
  const sound = SOUNDS[event];
  if (!sound) return false;
  if (now - (lastPlayed.get(event) ?? -1e9) < 90) return false;
  lastPlayed.set(event, now);
  try { return sound(details); } catch (error) { return false; }
}

// The first click or key on the page lets it make sound.
if (typeof document !== 'undefined') {
  const wake = () => { context(); };
  document.addEventListener('pointerdown', wake, { capture: true, passive: true });
  document.addEventListener('keydown', wake, { capture: true, passive: true });
}
