// The map builds some thousands of buildings as it opens, and the engine works on their points one at a time through three or four little functions each. These do the same sums, in the same order and
// to the last bit (tests/lean.test.mjs holds them to it), straight on the arrays. Anything out of the ordinary (packed, interleaved, morphing shapes) goes the engine's own way
import { Box3, BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three';

const plain = a => a && a.isBufferAttribute === true && !a.isInterleavedBufferAttribute && a.itemSize === 3 && a.normalized !== true && a.array instanceof Float32Array && a.array.length >= a.count * 3;

export function quickShapes() {
  const A = BufferAttribute.prototype, G = BufferGeometry.prototype, B = Box3.prototype, was = { matrix: A.applyMatrix4, normal: A.applyNormalMatrix, turn: A.transformDirection, box: B.setFromBufferAttribute, sphere: G.computeBoundingSphere, normals: G.computeVertexNormals, unit: G.normalizeNormals };
  if (A.applyMatrix4.quick) return;

  A.applyMatrix4 = function (m) {
    if (!plain(this)) return was.matrix.call(this, m); const p = this.array, e = m.elements, e0 = e[0], e1 = e[1], e2 = e[2], e3 = e[3], e4 = e[4], e5 = e[5], e6 = e[6], e7 = e[7], e8 = e[8], e9 = e[9], e10 = e[10], e11 = e[11], e12 = e[12], e13 = e[13], e14 = e[14], e15 = e[15];
    for (let i = 0, l = this.count * 3; i < l; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2], w = 1 / (e3 * x + e7 * y + e11 * z + e15); p[i] = (e0 * x + e4 * y + e8 * z + e12) * w; p[i + 1] = (e1 * x + e5 * y + e9 * z + e13) * w; p[i + 2] = (e2 * x + e6 * y + e10 * z + e14) * w; } return this;
  }; A.applyMatrix4.quick = true;
  const turn = (p, l, a, b, c, d, e, f, g, h, k) => { for (let i = 0; i < l; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2], X = a * x + b * y + c * z, Y = d * x + e * y + f * z, Z = g * x + h * y + k * z, n = 1 / (Math.sqrt(X * X + Y * Y + Z * Z) || 1); p[i] = X * n; p[i + 1] = Y * n; p[i + 2] = Z * n; } };
  A.applyNormalMatrix = function (m) { if (!plain(this)) return was.normal.call(this, m); const e = m.elements; turn(this.array, this.count * 3, e[0], e[3], e[6], e[1], e[4], e[7], e[2], e[5], e[8]); return this; };
  A.transformDirection = function (m) { if (!plain(this)) return was.turn.call(this, m); const e = m.elements; turn(this.array, this.count * 3, e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]); return this; };

  B.setFromBufferAttribute = function (a) {
    if (!plain(a)) return was.box.call(this, a); const p = a.array; let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0, l = a.count * 3; i < l; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z); }
    this.min.set(x0, y0, z0); this.max.set(x1, y1, z1); return this;
  };
  const box = new Box3();
  G.computeBoundingSphere = function () {
    const a = this.attributes.position; if (!plain(a) || this.morphAttributes.position) return was.sphere.call(this); if (this.boundingSphere === null) this.boundingSphere = new Sphere(); const c = this.boundingSphere.center; box.setFromBufferAttribute(a).getCenter(c);
    const p = a.array, cx = c.x, cy = c.y, cz = c.z; let most = 0; for (let i = 0, l = a.count * 3; i < l; i += 3) { const x = cx - p[i], y = cy - p[i + 1], z = cz - p[i + 2]; most = Math.max(most, x * x + y * y + z * z); }
    this.boundingSphere.radius = Math.sqrt(most); if (isNaN(this.boundingSphere.radius)) was.sphere.call(this);
  };
  G.normalizeNormals = function () { const a = this.attributes.normal; if (!plain(a)) return was.unit.call(this); const p = a.array; for (let i = 0, l = a.count * 3; i < l; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2], n = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); p[i] = x * n; p[i + 1] = y * n; p[i + 2] = z * n; } };
  G.computeVertexNormals = function () {
    const a = this.attributes.position, had = this.attributes.normal; if (!plain(a) || had && !plain(had)) return was.normals.call(this); const p = a.array; let N = had; if (!N) this.setAttribute('normal', N = new BufferAttribute(new Float32Array(a.count * 3), 3)); else N.array.fill(0, 0, N.count * 3);
    const n = N.array, I = this.index && this.index.array, l = I ? this.index.count : a.count;
    for (let i = 0; i < l; i += 3) {
      const A = (I ? I[i] : i) * 3, B = (I ? I[i + 1] : i + 1) * 3, C = (I ? I[i + 2] : i + 2) * 3, bx = p[B], by = p[B + 1], bz = p[B + 2], cx = p[C] - bx, cy = p[C + 1] - by, cz = p[C + 2] - bz, ax = p[A] - bx, ay = p[A + 1] - by, az = p[A + 2] - bz, x = cy * az - cz * ay, y = cz * ax - cx * az, z = cx * ay - cy * ax;
      if (I) { const a0 = n[A] + x, a1 = n[A + 1] + y, a2 = n[A + 2] + z, b0 = n[B] + x, b1 = n[B + 1] + y, b2 = n[B + 2] + z, c0 = n[C] + x, c1 = n[C + 1] + y, c2 = n[C + 2] + z; n[A] = a0; n[A + 1] = a1; n[A + 2] = a2; n[B] = b0; n[B + 1] = b1; n[B + 2] = b2; n[C] = c0; n[C + 1] = c1; n[C + 2] = c2; }
      else { n[A] = n[B] = n[C] = x; n[A + 1] = n[B + 1] = n[C + 1] = y; n[A + 2] = n[B + 2] = n[C + 2] = z; }
    }
    this.normalizeNormals(); N.needsUpdate = true;
  };
  return was;
}
