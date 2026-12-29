import test from 'node:test';
import assert from 'node:assert/strict';
import { createCommandClient } from '../command-client.js';
import { createPendingCommands } from '../pending-commands.js';
import { createTokenMovementRuntime } from '../token-movement-runtime.js';
import { createEntityStore } from '../entity-store.js';
import { createEventStream } from '../event-stream.js';
import { normalMovementDetail } from '../confirmed-movement.js';
import { createSaveFeedbackState } from '../../ui/save-feedback.js';

const ok = body => ({ ok: true, status: 200, json: async () => ({ success: true, ...body }) });
const walls = { type: 'environment.set', sceneId: 'room', payload: { field: 'walls', expectedRevision: 2, value: { segments: [] } } };
const wallEvent = operationId => ({ operationId, sceneId: 'room', type: 'environment.changed',
  revision: 1, entityRevision: 3, payload: { field: 'walls', entry: { revision: 3, value: walls.payload.value } } });

test('a real poll can confirm a wall edit while its POST body stalls, with one save and one application', async () => {
  const posts = [], applied = [], notices = [];
  let supplyBody, posted;
  const started = new Promise(resolve => { posted = resolve; });
  const runtime = createTokenMovementRuntime({
    enabled: true, boardDomainsEnabled: true, commandsEndpoint: '/commands', snapshotEndpoint: '/snapshot',
    eventsEndpoint: '/sync', windowRef: {},
    applyConfirmedBoardDomain: (...args) => applied.push(args),
    onDiagnostic: (name, details) => { if (name === 'commandState') notices.push(details); },
    fetchImpl: async (url, opts) => {
      if (url === '/snapshot') return ok({ snapshot: { revision: 0, state: { sceneConfig: { room: { _revision: 2 } } } } });
      if (url === '/commands') {
        posts.push(opts);
        return { ok: true, json: () => new Promise(resolve => { supplyBody = resolve; posted(); }) };
      }
      assert.match(url, /sync\?after=0/);
      return ok({ recovery: { mode: 'events', fromRevision: 0, revision: 1, events: [wallEvent(JSON.parse(posts[0].body).operationId)] } });
    },
  });
  try {
    const saved = runtime.submitBoardDomainCommands([walls]);
    await started;
    await runtime.recover();
    assert.equal(posts[0].signal.aborted, true);
    const [receipt] = await saved;
    assert.equal(receipt.event.payload.entry.revision, 3);
    supplyBody({ success: true, event: receipt.event });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(posts.length, 1);
    assert.equal(applied.length, 1);
    assert.equal(runtime.getRevision(), 1);
    assert.deepEqual(notices.map(n => [n.field, n.status]), [['walls', 'sending'], ['walls', 'accepted']]);
  } finally { runtime.stop(); }
});

test('the local walk arriving in a recovery interval runs entry hooks and keeps its undo group exactly once', async () => {
  const token = { id: 't', column: 1, row: 1, _entityRevision: 1 };
  const store = createEntityStore({ revision: 0, state: { placements: { room: { t: token } } } });
  const moves = [];
  const eventStream = createEventStream({ store, localReceipt: event => client.localReceipt(event),
    changeRouter: { route(_, context) {
      moves.push(normalMovementDetail('room', 't', token, store.getSnapshot().state.placements.room.t, context));
    } },
  });
  const client = createCommandClient({ endpoint: '/commands', eventStream, timeoutMs: 100,
    operationIdFactory: () => 'move1', fetchImpl: () => new Promise(() => {}) });
  const move = client.submit('token.move', { column: 2, row: 1, undoGroup: 'turn1' }, { sceneId: 'room', entityId: 't', entityRevision: 1 });
  const event = { type: 'token.moved', revision: 1, entityRevision: 2, sceneId: 'room', entityId: 't',
    operationId: 'move1', payload: { column: 2, row: 1, movementKind: 'walk' } };
  await eventStream.ingest(event, 'buffer');
  assert.equal((await move).event, event);
  assert.equal((await eventStream.ingest(event, 'pusher')).status, 'duplicate');
  assert.equal(moves.length, 1);
  assert.equal(moves[0].undoGroup, 'turn1');
  assert.equal(moves[0].to.column, 2);
  assert.equal(event.localUndoGroup, undefined);
});

test('a late exact event clears only its own timeout, never a rejection or a different scene, field or revision', async () => {
  const panel = createSaveFeedbackState();
  const store = createEntityStore();
  const stream = createEventStream({ store, localReceipt: event => client.localReceipt(event) });
  const client = createCommandClient({ endpoint: '/commands', eventStream: stream, maxNetworkAttempts: 1,
    fetchImpl: async (_, opts) => {
      if (JSON.parse(opts.body).operationId === 'refused') return { ok: false, status: 403, json: async () => ({ error: 'No' }) };
      throw Error('Server response timed out');
    },
    onDiagnostic: (name, detail) => { if (name === 'commandState') panel.update(detail); },
  });
  for (const operationId of ['refused', 'pending', 'other']) {
    await assert.rejects(client.submit(walls.type, walls.payload, { sceneId: 'room', operationId }));
  }
  const event = wallEvent('pending');
  assert.equal(client.localReceipt(wallEvent('refused')), null);
  assert.equal(client.localReceipt({ ...event, type: 'sync.redacted' }), null);
  assert.equal(client.localReceipt({ ...event, sceneId: 'elsewhere' }), null);
  assert.equal(client.localReceipt({ ...event, payload: { ...event.payload, field: 'zones' } }), null);
  assert.equal(client.localReceipt({ ...event, payload: { field: 'walls', entry: { revision: 4 } } }), null);
  assert.equal(panel.snapshot().failures.length, 3);
  await stream.ingest(event, 'buffer');
  assert.deepEqual(panel.snapshot().failures.map(f => f.operationId), ['refused', 'other']);
  assert.equal(client.pendingCommands.get('pending').status, 'acknowledged');
});

test('a confirmation during retry backoff cancels the duplicate POST, unproven retries keep the original wire body', async () => {
  for (const recovered of [true, false]) {
    const attempts = [], payload = { ...walls.payload };
    const store = createEntityStore();
    const stream = createEventStream({ store, localReceipt: event => client.localReceipt(event) });
    const event = wallEvent('same-id');
    const client = createCommandClient({ endpoint: '/commands', eventStream: stream,
      fetchImpl: async (_, opts) => {
        attempts.push(opts.body);
        if (attempts.length === 1) throw Error('socket closed');
        return ok({ event });
      },
      sleep: async () => {
        payload.value = { segments: ['a subsequent edit'] };
        if (recovered) await stream.ingest(event, 'buffer');
      },
    });
    await client.submit(walls.type, payload, { sceneId: 'room', operationId: 'same-id' });
    assert.equal(attempts.length, recovered ? 1 : 2);
    assert.equal(new Set(attempts).size, 1);
  }
});

test('compact diagnostics retain all active saves and bounded receipts without maps or conflict snapshots', () => {
  const pending = createPendingCommands({ compact: true, historyLimit: 10 });
  pending.add({ ...walls, operationId: 'first' });
  pending.markAttempt('first');
  const big = 'sensitive map data'.repeat(10000);
  for (let i = 0; i < 100; i++) {
    const id = String(i);
    pending.add({ ...walls, operationId: id, payload: { field: 'terrain', value: big } });
    if (i % 2) pending.reject(id, { snapshot: { state: big } });
    else pending.acknowledge(id, { event: { revision: i, payload: big } });
  }
  assert.equal(pending.snapshot().length, 11);
  assert.equal(pending.get('first').status, 'sending');
  assert.equal(pending.get('1'), null);
  assert.equal(pending.get('98').result.revision, 98);
  assert.ok(JSON.stringify(pending.snapshot()).length < 3500);
});
