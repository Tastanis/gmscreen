import test from 'node:test';
import assert from 'node:assert/strict';
import { postCounter } from '../counter-write.js';

test('an interrupted Recovery is confirmed by receipt only, never a second POST', async () => {
  for (const scenario of ['recorded', 'different-hero', 'lost', 'timeout', 'gateway']) {
    const methods = [];
    const fields = { action: 'sync-vitals', character: 'cal', useRecovery: '1' };
    let operationId;
    const result = await postCounter('/sheet', fields, { timeoutMs: 20, checkMs: 50,
      fetchImpl: async (url, { method, body }) => {
        methods.push(method);
        if (method === 'POST') {
          operationId = body.get('operationId');
          if (scenario === 'timeout') return new Promise(() => {});
          if (scenario === 'gateway') return { ok: false, status: 503, json: async () => ({ success: false }) };
          throw new Error('lost reply');
        }
        assert.equal(new URL(url).searchParams.get('operationId'), operationId);
        return { ok: true, json: async () => ({ success: true, recorded: scenario !== 'lost', receipt: {
          operationId, action: fields.action, character: scenario === 'different-hero' ? 'other' : 'cal',
          response: { operationId, success: true, currentRecoveries: 4 },
        } }) };
      },
    });
    assert.ok(operationId);
    assert.deepEqual(methods, ['POST', 'GET']);
    if (['recorded', 'timeout', 'gateway'].includes(scenario)) assert.equal(result.currentRecoveries, 4);
    else assert.equal(result.unconfirmed, true);
  }
});

test('a refresh after losing both replies checks the previous Recovery before accepting a new spend', async () => {
  const data = new Map(), log = [];
  const storage = { getItem: k => data.get(k), setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) };
  const fields = { action: 'sync-vitals', character: 'cal', useRecovery: '1' };
  const send = () => postCounter('/sheet', fields, {
    actor: 'cal', storage,
    fetchImpl: async (url, { method, body }) => {
      const operationId = body?.get('operationId') ?? new URL(url).searchParams.get('operationId');
      log.push([method, operationId]);
      if (log.length <= 2) throw new Error('Disconnected');
      if (method === 'GET') return { ok: true, json: async () => ({ success: true, recorded: true, receipt: {
        operationId, action: fields.action, character: 'cal', response: { operationId, success: true, spent: 1 }
      } }) };
      return { ok: true, json: async () => ({ operationId, success: true, spent: 1 }) };
    }
  });
  assert.ok((await send()).unconfirmed);
  assert.equal(data.size, 1);
  assert.match((await send()).error, /already spent/);
  assert.equal(data.size, 0);
  assert.ok((await send()).success);
  assert.deepEqual(log.map(([method]) => method), ['POST', 'GET', 'GET', 'POST']);
  assert.equal(log[0][1], log[2][1]);
  assert.notEqual(log[2][1], log[3][1]);
});
