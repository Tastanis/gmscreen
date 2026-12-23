// The Biblioplex and Strixhaven Stadium: dressed stone, scale-tiled roofs, gilding, leaded glass. The models (models/halls/biblioplex-2*.glb, stadium-2*.glb) carry shape, colour and,
// in the colour's fourth channel, how much of their own lamplight falls on every point; this file gives them their pictures and wakes that light at night.
import * as T from 'three';
import { night, lights } from './campus-craft.js';
import { lit, picture } from './grove.js?v=grove-1';
const WARM = [1.0, .66, .34];

// leaded panes: lit rooms behind them, with the dark lines of shelves across. uv is the distance across the light from its middle, and the height
function pane(time) { const m = new T.MeshStandardMaterial({ name: 'pane', vertexColors: true, roughness: .22, metalness: 0 });
  m.onBeforeCompile = s => { s.uniforms.uNight = night; s.uniforms.uTime = time; s.vertexShader = 'varying vec2 vPane; varying vec3 vAt;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPane = uv; vAt = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = 'uniform float uNight, uTime; varying vec2 vPane; varying vec3 vAt;\n' + s.fragmentShader.replace('#include <color_fragment>', `
      vec3 tint = vColor.rgb; float px = max(fwidth(vPane.x), fwidth(vPane.y)), nearBy = 1.0 - smoothstep(0.12, 0.5, px);
      vec2 q = vec2(vPane.x + vPane.y * 0.62, vPane.x - vPane.y * 0.62) * 0.62, f = abs(fract(q) - 0.5); float lead = smoothstep(0.045 + px * 0.6, 0.0, 0.5 - max(f.x, f.y)) * nearBy;
      float h = fract(sin(dot(floor(q), vec2(41.3, 73.1))) * 3248.7), shelf = smoothstep(0.30, 0.22, abs(fract(vPane.y / 6.5) - 0.5)) * 0.35 * nearBy; float room = fract(sin(dot(floor(vAt.xz / 9.0), vec2(12.7, 31.1))) * 917.3);
      vec3 glow = tint * mix(0.75, 1.25, h) * (0.72 + 0.28 * shelf / 0.35) * (1.0 - 0.9 * lead); diffuseColor.rgb = glow * 0.35;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow * mix(0.30, 1.15, uNight) * (0.86 + 0.14 * sin(uTime * 0.35 + room * 40.0)) * mix(0.8, 1.15, room);'); };
  m.customProgramCacheKey = () => 'stone-pane'; return m; }

// a flag's cloth ripples outward from its pole; uv.x is how far out a point is
function wave(m) { const before = m.onBeforeCompile; m.onBeforeCompile = s => { before(s); s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed += normalize(objectNormal) * uv.x * 2.6 / length(modelMatrix[0].xyz) * (sin(uTime * 3.1 - uv.x * 7.0) + 0.35 * sin(uTime * 5.3 - uv.x * 13.0 + uv.y * 2.0));`); if (!s.vertexShader.includes('uniform float uTime')) s.vertexShader = 'uniform float uTime;\n' + s.vertexShader; }; m.customProgramCacheKey = () => 'stone-flag'; }

export function dressStone(model, { time, first = true, anim = null, day = .28, far = 2400, warm = 0xffc070, cool = 0x8fe8ff, glowSize = 1 }) {
  const root = new T.Group(); let X = {}; model.traverse(o => { if (o.userData.grove) X = JSON.parse(o.userData.grove); });
  model.traverse(o => { if (!o.isMesh) return; const n = o.material.name, C = { name: n, vertexColors: true }; let m;
    if (n === 'pane') m = pane(time);
    else if (n === 'lamp') m = new T.MeshBasicMaterial({ name: n, color: new T.Color(warm).multiplyScalar(2.4) });
    else if (n === 'gold' || n === 'pole_all' || n.startsWith('orbit')) { m = lit(new T.MeshStandardMaterial({ ...C, roughness: .30, metalness: .55 }), WARM, time, { own: .10, day: .10, dark: 1.5 }); m.userData.metal = .55; }
    else if (n === 'leaf') { m = lit(new T.MeshLambertMaterial({ ...C, map: picture('leaf', 1), alphaTest: .5, side: T.DoubleSide }), WARM, time, { cut: 1, own: .14, day: .1, dark: .8 }); m.color.setRGB(1.6, 1.6, 1.3); }
    else if (n === 'pitch') { m = lit(new T.MeshStandardMaterial({ ...C, map: picture('pitch', 1), roughness: .95 }), WARM, time, { own: .05, day: .05, dark: 1.1 }); m.color.setScalar(1.25); }
    else if (n.startsWith('flag_')) { m = lit(new T.MeshStandardMaterial({ ...C, map: picture(n.replace('_', '-'), 1), roughness: .85, side: T.DoubleSide }), WARM, time, { own: .10, day: .1, dark: .9 }); wave(m); }
    else if (n === 'ink') m = lit(new T.MeshStandardMaterial({ ...C, roughness: .18 }), WARM, time, { own: .02, day: .3, dark: 2.6 });
    else if (n === 'eye') m = new T.MeshBasicMaterial({ name: n, color: new T.Color(1.9, 1.55, .85) });
    else if (n === 'gem') m = lit(new T.MeshStandardMaterial({ ...C, roughness: .12 }), [.5, 1, .95], time, { own: .55, day: .3, dark: 1.6 });
    else { const map = { marble: 'marble', tile: 'tile', wood: 'plank', floor: 'plank', seat: 'seat' }[n], rough = { marble: .72, tile: .42, iron: .5 }[n] || .85;
      m = lit(new T.MeshStandardMaterial({ ...C, map: map ? picture(map, 1, 1) : null, normalMap: n === 'marble' || n === 'tile' ? picture(n + '-n', 0, 1) : null, roughness: rough, metalness: 0 }), WARM, time, { own: n === 'tile' ? .10 : .035, day: .06, dark: n === 'tile' ? 1.7 : 1.15 });
      if (m.normalMap) m.normalScale.setScalar(n === 'tile' ? .9 : .55); m.color.setScalar({ tile: 1.45, wood: 1.6, floor: 1.4, seat: 1.25 }[n] || 1.2); }
    o.material.dispose(); o.material = m; });
  // the Quandrix core's two rings of arcs go round it, one each way, the second on a tilt
  if (X.core && anim) { model.updateMatrixWorld(true); const up = new T.Vector3(0, 1, 0), tilt = new T.Vector3(.25, 1, 0).normalize();
    for (const [n, axis, w] of [['orbitA', up, .55], ['orbitB', tilt, -.8]]) { const parts = []; model.traverse(o => { if (o.isMesh && o.material.name === n) parts.push(o); }); const hub = new T.Group(); model.add(hub); hub.position.fromArray(X.core); hub.updateMatrixWorld(true); parts.forEach(o => hub.attach(o)); anim.push(t => hub.quaternion.setFromAxisAngle(axis, t * w)); } }
  if (!first || !X.lamps) return null;
  lights(root, X.lamps.map(([x, y, z, r, h]) => [x, y, z, r * 1.3 * glowSize, h ? cool : warm, r > 30 ? .7 : 1]), time, day, far); return root; }
