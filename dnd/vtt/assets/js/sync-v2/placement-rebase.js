// A revision conflict can be retried once. A hit, heal or temporary grant
// uses its original amount against the latest token. A typed total, maximum,
// or sheet mirror needs review if that field changed. Independent conditions
// and display settings can be combined. Return null for incompatible edits.

import { placementStaminaChange, legacyStaminaChange } from './placement-stamina.js';

const REBASED = new Set(['conditions', 'condition', 'overlays']);

const json = (value) => JSON.stringify(value ?? null);
const same = (a, b) => json(a) === json(b);
const listOf = (value) => (Array.isArray(value) ? value : (value && typeof value === 'object' ? [value] : []));
const conditionKey = (condition) => {
  if (!condition || typeof condition !== 'object') return json(condition);
  if (condition.instanceId) return 'instance|' + condition.instanceId;
  const duration = condition.duration && typeof condition.duration === 'object' ? condition.duration.type : condition.duration;
  // Two modifiers on the same token can have the same source and clock.
  // Keep them separate when a second write races the first confirmation.
  const rider = condition.rider || condition.riders
    ? json([condition.label, condition.sourceAbility, condition.rider, condition.riders]) : '';
  return `${String(condition.name || '').trim().toLowerCase()}|${String(duration || '').toLowerCase()}|${condition.sourceId || ''}|${condition.amount ?? ''}${condition.stacks ? '+' : ''}|${condition.damageType ?? ''}|${condition.hidden ? 'h' : ''}|${rider}`;
};

/** The condition list after reapplying what one change did (before → wanted) onto the list as it is now. */
export function rebaseConditionList(before, wanted, now) {
  const was = listOf(before), want = listOf(wanted), current = listOf(now);
  const wasKeys = new Set(was.map(conditionKey)), wantKeys = new Set(want.map(conditionKey));
  const removed = new Set(was.filter((c) => !wantKeys.has(conditionKey(c))).map(conditionKey));
  const added = want.filter((c) => !wasKeys.has(conditionKey(c)));
  const result = current.filter((c) => !removed.has(conditionKey(c)));
  const held = new Set(result.map(conditionKey));
  for (const condition of added) {
    if (!held.has(conditionKey(condition))) { result.push(condition); held.add(conditionKey(condition)); }
  }
  return result;
}

// Overlays are written as one object. Keep unrelated settings from both edits.
// The hit-point readout always follows the accepted pool when Stamina changes.
function mergeOverlayFields(before, current, wanted, hp, insideHitPoints = false) {
  const settings = value => value && typeof value === 'object' && !Array.isArray(value);
  if (!settings(wanted) || (current != null && !settings(current))) return null;
  const result = { ...current };
  for (const key of new Set([...Object.keys(before || {}), ...Object.keys(wanted)])) {
    const was = before?.[key], now = current?.[key], next = wanted[key];
    if (same(was, next) || same(now, next) || (insideHitPoints && hp && key === 'value')) continue;
    if (!insideHitPoints && key === 'hitPoints' && settings(next)) {
      const merged = mergeOverlayFields(was, now, next, hp, true);
      if (!merged) return null;
      result.hitPoints = merged;
    } else {
      if (!same(now, was)) return null;
      if (Object.hasOwn(wanted, key)) result[key] = next;
      else delete result[key];
    }
  }
  if (!insideHitPoints && hp) result.hitPoints = { ...result.hitPoints, value: hp };
  return result;
}

export function rebasePlacementPatch(previous, current, patch, staminaIntent = null) {
  if (!patch || typeof patch !== 'object' || !current || typeof current !== 'object') return null;
  const before = previous && typeof previous === 'object' ? previous : {};
  const intent = staminaIntent ?? legacyStaminaChange(before, patch);
  const relative = ['damage', 'heal', 'temp'].includes(intent?.mode);
  const result = relative ? placementStaminaChange(current, intent).patch : {};
  for (const [field, wanted] of Object.entries(patch)) {
    // Recomputed with the actual pools and any response that beat the hit to the server.
    if (relative && intent.strike && field === 'recentStrikes') continue;
    if (relative && (field === 'hp' || field === 'tempStamina' || field === 'overlays')) continue;
    if (same(current[field], before[field]) || same(current[field], wanted)) { result[field] = wanted; continue; }
    if (!REBASED.has(field)) return null;
  }
  const clashed = (field) => Object.hasOwn(patch, field) && !(same(current[field], before[field]) || same(current[field], patch[field]));
  if (clashed('conditions') || clashed('condition')) {
    const beforeList = listOf(before.conditions ?? before.condition);
    const wantedList = Object.hasOwn(patch, 'conditions') ? listOf(patch.conditions) : listOf(patch.condition);
    const list = rebaseConditionList(beforeList, wantedList, listOf(current.conditions ?? current.condition));
    if (Object.hasOwn(patch, 'conditions')) result.conditions = list.length ? list : null;
    if (Object.hasOwn(patch, 'condition')) result.condition = list[0] ?? null;
  }
  if (clashed('overlays') || (relative && Object.hasOwn(patch, 'overlays'))) {
    const merged = mergeOverlayFields(before.overlays, current.overlays, patch.overlays, result.hp);
    if (!merged) return null;
    result.overlays = merged;
  }
  return { patch: result };
}
