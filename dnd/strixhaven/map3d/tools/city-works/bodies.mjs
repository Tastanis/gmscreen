// The figures of the city, as the page will have them (models/figures-city-1.bin): make.mjs asks how they stand and how large they are, so that light falls on them and tools lie in their hands
import fs from 'fs'; import zlib from 'zlib'; import { T, Frame } from './kit.mjs';
export const FILE = process.env.CITY_FIGURES || new URL('../../models/figures-city-1.bin', import.meta.url);
const { Actor, KINDS } = await import('../../city-folk.js?v=1');
let open = null; const book = () => { if (open) return open; const b = fs.readFileSync(FILE), n = b.readUInt32LE(4), list = JSON.parse(b.subarray(8, 8 + n).toString()); if (b.readUInt32BE(0) !== 0x464f4c4b) throw Error('not a file of figures'); return open = { list, geo: zlib.gunzipSync(b.subarray(8 + n, 8 + n + list.geo)) }; };
export const figure = name => { const f = book().list.figs.find(q => q.name === name); if (!f) throw Error('no figure ' + name); return f; };
// one of them set down whole, for the bench: points, which way they face, and its triangles, in the file's own order
export function placed(name, m) { const f = figure(name), B = book().geo.subarray(f.at), n = f.n, P = new Float32Array(3 * n), N = new Float32Array(3 * n), I = new Uint32Array(f.t), v = new T.Vector3(), q = new T.Matrix3().getNormalMatrix(m); let o = 0;
  const words = (k, put) => { let w = 0; for (let i = 0; i < k; i++) { w = w + (B[o + i] | B[o + k + i] << 8) & 65535; put(i, w); } o += 2 * k; };
  for (let j = 0; j < 3; j++) words(n, (i, w) => { P[3 * i + j] = f.lo[j] + w * f.step; }); for (let j = 0; j < 3; j++, o += n) for (let i = 0; i < n; i++) N[3 * i + j] = B[o + i] << 24 >> 24; o += n; words(n, () => 0); words(n, () => 0); o += f.k * n + (f.k > 1 ? 4 * n : 0); words(f.t, (i, w) => { I[i] = w; });
  for (let i = 0; i < n; i++) { v.fromArray(P, 3 * i).applyMatrix4(m).toArray(P, 3 * i); v.fromArray(N, 3 * i).applyMatrix3(q).normalize().toArray(N, 3 * i); } return { name, P, N, I, n }; }
const actors = new Map(), actor = who => { if (!actors.has(who)) actors.set(who, new Actor(figure(who))); return actors.get(who); };
export const handOf = who => 'hand' + actor(who).fist.k;
// the frame of what lies in somebody's fist, as they were made: 0 is the middle of the grip, z runs along the thing and out of the hand
export function inFist(q, who) { const a = actor(who), h = a.b.at[a.i(handOf(who))], z = a.fist.axis.clone().normalize(), x = new T.Vector3(0, 1, 0).cross(z); if (x.lengthSq() < .01) x.set(1, 0, 0); x.normalize(); const y = new T.Vector3().crossVectors(z, x); return new Frame(q.b, q.m.clone().multiply(new T.Matrix4().makeBasis(x, y, z).setPosition(h.x + a.fist.off.x, h.y + a.fist.off.y, h.z + a.fist.off.z))); }
void KINDS;
