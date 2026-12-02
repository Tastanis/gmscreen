// Bleeding, the parts that need no board: does what a creature just did cost it Stamina, how much, and how it is asked.
//
// Brandon, December 1, 2026: "bleading has specific rules. a character who is bleading, whenever they do one of the
// thigns bleeding causes damage for, it should automatically deal the damage after an ask (deal bleeding damage with
// the number already rolled) so they just say yes and it deals the damage or no."
//
// The book (Conditions, Bleeding; Dying and Death), in short:
//   - a bleeding creature that uses a main action, uses a triggered action, or makes a test or an ability roll with
//     Might or Agility loses 1d6 + its level in Stamina once that action or roll has been resolved;
//   - the loss can't be prevented, and comes once for one action (a main action with a Might roll in it: one loss);
//   - a main action used off the creature's turn (a signature ability an ally lets it use) counts as a main action;
//   - a hero at 0 Stamina or under is dying, and bleeding for as long as they are, whatever is on their token.
// A free triggered action, a maneuver and "no action" cost nothing by themselves (the book names them apart from
// triggered actions wherever it means them too); a Might or Agility roll made in one still does.
//
// What was done arrives from the ability runner as one "actionResolved" for each use of an ability, after everything
// in it has happened: { actorId, actionName, actionKind, rolledWith: [characteristics of its accepted rolls] }.

import { conditionImmunityFor } from './buff-rules.js';

function word(value) {
  return String(value ?? '').trim().toLowerCase();
}
function list(conditions) {
  if (Array.isArray(conditions)) return conditions.filter((condition) => condition && typeof condition === 'object');
  return conditions && typeof conditions === 'object' ? [conditions] : [];
}
function whole(value, fallback = 0) {
  const number = Math.trunc(Number(value));
  return Number.isFinite(number) ? number : fallback;
}

const KINDS = {
  main: 'main action', mains: 'main action', action: 'main action', 'main action': 'main action',
  triggered: 'triggered action', triggered_action: 'triggered action', 'triggered action': 'triggered action',
};
const CHARACTERISTICS = { m: 'Might', might: 'Might', a: 'Agility', agility: 'Agility' };

/**
 * What the creature did that bleeding takes Stamina for: 'main action', 'triggered action', 'Might roll',
 * 'Agility test'..., or '' when it cost nothing. One answer for one thing done, so one loss.
 *
 * `rolledWith` holds the characteristic each accepted roll was really made with. A roll that may use one of two
 * ("Might or Reason") is made with the higher, and counts only when that one is Might or Agility.
 */
export function bleedingCause({ actionKind = '', rolledWith = [], test = false } = {}) {
  const kind = KINDS[word(actionKind)];
  if (kind) return kind;
  const rolled = (Array.isArray(rolledWith) ? rolledWith : [rolledWith]).map((name) => CHARACTERISTICS[word(name)]).find(Boolean);
  return rolled ? `${rolled} ${test ? 'test' : 'roll'}` : '';
}

/**
 * Why a creature is bleeding: 'condition' (it is on the token), 'dying' (a hero at 0 Stamina or under, unless an
 * effect says they can't be made bleeding), or '' when it is not. Never both: a dying hero who also carries the
 * condition bleeds once. A Director's creature at 0 Stamina is dead, and a dead one is asked nothing.
 * `stamina` null: not known (a minion's is its squad's), so only the condition is looked at.
 */
export function bleedingReason({ conditions = null, hero = false, stamina = null, dead = false } = {}) {
  if (dead) return '';
  const known = stamina !== null && stamina !== undefined && stamina !== '' && Number.isFinite(Number(stamina));
  const atZero = known && Number(stamina) <= 0;
  if (!hero && atZero) return '';
  if (list(conditions).some((condition) => word(condition.name) === 'bleeding')) return 'condition';
  if (hero && atZero && !conditionImmunityFor(list(conditions), 'bleeding')) return 'dying';
  return '';
}

/** The loss: the d6 as it was rolled plus the creature's level (0 when the level could not be read). */
export function bleedingLoss({ die = 1, level = 0 } = {}) {
  const rolled = Math.min(6, Math.max(1, whole(die, 1)));
  const added = Math.max(0, whole(level, 0));
  return { amount: rolled + added, die: rolled, level: added };
}

function workedOut(loss) {
  return loss.level > 0 ? `1d6 + level ${loss.level}: rolled ${loss.die}` : `1d6: rolled ${loss.die}, level not known`;
}

/** The one question: "Sharon is bleeding: lose 5 Stamina (1d6 + level 3: rolled 2)?" */
export function bleedingQuestion({ name = '', loss, reason = 'condition' } = {}) {
  const who = String(name || '').trim() || 'The creature';
  return `${who} is bleeding${reason === 'dying' ? ' (dying)' : ''}: lose ${loss.amount} Stamina (${workedOut(loss)})?`;
}

/** The one chat line after a Yes. `before` and `after` are the creature's Stamina, when they are known. */
export function bleedingChatLine({ name = '', loss, cause = '', actionName = '', before = null, after = null } = {}) {
  const who = String(name || '').trim() || 'The creature';
  const what = String(actionName || '').trim();
  const why = what ? ` after ${what}${cause ? ` (${cause})` : ''}` : cause ? ` after its ${cause}` : '';
  const known = (value) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
  const stands = known(before) && known(after) ? ` Stamina ${whole(before)} -> ${whole(after)}.` : '';
  return `${who} is bleeding: loses ${loss.amount} Stamina${why} (${workedOut(loss)}).${stands}`;
}

/**
 * Everything the board needs for one thing a creature did, or null when it costs nothing: the creature is not
 * bleeding, or what it did is not one of the things bleeding takes Stamina for. `die` is the d6, already rolled.
 */
export function bleedingOffer({ done = {}, name = '', conditions = null, hero = false, stamina = null, dead = false, level = 0, die = 1 } = {}) {
  const cause = bleedingCause(done);
  if (!cause) return null;
  const reason = bleedingReason({ conditions, hero, stamina, dead });
  if (!reason) return null;
  const loss = bleedingLoss({ die, level });
  return { cause, reason, loss, question: bleedingQuestion({ name, loss, reason }) };
}

/**
 * "Only happens once per action": one use of an ability on this page (its undo group) asks a creature once, however
 * many abilities and strikes were used inside it. `first(actorId, useId)` answers true the first time and false after.
 * With no use to name (a test another creature's ability asked for, an ability used by hand) every call is its own.
 */
export function bleedingOncePerUse(keep = 24) {
  const asked = [];
  return {
    first(actorId, useId) {
      const actor = String(actorId ?? '').trim();
      const use = String(useId ?? '').trim();
      if (!actor) return false;
      if (!use) return true;
      const key = `${use}|${actor}`;
      if (asked.includes(key)) return false;
      asked.push(key);
      if (asked.length > keep) asked.splice(0, asked.length - keep);
      return true;
    },
  };
}
