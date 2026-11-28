// `freeDistance` and `price` are given for a teleport that goes farther for a price (teleport-cost.js): the label
// then says how far is free and how far can be paid for, so the picker never implies the whole reach is free.
export function getAutomationMoveRangePresentation({ verbLabel = 'Move', distance = 0, freeDistance = null, price = null } = {}) {
  const normalizedVerb = typeof verbLabel === 'string' && verbLabel.trim()
    ? verbLabel.trim()
    : 'Move';
  const normalizedDistance = Math.max(0, Math.trunc(Number(distance) || 0));
  const kind = normalizedVerb.toLowerCase() === 'teleport' ? 'teleport' : 'movement';
  const squares = (count) => `${count} square${count === 1 ? '' : 's'}`;
  const free = Number.isFinite(Number(freeDistance)) && freeDistance !== null ? Math.max(0, Math.trunc(Number(freeDistance))) : null;
  const resource = price && typeof price === 'object' ? String(price.resource || '').trim() : '';
  if (free !== null && resource && normalizedDistance > free) {
    return {
      kind,
      label: `${normalizedVerb}: ${squares(free)} free, up to ${normalizedDistance} with ${resource}`,
    };
  }
  return {
    kind,
    label: `${normalizedVerb}: up to ${squares(normalizedDistance)}`,
  };
}
