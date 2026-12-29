import { TURN_PHASE, normalizeCombatTeam } from './combat-state.js';

export function validateAutomationTurnStartWindow(
  {
    combatActive = false,
    activeCombatantId = null,
    condition = 'enemyPickNoActive',
    currentPhase = TURN_PHASE.IDLE,
  } = {},
  baseValidation = {}
) {
  let valid = Boolean(baseValidation?.valid);
  let reason = '';

  if (!combatActive) {
    return { valid: false, reason: 'combat-inactive' };
  }

  if (condition === 'enemyPickNoActive') {
    // Hesitation Is Weakness claims an allied turn during either team's pick
    // window. The only unsafe time is while another combatant is actively
    // taking a turn.
    return activeCombatantId
      ? { valid: false, reason: 'active-turn' }
      : { valid: true, reason: '' };
  }

  if (condition === 'pickPhase' && (activeCombatantId || currentPhase !== TURN_PHASE.PICK)) {
    valid = false;
    reason = 'not-pick-phase';
  }

  if (!valid && !reason) {
    reason = baseValidation?.requiresConfirmation ? 'requires-confirmation' : 'invalid';
  }

  return { valid, reason };
}

export function validateTurnStartState(
  {
    combatActive = false,
    combatantId = '',
    representativeId = '',
    team = null,
    currentPhase = TURN_PHASE.IDLE,
    currentTurnTeam = null,
    activeCombatantId = null,
    completedCombatantIds = [],
    turnLockState = null,
  } = {},
  options = {}
) {
  const isOverride = options.override === true;
  const isSharonOverride = options.sharonOverride === true;
  const normalizedCombatantId = normalizeId(combatantId);
  const normalizedRepresentativeId = normalizeId(representativeId) || normalizedCombatantId;
  const normalizedTeam = normalizeCombatTeam(team);
  const normalizedCurrentTurnTeam = normalizeCombatTeam(currentTurnTeam);
  const completed = toStringSet(completedCombatantIds);
  const phase = Object.values(TURN_PHASE).includes(currentPhase) ? currentPhase : TURN_PHASE.IDLE;
  const result = {
    valid: false,
    requiresConfirmation: false,
    confirmationType: null,
    team,
    currentPhase: phase,
    expectedTeam: currentTurnTeam,
  };

  if (!combatActive) {
    return result;
  }

  if (normalizedRepresentativeId && completed.has(normalizedRepresentativeId)) {
    if (isOverride || isSharonOverride) {
      result.valid = true;
      return result;
    }
    result.requiresConfirmation = true;
    result.confirmationType = 'repeat_completed_turn';
    return result;
  }

  const lockCombatantId = normalizeId(turnLockState?.combatantId);
  const lockHeldByDifferentCombatant =
    Boolean(turnLockState?.holderId) &&
    Boolean(lockCombatantId) &&
    lockCombatantId !== normalizedCombatantId;

  if (lockHeldByDifferentCombatant) {
    if (isOverride || isSharonOverride) {
      result.valid = true;
      return result;
    }
    result.requiresConfirmation = true;
    result.confirmationType = 'override_active_turn';
    return result;
  }

  if (phase === TURN_PHASE.PICK) {
    if (
      !normalizedTeam ||
      !normalizedCurrentTurnTeam ||
      normalizedTeam !== normalizedCurrentTurnTeam
    ) {
      if (isOverride || isSharonOverride) {
        result.valid = true;
        return result;
      }
      result.requiresConfirmation = true;
      result.confirmationType = 'wrong_side_pick';
      return result;
    }
    result.valid = true;
    return result;
  }

  if (phase === TURN_PHASE.ACTIVE && activeCombatantId === normalizedCombatantId) {
    result.valid = true;
    return result;
  }

  result.requiresConfirmation = true;
  if (phase === TURN_PHASE.ACTIVE && activeCombatantId && activeCombatantId !== normalizedCombatantId) {
    result.confirmationType = 'switch_active_turn';
  }
  if (isOverride || isSharonOverride) {
    result.valid = true;
  }

  return result;
}

export function getWaitingCombatantsByTeam({
  entries = [],
  completedCombatantIds = [],
  getRepresentativeIdFor = (id) => id,
  getCombatantTeam = () => 'ally',
} = {}) {
  const waiting = { ally: [], enemy: [] };
  const completed = toStringSet(completedCombatantIds);
  const seen = new Set();
  const source = Array.isArray(entries) ? entries : [];

  source.forEach((entry) => {
    if (!entry || typeof entry.id !== 'string') {
      return;
    }

    const representativeId = normalizeId(getRepresentativeIdFor(entry.id));
    const targetId = representativeId || entry.id;
    if (seen.has(targetId)) {
      return;
    }
    seen.add(targetId);

    if (completed.has(targetId)) {
      return;
    }

    const team = normalizeCombatTeam(getCombatantTeam(targetId));
    if (team === 'ally') {
      waiting.ally.push(targetId);
    } else if (team === 'enemy') {
      waiting.enemy.push(targetId);
    }
  });

  return waiting;
}

// Read the same waiting list used by the tracker. Shared chat must never
// identify a concealed opponent, even when the Director runs the ability.
export function eligibleTurnNote({
  active, waiting = [], currentId, selected, representative, visible, label,
}) {
  if (!active) return 'The tracker has no active combat. The GM chooses turn order.';
  const only = selected && new Set(selected.filter(Boolean).map(id => representative(id) || id));
  const current = currentId && (representative(currentId) || currentId);
  const names = [];
  for (const id of new Set(waiting)) {
    if (!id || id === current || (only && !only.has(id)) || !visible(id)) continue;
    const name = label(id);
    if (name) names.push(name);
  }
  return (names.length ? 'Eligible turns — ' + names.join(', ') + '.' : 'No visible eligible turns remain.')
    + ' The GM controls the tracker.';
}

export function pickPlayerQuickStartCombatantId({
  candidateIds = [],
  activeCombatantIds = [],
  livePlacementIds = [],
  completedCombatantIds = [],
  currentTurnTeam = null,
  getRepresentativeIdFor = (id) => id,
  getCombatantTeam = () => 'ally',
} = {}) {
  if (currentTurnTeam && normalizeCombatTeam(currentTurnTeam) !== 'ally') {
    return null;
  }

  const active = toStringSet(activeCombatantIds);
  const live = toStringSet(livePlacementIds);
  const completed = toStringSet(completedCombatantIds);
  const candidates = candidateIds instanceof Set ? Array.from(candidateIds) : iterableToArray(candidateIds);

  return candidates.find((id) => {
    const representativeId = normalizeId(getRepresentativeIdFor(id)) || normalizeId(id);
    if (!representativeId || completed.has(representativeId)) {
      return false;
    }
    const isPresent =
      active.has(id) ||
      active.has(representativeId) ||
      live.has(id) ||
      live.has(representativeId);
    return isPresent && normalizeCombatTeam(getCombatantTeam(representativeId)) === 'ally';
  }) ?? null;
}

export function pickNextCombatantId({ waiting = null, preferredTeams = [] } = {}) {
  const pools = waiting && typeof waiting === 'object' ? waiting : { ally: [], enemy: [] };
  const order = Array.isArray(preferredTeams) ? preferredTeams : [];

  for (const candidate of order) {
    const team = normalizeCombatTeam(candidate);
    if (team !== 'ally' && team !== 'enemy') {
      continue;
    }
    const pool = Array.isArray(pools[team]) ? pools[team] : [];
    if (pool.length) {
      return { combatantId: pool[0], currentTurnTeam: team };
    }
  }

  if (Array.isArray(pools.ally) && pools.ally.length) {
    return { combatantId: pools.ally[0], currentTurnTeam: 'ally' };
  }

  if (Array.isArray(pools.enemy) && pools.enemy.length) {
    return { combatantId: pools.enemy[0], currentTurnTeam: 'enemy' };
  }

  return { combatantId: null, currentTurnTeam: null };
}

export function completeCombatantTurnState({
  activeCombatantId = null,
  completedCombatantIds = [],
  roundTurnCount = 0,
  getRepresentativeIdFor = (id) => id,
  getCombatantTeam = () => null,
} = {}) {
  const activeId = normalizeId(activeCombatantId);
  if (!activeId) {
    return {
      completed: false,
      finishedId: null,
      finishedTeam: null,
      nextTeam: null,
      preferredTeams: [],
      completedCombatantIds: uniqueStringList(completedCombatantIds),
      roundTurnCount: toNonNegativeNumber(roundTurnCount),
    };
  }

  const representativeId = normalizeId(getRepresentativeIdFor(activeId)) || activeId;
  const rawTeam = getCombatantTeam(representativeId);
  const finishedTeam = typeof rawTeam === 'string' && rawTeam.trim()
    ? normalizeCombatTeam(rawTeam)
    : null;
  const nextTeam = finishedTeam === 'ally' ? 'enemy' : 'ally';
  const completedIds = uniqueStringList([...iterableToArray(completedCombatantIds), representativeId]);

  return {
    completed: true,
    finishedId: representativeId,
    finishedTeam,
    nextTeam,
    preferredTeams: [nextTeam, finishedTeam],
    completedCombatantIds: completedIds,
    roundTurnCount: toNonNegativeNumber(roundTurnCount) + 1,
  };
}

export function advanceCombatRoundState({
  combatActive = false,
  combatRound = 0,
  startingTeam = null,
  currentTeam = null,
} = {}) {
  if (!combatActive) {
    return {
      advanced: false,
      round: toNonNegativeNumber(combatRound),
      currentTeam,
      preferredTeams: [],
      roundTurnCount: 0,
      completedCombatantIds: [],
      activeCombatantId: null,
    };
  }

  const nextRound = Math.max(1, toNonNegativeNumber(combatRound) + 1);
  const preferredTeam = normalizeCombatTeam(startingTeam ?? currentTeam) ?? 'ally';
  const secondaryTeam = preferredTeam === 'ally' ? 'enemy' : 'ally';

  return {
    advanced: true,
    round: nextRound,
    currentTeam: preferredTeam,
    preferredTeams: [preferredTeam, secondaryTeam],
    roundTurnCount: 0,
    completedCombatantIds: [],
    activeCombatantId: null,
  };
}

function normalizeId(value) {
  return typeof value === 'string' && value ? value : null;
}

function toStringSet(values) {
  if (values instanceof Set) {
    return values;
  }

  if (!values || typeof values === 'string' || typeof values[Symbol.iterator] !== 'function') {
    return new Set();
  }

  return new Set(
    Array.from(values).filter((value) => typeof value === 'string' && value.length > 0)
  );
}

function uniqueStringList(values) {
  const seen = new Set();
  const result = [];

  iterableToArray(values).forEach((value) => {
    if (typeof value !== 'string') {
      return;
    }

    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) {
      return;
    }

    seen.add(trimmed);
    result.push(trimmed);
  });

  return result;
}

function iterableToArray(values) {
  if (!values || typeof values === 'string' || typeof values[Symbol.iterator] !== 'function') {
    return [];
  }
  return Array.from(values);
}

function toNonNegativeNumber(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  return Math.max(0, Math.trunc(parsed));
}
