// An ability that destroys pieces of the map (Brandon, November 26, 2026: "when he clicks on it, it could expose all
// the breakable walls that are visible around him and he can click x amount to destroy"): Return to Formlessness, the
// opening Motivate Earth makes, Instantaneous Excavation's holes, the ground Maw of Earth drops.
//
// What can break is the same list a push through a wall or the Director's Break tool works from: standing breakable
// walls and objects, squares of breakable floor plates, cubes of summoned walls. The server says which are in reach
// (api/v2/ability-break.php, as outlines: what a piece is made of stays the Director's to know), the user picks on the
// board or from the list in the window, and the server breaks them. Creatures on a broken floor square drop
// (wall-prototype.js, on the Director's page).
import { thingAt } from './break-tool.mjs';

const ENDPOINT = '/dnd/vtt/api/v2/ability-break.php';
const WORDS = { wall: 'wall', cube: 'wall block', floor: 'floor square' };

/** The server's pieces as the picker and thingAt (break-tool.mjs) read them. Pure. */
export function offerThings(list) {
  return (Array.isArray(list) ? list : []).filter((thing) => thing && typeof thing.key === 'string' && Array.isArray(thing.ids) && thing.ids.length && Array.isArray(thing.box)).map((thing) => {
    const [left, top, right, bottom] = thing.box.map(Number);
    const box = { left, top, right, bottom };
    const corners = [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
    const square = thing.kind === 'floor' || thing.kind === 'cube';
    const lines = square ? corners.map((p, i) => [p, corners[(i + 1) % 4]])
      : (thing.lines || []).map(([a, b]) => [{ x: Number(a[0]), y: Number(a[1]) }, { x: Number(b[0]), y: Number(b[1]) }]);
    const cube = /^group:template-cube:(.+):(-?\d+,-?\d+,\d+)$/.exec(thing.key);
    const base = Number(thing.base) || 0, height = Number(thing.height) || 0;
    return {
      key: thing.key, kind: WORDS[thing.kind] ? thing.kind : 'wall', ids: thing.ids.map(String), box, lines,
      // thingAt: a square only counts with the pointer inside it; an object closes round on itself.
      closed: square || lines.length >= 3, ...(thing.kind === 'floor' ? { plate: true } : {}),
      ...(cube ? { templateId: cube[1], cubeKey: cube[2] } : {}),
      baseMode: thing.baseMode === 'fixed' ? 'fixed' : 'terrain', base, top: base + height,
      // Where stacked floors are told apart by the height clicked (thingAt's `height`).
      ...(thing.baseMode === 'fixed' ? { height: base + height } : {}),
    };
  });
}

/** How many may be picked: a number, or every piece for "all". */
export function pickLimit(count, things) {
  if (String(count).toLowerCase() === 'all') return things.length;
  return Math.max(1, Math.min(things.length, Number.parseInt(count, 10) || 1));
}

/** A click on a piece: picked ones are let go; a new one is taken while there is room (with room for one, it replaces). */
export function togglePick(picked, key, limit) {
  if (picked.includes(key)) return picked.filter((k) => k !== key);
  if (limit <= 1) return [key];
  return picked.length < limit ? [...picked, key] : picked;
}

/** The wall ids, floor squares and cube sides to break for what was picked. */
export function breakIds(things, picked) {
  const wanted = new Set(picked);
  return things.filter((thing) => wanted.has(thing.key)).flatMap((thing) => thing.ids);
}

/** "Floor square at 6, 1", "Wall at 3, 0". */
export function thingName(thing) {
  const word = WORDS[thing.kind] || 'wall';
  return `${word[0].toUpperCase()}${word.slice(1)} at ${Math.floor(thing.box.left)}, ${Math.floor(thing.box.top)}`;
}

/** "2 walls and 1 floor square", for the chat line. */
export function brokenSummary(things, picked) {
  const wanted = new Set(picked), counts = {};
  for (const thing of things) if (wanted.has(thing.key)) counts[thing.kind] = (counts[thing.kind] || 0) + 1;
  const parts = Object.entries(counts).map(([kind, n]) => `${n} ${WORDS[kind] || 'wall'}${n === 1 ? '' : 's'}`);
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** The outlines for the 3D board: in reach (amber), under the pointer (white), picked (green). */
export function overlayLines(things, picked, hoverKey, groundAt = () => 0) {
  const wanted = new Set(picked), list = [];
  for (const thing of things) {
    const color = wanted.has(thing.key) ? '#4ade80' : thing.key === hoverKey ? '#ffffff' : '#f5b84a';
    for (const [a, b] of thing.lines) {
      let lift = 0;
      if (thing.baseMode !== 'fixed') { try { lift = Number(groundAt((a.x + b.x) / 2, (a.y + b.y) / 2)) || 0; } catch { lift = 0; } }
      const heights = thing.top > thing.base ? [thing.top + lift, thing.base + lift] : [thing.base + lift];
      for (const z of heights) list.push({ kind: 'line', points: [{ x: a.x, y: a.y, z: z + 0.03 }, { x: b.x, y: b.y, z: z + 0.03 }], color, opacity: 1, dash: null });
    }
  }
  return list;
}

async function post(body, fetchRef) {
  const response = await fetchRef(ENDPOINT, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) throw new Error(data.error || 'The map could not be asked.');
  return data.result;
}

/** What could break near these squares. */
export async function breakOffer({ sceneId, origin, within = 1, what = 'any' }, { fetchRef = typeof fetch === 'undefined' ? null : fetch } = {}) {
  if (!fetchRef || !sceneId || !origin) return [];
  const result = await post({ offer: true, sceneId, origin: { column: origin.column, row: origin.row, width: origin.width || 1, height: origin.height || 1 }, within, what }, fetchRef);
  return offerThings(result?.things);
}

/** Breaks these pieces. */
export async function breakPieces({ sceneId, ids, operationId, unreduced = [] }, { fetchRef = typeof fetch === 'undefined' ? null : fetch } = {}) {
  if (!fetchRef || !sceneId || !ids?.length) return { broke: false };
  return post({ sceneId, ids, operationId, ...(unreduced.length ? { unreduced } : {}) }, fetchRef);
}

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

/**
 * The window and the outlines. Resolves with the keys picked (maybe none), or null when it was cancelled.
 * `things` come from breakOffer. Clicks on the 3D board pick; the list in the window does too (and is the only way
 * on the flat board).
 */
export function openBreakPicker({ things, count = 1, title = 'Destroy', doc = document, win = window } = {}) {
  return new Promise((resolve) => {
    const limit = pickLimit(count, things);
    let picked = [], hoverKey = null, done = false;
    const board = doc.querySelector('#vtt-board-canvas');
    const view = () => (win.vtt3d?.active ? win.vtt3d : null);
    // The ground under a point given in squares (a wall that follows the terrain is outlined at its real height).
    const groundAt = (x, y) => {
      const grid = win.vtt3dBridge?.getContext?.()?.view || {};
      const size = Number(grid.gridSize) || 64, offsets = grid.gridOffsets || {};
      return win.terrainPrototype?.heightAt?.((Number(offsets.left) || 0) + x * size, (Number(offsets.top) || 0) + y * size) ?? 0;
    };
    const host = doc.createElement('div');
    host.className = 'vtt-automation-picker-prompt vtt-ability-break';
    host.innerHTML = `
      <div class="dice-modal dice-modal--vtt vtt-automation-picker-prompt__modal" role="dialog" aria-label="${escapeHtml(title)}">
        <div class="dice-modal-header vtt-automation-picker-prompt__header"><div class="dice-modal-heading-group"><h2 class="dice-modal-title">${escapeHtml(title)}</h2></div></div>
        <div class="vtt-automation-picker-prompt__body">
          <p data-break-count></p>
          <div class="vtt-ability-break__list" data-break-list></div>
          <div class="vtt-automation-picker-prompt__actions">
            <button type="button" data-automation-target-skip data-break-cancel>Cancel</button>
            <button type="button" data-automation-target-done data-break-done>Destroy</button>
          </div>
        </div>
      </div>`;
    const modal = host.querySelector('.vtt-automation-picker-prompt__modal');
    const countLine = host.querySelector('[data-break-count]');
    const listBox = host.querySelector('[data-break-list]');
    const doneButton = host.querySelector('[data-break-done]');

    function draw() {
      countLine.textContent = `Click what to destroy: ${picked.length} of ${limit} picked. Outlined on the map: what can break in reach.`;
      doneButton.disabled = !picked.length;
      listBox.innerHTML = things.slice(0, 60).map((thing) => `<button type="button" data-break-key="${escapeHtml(thing.key)}" aria-pressed="${picked.includes(thing.key)}">${escapeHtml(thingName(thing))}</button>`).join('')
        + (things.length > 60 ? `<span>and ${things.length - 60} more on the map</span>` : '');
      view()?.setOverlay?.('ability-break', overlayLines(things, picked, hoverKey, groundAt));
    }

    function thingUnder(event) {
      const cube = win.vtt3dLayers?.templates?.cubeAt?.(event.clientX, event.clientY);
      if (cube) return things.find((t) => t.templateId === cube.templateId && t.cubeKey === cube.key) ?? null;
      const hit = view()?.clientToMap?.(event.clientX, event.clientY);
      return thingAt(things.filter((t) => !t.templateId), hit?.squares ? { ...hit.squares, z: hit.height } : null);
    }
    const stop = (event) => { event.preventDefault(); event.stopImmediatePropagation(); };
    const onMove = (event) => { const key = thingUnder(event)?.key ?? null; if (key !== hoverKey) { hoverKey = key; if (board) board.style.cursor = key ? 'pointer' : ''; draw(); } };
    const onDown = (event) => { if (event.button !== 0) return; const thing = thingUnder(event); if (!thing) return; stop(event); picked = togglePick(picked, thing.key, limit); draw(); };
    const onSwallow = (event) => { if (event.button === 0 && thingUnder(event)) stop(event); };
    const onKey = (event) => { if (event.key === 'Escape') { stop(event); finish(null); } };

    function finish(result) {
      if (done) return;
      done = true;
      board?.removeEventListener('pointermove', onMove, true);
      board?.removeEventListener('pointerdown', onDown, true);
      for (const type of ['pointerup', 'click', 'dblclick']) board?.removeEventListener(type, onSwallow, true);
      doc.removeEventListener('keydown', onKey, true);
      if (board) board.style.cursor = '';
      view()?.setOverlay?.('ability-break', []);
      host.remove();
      resolve(result);
    }

    listBox.addEventListener('click', (event) => {
      const key = event.target.closest?.('[data-break-key]')?.dataset.breakKey;
      if (key) { picked = togglePick(picked, key, limit); draw(); }
    });
    host.querySelector('[data-break-cancel]').addEventListener('click', () => finish(null));
    doneButton.addEventListener('click', () => finish(picked));
    board?.addEventListener('pointermove', onMove, true);
    board?.addEventListener('pointerdown', onDown, true);
    for (const type of ['pointerup', 'click', 'dblclick']) board?.addEventListener(type, onSwallow, true);
    doc.addEventListener('keydown', onKey, true);
    doc.body.appendChild(host);
    win.vttPopupSpot?.place?.(modal);
    draw();
  });
}
