import { canReachFloor } from './floor-geometry.js';

export function adjacencyGap(a, b, levels) {
  if (!a || !b || !canReachFloor(a, b, 1, levels)) return Infinity;
  const width = p => Math.max(1, Number.isFinite(p.width) ? p.width : 1);
  const height = p => Math.max(1, Number.isFinite(p.height) ? p.height : 1);
  const dx = Math.max(0, a.column - (b.column + width(b) - 1), b.column - (a.column + width(a) - 1));
  const dy = Math.max(0, a.row - (b.row + height(b) - 1), b.row - (a.row + height(a) - 1));
  return Math.max(dx, dy);
}

// `path`: the corners the walk went round (the move's own route, November 9, 2026). Walked leg by leg, so an enemy met
// only at a corner, or left and come back to, is seen, and a route drawn wide round an enemy is not taken for the
// straight line between its ends.
export function movementAdjacencyChanges(from, to, watcher, levels, path = [], travel = null) {
  const empty = { leaves: false, enters: false };
  if (!from || !to || !watcher || ![from.column, from.row, to.column, to.row, watcher.column, watcher.row].every(Number.isFinite)) return empty;
  const start = { ...from, levelId: from.levelId || 'level-0' };
  const end = { ...to, levelId: to.levelId || 'level-0' };
  const adjacent = point => adjacencyGap(watcher, point, levels) <= 1;
  const fromAdjacent = adjacent(start);
  const toAdjacent = adjacent(end);
  const result = { leaves: fromAdjacent && !toAdjacent, enters: !fromAdjacent && toAdjacent };
  // A stairs/fall transition has no confirmed intermediate floor path.
  if (start.levelId !== end.levelId || result.leaves) return result;
  if(travel?.length>=2){
    const first=travel[0],last=travel.at(-1);
    const lane=movementAdjacencyChanges(first,last,watcher,levels,travel.slice(1,-1));
    return {
      leaves:lane.leaves||(fromAdjacent&&!adjacent(first))||(adjacent(last)&&!toAdjacent),
      enters:lane.enters||(!fromAdjacent&&adjacent(first))||(!adjacent(last)&&toAdjacent),
    };
  }
  const corners = (Array.isArray(path) ? path : []).filter((point) => Number.isFinite(point?.column) && Number.isFinite(point?.row));
  let current = { ...start };
  let previousAdjacent = fromAdjacent;
  // Square by square along each leg, with bounded fractional final steps.
  // Endpoint checks above remain valid even for a path beyond this safety bound.
  for (const target of [...corners, end]) {
    for (let step = 0; step < 200 && (current.column !== target.column || current.row !== target.row); step++) {
      const dx = target.column - current.column;
      const dy = target.row - current.row;
      current.column = Math.abs(dx) <= 1 ? target.column : current.column + Math.sign(dx);
      current.row = Math.abs(dy) <= 1 ? target.row : current.row + Math.sign(dy);
      const nextAdjacent = adjacent(current);
      if (previousAdjacent && !nextAdjacent) { result.leaves = true; return result; }
      previousAdjacent = nextAdjacent;
    }
  }
  return result;
}
