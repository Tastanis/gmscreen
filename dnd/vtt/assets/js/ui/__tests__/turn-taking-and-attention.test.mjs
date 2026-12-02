// Two things from November 26, 2026 (Brandon):
//  - "I do want players to be able to take other players turns sometimes. So it says if the director took their turn
//    but should also do the same for other players."
//  - "When a player is handed something ... I want it to have the popup followed by like a one second freeze of their
//    clicks and some sort of simple animation that like focuses their attention on the popup."
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ownerQuestionRoute } from '../owner-question.js';
import { mountPopupAttention, keyIsHeld, newestPopup, ATTENTION_MS, ATTENTION_POPUPS } from '../popup-attention.js';

const read = (relative) => readFileSync(new URL(relative, import.meta.url), 'utf8');

test('whoever was taking the turn keeps what it asks, Director or player', () => {
  const sharons = { ownerUserId: 'sharon' };
  // Cal started Sharon's turn and is ending it: Sharon's saves are Cal's to roll.
  assert.deepEqual(ownerQuestionRoute({ ...sharons, currentUserId: 'cal', ranTheTurn: true }), { where: 'here' });
  // Cal only ended Sharon's turn by starting his own: they go to Sharon, as before.
  assert.deepEqual(ownerQuestionRoute({ ...sharons, currentUserId: 'cal', ranTheTurn: false }), { where: 'owner', userId: 'sharon' });
  // The Director's two rules are as they were.
  assert.deepEqual(ownerQuestionRoute({ ...sharons, currentUserId: 'gm', isDirector: true, directorKeeps: true }), { where: 'here' });
  assert.deepEqual(ownerQuestionRoute({ ...sharons, currentUserId: 'gm', isDirector: true }), { where: 'owner', userId: 'sharon' });
  // A monster's turn a player somehow ran: still theirs to answer.
  assert.deepEqual(ownerQuestionRoute({ ownerUserId: '', currentUserId: 'cal', ranTheTurn: true }), { where: 'here' });
});

test('the board knows who was taking the turn from who held it, not from who ended it', () => {
  const board = read('../board-interactions.js');
  assert.match(board, /const holder = normalizeProfileId\(boundary === 'turn-start' \? transition\.interactionOwnerId : transition\.previousInteractionOwnerId\);\s*thisUserRanTheTurn = Boolean\(me && holder && me === holder\);/);
  assert.match(board, /isDirector: isGmUser\(\), directorKeeps: true, ranTheTurn: thisUserRanTheTurn,/, 'the saves at a turn\'s end');
  assert.match(board, /if \(isGmUser\(\) \|\| thisUserRanTheTurn\) return running;/, 'an area whose time is up');
  // The server: the start-of-turn question goes to the hero's own player if they are here, else to whoever started it.
  const store = read('../../../../lib/SyncV2Store.php');
  assert.match(store, /: \$this->resolvePromptRecipient\(\$profile, strtolower\(\$actorId\), !\$isGm\);/);
  assert.match(store, /if \(\$fallbackFirst\) return \$fallbackRecipient;/);
});

// ---- the one-second freeze ----
function fakePage() {
  const listeners = new Map(), timers = [];
  const body = { children: [], appendChild(node) { this.children.push(node); node.isConnected = true; node.remove = () => { this.children = this.children.filter((n) => n !== node); node.isConnected = false; }; } };
  const element = () => ({ style: {}, hidden: false, className: '', children: [], attributes: {}, setAttribute(k, v) { this.attributes[k] = v; }, appendChild(child) { this.children.push(child); } });
  const popup = { isConnected: true, classes: new Set(), classList: { add: (c) => popup.classes.add(c), remove: (c) => popup.classes.delete(c) }, getBoundingClientRect: () => ({ left: 436, top: 225, width: 420, height: 170 }) };
  const win = {
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type) => listeners.delete(type),
    setTimeout: (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length - 1; },
    clearTimeout: (id) => { if (timers[id]) timers[id].live = false; },
  };
  const doc = { defaultView: win, body, createElement: element, querySelectorAll: (selector) => (selector === '.heroic-resource-prompt__modal' ? [popup] : []) };
  const run = (ms) => timers.filter((t) => t.live && t.ms === ms).forEach((t) => { t.live = false; t.fn(); });
  return { doc, listeners, popup, body, run };
}

test('for one second every click and key is taken, and the ring sits on the question', () => {
  assert.equal(ATTENTION_MS, 1000);
  const page = fakePage();
  const attention = mountPopupAttention(page.doc);
  attention.hold();
  assert.equal(attention.isHolding(), true);
  const [shield] = page.body.children;
  assert.equal(shield.className, 'vtt-attention-shield');
  const [ring] = shield.children;
  assert.deepEqual([ring.style.left, ring.style.top, ring.style.width, ring.style.height], ['430px', '219px', '432px', '182px'], 'round the question, a little outside it');
  assert.ok(page.popup.classes.has('vtt-popup-attention'));
  for (const type of ['pointerdown', 'mousedown', 'click', 'dblclick', 'contextmenu', 'keydown']) assert.ok(page.listeners.has(type), `${type} is taken`);
  let stopped = 0;
  const click = { stopImmediatePropagation: () => { stopped += 1; }, preventDefault: () => { stopped += 1; } };
  page.listeners.get('pointerdown')(click);
  page.listeners.get('keydown')({ ...click, key: 'Enter' });
  assert.equal(stopped, 4, 'a click on the map and Enter on the button that took the focus both do nothing');
  page.listeners.get('keydown')({ ...click, key: 'F5' });
  assert.equal(stopped, 4, 'the browser\'s own keys are let through');
  // The second is up.
  page.run(1000);
  assert.equal(attention.isHolding(), false);
  assert.equal(page.body.children.length, 0);
  assert.equal(page.listeners.size, 0, 'nothing is left listening');
  assert.equal(page.popup.classes.has('vtt-popup-attention'), false);
});

test('a second question while frozen starts the second over; which keys are held', () => {
  const page = fakePage();
  const attention = mountPopupAttention(page.doc);
  attention.hold();
  attention.hold();
  assert.equal(page.body.children.length, 1, 'one shield, not two');
  assert.equal(attention.isHolding(), true);
  assert.equal(keyIsHeld({ key: 'Enter' }), true);
  assert.equal(keyIsHeld({ key: ' ' }), true);
  assert.equal(keyIsHeld({ key: 'Escape' }), true);
  assert.equal(keyIsHeld({ key: 'Shift' }), false);
  assert.equal(keyIsHeld({ key: 'r', ctrlKey: true }), false, 'a browser shortcut is not a click on the game');
  assert.equal(newestPopup(page.doc), page.popup);
  assert.ok(ATTENTION_POPUPS.includes('.vtt-hero-move-popup') && ATTENTION_POPUPS.includes('.uik-modal'));
});

test('only what arrives unasked freezes: questions sent from another page, and a move an ability hands over', () => {
  const board = read('../board-interactions.js');
  assert.match(board, /async function runPendingHeroResourcePrompt\(placementId, record, \{ takeover = false \} = \{\}\) \{[\s\S]{0,700}holdClicksFor\(record\?\.id \|\|/);
  assert.match(board, /if \(!pending\.by \|\| pending\.by !== normalizeProfileId\(getCurrentUserId\(\)\)\) holdClicksFor\(`move:\$\{pending\.id\}`, popup\);/, 'not on the page of whoever used the ability');
  assert.match(board, /if \(attentionGivenFor\.has\(key\)\) return;/, 'once for each thing handed over');
  const css = read('../../../css/board.css');
  assert.match(css, /\.vtt-attention-shield \{[^}]*position: fixed;[^}]*inset: 0;[^}]*z-index: 2147483600;/, 'over everything on the page');
  assert.match(css, /@keyframes vtt-attention-ring \{/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.vtt-attention-ring \{/);
});
