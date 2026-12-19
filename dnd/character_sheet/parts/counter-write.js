// A counter change is a single click. If its answer disappears, ask about the
// receipt of that click. A second POST might spend another Recovery.
async function boundedRead(fetchImpl, url, options, timeoutMs) {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      (async () => {
        const response = await fetchImpl(url, { credentials: 'same-origin', ...options, signal: controller.signal });
        const body = await response.json();
        // A gateway can return a JSON failure after the upstream save already
        // committed. Only a definitive refusal can release the receipt ID.
        if (response.status >= 500 || [408, 429].includes(response.status) ||
            (!response.ok && body?.success !== false)) throw new Error('No confirmation from the server.');
        return body;
      })(),
      new Promise((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error('Save timed out.')); }, timeoutMs);
      }),
    ]);
  } finally { clearTimeout(timer); }
}

// Keep only the receipt ID, never a cached sheet or a command to replay.
// A refresh may happen between spending a Recovery and receiving the reply.
function recoveryMarker(actor, character, storage) {
  if (!actor || !character || character.startsWith('dummy:')) return null;
  const key = 'dnd.pending-recovery.' + JSON.stringify([actor.toLowerCase(), character]);
  try {
    const tab = storage ?? globalThis.sessionStorage;
    if (!tab) return null;
    return {
      id: tab.getItem(key),
      remember(id) { try { tab.setItem(key, id); } catch { /* storage is optional */ } },
      forget(id) { try { if (tab.getItem(key) === id) tab.removeItem(key); } catch { /* optional */ } },
    };
  } catch { return null; }
}

async function checkReceipt(endpoint, fetchImpl, action, character, id, checkMs) {
  try {
    const url = new URL(endpoint, globalThis.location?.href ?? 'http://localhost/');
    url.searchParams.set('action', 'operation-status');
    url.searchParams.set('character', character);
    url.searchParams.set('operationId', id);
    const status = await boundedRead(fetchImpl, url.href, { method: 'GET', cache: 'no-store' }, checkMs);
    const receipt = status?.receipt;
    if (status?.success && status.recorded === true && receipt?.operationId === id &&
        receipt.action === action && receipt.character === character && receipt.response?.operationId === id &&
        receipt.response.success === true) return receipt.response;
    if (status?.success && status.recorded === false && status.operationId === id) return null;
  } catch { /* A missing reply gives no information about the write. */ }
  return undefined;
}

export async function postCounter(endpoint, fields, {
  fetchImpl = globalThis.fetch, timeoutMs = 15000, checkMs = 4000,
  actor = globalThis.vttConfig?.currentUser || globalThis.document?.body?.dataset?.user,
  storage, onChecking,
} = {}) {
  const body = new URLSearchParams(fields);
  const action = body.get('action'), character = body.get('character');
  const marker = action === 'sync-vitals' && body.get('useRecovery') === '1' ? recoveryMarker(actor, character, storage) : null;
  if (marker?.id) {
    onChecking?.();
    const previous = await checkReceipt(endpoint, fetchImpl, action, character, marker.id, checkMs);
    if (previous !== undefined) marker.forget(marker.id);
    // Never apply an old receipt's vitals to a refreshed sheet. Both callers
    // fetch the current totals instead, without recording another undo step.
    return {
      success: false, unconfirmed: true, operationId: marker.id,
      error: previous?.spent ? 'Your previous Recovery was already spent. No additional Recovery spent.'
        : 'No new Recovery spent. Check the saved totals before trying again.',
    };
  }
  const id = body.get('operationId') || globalThis.crypto?.randomUUID?.()
    || 'counter-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  body.set('operationId', id);
  marker?.remember(id);
  try {
    const answer = await boundedRead(fetchImpl, endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
    }, timeoutMs);
    // Local test dummies and older servers can reply directly without a receipt.
    if (answer?.success === false || (answer?.success === true && (!answer.operationId || answer.operationId === id))) {
      marker?.forget(id);
      return answer;
    }
  } catch { /* The write might already have committed. */ }
  onChecking?.();
  const confirmed = await checkReceipt(endpoint, fetchImpl, action, character, id, checkMs);
  if (confirmed) {
    marker?.forget(id);
    return confirmed;
  }
  return { success: false, operationId: id, unconfirmed: true, error: 'Save unconfirmed. Check the saved values before repeating this action.' };
}
