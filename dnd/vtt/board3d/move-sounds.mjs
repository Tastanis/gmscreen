// The sounds of a token moving (Brandon, December 3, 2026): "a walking sound effect ... a teleportation like vroom
// sound effect. For the push, like a sliding sound effect, but ... if it contacts something, it should make a sound
// to show you that like poof, it hit something." Made here from noise and tones, so there is nothing to download.
// Off for a page with localStorage vttMoveSounds = "off". A browser lets a page make sound only after it has been
// clicked or typed in once; until then these are silent. How loud they are on a page is its 'vtt-sound-volume'
// (quality.mjs, set by the slider in the Table's S menu).
import { soundGain } from './quality.mjs';

let audio = null, noise = null, bus = null;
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

// Where every sound goes: a limiter, so layers piled on each other never crackle, and beside it a little room echo
// that a sound can ask for a share of (`wet`, 0 to 1). The echo is made from fading noise, so there is still nothing
// to download.
function output(ctx) {
  if (bus && bus.ctx === ctx) return bus;
  const limiter = ctx.createDynamicsCompressor?.() ?? null, dry = ctx.createGain(), room = ctx.createGain();
  // Last of all, the page's own volume: after the limiter, so turning it down turns every sound down alike.
  const master = ctx.createGain();
  master.connect(ctx.destination);
  if (limiter) { limiter.threshold.value = -14; limiter.knee.value = 10; limiter.ratio.value = 6; limiter.attack.value = 0.003; limiter.release.value = 0.2; dry.connect(limiter).connect(master); }
  else dry.connect(master);
  try {
    const echo = ctx.createConvolver(), seconds = 1.4, length = Math.floor(ctx.sampleRate * seconds), impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) { const data = impulse.getChannelData(channel); for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3.2; }
    echo.buffer = impulse; room.connect(echo).connect(dry);
  } catch (error) { /* no echo: the sounds are only drier */ }
  bus = { ctx, dry, room, master };
  return bus;
}
// Joins the end of a sound's chain to the output, with `wet` of it sent to the room echo as well.
function send(ctx, node, wet = 0) {
  const out = output(ctx);
  node.connect(out.dry);
  if (wet > 0) { const share = ctx.createGain(); share.gain.value = wet; node.connect(share).connect(out.room); }
}
const between = (low, high) => low + Math.random() * (high - low);

// Recordings (Brandon, December 8, 2026, of the made sounds: "so bad ... are there better sounds you can download",
// then his pick of each by ear: wood A, stone B, glass B, metal B, teleport B, hit A, flung C). Each is a few free recordings
// (CC0, from OpenGameArt) layered into one file ahead of time; assets/sounds/README.md says which. A file is fetched
// the first time the page may make sound; until it is in, or where it cannot be had, the made sound plays instead.
export const RECORDED = { wood: 'break-wood.wav', stone: 'break-stone.wav', glass: 'break-glass.wav', metal: 'break-metal.wav', teleport: 'teleport.wav', hit: 'hit.wav', fling: 'fling.wav' };
// How much of itself each sound is played at, so that all of them are heard about as loud as each other (Brandon,
// December 8, 2026: "Make sure they are all about the same db level so that lowering it doesn't lower some too much
// and others not enough"). Measured as they leave the limiter (tools/sound-levels.cjs says how): at 0.8 each they ran
// from -13 (glass, teleport) to -19 LUFS (hit); at these every one is within a quarter of a decibel of -18.3, which is
// as loud as the quietest turn sound can be played. `step` is the walk: soft thuds that measured -36, brought up to
// -26 and left there, since footsteps as loud as a wall coming down would not be footsteps.
export const LEVEL = { wood: 0.8, stone: 0.71, glass: 0.37, metal: 0.42, teleport: 0.35, hit: 0.89, fling: 0.42, step: 4 };
const recordings = new Map();
let drawnAt = -1e9;
function load(ctx, name) {
  if (recordings.has(name) || !RECORDED[name] || typeof fetch !== 'function' || typeof document === 'undefined') return;
  recordings.set(name, null);
  fetch(new URL(`./assets/sounds/${RECORDED[name]}`, import.meta.url))
    .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error('no file'))))
    .then((bytes) => ctx.decodeAudioData(bytes))
    .then((buffer) => { recordings.set(name, buffer); })
    .catch(() => {});
}
// Plays a recording `at` seconds from now; false when it is not in yet, so the caller plays the made sound.
function recorded(ctx, name, at = 0, volume = LEVEL[name] ?? 0.8) {
  const buffer = recordings.get(name);
  if (!buffer) { load(ctx, name); return false; }
  const source = ctx.createBufferSource(), gain = ctx.createGain();
  source.buffer = buffer; gain.gain.value = volume;
  source.connect(gain); send(ctx, gain, 0);
  source.start(ctx.currentTime + at);
  return true;
}

// A burst of filtered noise: { at, seconds, from, to (filter Hz), volume, type, q }.
function hiss(ctx, { at = 0, seconds = 0.2, from = 800, to = from, volume = 0.2, type = 'bandpass', q = 1, attack = 0.01, wet = 0 }) {
  const start = ctx.currentTime + at, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  source.buffer = noiseBuffer(ctx); source.loop = true;
  filter.type = type; filter.Q.value = q;
  filter.frequency.setValueAtTime(Math.max(30, from), start); filter.frequency.exponentialRampToValueAtTime(Math.max(30, to), start + seconds);
  gain.gain.setValueAtTime(0.0001, start); gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(attack, seconds / 2)); gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  source.connect(filter).connect(gain); send(ctx, gain, wet);
  source.start(start, Math.random() * 0.5); source.stop(start + seconds + 0.05);
}

// A tone that slides: { at, seconds, from, to (Hz), volume, type }.
function tone(ctx, { at = 0, seconds = 0.2, from = 200, to = from, volume = 0.2, type = 'sine', attack = 0.01, wobble = 0, wet = 0 }) {
  const start = ctx.currentTime + at, osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(Math.max(20, from), start); osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + seconds);
  gain.gain.setValueAtTime(0.0001, start); gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(attack, seconds / 2)); gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  if (wobble) { const lfo = ctx.createOscillator(), depth = ctx.createGain(); lfo.frequency.value = wobble; depth.gain.value = from * 0.08; lfo.connect(depth).connect(osc.frequency); lfo.start(start); lfo.stop(start + seconds + 0.05); }
  osc.connect(gain); send(ctx, gain, wet);
  osc.start(start); osc.stop(start + seconds + 0.05);
}

// One breaking sound for each material a wall is made of. `t` is when it starts, in seconds from now.
export const BREAKS = {
  // Wood: a dry crack, the hollow knock of a board, splinters snapping, bits dropping.
  wood(ctx, t = 0) {
    hiss(ctx, { at: t, seconds: 0.05, from: 5200, to: 1800, volume: 0.42, type: 'highpass', attack: 0.001, wet: 0.25 });
    tone(ctx, { at: t, seconds: 0.2, from: 170, to: 62, volume: 0.36, attack: 0.002 });
    for (const [note, volume] of [[236, 0.16], [342, 0.12], [517, 0.08]]) tone(ctx, { at: t + 0.004, seconds: 0.16, from: note, to: note * 0.93, volume, type: 'triangle', attack: 0.002, wet: 0.3 });
    for (let i = 0; i < 9; i += 1) hiss(ctx, { at: t + between(0.02, 0.3), seconds: between(0.012, 0.035), from: between(1400, 3800), volume: between(0.08, 0.22), q: 3, attack: 0.001, wet: 0.2 });
    for (let i = 0; i < 4; i += 1) { const when = t + between(0.25, 0.6); tone(ctx, { at: when, seconds: 0.07, from: between(260, 520), to: 180, volume: 0.06, type: 'triangle', attack: 0.002, wet: 0.3 }); hiss(ctx, { at: when, seconds: 0.03, from: 2200, volume: 0.05, q: 2, attack: 0.001 }); }
    hiss(ctx, { at: t + 0.02, seconds: 0.4, from: 1500, to: 300, volume: 0.07, type: 'lowpass', attack: 0.02, wet: 0.3 });
  },
  // Stone: a deep boom, the crunch of it giving, blocks knocking down over each other, dust.
  stone(ctx, t = 0) {
    tone(ctx, { at: t, seconds: 0.55, from: 82, to: 30, volume: 0.5, attack: 0.003 });
    tone(ctx, { at: t, seconds: 0.2, from: 140, to: 50, volume: 0.3, type: 'triangle', attack: 0.002 });
    hiss(ctx, { at: t, seconds: 0.07, from: 3000, to: 700, volume: 0.36, type: 'lowpass', attack: 0.001, wet: 0.3 });
    hiss(ctx, { at: t + 0.01, seconds: 0.45, from: 1300, to: 160, volume: 0.3, type: 'lowpass', q: 0.8, attack: 0.01, wet: 0.35 });
    for (let i = 0; i < 11; i += 1) { const when = t + 0.07 + 0.75 * (i / 11) ** 1.4 + between(0, 0.04), loud = 0.2 * (1 - i / 14);
      hiss(ctx, { at: when, seconds: between(0.03, 0.06), from: between(450, 1500), volume: loud, q: 2.2, attack: 0.001, wet: 0.35 });
      tone(ctx, { at: when, seconds: 0.06, from: between(110, 210), to: 70, volume: loud * 0.6, attack: 0.002 }); }
    hiss(ctx, { at: t + 0.1, seconds: 0.9, from: 2600, to: 900, volume: 0.035, type: 'highpass', attack: 0.15, wet: 0.4 });
  },
  // Glass: a sharp smash, a scatter of bright pings as the pieces fly, and the tinkle of them landing.
  glass(ctx, t = 0) {
    hiss(ctx, { at: t, seconds: 0.04, from: 7000, to: 3500, volume: 0.5, type: 'highpass', attack: 0.001, wet: 0.3 });
    hiss(ctx, { at: t, seconds: 0.22, from: 4200, to: 2600, volume: 0.2, q: 0.8, attack: 0.002, wet: 0.3 });
    tone(ctx, { at: t, seconds: 0.08, from: 420, to: 160, volume: 0.14, attack: 0.002 });
    for (let i = 0; i < 16; i += 1) { const note = between(2300, 7600); tone(ctx, { at: t + between(0, 0.42) ** 1.3, seconds: between(0.07, 0.24), from: note, to: note * between(0.97, 1.02), volume: between(0.03, 0.09), attack: 0.002, wet: 0.5 }); }
    for (let i = 0; i < 9; i += 1) hiss(ctx, { at: t + between(0.25, 0.85), seconds: between(0.015, 0.04), from: between(5200, 9000), volume: between(0.04, 0.11), q: 6, attack: 0.001, wet: 0.5 });
  },
  // Metal: the clang of it struck (tones that do not agree, ringing on), the shriek of it bending, loose bits rattling.
  metal(ctx, t = 0) {
    tone(ctx, { at: t, seconds: 0.16, from: 150, to: 55, volume: 0.36, attack: 0.002 });
    hiss(ctx, { at: t, seconds: 0.04, from: 6000, to: 2000, volume: 0.34, type: 'highpass', attack: 0.001, wet: 0.3 });
    for (const [note, volume, seconds] of [[311, 0.14, 0.9], [523, 0.12, 0.8], [847, 0.1, 0.7], [1291, 0.07, 0.6], [2017, 0.05, 0.45], [3103, 0.03, 0.3]]) tone(ctx, { at: t + 0.002, seconds, from: note, to: note * 0.992, volume, type: 'triangle', attack: 0.002, wet: 0.6 });
    hiss(ctx, { at: t + 0.03, seconds: 0.36, from: 2300, to: 900, volume: 0.13, q: 9, attack: 0.03, wet: 0.4 });
    for (let i = 0; i < 6; i += 1) { const when = t + between(0.2, 0.75), note = between(900, 2600); tone(ctx, { at: when, seconds: 0.09, from: note, to: note * 0.98, volume: 0.05, type: 'triangle', attack: 0.001, wet: 0.5 }); hiss(ctx, { at: when, seconds: 0.02, from: 4500, volume: 0.05, q: 3, attack: 0.001 }); }
  },
};

/** What is heard for each kind of move; `seconds` is how long the walk lasts, `squares` how far it goes. */
export const SOUNDS = {
  // Footfalls for as long as the walk lasts: a soft thud each, about three a second, never more than six.
  step({ seconds = 1, squares = 1 } = {}) {
    const ctx = context(); if (!ctx) return false;
    const steps = Math.max(2, Math.min(6, Math.round(Math.max(squares, seconds * 3))));
    for (let i = 0; i < steps; i += 1) {
      const at = 0.05 + (seconds - 0.2) * i / steps;
      hiss(ctx, { at, seconds: 0.09, from: 420 - (i % 2) * 90, to: 140, volume: 0.16 * LEVEL.step, type: 'lowpass', q: 0.7, attack: 0.004 });
      tone(ctx, { at, seconds: 0.07, from: 95 - (i % 2) * 12, to: 55, volume: 0.1 * LEVEL.step, attack: 0.004 });
    }
    return true;
  },
  // A push or a pull drawn back (Brandon, December 8, 2026: "more of a like slingshotty sort of a stretch sound, like
  // the pulling back ... and poof, and firing away"). One recording holds the stretch, the snap and the rush away; its
  // snap is 0.45 s in, so it starts a moment after the half-second wind-up does and the two let go together.
  draw() {
    const ctx = context(); if (!ctx) return false;
    if (!recorded(ctx, 'fling', 0.05)) return false;
    drawnAt = ctx.currentTime;
    return true;
  },
  // A push or a pull let go: a quick rush of air, unless the recording begun at the wind-up is already saying it.
  fling({ seconds = 0.3 } = {}) {
    const ctx = context(); if (!ctx) return false;
    if (ctx.currentTime - drawnAt < 1) return true;
    hiss(ctx, { seconds: Math.max(0.2, seconds + 0.08), from: 500, to: 3200, volume: 0.2, q: 1.4, attack: 0.03 });
    hiss(ctx, { seconds: Math.max(0.2, seconds + 0.08), from: 180, to: 700, volume: 0.1, type: 'lowpass', attack: 0.03 });
    return true;
  },
  // Stopped by a wall or a creature: a thump and a puff.
  hit() {
    const ctx = context(); if (!ctx) return false;
    if (recorded(ctx, 'hit')) return true;
    tone(ctx, { seconds: 0.22, from: 150, to: 42, volume: 0.42, attack: 0.003 });
    hiss(ctx, { seconds: 0.16, from: 2400, to: 300, volume: 0.3, type: 'lowpass', attack: 0.003 });
    hiss(ctx, { at: 0.03, seconds: 0.35, from: 900, to: 220, volume: 0.09, q: 0.6, attack: 0.02 });
    return true;
  },
  // Gone (Brandon, December 7, 2026: "The teleportation sound is horrid ... layer a few good teleportation sounds"):
  // air drawn in, a soft chord sliding up and away, a glitter above it, and a low drop underneath. No buzzing saw.
  vanish() {
    const ctx = context(); if (!ctx) return false;
    // The recording is one sound for the whole teleport, so it starts here and `appear` adds nothing to it.
    if (recorded(ctx, 'teleport')) return true;
    hiss(ctx, { seconds: 0.4, from: 350, to: 5200, volume: 0.13, q: 1.6, attack: 0.22, wet: 0.5 });
    hiss(ctx, { seconds: 0.36, from: 120, to: 900, volume: 0.08, type: 'lowpass', attack: 0.2 });
    for (const [note, at] of [[392, 0], [587, 0.03], [784, 0.06], [1175, 0.09]]) tone(ctx, { at, seconds: 0.34 - at, from: note, to: note * 2.2, volume: 0.07, type: 'triangle', attack: 0.05, wet: 0.6 });
    for (let i = 0; i < 6; i += 1) tone(ctx, { at: between(0.04, 0.3), seconds: between(0.08, 0.16), from: between(2400, 5200), volume: 0.035, attack: 0.004, wet: 0.7 });
    tone(ctx, { at: 0.12, seconds: 0.3, from: 190, to: 38, volume: 0.2, attack: 0.03 });
    return true;
  },
  // Back again: the air let go, a soft thump as it lands, and a small bell chord left ringing in the room.
  appear() {
    const ctx = context(); if (!ctx) return false;
    if (recordings.get('teleport')) return true;
    hiss(ctx, { seconds: 0.2, from: 5600, to: 500, volume: 0.14, q: 1.4, attack: 0.02, wet: 0.5 });
    tone(ctx, { at: 0.14, seconds: 0.22, from: 120, to: 44, volume: 0.3, attack: 0.004 });
    hiss(ctx, { at: 0.14, seconds: 0.09, from: 1800, to: 300, volume: 0.1, type: 'lowpass', attack: 0.004 });
    for (const [note, volume] of [[784, 0.1], [1175, 0.08], [1568, 0.06], [2349, 0.035]]) tone(ctx, { at: 0.15, seconds: 0.7, from: note, to: note * 0.995, volume, attack: 0.005, wet: 0.8 });
    for (let i = 0; i < 5; i += 1) tone(ctx, { at: 0.18 + between(0, 0.3), seconds: between(0.1, 0.2), from: between(2600, 5600), volume: 0.03, attack: 0.004, wet: 0.8 });
    return true;
  },
  // A push through a wall (Brandon, December 7, 2026: "find a good breaking sound effect. layer it with a few breaking
  // effects and do that for each type of substance"). Each material is its own few layers: the blow, what the stuff
  // itself sounds like giving way, and the bits falling after. Two materials broken in one push are heard one just
  // after the other.
  break({ materials = ['stone'] } = {}) {
    const ctx = context(); if (!ctx) return false;
    let at = 0;
    for (const material of [...new Set(materials)].slice(0, 3)) {
      const stuff = BREAKS[material] ? material : 'stone';
      if (!recorded(ctx, stuff, at)) BREAKS[stuff](ctx, at);
      at += 0.14;
    }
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
  try {
    // The page's volume, read each time so the slider is heard on the very next sound; at nothing, nothing is made.
    const volume = soundGain();
    if (!(volume > 0)) return false;
    const ctx = context();
    if (ctx) output(ctx).master.gain.value = volume;
    return sound(details);
  } catch (error) { return false; }
}

// The first click or key on the page lets it make sound.
if (typeof document !== 'undefined') {
  const wake = () => { const ctx = context(); if (ctx) for (const name of Object.keys(RECORDED)) load(ctx, name); };
  document.addEventListener('pointerdown', wake, { capture: true, passive: true });
  document.addEventListener('keydown', wake, { capture: true, passive: true });
}
