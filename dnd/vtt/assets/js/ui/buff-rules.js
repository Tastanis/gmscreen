// More kinds of buff an ability can put on a creature, the parts that need no board. Each is a field on the buff's
// rider (kept on the token with the effect), read here from the creature's conditions:
//   speedSet: 0            its speed is this (the lowest such number wins)
//   speedHalved: true      its speed is halved, after everything that is added
//   conditionImmunity: []  it can't be given these conditions
//   noTriggeredActions     it can't use triggered actions (asked, never refused)
//   removeImmunity: 'fire' | 'all'   its immunity to that damage is gone for as long as the effect lasts
// ("Can't shift" is rider.noShift, read by the board's own reminder.)

function list(conditions) {
  if (Array.isArray(conditions)) return conditions.filter((condition) => condition && typeof condition === 'object');
  return conditions && typeof conditions === 'object' ? [conditions] : [];
}
function word(value) {
  return String(value ?? '').trim().toLowerCase();
}
function labelOf(condition) {
  return String(condition?.label || condition?.sourceAbility || condition?.name || '').trim();
}

/** What a creature's conditions say about its speed: { set: number|null, halved: bool, labels: [] }. */
export function speedRulesFor(conditions) {
  const rules = { set: null, halved: false, labels: [] };
  list(conditions).forEach((condition) => {
    const rider = condition.rider;
    if (!rider || typeof rider !== 'object') return;
    const hasSet = rider.speedSet !== undefined && rider.speedSet !== null && rider.speedSet !== '' && Number.isFinite(Number(rider.speedSet));
    if (hasSet) rules.set = rules.set === null ? Math.max(0, Math.trunc(Number(rider.speedSet))) : Math.min(rules.set, Math.max(0, Math.trunc(Number(rider.speedSet))));
    if (rider.speedHalved === true) rules.halved = true;
    if ((hasSet || rider.speedHalved === true) && labelOf(condition) && !rules.labels.includes(labelOf(condition))) rules.labels.push(labelOf(condition));
  });
  return rules;
}

/** A speed after those rules: set to a number if one says so, then halved (rounded down) if one says so. */
export function speedAfterRules(speed, rules) {
  let value = Math.max(0, Math.trunc(Number(speed)) || 0);
  if (rules && rules.set !== null && rules.set !== undefined) value = Math.min(value, rules.set);
  if (rules && rules.halved) value = Math.floor(value / 2);
  return value;
}

/** Why a creature can't be given a condition: the effect's name, or ''. */
export function conditionImmunityFor(conditions, name) {
  const wanted = word(name);
  if (!wanted) return '';
  const found = list(conditions).find((condition) => {
    const immune = condition.rider?.conditionImmunity;
    return (Array.isArray(immune) ? immune : immune ? [immune] : []).some((entry) => word(entry) === wanted || word(entry) === 'all');
  });
  return found ? labelOf(found) || 'an effect' : '';
}

/** Why a creature can't use triggered actions: the effect's name, or ''. */
export function triggeredActionsStoppedBy(conditions) {
  const found = list(conditions).find((condition) => condition.rider?.noTriggeredActions === true);
  return found ? labelOf(found) || 'an effect' : '';
}

/** Is the creature's immunity to this damage type taken away for now? */
export function immunityRemovedFor(conditions, damageType) {
  const type = word(damageType);
  return list(conditions).some((condition) => {
    const removed = condition.rider?.removeImmunity;
    return (Array.isArray(removed) ? removed : removed ? [removed] : []).some((entry) => word(entry) === 'all' || (type && word(entry) === type));
  });
}
