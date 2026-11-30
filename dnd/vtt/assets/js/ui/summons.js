// Summoned creatures and banishing, the parts that need no board.
//
// Brandon, November 30, 2026: a summoned creature "should just link to the token. The token has to exist, and it
// should be named the same thing." The player picks the square; the token is made through the Director's page with no
// popup. "Summoned creatures are always controlled by the summoner." Banished is "a hidden condition... that only
// shows up in the side character sheet thing on the VTT, but it doesn't pop up over the creature's head, and it just
// makes them invisible basically."
//
// Only the Director's page holds the token library and may add a token, so a player's summon is a request written on
// the summoner's own token (pendingSummons), which the Director's page answers there (summonResults). Nothing new is
// asked of the host: both travel with the token, like every other change to it.

function text(value, max = 120) {
  return String(value ?? '').trim().slice(0, max);
}
function plain(value) {
  return text(value).toLowerCase().replace(/\s+/g, ' ');
}

export const SUMMON_RESULTS_KEEP = 6;
export const SUMMON_MAX_AGE_MS = 5 * 60 * 1000;

/** The library token an ability names: the same name, in any case. Null when there is none. */
export function findLibraryToken(items, name) {
  const wanted = plain(name);
  if (!wanted) return null;
  return (Array.isArray(items) ? items : []).find((item) => item && plain(item.name) === wanted) || null;
}

/** A summon as it is written on the summoner's token for the Director's page. */
export function newSummonRequest({ name, column, row, levelId = '', count = 1, ability = '', by = '' } = {}, { now = Date.now() } = {}) {
  const tokenName = text(name);
  if (!tokenName || !Number.isFinite(Number(column)) || !Number.isFinite(Number(row))) return null;
  return {
    id: `sm_${Math.trunc(now).toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    name: tokenName, column: Math.trunc(Number(column)), row: Math.trunc(Number(row)),
    ...(text(levelId) ? { levelId: text(levelId) } : {}),
    count: Math.max(1, Math.min(8, Math.trunc(Number(count)) || 1)), ability: text(ability, 80), by: text(by), at: Math.trunc(now),
  };
}

/** The token's open summons with one added. */
export function withSummonRequest(pending, request) {
  return [...(Array.isArray(pending) ? pending : []).filter((entry) => entry && entry.id !== request?.id), request].filter(Boolean);
}

/** The summons on a token that are still wanted: not answered yet and not too old. */
export function openSummonRequests(pending, results, { now = Date.now() } = {}) {
  const answered = results && typeof results === 'object' ? results : {};
  return (Array.isArray(pending) ? pending : []).filter((entry) => entry && entry.id && !answered[entry.id] && Math.trunc(now) - (Number(entry.at) || 0) < SUMMON_MAX_AGE_MS);
}

/** The token's answers with one added; old ones go as new ones are written. */
export function withSummonResult(results, id, result, { now = Date.now() } = {}) {
  const key = text(id, 80);
  const kept = {};
  Object.entries(results && typeof results === 'object' ? results : {})
    .filter(([otherId, entry]) => otherId !== key && entry && typeof entry === 'object' && Math.trunc(now) - (Number(entry.at) || 0) < SUMMON_MAX_AGE_MS)
    .sort((a, b) => (Number(a[1].at) || 0) - (Number(b[1].at) || 0)).slice(-(SUMMON_RESULTS_KEEP - 1))
    .forEach(([otherId, entry]) => { kept[otherId] = entry; });
  if (key) kept[key] = { placed: Math.max(0, Math.trunc(Number(result?.placed)) || 0), missing: result?.missing === true, name: text(result?.name), at: Math.trunc(now) };
  return kept;
}

export function readSummonResult(results, id) {
  const entry = results && typeof results === 'object' ? results[text(id, 80)] : null;
  return entry && typeof entry === 'object' ? { placed: Number(entry.placed) || 0, missing: entry.missing === true, name: text(entry.name) } : null;
}

/** The squares for `count` creatures of a size, the first on the square picked and the rest beside it in a block. */
export function summonSquares({ column, row, count = 1, width = 1, height = 1 } = {}) {
  const squares = [];
  const perRow = Math.ceil(Math.sqrt(Math.max(1, count)));
  for (let index = 0; index < Math.max(1, count); index += 1) {
    squares.push({ column: column + (index % perRow) * Math.max(1, width), row: row + Math.floor(index / perRow) * Math.max(1, height) });
  }
  return squares;
}

/** What marks the token as a summoned creature of its summoner: the summoner's side, and who summoned it. */
export function summonedFields({ summonerId = '', summonerName = '', summonerIsHero = false, ability = '' } = {}) {
  return {
    hidden: false,
    ...(summonerIsHero ? { team: 'ally', combatTeam: 'ally' } : {}),
    summonedBy: text(summonerId), summonedByName: text(summonerName, 80), ...(text(ability, 80) ? { summonedWith: text(ability, 80) } : {}),
  };
}

/** Banished: a quiet effect (its rider says so). The creature is not drawn for the players and areas pass it by. */
export function isBanishedCondition(condition) {
  return String(condition?.rider?.type ?? '').trim().toLowerCase() === 'banished';
}
export function isBanished(placement) {
  const list = Array.isArray(placement?.conditions) ? placement.conditions : placement?.condition ? [placement.condition] : [];
  return list.some(isBanishedCondition);
}
