// Mechanical effects on permanent 3D wall templates. Coordinates always refer to the
// intact cubes of the template. A bounding box includes holes and is never used as a hit.
import { travelStops, zoneDistance, enterFraction, sameSpot } from './linked-areas.js';
import { wallSquareKey, wallTeam } from './wall-cubes.js';
import { wallBreakFields } from './wall-break.mjs';

export function abilityWalls(templates) {
  return Object.values(templates || {}).filter(t => t?.type === 'wall' && t.wallRule?.casterId);
}

const levelOf = p => p?.levelId || 'level-0';
const span = p => Math.max(1,p.width || 1,p.height || 1);

export function occupiedByWall(body, template, heightAt) {
  if (levelOf(body) !== levelOf(template)) return false;
  return template.squares.some(p => !p.broken && zoneDistance(body,{...p,levelId:levelOf(template)}) === 0
    && (!heightAt || verticalGap(body,p,levelOf(template),heightAt) === 0));
}

function verticalGap(body, cube, levelId, heightAt) {
  const floor = heightAt({levelId, column:cube.column,row:cube.row,width:1,height:1}) + (cube.elevation || 0);
  const feet = heightAt(body);
  return Math.max(0, feet-floor, floor-feet-span(body)+1);
}

// Search outward a ring at a time. The caster chooses among tied positions.
// A larger creature must clear the entire wall, as well as previously displaced creatures.
export function nearestWallLandings(body, template, available, limit = 32) {
  for (let d = 1; d <= limit; d++) {
    const cells = [];
    for (let dx = -d; dx <= d; dx++) for (let dy = -d; dy <= d; dy++) {
      if (Math.max(Math.abs(dx),Math.abs(dy)) !== d) continue;
      const trial = {...body, column:body.column+dx,row:body.row+dy};
      if (trial.column < 0 || trial.row < 0 || occupiedByWall(trial,template) || !available(trial)) continue;
      cells.push({column:trial.column,row:trial.row,width:body.width || 1,height:body.height || 1});
    }
    if (cells.length) return {distance:d,cells};
  }
  return {distance:0,cells:[]};
}

function traversed(from, to, path, kind) {
  if (kind === 'teleport' || levelOf(from)!==levelOf(to)) return [to];
  const stops = travelStops(from,path,to,kind), cells = [];
  // A slide may bend, a straight drag may be oblique. Do not trace a chess king's path
  // when the actual displacement was along one straight line.
  for (let i=1;i<stops.length;i++) {
    const a=stops[i-1], b=stops[i], dx=b.column-a.column,dy=b.row-a.row;
    const steps=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy)));
    for(let n=1;n<=Math.min(steps,2048);n++) {
      const p={...a,column:Math.round(a.column+dx*n/steps),row:Math.round(a.row+dy*n/steps)};
      if(!sameSpot(p,cells.at(-1)||from))cells.push(p);
    }
  }
  if (!sameSpot(to,cells.at(-1)||from)) cells.push(to);
  else if (cells.length) cells[cells.length-1]=to;
  return cells;
}

// Only the two explicitly described events fire. Misses, a floor above, a previously
// broken cube, and a push stopped by a different obstruction are not contact.
export function wallMovementEffects({walls, after, mover, from, to, path, kind, collision, intent, heightAt}) {
  if (!walls?.length || !mover || !wallTeam(mover)) return [];
  const walked = traversed(from,to,path,kind), hits=[];
  for (const wall of walls) {
    const rule = wallBreakFields(wall).wallRule;
    if (!rule || rule.casterId === mover.id || rule.team === wallTeam(mover)) continue;
    const now = after?.find(t=>t.id === wall.id);
    if (after && !now) continue;
    const broken = new Set((now?.squares||[]).filter(s=>s.broken).map(wallSquareKey));
    let adjacent = false, forced = false;
    for (const cube of wall.squares || []) {
      if (cube.broken) continue;
      const cell = {...cube,levelId:levelOf(wall)};
      const dz = p => heightAt ? verticalGap(p,cube,cell.levelId,heightAt) : (cell.elevation||0);
      const gap = p => Math.max(zoneDistance(p,cell),dz(p));
      if (!adjacent && rule.onAdjacent) adjacent = walked.some(p => gap(p) === 1);
      if (!forced && rule.onForcedContact && kind === 'forced' && intent && levelOf(from)===cell.levelId
        && (collision?.wall || collision?.brokeThrough) && Number.isFinite(enterFraction(from,intent,cell))) {
        const hitAt = enterFraction(from,intent,cell);
        const contact = {...from,column:from.column+(intent.column-from.column)*hitAt,row:from.row+(intent.row-from.row)*hitAt};
        const struck = collision.wall && Math.max(Math.abs(to.column-contact.column),Math.abs(to.row-contact.row)) < 1+1e-6;
        const broke = collision.brokeThrough && broken.has(wallSquareKey(cube));
        forced = (struck || broke) && dz(contact) < 1-1e-6;
      }
    }
    const effects = [];
    for (const check of [adjacent && rule.onAdjacent, forced && rule.onForcedContact]) {
      if (!check) continue;
      effects.push({kind:'potency',attribute:check.attribute,level:check.level,
        onFail:[{kind:'condition',name:check.condition,duration:check.duration}]});
    }
    if (effects.length) hits.push({id:wall.id, casterId:rule.casterId, abilityName:rule.abilityName, effects});
  }
  return hits;
}
