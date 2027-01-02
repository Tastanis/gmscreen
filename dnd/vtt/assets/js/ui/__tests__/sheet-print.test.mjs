import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { makeSheetExports } from '../../../../../character_sheet/parts/sheet-export.js';
import { mergeWithDefaults } from '../../../../../character_sheet/parts/sheet-model.js';

function print(sheet, inventory) {
  const before = structuredClone(sheet);
  const html = makeSheetExports(sheet, 'hero').buildPrintableCharacterSheetHtml(inventory);
  assert.deepEqual(sheet, before);
  return new JSDOM(html).window.document;
}

test('the combat summary stands alone and all features follow the abilities in reading order', () => {
  const sheet = mergeWithDefaults({});
  sheet.sidebar.skills = { Tracking: { level: 'Trained', bonus: '+1' }, Jump: 'Untrained' };
  sheet.features = Array.from({length: 12}, (_, i) => ({title: 'Trait ' + i}));
  sheet.actions.mains = [{ name: 'Strike', cost: 'None' }];
  const doc = print(sheet);
  const front = doc.querySelector('.fs-page');
  assert.match(front.textContent, /Tracking/);
  assert.doesNotMatch(front.textContent, /Jump|Trait 0/);
  assert.match(doc.querySelector('.fs-skill-group').parentElement.textContent, /Tracking \+1/);
  assert.equal(doc.querySelector('.fs-flow .fs-ability-card h3').textContent, 'Strike');
  assert.equal(doc.querySelector('.fs-cost'), null);
  assert.deepEqual([...doc.querySelectorAll('.fs-feature h3')].map(el => el.textContent).slice(0, 12),
    sheet.features.map(feature => feature.title));
});

test('costs fit in the heading and only matching rule text is printed once', () => {
  const sheet = mergeWithDefaults({});
  sheet.actions = {
    triggers: [{
      name: 'Protect', cost: '3 Focus & a Recovery', trigger: 'An ally is hit.',
      description: '<p>Trigger: An ally is hit.</p><p>Effect: Block 4.</p>',
      tests: [{ additionalEffect: 'Block 4.' }],
    }, {
      name: 'Retaliate', trigger: 'You are hit.', description: 'Effect: Block 4.',
      tests: [{ additionalEffect: 'Block 5.' }],
    }, {
      name: 'Double', description: 'Repeat.',
      tests: [{ additionalEffect: 'Repeat.' }, { additionalEffect: 'Again.' }],
    }],
  };
  const [first, second, third] = print(sheet).querySelectorAll('.fs-ability-card');
  assert.equal(first.querySelector('.fs-ability-kind .fs-cost').textContent, 'Cost 3 Focus & a Recovery');
  assert.equal(first.textContent.match(/Trigger:/g).length, 1);
  assert.equal(first.textContent.match(/Effect:/g).length, 1);
  assert.equal(first.textContent.match(/Block 4/g).length, 1);
  assert.match(second.textContent, /Trigger: You are hit/);
  assert.match(second.textContent, /Block 5\.[\s\S]*Block 4\./);
  assert.equal(third.textContent.match(/Repeat\./g).length, 2);
});

test('personal and shared gear keep their effects, visibility and order', () => {
  const doc = print(mergeWithDefaults({}), {
    hero: { items: [{ name: 'First' }, { name: 'Hidden', visible: false }, { name: 'Second' }] },
    other: { items: [{ name: 'Private' }] },
    shared: { items: [{ name: 'Rope', effectSections: [{ title: 'Tie', text: 'Attach to a post.' }] },
      { name: 'Secret', visible: false }] },
  });
  assert.deepEqual([...doc.querySelectorAll('.fs-inventory-item strong')].map(el => el.textContent),
    ['First', 'Second', 'Rope']);
  assert.match(doc.querySelector('.fs-shared').textContent, /Rope[\s\S]*Tie:\s+Attach to a post/);
  assert.doesNotMatch(doc.body.textContent, /Private|Secret/);
});
