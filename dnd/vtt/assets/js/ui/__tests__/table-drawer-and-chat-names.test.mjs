import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

// Brandon, November 17, 2026: "When i press a button on the left toolbar like Projects, or students. and I have
// students pinned already to the side bar, it should extend the side bar for me" and "chat shows pippa as 'player 6'".
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('a rail button for a window pinned in a shut side drawer slides the drawer out', () => {
  const table = read('../../../../../table/table.js');
  assert.match(table, /if \(windows\.has\(id\)\) \{ const w = windows\.get\(id\); if \(w\.state\.min\) restore\(w\); if \(w\.state\.dock && !w\.state\.open\) setOpen\(w, true\); focusWin\(w\);/);
});

test('a chat line names its sender by the players page, not the login id', () => {
  const chat = read('../../../../../js/chat-panel.js');
  assert.match(chat, /userSpan\.textContent = getParticipantLabel\(message\.user\) \|\| 'Unknown';/);
  assert.doesNotMatch(chat, /userSpan\.textContent = message\.user \|\|/);
  assert.match(chat, /banner\.append\(title, getParticipantLabel\(item\.user\)/);
  assert.match(chat, /getParticipantLabel\(message\.payload\.characterId\)/);
});

test('inventory labels and empty states follow Players while the selected folder retains its id', async () => {
  const { window } = new JSDOM('<body data-character="player6" data-user="player6"><div id="inventory-pane"></div></body>', { runScripts: 'outside-only' });
  try {
    window.dndPlayers = [{id: 'player6', name: 'Pippa', active: true}];
    window.fetch = async () => ({json: async () => ({success: true, data: {player6: {items: []}}})});
    window.eval(read('../../../../../character_sheet/inventory-tab.js'));
    await new Promise(resolve => setTimeout(resolve, 0));
    const pane = window.document.querySelector('#inventory-pane');
    assert.equal(pane.querySelector('[data-folder="player6"]').textContent.trim(), 'Pippa');
    assert.match(pane.textContent, /No items in Pippa yet/);
    assert.doesNotMatch(pane.textContent, /player ?6/i);
  } finally { window.close(); }
});
