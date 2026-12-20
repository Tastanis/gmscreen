export function cloneTriggerSnapshot(eventSnapshot) {
  if (!eventSnapshot || typeof eventSnapshot !== 'object') return null;
  try {
    return JSON.parse(JSON.stringify(eventSnapshot));
  } catch (_err) {
    return eventSnapshot;
  }
}


/** The newest snapshot stays at the original key for existing readers. Older offers never nest. */
export function readyOffers(placement, abilityId) {
  const head = placement?.readyTriggerPayloads?.[abilityId];
  if (!head || typeof head !== 'object') return [];
  const { earlierOffers, ...latest } = head;
  return [...(Array.isArray(earlierOffers) ? earlierOffers : []), latest];
}

export function offerKey(snapshot) {
  return snapshot?.offerId || String(snapshot?.at || 'legacy');
}

export function waitingPopups(placement) {
  return Object.keys(placement?.readyTriggerPayloads || {}).flatMap(abilityId =>
    readyOffers(placement, abilityId).filter(offer => offer.popup === true).map(snapshot => ({ abilityId, snapshot })));
}

/** Re-evaluate against the confirmed token at dispatch, including after a revision clash.
 * A missing offer is never permission to use an ability or to remove another event. */
export function changeReadyOffer(placement, { abilityId, key, dismiss = false }) {
  if (!placement?.readyTriggerAbilities?.includes(abilityId)) return null;
  const offers = readyOffers(placement, abilityId);
  if (!offers.length && key === 'legacy') return clearTriggerReadyState(placement, abilityId);
  const index = offers.findIndex(offer => offerKey(offer) === key);
  if (index < 0) return null;
  if (dismiss) {
    if (!offers[index].popup) return null;
    offers[index] = { ...offers[index], popup: false };
  } else {
    offers.splice(index, 1);
  }
  if (!offers.length) return clearTriggerReadyState(placement, abilityId);
  const head = offers.pop();
  const sourceId = head.offerSource || head.payload?.sourceId || '';
  const readyTriggerPayloads = { ...placement.readyTriggerPayloads, [abilityId]: offers.length ? { ...head, earlierOffers: offers } : head };
  const readyTriggerSources = { ...placement.readyTriggerSources, [abilityId]: sourceId };
  return { readyTriggerPayloads, readyTriggerSources };
}

export function applyTriggerReadyState(placement, {
  abilityId = null,
  sourceId = null,
  eventSnapshot = null,
  markRound = null,
  markCombatantId = null,
  now = Date.now(),
} = {}) {
  if (!placement || typeof placement !== 'object') return null;
  const ready = Array.isArray(placement.readyTriggerAbilities)
    ? [...placement.readyTriggerAbilities]
    : [];
  if (abilityId && !ready.includes(abilityId)) ready.push(abilityId);

  const sources = placement.readyTriggerSources && typeof placement.readyTriggerSources === 'object'
    ? { ...placement.readyTriggerSources }
    : {};
  if (abilityId && sourceId) sources[abilityId] = sourceId;

  const payloads = placement.readyTriggerPayloads && typeof placement.readyTriggerPayloads === 'object'
    ? { ...placement.readyTriggerPayloads }
    : {};
  if (abilityId && eventSnapshot && typeof eventSnapshot === 'object') {
    const earlier = readyOffers(placement, abilityId);
    if (eventSnapshot.offerId && earlier.some(item => item.offerId === eventSnapshot.offerId)) return null;
    if (earlier.length >= 64) throw new Error('64 reactions are waiting for this ability. Review them before adding another.');
    const snapshot = cloneTriggerSnapshot(eventSnapshot);
    delete snapshot.earlierOffers;
    if (sourceId) snapshot.offerSource = sourceId;
    if (earlier.length) snapshot.earlierOffers = earlier;
    payloads[abilityId] = snapshot;
  }

  const round = Number.isFinite(Number(markRound)) ? Math.max(0, Math.trunc(Number(markRound))) : null;
  const combatantId = typeof markCombatantId === 'string' && markCombatantId ? markCombatantId : null;

  placement.readyTriggerAbilities = ready;
  placement.readyTriggerSources = sources;
  placement.readyTriggerPayloads = payloads;
  placement.hasReadyTrigger = true;
  placement.triggerMarkRound = round;
  placement.triggerMarkCombatantId = combatantId;
  // Legacy field from the GM-local phase-tick expiry system; scrub it so old
  // clients' stale stamps don't linger on the placement.
  placement.triggerSetAtPhase = null;
  placement._lastModified = now;

  return {
    hasReadyTrigger: true,
    readyTriggerAbilities: ready,
    readyTriggerSources: sources,
    readyTriggerPayloads: payloads,
    triggerMarkRound: round,
    triggerMarkCombatantId: combatantId,
  };
}

export function clearTriggerReadyState(placement, abilityId = null, { now = Date.now() } = {}) {
  if (!placement || typeof placement !== 'object') return null;
  const priorSources = placement.readyTriggerSources && typeof placement.readyTriggerSources === 'object'
    ? placement.readyTriggerSources
    : {};
  const priorPayloads = placement.readyTriggerPayloads && typeof placement.readyTriggerPayloads === 'object'
    ? placement.readyTriggerPayloads
    : {};
  let nextReady;
  let nextSources;
  let nextPayloads;

  if (abilityId) {
    nextReady = (Array.isArray(placement.readyTriggerAbilities) ? placement.readyTriggerAbilities : [])
      .filter((id) => id !== abilityId);
    nextSources = { ...priorSources };
    delete nextSources[abilityId];
    nextPayloads = { ...priorPayloads };
    delete nextPayloads[abilityId];
  } else {
    nextReady = [];
    nextSources = {};
    nextPayloads = {};
  }

  const nextHas = nextReady.length > 0;
  placement.readyTriggerAbilities = nextReady;
  placement.readyTriggerSources = nextSources;
  placement.readyTriggerPayloads = nextPayloads;
  placement.hasReadyTrigger = nextHas;
  if (!nextHas) {
    placement.triggerMarkRound = null;
    placement.triggerMarkCombatantId = null;
    placement.triggerSetAtPhase = null;
  }
  placement._lastModified = now;

  return {
    hasReadyTrigger: nextHas,
    readyTriggerAbilities: nextReady,
    readyTriggerSources: nextSources,
    readyTriggerPayloads: nextPayloads,
    triggerMarkRound: nextHas ? (placement.triggerMarkRound ?? null) : null,
    triggerMarkCombatantId: nextHas ? (placement.triggerMarkCombatantId ?? null) : null,
  };
}

// Decides whether a placement's ready-trigger "!" marker should expire when a
// combatant finishes their turn. Rules:
// - Marker stamped during a creature's turn → expires when THAT creature ends
//   its turn.
// - Marker stamped while no one's turn was active (or by a legacy client that
//   only wrote `triggerSetAtPhase`) → expires at the NEXT turn end, on the
//   assumption the acting player forgot to press Start Turn.
export function shouldExpireReadyTriggerAtTurnEnd(placement, finishedCombatantId) {
  if (!placement || typeof placement !== 'object') return false;
  const hasReady = Boolean(placement.hasReadyTrigger)
    || (Array.isArray(placement.readyTriggerAbilities) && placement.readyTriggerAbilities.length > 0);
  if (!hasReady) return false;
  const markId = typeof placement.triggerMarkCombatantId === 'string' && placement.triggerMarkCombatantId
    ? placement.triggerMarkCombatantId
    : null;
  if (!markId) return true;
  const finishedId = typeof finishedCombatantId === 'string' && finishedCombatantId
    ? finishedCombatantId
    : null;
  return Boolean(finishedId) && markId === finishedId;
}

export function syncTriggeredActionIndicator(tokenElement, placement = {}) {
  if (!tokenElement) return;
  const indicator = tokenElement.querySelector('.vtt-token__trigger-indicator');
  if (indicator) indicator.remove();

  let readyMark = tokenElement.querySelector('.vtt-token__trigger-ready');
  const showReady = Boolean(placement.hasReadyTrigger);
  if (!showReady) {
    if (readyMark) readyMark.remove();
    return;
  }
  if (!readyMark) {
    readyMark = document.createElement('button');
    readyMark.type = 'button';
    readyMark.className = 'vtt-token__trigger-ready';
    readyMark.setAttribute('data-token-trigger-ready', 'true');
    readyMark.setAttribute('aria-label', 'Trigger condition met. Click to clear.');
    readyMark.title = 'Trigger condition met. Click to clear.';
    readyMark.textContent = '!';
    tokenElement.appendChild(readyMark);
  }
}
