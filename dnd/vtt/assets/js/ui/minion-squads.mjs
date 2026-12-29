// Minion squads and their captains. Pure rules, so every browser reaches the same answer from the
// tokens themselves and the rules can be tested without a page.
//
// A squad is recorded on each of its member tokens as a `squad` marker:
//   { id, monsterId, representativeId, perMinionStamina, maxPool, initialMemberCount,
//     captainId?, withCaptain? }
// and every member carries the squad's shared Stamina pool as its own `hp`.

const list = (placements) => (Array.isArray(placements) ? placements : Object.values(placements || {})).filter(Boolean);
const number = (value) => { const n = Number.parseInt(value, 10); return Number.isFinite(n) ? n : null; };

/** The squad a token belongs to, rebuilt from the markers on the scene's tokens. Null when it has none. */
export function squadForPlacement(placements, placementId) {
  const all = list(placements);
  const marker = all.find((placement) => placement.id === placementId)?.squad;
  if (!marker || !marker.id) return null;
  const members = all.filter((placement) => placement.squad?.id === marker.id);
  const perMinionStamina = Math.max(1, number(marker.perMinionStamina) ?? 1);
  return {
    id: marker.id,
    monsterId: marker.monsterId ?? '',
    representativeId: marker.representativeId ?? '',
    memberIds: members.map((placement) => placement.id),
    perMinionStamina,
    maxPool: Math.max(1, number(marker.maxPool) ?? perMinionStamina * members.length),
    initialMemberCount: Math.max(1, number(marker.initialMemberCount) ?? members.length),
    captainId: typeof marker.captainId === 'string' && marker.captainId ? marker.captainId : null,
    withCaptain: typeof marker.withCaptain === 'string' ? marker.withCaptain.trim() : '',
  };
}

/**
 * The squad's shared Stamina. Every member should carry the same number; if they disagree (an
 * older save where one browser damaged a single token) the lowest is the pool, so damage already
 * dealt is never given back.
 */
export function squadPool(squad, placements) {
  const members = new Set(squad.memberIds);
  const values = list(placements).filter((placement) => members.has(placement.id))
    .map((placement) => number(placement.hp?.current)).filter((value) => value !== null);
  if (!values.length) return squad.maxPool;
  return Math.max(0, Math.min(squad.maxPool, ...values));
}

// Resurrection is different from a heal. Reuse a fallen token and credit
// exactly its share of the pool. Other bodies stay dead. Never create a token,
// copy a stat block or include a character in the batch.
export function fallenOptions(placements, eligible, isHero) {
  const types = new Map(eligible.map(type => [type.id, type]));
  return list(placements).flatMap(token => {
    const id = token.monster?.id || token.monsterId;
    if (!token.id || !id || !types.has(id) || isHero(token)) return [];
    if (token.dead !== true && !((number(token.hp?.current) ?? 1) <= 0)) return [];
    return [{ id: token.id, monsterId: id, name: token.name || token.monster?.name || id,
      column: token.column, row: token.row, levelId: token.levelId || '', max: types.get(id).max }];
  });
}

export function revivalOps(placements, eligible, picks, sceneId, isHero) {
  const all = list(placements);
  const candidates = new Map(fallenOptions(all, eligible, isHero).map(o => [o.id, o]));
  const returning = new Map(), squads = new Map(), changes = new Map(), cells = new Set();
  for (const pick of picks) {
    const candidate = candidates.get(pick.id), square = pick.square || {};
    const key = [square.levelId || candidate?.levelId, square.column, square.row].join('/');
    if (!candidate || returning.has(pick.id) || cells.has(key) || candidate.monsterId !== pick.monsterId
        || ![square.column, square.row].every(n => Number.isInteger(n) && n >= 0)
        || candidate.monsterId !== picks[0].monsterId || picks.length > candidate.max) return null;
    const token = all.find(t => t.id === pick.id);
    const squad = squadForPlacement(all, token.id);
    const max = number(token.hp?.max) || number(token.monster?.stamina);
    if (!squad && !(max > 0)) return null;
    const patch = { dead: false, column: square.column, row: square.row, movementMode: 'ground', flightHeight: 0 };
    if (square.levelId) patch.levelId = square.levelId;
    returning.set(token.id, patch);
    cells.add(key);
    if (squad) squads.set(squad.id, squad);
    else changes.set(token.id, { current: String(max), max: String(max) });
  }
  for (const squad of squads.values()) {
    const members = all.filter(t => squad.memberIds.includes(t.id));
    if (members.some(isHero)) return null;
    const restored = members.filter(t => returning.has(t.id)).length;
    const alive = members.filter(t => returning.has(t.id) || (t.dead !== true && number(t.hp?.current) > 0)).length;
    const pool = squadPool(squad, all);
    const current = Math.max(pool, Math.min(squad.maxPool, alive * squad.perMinionStamina, pool + restored * squad.perMinionStamina));
    for (const token of members) {
      changes.set(token.id, { current: String(current), max: String(squad.maxPool) });
    }
  }
  return [...changes].map(([placementId, hp]) => {
    const token = all.find(t => t.id === placementId);
    const patch = { hp, ...returning.get(placementId) };
    // An exhausted pool can be the only evidence of death on older tokens.
    // Preserve that state even when the first survivor refills the shared bar.
    if (!returning.has(placementId) && (number(token.hp?.current) ?? 1) <= 0) patch.dead = true;
    if (token.overlays?.hitPoints) patch.overlays = { ...token.overlays, hitPoints: { ...token.overlays.hitPoints, value: hp } };
    return { type: 'placement.update', sceneId, placementId, patch, movementKind: 'teleport', staminaIntent: { mode: 'set' } };
  });
}

/** What a hit does to the pool, and how many minions it drops. */
export function damageSquad(squad, pool, amount) {
  const dealt = Math.max(0, Math.trunc(Number(amount) || 0));
  const next = Math.max(0, pool - dealt);
  const standingBefore = Math.ceil(pool / squad.perMinionStamina);
  const standing = Math.ceil(next / squad.perMinionStamina);
  return { previous: pool, current: next, standingBefore, standing, kills: Math.max(0, standingBefore - standing) };
}

/**
 * How many of a squad's minions are still alive, as the tokens say it: its tokens on the map (a dropped minion's
 * token is taken off by the Director, and a token that is gone is in no squad) that the Director has not marked as
 * a body (`dead`, the skull in the token's settings).
 */
export function squadMinionsAlive(squad, placements) {
  const members = new Set(Array.isArray(squad?.memberIds) ? squad.memberIds : []);
  return list(placements).filter((placement) => members.has(placement.id) && placement.dead !== true).length;
}

/**
 * What healing put in by hand (the Director's Damage/Heal tool) does to the pool.
 *
 * The book: "Because minion Stamina is tracked as a pool, minions can't be winded, can't regain Stamina, and can't
 * gain temporary Stamina during a battle" (Monsters, Using Minions). So an ability never heals a squad. The
 * Director's own hand is another matter: on December 1, 2026 Brandon tried to give a squad 15 back and "it kept
 * rejecting it". The game does not refuse the Director; it heals the pool and says what the book says.
 *
 * The pool rises to at most what the minions still alive can hold (`alive`, from squadMinionsAlive): a minion whose
 * token is gone, or is marked as a body, is not healed back. A minion the pool had dropped whose token still stands
 * on the map is up again when the pool says so, and the line says how many.
 *   previous / current   the pool before and after
 *   healed               what it rose by
 *   alive                minions still alive
 *   cap                  the most those minions can hold
 *   max                  the whole squad's pool when it was formed
 *   unused               healing that had nowhere to go
 *   back                 minions the pool had dropped that it now holds up again
 */
export function healSquad(squad, pool, amount, { alive = null } = {}) {
  const asked = Math.max(0, Math.trunc(Number(amount) || 0));
  const per = Math.max(1, number(squad?.perMinionStamina) ?? 1);
  const before = Math.max(0, Math.trunc(Number(pool) || 0));
  const onMap = Array.isArray(squad?.memberIds) ? squad.memberIds.length : 0;
  const living = Math.max(0, Math.min(onMap, alive === null || alive === undefined ? onMap : Math.trunc(Number(alive) || 0)));
  const max = Math.max(1, number(squad?.maxPool) ?? per * onMap);
  const cap = Math.min(max, living * per);
  const current = Math.max(before, Math.min(cap, before + asked));
  const upBefore = Math.min(living, Math.ceil(before / per));
  const upAfter = Math.min(living, Math.ceil(current / per));
  return { previous: before, current, healed: current - before, asked, alive: living, cap, max, unused: asked - (current - before), back: Math.max(0, upAfter - upBefore) };
}

/** One line for the Director saying what a heal by hand did to a squad's pool. `inBattle` adds what the book says. */
export function describeSquadHeal(result, { name = '', inBattle = false } = {}) {
  if (!result) return '';
  const who = `${String(name || '').trim() || 'The minion'}'s squad`;
  const minions = (count) => `${count} minion${count === 1 ? '' : 's'}`;
  if (result.alive <= 0) return `${who} has no minions left alive (pool ${result.current} of ${result.max}): nothing healed.`;
  if (result.healed <= 0) return `${who} is already at full: pool ${result.current} of ${result.max}, the most the ${minions(result.alive)} still alive can have. Nothing healed.`;
  const most = result.unused > 0 ? `, the most the ${minions(result.alive)} still alive can have (${result.unused} of the ${result.asked} not used)` : '';
  const back = result.back > 0 ? ` ${result.back === 1 ? '1 minion that had dropped is' : `${result.back} minions that had dropped are`} up again.` : '';
  const book = inBattle ? ' (By the book, minions can\'t regain Stamina in a battle.)' : '';
  return `${who} recovers ${result.healed} Stamina: pool ${result.previous} to ${result.current} of ${result.max}${most}.${back}${book}`;
}

const isMinion = (placement) => /minion/i.test(String(placement?.monster?.organization ?? placement?.monster?.role ?? ''));

/**
 * The captain a tracker group gets when it is formed: its one creature that is not a minion.
 * Heroes and tokens with no monster record never count. Null when the group has no such
 * creature, or has more than one (the GM then attaches the one they mean).
 */
export function pickCaptain(groupPlacements) {
  const candidates = list(groupPlacements).filter((placement) => placement.monster && typeof placement.monster === 'object' && !isMinion(placement));
  return candidates.length === 1 ? candidates[0].id : null;
}

/** The squad's captain while it is on the scene and still has Stamina. Null otherwise. */
export function livingCaptain(squad, placements) {
  if (!squad?.captainId) return null;
  const captain = list(placements).find((placement) => placement.id === squad.captainId);
  if (!captain) return null;
  const stamina = number(captain.hp?.current);
  return stamina !== null && stamina <= 0 ? null : captain;
}

/**
 * Reads a minion's "With Captain" line, written as the monster book writes it. What the app
 * applies by itself comes back as numbers; `text` is always the whole line; `byHand` lists the
 * parts left for the table, and `manual` is true when there are any.
 *   "+1 damage bonus to strikes" / "Strike damage +1"     -> strikeDamage: 1
 *   "Gain an edge on strikes"                             -> edge: 1
 *   "Have a double edge on strikes"                       -> edge: 2
 *   "+5 bonus to ranged distance"                         -> rangedDistance: 5
 *   "+3 bonus to melee distance"                          -> meleeDistance: 3
 *   "+2 bonus to speed" / "Speed +2"                      -> speed: 2
 *   "+2 bonus to forced movement"                         -> forcedMovement: 2
 *   "+2 bonus to Stamina", or anything else               -> byHand
 */
export function parseCaptainBonus(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  const bonus = { text, strikeDamage: 0, edge: 0, rangedDistance: 0, meleeDistance: 0, speed: 0, forcedMovement: 0, byHand: [], manual: false };
  if (!text) return bonus;
  const parts = text.split(/[;,.]|\band\b/i).map((part) => part.trim()).filter(Boolean);
  for (const part of parts) {
    const amount = number(part.match(/\+\s*(\d+)/)?.[1]);
    if (/\bedge\b/i.test(part) && /\bstrikes?\b/i.test(part)) bonus.edge = Math.max(bonus.edge, /\bdouble\b/i.test(part) ? 2 : 1);
    else if (amount && /\bstamina\b/i.test(part)) bonus.byHand.push(part);
    else if (amount && /damage/i.test(part)) bonus.strikeDamage += amount;
    else if (amount && /forced\s+movement/i.test(part)) bonus.forcedMovement += amount;
    else if (amount && /ranged\s+distance|\brange\b/i.test(part)) bonus.rangedDistance += amount;
    else if (amount && /melee\s+distance|\breach\b/i.test(part)) bonus.meleeDistance += amount;
    else if (amount && /\bspeed\b/i.test(part)) bonus.speed += amount;
    else bonus.byHand.push(part);
  }
  bonus.manual = bonus.byHand.length > 0;
  return bonus;
}

/**
 * The same line in plain words, for the Monster Creator and the GM: what the VTT will do by
 * itself, and what it will only remind the table of.
 */
export function describeCaptainBonus(value) {
  const bonus = value && typeof value === 'object' ? value : parseCaptainBonus(value);
  const applied = [];
  if (bonus.strikeDamage) applied.push(`+${bonus.strikeDamage} damage on strikes`);
  if (bonus.edge) applied.push(bonus.edge > 1 ? 'double edge on strikes' : 'edge on strikes');
  if (bonus.rangedDistance) applied.push(`+${bonus.rangedDistance} ranged distance`);
  if (bonus.meleeDistance) applied.push(`+${bonus.meleeDistance} melee distance`);
  if (bonus.speed) applied.push(`+${bonus.speed} speed`);
  if (bonus.forcedMovement) applied.push(`+${bonus.forcedMovement} forced movement`);
  return { applied, byHand: [...(bonus.byHand || [])] };
}

/**
 * The bonus a token is getting from its captain right now, or null: it must be a squad member,
 * the squad must have a captain who is still up, and its "With Captain" line must say something.
 */
export function captainBonusFor(placements, placementId) {
  const squad = squadForPlacement(placements, placementId);
  if (!squad) return null;
  const captain = livingCaptain(squad, placements);
  if (!captain) return null;
  const own = list(placements).find((placement) => placement.id === placementId);
  const text = squad.withCaptain || String(own?.monster?.with_captain ?? own?.monster?.withCaptain ?? '').trim();
  if (!text) return null;
  return { ...parseCaptainBonus(text), captainId: captain.id, captainName: captain.name || 'the captain' };
}

/**
 * The captain's bonus in the form the ability runner already understands for hero kits: a feature
 * whose modifiers add to rolled strike damage, to distance and to forced movement. Null when
 * nothing can be applied this way (speed and the edge are handled elsewhere).
 */
export function captainFeature(bonus) {
  if (!bonus) return null;
  const modifiers = [];
  if (bonus.strikeDamage) modifiers.push({ match: { keywordsAny: ['Strike'] }, apply: { damageBonus: bonus.strikeDamage }, label: `+${bonus.strikeDamage} damage` });
  if (bonus.rangedDistance) modifiers.push({ match: { keywordsAny: ['Ranged'] }, apply: { rangeBonus: bonus.rangedDistance }, label: `+${bonus.rangedDistance} ranged distance` });
  if (bonus.meleeDistance) modifiers.push({ match: { keywordsAny: ['Melee'], keywordsNone: ['Ranged'] }, apply: { rangeBonus: bonus.meleeDistance }, label: `+${bonus.meleeDistance} melee distance` });
  if (bonus.forcedMovement) modifiers.push({ match: {}, apply: { forcedMovementBonus: bonus.forcedMovement }, label: `+${bonus.forcedMovement} forced movement` });
  return modifiers.length ? { title: `With Captain (${bonus.captainName})`, automation: { modifiers } } : null;
}

// ---------- attaching and detaching a captain ----------

/** Every squad on the scene, each listed once. */
export function squadsOnScene(placements) {
  const seen = new Map();
  for (const placement of list(placements)) {
    const id = placement.squad?.id;
    if (id && !seen.has(id)) seen.set(id, squadForPlacement(placements, placement.id));
  }
  return [...seen.values()];
}

/** The squads a creature is captain of (the rules allow one; older data may hold more). */
export function squadsLedBy(placements, captainId) {
  return captainId ? squadsOnScene(placements).filter((squad) => squad.captainId === captainId) : [];
}

/** A creature that could lead a squad: made from a monster, and not a minion itself. */
export function canBeCaptain(placement) {
  return Boolean(placement && placement.monster && typeof placement.monster === 'object' && !isMinion(placement) && !placement.squad?.id);
}

/**
 * What the "captain" action would do for the current selection, or null when it does not apply.
 *   one creature that can lead + members of exactly one squad  -> attach it (replacing any captain)
 *   a squad's captain, with or without members of its squad     -> detach it
 *   only members of one squad that has a captain                -> detach that captain
 */
export function captainAction(placements, selectedIds) {
  const all = list(placements);
  const selected = [...new Set(selectedIds || [])].map((id) => all.find((placement) => placement.id === id)).filter(Boolean);
  if (!selected.length) return null;
  const members = selected.filter((placement) => placement.squad?.id);
  const others = selected.filter((placement) => !placement.squad?.id);
  const squadIds = [...new Set(members.map((placement) => placement.squad.id))];
  if (squadIds.length > 1 || others.length > 1) return null;
  const squad = squadIds.length ? squadForPlacement(all, members[0].id) : null;
  const other = others[0] || null;
  const nameOf = (id) => all.find((placement) => placement.id === id)?.name || 'the captain';

  if (other && squad) {
    if (squad.captainId === other.id) return { kind: 'detach', squadId: squad.id, captainId: other.id, captainName: nameOf(other.id) };
    if (!canBeCaptain(other)) return null;
    return { kind: 'attach', squadId: squad.id, captainId: other.id, captainName: nameOf(other.id), replaces: squad.captainId && squad.captainId !== other.id ? nameOf(squad.captainId) : '', leaves: squadsLedBy(all, other.id).map((led) => led.id).filter((id) => id !== squad.id) };
  }
  if (other) {
    const led = squadsLedBy(all, other.id);
    return led.length === 1 ? { kind: 'detach', squadId: led[0].id, captainId: other.id, captainName: nameOf(other.id) } : null;
  }
  return squad?.captainId ? { kind: 'detach', squadId: squad.id, captainId: squad.captainId, captainName: nameOf(squad.captainId) } : null;
}

/**
 * The small badge a token shows: `captain` on a squad's captain (with `down` once it has no
 * Stamina), `led` on a minion whose squad has a captain who is up. Null otherwise.
 */
export function squadBadge(placements, placementId) {
  const all = list(placements);
  const own = all.find((placement) => placement.id === placementId);
  if (!own) return null;
  if (own.squad?.id) {
    const squad = squadForPlacement(all, placementId);
    const captain = livingCaptain(squad, all);
    return captain ? { kind: 'led', captainName: captain.name || 'its captain' } : null;
  }
  const led = squadsLedBy(all, placementId);
  if (!led.length) return null;
  const stamina = number(own.hp?.current);
  return { kind: 'captain', down: stamina !== null && stamina <= 0, minions: led.reduce((count, squad) => count + squad.memberIds.length, 0) };
}
