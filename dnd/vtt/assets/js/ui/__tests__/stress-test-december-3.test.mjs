// Found playing ten rounds with fourteen in the fight by script, December 3, 2026 (Brandon: "play out ten rounds with
// like 15 tokens and see how much it builds up ... see if it's missing anything or causing any glitches").
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');

test('a scene opened with a dead token on it still loads', () => {
  // The skull's drawing was declared far down mountBoardInteractions, after the line that first draws the board. A
  // scene with a body on it, its map picture already loaded, read it before it existed: "Cannot access
  // 'DEAD_MARK_SVG' before initialization", and the map stayed on "Loading scene map…".
  const declared = board.indexOf('const DEAD_MARK_SVG = ');
  const mount = board.indexOf('export function mountBoardInteractions(');
  assert.ok(declared > 0 && mount > 0 && declared < mount, 'declared before the board is mounted');
  assert.equal(board.split('const DEAD_MARK_SVG = ').length, 2, 'and only there');
});

test('End Round pressed twice says nothing the second time', () => {
  assert.match(board, /if \(type === 'round\.advance' && reason === 'round_mismatch'\) return null;/);
});
