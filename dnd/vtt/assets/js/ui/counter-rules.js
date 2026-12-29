// Settings shared across actors. Only a counter explicitly named in the
// table's shipped library opts in. A custom "rage" remains its own counter.
export function counterRule(data, name) {
  return data?.counterRules?.find(rule => rule.name === name) || null;
}

const lower = s => String(s || '').trim().toLowerCase();

// null means the board cannot decide. A missing subclass is not proof of
// immunity. The GM can make a ruling for this target only.
export function immuneToCounter(rule, hero) {
  if (!rule?.except) return false;
  const { className, track, kits = [] } = rule.except;
  const kit = lower(hero?.kit?.name || hero?.kit);
  const matchesKit = !!kit && kits.some(k => lower(k) === kit);
  const cls = lower(hero?.class?.name || hero?.class);
  const branch = lower(hero?.classTrack);
  if (className && cls && lower(className) !== cls) return false;
  if (branch && track) return branch === lower(track);
  return matchesKit ? true : null;
}

// Ongoing encounter-wide choices live on the source. Multiple identical
// copies of a field offer a single bonus per creature at this boundary.
export function fieldOffers(data, placements, actor, event) {
  if (!actor?.id) return [];
  const offers = [];
  for (const rule of data?.counterRules || []) {
    if (event === 'turnStart' && rule.ownerTurn && actor.counters?.[rule.name] > 0) {
      offers.push({ field:rule.name, label:rule.label, ...rule.ownerTurn });
    }
    const end = rule.eachTurnEnd;
    if (event === 'turnEnd' && end && actor.counters?.[end.counter] >= end.min
        && placements.some(p => p?.counters?.[rule.name] > 0)) {
      const counter = counterRule(data,end.counter);
      offers.push({ field:rule.name, label:rule.label, counterLabel:counter?.label || end.counter, ...end });
    }
  }
  return offers;
}

export function counterActions(data, token, when) {
  if (!token?.counters) return [];
  return (data?.counterRules || []).filter(rule => {
    const value = Number(token.counters[rule.name]);
    if (!(value > 0)) return false;
    if (when === 'respite') return rule.resetAt === when;
    return when === 'turnStart' && rule.turnStart && value >= rule.turnStart.atLeast;
  });
}

// The prompt is optional. Re-check after asynchronous UI steps so a stale
// prompt cannot charge another turn or apply a rider to an unrelated attack.
export async function resolveCounterStrike(rule, { stillDue, spend, shift, strike, give }) {
  if (!stillDue()) return false;
  const next = rule.turnStart;
  const payment = await spend();
  if (payment?.skipped) return false;
  await shift();
  const result = await strike();
  if (!result?.skipped && result?.againstId && result.damageResult?.amount > 0 && next.onDamage) {
    await give(result.againstId, next.onDamage);
  }
  return true;
}
