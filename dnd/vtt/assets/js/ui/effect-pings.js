import { createOperationId, fetchCommandResponse } from '../sync-v2/command-client.js';

// One best-effort ping per cast. Use the normal authenticated board transport
// and revision stream, without putting a cosmetic animation in the save queue.
export function createEffectPings({ events, getSceneId, runtime, endpoint, fetchImpl = globalThis.fetch }) {
  const recent = new Set();
  function remember(id) {
    recent.add(id);
    if (recent.size > 128) recent.delete(recent.values().next().value);
  }

  async function send(event) {
    const {sourceId, slot} = event.detail ?? {};
    const sceneId = getSceneId(), sync = runtime();
    if (!sceneId || !sourceId || !Number.isInteger(slot) || !sync?.enabled || !endpoint) return;
    const id = createOperationId();
    remember(id);
    try {
      const command = {
        type:'ping.add', sceneId, entityId:id, operationId:id,
        baseRevision:sync.getRevision(), socketId:sync.getSocketId() || undefined,
        payload:{ping:{type:'miniEffect',sourceId,slot}},
      };
      const {response,body} = await fetchCommandResponse(fetchImpl,endpoint,{
        method:'POST', credentials:'same-origin', cache:'no-store',
        headers:{Accept:'application/json','Content-Type':'application/json'},
        body:JSON.stringify(command),
      },5000);
      if (response.ok && body?.success && body.event) await sync.ingestEvents([body.event]);
    } catch {
      // A lost visual does not interrupt the maneuver. Normal recovery will
      // still collect any accepted revision. No retry or extra polling.
    }
  }

  function receive(event) {
    const ping = event?.payload?.ping;
    if (event?.type !== 'ping.added' || ping?.type !== 'miniEffect') return false;
    const id = event.entityId;
    if (!id || recent.has(id)) return true;
    remember(id);
    if (!event.sceneId || event.sceneId !== getSceneId() || events.hidden) return true;
    const ageMs = ping.ageMs ?? Math.max(0, Date.now() - event.serverTime);
    if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs < 20000) {
      events.dispatchEvent(new CustomEvent('vtt:receive-mini-effect', {
        detail:{sourceId:ping.sourceId,slot:ping.slot,ageMs},
      }));
    }
    return true;
  }
  return {send,receive};
}
