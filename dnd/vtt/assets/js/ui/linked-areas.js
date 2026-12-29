// Linked portals share the caster's ordinary zone storage and the board's movement receipts.
// An intervening wall or collision truncates a move; only the committed path counts.
import {resolvePersistentZoneLevelId, doesPersistentZoneOverlapPlacement} from './persistent-zone-geometry.js';
import { placementSquareDistance } from './floor-geometry.js';
import { moveSquares } from './object-tokens.mjs';

// The actual end of a slide can be short of the point aimed at.
export function vacatedCells(from, landing) {
  if (!from || !landing || resolvePersistentZoneLevelId(from) !== resolvePersistentZoneLevelId(landing)) return [];
  const width = Math.max(1, Number(from.width) || 1), height = Math.max(1, Number(from.height) || 1);
  const cells = new Map();
  for (const square of moveSquares(from, [], landing).slice(0, -1)) {
    for (let x=0; x<width; ++x) for (let y=0; y<height; ++y) {
      const column=square.column+x, row=square.row+y;
      if (column>=landing.column && column<landing.column+width && row>=landing.row && row<landing.row+height) continue;
      cells.set(column + ',' + row, {column,row});
    }
  }
  return [...cells.values()];
}

// Check only the two ends of the relationship that changed. An unknown
// position is not evidence that the link broke.
export function expiredTethers(placements, { moved, replacement, levels, conditions = p => p.conditions || [] }) {
  const ended = [];
  for (const bearer of placements) {
    for (const condition of conditions(bearer)) {
      const rule = condition?.rider?.tether;
      if (!rule?.key || !condition.sourceId) continue;
      if (replacement) {
        if (rule.exclusive && bearer.id !== replacement.targetId && condition.sourceId === replacement.sourceId
          && rule.key === replacement.key) ended.push({bearer, condition});
      } else if (moved?.id && (bearer.id === moved.id || condition.sourceId === moved.id)) {
        const other = placements.find(p => p.id === (condition.sourceId === moved.id ? bearer.id : condition.sourceId));
        if (other && placementSquareDistance(moved, other, levels) > rule.range) ended.push({bearer, condition});
      }
    }
  }
  return ended;
}

// A shift may end on the first adjacent square. The warning is for
// starting adjacent or continuing beyond that square, including waypoints.
export function shiftStopWarning(from, path, to, sentries, levels) {
  if (!sentries.length) return '';
  const beforeLanding = moveSquares(from, path, to).slice(0, -1);
  for (const square of beforeLanding) {
    for (const {placement, label} of sentries) {
      const distance = placementSquareDistance({ ...from, ...square }, placement, levels);
      if (distance !== null && distance <= 1) return label + ' ends a shift on the first adjacent square.';
    }
  }
  return '';
}

export function zoneDistance(body, square) {
  if (resolvePersistentZoneLevelId(body) !== resolvePersistentZoneLevelId(square)) return Infinity;
  const p = square.template || square;
  return Math.max(0, body.column - p.column, body.row - p.row,
    p.column - body.column - (body.width || 1) + 1, p.row - body.row - (body.height || 1) + 1);
}

export function sameSpot(a, b) {
  return !!a && !!b && a.column === b.column && a.row === b.row
    && resolvePersistentZoneLevelId(a) === resolvePersistentZoneLevelId(b);
}

// Return the first fraction of a straight segment that overlaps a square. A corner touch is not entry.
// Use the same swept rectangle as forced-drag.js, including sub-square collisions and large bodies.
export function enterFraction(from, to, square) {
  const p = square.template || square;
  let lo = 0, hi = 1;
  for (const [axis, size] of [['column', 'width'], ['row', 'height']]) {
    const delta = to[axis] - from[axis], min = p[axis] - (from[size] || 1), max = p[axis] + 1;
    if (!delta) {
      if (from[axis] <= min || from[axis] >= max) return Infinity;
    } else {
      const a = (min - from[axis]) / delta, b = (max - from[axis]) / delta;
      lo = Math.max(lo, Math.min(a,b)); hi = Math.min(hi, Math.max(a,b));
    }
  }
  return lo < hi - 1e-8 ? lo : Infinity;
}

export function travelStops(from, path, to, kind) {
  const direct = kind === 'teleport' || resolvePersistentZoneLevelId(from) !== resolvePersistentZoneLevelId(to);
  return direct ? [from,to] : [from, ...(path || []).filter(p => Number.isFinite(p?.column) && Number.isFinite(p?.row))
    .map(p => ({...from, column: p.column, row: p.row})), to];
}

export function portalGroups(zones) {
  const groups = new Map();
  for (const zone of zones || []) {
    if (!zone?.portal?.link || !zone.casterId || !zone.template) continue;
    const key = JSON.stringify([zone.casterId, zone.portal.link]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(zone);
  }
  return [...groups.values()].filter(group => group.length >= 2);
}

export function portalRecords({casterId, ownerName, abilityId, abilityName, sceneId, within, extendAtTurnStart,
  link, squares, start = 0, turn = '', now = Date.now()}) {
  if (!link || !casterId || !sceneId || !(within > 0) || !Array.isArray(squares)
    || squares.length !== (start ? 1 : 2) || !squares.every(p => Number.isFinite(p?.column) && Number.isFinite(p.row))
    || sameSpot(squares[0], squares[1])) return [];
  return squares.map((square, i) => ({
    id: link + '_' + (start+i+1), casterId, ownerName, abilityId: abilityId || '', abilityName: abilityName || 'Linked portals',
    sceneId, levelId: resolvePersistentZoneLevelId(square), createdAt: now, label: 'Portal ' + (start+i+1),
    shape: 'cube', template: {column: square.column, row: square.row, width: 1, height: 1},
    portal: { link, within, extendAtTurnStart: !!extendAtTurnStart, ...(turn ? {turn} : {}) },
    tickAt: 'never', expiresAt: 'never', triggers: [], effects: [], upkeep: {cost: 0, resource: ''},
    expires: {whenDying: true},
  }));
}

export function portalMovement({zones, moverId, from, to, path, kind, team, heightAt, exiting = false}) {
  const groups = portalGroups(zones), end = [];
  if (!groups.length) return {end};
  const stops = travelStops(from, path, to, kind);
  const contacts = [];
  for (const group of groups) {
    const casterId = group[0].casterId;
    if (group.some(z => z.endDue)) continue;
    if (casterId === moverId && group.some(z => stops.slice(1).some(p => zoneDistance(p,z) > z.portal.within))) {
      end.push(...group);
      continue;
    }
    if (exiting) continue;
    const friendly = moverId === casterId || (team(moverId) && team(moverId) === team(casterId));
    if (!friendly && (kind !== 'forced' || !team(moverId) || !team(casterId))) continue;
    for (const entry of group) {
      for (let index = 1; index < stops.length; index++) {
        const before = stops[index-1], after = stops[index];
        if (zoneDistance(before,entry) === 0 || resolvePersistentZoneLevelId(after) !== entry.levelId) continue;
        const direct = kind === 'teleport' || resolvePersistentZoneLevelId(before) !== entry.levelId;
        const at = direct ? (doesPersistentZoneOverlapPlacement(entry,after) ? 1 : Infinity) : enterFraction(before, after, entry);
        if (!Number.isFinite(at)) continue;
        // A creature flying over a ground portal does not enter it.
        if (heightAt && ['fly','hover'].includes(after.movementMode) && Number.isFinite(after.flightHeight)
          && after.flightHeight >= heightAt({...entry.template, levelId:entry.levelId}) + 1) continue;
        contacts.push({entry, exits: group.filter(z => z.id !== entry.id), forced: !friendly, at: index + at});
        break;
      }
    }
  }
  contacts.sort((a,b) => a.at - b.at);
  return {end, contact: contacts[0]};
}

// Highlight every unoccupied position whose footprint is adjacent to the chosen exit.
export function portalExitCells(exit, mover, occupied) {
  const w = mover.width || 1, h = mover.height || 1, p = exit.template, cells = [];
  for (let column = p.column - w; column <= p.column + 1; column++)
    for (let row = p.row - h; row <= p.row + 1; row++) {
      const spot = {column, row, width:w, height:h, levelId:exit.levelId};
      if (zoneDistance(spot,exit) === 1 && !occupied(spot)) cells.push(spot);
    }
  return cells;
}

export function collisionReminder(collision, nameFor) {
  if (!collision) return '';
  const pieces = [];
  if (collision.brokeThrough) pieces.push('a wall was broken');
  else if (collision.wall) pieces.push('a wall collision');
  if (collision.collidedIds?.length) pieces.push('contact with ' + collision.collidedIds.map(nameFor).join(', '));
  for (const hit of collision.settled || []) {
    const pools = hit.damagePools;
    const amount = pools ? (Number(pools.regular) || 0) + ' Stamina and ' + (Number(pools.temporary) || 0) + ' temporary Stamina'
      : hit.amount + ' collision damage before reductions';
    pieces.push(nameFor(hit.targetId) + ' — ' + amount);
  }
  if (!collision.settled?.length && collision.damage > 0) pieces.push(collision.damage + ' collision damage before reductions');
  return pieces.length ? 'GM review — already resolved: ' + pieces.join(', ') + '. Correct these manually if needed. The exit only moves the token.' : '';
}
