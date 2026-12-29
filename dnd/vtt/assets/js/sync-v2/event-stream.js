import { reduceCanonicalEvent } from './event-reducer.js';

function eventRevision(event) {
  const revision = Number(event?.revision);
  return Number.isSafeInteger(revision) && revision > 0 ? revision : null;
}

export function createEventStream({
  store,
  recoveryClient = null,
  loadSnapshot = null,
  changeRouter = null,
  localReceipt = () => null,
  onError = () => {},
  onDiagnostic = () => {},
  maxBufferedEvents = 1000,
} = {}) {
  if (!store || typeof store.getSnapshot !== 'function' || typeof store.commit !== 'function') {
    throw new TypeError('Event stream requires a Sync V2 entity store');
  }

  const buffer = new Map();
  const bufferLimit = Math.max(1, Math.trunc(Number(maxBufferedEvents)) || 1000);
  let needSnapshot = false;
  let pendingPrivateRevision = 0;
  let recoveryPromise = null;
  const getConfirmedSnapshot = () =>
    store.getConfirmedSnapshot?.() ?? store.getSnapshot();

  function applyOne(event, source, deferred = null) {
    const result = reduceCanonicalEvent(getConfirmedSnapshot(), event);
    if (result.status === 'applied') {
      // The authenticated stream and the POST can arrive in either order.
      // Route a proven local move once, with the same undo and entry hooks.
      const receipt = source === 'acknowledgement' ? null : localReceipt(event);
      if (receipt?.local) {
        source = 'acknowledgement';
        if (receipt.undoGroup) event = { ...event, localUndoGroup: receipt.undoGroup };
      }
      store.commit(result.snapshot, { ...result.changeSet, source });
      // A creation and its cancellation can be in one catch-up interval.
      // Only show the final authorized request list to the roll coordinator.
      if (deferred && result.changeSet.requestedTests) {
        deferred.tests = { changes: result.changeSet, context: { source, event } };
      } else {
        changeRouter?.route?.(result.changeSet, { source, event });
      }
      receipt?.confirm();
      onDiagnostic('eventApplied', { source, revision: event.revision, type: event.type });
    }
    return result;
  }

  function prune() {
    // A push, acknowledgement or conflict snapshot may have overtaken an in-flight poll.
    for (const revision of buffer.keys()) {
      if (revision <= store.getRevision()) buffer.delete(revision);
    }
  }

  function overflow() {
    buffer.clear();
    needSnapshot = true;
    onDiagnostic('bufferOverflow', { limit: bufferLimit });
  }

  function flushBuffer(deferred = {}) {
    prune();
    let applied = 0;
    while (buffer.has(store.getRevision() + 1)) {
      const revision = store.getRevision() + 1;
      const event = buffer.get(revision);
      buffer.delete(revision);
      const result = applyOne(event, 'buffer', deferred);
      if (result.status !== 'applied') {
        onError(new Error(`Buffered Sync V2 event ${revision} could not be applied`), result);
        onDiagnostic('bufferApplyFailed', { revision, reason: result.reason ?? result.status });
        break;
      }
      applied += 1;
    }
    if (deferred.tests) changeRouter?.route?.(deferred.tests.changes, deferred.tests.context);
    if (pendingPrivateRevision <= store.getRevision()) pendingPrivateRevision = 0;
    return applied;
  }

  async function runRecovery() {
    if (!recoveryClient || typeof recoveryClient.recoverAfter !== 'function') {
      return null;
    }
    if (recoveryPromise) {
      return recoveryPromise;
    }

    recoveryPromise = (async () => {
      const requestedRevision = store.getRevision();
      onDiagnostic('recoveryStarted', {
        afterRevision: requestedRevision,
        bufferedRevisions: buffer.size,
      });
      let recovery = needSnapshot && loadSnapshot ? null : await recoveryClient.recoverAfter(requestedRevision);
      prune();
      if (recovery?.mode === 'events' && Array.isArray(recovery.events)) {
        if (Number(recovery.fromRevision) !== requestedRevision || !Number.isSafeInteger(Number(recovery.revision))
          || Number(recovery.revision) < requestedRevision) {
          throw new Error('Sync V2 recovery cursor metadata is invalid');
        }
        // Validate the entire interval before adding anything to the live
        // buffer. A truncated poll cannot leave a prefix for a later push.
        let expected = requestedRevision + 1, incoming = 0;
        for (const event of recovery.events) {
          const revision = eventRevision(event);
          if (revision !== expected) {
            throw new Error(`Sync V2 recovery events are not contiguous at revision ${expected}`);
          }
          if (revision > store.getRevision() && !buffer.has(revision)) incoming++;
          expected++;
        }
        if (expected - 1 !== Number(recovery.revision)) {
          throw new Error('Sync V2 recovery response ended before its declared revision');
        }
        if (incoming + buffer.size > bufferLimit) overflow();
      }
      if (needSnapshot && recovery?.mode !== 'snapshot') {
        if (!loadSnapshot) throw new Error('Sync V2 recovery needs a fresh snapshot');
        recovery = { mode: 'snapshot', snapshot: await loadSnapshot(), reason: 'buffer_limit' };
      }
      if (recovery?.mode === 'snapshot' && recovery.snapshot) {
        if (recovery.snapshot.revision < store.getRevision()) {
          onDiagnostic('recoverySnapshotOvertaken', { revision: recovery.snapshot.revision });
        } else {
          const replaced = store.replaceSnapshot(recovery.snapshot, {
            authoritative: true,
            source: 'recovery',
          });
          if (!replaced.applied) {
            throw new Error('Authoritative Sync V2 recovery snapshot was rejected');
          }
          changeRouter?.route?.(replaced.changeSet, { source: 'recovery' });
          onDiagnostic('recoverySnapshotApplied', {
            revision: store.getRevision(),
            reason: recovery.reason ?? null,
          });
        }
        needSnapshot = false;
      } else if (recovery?.mode === 'events' && Array.isArray(recovery.events)) {
        for (const event of recovery.events) {
          const revision = eventRevision(event);
          if (revision > store.getRevision()) buffer.set(revision, event);
        }
        onDiagnostic('recoveryEventsReceived', {
          fromRevision: requestedRevision,
          throughRevision: Number(recovery.revision),
          count: recovery.events.length,
        });
      } else {
        throw new Error('Sync V2 recovery response has an unsupported shape');
      }
      flushBuffer();
      if (recovery?.mode === 'events' && store.getRevision() < Number(recovery.revision)) {
        throw new Error('Sync V2 recovery could not apply every event in the interval');
      }
      if (pendingPrivateRevision) onDiagnostic('privateRecoveryPending', { revision: pendingPrivateRevision });
      const nextBuffered = Math.min(...buffer.keys());
      if (Number.isFinite(nextBuffered) && nextBuffered > store.getRevision() + 1) {
        throw new Error(
          `Sync V2 recovery remained incomplete at revision ${store.getRevision()}`
        );
      }
      onDiagnostic('recoveryCompleted', {
        revision: store.getRevision(),
        bufferedRevisions: buffer.size,
      });
      return recovery;
    })()
      .catch((error) => {
        error.syncRecovery = true;
        onDiagnostic('recoveryFailed', { status: error?.status ?? null, reason: error?.message });
        onError(error);
        throw error;
      })
      .finally(() => {
        recoveryPromise = null;
      });
    return recoveryPromise;
  }

  async function ingest(event, source = 'transport') {
    const revision = eventRevision(event);
    if (event?.type === 'sync.recoveryRequired' && revision !== null) {
      for(let attempt=0;attempt<3&&revision>store.getRevision();attempt++)await runRecovery();
      if(revision>store.getRevision())throw Error('Recovery notice remains ahead of the local revision');
      return {status:'recovered',revision:store.getRevision()};
    }
    if (revision === null) {
      return { status: 'invalid', reason: 'invalid_revision' };
    }
    // Only the authenticated read can decide whether this player has a private prompt.
    // An older poll can complete short of the notice. Try one fresh read in that case.
    // A failed read leaves the cursor in place for normal recovery polling and backoff.
    if (event?.type === 'sync.redacted' && event?.payload?.ask === true && revision > store.getRevision()) {
      pendingPrivateRevision = Math.max(pendingPrivateRevision, revision);
      const joined = !!recoveryPromise;
      try {
        await runRecovery();
        if (joined && revision > store.getRevision()) await runRecovery();
      } catch { /* runRecovery already reported this failure */ }
      return revision <= store.getRevision()
        ? { status: 'recovered', revision: store.getRevision() }
        : { status: 'pending', revision, currentRevision: store.getRevision() };
    }
    if (revision <= store.getRevision()) {
      return applyOne(event, source);
    }
    if (revision > store.getRevision() + 1) {
      const buffered = buffer.get(revision);
      if (
        buffered
        && buffered.operationId !== event.operationId
      ) {
        onError(new Error(`Conflicting Sync V2 events claimed revision ${revision}`));
        onDiagnostic('bufferRevisionConflict', { revision });
      } else {
        buffer.set(revision, event);
      }
      if (buffer.size > bufferLimit) overflow();
      onDiagnostic('revisionGap', {
        currentRevision: store.getRevision(),
        receivedRevision: revision,
      });
      await runRecovery();
      return {
        status: 'buffered',
        revision,
        currentRevision: store.getRevision(),
      };
    }
    const deferred = {};
    const result = applyOne(event, source, deferred);
    if (result.status === 'applied') {
      flushBuffer(deferred);
    } else if (result.status === 'invalid' && recoveryClient) {
      onDiagnostic('invalidEventRecovery', { revision, reason: result.reason });
      await runRecovery();
    }
    return result;
  }

  return {
    ingest,
    recover: runRecovery,
    getBufferedRevisions: () => Array.from(buffer.keys()).sort((a, b) => a - b),
    isRecovering: () => recoveryPromise !== null,
  };
}

/**
 * Pusher transport adapter. It only forwards event envelopes to the stream;
 * it contains no reducer, game rule, persistence, or DOM behavior.
 */
export function createPusherEventTransport({
  PusherClass,
  key,
  cluster,
  channel,
  authEndpoint = null,
  onEvent,
  onConnectionChange = () => {},
} = {}) {
  if (typeof PusherClass !== 'function' || !key || !cluster || !channel) {
    return {
      connect: () => false,
      disconnect: () => {},
      getSocketId: () => null,
      getState: () => 'unavailable',
      isSubscribed: () => false,
    };
  }
  if (typeof onEvent !== 'function') {
    throw new TypeError('Pusher Sync V2 transport requires an onEvent callback');
  }

  let client = null;
  let subscription = null;
  let subscribed = false;
  function connect() {
    if (client) {
      return true;
    }
    const options = { cluster, forceTLS: true, disableStats: true };
    if (authEndpoint) {
      options.channelAuthorization = { endpoint: authEndpoint };
    }
    client = new PusherClass(key, options);
    client.connection?.bind?.('state_change', (change) => {
      if (change.current !== 'connected') subscribed = false;
      onConnectionChange(change);
    });
    subscription = client.subscribe(channel);
    subscription.bind?.('pusher:subscription_succeeded', () => { subscribed = true; });
    subscription.bind?.('pusher:subscription_error', (error) => {
      subscribed = false;
      onConnectionChange({ current: 'subscription_error', error });
    });
    subscription.bind('sync-v2-event', (message) => {
      if (message?.event && typeof message.event === 'object') {
        onEvent(message.event, 'pusher');
      }
    });
    return true;
  }

  function disconnect() {
    subscribed = false;
    if (subscription && client) {
      client.unsubscribe?.(channel);
    }
    client?.disconnect?.();
    subscription = null;
    client = null;
  }

  return {
    connect,
    disconnect,
    getSocketId: () => client?.connection?.socket_id ?? null,
    isSubscribed: () => subscribed && client?.connection?.state === 'connected',
    getState: () => client?.connection?.state ?? (client ? 'initialized' : 'disconnected'),
  };
}
