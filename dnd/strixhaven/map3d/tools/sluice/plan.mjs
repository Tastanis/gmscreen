// The ruins of the Sanguine Sluice, in numbers: where the sluices run, how high the blood stands, what is left of the buildings. Everything else (land.mjs, stones.mjs, make.mjs) goes by this.
// The works keep the outline they always had: a head in the north-east, a neck, a long body down the map's south-east edge and a tail in the south-west. at(u, v) measures the body: u along it from
// its head, v across it, inland. The swamp's water stands at 0.
// Every sluice comes from somewhere and goes somewhere (Brandon, December 28, 2026: "it should be running to specific and specific places for reasons"). `job` says what for, and the test asks for it:
//   the rendering house gives the blood -> the collecting pool -> the settling tanks, where it clears -> the gatehouse, which shares it out:
//     the main sluice: the great cistern, where it is stored -> the last gate -> the shaft, down to the city underneath
//     the overflow: into the body pit, over all that the works are done with; from there it seeps away into the swamp
//   from the tanks a little of the clearest goes to the chapel; from the collecting pool some goes round by the salt house, where brine is stirred in, and that is what the vampires drank:
//     the salt house -> (the great wheel lifts part of it to the aqueduct, which drives the bone mill) -> the feeding hall -> the waking house, where the dead are steeped until they get up -> the crypts and the shaft
export const { sin, cos, PI: pi, sqrt, hypot, min, max, abs, floor, atan2, round } = Math, TAU = pi * 2;
export const lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a = 0, b = 1) => min(b, max(a, v)), step = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const seeded = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const at = (u, v) => [1470 - .866 * u - .5 * v, 1697 + .5 * u - .866 * v], ALONG = [-.866, .5], IN = [-.5, -.866];

// ---- the pools. y: how high the blood stands; r: round, w x d: square along `a`; band: how wide the stone rim is; floor: how far the terrace round it reaches
export const ang = atan2(ALONG[1], ALONG[0]);
export const POOLS = [
  { id: 'head', job: 'collects what the rendering house gives', x: 1546, z: 1503, r: 25, y: 8.4, floor: 15 },
  { id: 'west', job: 'where the brine is stirred in', x: 1413, z: 1527, r: 17, y: 7.2, sides: 6, floor: 9 },
  { id: 'steps', job: 'the settling tanks', x: 1474, z: 1598, w: 46, d: 32, a: pi / 2, y: 6.2, floor: 12 },
  { id: 'oct', job: 'the gatehouse stands in it and shares it out', p: at(30, 20), r: 27, sides: 8, y: 5.0, floor: 12 },
  { id: 'nave', job: 'the feeding hall', p: at(214, 66), w: 112, d: 20, a: ang, y: 4.0, floor: 17 },
  { id: 'high', job: 'the tank the great wheel fills', x: 1385.5, z: 1604, w: 14, d: 14, a: ang, y: 30.4, high: true, floor: 0 },
  { id: 'plunge', job: 'the pit of the mill wheel', p: at(305, 106), w: 32, d: 12, a: ang, y: 4.0, floor: 5 },
  { id: 'tree', job: 'the great cistern, with a tree grown out through its dome', p: at(372, 12), r: 30, y: 3.4, floor: 9 },
  { id: 'cistern', job: 'the trough of the waking house', p: at(478, 90), w: 64, d: 12, a: ang, y: 3.0, floor: 0 },
  { id: 'lost', job: 'the forecourt of the crypts', x: 754, z: 1986, r: 20, y: 2.6, sides: 7, floor: 8 },
  { id: 'drain', job: 'the shaft down to the city', p: at(690, 20), r: 29, y: -8, rim: 4.4, floor: 11 },
  { id: 'pit', job: 'the body pit: the dead the works are done with are thrown in here, and the overflow runs over them', p: at(298, -80), r: 31, y: -1.4, rim: 4.4, floor: 12 },
  { id: 'east', job: 'the font of the chapel', x: 1571, z: 1641, r: 15, y: 5.4, floor: 12 },
].map(p => ({ band: 3.4, a: 0, ...p, x: p.p ? p.p[0] : p.x, z: p.p ? p.p[1] : p.z }));
export const pool = id => POOLS.find(p => p.id === id);
// the body pit, the paved yard beside it where the carts come in, and what is left of a quay with columns that went round it all
export const PIT = pool('pit'), YARD = { x: at(251, -84)[0], z: at(251, -84)[1], r: 17, y: PIT.rim - .08 }, QUAY = { x: at(296, -84)[0], z: at(296, -84)[1], r: 41, blob: .15, way: 3.3 };

// ---- the sluices: [x, z] points with the height of the blood; w: half their width. `breaks`: [from, to, side], in units along it, where the wall has gone and the blood runs out
const P = (u, v) => at(u, v), c = id => { const p = pool(id); return [p.x, p.z]; };
const FRONT = (u, v) => { const h = HOUSES.find(e => e.id === 'render'), c = cos(h.a), s = sin(h.a); return [h.x + c * u - s * v, h.z + s * u + c * v]; };
// ---- the buildings: middle, length along `a`, depth, height of the floor inside. Each stands on the sluice that gives it its work. r: a round one
export const HOUSES = [
  { id: 'render', x: 1531, z: 1441, w: 104, d: 46, a: -.08, y: 11 },                              // the rendering house: three tall chimneys, three arches pouring into the collecting pool
  { id: 'salt', x: 1346, z: 1494, w: 54, d: 34, a: .30, y: 4.4 },                                 // the salt house, white heaps and drying pans in front of it
  { id: 'hall', p: at(214, 66), w: 148, d: 60, a: ang, y: 5.3 },                                  // the feeding hall
  { id: 'mill', p: at(306, 131), w: 44, d: 28, a: ang, y: 5 },                                    // the bone mill
  { id: 'store', p: at(372, 12), r: 39, y: 4.7 },                                                 // the great cistern
  { id: 'waking', p: at(478, 90), w: 90, d: 54, a: ang, y: 4.2 },                                 // the waking house: two rows of stone vats
  { id: 'crypt', x: 715, z: 1967, w: 40, d: 28, a: -1.127, y: 4.6 },                              // the crypts
  { id: 'chapel', x: 1571, z: 1641, r: 28, y: 6.7, thin: true },                                  // the chapel round its font
].map(h => ({ ...h, x: h.p ? h.p[0] : h.x, z: h.p ? h.p[1] : h.z }));
export const DOCK = { x: 1626, z: 1508, w: 30, d: 58, a: .12 };                                   // where the boats come in with the dead: a basin cut into the bog beside the rendering house
export const PANS = { x: 1354, z: 1541, w: 62, d: 32, a: .30 };                                   // and where the salt house dries its brine
export const SLUICES = [
  ...[-1, 0, 1].map(k => ({ id: 'spout' + (k + 2), job: 'out of the rendering house into the collecting pool', w: 2.9, y: [12.9, 12.5], pts: [FRONT(15.5 + k * 13.4, 12), FRONT(15.5 + k * 13.0, 26), [1546 + k * 10.5, 1503 - 17]] })),
  { id: 'neck', job: 'to the settling tanks', w: 6.5, y: [8.2, 7.6], pts: [c('head'), [1522, 1533], [1494, 1560], [1478, 1590], c('steps')] },
  { id: 'throat', job: 'to the gatehouse', w: 6.5, y: [6.0, 5.8], pts: [c('steps'), [1470, 1640], [1465, 1668], c('oct')] },
  { id: 'vein', job: 'the main sluice, to the great cistern', w: 7, y: [4.8, 4.5], pts: [c('oct'), P(74, 10), P(120, -4), P(180, -8), P(240, 2), P(300, 14), c('tree')], breaks: [[128, 142, -1]] },
  { id: 'vein2', job: 'from the great cistern past the last gate to the shaft', w: 7, y: [3.2, 2.7], pts: [c('tree'), P(425, 0), P(480, -4), P(540, 8), P(600, 6), P(645, 14), c('drain')] },
  { id: 'across', job: 'raw blood to the salt house', w: 4.5, y: [8.2, 7.9], pts: [c('head'), [1500, 1492], [1452, 1502], c('west')] },
  { id: 'brine', job: 'brine from the salt house', w: 3.4, y: [8.0, 7.7], pts: [[1362, 1499], [1378, 1505], [1396, 1518], c('west')], brine: true },
  { id: 'upper', job: 'salted blood past the great wheel to the feeding hall', w: 5.5, y: [7.0, 5.2], pts: [c('west'), [1403, 1566], [1409, 1604], [1398, 1646], P(108, 62), P(135, 66), c('nave')] },
  { id: 'middle', job: 'what the feeding hall leaves, to the waking house', w: 5.5, y: [3.8, 3.6], pts: [c('nave'), P(300, 70), P(345, 80), P(400, 83), P(436, 89), c('cistern')] },
  { id: 'lower', job: 'from the waking house to the shaft', w: 5.5, y: [2.8, 2.7], pts: [c('cistern'), P(535, 84), P(585, 70), P(632, 54), P(664, 36), c('drain')] },
  { id: 'highline', job: 'the aqueduct, from the great wheel to the wheel of the mill', w: 3.4, y: [30.0, 29.4], pts: [c('high'), P(100, 118.5), P(180, 113.5), P(250, 109), P(293, 106.4)], high: true, open: true },
  { id: 'inland', job: 'from the mill to join what runs to the waking house', w: 4.5, y: [3.9, 3.7], pts: [c('plunge'), P(340, 106), P(372, 102), P(398, 92), P(410, 83.6)] },
  { id: 'sea', job: 'the overflow, into the body pit', w: 5, y: [4.6, 3.1], pts: [c('oct'), P(48, -14), P(74, -38), P(112, -46), P(160, -50), P(220, -44), P(268, -40), P(296, -50), c('pit')], breaks: [[150, 162, -1]] },
  { id: 'tail', job: 'to the crypts', w: 4.5, y: [2.72, 2.64], pts: [P(620, 57.6), [868, 1952], [828, 1950], [786, 1966], c('lost')] },
  { id: 'tail2', job: 'back from the crypts to the shaft', w: 5, y: [2.5, 2.45], pts: [c('lost'), [790, 2012], [826, 2018], c('drain')] },
  { id: 'spur', job: 'the clearest, from the tanks to the chapel', w: 5, y: [6.0, 5.8], pts: [c('steps'), [1502, 1604], [1536, 1624], c('east')] },
];
// these have gone under: their walls still stand out of the water in places, but what fills them is swamp
export const DROWNED = [{ id: 'dead', w: 5, top: 1.3, pts: [P(350, -46), P(410, -52), P(470, -47), P(540, -44), P(590, -40)] }, { id: 'dead3', w: 4.5, top: 1.3, pts: [[1566, 1674], [1548, 1702], [1512, 1722], [1474, 1718]] }];

// a line rounded off and cut into short steps: x, z, how far along (s), the way it runs (tx, tz)
export function rounded(pts, gap = 2) {
  const Q = pts.map(p => p.slice(0, 2)), n = Q.length, out = [], G = (a, b) => max(1e-3, sqrt(hypot(a[0] - b[0], a[1] - b[1]))); let s = 0;
  for (let i = 0; i + 1 < n; i++) { const p1 = Q[i], p2 = Q[i + 1], p0 = Q[i - 1] || [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]], p3 = Q[i + 2] || [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]], t1 = G(p0, p1), t2 = t1 + G(p1, p2), t3 = t2 + G(p2, p3), m = max(2, Math.ceil(hypot(p2[0] - p1[0], p2[1] - p1[1]) / gap));
    for (let k = 0; k < m + (i + 2 === n ? 1 : 0); k++) { const t = t1 + (t2 - t1) * k / m, L = (a, b, ta, tb) => [0, 1].map(e => (a[e] * (tb - t) + b[e] * (t - ta)) / (tb - ta)), A1 = L(p0, p1, 0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3), B1 = L(A1, A2, 0, t2), B2 = L(A2, A3, t1, t3), [x, z] = L(B1, B2, t1, t2), o = out[out.length - 1]; if (o) s += hypot(x - o.x, z - o.z); out.push({ x, z, s }); } }
  out.forEach((p, i) => { const a = out[max(0, i - 1)], b = out[min(out.length - 1, i + 1)], l = hypot(b.x - a.x, b.z - a.z) || 1; p.tx = (b.x - a.x) / l; p.tz = (b.z - a.z) / l; }); return out;
}
for (const s of [...SLUICES, ...DROWNED]) { s.line = rounded(s.pts); s.len = s.line[s.line.length - 1].s; s.box = s.line.reduce((b, p) => [min(b[0], p.x), max(b[1], p.x), min(b[2], p.z), max(b[3], p.z)], [1e9, -1e9, 1e9, -1e9]); }
// how far (x, z) is from the middle of a sluice, how far along that is, and on which side
export function near(s, x, z) { if (x < s.box[0] - 60 || x > s.box[1] + 60 || z < s.box[2] - 60 || z > s.box[3] + 60) return { d: 1e3, s: 0, side: 1 }; let b = 1e9, bs = 0, sd = 1; const L = s.line; for (let i = 0; i + 1 < L.length; i++) { const p = L[i], q = L[i + 1], dx = q.x - p.x, dz = q.z - p.z, l = dx * dx + dz * dz, t = clamp(((x - p.x) * dx + (z - p.z) * dz) / l), X = x - p.x - dx * t, Z = z - p.z - dz * t, d = X * X + Z * Z; if (d < b) { b = d; bs = lerp(p.s, q.s, t); sd = dx * Z - dz * X > 0 ? 1 : -1; } } return { d: sqrt(b), s: bs, side: sd }; }
export const bloodAt = (s, d) => s.y ? lerp(s.y[0], s.y[1], d / s.len) : s.top - 1.2;

// a pool's edge as a ring of points, going round (as many of them whatever `off` is), and how far a spot is outside it (less than nought: in the blood)
const lobes = a => sin(a * 2 + 1) * .6 + sin(a * 3 + 4) * .5 + sin(a * 5 + 2) * .3;
const edgeOf = (p, off = 0) => { const n = p.sides || (p.blob ? 44 : 40), out = [];
  if (p.w) { const c = cos(p.a), s = sin(p.a), w = p.w / 2 + off, d = p.d / 2 + off, K = [[-w, -d], [w, -d], [w, d], [-w, d]]; K.forEach((a, i) => { const b = K[(i + 1) % 4], m = max(2, round((i & 1 ? p.d : p.w) / 5)); for (let k = 0; k < m; k++) { const x = lerp(a[0], b[0], k / m), z = lerp(a[1], b[1], k / m); out.push([p.x + c * x - s * z, p.z + s * x + c * z]); } }); return out; }
  const turn = p.turn ?? .39; for (let i = 0; i < n; i++) { const a = i / n * TAU + turn, r = p.blob ? p.r * (1 + p.blob * lobes(a + (p.way || 0))) : p.sides ? p.r / cos(pi / n) : p.r, q = [p.x + cos(a) * (r + off / (p.sides ? cos(pi / n) : 1)), p.z + sin(a) * (r + off / (p.sides ? cos(pi / n) : 1))]; out.push(q); }
  if (!p.sides) return out; return out.flatMap((a, i) => { const b = out[(i + 1) % n], m = max(2, round(2 * p.r * Math.tan(pi / n) / 5)); return Array.from({ length: m }, (_, k) => [lerp(a[0], b[0], k / m), lerp(a[1], b[1], k / m)]); }); };
export const edge = edgeOf;
export function outside(p, x, z) { const dx = x - p.x, dz = z - p.z; if (p.w) { const c = cos(p.a), s = sin(p.a), a = abs(dx * c + dz * s) - p.w / 2, b = abs(dz * c - dx * s) - p.d / 2; return hypot(max(a, 0), max(b, 0)) + min(0, max(a, b)); }
  const a = atan2(dz, dx), l = hypot(dx, dz); if (p.blob) return l - p.r * (1 + p.blob * lobes(a + (p.way || 0))); if (!p.sides) return l - p.r; const n = p.sides, w = TAU / n, m = ((a - (p.turn ?? .39)) % w + w) % w - w / 2; return l * cos(m) - p.r; }
// how far a spot is outside the nearest building, and which that is
export function housed(x, z, thin = true) { let d = 1e3, who = null; for (const h of HOUSES) { if (h.thin && !thin) continue; const e = outside(h, x, z); if (e < d) { d = e; who = h; } } return { d, who }; }

// ---- the old outline (SLUICE in index.php): the ground was cut for it, so the new ground is laid wherever it reached, and the outer wall follows its edge
const S = 1.4, hexD = (q, r) => { const R = 50, s3 = sqrt(3); return [R * 1.5 * q, R * s3 * (q / 2 + r)]; };
export const OLD = (() => { const o = [1260 / S - hexD(30, 38)[0], 1818.6533 / S - hexD(30, 38)[1]], A = [[33, 34], [32, 35], [32, 36], [31, 37], [30, 38], [29, 39], [28, 40], [27, 41], [26, 42], [25, 42]].map(([q, r]) => { const h = hexD(q, r); return [h[0] + o[0], h[1] + o[1]]; }), n = A.length, nrm = A.map((p, i) => { const a = A[max(i - 1, 0)], b = A[min(i + 1, n - 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = hypot(dx, dz); let nx = -dz / l, nz = dx / l; if (nx + nz > 0) { nx = -nx; nz = -nz; } return [nx, nz]; });
  const off = (i, k) => [A[i][0] + nrm[i][0] * k, A[i][1] + nrm[i][1] * k], mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], B = A.map((p, i) => off(i, 46)), C = [1, 2, 3, 4, 5, 6].map(i => off(i, -32)), D = [2, 3, 4, 5, 6, 7, 8].map(i => off(i, 92)), lines = [A, B, C, D];
  for (let i = 0; i < n; i++) { const L = []; if (i >= 1 && i <= 6) L.push(C[i - 1]); L.push(A[i], B[i]); if (i >= 2 && i <= 8) L.push(D[i - 2]); lines.push(L); if (i + 1 < n) lines.push([mid(A[i], A[i + 1]), mid(B[i], B[i + 1])]); if (i >= 2 && i < 8) lines.push([mid(B[i], B[i + 1]), mid(D[i - 2], D[i - 1])]); } for (const i of [1, 9]) lines.push([B[i], off(i, 84)]);
  const basins = [B[1], B[3], B[5], B[7], D[1], D[4], A[9], A[0]], segs = lines.flatMap(L => L.slice(1).map((p, i) => [L[i][0], L[i][1], p[0] - L[i][0], p[1] - L[i][1]]));
  return (x, z) => { x /= S; z /= S; let b = 1e18; for (const g of segs) { const t = clamp(((x - g[0]) * g[2] + (z - g[1]) * g[3]) / (g[2] * g[2] + g[3] * g[3])), X = g[0] + g[2] * t - x, Z = g[1] + g[3] * t - z, d = X * X + Z * Z; if (d < b) b = d; } let d = sqrt(b); for (const p of basins) d = min(d, max(hypot(x - p[0], z - p[1]) - 11, 0)); return d * S; }; })();
export const AREA = { x0: 636, z0: 1344, x1: 1712, z1: 2140 };
// how far a spot is from the works as they are now: the old outline, and what has been added to it since (the body pit with its quay, the way to the rotunda). Ground, growth and rubble go by it
const LATER = { spur: SLUICES.find(s => s.id === 'spur'), east: pool('east'), dead3: DROWNED.find(s => s.id === 'dead3'), quay: { x: at(180, -100)[0], z: at(180, -100)[1], w: 96, d: 20, a: ang } };
export const REACH = (x, z) => min(OLD(x, z), 8 + max(0, min(outside(QUAY, x, z), near(LATER.spur, x, z).d - LATER.spur.w, outside(LATER.east, x, z), near(LATER.dead3, x, z).d + 6, outside(LATER.quay, x, z), housed(x, z).d, outside(DOCK, x, z))));
// the squares of the campus map the place covers. The page takes them from the finished file, so what lights up is what stands there. The first nineteen are the old ones, in the old order (the city below keeps to those)
export const SQUARES = [[33, 34], [32, 35], [33, 35], [32, 36], [31, 37], [30, 38], [29, 39], [28, 40], [27, 41], [26, 41], [26, 42], [25, 42], [27, 40], [28, 39], [29, 38], [30, 37], [31, 35], [31, 36], [32, 34], [30, 39], [31, 38], [33, 33]];
const MIDS = SQUARES.map(([q, r]) => [1260 + (q - 30) * 105, 1818.6533 + ((q - 30) / 2 + r - 38) * 121.2436]);
// how far inside those squares a spot is; less than nought outside them all
export const within = (x, z) => MIDS.reduce((b, [X, Z]) => { const dx = abs(x - X), dz = abs(z - Z); return max(b, 60.6218 - max(dz, dx * .8660254 + dz / 2)); }, -1e3);
