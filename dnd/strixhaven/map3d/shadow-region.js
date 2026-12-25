import { Matrix4, Vector3, Vector4, Frustum, PCFShadowMap, Sphere } from 'three';

// This map has one fixed orthographic sun, and its shadows are cast once and kept. A creature that moves is the exception. The still shadows round it are kept aside, without the creature, and each
// frame that patch is laid back and the creature alone is cast into it: one draw, where everything standing nearby used to be cast again (some hundred draws and half a million triangles a frame).
// The depths, their precision and where they lie never change, so the shadows are the very same.
const MARGIN = 96, MOST = 1500;

export function movingShadow(renderer, light) {
  const shadow = light.shadow, camera = shadow.camera, sm = renderer.shadowMap, gl = renderer.getContext(), cast = sm.render, clear = renderer.clear, frustumOf = shadow.getFrustum;
  const asked = new Set(), movers = new Map(), center = new Vector3(), bounds = new Sphere(), clip = new Matrix4(), region = new Frustum(), saved = new Vector4(), stats = { whole: 0, patches: 0, quick: 0 };
  let plan = null, together = '';

  const request = mesh => { asked.add(mesh); };
  // where in the map a creature's shadow lies, by a sphere that holds its spread wings and claws
  function footprint(m) {
    const atlas = shadow.map, w = atlas.width, h = atlas.height; m.mesh.updateWorldMatrix(true, false); bounds.copy(m.mesh.boundingSphere).applyMatrix4(m.mesh.matrixWorld); center.copy(bounds.center).applyMatrix4(shadow.matrix);
    const rx = 4 + bounds.radius * w / (camera.right - camera.left), ry = 4 + bounds.radius * h / (camera.top - camera.bottom), hold = (v, top) => Math.max(0, Math.min(top, v));
    return [hold(Math.floor(center.x * w - rx), w), hold(Math.floor(center.y * h - ry), h), hold(Math.ceil(center.x * w + rx), w), hold(Math.ceil(center.y * h + ry), h)];
  }
  const able = () => shadow.map?.depthOnly && light.castShadow && camera.isOrthographicCamera && sm.type === PCFShadowMap;

  // before the frame is drawn: who has moved, and where
  function prepare() {
    plan = null; if (!asked.size) return; const list = [...asked]; asked.clear(); const whole = sm.needsUpdate; sm.needsUpdate = true;
    if (!able() || list.some(m => !m.boundingSphere)) return; const who = list.map(m => m.id).sort().join(); if (who !== together) { together = who; for (const m of movers.values()) m.good = false; }
    const all = list.map(mesh => { let m = movers.get(mesh); if (!m) movers.set(mesh, m = { mesh, was: null, now: null, good: false, x: 0, y: 0, w: 0, h: 0, fbo: null, store: null, sw: 0, sh: 0 }); m.now = footprint(m); return m; });
    let fits = !whole; for (const m of all) { if (!m.was) { fits = false; continue; } const a = m.was, b = m.now; m.area = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; if (m.area[2] - m.area[0] > MOST || m.area[3] - m.area[1] > MOST) fits = false; }
    for (const m of all) m.was = m.now; if (fits) plan = all.filter(m => m.area[2] > m.area[0] && m.area[3] > m.area[1]);
  }
  const restore = () => { plan = null; };

  const atlasBuffer = () => renderer.properties.get(shadow.map).__webglFramebuffer;
  function copy(from, to, a, b, c, d, dx, dy) {
    const bound = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), cut = gl.isEnabled(gl.SCISSOR_TEST); if (cut) gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
    gl.blitFramebuffer(a, b, c, d, a + dx, b + dy, c + dx, d + dy, gl.DEPTH_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, bound); if (cut) gl.enable(gl.SCISSOR_TEST);
  }
  function store(m, w, h) {
    if (m.fbo && m.sw >= w && m.sh >= h) return; const bound = gl.getParameter(gl.FRAMEBUFFER_BINDING), r = gl.getParameter(gl.RENDERBUFFER_BINDING); if (m.store) gl.deleteRenderbuffer(m.store); m.fbo = m.fbo || gl.createFramebuffer(); m.store = gl.createRenderbuffer(); m.sw = w; m.sh = h;
    gl.bindRenderbuffer(gl.RENDERBUFFER, m.store); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.bindFramebuffer(gl.FRAMEBUFFER, m.fbo); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, m.store); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, bound);
  }
  const casters = mesh => { const out = []; mesh.traverse(o => { if (o.castShadow) out.push(o); }); return out; };
  const within = (m, a) => m.good && a[0] >= m.x && a[1] >= m.y && a[2] <= m.x + m.w && a[3] <= m.y + m.h;
  const seen = o => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };

  sm.render = function (lights, scene, view) {
    if (!sm.needsUpdate || !lights.length) return cast.call(sm, lights, scene, view); const list = plan; plan = null;
    if (!list || !able()) { stats.whole++; for (const m of movers.values()) m.good = false; return cast.call(sm, lights, scene, view); }
    const atlas = shadow.map, W = atlas.width, H = atlas.height, test = atlas.scissorTest; saved.copy(atlas.scissor);
    try {
      // the still shadows round a creature, cast without it, and kept until it leaves them
      for (const m of list) if (!within(m, m.area)) {
        const a = m.area, x = Math.max(0, a[0] - MARGIN), y = Math.max(0, a[1] - MARGIN), w = Math.min(W, a[2] + MARGIN) - x, h = Math.min(H, a[3] + MARGIN) - y, hidden = list.flatMap(q => casters(q.mesh)); for (const o of hidden) o.castShadow = false;
        clip.set(2 * W / w, 0, 0, -1 - 2 * x / w, 0, 2 * H / h, 0, -1 - 2 * y / h, 0, 0, 2, -1, 0, 0, 0, 1).multiply(shadow.matrix); region.setFromProjectionMatrix(clip); shadow.getFrustum = () => region; atlas.scissor.set(x, y, w, h); atlas.scissorTest = true;
        try { sm.needsUpdate = true; cast.call(sm, lights, scene, view); } finally { for (const o of hidden) o.castShadow = true; shadow.getFrustum = frustumOf; }
        store(m, w, h); copy(atlasBuffer(), m.fbo, x, y, x + w, y + h, -x, -y); m.x = x; m.y = y; m.w = w; m.h = h; m.good = true; stats.patches++;
      }
      for (const m of list) { const a = m.area; copy(m.fbo, atlasBuffer(), a[0] - m.x, a[1] - m.y, a[2] - m.x, a[3] - m.y, m.x, m.y); }
      renderer.clear = () => {}; atlas.scissorTest = true; for (const m of list) if (seen(m.mesh)) { const a = m.area; atlas.scissor.set(a[0], a[1], a[2] - a[0], a[3] - a[1]); sm.needsUpdate = true; cast.call(sm, lights, m.mesh, view); } stats.quick++;
    } finally { renderer.clear = clear; atlas.scissor.copy(saved); atlas.scissorTest = test; sm.needsUpdate = false; }
  };
  return { request, prepare, restore, stats, movers };
}
