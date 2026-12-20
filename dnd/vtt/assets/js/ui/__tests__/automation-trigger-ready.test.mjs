import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  applyTriggerReadyState, changeReadyOffer, waitingPopups, readyOffers, offerKey,
  clearTriggerReadyState,
  shouldExpireReadyTriggerAtTurnEnd,
} from '../automation-trigger-ready.js';

describe('a reaction belongs to one offer', () => {
  const hit = (p, id, amount) => applyTriggerReadyState(p, {
    abilityId: 'block', sourceId: id, markCombatantId: 'archer', markRound: 1,
    eventSnapshot: { offerId: id, at: 42, payload: { amount }, popup: true },
  });

  test('two hits in the same millisecond stay distinct. Either may be used once', () => {
    for (const first of ['one', 'two']) {
      const p = {};
      hit(p, 'one', 11);
      hit(p, 'two', 4);
      assert.equal(hit(p, 'two', 4), null, 'delivery of an existing event is a no-op');
      assert.deepEqual(waitingPopups(p).map(({ snapshot }) => snapshot.payload.amount), [11, 4]);
      const other = first === 'one' ? 'two' : 'one';
      Object.assign(p, changeReadyOffer(p, { abilityId: 'block', key: first }));
      assert.deepEqual(readyOffers(p, 'block').map(offerKey), [other]);
      assert.equal(p.readyTriggerSources.block, other);
      assert.equal(changeReadyOffer(p, { abilityId: 'block', key: first }), null);
      Object.assign(p, changeReadyOffer(p, { abilityId: 'block', key: other }));
      assert.equal(p.hasReadyTrigger, false);
      assert.equal(changeReadyOffer(p, { abilityId: 'block', key: other }), null);
    }
  });

  test('putting away one popup leaves the reminder, other hits and the live token alone until accepted', () => {
    const p = {};
    hit(p, 'one', 11);
    hit(p, 'two', 4);
    const edit = changeReadyOffer({ ...p }, { abilityId: 'block', key: 'one', dismiss: true });
    assert.equal(waitingPopups(p).length, 2);
    Object.assign(p, edit);
    assert.deepEqual(waitingPopups(p).map(({ snapshot }) => offerKey(snapshot)), ['two']);
    assert.equal(readyOffers(p, 'block').length, 2);
    assert.equal(p.triggerMarkCombatantId, 'archer');
    assert.equal(changeReadyOffer(p, { abilityId: 'block', key: 'one', dismiss: true }), null);
  });

  test('reminders retained from before this update can be taken without discarding a later hit', () => {
    const p = { readyTriggerAbilities: ['block'], readyTriggerPayloads: { block: { at: 99, payload: { amount: 3 } } } };
    hit(p, 'new', 6);
    Object.assign(p, changeReadyOffer(p, { abilityId: 'block', key: '99' }));
    assert.deepEqual(readyOffers(p, 'block').map(offerKey), ['new']);
    assert.equal(changeReadyOffer(p, { abilityId: 'block', key: 'legacy' }), null);
  });
});

describe('applyTriggerReadyState mark context', () => {
  test('stamps the round and active combatant the trigger fired during', () => {
    const placement = { id: 'hero-1' };
    const result = applyTriggerReadyState(placement, {
      abilityId: 'shield-block',
      markRound: 2,
      markCombatantId: 'monster-1',
    });

    assert.equal(result.hasReadyTrigger, true);
    assert.equal(placement.triggerMarkRound, 2);
    assert.equal(placement.triggerMarkCombatantId, 'monster-1');
    assert.equal(placement.triggerSetAtPhase, null);
  });

  test('stamps null combatant when no turn is active', () => {
    const placement = { id: 'hero-1' };
    applyTriggerReadyState(placement, {
      abilityId: 'shield-block',
      markRound: 2,
      markCombatantId: null,
    });

    assert.equal(placement.triggerMarkCombatantId, null);
  });

  test('scrubs a legacy phase-tick stamp', () => {
    const placement = { id: 'hero-1', triggerSetAtPhase: 14 };
    applyTriggerReadyState(placement, {
      abilityId: 'shield-block',
      markRound: 1,
      markCombatantId: 'monster-1',
    });

    assert.equal(placement.triggerSetAtPhase, null);
  });
});

describe('clearTriggerReadyState mark context', () => {
  test('clears mark context when the last ability is removed', () => {
    const placement = { id: 'hero-1' };
    applyTriggerReadyState(placement, {
      abilityId: 'shield-block',
      markRound: 2,
      markCombatantId: 'monster-1',
    });
    const result = clearTriggerReadyState(placement, 'shield-block');

    assert.equal(result.hasReadyTrigger, false);
    assert.equal(placement.triggerMarkRound, null);
    assert.equal(placement.triggerMarkCombatantId, null);
  });

  test('keeps mark context while other abilities remain ready', () => {
    const placement = { id: 'hero-1' };
    applyTriggerReadyState(placement, {
      abilityId: 'shield-block',
      markRound: 2,
      markCombatantId: 'monster-1',
    });
    applyTriggerReadyState(placement, {
      abilityId: 'counterspell',
      markRound: 2,
      markCombatantId: 'monster-1',
    });
    const result = clearTriggerReadyState(placement, 'shield-block');

    assert.equal(result.hasReadyTrigger, true);
    assert.equal(placement.triggerMarkCombatantId, 'monster-1');
  });
});

describe('shouldExpireReadyTriggerAtTurnEnd', () => {
  test('expires when the combatant it fired during ends their turn', () => {
    const placement = { id: 'hero-1' };
    applyTriggerReadyState(placement, {
      abilityId: 'shield-block',
      markRound: 2,
      markCombatantId: 'monster-1',
    });

    assert.equal(shouldExpireReadyTriggerAtTurnEnd(placement, 'monster-1'), true);
  });

  test('survives other combatants ending their turns', () => {
    const placement = { id: 'hero-1' };
    applyTriggerReadyState(placement, {
      abilityId: 'shield-block',
      markRound: 2,
      markCombatantId: 'monster-1',
    });

    assert.equal(shouldExpireReadyTriggerAtTurnEnd(placement, 'hero-2'), false);
  });

  test('no-active-turn markers expire at the next turn end (forgot-to-start-turn rule)', () => {
    const placement = { id: 'hero-1' };
    applyTriggerReadyState(placement, {
      abilityId: 'shield-block',
      markRound: 2,
      markCombatantId: null,
    });

    assert.equal(shouldExpireReadyTriggerAtTurnEnd(placement, 'anyone'), true);
  });

  test('legacy markers without mark context expire at the next turn end', () => {
    const placement = {
      id: 'hero-1',
      hasReadyTrigger: true,
      readyTriggerAbilities: ['shield-block'],
      triggerSetAtPhase: 7,
    };

    assert.equal(shouldExpireReadyTriggerAtTurnEnd(placement, 'anyone'), true);
  });

  test('ignores placements with no ready trigger', () => {
    assert.equal(shouldExpireReadyTriggerAtTurnEnd({ id: 'hero-1' }, 'monster-1'), false);
    assert.equal(shouldExpireReadyTriggerAtTurnEnd(null, 'monster-1'), false);
  });

  test('does not expire combatant-stamped markers on a turn end with no combatant id', () => {
    const placement = { id: 'hero-1' };
    applyTriggerReadyState(placement, {
      abilityId: 'shield-block',
      markRound: 2,
      markCombatantId: 'monster-1',
    });

    assert.equal(shouldExpireReadyTriggerAtTurnEnd(placement, null), false);
  });
});
