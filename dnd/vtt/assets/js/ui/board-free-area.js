// The part of the screen the board shows uncovered, as two CSS lengths on <html>: --vtt-free-left and --vtt-free-right
// (class vtt-free-area once set). The ability trays centre in it (Brandon, November 4, 2026: "The ability tray buttons
// should be centered. If the side thing pops out they should slide over. If something on the other side like the chat
// then they should slide back the other way").
//   left:  the board's own left edge, or the right edge of an open left panel (settings, hero, monster), whichever is further
//   right: the board's own right edge (the VTT's chat takes room from the board), or what the Table says its drawers cover
// The Table (dnd/table/table-apps.js sendMapInsets) passes its drawers in through window.vttEmbed.setInsets.
//
// The windows that ask something open at one spot in it (popup-spot.js). For that this also writes:
//   --vtt-covered-left: what nothing in this page can be seen under on the left (the Table's strip, its left drawer)
//   --vtt-board-top:    where the board starts under the bars across the top
//   --vtt-panel-edge:   where the hero panel's right edge is when it is out
//   --vtt-popup-left, --vtt-popup-top: the spot itself, for the windows CSS places

import { uncoveredBoard, popupCorner } from './popup-spot.js';

const LEFT_PANELS = [
  ['#vtt-settings-panel', 'vtt-settings-panel--open'],
  ['#vtt-character-summary-panel', 'vtt-character-summary--open'],
  ['#vtt-monster-summary-panel', 'vtt-monster-summary--open'],
];

export function mountBoardFreeArea(doc = document) {
  const root = doc.documentElement;
  const win = doc.defaultView || window;
  let outside = { left: 0, right: 0 };
  let frame = 0;
  let last = '';
  let lastPanelEdge = null;
  const watched = new WeakSet();

  const classObserver = new win.MutationObserver(() => schedule());
  function watch(node) {
    if (!node || watched.has(node)) return;
    watched.add(node);
    classObserver.observe(node, { attributes: true, attributeFilter: ['class', 'aria-hidden'] });
  }

  function paint() {
    frame = 0;
    const width = root.clientWidth || win.innerWidth || 0;
    const board = doc.querySelector('.vtt-board__canvas-wrapper');
    const rect = board?.getBoundingClientRect?.();
    let left = rect && rect.width ? Math.max(0, rect.left) : 0;
    let right = rect && rect.width ? Math.max(0, width - rect.right) : 0;
    let coveredLeft = Math.max(left, outside.left);
    const boardTop = rect && rect.width ? Math.max(0, rect.top) : 0;
    const heroPanel = doc.querySelector('#vtt-character-summary-panel');
    const heroPanelOut = heroPanel?.classList.contains('vtt-character-summary--open') && heroPanel.getAttribute('aria-hidden') !== 'true';
    // Out: where it is. In: where it was when last out (before it has ever been out, beside what covers the left).
    if (heroPanelOut && heroPanel.offsetWidth) lastPanelEdge = heroPanel.offsetLeft + heroPanel.offsetWidth;
    let panelEdge = heroPanel?.offsetWidth ? (lastPanelEdge ?? coveredLeft + heroPanel.offsetWidth) : 0;
    for (const [selector, openClass] of LEFT_PANELS) {
      const panel = doc.querySelector(selector);
      watch(panel);
      // Where an open panel ends once it has slid out (offsetLeft leaves its slide out of it).
      if (panel?.classList.contains(openClass) && panel.getAttribute('aria-hidden') !== 'true' && panel.offsetWidth) {
        left = Math.max(left, panel.offsetLeft + panel.offsetWidth);
      }
    }
    left = Math.max(left, outside.left);
    right = Math.max(right, outside.right);
    // Too little left between them: the tray goes back over everything rather than into a sliver.
    if (width - left - right < 280) { left = 0; right = 0; coveredLeft = 0; panelEdge = 0; }
    root.style.setProperty('--vtt-free-left', `${Math.round(left)}px`);
    root.style.setProperty('--vtt-free-right', `${Math.round(right)}px`);
    root.style.setProperty('--vtt-covered-left', `${Math.round(Math.min(left, coveredLeft))}px`);
    root.style.setProperty('--vtt-board-top', `${Math.round(boardTop)}px`);
    root.style.setProperty('--vtt-panel-edge', `${Math.round(panelEdge)}px`);
    const height = win.innerHeight || root.clientHeight || 0;
    const corner = popupCorner(uncoveredBoard({ width, height, freeLeft: left, freeRight: right, coveredLeft, boardTop, panelEdge }));
    root.style.setProperty('--vtt-popup-left', `${corner.left}px`);
    root.style.setProperty('--vtt-popup-top', `${corner.top}px`);
    root.classList.add('vtt-free-area');
    // Told to whatever floats over the board by its own arithmetic (the End Turn and Start Turn buttons), when it changes.
    const now = `${Math.round(left)}|${Math.round(right)}|${corner.left}|${corner.top}`;
    if (now !== last) {
      last = now;
      doc.dispatchEvent(new win.CustomEvent('vtt:free-area', { detail: { left: Math.round(left), right: Math.round(right) } }));
    }
  }

  function schedule() {
    // A short timer, not a frame: the 3D board can hold frames back, and the tray should move as the panel does.
    if (!frame) frame = win.setTimeout(paint, 16);
  }

  watch(doc.body);
  const board = doc.querySelector('.vtt-board__canvas-wrapper');
  if (board && win.ResizeObserver) new win.ResizeObserver(schedule).observe(board);
  win.addEventListener('resize', schedule);
  doc.addEventListener('chat-panel:toggle', schedule);
  schedule();

  return {
    setOutside(next = {}) {
      const left = Math.max(0, Number(next.left) || 0);
      const right = Math.max(0, Number(next.right) || 0);
      if (left === outside.left && right === outside.right) return;
      outside = { left, right };
      schedule();
    },
    refresh: schedule,
  };
}
