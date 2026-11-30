// Hiding (Draw Steel, Chapter 9: Hide and Sneak), the parts that need no board.
//
// Brandon, November 29, 2026: hidden is from the opposing side. A hidden monster disappears from the players' screens
// with the "hide from players" toggle the token already has, and turning that toggle off ends the condition. A search
// rolls for every hidden creature within 10 squares; a creature with no player is rolled without a window, all at once.

const HIDDEN = 'hidden';

function nameOf(condition) {
  return String(condition?.name ?? '').trim().toLowerCase();
}

function conditionsOf(placement) {
  if (Array.isArray(placement?.conditions)) return placement.conditions.filter(Boolean);
  return placement?.condition && typeof placement.condition === 'object' ? [placement.condition] : [];
}

export function isHiddenCondition(condition) {
  return nameOf(condition) === HIDDEN;
}

export function hasHiddenCondition(placement) {
  return conditionsOf(placement).some(isHiddenCondition);
}

/**
 * The token's "hide from players" toggle after its conditions changed. `isHero`: a hero stays on the party's screens.
 *   gained: the hidden condition was just put on it       -> a monster's toggle goes on
 *   lost:   a hidden condition was just taken off it      -> a monster's toggle goes off, once none is left
 * Changes `placement` in place; true when the toggle changed.
 */
export function syncHideToggle(placement, { gained = false, lost = false, isHero = false } = {}) {
  if (!placement || typeof placement !== 'object' || isHero) return false;
  if (gained && hasHiddenCondition(placement) && placement.hidden !== true) {
    placement.hidden = true;
    return true;
  }
  if (lost && !hasHiddenCondition(placement) && placement.hidden === true) {
    placement.hidden = false;
    return true;
  }
  return false;
}

/** The toggle was turned off by hand: the hidden condition goes with it. Changes `placement`; true when one was there. */
export function dropHiddenCondition(placement) {
  if (!placement || typeof placement !== 'object') return false;
  const before = conditionsOf(placement);
  const kept = before.filter((condition) => !isHiddenCondition(condition));
  if (kept.length === before.length) return false;
  if (kept.length) {
    placement.conditions = kept;
    placement.condition = kept[0];
  } else {
    delete placement.conditions;
    delete placement.condition;
  }
  return true;
}

/** +2 for a skill the hero has (and whatever extra is written beside it), as the sheet's own tests count it. */
export function skillBonusFromSkills(skills, requested) {
  const plain = (value) => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const wanted = plain(requested);
  if (!wanted || !skills || typeof skills !== 'object') return 0;
  const trained = Object.entries(skills).filter(([, entry]) => (typeof entry === 'string'
    ? entry.trim() && entry !== 'Untrained'
    : entry && typeof entry === 'object' && (entry.level || 'Trained') !== 'Untrained'));
  const found = trained.find(([skill]) => plain(skill) === wanted);
  if (!found) return 0;
  const extra = found[1] && typeof found[1] === 'object' ? String(found[1].bonus ?? '').match(/[+-]?\d+/) : null;
  return 2 + (extra ? Number.parseInt(extra[0], 10) || 0 : 0);
}

/**
 * A test rolled without a window (a monster's side of a search). 2d10 plus the bonus; an edge is +2 and a bane -2,
 * and since an opposed roll has no tiers a double edge is +4 and a double bane -4 (Chapter 9, Opposed Power Rolls).
 */
export function autoTestRoll({ bonus = 0, edge = 0, bane = 0, random = Math.random } = {}) {
  const die = () => 1 + Math.floor(random() * 10);
  const dice = [die(), die()];
  const net = Math.max(-2, Math.min(2, (Number(edge) || 0) - (Number(bane) || 0)));
  const total = dice[0] + dice[1] + (Number(bonus) || 0) + net * 2;
  const natural = dice[0] + dice[1];
  const tier = natural >= 19 || total >= 17 ? 'tier3' : total >= 12 ? 'tier2' : 'tier1';
  return { dice, total, tier, bonus: (Number(bonus) || 0) + net * 2, edge: Math.max(0, net), bane: Math.max(0, -net) };
}
