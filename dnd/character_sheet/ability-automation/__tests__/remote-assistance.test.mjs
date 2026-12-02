import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { createAbilityAutomationHarness } from './support/automation-harness.mjs';
import { getPowerRollSuggestions } from '../../../vtt/assets/js/ui/power-roll-suggestions.js';

// Brandon, December 1, 2026: "Remote assistance is working to give enemies edges on the PC who has it on them. So
// indgo gave sharon remote assistance, then she used it, it didnt go away, then an enemy attacked sharon and the
// enemy got remote assistance on his attack."
//
// The book: "The next ability roll an ally makes against the target before the start of your next turn gains an
// edge." The buff said "rolls against this creature gain an edge" and nothing of whose, so the goblin that rolled
// against Sharon was given it. It now says whose (`rolledBy: "ally"`, counted from the Talent): an ally of the
// Talent's who rolls against the bearer sees it ticked and named and uses it up; nobody else is offered it. Picking
// one of the Talent's own side is never refused: chat says what the edge does there.
//
// The recipe is run here against the roll window's own list (power-roll-suggestions.js) and a small stand-in for the
// board's tokens, so the whole path is the real one: the buff as the runner writes it, read back for each roll.

const catalog = JSON.parse(readFileSync(new URL('../../builder/ability-catalog.json', import.meta.url), 'utf8'));
const remote = catalog.abilities['talent-remote-assistance'];
const strike = { schema: 'ability-automation/v3', keywords: ['Melee', 'Strike', 'Weapon'], cards: [
  { type: 'target', name: 'primary', mode: 'token', predicate: 'creature', count: { value: 1, mode: 'exact' }, distance: { form: 'melee', value: 1 } },
  { type: 'powerRoll', attribute: 'Might', target: 'primary', tiers: {
    tier1: { effects: [{ kind: 'damage', amount: 2 }] }, tier2: { effects: [{ kind: 'damage', amount: 4 }] }, tier3: { effects: [{ kind: 'damage', amount: 6 }] } } }] };

function table() {
  // Sharon and the goblin stand side by side; the others stand well away, so nobody flanks anybody and the only edge
  // a roll can have here is the one under test.
  const token = (id, name, team, column, row) => ({ id, name, team, column, row, width: 1, height: 1, conditions: [] });
  const tokens = [token('indigo', 'Indigo', 'ally', 1, 9), token('sharon', 'Sharon', 'ally', 3, 1), token('cal', 'Cal', 'ally', 12, 9),
    token('gob', 'Goblin', 'enemy', 4, 1), token('orc', 'Orc', 'enemy', 20, 5)];
  const byId = Object.fromEntries(tokens.map((item) => [item.id, item]));
  const offered = [];   // what each roll window was offered from buffs, in order
  const used = [];      // what each accepted roll used up
  const board = {
    getPlacementById: (id) => byId[id] || null,
    getActiveScenePlacements: () => tokens,
    applyCondition: ({ placementId, condition, sourceId }) => {
      byId[placementId].conditions.push({ ...condition, sourceId: condition.sourceId || sourceId });
      return { applied: true };
    },
    getPowerRollSuggestions: (payload) => {
      const list = getPowerRollSuggestions({ actor: byId[payload.actorId], targets: payload.targetIds.map((id) => byId[id]), placements: tokens, context: payload });
      offered.push(list.filter((entry) => entry.id.startsWith('hidden-effect')).map((entry) => [entry.label, entry.kind, entry.active]));
      return list;
    },
    // As the board does it (consumeBoardRollRiders): a buff used up by its next roll comes off the token.
    consumeRollRiders: (payload) => {
      payload.suggestions.forEach((suggestion) => {
        if (suggestion.consume !== 'nextMatchingRoll') return;
        byId[suggestion.conditionRef.placementId].conditions.splice(suggestion.conditionRef.conditionIndex, 1);
        used.push(suggestion.label);
      });
      return { removed: used.length };
    },
  };
  const run = async (who, automation, name, options = {}) => {
    const harness = await createAbilityAutomationHarness({ targets: tokens });
    try {
      const result = await harness.runAutomation({
        automation, action: { id: name, name, actionLabel: 'Main Action', tags: automation.keywords || [] },
        sourcePlacement: byId[who], heroName: byId[who].name, hero: { name: byId[who].name, stats: { might: 2, reason: 2 }, resource: { value: 3 } },
        attributes: { Might: 2, Reason: 2 }, powerRollTiers: ['tier1'], contextOverrides: board, ...options,
      });
      return { ...result, chat: result.calls.postChat.map((entry) => entry.message).join('\n') };
    } finally { harness.close(); }
  };
  const total = (result) => result.calls.fireTriggerEvent.find((event) => event.eventType === 'powerRoll').payload.rollTotal;
  return {
    byId, offered, used, total,
    assist: (targetId) => run('indigo', remote.automation, remote.name, { targetSelections: [byId[targetId]], spendHeroicResourceResults: [{ canceled: true }],
      contextOverrides: { ...board, checkScopedFlag: () => ({ set: false }), setScopedFlag: () => ({ set: true }) } }),
    strike: (who, targetId) => run(who, strike, 'Strike', { targetSelections: [byId[targetId]] }),
  };
}

const LABEL = 'Remote Assistance (an edge on the next ability roll an ally of its user makes against this)';

test('the catalog recipe says whose rolls the edge is for, how long it waits, and what the pick is for', () => {
  const buff = remote.automation.cards.at(-1).effects[0];
  assert.deepEqual([buff.kind, buff.modifier, buff.side, buff.rolledBy, buff.duration, buff.consume],
    ['buff', 'edge', 'against', 'ally', 'startOfTurn', 'nextRoll']);
  const picks = remote.automation.cards.find((card) => card.type === 'branch');
  assert.equal(picks.else[0].promptText, 'Pick the creature or object your allies will have an edge against (within 10 squares).');
  assert.equal(picks.then[0].promptText, 'Pick the two creatures or objects your allies will have an edge against (within 10 squares).');
  assert.equal(picks.else[0].predicate, 'creatureOrObject', 'any creature or object can still be picked: nothing is refused');
});

test('on an enemy: an ally\'s roll against it has the edge ticked and named, that roll uses it up, and the Talent\'s own roll does not', async () => {
  const game = table();
  const cast = await game.assist('gob');
  assert.equal(cast.calls.selectTarget[0].promptText, 'Pick the creature or object your allies will have an edge against (within 10 squares).');
  const [buff] = game.byId.gob.conditions;
  assert.deepEqual([buff.label, buff.sourceId, buff.rider.modifier, buff.rider.side, buff.rider.rolledBy, buff.rider.consume],
    [LABEL, 'indigo', 'edge', 'against', 'ally', 'nextMatchingRoll']);
  assert.deepEqual([buff.durationAt, buff.turnOf], ['start', 'source'], 'unused, it ends at the start of Indigo\'s next turn');
  assert.doesNotMatch(cast.chat, /is on Indigo's side/, 'put where the book means it: nothing to explain');

  // The Talent is not her own ally: "the next ability roll an ally makes".
  const own = await game.strike('indigo', 'gob');
  assert.deepEqual(game.offered.at(-1), []);
  assert.deepEqual(game.used, []);

  const first = await game.strike('sharon', 'gob');
  assert.deepEqual(game.offered.at(-1), [[LABEL, 'edge', true]], 'ticked on, by name');
  assert.equal(game.total(first), game.total(own) + 2, 'the edge is in the roll');
  assert.deepEqual(game.used, [LABEL], 'used up by that roll');
  assert.deepEqual(game.byId.gob.conditions, []);

  const second = await game.strike('cal', 'gob');
  assert.deepEqual(game.offered.at(-1), [], 'once: the next ally has none');
  assert.equal(game.total(second), game.total(own));
});

test('on an ally (as at the table): no enemy is ever given it, her own roll is not what it is for, and chat says so', async () => {
  const game = table();
  const cast = await game.assist('sharon');
  assert.equal(game.byId.sharon.conditions.length, 1, 'the pick is not refused');
  assert.match(cast.chat, /Indigo - Remote Assistance: Sharon is on Indigo's side: the edge is only for the next ability roll one of Indigo's allies makes against Sharon\. It does nothing for Sharon's own rolls\./);

  // "then an enemy attacked sharon and the enemy got remote assistance on his attack": not any more.
  const plain = await game.strike('orc', 'cal');
  const attack = await game.strike('gob', 'sharon');
  assert.deepEqual(game.offered.at(-1), [], 'the goblin\'s roll window does not have it');
  assert.equal(game.total(attack), game.total(plain), 'no edge in the goblin\'s roll');
  assert.equal(game.byId.sharon.conditions.length, 1);

  // "then she used it, it didnt go away": by the book her own roll is not a roll against her, so it stays.
  await game.strike('sharon', 'gob');
  assert.deepEqual(game.offered.at(-1), []);
  assert.deepEqual(game.used, []);
  assert.equal(game.byId.sharon.conditions.length, 1);
});

// ------------------------------------------------------------- the other recipes that say "rolls against it"
//
// Two more say whose rolls in the book: the Tactician's Mark ("you and allies within your line of effect gain an edge
// on power rolls made against that creature") and the Censor's Behold a Shield of Faith! ("enemies take a bane on
// ability rolls made against you or any ally adjacent to you"). The rest say "any ability roll made against the
// target" and stay anybody's.

test('Mark is for the Tactician and their allies; Behold a Shield of Faith! is for the Censor\'s enemies', () => {
  const mark = catalog.abilities['tactician-mark'].automation.cards[1].effects.find((effect) => effect.kind === 'buff');
  assert.deepEqual([mark.side, mark.rolledBy, mark.consume], ['against', 'selfOrAlly', 'duration']);
  const shield = catalog.abilities['censor-ability-5'];
  assert.equal(shield.name, 'Behold a Shield of Faith!');
  const aura = shield.automation.cards.at(-1).effects.find((effect) => effect.kind === 'aura');
  assert.deepEqual(aura.occupants, { modifier: 'bane', side: 'against', rolledBy: 'enemy' });
  for (const [id, name] of [['shadow-look', 'Look!'], ['talent-precognition', 'Precognition'], ['fury-shower-of-blood', 'Shower of Blood']]) {
    const entry = catalog.abilities[id];
    assert.equal(entry.name, name);
    assert.match(JSON.stringify(entry.automation), /"side":"against"/, `${name} is about rolls against the bearer`);
    assert.doesNotMatch(JSON.stringify(entry.automation), /rolledBy/, `${name}: the book says any ability roll`);
  }
});

test('the recipe reader keeps rolledBy on a buff and an aura, and says when it is misused', async () => {
  const harness = await createAbilityAutomationHarness();
  try {
    const read = (effect) => harness.validateAutomation({ schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [effect] }] }, { strict: false });
    const buff = (extra) => read({ kind: 'buff', label: 'X', modifier: 'edge', ...extra });
    assert.equal(buff({ side: 'against', rolledBy: 'Allies' }).normalized.cards[0].effects[0].rolledBy, 'ally');
    assert.equal(buff({ side: 'against', rolledBy: 'self and allies' }).normalized.cards[0].effects[0].rolledBy, 'selfOrAlly');
    assert.equal(buff({ side: 'against', rolledBy: 'enemy' }).normalized.cards[0].effects[0].rolledBy, 'enemy');
    assert.deepEqual(buff({ side: 'against', rolledBy: 'enemy' }).issues, []);
    assert.equal(buff({ side: 'against' }).normalized.cards[0].effects[0].rolledBy, undefined, 'unsaid: anybody\'s');
    const own = buff({ rolledBy: 'ally' });
    assert.equal(own.normalized.cards[0].effects[0].rolledBy, undefined);
    assert.match(own.issues.join('\n'), /rolledBy is for a buff with "side": "against"/);
    assert.match(buff({ side: 'against', rolledBy: 'friends' }).issues.join('\n'), /rolledBy must be ally, selfOrAlly or enemy/);
    const aura = read({ kind: 'aura', enabled: true, radius: 1, affects: 'selfAndAlly', occupants: { modifier: 'bane', side: 'against', rolledBy: 'enemies' } });
    assert.deepEqual(aura.normalized.cards[0].effects[0].occupants, { modifier: 'bane', side: 'against', rolledBy: 'enemy' });
    assert.deepEqual(aura.issues, []);
  } finally { harness.close(); }
});

test('the board hands an aura\'s rule to the roll window with who owns the aura, and keeps whose rolls it is for', () => {
  const board = readFileSync(new URL('../../../vtt/assets/js/ui/board-interactions.js', import.meta.url), 'utf8');
  const start = board.indexOf('  function normalizeAuraStanding(value) {');
  const end = board.indexOf('  function auraStandingRulesFor(placementLike) {');
  assert.ok(start > 0 && end > start);
  const normalizeAuraStanding = new Function(`${board.slice(start, end)}; return normalizeAuraStanding;`)();
  assert.deepEqual(normalizeAuraStanding({ modifier: 'bane', side: 'against', rolledBy: 'enemy' }), { modifier: 'bane', side: 'against', rolledBy: 'enemy' });
  assert.deepEqual(normalizeAuraStanding({ modifier: 'bane', side: 'against' }), { modifier: 'bane', side: 'against' });
  assert.deepEqual(normalizeAuraStanding({ modifier: 'edge', rolledBy: 'ally' }), { modifier: 'edge', side: 'own' }, 'only a rule about rolls against them has a roller');
  assert.match(board.slice(end, end + 900), /found\.push\(\{ label: automation\.abilityName \|\| 'Aura', rules, sourceId: owner\.id \}\);/);
});
