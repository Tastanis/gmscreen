// Many pieces in one stroke (December 2026). The campus is some three thousand separate solid pieces, and telling the graphics card about each of them (its place, its colour, its surface) was
// more than half of every frame. Here the pieces that share a surface share one set of buffers and are drawn together. Nothing about a piece changes: it stays in the scene, is hovered,
// lit, hidden, culled and casts its shadow as before, and its own place, colour, roughness, metal and glow ride along in a small table that the shader reads by the piece's number.
// A piece that moves, is reshaped or is given another surface simply goes back to being drawn by itself.
import { BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute, Matrix4, Mesh, ShaderLib, Sphere, StaticDrawUsage } from 'three';

const LINE = 8;   // what each piece takes in its group's table: three rows for its place, one for its colour and roughness, one for its glow and metal, three for its place as the camera sees it
// The table is held a row at a time (every piece's first row, every piece's second, ...), and a small group gets a small one: how long Windows takes to work out the shader goes by the length of the
// tables in it, 240 ms for one of 1024 lines against 20 for these. Two sizes and no more, so that groups with the same surface still share a shader.
const LOOSE = new Set(['uuid', 'id', 'name', 'version', 'userData', 'color', 'emissive', 'emissiveIntensity', 'roughness', 'metalness', 'visible', 'onBeforeCompile', 'customProgramCacheKey', '_listeners', 'needsUpdate', 'packed']);
const own = f => f && !/^[^{=]*(\{\s*\}|=>\s*\{\s*\})$/.test(f.toString());
const KINDS = { MeshStandardMaterial: 'standard', MeshBasicMaterial: 'basic', MeshLambertMaterial: 'lambert' };
const BLACK = { r: 0, g: 0, b: 0 }, flip = new Matrix4().makeScale(-1, 1, 1);

export function joiner({ renderer, scene, least = 3, skip = () => false, tell: talk = false }) {
  const MOST = Math.min(128, Math.floor((renderer.getContext().getParameter(0x8DFB) - 320) / LINE)), roomFor = n => n <= 32 ? 32 : MOST, joins = new Set(), stats = { pieces: 0, joins: 0, back: 0, left: {}, who: talk ? {} : null }, ids = new WeakMap(); let idn = 0;
  const id = o => { if (!ids.has(o)) ids.set(o, ++idn); return ids.get(o); }, tell = (why, o) => { stats.left[why] = (stats.left[why] || 0) + 1; if (o && stats.who) (stats.who[why] = stats.who[why] || []).push(o); return null; };

  // ---- what a surface needs from a shape, and which live settings it hangs on, found by asking it to write its shader twice: a setting made afresh each time belongs to that surface alone
  // a setting is the same one if it is one object, or was made afresh around the same thing or the same fixed value
  const same = (a, b) => { if (!a || !b) return ''; if (a === b) return '#' + id(a); const x = a.value, y = b.value; if (x === y) return x && typeof x === 'object' ? '@' + id(x) : '=' + x; if (!x || !y || typeof x !== 'object' || x.isTexture) return ''; const p = said(x); return p === said(y) ? '=' + p : ''; };
  const asked = new WeakMap();
  function surface(m) {
    if (asked.has(m)) return asked.get(m); let out = null; const props = renderer.properties.get(m);
    const live = props.programs?.size && own(m.onBeforeCompile) ? props.uniforms : null;        // already in use: its settings must be the very ones it is running on
    const lib = ShaderLib[KINDS[m.type]], ask = () => { const s = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, defines: m.defines }; m.onBeforeCompile(s, renderer); return s; };
    try { const a = ask(), b = own(m.onBeforeCompile) ? ask() : a; let ok = !/modelMatrix|modelViewMatrix|normalMatrix/.test(a.fragmentShader.replace(/^\s*uniform[^;]*;/gm, '')) && !/gl_VertexID/.test(a.vertexShader) && a.vertexShader === b.vertexShader && a.fragmentShader === b.fragmentShader;
      const uses = []; for (const k in a.uniforms) { const x = a.uniforms[k], t = same(x, b.uniforms[k]); if (!t || live && !same(x, live[k])) ok = false; uses.push(k + t); }
      if (ok) out = { live: uses.sort().join(), text: a.vertexShader }; } catch (e) { out = null; }
    asked.set(m, out); return out;
  }
  function said(v) { return v === null || v === undefined ? '' : v.isTexture ? 't' + v.uuid : typeof v === 'object' ? (v.toArray ? v.toArray().join() : JSON.stringify(v)) : String(v); }
  const keys = new WeakMap();
  function key(m, s) { if (keys.has(m)) return keys.get(m); let k = m.type + '|' + s.live + '|' + m.customProgramCacheKey(); for (const p in m) if (!LOOSE.has(p) && Object.hasOwn(m, p) && typeof m[p] !== 'function') k += '|' + p + said(m[p]); keys.set(m, k); return k; }

  function fit(o) {
    if (o.type !== 'Mesh' || o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh || o.__join || !o.material || Array.isArray(o.material)) return null;
    const m = o.material, g = o.geometry; if (!KINDS[m.type]) return tell(m.type, o); if (m.transparent || m.opacity !== 1 || m.wireframe) return tell('see-through', o);
    if (g.type.startsWith('Instanced') || g.isInstancedBufferGeometry || Object.keys(g.morphAttributes).length) return tell('special shape', o);
    if (own(o.onBeforeRender) || own(o.onAfterRender)) return tell('watched', o); if (own(m.onBeforeRender)) return tell('watched', o); if (o.layers.mask !== 1 && o.layers.mask !== 2) return tell('layer', o); if (skip(o)) return tell('asked not to', o);
    const p = g.attributes.position; if (!p || p.count > 400000 || !g.attributes.normal && !m.flatShading && m.type !== 'MeshBasicMaterial') return tell('no points', o); for (const k in g.attributes) { const a = g.attributes[k], d = a.isInterleavedBufferAttribute ? a.data : a; if (d.usage !== StaticDrawUsage || a.isInstancedBufferAttribute || !d.array) return tell('changing shape', o); }
    const s = surface(m); if (!s) return tell('own shader', o); const need = []; for (const k in g.attributes) if (k !== 'position' && k !== 'normal' && k !== 'color') { const maps = k === 'uv' && ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'lightMap', 'displacementMap'].some(q => m[q]); if (maps || k !== 'uv' && k !== 'uv1' && k !== 'tangent' && new RegExp('\\b' + k + '\\b').test(s.text) || k === 'uv' && /\buv\b/.test(s.text.replace(/#include <[^>]*>/g, ''))) need.push(k + g.attributes[k].itemSize); else if (k === 'uv1' || k === 'tangent') return tell('special shape', o); }
    const c = m.vertexColors ? g.attributes.color : null; if (m.vertexColors && !c) return tell('no colours', o);
    return { o, m, g, need: need.sort(), color: c ? c.itemSize : 0, key: [key(m, s), need.join(), c ? c.itemSize : 0, m.flatShading, o.receiveShadow, o.renderOrder, o.frustumCulled].join('~') };
  }

  // ---- gather everything still that shares a surface
  const seen = o => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
  function gather(root = scene, wait = null) {
    const groups = new Map(), uses = new Map(), list = []; scene.updateMatrixWorld(); root.traverse(o => { if (o.isMesh) uses.set(o.geometry, (uses.get(o.geometry) || 0) + 1); });
    root.traverse(o => { if (o.isInstancedMesh) handle(o); if (o.material && !Array.isArray(o.material) && KINDS[o.material.type] && own(o.material.onBeforeCompile)) surface(o.material); if (!o.isMesh || o.__join || o.__tried) return; const f = fit(o); if (f) list.push(f); });
    for (const f of list) { const n = f.g.attributes.position.count; if (uses.get(f.g) > 1 && uses.get(f.g) * n > 40000) { tell('shared shape', f.o); continue; } const w = f.o.matrixWorld.determinant(); if (!w) continue; const k = f.key + (w < 0 ? '-' : '+') + seen(f.o); f.back = w < 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }
    let made = 0; for (const all of groups.values()) for (let c = 0; c < all.length; c += MOST) { const l = all.slice(c, c + MOST); if (l.length < (wait ? 6 : least)) { for (const f of l) tell('alone', f.o); continue; } l.room = roomFor(Math.min(MOST, all.length)); if (wait) wait.push(l); else join(l, l.room)(); made++; } return made;
  }

  function join(list, room = roomFor(list.length)) {
    let nv = 0, ni = 0; for (const f of list) { const c = f.g.attributes.position.count; nv += c; ni += f.g.index ? f.g.index.count : c; }
    let pos = new Float32Array(nv * 3), nor = new Int16Array(nv * 4); const first = list[0], cs = first.color, asker = first.o.name; let top = 0;
    if (cs) for (const f of list) { const a = f.g.attributes.color, q = a.isInterleavedBufferAttribute || a.normalized ? null : a.array; if (!q) { top = Math.max(top, 1); continue; } for (let i = 0; i < q.length; i++) { if (q[i] > top) top = q[i]; if (q[i] < 0) top = Infinity; } }
    const fine = cs && top > 1.00001; let col = !cs ? null : fine ? new Float32Array(nv * 4) : new Uint16Array(nv * 4), more = first.need.map(k => { const n = +k.slice(-1); return { k: k.slice(0, -1), n, a: new Float32Array(nv * n) }; }), idx = nv < 65535 ? new Uint16Array(ni) : new Uint32Array(ni), spans = []; let v = 0, i = 0;
    const get = (a, k, c) => a.isInterleavedBufferAttribute ? (c === 0 ? a.getX(k) : c === 1 ? a.getY(k) : c === 2 ? a.getZ(k) : a.getW(k)) : 0;
    list.forEach((f, n) => { const A = f.g.attributes, c = A.position.count, P = A.position, N = A.normal, plain = a => !a.isInterleavedBufferAttribute && !a.normalized && a.array instanceof Float32Array;
      const read = (a, k, q) => a.isInterleavedBufferAttribute ? get(a, k, q) : q === 0 ? a.getX(k) : q === 1 ? a.getY(k) : q === 2 ? a.getZ(k) : a.getW(k);
      if (plain(P) && P.itemSize === 3) pos.set(P.array.length === c * 3 ? P.array : P.array.subarray(0, c * 3), v * 3); else for (let k = 0; k < c; k++) for (let q = 0; q < 3; q++) pos[(v + k) * 3 + q] = read(P, k, q);
      const pn = N && plain(N) && N.itemSize === 3 ? N.array : null; if (pn) for (let k = 0, w = v * 4, m = 0; k < c; k++, w += 4) { const x = pn[m++] * 32767, y = pn[m++] * 32767, z = pn[m++] * 32767; nor[w] = x > 32767 ? 32767 : x < -32767 ? -32767 : Math.round(x); nor[w + 1] = y > 32767 ? 32767 : y < -32767 ? -32767 : Math.round(y); nor[w + 2] = z > 32767 ? 32767 : z < -32767 ? -32767 : Math.round(z); nor[w + 3] = n; }
      else for (let k = 0; k < c; k++) { const w = (v + k) * 4; if (N) for (let q = 0; q < 3; q++) { const x = read(N, k, q) * 32767; nor[w + q] = x > 32767 ? 32767 : x < -32767 ? -32767 : Math.round(x); } nor[w + 3] = n; }
      if (cs) { const C = A.color, z = fine ? 1 : 65535, pc = plain(C) ? C.array : null; if (pc && cs === 3 && !fine) for (let k = 0, w = v * 4, m = 0; k < c; k++, w += 4) { col[w] = Math.round(Math.min(1, pc[m++]) * 65535); col[w + 1] = Math.round(Math.min(1, pc[m++]) * 65535); col[w + 2] = Math.round(Math.min(1, pc[m++]) * 65535); col[w + 3] = 65535; }
        else for (let k = 0; k < c; k++) { const w = (v + k) * 4; for (let q = 0; q < 4; q++) { const x = q >= cs ? 1 : pc ? pc[k * cs + q] : read(C, k, q); col[w + q] = fine ? x : Math.round(Math.min(1, x) * z); } } }
      for (const e of more) { const a = A[e.k]; if (plain(a)) e.a.set(a.array.length === c * e.n ? a.array : a.array.subarray(0, c * e.n), v * e.n); else for (let k = 0; k < c; k++) for (let q = 0; q < e.n; q++) e.a[(v + k) * e.n + q] = read(a, k, q); }
      const start = i; if (f.g.index) { const X = f.g.index.array; for (let k = 0; k < X.length; k++) idx[i++] = X[k] + v; } else for (let k = 0; k < c; k++) idx[i++] = v + k;
      spans.push({ start, count: i - start, v, c }); v += c; });
    const J = { list: [], frame: -1, at: 0, taken: 0, starts: new Int32Array(list.length), counts: new Int32Array(list.length) }, size = idx.BYTES_PER_ELEMENT;
    const aP = new BufferAttribute(pos, 3), bN = new InterleavedBuffer(nor, 4), bC = col && new InterleavedBuffer(col, 4), aI = new BufferAttribute(idx, 1), extra = more.map(e => [e.k, new BufferAttribute(e.a, e.n)]);
    const nN = new InterleavedBufferAttribute(bN, 4, 0, true), jN = new InterleavedBufferAttribute(bN, 4, 0, true), cC = bC && new InterleavedBufferAttribute(bC, cs, 0, !fine), jC = bC && new InterleavedBufferAttribute(bC, 4, 0, !fine);
    const geo = new BufferGeometry(); geo.setAttribute('position', aP); geo.setAttribute('normal', nN); geo.setAttribute('aPiece', jN); if (jC) { if (cs === 4) geo.setAttribute('color', cC); else geo.setAttribute('aPaint', jC); } for (const [k, a] of extra) geo.setAttribute(k, a); geo.setIndex(aI); geo.boundingSphere = new Sphere(undefined, Infinity); pos = nor = col = idx = more = null;   // the little functions below would keep these alive for good
    // the table, and the shader that reads it
    const row = list.length * 4, data = new Float32Array(row * LINE);
    const m = first.m, kept = m.userData; m.userData = {}; const mat = Object.create(m.clone(), { id: { value: list.reduce((n, f) => Math.min(n, f.m.id), m.id) } });   // the engine paints in the order surfaces were made, and where two all but touch the later one wins: a group keeps its place in that order
    m.userData = kept; mat.name = m.name; mat.onBeforeCompile = (s, r) => { m.onBeforeCompile(s, r); for (let k = 0; k < LINE; k++) s.uniforms['uPiece' + k] = J.rows[k]; share(s, cs === 3, room); }; const ck = m.customProgramCacheKey(); mat.customProgramCacheKey = () => 'joined' + cs + '|' + room + '|' + ck; J.rows = Array.from({ length: LINE }, (_, k) => ({ value: data.subarray(k * row, (k + 1) * row) })); J.row = row;
    const mesh = J.mesh = new Mesh(geo, mat); mesh.isBatchedMesh = true; mesh._multiDrawStarts = J.starts; mesh._multiDrawCounts = J.counts; mesh._multiDrawCount = 0; mesh._matricesTexture = null; mesh.receiveShadow = first.o.receiveShadow; mesh.renderOrder = first.o.renderOrder; mesh.matrixAutoUpdate = false; mesh.name = 'Joined • ' + (m.name || asker || m.customProgramCacheKey().slice(0, 20)); if (first.back) mesh.matrixWorld.copy(flip);
    // where a piece lies from the camera is worked out here, in full precision and in the engine's own order, so two surfaces that all but touch settle which is in front exactly as they always did
    mesh.onBeforeRender = (r, sc, camera) => { const V = camera.matrixWorldInverse.elements; for (const e of J.list) if (e.frame === frame) { const W = e.o.matrixWorld.elements; for (let q = 0; q < 3; q++) { let t = e.at + (5 + q) * row; const a = V[q], b = V[q + 4], c = V[q + 8], d = V[q + 12]; for (let k = 0; k < 4; k++) data[t++] = a * W[k * 4] + b * W[k * 4 + 1] + c * W[k * 4 + 2] + d * W[k * 4 + 3]; } } };
    J.data = data; J.mat = mat; J.size = size; J.src = m;
    const go = () => { list = list.filter((f, n) => { f.n = n; return f.o.geometry === f.g && f.o.material === f.m && !f.o.__join; }); list.forEach(f => { const n = f.n, o = f.o, w = spans[n], g = new BufferGeometry(); g.name = f.g.name; g.userData = f.g.userData; g.setAttribute('position', aP); g.setAttribute('normal', nN); if (cC) g.setAttribute('color', cC); for (const [k, a] of extra) g.setAttribute(k, a); g.setIndex(aI); range(g, f.g, w); if (!f.g.boundingSphere) f.g.computeBoundingSphere(); g.boundingSphere = f.g.boundingSphere; g.boundingBox = f.g.boundingBox;
      const at = n * 4, e = { o, g, was: f.g, m: f.m, mv: f.m.version, map: f.m.map, env: f.m.envMapIntensity, start: w.start, count: w.count, at, frame: -1, moved: 0, pv: f.g.attributes.position.version ?? 0, back: f.back, J, n };
      if (o.raycast === Mesh.prototype.raycast) o.raycast = function (r, hits) { const now = this.geometry; if (now === g) this.geometry = e.was; try { Mesh.prototype.raycast.call(this, r, hits); } finally { this.geometry = now; } }; else if (own(o.raycast)) { const f2 = o.raycast; o.raycast = function (r, hits) { const now = this.geometry; if (now === g) this.geometry = e.was; try { f2.call(this, r, hits); } finally { this.geometry = now; } }; }
      o.geometry = g; o.__join = e; J.list.push(e); write(e, true); });
    // the pieces' first buffers are not needed again. Whoever still asks for one (a shape rebuilt later) is handed it out of the shared ones; the points and corners a click is tested on stay
    for (const f of list) { const e = f.o.__join, A = f.g.attributes, touch = own(f.o.raycast), w = spans[f.n]; for (const k in A) { const a = A[k]; if (a.isInterleavedBufferAttribute || k === 'position' && touch || a.array.byteLength < 2048) continue; lend(a, k, w, { pos: aP, nor: bN, col: bC, fine, extra }); } if (f.g.index && !touch && f.g.index.array.byteLength >= 2048) lendIndex(f.g.index, w, aI); }
    joins.add(J); stats.joins++; stats.pieces += list.length; list = null; }; go.J = J; return go;
  }
  // how much of a piece is drawn may change (some leave out their finest work from afar): both the piece's old shape and its new one speak of the same range
  function range(g, was, w) { const r = was.drawRange; g.drawRange = { get start() { return w.start + Math.max(0, r.start); }, set start(v) { r.start = v; }, get count() { return Math.max(0, Math.min(r.count, w.count - Math.max(0, r.start))); }, set count(v) { r.count = v; } }; }
  function door(a, make) { Object.defineProperty(a, 'array', { configurable: true, enumerable: true, get() { const v = make(); Object.defineProperty(a, 'array', { value: v, writable: true, configurable: true, enumerable: true }); return v; }, set(v) { Object.defineProperty(a, 'array', { value: v, writable: true, configurable: true, enumerable: true }); } }); }
  function lend(a, k, w, S) { const n = a.itemSize, Kind = a.array.constructor, unit = a.normalized; if (Kind !== Float32Array || unit) return; const x = S.extra.find(q => q[0] === k); if (!x && k !== 'position' && k !== 'normal' && !(k === 'color' && S.col)) { if (k !== 'uv') return; return; }
    door(a, () => { const out = new Float32Array(w.c * n), src = k === 'position' ? S.pos.array : k === 'normal' ? S.nor.array : k === 'color' ? S.col.array : x[1].array, step = k === 'position' ? 3 : x ? n : 4, by = k === 'normal' ? 1 / 32767 : k === 'color' && !S.fine ? 1 / 65535 : 1; for (let i = 0; i < w.c; i++) for (let q = 0; q < n; q++) out[i * n + q] = src[(w.v + i) * step + q] * by; return out; }); }
  function lendIndex(a, w, aI) { const Kind = a.array.constructor; door(a, () => { const out = new Kind(w.count), src = aI.array; for (let i = 0; i < w.count; i++) out[i] = src[w.start + i] - w.v; return out; }); }

  // ---- a piece's line in the table: written when it differs from what is there
  function write(e, all) {
    const d = e.J.data, r = e.J.row, t = e.at, y = t + r, z = y + r, p = z + r, q = p + r, w = e.o.matrixWorld.elements, m = e.m, c = m.color, g = m.emissive || BLACK, k = m.emissiveIntensity || 0, ro = m.roughness || 0, me = m.metalness || 0; let change = 0;
    if (all || d[t] !== Math.fround(w[0]) || d[t + 1] !== Math.fround(w[4]) || d[t + 2] !== Math.fround(w[8]) || d[t + 3] !== Math.fround(w[12]) || d[y] !== Math.fround(w[1]) || d[y + 1] !== Math.fround(w[5]) || d[y + 2] !== Math.fround(w[9]) || d[y + 3] !== Math.fround(w[13]) || d[z] !== Math.fround(w[2]) || d[z + 1] !== Math.fround(w[6]) || d[z + 2] !== Math.fround(w[10]) || d[z + 3] !== Math.fround(w[14])) {
      d[t] = w[0]; d[t + 1] = w[4]; d[t + 2] = w[8]; d[t + 3] = w[12]; d[y] = w[1]; d[y + 1] = w[5]; d[y + 2] = w[9]; d[y + 3] = w[13]; d[z] = w[2]; d[z + 1] = w[6]; d[z + 2] = w[10]; d[z + 3] = w[14];
      change = 1; }
    const er = Math.fround(g.r * k), eg = Math.fround(g.g * k), eb = Math.fround(g.b * k);
    if (all || d[p] !== Math.fround(c.r) || d[p + 1] !== Math.fround(c.g) || d[p + 2] !== Math.fround(c.b) || d[p + 3] !== Math.fround(ro) || d[q] !== er || d[q + 1] !== eg || d[q + 2] !== eb || d[q + 3] !== Math.fround(me)) { d[p] = c.r; d[p + 1] = c.g; d[p + 2] = c.b; d[p + 3] = ro; d[q] = er; d[q + 1] = eg; d[q + 2] = eb; d[q + 3] = me; change |= 2; }
    if (change && !all) e.moved++;
    return change;
  }
  function leave(e) { const o = e.o; if (o.__join !== e) return; o.__join = null; o.__tried = true; e.gone = true; stats.back++; }

  // ---- one surface used two ways (by single pieces and by a batch, say) made the engine work out which shader it wants at every change over, and a see-through surface with two sides did so twice for
  // every piece. Each way gets a stand-in that reads everything from the real surface as it is now, but keeps its own shader. The scene never sees them
  const ways = new WeakMap(), sides = new WeakMap(), safe = m => !own(m.onBeforeCompile) || !!asked.get(m);
  const sort = (o, g) => (o.isInstancedMesh ? o.instanceColor ? 2 : 1 : o.isBatchedMesh ? 3 : o.isSkinnedMesh ? 4 : 0) + (g.attributes.color?.itemSize === 4 ? 8 : 0) + (g.attributes.tangent ? 16 : 0) + (g.morphAttributes.position ? 32 + 64 * g.morphAttributes.position.length : 0);
  function standIn(o, g, m) {
    const n = sort(o, g); let w = ways.get(m); if (!w) ways.set(m, w = { n, more: null }); let t = m;
    if (w.n !== n) { if (!safe(m)) return m; w.more = w.more || new Map(); t = w.more.get(n); if (!t) w.more.set(n, t = Object.create(m)); }
    if (m.transparent && m.side === 2 && m.forceSinglePass === false && safe(m)) { let p = sides.get(t); if (!p) { const side = v => Object.create(t, { side: { value: v }, forceSinglePass: { value: true } }); p = Object.create(t, { forceSinglePass: { value: true }, twoSides: { value: [side(1), side(0)] } }); sides.set(t, p); } t = p; }
    return t;
  }
  const draw = renderer.renderBufferDirect; renderer.renderBufferDirect = function (c, sc, g, m, o, group) { const two = m.twoSides; if (two) { draw(c, sc, g, two[0], o, group); draw(c, sc, g, two[1], o, group); } else draw(c, sc, g, m, o, group); };
  // batches cut from one shape each get their own handle on it, so the card is told how it is laid out once and not at every change over
  const handles = new WeakMap();
  function handle(o) { const g = o.geometry; if (g.isInstancedBufferGeometry || o.__held === g) return; const by = handles.get(g); if (by === undefined) { handles.set(g, o); o.__held = g; return; } if (by === o) return;
    const h = new BufferGeometry(); h.name = g.name; h.userData = g.userData; h.attributes = g.attributes; h.index = g.index; h.groups = g.groups; h.drawRange = g.drawRange; h.morphAttributes = g.morphAttributes; if (!g.boundingSphere) g.computeBoundingSphere(); h.boundingSphere = g.boundingSphere; h.boundingBox = g.boundingBox; o.geometry = o.__held = h; }

  // ---- models that arrive later. Each group needs a shader of its own, so only those of six and more are worth it. They are joined a group at a time between frames, and only change over once their shader is ready, so nothing stalls
  let known = 0, still = 0, looked = 0, line = [], busy = false;
  function later(camera, now = performance.now()) {
    if (busy) return; if (line.length) { const l = line.shift(), go = join(l, l.room), warm = { traverse(f) { f(go.J.mesh); }, traverseVisible() {} }, was = renderer.getRenderTarget(); go.J.warm = true; busy = true; const end = () => { busy = false; go(); }; renderer.setRenderTarget(later.into || was); try { renderer.compileAsync(warm, camera, scene).then(end, end); } finally { renderer.setRenderTarget(was); } return; }
    if (now - looked < 1200) return; looked = now; let n = 0; scene.traverse(o => { if (o.isMesh) n++; }); if (n !== known) { known = n; still = now; } else if (still && now - still > 1500) { still = 0; gather(scene, line); }
  }

  // ---- the frame: the engine still walks the scene and decides what is in view; as it lists the pieces, those that belong together are listed once
  let frame = 0; const used = []; const lists = renderer.renderLists, getList = lists.get.bind(lists), wrapped = new WeakSet();
  lists.get = (sc, depth) => { const l = getList(sc, depth); if (!wrapped.has(l)) { wrapped.add(l); const { init, push, finish } = l;
    l.init = () => { frame++; used.length = 0; init(); };
    l.push = (o, g, m, order, z, group) => { const e = o.__join; if (!e || api.off || group !== null && group !== undefined || !take(e, o, g, m)) { const t = standIn(o, g, m); if (api.soon && !api.soon(o, t, sc)) return; return push(o, g, t, order, z, group); } const J = e.J; if (J.frame !== frame) { J.frame = frame; J.taken = 0; used.push(J); push(J.mesh, J.mesh.geometry, J.mat, order, z, null); } e.frame = frame; J.taken++; };
    l.finish = () => { for (const J of used) { let k = 0, end = -1; for (const e of J.list) if (e.frame === frame) { const r = e.g.drawRange; const a = r.start, c = r.count; if (!c) continue; if (a === end) J.counts[k - 1] += c; else { J.starts[k] = a * J.size; J.counts[k++] = c; } end = a + c; } J.mesh._multiDrawCount = k; const s = J.src, t = J.mat; if (s.envMapIntensity !== undefined && t.envMapIntensity !== s.envMapIntensity) t.envMapIntensity = s.envMapIntensity; } finish(); }; } return l; };
  function take(e, o, g, m) {   // a piece that has since moved to a layer of its own (a place below ground) is not where its group is looked for
    if (o.layers.mask > 2 || g !== e.g || m !== e.m || m.version !== e.mv || m.map !== e.map || m.transparent || m.opacity !== 1 || m.envMapIntensity !== e.J.src.envMapIntensity || o.receiveShadow !== e.J.mesh.receiveShadow || o.renderOrder !== e.J.mesh.renderOrder) return false;
    const a = e.was.attributes.position; if ((a.version ?? 0) !== e.pv) { o.geometry = e.was; leave(e); return false; }
    if (scene.overrideMaterial) return false; write(e, false); return !e.gone;
  }
  // everything as the engine should prepare it: the joined surfaces, and the pieces drawn alone
  const ready = root => ({ traverse(f) { root.traverse(o => { if (!o.__join) f(o); }); for (const J of joins) if (!J.warm) { J.warm = true; f(J.mesh); } }, traverseVisible() {} });
  const api = { gather, ready, later, joins, stats, standIn, off: false, soon: null }; return api;
}

// the engine's own names for a piece's place and surface are pointed at the table, so every surface's own additions go on working as written
// (the two values handed to the surface are the same at all three corners of a triangle; saying so with "flat" would make Windows add a whole extra stage to every triangle)
function share(s, painted, room) {
  const cut = (t, a, b) => { if (!a.test(t)) throw new Error('joined pieces: shader changed'); return t.replace(a, b); };
  s.vertexShader = cut('#undef USE_BATCHING\nattribute vec4 aPiece; uniform vec4 ' + Array.from({ length: LINE }, (_, k) => 'uPiece' + k + '[' + room + ']').join(', ') + '; mat4 pieceModel, pieceView; mat3 pieceNormal; varying vec4 vPieceA, vPieceB;\n' + (painted ? 'attribute vec4 aPaint; vec3 pieceColor;\n#define color pieceColor\n' : '') + '#define modelMatrix pieceModel\n#define modelViewMatrix pieceView\n#define normalMatrix pieceNormal\n' + s.vertexShader, /void\s+main\s*\(\s*(void)?\s*\)\s*\{/, `void main() {
  { int n = int(aPiece.w * 32767. + .5); vec4 a = uPiece0[n], b = uPiece1[n], c = uPiece2[n], d = uPiece5[n], e = uPiece6[n], f = uPiece7[n]; ${painted ? 'pieceColor = aPaint.rgb;' : ''}
    vec3 x = vec3(a.x, b.x, c.x), y = vec3(a.y, b.y, c.y), z = vec3(a.z, b.z, c.z), u = cross(y, z); pieceModel = mat4(vec4(x, 0.), vec4(y, 0.), vec4(z, 0.), vec4(a.w, b.w, c.w, 1.)); pieceView = mat4(d.x, e.x, f.x, 0., d.y, e.y, f.y, 0., d.z, e.z, f.z, 0., d.w, e.w, f.w, 1.);
    pieceNormal = mat3(viewMatrix) * (mat3(u, cross(z, x), cross(x, y)) / dot(x, u));
    vPieceA = uPiece3[n]; vPieceB = uPiece4[n]; }`);
  let f = s.fragmentShader; const has = [['vec3', 'diffuse', 'vPieceA.rgb'], ['float', 'roughness', 'vPieceA.a'], ['vec3', 'emissive', 'vPieceB.rgb'], ['float', 'metalness', 'vPieceB.a']].filter(([t, n]) => new RegExp('uniform\\s+' + t + '\\s+' + n + '\\s*;').test(f)); if (!has.length) throw new Error('joined pieces: shader changed');
  for (const [t, n] of has) f = f.replace(new RegExp('uniform\\s+' + t + '\\s+' + n + '\\s*;'), t + ' ' + n + ';');
  s.fragmentShader = cut('varying vec4 vPieceA, vPieceB;\n' + f, /void\s+main\s*\(\s*(void)?\s*\)\s*\{/, 'void main() { ' + has.map(([, n, v]) => n + ' = ' + v + ';').join(' '));
}
