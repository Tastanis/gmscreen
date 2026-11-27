// One spot for every window that asks something on the board (Brandon, November 26, 2026: "The popups, do they all
// pop up in the same spot? and not behind/over like the chat or stuff pinned to the side").
//
// The spot is a quarter of the way down the screen, just right of where the hero panel sits, whether that panel is
// out or not (so the spot does not jump each time a token is picked); further right only when something wider is out
// on the left (the settings panel, a Table drawer). Never under what is out on the right (the chat, a Table drawer),
// never under the bars across the top. It was five rules: the automation questions
// sat beside where the hero panel would be whether it was open or not, the confirm windows and the save in the middle
// of the screen, the fall review at 62% across, and none of them knew about the Table's drawers, which lie OVER the
// map's window, so a question could open underneath the chat.
//
// The uncovered board is board-free-area.js (--vtt-free-left, --vtt-free-right, and the Table's drawers through
// window.vttEmbed.setInsets). That file also writes this spot on <html> as --vtt-popup-left and --vtt-popup-top, for
// the windows CSS places (the confirm windows, the save).
//
// A window put on the spot follows it while nobody has dragged it: a drawer sliding out moves the question out with
// it. One that was dragged stays where it was put, and is only pulled back into reach.

export const POPUP_GAP = 12;
const FALLBACK_SIZE = { width: 360, height: 190 };

// The uncovered board in page pixels. coveredLeft is what nothing in this page can be seen under (the Table's strip
// and its left drawer): less than left when one of the page's own panels is open, which a window may be dragged over.
// panelEdge is where the hero panel's right edge is when it is out.
export function uncoveredBoard({ width = 0, height = 0, freeLeft = 0, freeRight = 0, coveredLeft = 0, boardTop = 0, panelEdge = 0 } = {}) {
  const left = Math.max(0, Number(freeLeft) || 0);
  const right = Math.max(left, (Number(width) || 0) - Math.max(0, Number(freeRight) || 0));
  return {
    left,
    right,
    top: Math.max(0, Number(boardTop) || 0),
    bottom: Math.max(0, Number(height) || 0),
    coveredLeft: Math.min(left, Math.max(0, Number(coveredLeft) || 0)),
    panelEdge: Math.max(0, Number(panelEdge) || 0),
  };
}

function sizeOf(size) {
  return { width: Number(size?.width) || FALLBACK_SIZE.width, height: Number(size?.height) || FALLBACK_SIZE.height };
}

// Where the spot is, before any window's size is counted (the corner CSS-placed windows start from).
// Beside the hero panel's place when there is room for a window there; on a page too narrow for that, at the left
// of what is uncovered.
export function popupCorner(area) {
  const besidePanel = Math.max(area.left, area.panelEdge || 0);
  const roomy = area.right - besidePanel >= FALLBACK_SIZE.width + POPUP_GAP * 2;
  return {
    left: Math.round((roomy ? besidePanel : area.left) + POPUP_GAP),
    top: Math.round(Math.max(area.top + POPUP_GAP, area.bottom * 0.25)),
  };
}

function within(value, low, high) {
  return Math.round(Math.min(Math.max(low, value), Math.max(low, high)));
}

// The spot for a window of this size: the corner, pulled in so the whole window is on the uncovered board.
export function popupSpot(area, size) {
  const { width, height } = sizeOf(size);
  const corner = popupCorner(area);
  return {
    left: within(corner.left, area.left + POPUP_GAP, area.right - width - POPUP_GAP),
    top: within(corner.top, area.top + POPUP_GAP, area.bottom - height - POPUP_GAP),
  };
}

// A window being dragged: anywhere it can still be seen and taken hold of. Over the page's own left panel is the
// user's choice; under the Table's drawers or the bars across the top it could not be reached again.
export function keepPopupInReach(left, top, area, size) {
  const { width, height } = sizeOf(size);
  return {
    left: within(left, area.coveredLeft + POPUP_GAP, area.right - width - POPUP_GAP),
    top: within(top, area.top + POPUP_GAP, area.bottom - height - POPUP_GAP),
  };
}

function pixels(styles, name) {
  return Number.parseFloat(styles?.getPropertyValue?.(name)) || 0;
}

// The uncovered board as the page has it now.
export function readUncoveredBoard(doc = document) {
  const win = doc.defaultView || window;
  const root = doc.documentElement;
  const styles = win.getComputedStyle?.(root);
  return uncoveredBoard({
    width: root.clientWidth || win.innerWidth || 0,
    height: win.innerHeight || root.clientHeight || 0,
    freeLeft: pixels(styles, '--vtt-free-left'),
    freeRight: pixels(styles, '--vtt-free-right'),
    coveredLeft: pixels(styles, '--vtt-covered-left'),
    boardTop: pixels(styles, '--vtt-board-top'),
    panelEdge: pixels(styles, '--vtt-panel-edge'),
  });
}

function rectSize(modal) {
  const rect = modal?.getBoundingClientRect?.();
  return { width: rect?.width || 0, height: rect?.height || 0 };
}

export function mountPopupSpot(doc = document) {
  const win = doc.defaultView || window;
  const onSpot = new Set();

  const spot = (modal) => popupSpot(readUncoveredBoard(doc), rectSize(modal));
  const clamp = (left, top, modal) => keepPopupInReach(left, top, readUncoveredBoard(doc), rectSize(modal));

  // Two questions open at once: the second opens a step down and to the right of the first, so neither hides the
  // other (they opened exactly one over the other: a question waited unseen behind another window).
  const CASCADE_STEP = 28;
  function put(modal) {
    const corner = spot(modal);
    let at = corner;
    const taken = () => [...onSpot].some((other) => other !== modal && other.isConnected && other.style.left === `${at.left}px` && other.style.top === `${at.top}px`);
    for (let step = 1; step <= 6 && taken(); step += 1) at = clamp(corner.left + step * CASCADE_STEP, corner.top + step * CASCADE_STEP, modal);
    modal.style.left = `${at.left}px`;
    modal.style.top = `${at.top}px`;
    modal.dataset.popupSpot = `${at.left},${at.top}`;
  }

  // Still where it was put (not dragged since).
  function untouched(modal) {
    return modal.dataset.popupSpot === `${Number.parseFloat(modal.style.left)},${Number.parseFloat(modal.style.top)}`;
  }

  // Puts a window on the spot: now (so it is never seen in the corner of the page first), and again once it has been
  // laid out, when its real size is known.
  function place(modal) {
    if (!modal?.style) return;
    onSpot.forEach((other) => { if (!other.isConnected) onSpot.delete(other); });
    onSpot.add(modal);
    put(modal);
    win.requestAnimationFrame?.(() => { if (modal.isConnected && untouched(modal)) put(modal); });
  }

  // The uncovered board changed (a panel or drawer in or out, the page resized).
  function follow() {
    onSpot.forEach((modal) => {
      if (!modal.isConnected) { onSpot.delete(modal); return; }
      if (untouched(modal)) { put(modal); return; }
      const at = clamp(Number.parseFloat(modal.style.left) || 0, Number.parseFloat(modal.style.top) || 0, modal);
      modal.style.left = `${at.left}px`;
      modal.style.top = `${at.top}px`;
    });
  }

  doc.addEventListener('vtt:free-area', follow);
  win.addEventListener('resize', () => win.setTimeout(follow, 40));

  return { spot, clamp, place, follow, area: () => readUncoveredBoard(doc) };
}
