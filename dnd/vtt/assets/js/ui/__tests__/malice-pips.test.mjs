import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { malicePipFills, malicePipColour, MALICE_SPOTS, MALICE_COLOURS } from '../malice-pips.mjs';

// Brandon, November 28, 2026: "I'd like the malice to actually be like a bar. So it'll have 10 spots only, and it'll
// fill up with the little purple dots, just like normal. But when it gets to 10 ... it'll continue to fill up a
// second time with each dot becoming a different color. So it doesn't stretch across the entire screen."

test('the Malice bar is ten spots, filled again from the left past ten', () => {
  assert.equal(MALICE_SPOTS, 10);
  assert.deepEqual(malicePipFills(0), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(malicePipFills(7), [1, 1, 1, 1, 1, 1, 1, 0, 0, 0]);
  assert.deepEqual(malicePipFills(10), [1, 1, 1, 1, 1, 1, 1, 1, 1, 1], 'ten is a full purple bar');
  assert.deepEqual(malicePipFills(13), [2, 2, 2, 1, 1, 1, 1, 1, 1, 1], 'three in the second colour over the purple');
  assert.deepEqual(malicePipFills(20), [2, 2, 2, 2, 2, 2, 2, 2, 2, 2]);
  assert.deepEqual(malicePipFills(21), [3, 2, 2, 2, 2, 2, 2, 2, 2, 2]);
  assert.equal(malicePipFills(137).length, 10, 'never longer, however much there is');
  assert.deepEqual(malicePipFills(-4), malicePipFills(0));
  assert.deepEqual(malicePipFills('12'), malicePipFills(12));
});

test('the colours come round again after the last', () => {
  assert.equal(malicePipColour(0), 0, 'empty');
  assert.deepEqual([1, 2, 3, 4, 5].map(malicePipColour), [1, 2, 3, 4, 5]);
  assert.equal(malicePipColour(MALICE_COLOURS + 1), 1);
});

test('the board draws the bar from those, and has a colour for each', () => {
  const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /renderMaliceBar\(malicePips, maliceCount\);/);
  assert.match(board, /pip\.dataset\.fill = String\(malicePipColour\(fill\)\);/);
  // The Table's "Malice N" used to count the dots on the bar: with ten spots it read 10 whatever the Malice was.
  assert.match(board, /container\.dataset\.malice = String\(total\);/);
  const table = readFileSync(new URL('../../../../../table/vtt-embed.js', import.meta.url), 'utf8');
  assert.match(table, /maliceBar\.dataset\.malice !== undefined \? \(Number\.parseInt\(maliceBar\.dataset\.malice, 10\) \|\| 0\)/);
  const css = readFileSync(new URL('../../../css/board.css', import.meta.url), 'utf8');
  for (const fill of [0, 2, 3, 4, 5]) assert.match(css, new RegExp(`\\.vtt-malice__pip\\[data-fill='${fill}'\\]`));
});
