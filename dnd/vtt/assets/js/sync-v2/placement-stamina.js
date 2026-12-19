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
