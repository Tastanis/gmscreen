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
export const SUMMON_LASTS = ['encounter', 'round', 'turn'];
/** How long a summoned token stays and what takes it away, as an ability writes it. Empty when it says nothing. */
export function summonLifetime({ lasts = '', atZero = '', withSummoner = false, replaces = false } = {}) {
  const life = {};
  const until = plain(lasts).replace(/^endof/, '').replace(/^end of (the )?/, '');
  if (SUMMON_LASTS.includes(until)) life.lasts = until;
  if (plain(atZero) === 'remove') life.atZero = 'remove';
  if (withSummoner === true) life.withSummoner = true;
  if (replaces === true) life.replaces = true;
  return life;
}

export function newSummonRequest({ name, column, row, levelId = '', count = 1, ability = '', by = '', life = null } = {}, { now = Date.now() } = {}) {
  const tokenName = text(name);
  const lifetime = summonLifetime(life || {});
  if (!tokenName || !Number.isFinite(Number(column)) || !Number.isFinite(Number(row))) return null;
  return {
    id: `sm_${Math.trunc(now).toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    name: tokenName, column: Math.trunc(Number(column)), row: Math.trunc(Number(row)),
    ...(text(levelId) ? { levelId: text(levelId) } : {}),
    count: Math.max(1, Math.min(8, Math.trunc(Number(count)) || 1)), ability: text(ability, 80), by: text(by), at: Math.trunc(now),
    ...(Object.keys(lifetime).length ? { life: lifetime } : {}),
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
  const ids = (Array.isArray(result?.ids) ? result.ids : []).map((id) => text(id, 80)).filter(Boolean).slice(0, 8);
  if (key) kept[key] = { placed: Math.max(0, Math.trunc(Number(result?.placed)) || 0), missing: result?.missing === true, name: text(result?.name), at: Math.trunc(now), ...(ids.length ? { ids } : {}) };
  return kept;
}

export function readSummonResult(results, id) {
  const entry = results && typeof results === 'object' ? results[text(id, 80)] : null;
  if (!entry || typeof entry !== 'object') return null;
  const ids = (Array.isArray(entry.ids) ? entry.ids : []).map((id) => text(id, 80)).filter(Boolean);
  return { placed: Number(entry.placed) || 0, missing: entry.missing === true, name: text(entry.name), ...(ids.length ? { ids } : {}) };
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
export function summonedFields({ summonerId = '', summonerName = '', summonerIsHero = false, ability = '', life = null, duringOwnTurn = false } = {}) {
  const lifetime = summonLifetime(life || {});
  return {
    hidden: false,
    // How long it stays (see summonsDueAt). "turn" is the end of its summoner's next turn: one summoned during that
    // summoner's own turn stays through the end of this one.
    ...(lifetime.lasts ? { summonLasts: lifetime.lasts } : {}),
    ...(lifetime.lasts === 'turn' && duringOwnTurn ? { summonSkipsTurnEnd: true } : {}),
    ...(lifetime.atZero ? { summonGoneAtZero: true } : {}),
    ...(lifetime.withSummoner ? { summonGoesWithSummoner: true } : {}),
    ...(summonerIsHero ? { team: 'ally', combatTeam: 'ally' } : {}),
    summonedBy: text(summonerId), summonedByName: text(summonerName, 80), ...(text(ability, 80) ? { summonedWith: text(ability, 80) } : {}),
  };
}

/**
 * The summoned tokens whose time is up at a boundary: "roundEnd", "combatEnd", "turnEnd" (of `placementId`), and
 * "dying" (`placementId` is the creature at 0: itself when it goes at 0, and what goes with its summoner).
 * Returns { remove: [ids], keep: [ids that stay through this turn end and go at the next] }.
 */
export function summonsDueAt(placements, eventType, placementId = '') {
  const remove = [];
  const keep = [];
  (Array.isArray(placements) ? placements : []).forEach((token) => {
    if (!token || !token.id || !token.summonedBy) return;
    if (eventType === 'roundEnd' && token.summonLasts === 'round') remove.push(token.id);
    else if (eventType === 'combatEnd' && token.summonLasts) remove.push(token.id);
    else if (eventType === 'turnEnd' && token.summonLasts === 'turn' && token.summonedBy === placementId) (token.summonSkipsTurnEnd ? keep : remove).push(token.id);
    else if (eventType === 'dying' && ((token.id === placementId && token.summonGoneAtZero) || (token.summonedBy === placementId && token.summonGoesWithSummoner))) remove.push(token.id);
  });
  return { remove, keep };
}

/** The summoned tokens an ability takes away: its summoner's, from that ability, or of that name. */
export function summonsOf(placements, { summonerId = '', ability = '', name = '' } = {}) {
  return (Array.isArray(placements) ? placements : []).filter((token) => token && token.id && token.summonedBy && token.summonedBy === summonerId
    && (!text(ability, 80) || plain(token.summonedWith) === plain(text(ability, 80))) && (!text(name) || plain(token.name) === plain(name))).map((token) => token.id);
}

/** Banished: a quiet effect (its rider says so). The creature is not drawn for the players and areas pass it by. */
export function isBanishedCondition(condition) {
  return String(condition?.rider?.type ?? '').trim().toLowerCase() === 'banished';
}
export function isBanished(placement) {
  const list = Array.isArray(placement?.conditions) ? placement.conditions : placement?.condition ? [placement.condition] : [];
  return list.some(isBanishedCondition);
}
