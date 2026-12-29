// Check the visible near face, so a closed door does not hide its own control.
export function portalVisible({a,b,base,top,viewer,ground,eye,sight}){
 if(!viewer||!sight||!Number.isFinite(ground)||!Number.isFinite(eye)||eye<base-1e-4||ground>=top-1e-4)return false;
 const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2},distance=Math.hypot(viewer.x-mid.x,viewer.y-mid.y);
 const offset=Math.min(.02,distance*.5),near=distance?{x:mid.x+(viewer.x-mid.x)/distance*offset,y:mid.y+(viewer.y-mid.y)/distance*offset}:mid;
 return sight(near,Math.min(top-.001,Math.max(base+.001,eye)));
}

// Native sight samples both sides of the wall. Keep player markers hidden while sight initializes.
export function portalAnchorVisible(isGM, sees, sightEnabled, x, y, inCamera = true) {
  if (!inCamera) return false;
  if (isGM) return true;
  if (typeof sees !== 'function') return false;
  const visible = sees(x, y);
  return visible === true || (visible == null && !sightEnabled);
}

// ---- The Director's doors and windows: only the ones the camera sees (Brandon, December 4, 2026: "ones that I can
// see without a wall between me and the thing. So if im like high on the map, i shouldnt see a door thats inside the
// building"). The 3D board takes a small picture of how far the nearest solid thing is in every direction from the
// camera (board3d/camera-cover.mjs); these are the parts of that with no drawing in them.
export const COVER_FAR = 4096;        // squares: farther than any board; a distance is stored as a share of this
export const COVER_STEPS = 16777215;  // ...spread over three bytes
export const COVER_MARGIN = .35;      // squares nearer than the spot something must be to cover it (a door's own frame is not)
const FACE_OFFSET = .4;               // squares out from the wall line, each side: clear of the wall, the leaf and its frame

/** The distance three bytes of the picture stand for, in squares. */
export function coverDistance(r, g, b, far = COVER_FAR) {
  return (r * 65536 + g * 256 + b) / COVER_STEPS * far;
}

/**
 * Whether a spot `distance` squares from the camera is seen, given the nearest solid thing at and around its pixel
 * (nine samples: the pixel and its neighbours). Seen when four or more reach the spot: a spot half behind a corner is
 * seen, one that shows only through a sliver beside a wall's edge is not (Ashgrave Manor, December 6, 2026: with "any
 * one sample" a door or two behind a wall still showed from most camera places).
 */
export function coverSeen(distance, samples, margin = COVER_MARGIN) {
  let reach = 0;
  for (const sample of samples) if (sample >= distance - margin) reach++;
  return reach >= Math.min(4, samples.length) && reach > 0;
}

/** A door button's wall, as the wall editor writes it on the button ("ax,ay,bx,by,base,top"), or null. */
export function parsePortalSpan(text) {
  const n = String(text ?? '').split(',').map(Number);
  return n.length === 6 && n.every(Number.isFinite) ? { a: { x: n[0], y: n[1] }, b: { x: n[2], y: n[3] }, base: n[4], top: n[5] } : null;
}

/**
 * The spots that stand for a doorway: just out from each face of the wall, low and high. Looked at from straight
 * above, the wall over the doorway does not hide them; under a roof, or behind another wall, all of them are hidden.
 */
export function portalFacePoints({ a, b, base, top }, offset = FACE_OFFSET) {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / length, ny = (b.x - a.x) / length;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, tall = Math.max(.2, top - base);
  const heights = [base + Math.min(.5, tall * .25), base + Math.min(1.5, tall * .75)];
  const points = [];
  for (const side of [1, -1]) for (const z of heights) points.push({ x: mid.x + nx * offset * side, y: mid.y + ny * offset * side, z });
  return points;
}

/**
 * A door or window is in view when the camera sees a patch of either face (its button's own spot when its wall is
 * not known). `seen` answers true, false, or null for a spot that is not on the picture: such a spot says nothing,
 * and a player needs a confirmed sample. The GM can still edit with no sample.
 */
export function directorSeesPortal(span, anchor, seen, allowUnknown = true) {
  let judged = false;
  // A narrow seam between closed leaves can expose the exact midpoint of
  // the next door. Sample the same face to its left and right using the
  // existing depth buffer. Two of three must agree, even with sight off.
  const dx = span ? span.b.x - span.a.x : 0, dy = span ? span.b.y - span.a.y : 0;
  const width = Math.hypot(dx,dy);
  const shift = width ? Math.min(.23,.33/width) : 0;
  for (const point of span ? portalFacePoints(span) : [anchor]) {
    let hits = 0;
    for (const sign of shift ? [0,-1,1] : [0]) {
      const answer = seen(sign ? {x:point.x+sign*dx*shift,y:point.y+sign*dy*shift,z:point.z} : point);
      if (answer === true || answer === false) judged = true;
      if (answer === true && ++hits >= (shift ? 2 : 1)) return true;
    }
  }
  return !!allowUnknown && !judged;
}

/**
 * Whether a door's own floor is drawn: `floor` is the index of the floor its wall stands on, `shown` the highest floor
 * the Height control leaves drawn (-1: all of them). A door above the cut has no wall on the picture to cover it.
 */
export function portalFloorDrawn(floor, shown) {
  return !(Number.isFinite(shown) && shown >= 0) || floor <= shown;
}
