// A teleport that goes farther for a price (Sharon's Black Ash Teleport: "you teleport 1 additional square for each
// insight spent"). Brandon, November 25, 2026: "the spend extra insight to move farther should show the available
// squares, and show how much more insight it will spend if you move one outside that range, and 2 outside that range
// ... a confirmation would still be needed ... I need to know it was spent."
//
// The price is worked out from the square picked, not asked before the map is shown. Nothing here blocks a landing:
// a square past what the hero can pay for is still a landing, and its cost says what it is short by.

function whole(value, fallback = 0) {
  const number = Math.trunc(Number(value));
  return Number.isFinite(number) ? number : fallback;
}

// { resource, squaresPer, maxSpend, have }, or null when the teleport has no price.
//   resource:   the name shown ("Insight").
//   squaresPer: squares bought by each point spent (1 unless the ability says otherwise).
//   maxSpend:   the most that can be spent on this teleport (what the hero has, or the ability's own cap).
//   have:       what the hero has now, for the wording of the question.
export function normalizeTeleportPrice(price) {
  if (!price || typeof price !== 'object') return null;
  const squaresPer = Math.max(1, whole(price.squaresPer, 1));
  const have = Math.max(0, whole(price.have, 0));
  const maxSpend = Math.max(0, whole(price.maxSpend ?? have, 0));
  const resource = String(price.resource || 'resource').trim() || 'resource';
  return { resource, squaresPer, maxSpend, have };
}

// How far the map offers squares: the free distance and everything that can be paid for.
export function teleportReach(freeDistance, price) {
  const free = Math.max(0, whole(freeDistance, 0));
  const normal = normalizeTeleportPrice(price);
  return normal ? free + normal.maxSpend * normal.squaresPer : free;
}

// What a landing `distance` squares away costs.
//   extra: squares past the free distance.
//   spend: points that pays for them.
//   short: points the hero does not have (0 when it can be paid in full).
export function teleportCost(distance, freeDistance, price) {
  const normal = normalizeTeleportPrice(price);
  const free = Math.max(0, whole(freeDistance, 0));
  const reached = Math.max(0, Math.ceil(Number(distance) - 1e-6) || 0);
  const extra = Math.max(0, reached - free);
  if (!normal || !extra) return { extra: normal ? extra : 0, spend: 0, short: 0 };
  const spend = Math.ceil(extra / normal.squaresPer);
  return { extra, spend, short: Math.max(0, spend - normal.maxSpend) };
}

// From one square, or from the nearest of several (a teleport "at any point during the move": every square walked).
export function squaresFrom(origin, cell) {
  if (Array.isArray(origin)) return origin.length ? Math.min(...origin.map((one) => squaresFrom(one, cell))) : 0;
  return Math.max(Math.abs(whole(cell?.column) - whole(origin?.column)), Math.abs(whole(cell?.row) - whole(origin?.row)));
}

// Every square of a move from corner to corner ([{column,row}, ...], the start first), one step at a time.
export function squaresWalked(stops) {
  const list = (Array.isArray(stops) ? stops : []).filter((stop) => Number.isFinite(Number(stop?.column)) && Number.isFinite(Number(stop?.row)))
    .map((stop) => ({ column: whole(stop.column), row: whole(stop.row) }));
  const walked = list.slice(0, 1);
  for (let index = 1; index < list.length; index += 1) {
    let { column, row } = walked[walked.length - 1];
    const to = list[index];
    for (let guard = 0; guard < 200 && (column !== to.column || row !== to.row); guard += 1) {
      column += Math.sign(to.column - column); row += Math.sign(to.row - row);
      walked.push({ column, row });
    }
  }
  return walked;
}

// The offered squares sorted by what they cost: `free`, then one band for each price (1, 2, 3 ...), nearest first.
export function teleportCostBands(cells, origin, freeDistance, price) {
  const free = [];
  const byPrice = new Map();
  for (const cell of Array.isArray(cells) ? cells : []) {
    const cost = teleportCost(squaresFrom(origin, cell), freeDistance, price);
    if (!cost.spend) { free.push(cell); continue; }
    if (!byPrice.has(cost.spend)) byPrice.set(cost.spend, []);
    byPrice.get(cost.spend).push(cell);
  }
  const bands = [...byPrice.keys()].sort((a, b) => a - b).map((spend) => ({ spend, cells: byPrice.get(spend) }));
  return { free, bands };
}

// "2 Insight", for the label beside the landing and the notice over the token.
export function teleportCostLabel(spend, price) {
  const normal = normalizeTeleportPrice(price);
  const amount = Math.max(0, whole(spend, 0));
  if (!normal || !amount) return '';
  return `${amount} ${normal.resource}`;
}

// The question asked when a landing costs something. Null when it costs nothing (nothing is asked then).
export function teleportCostQuestion(distance, freeDistance, price) {
  const normal = normalizeTeleportPrice(price);
  const cost = teleportCost(distance, freeDistance, price);
  if (!normal || !cost.spend) return null;
  const free = Math.max(0, whole(freeDistance, 0));
  const reached = free + cost.extra;
  const plural = (count) => (count === 1 ? '' : 's');
  const lines = [
    `Teleport ${reached} square${plural(reached)}: ${free} free, ${cost.extra} more for ${cost.spend} ${normal.resource}.`,
    `You have ${normal.have} ${normal.resource}.`,
  ];
  if (cost.short > 0) {
    const payable = Math.max(0, cost.spend - cost.short);
    lines.push(`That is ${cost.short} more than can be spent here. Going ahead spends ${payable} and lands there anyway.`);
  }
  const charged = Math.max(0, cost.spend - cost.short);
  return {
    message: lines.join('\n'),
    confirmText: charged > 0 ? `Spend ${charged} ${normal.resource}` : 'Land there anyway',
    cancelText: 'Pick again',
    spend: charged,
    extra: cost.extra,
    short: cost.short,
  };
}
