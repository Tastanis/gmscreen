import { staminaState, damageStamina, healStamina, gainTempStamina } from '../../../../character_sheet/parts/stamina-math.js';
import { staminaFloorFor, damageAllowed } from '../ui/stamina-rules.js';

// Only the resulting token fields go on the wire. The amount stays with the
// local operation so a retry can use the new maximum, protection and temp pool.
export function placementStaminaChange(token, { mode, amount, ignoreFloor = false }) {
  const hp = token.hp || {};
  const current = Number.parseInt(hp.current, 10);
  const before = staminaState({ current: Number.isFinite(current) ? current : 0, max: hp.max }, token.tempStamina);
  const floor = mode === 'damage' && !ignoreFloor ? staminaFloorFor(token.conditions ?? token.condition) : 0;
  const applied = damageAllowed({ ...before, amount, floor }).amount;
  const after = mode === 'damage' ? damageStamina(before, applied)
    : mode === 'temp' ? gainTempStamina(before, applied) : healStamina(before, applied);
  const patch = { hp: { current: String(after.current), max: hp.max ?? '' } };
  if (after.temp !== (Number(token.tempStamina) || 0)) patch.tempStamina = after.temp || null;
  if (token.overlays && typeof token.overlays === 'object') {
    patch.overlays = { ...token.overlays, hitPoints: { ...token.overlays.hitPoints, value: { ...patch.hp } } };
  }
  return { before, after, patch };
}

// Only damage that actually landed can be reduced. Keep the split from the accepted
// operation, including a retry that used different amounts of temporary Stamina.
export function damageReceipt(result, placementId, saved = null) {
  const accepted = saved?.staminaChanges?.find(change => change.placementId === placementId);
  if (!result || saved?.success === false || result.squadKills != null) return null;
  const before = Number(accepted?.before ?? result.previous);
  const after = Number(accepted?.now ?? result.current);
  const tempBefore = Number(accepted?.tempBefore ?? result.previousTemp ?? 0);
  const tempAfter = Number(accepted?.temp ?? result.temp ?? 0);
  if (![before, after, tempBefore, tempAfter].every(Number.isSafeInteger)
      || before < after || tempBefore < tempAfter || tempAfter < 0) return null;
  return {
    placementId, regular: before - after, temporary: tempBefore - tempAfter,
    // For a hit paid partly out of temporary Stamina, later damage may have reached
    // regular Stamina. Reverse that spillover before putting blue points back.
    ...(tempBefore > tempAfter ? { after, tempAfter } : {}),
  };
}

export function reducePastDamage(token, paid, take = 0) {
  const current = Number.parseInt(token?.hp?.current, 10);
  const temp = Number(token?.tempStamina || 0);
  if (!paid || !token?.id || token.id !== paid.placementId
      || ![paid.regular, paid.temporary, take, temp].every(n => Number.isSafeInteger(n) && n >= 0)
      || !Number.isSafeInteger(current)) return null;
  const before = staminaState(token.hp, temp);
  const refund = Math.max(0, paid.regular + paid.temporary - take);
  let after;
  if (!paid.temporary || !refund) {
    after = healStamina(before, refund);
  } else {
    if (![paid.after, paid.tempAfter].every(Number.isSafeInteger) || paid.tempAfter < 0
        || before.current > paid.after || before.temp > paid.tempAfter
        || (before.current < paid.after && before.temp > 0)) return null;
    // Re-run the reduced hit and any subsequent damage from the original pools.
    // An intervening replacement or recovery needs a ruling, never a guessed heal.
    const subsequent = paid.after - before.current + paid.tempAfter - before.temp;
    const original = { ...before, current: paid.after + paid.regular, temp: paid.tempAfter + paid.temporary };
    if (original.max != null && original.current > original.max) return null;
    after = damageStamina(original, take + subsequent);
  }
  return { before, after, change: after.current - before.current + after.temp - before.temp };
}

// Older callers supplied just the difference in token fields. Explicit edits
// and mirrors carry mode "set" and must never be guessed to be hits.
export function legacyStaminaChange(token, patch) {
  if (!token.hp || (!patch.hp && !Object.hasOwn(patch, 'tempStamina'))) return null;
  const current = Number.parseInt(token.hp.current, 10);
  const next = patch.hp ? Number.parseInt(patch.hp.current, 10) : current;
  if (!Number.isFinite(current) || !Number.isFinite(next)) return null;
  if (patch.hp && String(token.hp.max) !== String(patch.hp.max)) return null;
  const temp = Number(token.tempStamina) || 0;
  const nextTemp = Object.hasOwn(patch, 'tempStamina') ? Number(patch.tempStamina) || 0 : temp;
  if (next <= current && nextTemp <= temp && (next < current || nextTemp < temp)) {
    return { mode: 'damage', amount: current - next + temp - nextTemp };
  }
  if (next > current && temp === nextTemp) return { mode: 'heal', amount: next - current };
  if (next === current && nextTemp > temp) return { mode: 'temp', amount: nextTemp };
  return null;
}
