import test from 'node:test';
import assert from 'node:assert/strict';
import { createTokenMovementRuntime } from '../token-movement-runtime.js';
import { rebasePlacementPatch } from '../placement-rebase.js';
import { changedRoutePrompt } from '../movement-review.js';

const hp = (current, max = 30) => ({ current: String(current), max: String(max) });
const hero = { id: 'hero', row: 3, column: 4, hp: hp(20), _entityRevision: 1 };
const op = (patch, extra = {}) => ({ type: 'placement.update', sceneId: 's', placementId: 'hero', patch, ...extra });
const snapshot = (token, revision = token._entityRevision) => ({ revision, state: { placements: { s: { hero: token } } } });
const reply = (body, status = 200) => ({ status, ok: status === 200, json: async () => body });
function client(send, extras = {}) {
  return createTokenMovementRuntime({
    enabled: true, placementsEnabled: true, commandsEndpoint: '/commands', eventsEndpoint: '/events', snapshotEndpoint: '/snapshot',
    windowRef: {}, ...extras,
    fetchImpl: async (url, options) => {
      if (url === '/snapshot') return reply({ success: true, snapshot: snapshot(hero) });
      assert.equal(url, '/commands');
      return send(JSON.parse(options.body));
    },
  });
}
const accepted = (command, revision) => reply({ success: true, event: {
  type: 'placement.batchApplied', revision, operationId: command.operationId, serverTime: revision, payload: { mutations: [] },
} });
const conflict = token => reply({ success: false, error: 'entity_revision_mismatch', snapshot: snapshot({ ...token, _entityRevision: 2 }) }, 409);

test('two equally sized hits use the latest temporary pool, maximum, floors and overlays', () => {
  const hit = { mode: 'damage', amount: 3 };
  const start = { ...hero, tempStamina: 4 };
  const current = { ...hero, tempStamina: 1, overlays: { icon: 'new' } };
  const { patch } = rebasePlacementPatch(start, current, { tempStamina: 1 }, hit);
  assert.deepEqual(patch, { hp: hp(18), tempStamina: null, overlays: { icon: 'new', hitPoints: { value: hp(18) } } });
  const guarded = { ...hero, hp: hp(2), conditions: [{ rider: { type: 'staminaFloor', amount: 1 } }] };
  assert.equal(rebasePlacementPatch(start, guarded, { hp: hp(17) }, hit).patch.hp.current, '1');
  assert.equal(rebasePlacementPatch(start, guarded, { hp: hp(17) }, { ...hit, ignoreFloor: true }).patch.hp.current, '-1');
  assert.deepEqual(rebasePlacementPatch(hero, { ...hero, hp: hp(10, 14) }, { hp: hp(29) }, { mode: 'heal', amount: 9 }).patch.hp, hp(14, 14));
  const temp = rebasePlacementPatch(hero, { ...hero, tempStamina: 9 }, { tempStamina: 4 }, { mode: 'temp', amount: 4 });
  assert.equal(Object.hasOwn(temp.patch, 'tempStamina'), false, 'a smaller new pool cannot replace a larger one');
});

test('combining a hit with display changes keeps both edits and detects a setting conflict', () => {
  const start = { ...hero, overlays: { hitPoints: { value: hp(20), visible: true }, name: 'shown' } };
  const current = { ...hero, hp: hp(15), overlays: { hitPoints: { value: hp(15), visible: true, color: 'red' }, name: 'hidden' } };
  const patch = { hp: hp(15), overlays: { hitPoints: { value: hp(15), visible: false }, name: 'shown' } };
  const intent = { mode: 'damage', amount: 5 };
  assert.deepEqual(rebasePlacementPatch(start, current, patch, intent).patch.overlays,
    { hitPoints: { value: hp(10), visible: false, color: 'red' }, name: 'hidden' });
  assert.equal(rebasePlacementPatch(start, current, { ...patch, overlays: { ...patch.overlays, name: 'short' } }, intent), null);
  assert.equal(rebasePlacementPatch(start, current, { hp: hp(18, 32) }), null, 'a maximum edit is never guessed to be damage');
});

test('concurrent effects sharing a source and duration survive replay and can be removed separately', () => {
  const defense = {name:'hiddenEffect', hidden:true, sourceId:'hero', duration:{type:'end-of-turn'}, rider:{modifier:'doubleBane'}};
  const resist = {...defense, rider:{modifier:'doubleEdge'}};
  const other = {name:'bleeding'};
  const replay = (was, now, desired) => rebasePlacementPatch({conditions:was},{conditions:now},{conditions:desired}).patch.conditions;
  assert.deepEqual(replay([], [defense], [defense,resist]), [defense,resist]);
  assert.deepEqual(replay([defense], [defense,other], [defense,resist]), [defense,other,resist]);
  assert.deepEqual(replay([defense,resist], [defense,resist,other], [resist]), [resist,other]);
  assert.deepEqual(replay([defense], [other], [defense,resist]), [other,resist]);
});

test('movement review describes changed start, destination and cost and ignores a rename', () => {
  const move = { placementId: 'hero', column: 8, row: 3 };
  const cost = route => route.at(-1).column - route[0].column;
  const prompt = latest => changedRoutePrompt([move], { hero }, { hero: { ...hero, ...latest } }, cost);
  assert.equal(prompt({ name: 'Renamed' }), '');
  assert.match(prompt({ name: 'Pilot', column: 6 }), /Pilot moved from \(4, 3\) to \(6, 3\).*Destination \(8, 3\).*cost changed from 4 to 2/);
  assert.match(prompt({ flightHeight: 2 }), /starting height or floor changed/);
});

test('two directors hitting for 5 both count, but typing a total remains absolute', async () => {
  for (const mode of ['damage', 'set']) {
    const commands = [];
    const runtime = client(cmd => {
      commands.push(cmd);
      return commands.length === 1 ? conflict({ ...hero, hp: hp(15) }) : accepted(cmd, 3);
    });
    const result = await runtime.submitPlacementOps([op({ hp: hp(15) }, { staminaIntent: { mode, amount: 5 } })]);
    const last = commands[1].payload.actions[0];
    assert.equal(last.entityRevision, 2);
    assert.equal(last.patch.hp.current, mode === 'damage' ? '10' : '15');
    assert.equal(result.staminaChanges[0].before, '15');
    assert.equal('staminaIntent' in last || 'staminaIntent' in last.patch, false);
    runtime.stop();
  }
});

test('queued updates include an intervening poll and reject a conflicting absolute edit before dispatch', async () => {
  for (const mode of ['damage', 'set']) {
    let release, started;
    const held = new Promise(resolve => { release = resolve; });
    const sent = new Promise(resolve => { started = resolve; });
    const commands = [];
    const runtime = client(async cmd => {
      commands.push(cmd);
      if (commands.length === 1) { started(); await held; return accepted(cmd, 3); }
      return accepted(cmd, 4);
    });
    await runtime.start();
    const first = runtime.submitPlacementOps([{ ...op({ name: 'Ready' }), placementId: 'unrelated' }]);
    await sent;
    const second = runtime.submitPlacementOps([op({ hp: hp(15) }, { staminaIntent: { mode, amount: 5 } })]);
    await runtime.__testing.eventStream.ingest({
      type: 'placement.batchApplied', revision: 2, operationId: 'other', sceneId: 's', serverTime: 2,
      payload: { mutations: [{ kind: 'upsert', sceneId: 's', placementId: 'hero', entityRevision: 2,
        placement: { ...hero, hp: hp(17), _entityRevision: 2 } }] },
    });
    release();
    await first;
    if (mode === 'damage') {
      await second;
      assert.deepEqual(commands[1].payload.actions[0].patch.hp, hp(12));
    } else {
      await assert.rejects(second, /same fields/);
      assert.equal(commands.length, 1);
    }
    runtime.stop();
  }
});

test('a poll started before an uncertain save cannot release queued changes without fresh recovery', async () => {
  const earlier = Promise.withResolvers();
  const writes = [];
  let reads = 0;
  const runtime = createTokenMovementRuntime({
    enabled: true, placementsEnabled: true, commandsEndpoint: '/commands', eventsEndpoint: '/events', snapshotEndpoint: '/snapshot',
    windowRef: {},
    fetchImpl: async (url, options) => {
      if (url === '/snapshot') return reply({ success: true, snapshot: snapshot(hero) });
      if (url.startsWith('/events?')) {
        reads++;
        if (reads === 1) return earlier.promise;
        if (reads === 2) return reply({ success: false, error: 'Read failed' }, 503);
        return reply({ success: true, recovery: { mode: 'snapshot', snapshot: snapshot({ ...hero, hp: hp(15), _entityRevision: 2 }) } });
      }
      writes.push(JSON.parse(options.body));
      if (writes.length <= 2) return reply({ success: false, error: 'Reply lost' }, 503);
      return accepted(writes.at(-1), 3);
    },
  });
  const damage = () => runtime.submitPlacementOps([op({ hp: hp(15) }, { staminaIntent: { mode: 'damage', amount: 5 } })]);
  try {
    await runtime.start();
    const poll = runtime.recover();
    const lost = assert.rejects(damage(), error => error.unconfirmed);
    const blocked = assert.rejects(damage(), /Read failed/);
    await lost;
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(writes.length, 2);
    assert.equal(writes[0].operationId, writes[1].operationId);
    earlier.resolve(reply({ success: true, recovery: { mode: 'events', fromRevision: 1, revision: 1, events: [] } }));
    await Promise.all([poll, blocked]);
    assert.equal(writes.length, 2, 'no conflicting write was sent after the failed recovery');
    await damage();
    assert.equal(reads, 3);
    assert.equal(writes.length, 3);
    assert.equal(writes[2].payload.actions[0].entityRevision, 2);
    assert.deepEqual(writes[2].payload.actions[0].patch.hp, hp(10));
  } finally { runtime.stop(); }
});

test('a move from a changed origin needs a choice and cannot reuse the old path', async () => {
  for (const allow of [false, true]) {
    const commands = [], choices = [];
    const runtime = client(cmd => {
      commands.push(cmd);
      if (commands.length === 1) return conflict({ ...hero, column: 5 });
      return reply({ success: true, event: { type: 'token.moved', sceneId: 's', entityId: 'hero',
        operationId: cmd.operationId, revision: 3, entityRevision: 3, serverTime: 3, payload: { column: 3, row: 3 } } });
    }, { confirmChangedMove: choice => { choices.push(choice); return allow; } });
    await runtime.start();
    const move = runtime.submitMoves('s', [{ placementId: 'hero', column: 3, row: 3, path: [{ column: 4, row: 3 }] }]);
    if (allow) {
      await move;
      assert.deepEqual(commands[1].payload.path, []);
      assert.equal(commands[1].entityRevision, 2);
    } else {
      await assert.rejects(move, error => error.moveCancelled);
      assert.equal(commands.length, 1);
      assert.equal(runtime.getEffectivePlacement('s','hero').column, 5);
    }
    assert.equal(choices.length, 1);
    assert.deepEqual([choices[0].origin.column, choices[0].confirmed.column], [4, 5]);
    runtime.stop();
  }
});
