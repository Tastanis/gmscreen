import { createEntityStore } from './entity-store.js';
import { createEventStream, createPusherEventTransport } from './event-stream.js';
import { createRecoveryClient } from './recovery-client.js';
import { createCommandClient, fetchCommandResponse } from './command-client.js';
import { createRecoveryPolling } from './recovery-polling.js';
import { createSerialQueue } from './serial-queue.js';
import { moveOriginChanged as originChanged } from './movement-review.js';
import { copyDesigns } from '../state/shared-designs.js';
import { currentUndoTag, takeUndoNotes } from '../services/undo-client.js';
import { rebasePlacementPatch } from './placement-rebase.js';

function clone(value) {
  return JSON.parse(JSON.stringify(value ?? {}));
}

function placementFromSnapshot(snapshot, sceneId, placementId) {
  return snapshot?.state?.placements?.[sceneId]?.[placementId] ?? null;
}

async function fetchSnapshot(endpoint, fetchImpl, signal) {
  const { response, body } = await fetchCommandResponse(fetchImpl, endpoint, {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!response.ok || body?.success !== true || !body?.snapshot) {
    const error = new Error(body?.error || `Sync V2 snapshot failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return body.snapshot;
}

/**
 * Live Phase 3 adapter. Confirmed movement always flows through the canonical
 * event reducer; the callbacks only mirror that confirmed projection into the
 * legacy feature store and patch the one affected token node.
 */
export function createTokenMovementRuntime({
  enabled = false,
  placementsEnabled = false,
  combatEnabled = false,
  boardDomainsEnabled = false,
  commandsEndpoint,
  eventsEndpoint,
  snapshotEndpoint,
  pusherConfig = null,
  PusherClass = globalThis.Pusher,
  fetchImpl = typeof fetch === 'function' ? fetch.bind(globalThis) : null,
  windowRef = typeof window === 'undefined' ? undefined : window,
  pollIntervalMs = 500,
  previewPlacement = () => {},
  confirmChangedMove = () => false,
  applyConfirmedPlacement = () => {},
  applyConfirmedPlacementBatch = () => {},
  applyConfirmedCombat = () => {},
  applyConfirmedBoardDomain = () => {},
  applyConfirmedRequestedTests = () => {},
  reconcileSnapshot = () => {},
  onError = (error) => console.warn('[VTT Sync V2] Token movement failed', error),
  onDiagnostic = () => {},
} = {}) {
  if (!enabled) {
    return {
      enabled: false,
      start: async () => false,
      stop: () => {},
      submitMoves: async () => [],
      undoMovementGroup: async () => null,
      submitPlacementOps: async () => null,
      changeTrigger: async () => false,
      settleTokenChanges: async () => {},
      submitCombatCommand: async () => null,
      submitBoardDomainCommands: async () => [],
      submitRequestedTestCommand: async () => null,
      ingestEvents: async () => null,
      getSocketId: () => null,
      claimCombatAutomation: async () => null,
      recover: async () => null,
      overlayBoardState: (boardState) => boardState,
      getEffectivePlacement: () => null,
      getConfirmedSnapshot: () => ({ revision: 0, state: {} }),
      getRevision: () => 0,
    };
  }
  if (!commandsEndpoint || !eventsEndpoint || !snapshotEndpoint || typeof fetchImpl !== 'function') {
    throw new TypeError('Live token movement requires command, event, and snapshot endpoints');
  }

  const store = createEntityStore();
  const recoveryClient = createRecoveryClient({
    endpoint: eventsEndpoint, fetchImpl,
    beginPartyRead: () => windowRef?.vttPartyTokens?.beginRead?.(),
    history: {
      watchScene: () => windowRef?.vttHistory?.watchScene?.(),
      notice: (scene, stamp) => windowRef?.vttHistory?.notice?.(scene, stamp),
    },
  });
  const pendingPreview = new Map();
  function paintPendingPreview(sceneId, placementId, preview) {
    const key = `${sceneId}:${placementId}`;
    const previous = pendingPreview.get(key);
    pendingPreview.set(key, preview);
    // submitMoves previews immediately, then submitOne refreshes confirmed
    // metadata. Avoid running the same DOM/floor/fog checks twice before POST.
    const fields = ['column', 'row', 'width', 'height', 'levelId', 'movementMode', 'flightHeight', '_supportSurfaceId'];
    if (!previous || fields.some(field => previous[field] !== preview[field])) {
      previewPlacement(sceneId, placementId, preview);
    }
  }
  let stopped = false;
  let startPromise = null;

  const changeRouter = {
    route(changeSet, context = {}) {
      if (changeSet?.snapshot) {
        reconcileSnapshot(store.getConfirmedSnapshot(), context);
        return;
      }
      for (const placementId of changeSet?.placements?.updated ?? []) {
        const sceneId = context?.event?.sceneId;
        const placement = placementFromSnapshot(
          store.getConfirmedSnapshot(),
          sceneId,
          placementId
        );
        if (!placement) continue;
        pendingPreview.delete(`${sceneId}:${placementId}`);
        applyConfirmedPlacement(sceneId, placementId, placement, context);
      }
      if (
        ['placement.batchApplied', 'levels.replaced'].includes(context?.event?.type)
        && (
          changeSet?.placements?.added?.length
          || changeSet?.placements?.updated?.length
          || changeSet?.placements?.removed?.length
        )
      ) {
        for (const mutation of context.event.payload?.mutations ?? []) {
          pendingPreview.delete(`${mutation.sceneId}:${mutation.placementId}`);
        }
        applyConfirmedPlacementBatch(
          store.getConfirmedSnapshot(),
          context.event.payload?.mutations ?? [],
          context
        );
      }
      if (changeSet?.combat && context?.event?.type === 'combat.transitioned') {
        applyConfirmedCombat(
          store.getConfirmedSnapshot(),
          context.event.payload?.combat ?? null,
          context.event.payload?.transition ?? null,
          context
        );
      }
      if (
        changeSet?.templates
        || changeSet?.drawings
        || changeSet?.pings
        || changeSet?.fog
        || changeSet?.levels
        || changeSet?.environment
        || changeSet?.grid
        || changeSet?.sceneRouting
      ) {
        applyConfirmedBoardDomain(
          store.getConfirmedSnapshot(),
          changeSet,
          context
        );
      }
      if (changeSet?.requestedTests) {
        applyConfirmedRequestedTests(
          store.getConfirmedSnapshot(),
          context.event?.payload ?? {},
          context
        );
      }
    },
  };
  const eventStream = createEventStream({
    store,
    localReceipt: event => commandClient.localReceipt(event),
    recoveryClient,
    loadSnapshot: () => fetchSnapshot(snapshotEndpoint, fetchImpl),
    changeRouter,
    onError,
    onDiagnostic,
  });
  let hasConnectedOnce = false;
  const pusherTransport = createPusherEventTransport({
    PusherClass,
    key: pusherConfig?.key,
    cluster: pusherConfig?.cluster,
    channel: pusherConfig?.syncV2Channel ?? pusherConfig?.channel,
    authEndpoint: pusherConfig?.syncV2AuthEndpoint ?? null,
    onEvent: (event, source) => eventStream.ingest(event, source).catch(onError),
    onConnectionChange: (change = {}) => {
      onDiagnostic('connectionStateChanged', change);
      if (change.current === 'connected') {
        const reason = hasConnectedOnce ? 'reconnected' : 'connected';
        hasConnectedOnce = true;
        onDiagnostic('connectionRecovery', { reason, revision: store.getRevision() });
        eventStream.recover().catch(onError);
      }
    },
  });
  const commandClient = createCommandClient({
    endpoint: commandsEndpoint,
    eventStream,
    fetchImpl,
    getRevision: () => store.getRevision(),
    getSocketId: () => pusherTransport.getSocketId(),
    onDiagnostic,
  });
  const recoveryPolling=createRecoveryPolling({recover:()=>eventStream.recover(),isRecovering:()=>eventStream.isRecovering(),windowRef,intervalMs:pollIntervalMs,getInterval:()=>pusherTransport.isSubscribed()?Math.max(2000,pollIntervalMs):pollIntervalMs,onError});

  async function start() {
    if (startPromise) return startPromise;
    startPromise = (async () => {
      const snapshot = await fetchSnapshot(snapshotEndpoint, fetchImpl);
      store.replaceSnapshot(snapshot, { authoritative: true, source: 'bootstrap' });
      onDiagnostic('bootstrapSnapshotApplied', { revision: store.getRevision() });
      reconcileSnapshot(store.getConfirmedSnapshot(), { source: 'bootstrap' });
      pusherTransport.connect();
      if (!stopped) recoveryPolling.start();
      return true;
    })().catch((error) => {
      startPromise = null;
      error.syncRecovery = true;
      onDiagnostic('bootstrapFailed', { status: error?.status ?? null, reason: error?.message });
      onError(error);
      throw error;
    });
    return startPromise;
  }

  function stop() {
    stopped = true;
    recoveryPolling.stop();
    pusherTransport.disconnect();
  }

  // Token changes from this browser go out one at a time. Each reads the token's revision when its
  // turn comes, so a change sent right after another (damage, then the push that follows it) carries
  // the revision the first one produced instead of the one both started from.
  const queueTokenChange = createSerialQueue({ stallMs: 0 });
  let needsReconciliation = false;
  function enqueueTokenChange(task) {
    return queueTokenChange(async () => {
      if (needsReconciliation) {
        // A poll already in flight may describe the world before the lost
        // reply. Finish it, then start a read that can cover this change.
        if (eventStream.isRecovering()) await eventStream.recover();
        await eventStream.recover();
        needsReconciliation = false;
      }
      try { return await task(); }
      catch (error) {
        if (error?.unconfirmed || error?.syncRecovery) needsReconciliation = true;
        throw error;
      }
    });
  }
  // History: which turn a move was made in is read when it is made, like the turn of any other change
  // (undo-client.js currentUndoTag), and sent with it when its turn in the queue comes.
  const turnWhenMade = new WeakMap();
  function submitOne(sceneId, move, origin, retry = true) {
    if (move && typeof move === 'object' && !turnWhenMade.has(move)) turnWhenMade.set(move, currentUndoTag());
    return enqueueTokenChange(() => sendOne(sceneId, move, origin, retry));
  }

  async function sendOne(sceneId, move, origin, retry = true) {
    const placementId = String(move?.placementId ?? move?.id ?? '').trim();
    if (!sceneId || !placementId) {
      throw new TypeError('A token move requires sceneId and placementId');
    }
    const current = placementFromSnapshot(store.getConfirmedSnapshot(), sceneId, placementId);
    if (!current) {
      await eventStream.recover();
    }
    const confirmed = placementFromSnapshot(store.getConfirmedSnapshot(), sceneId, placementId);
    if (!confirmed) {
      throw new Error(`Unknown Sync V2 placement: ${placementId}`);
    }
    // A route is valid only for the position it was measured from, including
    // while waiting in the local command queue.
    if (move.originRevision != null && move.originRevision !== confirmed._entityRevision) {
      pendingPreview.delete(`${sceneId}:${placementId}`);
      applyConfirmedPlacement(sceneId, placementId, confirmed, {source:'rejected'});
      throw new Error('Token changed. Choose a new route.');
    }
    let path = move.path || [];
    if (originChanged(origin, confirmed)) {
      pendingPreview.delete(`${sceneId}:${placementId}`);
      applyConfirmedPlacement(sceneId, placementId, confirmed, { source: 'conflict' });
      if (move.walkTarget || move.ledgeClimb || move.ledgeDescent || move.teleportChoice || move.forcedDestination || move.undoRevision !== undefined ||
          !await confirmChangedMove({ sceneId, placementId, origin, confirmed, move })) {
        const cancelled = new Error('The token moved elsewhere. Its latest position was kept.');
        cancelled.moveCancelled = true;
        throw cancelled;
      }
      // A route drawn from the previous square is stale. The server checks
      // the new direct path, including walls, height and movement cost.
      path = [];
    }
    const preview = {
      ...confirmed,
      column: Number(move.column),
      row: Number(move.row),
    };
    // `unseen`: a move this browser expects the server to refuse (a player's step into a wall).
    // It is sent, the server decides, and the token is not drawn on the new square meanwhile.
    if (!move.unseen) paintPendingPreview(sceneId, placementId, preview);

    try {
      return await commandClient.submit(
        'token.move',
        {
          placementId,
          column: preview.column,
          row: preview.row,
          movementKind: move.movementKind || 'walk',
          path,
          ...(move.teleportChoice ? {teleportChoice:move.teleportChoice} : {}),
          ...(move.ledgeClimb ? {ledgeClimb:move.ledgeClimb} : {}),
          ...(move.ledgeDescent ? {ledgeDescent:move.ledgeDescent} : {}),
          ...(move.walkTarget ? {walkTarget:move.walkTarget} : {}),
          ...(move.forcedDestination ? {forcedDestination:move.forcedDestination} : {}),
          ...(move.climbLow === true ? {climbLow:true} : {}),
          ...(move.moveAnyway === true ? {moveAnyway:true} : {}),
          ...(move.climbDown === true ? {climbDown:true} : {}),
          ...(move.undoRevision !== undefined ? { undoRevision: move.undoRevision } : {}),
          ...(move.undoRevision === undefined ? (turnWhenMade.get(move) || currentUndoTag()) : {}),
        },
        {
          sceneId,
          entityId: placementId,
          entityRevision: Number(confirmed._entityRevision) || 0,
        }
      );
    } catch (error) {
      const conflictSnapshot = error?.response?.snapshot;
      if (error?.status === 409 && conflictSnapshot) {
        store.replaceSnapshot(conflictSnapshot, { authoritative: true, source: 'conflict' });
        reconcileSnapshot(store.getConfirmedSnapshot(), { source: 'conflict' });
        pendingPreview.delete(`${sceneId}:${placementId}`);
        if (retry && move.originRevision == null && !move.ledgeClimb && !move.ledgeDescent &&
            !move.walkTarget && !move.teleportChoice && !move.forcedDestination && move.undoRevision === undefined &&
            (!error.response.error || error.response.error === 'entity_revision_mismatch')) {
          onDiagnostic('commandState', { operationId: error.operationId, type: 'token.move', status: 'superseded' });
          return sendOne(sceneId, move, confirmed, false);
        }
      }
      pendingPreview.delete(`${sceneId}:${placementId}`);
      const latest = placementFromSnapshot(store.getConfirmedSnapshot(), sceneId, placementId);
      if (latest) {
        applyConfirmedPlacement(sceneId, placementId, latest, { source: 'rejected' });
      }
      throw error;
    }
  }

  async function submitMoves(sceneId, moves, plannedOrigins = null) {
    const origins = new Map();
    for (const move of moves ?? []) {
      const placementId = String(move?.placementId ?? move?.id ?? '').trim();
      if (!placementId) continue;
      origins.set(move, plannedOrigins?.[placementId] ?? getEffectivePlacement(sceneId, placementId));
      if (move.unseen) continue;
      const current = getEffectivePlacement(sceneId, placementId) ?? {};
      const preview = { ...current, ...move, id: placementId };
      paintPendingPreview(sceneId, placementId, preview);
    }
    await start();
    if (placementsEnabled && (moves?.length ?? 0) > 1) {
      try {
        if (moves.some(move => originChanged(origins.get(move),
          placementFromSnapshot(store.getConfirmedSnapshot(), sceneId, move.placementId ?? move.id)))) {
          const error = new Error('A group member moved. Check the route before moving the group.');
          error.moveCancelled = true;
          throw error;
        }
        const result = await submitPlacementOps(
          moves.map((move) => ({
            type: 'placement.move',
            sceneId,
            placementId: String(move?.placementId ?? move?.id ?? '').trim(),
            column: Number(move?.column),
            row: Number(move?.row),
            movementKind: move.movementKind || 'walk',
            path: move.path || [],
            ...(move.teleportChoice?{teleportChoice:move.teleportChoice}:{}),
            // Each token's own answers to the wall questions (board-interactions.js).
            ...(move.climbLow === true ? {climbLow:true} : {}),
            ...(move.moveAnyway === true ? {moveAnyway:true} : {}),
            ...(move.climbDown === true ? {climbDown:true} : {}),
          }))
        );
        return [result];
      } catch (error) {
        for (const move of moves) {
          const placementId = String(move?.placementId ?? move?.id ?? '').trim();
          pendingPreview.delete(`${sceneId}:${placementId}`);
          const confirmed = placementFromSnapshot(store.getConfirmedSnapshot(), sceneId, placementId);
          if (confirmed) applyConfirmedPlacement(sceneId, placementId, confirmed, { source: 'rejected' });
        }
        throw error;
      }
    }
    const results = [];
    for (const move of moves ?? []) {
      results.push(await submitOne(sceneId, move, origins.get(move)));
    }
    return results;
  }

  function legacyOpsToActions(ops) {
    const actions = [];
    const patchIndex = new Map();
    for (const op of ops ?? []) {
      const sceneId = String(op?.sceneId ?? '').trim();
      const placementId = String(op?.placementId ?? op?.placement?.id ?? '').trim();
      if (!sceneId || !placementId) continue;
      const current = placementFromSnapshot(store.getConfirmedSnapshot(), sceneId, placementId);
      if (op.type === 'placement.add') {
        actions.push({
          kind: 'add',
          sceneId,
          placementId,
          placement: { ...(op.placement ?? {}), id: placementId },
        });
      } else if (op.type === 'placement.remove') {
        actions.push({
          kind: 'remove',
          sceneId,
          placementId,
          entityRevision: Number(current?._entityRevision) || 0,
        });
      } else if (op.type === 'placement.update' || op.type === 'placement.move') {
        const patch = op.type === 'placement.move'
          ? { column: Number(op.column), row: Number(op.row) }
          : { ...(op.patch ?? {}) };
        const key = `${sceneId}:${placementId}`;
        const existingIndex = patchIndex.get(key);
        if (Number.isInteger(existingIndex) && actions[existingIndex]?.kind === 'patch') {
          actions[existingIndex].patch = { ...actions[existingIndex].patch, ...patch };
          if (Object.hasOwn(patch, 'column') || Object.hasOwn(patch, 'row')) {
            actions[existingIndex].movementKind = op.movementKind || (op.type === 'placement.move' ? 'walk' : 'forced');
            actions[existingIndex].path = op.path || [];
          }
        } else {
          patchIndex.set(key, actions.length);
          actions.push({
            kind: 'patch',
            sceneId,
            placementId,
            patch,
            movementKind: op.movementKind || (op.type === 'placement.move' ? 'walk' : 'forced'),
            ...(op.teleportChoice ? {teleportChoice:op.teleportChoice} : {}),
            ...(op.climbLow === true ? {climbLow:true} : {}),
            ...(op.moveAnyway === true ? {moveAnyway:true} : {}),
            ...(op.climbDown === true ? {climbDown:true} : {}),
            ...(op.forcedDestination ? {forcedDestination:op.forcedDestination,collisionDamageType:op.collisionDamageType||''} : {}),
            path: op.path || [],
            entityRevision: Number(current?._entityRevision) || 0,
          });
        }
      }
    }
    return actions;
  }

  // Freeze just the tokens touched by this operation. A queued edit must keep
  // the baseline the user saw, even if a poll arrives before it reaches the wire.
  function planPlacementOps(ops) {
    const intents = new Map();
    for (const op of ops ?? []) {
      if (op.staminaIntent) intents.set(`${op.sceneId}:${op.placementId}`, op.staminaIntent);
    }
    const snapshot = store.getConfirmedSnapshot();
    return legacyOpsToActions(ops).map((action) => ({
      action: clone(action),
      previous: placementFromSnapshot(snapshot, action.sceneId, action.placementId),
      intent: intents.get(`${action.sceneId}:${action.placementId}`),
    }));
  }

  function preparePlacementActions(plan) {
    const snapshot = store.getConfirmedSnapshot();
    const actions = [];
    const staminaChanges = [];
    for (const { action, previous, intent } of plan) {
      const { sceneId, placementId } = action;
      const current = placementFromSnapshot(snapshot, sceneId, placementId);
      if (action.kind === 'add') {
        if (current && !previous) return null;
        actions.push(action);
        continue;
      }
      if (!previous || !current) {
        if (previous !== current) return null;
        actions.push(action);
        continue;
      }
      // A reduction restores two pools as one edit. A newer hit, heal or grant must
      // never be overwritten by an absolute patch calculated before the queue drained.
      if (intent?.mode === 'refund'
          && (Number(current.hp?.current) !== intent.current || (Number(current.tempStamina) || 0) !== intent.temp)) return null;
      let patch = action.patch;
      if (previous._entityRevision !== current._entityRevision) {
        if (action.kind !== 'patch') return null;
        if ((action.forcedDestination || action.teleportChoice || 'column' in patch || 'row' in patch)
            && originChanged(previous, current)) return null;
        const rebased = rebasePlacementPatch(previous, current, patch, intent);
        if (!rebased) return null;
        patch = rebased.patch;
      }
      actions.push({ ...action, ...(patch ? { patch } : {}), entityRevision: Number(current._entityRevision) || 0 });
      if (patch && (patch.hp || Object.hasOwn(patch, 'tempStamina'))) {
        staminaChanges.push({
          sceneId, placementId, before: current.hp?.current, now: patch.hp?.current ?? current.hp?.current,
          tempBefore: Number(current.tempStamina) || 0,
          temp: Number(Object.hasOwn(patch, 'tempStamina') ? patch.tempStamina : current.tempStamina) || 0,
        });
      }
    }
    return { actions, staminaChanges };
  }

  // A reaction competes for one particular offer. Use the existing revision-checked placement batch.
  // Do not merge whole ready lists from stale tabs, even when both tabs would produce identical values.
  function changeTrigger(sceneId, placementId, edit, tag = currentUndoTag()) {
    if (!placementsEnabled) return Promise.resolve(false);
    return enqueueTokenChange(async () => {
      await start();
      for (let attempt = 0; attempt < 2; attempt++) {
        const snapshot = store.getConfirmedSnapshot();
        const placement = placementFromSnapshot(snapshot, sceneId, placementId);
        if (!placement) return false;
        const patch = edit({ ...placement }, snapshot.state.combat?.[sceneId]);
        if (!patch) return false;
        const action = { kind: 'patch', sceneId, placementId, entityRevision: Number(placement._entityRevision) || 0, patch };
        try {
          await commandClient.submit('placement.batch', { ...tag, actions: [action] });
          return true;
        } catch (error) {
          if (error.status !== 409 || !error.response?.snapshot) throw error;
          store.replaceSnapshot(error.response.snapshot, { authoritative: true, source: 'conflict' });
          reconcileSnapshot(store.getConfirmedSnapshot(), { source: 'conflict' });
          if (error.response.error !== 'entity_revision_mismatch' || attempt) throw error;
          onDiagnostic('commandState', { operationId: error.operationId, type: 'placement.batch', status: 'superseded' });
        }
      }
      return false;
    });
  }

  async function submitPlacementOps(ops, retry = true) {
    if (!placementsEnabled) return null;
    // Which undo step the change belongs to is read now, when the change is made, not when its turn in the queue
    // comes: what an ability does is no longer waited for one change at a time (December 2, 2026), so its later
    // changes can be sent after the ability itself has finished.
    // History: the sum behind a Stamina change goes with the save that carries it (undo-client.js noteUndo).
    const undoNotes = takeUndoNotes((Array.isArray(ops) ? ops : []).filter((op) => op?.patch && ('hp' in op.patch || 'tempStamina' in op.patch)).map((op) => op.placementId));
    const undoTag = Object.keys(undoNotes).length ? { ...currentUndoTag(), undoNotes } : currentUndoTag();
    // Bootstrap may still be pending when a tool is opened for the first time.
    const plan = store.getConfirmedSnapshot().state.placements ? planPlacementOps(ops) : null;
    return enqueueTokenChange(async () => {
      await start();
      return sendPlacementOps(plan ?? planPlacementOps(ops), retry, undoTag);
    });
  }

  async function sendPlacementOps(plan, retry, undoTag) {
    const prepared = preparePlacementActions(plan);
    if (!prepared) {
      reconcileSnapshot(store.getConfirmedSnapshot(), { source: 'conflict' });
      const error = new Error('This token changed in the same fields. Review its current state before trying again.');
      error.status = 409;
      throw error;
    }
    const { actions, staminaChanges } = prepared;
    if (!actions.length) return null;
    try {
      const hero = plan.length === 1 && staminaChanges.length === 1 && plan[0].intent?.hero;
      const result = await commandClient.submit('placement.batch', { actions, ...undoTag, ...(hero ? { staminaHero: hero } : {}) });
      return { ...result, staminaChanges };
    } catch (error) {
      const snapshot = error?.response?.snapshot;
      if (error?.status === 409 && snapshot) {
        store.replaceSnapshot(snapshot, { authoritative: true, source: 'conflict' });
        reconcileSnapshot(store.getConfirmedSnapshot(), { source: 'conflict' });
        if (retry && !actions.some(action => action.forcedDestination || action.teleportChoice)
            && (!error.response.error || error.response.error === 'entity_revision_mismatch')) {
          onDiagnostic('commandState', { operationId: error.operationId, type: 'placement.batch', status: 'superseded' });
          return sendPlacementOps(plan, false, undoTag);
        }
        if (!retry && error.response.error === 'entity_revision_mismatch') {
          error.message = 'Your change clashed with another change to this token. Check the token and try again.';
        }
      } else {
        reconcileSnapshot(store.getConfirmedSnapshot(), { source: 'rejected' });
      }
      throw error;
    }
  }

  async function undoMovementGroup(sceneId, placementId, receiptRevision) {
    if (!placementsEnabled) throw new Error('Group movement undo is unavailable.');
    await start();
    try {
      return await commandClient.submit('movement.undoGroup', {}, {
        sceneId, entityId: placementId, entityRevision: receiptRevision,
      });
    } catch (error) {
      const snapshot = error?.response?.snapshot;
      if (error?.status === 409 && snapshot) {
        store.replaceSnapshot(snapshot, { authoritative: true, source: 'conflict' });
      }
      reconcileSnapshot(store.getConfirmedSnapshot(), { source: 'rejected' });
      // A fresh command could target a different group. Only the command client's
      // identical-operation network retry is safe for this action.
      throw error;
    }
  }

  async function submitCombatCommand(type, sceneId, payload = {}, tag = type === 'combat.patch' ? currentUndoTag() : null) {
    if (!combatEnabled) return null;
    if (!sceneId) {
      throw new TypeError('A combat command requires sceneId');
    }
    await start();
    try {
      return await commandClient.submit(type, type === 'combat.patch' ? { ...payload, ...tag } : payload, { sceneId });
    } catch (error) {
      const conflictSnapshot = error?.response?.snapshot;
      if (error?.status === 409 && conflictSnapshot) {
        store.replaceSnapshot(conflictSnapshot, { authoritative: true, source: 'conflict' });
        reconcileSnapshot(store.getConfirmedSnapshot(), { source: 'conflict' });
      }
      throw error;
    }
  }

  // Events another endpoint answered with (turn undo): applied here as this page's own, in order.
  async function ingestEvents(events) {
    await start();
    for (const event of Array.isArray(events) ? events : []) {
      if (event && typeof event === 'object') await eventStream.ingest(event, 'acknowledgement');
    }
  }

  async function submitRequestedTestCommand(type, sceneId, requestId, payload = {}) {
    if (!sceneId || !requestId) {
      throw new TypeError('A requested-test command requires sceneId and requestId');
    }
    await start();
    try {
      return await commandClient.submit(type, payload, {
        sceneId,
        entityId: requestId,
      });
    } catch (error) {
      const conflictSnapshot = error?.response?.snapshot;
      if (error?.status === 409 && conflictSnapshot) {
        store.replaceSnapshot(conflictSnapshot, { authoritative: true, source: 'conflict' });
        reconcileSnapshot(store.getConfirmedSnapshot(), { source: 'conflict' });
      }
      throw error;
    }
  }

  function boardDomainEntityRevision(type, sceneId, entityId) {
    const state = store.getConfirmedSnapshot()?.state ?? {};
    if (type.startsWith('template.')) {
      return Number(state.templates?.[sceneId]?.[entityId]?._entityRevision) || 0;
    }
    if (type.startsWith('drawing.')) {
      return Number(state.drawings?.[sceneId]?.[entityId]?._entityRevision) || 0;
    }
    if (
      type === 'fog.set'
      || type === 'levels.set'
      || type === 'level.delete'
      || type === 'level.user.set'
      || type === 'level.activate'
      || type === 'grid.set'
      || type === 'environment.set'
      || type === 'environment.portal.set'
      || type === 'environment.terrain.patch'
    ) {
      return Number(state.sceneConfig?.[sceneId]?._revision) || 0;
    }
    if (type === 'scene.activate' || type === 'routing.set') {
      return Number(state.routing?._revision) || 0;
    }
    return 0;
  }

  async function submitBoardDomainCommands(commands, retry = true) {
    if (!boardDomainsEnabled || !Array.isArray(commands) || commands.length === 0) {
      return [];
    }
    await start();
    const results = [];
    for (const descriptor of commands) {
      const type = String(descriptor?.type ?? '');
      const sceneId = descriptor?.sceneId ?? null;
      const entityId = descriptor?.entityId ?? null;
      try {
        results.push(await commandClient.submit(
          type,
          descriptor?.payload ?? {},
          {
            sceneId,
            entityId,
            entityRevision: boardDomainEntityRevision(type, sceneId, entityId),
          }
        ));
      } catch (error) {
        const conflictSnapshot = error?.response?.snapshot;
        const retryableSharedConfig = new Set([
          'fog.set', 'levels.set', 'level.user.set', 'level.activate',
          'grid.set', 'scene.activate', 'routing.set', 'environment.set', 'environment.portal.set', 'environment.terrain.patch',
        ]);
        if (error?.status === 409 && conflictSnapshot) {
          store.replaceSnapshot(conflictSnapshot, { authoritative: true, source: 'conflict' });
          reconcileSnapshot(store.getConfirmedSnapshot(), { source: 'conflict' });
        }
        if (
          retry
          && error?.status === 409
          && conflictSnapshot
          && retryableSharedConfig.has(type)
        ) {
          // Only this edit's retry replaces its conflict. A different change
          // to the same field must never clear an earlier timeout.
          const retried = await submitBoardDomainCommands(commands.slice(results.length), false);
          onDiagnostic('commandState', { operationId: error.operationId, type, status: 'superseded' });
          return [
            ...results,
            ...retried,
          ];
        }
        throw error;
      }
    }
    return results;
  }

  function automationClaimOperationId(transitionOperationId, boundary = 'transition') {
    const direct = `combat-automation:${boundary}:${transitionOperationId}`;
    if (direct.length <= 128) return direct;
    let first = 2166136261;
    let second = 2246822519;
    const hashInput = `${boundary}:${transitionOperationId}`;
    for (let index = 0; index < hashInput.length; index += 1) {
      const code = hashInput.charCodeAt(index);
      first = Math.imul(first ^ code, 16777619) >>> 0;
      second = Math.imul(second ^ code, 3266489917) >>> 0;
    }
    return `combat-automation:${first.toString(16)}${second.toString(16)}`;
  }

  async function claimCombatAutomation(sceneId, transitionOperationId, boundary = 'transition') {
    if (!combatEnabled) return null;
    const target = String(transitionOperationId ?? '').trim();
    if (!sceneId || !target) {
      throw new TypeError('A combat automation claim requires sceneId and transition operation ID');
    }
    await start();
    return commandClient.submit(
      'combat.automation.claim',
      { transitionOperationId: target, boundary },
      {
        sceneId,
        operationId: automationClaimOperationId(target, boundary),
      }
    );
  }

  function overlayBoardState(boardState) {
    if (!boardState || typeof boardState !== 'object') return boardState;
    const snapshot = store.getConfirmedSnapshot();
    boardState.placements =
      boardState.placements && typeof boardState.placements === 'object'
        ? boardState.placements
        : {};
    for (const [sceneId, placements] of Object.entries(snapshot?.state?.placements ?? {})) {
      boardState.placements[sceneId] = Object.values(placements ?? {}).map((placement) => ({
        ...placement,
        _syncV2EntityRevision: placement._entityRevision,
      }));
    }
    boardState.sceneState =
      boardState.sceneState && typeof boardState.sceneState === 'object'
        ? boardState.sceneState
        : {};
    for (const [sceneId, combat] of Object.entries(snapshot?.state?.combat ?? {})) {
      boardState.sceneState[sceneId] =
        boardState.sceneState[sceneId] && typeof boardState.sceneState[sceneId] === 'object'
          ? boardState.sceneState[sceneId]
          : {};
      boardState.sceneState[sceneId].combat = clone(combat);
    }
    for (const [sceneId, templates] of Object.entries(snapshot?.state?.templates ?? {})) {
      boardState.templates = boardState.templates && typeof boardState.templates === 'object'
        ? boardState.templates
        : {};
      boardState.templates[sceneId] = Object.values(templates ?? {}).map((entry) => clone(entry));
    }
    for (const [sceneId, drawings] of Object.entries(snapshot?.state?.drawings ?? {})) {
      boardState.drawings = boardState.drawings && typeof boardState.drawings === 'object'
        ? boardState.drawings
        : {};
      boardState.drawings[sceneId] = Object.values(drawings ?? {}).map((entry) => clone(entry));
    }
    if (snapshot?.state?.pings && typeof snapshot.state.pings === 'object') {
      boardState.pings = Object.values(snapshot.state.pings).map((entry) => clone(entry));
    }
    for (const [sceneId, config] of Object.entries(snapshot?.state?.sceneConfig ?? {})) {
      boardState.sceneState[sceneId] =
        boardState.sceneState[sceneId] && typeof boardState.sceneState[sceneId] === 'object'
          ? boardState.sceneState[sceneId]
          : {};
      for (const field of ['grid', 'fogOfWar', 'mapLevels', 'userLevelState', 'pcTokenAssociations', 'environment']) {
        if (Object.prototype.hasOwnProperty.call(config ?? {}, field)) {
          // A scene's design is handed over as the copy already made of it while it is unchanged,
          // so that laying the confirmed state over the board does not copy every map again.
          // It is a copy of that copy, so the board's own state never holds the object a reader of the
          // confirmed snapshot is given.
          boardState.sceneState[sceneId][field] = field === 'environment' ? copyDesigns(copyDesigns(config[field] ?? {})) : clone(config[field]);
        }
      }
    }
    for (const [field, value] of Object.entries(snapshot?.state?.routing ?? {})) {
      // A field the server cleared stays null (a deleted scene: no scene open, players on none), never an empty object.
      if (!field.startsWith('_')) boardState[field] = value === null || typeof value !== 'object' ? value ?? null : clone(value);
    }
    return boardState;
  }

  function getEffectivePlacement(sceneId, placementId) {
    return pendingPreview.get(`${sceneId}:${placementId}`)
      ?? placementFromSnapshot(store.getConfirmedSnapshot(), sceneId, placementId);
  }

  return {
    enabled: true,
    start,
    stop,
    submitMoves,
    undoMovementGroup,
    submitPlacementOps,
    changeTrigger,
    settleTokenChanges: () => enqueueTokenChange(() => undefined),
    submitCombatCommand,
    submitBoardDomainCommands,
    submitRequestedTestCommand,
    claimCombatAutomation,
    ingestEvents,
    getSocketId: () => pusherTransport?.getSocketId?.() ?? null,
    recover: () => eventStream.recover(),
    overlayBoardState,
    getEffectivePlacement,
    // A pointer preview needs four numbers, never a copy of every token
    // and every scene. Keep the store's internal snapshot private.
    movementRevisions(sceneId, placementId) {
      const state = store.getConfirmedSnapshot().state;
      const config = state?.sceneConfig?.[sceneId];
      return [config?.environment?.walls?.revision, config?.environment?.terrain?.revision,
        config?._revision, state?.placements?.[sceneId]?.[placementId]?._entityRevision];
    },
    getConfirmedSnapshot: () => store.getSnapshot(),
    getRevision: () => store.getRevision(),
    __testing: { store, eventStream, pendingPreview, pusherTransport },
  };
}
