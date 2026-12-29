import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createSaveFeedbackState, describeSaveFailure, mountSaveFeedback } from '../save-feedback.js';

test('an overlapping operation has its own timer and map warnings identify the earlier edit', () => {
  const dom = new JSDOM('<details hidden><summary></summary><div data-save-feedback-list></div><button data-dismiss-save-issues>Dismiss</button></details>');
  try {
    const root = dom.window.document.querySelector('details');
    let time = 0;
    const panel = mountSaveFeedback(root, { slowAfter: 1500, now: () => time });
    const update = (operationId, type, status) => panel.update({ operationId, type, status, field: 'walls' });
    update('one', 'environment.set', 'sending');
    time = 1550;
    update('two', 'placement.batch', 'sending');
    assert.match(root.textContent, /Waiting for confirmation of Walls and floors/);
    assert.doesNotMatch(root.textContent, /Token changes/);
    update('one', 'environment.set', 'accepted');
    assert.ok(root.hidden, 'the new save was just started');
    update('lost', 'environment.set', 'failed');
    time = 3051;
    update('three', 'token.move', 'sending');
    assert.match(root.textContent, /Saving 1… · 1 earlier save issue/);
    assert.match(root.textContent, /Waiting for confirmation of Token changes\./);
    assert.match(root.textContent, /Walls and floors: acceptance is unconfirmed/);
    update('two', 'placement.batch', 'accepted');
    update('three', 'token.move', 'accepted');
    assert.equal(root.hidden, false, 'unrelated successes cannot clear it');
    update('lost', 'environment.set', 'accepted');
    assert.ok(root.hidden);
  } finally { dom.window.close(); }
});

test('fast saves stay quiet, a slow save shows its status, and a recovered conflict clears only its own notice', async () => {
  const dom = new JSDOM('<details hidden><summary></summary><div data-save-feedback-list></div><button data-dismiss-save-issues>Dismiss</button></details>');
  try {
    const root = dom.window.document.querySelector('details');
    const feedback = mountSaveFeedback(root, { slowAfter: 10 });
    const update = (id, status, httpStatus) => feedback.update({ operationId: id, type: 'token.move', status, httpStatus });
    update('a', 'sending');
    assert.ok(root.hidden);
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.ok(!root.hidden && root.querySelector('button').hidden);
    assert.match(root.textContent, /Waiting for confirmation of Token movement/);
    update('a', 'accepted');
    assert.ok(root.hidden);
    update('b', 'rejected', 409);
    update('c', 'failed', 503);
    update('b', 'superseded');
    assert.equal(root.dataset.hasFailure, 'true');
    assert.match(root.textContent, /unconfirmed/);
    assert.doesNotMatch(root.textContent, /rejected/);
    root.querySelector('button').click();
    assert.ok(root.hidden);
  } finally { dom.window.close(); }
});

test('save notices keep unrelated failures and distinguish pending from accepted', () => {
  const state = createSaveFeedbackState();
  state.update({ operationId: 'a', type: 'token.move', status: 'sending' });
  assert.equal(state.snapshot().pending.length, 1);
  state.update({ operationId: 'a', type: 'token.move', status: 'rejected', httpStatus: 403, reason: 'You cannot move this token.' });
  state.update({ operationId: 'b', type: 'drawing.upsert', status: 'accepted' });
  assert.equal(state.snapshot().failures.length, 1);
  assert.equal(state.snapshot().pending.length, 0);
  assert.equal(state.snapshot().lastAccepted, 'drawing.upsert');
  assert.match(describeSaveFailure({ status: 403, message: 'You cannot move this token.' }), /rejected: You cannot move this token/);
  assert.doesNotMatch(describeSaveFailure({ status: 403 }), /sign in/);
  assert.match(describeSaveFailure({ status: 401 }), /sign in/);
  assert.match(describeSaveFailure({ message: 'Network unavailable' }), /unconfirmed/);
  state.dismiss(); assert.equal(state.snapshot().failures.length, 0);
});
