/** Walking/shift hooks run only for local acknowledgments. Forced/teleport handle entry separately. */
export function normalMovementDetail(sceneId, placementId, previous, placement, context = {}) {
  const event = context.event;
  if (context.source !== 'acknowledgement' || !previous || !placement) return null;
  if (event?.type !== 'token.moved' && event?.type !== 'placement.batchApplied') return null;
  const kind = event.payload?.movementKind ?? (event.type === 'token.moved' ? 'walk' : null);
  if (!['walk','shift'].includes(kind)) return null;
  const footprint = (token) => ({
    column: Number(token.column) || 0, row: Number(token.row) || 0,
    width: Number(token.width) || 1, height: Number(token.height) || 1,
    levelId: token.levelId || 'level-0',
  });
  // Where the move began is taken from the server's own receipt for this very move. The page's picture of the
  // token is no guide: an arrow-key move is drawn before it is confirmed, so by now the page already shows the
  // token on its new square, and every press after the first looked like no move at all.
  const receipt = placement._movementUndo?.history?.at?.(-1);
  const began = receipt && event.operationId && receipt.operationId === event.operationId && receipt.from
    && Number.isFinite(Number(receipt.from.column)) && Number.isFinite(Number(receipt.from.row))
    ? { ...previous, ...receipt.from, levelId: receipt.from.levelId || previous.levelId }
    : previous;
  const from = footprint(began), to = footprint(placement);
  const matches=!!event.operationId&&receipt?.operationId===event.operationId;
  const path=event.payload?.path?.length?event.payload.path:(matches?receipt.path:null);
  const corners = Array.isArray(path)
    ? path.filter((point) => Number.isFinite(Number(point?.column)) && Number.isFinite(Number(point?.row))).map((point) => ({ column: Number(point.column), row: Number(point.row) }))
    : [];
  // The endpoints include the creature's true size before and after.
  // Only the intervening steps count as travel. Resizing never adds a
  // diagonal step, trips a floor tile at the old width or deals move damage.
  const travel=matches&&receipt.travelBody&&corners.length>=2
    ? corners.map(point=>footprint({...from,...receipt.travelBody,...point})) : null;
  // Back where it began: a move all the same when it went somewhere on the way (left an enemy and came back).
  if (from.column === to.column && from.row === to.row && from.levelId === to.levelId && !corners.some((point) => point.column !== from.column || point.row !== from.row)) return null;
  return { placementId, sceneId, from, to, ...(travel?{travel}:{}), kind: kind === 'walk' ? 'normal' : kind, ...(corners.length ? { path: corners } : {}),
    undoGroup: event.localUndoGroup || event.operationId || '',
    movementOperationId:event.operationId ?? null,movementRevision:event.revision ?? null };
}
