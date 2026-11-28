import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compassMarkup, NORTH_MARK_Y } from '../../../../board3d/compass-art.mjs';

// Brandon, November 28, 2026: "I want to fix the compass. I want it to be a little more dnd like. Make it like gold, a
// little fancy, with like a something dnd like on it." A gold bezel, an eight-pointed rose with a garnet north point,
// north's letter on a bead that rides the bezel, and a d20 at the hub.

test('the compass is a gold rose with a d20 at its hub, and only the rose turns', () => {
  const svg = compassMarkup();
  assert.match(svg, /^<svg viewBox="0 0 48 48"/, 'the same box the layer has always turned it in');
  const rose = svg.slice(svg.indexOf('<g class="vtt3d-compass__needle">'), svg.indexOf('<g class="vtt3d-compass__d20">'));
  assert.equal((rose.match(/vtt3d-compass__point--lit/g) || []).length, 8, 'eight points, each with a lit facet');
  assert.equal((rose.match(/vtt3d-compass__point--north/g) || []).length, 2, 'one of them is north, in its own colour');
  assert.match(rose, /vtt3d-compass__ticks/);
  assert.match(rose, new RegExp(`<circle class="vtt3d-compass__bead" cx="24" cy="${NORTH_MARK_Y}"`), 'north\'s bead rides the bezel with the rose');
  assert.ok(svg.indexOf('vtt3d-compass__d20') > svg.indexOf('</g>', svg.indexOf('vtt3d-compass__bead')), 'the d20 is outside the part that turns');
  assert.match(svg, /id="vtt3dCompassGold"/);
});

test('the layer turns the rose and keeps north\'s letter upright', () => {
  const layer = readFileSync(new URL('../../../../board3d/layers/compass.mjs', import.meta.url), 'utf8');
  assert.match(layer, /needle\.setAttribute\('transform', `rotate\(\$\{degrees\} 24 24\)`\);/);
  assert.match(layer, /letter\?\.setAttribute\('transform', `rotate\(\$\{-degrees\} 24 \$\{NORTH_MARK_Y\}\)`\);/);
  const css = readFileSync(new URL('../../../../board3d/integration.css', import.meta.url), 'utf8');
  assert.match(css, /\.vtt3d-compass__bezel \{ fill: none; stroke: url\(#vtt3dCompassGold\);/);
});
