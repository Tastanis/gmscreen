// The Director's Break tool (Brandon, November 10, 2026: "in the map edits tools, i need a new button ... that allows
// me to break or unbreak a square. So i can see breakable squares outlined, and i can click to break one or unbreak
// one"). Pure: what can be broken on a map, where it is, and what a click does to it. Drawn and clicked by
// wall-prototype.js, which owns the walls and saves them.
import {isBreakable,isBroken,wallHeights,MATERIALS} from './wall-properties.mjs';
import {wallOccupiesHeight} from './wall-height-slice.mjs';
import {intersectsFloor,resolveSupportSurfaces} from './floor-support.js';
import {wallCubeBase,wallSquareKey} from './wall-cubes.js';
import {wallRubble,wallStamina} from './wall-break.mjs';

// ---- Breakable floor plates (plan part 4, Brandon, November 8 and 11, 2026; FloorSupport.php). A `kind: floor` plate
// with a `material` breaks one grid square at a time; `broken` lists the broken squares "col,row". A square is named
// "<plate id>@<col>,<row>", as its piece in the art is.
const PLATES_MAX=20000;
export const plateSquareId=(plate,col,row)=>`${plate}@${col},${row}`;
export const isBreakablePlate=(s)=>s?.kind==='floor'&&!s.boxTop&&!s.templateCube&&MATERIALS.includes(s.material)&&typeof s.id==='string';
/** Every grid square [col,row] a plate covers by a positive area (broken squares included). Paired with FloorSupport::plateSquares. */
export function plateSquares(plate,cuts=[]){
 const points=plate?.points||[];if(points.length<3)return [];
 const whole={...plate,holes:plate.holes||[]},xs=points.map(p=>p.x),ys=points.map(p=>p.y),out=[];
 for(let r=Math.floor(Math.min(...ys));r<Math.ceil(Math.max(...ys));r++)for(let c=Math.floor(Math.min(...xs));c<Math.ceil(Math.max(...xs));c++){
  if(out.length>=PLATES_MAX)return out;
  if(intersectsFloor({column:c,row:r,width:1,height:1},whole,cuts))out.push([c,r]);
 }
 return out;
}
/** The breakable plates of a walls design, their outlines resolved and their own holes only (not the broken squares). */
function breakablePlates(model){
 const plates=(model?.roofs||[]).filter(isBreakablePlate);if(!plates.length)return [];
 return resolveSupportSurfaces({nodes:model.nodes,roofs:plates.map(({broken,...p})=>p)}).map((p,i)=>({...p,broken:plates[i].broken||[],source:plates[i]}));
}
/**
 * Floor squares held up by the objects of a design (an object's `holds`, Brandon, November 12, 2026: "if any one of the
 * pillars breaks, that whole side should collapse"): object id -> ["<plate>@<col>,<row>", ...].
 */
export function heldSquares(model){
 const out=new Map();
 for(const object of model?.objects||[])if(Array.isArray(object?.holds)){
  const list=[];for(const held of object.holds)for(const key of held?.squares||[])if(typeof held?.roof==='string'&&/^-?\d{1,6},-?\d{1,6}$/.test(key))list.push(`${held.roof}@${key}`);
  if(list.length)out.set(object.id,list);
 }
 return out;
}
/** Breaks (or mends) plate squares by name in a design, in place. Only a breakable plate's own squares change. */
export function markPlateSquares(model,names,breakIt){
 const want=new Map();for(const name of names){const m=/^([A-Za-z0-9_.:-]{1,128})@(-?\d{1,6}),(-?\d{1,6})$/.exec(name);if(m){if(!want.has(m[1]))want.set(m[1],new Set());want.get(m[1]).add(`${m[2]},${m[3]}`);}}
 if(!want.size)return false;let changed=false;
 for(const plate of breakablePlates(model)){
  const keys=want.get(plate.id);if(!keys)continue;
  const roof=plate.source,broken=[...(roof.broken||[])];
  if(breakIt){const own=new Set(plateSquares(plate).map(([c,r])=>`${c},${r}`));for(const key of keys)if(own.has(key)&&!broken.includes(key)){broken.push(key);changed=true;}}
  else{const left=broken.filter(key=>!keys.has(key));if(left.length!==broken.length)changed=true;broken.splice(0,broken.length,...left);}
  if(broken.length)roof.broken=broken;else delete roof.broken;
 }
 return changed;
}
/**
 * After any edit of the walls: an object that went from standing to broken breaks the squares it holds up, and one
 * that was mended mends them (the Break tool, the Broken box, Undo all come through here). Returns the squares broken.
 */
export function syncHeldSquares(before,model){
 const held=heldSquares(model);if(!held.size)return [];
 const state=(m)=>{const out=new Map();for(const e of m?.segments||[])if(typeof e?.object==='string'&&held.has(e.object))out.set(e.object,(out.get(e.object)??true)&&e.broken===true);return out;};
 const was=state(before),now=state(model),broke=[],mended=[];
 for(const [id,broken] of now){if(broken&&!was.get(id))broke.push(...held.get(id));else if(!broken&&was.get(id))mended.push(...held.get(id));}
 if(mended.length)markPlateSquares(model,mended,false);
 if(broke.length)markPlateSquares(model,broke,true);
 return broke;
}

// A group can also be a single wall section, a window or an open run of rails.
// Older objects without an explicit object id use a closed ring of grouped edges.
function isObject(edges) {
  if (edges.some(e => e.interaction === 'door' || e.interaction === 'window')) return false;
  if (edges[0].object) return true;
  if (!edges[0].group || edges.length < 3) return false;
  const degree = new Map();
  for (const { a, b } of edges) {
    degree.set(a, (degree.get(a) || 0) + 1);
    degree.set(b, (degree.get(b) || 0) + 1);
  }
  return [...degree.values()].every(n => n === 2);
}

function squareThing(c, r, fields) {
  const corners = [{ x: c, y: r }, { x: c + 1, y: r }, { x: c + 1, y: r + 1 }, { x: c, y: r + 1 }];
  return { ...fields, closed: true, edges: [], box: { left: c, top: r, right: c + 1, bottom: r + 1 },
    lines: corners.map((p, i) => [p, corners[(i + 1) % 4]]) };
}

/** One entry per object, wall section, breakable floor/roof tile or summoned wall cube.
 * The category belongs to the GM's picker and is never written to the design. */
export function breakableThings(model, templates = [], config = {}, groundAt) {
  const nodes = new Map((model?.nodes || []).map((n) => [n.id, n])), things = new Map();
  for (const edge of model?.segments || []) {
    if (!isBreakable(edge)) continue;
    const a = nodes.get(edge.a), b = nodes.get(edge.b);
    if (!a || !b) continue;
    const key = typeof edge.object === 'string' ? 'object:' + edge.object : typeof edge.group === 'string' ? 'group:' + edge.group : 'wall:' + edge.id;
    const thing = things.get(key) || { key, edges: [], lines: [], material: edge.material, box: { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity } };
    thing.edges.push(edge); thing.lines.push([{ x: a.x, y: a.y }, { x: b.x, y: b.y }]);
    thing.box = { left: Math.min(thing.box.left, a.x, b.x), top: Math.min(thing.box.top, a.y, b.y), right: Math.max(thing.box.right, a.x, b.x), bottom: Math.max(thing.box.bottom, a.y, b.y) };
    things.set(key, thing);
  }
  for (const thing of things.values()) {
    thing.broken = thing.edges.every(isBroken);
    thing.category = isObject(thing.edges) ? 'object' : 'walls';
    thing.closed = thing.category === 'object' && thing.edges.length >= 3;
  }
  // Each square of a breakable floor plate is a thing of its own, at the plate's height.
  for (const plate of breakablePlates(model)) {
    const broken = new Set(plate.broken);
    for (const [c, r] of plateSquares(plate)) {
      const key = 'square:' + plateSquareId(plate.id, c, r);
      things.set(key, squareThing(c, r, { key, category: 'floors', plate: plate.id, square: `${c},${r}`, height: Number(plate.height) || 0,
        material: plate.material, broken: broken.has(`${c},${r}`) }));
    }
  }
  for (const wall of Object.values(templates)) {
    if (wall.type !== 'wall' || wallStamina(wall) === null) continue;
    for (const square of wall.squares || []) {
      const cubeKey = wallSquareKey(square), key = `template-cube:${wall.id}:${cubeKey}`;
      const base = wallCubeBase(wall, square, config, groundAt), broken = square.broken === true;
      things.set(key, squareThing(square.column, square.row, { key, category: 'walls', templateId: wall.id, cubeKey,
        base, height: broken ? base : base + 1, material: wallRubble(wall), broken }));
    }
  }
  return [...things.values()];
}

/** One list for the Break overlay, hover and clicks. Never trim the underlying object used by Undo.
 *  The floor at the inspected height stays selectable. A story cut hides the floor above it. */
export function breakThingsAtHeight(things, height, groundAt = () => 0, ceiling = Infinity, mode = null) {
  const min = Number.isFinite(height) ? height - 1e-6 : -Infinity;
  const levels = (base, top) => {
    if (top < min || base >= ceiling) return [];
    if (top > ceiling) return base >= min ? [base] : [];
    return base < min || base === top ? [top] : [top, base];
  };
  const visible = [];
  for (const thing of things) {
    if (mode && thing.category !== 'object' && thing.category !== mode) continue;
    if (Number.isFinite(thing.height)) {
      const heights = levels(thing.base ?? thing.height, thing.height);
      if (heights.length) visible.push({ ...thing, heights });
      continue;
    }
    const lines = [];
    thing.lines.forEach(([a, b], i) => {
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const { base, top } = wallHeights(thing.edges[i], a, b, mid, groundAt);
      // On a story boundary the wall starting here owns the line, not the one
      // ending here. A flat plate at that exact height remains a valid target.
      if (base < min && !wallOccupiesHeight({ base, top }, height)) return;
      const heights = levels(base, top);
      if (heights.length) lines.push([a, b, heights]);
    });
    // Keep the complete edge group for a break/mend, but never pick inside a partial outline.
    if (lines.length) visible.push({ ...thing, lines, closed: thing.closed && lines.length === thing.lines.length });
  }
  return visible;
}

function distanceToLine(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/** The thing at a point (in squares): an object whose outline holds it, else the wall piece nearest it within `reach`. */
export function thingAt(things, p, reach = 0.4) {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  // A plate square only counts with the pointer inside it (squares touch), and where plates stack the one nearest the
  // height picked (`p.z`, the 3D board) wins.
  const inside = things.filter((t) => t.closed && (t.plate || t.templateId ? p.x >= t.box.left && p.x < t.box.right && p.y >= t.box.top && p.y < t.box.bottom : p.x >= t.box.left - 0.05 && p.x <= t.box.right + 0.05 && p.y >= t.box.top - 0.05 && p.y <= t.box.bottom + 0.05));
  const area = (t) => (t.box.right - t.box.left) * (t.box.bottom - t.box.top);
  const off = (t) => (Number.isFinite(p.z) && Number.isFinite(t.height) ? Math.abs(t.height - p.z) : 0);
  // A table or crate can cover several tiles. Its footprint must still be
  // clickable in Floors mode. Ability offers do not carry a Break category.
  if (inside.length) return inside.sort((a, b) =>
    Number(b.category === 'object') - Number(a.category === 'object') || off(a) - off(b) || area(a) - area(b))[0];
  let best = null, nearest = reach;
  for (const thing of things) for (const [a, b] of thing.lines) { const d = distanceToLine(p, a, b); if (d < nearest) { nearest = d; best = thing; } }
  return best;
}

/** A click on a thing: a standing one (or one part broken) breaks whole; a broken one is mended. Changes the model's walls in place. */
export function toggleBreak(model, thing) {
  const breakIt = !thing.broken;
  if (thing.plate) { markPlateSquares(model, [plateSquareId(thing.plate, ...thing.square.split(',').map(Number))], breakIt); return breakIt; }
  const ids = new Set(thing.edges.map((e) => e.id));
  for (const edge of model.segments) if (ids.has(edge.id)) { if (breakIt) edge.broken = true; else delete edge.broken; }
  return breakIt;
}

/** The plate squares broken by an edit ("<plate>@<col>,<row>"): broken in `model` and not in `before`. */
export function newlyBrokenSquares(before, model) {
  const was = new Map((before?.roofs || []).map((r) => [r.id, new Set(r.broken || [])])), out = [];
  for (const roof of model?.roofs || []) for (const key of roof.broken || []) if (!was.get(roof.id)?.has(key)) out.push(`${roof.id}@${key}`);
  return out;
}
