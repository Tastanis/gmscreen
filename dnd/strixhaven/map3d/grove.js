// Witherbloom's great trees: Widdershins Hall, the Spore Network's tree and the Boneroot Causeway. The models (models/halls/witherbloom-*.glb) carry
// shape, colour and, in the colour's fourth channel, how much of their own lamplight falls on every point; this file gives them their pictures, wakes that light at night,
// lets the moss sway, and sets the lamps' glows and the drifting motes.
import * as T from 'three';
import { night, lights } from './campus-craft.js';
const V = '?v=grove-1', pics = new Map(), draw = new T.TextureLoader();
export function picture(name, colour, repeat) { if (!pics.has(name)) { const t = draw.load('images/grove-' + name + '.webp' + V); if (colour) t.colorSpace = T.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; pics.set(name, t); } return pics.get(name); }
const LAMPS = { amber: [0xffb15a, 0x6ff0c0], spore: [0xc8f06a, 0x67f0d0], bone: [0xffb868, 0x6ff0c0] }, FALL = { amber: [1.0, .58, .25], spore: [.62, 1.0, .30], bone: [1.0, .70, .42] };

export function lit(m, fall, time, o = {}) {
  const shade = s => { s.uniforms.uNight = night; s.uniforms.uTime = time; s.uniforms.uFall = { value: new T.Color(...fall) };
    if (o.sway) s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { float k = (1.0 - uv.y) * (1.0 - uv.y), one = 1.0 / length(modelMatrix[0].xyz); vec3 at = (modelMatrix * vec4(position, 1.0)).xyz; float a = uTime * 0.9 + at.x * 0.05 + at.z * 0.04; transformed.x += k * one * (1.5 * sin(a) + 0.5 * sin(a * 2.3 + 1.0)); transformed.z += k * one * 1.3 * cos(a * 0.8 + 0.6); }`);
    if (o.fungus) s.vertexShader = 'varying vec4 vShroom; varying vec3 vShroomAt;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvShroom = vec4(uv, 0.0, 0.0); vShroomAt = (modelMatrix * vec4(position, 1.0)).xyz; vShroom.z = vShroomAt.x * 0.13 + vShroomAt.z * 0.11;');
    s.fragmentShader = 'uniform float uNight; uniform vec3 uFall;\n' + (o.fungus ? 'uniform float uTime; varying vec4 vShroom; varying vec3 vShroomAt; float cell(vec3 p){ vec3 i = floor(p), f = fract(p); float d = 1.0; for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) for (int z = 0; z < 2; z++) { vec3 o = vec3(x, y, z), h = fract(sin(vec3(dot(i + o, vec3(12.9, 78.2, 37.7)), dot(i + o, vec3(39.3, 11.1, 83.1)), dot(i + o, vec3(73.1, 52.2, 9.1)))) * 43758.5); d = min(d, length(o + (h - 0.5) * 0.7 - f)); } return d; }\n' : '') + s.fragmentShader.replace('#include <color_fragment>', 'float fall = vColor.a; diffuseColor.rgb *= vColor.rgb;' + (o.fungus ? 'float top = 1.0 - smoothstep(0.2, 0.6, vShroom.x), speck = smoothstep(0.30, 0.20, cell(vShroomAt * 0.9)); diffuseColor.rgb = mix(diffuseColor.rgb * (0.80 + 0.35 * cell(vShroomAt * vec3(2.3, 1.1, 2.3))), vec3(0.93, 0.90, 0.72), speck * top * 0.75);' : ''));
    if (o.cut) s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', '{ vec2 tx = vMapUv * vec2(textureSize(map, 0)); float lod = max(0.0, 0.5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx))))); if (diffuseColor.a * (1.0 + 0.30 * lod) < 0.5) discard; diffuseColor.a = 1.0; }')      // far off, the leaves keep their cover instead of thinning away
      .replace('#include <normal_fragment_begin>', T.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * (uFall * fall * mix(${(o.day ?? .12).toFixed(2)}, ${(o.dark ?? 1.35).toFixed(2)}, uNight) + ${(o.own ?? .03).toFixed(3)} * vec3(0.8, 1.0, 1.1));${o.fungus ? 'vec3 own = mix(mix(vec3(0.72, 1.0, 0.20), vec3(1.0, 0.72, 0.26), smoothstep(0.25, 0.45, vShroom.y)), vec3(0.16, 1.0, 0.80), smoothstep(0.6, 0.8, vShroom.y)); totalEmissiveRadiance += own * vShroom.x * vShroom.x * mix(0.14, 1.75, uNight) * (0.80 + 0.20 * sin(uTime * 0.8 + floor(vShroom.z) * 1.9)) + own * uNight * (0.05 + 0.5 * speck * top);' : ''}`); };
  m.onBeforeCompile = shade; m.customProgramCacheKey = () => 'grove' + JSON.stringify(o); return m; }

export function dressGrove(model, { hue = 'amber', time, day = .3, far = 1700, glowSize = 1 }) {
  const fall = FALL[hue], root = new T.Group(); let X = {}; model.traverse(o => { if (o.userData.grove) X = JSON.parse(o.userData.grove); });
  model.traverse(o => { if (!o.isMesh) return; const n = o.material.name, C = { name: n, vertexColors: true }; let m;
    if (n === 'leaf') m = lit(new T.MeshLambertMaterial({ ...C, map: picture('leaf', 1), alphaTest: .5, side: T.DoubleSide }), fall, time, { cut: 1, own: .16, day: .15, dark: 1.0 }), m.color.setRGB(1.75, 1.62, 1.35);
    else if (n === 'moss') m = lit(new T.MeshLambertMaterial({ ...C, map: picture('moss', 1), alphaTest: .5, side: T.DoubleSide }), fall, time, { cut: 1, sway: 1, own: .12, day: .15, dark: 1.1 });
    else if (n === 'core') m = lit(new T.MeshLambertMaterial(C), fall, time, { own: .03, day: .03, dark: .22 });
    else if (n === 'glass') { m = new T.MeshBasicMaterial({ ...C, map: picture('glass', 1) }); m.onBeforeCompile = s => { s.uniforms.uNight = night; s.uniforms.uTime = time; s.vertexShader = 'varying float vP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = floor(position.y * 0.08) * 1.7 + floor(position.x * 0.05) * 2.3;');
        s.fragmentShader = 'uniform float uNight, uTime; varying float vP;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.rgb * mix(1.5, 2.6, uNight) * (0.92 + 0.10 * sin(uTime * 0.7 + vP) + 0.04 * sin(uTime * 5.1 + vP * 3.0)); diffuseColor.a = 1.0;'); }; m.customProgramCacheKey = () => 'grove-glass'; }
    else if (n === 'vein') { m = new T.MeshBasicMaterial(C); m.onBeforeCompile = s => { s.uniforms.uNight = night; s.uniforms.uTime = time; s.vertexShader = 'varying vec3 vAt;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz;');
        s.fragmentShader = 'uniform float uNight, uTime; varying vec3 vAt;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.rgb * mix(0.9, 2.3, uNight) * (0.45 + 0.9 * pow(0.5 + 0.5 * sin(vAt.y * 0.11 + vAt.x * 0.05 - uTime * 1.5), 3.0)); diffuseColor.a = 1.0;'); }; m.customProgramCacheKey = () => 'grove-vein-2'; }                                                      // sap that glows as it rises
    else if (n === 'fungus') { m = lit(new T.MeshStandardMaterial({ ...C, roughness: .62, metalness: 0 }), fall, time, { fungus: 1, dark: .55 }); m.color.setScalar(1.15); }
    else if (n === 'lamp') { const c = new T.Color(LAMPS[hue][0]); m = new T.MeshBasicMaterial({ name: n, color: c.multiplyScalar(2.6) }); }
    else m = lit(new T.MeshStandardMaterial({ ...C, map: picture(n === 'bone' ? 'bone' : n === 'wood' ? 'plank' : 'bark', 1, 1), normalMap: n === 'bark' ? picture('bark-n', 0, 1) : n === 'bone' ? picture('bone-n', 0, 1) : null, roughness: n === 'bone' ? .75 : .94, metalness: 0 }), fall, time, { own: n === 'bone' ? .06 : .035 });
    if (m.normalMap) m.normalScale.set(n === 'bone' ? .8 : 1.2, n === 'bone' ? .8 : 1.2); if (m.isMeshStandardMaterial) m.color.setScalar(n === 'bone' ? 1.15 : n === 'wood' ? 1.5 : 1.75);
    o.material.dispose(); o.material = m; });
  if (X.lamps) lights(root, X.lamps.map(([x, y, z, r, h]) => [x, y, z, r * 1.25 * glowSize, LAMPS[hue][h], r > 30 ? .5 : r > 12 ? .55 : .95]), time, day, far);
  if (X.orbs) root.add(motes(X.orbs, time));
  return root; }

// small lights that wander among the roots: teal and gold
export function motes(list, time) { const n = list.length, P = new Float32Array(n * 3), C = new Float32Array(n * 3), Z = new Float32Array(n);
  list.forEach((p, i) => { P.set(p.slice(0, 3), i * 3); C.set(p[3] ? [.25, 1.5, 1.15] : [1.6, 1.05, .38], i * 3); Z[i] = i * 2.399; }); const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('aC', new T.BufferAttribute(C, 3)); g.setAttribute('aP', new T.BufferAttribute(Z, 1));
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uTime: time, uNight: night },
    vertexShader: `attribute vec3 aC; attribute float aP; uniform float uTime, uNight; varying vec3 vC; void main(){ float t = uTime; vec3 c = position + vec3(sin(t * .23 + aP) * 7.0, sin(t * .41 + aP * 2.0) * 4.0, cos(t * .19 + aP * 1.3) * 7.0); vec4 mv = modelViewMatrix * vec4(c, 1.0); gl_Position = projectionMatrix * mv;
      float s = 3.6 * 900.0 * projectionMatrix[1][1] / -mv.z; gl_PointSize = clamp(s, 1.0, 60.0); vC = aC * mix(.45, 1.0, uNight) * min(1.0, s * .4) * (.75 + .25 * sin(t * 1.7 + aP * 5.0)); }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord * 2.0 - 1.0); gl_FragColor = vec4(vC * (smoothstep(.34, .16, r) + .5 * exp(-r * r * 6.0) * smoothstep(1.0, .7, r)), 1.0); }' });
  const o = new T.Points(g, m); o.raycast = () => {}; o.renderOrder = 5; return o; }
