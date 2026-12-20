import { parseHitPointsNumber } from '../ui/token-hit-points.js';

// The board owns the accepted hit, the sheet owns its current total and max.
// Sending the preview would count a temporary point twice after a rebase.
export function sheetStaminaWrite(waiting, { now, before }) {
  const current = parseHitPointsNumber(now);
  const was = parseHitPointsNumber(before);
  if (current === null) return waiting ?? null;
  if (was === null || Number.isFinite(waiting?.currentStamina)) return { currentStamina: current };
  const delta = (waiting?.delta ?? 0) + current - was;
  return !delta && !waiting ? null : { delta };
}

export function combineStaminaChanges(changes) {
  let write = null;
  let tempDelta = 0, tempAtLeast = 0, tempSet;
  for (const change of changes) {
    write = sheetStaminaWrite(write, change);
    if (change.tempSet !== undefined) {
      // An explicit edit or Undo sets a value. A gain only keeps the higher.
      tempSet = change.tempSet;
      tempDelta = tempAtLeast = 0;
    } else if (change.temp > change.tempBefore) {
      tempAtLeast = Math.max(tempAtLeast, change.temp);
    } else if (change.temp < change.tempBefore) {
      const used = change.tempBefore - change.temp;
      tempDelta -= used;
      tempAtLeast = Math.max(0, tempAtLeast - used);
    }
  }
  if (tempSet !== undefined) return { ...write, tempStamina: Math.max(tempAtLeast, tempSet + tempDelta) };
  if (tempDelta) write = { ...write, tempDelta };
  if (tempAtLeast) write = { ...write, tempAtLeast };
  return write;
}

// A decision belongs to one hero and one visible token. Never transfer an
// outstanding repair to another scene, a new primary, or a newer hit.
export function mirrorState(token, vitals) {
  if (!token || !vitals?.hasStamina) return null;
  const { sceneId, placement } = token;
  const value = (current, max, temp) => [parseHitPointsNumber(current), parseHitPointsNumber(max), Math.max(0, parseInt(temp, 10) || 0)];
  const board = value(placement.hp?.current, placement.hp?.max, placement.tempStamina);
  const sheet = value(vitals.currentStamina, vitals.staminaMax, vitals.tempStamina);
  if (sheet[0] === null || !sheet[1] || sheet[1] < 0) return null;
  return {
    sceneId, placementId: placement.id, board, sheet,
    same: board.every((n, i) => n === sheet[i]),
    key: JSON.stringify([sceneId, placement.id, board, sheet]),
  };
}

export function mirrorDecision({ state, previousSheet, failed, blocked, busy }) {
  if (busy) return 'wait';
  if (!state || state.same) return 'observe';
  if (blocked) return 'review';
  if (failed) return failed.key === state.key ? 'retry' : 'review';
  if (!previousSheet || previousSheet === JSON.stringify(state.sheet)) return 'observe';
  // A changed sheet might be the result of a hit on another map. It can only
  // seed a replacement when this exact token still has the last sheet values.
  return previousSheet === JSON.stringify(state.board) ? 'update' : 'review';
}
