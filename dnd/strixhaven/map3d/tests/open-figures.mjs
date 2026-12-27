// for the tests: a file of figures opened from the disk, pictures left out
import { readFileSync } from 'node:fs';
globalThis.createImageBitmap ??= async () => ({ width: 4, height: 4, close() {} });
const net = globalThis.fetch; globalThis.fetch = (u, o) => String(u).startsWith('file:') ? Promise.resolve(new Response(readFileSync(new URL(u)))) : net(u, o);
export async function opened(file) { const { fetchFigures } = await import('../figures.js?v=1'), c = fetchFigures(file); while (c.book === null) await new Promise(r => setTimeout(r, 5)); return c.book; }
// the corners of one figure, with the bone each hangs on most
export function corners(book, name) { const f = book.list.figs.find(q => q.name === name), B = new Uint8Array(book.geo, f.at), n = f.n, p = new Float32Array(n * 3), bone = new Uint8Array(n); for (let j = 0; j < 3; j++) { let v = 0; for (let i = 0; i < n; i++) { v = v + (B[2 * n * j + i] | B[2 * n * j + n + i] << 8) & 65535; p[3 * i + j] = f.lo[j] + v * f.step; } } for (let i = 0; i < n; i++) bone[i] = B[14 * n + i]; return { f, p, bone }; }
