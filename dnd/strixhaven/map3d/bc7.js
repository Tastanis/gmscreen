// Pictures packed on the graphics card (December 2026). A picture arrives as a small WebP and is unpacked to four bytes a pixel, plus a third more for its smaller copies. Once it is up,
// this draws it again as BC7 blocks (one byte a pixel, read directly by every desktop card) and lets the big copy go. Nothing extra is downloaded, and a card without BC7 keeps what it has.
// Each 4 x 4 block is stored as a line through colour space with sixteen steps along it (BC7's mode 6: seven bits and a shared low bit per channel at each end), fitted by least squares.
// Every picture is measured against its original before it is swapped in, without the map waiting for the answer, and one that would come out visibly different is left as it was. ?pictures on the address lists the results.
const VERT = '#version 300 es\nvoid main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }';
const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp usampler2D;
uniform sampler2D src; uniform int level; uniform ivec2 size; uniform bool srgb;
vec4 bytes(ivec2 p){ vec4 c = texelFetch(src, clamp(p, ivec2(0), size - 1), level); if (srgb) c.rgb = mix(c.rgb * 12.92, 1.055 * pow(max(c.rgb, vec3(1e-9)), vec3(1. / 2.4)) - .055, greaterThan(c.rgb, vec3(.0031308))); return floor(c * 255. + .5); }
`;
const PACK = COMMON + `out uvec4 block;
const float W[16] = float[16](0.,4.,9.,13.,17.,21.,26.,30.,34.,38.,43.,47.,51.,55.,60.,64.);
vec4 px[16];
vec4 nearestEnd(vec4 e, bool solid, out uint low){ // the nearest colour an end can hold: seven bits a channel and one low bit shared by all four
  vec4 a = clamp(floor(e * .5 + .5), 0., 127.) * 2., b = clamp(floor((e - 1.) * .5 + .5), 0., 127.) * 2. + 1.; vec4 da = a - e, db = b - e;
  bool odd = solid || dot(db, db) < dot(da, da); low = odd ? 1u : 0u; return odd ? b : a; }
float fit(vec4 e0, vec4 e1, out uint idx[16]){ // the best step for each pixel, and what the block then costs
  vec4 d = e1 - e0; float dd = max(dot(d, d), 1e-6), err = 0.;
  for (int i = 0; i < 16; i++){ float t = clamp(dot(px[i] - e0, d) / dd, 0., 1.) * 15.; int k = int(t + .5); float best = 1e12;
    for (int j = max(k - 1, 0); j <= min(k + 1, 15); j++){ vec4 c = floor((e0 * (64. - W[j]) + e1 * W[j] + 32.) / 64.) - px[i]; float q = dot(c, c); if (q < best){ best = q; idx[i] = uint(j); } }
    err += best; }
  return err; }
void put(inout uvec4 b, inout int at, uint v, int n){ int w = at >> 5, s = at & 31; b[w] |= v << s; if (s + n > 32) b[w + 1] |= v >> (32 - s); at += n; }
void main(){
  ivec2 o = ivec2(gl_FragCoord.xy) * 4; vec4 mean = vec4(0.); bool solid = true;
  for (int i = 0; i < 16; i++){ px[i] = bytes(o + ivec2(i & 3, i >> 2)); mean += px[i]; if (px[i].a < 255.) solid = false; } mean /= 16.;
  mat4 cov = mat4(0.); for (int i = 0; i < 16; i++){ vec4 d = px[i] - mean; cov += outerProduct(d, d); }
  vec4 axis = vec4(cov[0][0], cov[1][1], cov[2][2], cov[3][3]); { int k = 0; for (int j = 1; j < 4; j++) if (cov[j][j] > cov[k][k]) k = j; axis = cov[k]; }
  for (int i = 0; i < 10; i++){ axis = cov * axis; float m = max(max(abs(axis.x), abs(axis.y)), max(abs(axis.z), abs(axis.w))); axis = m > 1e-4 ? axis / m : vec4(0.); }
  axis = dot(axis, axis) > 1e-6 ? normalize(axis) : vec4(.5); float lo = 1e9, hi = -1e9; for (int i = 0; i < 16; i++){ float t = dot(px[i] - mean, axis); lo = min(lo, t); hi = max(hi, t); }
  vec4 e0 = clamp(mean + axis * lo, 0., 255.), e1 = clamp(mean + axis * hi, 0., 255.), b0, b1; uint l0, l1, best0 = 0u, best1 = 0u, idx[16], keep[16]; float best = 1e12;
  for (int pass = 0; pass < 5; pass++){
    vec4 q0 = nearestEnd(e0, solid, l0), q1 = nearestEnd(e1, solid, l1); float err = fit(q0, q1, idx);
    if (err < best){ best = err; b0 = q0; b1 = q1; best0 = l0; best1 = l1; keep = idx; }
    float aa = 0., ab = 0., bb = 0.; vec4 ax = vec4(0.), bx = vec4(0.);                                  // with the steps fixed, the two ends that suit them best
    for (int i = 0; i < 16; i++){ float t = W[idx[i]] / 64., s = 1. - t; aa += s * s; ab += s * t; bb += t * t; ax += s * px[i]; bx += t * px[i]; }
    float det = aa * bb - ab * ab; if (abs(det) < 1e-5) break; e0 = clamp((ax * bb - bx * ab) / det, 0., 255.); e1 = clamp((bx * aa - ax * ab) / det, 0., 255.); }
  if (keep[0] > 7u){ vec4 t = b0; b0 = b1; b1 = t; uint l = best0; best0 = best1; best1 = l; for (int i = 0; i < 16; i++) keep[i] = 15u - keep[i]; }   // the first pixel's step is stored without its top bit
  uvec4 b = uvec4(0u), c0 = uvec4(b0) >> 1, c1 = uvec4(b1) >> 1; int at = 0; put(b, at, 64u, 7); for (int k = 0; k < 4; k++){ put(b, at, c0[k], 7); put(b, at, c1[k], 7); } put(b, at, best0, 1); put(b, at, best1, 1);
  for (int i = 0; i < 16; i++) put(b, at, keep[i], i == 0 ? 3 : 4); block = b; }`;
// how far the packed picture is from the original, over 16 x 16 patches: mean square error in x, the worst single 4 x 4 block's in y
const JUDGE = COMMON + `uniform sampler2D packed_; out vec4 o;
vec4 pb(ivec2 p){ vec4 c = texelFetch(packed_, min(p, size - 1), level); if (srgb) c.rgb = mix(c.rgb * 12.92, 1.055 * pow(max(c.rgb, vec3(1e-9)), vec3(1. / 2.4)) - .055, greaterThan(c.rgb, vec3(.0031308))); return c * 255.; }
void main(){ ivec2 q = ivec2(gl_FragCoord.xy) * 16; float sum = 0., worst = 0.; for (int by = 0; by < 4; by++) for (int bx = 0; bx < 4; bx++){ float s = 0.; for (int i = 0; i < 16; i++){ ivec2 p = q + ivec2(bx, by) * 4 + ivec2(i & 3, i >> 2); vec4 a = bytes(p), b = pb(p), d = a - b; s += (dot(d.rgb, d.rgb) + d.a * d.a) / 3.; } s /= 16.; sum += s; worst = max(worst, s); } o = vec4(sum / 16., worst, 0., 1.); }`;

// the packed picture drawn back out as ordinary bytes
const READ = COMMON + 'out vec4 o; void main(){ o = bytes(ivec2(gl_FragCoord.xy)) / 255.; }';

export function packer(gl) {
  const ext = gl.getExtension('EXT_texture_compression_bptc'), aniso = gl.getExtension('EXT_texture_filter_anisotropic'), floats = gl.getExtension('EXT_color_buffer_float'); if (!ext || !floats) return null;
  const make = src => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, src]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); gl.deleteShader(h); }
    gl.linkProgram(p); return { p, u: n => gl.getUniformLocation(p, n) }; };
  // its own two shaders are put together the first time there is a picture to pack, and nobody waits for them: ready() is true once they are, null if the card will not have them
  const beside = gl.getExtension('KHR_parallel_shader_compile'); let pack = null, judge = null, able; function ready() { if (able !== undefined) return able; if (!pack) { pack = make(PACK); judge = make(JUDGE); return false; } if (beside && ![pack, judge].every(q => gl.getProgramParameter(q.p, beside.COMPLETION_STATUS_KHR))) return false;
    for (const q of [pack, judge]) if (!gl.getProgramParameter(q.p, gl.LINK_STATUS)) { console.warn('picture packer: ' + (gl.getProgramInfoLog(q.p) || gl.getError())); return able = null; } return able = true; }
  const vao = gl.createVertexArray(), fbo = gl.createFramebuffer(), pbo = gl.createBuffer();
  const target = (w, h, f) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return t; };
  // the engine's idea of the card's state must be thrown away after this (renderer.resetState)
  function run(source, w, h, srgb, keep, check) {
    const levels = Math.floor(Math.log2(Math.max(w, h))) + 1, format = srgb ? ext.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT : ext.COMPRESSED_RGBA_BPTC_UNORM_EXT, made = gl.createTexture();
    gl.bindVertexArray(vao); for (const c of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST, gl.SAMPLE_ALPHA_TO_COVERAGE, gl.POLYGON_OFFSET_FILL]) gl.disable(c); gl.colorMask(true, true, true, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, made); gl.texStorage2D(gl.TEXTURE_2D, levels, format, w, h);
    gl.activeTexture(gl.TEXTURE0); const blocks = target(w + 3 >> 2, h + 3 >> 2, gl.RGBA32UI);
    gl.bindTexture(gl.TEXTURE_2D, source);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, blocks, 0);
    gl.useProgram(pack.p); gl.uniform1i(pack.u('src'), 0); gl.uniform1i(pack.u('srgb'), srgb ? 1 : 0); const ul = pack.u('level'), us = pack.u('size');
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, (w + 3 >> 2) * (h + 3 >> 2) * 16, gl.STREAM_COPY);
    for (let l = 0; l < levels; l++) { const lw = Math.max(1, w >> l), lh = Math.max(1, h >> l), bw = lw + 3 >> 2, bh = lh + 3 >> 2;
      gl.viewport(0, 0, bw, bh); gl.uniform1i(ul, l); gl.uniform2i(us, lw, lh); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.readPixels(0, 0, bw, bh, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.activeTexture(gl.TEXTURE1); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, pbo); gl.compressedTexSubImage2D(gl.TEXTURE_2D, l, 0, 0, lw, lh, format, bw * bh * 16, 0); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); gl.activeTexture(gl.TEXTURE0); }
    gl.deleteTexture(blocks); gl.activeTexture(gl.TEXTURE1); for (const [k, v] of keep) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, 16, gl.STREAM_COPY); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); const wrong = check ? gl.getError() : 0;
    if (wrong) { gl.deleteTexture(made); finish(); return { failed: wrong }; }
    return { texture: made, w, h, srgb, bytes: levels > 1 ? w * h * 4 / 3 : w * h };
  }
  // mean and worst-block error of a packed picture, in steps of 255
  function measure(source, r) {
    const w = r.w + 15 >> 4, h = r.h + 15 >> 4; gl.bindVertexArray(vao); gl.activeTexture(gl.TEXTURE0); const t = target(w, h, gl.RGBA32F); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.bindTexture(gl.TEXTURE_2D, source); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, r.texture); gl.useProgram(judge.p); gl.uniform1i(judge.u('src'), 0); gl.uniform1i(judge.u('packed_'), 1); gl.uniform1i(judge.u('level'), 0); gl.uniform2i(judge.u('size'), r.w, r.h); gl.uniform1i(judge.u('srgb'), r.srgb ? 1 : 0);
    gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); const into = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, into); gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 16, gl.STREAM_READ); gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteTexture(t); const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    return { w, h, into, sync };
  }
  // the answer, once the card has it (nothing before that)
  function answer({ w, h, into, sync }) {
    if (sync && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED && !gl.isContextLost()) return null; const d = new Float32Array(w * h * 4); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, into); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteBuffer(into); gl.deleteSync(sync);
    let sum = 0; const each = []; for (let i = 0; i < d.length; i += 4) { sum += d[i]; each.push(d[i + 1]); } each.sort((a, b) => a - b);
    return { mean: Math.sqrt(sum / (w * h)), most: Math.sqrt(each[Math.floor((each.length - 1) * .99)]), worst: Math.sqrt(each[each.length - 1]) };
  }
  function finish() { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null); }
  // a packed picture as a canvas again, for the rare caller that wants its pixels. It may be asked for in the middle of the engine's own work, so everything it touches is put back
  let reader = null; function read(texture, w, h, srgb, flip) {
    reader = reader || make(READ); const on = [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST].map(c => [c, gl.isEnabled(c)]), was = Object.fromEntries(['DRAW_FRAMEBUFFER_BINDING', 'READ_FRAMEBUFFER_BINDING', 'CURRENT_PROGRAM', 'VERTEX_ARRAY_BINDING', 'VIEWPORT', 'ACTIVE_TEXTURE', 'COLOR_WRITEMASK', 'PIXEL_PACK_BUFFER_BINDING', 'PIXEL_UNPACK_BUFFER_BINDING'].map(k => [k, gl.getParameter(gl[k])]));
    gl.activeTexture(gl.TEXTURE0); const bound = gl.getParameter(gl.TEXTURE_BINDING_2D); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); for (const [c] of on) gl.disable(c); gl.colorMask(true, true, true, true); gl.bindVertexArray(vao);
    const t = target(w, h, gl.RGBA8); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.viewport(0, 0, w, h); gl.useProgram(reader.p); gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(reader.u('src'), 0); gl.uniform1i(reader.u('level'), 0); gl.uniform2i(reader.u('size'), w, h); gl.uniform1i(reader.u('srgb'), srgb ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, 3); const d = new Uint8ClampedArray(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(d.buffer)); gl.deleteTexture(t);
    gl.bindTexture(gl.TEXTURE_2D, bound); gl.activeTexture(was.ACTIVE_TEXTURE); gl.bindVertexArray(was.VERTEX_ARRAY_BINDING); gl.useProgram(was.CURRENT_PROGRAM); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, was.DRAW_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was.READ_FRAMEBUFFER_BINDING); gl.viewport(...was.VIEWPORT); gl.colorMask(...was.COLOR_WRITEMASK); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, was.PIXEL_PACK_BUFFER_BINDING); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, was.PIXEL_UNPACK_BUFFER_BINDING); for (const [c, v] of on) if (v) gl.enable(c);
    if (flip) { const row = w * 4, line = new Uint8ClampedArray(row); for (let y = 0; y < h >> 1; y++) { const a = y * row, b = (h - 1 - y) * row; line.set(d.subarray(a, a + row)); d.copyWithin(a, b, b + row); d.set(line, b); } }
    return new ImageData(d, w, h); }
  const NAME = { 1000: gl.REPEAT, 1001: gl.CLAMP_TO_EDGE, 1002: gl.MIRRORED_REPEAT, 1003: gl.NEAREST, 1004: gl.NEAREST_MIPMAP_NEAREST, 1005: gl.NEAREST_MIPMAP_LINEAR, 1006: gl.LINEAR, 1007: gl.LINEAR_MIPMAP_NEAREST, 1008: gl.LINEAR_MIPMAP_LINEAR };
  const looks = (t, most) => [[gl.TEXTURE_MIN_FILTER, NAME[t.minFilter]], [gl.TEXTURE_MAG_FILTER, NAME[t.magFilter]], [gl.TEXTURE_WRAP_S, NAME[t.wrapS]], [gl.TEXTURE_WRAP_T, NAME[t.wrapT]], ...(aniso && t.anisotropy > 1 ? [[aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(t.anisotropy, most)]] : [])];
  return { ready, run, measure, answer, finish, looks, read };
}

export function pictures({ renderer, scene, extra = () => [], check = false, refuse = { mean: 3.2, most: 10 } }) {
  const gl = renderer.getContext(), P = packer(gl); const done = new WeakSet(), stats = { packed: 0, kept: 0, saved: 0, let: 0, back: 0, again: 0, list: [] }; if (!P) return { step: () => false, stats };
  // the engine goes on using its own name for the big copy; whatever it asks for under that name is given the packed one
  const instead = new WeakMap(), bind = gl.bindTexture.bind(gl), drop = gl.deleteTexture.bind(gl); let raw = false;
  gl.bindTexture = (t, x) => bind(t, (!raw && x && instead.get(x)) || x); gl.deleteTexture = x => { const p = x && instead.get(x); if (p) { drop(p); instead.delete(x); } drop(x); };
  // two pictures can share one image and so one copy on the card; when the other one sends its image up again, the packed copy, which cannot be written to, makes way for an ordinary one first
  const packedFrom = new WeakMap(), aniso = gl.getExtension('EXT_texture_filter_anisotropic'), send = gl.texSubImage2D.bind(gl);
  gl.texSubImage2D = (...a) => { const x = !raw && a[0] === gl.TEXTURE_2D ? gl.getParameter(gl.TEXTURE_BINDING_2D) : null, from = x && packedFrom.get(x); if (from) { const { big, w, h, srgb } = from, fresh = gl.createTexture(), looks = [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER, gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, ...(aniso ? [aniso.TEXTURE_MAX_ANISOTROPY_EXT] : [])].map(k => [k, gl.getTexParameter(gl.TEXTURE_2D, k)]);
    bind(gl.TEXTURE_2D, fresh); gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, h); for (const [k, v] of looks) gl.texParameteri(gl.TEXTURE_2D, k, v); instead.set(big, fresh); packedFrom.delete(x); drop(x); stats.again++; stats.packed--; stats.saved -= w * h * 4; } send(...a); };
  const closed = new WeakMap(), sizeOf = t => closed.get(t.source) || t.image, first = new WeakMap(); let queue = [], looked = -1e9, wait = 1500;
  const slots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap', 'bumpMap'];
  function look(now) { looked = now; const all = new Set(extra()); scene.traverse(o => { if (!o.material) return; for (const m of Array.isArray(o.material) ? o.material : [o.material]) { for (const k of slots) if (m[k]) all.add(m[k]); const u = m.uniforms; if (u) for (const k in u) if (u[k]?.value?.isTexture) all.add(u[k].value); } });
    queue = []; for (const t of all) { if (done.has(t) || t.isRenderTargetTexture || t.isDataTexture || t.isCompressedTexture || t.isVideoTexture || t.isCubeTexture || t.isDepthTexture || t.isFramebufferTexture || t.format !== 1023 || t.type !== 1009 || !t.generateMipmaps) continue;
      const g = renderer.properties.get(t); if (!g.__webglTexture || g.__version !== t.version) continue; const was = first.get(t); if (!was || was.v !== t.version) { first.set(t, { v: t.version, at: now }); continue; }
      if (instead.has(g.__webglTexture)) { done.add(t); watch(t); continue; } const { width: w, height: h } = sizeOf(t) || {}; if (!w || w * h < 128 * 128 || w % 4 || h % 4) { done.add(t); continue; } if (w * h <= 65536 && t.source.version > t.version + 4) { done.add(t); continue; }   // a small swatch many buildings share, sent up again by each
      if (now - was.at < 2500) continue; queue.push(t); } }
  // a picture that is drawn on again goes back to being an ordinary one
  function watch(t) { t.packed = true; Object.defineProperty(t, 'needsUpdate', { configurable: true, set(v) { if (v !== true) return; delete t.needsUpdate; t.packed = false; t.dispose(); t.needsUpdate = true; } }); }
  // the unpacked picture the page still holds is closed too: a loaded model's picture, or a canvas marked as finished (userData.still). `image` stays a door to it: opened, the pixels are read back from the card
  function letGo(t, big, w, h) { const src = t.source; if (closed.has(src)) return; const img = src.data, map = typeof ImageBitmap === 'function' && img instanceof ImageBitmap; if (!map && !t.userData.still) return; const srgb = t.colorSpace === 'srgb', flip = !map && t.flipY;
    const set = v => { closed.delete(src); Object.defineProperty(src, 'data', { value: v, writable: true, configurable: true, enumerable: true }); }; closed.set(src, { width: w, height: h });
    Object.defineProperty(src, 'data', { configurable: true, enumerable: true, set, get() { const x = instead.get(big), v = x ? P.read(x, w, h, srgb, flip) : { width: w, height: h }; stats.back++; set(v); return v; } });
    if (map) img.close(); else img.width = img.height = 0; stats.let += w * h * 4; }
  let asking = null;
  function step(now = performance.now()) {
    if (asking) return settled();
    if (!queue.length) { if (now - looked < wait) return false; look(now); if (!queue.length) { wait = Math.min(6000, wait + 250); return false; } wait = 1500; }
    const able = P.ready(); if (!able) { if (able === null) { queue = []; looked = Infinity; } return false; }
    const t = queue.shift(), g = renderer.properties.get(t), big = g.__webglTexture; done.add(t); if (!big || instead.has(big) || g.__version !== t.version) return false;
    const { width: w, height: h } = sizeOf(t), name = t.name || (!closed.has(t.source) && (t.image.currentSrc || t.image.src) || '').split('/').pop() || w + 'x' + h;
    raw = true; let r, asked; try { r = P.run(big, w, h, t.colorSpace === 'srgb', P.looks(t, renderer.capabilities.getMaxAnisotropy()), check || !stats.packed); if (r.texture) asked = P.measure(big, r); P.finish(); } finally { raw = false; renderer.resetState(); }
    if (!r.texture) { stats.kept++; stats.list.push([name, w, h, 'failed ' + r.failed]); if (!stats.packed) { queue = []; looked = Infinity; } return true; }   // a card that will not take one will not take any
    asking = { t, g, big, w, h, name, r, asked, v: t.version }; return true;
  }
  function settled() {
    const e = P.answer(asking.asked); if (!e) return false; const { t, g, big, w, h, name, r, v } = asking; asking = null; if (g.__webglTexture !== big || t.version !== v || g.__version !== v) { drop(r.texture); done.delete(t); return true; }   // drawn on again in the meantime
    const bad = !(e.mean <= refuse.mean && e.most <= refuse.most); if (check) stats.list.push([name, w, h, +e.mean.toFixed(2), +e.most.toFixed(1), +e.worst.toFixed(1), bad ? 'kept' : 'packed']);
    if (bad) { drop(r.texture); stats.kept++; return true; }
    instead.set(big, r.texture); packedFrom.set(r.texture, { big, w, h, srgb: r.srgb }); drop(big); watch(t); letGo(t, big, w, h); stats.packed++; stats.saved += w * h * 4 / 3 * 3; return true;
  }
  return { step, stats };
}
