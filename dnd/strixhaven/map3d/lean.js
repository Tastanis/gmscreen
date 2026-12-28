// Keeps the map light without changing the picture (December 2026).
//
//  onlyBelow()    underground, the campus above is not walked through
//  settle()       things that have not moved are not worked out again every frame
//  oneBuffer()    one smoothed screen buffer instead of two, and the glow added while the picture is finished
//  lightShadow()  the shadow map's depth in half the room
//  shapes()       the page lets go of its copy of a shape once the graphics card has it, and reads it back if anything asks
//  pictures()     pictures are packed four to one on the graphics card once they have arrived (see bc7.js)
import { BufferAttribute, Frustum, InterleavedBuffer, Matrix4, MeshBasicMaterial, MeshDepthMaterial, Object3D, PerspectiveCamera, RGBADepthPacking, Scene, Triangle, WebGLRenderTarget, DepthTexture, UnsignedShortType, NearestFilter, ShaderChunk } from 'three';

// ---- transforms. The engine composes every object's matrix and multiplies it through on every frame, whether or not it moved. This does the same work only where a position,
// turn or size differs from the last time, or the parent did. An object that looks after its own matrix (matrixAutoUpdate off) is always worked out, as before
export function settle() {
  const P = Object3D.prototype; if (P.updateMatrixWorld.settled) return;
  P.updateMatrixWorld = function (force) {
    if (this.matrixAutoUpdate) {
      const p = this.position, q = this.quaternion, s = this.scale; let k = this.__at;
      if (!k) { k = this.__at = new Float64Array(10); k[0] = NaN; }
      if (k[0] !== p.x || k[1] !== p.y || k[2] !== p.z || k[3] !== q._x || k[4] !== q._y || k[5] !== q._z || k[6] !== q._w || k[7] !== s.x || k[8] !== s.y || k[9] !== s.z || this.__under !== this.parent) {
        this.updateMatrix();
        k[0] = p.x; k[1] = p.y; k[2] = p.z; k[3] = q._x; k[4] = q._y; k[5] = q._z; k[6] = q._w; k[7] = s.x; k[8] = s.y; k[9] = s.z; this.__under = this.parent;
      }
    } else force = true;
    if (this.matrixWorldNeedsUpdate || force) {
      if (this.parent === null) this.matrixWorld.copy(this.matrix); else this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
      this.matrixWorldNeedsUpdate = false; force = true;
    }
    const c = this.children; for (let i = 0, l = c.length; i < l; i++) { const o = c[i]; if (o.matrixWorldAutoUpdate === true || force === true) o.updateMatrixWorld(force); }
  };
  P.updateMatrixWorld.settled = true;
  // worked out on its own (updateWorldMatrix), an object's children still have to hear of it on the next frame
  const alone = P.updateWorldMatrix; P.updateWorldMatrix = function (up, down) { alone.call(this, up, down); if (this.__at) this.__at[0] = NaN; };
}

// ---- below ground nothing of the campus is drawn, yet the engine would still walk through all of it, twice a frame. While `away` is set it is handed only what stands below:
// the objects with something on the two underground layers (3 and 4). The list is made again when something is added, and every two seconds
export function onlyBelow({ renderer, scene }) {
  const it = { away: false }, DEEP = 24, deep = o => (o.layers.mask & DEEP) !== 0 || o.children.some(deep); let list = [], count = -1, at = 0;
  for (const what of ['render', 'compile']) { const whole = renderer[what]; if (!whole) continue;
    renderer[what] = function (root, ...more) { if ((root !== scene && more[1] !== scene) || !it.away) return whole.call(this, root, ...more);
      const all = scene.children, now = performance.now(); if (count !== all.length || now - at > 2000) { list = all.filter(deep); count = all.length; at = now; }
      scene.children = list; try { return whole.call(this, root, ...more); } finally { scene.children = all; } }; }
  return it;
}

// ---- the finished picture. The composer keeps two buffers and swaps them; both were smoothed four times over (about 100 MB each at 1920 x 1080), though only one is ever drawn into.
// The glow was blended back into the smoothed buffer, which then had to be resolved a second time; it is the same sum added in the last step, to the resolved picture
export function oneBuffer({ renderer, composer, bloom, out, fxaa }) {
  const spare = composer.renderTarget1, main = composer.renderTarget2;
  spare.samples = 0; spare.depthBuffer = false; spare.dispose();
  Object.defineProperty(out, 'needsSwap', { get: () => fxaa.enabled, set() {} });
  const m = out.material, S = 'gl_FragColor = texture2D( tDiffuse, vUv );', glow = out.uniforms.tGlow = { value: null }, on = out.uniforms.uGlow = { value: 0 }; m.uniforms = out.uniforms;
  if (!m.fragmentShader.includes(S)) { console.warn('glow left in its own step'); return main; }
  m.fragmentShader = m.fragmentShader.replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse; uniform sampler2D tGlow; uniform float uGlow;').replace(S, S + ' { vec4 g = texture2D( tGlow, vUv ); gl_FragColor.rgb += uGlow * g.rgb * g.a; }');
  m.needsUpdate = true;
  const whole = bloom.render, quad = bloom.fsQuad, blend = bloom.blendMaterial;
  bloom.render = function (...a) { const draw = quad.render; quad.render = r => { if (quad.material !== blend) draw.call(quad, r); }; try { whole.apply(this, a); } finally { delete quad.render; } glow.value = this.renderTargetsHorizontal[0].texture; };
  const last = out.render; out.render = function (...a) { on.value = bloom.enabled && glow.value ? 1 : 0; last.apply(this, a); };
  // the depth of the smoothed buffer is never read once the frame is drawn, so it is not copied out of it
  const go = composer.render; composer.render = function (...a) { renderer.properties.get(main).__ignoreDepthValues = true; go.apply(this, a); };
  return main;
}

// ---- light that cannot reach. Every point of every surface worked out the full gleam and glow of the sun and of each of the map's lamps, also of lamps too far off to reach it and of lights on its
// far side, and then multiplied the lot by nothing. Now those sums (and, facing away from the sun, the seventeen looks into its shadows) are left out where the answer is nothing
export function thrifty() {
  const was = ShaderChunk.lights_fragment_begin, call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const now = was.replace(/get(Point|Spot|Directional)LightInfo\([^;]*directLight \);/g, t => t + '\n#if ! defined( USE_CLEARCOAT ) && ! defined( TOON )\n directLight.visible = directLight.visible && dot( geometryNormal, directLight.direction ) > 0.0;\n#endif\n').split(call).join('if ( directLight.visible ) { ' + call + ' }');
  if (now.split('if ( directLight.visible ) {').length !== 4 || now.split('geometryNormal, directLight.direction ) > 0.0').length !== 4) { console.warn('lean lighting not applied'); return; }
  ShaderChunk.lights_fragment_begin = now;
}

// ---- the screen's own beat. The map aimed at sixty pictures a second by turning away any that came too soon, which on a 75 Hz screen was every second one (37 a second, however quick the map was).
// This finds how often the screen really asks, and says how many of its turns go to one picture: every turn up to about 110 Hz, every second one above that, and so on
export function beats() {
  const seen = new Float64Array(32).fill(1000 / 60), out = { one: 1000 / 60, gap: 1000 / 60 }; let at = 0, last = 0;
  return now => { const d = now - last; last = now; if (d > 2 && d < 60) { seen[at++ & 31] = d; if (!(at & 15)) { out.one = Math.min(1000 / 58, Math.max(2, Float64Array.from(seen).sort()[14])); out.gap = out.one * Math.max(1, Math.floor((1000 / out.one + 10) / 60)); } } return out; };
}

// ---- the sun's shadows. The engine kept every depth twice: packed into the map's colours (64 MB), and beside them the depth that decides which surface is nearest the sun. The second is the
// very same number, so the surfaces read that one and the colours are given back. Sixteen bits hold it to a fifth of a unit, twenty times finer than the bias the shadows are drawn with
export function lightShadow(sun, renderer) {
  const { width: w, height: h } = sun.shadow.mapSize, t = sun.shadow.map = new WebGLRenderTarget(w, h, { minFilter: NearestFilter, magFilter: NearestFilter });
  t.texture.name = sun.name + '.shadowMap'; t.depthTexture = new DepthTexture(w, h, UnsignedShortType); sun.shadow.camera.updateProjectionMatrix();
  const packed = 'unpackRGBAToDepth( texture2D( depths, uv ) )', chunk = ShaderChunk.shadowmap_pars_fragment; if (chunk.split(packed).length !== 2) { console.warn('lean shadows not applied'); return; }
  const gl = renderer.getContext(), was = renderer.getRenderTarget(); renderer.setRenderTarget(t); const colour = renderer.properties.get(t.texture), depth = renderer.properties.get(t.depthTexture);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0); gl.drawBuffers([gl.NONE]);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE || !depth.__webglTexture) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colour.__webglTexture, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); renderer.setRenderTarget(was); return; }
  t.depthOnly = true;  gl.deleteTexture(colour.__webglTexture); colour.__webglTexture = depth.__webglTexture; renderer.setRenderTarget(was); ShaderChunk.shadowmap_pars_fragment = chunk.replace(packed, 'texture2D( depths, uv ).r');
}

// ---- the ground's little helpers were made beside its working lists (34 MB of colour, material and shading), and by staying alive kept those alive too. These do the same and hold nothing
const noRay = () => {}; function sent() { this.array = null; }
export function unhook(ground) { for (const m of ground.children) { m.raycast = noRay; const g = m.geometry; for (const a of [g.index, ...Object.values(g.attributes)]) if (a.array && Object.hasOwn(a, 'onUploadCallback')) a.onUploadCallback = sent; } }

// ---- shapes. Every array of points, normals, colours and so on is handed to the graphics card and then never looked at again by most of the map, yet the page kept its own copy of all of them.
// `array` becomes a door: opened, it reads the shape back from the card. Anything that changes, is small, or has been asked for twice is simply kept
const SMALL = 4096, QUIET = 6000;
export function shapes({ renderer, keep = () => false }) {
  const gl = renderer.getContext(), seen = new Map(), byBuffer = new Map(), stats = { let: 0, bytes: 0, back: 0 };
  let target = 0; for (const n of ['bufferData', 'bufferSubData']) { const f = gl[n].bind(gl); gl[n] = (t, ...a) => { target = t; f(t, ...a); }; }
  const gone = gl.deleteBuffer.bind(gl); gl.deleteBuffer = b => { const a = byBuffer.get(b); if (a) { byBuffer.delete(b); const s = seen.get(a); if (s?.out) restore(a, s); seen.delete(a); } gone(b); };
  const note = function () { const buffer = gl.getParameter(target === gl.ELEMENT_ARRAY_BUFFER ? gl.ELEMENT_ARRAY_BUFFER_BINDING : gl.ARRAY_BUFFER_BINDING), s = seen.get(this);
    if (s) { s.at = performance.now(); s.sent++; s.version = this.version; return; }
    if (!this.array || this.array.byteLength < SMALL) return;
    seen.set(this, { buffer, at: performance.now(), sent: 1, asked: 0, version: this.version, out: false }); byBuffer.set(buffer, this); };
  BufferAttribute.prototype.onUploadCallback = note; InterleavedBuffer.prototype.onUploadCallback = note;
  function restore(a, s) {
    const v = new s.Kind(s.length); gl.bindBuffer(gl.COPY_READ_BUFFER, s.buffer); gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, v); gl.bindBuffer(gl.COPY_READ_BUFFER, null);
    Object.defineProperty(a, 'array', { value: v, writable: true, configurable: true, enumerable: true });
    s.out = false; s.asked++; s.at = performance.now(); stats.back++; stats.let--; stats.bytes -= v.byteLength; return v;
  }
  function release(a, s) {
    s.Kind = a.array.constructor; s.length = a.array.length; s.out = true; stats.let++; stats.bytes += a.array.byteLength;
    Object.defineProperty(a, 'array', { configurable: true, enumerable: true, get() { return restore(a, s); }, set(v) { Object.defineProperty(a, 'array', { value: v, writable: true, configurable: true, enumerable: true }); s.out = false; stats.let--; } });
  }
  // what a ray hit on a shape is worked out from its points alone; its surface colouring and texture place are only read from shapes that still have them
  const read = Triangle.getInterpolatedAttribute; Triangle.getInterpolatedAttribute = function (attr, a, b, c, bary, to) { const s = seen.get(attr.isInterleavedBufferAttribute ? attr.data : attr); return s?.out ? to.setScalar(0) : read.call(Triangle, attr, a, b, c, bary, to); };
  // a few at a time, so letting go never costs a frame; and once there is nothing left to let go, it hardly looks
  let next = 0;
  function sweep(now = performance.now(), most = 40) {
    if (now < next) return 0; const due = [];
    for (const [a, s] of seen) if (!s.out && !s.held && s.sent < 2 && s.asked < 2 && now - s.at >= QUIET && a.version === s.version) { due.push([a, s]); if (due.length >= most) break; }
    if (!due.length) { next = now + 2000; return 0; } const held = keep(); for (const [a, s] of due) if (held.has(a)) s.held = true; else release(a, s); return due.length;
  }
  return { sweep, stats, seen };
}

// ---- waiting for shaders. The engine's own wait asks every surface whether its shader is ready, and stops for good, without an answer, if one of them has been thrown away in the meantime (a simple model
// that has just been replaced). Whoever was waiting then waited for ever: a place below never opened. Here a surface that is gone is simply no longer waited for
export function patientCompile(renderer) {
  if (!renderer.compileAsync) return;
  renderer.compileAsync = (root, camera, target = null) => { const left = renderer.compile(root, camera, target); return new Promise(done => { (function look() { for (const m of left) { const p = renderer.properties.get(m).currentProgram; if (!p || p.isReady()) left.delete(m); } if (left.size) setTimeout(look, 10); else done(root); })(); }); };
}

// ---- a detailed model that takes the place of a simple one. Its first drawing used to stop the map while the card worked out how to draw it. It now gets ready beside the running map, unseen, while the
// simple one stays in view, and the two change places once nothing is left to wait for. `ready(root, simple)` starts that and says when it is done; with nothing in its place yet, it is shown at once
export function gently({ renderer, scene, camera, into, standIn }) {
  const list = new Map(), stats = { eased: 0, slowest: 0 }, up = t => !t || !t.isTexture || t.packed || t.isRenderTargetTexture || !(t.version > 0) || renderer.properties.get(t).__version === t.version;   // nothing left to send
  function ready(root, simple) {
    const was = list.get(root); if (was) return was.done || !simple; const e = { done: !simple, programs: [], pictures: [], shapes: [], at: performance.now() }; list.set(root, e); if (e.done) return true;
    const parts = [], pics = new Set(); root.traverse(o => { if (!o.material || Array.isArray(o.material)) return; const m = standIn ? standIn(o, o.geometry, o.material) : o.material; for (const q of m.twoSides || [m]) { parts.push(Object.create(o, { material: { value: q } })); e.programs.push(q); for (const k in o.material) { if (!up(o.material[k])) pics.add(o.material[k]); } } });
    e.pictures = [...pics]; const at = renderer.getRenderTarget(), end = () => { e.warm = true; }; renderer.setRenderTarget(into());
    try { renderer.compileAsync({ traverse(f) { parts.forEach(f); }, traverseVisible() {} }, camera, scene).then(end, end); } catch { end(); } finally { renderer.setRenderTarget(at); }
    setTimeout(() => { if (!e.done) finish(e); }, 8000); return false;   // whatever happens, the detailed model is never kept waiting for good
  }
  // something quite new (a creature that has just been fetched, a spell's first showing) is likewise made ready first and appears a moment later. Never something already in the picture, and never the
  // detailed half of a pair: those go through ready() above. What must be there at once can say so (userData.now)
  const shown = new WeakSet(), coming = new Map(); let batch = [], asked = [], busy = 0;
  function soon(o, m, sc) {
    if (shown.has(o)) return true; const late = coming.get(m); if (late !== undefined && performance.now() - late < 4000) return false;
    if (late !== undefined || sc !== scene || o.userData.now || (m.twoSides || [m]).every(p => renderer.properties.get(p).currentProgram)) { shown.add(o); return true; }
    coming.set(m, performance.now()); batch.push([o, m]); return false;
  }
  function arrive(t) {
    const most = covered ? 24 : 3; while (asked.length && performance.now() - t < most) { const [m, list] = asked[0], p = list.pop(); if (p) { p.getUniforms(); p.getAttributes(); } if (!list.length) { asked.shift(); coming.delete(m); stats.eased++; } }
    // one group at a time, its pictures before its shaders: while the card is busy with a shader, whoever sends it a picture has to wait
    if (busy > (covered ? 3 : 0) || !batch.length) return; for (const [, m] of batch) for (const k in m) if (!up(m[k])) { renderer.initTexture(m[k]); if (performance.now() - t > most + 2) return; }
    const now = batch.splice(0, covered ? 40 : 6), at = renderer.getRenderTarget(), of = m => m.twoSides || [m]; busy++;
    const end = () => { busy--; for (const [, m] of now) asked.push([m, of(m).map(q => renderer.properties.get(q).currentProgram).filter(Boolean)]); }; renderer.setRenderTarget(into());
    try { renderer.compileAsync({ traverse(f) { for (const [o, m] of now) for (const q of of(m)) f(Object.create(o, { material: { value: q } })); }, traverseVisible() {} }, camera, scene).then(end, end); } catch { end(); } finally { renderer.setRenderTarget(at); }
  }
  // while the campus is being built the card stands idle, and afterwards the page used to stand idle until the card had been through every picture painted meanwhile. So a place's pictures go as soon as it
  // is built. One whose settings are changed after that goes again
  const early = new Map(), sorted = new WeakSet(), looks = t => [t.source.uuid, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.anisotropy, t.colorSpace, t.flipY, t.generateMipmaps, t.premultiplyAlpha, t.format, t.type].join();
  function ahead(root, ...more) { const go = t => { if (up(t) || !t.source.data || t.source.data.complete === false) return; renderer.initTexture(t); early.set(t, looks(t)); };
    root.traverse(o => { for (const m of o.material ? [].concat(o.material) : []) { if (sorted.has(m)) continue; sorted.add(m); for (const k in m) if (m[k]?.isTexture) go(m[k]); for (const k in m.uniforms) if (m.uniforms[k]?.value?.isTexture) go(m.uniforms[k].value); } }); more.forEach(go); }
  // and the shapes the first picture is going to draw, while the page waits for the shaders. It hands back the shaders that picture needs: the map may be shown once those are ready
  function shapesOf(root) { const need = new Set(), seen = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)), sent = new Set();
    root.traverseVisible(o => { let q = o; if (o.__join) { q = o.__join.J.mesh; if (sent.has(q)) return; } if (!q.geometry || !(o.isMesh || o.isPoints || o.isLine) || sent.has(q) || o.frustumCulled && !seen.intersectsObject(o)) return; sent.add(q); renderer.initShape(q);
      for (const m of [].concat(q.material)) { const w = standIn && q === o && !Array.isArray(q.material) ? standIn(q, q.geometry, m) : m; for (const t of w.twoSides || [w]) { const p = renderer.properties.get(t).currentProgram; if (p) need.add(p); } } }); renderer.getContext().flush(); return need; }
  /** Asks finished shaders what they want to be told, a few in a frame, so that nobody waits for it at their first showing. */
  function learn(programs) { asked.push([null, [...programs]]); }
  // everything the first picture is going to show, sent while the card has nothing else to do
  function send(root) { for (const [t, was] of early) if (looks(t) !== was) t.needsUpdate = true; early.clear(); root.traverseVisible(o => { for (const m of o.material ? [].concat(o.material) : []) { for (const k in m) if (!up(m[k])) renderer.initTexture(m[k]); const u = renderer.properties.get(m).uniforms; for (const k in u) if (!up(u[k]?.value)) renderer.initTexture(u[k].value); } }); }
  // a whole place (a cavern below, the world behind a door) got ready before anyone sees it, so that it is all there at the first sight of it. Its pictures go to the card first, then its shaders, then its
  // shapes, a few thousandths of a second of each frame, or most of the frame while the screen is dark (`hurry`). `look` runs what it is given with the camera, the fog and the lamps as they will be in there (or hands it another scene to stand in)
  const places = new Map(), plain = new Scene(), dot = new WebGLRenderTarget(1, 1), eye = new PerspectiveCamera(); plain.matrixWorldAutoUpdate = false; plain.overrideMaterial = new MeshBasicMaterial(); eye.layers.enableAll();
  let hurry = false, calm = false, first = [], covered = false;   // calm: nobody has a hand on the map, so a place may take more of a frame. first: whose turn it is before all others. covered: the opening picture hides the map, so whatever arrives may take most of a frame
  function whole(root, look = f => f(), key = root) {   // key: the same place got ready a second time, for another light
    let e = places.get(key); if (e) return e.done;
    e = { look, done: false, at: performance.now(), pictures: new Set(), ask: [], programs: [], shapes: [], all: [], out: 0 }; places.set(key, e); const met = new Set();
    root.traverse(o => { if (!o.material || !(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return; e.all.push(o); if (o.geometry && !met.has(o.geometry)) { met.add(o.geometry); e.shapes.push(o); }
      for (const m of [].concat(o.material)) { for (const k in m) if (!up(m[k])) e.pictures.add(m[k]); for (const k in m.uniforms) if (!up(m.uniforms[k]?.value)) e.pictures.add(m.uniforms[k].value);
        const s = standIn && !Array.isArray(o.material) ? standIn(o, o.geometry, m) : m; if (met.has(s)) continue; met.add(s); for (const q of s.twoSides || [s]) e.ask.push([o, q]); } });
    return false;
  }
  const weight = g => { let n = g.index ? g.index.count * 4 : 0; for (const k in g.attributes) n += g.attributes[k].count * g.attributes[k].itemSize * 4; return n; };   // never the arrays themselves: once let go, asking for one reads it back from the card
  function open(e, t) {
    const most = hurry ? 26 : calm ? 9 : 4, over = () => performance.now() - t > most, was = renderer.getRenderTarget();
    for (const p of e.pictures) { e.pictures.delete(p); if (!up(p)) renderer.initTexture(p); if (over()) return; }
    while (e.ask.length) { if (e.out > (hurry ? 1e9 : calm ? 2 : 0)) return;   // while the map is being looked at, two at a time: the card draws nothing else while it is busy with a heap of them
      const some = e.ask.splice(0, hurry || calm ? 3 : 2); e.out++; const end = () => { e.out--; for (const [, q] of some) e.programs.push(q); }; renderer.setRenderTarget(into());
      e.look((within = scene) => { try { renderer.compileAsync({ traverse(f) { for (const [o, q] of some) f(Object.create(o, { material: { value: q } })); }, traverseVisible() {} }, camera, within).then(end, end); } catch { end(); } }); renderer.setRenderTarget(was); if (over()) return; }
    // each shape is drawn once, onto a single dot nobody sees, which is what sends it
    if (e.shapes.length) { const some = []; let n = 0; while (e.shapes.length && n < (hurry ? 24e6 : calm ? 6e6 : 2.5e6)) { const o = e.shapes.pop(); n += weight(o.geometry); if (!o.isSprite && !o.isSkinnedMesh) some.push(Object.create(o, { frustumCulled: { value: false }, visible: { value: true }, children: { value: [] }, material: { value: plain.overrideMaterial }, onBeforeRender: { value() {} }, onAfterRender: { value() {} } })); }
      if (some.length) { const shadows = renderer.shadowMap.autoUpdate, due = renderer.shadowMap.needsUpdate; renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false; plain.children = some; renderer.setRenderTarget(dot); try { renderer.render(plain, eye); } catch { /* it is sent when it is first seen */ } finally { renderer.setRenderTarget(was); plain.children = []; renderer.shadowMap.autoUpdate = shadows; renderer.shadowMap.needsUpdate = due; } }
      if (over()) return; }
    if (e.shapes.length || e.out) return;
    while (e.programs.length) { const g = renderer.properties.get(e.programs.pop()), p = g.currentProgram; if (p) { p.getUniforms(); p.getAttributes(); } for (const k in g.uniforms) { const v = g.uniforms[k]?.value; if (!up(v)) e.pictures.add(v); } if (over()) return; }
    if (e.pictures.size) return; e.done = true; for (const o of e.all) shown.add(o); e.all = []; stats.places = (stats.places || 0) + 1; stats.longest = Math.max(stats.longest || 0, Math.round(performance.now() - e.at));
  }
  function finish(e) { e.done = true; e.programs = e.pictures = []; stats.eased++; stats.slowest = Math.max(stats.slowest, Math.round(performance.now() - e.at)); }
  // a few thousandths of a second of each frame: pictures (those cut from one image together), then the shaders' settings
  function step() {
    const t = performance.now(), most = covered ? 24 : 3; arrive(t); for (const e of new Set([...first.map(k => places.get(k)), ...places.values()])) if (e && !e.done) { open(e, t); if (performance.now() - t > most + 1) return; break; } for (const e of list.values()) { if (e.done) continue; if (e.pictures.length) { e.pictures.sort((a, b) => a.source === b.source ? 0 : a.source.uuid < b.source.uuid ? -1 : 1); let last = null; while (e.pictures.length) { const p = e.pictures[e.pictures.length - 1]; if (p.source !== last && last && performance.now() - t > most + 1) return; e.pictures.pop(); if (up(p)) continue; renderer.initTexture(p); last = p.source; } } if (!e.warm) continue;
      while (e.programs.length && performance.now() - t < most) { const g = renderer.properties.get(e.programs.pop()), p = g.currentProgram; if (p) { p.getUniforms(); p.getAttributes(); } for (const k in g.uniforms) { const v = g.uniforms[k]?.value; if (!up(v)) e.pictures.push(v); } }
      if (e.pictures.length) { if (!covered) return; for (const p of e.pictures.splice(0)) if (!up(p)) renderer.initTexture(p); } if (!e.programs.length) finish(e); if (performance.now() - t > most) return; }
  }
  return { ready, whole, soon, send, ahead, shapesOf, learn, step, set hurry(v) { hurry = v; }, set calm(v) { calm = v; }, set first(keys) { first = keys; }, get making() { for (const e of places.values()) if (!e.done) return true; return false; }, set covered(v) { covered = v; }, forget: root => { list.delete(root); places.delete(root); }, stats, get waiting() { let n = coming.size; for (const e of list.values()) if (!e.done) n++; return n; } };
}

// ---- the shadow pass draws everything with plain depth surfaces the engine makes for itself, one kind for each way a thing can be built. They were only made up while the first picture was being drawn,
// one after the other; this names each kind once, so they can be prepared with all the others. (It hands the engine a scene without fog, as the shadow pass does, or it would prepare the wrong ones.)
export function shadowKinds(scene) {
  const kinds = new Map(), side = [1, 0, 2], blank = Object.create(scene, { fog: { value: null }, environment: { value: null } });
  scene.traverse(o => { if (!o.castShadow || !(o.isMesh || o.isPoints || o.isLine) || !o.material || Array.isArray(o.material)) return; const m = o.material, own = o.customDepthMaterial, cut = m.alphaTest > 0 && (m.map || m.alphaMap), g = o.geometry, s = m.shadowSide ?? side[m.side];
    const k = [own ? own.uuid : '', !!o.isInstancedMesh, !!o.instanceColor, !!o.isSkinnedMesh, s, cut ? m.uuid : '', Object.keys(g.morphAttributes).join(), g.attributes.color?.itemSize === 4, !!g.attributes.tangent].join(); if (kinds.has(k)) return;
    let d = own; if (!d) { d = new MeshDepthMaterial({ depthPacking: RGBADepthPacking }); if (cut) { d.map = m.map; d.alphaMap = m.alphaMap; d.alphaTest = m.alphaTest; } d.side = s; } kinds.set(k, Object.create(o, { material: { value: d } })); });
  return { scene: blank, root: { traverse(f) { kinds.forEach(f); }, traverseVisible() {} }, size: kinds.size };
}
// and the last touches (the glow, and the step that puts the finished picture on the screen), which are drawn on a bare sheet with no lights round them
export function lastTouches({ renderer, bloom, out }) {
  { const quad = out.fsQuad, was = renderer.getRenderTarget(), draw = quad.render, shows = out.renderToScreen; quad.render = () => {}; out.renderToScreen = true; try { out.render(renderer, null, { texture: null }, 0, false); } finally { quad.render = draw; out.renderToScreen = shows; renderer.setRenderTarget(was); } }   // it settles its colour handling on its first turn
  const sheet = bloom.fsQuad._mesh, on = list => ({ traverse(f) { for (const m of list) f(Object.create(sheet, { material: { value: m } })); }, traverseVisible() {} });
  return { bare: new Scene(), buffer: on([bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial].filter(Boolean)), screen: on([out.material]) };
}
