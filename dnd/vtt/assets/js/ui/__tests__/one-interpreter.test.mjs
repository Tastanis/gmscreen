import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boardConditionDuration } from '../../state/normalize/automation-words.js';
import { confirmedZoneSender } from '../../services/zone-entry-claims.js';

// One interpreter for effects that run with nobody at the controls (November 26, 2026). An area had its own, which
// knew only damage and conditions, read a characteristic by its letter only (the schema writes the whole word, so
// "Reason" added nothing: Zepha's O Flower Aid, O Earth Defend dealt 0), and dropped a condition's amount, damage type
// and riders. An area now runs through the code an aura, a condition rider and a self-resolving trigger run through.

const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
function section(from, to) {
  const start = board.indexOf(from);
  const end = board.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `section ${from}`);
  return board.slice(start, end);
}

function zoneRunner(reply = null) {
  const sent = [];
  const said = [];
  const deps = {
    boardConditionDuration, confirmedZoneSender,
    getActiveSceneId: () => 'scene',
    assertPersistentZoneStillActive() {},
    getActivePersistentZones: () => [],
    flushPendingPlacementSheetSync: async () => {},
    announceZoneTick: (zone, placements, detail) => said.push(detail),
    markPredicateMatches: () => false,
    rollAutomationDiceFormula: () => 0,
    tokenLabel: (placement) => placement?.name || '',
    getPlacementFromStore: () => null,
    changeTokenCounter: () => ({ skipped: true }),
    offerAuraForcedMove() {},
    isGmUser: () => true,
    sendBoardChat: () => Promise.resolve(),
    window: {},
    setTimeout, clearTimeout,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } },
    document: { dispatchEvent(event) {
      sent.push({ type: event.type, ...event.detail.payload });
      if (reply) return event.detail.resolve(reply(event.type, event.detail.payload));
      event.detail.resolve(event.type.endsWith('apply-damage')
        ? { applied: true, name: 'Guard', amount: event.detail.payload.amount }
        : { applied: true, name: 'Guard' });
    } },
  };
  const run = new Function('deps', `with (deps) { ${section('  function dispatchBoardCustom(', '  const rollTraitSheetRequests =')} ${section('  async function applyPersistentZoneEffectsToPlacements(', '  function dispatchAutomationBoardEvent(')}; return applyPersistentZoneEffectsToPlacements; }`)(deps);
  return { run, sent, said };
}
const zone = (effects) => ({ id: 'z', casterId: 'zepha', abilityName: 'O Flower Aid, O Earth Defend', attributeBonuses: { Reason: 3 }, effects });
test('a delayed wall condition keeps its source and failed potency for a later reduction', async () => {
  for (const might of [1,2]) {
    const check = {kind:'potency',attribute:'Might',level:'average',onFail:[{kind:'condition',name:'slowed',duration:'saveEnds'}]};
    const {run,sent} = zoneRunner((event,payload) => {
      if (event.endsWith('check-potency')) {
        assert.equal(payload.threshold,'average');
        assert.equal(payload.sourceStats.reason,3);
        return {passes:might<2,attributeValue:might,threshold:2};
      }
      return {applied:true};
    });
    await run({...zone([check]),abilityName:'Wall of Ice'},guard,'wall',{strict:true,sceneId:'scene'});
    const applied = sent.filter(e=>e.type.endsWith('apply-condition'));
    assert.equal(applied.length,might<2?1:0);
    if (applied.length) {
      assert.equal(applied[0].abilityName,'Wall of Ice');
      assert.deepEqual(applied[0].condition.potency,{attribute:'Might',threshold:2,score:1,actionId:'z'});
    }
  }
});

const guard = [{ id: 'guard', name: 'Guard' }];

test('the center of a persistent zone gives both conditions one save and a link unique to the zone', async () => {
  const { run, sent } = zoneRunner();
  const effects = [
    { kind: 'condition', name: 'other', text: 'Submerged (blinded)', duration: 'saveEnds', link: 'ink' },
    { kind: 'condition', name: 'restrained', duration: 'endOfEncounter', link: 'ink' },
  ];
  for (const id of ['first', 'second']) await run({ ...zone(effects), id }, guard, 'enter', { strict: true, sceneId: 'scene' });
  assert.equal(sent[0].condition.name, 'Submerged (blinded)');
  assert.equal(sent[1].condition.name, 'restrained');
  assert.equal(sent[0].condition.rider.link, sent[1].condition.rider.link);
  assert.notEqual(sent[0].condition.rider.link, sent[2].condition.rider.link);
});

test('Elemental Ferocity returns temporary Stamina only for the new drop it caused', async () => {
  const library = JSON.parse(readFileSync(new URL('../../../../../character_sheet/builder/ability-catalog.json', import.meta.url)));
  const options = library.abilities['fury-elemental-ferocity'].automation.cards[1].options;
  assert.equal(options.length, 7);
  for (const option of options) {
    const watch = option.cards.find(card => card.type === 'trigger');
    assert.equal(watch.expires.whenDying, true);
    assert.equal(watch.match.filter.source, 'enemy');
    const self = { id: 'fury', name: 'Fury' };
    let previous, current;
    const sent = [];
    const deps = {
      getPlacementFromStore: id => id === self.id ? self : guard[0],
      tokenLabel: p => p.name, markPredicateMatches: () => false, rollAutomationDiceFormula: () => 0,
      dispatchAutomationBoardEvent: (type, payload) => {
        sent.push({ type, ...payload });
        return { name: 'Test', amount: payload.amount, previous, current };
      },
    };
    const apply = new Function('deps', `with (deps) { ${section('  async function applyOngoingAutomationEffects(', '  function dispatchAutomationBoardEvent(')} ; return applyOngoingAutomationEffects; }`)(deps);
    for ([previous, current] of [[6, 0], [6, -4], [10, 1], [0, -1], [6, null], [null, 0]]) {
      sent.length = 0;
      await apply({ sourceId: self.id, effects: watch.effects, placements: guard });
      assert.equal(sent[0].damageType, option.id);
      assert.equal(sent[0].amount, 10);
      if (previous === 6 && current != null && current <= 0) {
        assert.deepEqual(sent.map(p => [p.placementId, p.amount, p.allowTempHp]), [['guard', 10, undefined], ['fury', 10, true]]);
      } else assert.equal(sent.length, 1);
    }
  }
});

test('an area adds its caster\'s characteristic, written as the schema writes it', async () => {
  const { run, sent, said } = zoneRunner();
  await run(zone([{ kind: 'damage', amount: 0, attribute: 'Reason', damageType: 'untyped' }]), guard, 'enter');
  assert.deepEqual(sent.map((call) => [call.type, call.placementId, call.sourceId, call.amount]), [['vtt:automation-apply-damage', 'guard', 'zepha', 3]]);
  assert.equal(sent[0].actionKind, undefined, 'an area\'s damage carries what it always carried');
  assert.deepEqual(said, ['Guard takes 3 untyped']);
  const letter = zoneRunner();
  await letter.run(zone([{ kind: 'damage', amount: 2, attribute: 'R', multiplier: 2 }]), guard, 'tick');
  assert.equal(letter.sent[0].amount, 8, '2 + Reason 3 x 2: the letter still works, and so does a multiplier');
});

test('an area\'s condition keeps its amount, damage type and riders', async () => {
  const { run, sent } = zoneRunner();
  await run(zone([{ kind: 'condition', name: 'damageWeakness', duration: 'endOfTurn', amount: 5, damageType: 'fire',
    riders: [{ id: 'burn', when: 'turnEnd', target: 'bearer', effects: [{ kind: 'damage', amount: 1 }] }] }]), guard, 'enter');
  assert.equal(sent[0].type, 'vtt:automation-apply-condition');
  assert.deepEqual([sent[0].condition.name, sent[0].condition.duration, sent[0].condition.amount, sent[0].condition.damageType, sent[0].condition.riders.length],
    ['damageWeakness', 'end-of-turn', 5, 'fire', 1]);
});

test('at a turn\'s start or end an area runs only what can be confirmed; elsewhere it runs what an aura runs', async () => {
  const strict = zoneRunner();
  await assert.rejects(strict.run(zone([{ kind: 'heal', amount: 2 }]), guard, 'turn-start', { strict: true, sceneId: 'scene' }), /manual review/);
  await strict.run(zone([{ kind: 'damage', amount: 2 }, { kind: 'note', text: 'Difficult terrain for enemies.' }]), guard, 'turn-start', { strict: true, sceneId: 'scene' });
  assert.equal(strict.sent.length, 1);
  assert.equal(strict.sent[0].confirmSceneId, 'scene');
  assert.deepEqual(strict.said, ['Guard takes 2, Difficult terrain for enemies.']);
  const loose = zoneRunner();
  await loose.run(zone([{ kind: 'temporaryStamina', amount: 4 }]), guard, 'enter');
  assert.deepEqual([loose.sent[0].type, loose.sent[0].amount, loose.sent[0].allowTempHp], ['vtt:automation-apply-heal', 4, true], 'it used to be skipped in silence');
});

test('Stink Bomb checks the caster potency before weakening only a failed target, with confirmation at both steps', async () => {
  const gas = zone([{ kind: 'potency', attribute: 'Might', level: 'average',
    onFail: [{ kind: 'condition', name: 'weakened', duration: 'saveEnds' }] }]);
  const strict = { strict: true, sceneId: 'scene' };
  for (const passes of [true, false]) {
    const { run, sent } = zoneRunner(type => type.endsWith('potency') ? { passes } : { applied: true });
    await run(gas, guard, 'turn-start', strict);
    assert.equal(sent[0].sourceStats.reason, 3);
    assert.equal(sent[0].threshold, 'average');
    assert.equal(sent.length, passes ? 2 : 1);
    if (passes) assert.deepEqual([sent[1].condition.name, sent[1].condition.duration], ['weakened', 'save-ends']);
    assert.ok(sent.every(command => command.confirmSceneId === 'scene' && command.placementId === 'guard'));
  }
  for (const answer of [{}, null, { passes: false, reason: 'missing-target' }]) {
    const missing = zoneRunner(() => answer);
    await assert.rejects(missing.run(gas, guard, 'turn-start', strict), /potency/);
    assert.equal(missing.sent.length, 1);
    assert.deepEqual(missing.said, []);
  }
  gas.effects[0].onResist = [{ kind: 'heal', amount: 1 }];
  const unsafe = zoneRunner();
  await assert.rejects(unsafe.run(gas, guard, 'turn-start', strict), /manual review/);
  assert.deepEqual(unsafe.sent, []);
});

test('Statue of Power reports only acknowledged surge changes', async () => {
  const statue = zone([{ kind: 'surgeGain', amount: 1 }]);
  const strict = { strict: true, sceneId: 'scene' };
  const ok = zoneRunner(() => ({ name: 'Guard', applied: 1, current: 3 }));
  await ok.run(statue, guard, 'turn-start', strict);
  assert.equal(ok.sent[0].confirmSceneId, 'scene');
  assert.deepEqual(ok.said, ['Guard gains 1 surge']);
  for (const result of [{ skipped: true }, { applied: 1 }, { applied: 0, current: 2 }]) {
    const failed = zoneRunner(() => result);
    await assert.rejects(failed.run(statue, guard, 'turn-start', strict), /surge change/);
    assert.deepEqual(failed.said, []);
  }
});

test('the board has one table of duration words', () => {
  assert.equal(boardConditionDuration('saveEnds'), 'save-ends');
  assert.equal(boardConditionDuration('untilDying'), 'until-dying');
  assert.equal(boardConditionDuration('nonsense'), 'instantaneous');
  assert.equal(boardConditionDuration(undefined, 'end-of-encounter'), 'end-of-encounter');
  assert.equal(board.match(/saveEnds: 'save-ends'/g), null, 'no copy left in the board file');
});
