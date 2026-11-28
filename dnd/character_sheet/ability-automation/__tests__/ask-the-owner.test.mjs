import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// Brandon, November 25, 2026: "these types of conditions often get attributed to the wrong player instead of to who
// they should". A question that is a target's own to answer ("spend a Recovery?") was asked of whoever clicked the
// ability. With "ask": "target" each target's player is asked on their own screen (the board sends it and hands the
// answer back), and the branch is applied to that target alone.

const rally = (extra = {}) => ({
  schema: 'ability-automation/v3',
  keywords: ['Magic', 'Ranged'],
  cards: [
    { type: 'target', name: 'allies', count: { value: 2, mode: 'upTo' }, predicate: 'ally' },
    { type: 'effect', target: 'allies', effects: [
      { kind: 'ifPrompt', question: 'Does {target} drop prone behind cover?', yesLabel: 'Drop prone', noLabel: 'Stay up', ask: 'target', ...extra,
        then: [{ kind: 'condition', name: 'prone', duration: 'endOfEncounter' }] }] },
  ],
});

async function run({ automation = rally(), ask, promptAnswers = [], withBoard = true }) {
  const harness = await createAbilityAutomationHarness({});
  const seen = [];
  try {
    const result = await harness.runAutomation({
      automation,
      action: { id: 'rally', name: 'Rally' },
      hero: { name: 'Cal', resource: { value: 0 } },
      heroName: 'Cal',
      sourcePlacement: { id: 'cal', name: 'Cal' },
      targetSelections: [{ id: 'sharon', name: 'Sharon', placement: { id: 'sharon', name: 'Sharon' } }, { id: 'zepha', name: 'Zepha', placement: { id: 'zepha', name: 'Zepha' } }],
      promptAnswers,
      contextOverrides: withBoard ? { askTokenOwner: async (payload) => { seen.push(payload); return ask(payload); } } : {},
    });
    return { result, seen };
  } finally { harness.close(); }
}
const chat = (result) => result.calls.postChat.map((c) => c.message).join('\n');
const gained = (result) => result.calls.applyCondition.map((c) => c.placementId || c.targetId || c.target?.id);

test('each target\'s player is asked, with that target\'s name; the yes applies to that target alone', async () => {
  const { result, seen } = await run({
    ask: (payload) => ({ routed: true, answer: payload.placementId === 'zepha', by: payload.placementId }),
  });
  assert.deepEqual(seen.map((p) => [p.placementId, p.question, p.yesLabel, p.noLabel, p.title, p.askedByName]), [
    ['sharon', 'Does Sharon drop prone behind cover?', 'Drop prone', 'Stay up', 'Rally', 'Cal'],
    ['zepha', 'Does Zepha drop prone behind cover?', 'Drop prone', 'Stay up', 'Rally', 'Cal'],
  ]);
  assert.deepEqual(gained(result), ['zepha']);
  assert.match(chat(result), /Does Sharon drop prone behind cover\? Stay up \(answered by sharon\)\./);
  assert.match(chat(result), /Does Zepha drop prone behind cover\? Drop prone \(answered by zepha\)\./);
});

test('the clicker\'s own creature, or "Answer it myself": asked on this page, one at a time', async () => {
  const { result } = await run({
    ask: (payload) => (payload.placementId === 'sharon' ? { routed: false, reason: 'here' } : { routed: true, answer: false, by: 'zepha' }),
    promptAnswers: [true],
  });
  assert.deepEqual(gained(result), ['sharon']);
  assert.match(chat(result), /Does Sharon drop prone behind cover\? Drop prone\./);
  assert.doesNotMatch(chat(result), /Sharon drop prone behind cover\? Drop prone \(answered/);
});

test('a board that cannot send it, or one that fails: asked here, never stuck', async () => {
  const broken = await run({ ask: () => { throw new Error('offline'); }, promptAnswers: [true, false] });
  assert.deepEqual(gained(broken.result), ['sharon']);
});

test('without "ask" (or with no board for it) it is one question to the clicker, as before', async () => {
  const before = await run({ automation: rally({ ask: undefined }), ask: () => ({ routed: true, answer: false }), promptAnswers: [true] });
  assert.equal(before.seen.length, 0);
  assert.deepEqual(gained(before.result), ['sharon', 'zepha']);
  const noBoard = await run({ withBoard: false, promptAnswers: [true] });
  assert.deepEqual(gained(noBoard.result), ['sharon', 'zepha']);
});

test('the schema keeps "ask": "target" and warns of anything else', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const { normalizeAutomation } = harness.window.AbilityAutomationSchema;
    const kept = normalizeAutomation(rally());
    assert.equal(kept.cards[1].effects[0].ask, 'target');
    const odd = normalizeAutomation(rally({ ask: 'everyone' }));
    assert.equal(odd.cards[1].effects[0].ask, undefined);
    assert.ok((odd.warnings || []).some((w) => /ask "everyone"/.test(w)), 'a warning names the unknown value');
    assert.match(harness.window.AbilityAutomationPrimitives.describeEffect(kept.cards[1].effects[0]), /^Ask each target's player "Does \{target\} drop prone behind cover\?"/);
  } finally { harness.close(); }
});
