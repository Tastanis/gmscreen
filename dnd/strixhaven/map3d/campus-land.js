// The lie of the land in Central Campus and Witherbloom (December 2026), and how their ground and Quandrix's is coloured. Central's low hills were grown: slow uplift against small streams and
// much creep, so they are round and drain the way hills do. Witherbloom is flat wet ground with a net of channels and pools worn into it. Like Lorehold's canyons, what comes down is only the
// difference from the ready-made ground; every place, road and river was held still (tools/land holds how).
import { openLand, heights, raise, at } from './lorehold-canyons.js?v=1';
const KINDS = ['central', 'quandrix', 'witherbloom', 'silverquill', 'bog'];
let field = null;
async function read() {
  const d = await openLand('./terrain/campus-land-1.bin.gz'); if (!d) return null; const v = new DataView(d); if (v.getUint32(0) !== 0x4c414e31) return null;
  const head = o => ({ ni: v.getUint16(o, true), nj: v.getUint16(o + 2, true), step: v.getFloat32(o + 4, true), x0: v.getFloat32(o + 8, true), z0: v.getFloat32(o + 12, true) }), f = head(4), n = f.ni * f.nj; f.rise = heights(new Uint8Array(d, 20), f.ni, f.nj);
  const g = head(20 + 2 * n), m = g.ni * g.nj, u = new Uint8Array(d, 36 + 2 * n); if (u.length !== m * 6) return null;
  g.space = new Uint8Array(m); for (let j = 0, k = 0; j < g.nj; j++) { let last = 0; for (let i = 0; i < g.ni; i++, k++) g.space[k] = last = last + u[k] & 255; }
  KINDS.forEach((name, i) => { g[name] = u.slice((i + 1) * m, (i + 2) * m); }); f.fine = g; return f;
}
export const campusLand = read().catch(() => read()).catch(() => null).then(f => field = f);
export const sculptCampus = grid => { if (field) raise(grid, field); };
// how much a spot belongs to a college, 0 to 1; and how far it is from anything that must stay clear (places, roads, rivers), up to 255
export const share = (name, x, z) => field ? at(field.fine, field.fine[name], x, z) / 255 : 0;
export const clear = (x, z) => field ? at(field.fine, field.fine.space, x, z) : 0;
// the same shares for the ground's and the water's colouring: Central, Quandrix, Witherbloom, the bog
export function landMap(THREE, tex) { const g = field?.fine; if (!g) return new THREE.Vector4(0, 0, 0, 0); const n = g.ni * g.nj, d = new Uint8Array(n * 4); for (let k = 0; k < n; k++) { d[k * 4] = g.central[k]; d[k * 4 + 1] = g.quandrix[k]; d[k * 4 + 2] = g.witherbloom[k]; d[k * 4 + 3] = g.bog[k]; }
  tex.image = { data: d, width: g.ni, height: g.nj }; tex.needsUpdate = true; return new THREE.Vector4(g.x0 - g.step / 2, g.z0 - g.step / 2, 1 / (g.ni * g.step), 1 / (g.nj * g.step)); }

// ---- the ground. Asks for sxT(uv), the map's shared noise. `c` is the ground's own colour, which still leads near the places; `wet` comes back as how soaked it is
export const grounds = `
uniform sampler2D uLandTex; uniform vec4 uLand;
vec3 clGround(vec3 c, vec3 p, vec3 n, float px, out float wet){
  wet = 0.; if (uLand.z <= 0.) return c; vec4 w = texture2D(uLandTex, (p.xz - uLand.xy) * uLand.zw); if (max(max(w.r, w.g), max(w.b, w.a)) < .01) return c;
  float fine = 1.-smoothstep(.35,2.2,px), a1 = sxT(p.xz/470.), a2 = sxT(p.xz/118.+.31), a3 = sxT(p.xz/31.+.7), a4 = mix(.5, sxT(p.xz/6.7+.2), 1.-smoothstep(1.2,5.,px)), slope = 1.-n.y;
  float blade = mix(.5, .5*sxT(vec2(p.x/1.9, p.z/8.3)+3.*a3) + .5*sxT(vec2(p.x/7.9+.4, p.z/2.1)+2.*a2), fine), tone = .74 + .34*a4 + .36*(blade-.5)*2.*.5 + .16*(a3-.5);
  // Central: meadow. Fresh in the hollows, ripe and golden on the backs of the hills, clover between
  if (w.r > .01) { vec3 g = mix(vec3(.050,.098,.020), vec3(.110,.168,.036), smoothstep(.30,.68,.6*a2+.4*a3)); g = mix(g, vec3(.235,.215,.070), .62*smoothstep(.50,.74,.55*a1+.30*a2+.15*a3)); g = mix(g, vec3(.034,.086,.026), .55*smoothstep(.62,.72,a3)*(1.-smoothstep(.45,.62,a1))); g = mix(g, g*vec3(.70,.80,.72), smoothstep(.03,.16,slope)*.5); c = mix(c, g*tone*1.12, w.r*.88); }
  // Quandrix: a cooler, closer sward with blue-green drifts and small pale flowers sown in rows
  if (w.g > .01) { vec3 g = mix(vec3(.026,.092,.034), vec3(.070,.158,.048), smoothstep(.28,.70,.55*a2+.45*a3)); g = mix(g, vec3(.032,.112,.078), .6*smoothstep(.50,.70,a1*.7+a3*.3)); g = mix(g, vec3(.140,.190,.060), .45*smoothstep(.60,.78,a2)); c = mix(c, g*tone*1.15, w.g*.72*smoothstep(.02,.10,c.g-.6*c.r)); }
  // Witherbloom: black mud at the water's edge, moss on what stands a little above it, fern and leaf litter higher up
  if (w.b > .01) { float y = p.y + 1.5*(a3-.5) + .8*(a4-.5); vec3 mud = mix(vec3(.022,.017,.010), vec3(.050,.036,.020), a4), moss = mix(vec3(.036,.082,.010), vec3(.098,.142,.014), smoothstep(.35,.72,.5*a3+.5*a4)), fern = mix(vec3(.020,.050,.014), vec3(.046,.082,.018), a2), litter = vec3(.070,.044,.020);
    vec3 g = mix(mud, moss, smoothstep(.75,1.9,y)); g = mix(g, fern, smoothstep(3.2,6.2,y)); g = mix(g, litter, .55*smoothstep(.60,.74,.6*a4+.4*a2)*smoothstep(1.4,3.,y)); g *= mix(1., tone*1.12, smoothstep(.8,2.,y)); wet = w.b*(1.-smoothstep(.55,1.7,y)); c = mix(c, g, w.b*.9); }
  if (w.a > .01) wet = max(wet, w.a*.8*(1.-smoothstep(.3,1.5,p.y+1.2*(a3-.5))));
  return c;
}`;
// ---- the water over the swamp: brown and still, with duckweed drifting together in the quiet corners. It is dull where the weed lies and only softly bright between, so the sun leaves no white sheet on it
export const swampWater = {
  head: '\nuniform sampler2D uLandTex; uniform vec4 uLand; float clWeed = 0., clSwamp = 0.;',
  color: `
{ vec4 w = uLand.z > 0. ? texture2D(uLandTex, (vSxW.xz - uLand.xy) * uLand.zw) : vec4(0.); clSwamp = clamp(w.b + w.a, 0., 1.);
  if (clSwamp > .01) { vec2 q = vSxW.xz + 5.*sin(uTime*.021 + vSxW.zx*.017); float px = length(fwidth(q)), big = texture2D(uNoise, q/330.+.2).r, mid = texture2D(uNoise, q/74.).r, small = mix(.5, texture2D(uNoise, q/13.).r, 1.-smoothstep(2.,7.,px)), dot_ = mix(.5, texture2D(uNoise, q/3.1).r, 1.-smoothstep(.4,1.6,px));
    clWeed = smoothstep(.50,.585,.46*big+.34*mid+.20*small) * mix(.55, 1., smoothstep(.36,.52,dot_+.35*(mid-.4))) * w.b;
    vec3 tea = mix(vec3(.020,.026,.012), vec3(.042,.046,.018), mid), weed = mix(vec3(.060,.110,.012), vec3(.150,.205,.028), .6*dot_+.4*small);
    diffuseColor.rgb = mix(diffuseColor.rgb, tea, w.b*.85); diffuseColor.rgb = mix(diffuseColor.rgb, weed, clWeed*.92); if (diffuseColor.a > .1) diffuseColor.a = mix(diffuseColor.a, .97, clWeed); } }`,
  rough: '\nroughnessFactor = mix(roughnessFactor, mix(.40, .92, clWeed), clSwamp);',
};
