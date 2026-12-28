// The map opens quickly (December 2026): every file is kept under a fingerprint, the shaders, the ground and the first models are on their way before the campus is built, and a place below is got ready
// while its card is being read. What is checked here: that nothing of it can go stale, be asked for twice, or change what is drawn.
import test from 'node:test'; import assert from 'node:assert/strict'; import { existsSync, readFileSync, readdirSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import { spawnSync } from 'node:child_process'; import { gunzipSync } from 'node:zlib';
const here = name => fileURLToPath(new URL('../' + name, import.meta.url)), read = name => readFileSync(here(name), 'utf8').replaceAll('\r\n', '\n'), page = read('index.php'), php = spawnSync('php', ['-v']).status === 0;
const { unpackShaders, readyShaders } = await import('../ready-shaders.js'), { unpackGround } = await import('../terrain-pack.js');
const plain = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

test('every file has a fingerprint of its contents, each import leads to it, and the page is asked for on its own', { skip: !php && 'no php here' }, () => {
  const run = spawnSync('php', ['-r', `require 'keep.php'; $c = map_code(file_get_contents('index.php')); $f = map_files(getcwd()); $s = map_scripts($f, $c); $u = map_files(getcwd()); echo json_encode(['same' => $f === $u, 'code' => strlen($c), 'files' => array_map(fn($x) => $x[2], $f), 'imports' => $s['imports'], 'first' => $s['first']]);`], { cwd: here(''), encoding: 'utf8', maxBuffer: 1e8 });
  assert.equal(run.status, 0, run.stderr + run.stdout.slice(0, 400)); const said = JSON.parse(run.stdout); assert.ok(said.same); assert.ok(said.code > 9e5); assert.ok(Object.keys(said.files).length > 300);
  for (const f of Object.values(said.files)) assert.match(f, /^[0-9a-f]{8}$/);
  // one file, one address: whatever tag it is imported by, so no module can be there twice
  const to = new Map(); for (const [k, v] of Object.entries(said.imports)) { const name = v.split('?')[0].slice(2); assert.ok(existsSync(here(name)), name); assert.equal(v, './' + name + '?x=' + said.files[name], k); to.set(name, v); }
  assert.ok(to.size > 150); assert.equal(new Set(said.first).size, said.first.length); assert.ok(said.first.some(v => v.includes('three.module.js')));
  // every script this page can import is on the list
  const code = page.slice(page.search(/<script type="module">\r?\n/)); for (const m of code.matchAll(/(?:from|import\()\s*'(\.\/[^']+\.js[^']*)'/g)) assert.ok(said.imports[m[1]], m[1]);
});

test('the script is found whichever line ends Git gave the page', { skip: !php && 'no php here' }, () => {
  const run = spawnSync('php', ['-r', `require 'keep.php'; $p = str_replace("\\r\\n", "\\n", file_get_contents('index.php')); $a = map_code($p); $b = map_code(str_replace("\\n", "\\r\\n", $p)); echo strlen($a) > 900000 && $a === str_replace("\\r\\n", "\\n", $b) ? 'same' : 'not the same';`], { cwd: here(''), encoding: 'utf8' }); assert.equal(run.stdout, 'same', run.stderr);
});

test('only an address with a fingerprint is kept for good, and the page itself never is', () => {
  const rules = read('.htaccess'); assert.match(rules, /QUERY_STRING\} \(\^\|&\)x=\[0-9a-f\]\{8\}\(&\|\$\)/); assert.match(rules, /immutable" env=MAPKEEP/); assert.doesNotMatch(/RewriteRule (\S+)/.exec(rules)[1], /php|html/);
  assert.match(page, /\$_GET\['code'\] === \$map_print \? 'private, max-age=31536000, immutable' : 'no-store'/); assert.match(page, /isset\(\$_GET\['code'\]\)\) \{\s*session_write_close\(\)/);
  assert.ok(page.indexOf("header('Location: ../../index.php')") < page.indexOf("$_GET['code']"), 'nobody has the code without being signed in');
});

test('what the head of the page asks for early exists, and is read in a way the browser does not lose', () => {
  const names = read('opening-files.txt').split('\n').filter(l => l && !l.startsWith('#')); assert.ok(names.length > 40); assert.equal(new Set(names).size, names.length); for (const n of names) assert.ok(existsSync(here(n)), n);
  // Chrome gives up on a file asked for in the head if it is then taken as a blob while still on its way
  for (const f of ['terrain-pack.js', 'lorehold-canyons.js', 'figures.js', 'city-works.js', 'ready-shaders.js']) assert.doesNotMatch(read(f), /\b(?:r|res|response)\.blob\(\)/, f);
});

test('the ready-made ground opens to the grid the page works on', () => {
  for (const [nx, nz] of [[880, 1016], [480, 554]]) { const file = gunzipSync(readFileSync(here(`terrain/ground-${nx}-1.bin.gz`))), rows = new DataView(plain(file)).getUint32(8, true), g = unpackGround(plain(file), nx, rows, 10, 10); assert.ok(g, nx + ' opens'); assert.equal(g.H.length, nx * rows); for (const k of ['H', 'col', 'mat', 'nor']) assert.ok(g[k].every(Number.isFinite), k); if (nx === 880) assert.equal(rows, nz); assert.equal(unpackGround(plain(file), nx + 1, rows, 10, 10), null, 'another grid is refused'); }
});

const lists = readdirSync(here('models')).filter(f => /^shaders-.*\.bin\.gz$/.test(f));
test('the shader lists are whole, one for the campus, one for each place below and one for the rock between them', async () => {
  const below = [...(/const UNDER_SHADERS = \{([^}]*)\}/.exec(page)[1]).matchAll(/: '([a-z]+)'/g)].map(m => `shaders-${m[1]}-1.bin.gz`); assert.equal(below.length, 6); assert.deepEqual(lists.slice().sort(), ['shaders-1.bin.gz', ...below].sort());
  for (const f of lists) { const all = await unpackShaders(plain(readFileSync(here('models/' + f)))); assert.ok(all.length > (f.includes('rock') ? 7 : 15), f); for (const { v, f: frag, bound } of all) { assert.match(v, /#define SHADER_NAME/); assert.match(frag, /#define SHADER_NAME/); assert.match(v, /gl_Position/); assert.match(frag, /gl_FragColor|pc_fragColor|out(?:put)?Color|discard|gl_FragDepth|void main/); assert.equal(typeof bound, 'string'); } }
});

// a card that finishes a shader when told to
function card() { const done = new Set(), log = []; let n = 0; return { done, log, VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, getExtension: () => ({ COMPLETION_STATUS_KHR: 9 }), createProgram: () => ({ n: n++, parts: [] }), createShader: kind => ({ kind }), shaderSource(s, t) { s.text = t; }, compileShader() {}, attachShader(p, s) { p.parts.push(s.text); }, bindAttribLocation(p, i, name) { p.bound = name; }, linkProgram(p) { p.linked = (p.linked || 0) + 1; log.push(p); }, deleteShader() {}, flush() {}, getProgramParameter: p => done.has(p), deleteProgram(p) { p.gone = true; } }; }
const rest = ms => new Promise(r => setTimeout(r, ms));
test('a shader is only handed out for exactly its own text, once, and never before the card has it', async () => {
  const gl = card(), renderer = { getContext: () => gl }, early = readyShaders(renderer), list = Array.from({ length: 60 }, (_, i) => ({ v: 'v' + i, f: 'f' + i, bound: i === 3 ? 'position' : '' })); list.push({ v: 'v0', f: 'f0', bound: '' });
  early.send(list, { keep: 400 }); const began = gl.log.length; assert.ok(began >= 3 && began < 40, 'not all of them at once: the browser needs the card too'); await rest(60); assert.equal(gl.log.length, began, 'the next ones wait for the first to finish');
  const p = renderer.early('v0', 'f0', ''), q = renderer.early('v0', 'f0', ''); assert.ok(p && q && p !== q, 'wanted twice, given twice'); assert.equal(renderer.early('v0', 'f0', ''), null); assert.equal(renderer.early('v1', 'f2', ''), null); assert.equal(renderer.early('v3', 'f3', ''), null, 'other bindings, another shader'); assert.equal(renderer.early('v3', 'f3', 'position').bound, 'position');
  assert.equal(renderer.early('#define SHADER_NAME a\nx', 'v7', ''), null); early.send([{ v: '#define SHADER_NAME seat\nx', f: '#define SHADER_NAME seat\ny', bound: '' }], { keep: 400 }); assert.ok(renderer.early('#define SHADER_NAME gold\nx', '#define SHADER_NAME gold\ny', ''), 'the name in it makes no difference');
  const far = renderer.early('v59', 'f59', ''); assert.equal(renderer.early.held(far), true); assert.equal(far.linked, undefined); renderer.early.now(far); assert.equal(far.linked, 1); assert.equal(renderer.early.held(far), false);
  for (let i = 0; i < 40 && gl.log.length < 62; i++) { for (const x of gl.log) gl.done.add(x); await rest(26); } assert.equal(gl.log.length, 62); assert.ok(gl.log.every(x => x.linked === 1), 'each made once');
  await rest(300); assert.equal(renderer.early, null, 'what nobody wanted is let go'); assert.ok(!p.gone && !q.gone && !far.gone, 'and what is in use is not'); assert.equal(gl.log.filter(x => x.gone).length, 62 - 5);
  early.send([{ v: 'a', f: 'b', bound: '' }], { atOnce: 3, keep: 50 }); assert.ok(renderer.early('a', 'b', '')); });

test('the engine waits for a shader that is still held back, and has it at once when it is needed', () => {
  const engine = read('lib/three/build/three.module.js'); assert.match(engine, /if \( renderer\.early && renderer\.early\.held\( program \) \) return false;/); assert.match(engine, /function onFirstUse\( self \) \{\s*if \( renderer\.early \) renderer\.early\.now\( program \);/); assert.match(engine, /const early = renderer\.early \? renderer\.early\( vertexGlsl, fragmentGlsl, attributeZero \) : null;/);
});

test('a place below is got ready while its card is read, in small steps, without touching the campus', () => {
  assert.match(page, /readyBelow\(t\.thing && UNDER_AT\[t\.thing\.name\] \? t\.thing : undefined\)/); assert.match(page, /if \(!fly && !shadersLeft && !document\.hidden && !document\.body\.classList\.contains\('opening'\) && \(still \|\| readying\)\) \{\s*if \(!UNDER\.laid\) buildUnder\(5\);/); assert.match(page, /if \(!roomy\(\)\) finishUnderArea\(area, 5, true\); else if \(makeBelow\(slow \? 3 : still \? 8 : 5,/); assert.match(page, /const ROOMY = !LOW && \(navigator\.deviceMemory \?\? 8\) >= 8/);
  assert.match(page, /const below = new THREE\.Scene\(\), asBelow = ask => \{ if \(UNDER\.on\) return ask\(\);/);   // a scene of its own, or the next frame of the campus looks over every surface again
  assert.match(page, /try \{ ask\(below\); \} finally \{ camera\.layers\.mask = mask; UNDER\.grp\.visible = was; \}/); assert.match(page, /if\(UNDER\.on\)renderer\.shadowMap\.needsUpdate=true;/);
  const lay = page.slice(page.indexOf('function* layUnder()'), page.indexOf('// the Pillardrop: a round shaft going down')); assert.ok(lay.split('yield').length >= 7);
  for (const m of page.matchAll(/UNDER\.dark ?= ?(true|false)/g)) assert.ok(m); assert.match(page, /if \(UNDER\.dark\) \{ arrivals3d\.step\(\); return; \}/);
});

// the few lines of the page that decide whether this computer gets the places below made ready by themselves, and whether they are at rest
function room(card, { kept = {}, roomy = true, grp = {}, now = 1e12 } = {}) {
  const from = page.indexOf('const SHARED = '), to = page.indexOf('function readyBelow('), gl = { RENDERER: 1, getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 2 }), getParameter: k => k === 2 ? card : '' }; assert.ok(from > 0 && to > from);
  return new Function('ROOMY', 'renderer', 'localStorage', 'UNDER', 'Date', page.slice(from, to) + 'return { roomy, tightCard, preparing, restBelow, done() { belowDone = true; }, ask() { readying = {}; } };')(roomy, { getContext: () => gl }, { getItem: k => kept[k] ?? null, setItem: (k, v) => { kept[k] = String(v); } }, { grp }, { now: () => now });
}

test('only a graphics card with memory of its own is given all the places below ahead of time, and one that ran full is not given them again', () => {
  for (const own of ['Intel(R) Arc(TM) A380 Graphics', 'Intel(R) Arc(TM) B580 Graphics', 'NVIDIA GeForce RTX 3060', 'NVIDIA GeForce GTX 1650', 'AMD Radeon RX 6600 XT', 'AMD Radeon(TM) Pro WX 3200', 'AMD Radeon VII']) assert.equal(room(`ANGLE (X, ${own} (0x0000) Direct3D11 vs_5_0 ps_5_0, D3D11)`).roomy(), true, own);
  for (const shared of ['Intel(R) UHD Graphics 730', 'Intel(R) HD Graphics 520', 'Intel(R) Iris(R) Xe Graphics', 'Intel(R) Arc(TM) Graphics', 'Intel(R) Arc(TM) 140V GPU (16GB)', 'AMD Radeon(TM) Graphics', 'AMD Radeon(TM) Vega 8 Graphics', 'AMD Radeon 780M Graphics', 'Apple M2', 'Microsoft Basic Render Driver', 'Google SwiftShader']) assert.equal(room(`ANGLE (X, ${shared} (0x0000) Direct3D11 vs_5_0 ps_5_0, D3D11)`).roomy(), false, shared);
  const kept = {}, first = room('NVIDIA GeForce GTX 1650', { kept }); assert.equal(first.roomy(), true); first.tightCard(); assert.equal(first.roomy(), false); assert.equal(first.preparing(), false); first.ask(); assert.equal(first.preparing(), true, 'the place asked for is still made');
  assert.equal(room('NVIDIA GeForce GTX 1650', { kept, now: 1e12 + 864e5 }).roomy(), false, 'the next day it is still known'); assert.equal(room('NVIDIA GeForce GTX 1650', { kept, now: 1e12 + 40 * 864e5 }).roomy(), true, 'after a month it is tried again');
  assert.equal(room('NVIDIA GeForce RTX 3060', { roomy: false }).roomy(), false);
  assert.match(page, /'webglcontextlost', \(\) => \{ try \{ if \(UNDER\.laid\) tightCard\(\); \} catch \{\} \}/); assert.match(page, /if \(up !== stood\) \{ stood = up; const gl = renderer\.getContext\(\); if \(gl\.getError\(\) === gl\.OUT_OF_MEMORY\) tightCard\(\); \}/);
});

test('once everything below is made it costs the campus nothing: the engine does not go through it until someone goes down', () => {
  const grp = {}, r = room('NVIDIA GeForce RTX 3060', { grp }); assert.equal(r.preparing(), true); r.done(); assert.equal(r.preparing(), false); r.restBelow(true); assert.equal(grp.matrixWorldAutoUpdate, false); r.restBelow(false); assert.equal(grp.matrixWorldAutoUpdate, true);
  assert.match(page, /if \(pumping\) return; if \(!preparing\(\)\) \{ restBelow\(!UNDER\.on\); return; \} restBelow\(false\); pumping = true;/); assert.match(page, /UNDER\.on = campusAbove\.away = !on; restBelow\(on && !preparing\(\)\);/);
  assert.match(read('lean.js'), /if \(o\.matrixWorldAutoUpdate === true \|\| force === true\) o\.updateMatrixWorld\(force\);/);
});

// makeBelow as it stands in the page, with places that take a set number of slices to build and then a while on the card
function below({ rows, shaft = null, target = { x: 0, z: 0 } }) {
  const from = page.indexOf('function makeBelow('), text = page.slice(from, page.indexOf('\n}\n', from) + 3), log = [], lit = { true: 0, false: 0 }; assert.ok(from > 0);
  const make = ([name, x, z, slices, card, more]) => ({ name, x, z, root: { name }, open: false, waits: false, left: slices, card, build() {}, ...more }), rock = make(['rock', 0, 0, 3, 2]), areas = rows.map(make), UNDER = { rock, areas, shaft, sky: areas.some(a => a.shaft), sheet: 'sheet', tab: 'tab' }, arrivals3d = {};
  const finish = (a, ms, inside) => { if (a.open) return true; if (a.build) { log.push(a.name); if (a.waits) return false; if (--a.left > 0) return false; a.build = null; } if (a.card-- > 0) return false; a.open = true; log.push(a.name + '!'); return true; };
  return { UNDER, arrivals3d, log, lit, makeBelow: new Function('UNDER', 'controls', 'arrivals3d', 'forBelow', 'finishUnderArea', 'shaftLit', 'performance', text + 'return makeBelow;')(UNDER, { target }, arrivals3d, a => log.push('ask ' + a.name), finish, (a, inside) => ++lit[inside] > 1, { now: () => 0 }) };
}
test('the places below are made in a good order, and one is built while the one before it is with the graphics card', () => {
  const w = below({ rows: [['far', 900, 0, 2, 3], ['shaft', 300, 0, 2, 3, { shaft: true }], ['near', 100, 0, 2, 3]] }); let n = 0; while (!w.makeBelow(8)) assert.ok(++n < 60); const first = name => w.log.indexOf(name);
  assert.ok(first('rock') < first('near') && first('near') < first('far') && first('far') < first('shaft'), w.log.join(' ')); assert.ok(first('near') < first('rock!'), 'the next is begun before the last has come'); assert.ok([w.UNDER.rock, ...w.UNDER.areas].every(a => a.open)); assert.ok(w.lit.true > 1 && w.lit.false > 1, 'the shaft is got ready both ways'); assert.ok(first('ask near') < first('near'), 'its files are asked for first');
  const v = below({ rows: [['near', 1, 0, 2, 1], ['picked', 999, 0, 2, 1]] }), picked = v.UNDER.areas[1]; v.makeBelow(8, [picked]); assert.equal(v.log.find(q => !q.startsWith('ask')), 'picked', 'whoever is waited for comes before all others'); assert.deepEqual(v.arrivals3d.first, ['sheet', picked.root]);
  const f = below({ rows: [['stuck', 1, 0, 2, 1, { waits: true }], ['other', 999, 0, 2, 1]] }); for (let i = 0; i < 20; i++) f.makeBelow(8); assert.ok(f.UNDER.areas[1].open && !f.UNDER.areas[0].open, 'one that waits for its file does not hold up the rest');
});
test('the rock comes out the same whoever is made first, and knows how far its roads are', () => {
  const said = Object.fromEntries([...(/const UNDER_FIRST = \{([^}]*)\}/.exec(page)[1]).matchAll(/'([^']+)': \[([^\]]+)\]/g)].map(m => [m[1], m[2].split(',').map(Number)]));
  for (const [place, file] of [['Grandloft Hall', 'underloft.js'], ['Archive of Unfinished Spells', 'archive-descent.js']]) { const m = /area\.x = (-?\d+); area\.z = (-?\d+); area\.view = (\d+);/.exec(read(file)); assert.deepEqual(said[place], m.slice(1).map(Number), file); }
  for (const f of readdirSync(here('.')).filter(f => f.endsWith('.js') && !['underloft.js', 'archive-descent.js'].includes(f))) assert.doesNotMatch(read(f), /\barea\.(?:x|z|view) = /, f + ' moves its place while it is built');
  // the squares the pieces of road are sorted into, against asking every piece
  const src = read('under-rock.js'), a = src.indexOf('  const REACH = '), text = src.slice(a, src.indexOf('  const height = ', a)); let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647, roads = Array.from({ length: 24 }, () => { let x = (r() - .5) * 4000, z = (r() - .5) * 4000, t = r() * 6.3; return { pts: Array.from({ length: 14 }, () => { t += (r() - .5) * .3; return [x += Math.cos(t) * 18, z += Math.sin(t) * 18]; }) }; });
  const near = new Function('roads', text + 'return near;')(roads), all = (x, z) => { let b = 1e9; for (const { pts } of roads) for (let i = 0; i + 1 < pts.length; i++) { const [ax, az] = pts[i], ex = pts[i + 1][0] - ax, ez = pts[i + 1][1] - az, u = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez))); b = Math.min(b, Math.hypot(ax + ex * u - x, az + ez * u - z)); } return b; };
  let close = 0; for (let i = 0; i < 4000; i++) { const p = roads[i % 24].pts[i % 14], x = p[0] + (r() - .5) * 120, z = p[1] + (r() - .5) * 120, d = all(x, z), n = near(x, z); if (d < 34) { close++; assert.equal(n, d); } else assert.ok(n >= 34); } assert.ok(close > 1000);
  for (const [, k] of src.matchAll(/near\([^()]*\) < (\d+)/g)) assert.ok(+k <= 34); assert.match(src, /ss\(11, 33, near\(x, z\)\)/);
});

test('the opening picture hides everything that arrives, and goes at the first touch', () => {
  assert.match(page, /quiet = comingIn \|\| shadersLeft \|\| arrivals3d\.waiting \? 0 : quiet \+ 1/); assert.match(page, /hands = \['pointerdown', 'wheel', 'keydown', 'touchstart'\]/); assert.match(page, /performance\.now\(\) - from > 4000\) lift\(\)/);
  for (const p of page.matchAll(/images\/(opening-[a-z]+-\d+\.webp)/g)) assert.ok(existsSync(here('images/' + p[1])), p[1]);
});
