export function payloadPrimaryTokenId(event, payload) {
  if (!payload || typeof payload !== 'object') return '';
  if (event === 'damageDealt' || event === 'forcedMovementDealt') {
    return payload.sourceId || payload.casterId || payload.actorId || payload.tokenId || '';
  }
  if (event === 'powerRoll' || event === 'abilityTest' || event === 'abilityRoll' || event === 'rollMade' || event === 'actionUsed' || event === 'potency') {
    return payload.actorId || payload.placementId || payload.sourceId || payload.tokenId || '';
  }
  return payload.placementId || payload.targetId || payload.actorId || payload.newTargetId || payload.tokenId || '';
}

export function payloadTargetIds(payload) {
  if (!payload || typeof payload !== 'object') return [];
  const ids = [];
  if (Array.isArray(payload.targetIds)) ids.push(...payload.targetIds);
  if (payload.targetId) ids.push(payload.targetId);
  if (payload.placementId) ids.push(payload.placementId);
  return [...new Set(ids.filter(Boolean))];
}

function normalizeKeywords(value) {
  return Array.isArray(value) ? value.map((item) => String(item).toLowerCase()) : [];
}

// Match a token's whole display name (including table-generated numbered
// copies), or the name on its stat block, never a substring such as Bobcat.
export function namedCreature(token, name) {
  const plain = text => String(text || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const wanted = plain(name);
  return !!wanted && [token?.name, token?.monster?.name].some(value =>
    plain(value) === wanted || plain(value).replace(/\s+(?:#\d+|\(\d+\))$/, '') === wanted);
}

export function straightApproach(stops, watcher, min, distance) {
  if (!stops?.length || !watcher || typeof distance !== 'function') return null;
  const start = stops[0], end = stops.at(-1);
  const dx = end.column - start.column, dy = end.row - start.row;
  const length = Math.max(Math.abs(dx), Math.abs(dy));
  if (length < min || (dx && dy && Math.abs(dx) !== Math.abs(dy))) return false;
  let along = 0;
  for (const point of stops) {
    const x = point.column - start.column, y = point.row - start.row;
    const step = Math.max(Math.abs(x), Math.abs(y));
    if (step < along || x * dy !== y * dx || x * dx + y * dy < 0) return false;
    along = step;
  }
  return distance(start, watcher) > distance(end, watcher);
}

export function createWhoseMatcher({
  casterId = '',
  casterTeam = '',
  targetIdsAtRegister = [],
  getTeamForPlacementId = () => null,
  getJudgedTargetForSource = () => null,
  getPlacementMark = () => null,
  getPlacementFromStore = () => null,
} = {}) {
  return function whosePredicateMatches(whose, payloadTokenId) {
    if (!whose || whose === 'any') return true;
    if (!payloadTokenId) return false;
    if (whose === 'self') return payloadTokenId === casterId;
    if (whose === 'target') {
      return Array.isArray(targetIdsAtRegister) && targetIdsAtRegister.includes(payloadTokenId);
    }
    if (whose === 'judgedTarget') {
      return getJudgedTargetForSource(casterId, 'judgment')?.id === payloadTokenId;
    }
    // "A creature marked by you": a mark of any kind this caster put on it (a Censor's judgment, a Tactician's mark).
    if (whose === 'markSource') {
      const marks = getPlacementFromStore(payloadTokenId)?.marks;
      return Object.values(marks && typeof marks === 'object' ? marks : {}).some((mark) => mark && mark.sourceId === casterId);
    }
    const otherTeam = getTeamForPlacementId(payloadTokenId);
    if (whose === 'ally') {
      if (!otherTeam || !casterTeam) return false;
      return otherTeam === casterTeam;
    }
    if (whose === 'enemy') {
      if (!otherTeam || !casterTeam) return false;
      return otherTeam !== casterTeam;
    }
    return false;
  };
}

function anyTokenMatchesWhose(ids, matchWhose) {
  if (!Array.isArray(ids) || !ids.length) return false;
  return ids.some((id) => matchWhose(id));
}

export function buildAutomationTriggerPredicate(entry, env = {}) {
  const { casterId, casterTeam, match, targetIds } = entry;
  const filter = (match && match.filter) || {};
  const event = match?.event;
  const whose = filter.whose || 'any';
  const matchWhose = createWhoseMatcher({
    casterId,
    casterTeam,
    targetIdsAtRegister: targetIds,
    getTeamForPlacementId: env.getTeamForPlacementId,
    getJudgedTargetForSource: env.getJudgedTargetForSource,
    getPlacementMark: env.getPlacementMark,
    getPlacementFromStore: env.getPlacementFromStore,
  });

  return function predicate(payload) {
    if (!payload || typeof payload !== 'object') return false;
    if (!entry.freeTriggered && typeof env.isTriggerActionAvailable === 'function') {
      if (!env.isTriggerActionAvailable(casterId)) return false;
    }
    // A round/encounter usageLimit that has already been consumed should stop
    // the ready "!" from re-arming, not just block resolution after the click.
    if (entry.usageLimit && typeof env.isUsageLimitSpent === 'function') {
      if (env.isUsageLimitSpent(casterId, entry.usageLimit)) return false;
    }
    const payloadTokenId = payloadPrimaryTokenId(event, payload);
    if (event === 'fall' && (!payload.fallId || !payloadTokenId || payloadTokenId === casterId)) return false;
    if (filter.unlessCondition) {
      const actor = env.getPlacementFromStore?.(casterId);
      const list = Array.isArray(actor?.conditions) ? actor.conditions : [actor?.condition];
      const stop = String(filter.unlessCondition).trim().toLowerCase();
      if (list.some(c => [typeof c === 'string' ? c : c?.name, c?.label].some(value => String(value || '').trim().toLowerCase() === stop))) return false;
    }
    // For an incoming hit "another creature damages you" has two actors.
    // Whose still tests the victim. The exclusion applies to the attacker.
    const incoming = event === 'damage' || event === 'targeted';
    const sourceId = payload.sourceId || payload.casterId || payload.actorId || '';
    if (filter.targetName && !namedCreature(env.getPlacementFromStore?.(payloadTokenId) || { name: payload.targetName }, filter.targetName)) return false;
    if (filter.endsNextTo) {
      const nearby = env.getActiveScenePlacements?.() || [];
      if (!nearby.some(p => p?.id && p.id !== payloadTokenId && namedCreature(p, filter.endsNextTo)
        && env.getSquareDistance?.(payloadTokenId, p.id) === 1)) return false;
    }
    if (filter.approachMin && !payload.followedMove && env.approached?.(sourceId, casterId, filter.approachMin) === false) return false;
    if (filter.byAnother && (!sourceId || sourceId === payloadTokenId)) return false;
    if (filter.targetStamina) {
      const hp = env.getPlacementFromStore?.(payloadTokenId)?.hp;
      const before = Number.parseInt(payload.before, 10);
      const after = Number.parseInt(payload.after ?? hp?.current, 10);
      const max = Number.parseInt(hp?.max, 10);
      if (filter.targetStamina === 'notDying' && after <= 0) return false;
      if (filter.targetStamina === 'alreadyWinded') {
        // Crossing half or zero has a separate winded or dying notification.
        const previous = Number.isFinite(before) ? before : after;
        if ((max > 0 && previous > max / 2) || (previous > 0 && after <= 0)) return false;
      }
    }
    if (filter.vertical && !/^vertical/i.test(String(payload.verb || '')) && !(Number(payload.vertical?.up) !== 0 && Number.isFinite(Number(payload.vertical?.up)))) return false;
    if (filter.sizeOne) {
      const mover = env.getPlacementFromStore?.(payloadTokenId);
      const size = mover?.monster?.size || mover?.traits?.size || mover?.size;
      if (size && !/^1(?:[SMLT]|x1)?$/i.test(String(size).trim())) return false;
      if (Number(mover?.width) > 1 || Number(mover?.height) > 1) return false;
    }
    if (incoming && filter.source && !matchWhose(filter.source, sourceId)) return false;
    if (filter.excludeSelf) {
      if (incoming && whose === 'self') {
        if (!sourceId || sourceId === casterId) return false;
      } else if (payloadTokenId === casterId) return false;
    }
    // "...that hero can't have used this to start their turn" style gating:
    // only arm while the caster has not yet taken their turn this round.
    if (filter.casterHasNotActed && typeof env.hasCasterActedThisRound === 'function') {
      if (env.hasCasterActedThisRound(casterId)) return false;
    }
    if (!matchWhose(whose, payloadTokenId)) return false;
    if (filter.targetWhose && !anyTokenMatchesWhose(payloadTargetIds(payload), (id) => matchWhose(filter.targetWhose, id))) {
      return false;
    }
    // Line of effect from the caster to the creature named (walls only; when it can't be told, it doesn't stop the trigger).
    if (filter.lineOfEffectTo && typeof env.hasLineOfEffect === 'function') {
      const key = String(filter.lineOfEffectTo).toLowerCase();
      const otherId = key === 'eventsource' || key === 'triggersource' ? (payload.sourceId || payloadTokenId)
        : key === 'eventtarget' || key === 'triggertarget' ? (payloadTargetIds(payload)[0] || payloadTokenId)
          : payloadTokenId;
      if (otherId && env.hasLineOfEffect(casterId, otherId) === false) return false;
    }
    // Only when the caster or a creature in its aura has an effect it could end (Reorder).
    if (filter.endableConditionIn && typeof env.hasEndableCondition === 'function' && !env.hasEndableCondition(casterId, filter.endableConditionIn)) return false;
    // A push all taken by Stability counts only with includeResisted ("even if you resist").
    if (payload?.resisted === true && filter.includeResisted !== true) return false;
    // "You have N or more" of your heroic resource (the most it was this turn: the Null's Discipline Mastery).
    if (filter.resourceMin != null && typeof env.getResourceLevel === 'function') {
      const level = env.getResourceLevel(casterId);
      if (!(Number(level) >= Number(filter.resourceMin))) return false;
    }
    // The creature in the event is inside one of the caster's auras (true), or the named one ("Null Field").
    if (filter.insideAura && typeof env.isInsideAura === 'function') {
      const otherId = payloadPrimaryTokenId(event, payload) === casterId ? (payloadTargetIds(payload)[0] || payload.sourceId || '') : payloadPrimaryTokenId(event, payload);
      if (!env.isInsideAura(casterId, otherId, filter.insideAura)) return false;
    }
    if ((filter.withinSquares != null || filter.minSquares != null) && typeof env.getSquareDistance === 'function') {
      // A bodyguard stands by the victim. A retaliation can instead depend
      // on attacker range. Keep source range as the default for existing cards.
      const otherDistanceId = filter.rangeToTarget ? payload.targetId || payload.placementId || payloadTokenId
        : filter.rangeToMover ? payloadTokenId : payload.sourceId || payloadTokenId;
      const watcher = payload.perWatcher instanceof Map ? payload.perWatcher.get(casterId) : payload.perWatcher?.[casterId];
      const squares = event === 'move' && filter.verb === 'shift' && Number.isFinite(watcher?.startDistance)
        ? watcher.startDistance : env.getSquareDistance(casterId, otherDistanceId, filter.rangeAtStart ? payload.moveStart : undefined);
      if (Number.isFinite(squares)) {
        const ref = filter.withinSquares;
        const range = ref && typeof ref === 'object' ? env.getTriggerRange?.(casterId, ref, payload) : ref;
        if (range != null && squares > Number(range)) return false;
        if (filter.minSquares != null && squares < Number(filter.minSquares)) return false;
      }
    }
    if (event === 'damage' || event === 'damageDealt') {
      if (event === 'damageDealt') {
        const sourceTokenId = payload.sourceId || payload.casterId || payload.actorId || '';
        if (!matchWhose(whose, sourceTokenId)) return false;
      }
      const amount = Number.parseInt(payload.amount, 10) || 0;
      const damageType = String(payload.damageType || '').toLowerCase();
      if (filter.minAmount && amount < filter.minAmount) return false;
      if (filter.maxAmount && amount > filter.maxAmount) return false;
      if (filter.keywordsAll?.length) {
        const have = normalizeKeywords(payload.keywords);
        if (!filter.keywordsAll.every(keyword => have.includes(String(keyword).toLowerCase()))) return false;
      }
      if (filter.includesSurge !== undefined && filter.includesSurge !== null
        && Boolean(payload.includesSurge || payload.surgeSpent || payload.surgeCount) !== Boolean(filter.includesSurge)) return false;
      if (Array.isArray(filter.damageType) && filter.damageType.length && !filter.damageType.includes(damageType)) return false;
      if (filter.actionKind && String(payload.actionKind || '').toLowerCase() !== String(filter.actionKind).toLowerCase()) return false;
      if (filter.costIncludes && !String(payload.cost || payload.resourceCost || '').toLowerCase().includes(String(filter.costIncludes).toLowerCase())) return false;
      if (Array.isArray(filter.keywordsAny) && filter.keywordsAny.length) {
        const have = normalizeKeywords(payload.keywords);
        if (!filter.keywordsAny.some((keyword) => have.includes(String(keyword).toLowerCase()))) return false;
      }
      return true;
    }
    if (event === 'staminaChange' || event === 'staminaZero') {
      const direction = filter.direction || 'either';
      if (direction === 'either') return true;
      const delta = Number.parseInt(payload.delta, 10) || 0;
      if (direction === 'down') return delta < 0;
      if (direction === 'up') return delta > 0;
      return false;
    }
    if (
      event === 'turnStart' ||
      event === 'turnEnd' ||
      event === 'roundStart' ||
      event === 'roundEnd' ||
      event === 'combatStart' ||
      event === 'combatEnd'
    ) return true;
    if (event === 'actionUsed') {
      if (filter.actionKind && String(payload.actionKind || '').toLowerCase() !== String(filter.actionKind).toLowerCase()) return false;
      if (filter.costIncludes && !String(payload.cost || payload.resourceCost || '').toLowerCase().includes(String(filter.costIncludes).toLowerCase())) return false;
      if (Array.isArray(filter.keywordsAny) && filter.keywordsAny.length) {
        const have = normalizeKeywords(payload.keywords);
        if (!filter.keywordsAny.some((keyword) => have.includes(String(keyword).toLowerCase()))) return false;
      }
      return true;
    }
    if (event === 'entersSpace') {
      // Gaps from object-tokens.mjs: -1 = on its squares, 0 = next to it, N = N squares off.
      const within = Number.parseInt(filter.within, 10) || 0;
      const limit = within <= 0 ? -1 : within - 1; // within 1 = next to it
      const entered = id => {
        const gaps = payload.perWatcher instanceof Map ? payload.perWatcher.get(id) : payload.perWatcher?.[id];
        return !!gaps && gaps.nearestGap <= limit && gaps.startGap > limit;
      };
      if (entered(casterId)) return true;
      return !!filter.alsoWithinName && (env.getActiveScenePlacements?.() || []).some(p =>
        p?.id && p.id !== payloadTokenId && namedCreature(p, filter.alsoWithinName) && entered(p.id));
    }
    if (event === 'targeted') {
      if (filter.actionKind && String(payload.actionKind || '').toLowerCase() !== String(filter.actionKind).toLowerCase()) return false;
      if (filter.costIncludes && !String(payload.cost || payload.resourceCost || '').toLowerCase().includes(String(filter.costIncludes).toLowerCase())) return false;
      if (Array.isArray(filter.keywordsAny) && filter.keywordsAny.length) {
        const have = normalizeKeywords(payload.keywords);
        if (!filter.keywordsAny.some((keyword) => have.includes(String(keyword).toLowerCase()))) return false;
      }
      return true;
    }
    if (event === 'conditionGained' || event === 'conditionEnded' || event === 'saveFailed' || event === 'saveSucceeded') {
      if (Array.isArray(filter.conditionName) && filter.conditionName.length) {
        const names = [payload.conditionName, payload.label].map((value) => String(value || '').trim().toLowerCase()).filter(Boolean);
        if (!filter.conditionName.some((name) => names.includes(String(name).trim().toLowerCase()))) return false;
      }
      return true;
    }
    if (event === 'powerRoll' || event === 'abilityTest' || event === 'abilityRoll' || event === 'rollMade') {
      if (filter.actionKind && String(payload.actionKind || '').toLowerCase() !== String(filter.actionKind).toLowerCase()) return false;
      if (filter.costIncludes && !String(payload.cost || payload.resourceCost || '').toLowerCase().includes(String(filter.costIncludes).toLowerCase())) return false;
      if (filter.attribute && String(payload.attribute || '').toLowerCase() !== String(filter.attribute).toLowerCase()) return false;
      // One roll against several targets carries each target's own result (targetResults[]: { id, total, tier }).
      // The result judged is the watcher's own when it is one of the targets, else that of the targets the filter
      // names (targetWhose); a roll with no such row is judged on its shared tier and total, as before.
      const outcomeFits = (tier, rollTotal) => {
        if (filter.tier && String(tier || '').toLowerCase() !== String(filter.tier).toLowerCase()) return false;
        const total = Number.parseInt(rollTotal, 10) || 0;
        if (filter.minTotal && total < filter.minTotal) return false;
        if (filter.maxTotal && total > filter.maxTotal) return false;
        return true;
      };
      if (filter.tier || filter.minTotal || filter.maxTotal) {
        const rows = (Array.isArray(payload.targetResults) ? payload.targetResults : []).filter((row) => row && row.id);
        let judged = rows.filter((row) => row.id === casterId);
        if (!judged.length && filter.targetWhose) judged = rows.filter((row) => matchWhose(filter.targetWhose, row.id));
        if (judged.length ? !judged.some((row) => outcomeFits(row.tier, row.total)) : !outcomeFits(payload.tier, payload.rollTotal)) return false;
      }
      if (Array.isArray(filter.keywordsAny) && filter.keywordsAny.length) {
        const have = normalizeKeywords(payload.keywords);
        if (!filter.keywordsAny.some((keyword) => have.includes(String(keyword).toLowerCase()))) return false;
      }
      return true;
    }
    if (event === 'potency') {
      if (filter.attribute && String(payload.attribute || '').toLowerCase() !== String(filter.attribute).toLowerCase()) return false;
      if (filter.level && String(payload.level || '').toLowerCase() !== String(filter.level).toLowerCase()) return false;
      const targetCount = Number.parseInt(payload.targetCount, 10) || payloadTargetIds(payload).length;
      if (filter.minTargets && targetCount < filter.minTargets) return false;
      if (filter.maxTargets && targetCount > filter.maxTargets) return false;
      return true;
    }
    if (event === 'markApplied') {
      if (filter.markType && String(payload.markType || '').toLowerCase() !== String(filter.markType).toLowerCase()) return false;
      // Who put the mark on: self, ally, enemy (only "self" was honoured).
      if (filter.source && filter.source !== 'any' && !matchWhose(filter.source, payload.sourceId || '')) return false;
      return true;
    }
    if (event === 'move') {
      let watcherState = null;
      if (payload.perWatcher instanceof Map) watcherState = payload.perWatcher.get(casterId);
      else if (payload.perWatcher && typeof payload.perWatcher === 'object') watcherState = payload.perWatcher[casterId];
      const leaves = Boolean(watcherState?.leaves);
      const enters = Boolean(watcherState?.enters);
      if (filter.leavesAdjacency && !leaves) return false;
      if (filter.entersAdjacency && !enters) return false;
      const distance = Number.parseInt(payload.distance ?? payload.movedDistance, 10) || 0;
      if (filter.minDistance && distance < filter.minDistance) return false;
      if (filter.maxDistance && distance > filter.maxDistance) return false;
      // The kind of move: walk (or move), shift, teleport... (it was accepted and ignored).
      if (filter.verb) {
        const raw = String(payload.kind || 'walk').toLowerCase(), kind = raw === 'normal' ? 'walk' : raw, verb = String(filter.verb).toLowerCase();
        if (verb !== kind && !((verb === 'move' || verb === 'walk') && kind === 'walk')) return false;
      }
      return true;
    }
    if (event === 'forcedMovement' || event === 'forcedMovementDealt') {
      const distance = Number.parseInt(payload.distance ?? payload.movedDistance, 10) || 0;
      if (filter.minDistance && distance < filter.minDistance) return false;
      if (filter.maxDistance && distance > filter.maxDistance) return false;
      if (filter.verb && String(payload.verb || '').toLowerCase() !== String(filter.verb).toLowerCase()) return false;
      return true;
    }
    return true;
  };
}
