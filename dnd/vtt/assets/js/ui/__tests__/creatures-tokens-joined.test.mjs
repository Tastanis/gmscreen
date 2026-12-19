// Creatures and the map's Tokens are one window (Brandon, December 2, 2026): "let's fold those into one. Use sort of
// the [look] of the creatures but make sure it has the functionality of tokens and it opens in the vtt too. Dragging
// from it puts them on the map and it shows all monsters. There is also no reason to have me make a monster and then
// separately make a monster token. If I've imported a monster, it should just have a token show up in the creatures."
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fetchTokens } from '../../services/token-service.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const board = read('../board-interactions.js');
const library = read('../token-library.js');
const apps = read('../../../../../table/table-apps.js');
const embed = read('../../../../../table/vtt-embed.js');
const monsterTokens = read('../../../../lib/MonsterTokens.php');

test('a valid empty token list is different from a failed refresh', async (t) => {
  const endpoint = '/dnd/vtt/api/tokens.php';
  const reply = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true, data: [] }));
  for (const data of [[], { items: [], folders: [] }, { tokens: [{ id: 'pilot' }] }]) {
    reply.mock.mockImplementation(async () => Response.json({ success: true, data }));
    assert.deepEqual(await fetchTokens(endpoint), data);
  }
  for (const body of [{ success: false, data: [] }, { success: true }, { success: true, data: { items: 'invalid' } }]) {
    reply.mock.mockImplementation(async () => Response.json(body));
    await assert.rejects(fetchTokens(endpoint), /Invalid token library response/);
  }
  reply.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  await assert.rejects(fetchTokens(endpoint), /Unable to load tokens/);
});

test('an older token refresh cannot undo a folder saved during the read', async (t) => {
  let revision = 0;
  const folder = { id: 'f', name: 'New folder' };
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(options);
    const folders = revision ? [folder] : [];
    revision = 1;
    return Response.json({ success: true, data: { items: [], folders } });
  });
  const { folders } = await fetchTokens('/dnd/vtt/api/tokens.php', () => revision);
  assert.deepEqual(folders, [folder]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].signal, calls[1].signal);
  assert.ok(calls.every(call => !call.method || call.method === 'GET'));
});

test('the board places a library token at a point, the same way a drop on the map does', () => {
  assert.match(board, /placeTokenTemplate\(template, event\);\r?\n  \};/, 'the drop hands over to the one placing function');
  assert.match(board, /window\.vttPlaceTokenTemplate = \(template, clientX, clientY\) =>/);
  assert.match(board, /placeTokenTemplate\(template, \{ clientX, clientY \}\) === true/);
});

test('the token library gives the Creatures window its tokens, what to place, and its own token details', () => {
  for (const part of ['tokens: () =>', 'templateFor(tokenId, { testDummy = false } = {})', 'edit(tokenId, clientX, clientY)', 'onChange(watcher)']) {
    assert.ok(library.includes(part), part);
  }
  // The details open while the token panel is shut: they are on the page, not inside the panel.
  assert.match(library, /\(root\.ownerDocument\?\.body \|\| root\)\.appendChild\(element\);/);
});

test('the Creatures window shows the library and places and edits through it', () => {
  assert.match(apps, /lib\.tokens\(\)/);
  assert.match(apps, /lib\.templateFor\(e\.id, \{ testDummy: asDummy \}\)/);
  assert.match(apps, /v\.vttPlaceTokenTemplate\?\.\(template, cx - fr\.left, cy - fr\.top\)/);
  assert.match(apps, /lib\.edit\(e\.id, x, y\)/);
  // A monster with a token made by hand as well is shown once.
  assert.match(apps, /filter\(\(t\) => !\(t\.source === 'monster-creator' && handMade\.has\(String\(t\.monsterId\)\)\)\)/);
  // Hidden from the players or not when placed is the Director's choice; never for a hero.
  assert.match(apps, /if \(!asDummy && e\.kind !== 'hero'\) template\.hidden = hidden;/);
});

test('one button: the map tool opens the Table window, and the rail does not repeat it', () => {
  assert.match(embed, /\{ id: 'tokens', t: 'Creatures',/);
  assert.match(embed, /if \(id === 'tokens'\) \{ let opened = false; try \{ opened = !!window\.parent\?\.TableApps\?\.creatures\?\.\(\); \}/);
  assert.match(apps, /window\.TableApps = \{ creatures: \(\) => apps\.creatures\(\) \};/);
  assert.match(apps, /tools\.filter\(\(t\) => !t\.sep && t\.id !== 'tokens'\)/);
});

test('a monster made or imported is a token without a token being made', () => {
  assert.match(monsterTokens, /Every monster in the Monster Creator is a token in the token library/);
  assert.match(monsterTokens, /public static function merge\(array \$payload, array \$overrides, \?array \$catalog = null\): array/);
});
