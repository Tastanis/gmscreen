import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as T from '../lib/three/build/three.module.js';

const loader = registerHooks({ resolve(id, ctx, next) { if (id === 'three') return { url: new URL('../lib/three/build/three.module.js', import.meta.url).href, shortCircuit: true }; return next(id, ctx); } });
const { quickShapes } = await import('../quick-shapes.js'), { beats, thrifty, settle } = await import('../lean.js');
loader.deregister();

const was = quickShapes(), shapes = () => { const odd = new T.BufferGeometry(); odd.setAttribute('position', new T.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0]), 3)); odd.setIndex([0, 1, 2, 2, 2, 1, 0, 3, 4, 3, 3, 3]);
  return [new T.TorusKnotGeometry(7, 2, 90, 9), new T.BoxGeometry(3, 1, 9).toNonIndexed(), new T.SphereGeometry(5, 21, 13), new T.LatheGeometry([[0, 0], [3, 1], [2, 5]].map(p => new T.Vector2(...p)), 17), odd]; };
const same = (a, b, what) => assert.deepEqual(new Uint32Array(new Float32Array(a).buffer), new Uint32Array(new Float32Array(b).buffer), what);

test('the quicker shape sums give the engine\'s own answers to the last bit', () => {
  const m = new T.Matrix4().compose(new T.Vector3(31.7, -4.2, 910.3), new T.Quaternion(.3, -.2, .77, .1).normalize(), new T.Vector3(1.3, .4, -2.2)), n = new T.Matrix3().getNormalMatrix(m);
  shapes().forEach((g, k) => { const a = g.clone(), b = g.clone();
    a.attributes.position.applyMatrix4(m); was.matrix.call(b.attributes.position, m); same(a.attributes.position.array, b.attributes.position.array, 'moved ' + k);
    if (g.attributes.normal) { a.attributes.normal.applyNormalMatrix(n); was.normal.call(b.attributes.normal, n); same(a.attributes.normal.array, b.attributes.normal.array, 'turned ' + k); a.attributes.normal.transformDirection(m); was.turn.call(b.attributes.normal, m); same(a.attributes.normal.array, b.attributes.normal.array, 'pointed ' + k); }
    for (const fresh of [false, true]) { if (fresh) { a.deleteAttribute('normal'); b.deleteAttribute('normal'); } a.computeVertexNormals(); was.normals.call(b); same(a.attributes.normal.array, b.attributes.normal.array, 'shaded ' + k); }
    a.boundingSphere = b.boundingSphere = null; a.computeBoundingSphere(); was.sphere.call(b); assert.deepEqual(a.boundingSphere, b.boundingSphere); assert.deepEqual(new T.Box3().setFromBufferAttribute(a.attributes.position), was.box.call(new T.Box3(), b.attributes.position)); });
  const packed = new T.BufferAttribute(new Int16Array([32767, 0, 0, 0, -32767, 0]), 3, true), p2 = packed.clone(); packed.applyNormalMatrix(n); was.normal.call(p2, n); assert.deepEqual(packed.array, p2.array, 'packed shapes go the engine\'s own way');
});

test('every picture is drawn on screens up to about 110 Hz, every second one above, and a slow stretch changes nothing', () => {
  for (const [hz, want] of [[30, 30], [50, 50], [60, 60], [75, 75], [90, 90], [100, 100], [120, 60], [144, 72], [165, 82.5]]) { const beat = beats(); let last = 0, drawn = 0; for (let i = 1; i <= hz * 20; i++) { const now = i * 1000 / hz, b = beat(now); if (now - last < b.gap - Math.min(3, b.one / 2)) continue; last = now; if (i > hz * 4) drawn++; } assert.ok(Math.abs(drawn / 16 - want) < 1.5, `${hz} Hz drew ${drawn / 16}`); }
  const beat = beats(); let b; for (let i = 1; i < 200; i++) b = beat(i * 50); assert.ok(b.gap < 18, 'a map running slowly still draws whenever it can');
});

test('a light that adds nothing is left out, and the lighting is otherwise the engine\'s own', () => {
  const before = T.ShaderChunk.lights_fragment_begin; thrifty(); const after = T.ShaderChunk.lights_fragment_begin; assert.notEqual(after, before);
  const back = after.replace(/\n#if ! defined\( USE_CLEARCOAT \)[\s\S]*?#endif\n/g, '').replace(/if \( directLight\.visible \) \{ (RE_Direct\([^;]*;) \}/g, '$1'); assert.equal(back, before);
});

test('what has not moved is not worked out again, and what has moved is', () => {
  settle(); const a = new T.Object3D(), b = new T.Object3D(), c = new T.Object3D(); a.add(b); b.add(c); c.position.set(1, 2, 3); a.updateMatrixWorld(); assert.deepEqual(new T.Vector3().setFromMatrixPosition(c.matrixWorld).toArray(), [1, 2, 3]);
  a.position.x = 10; a.updateMatrixWorld(); assert.equal(c.matrixWorld.elements[12], 11); b.rotation.y = Math.PI; a.updateMatrixWorld(); assert.ok(Math.abs(c.matrixWorld.elements[12] - 9) < 1e-9); const d = new T.Object3D(); d.position.x = 100; a.updateMatrixWorld(); d.add(b); d.updateMatrixWorld(); assert.ok(Math.abs(c.matrixWorld.elements[12] - 99) < 1e-9, 'given another parent');
  c.position.x = 5; c.updateWorldMatrix(true, false); assert.ok(Math.abs(c.matrixWorld.elements[12] - 95) < 1e-9);
});
