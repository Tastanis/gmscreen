// Brandon, December 8, 2026: a sound for combat starting (swords, "because it's draw steel"), for the allies' turn
// to choose, for someone taking their turn, and for the end of a turn, heard by everybody.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TURN_SOUNDS, turnSoundsFor, createTurnSounds } from '../turn-sounds.mjs';

const quiet = { active: false, combatant: null, team: null };
const alliesChoose = { active: true, combatant: null, team: 'ally' };
const enemyChoose = { active: true, combatant: null, team: 'enemy' };
const zepha = { active: true, combatant: 'zepha', team: 'ally', hero: true };
const goblin = { active: true, combatant: 'goblin', team: 'enemy', hero: false };

test('each change in a fight has its sound', () => {
  assert.deepEqual(turnSoundsFor(quiet, alliesChoose), ['combat', 'choose'], 'combat starts and the allies are to choose');
  assert.deepEqual(turnSoundsFor(quiet, enemyChoose), ['combat'], 'combat starts with the Director to choose');
  assert.deepEqual(turnSoundsFor(alliesChoose, zepha), ['turn'], 'someone takes their turn');
  assert.deepEqual(turnSoundsFor(zepha, enemyChoose), ['end'], 'a turn ends and the other side is up');
  assert.deepEqual(turnSoundsFor(goblin, alliesChoose), ['end', 'choose'], 'a turn ends and the allies are to choose');
  assert.deepEqual(turnSoundsFor(goblin, zepha), ['end', 'turn'], 'one turn straight into the next');
  // Brandon, December 8: the take-turn bell is for heroes only.
  assert.deepEqual(turnSoundsFor(enemyChoose, goblin), [], 'a monster taking its turn is quiet');
  assert.deepEqual(turnSoundsFor(zepha, goblin), ['end'], 'a hero turn ends as a monster turn starts: only the end is heard');
  assert.deepEqual(turnSoundsFor(alliesChoose, { active: true, combatant: 'zepha', team: 'enemy', hero: true }), ['turn'], 'it goes by who is acting, not which side is marked up');
  assert.deepEqual(turnSoundsFor(enemyChoose, alliesChoose), ['choose'], 'the side to choose changes');
  assert.deepEqual(turnSoundsFor(zepha, zepha), [], 'nothing changed');
  assert.deepEqual(turnSoundsFor(zepha, quiet), [], 'a fight ending is quiet');
  assert.deepEqual(turnSoundsFor(null, zepha), [], 'the first look is quiet');
});

test('a page that opens on a fight under way does not announce it, and sounds never overlap', () => {
  const played = []; let clock = 1000;
  const sounds = createTurnSounds({ play: (name, delay) => played.push([name, delay]), now: () => clock });
  sounds.note(quiet); sounds.note(zepha);
  assert.deepEqual(played, [], 'loading is silent');
  sounds.arm();
  assert.deepEqual(sounds.note(zepha), []);
  assert.deepEqual(sounds.note(alliesChoose), ['end', 'choose']);
  assert.deepEqual(played[0], ['end', 0]);
  assert.equal(played[1][0], 'choose');
  assert.equal(played[1][1], TURN_SOUNDS.end.seconds * 1000, 'the second waits for the first to finish');
  clock += 60000;
  sounds.note(zepha);
  assert.deepEqual(played[2], ['turn', 0], 'later, a sound plays at once');
});

// Brandon, December 8, 2026: "add a sound slider for the extra sounds. Make sure they are all about the same db level
// so that lowering it doesn't lower some too much and others not enough."
test('one volume for every sound, each levelled to be heard as loud as the others', async () => {
  const { soundVolume, soundGain, SOUND_VOLUME_KEY } = await import('../../../../board3d/quality.mjs');
  const store = (value) => ({ getItem: (key) => (key === SOUND_VOLUME_KEY ? value : null) });
  assert.equal(soundVolume(store(null)), 1, 'full until it is turned down');
  assert.equal(soundVolume(store('0.5')), 0.5);
  assert.equal(soundVolume(store('0')), 0, 'all the way down is off');
  assert.equal(soundVolume(store('7')), 1);
  assert.equal(soundGain(store('0.5')), 0.25, 'the slider squared, so each step is heard alike');
  // As measured by tools/sound-levels.cjs: the louder a file, the less of itself it is played at.
  assert.deepEqual(Object.fromEntries(Object.entries(TURN_SOUNDS).map(([name, sound]) => [name, sound.level])), { combat: 0.53, choose: 0.71, turn: 1, end: 0.77 });
  const { LEVEL, RECORDED } = await import('../../../../board3d/move-sounds.mjs');
  for (const name of Object.keys(RECORDED)) assert.ok(LEVEL[name] > 0.3 && LEVEL[name] < 1, `${name} has its level`);
  assert.ok(LEVEL.glass < LEVEL.hit, 'the loud glass is played at less of itself than the quiet thump');
  const moves = readFileSync(new URL('../../../../board3d/move-sounds.mjs', import.meta.url), 'utf8');
  assert.match(moves, /dry\.connect\(limiter\)\.connect\(master\)/, 'the volume comes after the limiter, so it lowers all alike');
  assert.match(moves, /output\(ctx\)\.master\.gain\.value = volume;/);
  const turns = readFileSync(new URL('../turn-sounds.mjs', import.meta.url), 'utf8');
  assert.match(turns, /TURN_SOUNDS\[name\]\.level \* soundGain\(\)/);
});

test('every turn sound is a real file in the site and the board tells the sounds of every change', () => {
  for (const { file } of Object.values(TURN_SOUNDS)) {
    const bytes = readFileSync(new URL(`../../../sounds/${file}`, import.meta.url));
    assert.equal(bytes.subarray(0, 4).toString('latin1'), 'RIFF', `${file} is a sound file`);
    assert.ok(bytes.length > 20000 && bytes.length < 200000, `${file} is a small file`);
  }
  const page = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(page, /function updateCombatModeIndicators\(\) \{\n    turnSounds\.note\(\{ active: combatActive, combatant: activeCombatantId, team: normalizeCombatTeam\(currentTurnTeam\), hero: activeCombatantId \? getCombatantTeam\(activeCombatantId\) === 'ally' : null \}\);/);
});
