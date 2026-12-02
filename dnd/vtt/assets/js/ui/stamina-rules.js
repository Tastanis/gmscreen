// Stamina and death rules that an ability puts on a creature, the parts that need no board.
//
// Brandon, November 29, 2026: a kill makes a monster dead (Dead is for monsters only) and a hero dying. "Can't be
// reduced below 1": the damage is applied and stops there, for damage put in by hand too. A protector who takes the
// whole hit, or whom the ability says takes the ability's damage, has the ability moved onto them; a share of the
// damage is only damage.
//
// Both rules are kept on the protected creature as an effect (a hiddenEffect condition) whose rider says what it is:
//   { type: 'staminaFloor', amount: 1 }
//   { type: 'damageRedirect', share: 'all' | 'half' | <number>, whole: true? }   sourceId: the protector

function list(conditions) {
  if (Array.isArray(conditions)) return conditions.filter((condition) => condition && typeof condition === 'object');
  return conditions && typeof conditions === 'object' ? [conditions] : [];
}
function riderType(condition) {
  return String(condition?.rider?.type ?? '').trim().toLowerCase();
}

/** The Stamina a creature can't be taken below by damage: the highest such rule on it, or 0. */
export function staminaFloorFor(conditions) {
  return list(conditions).filter((condition) => riderType(condition) === 'staminafloor')
    .reduce((most, condition) => Math.max(most, Math.trunc(Number(condition.rider.amount)) || 0), 0);
}

/**
 * How much of a hit lands. Temporary Stamina is lost first, as always; Stamina then stops at the floor. A creature
 * already at or under the floor loses none.
 */
export function damageAllowed({ current = 0, temp = 0, amount = 0, floor = 0 } = {}) {
  const asked = Math.max(0, Math.trunc(Number(amount)) || 0);
  const least = Math.trunc(Number(floor)) || 0;
  if (least <= 0) return { amount: asked, stopped: 0 };
  const room = Math.max(0, Math.trunc(Number(temp)) || 0) + Math.max(0, (Math.trunc(Number(current)) || 0) - least);
  const lands = Math.min(asked, room);
  return { amount: lands, stopped: asked - lands };
}

/** Who takes this creature's damage: { id, name, share, whole, label }, or null. */
export function protectorFor(conditions, ownId = '') {
  const found = list(conditions).find((condition) => riderType(condition) === 'damageredirect'
    && typeof condition.sourceId === 'string' && condition.sourceId && condition.sourceId !== ownId);
  if (!found) return null;
  const raw = found.rider.share;
  const share = raw === 'half' || raw === 'all' ? raw : Number.isFinite(Number(raw)) && Number(raw) > 0 ? Math.trunc(Number(raw)) : 'all';
  return { id: found.sourceId, name: String(found.sourceName || '').trim(), share, whole: found.rider.whole === true, label: String(found.sourceAbility || found.label || '').trim() };
}

/** A hit split between the creature and its protector. Half is rounded down for the protector's part. */
export function splitDamage(amount, share = 'all') {
  const asked = Math.max(0, Math.trunc(Number(amount)) || 0);
  const moved = share === 'all' ? asked : share === 'half' ? Math.floor(asked / 2) : Math.min(asked, Math.max(0, Math.trunc(Number(share)) || 0));
  return { kept: asked - moved, moved };
}

/** What "its Stamina becomes X" means in Stamina: a number, 'winded' (half its maximum, rounded down) or 'zero'. */
export function staminaValueFor(to, max) {
  if (String(to).toLowerCase() === 'winded') return Math.max(0, Math.floor((Math.trunc(Number(max)) || 0) / 2));
  if (String(to).toLowerCase() === 'zero') return 0;
  return Math.max(0, Math.trunc(Number(to)) || 0);
}

/** Is a creature at or under "N Stamina" / "its winded value"? */
export function staminaAtMost({ current = 0, max = 0 } = {}, limit) {
  if (limit === undefined || limit === null || limit === '') return true;
  return (Math.trunc(Number(current)) || 0) <= staminaValueFor(limit, max);
}
