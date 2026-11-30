// "You take no damage from the triggering ability and ignore its effects" (Stasis Shield, Reflector Field, Inertial
// Absorption): the part that needs no board.
//
// A trigger is resolved while the ability that set it off is still running on somebody else's page: the damage has
// landed, the conditions and the push may not have. So the one who reacts is given a ward: an effect on their token
// that names the creature and the ability. The board gives the damage back and, until that ability has finished, lets
// nothing more of it land on them. The ward is the rider of a hiddenEffect condition:
//   { type: 'ignoreAbility', sourceId: '<who used it>', abilityName: '<its name>' }

function list(conditions) {
  if (Array.isArray(conditions)) return conditions.filter((condition) => condition && typeof condition === 'object');
  return conditions && typeof conditions === 'object' ? [conditions] : [];
}
function same(a, b) {
  return String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
}

export function isWard(condition) {
  return String(condition?.rider?.type ?? '').trim().toLowerCase() === 'ignoreability';
}

/**
 * Is this creature warded against what `sourceId` does with `abilityName`? The ward's name, or ''. An ability name
 * that is not known (a plain condition does not always say which ability it came from) matches on the creature alone.
 */
export function wardAgainst(conditions, { sourceId = '', abilityName = '' } = {}) {
  if (!sourceId) return '';
  const found = list(conditions).find((condition) => isWard(condition) && condition.rider.sourceId === sourceId
    && (!abilityName || !condition.rider.abilityName || same(condition.rider.abilityName, abilityName)));
  return found ? String(found.label || 'a ward').trim() : '';
}

/** The conditions left once the wards against that ability are taken off (it has finished). Null: none was there. */
export function withoutWardsFor(conditions, { sourceId = '', abilityName = '' } = {}) {
  const all = list(conditions);
  const kept = all.filter((condition) => !(isWard(condition) && condition.rider.sourceId === sourceId
    && (!abilityName || !condition.rider.abilityName || same(condition.rider.abilityName, abilityName))));
  return kept.length === all.length ? null : kept;
}

/** The conditions that ability has already put on the creature (to be taken off again). Never the ward itself. */
export function conditionsFromAbility(conditions, { sourceId = '', abilityName = '' } = {}) {
  if (!sourceId || !abilityName) return [];
  return list(conditions).filter((condition) => !isWard(condition) && condition.sourceId === sourceId && same(condition.sourceAbility, abilityName));
}
