// What a creature's last few abilities did, kept on its token (placement.abilityLog) for every page to read.
//
// Brandon, November 25, 2026: "one person's browser or character was unaware and there was no memory of what ability
// had just been done". An ability runs in the browser of whoever clicked it, and what it did (who it was aimed at,
// the roll, the damage, how far it moved things) was gone when it finished; other pages saw only tokens change and
// chat lines. While a fight is running, each ability that goes off now writes one short entry on its user's token.
// It is the record a later ability, another page or the Director can look at.

function whole(value, fallback = 0) {
  const number = Math.trunc(Number(value));
  return Number.isFinite(number) ? number : fallback;
}
function text(value, max = 80) {
  return String(value ?? '').trim().slice(0, max);
}
function ids(value) {
  return [...new Set((Array.isArray(value) ? value : []).map((id) => text(id, 120)).filter(Boolean))].slice(0, 24);
}
function counts(value) {
  const out = {};
  if (!value || typeof value !== 'object') return out;
  for (const [id, amount] of Object.entries(value).slice(0, 24)) {
    const number = whole(amount);
    if (text(id, 120) && number > 0) out[text(id, 120)] = number;
  }
  return out;
}

export const ABILITY_LOG_KEEP = 6;

/**
 * One entry, from what the runner knows when an ability has finished.
 *   name, actionId, kind      the ability ("main", "maneuver", "triggered", "freeTriggered", "free", ...)
 *   keywords                  its keywords, lower case
 *   targets                   ids of every creature it was aimed at
 *   roll { total, tier }      its power roll, when it had one
 *   damage / damageTo         damage dealt in all (after immunity and weakness), and to each creature
 *   moved                     squares each creature was force moved
 *   spent                     heroic resource spent by its effects: [{ resource, amount }]
 *   reaction                  true when it was a trigger being resolved
 *   round / turn              when (whose turn it was), from the board
 */
export function abilityLogEntry(summary = {}, { round = 0, turn = '', encounterId = '', now = Date.now() } = {}) {
  const roll = summary.roll && typeof summary.roll === 'object' && Number.isFinite(Number(summary.roll.total))
    ? { total: whole(summary.roll.total), tier: text(summary.roll.tier, 8) }
    : null;
  const spent = (Array.isArray(summary.spent) ? summary.spent : [])
    .map((entry) => ({ resource: text(entry?.resource, 40), amount: whole(entry?.amount ?? entry?.spent) }))
    .filter((entry) => entry.amount > 0)
    .slice(0, 8);
  return {
    id: text(summary.id, 80) || `ab_${whole(now).toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    name: text(summary.name) || 'Ability',
    actionId: text(summary.actionId, 120),
    kind: text(summary.kind, 24),
    keywords: (Array.isArray(summary.keywords) ? summary.keywords : []).map((word) => text(word, 24).toLowerCase()).filter(Boolean).slice(0, 12),
    targets: ids(summary.targets),
    ...(roll ? { roll } : {}),
    damage: Math.max(0, whole(summary.damage)),
    damageTo: counts(summary.damageTo),
    moved: counts(summary.moved),
    spent,
    reaction: summary.reaction === true,
    ...(encounterId && !summary.excludeFromReplay && (summary.keywords || []).some?.(k => String(k).toLowerCase() === 'strike') ? {
      encounterId: text(encounterId, 160),
      cost: text(summary.cost, 48),
      ...(summary.catalogId ? { catalogId: text(summary.catalogId, 160) } : {}),
      ...(summary.copyCatalogId ? { copyCatalogId: text(summary.copyCatalogId, 160) } : {}),
    } : {}),
    round: whole(round),
    turn: text(turn, 120),
    at: whole(now),
  };
}

/** The token's log with an entry added: newest last, the last few kept. */
export function withAbilityLogEntry(log, entry, keep = ABILITY_LOG_KEEP) {
  const list = (Array.isArray(log) ? log : []).filter((item) => item && typeof item === 'object' && item.id !== entry?.id);
  if (!entry || typeof entry !== 'object') return list.slice(-keep);
  return [...list, entry].slice(-keep);
}

/** The entries from this round (or this turn, with `turn`), newest first. */
export function abilityLogSince(log, { round = null, turn = null } = {}) {
  return (Array.isArray(log) ? log : [])
    .filter((entry) => entry && typeof entry === 'object')
    .filter((entry) => (round === null || whole(entry.round) === whole(round)) && (turn === null || text(entry.turn, 120) === text(turn, 120)))
    .reverse();
}

/**
 * Keeps the log from adding to a host that is already slow (Brandon, November 26, 2026: "I want the ability log thing
 * to track but we will have to make sure it's not overloading the system"). Each entry is one more board change. When
 * one takes longer than `slowMs` to be answered, the host is busy: entries are left out for `pauseMs`, then tried
 * again. Nothing else waits on the log, and a fight goes on the same without it.
 *   allowed()   whether to write now
 *   took(ms)    how long the last write took to be answered
 *   failed()    the last write was refused or lost
 *   stats()     { written, skipped, lastMs, slowest, pausedForMs }
 */
export function createAbilityLogGuard({ slowMs = 1500, pauseMs = 30000, now = () => Date.now() } = {}) {
  let written = 0, skipped = 0, lastMs = 0, slowest = 0, pauseUntil = 0;
  return {
    allowed() {
      if (now() < pauseUntil) { skipped += 1; return false; }
      return true;
    },
    took(ms) {
      const time = Math.max(0, Math.round(Number(ms) || 0));
      written += 1;
      lastMs = time;
      slowest = Math.max(slowest, time);
      if (time > slowMs) pauseUntil = now() + pauseMs;
    },
    failed() {
      pauseUntil = now() + pauseMs;
    },
    stats() {
      return { written, skipped, lastMs, slowest, pausedForMs: Math.max(0, pauseUntil - now()) };
    },
  };
}

/** One line for a person: "Brutal Slam (tier 2, 14): 8 damage to 1 creature; moved 1 creature 3 squares." */
export function describeAbilityLogEntry(entry) {
  if (!entry || typeof entry !== 'object') return '';
  const parts = [];
  const hurt = Object.keys(entry.damageTo || {}).length;
  if (entry.damage > 0) parts.push(`${entry.damage} damage${hurt ? ` to ${hurt} creature${hurt === 1 ? '' : 's'}` : ''}`);
  const movedIds = Object.keys(entry.moved || {});
  if (movedIds.length) {
    const most = Math.max(...movedIds.map((id) => entry.moved[id]));
    parts.push(`moved ${movedIds.length} creature${movedIds.length === 1 ? '' : 's'} ${most} square${most === 1 ? '' : 's'}`);
  }
  for (const spend of entry.spent || []) parts.push(`${spend.amount} ${spend.resource || 'resource'} spent`);
  const roll = entry.roll ? ` (${String(entry.roll.tier || '').replace(/^tier/i, 'tier ')}, ${entry.roll.total})` : '';
  return `${entry.name}${roll}${parts.length ? `: ${parts.join('; ')}` : ''}.`;
}
