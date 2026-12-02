// What a forced move was, kept on the creature that was moved (placement.lastForcedMove), so that something after it
// can add to THAT move rather than start a new one.
//
// Brandon, November 25, 2026, of Explosive Assistance (an ally's push gains squares equal to the elementalist's
// Reason): a hero pushes 3, the creature's Stability 2 takes 2 of it, the creature moves 1. The bonus then arrives as
// a move of its own: either Stability takes 2 again (too little), or it ignores Stability (too much when Stability was
// more than the first push). "So there needs to be some sort of memory." And of how the squares add up: "they all add
// together (push plus push plus push) - stability". Stability is always used; leaving it out is done by hand.
//
// So a move is one total. Everything that adds to it is added to the total, Stability is taken off the total once,
// and what the creature has already moved is taken off what is left.
//
// Who picks the squares that are added: whoever used the ability that added them, on the page they used it from. It
// was the one who made the move, and on December 1, 2026 that went wrong at the table (Brandon: "explosive assistance
// was used by zepha but the popup came up for pipa. and when zepha tried to use it himself a second time it didnt
// offer the move"): the question landed on a player who had not asked for anything. The move's own direction and
// the creature's Stability are the record's, whoever picks.

function whole(value, fallback = 0) {
  const number = Math.trunc(Number(value));
  return Number.isFinite(number) ? number : fallback;
}

function spot(token) {
  return { column: whole(token?.column), row: whole(token?.row), levelId: String(token?.levelId || 'level-0') };
}

let recordCounter = 0;

/**
 * The record written when an ability force moves a creature.
 *   verb             push | pull | slide (and the vertical forms)
 *   requested        squares the ability asked for (its own bonuses included)
 *   sizeBonus        the +1 a larger creature's melee weapon ability adds
 *   stability        the creature's Stability when it was moved
 *   ignoreStability  true, or a number of points left out, as the ability said
 *   from             where the creature stood before the move
 *   by / byName      the token that moved it, and its name as it was
 *   byUser           the user whose page made the move
 *   ability          the ability's name
 *   round / turn     when (the fight's round and whose turn), so a record from an earlier turn is not added to
 */
export function newForcedMoveRecord({ verb = 'push', requested = 0, sizeBonus = 0, stability = 0, ignoreStability = false, from = null, by = '', byName = '', byUser = '', ability = '', round = 0, turn = '', now = Date.now() } = {}) {
  recordCounter += 1;
  return {
    id: `fm_${now.toString(36)}_${recordCounter}_${Math.random().toString(36).slice(2, 7)}`,
    verb: String(verb || 'push'),
    requested: Math.max(0, whole(requested)),
    sizeBonus: Math.max(0, whole(sizeBonus)),
    stability: Math.max(0, whole(stability)),
    ignoreStability: ignoreStability === true ? true : Math.max(0, whole(ignoreStability)) || false,
    bonuses: [],
    from: spot(from),
    by: String(by || ''),
    byName: String(byName || ''),
    byUser: String(byUser || ''),
    ability: String(ability || ''),
    round: whole(round),
    turn: String(turn || ''),
    at: whole(now),
  };
}

export function isForcedMoveRecord(record) {
  return Boolean(record && typeof record === 'object' && typeof record.id === 'string' && record.id && record.from && typeof record.from === 'object');
}

// How long a record made with no fight running can still be added to.
export const FORCED_MOVE_RECORD_IDLE_MS = 120000;

/**
 * Whether a record can still be added to. In a fight: the same round and the same creature's turn. With no fight
 * running: for two minutes. Returns { fresh, reason }.
 */
export function forcedMoveRecordFresh(record, { round = 0, turn = '', combatActive = false, now = Date.now() } = {}) {
  if (!isForcedMoveRecord(record)) return { fresh: false, reason: 'none' };
  if (combatActive || whole(record.round) > 0) {
    if (!combatActive) return { fresh: false, reason: 'fight-over' };
    if (whole(record.round) !== whole(round) || String(record.turn || '') !== String(turn || '')) return { fresh: false, reason: 'earlier-turn' };
    return { fresh: true, reason: '' };
  }
  if (whole(now) - whole(record.at) > FORCED_MOVE_RECORD_IDLE_MS) return { fresh: false, reason: 'too-long-ago' };
  return { fresh: true, reason: '' };
}

/** Squares the creature stands from where the move began (straight or diagonal, one each). Null on another floor. */
export function squaresMovedSince(record, placement) {
  if (!isForcedMoveRecord(record) || !placement) return null;
  const now = spot(placement);
  if (now.levelId !== record.from.levelId) return null;
  return Math.max(Math.abs(now.column - record.from.column), Math.abs(now.row - record.from.row));
}

/** Everything the move adds up to before Stability: the ability's squares, the size bonus and every later bonus. */
export function forcedMoveTotal(record) {
  if (!isForcedMoveRecord(record)) return 0;
  const added = (Array.isArray(record.bonuses) ? record.bonuses : []).reduce((sum, bonus) => sum + Math.max(0, whole(bonus?.amount)), 0);
  return Math.max(0, whole(record.requested)) + Math.max(0, whole(record.sizeBonus)) + added;
}

/** Squares the creature really moves for a total: Stability comes off once, less whatever the ability left out. */
export function forcedMoveAllowed(record, total = forcedMoveTotal(record)) {
  if (!isForcedMoveRecord(record)) return 0;
  const stability = Math.max(0, whole(record.stability));
  const ignored = record.ignoreStability === true ? stability : Math.min(stability, Math.max(0, whole(record.ignoreStability)));
  return Math.max(0, Math.max(0, whole(total)) - (stability - ignored));
}

/**
 * A bonus added to a move that has been made. Returns the record as it now stands and what it means:
 *   record     the record with the bonus written in
 *   total      squares before Stability
 *   allowed    squares after Stability (taken off once, for the whole move)
 *   moved      squares already moved (null when it cannot be told: the creature is on another floor)
 *   remaining  squares still to place
 *   stabilityUsed  points of Stability that count against the total
 */
export function amendForcedMoveRecord(record, { amount = 0, by = '', byName = '', ability = '' } = {}, placement = null) {
  if (!isForcedMoveRecord(record)) return null;
  const bonus = Math.max(0, whole(amount));
  const next = {
    ...record,
    bonuses: [...(Array.isArray(record.bonuses) ? record.bonuses : []), ...(bonus ? [{ amount: bonus, by: String(by || ''), byName: String(byName || ''), ability: String(ability || '') }] : [])],
  };
  const total = forcedMoveTotal(next);
  const allowed = forcedMoveAllowed(next, total);
  const moved = squaresMovedSince(next, placement);
  const stability = Math.max(0, whole(next.stability));
  const ignored = next.ignoreStability === true ? stability : Math.min(stability, Math.max(0, whole(next.ignoreStability)));
  return {
    record: next,
    total,
    allowed,
    moved,
    remaining: Math.max(0, allowed - Math.max(0, moved ?? 0)),
    stabilityUsed: Math.min(total, stability - ignored),
  };
}

/**
 * What a creature's ability has added to this move and has not placed yet: the sums as they stand (as
 * amendForcedMoveRecord gives them, with `added`, the squares that ability put in), or null when it added nothing
 * to this move or nothing is left to place. `by` is the token that used the ability; `ability` its name (any of
 * that token's, when left out). Used when the ability is clicked again: the same squares are offered again, and
 * nothing is added a second time.
 */
export function unplacedForcedMoveAddition(record, placement, { by = '', ability = '' } = {}) {
  if (!isForcedMoveRecord(record) || !by) return null;
  const wanted = String(ability || '').trim().toLowerCase();
  const mine = (Array.isArray(record.bonuses) ? record.bonuses : []).filter((bonus) => bonus && String(bonus.by || '') === String(by)
    && (!wanted || String(bonus.ability || '').trim().toLowerCase() === wanted));
  if (!mine.length) return null;
  const sums = amendForcedMoveRecord(record, { amount: 0 }, placement);
  if (!sums || sums.remaining <= 0) return null;
  return { ...sums, added: mine.reduce((sum, bonus) => sum + Math.max(0, whole(bonus.amount)), 0) };
}

/** One line saying how a move with something added to it adds up ("Push 3 + 6 = 9, Stability 2: moves 7; 1 moved, 6 to place."). */
export function describeAmendedForcedMove(result) {
  if (!result?.record) return '';
  const record = result.record;
  const verb = String(record.verb || 'push').replace(/^vertical/i, '').toLowerCase();
  const word = verb.charAt(0).toUpperCase() + verb.slice(1);
  const parts = [whole(record.requested) + whole(record.sizeBonus), ...(record.bonuses || []).map((bonus) => whole(bonus.amount))];
  const sum = parts.length > 1 ? `${parts.join(' + ')} = ${result.total}` : String(result.total);
  const stability = result.stabilityUsed > 0 ? `, Stability ${result.stabilityUsed}` : '';
  const moved = Math.max(0, result.moved ?? 0);
  const plural = (count) => (count === 1 ? '' : 's');
  const tail = result.remaining > 0
    ? `${moved} moved, ${result.remaining} square${plural(result.remaining)} to place`
    : `${moved} moved, nothing more to place`;
  return `${word} ${sum}${stability}: moves ${result.allowed}; ${tail}.`;
}
