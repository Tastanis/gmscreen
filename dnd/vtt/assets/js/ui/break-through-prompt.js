// The pop-up shown when a push drives a creature into a wall it can break (the book's Hurling
// Through Objects). What breaks, what it costs and where the creature ends up all come from the
// server (ForcedMovement::through), so the pop-up shows exactly what the move will do.
// A wall that can be broken is broken: there is no stopping at it. The only other answer is
// Cancel, which calls off the whole push (Brandon, December 7, 2026: "instead of 'stop' that isnt
// an option. It should be cancel which cancels the whole move. but they dont have the option to
// not break through if the thing is breakable").

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const list = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);
const distance = (a, b) => Math.max(Math.abs(a.column - b.column), Math.abs(a.row - b.row));

/** The words on the pop-up. Pure, so the wording is tested without a page. */
export function breakThroughText({ name = 'Token', offer, others = [] } = {}) {
  const lines = [];
  // One line for each wall in the way: what it is, and what breaking it takes out of the push.
  for (const [index, step] of (offer?.steps || []).entries()) {
    const what = list(Object.entries(step.materials || {}).map(([material, squares]) => (squares > 1 ? `${squares} ${material}` : material)));
    lines.push(`${index ? `Then ${what}` : what[0].toUpperCase() + what.slice(1)}: uses ${step.cost} of ${step.left} push, ${step.damage} damage`);
  }
  if (offer?.damage > 0) lines.push(offer.collidedIds?.length ? `Then hits ${list(others.length ? others : ['another creature'])}: ${offer.damage} more` : `Then hits a wall: ${offer.damage} more`);
  const on = offer ? distance(offer.destination, offer.stopped) : 0;
  return {
    title: `${name} breaks through`,
    lines,
    // The whole of it on the button: breaking, and what the rest of the push then hits (the tester, November 9, 2026:
    // "Break: 5 damage" beside a slam for 3 more was 8). Said too when the creature stays where it is.
    yes: `Break: ${(offer?.breakDamage ?? 0) + (offer?.damage ?? 0)} damage${on ? `, ${plural(on, 'more square')}` : ', stays here'}`,
    no: 'Cancel push',
  };
}

/** Asks the server what this push would break. Null when it would break nothing, or on any failure. */
export async function forcedBreakOffer(sceneId, placementId, destination, { fetchRef = typeof fetch === 'undefined' ? null : fetch } = {}) {
  if (!fetchRef || !sceneId || !placementId || !destination) return null;
  try {
    const response = await fetchRef('/dnd/vtt/api/v2/forced-break.php', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
      // A slide's later legs (`beyond`) may pay for a break too (ForcedMovement::through).
      body: JSON.stringify({ sceneId, placementId, destination: { column: destination.column, row: destination.row, ...(destination.beyond > 0 ? { beyond: destination.beyond } : {}) } }),
    });
    const data = await response.json();
    return response.ok && data.success && data.result?.steps?.length ? data.result : null;
  } catch { return null; }
}

let open = null;

/**
 * Ask once. Resolves true to break through, false to cancel the push. Escape cancels.
 * Enter does nothing: a wall is never broken by a stray key. A second request while one is open
 * is cancelled rather than stacking pop-ups.
 */
export function askBreakThrough(info, { documentRef = typeof document === 'undefined' ? null : document, anchor = null } = {}) {
  if (!documentRef || open) return Promise.resolve(false);
  const text = breakThroughText(info);
  return new Promise((resolve) => {
    const panel = documentRef.createElement('div');
    panel.className = 'vtt-climb-prompt vtt-break-prompt';
    panel.dataset.breakPrompt = '';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Break through');
    const title = documentRef.createElement('strong');
    title.className = 'vtt-climb-prompt__title';
    title.textContent = text.title;
    panel.append(title);
    for (const line of text.lines) {
      const row = documentRef.createElement('p');
      row.textContent = line;
      panel.append(row);
    }
    const actions = documentRef.createElement('div');
    actions.className = 'vtt-climb-prompt__actions';
    const no = documentRef.createElement('button');
    const yes = documentRef.createElement('button');
    no.type = yes.type = 'button';
    no.textContent = text.no;
    no.dataset.breakAnswer = 'no';
    yes.textContent = text.yes;
    yes.dataset.breakAnswer = 'yes';
    yes.className = 'vtt-climb-prompt__yes';
    actions.append(no, yes);
    panel.append(actions);

    const finish = (answer) => {
      if (open !== panel) return;
      open = null;
      documentRef.removeEventListener('keydown', onKey, true);
      panel.remove();
      resolve(answer);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(false); }
    };
    no.addEventListener('click', () => finish(false));
    yes.addEventListener('click', () => finish(true));
    documentRef.addEventListener('keydown', onKey, true);
    open = panel;
    documentRef.body.append(panel);

    // Beside the token when there is room, like the fall review.
    const bounds = anchor?.getBoundingClientRect?.();
    const box = panel.getBoundingClientRect?.();
    const view = documentRef.defaultView;
    if (bounds && box && view) {
      let left = bounds.right + 12;
      if (left + box.width > view.innerWidth - 12) left = bounds.left - box.width - 12;
      panel.style.left = `${Math.max(12, Math.min(view.innerWidth - box.width - 12, left))}px`;
      panel.style.top = `${Math.max(12, Math.min(view.innerHeight - box.height - 12, bounds.top))}px`;
      panel.style.transform = 'none';
    }
  });
}

/** What offerBreakThrough resolves when the person cancels: the push is not made at all. */
export const PUSH_CANCELLED = Object.freeze({ cancelled: true });

/**
 * The whole question for one push that the browser has found ends at a wall: ask the server, then
 * show the person. Resolves the server's offer when they go on, PUSH_CANCELLED when they cancel,
 * and null when nothing there can be broken (the push is then the ordinary slam it already was).
 */
export async function offerBreakThrough({ sceneId, placement, intent, nameOf = () => '', anchor = null, ask = askBreakThrough, offerRef = forcedBreakOffer } = {}) {
  const offer = await offerRef(sceneId, placement?.id, intent);
  if (!offer) return null;
  const others = (offer.collidedIds || []).map((id) => nameOf(id)).filter(Boolean);
  return (await ask({ name: placement.name || 'Token', offer, others }, { anchor })) ? offer : PUSH_CANCELLED;
}
