import { staminaState, damageStamina, healStamina, gainTempStamina } from '../../../../character_sheet/parts/stamina-math.js';
import { staminaFloorFor, damageAllowed } from '../ui/stamina-rules.js';

// Only the resulting token fields go on the wire. The amount stays with the
// local operation so a retry can use the new maximum, protection and temp pool.
export function placementStaminaChange(token, { mode, amount, ignoreFloor = false, strike = null, excessToTemp = false }) {
  const hp = token.hp || {};
  const current = Number.parseInt(hp.current, 10);
  const before = staminaState({ current: Number.isFinite(current) ? current : 0, max: hp.max }, token.tempStamina);
  const floor = mode === 'damage' && !ignoreFloor ? staminaFloorFor(token.conditions ?? token.condition) : 0;
  const tracked = mode === 'damage' && strike?.id && strike.sourceId && token.id;
  const receipt = tracked && strikeReceipt(token, strike);
  const requested = tracked ? strikeDamage(receipt, amount, strike.baneConsidered) : amount;
  const applied = damageAllowed({ ...before, amount: requested, floor }).amount;
  let after = mode === 'damage' ? damageStamina(before, applied)
    : mode === 'temp' ? gainTempStamina(before, applied) : healStamina(before, applied);
  if (mode === 'heal' && excessToTemp && after.max != null) {
    const excess = Math.max(0, applied - (after.current - before.current));
    if (excess) after = gainTempStamina(after, excess);
  }
  const patch = { hp: { current: String(after.current), max: hp.max ?? '' } };
  if (tracked) {
    const prior = receipt?.pools;
    const paid = { placementId: token.id, regular: before.current - after.current + (prior?.regular || 0),
      temporary: before.temp - after.temp + (prior?.temporary || 0) };
    if (paid.temporary) { paid.after = after.current; paid.tempAfter = after.temp; }
    // One strike may deal several types of damage. Keep the full sum so an
    // early half rounds once, including separately typed surge damage.
    const entry = { ...receipt, id: strike.id, sourceId: strike.sourceId, pools: paid, total: (receipt?.total || 0) + amount };
    if (prior?.temporary && (before.temp > prior.tempAfter || before.current > prior.after)) entry.uncertain = true;
    patch.recentStrikes = rememberStrike(token, entry);
  }
  if (after.temp !== (Number(token.tempStamina) || 0)) patch.tempStamina = after.temp || null;
  if (token.overlays && typeof token.overlays === 'object') {
    patch.overlays = { ...token.overlays, hitPoints: { ...token.overlays.hitPoints, value: { ...patch.hp } } };
  }
  return { before, after, patch };
}

// Only a matching, opted-in targeted reaction keeps a receipt. No move log,
// sheet copies or damage history for ordinary actions. Per-token and bounded.
export function strikeReceipt(token, strike) {
  return Array.isArray(token?.recentStrikes)
    ? token.recentStrikes.find(r => r?.id === strike.id && r.sourceId === strike.sourceId) : null;
}

function rememberStrike(token, entry) {
  const previous = Array.isArray(token?.recentStrikes) ? token.recentStrikes : [];
  return [...previous.filter(r => r?.id && r.id !== entry.id).slice(-11), entry];
}

function strikeDamage(receipt, amount, baneConsidered) {
  if (receipt?.mode === 'redirect' || (receipt?.mode === 'bane' && !baneConsidered)) return 0;
  if (receipt?.mode !== 'half') return amount;
  const previous = receipt.total || 0;
  return Math.floor((previous + amount) / 2) - Math.floor(previous / 2);
}

// Applied to the latest confirmed token inside the same revision-checked
// command as the decision. A competing click cannot return the damage twice.
export function answerStrike(token, { id, sourceId, mode, label }) {
  if (!id || !sourceId || !token?.id || !['redirect', 'half', 'bane'].includes(mode)) return { needsReview: true };
  const previous = strikeReceipt(token, { id, sourceId });
  if (previous?.mode) return { duplicate: true };
  const paid = previous?.pools;
  const amount = paid ? paid.regular + paid.temporary : 0;
  const keep = mode === 'half' ? Math.floor(amount / 2) : 0;
  const change = amount > keep && !previous.uncertain ? reducePastDamage(token, paid, keep) : null;
  if (amount > keep && (!change || change.change !== amount - keep)) return { needsReview: true, amount };
  const entry = { ...previous, id, sourceId, mode, label: String(label || '').slice(0, 80) };
  const patch = { recentStrikes: rememberStrike(token, entry) };
  if (change) {
    patch.hp = { current: String(change.after.current), max: token.hp.max ?? '' };
    if (change.before.temp !== change.after.temp) patch.tempStamina = change.after.temp || null;
    if (token.overlays?.hitPoints) patch.overlays = { ...token.overlays, hitPoints: { ...token.overlays.hitPoints, value: { ...patch.hp } } };
  }
  return { patch, amount, refunded: amount - keep, change };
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
