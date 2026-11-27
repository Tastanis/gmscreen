// A question handed to this player by somebody else's action: for one second their clicks and keys do nothing, and
// a ring closes in on the window that just opened.
//
// Brandon, November 26, 2026: "When a player is handed something (like you get to push x squares farther or here is
// your free strike, I want it to have the popup followed by like a one second freeze of their clicks and some sort of
// simple animation that like focuses their attention on the popup. This way if I'm about to click to measure
// something and someone uses an ability that lets me make an op attack on the creature I click, and I click right
// when it comes through, it will block that click while the animation plays and the popup comes up so I have a
// second to realize I need to click on what it is asking me to."
//
// Only for what arrives unasked (a question another page sent here, a move an ability gives this player's hero).
// What a player opened by their own click never freezes.

export const ATTENTION_MS = 1000;

// The windows a question can open as; the newest one showing is the one pointed at.
export const ATTENTION_POPUPS = [
  '.vtt-ability-break .vtt-automation-picker-prompt__modal',
  '.vtt-automation-picker-prompt__modal',
  '.power-roll-runner__modal',
  '.heroic-resource-prompt__modal',
  '.vtt-automation-spend__modal',
  '.vtt-automation-damage-type-picker',
  '.vtt-save-ends-dialog',
  '.uik-modal',
  '.vtt-hero-move-popup',
];

// Keys that are let through while frozen: holding a modifier, leaving a field, the browser's own (refresh, dev tools).
const KEYS_LET_THROUGH = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab', 'F5', 'F11', 'F12']);
export function keyIsHeld(event) {
  if (!event || KEYS_LET_THROUGH.has(event.key)) return false;
  // A browser shortcut (Ctrl+R, Cmd+L) is not a click on the game.
  return !(event.ctrlKey || event.metaKey);
}

/** The newest question window that is showing, or null. */
export function newestPopup(doc) {
  let found = null;
  for (const selector of ATTENTION_POPUPS) {
    for (const node of doc.querySelectorAll(selector)) {
      const rect = node.getBoundingClientRect?.();
      if (!rect || rect.width < 40 || rect.height < 20) continue;
      if (!found || (node.compareDocumentPosition?.(found) & 2)) found = node;   // 2: `found` comes before `node`
    }
  }
  return found;
}

const POINTER_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'touchstart', 'touchend', 'wheel'];
const KEY_EVENTS = ['keydown', 'keypress', 'keyup'];

export function mountPopupAttention(doc = document) {
  const win = doc.defaultView || window;
  let active = null;

  const swallow = (event) => { event.stopImmediatePropagation(); event.preventDefault(); };
  const swallowKey = (event) => { if (keyIsHeld(event)) swallow(event); };

  function point(ring, target) {
    const popup = target?.isConnected ? target : newestPopup(doc);
    if (!popup) return null;
    const rect = popup.getBoundingClientRect();
    Object.assign(ring.style, { left: `${Math.round(rect.left) - 6}px`, top: `${Math.round(rect.top) - 6}px`, width: `${Math.round(rect.width) + 12}px`, height: `${Math.round(rect.height) + 12}px` });
    ring.hidden = false;
    popup.classList.add('vtt-popup-attention');
    return popup;
  }

  /**
   * Freezes this page's clicks and keys for `ms` and points at the question (`target`, or the newest window showing).
   * Called again while one is running, it starts the second over: a second question gets its own full second.
   */
  function hold({ target = null, ms = ATTENTION_MS } = {}) {
    if (active) active.end();
    const shield = doc.createElement('div');
    shield.className = 'vtt-attention-shield';
    shield.setAttribute('aria-hidden', 'true');
    const ring = doc.createElement('div');
    ring.className = 'vtt-attention-ring';
    ring.hidden = true;
    shield.appendChild(ring);
    doc.body.appendChild(shield);
    // The shield is over everything, so a click lands on it. The listeners are for what does not go by where the
    // pointer is (keys: Enter on a button that just took the focus) and for anything that slips past.
    POINTER_EVENTS.forEach((type) => win.addEventListener(type, swallow, { capture: true, passive: false }));
    KEY_EVENTS.forEach((type) => win.addEventListener(type, swallowKey, true));
    let pointed = point(ring, target);
    // The window may open a moment after it was asked for: look again until it is there.
    const looks = [60, 160, 320].map((delay) => win.setTimeout(() => { if (!pointed) pointed = point(ring, target); }, delay));
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      looks.forEach((id) => win.clearTimeout(id));
      win.clearTimeout(timer);
      POINTER_EVENTS.forEach((type) => win.removeEventListener(type, swallow, { capture: true }));
      KEY_EVENTS.forEach((type) => win.removeEventListener(type, swallowKey, true));
      pointed?.classList.remove('vtt-popup-attention');
      shield.remove();
      if (active?.end === end) active = null;
    };
    const timer = win.setTimeout(end, Math.max(0, ms));
    active = { end };
    return { end };
  }

  return { hold, isHolding: () => Boolean(active) };
}
