import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTeleportPrice, teleportReach, teleportCost, teleportCostBands, teleportCostLabel, teleportCostQuestion } from '../teleport-cost.js';

// Brandon, November 25, 2026, of a teleport that goes farther for Insight: show the free squares, show what one and
// two squares past them cost, ask before it is spent, and say what was spent.

const insight = (have, extra = {}) => ({ resource: 'Insight', squaresPer: 1, have, maxSpend: have, ...extra });

test('no price: nothing past the free distance is offered and nothing costs anything', () => {
  assert.equal(normalizeTeleportPrice(null), null);
  assert.equal(teleportReach(5, null), 5);
  assert.deepEqual(teleportCost(9, 5, null), { extra: 0, spend: 0, short: 0 });
  assert.equal(teleportCostQuestion(9, 5, null), null);
});

test('the map reaches as far as the hero can pay for', () => {
  assert.equal(teleportReach(5, insight(3)), 8);
  assert.equal(teleportReach(4, insight(0)), 4);
  assert.equal(teleportReach(5, insight(9, { maxSpend: 2 })), 7, 'an ability can cap the spend below what the hero has');
  assert.equal(teleportReach(5, insight(2, { squaresPer: 2 })), 9);
});

test('a landing inside the free distance costs nothing; each square past it costs one', () => {
  assert.deepEqual(teleportCost(5, 5, insight(3)), { extra: 0, spend: 0, short: 0 });
  assert.deepEqual(teleportCost(6, 5, insight(3)), { extra: 1, spend: 1, short: 0 });
  assert.deepEqual(teleportCost(7, 5, insight(3)), { extra: 2, spend: 2, short: 0 });
  assert.deepEqual(teleportCost(8, 5, insight(3)), { extra: 3, spend: 3, short: 0 });
});

test('a landing past what can be paid for is still a landing, and says what it is short by', () => {
  assert.deepEqual(teleportCost(10, 5, insight(3)), { extra: 5, spend: 5, short: 2 });
  const question = teleportCostQuestion(10, 5, insight(3));
  assert.equal(question.spend, 3, 'only what the hero has is spent');
  assert.equal(question.short, 2);
  assert.match(question.message, /2 more than can be spent/);
  assert.equal(question.confirmText, 'Spend 3 Insight');
  const broke = teleportCostQuestion(6, 5, insight(0));
  assert.equal(broke.spend, 0);
  assert.equal(broke.confirmText, 'Land there anyway');
});

test('two squares for each point: a part of a step still costs a whole point', () => {
  const price = insight(4, { squaresPer: 2 });
  assert.equal(teleportCost(6, 5, price).spend, 1);
  assert.equal(teleportCost(7, 5, price).spend, 1);
  assert.equal(teleportCost(8, 5, price).spend, 2);
});

test('the question names the squares, the price and what the hero has', () => {
  const question = teleportCostQuestion(7, 5, insight(4));
  assert.equal(question.message, 'Teleport 7 squares: 5 free, 2 more for 2 Insight.\nYou have 4 Insight.');
  assert.equal(question.confirmText, 'Spend 2 Insight');
  assert.equal(question.cancelText, 'Pick again');
  assert.equal(teleportCostQuestion(5, 5, insight(4)), null, 'a free landing asks nothing');
});

test('the offered squares are sorted into the free ones and a band for each price', () => {
  const origin = { column: 10, row: 10 };
  const cells = [
    { column: 10, row: 12 }, { column: 12, row: 12 }, { column: 13, row: 10 }, { column: 10, row: 6 }, { column: 14, row: 11 },
  ];
  const { free, bands } = teleportCostBands(cells, origin, 2, insight(2));
  assert.deepEqual(free, [{ column: 10, row: 12 }, { column: 12, row: 12 }]);
  assert.deepEqual(bands.map((band) => band.spend), [1, 2]);
  assert.deepEqual(bands[0].cells, [{ column: 13, row: 10 }]);
  assert.deepEqual(bands[1].cells, [{ column: 10, row: 6 }, { column: 14, row: 11 }]);
});

test('the label beside the landing', () => {
  assert.equal(teleportCostLabel(2, insight(5)), '2 Insight');
  assert.equal(teleportCostLabel(0, insight(5)), '');
  assert.equal(teleportCostLabel(2, null), '');
});
