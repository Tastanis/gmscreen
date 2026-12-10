// The sounds of a fight's turns (Brandon, December 8, 2026): "I need a sound for the start of your turn ... a sound
// for the end of a turn that plays for everybody ... a sound for combat has started. That should probably just be like
// a clanking of metal, like a couple of sword clankings ... because it's draw steel ... when it's the ally's turn to
// choose something, it needs to play some sound ... So that would give us a lot more information to go off
// auditorily." He picked each by ear: combat B, allies' turn A, taking a turn A, ending a turn C. The take-turn bell is
// for heroes only (his ruling the same day); a monster's turn starting is quiet, though its end is still heard.
//
// Every page works them out from the fight's state as it changes, so everyone at the table hears the same thing with
// nothing extra sent. The files are in assets/sounds/ (its README says what each is made of). Off for a page with
// localStorage vttMoveSounds = "off", like the move sounds, and as loud as the page's 'vtt-sound-volume' (the slider
// in the Table's S menu). `level` is how much of itself each file is played at, so all four, and the move sounds,
// are heard about as loud as each other (tools/sound-levels.cjs measures them).
import { soundGain } from '../../../board3d/quality.mjs';

export const TURN_SOUNDS = {
  combat: { file: 'combat-start.wav', seconds: 1.6, level: 0.53 }, // a sword drawn, then two clangs
  choose: { file: 'allies-choose.wav', seconds: 0.9, level: 0.71 }, // two bell notes going up
  turn: { file: 'turn-taken.wav', seconds: 0.8, level: 1 }, // one low bell
  end: { file: 'turn-ended.wav', seconds: 0.9, level: 0.77 }, // a sword put away
};

const same = (a, b) => (a ?? null) === (b ?? null);

/**
 * What is heard when a fight goes from `before` to `after`, in order. Each is { active, combatant, team, hero }: whether
 * a fight is on, whose turn it is (null while a side is still choosing), which side is up ('ally' or 'enemy'), and
 * whether the one acting is a hero (left out, the side that is up says so).
 */
export function turnSoundsFor(before, after) {
  if (!before || !after) return [];
  const heard = [];
  if (!after.active) return heard; // a fight ending is quiet
  if (!before.active) heard.push('combat');
  const hero = after.hero ?? after.team === 'ally';
  const tookTurn = after.combatant && hero && !same(before.combatant, after.combatant);
  // A turn is over when its creature is no longer the one acting, whether nobody is now or the next one already is.
  if (before.active && before.combatant && !same(before.combatant, after.combatant)) heard.push('end');
  if (tookTurn) heard.push('turn');
  // The allies are newly the ones to choose: nobody is acting, their side is up, and a moment ago that was not so.
  const choosing = (state) => Boolean(state.active && !state.combatant && state.team === 'ally');
  if (choosing(after) && !choosing(before)) heard.push('choose');
  return heard;
}

/**
 * Keeps the last state seen and plays what each change calls for, one after another so two never talk over each other.
 * `play(name, delayMs)` can be given for a test; in a page it plays the files.
 */
export function createTurnSounds({ play = null, now = () => Date.now(), base = null } = {}) {
  let last = null, armed = false, freeAt = 0;
  const players = new Map();
  const off = () => { try { return globalThis.localStorage?.getItem('vttMoveSounds') === 'off'; } catch (error) { return false; } };
  function playFile(name, delayMs) {
    if (typeof Audio === 'undefined' || typeof setTimeout === 'undefined' || off()) return;
    try {
      if (!players.has(name)) { const audio = new Audio(new URL(`../../sounds/${TURN_SOUNDS[name].file}`, base || import.meta.url).href); audio.preload = 'auto'; players.set(name, audio); }
      const audio = players.get(name), volume = Math.max(0, Math.min(1, TURN_SOUNDS[name].level * soundGain()));
      if (!(volume > 0)) return;
      audio.volume = volume;
      // A browser that has not been clicked in yet refuses; that is not an error worth telling anyone about.
      setTimeout(() => { try { audio.currentTime = 0; audio.play()?.catch?.(() => {}); } catch (error) { /* silent */ } }, Math.max(0, delayMs));
    } catch (error) { /* no sound device: nothing is played */ }
  }
  const api = {
    heard: [],
    get armed() { return armed; },
    /** From now on changes are heard. Until then (the page still loading a fight already under way) they are only noted. */
    arm() { armed = true; },
    /** Tell it the fight's state; returns what it played for the change. */
    note(state) {
      const next = { active: Boolean(state?.active), combatant: state?.combatant || null, team: state?.team || null, hero: typeof state?.hero === 'boolean' ? state.hero : null };
      const before = last; last = next;
      if (!armed) return [];
      const names = turnSoundsFor(before, next), at = now();
      for (const name of names) {
        const start = Math.max(at, freeAt);
        (play || playFile)(name, start - at);
        freeAt = start + TURN_SOUNDS[name].seconds * 1000;
        api.heard.push(name); if (api.heard.length > 40) api.heard.shift();
      }
      return names;
    },
  };
  return api;
}
