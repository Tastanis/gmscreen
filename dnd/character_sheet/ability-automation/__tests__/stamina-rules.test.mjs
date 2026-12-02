import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// Brandon, November 29, 2026: a kill makes a monster dead and a hero dying ("Dead is for monsters only"); a protector
// who takes the full hit has the ability moved onto them ("only if they take the full hit or it says they take the
// ability damages"); "can't be reduced below 1" stops the damage there.

const onTarget = (effects, extra = {}) => ({ schema: 'ability-automation/v3', keywords: ['Melee', 'Strike', 'Weapon'], ...extra, cards: [
  { type: 'target', name: 'target', mode: 'token', predicate: 'creature', count: 1, distance: { form: 'melee', value: 1 } },
  { type: 'effect', target: 'target', effects }] });

async function run({ automation, name = 'Ability', board = {}, tokens = {}, heroes = ['fury'], target = { id: 'goblin', name: 'Goblin' }, promptAnswers = [] }) {
  const harness = await createAbilityAutomationHarness({});
  try {
    const result = await harness.runAutomation({
      automation, action: { id: 'a', name }, hero: { name: 'Frunk', stats: { might: 2 } }, heroName: 'Frunk',
      sourcePlacement: { id: 'fury', name: 'Frunk' }, attributes: { Might: 2 }, promptAnswers,
      targetSelections: [{ ...target, placement: { ...target } }],
      contextOverrides: { getPlacementById: (id) => tokens[id] || null, isHeroPlacement: (id) => heroes.includes(id), ...board },
    });
    return {
      result, chat: result.calls.postChat.map((c) => c.message).join('\n'),
      damaged: (result.calls.applyDamage || []).map((c) => [c.placementId || c.targetId, c.amount]),
      gained: (result.calls.applyCondition || []).map((c) => ({ to: c.placementId || c.targetId || c.target?.id, ...c.condition })),
    };
  } finally { harness.close(); }
}

test('"the target dies if it has 10 Stamina or less": checked against its Stamina now', async () => {
  const killed = [];
  const board = { killToken: async (payload) => { killed.push(payload.placementId); return { killed: true, hero: false, markedDead: true }; } };
  const automation = onTarget([{ kind: 'kill', ifStaminaAtMost: 10 }]);
  const low = await run({ automation, name: 'You Are Already Dead', board, tokens: { goblin: { id: 'goblin', hp: { current: '8', max: '40' } } } });
  assert.deepEqual(killed, ['goblin']);
  assert.match(low.chat, /Goblin dies\./);
  const high = await run({ automation, name: 'You Are Already Dead', board, tokens: { goblin: { id: 'goblin', hp: { current: '11', max: '40' } } } });
  assert.deepEqual(killed, ['goblin'], 'not killed a second time');
  assert.match(high.chat, /Goblin has more than 10 Stamina, so it lives\./);
});

test('"winded" as the limit; a hero that is killed is dying, not dead', async () => {
  const automation = onTarget([{ kind: 'kill', ifStaminaAtMost: 'winded' }]);
  const board = { killToken: async () => ({ killed: true, hero: true, markedDead: false }) };
  const { chat } = await run({ automation, board, target: { id: 'sharon', name: 'Sharon' }, tokens: { sharon: { id: 'sharon', hp: { current: '20', max: '40' } } } });
  assert.match(chat, /Sharon is dying\./);
  assert.equal(/dies/.test(chat), false);
});

test('on a player\'s page a monster\'s Stamina goes to 0 and the Director is told to mark it', async () => {
  const { chat } = await run({ automation: onTarget([{ kind: 'kill' }]), board: { killToken: async () => ({ killed: true, hero: false, markedDead: false }) } });
  assert.match(chat, /Goblin dies \(Director: mark it dead\)\./);
});

test('"its Stamina becomes its winded value"', async () => {
  const asked = [];
  const { chat } = await run({ automation: onTarget([{ kind: 'setStamina', to: 'winded' }]), board: { setStaminaOnToken: async (payload) => { asked.push(payload); return { current: 20, previous: 33 }; } } });
  assert.deepEqual(asked, [{ placementId: 'goblin', to: 'winded' }]);
  assert.match(chat, /Goblin's Stamina becomes 20\./);
});

test('"can\'t be reduced below 1 Stamina" is put on the creature as an effect that says so', async () => {
  const automation = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [{ kind: 'staminaFloor', amount: 1, duration: 'endOfTurn' }] }] };
  const { gained } = await run({ automation, name: 'Kinetic Shield' });
  assert.equal(gained.length, 1);
  assert.deepEqual([gained[0].to, gained[0].name, gained[0].label, gained[0].rider], ['fury', 'hiddenEffect', "Can't drop below 1 Stamina", { type: 'staminaFloor', amount: 1 }]);
});

test('a protector: the rule sits on the protected creature and names who takes its damage', async () => {
  const half = await run({ automation: onTarget([{ kind: 'protect', share: 'half' }]), name: 'Soulbound', target: { id: 'sharon', name: 'Sharon' } });
  assert.deepEqual([half.gained[0].to, half.gained[0].sourceId, half.gained[0].label, half.gained[0].rider], ['sharon', 'fury', 'Frunk takes half the damage', { type: 'damageRedirect', share: 'half' }]);
  const whole = await run({ automation: onTarget([{ kind: 'protect', whole: true }]), name: 'Sacred Bond', target: { id: 'sharon', name: 'Sharon' } });
  assert.deepEqual(whole.gained[0].rider, { type: 'damageRedirect', share: 'all', whole: true });
  assert.equal(whole.gained[0].label, 'Frunk takes what is aimed at them');
});

const strikeAndSlow = onTarget([{ kind: 'damage', amount: 6 }, { kind: 'condition', name: 'slowed', duration: 'saveEnds' }]);

test('the protector takes the full hit: the ability moves onto them, damage and condition both', async () => {
  const { damaged, gained, chat } = await run({ automation: strikeAndSlow, name: 'Club', heroes: ['sharon', 'cal'], target: { id: 'sharon', name: 'Sharon' },
    board: { getProtector: async (id) => (id === 'sharon' ? { id: 'cal', name: 'Cal', share: 'all', whole: true, label: 'Sacred Bond' } : null) } });
  assert.deepEqual(damaged, [['cal', 6]]);
  assert.deepEqual(gained.map((c) => [c.to, c.name]), [['cal', 'slowed']]);
  assert.equal((chat.match(/Cal takes this in Sharon's place \(Sacred Bond\)/g) || []).length, 1, 'said once');
});

test('a share of the damage is only damage: the ability stays on its target (the board moves the protector\'s part)', async () => {
  const { damaged, gained } = await run({ automation: strikeAndSlow, name: 'Club', heroes: ['sharon', 'cal'], target: { id: 'sharon', name: 'Sharon' },
    board: { getProtector: async () => ({ id: 'cal', name: 'Cal', share: 'half', whole: false }) } });
  assert.deepEqual(damaged, [['sharon', 6]]);
  assert.deepEqual(gained.map((c) => [c.to, c.name]), [['sharon', 'slowed']]);
});

test('what an ally does to the protected creature stays theirs: only the other side\'s abilities move', async () => {
  const { gained } = await run({ automation: onTarget([{ kind: 'condition', name: 'slowed', duration: 'saveEnds' }]), heroes: ['fury', 'sharon', 'cal'], target: { id: 'sharon', name: 'Sharon' },
    board: { getProtector: async () => ({ id: 'cal', name: 'Cal', share: 'all', whole: true }) } });
  assert.deepEqual(gained.map((c) => c.to), ['sharon']);
});

test('a condition moves from the user to the target', async () => {
  const moved = [];
  const tokens = { fury: { id: 'fury', conditions: [{ name: 'slowed', duration: { type: 'save-ends' } }, { name: 'hiddenEffect', hidden: true, label: 'x' }] } };
  const { chat } = await run({ automation: onTarget([{ kind: 'transferCondition' }]), name: 'Pain of Your Own Making', tokens,
    board: { moveCondition: async (payload) => { moved.push([payload.fromId, payload.toId, payload.condition.name]); return { moved: true }; } } });
  assert.deepEqual(moved, [['fury', 'goblin', 'slowed']], 'the one condition it has; never a hidden effect');
  assert.match(chat, /slowed moves from Frunk to Goblin\./);
});

test('nothing to move says so; the schema reads the five new effects clean', async () => {
  const { chat } = await run({ automation: onTarget([{ kind: 'transferCondition', which: 'all' }]), tokens: { fury: { id: 'fury' } }, board: { moveCondition: async () => ({ moved: true }) } });
  assert.match(chat, /has nothing to move/);
  const harness = await createAbilityAutomationHarness({});
  try {
    const automation = onTarget([{ kind: 'kill', ifStaminaAtMost: 'winded' }, { kind: 'setStamina', to: 0 }, { kind: 'staminaFloor', amount: 1 }, { kind: 'protect', share: 3, by: 'target' }, { kind: 'transferCondition', which: 'slowed', from: 'self' }]);
    assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []);
  } finally { harness.close(); }
});
