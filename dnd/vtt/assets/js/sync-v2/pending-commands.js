function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

// The live client needs identity and status, never a second copy of a scene,
// every previous terrain edit, or the full snapshot returned with a conflict.
function receiptFor(command) {
  const { operationId, type, sceneId, entityId, entityRevision, baseRevision, payload = {} } = command;
  const { field, expectedRevision, segmentId, undoGroup } = payload ?? {};
  return { operationId, type, sceneId, entityId, entityRevision, baseRevision,
    payload: { field, expectedRevision, segmentId, undoGroup,
      actionCount: payload?.actions?.length, linkedStamina: Boolean(payload?.staminaHero) } };
}

export function createPendingCommands({ compact = false, historyLimit = 32 } = {}) {
  const entries = new Map();
  const settled = new Set();

  function add(command) {
    const operationId = typeof command?.operationId === 'string' ? command.operationId : '';
    if (!operationId) {
      throw new TypeError('Pending commands require an operationId');
    }
    if (settled.delete(operationId) || !entries.has(operationId)) {
      entries.set(operationId, {
        command: compact ? receiptFor(command) : clone(command),
        status: 'pending',
        attempts: 0,
        result: null,
      });
    }
    return get(operationId);
  }

  function markAttempt(operationId) {
    const entry = entries.get(operationId);
    if (!entry) {
      return null;
    }
    entry.attempts += 1;
    entry.status = 'sending';
    return get(operationId);
  }

  function settle(operationId, status, result = null) {
    const entry = entries.get(operationId);
    if (!entry) {
      return null;
    }
    entry.status = status;
    entry.result = result === null ? null : compact
      ? { revision: result.event?.revision, applyStatus: result.applyStatus, idempotent: result.idempotent, unconfirmed: result.unconfirmed }
      : clone(result);
    settled.add(operationId);
    // Never evict an in-flight request, even in a long burst of saves.
    while (settled.size > historyLimit && settled.size) remove(settled.values().next().value);
    return get(operationId);
  }

  function get(operationId) {
    const entry = entries.get(operationId);
    return entry ? clone(entry) : null;
  }

  function remove(operationId) {
    settled.delete(operationId);
    return entries.delete(operationId);
  }

  function snapshot() {
    return Array.from(entries.entries()).map(([operationId, entry]) => ({
      operationId,
      ...clone(entry),
    }));
  }

  return {
    add,
    markAttempt,
    acknowledge: (operationId, result) => settle(operationId, 'acknowledged', result),
    reject: (operationId, result) => settle(operationId, 'rejected', result),
    fail: (operationId, result) => settle(operationId, 'failed', result),
    get,
    remove,
    snapshot,
  };
}
