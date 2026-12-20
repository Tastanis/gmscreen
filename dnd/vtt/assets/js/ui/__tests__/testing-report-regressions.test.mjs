import test from 'node:test';
import { damageReceipt } from '../../sync-v2/placement-stamina.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizePlacementEntry } from '../../state/normalize/placements.js';
import { resolveAutomationForcedMovementDistance, pickDefense, defenseEntriesFromMonster } from '../automation-resistance.js';
import { newForcedMoveRecord } from '../forced-move-record.js';
import { createAbilityLogGuard } from '../ability-log.js';

const board = await readFile(new URL('../board-interactions.js', import.meta.url), 'utf8');
const runner = await readFile(new URL('../../../../../character_sheet/ability-automation/runner.js', import.meta.url), 'utf8');
function section(source, start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first + start.length);
  assert.ok(first >= 0 && last > first);
  return source.slice(first, last);
}

test('area enemy, ally and self filters use the caster team for both sides', () => {
  const placements = [{ id: 'hero', team: 'ally', column: 0, row: 0 }, { id: 'monster', team: 'enemy', column: 0, row: 0 }];
  const find = new Function('getPlacementsForActiveScene', 'normalizeCombatTeam', 'isBanished', `${section(board, '  function findAutomationAreaTargets(', '  function updateAutomationAreaHover(')}; return findAutomationAreaTargets;`)(() => placements, value => value, () => false);
  for (const sourcePlacement of placements) {
    const run = creature => find({ column: 0, row: 0 }, 1, 1, { creature, sourcePlacement }).map(p => p.id);
    assert.deepEqual(run('enemy'), placements.filter(p => p.team !== sourcePlacement.team).map(p => p.id));
    assert.deepEqual(run('ally'), [sourcePlacement.id]);
    assert.deepEqual(run('self'), [sourcePlacement.id]);
  }
});

test('distinct authored trigger cards survive registration and re-registration does not stack', () => {
  const registry = { byToken: new Map(), byEvent: new Map() };
  const register = new Function('triggerRegistry', `${section(board, '  function triggerRegister(', '  function triggerUnregisterEntry(')}; return triggerRegister;`)(registry);
  const entry = (index, eventType) => ({ tokenId: 'cal', abilityId: 'life', registrationKey: `authored:${index}`, eventType, predicate: () => true });
  register(entry(0, 'startTurn')); register(entry(1, 'damage'));
  register(entry(0, 'startTurn'));
  assert.equal(registry.byToken.get('cal').length, 2);
  assert.equal(registry.byEvent.get('damage').length, 1);
  assert.equal(registry.byEvent.get('startTurn').length, 1);
  register({ ...entry(0, 'damage'), registrationKey: undefined });
  register({ ...entry(0, 'damage'), registrationKey: undefined });
  assert.equal(registry.byToken.get('cal').length, 3, 'runtime recasts replace only their own registration');
});

test('winded reads live canonical HP, PC vitals, and legacy numeric HP', () => {
  const winded = new Function(`${section(runner, '  function isActorWinded(', '  // If the block carries')} return isActorWinded;`)();
  assert.equal(winded({ hero: { vitals: { currentStamina: '5', staminaMax: '72' } } }), true);
  assert.equal(winded({ sourceToken: { hp: { current: '36', max: '72' } } }), true);
  assert.equal(winded({ sourceToken: { hp: { current: '37', max: '72' } } }), false);
  assert.equal(winded({ hero: { hp: 5, maxHp: 10 } }), true);
  assert.equal(winded({ sourceToken: { id: 'cal', hp: { current: '5', max: '72' } }, context: { getPlacementById: () => ({ hp: { current: '60', max: '72' } }) } }), false);
  assert.equal(winded({ hero: { vitals: { currentStamina: 'unknown', staminaMax: '72' } } }), false);
});

test('projected automation data survives hydration and matches GM potency and defenses', () => {
  const automationTraits = { attributes: { agility: 1 }, stability: 2, size: '2', immunities: [{ type: 'fire', value: 5 }], weaknesses: [{ type: 'cold', value: 3 }] };
  const player = normalizePlacementEntry({ id: 'enemy', automationTraits, monsterTriggerHooks: [{ name: 'Retort', blocks: [] }] });
  assert.deepEqual(player.automationTraits, automationTraits);
  assert.equal(player.monster, undefined);
  const stats = new Function('getAutomationNumber', `${section(board, '  function getMonsterAutomationStats(', '  function getMonsterAutomationFreeStrike(')} return getMonsterAutomationStats;`)((value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback);
  assert.equal(stats(player.automationTraits).agility, 1);
  const defense = (traits, kind, type) => pickDefense([...defenseEntriesFromMonster(traits, 'immunity'), ...defenseEntriesFromMonster(traits, 'weakness')], kind, type).value;
  assert.equal(defense(player.automationTraits, 'immunity', 'fire'), 5);
  assert.equal(defense(player.automationTraits, 'immunity', 'cold'), 0);
  assert.equal(defense(player.automationTraits, 'weakness', 'cold'), 3);
});

test('automation damage emits the zero-stamina transition at once; a save the server does not take is said in chat', async () => {
  const events = [], said = [];
  let failed = false, resolved, rejected;
  const placement = { id: 'enemy', hp: { current: '3', max: '20' } };
  const deps = {
    parseDamageHealAmount: Number, getPlacementFromStore: () => placement,
    parseHitPointNumber: Number, ensurePlacementHitPoints: hp => hp,
    registerAuthoredTriggersForPlacement: async () => {}, getAutomationDamageAdjustment: async () => ({ immunity: 0, vulnerability: 0 }),
    resolveAutomationDamageAmount: ({amount}) => ({amount, immunity: 0}),
    damageReceipt,
    applyDamageHealToPlacement: () => ({previous: 3, current: -2, max: 20, name: 'Enemy'}),
    awaitSuccessfulPlacementSave: async () => { if (failed) throw Error('conflict'); },
    tokenLabel: () => 'Enemy', announceToChat: (line) => said.push(line),
    noteUndo: () => {}, normalizeAutomationDamageType: (type) => String(type || ''),   // the sum kept for the History window
    isAutomationPlacementHidden: () => true, shouldHideEnemyHitPointValues: () => true, announceDamageDefense() {},
    normalizeAutomationDamageType: value => value, updateStatus() {}, triggerFire: (name, payload) => events.push({name, payload}),
    shouldRevealPlacementHitPointValues: () => false,
    renderTokens() {}, boardApi: {}, tokenLayer: null, viewState: {}, refreshTokenSettings() {},
    applyDeathRule: () => false, // no rise-again rule on this creature (death-counters.test.mjs covers the rule)
    damageKeptAfterProtector: async (id, amount) => amount, // nobody protects this creature (stamina-rules.test.mjs covers that)
  };
  const handler = new Function('deps', `with(deps) { ${section(board, '  const damageSaves = new WeakMap();', '  function markTriggerReady(')} ${section(board, '  function saveBehindAbility(', '  const knownSurges = new Map(), surgeGainsOnTheirWay = new Map();')} return handleAutomationDamageRequest; }`)(deps);
  const detail = {payload:{placementId:'enemy',amount:5},resolve:value=>resolved=value,reject:error=>rejected=error};
  await handler({detail});
  assert.deepEqual(events.find(event => event.name === 'damage').payload.damagePools, { placementId: 'enemy', regular: 5, temporary: 0 });
  assert.equal(events.find(event => event.name === 'staminaZero').payload.before, 3);
  assert.equal(events.find(event => event.name === 'staminaChange').payload.delta, -5);
  assert.equal(resolved.hideHitPointValues, true);
  // A save the server does not take (Brandon, December 2, 2026: "on aoe things it like takes a full several seconds
  // to go around and do the damage to each thing"): the ability is not held up for the save and not stopped by it.
  // It is answered as before, and the refusal is said in chat.
  events.length = 0; failed = true; resolved = null;
  await handler({detail});
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(rejected, undefined); assert.equal(resolved.hideHitPointValues, true);
  assert.deepEqual(said, ['Enemy: 5 damage was not saved (conflict). Check the token and put it right by hand.']);
});

test('forced movement applies Stability and only the larger melee-weapon bonus', async () => {
  let selection;
  const deps = {
    getPlacementFromStore: () => ({id:'target'}), resolveAutomationSourcePlacement: value => value,
    wardAgainst: () => '', ensurePlacementConditions: () => [], // nobody is warded here (ability-ward.test.mjs covers that)
    getAutomationMoveVerb: () => 'push', getAutomationMoveVerbLabel: () => 'Push', getAutomationMoveBaseVerb: (verb) => verb,
    getAutomationTraitsForPlacement: async () => ({size:2,stability:1}),
    getAutomationSizeRank: Number, automationForcedMoveSizeRank: (traits) => Number(traits?.size), resolveAutomationForcedMovementDistance,
    closeDamageHealWidget() {}, closeHealOverflowPopup() {}, startAutomationMoveSelection: value => selection=value,
    // The move is written down as it is made (forced-move-record.js).
    newForcedMoveRecord, resolvePlacementLevelId: () => 'level-0', tokenLabel: (token) => token?.id || '', normalizeProfileId: (value) => value || null,
    getCurrentUserId: () => 'gm', combatActive: false, combatRound: 0, activeCombatantId: null,
    // The ability log's guard is made beside these functions (ability-log.js).
    createAbilityLogGuard,
    // So is the bleeding rule's "once for one use" list (bleeding-rules.js).
    bleedingOncePerUse: () => ({ first: () => true }),
  };
  const handler = new Function('deps', `with(deps) { ${section(board, '  async function handleAutomationForceMoveRequest(', '  function resolveAutomationSourcePlacement(')} return handleAutomationForceMoveRequest; }`)(deps);
  for (const [size, keywords, expected] of [[1,['Melee','Weapon'],1],[3,['Melee','Weapon'],2],[3,['Ranged','Weapon'],1],[3,['Melee','Magic'],1]]) {
    await handler({detail:{payload:{targetId:'target',sourcePlacement:{id:'source'},sourceTraits:{size},keywords,distance:2}}});
    assert.equal(selection.effectiveDistance,expected);
    // What was asked for and the Stability it met are kept with the move, so a later bonus adds to this move.
    assert.deepEqual([selection.forcedRecord.requested, selection.forcedRecord.sizeBonus, selection.forcedRecord.stability, selection.forcedRecord.by], [2, expected - 1, 1, 'source']);
  }
});

// Until December 2, 2026 this read "only after accepted persistence": the ability waited for each save.
test('healing is reported at once; a save the server does not take is said in chat', async () => {
  const events = [], said = []; let release, resolved, rejected;
  const deps = {
    parseDamageHealAmount:Number, getPlacementFromStore:()=>({id:'hero',hp:{current:'5',max:'20'}}),
    parseHitPointNumber:Number, ensurePlacementHitPoints:hp=>hp,
    applyDamageHealToPlacement:(_id,_mode,_amount,options)=>{
      assert.equal(options.fireStaminaTriggers,false);
      return {current:10,max:20,change:5,name:'Hero'};
    },
    awaitSuccessfulPlacementSave:()=>new Promise((resolve,reject)=>{release={resolve,reject};}),
    tokenLabel:()=>'Hero', announceToChat:(line)=>said.push(line), console:{warn(){}},
    saveBehindAbility:(result,what)=>{const saving=deps.awaitSuccessfulPlacementSave(result);saving.catch((error)=>said.push(`${what} was not saved (${error.message}).`));return saving;},
    isAutomationPlacementHidden:()=>true,shouldHideEnemyHitPointValues:()=>false,
    updateStatus:()=>events.push('status'), triggerFire:(name)=>events.push(name),shouldRevealPlacementHitPointValues:()=>true,
    renderTokens(){},boardApi:{},tokenLayer:null,viewState:{},refreshTokenSettings(){},
  };
  const handler = new Function('deps', `with(deps) { ${section(board, '  async function handleAutomationHealRequest(', '  async function handleAutomationConditionRequest(')} return handleAutomationHealRequest; }`)(deps);
  const detail={payload:{placementId:'hero',amount:5},resolve:value=>resolved=value,reject:error=>rejected=error};
  await handler({detail}); assert.deepEqual(events,['status','staminaChange']); assert.equal(resolved.current,10, 'answered before the save is');
  release.resolve();
  events.length=0; resolved=null; await handler({detail}); release.reject(Error('conflict'));
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(rejected,undefined); assert.equal(resolved.current,10); assert.deepEqual(events,['status','staminaChange']);
  assert.deepEqual(said,['Hero: 5 Stamina regained was not saved (conflict).']);
});
