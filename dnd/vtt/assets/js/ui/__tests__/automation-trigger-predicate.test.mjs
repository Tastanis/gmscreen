import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildAutomationTriggerPredicate, namedCreature, straightApproach } from '../automation-trigger-predicate.js';

const TEAMS = { sharon: 'heroes', frunk: 'heroes', goblin: 'monsters' };

function makeEnv(overrides = {}) {
  return {
    getTeamForPlacementId: (id) => TEAMS[id] || null,
    getJudgedTargetForSource: () => null,
    getPlacementMark: () => null,
    getPlacementFromStore: () => null,
    ...overrides,
  };
}

function makeEntry(filter = {}, extra = {}) {
  return {
    casterId: 'sharon',
    casterTeam: 'heroes',
    targetIds: [],
    freeTriggered: true,
    match: { event: 'turnEnd', filter },
    ...extra,
  };
}

test('an enemy entering reach of the defender OR any exact named charge triggers once', () => {
  const filter = { whose: 'enemy', within: 2, alsoWithinName: 'Kragen Thornwhisper' };
  const check = buildAutomationTriggerPredicate(makeEntry({}, {match:{event:'entersSpace',filter}}), makeEnv({
    getActiveScenePlacements: () => [
      { id: 'other', name: 'Kragen' },
      { id: 'leader', name: 'Kragen Thornwhisper #2' },
      { id: 'copy', monster: { name: 'Kragen Thornwhisper' } },
    ],
  }));
  const entry = { startGap: 3, nearestGap: 1 };
  const move = (watcher, gaps = entry, placementId = 'goblin') => check({ placementId, perWatcher: new Map([[watcher,gaps]]) });
  assert.equal(move('sharon'), true);
  assert.equal(move('leader'), true);
  assert.equal(move('copy'), true);
  assert.equal(move('other'), false);
  assert.equal(move('copy', { startGap:1, nearestGap:0 }), false);
  assert.equal(move('leader', entry, 'frunk'), false);
});

for (const event of ['damage', 'targeted']) {
  test(event + ' separates the incoming source from the recipient', () => {
    const check = filter => buildAutomationTriggerPredicate(makeEntry({}, { match: { event, filter } }), makeEnv());
    const other = check({ whose: 'self', excludeSelf: true });
    const hostile = check({ whose: 'self', source: 'enemy' });
    const hit = { targetId: 'sharon', amount: 5, sourceId: 'goblin' };
    assert.equal(other(hit), true);
    assert.equal(hostile(hit), true);
    for (const sourceId of ['', 'sharon']) {
      assert.equal(other({ ...hit, sourceId }), false);
      assert.equal(hostile({ ...hit, sourceId }), false);
    }
    assert.equal(other({ ...hit, sourceId: 'frunk' }), true);
    assert.equal(hostile({ ...hit, sourceId: 'frunk' }), false);
    assert.equal(other({ ...hit, targetId: 'frunk' }), false);
    assert.equal(hostile({ ...hit, targetId: 'frunk' }), false);
    const ally = check({ whose: 'ally', excludeSelf: true });
    assert.equal(ally(hit), false);
    assert.equal(ally({ ...hit, targetId: 'frunk' }), true);
  });
}

test('a protected creature matches an exact name or a numbered copy, only in the current scene', () => {
  for (const name of [' Bob ', 'Bob #2', 'bob (3)']) assert.equal(namedCreature({ name }, 'Bob'), true);
  for (const name of ['Bobcat', 'Bobby', 'Bob the other']) assert.equal(namedCreature({ name }, 'Bob'), false);
  const actors = { frunk: { id: 'frunk', name: 'Elowin' }, sharon: { id: 'sharon', name: 'Elowin the other' } };
  let nearby = Object.values(actors), distance = 1;
  const check = (event, filter) => buildAutomationTriggerPredicate(makeEntry({}, { match: { event, filter } }), makeEnv({
    getPlacementFromStore: id => actors[id], getActiveScenePlacements: () => nearby, getSquareDistance: () => distance,
  }));
  const hurt = check('damage', { targetName: 'Elowin' });
  assert.equal(hurt({ sourceId: 'goblin', targetId: 'frunk', amount: 2 }), true);
  assert.equal(hurt({ sourceId: 'goblin', targetId: 'sharon', amount: 2 }), false);
  const move = check('move', { endsNextTo: 'Elowin' });
  const payload = { placementId: 'goblin', distance: 2 };
  assert.equal(move(payload), true);
  distance = 2;
  assert.equal(move(payload), false);
  distance = 1;
  nearby = [actors.sharon];
  assert.equal(move(payload), false);
});

test('throw and catch distinguish the mover and source, vertical motion, and the size of the mover', () => {
  const token = { traits: { size: '1S' } };
  const filter = { sizeOne: true, byAnother: true, vertical: true };
  const check = buildAutomationTriggerPredicate(makeEntry({}, { match: { event: 'forcedMovement', filter } }),
    makeEnv({ getPlacementFromStore: () => token }));
  const payload = { sourceId: 'goblin', targetId: 'frunk', verb: 'verticalPush', distance: 2 };
  assert.equal(check(payload), true);
  assert.equal(check({ ...payload, sourceId: 'frunk' }), false);
  assert.equal(check({ ...payload, verb: 'slide' }), false);
  assert.equal(check({ ...payload, verb: 'push', vertical: { up: 1 } }), true);
  token.traits.size = '2';
  assert.equal(check(payload), false);
});

test('charge reactions reject a short, bent, doubled-back or retreating path and leave unknown movement for review', () => {
  const p = (column, row = 0) => ({ column, row });
  const approach = stops => straightApproach(stops, p(6), 3, (a,b) => Math.max(Math.abs(a.column-b.column), Math.abs(a.row-b.row)));
  assert.equal(approach([p(0), p(3)]), true);
  assert.equal(approach([p(0, 4), p(1, 3), p(3, 1)]), true);
  assert.equal(approach([p(3), p(0)]), false);
  assert.equal(approach([p(1), p(2)]), false);
  assert.equal(approach([p(0), p(1, 1), p(4)]), false);
  assert.equal(approach([p(0), p(2), p(1), p(3)]), false);
  assert.equal(approach([]), null);
});

test('turnEnd + whose:ally arms when another hero ends their turn', () => {
  const predicate = buildAutomationTriggerPredicate(makeEntry({ whose: 'ally' }), makeEnv());
  assert.equal(predicate({ placementId: 'frunk' }), true);
  assert.equal(predicate({ placementId: 'goblin' }), false);
});

test('whose:ally includes the caster unless excludeSelf is set', () => {
  const plain = buildAutomationTriggerPredicate(makeEntry({ whose: 'ally' }), makeEnv());
  assert.equal(plain({ placementId: 'sharon' }), true);

  const gated = buildAutomationTriggerPredicate(
    makeEntry({ whose: 'ally', excludeSelf: true }),
    makeEnv()
  );
  assert.equal(gated({ placementId: 'sharon' }), false);
  assert.equal(gated({ placementId: 'frunk' }), true);
});

test('casterHasNotActed suppresses arming once the caster has taken their turn', () => {
  let acted = false;
  const predicate = buildAutomationTriggerPredicate(
    makeEntry({ whose: 'ally', excludeSelf: true, casterHasNotActed: true }),
    makeEnv({ hasCasterActedThisRound: () => acted })
  );
  assert.equal(predicate({ placementId: 'frunk' }), true);
  acted = true;
  assert.equal(predicate({ placementId: 'frunk' }), false);
});

test('a consumed usageLimit suppresses arming', () => {
  let spent = false;
  const usageLimit = { scope: 'round', key: 'hesitation-is-weakness', target: 'self' };
  const predicate = buildAutomationTriggerPredicate(
    makeEntry({ whose: 'ally', excludeSelf: true }, { usageLimit }),
    makeEnv({
      isUsageLimitSpent: (casterId, limit) => {
        assert.equal(casterId, 'sharon');
        assert.equal(limit, usageLimit);
        return spent;
      },
    })
  );
  assert.equal(predicate({ placementId: 'frunk' }), true);
  spent = true;
  assert.equal(predicate({ placementId: 'frunk' }), false);
});

test('caster-state gates apply to non-timing events too', () => {
  const predicate = buildAutomationTriggerPredicate(
    {
      casterId: 'sharon',
      casterTeam: 'heroes',
      targetIds: [],
      freeTriggered: true,
      match: { event: 'damage', filter: { whose: 'ally', excludeSelf: true, minAmount: 1 } },
    },
    makeEnv()
  );
  assert.equal(predicate({ placementId: 'frunk', amount: 4 }), true);
  assert.equal(predicate({ placementId: 'sharon', amount: 4 }), false);
});

// One roll against several targets (powerRoll.targetTiers) carries each target's own result in targetResults[].
// A tier / minTotal / maxTotal filter judges the watcher's own row, or the row of the targets it names.
function rollEntry(filter, extra = {}) {
  return makeEntry(filter, { match: { event: 'powerRoll', filter }, ...extra });
}

test('bodyguards measure to the injured creature while retaliation measures to the attacker', () => {
  for (const event of ['targeted','damage','forcedMovement','staminaZero']) {
    const hit = { sourceId:'goblin', targetId:'frunk', placementId:'frunk', amount:7, distance:3 };
    const accepts = (near, rangeToTarget) => buildAutomationTriggerPredicate(
      makeEntry({}, {match:{event, filter:{whose:'ally', rangeToTarget, withinSquares:1}}}),
      makeEnv({ getSquareDistance: (source, other) => source === other ? 0 : near === other ? 1 : 8 }),
    );
    assert.equal(accepts('frunk',true)(hit), true, event);
    assert.equal(accepts('goblin',true)(hit), false, event);
    assert.equal(accepts('goblin',false)(hit), true, event);
    assert.equal(accepts('frunk',false)(hit), false, event);
    assert.equal(accepts('goblin',true)({...hit,targetId:'sharon',placementId:'sharon'}), true, event);
  }
});

test('movement protection can measure to the original square, movement follow-ups use the landing',()=>{
  const env=makeEnv({getSquareDistance:(_from,id,point)=>id==='frunk'?(point?.column??8):4});
  const accepts=rangeAtStart=>buildAutomationTriggerPredicate(makeEntry({}, {match:{event:'forcedMovement',
    filter:{whose:'ally',withinSquares:1,rangeToTarget:true,rangeAtStart}}}),env);
  const event={sourceId:'goblin',placementId:'frunk',targetId:'frunk',moveStart:{column:1,row:0}};
  assert.equal(accepts(true)(event),true);
  assert.equal(accepts(false)(event),false);
  assert.equal(accepts(true)({...event,moveStart:{column:2,row:0}}),false);
});

test('damage while winded does not double up with threshold reactions, and a dying character is not healthy',()=>{
  const env=makeEnv({getPlacementFromStore:()=>({hp:{current:12,max:30}})});
  const match=(event,targetStamina)=>buildAutomationTriggerPredicate(makeEntry({}, {match:{event,filter:{whose:'self',targetStamina}}}),env);
  const event={sourceId:'goblin',placementId:'sharon',amount:4};
  const winded=match('damage','alreadyWinded'), alive=match('staminaChange','notDying');
  assert.equal(winded({...event,before:22,after:18}),false);
  assert.equal(winded({...event,before:16,after:12}),false);
  assert.equal(winded({...event,before:15,after:11}),true);
  assert.equal(winded({...event,before:4,after:0}),false);
  assert.equal(winded({...event,before:0,after:-4}),true);
  assert.equal(alive({...event,after:0}),false);
  assert.equal(alive({...event,after:1}),true);
});

test('a melee strike requires both keywords, in any order and case', () => {
  const match = { event:'damage', filter:{whose:'ally',keywordsAll:['Melee','Strike']} };
  const accepts = buildAutomationTriggerPredicate(makeEntry({}, {match}), makeEnv());
  for (const keywords of [[], ['Strike'], ['Melee'], ['Ranged','Strike']]) {
    assert.equal(accepts({sourceId:'goblin',targetId:'frunk',amount:4,keywords}),false);
  }
  assert.equal(accepts({sourceId:'goblin',targetId:'frunk',amount:4,keywords:['sTrIkE','melee','Weapon']}),true);
});

// The goblin rolls 12 (tier 2) on the shared dice; Sharon's own row is 10 (tier 1), Frunk's is 17 (tier 3).
const SPLIT_ROLL = {
  actorId: 'goblin', tier: 'tier2', rollTotal: 12, targetIds: ['sharon', 'frunk'],
  targetResults: [
    { id: 'sharon', name: 'Sharon', total: 10, tier: 'tier1', edge: 0, bane: 1 },
    { id: 'frunk', name: 'Frunk', total: 17, tier: 'tier3', edge: 2, bane: 0 },
  ],
};

test('a tier filter judges the watcher\'s own row of a per-target roll', () => {
  const tier1 = buildAutomationTriggerPredicate(rollEntry({ whose: 'enemy', tier: 'tier1' }), makeEnv());
  const tier2 = buildAutomationTriggerPredicate(rollEntry({ whose: 'enemy', tier: 'tier2' }), makeEnv());
  assert.equal(tier1(SPLIT_ROLL), true);
  assert.equal(tier2(SPLIT_ROLL), false);
  // Frunk watching the same roll is judged on his own row.
  const frunk = (tier) => buildAutomationTriggerPredicate(rollEntry({ whose: 'enemy', tier }, { casterId: 'frunk' }), makeEnv());
  assert.equal(frunk('tier3')(SPLIT_ROLL), true);
  assert.equal(frunk('tier1')(SPLIT_ROLL), false);
});

test('minTotal and maxTotal judge the watcher\'s own row of a per-target roll', () => {
  const low = buildAutomationTriggerPredicate(rollEntry({ whose: 'enemy', maxTotal: 11 }), makeEnv());
  const high = buildAutomationTriggerPredicate(rollEntry({ whose: 'enemy', minTotal: 12 }), makeEnv());
  assert.equal(low(SPLIT_ROLL), true);
  assert.equal(high(SPLIT_ROLL), false);
  // All of the filter is judged on one row: tier 1 with a total of 12 or more is nobody's result here.
  const both = buildAutomationTriggerPredicate(rollEntry({ whose: 'enemy', tier: 'tier1', minTotal: 12 }), makeEnv());
  assert.equal(both(SPLIT_ROLL), false);
});

test('a watcher who is not a target judges the row of the target its filter names', () => {
  // Sharon rolls against the goblin and a second monster; Frunk watches for a tier 3 against an enemy.
  const teams = { sharon: 'heroes', frunk: 'heroes', goblin: 'monsters', ogre: 'monsters' };
  const env = makeEnv({ getTeamForPlacementId: (id) => teams[id] || null });
  const roll = {
    actorId: 'sharon', tier: 'tier2', rollTotal: 13, targetIds: ['goblin', 'ogre'],
    targetResults: [{ id: 'goblin', total: 13, tier: 'tier2' }, { id: 'ogre', total: 17, tier: 'tier3' }],
  };
  const watch = (filter, extra) => buildAutomationTriggerPredicate(rollEntry(filter, { casterId: 'frunk', ...extra }), env);
  assert.equal(watch({ whose: 'ally', targetWhose: 'enemy', tier: 'tier3' })(roll), true);
  assert.equal(watch({ whose: 'ally', targetWhose: 'enemy', tier: 'tier1' })(roll), false);
  // whose:"target" names the creatures the trigger was registered on: only the goblin's row counts.
  assert.equal(watch({ whose: 'ally', targetWhose: 'target', tier: 'tier3' }, { targetIds: ['goblin'] })(roll), false);
  assert.equal(watch({ whose: 'ally', targetWhose: 'target', tier: 'tier2' }, { targetIds: ['goblin'] })(roll), true);
});

test('a roll with no row for the watcher is judged on its shared tier and total, as before', () => {
  // The roller's own trigger ("when you roll tier 3"): the roller is not one of the rows.
  const own = (filter) => buildAutomationTriggerPredicate(rollEntry({ whose: 'self', ...filter }, { casterId: 'goblin', casterTeam: 'monsters' }), makeEnv());
  assert.equal(own({ tier: 'tier2' })(SPLIT_ROLL), true);
  assert.equal(own({ tier: 'tier3' })(SPLIT_ROLL), false);
  assert.equal(own({ minTotal: 12 })(SPLIT_ROLL), true);
  // A roll without per-target results, and one whose rows are empty or malformed.
  const plain = { actorId: 'goblin', tier: 'tier2', rollTotal: 12, targetIds: ['sharon'] };
  const tier2 = buildAutomationTriggerPredicate(rollEntry({ whose: 'enemy', tier: 'tier2' }), makeEnv());
  const tier1 = buildAutomationTriggerPredicate(rollEntry({ whose: 'enemy', tier: 'tier1' }), makeEnv());
  assert.equal(tier2(plain), true);
  assert.equal(tier1(plain), false);
  assert.equal(tier2({ ...plain, targetResults: [] }), true);
  assert.equal(tier2({ ...plain, targetResults: [null, { total: 3, tier: 'tier1' }] }), true);
  // A filter with no tier or total is untouched by the rows.
  const any = buildAutomationTriggerPredicate(rollEntry({ whose: 'enemy' }), makeEnv());
  assert.equal(any(SPLIT_ROLL), true);
});
