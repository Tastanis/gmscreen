import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const page = fs.readFileSync(new URL('../index.php', import.meta.url), 'utf8');
const start = page.indexOf('const HALL_IMG =');
const end = page.indexOf('function render()', start);
assert.ok(start >= 0 && end > start);
const list = (name, gm, data = {}) => vm.runInNewContext(
  page.slice(start, end) + '\nimgList()',
  { cur: { t: { thing: { name } }, data }, role: { gm } }
);
const foundry = 'Breach-knuckle Foundry';
const paintings = ['breach-knuckle-foundry.webp', 'breach-knuckle-foundry-interior.webp'];

test('the foundry keeps both paintings without a saved note on either current hex', () => {
  for (const gm of [true, false]) {
    const items = list(foundry, gm);
    assert.deepEqual(Array.from(items, item => item.f), paintings);
    for (const item of items) {
      assert.equal(item.sec, 'hall');
      assert.equal(item.url, 'images/' + item.f);
      const bytes = fs.readFileSync(new URL('../' + item.url, import.meta.url));
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    }
  }
});

test('built-in paintings preserve the visibility and order of uploaded images', () => {
  const data = {
    player: { images: [{ filename: 'player.webp' }, { filename: 'shared.webp', shared_from: 'gm' }] },
    gm: { images: [{ filename: 'private.webp' }, { filename: 'shared.webp' }] }
  };
  assert.deepEqual(Array.from(list(foundry, true, data), x => x.f),
    [...paintings, 'private.webp', 'shared.webp', 'player.webp']);
  assert.deepEqual(Array.from(list(foundry, false, data), x => x.f),
    [...paintings, 'player.webp', 'shared.webp']);
  assert.deepEqual(Array.from(list('Kollema Hall', false), x => x.f), ['kollema-hall.webp']);
  assert.equal(list('Unpainted site', true).length, 0);
});
