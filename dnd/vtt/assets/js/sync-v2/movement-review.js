// Only a change to the route's starting point warrants another decision.
// A label, a condition or an edit to the portrait leaves the start intact.
export function moveOriginChanged(before, now) {
  if (!before || !now) return false;
  return Number(before.column) !== Number(now.column) || Number(before.row) !== Number(now.row)
    || (before.levelId || 'level-0') !== (now.levelId || 'level-0')
    || Number(before.width||1)!==Number(now.width||1) || Number(before.height||1)!==Number(now.height||1)
    || Number(before._squeeze?.width||0)!==Number(now._squeeze?.width||0)
    || Number(before._squeeze?.height||0)!==Number(now._squeeze?.height||0)
    || (before._squeeze?.costMultiplier||1)!==(now._squeeze?.costMultiplier||1)
    || (before.movementMode||'ground')!==(now.movementMode||'ground')
    || (before._floorTraversal?.stairId??null)!==(now._floorTraversal?.stairId??null)
    || (before._floorTraversal?.entry??null)!==(now._floorTraversal?.entry??null)
    || (before._floorTraversal?.signature??null)!==(now._floorTraversal?.signature??null)
    || Number(before.flightHeight ?? 0) !== Number(now.flightHeight ?? 0)
    || (before._supportSurfaceId ?? null) !== (now._supportSurfaceId ?? null);
}

const square = p => `(${p.column}, ${p.row})`;

export function changedRoutePrompt(moves, before, latest, routeCost) {
  const changes = [];
  for (const move of moves) {
    const origin = before[move.placementId], current = latest[move.placementId];
    if (!origin || !current) return '';
    if (!moveOriginChanged(origin, current)) continue;
    let line = `${current.name || 'Token'} moved from ${square(origin)} to ${square(current)}.`;
    if ((origin.levelId || 'level-0') !== (current.levelId || 'level-0')
      || origin.flightHeight !== current.flightHeight || origin._supportSurfaceId !== current._supportSurfaceId) {
      line += ' The starting height or floor changed.';
    }
    line += ` Destination ${square(move)}.`;
    if (routeCost) {
      const oldCost = routeCost([origin, ...(move.path || []).slice(1, -1), move], origin);
      const newCost = routeCost([current, move], current);
      if (Number.isFinite(oldCost) && Number.isFinite(newCost) && oldCost !== newCost) {
        line += ` Movement cost changed from ${oldCost} to ${newCost}.`;
      }
    }
    changes.push(line);
  }
  if (!changes.length) return '';
  const ask = moves.length > 1
    ? 'Check direct routes to the chosen destinations for the whole group?'
    : 'Check a direct route to the chosen destination from here?';
  return [...changes, ask].join('\n');
}
