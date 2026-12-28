// The rock between the places underground (December 2026). It used to be a flat black sheet. Now it is ground: broken stone that rises between the pits, boulders and rubble along their edges,
// stalagmites, and a few old roads cut into the rock that run out from a place and end where somebody sealed them. Made in slices, before anyone goes below, and it never moves.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const STEP = 16, TAU = Math.PI * 2;
const hash = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// broken stone, grey, to be coloured by where it lies: blotches, pits and cracks
function* skin() { const cv = document.createElement('canvas'), S = cv.width = cv.height = 512, g = cv.getContext('2d'); let n = 7; const r = () => { n = (n * 16807) % 2147483647; return n / 2147483647; }; g.fillStyle = '#a9a9a9'; g.fillRect(0, 0, S, S);
  const all = (x, y, m, f) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) if (x + ox > -m && x + ox < S + m && y + oy > -m && y + oy < S + m) f(x + ox, y + oy); };
  for (let i = 0; i < 900; i++) { if (i % 60 === 59) yield; const v = r(), s = 3 + r() * r() * 46, k = .35 + r() * .6, a = r() * 3.14; g.fillStyle = v < .55 ? `rgba(20,20,20,${.05 + r() * .14})` : `rgba(255,255,255,${.04 + r() * .12})`; all(r() * S, r() * S, 60, (x, y) => { g.beginPath(); g.ellipse(x, y, s, s * k, a, 0, TAU); g.fill(); }); }
  for (let i = 0; i < 60; i++) { if (i % 10 === 9) yield; let x = r() * S, y = r() * S, a = r() * TAU; const pts = [[0, 0]]; let px = 0, py = 0; for (let k = 0; k < 9; k++) { a += (r() - .5) * 1.1; px += Math.cos(a) * (8 + r() * 12); py += Math.sin(a) * (8 + r() * 12); pts.push([px, py]); } g.lineWidth = .8 + r() * 1.8; all(x, y, 190, (cx, cy) => { for (const [o, col] of [[0, 'rgba(12,12,12,.62)'], [1.6, 'rgba(255,255,255,.16)']]) { g.strokeStyle = col; g.beginPath(); pts.forEach(([u, v], q) => q ? g.lineTo(cx + u + o, cy + v + o) : g.moveTo(cx + u + o, cy + v + o)); g.stroke(); } }); }
  for (let i = 0; i < 5000; i++) { if (i % 1000 === 999) yield; g.fillStyle = r() < .6 ? 'rgba(0,0,0,.2)' : 'rgba(255,255,255,.16)'; const s = 1 + r() * 2; g.fillRect(r() * S, r() * S, s, s); }
  const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; t.colorSpace = T.SRGBColorSpace; return t; }

// hole(x, z): is this over a pit or the shaft; mouths: where a road may start, [x, z, outward x, outward z, tint]; tints: [x, z, reach, colour] for the stone near each place
export function* underRock(g, { hole, mouths, tints, width, depth, seed }) {
  const nx = Math.ceil(width / STEP), nz = Math.ceil(depth / STEP), X = i => (i - nx / 2) * STEP, Z = j => (j - nz / 2) * STEP, id = (i, j) => j * (nx + 1) + i, far = new Float32Array((nx + 1) * (nz + 1)).fill(1e6);
  // how far every spot is from the nearest pit, then from the nearest road
  for (let j = 0; j <= nz; j++) { for (let i = 0; i <= nx; i++) if (hole(X(i), Z(j))) far[id(i, j)] = 0; if (j % 6 === 5) yield; }
  const spread = function* (d) { const D = STEP * Math.SQRT2; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const k = id(i, j); let v = d[k]; if (i) v = Math.min(v, d[k - 1] + STEP); if (j) { v = Math.min(v, d[k - nx - 1] + STEP); if (i) v = Math.min(v, d[k - nx - 2] + D); if (i < nx) v = Math.min(v, d[k - nx] + D); } d[k] = v; }
    yield; for (let j = nz; j >= 0; j--) for (let i = nx; i >= 0; i--) { const k = id(i, j); let v = d[k]; if (i < nx) v = Math.min(v, d[k + 1] + STEP); if (j < nz) { v = Math.min(v, d[k + nx + 1] + STEP); if (i < nx) v = Math.min(v, d[k + nx + 2] + D); if (i) v = Math.min(v, d[k + nx] + D); } d[k] = v; } };
  yield; yield* spread(far); yield;
  const off = (x, z) => { const i = Math.round(x / STEP + nx / 2), j = Math.round(z / STEP + nz / 2); return i < 0 || j < 0 || i > nx || j > nz ? 0 : far[id(i, j)]; };
  // the roads: out from the edge of a pit, bending a little, never near another pit or another road
  const roads = []; for (const [mx, mz, ox, oz, tint] of mouths) { let x = mx, z = mz, a = Math.atan2(oz, ox); const bend = (seed() - .5) * .16, want = 9 + Math.floor(seed() * 9), pts = [[x, z]];
    for (let k = 0; k < want; k++) { a += bend + (seed() - .5) * .14; const nxx = x + Math.cos(a) * 18, nzz = z + Math.sin(a) * 18; if (Math.abs(nxx) > width / 2 - 60 || Math.abs(nzz) > depth / 2 - 60 || (k > 1 && off(nxx, nzz) < 34) || roads.some(r => r.pts.some(([px, pz]) => Math.hypot(px - nxx, pz - nzz) < 60))) break; x = nxx; z = nzz; pts.push([x, z]); }
    if (pts.length > 6) roads.push({ pts, tint }); }
  // how far a spot is from the nearest road, exact up to REACH; nobody asks farther. The pieces of road lie sorted into squares, for this is asked a hundred thousand times
  const REACH = 34, squares = new Map(), square = (x, z) => Math.floor(x / REACH) * 4096 + Math.floor(z / REACH); for (const r of roads) for (let i = 0; i + 1 < r.pts.length; i++) { const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1], seg = [ax, az, bx - ax, bz - az];
    for (let u = Math.floor((Math.min(ax, bx) - REACH) / REACH); u <= Math.floor((Math.max(ax, bx) + REACH) / REACH); u++) for (let v = Math.floor((Math.min(az, bz) - REACH) / REACH); v <= Math.floor((Math.max(az, bz) + REACH) / REACH); v++) { const k = u * 4096 + v; if (!squares.has(k)) squares.set(k, []); squares.get(k).push(seg); } }
  const near = (x, z) => { let b = 1e9; const here = squares.get(square(x, z)); if (here) for (const [ax, az, ex, ez] of here) { const u = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez))), d = Math.hypot(ax + ex * u - x, az + ez * u - z); if (d < b) b = d; } return b; };
  const height = (x, z, d) => { if (d < 9) return -1.5; const fold = 1 - Math.abs(noise(x / 210 + 7, z / 170) * 2 - 1), fine = noise(x / 46, z / 46) * .6 + noise(x / 19 + 40, z / 19) * .4, up = ss(9, 92, d), road = ss(11, 33, near(x, z)); const sharp = 1 - Math.abs(noise(x / 74 + 3, z / 74 + 11) * 2 - 1), raw = 3 + up * (3 + 30 * fold * fold + 9 * fine + 15 * sharp * sharp * sharp), ledge = Math.floor(raw / 7.5), rest = raw / 7.5 - ledge;
    return -1.5 + (raw * .45 + .55 * 7.5 * (ledge + ss(.62, 1, rest))) * road; };   // half of it in ledges, as bedded rock breaks
  // the ground, in squares that can be left out when they are out of sight
  const H = new Float32Array(far.length); for (let j = 0; j <= nz; j++) { for (let i = 0; i <= nx; i++) { const k = id(i, j); H[k] = far[k] > 0 ? height(X(i), Z(j), far[k]) : -1.5; } yield; }
  const rock = new T.MeshStandardMaterial({ map: yield* skin(), vertexColors: true, roughness: 1, envMapIntensity: .25 }), c = new T.Color(), tc = new T.Color(), warm = new T.Color(0x6a5846), cold = new T.Color(0x524b47), deep = new T.Color(0x1c1713);
  const shade = (x, z, h) => { const v = noise(x / 130 + 90, z / 130); c.copy(cold).lerp(warm, ss(.3, .7, v)); const seam = Math.abs(((h * .11 + noise(x / 60, z / 60) * 2.2) % 1) - .5) * 2; c.lerp(deep, .5 * (1 - ss(1, 26, h)) + .22 * ss(.7, 1, seam)); for (const [tx, tz, reach, col] of tints) { const k = 1 - Math.hypot(tx - x, tz - z) / reach; if (k > 0) c.lerp(tc.set(col), k * .055); } return c.multiplyScalar(.82 + .36 * noise(x / 11, z / 11)); };
  const PART = 40; for (let bj = 0; bj < nz; bj += PART) for (let bi = 0; bi < nx; bi += PART) { const pos = [], col = [], uv = [];
    for (let j = bj; j < Math.min(nz, bj + PART); j++, j % 5 || (yield)) for (let i = bi; i < Math.min(nx, bi + PART); i++) { const q = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]]; if (q.some(([a, b]) => far[id(a, b)] === 0) || q.every(([a, b]) => H[id(a, b)] < 0)) continue;
      const P = q.map(([a, b]) => [X(a) + (hash(a, b) - .5) * 9, H[id(a, b)], Z(b) + (hash(b, a + 99) - .5) * 9]), cut = (i + j) & 1 ? [0, 1, 2, 0, 2, 3] : [0, 1, 3, 1, 2, 3];
      for (let t = 0; t < 6; t += 3) { const [A, B, C] = [P[cut[t]], P[cut[t + 1]], P[cut[t + 2]]], ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
        const lx = uy * vz - uz * vy, ly = uz * vx - ux * vz, lz = ux * vy - uy * vx, side = (lx * -.62 + ly * .5 + lz * -.6) / (Math.hypot(lx, ly, lz) || 1), light = 1.25 + 4.3 * Math.max(0, side + .16);   // the lie of each face, as if a low light fell across the whole of it
        for (const Q of [A, B, C]) { pos.push(...Q); uv.push(Q[0] / 104, (Q[2] + Q[1] * .8) / 104); shade(Q[0], Q[2], Q[1]); col.push(c.r * light, c.g * light, c.b * light); } } }
    if (!pos.length) continue; yield; const ge = new T.BufferGeometry(); ge.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); ge.setAttribute('color', new T.Float32BufferAttribute(col, 3)); ge.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); ge.computeVertexNormals(); ge.computeBoundingSphere();
    const m = new T.Mesh(ge, rock); m.name = 'Rock between'; m.raycast = () => {}; g.add(m); yield; }
  const lift = (x, z) => height(x, z, off(x, z));
  // boulders along the edges and rubble where the roads end, and stalagmites in twos and threes on the higher ground
  const stones = [], spikes = [], o = new T.Object3D(), W = () => (seed() - .5) * width, D = () => (seed() - .5) * depth;
  for (let q = 0; q < 5200 && stones.length < 620; q++) { const x = W(), z = D(), d = off(x, z); if (d < 13 || (d > 58 && seed() < .93) || near(x, z) < 13) continue; stones.push([x, lift(x, z), z, 1.6 + seed() * seed() * 9]); if (q % 900 === 899) yield; }
  for (let q = 0; q < 2600 && spikes.length < 330; q++) { const x = W(), z = D(); if (off(x, z) < 62 || near(x, z) < 26 || noise(x / 90, z / 90) < .52) continue; for (let k = 0, n = 1 + Math.floor(seed() * 3); k < n; k++) { const px = x + (seed() - .5) * 20, pz = z + (seed() - .5) * 20; spikes.push([px, lift(px, pz) - 1, pz, 1.6 + seed() * 2.8, 9 + seed() * 27]); } if (q % 500 === 499) yield; }
  const bricks = []; let brickM; const add = (geo, hex, k = 1) => { geo = geo.index ? geo.toNonIndexed() : geo; geo.deleteAttribute('uv'); const n = geo.attributes.position.count, a = new Float32Array(n * 3), base = tc.set(hex).multiplyScalar(k); for (let i = 0; i < n; i++) { const v = .84 + .32 * hash(i / 6 | 0, bricks.length); a[i * 3] = base.r * v; a[i * 3 + 1] = base.g * v; a[i * 3 + 2] = base.b * v; } geo.setAttribute('color', new T.BufferAttribute(a, 3)); bricks.push(geo); };
  for (const r of roads) { const n = r.pts.length; for (let i = 0; i + 1 < n; i++) { const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1], L = Math.hypot(bx - ax, bz - az), ry = Math.atan2(bx - ax, bz - az), mx = (ax + bx) / 2, mz = (az + bz) / 2, put = (geo, hex, k) => add(geo.rotateY(ry).translate(mx, 0, mz), hex, k);
      for (let s = 0; s < 3; s++) for (let t = 0; t < 3; t++) if (seed() < .9) put(new T.BoxGeometry(5.2, .5, L / 3 - .5).translate((s - 1) * 5.6, .5 + seed() * .25, (t - 1) * L / 3), 0x7a6e60, .8);   // paving, some of it gone
      for (const sd of [-1, 1]) for (let t = 0; t < 2; t++) { const h = 5 + seed() * 6.5; put(new T.BoxGeometry(2.6, h, L / 2 - .3).translate(sd * 10, h / 2, (t - .5) * L / 2), 0x6b6156); }
      if (i % 2 === 1 && seed() < .8) { const broken = seed() < .3, arch = new T.TorusGeometry(10, 1.1, 5, 12, broken ? Math.PI * .62 : Math.PI); put(arch.translate(0, 8.5, 0), 0x8d8070); }
      if (seed() < .3) { const sd = seed() < .5 ? -1 : 1; stones.push([mx + Math.cos(ry) * sd * 5, .6, mz - Math.sin(ry) * sd * 5, 1.2 + seed() * 1.6]); } }
    // the far end: walled up, barred, and half buried
    const [ex, ez] = r.pts[n - 1], [px, pz] = r.pts[n - 2], ry = Math.atan2(ex - px, ez - pz), end = (geo, hex, k) => add(geo.rotateY(ry).translate(ex, 0, ez), hex, k);
    for (let row = 0; row < 6; row++) for (let q = -3; q <= 3; q++) if (seed() < .94) end(new T.BoxGeometry(3.1, 2.3, 2.4).translate(q * 3.2 + (row % 2) * 1.6 - .8, 1.6 + row * 2.4, 2), 0x82715f, .8 + seed() * .3);
    end(new T.TorusGeometry(10.4, 1.7, 6, 14, Math.PI).translate(0, 8, 1), 0x9a8c7a); for (const sd of [-1, 1]) end(new T.BoxGeometry(3.4, 9, 3.8).translate(sd * 10.4, 4.5, 1), 0x9a8c7a);
    for (let q = -1; q <= 1; q++) end(new T.BoxGeometry(17, 1.5, .8).rotateZ(q * .34 + (seed() - .5) * .2).translate(0, 6 + q, -.4), 0x5a3f28); end(new T.CylinderGeometry(1.7, 1.7, .6, 10).rotateX(Math.PI / 2).translate(0, 6, -1.1), r.tint, .9);
    for (let q = 0; q < 9; q++) { const a = seed() * TAU, d = 3 + seed() * 9; stones.push([ex + Math.cos(a) * d, .6, ez + Math.sin(a) * d, 1.2 + seed() * 3]); } yield; }
  if (bricks.length) { brickM = new T.MeshStandardMaterial({ vertexColors: true, roughness: .93, flatShading: true, envMapIntensity: .3, color: new T.Color(1.9, 1.75, 1.6) }); const m = new T.Mesh(mergeGeometries(bricks), brickM); m.name = 'Sealed roads'; m.raycast = () => {}; g.add(m); yield; }
  const lump = new T.IcosahedronGeometry(1, 1), lp = lump.attributes.position; for (let i = 0; i < lp.count; i++) { const x = lp.getX(i), y = lp.getY(i), z = lp.getZ(i), k = .74 + .5 * noise(x * 1.9 + 20 + y, z * 1.9 + 20 - y); lp.setXYZ(i, x * k * 1.15, y * k * .8, z * k); } lump.computeVertexNormals();
  const spike = new T.ConeGeometry(1, 1, 7, 4).translate(0, .5, 0), sp = spike.attributes.position; for (let i = 0; i < sp.count; i++) { const y = sp.getY(i), a = Math.atan2(sp.getZ(i), sp.getX(i)), k = (1 + .3 * noise(Math.cos(a) * 2 + 9, Math.sin(a) * 2 + y * 5)) * (1 - .35 * Math.sin(y * Math.PI)); sp.setX(i, sp.getX(i) * k); sp.setZ(i, sp.getZ(i) * k); } spike.computeVertexNormals();
  const loose = new T.MeshStandardMaterial({ color: new T.Color(3, 2.8, 2.6), roughness: .97, flatShading: true, envMapIntensity: .3 });
  for (const [geo, list, name, tall] of [[lump, stones, 'Boulders', false], [spike, spikes, 'Stalagmites', true]]) { if (!list.length) continue; const im = new T.InstancedMesh(geo, loose, list.length);
    list.forEach(([x, y, z, s, h], i) => { o.position.set(x, y, z); o.rotation.set(tall ? (seed() - .5) * .16 : seed() * 3, seed() * TAU, tall ? (seed() - .5) * .16 : seed() * 3); o.scale.set(s, tall ? h : s, s); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, shade(x, z, 20)); }); im.computeBoundingSphere(); im.name = name; im.raycast = () => {}; g.add(im); yield; }
  return { height: lift, roads: roads.length };
}
