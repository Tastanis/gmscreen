import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createTokenMovementRuntime } from '../token-movement-runtime.js';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test('a placement conflict refreshes confirmed state even when semantic retry is disabled', async () => {
  let writes=0;const reconciled=[];
  const original={id:'token',movementMode:'fly',flightHeight:1,_entityRevision:1};
  const newer={...original,flightHeight:4,_entityRevision:2};
  const snapshot=token=>({revision:token._entityRevision,state:{placements:{scene:{token}}}});
  const runtime=createTokenMovementRuntime({enabled:true,placementsEnabled:true,commandsEndpoint:'/commands',snapshotEndpoint:'/snapshot',eventsEndpoint:'/sync',windowRef:{},
    reconcileSnapshot:(s,c)=>reconciled.push([s,c]),
    fetchImpl:async(url)=>{
      if(String(url).includes('snapshot'))return response(200,{success:true,snapshot:snapshot(original)});
      writes++;return response(409,{success:false,error:'entity_revision_mismatch',snapshot:snapshot(newer)});
    },
  });
  await assert.rejects(runtime.submitPlacementOps([{type:'placement.update',sceneId:'scene',placementId:'token',patch:{flightHeight:2}}],false));
  assert.equal(writes,1);assert.equal(runtime.getConfirmedSnapshot().state.placements.scene.token.flightHeight,4);
  assert.ok(reconciled.some(([s,c])=>c.source==='conflict'&&s.state.placements.scene.token.flightHeight===4));
});

test('checkpoint restore preserves the reviewed revision and never retries a stale preview', async () => {
  const commands = [];
  const runtime = createTokenMovementRuntime({
    enabled: true, boardDomainsEnabled: true, commandsEndpoint: '/commands', snapshotEndpoint: '/snapshot',
    eventsEndpoint: '/sync', windowRef: {},
    fetchImpl: async (url, options) => {
      if (String(url).includes('snapshot')) return response(200, { success: true, snapshot: { revision: 3, state: {} } });
      commands.push(JSON.parse(options.body));
      return response(409, { success: false, error: 'checkpoint_preview_stale', snapshot: { revision: 4, state: {} } });
    },
  });
  await assert.rejects(runtime.submitBoardDomainCommands([{
    type: 'checkpoint.restorePositions', sceneId: 'scene', payload: { checkpointId: 'checkpoint', reviewedRevision: 2 },
  }]), /checkpoint_preview_stale/);
  assert.equal(commands.length, 1);
  assert.equal(commands[0].payload.reviewedRevision, 2);
  assert.equal(runtime.getRevision(), 4);
});

test('merged placement edits preserve the latest movement intent through non-movement patches', async () => {
  const commands = [];
  const runtime = createTokenMovementRuntime({
    enabled: true, placementsEnabled: true, commandsEndpoint: '/commands', snapshotEndpoint: '/snapshot',
    eventsEndpoint: '/sync', windowRef: {},
    fetchImpl: async (url, options) => {
      if (String(url).includes('snapshot')) return response(200, { success: true, snapshot: {
        revision: 0, state: { placements: { scene: { token: { id: 'token', column: 0, row: 0, _entityRevision: 0 } } } },
      } });
      commands.push(JSON.parse(options.body));
      return response(200, { success: true, event: {
        revision: 1, operationId: commands[0].operationId, type: 'placement.batchApplied',
        payload: { mutations: [] }, serverTime: 1,
      } });
    },
  });
  await runtime.submitPlacementOps([
    { type: 'placement.update', sceneId: 'scene', placementId: 'token', patch: { name: 'Hero' } },
    { type: 'placement.move', sceneId: 'scene', placementId: 'token', column: 3, row: 4, movementKind: 'teleport', path: [] },
    { type: 'placement.update', sceneId: 'scene', placementId: 'token', patch: { stamina: 10 } },
  ]);
  assert.equal(commands[0].payload.actions.length, 1);
  assert.equal(commands[0].payload.actions[0].movementKind, 'teleport');
  assert.equal(commands[0].payload.actions[0].patch.column, 3);
});

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => clone(body),
  };
}

function createCanonicalServer() {
  let revision = 0;
  let placement = {
    id: 'token-1',
    column: 1,
    row: 1,
    width: 1,
    height: 1,
    _entityRevision: 0,
  };
  const events = [];

  const snapshot = () => ({
    revision,
    state: { placements: { 'scene-1': { 'token-1': clone(placement) } } },
  });

  async function fetchImpl(url, options = {}) {
    if (String(url).includes('snapshot')) {
      return response(200, { success: true, snapshot: snapshot() });
    }
    if (String(url).includes('sync')) {
      const after = Number(new URL(String(url), 'http://local').searchParams.get('after') || 0);
      return response(200, {
        success: true,
        recovery: {
          mode: 'events',
          fromRevision: after,
          revision,
          events: events.filter((event) => event.revision > after),
        },
      });
    }
    const command = JSON.parse(options.body);
    if (Number(command.entityRevision) !== placement._entityRevision) {
      return response(409, {
        success: false,
        error: 'entity_revision_mismatch',
        snapshot: snapshot(),
      });
    }
    revision += 1;
    placement = {
      ...placement,
      column: Number(command.payload.column),
      row: Number(command.payload.row),
      _entityRevision: placement._entityRevision + 1,
    };
    const event = {
      revision,
      operationId: command.operationId,
      type: 'token.moved',
      actorId: 'test',
      sceneId: 'scene-1',
      entityId: 'token-1',
      entityRevision: placement._entityRevision,
      payload: { column: placement.column, row: placement.row },
      serverTime: revision,
    };
    events.push(event);
    return response(200, { success: true, event, idempotent: false });
  }

  return { fetchImpl, snapshot };
}

function createClient(server, id) {
  const patches = [];
  const previews = [];
  let snapshotReconciliations = 0;
  const runtime = createTokenMovementRuntime({
    enabled: true,
    commandsEndpoint: '/commands',
    eventsEndpoint: '/sync',
    snapshotEndpoint: '/snapshot',
    fetchImpl: server.fetchImpl,
    windowRef: {},
    confirmChangedMove: () => true, // This client accepts the changed starting position.
    previewPlacement: (sceneId, placementId, placement) => {
      previews.push({ sceneId, placementId, placement: clone(placement) });
    },
    applyConfirmedPlacement: (sceneId, placementId, placement) => {
      patches.push({ sceneId, placementId, placement: clone(placement) });
    },
    reconcileSnapshot: () => {
      snapshotReconciliations += 1;
    },
    onError: (error) => {
      throw error;
    },
  });
  return { id, runtime, patches, previews, get snapshotReconciliations() { return snapshotReconciliations; } };
}

test('a started single-token drag paints once before its accepted command', async () => {
  const client = createClient(createCanonicalServer(), 'player');
  await client.runtime.start();
  const promise = client.runtime.submitMoves('scene-1', [{ placementId: 'token-1', column: 4, row: 3 }]);
  assert.equal(client.previews.length, 1, 'the body preview is immediate');
  await promise;
  assert.equal(client.previews.length, 1, 'refreshing confirmed metadata must not duplicate DOM work');
  assert.equal(client.patches.at(-1).placement.column, 4);
  assert.equal(client.runtime.__testing.pendingPreview.size, 0);
});

test('a single-token conflict repaints its pending intent after authoritative reconciliation', async () => {
  let writes = 0;
  const token = { id: 'token-1', column: 1, row: 1, width: 1, height: 1, _entityRevision: 0 };
  const server = { fetchImpl: async (url, options) => {
    if (String(url).includes('snapshot')) return response(200, { success: true, snapshot: { revision: 0, state: { placements: { 'scene-1': { 'token-1': token } } } } });
    const command = JSON.parse(options.body);
    if (++writes === 1) return response(409, { success: false, error: 'entity_revision_mismatch', snapshot: { revision: 1, state: { placements: { 'scene-1': { 'token-1': { ...token, column: 2, _entityRevision: 1 } } } } } });
    return response(200, { success: true, event: { revision: 2, entityRevision: 2, sceneId: 'scene-1', entityId: 'token-1', type: 'token.moved', operationId: command.operationId, serverTime: 2, payload: { column: 4, row: 3 } } });
  } };
  const client = createClient(server, 'player');
  await client.runtime.start();
  await client.runtime.submitMoves('scene-1', [{ placementId: 'token-1', column: 4, row: 3 }]);
  assert.equal(writes, 2);
  assert.equal(client.previews.length, 2, 'the conflict snapshot reset the DOM, so retry needs one new preview');
  assert.equal(client.runtime.getEffectivePlacement('scene-1', 'token-1').column, 4);
  assert.equal(client.runtime.__testing.pendingPreview.size, 0);
});

test('a rejected single-token drag rolls its one immediate preview back to confirmed state', async () => {
  const token = { id: 'token-1', column: 1, row: 1, width: 1, height: 1, _entityRevision: 0 };
  let writes = 0;
  const client = createClient({ fetchImpl: async url => {
    if (String(url).includes('snapshot')) return response(200, { success: true, snapshot: { revision: 0, state: { placements: { 'scene-1': { 'token-1': token } } } } });
    writes++; return response(400, { success: false, error: 'Movement blocked by a wall.' });
  } }, 'player');
  await client.runtime.start();
  await assert.rejects(client.runtime.submitMoves('scene-1', [{ placementId: 'token-1', column: 4, row: 3 }]), /wall/);
  assert.equal(writes, 1);
  assert.equal(client.previews.length, 1);
  assert.equal(client.patches.at(-1).placement.column, 1);
  assert.equal(client.runtime.__testing.pendingPreview.size, 0);
});

test('a rejected group drag clears every pending body and restores confirmed coordinates', async () => {
  const tokens = { a: { id: 'a', column: 1, row: 1, width: 1, height: 1, _entityRevision: 1 }, b: { id: 'b', column: 2, row: 1, width: 1, height: 1, _entityRevision: 1 } };
  const restored = [], previews = [];
  let writes = 0;
  const runtime = createTokenMovementRuntime({ enabled: true, placementsEnabled: true, commandsEndpoint: '/commands', snapshotEndpoint: '/snapshot', eventsEndpoint: '/sync', windowRef: {},
    previewPlacement: (_, id, placement) => previews.push([id, placement.column]),
    applyConfirmedPlacement: (_, id, placement) => restored.push([id, placement.column]),
    fetchImpl: async url => {
      if (String(url).includes('snapshot')) return response(200, { success: true, snapshot: { revision: 1, state: { placements: { scene: tokens } } } });
      writes++; return response(400, { success: false, error: 'Movement blocked by a wall.' });
    },
  });
  await runtime.start();
  await assert.rejects(runtime.submitMoves('scene', [{ placementId: 'a', column: 5, row: 1 }, { placementId: 'b', column: 6, row: 1 }]), /wall/);
  assert.equal(writes, 1);
  assert.deepEqual(previews, [['a', 5], ['b', 6]]);
  assert.deepEqual(restored, [['a', 1], ['b', 2]]);
  assert.equal(runtime.__testing.pendingPreview.size, 0);
  assert.equal(runtime.getEffectivePlacement('scene', 'a').column, 1);
  assert.equal(runtime.getEffectivePlacement('scene', 'b').column, 2);
});

test('three clients converge through replay and simultaneous same-token conflicts without full-board work', async () => {
  const server = createCanonicalServer();
  const clients = ['gm', 'player-a', 'player-b'].map((id) => createClient(server, id));
  await Promise.all(clients.map((client) => client.runtime.start()));

  await clients[0].runtime.submitMoves('scene-1', [
    { placementId: 'token-1', column: 4, row: 3 },
  ]);
  await Promise.all(clients.slice(1).map((client) => client.runtime.__testing.eventStream.recover()));

  assert.equal(clients[0].patches.at(-1).placement.column, 4);
  assert.equal(clients[1].patches.at(-1).placement.column, 4);
  assert.equal(clients[2].patches.at(-1).placement.column, 4);

  // Both clients start from entity revision 1. The server accepts one, rejects
  // the other, and the runtime rebases/retries against the conflict snapshot.
  await Promise.all([
    clients[0].runtime.submitMoves('scene-1', [
      { placementId: 'token-1', column: 6, row: 3 },
    ]),
    clients[1].runtime.submitMoves('scene-1', [
      { placementId: 'token-1', column: 7, row: 3 },
    ]),
  ]);
  await Promise.all(clients.map((client) => client.runtime.__testing.eventStream.recover()));

  for (const client of clients) {
    const confirmed =
      client.runtime.__testing.store.getSnapshot().state.placements['scene-1']['token-1'];
    assert.equal(confirmed.column, 7);
    assert.equal(confirmed._entityRevision, 3);
  }
  assert.equal(server.snapshot().revision, 3);
  assert.ok(clients[0].previews.length > 0, 'movement uses an ephemeral preview');
  assert.equal(clients[2].snapshotReconciliations, 1, 'ordinary replay does not reconcile the full board');
});

test('combat commands apply one focused canonical transition without snapshot reconciliation', async () => {
  const combat = {
    active: false,
    round: 0,
    activeCombatantId: null,
    completedCombatantIds: [],
    sequence: 0,
  };
  let revision = 0;
  let reconciliations = 0;
  let automationClaimEvent = null;
  const applied = [];
  const fetchImpl = async (url, options = {}) => {
    if (String(url).includes('snapshot')) {
      return response(200, {
        success: true,
        snapshot: { revision, state: { combat: { 'scene-1': clone(combat) } } },
      });
    }
    if (String(url).includes('sync')) {
      const after = Number(new URL(String(url), 'http://local').searchParams.get('after') || 0);
      return response(200, {
        success: true,
        recovery: { mode: 'events', fromRevision: after, revision, events: [] },
      });
    }
    const command = JSON.parse(options.body);
    if (command.type === 'combat.automation.claim') {
      if (automationClaimEvent) {
        return response(200, {
          success: true,
          event: automationClaimEvent,
          idempotent: true,
        });
      }
      revision += 1;
      automationClaimEvent = {
        revision,
        operationId: command.operationId,
        type: 'combat.automationClaimed',
        actorId: null,
        sceneId: command.sceneId,
        payload: {
          transitionOperationId: command.payload.transitionOperationId,
          boundary: command.payload.boundary,
        },
      };
      return response(200, {
        success: true,
        event: automationClaimEvent,
        idempotent: false,
      });
    }
    revision += 1;
    const nextCombat = {
      ...combat,
      active: true,
      round: 1,
      currentTeam: command.payload.startingTeam,
      startingTeam: command.payload.startingTeam,
      sequence: 1,
    };
    const event = {
      revision,
      operationId: command.operationId,
      type: 'combat.transitioned',
      actorId: 'GM',
      sceneId: command.sceneId,
      payload: {
        combat: nextCombat,
        transition: { type: command.type, combatantId: null },
      },
    };
    return response(200, { success: true, event, idempotent: false });
  };
  const runtime = createTokenMovementRuntime({
    enabled: true,
    combatEnabled: true,
    commandsEndpoint: '/commands',
    eventsEndpoint: '/sync',
    snapshotEndpoint: '/snapshot',
    fetchImpl,
    windowRef: {},
    applyConfirmedCombat: (snapshot, confirmedCombat, transition) => {
      applied.push({
        revision: snapshot.revision,
        combat: clone(confirmedCombat),
        transition: clone(transition),
      });
    },
    reconcileSnapshot: () => {
      reconciliations += 1;
    },
  });

  await runtime.start();
  assert.equal(reconciliations, 1, 'bootstrap reconciles once');
  const transitionResult = await runtime.submitCombatCommand('combat.start', 'scene-1', {
    startingTeam: 'ally',
  });

  assert.equal(reconciliations, 1, 'accepted combat events do not reconcile the board snapshot');
  assert.equal(applied.length, 1);
  assert.equal(applied[0].revision, 1);
  assert.equal(applied[0].combat.currentTeam, 'ally');
  assert.equal(applied[0].transition.type, 'combat.start');

  const firstClaim = await runtime.claimCombatAutomation(
    'scene-1',
    transitionResult.event.operationId
  );
  const duplicateClaim = await runtime.claimCombatAutomation(
    'scene-1',
    transitionResult.event.operationId
  );
  assert.equal(firstClaim.idempotent, false);
  assert.equal(duplicateClaim.idempotent, true);
  assert.equal(automationClaimEvent.payload.boundary, 'transition');
  assert.equal(applied.length, 1, 'automation claim events do not replay combat transitions');
});

test('Pusher reconnect immediately recovers missed private-audience events', async () => {
  let revision = 0;
  const events = [];
  let connectionHandler = null;
  let pusherOptions = null;
  class FakePusher {
    constructor(_key, options) {
      pusherOptions = options;
      this.connection = {
        state: 'initialized',
        socket_id: '10.20',
        bind(name, handler) {
          if (name === 'state_change') connectionHandler = handler;
        },
      };
    }
    subscribe(channel) {
      assert.equal(channel, 'private-vtt-sync-v2-players');
      return { bind() {} };
    }
    unsubscribe() {}
    disconnect() {}
  }
  const fetchImpl = async (url) => {
    if (String(url).includes('snapshot')) {
      return response(200, { success: true, snapshot: { revision: 0, state: {} } });
    }
    const after = Number(new URL(String(url), 'http://local').searchParams.get('after') || 0);
    return response(200, {
      success: true,
      recovery: {
        mode: 'events',
        fromRevision: after,
        revision,
        events: events.filter((event) => event.revision > after),
      },
    });
  };
  const runtime = createTokenMovementRuntime({
    enabled: true,
    commandsEndpoint: '/commands',
    eventsEndpoint: '/sync',
    snapshotEndpoint: '/snapshot',
    fetchImpl,
    PusherClass: FakePusher,
    pusherConfig: {
      key: 'key',
      cluster: 'us3',
      syncV2Channel: 'private-vtt-sync-v2-players',
      syncV2AuthEndpoint: '/dnd/vtt/api/v2/pusher-auth.php',
    },
    windowRef: { setInterval: () => 1, clearInterval() {} },
  });
  await runtime.start();
  revision = 1;
  events.push(shadowEventForRuntime(1, 'reconnect-event'));
  connectionHandler({ previous: 'unavailable', current: 'connected' });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(runtime.getRevision(), 1);
  assert.equal(
    pusherOptions.channelAuthorization.endpoint,
    '/dnd/vtt/api/v2/pusher-auth.php'
  );
});

function shadowEventForRuntime(revision, operationId) {
  return {
    revision,
    operationId,
    type: 'shadow.observed',
    actorId: null,
    sceneId: null,
    entityId: null,
    entityRevision: null,
    payload: { reconnect: true },
    serverTime: revision,
  };
}


test('placement conflict retries preserve concurrent edits to the same fields', async () => {
  for (const sameField of [true,false]) {
    const original={id:'token',persistentZones:[{id:'old'}],hp:{current:10,max:10},_entityRevision:1};
    const concurrent={...original,_entityRevision:2,...(sameField
      ?{persistentZones:[{id:'old'},{id:'other-gm'}]}
      :{hp:{current:9,max:10}})};
    const commands=[];
    const runtime=createTokenMovementRuntime({
      enabled:true,placementsEnabled:true,commandsEndpoint:'/commands',snapshotEndpoint:'/snapshot',eventsEndpoint:'/sync',windowRef:{},
      fetchImpl:async(url,options)=>{
        if(String(url).includes('snapshot'))return response(200,{success:true,snapshot:{revision:1,state:{placements:{scene:{token:original}}}}});
        commands.push(JSON.parse(options.body));
        if(commands.length===1)return response(409,{success:false,error:'entity_revision_mismatch',snapshot:{revision:2,state:{placements:{scene:{token:concurrent}}}}});
        return response(200,{success:true,event:{revision:3,operationId:commands[1].operationId,type:'placement.batchApplied',payload:{mutations:[]},serverTime:1}});
      },
    });
    const save=runtime.submitPlacementOps([{type:'placement.update',sceneId:'scene',placementId:'token',patch:{persistentZones:[]}}]);
    if(sameField) {
      await assert.rejects(save,/same fields/);
      assert.equal(commands.length,1,'Do not overwrite a concurrent zone addition');
      assert.deepEqual(runtime.getConfirmedSnapshot().state.placements.scene.token.persistentZones,concurrent.persistentZones);
    } else {
      await save;assert.equal(commands.length,2,'An unrelated stamina change allows a bounded retry');
      assert.equal(commands[1].payload.actions[0].entityRevision,2);
    }
  }
});


test('group undo sends only its anchor and refreshes a conflict without semantic retry', async () => {
  const commands = [], reconciled = [];
  const runtime = createTokenMovementRuntime({
    enabled: true, placementsEnabled: true, commandsEndpoint: '/commands', snapshotEndpoint: '/snapshot',
    eventsEndpoint: '/sync', windowRef: {}, reconcileSnapshot: snapshot => reconciled.push(snapshot),
    fetchImpl: async (url, options) => {
      if (String(url).includes('snapshot')) return response(200, { success: true, snapshot: { revision: 3, state: {} } });
      commands.push(JSON.parse(options.body));
      return response(409, { success: false, error: 'group_undo_stale', snapshot: { revision: 4, state: {} } });
    },
  });
  await assert.rejects(runtime.undoMovementGroup('scene', 'anchor', 2), /group_undo_stale/);
  assert.equal(commands.length, 1);
  assert.equal(commands[0].type, 'movement.undoGroup');
  assert.equal(commands[0].entityId, 'anchor');
  assert.equal(commands[0].entityRevision, 2);
  assert.deepEqual(commands[0].payload, {});
  assert.equal(runtime.getRevision(), 4);
  assert.equal(reconciled.at(-1).revision, 4);
});

test('damage followed at once by a forced move on the same token: the move carries the revision the damage produced', async () => {
  // The server as it behaves: a change must name the token's current revision, and its answer takes a moment.
  let token = { id: 'cal', column: 5, row: 5, width: 1, height: 1, hp: { current: '30', max: '36' }, _entityRevision: 3 };
  let revision = 10; const seen = []; let inFlight = 0, maxInFlight = 0;
  const snapshot = () => ({ revision, state: { placements: { scene: { cal: clone(token) } } } });
  const fetchImpl = async (url, options) => {
    if (String(url).includes('snapshot')) return response(200, { success: true, snapshot: snapshot() });
    if (!options?.body) return response(200, { success: true, events: [], revision });
    const command = JSON.parse(options.body); const action = command.payload.actions[0];
    inFlight += 1; maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 15));
    inFlight -= 1;
    seen.push({ sentRevision: action.entityRevision, forced: !!action.forcedDestination, patch: Object.keys(action.patch) });
    if (action.entityRevision !== token._entityRevision) return response(409, { success: false, error: 'entity_revision_mismatch', snapshot: snapshot() });
    token = { ...token, ...action.patch, _entityRevision: token._entityRevision + 1 }; revision += 1;
    return response(200, { success: true, event: { revision, operationId: command.operationId, type: 'placement.batchApplied', sceneId: 'scene', serverTime: revision, payload: { mutations: [{ kind: 'upsert', sceneId: 'scene', placementId: 'cal', entityRevision: token._entityRevision, placement: clone(token) }] } } });
  };
  const runtime = createTokenMovementRuntime({ enabled: true, placementsEnabled: true, commandsEndpoint: '/commands', snapshotEndpoint: '/snapshot', eventsEndpoint: '/sync', windowRef: {}, fetchImpl, reconcileSnapshot: () => {}, applyConfirmedPlacement: () => {}, previewPlacement: () => {} });
  await runtime.start();
  // No Further: 5 damage, then push 2. The ability sends both without waiting for the first to come back.
  const damage = runtime.submitPlacementOps([{ type: 'placement.update', sceneId: 'scene', placementId: 'cal', patch: { hp: { current: '25', max: '36' } } }]);
  const push = runtime.submitPlacementOps([{ type: 'placement.update', sceneId: 'scene', placementId: 'cal', movementKind: 'forced', forcedDestination: { column: 7, row: 5 }, patch: { column: 7, row: 5 } }]);
  const results = await Promise.allSettled([damage, push]);
  assert.deepEqual(results.map((result) => result.status), ['fulfilled', 'fulfilled'], 'neither is refused');
  assert.deepEqual(seen, [{ sentRevision: 3, forced: false, patch: ['hp'] }, { sentRevision: 4, forced: true, patch: ['column', 'row'] }]);
  assert.equal(maxInFlight, 1, 'one token change at a time');
  assert.deepEqual([token.hp.current, token.column, token._entityRevision], ['25', 7, 5]);
  runtime.stop?.();
});

test('a refused forced move is still never retried, and does not hold up the next change', async () => {
  let token = { id: 'cal', column: 5, row: 5, width: 1, height: 1, _entityRevision: 3 };
  let revision = 10, writes = 0;
  const snapshot = () => ({ revision, state: { placements: { scene: { cal: clone(token) } } } });
  const fetchImpl = async (url, options) => {
    if (String(url).includes('snapshot')) return response(200, { success: true, snapshot: snapshot() });
    if (!options?.body) return response(200, { success: true, events: [], revision });
    const command = JSON.parse(options.body); const action = command.payload.actions[0]; writes += 1;
    if (writes === 1) { token = { ...token, _entityRevision: 4 }; revision += 1; return response(409, { success: false, error: 'entity_revision_mismatch', snapshot: snapshot() }); } // another browser changed the token first
    token = { ...token, ...action.patch, _entityRevision: token._entityRevision + 1 }; revision += 1;
    return response(200, { success: true, event: { revision, operationId: command.operationId, type: 'placement.batchApplied', sceneId: 'scene', serverTime: revision, payload: { mutations: [{ kind: 'upsert', sceneId: 'scene', placementId: 'cal', entityRevision: token._entityRevision, placement: clone(token) }] } } });
  };
  const runtime = createTokenMovementRuntime({ enabled: true, placementsEnabled: true, commandsEndpoint: '/commands', snapshotEndpoint: '/snapshot', eventsEndpoint: '/sync', windowRef: {}, fetchImpl, reconcileSnapshot: () => {}, applyConfirmedPlacement: () => {}, previewPlacement: () => {} });
  await runtime.start();
  const push = runtime.submitPlacementOps([{ type: 'placement.update', sceneId: 'scene', placementId: 'cal', movementKind: 'forced', forcedDestination: { column: 7, row: 5 }, patch: { column: 7, row: 5 } }]);
  const next = runtime.submitPlacementOps([{ type: 'placement.update', sceneId: 'scene', placementId: 'cal', patch: { hidden: true } }]);
  await assert.rejects(push, /entity_revision_mismatch/);
  await next;
  assert.equal(writes, 2, 'the forced move was sent once; the next change went through after it');
  assert.equal(token.hidden, true);
  assert.equal(token.column, 5, 'the refused push did not move the token');
  runtime.stop?.();
});

test('a move the browser expects the server to refuse is sent, and the token is not drawn on the new square meanwhile', async () => {
  // A player's arrow press into a wall (tester, Build 458): the token stood through the wall for
  // the second and a half the refusal took. The server still decides; the browser no longer draws it.
  const token = { id: 'token-1', column: 1, row: 1, width: 1, height: 1, _entityRevision: 0 };
  let writes = 0;
  const refused = createClient({ fetchImpl: async url => {
    if (String(url).includes('snapshot')) return response(200, { success: true, snapshot: { revision: 0, state: { placements: { 'scene-1': { 'token-1': token } } } } });
    writes++; return response(422, { success: false, error: 'Movement blocked by a wall or closed door/window.' });
  } }, 'player');
  await refused.runtime.start();
  const sent = refused.runtime.submitMoves('scene-1', [{ placementId: 'token-1', column: 0, row: 1, unseen: true }]);
  assert.equal(refused.runtime.getEffectivePlacement('scene-1', 'token-1').column, 1, 'the token is where the server has it while the answer is awaited');
  await assert.rejects(sent, /wall/);
  assert.equal(writes, 1, 'the move was sent: the server decides');
  assert.equal(refused.previews.length, 0, 'never drawn on the far square');
  assert.equal(refused.patches.at(-1).placement.column, 1);
  assert.equal(refused.runtime.__testing.pendingPreview.size, 0);
  // If the browser was wrong and the server lets it through, the token moves on the answer.
  const allowed = createClient(createCanonicalServer(), 'player');
  await allowed.runtime.start();
  await allowed.runtime.submitMoves('scene-1', [{ placementId: 'token-1', column: 4, row: 3, unseen: true }]);
  assert.equal(allowed.previews.length, 0);
  assert.equal(allowed.patches.at(-1).placement.column, 4);
});

test('a reviewed walk or climb refreshes a conflict and never replays from a changed position', async () => {
  for(const intent of [{walkTarget:{height:2}},{ledgeClimb:{height:2}},{climbDown:true}]){
    let writes=0;
    const snapshot=n=>({revision:n,state:{placements:{scene:{token:{id:'token',column:n,row:1,_entityRevision:n}}}}});
    const runtime=createTokenMovementRuntime({
      enabled:true,commandsEndpoint:'/commands',snapshotEndpoint:'/snapshot',eventsEndpoint:'/sync',windowRef:{},
      fetchImpl:async url=>{
        if(String(url).includes('snapshot'))return response(200,{success:true,snapshot:snapshot(1)});
        writes++;return response(409,{success:false,error:'entity_revision_mismatch',snapshot:snapshot(2)});
      }
    });
    const move={placementId:'token',originRevision:1,column:3,row:1,unseen:true,...intent};
    await assert.rejects(runtime.submitMoves('scene',[move]),/entity_revision_mismatch/);
    assert.equal(runtime.getConfirmedSnapshot().state.placements.scene.token.column,2);
    await assert.rejects(runtime.submitMoves('scene',[move]),/Token changed/);
    assert.equal(writes,1);
  }
});
