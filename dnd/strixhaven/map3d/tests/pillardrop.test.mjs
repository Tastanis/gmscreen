import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const between = (file, start, end) => {
  const source = read(file), a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a !== -1 && b > a, 'Missing map section ' + start);
  return source.slice(a, b).replaceAll('export function ', 'function ');
};

test('Pillardrop cards and excavation have disjoint hit areas, including after hover', () => {
  const labels = new Set();
  const gradient = () => ({ addColorStop() {} });
  const ctx = new Proxy({
    createRadialGradient: gradient, createLinearGradient: gradient,
    fillText: label => labels.add(label)
  }, { get: (obj, key) => obj[key] ?? (() => {}) });
  const tab = { tex: {}, cv: { width: 1120, height: 800, getContext: () => ctx } };
  const { doors, draw } = vm.runInNewContext([
    between('index.php', 'const PD_DOORS =', 'let PDG'),
    between('deep-relief.js', 'export function seed(', 'const up='),
    between('shaft-stone.js', 'function engraving(', 'export function landingRails('),
    '({ doors: PD_DOORS, draw: hover => directory(tab, PD_DOORS, hover) })'
  ].join('\n'), { tab, pi: Math.PI, TAU: 2 * Math.PI, sin: Math.sin, cos: Math.cos });
  assert.equal(doors.find(d => d.world === 'pyramid').n, '149');
  assert.equal(doors.find(d => d.world === 'mausoleum').n, '75');
  assert.equal(doors.find(d => d.world === 'medpilis').n, '214');
  assert.equal(new Set(doors.map(d => d.n)).size, doors.length);
  draw(-1);
  const boxes = tab.rows;
  assert.equal(boxes.length, doors.length + 1);
  for (const door of doors) assert.ok(labels.has(door.n));
  for (const [i, [y1, y2, x1, x2]] of boxes.entries()) {
    assert.ok(0 < y1 && y1 < y2 && y2 < tab.cv.height && 0 < x1 && x1 < x2 && x2 < tab.cv.width);
    for (const [a, b, l, r] of boxes.slice(i + 1)) assert.ok(y2 < a || b < y1 || x2 < l || r < x1);
    draw(i);
    assert.deepEqual(tab.rows, boxes);
  }
});

test('the estate model ships with all three cutaways, scenery and embedded images', () => {
  const glb = fs.readFileSync(new URL('../medpilis/estate.glb', import.meta.url));
  assert.equal(glb.toString('ascii', 0, 4), 'glTF');
  assert.equal(glb.readUInt32LE(8), glb.byteLength);
  const model = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  for (const level of ['level-0', 'level-3', 'level-6', 'scenery']) {
    assert.ok(model.nodes.find(n => n.name === level)?.children.length, level);
  }
  assert.ok(model.images.length && model.images.every(img => img.uri == null && model.bufferViews[img.bufferView]));
  assert.ok(model.buffers.every(buffer => !buffer.uri));
});

// Isolate asynchronous loading from WebGL. The real decoder can finish well
// after the player leaves the shaft and the fetch has already completed.
function portal(fetch, decode, three = {}) {
  let installs = 0;
  const source = read('deep-house.js').slice(read('deep-house.js').indexOf('export function estatePortal'))
    .replace('export function', 'function')
    .replace("import('./medpilis.js?v=2')", 'moduleStub')
    .replace('import.meta.url', "'https://example.invalid/map3d/deep-house.js'");
  const make = vm.runInNewContext(source + '\nestatePortal', {
    T: { Fog: class {}, ...three }, moduleStub: { install() { installs++; } }, fetch, URL, AbortController,
    console: { warn() {} }
  });
  const group = {
    nodes: [], removeFromParent() {}, clear() { this.nodes = []; },
    add(node) { this.nodes.push(node); }, traverse(fn) { this.nodes.forEach(fn); }, updateMatrixWorld() {}
  };
  const world = make({ grp: group, centre: { set() {} } }, {
    chosen: () => false, loader: () => ({ parseAsync: decode })
  });
  return { world, installs: () => installs };
}
const response = { ok: true, arrayBuffer: async () => new ArrayBuffer(4) };

test('approach and click share one download and a failed download can be retried', async () => {
  let downloads = 0;
  const { world, installs } = portal(async () => ++downloads === 1 ? { ok: false, status: 503 } : response, () => ({}));
  assert.equal(world.load(), world.pending);
  assert.equal(await world.pending, false);
  assert.equal(world.failed, true);
  const next = world.load();
  assert.equal(world.load(), next);
  assert.equal(await next, true);
  assert.equal(world.ready, true);
  world.load();
  assert.equal(downloads, 2);
  assert.equal(installs(), 1);
  world.close();
});

test('leaving during decode releases late geometry without installing a hidden world', async () => {
  let resolve, started, signal, released = 0;
  const ready = new Promise(r => { started = r; });
  const { world, installs } = portal(async (url, options) => { signal = options.signal; return response; },
    () => new Promise(r => { resolve = r; started(); }));
  await ready;
  const pending = world.pending;
  world.close();
  assert.equal(signal.aborted, true);
  resolve({ scene: { geometry: { dispose() { released++; } } } });
  assert.equal(await pending, false);
  assert.equal(installs(), 0);
  assert.equal(released, 1);
  assert.equal(world.grp.nodes.length, 0);
});

test('the estate shadow sampler is local to one visit and disposed once when leaving', async () => {
  let released = 0, closed = 0;
  const three = {
    RGBADepthPacking: 3201,
    MeshDepthMaterial: class {
      constructor({ depthPacking }) { assert.equal(depthPacking, 3201); }
      dispose() { released++; }
    }
  };
  const map = { isTexture: true, image: { close() { closed++; } }, dispose() {} };
  const mesh = alphaTest => ({
    isMesh: true, castShadow: true, layers: { set() {} },
    material: { map, alphaTest, dispose() {} }
  });
  const { world } = portal(async () => response, () => ({}), three);
  const a = mesh(0), b = mesh(0), cutout = mesh(.5);
  world.grp.nodes.push(a, b, cutout);
  assert.equal(await world.pending, true);
  assert.ok(a.customDepthMaterial instanceof three.MeshDepthMaterial);
  assert.equal(b.customDepthMaterial, a.customDepthMaterial);
  assert.equal(cutout.customDepthMaterial, undefined);
  world.close();
  assert.equal(released, 1);
  assert.equal(closed, 1);
});
