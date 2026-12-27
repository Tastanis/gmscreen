// The soft dark where things meet the ground, underground (December 2026). A lamp's light alone leaves every wall looking as if it floats on its floor.
// Once, while a place is being got ready, it is looked at from just under its floor, straight up: that shows where something stands and how low anything hangs over.
// The answer is smoothed and kept as one small grey picture, and every stone surface of the place then darkens itself by it near the floor. While you look around it costs one lookup.
import * as T from 'three';

const LOOK = `#include <common>
  varying vec3 vAt; void main(){
  #include <begin_vertex>
  #include <project_vertex>
  vec4 w = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  w = instanceMatrix * w;
  #endif
  vAt = (modelMatrix * w).xyz; }`;
const SOFT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// root: the place; floor: how high its floor lies; box: [x0, z0, x1, z1]; still(object): false for what moves about
export function footShade(renderer, root, floor, [x0, z0, x1, z1], { size = 1024, still = () => true, strength = .8 } = {}) {
  const w = x1 - x0, d = z1 - z0, kind = { type: T.UnsignedByteType, format: T.RedFormat, depthBuffer: false, magFilter: T.LinearFilter, minFilter: T.LinearFilter };
  const seen = new T.WebGLRenderTarget(size, size, { ...kind, depthBuffer: true }), mid = new T.WebGLRenderTarget(size, size, kind), out = new T.WebGLRenderTarget(size, size, kind);
  // straight up from under the floor: the first thing met is either the inside of something standing there, or the underside of something hanging over
  const eye = new T.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0, 60); eye.position.set((x0 + x1) / 2, floor + .35, (z0 + z1) / 2); eye.up.set(0, 0, 1); eye.lookAt(eye.position.x, floor + 10, eye.position.z); eye.layers.enableAll(); eye.updateMatrixWorld();
  const look = new T.ShaderMaterial({ side: T.DoubleSide, fog: false, uniforms: { uFloor: { value: floor } }, vertexShader: LOOK, fragmentShader: 'varying vec3 vAt; uniform float uFloor; void main(){ gl_FragColor = vec4(gl_FrontFacing ? .8 * exp((uFloor - vAt.y) / 6.0) : 1.0, 0.0, 0.0, 1.0); }' });
  const hidden = [], parent = root.parent, was = root.visible, stage = new T.Scene(); root.updateWorldMatrix(true, true); stage.matrixWorldAutoUpdate = false;
  root.traverse(o => { if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.visible) return; const m = o.material; if (!o.isMesh || Array.isArray(m) || m.transparent || m.isShaderMaterial || !still(o)) { hidden.push([o, o.layers.mask]); o.layers.mask = 0; } });
  root.visible = true; stage.children = [root]; stage.overrideMaterial = look;
  const target = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate, due = renderer.shadowMap.needsUpdate, colour = renderer.getClearColor(new T.Color()), alpha = renderer.getClearAlpha();
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), flat = new T.Scene(), cam = new T.Camera(); quad.frustumCulled = false; flat.add(quad);
  // smoothed twice over, close in and further out, first along and then across; the picture is as wide as the place, so the reach is given in the place's own measure
  const soften = new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { map: { value: null }, go: { value: new T.Vector2() } }, vertexShader: SOFT,
    fragmentShader: 'varying vec2 vUv; uniform sampler2D map; uniform vec2 go; void main(){ float s = 0.0, n = 0.0; for (int i = -12; i <= 12; i++) { float f = float(i) / 12.0, k = .5 * exp(-f * f * 16.0) + .5 * exp(-f * f * 3.0); s += k * texture2D(map, vUv + go * f).r; n += k; } gl_FragColor = vec4(s / n, 0.0, 0.0, 1.0); }' });
  try {
    renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false; renderer.setClearColor(0, 1); renderer.setRenderTarget(seen); renderer.clear(); renderer.render(stage, eye);
    quad.material = soften; const REACH = 19; soften.uniforms.map.value = seen.texture; soften.uniforms.go.value.set(REACH / w, 0); renderer.setRenderTarget(mid); renderer.render(flat, cam);
    soften.uniforms.map.value = mid.texture; soften.uniforms.go.value.set(0, REACH / d); renderer.setRenderTarget(out); renderer.render(flat, cam);
  } finally {
    renderer.setRenderTarget(target); renderer.setClearColor(colour, alpha); renderer.shadowMap.autoUpdate = shadows; renderer.shadowMap.needsUpdate = due; stage.children = []; root.parent = parent; root.visible = was; for (const [o, mask] of hidden) o.layers.mask = mask;
    seen.dispose(); mid.dispose(); look.dispose(); soften.dispose(); quad.geometry.dispose();
  }
  const map = { value: out.texture }, box = { value: new T.Vector4(x0, z0, 1 / w, 1 / d) }, level = { value: floor }, k = { value: strength }, done = new Set();
  root.traverse(o => { for (const m of o.isMesh && o.material ? [].concat(o.material) : []) { if (!done.has(m)) { done.add(m); darken(m, map, box, level, k); } } });
  return out;
}

// the surface's own shader, with the shade laid over the light it gives back. What glows by itself is left alone
function darken(m, map, box, level, k) {
  if (!m.isMeshStandardMaterial || m.transparent || m.userData.footed || (m.emissive.getHex() && m.emissiveIntensity > .8)) return; m.userData.footed = true;
  const own = m.onBeforeCompile, name = m.hasOwnProperty('customProgramCacheKey') ? m.customProgramCacheKey : (text => () => text)(own.toString());
  m.onBeforeCompile = function (sh, r) { own.call(this, sh, r); Object.assign(sh.uniforms, { uFoot: map, uFootBox: box, uFootAt: level, uFootK: k });
    sh.vertexShader = 'varying vec3 vFoot;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 fw = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nfw = instanceMatrix * fw;\n#endif\nvFoot = (modelMatrix * fw).xyz; }');
    sh.fragmentShader = 'varying vec3 vFoot; uniform sampler2D uFoot; uniform vec4 uFootBox; uniform float uFootAt, uFootK;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `{ float up = vFoot.y - uFootAt; if (up < 14.0) { vec3 fn = cross(dFdx(vFoot), dFdy(vFoot)); float lies = abs(fn.y) / max(length(fn), 1e-9);
      float f = texture2D(uFoot, (vFoot.xz - uFootBox.xy) * uFootBox.zw).r, flat_ = smoothstep(.6, .8, lies), near = exp(-max(up - .3, 0.0) / mix(5.5, 1.1, flat_));
      outgoingLight *= 1.0 - uFootK * mix(smoothstep(0.0, .8, f) * .8, smoothstep(0.0, .62, f), flat_) * near; } }\n#include <opaque_fragment>`); };
  m.customProgramCacheKey = () => name.call(m) + '|foot'; m.needsUpdate = true;
}
