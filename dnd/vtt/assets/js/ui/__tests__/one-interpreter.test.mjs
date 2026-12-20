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

function zoneRunner() {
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
      event.detail.resolve(event.type.endsWith('apply-damage')
        ? { applied: true, name: 'Guard', amount: event.detail.payload.amount }
        : { applied: true, name: 'Guard' });
    } },
  };
  const run = new Function('deps', `with (deps) { ${section('  function dispatchBoardCustom(', '  const rollTraitSheetRequests =')} ${section('  async function applyPersistentZoneEffectsToPlacements(', '  function dispatchAutomationBoardEvent(')}; return applyPersistentZoneEffectsToPlacements; }`)(deps);
  return { run, sent, said };
}
const zone = (effects) => ({ id: 'z', casterId: 'zepha', abilityName: 'O Flower Aid, O Earth Defend', attributeBonuses: { Reason: 3 }, effects });
const guard = [{ id: 'guard', name: 'Guard' }];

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

test('the board has one table of duration words', () => {
  assert.equal(boardConditionDuration('saveEnds'), 'save-ends');
  assert.equal(boardConditionDuration('untilDying'), 'until-dying');
  assert.equal(boardConditionDuration('nonsense'), 'instantaneous');
  assert.equal(boardConditionDuration(undefined, 'end-of-encounter'), 'end-of-encounter');
  assert.equal(board.match(/saveEnds: 'save-ends'/g), null, 'no copy left in the board file');
});
