import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// Recipes for Elementalist abilities of levels 1 to 5 that had none (ai-reference/vtt-json/elementalist-levels-1-5.json,
// November 26, 2026). Every one must read clean, and read the same when read twice (what a sheet saves is read again
// each time it is used). A few are run, the ones that lean on what was built for them.

const library = JSON.parse(readFileSync(new URL('../../../ai-reference/vtt-json/elementalist-levels-1-5.json', import.meta.url), 'utf8'));
const guard = (id) => ({ id, name: id, placement: { id, name: id } });

test('every recipe reads clean, and the same the second time', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const names = Object.keys(library);
    assert.ok(names.length >= 37, `${names.length} recipes`);
    for (const name of names) {
      const first = harness.validateAutomation(library[name], { strict: false });
      assert.deepEqual(first.issues, [], `${name}: ${first.issues.join(' | ')}`);
      const second = harness.validateAutomation(first.normalized, { strict: false });
      assert.deepEqual(second.issues, [], `${name}, read again: ${second.issues.join(' | ')}`);
      assert.deepEqual(second.normalized, first.normalized, `${name} changes when read again`);
    }
  } finally { harness.close(); }
});

async function run(name, options = {}) {
  const asked = { breakTerrain: [], raiseTerrain: [] };
  const harness = await createAbilityAutomationHarness({});
  try {
    const result = await harness.runAutomation({
      automation: library[name], action: { id: 'a', name }, hero: { name: 'Zepha', resource: { value: 9 }, stats: { reason: 2 } }, heroName: 'Zepha',
      sourcePlacement: { id: 'zepha', name: 'Zepha' }, attributes: { Reason: 2 }, ...options,
      contextOverrides: {
        breakTerrain: async (payload) => { asked.breakTerrain.push(payload); return { broke: true, summary: '2 floor squares' }; },
        raiseTerrain: async (payload) => { asked.raiseTerrain.push(payload); return { raised: true, lifted: [] }; },
      },
    });
    return { result, asked, chat: result.calls.postChat.map((entry) => entry.message) };
  } finally { harness.close(); }
}

test('Meteoric Introduction: damage with Reason, and the push for the tier', async () => {
  const { result } = await run('Meteoric Introduction', { targetSelections: [guard('guard')], powerRollTiers: ['tier3'] });
  assert.equal(result.calls.applyDamage[0].amount, 10, '8 + Reason 2');
  assert.equal(result.calls.forceMove[0].distance, 4);
});

test('Ripples in the Earth: the burst is rolled, then a pillar as high as Reason rises in the chosen square', async () => {
  const { result, asked } = await run('Ripples in the Earth', {
    areaSelections: [{ template: { column: 3, row: 3, width: 5, height: 5 }, targets: [guard('guard')] }, { template: { column: 6, row: 5, width: 1, height: 1 }, targets: [] }],
    powerRollTiers: ['tier2'],
  });
  assert.equal(result.calls.applyDamage[0].amount, 5);
  assert.equal(asked.raiseTerrain.length, 1);
  assert.deepEqual([asked.raiseTerrain[0].height, asked.raiseTerrain[0].area.column, asked.raiseTerrain[0].area.row], [2, 6, 5]);
});

test('Instantaneous Excavation opens two squares of floor within 10; Maw of Earth breaks the floor in its area', async () => {
  const holes = await run('Instantaneous Excavation');
  const [{beforeFall, ...picked}] = holes.asked.breakTerrain;
  assert.equal(typeof beforeFall, 'function');
  assert.deepEqual(picked, { sourceId: 'zepha', count: 2, within: 10, what: 'floor', title: 'Open the ground' });
  const maw = await run('Maw of Earth', { areaSelections: [{ template: { column: 8, row: 8, width: 3, height: 3 }, targets: [guard('guard')] }], powerRollTiers: ['tier1'] });
  assert.equal(maw.result.calls.applyDamage[0].amount, 5);
  assert.deepEqual([maw.asked.breakTerrain[0].count, maw.asked.breakTerrain[0].what, maw.asked.breakTerrain[0].area.column], ['all', 'floor', 8]);
});

test('No More Than a Breeze: the three movement rules on the target until the start of the user\'s next turn', async () => {
  const { result } = await run('No More Than a Breeze', { targetSelections: [guard('sharon')] });
  const { condition, placementId } = result.calls.applyCondition[0];
  assert.equal(placementId, 'sharon');
  assert.deepEqual([condition.rider.moveThroughWalls, condition.rider.ignoreDifficultTerrain, condition.rider.noOpportunityAttacks], [true, true, true]);
  assert.deepEqual([condition.durationAt, condition.turnOf], ['start', 'source']);
});

test('Wall of Fire: fire damage equal to Reason for each square, on entering or starting a turn there', () => {
  const zone = library['Wall of Fire'].cards.find((card) => card.type === 'persistent');
  assert.deepEqual(zone.triggers, ['onEnter', 'onOccupantTurnStart']);
  assert.deepEqual(zone.effects, [{ kind: 'damage', amount: 0, attribute: 'Reason', damageType: 'fire', perSquare: true }]);
});

test('Acolyte of Earth: Stability +1 until the start of the user\'s next turn, by itself, each time an Earth ability is used', () => {
  const [card] = library['Acolyte of Earth (trigger)'].cards;
  assert.deepEqual(card.match, { event: 'actionUsed', filter: { whose: 'self', keywordsAny: ['Earth'] } });
  assert.equal(card.resolve, 'auto');
  assert.equal(card.effectTarget, 'self');
  assert.deepEqual(card.effects[0], { kind: 'buff', label: 'Acolyte of Earth', stabilityBonus: 1, stacks: true, duration: 'startOfTurn' }, 'cumulative');
});

// ---- levels 1 to 5: what needed nothing new built (November 26, 2026) ----
const zepha = { name: 'Zepha', resource: { value: 9 }, stats: { reason: 2 }, victories: 2 };

test('Breath of Dawn Remembered: a Recovery for whoever it happened to, and one more for each Essence spent', async () => {
  const { result } = await run('Breath of Dawn Remembered', {
    triggerPayload: { type: 'turnStart', payload: { placementId: 'sharon' } }, spendHeroicResourceResults: [{ spent: 2, resource: 'Essence' }],
  });
  assert.deepEqual(result.calls.spendRecoveryForTarget.map((call) => [call.placementId, call.recoveries]), [['sharon', 1], ['sharon', 2]]);
  const triggers = library['Breath of Dawn Remembered'].cards.filter((card) => card.type === 'trigger');
  assert.deepEqual(triggers.map((card) => card.match.event), ['turnStart', 'damage'], 'either sets it off');
  assert.ok(triggers.every((card) => card.resolve === undefined), 'the "!" lights; no popup at every ally turn');
});

test('Skin Like Castle Walls: half the damage back, and the Essence question can be declined', async () => {
  const { result, chat } = await run('Skin Like Castle Walls', {
    triggerPayload: { type: 'damage', payload: { placementId: 'sharon', targetId: 'sharon', sourceId: 'goblin', amount: 8, damageType: 'fire' } },
    spendHeroicResourceResults: [{ canceled: true }],
  });
  assert.deepEqual([result.calls.applyHeal[0].placementId, result.calls.applyHeal[0].amount], ['sharon', 4]);
  assert.ok(chat.some((line) => /sharon takes 4 of 8/.test(line)));
});

test('Subtle Relocation: Reason squares, and Reason more for 1 Essence', async () => {
  const paid = await run('Subtle Relocation', { triggerPayload: { type: 'move', payload: { placementId: 'sharon' } }, spendHeroicResourceResults: [{ spent: 1, resource: 'Essence' }] });
  assert.deepEqual([paid.result.calls.applyTeleport[0].placementId, paid.result.calls.applyTeleport[0].distance], ['sharon', 4], 'twice Reason 2');
  const free = await run('Subtle Relocation', { triggerPayload: { type: 'forcedMovement', payload: { targetIds: ['frunk'] } }, spendHeroicResourceResults: [{ canceled: true }] });
  assert.deepEqual([free.result.calls.applyTeleport[0].placementId, free.result.calls.applyTeleport[0].distance], ['frunk', 2]);
  const { spend } = library['Subtle Relocation'].cards.at(-1).effects[0];
  assert.deepEqual([spend.amount, spend.maxAmount, spend.perAttribute], [1, 1, 'Reason'], 'the map can show it as a paid band: nothing asked first');
});

test('Acolyte of the Green: offered after a Green ability that costs essence; temporary Stamina equal to Reason', async () => {
  const [card] = library['Acolyte of the Green (trigger)'].cards;
  assert.deepEqual(card.match, { event: 'powerRoll', filter: { whose: 'self', keywordsAny: ['Green'], costIncludes: 'Essence' } });
  assert.equal(card.resolve, 'popup');
  const { result } = await run('Acolyte of the Green (trigger)', { triggerPayload: { type: 'powerRoll', payload: { placementId: 'zepha' } }, targetSelections: [guard('sharon')] });
  assert.deepEqual([result.calls.applyHeal[0].placementId, result.calls.applyHeal[0].amount, result.calls.applyHeal[0].allowTempHp], ['sharon', 2, true]);
});

test('Shared Void Sense: one creature for each Victory, marked until the end of the next turn of whoever used it', async () => {
  const { result } = await run('Shared Void Sense', { hero: zepha, targetSelections: [guard('sharon'), guard('frunk')] });
  assert.deepEqual(result.calls.applyCondition.map((call) => [call.placementId, call.condition.turnOf]), [['sharon', 'source'], ['frunk', 'source']]);
  assert.equal(result.calls.selectTarget[0].pickTotal, 2);
});

test('Swarm of Spirits: the roll on enemies in the aura; allies within 3 get the two bonuses, and with no ally there nobody does', async () => {
  const { result, chat } = await run('Swarm of Spirits', { areaSelections: [{ template: { column: 1, row: 1, width: 7, height: 7 }, targets: [guard('goblin')] }], powerRollTiers: ['tier3'] });
  assert.equal(result.calls.applyDamage[0].amount, 9);
  assert.equal(result.calls.applyCondition.length, 0, 'not on whoever used it: "each ally in the area"');
  assert.ok(chat.some((line) => /nobody fits near Zepha/.test(line)));
  const cards = library['Swarm of Spirits'].cards;
  assert.deepEqual(cards[2].near, { group: 'self', within: 3, confirm: false });
  assert.deepEqual(cards[3].effects[0], { kind: 'buff', label: 'Swarm of Spirits', potencyResist: 1, saveBonus: 1, duration: 'endOfTurn', turnOf: 'source' });
  assert.equal(library['Swarm of Spirits'].maintenance.mode, 'repeat');
});

test('the Mantle auras: Reason squares, on and off at will, only with 3 essence and not dying', async () => {
  const bed = await run('Flowering Bed (aura)');
  const aura = bed.result.calls.setAura[0];
  assert.deepEqual([aura.radius, aura.toggle, aura.automation.affects, aura.automation.requires], [2, true, 'ally', { resourceMin: 3, notDying: true }]);
  assert.deepEqual(aura.automation.effects, [{ kind: 'temporaryStamina', amount: 0, attribute: 'Reason' }]);
  const quake = await run('Quaking Earth (aura)');
  assert.equal(quake.result.calls.setAura[0].automation.affects, 'enemy');
  assert.equal(quake.result.calls.setAura[0].automation.effects[0].kind, 'forcedMovement');
});

test('Smoldering Step: the 1-square aura goes off on a Fire ability of its owner and on fire damage to its owner', async () => {
  const { result } = await run('Smoldering Step (aura)');
  const { automation, radius } = result.calls.setAura[0];
  assert.equal(radius, 1);
  assert.equal(automation.autoOn, 'combatStart');
  assert.deepEqual(automation.triggers, [
    { event: 'actionUsed', target: 'occupants', whose: 'self', filter: { keywordsAny: ['Fire'] } },
    { event: 'damage', target: 'occupants', whose: 'self', filter: { damageType: ['fire'] } },
  ], 'the owner is the one it happens to; every enemy in the square around them is hit');
  assert.equal(automation.effects[0].ignoreImmunity, true);
});

test('Subverted Perception of Space names the limit on the creature; Pierce the Veil teleports Reason squares', async () => {
  const hit = await run('Subverted Perception of Space', { targetSelections: [guard('goblin')], powerRollTiers: ['tier3'] });
  assert.equal(hit.result.calls.applyDamage[0].amount, 17);
  assert.deepEqual([hit.result.calls.applyCondition[0].condition.name, hit.result.calls.applyCondition[0].condition.durationAt], ['Line of effect only to adjacent creatures and objects', 'start']);
  const miss = await run('Subverted Perception of Space', { targetSelections: [guard('goblin')], powerRollTiers: ['tier1'] });
  assert.equal(miss.result.calls.applyCondition.length, 0);
  const veil = await run('Pierce the Veil of Substance (trigger)', { triggerPayload: { type: 'actionUsed', payload: { placementId: 'zepha' } }, targetSelections: [guard('sharon')] });
  assert.deepEqual([veil.result.calls.applyTeleport[0].placementId, veil.result.calls.applyTeleport[0].distance], ['sharon', 2]);
});

test('the features: bonuses on the right abilities, and the ward gives its surge once a round by itself', () => {
  assert.deepEqual(library['Acolyte of the Mystery (feature)'].modifiers[0], { label: 'Acolyte of the Mystery', match: { keywordsAll: ['Magic', 'Ranged', 'Void'] }, apply: { rangeBonus: 2 } });
  assert.deepEqual(library['Enchantment of Distance (feature)'].modifiers[0].apply, { rangeBonus: 2 });
  assert.deepEqual(library['Enchantment of Destruction (feature)'].modifiers[0], { label: 'Enchantment of Destruction', match: { keywordsAll: ['Magic'] }, apply: { damageBonus: 1 } });
  assert.deepEqual(library['Enchantment of Celerity (feature)'].passives[0], { kind: 'movement', label: 'Enchantment of Celerity', speedBonus: 1, disengageBonus: 1 });
  const ward = library['Ward of Delightful Consequences (trigger)'];
  assert.deepEqual(ward.usageLimit, { scope: 'round', key: 'ward-of-delightful-consequences', target: 'self' });
  assert.deepEqual([ward.cards[0].resolve, ward.cards[0].effectTarget, ward.cards[0].effects], ['auto', 'self', [{ kind: 'surgeGain', amount: 1 }]]);
});

test('a spend rider: `else` when nothing is spent, `perSpent` multiplies by what was spent', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const automation = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [
      { kind: 'spend', resource: 'Essence', amount: 1, maxAmount: 'available', perSpent: true, effects: [{ kind: 'temporaryStamina', amount: 3, target: 'self' }], else: [{ kind: 'temporaryStamina', amount: 1, target: 'self' }] }] }] };
    assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []);
    const base = { automation, action: { id: 'a', name: 'Test' }, hero: zepha, heroName: 'Zepha', sourcePlacement: { id: 'zepha', name: 'Zepha' }, attributes: { Reason: 2 } };
    const three = await harness.runAutomation({ ...base, spendHeroicResourceResults: [{ spent: 3, resource: 'Essence' }] });
    assert.equal(three.calls.applyHeal[0].amount, 9, '3 for each of 3 spent');
    const second = await createAbilityAutomationHarness({});
    try {
      const none = await second.runAutomation({ ...base, spendHeroicResourceResults: [{ canceled: true }] });
      assert.equal(none.calls.applyHeal[0].amount, 1, 'nothing spent: the "otherwise"');
    } finally { second.close(); }
  } finally { harness.close(); }
});

test('an aura trigger keeps whose event it is when read back, and "self" counts an ability its owner used', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const once = harness.validateAutomation(library['Smoldering Step (aura)'], { strict: false }).normalized;
    const twice = harness.validateAutomation(once, { strict: false }).normalized;
    assert.deepEqual(twice.cards[0].effects[0].triggers.map((trigger) => trigger.whose), ['self', 'self']);
  } finally { harness.close(); }
  const board = readFileSync(new URL('../../../vtt/assets/js/ui/board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /const eventOf = payload\?\.placementId \|\| payload\?\.actorId \|\| '';\s*if \(whose === 'self'\) return Boolean\(owner\?\.id && eventOf === owner\.id\);/);
});

// ---- November 27, 2026: the parts that were still by hand ----
test('Skin Like Castle Walls: 1 Essence lowers the potency of that damage, and the board is asked about the creature that dealt it', async () => {
  const { result, chat } = await run('Skin Like Castle Walls', {
    triggerPayload: { type: 'damage', payload: { placementId: 'sharon', targetId: 'sharon', sourceId: 'goblin', actionId: 'spear', amount: 8 } },
    spendHeroicResourceResults: [{ spent: 1, resource: 'Essence' }],
    reducePotencyResults: [{ name: 'Sharon', ended: [{ name: 'Slowed', attribute: 'Might', from: 2, to: 1, score: 1 }], kept: [] }],
  });
  assert.deepEqual(result.calls.reducePotency, [{ placementId: 'sharon', sourceId: 'goblin', actionId: 'spear', amount: 1, abilityName: 'Skin Like Castle Walls' }]);
  assert.ok(chat.some((line) => /Slowed ended: it caught Might under 2, now under 1, and Sharon has 1/.test(line)), chat.join(' | '));
  const none = await run('Skin Like Castle Walls', {
    triggerPayload: { type: 'damage', payload: { placementId: 'sharon', targetId: 'sharon', sourceId: 'goblin', amount: 8 } }, spendHeroicResourceResults: [{ canceled: true }],
  });
  assert.equal(none.result.calls.reducePotency.length, 0, 'not paid for: nothing lowered');
});

test('a condition put on by a failed potency carries the potency it came from', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const automation = { schema: 'ability-automation/v3', cards: [
      { type: 'target', name: 'target', mode: 'token', predicate: 'enemy', count: 1, distance: { form: 'ranged', value: 10 } },
      { type: 'effect', target: 'target', effects: [{ kind: 'potency', attribute: 'Might', level: 'average', onFail: [{ kind: 'condition', name: 'slowed', duration: 'saveEnds' }] },
        { kind: 'condition', name: 'bleeding', duration: 'saveEnds' }] }] };
    assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []);
    const result = await harness.runAutomation({ automation, action: { id: 'spear', name: 'Spear' }, hero: zepha, heroName: 'Zepha', sourcePlacement: { id: 'zepha', name: 'Zepha' },
      targetSelections: [guard('goblin')], checkPotencyResults: [{ passes: true, threshold: 2, attributeValue: 1 }] });
    const [slowed, bleeding] = result.calls.applyCondition.map((call) => call.condition);
    assert.deepEqual(slowed.potency, { attribute: 'Might', threshold: 2, score: 1, actionId: 'spear' });
    assert.equal(bleeding.potency, undefined, 'the condition beside it, not gated by the potency, carries none');
  } finally { harness.close(); }
});

test('Disciple of Fire: surges equal to Victories when the fight starts, by itself', async () => {
  const [card] = library['Disciple of Fire (trigger)'].cards;
  assert.deepEqual([card.match.event, card.resolve, card.effectTarget], ['combatStart', 'auto', 'self']);
  assert.deepEqual(card.effects, [{ kind: 'surgeGain', amount: { source: 'victories' } }]);
  const { result } = await run('Disciple of Fire (trigger)', { hero: { ...zepha, victories: 3 }, triggerPayload: { type: 'combatStart', payload: { round: 1 } } });
  assert.deepEqual([result.calls.applySurgeGain[0].placementId, result.calls.applySurgeGain[0].amount], ['zepha', 3]);
});

test('Subtle Relocation leaves from any square of the move that set it off', async () => {
  const squares = [{ column: 2, row: 5 }, { column: 3, row: 5 }, { column: 4, row: 5 }, { column: 5, row: 5 }];
  const moved = await run('Subtle Relocation', { triggerPayload: { type: 'move', payload: { placementId: 'sharon', squares } }, spendHeroicResourceResults: [{ canceled: true }] });
  assert.deepEqual(moved.result.calls.applyTeleport[0].origins, squares);
  const turn = await run('Subtle Relocation', { triggerPayload: { type: 'turnStart', payload: { placementId: 'sharon' } }, spendHeroicResourceResults: [{ canceled: true }] });
  assert.equal(turn.result.calls.applyTeleport[0].origins, undefined, 'a turn start has no move to leave from');
});

test('Storm of Sands (move the area): the same size put down again, and the record told where', async () => {
  const placedArea = { id: 'zone_1', template: { column: 4, row: 4, width: 4, height: 4 }, shape: 'cube', affects: 'enemy', abilityName: 'Storm of Sands' };
  const { result, chat } = await run('Storm of Sands (move the area)', { placedArea, areaSelections: [{ template: { column: 7, row: 6, width: 4, height: 4 }, targets: [] }] });
  assert.deepEqual(result.calls.getPlacedArea[0], { casterId: 'zepha', abilityName: 'Storm of Sands' });
  const asked = result.calls.selectAreaTarget[0];
  assert.deepEqual([asked.shape, asked.width, asked.height], ['rectangle', 4, 4]);
  assert.match(asked.promptText, /Move Storm of Sands up to 5 squares/);
  assert.deepEqual(result.calls.movePlacedArea[0], { zoneId: 'zone_1', casterId: 'zepha', template: { column: 7, row: 6, width: 4, height: 4 }, maxDistance: 5 });
  assert.ok(chat.some((line) => /Storm of Sands moved 3 squares/.test(line)), chat.join(' | '));
  const gone = await run('Storm of Sands (move the area)', {});
  assert.ok(gone.chat.some((line) => /Storm of Sands is not on the map/.test(line)));
  assert.equal(gone.result.calls.selectAreaTarget.length, 0);
});

test('the board: an object is on nobody\'s side, a shift on your turn is the Disengage, and a lowered potency ends what it would not have put on', () => {
  const board = readFileSync(new URL('../../../vtt/assets/js/ui/board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /function getTeamForPlacementId\(placementId\) \{[\s\S]{0,700}objectRulesFor\(placement\)\) return null;/);
  assert.match(board, /function disengageSquaresFor\(placement\)[\s\S]{0,600}vitals\?\.disengage[\s\S]{0,300}disengageBonus/);
  assert.match(board, /if \(condition\.potency\.score >= to\) \{ ended\.push/);
  assert.match(board, /squares: squaresWalked\(stops\)/, 'a move tells its triggers every square it walked');
  // A trigger of the fight's start is listening before the start is fired, and its number is read from a fresh sheet.
  assert.match(board, /registerAuthoredTriggersForActiveScene\(\)\.catch[\s\S]{0,400}fireTimingBoundary\('combatStart'/);
  assert.match(board, /if \(amount == null\) \{ await getAutomationSheetForPlacement\(sourceId\);/);
  assert.deepEqual(library['Enchantment of Celerity (feature)'].passives[0], { kind: 'movement', label: 'Enchantment of Celerity', speedBonus: 1, disengageBonus: 1 });
});

// ---- November 28, 2026: from Brandon's first evening on the real map ----
test('Phase Inversion Strike: the one square opposite, and the push only for a target that was teleported', async () => {
  const { automation } = JSON.parse(readFileSync(new URL('../../../ai-reference/characters/uploads/pippa-phase-inversion-strike.json', import.meta.url), 'utf8'));
  const harness = await createAbilityAutomationHarness({});
  try {
    assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []);
    const base = { automation, action: { id: 'pis', name: 'Phase Inversion Strike' }, hero: { name: 'Pippa', stats: { agility: 2 } }, heroName: 'Pippa', sourcePlacement: { id: 'pippa', name: 'Pippa' },
      attributes: { Agility: 2 }, targetSelections: [guard('goblin')], powerRollTiers: ['tier2'] };
    const done = await harness.runAutomation(base);
    assert.deepEqual(done.calls.applyTeleport[0].opposite, { id: 'pippa' }, 'the board is asked for the square opposite the user');
    assert.deepEqual([done.calls.forceMove.length, done.calls.forceMove[0]?.distance], [1, 4], 'teleported: pushed 4 on tier 2');
  } finally { harness.close(); }
  const blocked = await createAbilityAutomationHarness({});
  try {
    const result = await blocked.runAutomation({ automation, action: { id: 'pis', name: 'Phase Inversion Strike' }, hero: { name: 'Pippa', stats: { agility: 2 } }, heroName: 'Pippa',
      sourcePlacement: { id: 'pippa', name: 'Pippa' }, attributes: { Agility: 2 }, targetSelections: [guard('goblin')], powerRollTiers: ['tier2'],
      contextOverrides: { applyTeleport: async () => ({ skipped: true, reason: 'no-opposite-square', why: 'Guard is in the square opposite', name: 'goblin' }) } });
    assert.equal(result.calls.forceMove.length, 1, 'not teleported: the push is still offered (never blocked)');
    assert.ok(result.calls.postChat.some((entry) => /is not teleported \(Guard is in the square opposite\)/.test(entry.message)));
    assert.ok(result.calls.postChat.some((entry) => /was not teleported\. By the book there is then no push: skip it to follow that/.test(entry.message)));
  } finally { blocked.close(); }
});

test('the board: squares past a wall are offered on a push, a squad is saved in one piece, and "Minions Drop" is the Director\'s alone', () => {
  const board = readFileSync(new URL('../../../vtt/assets/js/ui/board-interactions.js', import.meta.url), 'utf8');
  const view = readFileSync(new URL('../../../vtt/board3d/integration.mjs', import.meta.url), 'utf8');
  assert.match(board, /return \{ column: landing\.column, row: landing\.row, moved, asked,/);
  assert.match(board, /wallCells: \(r\.wallCells \|\| \[\]\)\.map/);
  assert.match(view, / · \$\{land\.wall\?'wall':'creature'\} \$\{land\.moved\}\$\{land\.damage>0\?` · damage \$\{land\.damage\}`:''\}/, '"Push 6 . wall 2 . damage 6"');
  assert.match(board, /onlyCells = \[\];/, 'no square opposite: nothing highlighted, nothing refused');
  assert.match(view, /const past=!priced&&guide\.movementKind!=='teleport'\?\(guide\.wallCells\|\|\[\]\):\[\];/);
  assert.match(board, /updatePlacementsByIds\(Array\.from\(squad\.memberIds\), \(target\) => \{/, 'one command for the squad, not one for each minion');
  assert.match(board, /function watchSquadPoolsForDrops\(\) \{\s+if \(!isGmUser\(\)\) return;/);
  assert.doesNotMatch(board.slice(board.indexOf('function applyMinionSquadDamage'), board.indexOf('function fireSquadMinionDeaths')), /showMinionKillPopup/, 'whoever dealt the damage is not shown it');
  assert.match(board, /tokenLayer\.addEventListener\('pointermove'/, 'the model\'s own box keeps the hover highlight');
});

test('"Universal" is a tab that starts shut, and a sheet\'s own Charge or Defend is listed under it', async () => {
  const universal = await import('../../../vtt/assets/js/ui/universal-actions.js');
  assert.equal(universal.universalOpen('mains'), false, 'shut until it is clicked');
  assert.match(universal.universalHeading('mains'), /<button type="button"[^>]*data-universal-toggle="mains" aria-expanded="false">Universal<\/button>/);
  const panel = readFileSync(new URL('../../../vtt/assets/js/ui/character-summary-panel.js', import.meta.url), 'utf8');
  assert.match(panel, /merged = \[\.\.\.ownFirst, \.\.\.freeStrikes, \.\.\.ownUniversal, \.\.\.universal\];/);
  const css = readFileSync(new URL('../../../vtt/assets/css/character-summary.css', import.meta.url), 'utf8');
  assert.match(css, /:not\(\.is-universal-open\) button\.vtt-character-ability-list__heading--universal ~ \* \{ display: none; \}/);
});

// ---- November 28, 2026 (later): what Brandon asked for after trying the first fixes ----
test('a cancelled turn takes its start-of-turn gain back and returns the same amount; Dead is the Director\'s and leaves the tracker', () => {
  const board = readFileSync(new URL('../../../vtt/assets/js/ui/board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /if \(eventType === 'turnStart' && rule\.effect\.kind === 'gain' && rule\.limit\) noteTurnStartGain\(rule, placement\.id, amount\);/);
  assert.match(board, /if \(type === 'turn\.cancel'\) \{[\s\S]{0,200}moveTurnStartGains\(combatantId \|\| previousCombatantId, 'gained', 'back'\)/);
  assert.match(board, /moveTurnStartGains\(combatantId, 'back', 'gained'\)[\s\S]{0,260}fireTimingBoundary\('turnStart'/, 'given back before the turn\'s own gains are looked at');
  assert.match(board, /async function moveTurnStartGains\(placementId, from, to\) \{\s+if \(!isGmUser\(\) \|\| !placementId\) return;/, 'one page does it: the Director\'s');
  assert.match(board, /\.concat\(isGmUser\(\) \? \['<option value="__dead">Dead \(off the tracker\)<\/option>'\] : \[\]\)/);
  assert.match(board, /function setPlacementDead\(placementId, dead\) \{\s+if \(!placementId \|\| !isGmUser\(\)\) return;/);
  const renderer = readFileSync(new URL('../../../vtt/assets/js/combat/combat-renderer.js', import.meta.url), 'utf8');
  assert.match(renderer, /const displayRepresentatives = callbacks\.buildDisplayRepresentatives\?\.\(visibleEntryIds\) \?\? new Map\(\);/, 'a group whose first creature is dead shows through another member');
});

test('an entry that takes no action is listed with the passives, and still runs as the kind it is', () => {
  const panel = readFileSync(new URL('../../../vtt/assets/js/ui/character-summary-panel.js', import.meta.url), 'utf8');
  assert.match(panel, /const takesNoAction = \(action\) => \/no action\/i\.test\(String\(action\?\.actionLabel \|\| ''\)\);/);
  assert.match(panel, /return \[\.\.\.heroPassives\(sheet\), \.\.\.moved\];/);
  assert.match(panel, /const token = activeToken, sheet = activeSheet, characterId = activeCharacterId;/, 'keep the hero that opened the prompt');
  assert.match(panel, /startAbilityAutomation\(sheet, action, action\._fromCategory \|\| abilityItem\.dataset\.abilityCategory, token, \{/);
});

test('a sheet\'s plain copy of a universal action gives way to it; one with its own recipe is kept', async () => {
  const universal = await import('../../../vtt/assets/js/ui/universal-actions.js');
  const data = JSON.parse(readFileSync(new URL('../universal-actions.json', import.meta.url), 'utf8'));
  assert.deepEqual([...universal.heroUniversalNames(data, 'mains')].sort(), ['charge', 'defend', 'heal']);
  assert.ok(universal.heroUniversalNames(data, 'maneuvers').has('push'), 'Knockback was written as "Push" on a sheet');
  assert.ok(universal.heroUniversalNames(data, 'maneuvers').has('knockback'));
  const panel = readFileSync(new URL('../../../vtt/assets/js/ui/character-summary-panel.js', import.meta.url), 'utf8');
  assert.match(panel, /const plainCopy = \(action\) => isUniversalName\(action\) && !hasAbilityAutomation\(action\?\.automation\);/);
  assert.match(panel, /const ownUniversal = baseList\.filter\(\(action\) => isUniversalName\(action\) && !plainCopy\(action\)\)/);
});
