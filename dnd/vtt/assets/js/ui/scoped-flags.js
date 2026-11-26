// "Once a turn", "once a round", "once a fight" marks (target.oncePer, usageLimit, setScopedFlag / ifScopedFlag).
//
// They were kept in each page's own memory, so a page did not know what another page had already used: Sharon's
// Burning Ash ("the first time on a turn...") fired from her page, then again when the Director ran a teleport for
// her from theirs. While a fight is running each mark is now also written on the token it belongs to
// (placement.scopedFlags), which every page reads. Outside a fight they stay in the page's memory, as they were.
//
// A mark names the fight it was made in, and within it the round, or the round and whose turn, so an old one simply
// stops matching; old ones are dropped from the token whenever a new one is written. (A round or turn mark did not
// name its fight at first: round 1 of the next fight read the marks left on a token by round 1 of the last one.)
//
// A heroic resource rule's limit ("the first time each round that you take damage") is one of these marks too, with
// "resource:" in front of its key. It had a store of its own (placement.resourceLimits).

function text(value) {
  return String(value ?? '').trim();
}

/** The part of a key that says when: `round:3`, `turn:3.goblin-1`, `encounter:<fight id>`. */
export function scopedFlagWhen(scope, { round = 0, turn = '', encounterId = '' } = {}) {
  const kind = text(scope).toLowerCase() || 'round';
  const fight = text(encounterId) ? `@${text(encounterId)}` : '';
  if (kind === 'round') return `round:${Number(round) || 0}${fight}`;
  if (kind === 'turn') return `turn:${Number(round) || 0}.${text(turn)}${fight}`;
  return `encounter:${text(encounterId) || 'fight'}`;
}

/** The whole key for a mark, or '' when it does not say enough to be one. */
export function scopedFlagKey(payload, timing = {}) {
  const key = text(payload?.key);
  const sourceId = text(payload?.sourceId);
  const targetId = text(payload?.targetId);
  if (!key || !sourceId || !targetId) return '';
  return `${scopedFlagWhen(payload?.scope, timing)}:${sourceId}:${targetId}:${key}`;
}

/** The marks on a token that can still match now; the rest are from an earlier turn, round or fight. */
export function standingScopedFlags(keys, timing = {}) {
  const now = ['round', 'turn', 'encounter'].map((scope) => `${scopedFlagWhen(scope, timing)}:`);
  return (Array.isArray(keys) ? keys : []).filter((key) => typeof key === 'string' && now.some((prefix) => key.startsWith(prefix)));
}

/** The token's list with a mark added (old ones dropped). The same list when it is already there. */
export function withScopedFlag(keys, key, timing = {}) {
  const standing = standingScopedFlags(keys, timing);
  if (!key || standing.includes(key)) return standing;
  return [...standing, key];
}

/** The token's list with a mark taken off (old ones dropped). */
export function withoutScopedFlag(keys, key, timing = {}) {
  return standingScopedFlags(keys, timing).filter((entry) => entry !== key);
}
