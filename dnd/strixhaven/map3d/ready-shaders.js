// The drawing programs of the map, handed to the graphics card before anything has been built. The card needs several seconds to work them out the first time a browser opens the map, and the
// engine only learns which ones it wants once the campus stands. So their texts come ready made (models/shaders-*.bin.gz, written by tools/shaders.mjs), the card works them out while the campus is
// being built, and the engine is handed the finished program when it asks for one with exactly the same text (see WebGLProgram in lib/three/build/three.module.js, `renderer.early`).
// A program that has changed since simply does not match: the engine makes it itself, as it always did. Nothing can look different, a stale list is only slower.
export async function unpackShaders(buffer) {
  const m = new Uint8Array(buffer, 0, 2), text = m[0] === 31 && m[1] === 139 ? await new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).text() : new TextDecoder().decode(buffer);
  const { lines, texts, programs } = JSON.parse(text);   // every line once; a text is runs of lines: [first, how many, ...]
  const whole = texts.map(runs => { const out = []; for (let i = 0; i < runs.length; i += 2) for (let k = 0; k < runs[i + 1]; k++) out.push(lines[runs[i] + k]); return out.join('\n'); });
  return programs.map(([v, f, bound]) => ({ v: whole[v], f: whole[f], bound: bound || '' }));
}

const lists = new Map();
/** Asks for a list; the same one twice is one request. */
export function fetchShaders(file) {
  if (!lists.has(file)) lists.set(file, (async () => {
    if (typeof DecompressionStream === 'undefined') return [];
    const own = new URL(file, import.meta.url).href, r = await fetch(globalThis.fresh?.(own) ?? own); return r.ok ? unpackShaders(await r.arrayBuffer()) : [];
  })().catch(() => []));
  return lists.get(file);
}

export function readyShaders(renderer) {
  const gl = renderer.getContext(), stats = { sent: 0, taken: 0, missed: 0 }, waiting = new Map(), side = gl.getExtension('KHR_parallel_shader_compile');
  // Never all at once. The card would take every thread the computer has, the building of the campus would crawl beside it, and the browser, which needs a small shader of its own to paint the page with,
  // would find itself at the end of the line and stand still until all of ours were through (more than a second on a first visit)
  const threads = navigator.hardwareConcurrency || 8, queue = new Map(), busy = new Set(); let most = Math.max(3, threads >> 1), clock = 0, looked = 0;
  if (!side) return { stats, send() {}, more() {}, haste() {} };   // a card that can only do them one after another would hold the page up here instead
  // the engine writes a surface's name into its shader, and of several surfaces that share one it is the first to arrive, which is not the same on every visit. It means nothing to the card
  const plain = text => text.replace(/^#define SHADER_NAME .*$/m, ''), key = (v, bound) => bound + '\n' + plain(v);
  /** Hands over a list. `most`: how many the card works on at once; it is fewer while the map is being looked at. What nobody has asked for after `keep` ms is let go again, and with it the texts. */
  function send(list, { atOnce, keep = 0 } = {}) {
    const made = [], mine = []; if (atOnce) most = atOnce; if (!list.length) return;
    for (const { v, f, bound } of list) {
      const same = plain(f); let by = waiting.get(key(v, bound)); if (!by) waiting.set(key(v, bound), by = new Map());
      const p = gl.createProgram(), read = () => { if (bound) gl.bindAttribLocation(p, 0, bound); return [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].map(([kind, text]) => { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); return s; }); };
      by.set(same, [...by.get(same) || [], p]); made.push([p, atOnce ? read : read()]);   // the same text can be wanted more than once
      mine.push([by, same, p]); stats.sent++;
    }
    for (const [p, shaders] of made) queue.set(p, shaders); more(); clock ||= setInterval(more, 25);   // all their texts first: the card reads those side by side. While the map is being looked at, each one's turn is soon enough
    if (keep) setTimeout(drop, keep, mine);
    renderer.early = Object.assign(take, { held: p => queue.has(p), now: p => { if (queue.has(p)) { link(p); gl.flush(); } } });
  }
  function link(p) { const own = queue.get(p), shaders = typeof own === 'function' ? own() : own; gl.linkProgram(p); for (const s of shaders) gl.deleteShader(s); queue.delete(p); busy.add(p); }
  /** Lets the card begin on the next ones as it finishes others. */
  function more() {
    const t = performance.now(); if (t - looked < 8) return; looked = t; if (!queue.size) { clearInterval(clock); clock = 0; busy.clear(); return; }
    let ready = 0; for (const p of busy) if (gl.getProgramParameter(p, side.COMPLETION_STATUS_KHR)) { busy.delete(p); ready++; }
    if (ready >= most) most *= 2;   // done before we looked again: it knows them from an earlier visit
    let n = 0; for (const p of queue.keys()) { if (busy.size >= most) break; link(p); n++; }
    if (n) gl.flush();
  }
  /** The page has nothing more to build: the card may have most of the computer. */
  function haste() { most = Math.max(most, threads - 3); more(); }
  function take(v, f, bound = '') { more(); f = plain(f); const by = waiting.get(key(v, bound)), all = by?.get(f); if (!all?.length) { stats.missed++; return null; } stats.taken++; const p = all.shift(); if (!all.length) by.delete(f); return p; }
  function drop(mine) {
    for (const [by, f, p] of mine) { const all = by.get(f), at = all ? all.indexOf(p) : -1; if (at < 0) continue; all.splice(at, 1); if (!all.length) by.delete(f); queue.delete(p); busy.delete(p); gl.deleteProgram(p); }
    for (const [k, by] of waiting) if (!by.size) waiting.delete(k); if (waiting.size) return;
    for (const p of [...queue.keys()]) link(p); clearInterval(clock); clock = 0; busy.clear(); renderer.early = null;
  }
  return { stats, send, more, haste };
}
