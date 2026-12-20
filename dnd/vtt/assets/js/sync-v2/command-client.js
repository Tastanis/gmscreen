import { createPendingCommands } from './pending-commands.js';
import { retryAfterMilliseconds } from './retry-after.js';
import { attachHttpErrorDetails } from './http-error-details.js';

// Bound the complete read, including a response body that stalls after headers.
// A late response must never be ingested by a caller that already timed out.
export async function fetchCommandResponse(fetchImpl, endpoint, options, timeoutMs = 12000) {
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
    return await Promise.race([request, deadline]);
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

export function createCommandClient({
  endpoint,
  eventStream,
  pendingCommands = createPendingCommands(),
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

    pendingCommands.add(command);
    onDiagnostic('commandState', { operationId: command.operationId, type, status: 'sending' });
    let response;
    let body;
    const attempts = Math.max(1, Math.min(5, Math.trunc(Number(maxNetworkAttempts)) || 2));
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      pendingCommands.markAttempt(command.operationId);
      try {
        ({ response, body } = await fetchCommandResponse(fetchImpl, endpoint, {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(command),
          signal: options.signal,
        }, timeoutMs));
      } catch (error) {
        if (options.signal?.aborted || attempt >= attempts) {
          pendingCommands.fail(command.operationId, { error: error?.message ?? 'network_error' });
          error.operationId = command.operationId;
          error.unconfirmed = !options.signal?.aborted;
          onDiagnostic('commandState', { operationId: command.operationId, type, status: 'failed', reason: error?.message });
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
      pendingCommands.reject(command.operationId, body);
      const error = new Error(body?.error || `Sync V2 command failed (${response.status})`);
      error.status = response.status;
      error.unconfirmed = response.ok || [408, 429].includes(response.status) || response.status >= 500;
      error.response = body;
      error.operationId = command.operationId;
      attachHttpErrorDetails(error, response);
      onDiagnostic('commandState', { operationId: command.operationId, type, status: 'rejected', httpStatus: response.status, reason: error.message });
      throw error;
    }

    let applyResult;
    // Local movement listeners may run after the action has ended. Their exact origin belongs
    // to this acknowledgement only, never to the next action or a remote replay.
    const acknowledged = payload.undoGroup && (type === 'token.move' || type === 'placement.batch')
      ? { ...body.event, localUndoGroup: payload.undoGroup } : body.event;
    try { applyResult = await eventStream.ingest(acknowledged, 'acknowledgement'); }
    catch (error) {
      error.operationId = command.operationId;
      error.syncRecovery = true;
      pendingCommands.fail(command.operationId, { error: error?.message ?? 'replay_error' });
      onDiagnostic('commandState', { operationId: command.operationId, type, status: 'failed',
        reason: 'The server accepted this change, but this tab could not apply it. Refresh to reconcile the board.' });
      throw error;
    }
    pendingCommands.acknowledge(command.operationId, {
      event: body.event,
      idempotent: Boolean(body.idempotent),
      applyStatus: applyResult.status,
    });
    onDiagnostic('commandState', { operationId: command.operationId, type, status: 'accepted' });
    return {
      command,
      event: body.event,
      idempotent: Boolean(body.idempotent),
      applyResult,
    };
  }

  return {
    submit,
    pendingCommands,
  };
}
