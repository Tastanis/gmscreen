import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compassMarkup, NORTH_MARK_Y } from '../../../../board3d/compass-art.mjs';

// Brandon, November 28, 2026: "I want to fix the compass. I want it to be a little more dnd like. Make it like gold, a
// little fancy, with like a something dnd like on it." And then: "I want it to only have north. That way it can be
// small." And then: "get rid of the circle around
// it. just have the sword with the N". A gold sword whose point is north, with north's letter on a bead at its tip.

test('the compass shows north and nothing else: a sword and north\'s bead, which turn together', () => {
  const svg = compassMarkup();
  assert.match(svg, /^<svg viewBox="0 0 48 48"/, 'the same box the layer has always turned it in');
  const turning = svg.slice(svg.indexOf('<g class="vtt3d-compass__needle">'));
  assert.equal((turning.match(/vtt3d-compass__blade--/g) || []).length, 2, 'a blade in two facets');
  assert.match(turning, /vtt3d-compass__guard/);
  assert.match(turning, /vtt3d-compass__pommel/);
  assert.match(turning, new RegExp(`<circle class="vtt3d-compass__bead" cx="24" cy="${NORTH_MARK_Y}"`), 'north\'s bead rides the bezel at the sword\'s point');
  assert.equal((svg.match(/<text /g) || []).length, 1, 'one letter: N');
  assert.doesNotMatch(svg, /compass__(point|ticks|d20|south|bezel|face|edge|inner)/, 'no rose, no ring, no marks for the other directions');
  assert.match(svg, /id="vtt3dCompassGold"/);
});

test('the layer turns the sword and keeps north\'s letter upright, at the small size', () => {
  const layer = readFileSync(new URL('../../../../board3d/layers/compass.mjs', import.meta.url), 'utf8');
  assert.match(layer, /needle\.setAttribute\('transform', `rotate\(\$\{degrees\} 24 24\)`\);/);
  assert.match(layer, /letter\?\.setAttribute\('transform', `rotate\(\$\{-degrees\} 24 \$\{NORTH_MARK_Y\}\)`\);/);
  const css = readFileSync(new URL('../../../../board3d/integration.css', import.meta.url), 'utf8');
  assert.match(css, /\.vtt3d-compass \{[^}]*width: 44px; height: 44px;/);
  assert.doesNotMatch(css, /vtt3d-compass__(bezel|face|edge|inner)/, 'no ring round it');
});
