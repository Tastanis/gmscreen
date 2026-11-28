// One spot for every window that asks something (Brandon, November 26, 2026: "The popups, do they all pop up in the
// same spot? and not behind/over like the chat or stuff pinned to the side").
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { uncoveredBoard, popupCorner, popupSpot, keepPopupInReach, mountPopupSpot, POPUP_GAP } from '../popup-spot.js';

const here = dirname(fileURLToPath(import.meta.url));
const read = (relative) => readFileSync(resolve(here, relative), 'utf8');

// The Table at 1600 x 900: its strip covers 45 on the left, the bars across the top 107, the hero panel ends at 424.
const table = (over = {}) => uncoveredBoard({ width: 1600, height: 900, freeLeft: 45, freeRight: 0, coveredLeft: 45, boardTop: 107, panelEdge: 424, ...over });

test('the spot is beside the hero panel, a quarter of the way down, whether the panel is out or not', () => {
  const panelIn = popupCorner(table());
  const panelOut = popupCorner(table({ freeLeft: 424 }));
  assert.deepEqual(panelIn, { left: 424 + POPUP_GAP, top: 225 });
  assert.deepEqual(panelOut, panelIn, 'picking a token does not move the spot');
});

test('every size of window opens with its corner on the spot', () => {
  const area = table({ freeLeft: 424, freeRight: 330 });
  for (const size of [{ width: 300, height: 192 }, { width: 400, height: 504 }, { width: 440, height: 170 }, { width: 320, height: 217 }]) {
    assert.deepEqual(popupSpot(area, size), { left: 436, top: 225 });
  }
});

test('something wider out on the left moves the spot out with it; the right side never covers a window', () => {
  assert.equal(popupCorner(table({ freeLeft: 520 })).left, 532, 'a Table drawer on the left');
  // The chat drawer leaves 424..900: a 400-wide roll window still fits beside the panel.
  const narrow = table({ freeLeft: 424, freeRight: 700 });
  const at = popupSpot(narrow, { width: 400, height: 504 });
  assert.ok(at.left + 400 <= narrow.right - POPUP_GAP, 'its right edge stays clear of the drawer');
  // A window too tall for a quarter of the way down is lifted, never under the bars across the top.
  const tall = popupSpot(table(), { width: 400, height: 760 });
  assert.equal(tall.top, 900 - 760 - POPUP_GAP);
  assert.ok(popupSpot(table(), { width: 400, height: 2000 }).top >= 107 + POPUP_GAP);
});

test('a page too narrow for a window beside the panel opens it at the left of what is uncovered', () => {
  const phone = uncoveredBoard({ width: 500, height: 800, freeLeft: 0, freeRight: 0, coveredLeft: 0, boardTop: 60, panelEdge: 396 });
  assert.equal(popupCorner(phone).left, POPUP_GAP);
});

test('a dragged window stays where it can be reached', () => {
  const area = table({ freeLeft: 424, freeRight: 330 });
  const size = { width: 300, height: 192 };
  assert.deepEqual(keepPopupInReach(1550, 40, area, size), { left: 1270 - 300 - POPUP_GAP, top: 107 + POPUP_GAP }, 'not under the chat, not under the top bars');
  assert.deepEqual(keepPopupInReach(80, 880, area, size), { left: 80, top: 900 - 192 - POPUP_GAP }, 'over the hero panel is the user\'s choice');
  assert.equal(keepPopupInReach(0, 300, area, size).left, 45 + POPUP_GAP, 'not under the Table\'s strip');
});

// A page small enough to hold in a test: the lengths board-free-area.js writes, and one window.
function fakePage(vars) {
  const listeners = {};
  const win = {
    innerWidth: 1600, innerHeight: 900,
    getComputedStyle: () => ({ getPropertyValue: (name) => vars[name] ?? '' }),
    requestAnimationFrame: (fn) => fn(),
    setTimeout: (fn) => fn(),
    addEventListener: (type, fn) => { (listeners[`win:${type}`] ||= []).push(fn); },
  };
  const doc = {
    defaultView: win,
    documentElement: { clientWidth: 1600, clientHeight: 900 },
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
  };
  return { doc, fire: (type) => (listeners[type] || []).forEach((fn) => fn()) };
}
const fakeWindow = (width, height) => ({ style: {}, dataset: {}, isConnected: true, getBoundingClientRect: () => ({ width, height }) });

test('a window on the spot follows it until it is dragged', () => {
  const vars = { '--vtt-free-left': '424px', '--vtt-free-right': '330px', '--vtt-covered-left': '45px', '--vtt-board-top': '107px', '--vtt-panel-edge': '424px' };
  const page = fakePage(vars);
  const spot = mountPopupSpot(page.doc);
  const question = fakeWindow(420, 170);
  spot.place(question);
  assert.deepEqual([question.style.left, question.style.top], ['436px', '225px']);

  // A Table drawer slides out on the left: the question moves out with it.
  vars['--vtt-free-left'] = '520px';
  page.fire('vtt:free-area');
  assert.equal(question.style.left, '532px');

  // Dragged: it stays where it was put...
  question.style.left = '700px';
  question.style.top = '400px';
  vars['--vtt-free-left'] = '424px';
  page.fire('vtt:free-area');
  assert.deepEqual([question.style.left, question.style.top], ['700px', '400px']);
  // ...and is only pulled back into reach when the chat would cover it.
  vars['--vtt-free-right'] = '700px';
  page.fire('vtt:free-area');
  assert.deepEqual([question.style.left, question.style.top], [`${900 - 420 - POPUP_GAP}px`, '400px']);

  // A closed window is forgotten.
  question.isConnected = false;
  question.style.left = '1px';
  page.fire('vtt:free-area');
  assert.equal(question.style.left, '1px');
});

test('a second question open at the same time steps aside, so neither hides the other', () => {
  const vars = { '--vtt-free-left': '424px', '--vtt-free-right': '330px', '--vtt-covered-left': '45px', '--vtt-board-top': '107px', '--vtt-panel-edge': '424px' };
  const page = fakePage(vars);
  const spot = mountPopupSpot(page.doc);
  const first = fakeWindow(420, 170), second = fakeWindow(380, 175), third = fakeWindow(300, 192);
  spot.place(first);
  spot.place(second);
  spot.place(third);
  assert.deepEqual([first.style.left, first.style.top], ['436px', '225px']);
  assert.deepEqual([second.style.left, second.style.top], ['464px', '253px']);
  assert.deepEqual([third.style.left, third.style.top], ['492px', '281px']);
  // The first is answered: the next question opens on the spot again.
  first.isConnected = false;
  const next = fakeWindow(420, 170);
  spot.place(next);
  assert.deepEqual([next.style.left, next.style.top], ['436px', '225px']);
});

test('every kind of question is put on the one spot', () => {
  const board = read('../board-interactions.js');
  assert.match(board, /function positionAutomationPopup\(modal\) \{\s*if \(!\(modal instanceof HTMLElement\)\) return;\s*popupSpotApi\(\)\.place\(modal\);/, 'resource questions, the target picker, the damage type');
  assert.match(board, /function clampAutomationPopupPosition\(left, top, modal\) \{\s*return popupSpotApi\(\)\.clamp\(left, top, modal\);/);
  assert.doesNotMatch(board, /getAutomationPopupInitialPosition|--vtt-character-panel-width/, 'no second rule beside it');

  const panel = read('../character-summary-panel.js');
  assert.match(panel, /function positionAutomationDialog\(modal\) \{\s*if \(!\(modal instanceof HTMLElement\)\) return;\s*popupSpotApi\(\)\.place\(modal\);/, 'the spend window');
  assert.doesNotMatch(panel, /getAutomationDialogInitialPosition/);

  const runner = read('../../../../../character_sheet/ability-automation/runner.js');
  assert.match(runner, /if \(window\.vttPopupSpot\?\.place && isVttAutomationContext\(\)\) \{\s*window\.vttPopupSpot\.place\(modal\);/, 'the ability windows: confirm, targets, the roll');
  assert.match(runner, /if \(window\.vttPopupSpot\?\.clamp && isVttAutomationContext\(\)\) return window\.vttPopupSpot\.clamp\(left, top, modal\);/);

  // The windows CSS places read the same spot off <html>.
  const freeArea = read('../board-free-area.js');
  assert.match(freeArea, /root\.style\.setProperty\('--vtt-popup-left', `\$\{corner\.left\}px`\);/);
  assert.match(freeArea, /root\.style\.setProperty\('--vtt-popup-top', `\$\{corner\.top\}px`\);/);
  const layout = read('../../../css/layout.css');
  assert.match(layout, /html\.vtt-free-area body\.vtt-body \.uik-overlay \{[^}]*align-items: flex-start;[^}]*justify-content: flex-start;[^}]*padding: var\(--vtt-popup-top, 25vh\) calc\(var\(--vtt-free-right, 0px\) \+ 12px\) 12px var\(--vtt-popup-left, 16px\);/, 'the confirm windows');
  const css = read('../../../css/board.css');
  assert.match(css, /html\.vtt-free-area \.vtt-save-ends-overlay \{[^}]*padding: var\(--vtt-popup-top, 25vh\)[^}]*var\(--vtt-popup-left, 1\.5rem\);[^}]*z-index: 1600;/, 'the save, over the hero panel and the notices');

  assert.match(read('../../bootstrap.js'), /window\.vttPopupSpot = mountPopupSpot\(\);/);
});

test('what is pinned by design stays on the uncovered board', () => {
  const css = read('../../../css/board.css');
  assert.match(css, /html\.vtt-free-area \.vtt-board__condition-banner-region \{[^}]*position: fixed;[^}]*var\(--vtt-free-left, 0px\)[^}]*var\(--vtt-free-right, 0px\)/, 'the notices across the top');
  assert.match(css, /html\.vtt-free-area \.vtt-hero-move-waiting \{\s*right: calc\(var\(--vtt-free-right, 0px\) \+ 16px\);/, 'the waiting line');
  assert.match(css, /html\.vtt-free-area \.dice-modal-overlay--vtt \{[^}]*padding-right: calc\(var\(--vtt-free-right, 0px\) \+ 1\.5rem\);/, 'the dice window');
  // The fall review keeps its own place (Brandon, October 19, 2026: about 62% across), measured on the uncovered board.
  assert.match(read('../fall-review.js'), /board\.left\+\(board\.right-board\.left\)\*\.62-box\.width\/2/);
});
