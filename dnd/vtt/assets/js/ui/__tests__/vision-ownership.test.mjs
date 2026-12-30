import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveVisionToken,isAlwaysVisibleAlly,playerViewpoints} from '../vision-ownership.js';
import { configurePlayerRoster, PLAYER_CHARACTER_USER_IDS } from '../../state/normalize/map-levels.js';
import { normalizePlacements } from '../../state/normalize/placements.js';

test('3D sight and camera use the projected player association, even in a read-only preview without roster data', () => {
  const pc = { id: 'primary', name: 'Pippa' };
  const duplicate = { id: 'duplicate', name: 'player6', profileId: 'player6' };
  const ctx = { user: { name: 'Player6' }, placements: [duplicate, pc] };
  const views = assigned => playerViewpoints({ ...ctx, sceneConfig: { pcTokenAssociations: { player6: assigned } } });
  assert.deepEqual(views('primary'), [pc]);
  assert.deepEqual(views(null), []);
  assert.deepEqual(views('removed'), []);
  ctx.placements = [{ ...pc, hidden: true }, duplicate];
  assert.deepEqual(views('primary'), []);
  assert.deepEqual(playerViewpoints({ ...ctx, isGM: true }), []);
});

test('older scenes link renamed and newly added players by roster or sheet metadata without borrowing another token', t => {
  const roster = PLAYER_CHARACTER_USER_IDS, oldConfig = globalThis.vttConfig;
  t.after(() => {
    configurePlayerRoster(roster);
    if (oldConfig === undefined) delete globalThis.vttConfig;
    else globalThis.vttConfig = oldConfig;
  });
  configurePlayerRoster(['cal', 'zepha', 'sharon', 'indigo', 'player6', 'player23']);
  globalThis.vttConfig = { playerAliases: {player6: ['player6', 'pippa'], player23: ['player23', 'kai storm']} };
  const party = ['Cal', 'Zepha', 'Sharon', 'Indigo', 'Pippa', 'Kai-Storm'].map((name, i) => ({id: 'p' + i, name}));
  const views = (name, placements = party) => playerViewpoints({ user: {name}, placements });
  for (const [i, id] of PLAYER_CHARACTER_USER_IDS.entries()) assert.deepEqual(views(id), [party[i]]);
  const linked = { ...party[4], name: 'Borrowed look', metadata: { profileId: 'player6' } };
  const normalized = normalizePlacements({scene: [{...linked, column: 0, row: 0, imageUrl: '/hero.png'}]}).scene;
  assert.equal(views('player6', normalized)[0]?.id, linked.id);
  assert.deepEqual(views('player6', [
    { name: 'Pippa', profileId: 'cal' }, { name: 'Pippa', monsterId: 'npc' },
    { name: 'Pippa', metadata: { testDummy: {} } }, { name: 'Pippa and Cal' }, {name: 'Pippas'}
  ]), []);
  assert.deepEqual(views('player6', [party[4], linked]), [linked]);
  assert.deepEqual(views('player6', [{id: 'old', characterProfileId: 'Player6'}]).map(p => p.id), ['old']);
  assert.deepEqual(views('', party), []);
});
const tokens=[{id:'pc',profileId:'cal'},{id:'summon',visionOwners:['cal']},{id:'enemy',team:'enemy'}];
test('player selection grants sight only through their owned or linked token',()=>{
 const c={userId:'cal',followId:'pc'};
 assert.equal(resolveVisionToken(tokens,{...c,selectedIds:['summon']}).id,'summon');
 assert.equal(resolveVisionToken(tokens,{...c,selectedIds:['enemy']}).id,'pc');
 assert.equal(resolveVisionToken(tokens,{userId:'cal'}).id,'summon');
 assert.equal(resolveVisionToken(tokens,{userId:'nobody'}),null);
});
test('GM has an unrestricted overview without a single selected token',()=>{
 assert.equal(resolveVisionToken(tokens,{isGM:true}),null);
 assert.equal(resolveVisionToken(tokens,{isGM:true,selectedIds:['enemy']}).id,'enemy');
});
test('owned tokens and allies remain visible without granting every player their sight',()=>{
 assert.equal(isAlwaysVisibleAlly(tokens[0]),true);assert.equal(isAlwaysVisibleAlly(tokens[1]),true);
 assert.equal(isAlwaysVisibleAlly(tokens[2]),false);
 assert.equal(isAlwaysVisibleAlly({team:'ally'}),false);
 assert.equal(resolveVisionToken(tokens,{userId:'sharon',selectedIds:['summon']}),null);
});

test('player retains the last owned viewpoint after deselection, but not after ownership revocation',()=>{
 assert.equal(resolveVisionToken(tokens,{userId:'cal',followId:'pc',lastId:'summon'}).id,'summon');
 assert.equal(resolveVisionToken(tokens,{userId:'sharon',followId:'pc',lastId:'summon'}).id,'pc');
});
