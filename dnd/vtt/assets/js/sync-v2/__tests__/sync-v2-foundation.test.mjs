import test from 'node:test';
import assert from 'node:assert/strict';

import { createChangeRouter } from '../change-router.js';
import { createCommandClient } from '../command-client.js';
import { createEntityStore } from '../entity-store.js';
import { reduceCanonicalEvent } from '../event-reducer.js';
import { createEventStream, createPusherEventTransport } from '../event-stream.js';
import { createMultiplayerFaultHarness } from '../testing/multiplayer-fault-harness.js';

test('player association projection replaces unavailable primary without rewriting canonical revisions', () => {
  const initial = { revision: 0, state: { sceneConfig: { scene: { _revision: 4, pcTokenAssociations: {cal:'visible-copy'} } } } };
  const event = { type:'placement.batchApplied', revision:1, operationId:'association-hide', payload:{mutations:[],viewerPcAssociations:{scene:{cal:null}}} };
  const result = reduceCanonicalEvent(initial, event);
  assert.equal(result.status, 'applied');
  assert.equal(result.snapshot.state.sceneConfig.scene.pcTokenAssociations.cal, null);
  assert.equal(result.snapshot.state.sceneConfig.scene._revision, 4);
  assert.equal(result.changeSet.levels, true);
  assert.equal(initial.state.sceneConfig.scene.pcTokenAssociations.cal, 'visible-copy');
  const unchanged = reduceCanonicalEvent(result.snapshot, {...event, revision:2, operationId:'association-repeat'});
  assert.equal(unchanged.changeSet.levels, false);
});

function shadowEvent(revision, operationId, payload = {}) {
  return {
    revision,
    operationId,
    type: 'shadow.observed',
    actorId: 'GM',
    sceneId: 'scene-1',
    entityId: null,
    entityRevision: null,
    payload,
    serverTime: 1000 + revision,
  };
}

test('floor replacement applies cleaned viewer state in the same canonical event', () => {
  const initial = { revision: 3, state: { sceneConfig: { scene: { _revision: 2,
    mapLevels: { levels: [{ id: 'upper' }] }, userLevelState: { cal: { levelId: 'upper' }, gm: { levelId: 'upper' } },
  } } } };
  const result = reduceCanonicalEvent(initial, { ...shadowEvent(4, 'hide-upper'), type: 'levels.replaced',
    sceneId: 'scene', entityRevision: 3, payload: { mapLevels: { levels: [] },
      userLevelState: { cal: { levelId: 'level-0', source: 'manual' } } },
  });
  assert.equal(result.snapshot.state.sceneConfig.scene.userLevelState.cal.levelId, 'level-0');
  assert.equal(result.snapshot.state.sceneConfig.scene.userLevelState.gm, undefined, 'Projected GM hidden view cannot linger in the player store.');
  assert.equal(result.changeSet.levels, true);
  assert.equal(initial.state.sceneConfig.scene.userLevelState.cal.levelId, 'upper');
});

test('canonical reducer applies an acknowledgement/broadcast operation only once', () => {
  const initial = { revision: 0, state: {}, appliedOperationIds: [] };
  const first = reduceCanonicalEvent(initial, shadowEvent(1, 'operation-1', { value: 1 }));
  assert.equal(first.status, 'applied');
  assert.equal(first.snapshot.revision, 1);
  assert.equal(first.snapshot.state.shadow.observations.length, 1);

  const duplicate = reduceCanonicalEvent(
    first.snapshot,
    shadowEvent(1, 'operation-1', { value: 999 })
  );
  assert.equal(duplicate.status, 'duplicate');
  assert.deepEqual(duplicate.snapshot, first.snapshot);
});

test('floor deletion reduces token relocation and viewer cleanup atomically', () => {
  const result = reduceCanonicalEvent({ revision: 0, state: { placements: { scene: {
    hero: { id: 'hero', levelId: 'upper', _entityRevision: 0 },
  } } } }, { ...shadowEvent(1, 'delete-occupied-floor'), type: 'levels.replaced', sceneId: 'scene', entityRevision: 1,
    payload: { mapLevels: { levels: [] }, userLevelState: { cal: { levelId: 'level-0' } }, mutations: [{
      kind: 'upsert', sceneId: 'scene', placementId: 'hero', entityRevision: 1,
      placement: { id: 'hero', levelId: 'level-0', _movementUndo: [] },
    }] },
  });
  assert.equal(result.snapshot.state.placements.scene.hero.levelId, 'level-0');
  assert.equal(result.snapshot.state.sceneConfig.scene.userLevelState.cal.levelId, 'level-0');
  assert.deepEqual(result.changeSet.placements.updated, ['hero']);
  assert.equal(result.changeSet.levels, true);
});

test('floor deletion removes scoped content even when a projected client never received an entity', () => {
  const initial = { revision: 0, state: { drawings: { scene: { removed: { id: 'removed' }, kept: { id: 'kept' } } },
    templates: { other: { kept: { id: 'kept' } } }, sceneConfig: { scene: { fogOfWar: { byLevel: { upper: {} } } } } } };
  const result = reduceCanonicalEvent(initial, { ...shadowEvent(1, 'delete-floor-content'), type: 'levels.replaced', sceneId: 'scene', entityRevision: 1,
    payload: { mapLevels: { levels: [] }, fogOfWar: { byLevel: {} },
      removedContent: [{ domain: 'drawings', id: 'removed' }, { domain: 'templates', id: 'unseen' }] },
  });
  assert.deepEqual(Object.keys(result.snapshot.state.drawings.scene), ['kept']);
  assert.ok(result.snapshot.state.templates.other.kept);
  assert.deepEqual(result.snapshot.state.sceneConfig.scene.fogOfWar.byLevel, {});
  assert.equal(result.changeSet.drawings, true);
  assert.equal(result.changeSet.templates, true);
  assert.equal(result.changeSet.fog, true);
  assert.ok(initial.state.drawings.scene.removed);
});

test('floor reveal restores projected entities at their original revisions', () => {
  const result = reduceCanonicalEvent({ revision: 0, state: {} }, {
    ...shadowEvent(1, 'reveal-floor'), type: 'levels.replaced', sceneId: 'scene', entityRevision: 1,
    payload: { mapLevels: { levels: [{ id: 'upper' }] },
      mutations: [{ kind: 'upsert', sceneId: 'scene', placementId: 'hero', entityRevision: 0,
        projectionOnly: true, placement: { id: 'hero', levelId: 'upper' } }],
      revealedContent: [{ domain: 'templates', id: 'circle', entry: { id: 'circle', _entityRevision: 4 } }],
    },
  });
  assert.equal(result.snapshot.state.placements.scene.hero._entityRevision, 0);
  assert.equal(result.snapshot.state.templates.scene.circle._entityRevision, 4);
  assert.deepEqual(result.changeSet.placements.added, ['hero']);
  assert.equal(result.changeSet.templates, true);
});

test('entity store refuses revision decrease even for a recovery snapshot', () => {
  const store = createEntityStore({
    revision: 5,
    state: { marker: 'confirmed' },
  });
  const result = store.replaceSnapshot(
    { revision: 4, state: { marker: 'stale' } },
    { authoritative: true, source: 'recovery' }
  );
  assert.equal(result.applied, false);
  assert.equal(result.reason, 'revision_decrease');
  assert.equal(store.getRevision(), 5);
  assert.equal(store.getSnapshot().state.marker, 'confirmed');
  assert.throws(
    () => store.commit(
      { revision: 5, state: { marker: 'same-revision-write' } },
      { revision: 5 }
    ),
    /advance exactly one revision/
  );
});

test('remaining board domains reduce independently without a snapshot change set', () => {
  let snapshot = {
    revision: 0,
    state: {
      placements: { 'scene-1': { token: { id: 'token', column: 1, row: 1 } } },
      templates: { 'scene-1': {} },
      drawings: { 'scene-1': {} },
      sceneConfig: { 'scene-1': { _revision: 0 } },
      routing: { _revision: 0 },
    },
    appliedOperationIds: [],
  };
  const placementBranch = snapshot.state.placements;
  const events = [
    {
      revision: 1, operationId: 'template-1', type: 'template.updated',
      sceneId: 'scene-1', entityId: 'template-1', entityRevision: 1,
      payload: { template: { id: 'template-1', shape: 'circle' } },
    },
    {
      revision: 2, operationId: 'drawing-1', type: 'drawing.updated',
      sceneId: 'scene-1', entityId: 'drawing-1', entityRevision: 1,
      payload: { drawing: { id: 'drawing-1', points: [[0, 0], [1, 1]] } },
    },
    {
      revision: 3, operationId: 'fog-1', type: 'fog.replaced',
      sceneId: 'scene-1', entityRevision: 1,
      payload: { fogOfWar: { byLevel: { 'level-0': { enabled: true } } } },
    },
    {
      revision: 4, operationId: 'grid-1', type: 'grid.changed',
      sceneId: 'scene-1', entityRevision: 2,
      payload: { grid: { size: 72, visible: true } },
    },
    {
      revision: 5, operationId: 'ping-1', type: 'ping.added',
      sceneId: 'scene-1', entityId: 'ping-1',
      payload: { ping: { id: 'ping-1', x: 0.5, y: 0.5 } },
    },
  ];
  const expectedKeys = ['templates', 'drawings', 'fog', 'grid', 'pings'];
  events.forEach((event, index) => {
    const reduced = reduceCanonicalEvent(snapshot, event);
    assert.equal(reduced.status, 'applied');
    assert.equal(reduced.changeSet[expectedKeys[index]], true);
    assert.equal(reduced.changeSet.snapshot, undefined);
    assert.strictEqual(reduced.snapshot.state.placements, placementBranch);
    snapshot = reduced.snapshot;
  });
  assert.equal(snapshot.state.sceneConfig['scene-1'].grid.size, 72);
  assert.equal(snapshot.state.pings['ping-1'].x, 0.5);
});

test('token movement reducer returns a one-token change set without broad domains', () => {
  const initial = {
    revision: 4,
    state: {
      placements: {
        'scene-1': {
          'token-1': { column: 1, row: 1, _entityRevision: 8 },
          'token-2': { column: 9, row: 9, _entityRevision: 2 },
        },
      },
      sceneConfig: {
        'scene-1': { _revision: 2, userLevelState: {} },
      },
    },
  };
  const result = reduceCanonicalEvent(initial, {
    revision: 5,
    operationId: 'move-token-1',
    type: 'token.moved',
    sceneId: 'scene-1',
    entityId: 'token-1',
    entityRevision: 9,
    payload: { column: 2, row: 3 },
  });

  assert.equal(result.status, 'applied');
  assert.deepEqual(result.changeSet.placements.updated, ['token-1']);
  assert.equal(result.changeSet.combat, false);
  assert.equal(result.changeSet.fog, false);
  assert.equal(result.changeSet.templates, false);
  assert.equal(result.changeSet.drawings, false);
  assert.deepEqual(
    result.snapshot.state.placements['scene-1']['token-2'],
    initial.state.placements['scene-1']['token-2']
  );
});

test('placement batch reducer applies add and patch as one revision', () => {
  const initial = {
    revision: 10,
    state: {
      placements: {
        'scene-1': {
          'token-1': { id: 'token-1', stamina: 20, _entityRevision: 4 },
        },
      },
    },
  };
  const result = reduceCanonicalEvent(initial, {
    revision: 11,
    operationId: 'placement-batch-1',
    type: 'placement.batchApplied',
    payload: {
      mutations: [
        {
          kind: 'upsert',
          sceneId: 'scene-1',
          placementId: 'token-1',
          entityRevision: 5,
          placement: { id: 'token-1', stamina: 12 },
        },
        {
          kind: 'upsert',
          sceneId: 'scene-1',
          placementId: 'token-2',
          entityRevision: 1,
          placement: { id: 'token-2', stamina: 8 },
        },
      ],
      userLevelMutations: [{
        sceneId: 'scene-1',
        userId: 'zepha',
        entry: {
          levelId: 'upper',
          source: 'token',
          tokenId: 'token-1',
          updatedAt: 1234,
        },
        sceneConfigRevision: 3,
      }],
    },
  });
  assert.equal(result.status, 'applied');
  assert.deepEqual(result.changeSet.placements.updated, ['token-1']);
  assert.deepEqual(result.changeSet.placements.added, ['token-2']);
  assert.equal(result.snapshot.state.placements['scene-1']['token-1'].stamina, 12);
  assert.deepEqual(
    result.snapshot.state.sceneConfig['scene-1'].userLevelState.zepha,
    {
      levelId: 'upper',
      source: 'token',
      tokenId: 'token-1',
      updatedAt: 1234,
    },
  );
  assert.equal(result.snapshot.state.sceneConfig['scene-1']._revision, 3);
  assert.equal(result.changeSet.levels, true);
  assert.equal(result.changeSet.combat, false);
  assert.equal(result.changeSet.fog, false);
});

test('combat transition reducer replaces only the scene combat record', () => {
  const initial = {
    revision: 20,
    state: {
      combat: {
        'scene-1': { active: true, round: 1, activeCombatantId: 'old-token' },
        'scene-2': { active: false, round: 0 },
      },
      fog: { 'scene-1': { enabled: true } },
    },
  };
  const combat = {
    active: true,
    round: 1,
    activeCombatantId: 'token-1',
    completedCombatantIds: [],
    currentTeam: 'ally',
    sequence: 4,
  };
  const result = reduceCanonicalEvent(initial, {
    revision: 21,
    operationId: 'combat-turn-started',
    type: 'combat.transitioned',
    actorId: 'player-a',
    sceneId: 'scene-1',
    payload: {
      combat,
      transition: { type: 'turn.start', combatantId: 'token-1' },
    },
  });

  assert.equal(result.status, 'applied');
  assert.equal(result.changeSet.combat, true);
  assert.deepEqual(result.changeSet.placements, { added: [], updated: [], removed: [] });
  assert.equal(result.changeSet.fog, false);
  assert.deepEqual(result.snapshot.state.combat['scene-1'], combat);
  assert.deepEqual(result.snapshot.state.combat['scene-2'], initial.state.combat['scene-2']);
  assert.deepEqual(result.snapshot.state.fog, initial.state.fog);
});

test('event stream buffers a gap and deterministically replays missing events', async () => {
  const store = createEntityStore();
  const routed = [];
  const stream = createEventStream({
    store,
    changeRouter: createChangeRouter({
      shadow: (changeSet) => routed.push(changeSet.revision),
    }),
    recoveryClient: {
      recoverAfter: async (revision) => {
        assert.equal(revision, 0);
        return {
          mode: 'events',
          fromRevision: revision,
          revision: 2,
          events: [
            shadowEvent(1, 'operation-1'),
            shadowEvent(2, 'operation-2'),
          ],
        };
      },
    },
  });

  const result = await stream.ingest(shadowEvent(2, 'operation-2'), 'pusher');
  assert.equal(result.status, 'buffered');
  assert.equal(store.getRevision(), 2);
  assert.deepEqual(stream.getBufferedRevisions(), []);
  assert.deepEqual(routed, [1, 2]);
});

test('three clients converge through reorder, duplicate, disconnect, and recovery', async () => {
  const harness = createMultiplayerFaultHarness();
  const canonicalEvents = [
    shadowEvent(1, 'operation-1', { step: 1 }),
    shadowEvent(2, 'operation-2', { step: 2 }),
    shadowEvent(3, 'operation-3', { step: 3 }),
  ];
  const clients = new Map();
  const deliveries = [];

  for (const id of ['gm', 'player-a', 'player-b']) {
    const store = createEntityStore();
    const stream = createEventStream({
      store,
      recoveryClient: {
        recoverAfter: async (revision) => ({
          mode: 'events',
          fromRevision: revision,
          revision: 3,
          events: canonicalEvents.filter((event) => event.revision > revision),
        }),
      },
    });
    clients.set(id, { store, stream });
    harness.registerClient(id, ({ payload }) => {
      deliveries.push(stream.ingest(payload, 'fault-harness'));
    });
  }

  harness.setConnected('player-b', false);
  harness.broadcast({
    from: 'server',
    payload: canonicalEvents[0],
    includeSender: true,
    planByRecipient: {
      gm: { duplicates: 2 },
      'player-a': { delayTicks: 3 },
    },
  });
  harness.broadcast({
    from: 'server',
    payload: canonicalEvents[1],
    includeSender: true,
    planByRecipient: {
      'player-a': { delayTicks: 0 },
    },
  });
  harness.drain();
  await Promise.all(deliveries.splice(0));

  harness.setConnected('player-b', true);
  await clients.get('player-b').stream.recover();
  await clients.get('gm').stream.ingest(canonicalEvents[2], 'acknowledgement');
  await clients.get('player-a').stream.ingest(canonicalEvents[2], 'pusher');
  await clients.get('player-b').stream.ingest(canonicalEvents[2], 'pusher');

  const snapshots = Array.from(clients.values()).map(({ store }) => store.getSnapshot());
  assert.equal(snapshots.every((snapshot) => snapshot.revision === 3), true);
  assert.deepEqual(snapshots[1].state, snapshots[0].state);
  assert.deepEqual(snapshots[2].state, snapshots[0].state);
});

test('command acknowledgements and duplicate Pusher delivery share one reducer', async () => {
  const store = createEntityStore();
  const stream = createEventStream({ store });
  const event = shadowEvent(1, 'operation-command', { source: 'ack' });
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      success: true,
      idempotent: false,
      event,
    }),
  });
  const client = createCommandClient({
    endpoint: '/api/v2/commands.php',
    eventStream: stream,
    fetchImpl,
    getRevision: () => store.getRevision(),
    operationIdFactory: () => 'operation-command',
  });

  const submitted = await client.submit('shadow.observe', { source: 'ack' });
  assert.equal(submitted.applyResult.status, 'applied');
  assert.equal(store.getRevision(), 1);
  assert.equal((await stream.ingest(event, 'pusher')).status, 'duplicate');
  assert.equal(store.getSnapshot().state.shadow.observations.length, 1);
  assert.equal(client.pendingCommands.get('operation-command').status, 'acknowledged');
});

test('ambiguous command transport failure retries the same operation id exactly once', async () => {
  const store = createEntityStore();
  const stream = createEventStream({ store });
  const event = shadowEvent(1, 'operation-retry', { source: 'retry' });
  const bodies = [];
  let attempt = 0;
  const client = createCommandClient({
    endpoint: '/api/v2/commands.php',
    eventStream: stream,
    getRevision: () => store.getRevision(),
    operationIdFactory: () => 'operation-retry',
    retryDelayMs: 0,
    sleep: async () => {},
    fetchImpl: async (_url, options) => {
      bodies.push(JSON.parse(options.body));
      attempt += 1;
      if (attempt === 1) throw new TypeError('connection reset');
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, idempotent: true, event }),
      };
    },
  });

  const result = await client.submit('shadow.observe', { source: 'retry' });
  assert.equal(result.applyResult.status, 'applied');
  assert.equal(bodies.length, 2);
  assert.equal(bodies[0].operationId, 'operation-retry');
  assert.equal(bodies[1].operationId, 'operation-retry');
  assert.deepEqual(bodies[1], bodies[0]);
  assert.equal(client.pendingCommands.get('operation-retry').attempts, 2);
  assert.equal(client.pendingCommands.get('operation-retry').status, 'acknowledged');
});

test('recovery refuses a truncated event response instead of advancing past a gap', async () => {
  const store = createEntityStore();
  const errors = [];
  const stream = createEventStream({
    store,
    onError: (error) => errors.push(error.message),
    recoveryClient: {
      recoverAfter: async (revision) => ({
        mode: 'events',
        fromRevision: revision,
        revision: 2,
        events: [shadowEvent(1, 'operation-1')],
      }),
    },
  });

  await assert.rejects(
    stream.ingest(shadowEvent(2, 'operation-2'), 'pusher'),
    /ended before its declared revision/
  );
  assert.equal(store.getRevision(), 0);
  assert.deepEqual(stream.getBufferedRevisions(), [2], 'keep the push, discard the entire truncated response');
  assert.equal(errors.some((message) => message.includes('ended before')), true);
});

test('Pusher adapter only forwards canonical event envelopes', () => {
  let boundHandler = null;
  let forwarded = null;
  let pusherOptions = null;
  class FakePusher {
    constructor(key, options) {
      this.key = key;
      this.options = options;
      pusherOptions = options;
      this.connection = { bind() {}, socket_id: '123.456', state: 'connected' };
    }
    subscribe() {
      return {
        bind(name, handler) {
          if (name === 'sync-v2-event') {
            boundHandler = handler;
          }
        },
      };
    }
    unsubscribe() {}
    disconnect() {}
  }

  const transport = createPusherEventTransport({
    PusherClass: FakePusher,
    key: 'public-key',
    cluster: 'us3',
    channel: 'private-shadow',
    authEndpoint: '/dnd/vtt/api/v2/pusher-auth.php',
    onEvent: (event, source) => {
      forwarded = { event, source };
    },
  });
  assert.equal(transport.connect(), true);
  assert.equal(
    pusherOptions.channelAuthorization.endpoint,
    '/dnd/vtt/api/v2/pusher-auth.php'
  );
  assert.equal(transport.getState(), 'connected');
  boundHandler({ event: shadowEvent(1, 'operation-1') });
  assert.equal(forwarded.source, 'pusher');
  assert.equal(forwarded.event.revision, 1);
  assert.equal(transport.getSocketId(), '123.456');
});

test('scene.deleted removes every scene-owned canonical domain in one event', () => {
  const initial = {
    revision: 4,
    state: {
      placements: { 'scene-1': { token: { id: 'token' } } },
      combat: { 'scene-1': { active: true } },
      templates: { 'scene-1': { template: { id: 'template' } } },
      drawings: { 'scene-1': { drawing: { id: 'drawing' } } },
      sceneConfig: { 'scene-1': { grid: { size: 64 } } },
      pings: {
        old: { id: 'old', sceneId: 'scene-1' },
        keep: { id: 'keep', sceneId: 'scene-2' },
      },
      requestedTests: {
        oldTest: { id: 'oldTest', sceneId: 'scene-1' },
        keepTest: { id: 'keepTest', sceneId: 'scene-2' },
      },
      routing: { activeSceneId: 'scene-1' },
    },
  };
  const result = reduceCanonicalEvent(initial, {
    revision: 5,
    operationId: 'scene-delete:scene-1:5',
    type: 'scene.deleted',
    actorId: 'GM',
    sceneId: 'scene-1',
    entityId: null,
    entityRevision: 2,
    payload: { routing: { activeSceneId: null, _revision: 2 } },
    serverTime: 1234,
  });

  assert.equal(result.status, 'applied');
  for (const domain of ['placements', 'combat', 'templates', 'drawings', 'sceneConfig']) {
    assert.equal(result.snapshot.state[domain]['scene-1'], undefined);
  }
  assert.equal(result.snapshot.state.pings.old, undefined);
  assert.equal(result.snapshot.state.pings.keep.sceneId, 'scene-2');
  assert.equal(result.snapshot.state.requestedTests.oldTest, undefined);
  assert.equal(result.snapshot.state.requestedTests.keepTest.sceneId, 'scene-2');
  assert.equal(result.snapshot.state.routing.activeSceneId, null);
  assert.equal(result.changeSet.snapshot, true);
});

test('requestedTest.changed upserts and removes the canonical private request', () => {
  const created = reduceCanonicalEvent({ revision: 0, state: {} }, {
    revision: 1,
    operationId: 'requested-test-create-1',
    type: 'requestedTest.changed',
    sceneId: 'scene-1',
    entityId: 'request-1',
    payload: { requestId: 'request-1', request: { id: 'request-1', status: 'pending' } },
  });
  assert.equal(created.snapshot.state.requestedTests['request-1'].status, 'pending');
  assert.equal(created.changeSet.requestedTests, true);
  const removed = reduceCanonicalEvent(created.snapshot, {
    revision: 2,
    operationId: 'requested-test-complete-1',
    type: 'requestedTest.changed',
    sceneId: 'scene-1',
    entityId: 'request-1',
    payload: { requestId: 'request-1', request: null, removed: true },
  });
  assert.equal(removed.snapshot.state.requestedTests['request-1'], undefined);
});
