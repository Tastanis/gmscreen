// The model is drawn with depth testing. Its HTML controls sit above the canvas.
// Use the same solid-scene samples as doors, independent of floor labels or IDs.
// A null sample (outside the picture) says nothing about cover.
export function tokenBehindCover(p, modelTop, seen) {
  if (!seen) return false;
  const w = p.width || 1, h = p.height || 1;
  const rise = Number.isFinite(modelTop) && modelTop > p.z ? modelTop - p.z : Math.max(w, h);
  let blocked = false;
  function exposed(dx, dy, fraction) {
    // Tokens do not need the door frame's generous depth tolerance.
    const visible = seen({ x: p.x + dx * w, y: p.y + dy * h, z: p.z + fraction * rise }, .06);
    if (visible === false) blocked = true;
    return visible === true;
  }

  // Most visible tokens finish on the first probe. Test the head and the
  // sides too so a railing, stair edge or small opening needn't hide a mini.
  if (exposed(0, 0, .5) || exposed(0, 0, .9) || exposed(0, 0, .15)) return false;
  for (const side of [-.32, .32]) {
    if (exposed(side, 0, .5) || exposed(0, side, .5)) return false;
  }
  return blocked;
}

// Screen Y gives the wrong order when looking down on stacked floors.
// Use viewer-space depth at each base. Three.js uses (east, up, south).
// Bases at the same point still respect the board's Bring to front order.
export function tokenCameraOrder(p, inverse, stackOrder = 0) {
  const cameraZ = inverse[2] * p.x + inverse[6] * p.z + inverse[10] * p.y + inverse[14];
  return Math.round(10000 + cameraZ * 16) * 4 + stackOrder;
}

// A new depth picture invalidates this cache. Movement supplies a new pose
// for the moving actor and reuses the other actors' immutable render records.
export function createTokenCoverTest(seen) {
  const poses = new WeakMap();
  return (pose, top) => {
    const last = poses.get(pose);
    if (last && last.top === top) return last.blocked;
    const blocked = tokenBehindCover(pose, top, seen);
    poses.set(pose, {top, blocked});
    return blocked;
  };
}
