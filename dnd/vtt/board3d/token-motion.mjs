// How a token is shown moving (Brandon, December 3, 2026). A walk, a shift or a slide: "instead of teleporting them
// instantly to the end location, it would basically shift them or like slide them across the map, following the
// movement pattern ... for close ones, it should take about a second. For far away ones, it should never take longer
// than 2 seconds." A push or a pull: "almost like setting up a slingshot, move it the opposite direction that it's
// about to go, like a tiny bit ... and then it will fling forward ... if it hits a wall, it should hit the wall, shake
// the token, and then set it down in front of the wall." A teleport: "shake the token for a moment, and then have the
// token disappear and reappear".
//
// Nothing here is worked out each frame but one point on a line of a few corners: "it needs to not slow things down
// ... or be like the massive calculation. It just follows the path." Points are {x, y, z}: squares across, squares
// down, height. The board says where a token stands (integration.mjs); this says where it is drawn meanwhile.

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const smooth = (t) => t * t * (3 - 2 * t);
const flat = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

/** Seconds a walk of this many squares is shown for: about a second close by, never more than two. */
export function walkSeconds(squares) {
  return clamp(0.9 + 0.085 * (Math.max(0, squares) - 1), 0.9, 2);
}

/** The point `along` (0 to 1) of the way through these corners, by distance. */
export function pointOnLine(points, along) {
  if (!points.length) return null;
  if (points.length === 1) return { ...points[0] };
  const lengths = [];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) { const leg = flat(points[i - 1], points[i]) + Math.abs((points[i].z || 0) - (points[i - 1].z || 0)) * 0.5; lengths.push(leg); total += leg; }
  if (total <= 1e-6) return { ...points[points.length - 1] };
  let left = clamp(along, 0, 1) * total;
  for (let i = 0; i < lengths.length; i += 1) {
    if (left <= lengths[i] || i === lengths.length - 1) {
      const t = lengths[i] > 1e-6 ? clamp(left / lengths[i], 0, 1) : 1, a = points[i], b = points[i + 1];
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: (a.z || 0) + ((b.z || 0) - (a.z || 0)) * t };
    }
    left -= lengths[i];
  }
  return { ...points[points.length - 1] };
}

/** How long the line through these corners is, in squares. */
export function lineLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += flat(points[i - 1], points[i]);
  return total;
}

// A forced move draws back for half a second, about half a square, before it goes (Brandon, December 7, 2026: "it
// should do like a .5 second pullback wind up for about half a square and then move it forward").
// A forced move waits no longer than this (milliseconds) for the page to be drawing smoothly before it goes.
const HOLD_LIMIT = 1500;
const WIND_UP = 0.5, PULL_BACK = 0.5, SHAKE = 0.45, QUIVER = 0.38, GONE = 0.3, POP = 0.22;
/** The kinds shown as a forced move: drawn back, then flung. A slide is one too (it "looks exactly the same as walk"). */
export const FLUNG = new Set(['push', 'pull', 'slide']);

/**
 * One token's move, to be sampled: { kind, seconds, at(t) -> { x, y, z, shake, gone, event } }.
 * kind: 'walk' | 'shift' (along the corners), 'push' | 'pull' | 'slide' (wind up, fling, and a shake if it hit),
 * 'teleport' (shake, gone, back). `points` runs from where it stands to where it ends; `hit` is a forced move stopped
 * by a wall or a creature; `broke` is the walls it broke on the way (their ids), heard as it passes through them.
 * `event` names the moments a sound or an effect belongs to.
 */
export function planMotion({ kind = 'walk', points = [], hit = false, broke = [] } = {}) {
  const from = points[0], to = points[points.length - 1];
  if (!from || !to) return null;
  if (kind === 'teleport') {
    const seconds = QUIVER + GONE + POP;
    return { kind, hit: false, seconds, from, to, marks: [[QUIVER, 'vanish'], [QUIVER + GONE, 'appear']],
      at(t) {
        if (t < QUIVER) return { ...from, shake: 0.35 + 0.65 * (t / QUIVER) };
        if (t < QUIVER + GONE) return { ...to, gone: true };
        return { ...to, grow: clamp((t - QUIVER - GONE) / POP, 0, 1) };
      } };
  }
  if (FLUNG.has(kind)) {
    const distance = flat(from, to), dx = distance > 1e-6 ? (to.x - from.x) / distance : 0, dy = distance > 1e-6 ? (to.y - from.y) / distance : 0;
    const back = distance > 1e-6 ? Math.min(PULL_BACK, 0.35 + distance * 0.15) : 0;
    const fling = clamp(0.16 + 0.035 * distance, 0.18, 0.5);
    const broken = Array.isArray(broke) ? broke.filter((id) => typeof id === 'string') : [];
    const plan = { kind, hit: Boolean(hit), broke: broken, from, to, fling, marks: [[WIND_UP, 'fling'], ...(broken.length ? [[WIND_UP + fling * 0.5, 'break']] : []), [WIND_UP + fling, 'land']], seconds: WIND_UP + fling + SHAKE,
      at(t) {
        if (t < WIND_UP) { const k = smooth(t / WIND_UP) * back; return { x: from.x - dx * k, y: from.y - dy * k, z: from.z || 0 }; }
        if (t < WIND_UP + fling) {
          const k = ((t - WIND_UP) / fling) ** 2, reach = distance + (plan.hit ? 0.18 : 0.06);
          return { x: from.x - dx * back + dx * (back + reach) * k, y: from.y - dy * back + dy * (back + reach) * k, z: (from.z || 0) + ((to.z || 0) - (from.z || 0)) * k };
        }
        // Stopped by something: it shakes where it struck, and is set down on its square. Otherwise it only settles.
        const k = clamp((t - WIND_UP - fling) / SHAKE, 0, 1), over = (plan.hit ? 0.18 : 0.06) * (1 - smooth(Math.min(1, k * 2.2)));
        return { x: to.x + dx * over, y: to.y + dy * over, z: to.z || 0, shake: plan.hit ? (1 - k) : 0 };
      } };
    return plan;
  }
  const length = lineLength(points), seconds = walkSeconds(length);
  return { kind, hit: false, seconds, from, to, length, marks: [[0, 'step']],
    at(t) { return pointOnLine(points, smooth(clamp(t / seconds, 0, 1))); } };
}

/**
 * Follows the tokens on a board and says where each is drawn while it moves.
 *   see(records, moveOf, now): the tokens as the board has them ({ id, x, y, z }); `moveOf(id)` gives what is known
 *     of a token's newest move ({ key, kind, path: [{x, y}], hit, broke }) or null; a `kind` of null is a token put
 *     somewhere without moving there (an undo), which is not shown moving. Returns the moves begun, for sounds.
 *   begin(id, { kind, points, hit }, now): a move this page is making itself, shown before the board has it.
 *   at(id, now): where to draw it ({ x, y, z, shake, gone, grow }) or null when it is not moving.
 * `heightAt(id, x, y)` gives the ground under a token at a point (null when unknown); `sampled` corners get a height
 * each, once, when the move begins.
 */
export function createTokenMotion({ heightAt = () => null } = {}) {
  const seen = new Map();      // id -> { x, y, z, key }
  const moving = new Map();    // id -> { plan, began, fired }
  const lately = new Map();    // id -> { x, y, until, plan }: a move this page already showed to that square
  let first = true;

  function corners(id, from, to, path, kind) {
    const points = [{ ...from }];
    if (kind !== 'teleport' && !FLUNG.has(kind)) {
      for (const corner of Array.isArray(path) ? path.slice(0, 256) : []) {
        if (!Number.isFinite(corner?.x) || !Number.isFinite(corner?.y)) continue;
        const last = points[points.length - 1];
        if (flat(last, corner) < 0.05 || flat(corner, to) < 0.05) continue;
        points.push({ x: corner.x, y: corner.y, z: null });
      }
    }
    points.push({ ...to });
    // A long straight leg over a rise would cut through it: a corner is put in every two squares or so, each at the
    // height of the ground under it (never below the straight line between the ends, so a flier does not dip).
    if (kind !== 'teleport') {
      const fine = [points[0]];
      for (let i = 1; i < points.length; i += 1) {
        const a = fine[fine.length - 1], b = points[i], steps = Math.min(8, Math.floor(flat(a, b) / 2));
        for (let s = 1; s <= steps; s += 1) fine.push({ x: a.x + (b.x - a.x) * s / (steps + 1), y: a.y + (b.y - a.y) * s / (steps + 1), z: null });
        fine.push(b);
      }
      const total = lineLength(fine) || 1;
      let run = 0;
      for (let i = 1; i < fine.length - 1; i += 1) {
        run += flat(fine[i - 1], fine[i]);
        const straight = (from.z || 0) + ((to.z || 0) - (from.z || 0)) * (run / total);
        let ground = null;
        try { ground = heightAt(id, fine[i].x, fine[i].y); } catch (error) { ground = null; }
        fine[i].z = Number.isFinite(ground) ? Math.max(ground, Math.min(from.z || 0, to.z || 0)) : straight;
        if (FLUNG.has(kind)) fine[i].z = straight;
      }
      return fine;
    }
    return points;
  }

  function begin(id, { kind = 'walk', points = null, from = null, to = null, path = [], hit = false, broke = [] } = {}, now = 0) {
    const shown = at(id, now);
    const start = shown && !shown.gone ? { x: shown.x, y: shown.y, z: shown.z } : from;
    if (!start || !(to || points)) return null;
    const line = points || corners(id, start, to, path, kind);
    const vertical = (kind === 'walk' || kind === 'shift') && points && Math.abs(line[0].z - line.at(-1).z) > 0.02;
    if (!vertical && flat(line[0], line[line.length - 1]) < 0.02 && !(points && lineLength(points) > 0.02)) return null;
    const plan = planMotion({ kind, points: line, hit, broke });
    if (!plan) return null;
    // A push, pull or slide stands where it was until the page has caught its breath (`settle`), so the pull back,
    // the fling and their sound all run together (Brandon, December 8, 2026: "hold the movement till the
    // calculations are done then do the pull and slide thing. so that everything lines up").
    moving.set(id, { plan, began: now, fired: 0, waiting: Boolean(plan.fling), asked: now });
    lately.set(id, { x: plan.to.x, y: plan.to.y, until: now + plan.seconds * 1000 + 6000, plan });
    return plan;
  }

  // This motion belongs to one submitted leg in this browser. Never write
  // its position into the authoritative records, fog, triggers or history.
  function startWalk(id, { kind, points, body = null, doorDistance }, now) {
    if (!['walk', 'shift'].includes(kind) || !Array.isArray(points) || points.length < 2 ||
        points.some(p => ![p?.x, p?.y, p?.z].every(Number.isFinite))) return null;
    const start = seen.get(id);
    if (!start || !samePlace(start, points[0])) return null;
    const plan = begin(id, { kind, points, from: points[0] }, now);
    if (!plan) return null;
    const move = moving.get(id);
    // The pending motion is tied to this submission, never the time-based
    // suppression used by an unrelated shove or teleport.
    lately.delete(id);
    move.pending = true;
    move.body = body;
    if (Number.isFinite(doorDistance)) {
      // Find the point on the same eased path just before the first door.
      // This uses the collision query's distance, not a second wall scan.
      let total = plan.length;
      for (let i=1;i<points.length;i++) total += Math.abs(points[i].z-points[i-1].z)*0.5;
      let lo=0,hi=1;
      for (let i=0;i<16;i++){
        const mid=(lo+hi)*.5;
        if (smooth(mid)*total < doorDistance) lo=mid; else hi=mid;
      }
      move.gateMs = lo*plan.seconds*1000;
    }
    const finish = accepted => {
      if (moving.get(id) !== move || !move.pending) return;
      if (!accepted) moving.delete(id);
      else move.accepted = true;
    };
    finish.opened = when => {
      if (moving.get(id) !== move || move.gateMs == null) return;
      move.began = Math.max(move.began, when - move.gateMs);
      move.gateMs = null;
      move.atDoor = false;
    };
    return finish;
  }

  function samePlace(a, b) {
    return flat(a, b) < 0.02 && Math.abs((a.z || 0) - (b.z || 0)) < 0.001;
  }

  function at(id, now) {
    const move = moving.get(id);
    if (!move) return null;
    if (move.waiting) {
      if (now - move.asked <= HOLD_LIMIT) return move.plan.at(0);
      move.waiting = false; move.began = now; // nobody let it go: it goes anyway
    }
    const elapsed = now - move.began;
    if (move.gateMs != null && elapsed >= move.gateMs) {
      move.atDoor = true;
      return move.plan.at(move.gateMs / 1000);
    }
    const t = elapsed / 1000;
    if (t >= move.plan.seconds) {
      // A slow reply must never expose one frame back at the starting cell.
      // Stop walking in place while waiting at the end of the leg.
      if (move.pending) { move.arrived = true; return move.plan.to; }
      moving.delete(id); return null;
    }
    return move.plan.at(Math.max(0, t));
  }

  /**
   * Lets the waiting moves go. `calm` is whether the page is drawing smoothly again (its last frame was a quick one);
   * a move waits for that, and no longer than HOLD_LIMIT. Its clock starts here, so nothing of it is missed.
   */
  function settle(now, calm = true) {
    let let_go = 0;
    for (const move of moving.values()) {
      if (!move.waiting || !(calm || now - move.asked > HOLD_LIMIT)) continue;
      move.waiting = false; move.began = now; let_go += 1;
    }
    return let_go;
  }

  /** The moments (sounds, effects) reached since last asked: [{ id, event, plan, point }]. */
  function moments(now) {
    const out = [];
    for (const [id, move] of moving) {
      if (move.waiting) continue;
      const t = (now - move.began) / 1000;
      // A fling's wind-up begins: the stretch is heard from its first instant (not a mark, which are for the fling on).
      if (!move.drawn && move.fired === 0 && move.plan.fling && t >= 0) { move.drawn = true; out.push({ id, event: 'draw', plan: move.plan, point: move.plan.from }); }
      while (move.fired < move.plan.marks.length && t >= move.plan.marks[move.fired][0]) {
        const [when, event] = move.plan.marks[move.fired];
        out.push({ id, event, plan: move.plan, point: move.plan.at(Math.min(when + 0.001, move.plan.seconds - 0.001)) });
        move.fired += 1;
      }
    }
    return out;
  }

  // A push this page already showed turns out to have struck something (the server's word came after): it shakes
  // from now, or, with the fling still to land, when it lands.
  function struck(id, late, now, begun) {
    if (late.plan.hit || !FLUNG.has(late.plan.kind)) return;
    late.plan.hit = true;
    const move = moving.get(id);
    if (!move) {
      const plan = planMotion({ kind: late.plan.kind, points: [late.plan.from, late.plan.to], hit: true });
      moving.set(id, { plan, began: now - (plan.seconds - SHAKE) * 1000, fired: plan.marks.length, drawn: true });
      begun.push({ id, plan, late: true });
    } else if (move.fired >= move.plan.marks.length) begun.push({ id, plan: move.plan, late: true });
  }

  function see(records, moveOf = () => null, now = 0) {
    const begun = [];
    const here = new Set();
    for (const record of records) {
      here.add(record.id);
      const known = moveOf(record.id) || null, before = seen.get(record.id);
      seen.set(record.id, { x: record.x, y: record.y, z: record.z, key: known?.key ?? null });
      if (!before || first) continue;
      const local = moving.get(record.id);
      if (local?.pending) {
        // Unrelated UI refreshes can still report the origin while PHP works.
        // A real correction, another move, or an undo supersedes this picture.
        if (samePlace(local.plan.to, record)) {
          local.pending = false;
          if (local.arrived) moving.delete(record.id);
          continue;
        }
        if (samePlace(before, record) && before.key === (known?.key ?? null) && !local.accepted) continue;
        moving.delete(record.id);
        if (local.accepted || samePlace(before, record)) continue;
      }
      // A change of height alone (the ground raised under it, a lift, a fall straight down) is drawn at once, as before.
      const moved = flat(before, record) > 0.02 ||
        (known?.climbed && known.key !== before.key && Math.abs(before.z-record.z) > 0.02);
      const late = lately.get(record.id);
      const shownAlready = late && late.until > now && flat(late, record) < 0.02;
      if (!moved) {
        // The answer to a push this page already showed: it struck something after all.
        if (known?.hit && known.key !== before.key && shownAlready) struck(record.id, late, now, begun);
        continue;
      }
      if (shownAlready) { if (known?.hit) struck(record.id, late, now, begun); continue; }
      // Only a move the board has a fresh receipt for is shown moving. Anything else (an undo, going back in the
      // History, a correction) is set down where it now stands, at once and without a sound. Brandon, December 3,
      // 2026: "It should just pop everything to where it is. It doesn't need to like slide all the tokens or show
      // that they were force moved or anything."
      const fresh = known && known.kind && known.key !== before.key;
      if (!fresh) { moving.delete(record.id); lately.delete(record.id); continue; }
      const plan = begin(record.id, { kind: known.kind, from: before, to: { x: record.x, y: record.y, z: record.z }, points: known.line?.(before,record), path: known.path, hit: known.hit, broke: known.broke }, now);
      if (plan) begun.push({ id: record.id, plan });
    }
    for (const id of [...seen.keys()]) if (!here.has(id)) { seen.delete(id); moving.delete(id); lately.delete(id); }
    first = false;
    return begun;
  }

  /** Whether it is going somewhere on its own feet just now (a walk or a shift, not a push, a slide or a teleport). */
  const walking = (id) => { const m = moving.get(id), kind = m?.plan.kind; return !m?.atDoor && !m?.arrived && !!kind && kind !== 'teleport' && !FLUNG.has(kind); };
  return { see, begin, startWalk, at, walking, body: id => moving.get(id)?.body, moments, settle, stop(id) { moving.delete(id); lately.delete(id); }, get busy() { return moving.size > 0; }, forget() { seen.clear(); moving.clear(); lately.clear(); first = true; } };
}
