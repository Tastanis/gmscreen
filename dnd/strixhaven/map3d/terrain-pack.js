// The ground, ready made, so nobody's browser has to sculpt it (that takes the better part of a minute). tools/pack-ground.py makes the
// files out of the full samples. A sculpt that has moved on since is noticed by the page (`groundKept` in index.php), which then makes its own.
const files = { 880: 'ground-880-1.bin.gz', 480: 'ground-480-1.bin.gz' };

export async function loadPackedTerrain(nx, nz, dx, dz) {
  if (!files[nx] || typeof DecompressionStream === 'undefined') return null;
  try {
    const file = new URL('./terrain/' + files[nx], import.meta.url).href, at = globalThis.fresh?.(file) ?? file;
    const response = await fetch(at).catch(() => fetch(at, { cache: 'reload' }));   // a line that dropped out gets a second try: sculpting takes far longer
    if (!response.ok) return null;
    const blob = new Blob([await response.arrayBuffer()]), magic = new Uint8Array(await blob.slice(0, 2).arrayBuffer());   // read whole first: Chrome loses a file asked for early (keep.php) when it is taken as a blob while still on its way
    return unpackGround(magic[0] === 31 && magic[1] === 139
      ? await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      : await blob.arrayBuffer(), nx, nz, dx, dz);   // a host may already have undone the packing
  } catch (e) { console.warn('No ready-made ground', e); return null; }
}

export function unpackGround(buffer, nx, nz, dx, dz) {
  const n = nx * nz, head = new DataView(buffer);
  if (buffer.byteLength !== 20 + n * 17 || head.getUint32(0) !== 0x53585432 || head.getUint32(4, true) !== nx || head.getUint32(8, true) !== nz) return null;
  const from = new Uint8Array(buffer, 20);
  let at = 0;
  // each point is what its three finished neighbours lead one to expect, and a little more
  function plane(q, third = 0) {   // heights have a third byte: a cliff is a long step
    const low = at, high = at + n, top = at + 2 * n; at += (third ? 3 : 2) * n;
    for (let j = 0, k = 0; j < nz; j++) {
      let left = 0, corner = 0;
      for (let i = 0; i < nx; i++, k++) {
        const z = from[low + k] | from[high + k] << 8 | (third && from[top + k] << 16), d = z & 1 ? -(z + 1 >> 1) : z >> 1;
        let hope;
        if (j === 0) hope = left;
        else {
          const up = q[k - nx];
          if (i === 0) hope = up;
          else { const least = left < up ? left : up, most = left < up ? up : left; hope = corner >= most ? least : corner <= least ? most : left + up - corner; }
          corner = up;
        }
        q[k] = left = hope + d;
      }
    }
    return q;
  }
  const q = plane(new Int32Array(n), 1), H = new Float32Array(n), col = new Float32Array(n * 3), mat = new Float32Array(n * 4), nor = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) H[k] = q[k] / 256;
  const green = plane(new Int32Array(n));
  const tone = (c, base) => { for (let k = 0, w = c; k < n; k++, w += 3) { const v = (base ? q[k] + base[k] : green[k]) / 1023; col[w] = v * v; } };
  tone(1, null); plane(q); tone(0, green); plane(q); tone(2, green);
  for (let c = 0; c < 4; c++) { plane(q); for (let k = 0, w = c; k < n; k++, w += 4) mat[w] = q[k] / 1024; }
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
    const sx = (H[i < nx - 1 ? k + 1 : k] - H[i ? k - 1 : k]) / (2 * dx), sz = (H[j < nz - 1 ? k + nx : k] - H[j ? k - nx : k]) / (2 * dz), il = 1 / Math.sqrt(sx * sx + 1 + sz * sz);
    nor[3 * k] = -sx * il; nor[3 * k + 1] = il; nor[3 * k + 2] = -sz * il;
  }
  return { H, col, mat, nor, hmax: head.getFloat64(12, true) };
}
