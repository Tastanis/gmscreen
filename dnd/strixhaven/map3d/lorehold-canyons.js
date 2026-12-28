// Lorehold's canyon country (December 2026). The land itself was grown, not drawn: a tableland of hard and soft beds with rivers cutting down into it, so the canyons branch and fall the way
// water runs (tools/canyons holds how). What comes down here is only the difference from the ready-made ground, so that ground stays good, plus a mask of where bare rock shows.
// Every place, road, bridge and walker's path was held still while it grew: the difference there is nought.
const FILE = './terrain/lorehold-canyons-1.bin.gz';
let field = null;
// one packed file of land, opened
export async function openLand(file) {
  if (typeof DecompressionStream === 'undefined') return null;
  const r = await fetch(globalThis.fresh?.(new URL(file, import.meta.url).href) ?? new URL(file, import.meta.url)); if (!r.ok) return null;
  const b = new Blob([await r.arrayBuffer()]), m = new Uint8Array(await b.slice(0, 2).arrayBuffer());   // read whole first: Chrome loses a file asked for early (keep.php) when it is taken as a blob while still on its way
  return m[0] === 31 && m[1] === 139 ? await new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : await b.arrayBuffer();   // a host may unpack a .gz on its own
}
// heights kept as the difference from the cell before, in sixteenths: all the low bytes, then all the high ones
export function heights(u, ni, nj) { const n = ni * nj, rise = new Float32Array(n); for (let j = 0, k = 0; j < nj; j++) { let last = 0; for (let i = 0; i < ni; i++, k++) { last = last + (u[k] | u[k + n] << 8) & 65535; rise[k] = (last << 16 >> 16) / 16; } } return rise; }
async function read() {
  const d = await openLand(FILE); if (!d) return null; const v = new DataView(d); if (v.getUint32(0) !== 0x4c484331) return null;
  const ni = v.getUint16(4, true), nj = v.getUint16(6, true), step = v.getFloat32(8, true), x0 = v.getFloat32(12, true), z0 = v.getFloat32(16, true), n = ni * nj, u = new Uint8Array(d, 20);
  if (u.length !== n * 4) return null;
  return { ni, nj, step, x0, z0, rise: heights(u, ni, nj), mask: u.slice(2 * n, 3 * n), space: u.slice(3 * n) };
}
// asked for as soon as the page starts, together with the ground; a second try if the first is lost on the way. Without it the old, smoother land is what shows
export const canyons = read().catch(() => read()).catch(() => null).then(f => field = f);
export const at = (f, a, x, z) => { const u = (x - f.x0) / f.step, v = (z - f.z0) / f.step, i = Math.floor(u + 1e-4), j = Math.floor(v + 1e-4); if (i < 0 || j < 0 || i >= f.ni - 1 || j >= f.nj - 1) return 0; const p = Math.max(0, u - i), q = Math.max(0, v - j), k = j * f.ni + i;
  return (a[k] * (1 - p) + a[k + 1] * p) * (1 - q) + (a[k + f.ni] * (1 - p) + a[k + f.ni + 1] * p) * q; };
// adds a field's difference to the ground and works the slopes out again where it changed
export function raise({ H, pos, nor, nx, nz, dx, dz }, f) {
  const x0 = pos[0], z0 = pos[2], i0 = Math.max(0, Math.floor((f.x0 - x0) / dx)), j0 = Math.max(0, Math.floor((f.z0 - z0) / dz)), i1 = Math.min(nx - 1, Math.ceil((f.x0 + f.ni * f.step - x0) / dx)), j1 = Math.min(nz - 1, Math.ceil((f.z0 + f.nj * f.step - z0) / dz)), w = i1 - i0 + 3, moved = new Uint8Array(w * (j1 - j0 + 3));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * nx + i, d = at(f, f.rise, pos[k * 3], pos[k * 3 + 2]); if (!d) continue; H[k] = pos[k * 3 + 1] = H[k] + d; moved[(j - j0 + 1) * w + i - i0 + 1] = 1; }
  for (let j = Math.max(0, j0 - 1); j <= Math.min(nz - 1, j1 + 1); j++) for (let i = Math.max(0, i0 - 1); i <= Math.min(nx - 1, i1 + 1); i++) { const m = (j - j0 + 1) * w + i - i0 + 1; if (!(moved[m] || moved[m - 1] || moved[m + 1] || moved[m - w] || moved[m + w])) continue;
    const k = j * nx + i, l = i ? k - 1 : k, r = i < nx - 1 ? k + 1 : k, u = j ? k - nx : k, d = j < nz - 1 ? k + nx : k, sx = (H[r] - H[l]) / (2 * dx), sz = (H[d] - H[u]) / (2 * dz), il = 1 / Math.hypot(sx, 1, sz); nor[k * 3] = -sx * il; nor[k * 3 + 1] = il; nor[k * 3 + 2] = -sz * il; }
  f.rise = null;
}
export const sculptLorehold = grid => { if (field) raise(grid, field); };
// where bare rock shows, for the ground's own colouring. [texture, (x0, z0, 1 / width, 1 / depth)]
export function rockMask(THREE, tex) { const f = field; if (!f) return new THREE.Vector4(0, 0, 0, 0); tex.image = { data: f.mask, width: f.ni, height: f.nj }; tex.needsUpdate = true; return new THREE.Vector4(f.x0 - f.step / 2, f.z0 - f.step / 2, 1 / (f.ni * f.step), 1 / (f.nj * f.step)); }
export const bare = (x, z) => field ? at(field, field.mask, x, z) / 255 : 0;
// how far a spot is from anything that must stay clear (places, roads, bridges, the ways creatures walk); 255 is as far as it counts
export const room = (x, z) => field ? at(field, field.space, x, z) : 0;
// the beds are not quite level
export const dip = (x, z) => .022 * x - .016 * z + 9 * Math.sin(x * .0043 + 1.3) * Math.sin(z * .0051) + 12;

// the rims, where a hard bed ends: bright on the lip, dark in the undercut below it
const RIMS = [34, 84, 133, 182, 232, 289];
// the beds, from the canyon floors up: height, colour. Hard beds stand as cliffs, soft ones weather back in slopes; the same heights the land was cut along
const BEDS = [[-40, 0x74392a], [13, 0x8c4831], [15.5, 0xb2603a], [33, 0xc27d50], [37, 0x8b4935], [55, 0x98593f], [57.5, 0xbb6840], [80, 0xc98a60], [82, 0xddb48c], [86, 0xcf9c72], [89, 0x955743], [105, 0x9d573f], [108, 0xb75d39], [132, 0xc98959], [142, 0x924f3b], [156, 0xc57c4e], [181, 0xd6a578], [189, 0x8f4f3c], [207, 0xb45b37], [231, 0xcc9062], [246, 0x97563f], [263, 0xc78354], [289, 0xdfb98f]];
const lin = h => { const c = [16, 8, 0].map(s => { const v = (h >> s & 255) / 255; return (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).toFixed(4); }); return `vec3(${c})`; };
// colour of the rock at a point, its roughness in .w; `ledge` is how the face steps in and out, for its shading. Asks for sxT(uv), the map's shared noise
export const strata = `
const float LH_Y[${BEDS.length}] = float[${BEDS.length}](${BEDS.map(b => b[0].toFixed(1))});
const vec3 LH_C[${BEDS.length}] = vec3[${BEDS.length}](${BEDS.map(b => lin(b[1]))});
float lhDip(vec2 p){ return .022*p.x - .016*p.y + 9.*sin(p.x*.0043+1.3)*sin(p.y*.0051) + 12.; }
vec4 lhRock(vec3 p, vec3 n, float px, out float ledge){
  float big = sxT(p.xz/310.)-.5, mid = sxT(p.xz/83.+.3)-.5, tooth = sxT(p.xz/21.)-.5;
  float y = p.y + lhDip(p.xz) + 6.*big + 3.*mid + .9*tooth, soft = 1.1 + px;
  vec3 c = LH_C[0]; for (int i = 1; i < ${BEDS.length}; i++) c = mix(c, LH_C[i], smoothstep(LH_Y[i]-soft, LH_Y[i]+soft, y));
  float lip = 0., under = 0.; { float yr = p.y + lhDip(p.xz); ${RIMS.map(r => `lip += exp(-pow((yr-${r.toFixed(1)})/(1.6+px),2.)); under += smoothstep(${(r - 9).toFixed(1)},${(r - 3).toFixed(1)},yr)*(1.-smoothstep(${(r - 3).toFixed(1)},${(r - 1).toFixed(1)}+px,yr));`).join(' ')} }
  float wall = 1.-smoothstep(.50,.86,n.y), ax = abs(n.x)/(abs(n.x)+abs(n.z)+1e-3);
  // thin beds along the face, wetter and drier years
  float side = mix(p.x, p.z, step(.5,ax)), fine = 1.-smoothstep(.5,2.6,px);
  float lam = mix(sxT(vec2(p.x/170., y/16.)), sxT(vec2(p.z/170.+.4, y/16.)), ax), lam2 = mix(sxT(vec2(p.x/60., y/3.7)), sxT(vec2(p.z/60.+.4, y/3.7)), ax);
  // desert varnish hanging down the cliffs, and the joints that split them
  float streak = mix(sxT(vec2(p.x/19., y/330.)), sxT(vec2(p.z/19.+.2, y/330.)), ax), crackN = mix(sxT(vec2(p.x/52., y/1400.+.1)), sxT(vec2(p.z/52.+.6, y/1400.+.1)), ax);
  float joint = (1.-smoothstep(.003, .013+px*.008, abs(crackN-.5)))*smoothstep(.42,.6,streak)*(1.-smoothstep(.9,3.4,px));
  float varnish = smoothstep(.52,.80,streak)*smoothstep(.35,.6,big+.5);
  vec3 face = c*(.70 + .62*lam + .34*(lam2-.5)*fine);
  face = mix(face, face*vec3(.42,.36,.38), .5*varnish); face *= (1.-.5*joint)*(1.-.42*under)*(1.+.34*lip);
  // flat tops and floors: slickrock and blown sand, split by long cracks
  vec2 q = vec2(dot(p.xz,vec2(.82,.57)), dot(p.xz,vec2(-.57,.82))) + 13.*vec2(big,mid) + 2.2*tooth;
  float bed = sxT(vec2(q.x/240., q.y/46.)), sand = smoothstep(.40,.66, sxT(p.xz/128.+.17)*.7+.3*bed);
  vec3 top = mix(c*(.86+.30*bed), ${lin(0xd08a55)}*(.84+.34*sxT(p.xz/37.)), .30+.45*sand);
  float w1 = abs(fract(q.x/37.)-.5)*37., w2 = abs(fract(q.y/58. + .37*floor(q.x/37.))-.5)*58., cw = .25 + 1.3*smoothstep(.42,.72,sxT(p.xz/57.));
  float crack = max(1.-smoothstep(cw, cw+.6+px, w1), .8*(1.-smoothstep(cw*.7, cw*.7+.6+px, w2)))*smoothstep(.36,.52,sxT(p.xz/147.+.6))*(1.-smoothstep(1.1,4.2,px))*(1.-.75*sand);
  top *= 1.-.66*crack; top *= .90+.2*(tooth+.5);
  vec3 col = mix(top, face, wall);
  // loose rock on the slopes between: the colour of what fell, broken up
  float talus = smoothstep(.96,.84,n.y)*(1.-wall); col = mix(col, c*(.62+.72*sxT(p.xz/11.)), .55*talus);
  ledge = wall*(1.1*lip - .9*under + (lam-.5)*1.5 + (lam2-.5)*fine - 1.2*joint) - (1.-wall)*crack*.8;
  return vec4(col, mix(.93,.84,varnish*wall)); }
`;
