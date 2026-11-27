import { normalizeCombatTeam, normalizeTurnEffect } from './combat-state.js';
import { normalizeConditionDurationValue } from '../state/normalize/automation-words.js';
export { normalizeConditionDurationValue };

export const TURN_EFFECT_MAX_AGE_MS = 10000;

export const TURN_EFFECT_TYPES = Object.freeze({
  DRAW_STEEL: 'draw-steel',
  SHARON_HESITATION: 'sharon-hesitation',
  FLOATING_TEXT: 'floating-text',
  TOKEN_FLOAT: 'token-float',
});

export const SHARON_PROFILE_ID = 'sharon';

export function isHesitationIsWeaknessAbility(value) {
  return typeof value === 'string'
    && value.trim().toLowerCase() === 'hesitation is weakness';
}

export function getTurnEffectSignature(effect) {
  if (!effect || typeof effect !== 'object') {
    return '';
  }

  const type = typeof effect.type === 'string' ? effect.type.trim().toLowerCase() : '';
  const id = typeof effect.id === 'string' ? effect.id.trim() : '';
  if (id) {
    return `${type || 'effect'}:${id}`;
  }
  const combatantId = typeof effect.combatantId === 'string' ? effect.combatantId.trim() : '';
  const placementId = typeof effect.placementId === 'string' ? effect.placementId.trim() : '';
  const triggeredAtRaw = Number(effect.triggeredAt);
  const triggeredAt = Number.isFinite(triggeredAtRaw) ? Math.max(0, Math.trunc(triggeredAtRaw)) : 0;

  return `${type}:${combatantId || placementId}:${triggeredAt}`;
}

export function recordLocalTurnEffect(effect) {
  const normalized = normalizeTurnEffect(effect);
  if (!normalized) {
    return {
      recorded: false,
      effect: null,
      signature: '',
    };
  }

  return {
    recorded: true,
    effect: normalized,
    signature: getTurnEffectSignature(normalized),
  };
}

export function prepareSyncedTurnEffect(effect, {
  lastProcessedTurnEffectSignature = null,
  processedTurnEffectSignatures = null,
  lastTurnEffectSignature = null,
  maxAgeMs = TURN_EFFECT_MAX_AGE_MS,
  now = Date.now,
} = {}) {
  const normalized = normalizeTurnEffect(effect);
  if (!normalized) {
    return {
      valid: false,
      effect: null,
      signature: '',
      shouldStore: false,
      shouldMarkProcessed: false,
      shouldDisplay: false,
      displayType: null,
      duplicate: false,
    };
  }

  const signature = getTurnEffectSignature(normalized);
  const processedSignatures =
    processedTurnEffectSignatures && typeof processedTurnEffectSignatures.has === 'function'
      ? processedTurnEffectSignatures
      : null;
  const duplicate =
    Boolean(signature) && (
      (processedSignatures && processedSignatures.has(signature)) ||
      signature === (lastProcessedTurnEffectSignature || '')
    );

  if (duplicate) {
    return {
      valid: true,
      effect: normalized,
      signature,
      shouldStore: signature !== (lastTurnEffectSignature || ''),
      shouldMarkProcessed: false,
      shouldDisplay: false,
      displayType: null,
      duplicate: true,
    };
  }

  const nowMs = typeof now === 'function' ? Number(now()) : Number(now);
  const triggeredAt = Number(normalized.triggeredAt);
  const effectAge = Number.isFinite(nowMs) && Number.isFinite(triggeredAt)
    ? nowMs - triggeredAt
    : Infinity;
  const shouldDisplay = effectAge <= maxAgeMs;

  return {
    valid: true,
    effect: normalized,
    signature,
    shouldStore: true,
    shouldMarkProcessed: true,
    shouldDisplay,
    displayType: shouldDisplay ? normalized.type : null,
    duplicate: false,
  };
}

export function shouldTriggerSharonHesitation({
  combatantProfileId = null,
  initiatorProfileId = null,
  expectedTeam = null,
  previousTeam = null,
  isFirstTurnOfRound = false,
  sharonProfileId = SHARON_PROFILE_ID,
} = {}) {
  const sharonId = normalizeProfileId(sharonProfileId);
  if (!sharonId) {
    return false;
  }

  if (normalizeProfileId(combatantProfileId) !== sharonId) {
    return false;
  }

  const initiatorId = normalizeProfileId(initiatorProfileId);
  if (initiatorId && initiatorId !== sharonId) {
    return false;
  }

  if (!expectedTeam || normalizeCombatTeam(expectedTeam) !== 'enemy') {
    return false;
  }

  if (isFirstTurnOfRound) {
    return false;
  }

  return Boolean(previousTeam) && normalizeCombatTeam(previousTeam) === 'ally';
}

export function getConditionDurationType(condition) {
  if (!condition || typeof condition !== 'object') {
    return 'save-ends';
  }

  const source = condition.duration ?? condition.mode ?? condition.type ?? null;
  if (typeof source === 'string') {
    return normalizeConditionDurationValue(source);
  }
  if (source && typeof source.type === 'string') {
    return normalizeConditionDurationValue(source.type);
  }
  return normalizeConditionDurationValue('');
}

// `at`: 'end' (default) takes what ends at the END of that creature's turn; 'start' what lasts "until the start of
// your next turn" (duration.at === 'start'). A condition marked skipTurn ("until the end of your NEXT turn", put on
// during that creature's own turn) is passed over once: it stays, without the mark, and `changed` says to save it.
export function partitionEndOfTurnConditions(
  conditions,
  targetTokenId,
  { getDurationType = getConditionDurationType, at = 'end' } = {}
) {
  const source = Array.isArray(conditions) ? conditions : [];
  const normalizedTargetId = typeof targetTokenId === 'string' ? targetTokenId : '';
  const durationResolver =
    typeof getDurationType === 'function' ? getDurationType : getConditionDurationType;
  const removed = [];
  const remaining = [];
  let passedOver = 0;

  source.forEach((condition) => {
    const linkedId =
      typeof condition?.duration?.targetTokenId === 'string'
        ? condition.duration.targetTokenId
        : '';
    const endsAtStart = condition?.duration?.at === 'start';
    const linked =
      Boolean(normalizedTargetId) &&
      durationResolver(condition) === 'end-of-turn' &&
      linkedId === normalizedTargetId &&
      endsAtStart === (at === 'start');

    if (linked && at !== 'start' && condition.duration.skipTurn === true) {
      const { skipTurn: _passed, ...duration } = condition.duration;
      remaining.push({ ...condition, duration });
      passedOver += 1;
    } else if (linked) {
      removed.push(condition);
    } else {
      remaining.push(condition);
    }
  });

  return {
    removed,
    remaining,
    changed: removed.length > 0 || passedOver > 0,
  };
}

function normalizeProfileId(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  return normalized || null;
}
