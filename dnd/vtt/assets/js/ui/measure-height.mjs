// The Measure tool's up-and-down leg on the 3D board (Brandon, December 1, 2026: "if while using the measuring tool,
// you press z, it creates a waypoint and toggles on the z axis until another waypoint is made with the right click.
// then it begins moving horizontally again."). Z drops a corner where the line has reached, and the hand's up and
// down is then the height over that square, a square at a time. A right click drops the next corner at that height
// and the line goes on across, level at that height. Z again before the right click puts the leg away.
// An up-and-down leg counts as any straight leg does in Draw Steel (measure-straight.mjs straightLeg, the rule
// teleport-choice.js teleportDistance prices a teleport by): whichever is more, across or up and down. Straight up 3
// is 3, and the total is the legs added up.
// The points are the ruler's own (drag-ruler.js): {column, row, surfaceElevation, ...}, the height in squares. The
// legs and words below read a point's z, as measure-straight.mjs does.
import { straightLeg } from './measure-straight.mjs';

export const MAX_HEIGHT_STEPS = 200;

/** The same square at another height is another spot (straight up, then across); otherwise a square is one spot. */
export const sameMeasuredSpot = (a, b) => a.column === b.column && a.row === b.row && (Number(a.raisedBy) || 0) === (Number(b.raisedBy) || 0);

/** How many pixels on screen one square of height is: from a spot and the point a square above it, as the view draws them. */
export function pixelsPerSquare(foot, above) {
  const span = Math.abs(Number(foot?.y) - Number(above?.y));
  return Number.isFinite(span) ? Math.max(8, span) : 24;
}

/** Whole squares up (below nought is down): the hand moved up the screen from startY to pointerY, and the wheel's notches. */
export function heightSteps({ startY, pointerY, perSquare, wheel = 0 }) {
  const hand = Number.isFinite(startY) && Number.isFinite(pointerY) && perSquare > 0 ? Math.round((startY - pointerY) / perSquare) : 0;
  return Math.max(-MAX_HEIGHT_STEPS, Math.min(MAX_HEIGHT_STEPS, hand + (Math.trunc(Number(wheel)) || 0))) || 0;
}

/**
 * Z pressed while a line is being measured. A corner is dropped where the line has reached (unless its last corner is
 * there already) and the leg starts from it. `ground(point)` is the height of a point that carries none. Null when
 * there is nothing to start from, or no room left for the corner and the one at the height.
 */
export function startHeightLeg({ points, hover, pointerY, maxPoints = Infinity, ground = () => 0 }) {
  const last = points.at(-1), reached = hover ?? last;
  if (!reached) return null;
  const dropped = !last || !sameMeasuredSpot(last, reached);
  if (points.length + (dropped ? 2 : 1) > maxPoints) return null;
  const from = dropped ? reached : last;
  const anchor = { ...from, surfaceElevation: Number.isFinite(from.surfaceElevation) ? from.surfaceElevation : Number(ground(from)) || 0 };
  return {
    points: dropped ? [...points, anchor] : [...points.slice(0, -1), anchor],
    vertical: { anchor, startY: pointerY, lastY: pointerY, wheel: 0, steps: 0, dropped },
  };
}

/**
 * The hand moved, or the wheel turned (`wheel`: notches, up is up), while the line is on the Z axis. `gesture`: the
 * view is being turned or pulled with another button, which changes no height; the hand's place is taken up again
 * from where that leaves it.
 */
export function moveHeightLeg(leg, { pointerY = leg.lastY, perSquare, wheel = 0, gesture = false } = {}) {
  const notches = leg.wheel + (Math.trunc(Number(wheel)) || 0);
  if (gesture) return { ...leg, startY: Number.isFinite(pointerY) ? pointerY + (leg.steps - leg.wheel) * perSquare : leg.startY, lastY: pointerY };
  return { ...leg, lastY: pointerY, wheel: notches, steps: heightSteps({ startY: leg.startY, pointerY, perSquare, wheel: notches }) };
}

/**
 * Where the leg has reached: the corner's own square (a token's space stays that space, so the leg stands straight),
 * the steps above or below it. It is a point in the air: no token, no floor.
 */
export function heightLegPoint(leg) {
  const { anchor, steps } = leg;
  if (!steps) return anchor;
  return {
    ...anchor,
    surfaceElevation: anchor.surfaceElevation + steps,
    raisedBy: (Number(anchor.raisedBy) || 0) + steps,
    air: true,
    tokenId: undefined, tokenName: undefined, levelId: undefined, surfaceId: undefined, rampId: undefined,
  };
}

/**
 * A right click on the Z axis: the next corner, at that height. `level` is the height the line then goes on across
 * at; null when the leg came back down to the ground, where the line follows what the pointer is over again. With
 * nothing raised there is no new corner, and the level stays as it was.
 */
export function lockHeightLeg({ points, vertical, level = null, ground = () => 0 }) {
  const end = heightLegPoint(vertical);
  if (!vertical.steps) return { points, hover: end, level };
  const onGround = Math.abs(end.surfaceElevation - (Number(ground(end)) || 0)) < 0.5;
  return { points: [...points, end], hover: end, level: onGround ? null : end.surfaceElevation };
}

/** Z again before a right click: the leg is put away, with the corner Z dropped, and the line is back where it was. */
export function cancelHeightLeg({ points, vertical }) {
  return { points: vertical.dropped ? points.slice(0, -1) : points, hover: vertical.anchor };
}

/**
 * Across again after a height was kept: the square the pointer is over, at that height. A token under the pointer is
 * measured to as it stands. Over the last corner's own square at its height it is that corner.
 */
export function atLevel(point, level, { ground = () => 0, last = null } = {}) {
  if (!point || !Number.isFinite(level) || point.tokenId) return point;
  if (last && last.column === point.column && last.row === point.row && Math.abs((Number(last.surfaceElevation) || 0) - level) < 1e-6) return last;
  return {
    ...point,
    surfaceElevation: level,
    raisedBy: level - (Number(ground(point)) || 0),
    air: true,
    levelId: undefined, surfaceId: undefined, rampId: undefined,
  };
}

const squares = (n) => `${n} ${n === 1 ? 'square' : 'squares'}`;

/** An up-and-down leg's own length: "3 up", "2 down". */
export const heightWords = (rise) => `${Math.abs(rise)} ${rise < 0 ? 'down' : 'up'}`;

/** The legs of a measurement along these points ({column, row, z}) and their total, each leg counted Draw Steel's way. */
export function measureLegs(points) {
  const legs = points.slice(1).map((point, index) => straightLeg(points[index], point));
  return { legs, total: legs.reduce((sum, leg) => sum + leg.distance, 0) };
}

/** The readout while the line is on the Z axis: the running total, then the height of the leg ("7 squares · 3 up"). */
export function heightLegWords(points, steps) {
  const { legs, total } = measureLegs(points);
  return { text: `${squares(total)} · ${heightWords(steps)}`, total, legs };
}

/** A leg's label on the board: an up-and-down leg says which way ("3 up"), any other its squares. */
export const legLabel = (leg) => (leg.across === 0 && leg.rise ? heightWords(leg.rise) : String(leg.distance));
