// The islands of the Zephyr Columns are cut from the violet stone of the land below them, with grass only in patches
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { registerHooks } from 'node:module';
const three = new URL('../lib/three/build/three.module.js', import.meta.url).href;
registerHooks({ resolve(name, context, next) { return name === 'three' ? { url: three, shortCircuit: true } : next(name, context); } });
const T = await import(three), { IslandStone } = await import('../prismari-stone.js'), town = readFileSync(new URL('../zephyr-columns.js', import.meta.url), 'utf8'), page = readFileSync(new URL('../index.php', import.meta.url), 'utf8');
const { sin, cos, PI, hypot } = Math, seeded = a => () => { a = a * 16807 % 2147483647; return a / 2147483647; };

test('an island is one closed body of that stone, thick at the top and hanging down in teeth', () => {
  const noise = { value: null }, time = { value: 0 }, s = new IslandStone(noise, time, seeded(7)), n = 34, rings = Array.from({ length: 15 }, (_, j) => j / 14);
  s.body(rings.map(t => Array.from({ length: n }, (_, i) => [cos(i / n * 2 * PI) * 40 * (1 - t * .8), -t * 50, sin(i / n * 2 * PI) * 40 * (1 - t * .8)])), n, 15); s.fang(3, -40, 2, 5, 22, [0, 0], .7);
  const g = new T.Group(); s.mount(g, 'an island'); const m = g.children[0]; assert.equal(g.children.length, 1); const p = m.geometry.attributes.position; assert.ok(p.count > 400 && m.geometry.index.count / 3 < 6000); for (const v of p.array) assert.ok(Number.isFinite(v)); m.geometry.computeBoundingBox(); assert.ok(m.geometry.boundingBox.min.y < -50 && hypot(m.geometry.boundingBox.max.x, 0) > 35);
  assert.equal(m.material.customProgramCacheKey(), 'prismari-afloat-v1', 'the grain goes with the island when it rises and sinks');
});

test('the same stone as the land below, and the land itself unchanged', () => { const stone = readFileSync(new URL('../prismari-stone.js', import.meta.url), 'utf8'); assert.equal(stone.match(/function stoneMaterial\(/g).length, 1, 'one stone for both'); assert.match(stone, /'prismari-afloat-v1':'prismari-fluting-v1'/); assert.match(stone, /afloat=false/); assert.match(page, /noise: ?U\.uNoise, ?time: ?U\.uTime/); });

test('no green cap: the ground up there is stone, with patches of grass between the houses', () => { assert.doesNotMatch(town, /688344/); assert.match(town, /new IslandStone\(/); assert.match(town, /hanging porphyry/); assert.match(town, /green\(/); });
