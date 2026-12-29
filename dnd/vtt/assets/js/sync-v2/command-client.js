import { createPendingCommands } from './pending-commands.js';
import { retryAfterMilliseconds } from './retry-after.js';
import { attachHttpErrorDetails } from './http-error-details.js';

// Bound the complete read, including a response body that stalls after headers.
// A late response must never be ingested by a caller that already timed out.
export async function fetchCommandResponse(fetchImpl, endpoint, options, timeoutMs = 12000, confirmed = null) {
  const controller = new AbortController();
  const { signal } = options;
  let timer;
  let cancel;
  const deadline = new Promise((_, reject) => {
    cancel = () => {
      const error = new Error(signal?.aborted ? 'Request cancelled' : 'Server response timed out');
      reject(error);
      controller.abort(error);
    };
    timer = setTimeout(cancel, timeoutMs);
    signal?.addEventListener?.('abort', cancel, { once: true });
  });
  try {
    if (signal?.aborted) { cancel(); return await deadline; }
    const request = (async () => {
      const response = await fetchImpl(endpoint, { ...options, signal: controller.signal });
      const body = await response.json().catch(() => ({}));
      return { response, body };
    })();
    const result = await Promise.race(confirmed ? [request, deadline, confirmed] : [request, deadline]);
    if (result.replayed) controller.abort();
    return result;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', cancel);
  }
}

function fallbackOperationId() {
  const random = Math.random().toString(36).slice(2);
  return `op-${Date.now().toString(36)}-${random}`;
}

export function createOperationId(cryptoRef = globalThis.crypto) {
  return typeof cryptoRef?.randomUUID === 'function'
    ? cryptoRef.randomUUID()
    : fallbackOperationId();
}

// A normal recovery poll can see the commit while the POST is still waiting
// for the live-update service. A cursor, redaction or unrelated edit is never
// proof. Only accept the corresponding, fully applied board event.
function matchesReceipt(command, event) {
  if (event.operationId !== command.operationId || event.revision <= command.baseRevision
      || (event.sceneId ?? null) !== command.sceneId) return false;
  const { type, payload } = command, data = event.payload;
  const next = payload.expectedRevision + 1;
  switch (type) {
    case 'environment.set':
      return event.type === 'environment.changed' && data?.field === payload.field && data?.entry?.revision === next;
    case 'environment.terrain.patch':
      return event.type === 'environment.terrainPatched' && data?.terrainRevision === next;
    case 'environment.portal.set':
      return event.type === 'environment.portalChanged' && data?.segment?.id === payload.segmentId && data?.wallsRevision === next;
    case 'token.move':
      return event.entityId === command.entityId && event.entityRevision === command.entityRevision + 1
        && (event.type === 'token.moved' || (event.type === 'placement.batchApplied'
          && data?.mutations?.some(m => m.sceneId === command.sceneId && m.placementId === command.entityId)));
    case 'placement.batch':
      return event.type === 'placement.batchApplied' && data?.mutations?.length > 0
        && data.mutations.length === (payload.actionCount ?? payload.actions?.length)
        && (!(payload.linkedStamina || payload.staminaHero) || data.sheetSettled === true);
    default: return false;
  }
}

export function createCommandClient({
  endpoint,
  eventStream,
  pendingCommands = createPendingCommands({ compact: true }),
  fetchImpl = typeof fetch === 'function' ? fetch.bind(globalThis) : null,
  getRevision = () => 0,
  getSocketId = () => null,
  operationIdFactory = () => createOperationId(),
  maxNetworkAttempts = 2,
  timeoutMs = 12000,
  retryDelayMs = 100,
  sleep = (delay) => new Promise((resolve) => setTimeout(resolve, delay)),
  onDiagnostic = () => {},
} = {}) {
  if (!endpoint || typeof endpoint !== 'string') {
    throw new TypeError('Command endpoint is required');
  }
  if (!eventStream || typeof eventStream.ingest !== 'function') {
    throw new TypeError('Command client requires the canonical event stream');
  }
  if (typeof fetchImpl !== 'function') {
    throw new TypeError('A fetch implementation is required');
  }

  const waiting = new Map();
  function localReceipt(event) {
    const id = event.operationId, entry = pendingCommands.get(id);
    if (!entry || !matchesReceipt(entry.command, event)) return null;
    const waiter = waiting.get(id);
    if (waiter && entry.status === 'sending') {
      return { local: true, undoGroup: entry.command.payload.undoGroup, confirm() {
        waiter.result = { replayed: true, response: { ok: true, status: 200 }, body: { success: true, event } };
        waiter.resolve(waiter.result);
      } };
    }
    // After a timeout, reconcile the notice only. Do not repeat local hooks.
    if (!entry.result?.unconfirmed) return null;
    return { confirm() {
      pendingCommands.acknowledge(id, { event, applyStatus: 'applied' });
      onDiagnostic('commandState', { operationId: id, type: entry.command.type, field: entry.command.payload.field, status: 'accepted' });
    } };
  }

  async function submit(type, payload = {}, options = {}) {
    const command = {
      operationId: options.operationId ?? operationIdFactory(),
      type,
      sceneId: options.sceneId ?? null,
      entityId: options.entityId ?? null,
      baseRevision: options.baseRevision ?? getRevision(),
      entityRevision: options.entityRevision ?? null,
      payload,
    };
    const socketId = getSocketId();
    if (socketId) {
      command.socketId = socketId;
    }

    const serialized = JSON.stringify(command);
    const waiter = {};
    waiter.confirmed = new Promise(resolve => { waiter.resolve = resolve; });
    waiting.set(command.operationId, waiter);
    try {
      return await send(command, serialized, options, waiter);
    } finally {
      waiting.delete(command.operationId);
    }
  }

  async function send(command, serialized, options, waiter) {
    const { type, payload, operationId } = command;
    const identity = { operationId, type, ...(type === 'environment.set' ? { field: payload.field } : {}) };
    pendingCommands.add(command);
    onDiagnostic('commandState', { ...identity, status: 'sending' });
    let response;
    let body;
    let replayed;
    const attempts = Math.max(1, Math.min(5, Math.trunc(Number(maxNetworkAttempts)) || 2));
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      if (waiter.result) {
        ({ response, body, replayed } = waiter.result);
        break;
      }
      pendingCommands.markAttempt(command.operationId);
      try {
        ({ response, body, replayed } = await fetchCommandResponse(fetchImpl, endpoint, {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: serialized,
          signal: options.signal,
        }, timeoutMs, waiter.confirmed));
      } catch (error) {
        if (waiter.result) {
          ({ response, body, replayed } = waiter.result);
          break;
        }
        if (options.signal?.aborted || attempt >= attempts) {
          error.operationId = command.operationId;
          error.unconfirmed = !options.signal?.aborted;
          pendingCommands.fail(command.operationId, { error: error?.message ?? 'network_error', unconfirmed: error.unconfirmed });
          onDiagnostic('commandState', { ...identity, status: 'failed', reason: error?.message });
          throw error;
        }
        onDiagnostic('commandRetry', {
          operationId: command.operationId,
          type,
          attempt,
          reason: 'network_error',
        });
        await sleep(Math.max(0, Number(retryDelayMs) || 0) * attempt);
        continue;
      }
      const retryableStatus =
        response.status === 408
        || response.status === 429
        || response.status >= 500;
      if (!response.ok && retryableStatus && attempt < attempts) {
        onDiagnostic('commandRetry', {
          operationId: command.operationId,
          type,
          attempt,
          reason: `http_${response.status}`,
        });
        await sleep(Math.max(Math.max(0, Number(retryDelayMs) || 0) * attempt,retryAfterMilliseconds(response)));
        continue;
      }
      if (
        response.ok
        && (body?.success !== true || !body?.event)
        && attempt < attempts
      ) {
        onDiagnostic('commandRetry', {
          operationId: command.operationId,
          type,
          attempt,
          reason: 'invalid_success_body',
        });
        await sleep(Math.max(0, Number(retryDelayMs) || 0) * attempt);
        continue;
      }
      break;
    }

    if (!response.ok || body?.success !== true || !body?.event) {
      const error = new Error(body?.error || `Sync V2 command failed (${response.status})`);
      error.status = response.status;
      error.unconfirmed = response.ok || [408, 429].includes(response.status) || response.status >= 500;
      error.response = body;
      error.operationId = command.operationId;
      pendingCommands.reject(command.operationId, { ...body, unconfirmed: error.unconfirmed });
      attachHttpErrorDetails(error, response);
      onDiagnostic('commandState', { ...identity, status: 'rejected', httpStatus: response.status, reason: error.message });
      throw error;
    }

    let applyResult;
    // Local movement listeners may run after the action has ended. Their exact origin belongs
    // to this acknowledgement only, never to the next action or a remote replay.
    const acknowledged = payload.undoGroup && (type === 'token.move' || type === 'placement.batch')
      ? { ...body.event, localUndoGroup: payload.undoGroup } : body.event;
    try { applyResult = replayed ? { status: 'applied' } : await eventStream.ingest(acknowledged, 'acknowledgement'); }
    catch (error) {
      error.operationId = command.operationId;
      error.syncRecovery = true;
      pendingCommands.fail(command.operationId, { error: error?.message ?? 'replay_error' });
      onDiagnostic('commandState', { ...identity, status: 'failed',
        reason: 'The server accepted this change, but this tab could not apply it. Refresh to reconcile the board.' });
      throw error;
    }
    pendingCommands.acknowledge(command.operationId, {
      event: body.event,
      idempotent: Boolean(body.idempotent),
      applyStatus: applyResult.status,
    });
    onDiagnostic('commandState', { ...identity, status: 'accepted' });
    return {
      command,
      event: body.event,
      idempotent: Boolean(body.idempotent),
      applyResult,
    };
  }

  return {
    submit,
    localReceipt,
    pendingCommands,
  };
}
