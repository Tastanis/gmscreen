import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { getPowerRollSuggestions } from '../../../vtt/assets/js/ui/power-roll-suggestions.js';
import { heroUniversalActions } from '../../../vtt/assets/js/ui/universal-actions.js';
import { summonCommands, summonProfile, summonTemplate, summonProfileFields, showSummonCommands, summonsDueAt } from '../../../vtt/assets/js/ui/summons.js';
import { defenseEntriesFromMonster, defenseEntriesFromConditions, pickDefense } from '../../../vtt/assets/js/ui/automation-resistance.js';
import { extractLocalSpeedValue } from '../../../vtt/assets/js/token-system/speed-resolver.js';
import { answerStrike, placementStaminaChange, reducePastDamage } from '../../../vtt/assets/js/sync-v2/placement-stamina.js';
import { floorFallers } from '../../../vtt/assets/js/ui/floor-support.js';
import { closesGap } from '../../../vtt/assets/js/ui/forced-move-cells.js';
import { matchingFormArt, paintFormMarker } from '../../../vtt/assets/js/ui/token-forms.js';
import { summonCopyTemplate, summonCopyFields } from '../../../vtt/assets/js/ui/summons.js';
import { normalizePlacementEntry, normalizePlacementConditions as readSavedConditions } from '../../../vtt/assets/js/state/normalize/placements.js';
import { normalizePlacementConditions as readBoardConditions } from '../../../vtt/assets/js/ui/token-conditions.js';
import { rebaseConditionList } from '../../../vtt/assets/js/sync-v2/placement-rebase.js';
import { normalizePlacementForRender } from '../../../vtt/assets/js/ui/token-render-normalize.js';
import { eligibleTurnNote } from '../../../vtt/assets/js/combat/combat-turns.js';
import { resizeAuraRecord } from '../../../vtt/assets/js/ui/token-aura-records.js';
import { getPendingConditionRiders, markConditionRiderExecuted, formatConditionRider } from '../../../vtt/assets/js/state/normalize/condition-riders.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const data = JSON.parse(read('universal-actions.json'));
const catalog = JSON.parse(read('../builder/ability-catalog.json')).abilities;
const repairs = JSON.parse(read('monster-library.json'));
const action = name => [...heroUniversalActions(data, 'mains', {}), ...heroUniversalActions(data, 'maneuvers', {})].find(a => a.name === name);

for (const [hp,spent,extra] of [[21,0,0],[20,0,0],[20,1,4],[10,3,12],[0,3,18],[-1,2,12]]) {
  test('To the Uttermost End applies one hit and one regular Stamina loss · '+hp+' Stamina / '+spent+' Ferocity',async t=>{
    const f=fixture(t), calls=[], offers=[];
    f.window.Math.random=()=>0.51;
    f.actors.helper.hp={current:hp,max:40};
    const game=f.open('helper',catalog['fury-to-the-uttermost-end'],{
      actionType:'mains', selectTarget:()=>f.actors.foe, getAttributeBonus:()=>3,
      spendHeroicResource:req=>{offers.push(req.resource);return spent?{spent,resource:'Ferocity'}:{canceled:true};},
      applyDamage:p=>{calls.push([p.placementId,p.amount]);return {amount:p.amount,name:'Foe'};},
      setStaminaOnToken:p=>{calls.push([p.placementId,p.loss]);return {current:hp-p.loss};},
    });
    await f.roll('tier2');
    await game;
    assert.deepEqual(offers,hp>20?[]:['Ferocity']);
    assert.deepEqual(calls,[['foe',14+extra],...(spent?[['helper',4]]:[])]);
  });
}

test('Debilitating Strike follows the actual slowed condition and the accepted distances only',async t=>{
  const f=fixture(t), actor=f.actors.friend;
  const attack=f.open('helper',catalog['fury-debilitating-strike'],{
    actionType:'mains',checkPotency:()=>({passes:true,threshold:2,attributeValue:1}),
  });
  await f.roll('tier2');
  await attack;
  assert.equal(f.watches.length,0);
  const slowed=actor.conditions.find(c=>c.name==='slowed');
  assert.ok(slowed?.riders?.length);
  actor.conditions=readSavedConditions(readBoardConditions([{...slowed,duration:{type:'save-ends'},sourceId:'helper',instanceId:'this-slow'}]));
  const js=read('../../vtt/assets/js/ui/board-interactions.js');
  const body=js.slice(js.indexOf('  async function runMovementRiders('),js.indexOf('  function cancelActiveCombatantTurn('));
  const amount=js.slice(js.indexOf('  function resolveOngoingEffectAmount(')).split('\n  }')[0]+'\n  }';
  const calculate=new Function('rollAutomationDiceFormula',amount+';return resolveOngoingEffectAmount;')(()=>0);
  const hits=[];
  const execute=new Function('env','with(env){'+body+';return runMovementRiders;}')({
    getPlacementFromStore:id=>f.actors[id],conditionsOfToken:t=>t.conditions,ensurePlacementConditions:cs=>cs||[],
    getPendingConditionRiders,markConditionRiderExecuted,
    updatePlacementById:(key,change)=>{change(f.actors[key]);return true;},
    syncConditionsAfterMutation:()=>{},dispatchTokenSelectionSummary:()=>{},
    riderZoneVerdict:()=>({}),zoneTagsForPlacement:()=>[],tokenLabel:t=>t.name,
    applyOngoingAutomationEffects:req=>hits.push([req.sourceId,req.placements[0].id,
      calculate(req.effects[0],{},{squares:req.squaresFor(req.placements[0])})]),
  });
  const fire=(event,kind,squares,id,resisted=false)=>execute(event,{
    placementId:'friend',kind,movedDistance:squares,requestedDistance:12,movementOperationId:id,resisted,
  });
  await fire('move','normal',5,'walk');
  await fire('move','normal',5,'walk');
  await fire('move','shift',1,'shift');
  await fire('move','teleport',10,'teleport');
  await fire('forcedMovement','slide',4,'slide');
  await fire('forcedMovement','push',0,'resist',true);
  actor.conditions=[{name:'slowed',sourceId:'someone-else'}];
  await fire('move','normal',2,'after-save');
  assert.deepEqual(hits,[['helper','friend',5],['helper','friend',1],['helper','friend',4]]);
});

test('a reaction can use the starting square of a resolved push without retaining the token', async t=>{
  const f=fixture(t), victim=Object.assign(f.actors.friend,{column:1,row:2,levelId:'ledge',flightHeight:1,hp:{current:13}});
  const action={name:'Move',automation:{schema:'ability-automation/v3',cards:[
    {type:'target',name:'victim',mode:'token',predicate:'creature',count:1},
    {type:'effect',target:'victim',effects:[{kind:'forcedMovement',verb:'push',distance:4}]},
  ]}};
  await f.open('helper',action,{forceMove:()=>{victim.column=5;return {movedDistance:4}}});
  const event=f.events.find(e=>e.eventType==='forcedMovement')?.payload;
  assert.deepEqual({...event?.moveStart},{column:1,row:2,levelId:'ledge',flightHeight:1});
  const predicate=f.window.AbilityAutomationSchema.normalizeAutomation(catalog['elementalist-sub-1-5-1b'].automation).cards[0].match.filter;
  assert.ok(predicate.rangeToTarget&&predicate.rangeAtStart);
});

test('free triggered reactions keep their rule even with an older action label',async t=>{
  const f=fixture(t);
  for(const id of ['polder-feature-3-4','null-3-2','null-ability-28','null-sub-3-9-1a','fury-my-turn','perk-ive-got-you-1']){
    const cards=f.window.AbilityAutomationSchema.normalizeAutomation(catalog[id].automation).cards.filter(c=>c.match);
    assert.ok(cards.length&&cards.every(c=>c.usesTriggeredAction===false),id);
  }
  const a={...catalog['polder-feature-3-4'],actionLabel:'Triggered Action'};
  const shifts=[];
  await f.open('helper',a,{actionType:'triggers',triggerPayload:{eventType:'forcedMovement',sourceId:'foe',placementId:'helper',movedDistance:1},
    consumeTriggeredAction:()=>assert.fail('Reactive Tumble is free'),
    forceMove:req=>{shifts.push(req.distance);return {movedDistance:1};}});
  assert.deepEqual(shifts,[1]);
  assert.equal(f.events.find(e=>e.eventType==='actionUsed').payload.actionKind,'free');
});

test('incoming protection uses the range to the victim across class, ancestry and library reactions', t => {
  const f = fixture(t);
  for (const id of ['dragon-knight-feature-2-1','elementalist-sub-1-1-3','elementalist-sub-3-1-3',
    'censor-sub-3-4-1b','conduit-word-of-judgment','conduit-word-of-final-redemption','tactician-parry',
    'tactician-instant-retaliation','talent-stasis-shield','talent-repel','troubadour-riposte']) {
    const watches = f.window.AbilityAutomationSchema.normalizeAutomation(catalog[id].automation).cards.filter(c=>c.match);
    assert.ok(watches.length && watches.every(c=>c.match.filter.rangeToTarget), id);
  }
  for (const [id,name] of [['stone_order_bulwark_cell','Interpose Edict'],['scree_prophet_vhosse','Witness Me']]) {
    assert.equal(repairs[id].triggered_action[name].automation.cards[0].match.filter.rangeToTarget,true,name);
  }
  const normalize = key => f.window.AbilityAutomationSchema.normalizeAutomation(catalog[key].automation).cards[0].match.filter;
  assert.deepEqual([...normalize('troubadour-riposte').keywordsAll].map(s=>s.toLowerCase()),['melee','strike']);
  assert.equal(normalize('tactician-no-dying-on-my-watch').source,'enemy');
  assert.equal(repairs['sluice-warden-level-4-defender'].triggered_action['Hands Off the Master'].automation.cards[0].match.filter.targetName,'Kragen Thornwhisper');
});

for (const [amount, who, temporary] of [[2,'helper',2],[9,'friend',6],[9,'friend',0]]) {
  test('level 4 Draconian Guard only returns the recorded loss · ' + [amount,who,temporary].join(' / '),async t=>{
    const f = fixture(t), calls=[];
    const regular=amount-temporary;
    const token = Object.assign(f.actors[who], {hp:{current:String(17-regular),max:'30'},tempStamina:0});
    const damagePools = {placementId:who,regular,temporary,after:17-regular,tempAfter:0};
    await f.open('helper', catalog['dragon-knight-feature-2-1'], {
      actionType:'triggers', hero:{name:'Guard',level:4},
      triggerPayload:{eventType:'damage',payload:{sourceId:'foe',placementId:who,targetId:who,amount,damagePools}},
      applyHeal: req=>{
        assert.equal(req.placementId,who);
        const {pools,take}=req.damageRefund;
        const change=reducePastDamage(token,pools,take);
        calls.push([req.amount,take,change.after.current,change.after.temp]);
        return {change:change.change,name:token.name,current:change.after.current,temp:change.after.temp};
      },
    });
    assert.deepEqual(calls,[[Math.min(4,amount),Math.max(0,amount-4),17-Math.max(0,regular-4),Math.max(0,temporary-Math.max(0,amount-4))]]);
  });
}

for (const late of [true,false]) test('Intercede affects only this strike and gives the original ally 3 surges · '+(late?'late':'early'),async t=>{
  const f=fixture(t), token=Object.assign(f.actors.friend,{hp:{current:'25',max:'25'}});
  const strike={id:'melee',sourceId:'foe'}, gains=[];
  const hit = id=>Object.assign(token,placementStaminaChange(token,{mode:'damage',amount:9,strike:{...strike,id}}).patch);
  if(late) hit(strike.id);
  const a=catalog['censor-sub-3-4-1b'];
  assert.equal(a.automation.cards[0].trackStrike,true);
  await f.open('helper',a,{actionType:'triggers',
    triggerPayload:{eventType:'targeted',sourceId:'foe',targetId:'friend',strikeId:strike.id,actionName:'Slash'},
    answerStrike:req=>{assert.equal(req.placementId,'friend');const answer=answerStrike(token,req);Object.assign(token,answer.patch);return answer;},
    applySurgeGain:req=>{gains.push([req.placementId,req.amount]);return {applied:3};},
    selectTarget:()=>assert.fail('Do not re-pick an unrelated ally'),
  });
  if(!late) hit(strike.id);
  assert.equal(token.hp.current,'25');
  assert.deepEqual(gains,[['friend',3]]);
  assert.ok(f.chat.some(m=>/Redo Slash against Helper.*half damage/.test(m.message)),JSON.stringify(f.chat));
  hit('unrelated');
  assert.equal(token.hp.current,'16');
});

function fixture(t) {
  const { window } = new JSDOM('<body></body>', { runScripts: 'outside-only', pretendToBeVisual: true });
  t.after(() => window.close());
  const errors = [];
  window.console.error = (...args) => errors.push(args.map(String).join(' '));
  t.after(() => assert.deepEqual(errors, []));
  for (const name of ['primitives', 'schema', 'runner']) window.eval(read(name + '.js'));
  const actors = {
    helper: { id: 'helper', name: 'Helper', team: 'ally', conditions: [] },
    friend: { id: 'friend', name: 'Friend', team: 'ally', conditions: [] },
    foe: { id: 'foe', name: 'Foe', team: 'enemy', conditions: [] },
  };
  const events = [], chat = [], hits = [], watches = [], spends = [];
  const options = who => ({
    hero: { name: actors[who].name, stats: { presence: 3, agility: 1, reason: 3 }, level: 1 },
    sourcePlacement: actors[who], actionType: 'maneuvers',
    getPlacementById: id => actors[id],
    getTrainedSkills: () => ['Flirt', 'Hide'],
    getSkillBonus: skill => ({ skill, bonus: skill === 'Flirt' ? 3 : skill === 'Hide' ? 2 : 0 }),
    getAttributeBonus: name => name === 'Presence' ? 3 : name === 'Agility' ? 1 : 0,
    selectTarget: () => actors.friend,
    spendResource: a => { spends.push(a.name); return { spent: 0 }; },
    postChat: entry => chat.push(entry),
    fireTriggerEvent: event => events.push(event),
    registerTrigger: watch => watches.push(watch),
    applyCondition: p => { actors[p.placementId].conditions.push(p.condition); return { applied: true }; },
    applyDamage: p => { hits.push(p); return { name: p.placementId, amount: p.amount }; },
    getPowerRollSuggestions: context => getPowerRollSuggestions({
      actor: actors[context.actorId], targets: context.targetIds.map(id => actors[id]), context,
    }),
    consumeRollRiders: ({ suggestions }) => {
      for (const { conditionRef, consume } of suggestions) {
        if (consume === 'nextMatchingRoll') actors[conditionRef.placementId].conditions.splice(conditionRef.conditionIndex, 1);
      }
    },
  });
  const open = (who, a, more = {}) => window.AbilityAutomationRunner.open({
    ...options(who), action: a, automation: a.automation, ...more,
  });
  const find = sel => window.document.querySelector(sel);
  const wait = async sel => {
    for (let i = 0; i < 80 && !find(sel) && !errors.length; i++) await new Promise(resolve => setTimeout(resolve, 4));
    const result = find(sel);
    assert.ok(result, sel + ' missing. ' + errors.join(' ') + ' ' + window.document.body.textContent.trim().slice(0, 240));
    return result;
  };
  const click = async sel => (await wait(sel)).click();
  const roll = async tier => {
    await click('[data-power-roll-roll]');
    if (tier) await click('[data-select-tier="' + tier + '"]');
    await click('[data-power-roll-accept]');
  };
  const setup = async (attribute, skill = '', helped = '') => {
    await click('[data-choice-option="' + (helped ? 'assist' : 'make') + '"]');
    const form = await wait('[data-test-setup]');
    for (const [name, value] of Object.entries({ attribute, skill, helped })) {
      if (value) form.elements.namedItem(name).value = value;
    }
    form.requestSubmit();
    await wait('[data-power-roll-roll]');
  };
  return { open, find, wait, click, setup, roll, events, actors, chat, hits, watches, spends, window, options };
}

test('a consumable uses its own inventory card and charges one maneuver without the universal wrapper', async t => {
  const { __testing: tray } = await import('../../../vtt/assets/js/ui/character-summary-panel.js');
  const f = fixture(t);
  assert.equal(action('Use Consumable'), undefined);
  for (const key of ['window', 'document', 'CustomEvent']) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: f.window[key] });
    t.after(() => { if (old) Object.defineProperty(globalThis, key, old); else delete globalThis[key]; });
  }
  const item = { id: 'smoke', name: 'Smoke capsule', effectSections: [{cost:'Maneuver'}],
    automation: { schema:'ability-automation/v3', cards:[{type:'effect',target:'self',
      effects:[{kind:'condition',name:'hidden',duration:'endOfTurn'}]}] } };
  const actor = f.actors.helper;
  const context = f.options(actor.id);
  f.window.VTTBoardCallbacks = { getPlacementById: context.getPlacementById };
  f.window.document.addEventListener('vtt:automation-fire-trigger-event', event => context.fireTriggerEvent(event.detail.payload));
  f.window.document.addEventListener('vtt:automation-apply-condition', event =>
    event.detail.resolve(context.applyCondition(event.detail.payload)));
  assert.match(tray.renderInventoryTrayItem(item, 0), /data-use-inventory-item/);
  assert.doesNotMatch(tray.renderInventoryTrayItem({name:'Ordinary stone'}, 1), /data-use-inventory-item/);
  await tray.runInventoryItem({hero:context.hero}, item, actor, {});
  assert.deepEqual(actor.conditions.map(c => c.name), ['hidden']);
  const charges = f.events.filter(e => e.eventType === 'actionUsed').map(e => e.payload);
  assert.equal(charges.length, 1);
  assert.equal(charges[0].actorId, actor.id);
  assert.equal(charges[0].actionKind, 'maneuver');
  assert.equal(charges[0].actionId, 'item:smoke');
});

for (const scenario of ['split', 'override', 'cancel', 'empty']) {
  test('Borrow From the Future shares one pool and restricts the caster only after confirmation · ' + scenario, async t => {
    const f = fixture(t), paid = [], refunded = [];
    const a = catalog['talent-borrow-from-the-future'];
    const targets = scenario === 'empty' ? [] : [f.actors.friend, { id: 'other', name: 'Other', team: 'ally' }, { id: 'third', name: 'Third', team: 'ally' }];
    const use = f.open('helper', a, {
      combatClock: () => ({ round: 4, active: true }),
      selectAreaTarget: () => ({ targets, template: { column: 5, row: 5 } }),
      giveHeroicResource: p => { paid.push([p.placementId, p.amount]); return { applied: p.amount, current: 5 }; },
      spendResource: () => ({ spent: 11, resource: 'Clarity' }),
      refundAbility: payload => refunded.push(payload),
    });
    if (scenario !== 'empty') {
      const form = await f.wait('[data-resource-shares]');
      const fields = Array.from(form.querySelectorAll('input'));
      assert.deepEqual(fields.map(el => el.valueAsNumber), [2,2,2]);
      fields[0].value = scenario === 'override' ? '4' : '3';
      fields[1].value = '1';
      fields[1].dispatchEvent(new f.window.Event('input', { bubbles: true }));
      assert.equal(form.querySelector('button').textContent.includes('Override'), scenario === 'override');
      if (scenario === 'cancel') await f.click('[data-close-power-roll]');
      else form.requestSubmit();
    }
    await use;
    const canceled = ['cancel','empty'].includes(scenario);
    assert.equal(f.events.filter(e => e.eventType === 'actionUsed').length, canceled ? 0 : 1);
    assert.deepEqual(paid, canceled ? [] : [['friend', scenario === 'override' ? 4 : 3],['other',1],['third',2]]);
    assert.equal(f.actors.helper.conditions.length, canceled ? 0 : 1);
    if (!canceled) {
      const c = f.actors.helper.conditions[0];
      assert.deepEqual([c.rider.type, c.rider.resource, c.rider.throughRound, c.rider.endsAt], ['resourceLimit','Clarity',5,'roundEnd']);
    }
    assert.equal(refunded.length, canceled ? 1 : 0);
  });
}

test('the board revives the original Iterant and the Witness Me ally without changing an already recovered token', async t => {
  const f = fixture(t);
  const board = read('../../vtt/assets/js/ui/board-interactions.js');
  const start = board.indexOf('  async function replaceStaminaByRule(');
  const end = board.indexOf('  function moveConditionBetweenTokens(', start);
  assert.ok(start > 0 && end > start);
  const saves = [];
  const deps = {
    getActiveSceneId: () => 'fixture', staminaHydrationSceneId: '', currentUndoTag: () => 'use',
    isGmUser: () => true, getMinionSquadForPlacement: () => null,
    getPlacementFromStore: id => f.actors[id], ensurePlacementHitPoints: hp => hp, parseHitPointNumber: Number,
    fireManualStaminaTriggers() {}, syncPlacementHitPointsToSheet() {},
    tokenMovementRuntime: { changeTrigger: async (_scene, id, fn) => {
      const patch = fn(f.actors[id]);
      if (!patch) return false;
      saves.push(id);
      Object.assign(f.actors[id], patch);
      return true;
    } },
  };
  const setStaminaOnToken = new Function('deps', `with(deps) { ${board.slice(start,end)};return setStaminaByAbility; }`)(deps);
  for (const [owner, name, targetId, hp] of [['iterant','Recursive Division','helper',12], ['scree_prophet_vhosse','Witness Me','friend',1]]) {
    const token = Object.assign(f.actors[targetId], { hp: { current: '-4', max: '42' }, dead: true, tempStamina: 2 });
    const card = { name, ...repairs[owner].triggered_action[name] };
    await f.open('helper', card, { actionType: 'triggered_action', setStaminaOnToken,
      triggerPayload: { eventType: 'staminaZero', sourceId: 'foe', placementId: targetId, targetId } });
    assert.equal(token.dead, false, name);
    assert.deepEqual(token.hp, { current: String(hp), max: '42' });
    assert.equal(token.tempStamina, 2);
    token.hp.current = '20';
    assert.ok((await setStaminaOnToken({ placementId: targetId, to: hp, revive: true })).unchanged);
    assert.equal(token.hp.current, '20');
  }
  assert.deepEqual(saves, ['helper', 'friend']);
  const group = Object.assign(f.actors.foe, { hp: { current: '79', max: '90' }, tempStamina: 4 });
  for (const result of [60,30,30]) {
    await setStaminaOnToken({ placementId: 'foe', lowerMultiple: 30 });
    assert.equal(group.hp.current, String(result));
    assert.equal(group.tempStamina, 4);
  }
  // An explicit loss can take a hero below zero. Temporary Stamina stays.
  await setStaminaOnToken({placementId:'foe',loss:33});
  assert.deepEqual([group.hp.current,group.tempStamina],['-3',4]);
  assert.ok((await setStaminaOnToken({placementId:'foe',loss:-1})).skipped);
  assert.equal(group.hp.current,'-3');
});

function monsterFixture(t, monsterId, group, name, balance = 6) {
  const f = fixture(t);
  f.window.eval(read('../../vtt/assets/js/ui/monster-ability-runner-glue.js'));
  const a = { name, automation: repairs[monsterId][group][name].automation };
  const monster = { id: monsterId, name: 'Monster', abilities: { [group]: [a] }, attributes: { might: 2 } };
  const source = { ...f.actors.helper, name: monster.name, monster };
  const checks = [], moves = [], targets = [], fees = [], prompts = [];
  const callbacks = {
    ...f.options('helper'),
    selectTarget: p => { targets.push(p); return targets.length === 1 ? f.actors.foe : f.actors.friend; },
    selectAreaTarget: p => { targets.push(p); return { targets: [f.actors.foe, f.actors.friend], template: { column: 0, row: 0 } }; },
    checkPotency: p => { checks.push(p); return { passes: true, attributeValue: -1, threshold: 0 }; },
    forceMove: p => { moves.push(p); return { movedDistance: p.distance }; },
  };
  f.window.confirm = p => { prompts.push(p); return false; };
  f.window.MaliceTracker = {
    get: () => balance, spend(amount) { balance -= amount; fees.push(amount); return { spent: amount }; },
    add(amount) { balance += amount; fees.push(-amount); },
  };
  f.window.dashboardChat = { sendMessage: p => f.chat.push(p) };
  f.window.VTTBoardCallbacks = callbacks;
  const start = options => f.window.MonsterAbilityRunner.start(monster, a, group, source, options);
  return { ...f, ability: a, source, start, checks, moves, targets, fees, prompts };
}

test('turn grants list only waiting, visible, distinct choices and leave tracker controls alone', async t => {
  const f = fixture(t), calls = [];
  const ids = ['friend','helper','hidden','other','friend'];
  const list = ({ selected }) => eligibleTurnNote({ active:true, waiting:ids, currentId:'helper', selected,
    representative:id => id === 'member' ? 'friend' : id, visible:id => id !== 'hidden', label:id => id });
  for (const selection of [null,['member','friend','hidden','helper']]) {
    const note = list({ selected:selection });
    assert.match(note,/friend/);
    assert.equal(note.includes('other'), !selection);
    assert.doesNotMatch(note,/hidden|helper|member|friend.*friend/);
  }
  const picks = [f.actors.friend, f.actors.foe];
  await f.open('helper',catalog['tactician-this-is-what-we-planned-for'],{
    selectTarget: () => picks.shift(), startTurn: () => calls.push('start'),
    eligibleTurns: p => { calls.push([...p.selected]); return list(p); },
  });
  assert.deepEqual(calls,[['friend','foe']]);
  assert.ok(f.chat.some(c => /Eligible turns.*friend/.test(c.message) && !/foe|other/.test(c.message)));
});

test('Armor checks the type of the hit without changing ordinary all-damage weaknesses', async t => {
  const f = monsterFixture(t,'gary-prysmback-myrad-level-4-retainer','maneuver','Armored Roller');
  await f.start();
  const guard = f.actors.helper.conditions[0];
  assert.equal(guard.rider.untilDealsDamage, true);
  assert.equal(guard.durationAt, 'start');
  const entries = defenseEntriesFromConditions([guard]);
  for (const type of ['sonic','psychic','fire','untyped']) {
    assert.equal(pickDefense(entries, 'immunity', type).value, ['sonic','psychic'].includes(type) ? 0 : 7, type);
  }
  const p = monsterFixture(t,'monster_penta_falls_earth_elemental','triggered_action','Shed Armor');
  await p.start({skipTriggeredConfirm:true,triggerPayload:{eventType:'damage',sourceId:'foe',targetId:'helper',amount:9}});
  const weakness = p.actors.helper.conditions[0];
  assert.equal(weakness.rider.onlyUntyped, true);
  assert.equal(weakness.durationAt, 'start');
  const defenses = defenseEntriesFromConditions([weakness, { name:'damageWeakness', amount:1 }]);
  for (const type of ['','untyped','acid','fire']) {
    assert.equal(pickDefense(defenses,'weakness',type).value, type === '' || type === 'untyped' ? 3 : 1);
  }
});

test('reloading and concurrent saves keep equal defenses with different filters and expiry', () => {
  const weakness = { name: 'damageWeakness', amount: 3 };
  const guard = { name: 'damageImmunity', amount: 7 };
  const added = [
    { ...weakness, rider: { onlyUntyped: true } }, { ...weakness, stacks: true },
    { ...guard, rider: { exceptDamageTypes: ['sonic', 'psychic'] } },
    { ...guard, rider: { untilDealsDamage: true, exceptDamageTypes: ['sonic', 'psychic'] } },
  ];
  const together = rebaseConditionList([], added, [weakness, guard]);
  assert.equal(together.length, 6);
  // Repeating the same limited immunity in a different order is still one effect.
  const repeated = { ...guard, rider: { exceptDamageTypes: ['psychic', 'sonic'] } };
  const board = readBoardConditions([...together, repeated]);
  const saved = readSavedConditions(JSON.parse(JSON.stringify(board)));
  for (const list of [board, saved, readBoardConditions(saved)]) {
    assert.equal(list.length, 6);
    const defenses = defenseEntriesFromConditions(list);
    assert.equal(pickDefense(defenses, 'weakness', 'fire').value, 6);
    assert.equal(pickDefense(defenses, 'weakness', 'untyped').value, 6);
    assert.equal(pickDefense(defenses, 'immunity', 'sonic').value, 7);
    assert.equal(list.filter(entry => entry.rider?.untilDealsDamage).length, 1);
  }
});

test('Dread and Terror gives its bane only on strikes targeting the source', async t => {
  const f = monsterFixture(t,'gloom-dragon-simplified','malice','Dread and Terror',15);
  await f.start();
  const actor=f.actors.foe, targets=[f.actors.helper];
  const bane = (targets, keywords) => getPowerRollSuggestions({actor,targets,context:{keywords,rollEvent:'powerRoll'}}).some(e=>e.label==='Dread and Terror');
  assert.ok(bane(targets,['Strike']));
  assert.ok(!bane(targets,['Weapon']));
  assert.ok(!bane([f.actors.friend],['Strike']));
  assert.equal(actor.conditions[0].turnOf,'source');
});

test('Red Pen links one save to the weakness and only grants the caster and inkling types an edge', async t => {
  const f = monsterFixture(t,'dean-embrose_1786496449611','action','The Dean’s Red Pen');
  const use=f.start();
  await f.roll('tier2');
  await use;
  const target=f.actors.foe;
  assert.ok(target.conditions[0].rider.link);
  assert.equal(target.conditions[1].rider.link,target.conditions[0].rider.link);
  const edge = actor => getPowerRollSuggestions({actor, targets:[target],context:{rollEvent:'powerRoll'}}).some(e=>e.label==='The Dean’s Red Pen');
  assert.ok(edge(f.actors.helper));
  assert.ok(edge({...f.actors.friend,monster:{id:'inkling-swarm'}}));
  assert.ok(edge({...f.actors.friend,monster:{id:'monster_1775604975517'}}));
  assert.ok(!edge(f.actors.friend));
  assert.ok(!edge({...f.actors.friend,monster:{id:'dean-embrose_1786496449611'}}));
});

for(const resisted of [true,false]) test('Over Here, Thanks only offers squares the target vacated, resisted='+resisted, async t=>{
  const f=fixture(t), moves=[];
  const name='Over Here, Thanks', a={name,...repairs.radenwight_grand_meddle.maneuver[name]};
  Object.assign(f.actors.helper,{column:3,row:2});
  const vacated=[{column:4,row:2},{column:5,row:2}];
  await f.open('helper',a,{forceMove:p=>{
    moves.push(p);
    return moves.length===1 ? {resisted, movedDistance:resisted?0:2,vacated} : {skipped:true};
  }});
  assert.equal(moves[0].returnVacated,true);
  assert.equal(moves.length,resisted?1:2);
  if(!resisted){
    assert.equal(moves[1].walkKind,'shift');
    assert.equal(moves[1].targetId,'helper');
    assert.equal(moves[1].distance,2);
    assert.deepEqual(moves[1].onlyCells,vacated);
  }
});

test('Vhosse’s edge follows a live ally aura and Elowin’s maneuver restriction wears off at round end', async t=>{
  const f=fixture(t), rings=[];
  const name='We Are Already Counted', a={name,...repairs.scree_prophet_vhosse.passive[name]};
  await f.open('helper',a,{triggerPayload:{eventType:'combatStart'},setAura:p=>{rings.push(p);return {enabled:true};}});
  assert.equal(rings[0].radius,5);
  assert.equal(rings[0].automation.affects,'ally');
  assert.equal(rings[0].automation.excludeCaster,true);
  assert.equal(rings[0].automation.occupants.modifier,'edge');
  const drown='Drown Them Out';
  await f.open('helper',{name:drown,...repairs['elowin-level-4-leader'].malice[drown]});
  assert.equal(f.actors.helper.conditions.at(-1).rider.endsAt,'roundEnd');
});

for(const [id,track,question] of [
  ['censor-1-4','Oracle',/twice your Presence in holy damage/],
  ['censor-1-4','Paragon',/Vertically pull/],
  ['censor-1-4','Exorcist',/Teleport closer/],
  ['null-1-5','Cryokinetic',/Grab as a free/],
  ['null-1-5','Chronokinetic',/Disengage as a free/],
  ['null-1-5','Metakinetic',/Knockback as a free/],
]) test('the built hero supplies exactly the right follow-up for '+track, async t=>{
  const f=fixture(t), offers=[];
  const nullHero=id==='null-1-5', level=track==='Exorcist'?2:3;
  const pending=f.open('helper',catalog[id],{
    hero:{name:'Test',classTrack:track,level,stats:{presence:2}},
    ...(nullHero?{actionType:'triggers', triggerPayload:{eventType:'damage',targetId:'helper',sourceId:'foe',amount:9}}:{}),
    applyHeal:p=>{assert.equal(p.amount,5);return {amount:p.amount};},
    applyMark:()=>({applied:true}),
    spendHeroicResource:p=>{offers.push(p.resource);return {canceled:true};},
  });
  await f.wait('[data-if-prompt-answer="no"]');
  assert.equal(f.find('[data-choice-option]'),null);
  assert.match(f.window.document.body.textContent,question);
  await f.click('[data-if-prompt-answer="no"]');
  await pending;
  assert.deepEqual(offers,nullHero?['Discipline']:level>=3?['Wrath']:[]);
});

test('a missing order and level ask once for Judgment and keep the decision off the hero', async t=>{
  const f=fixture(t), hero={name:'No track',stats:{presence:1}};
  const pending=f.open('helper',catalog['censor-1-4'],{hero,applyMark:()=>({applied:true})});
  await f.wait('[data-if-prompt-answer="no"]');
  assert.match(f.window.document.body.textContent,/level 3 or higher/i);
  await f.click('[data-if-prompt-answer="no"]');
  await f.click('[data-choice-option="oracle"]');
  await f.wait('[data-if-prompt-answer="no"]');
  assert.match(f.window.document.body.textContent,/twice your Presence in holy damage/);
  await f.click('[data-if-prompt-answer="no"]');
  await pending;
  assert.equal(hero.level,undefined);
  assert.equal(hero.classTrack,undefined);
});

test('Share Head marks the chosen creature, stays removable and makes no change if the target picker is cancelled', async t => {
  const f = fixture(t), a = catalog['comp-lostYourHead-b'];
  await f.open('helper',a,{selectTarget:()=>null});
  assert.deepEqual(f.actors.friend.conditions,[]);
  await f.open('helper',a);
  const link = f.actors.friend.conditions[0];
  assert.equal(link.sourceId,'helper');
  assert.equal(link.name,'Share Head');
  assert.equal(link.duration,'instantaneous');
  assert.equal(link.rider.tether.range,10);
  assert.equal(link.rider.tether.exclusive,true);
});

test('Defend double bane ends at the defender’s next turn', async t => {
  const f = fixture(t);
  await f.open('helper', action('Defend'));
  const guard = f.actors.helper.conditions[0];
  assert.equal(guard.rider.modifier, 'doubleBane');
  assert.deepEqual([guard.duration,guard.durationAt,guard.turnOf],['end-of-turn','start','source']);
  const {helper,foe,friend} = f.actors;
  const ask = (tests, resisting=false) => getPowerRollSuggestions({ actor:tests?helper:foe, targets:[helper],
    placements:[helper,foe,friend], context:{rollEvent:tests?'abilityTest':'powerRoll',resistanceTest:resisting} })
    .find(s=>s.label.startsWith('Defend'));
  assert.equal(ask(false).active,true);
  assert.equal(ask(true).active,false);
  assert.equal(ask(true,true).active,true);
  assert.equal(ask(true,true).count,2);
  friend.conditions.push({name:'taunted',sourceId:'helper'});
  assert.equal(ask(true,true).active,false);
  assert.equal(ask(false).active,false);
  friend.conditions[0].sourceId='foe';
  assert.equal(ask(false).active,true);
});

for (const mode of ['ground','fly','hover']) test('Open the Sluice filters ' + mode + ' before rolling', async t => {
  const f = monsterFixture(t, 'sluice-warden-level-4-defender', 'malice', 'Open the Sluice');
  f.actors.friend.movementMode = mode;
  const use = f.start();
  await f.roll('tier1');
  await use;
  assert.deepEqual(f.hits.map(h => h.placementId), mode === 'ground' ? ['foe','friend'] : ['foe']);
});

for (const skip of [false, true]) test('Wall Leap only checks Might on a completed strike, skipped=' + skip, async t => {
  const f = monsterFixture(t, 'werewolf-level-3-solo', 'maneuver', 'Wall Leap');
  const use = f.start({ runFreeStrike: () => skip ? { skipped:true } : { againstId:'foe' } });
  await f.click('[data-if-prompt-answer="yes"]');
  await use;
  assert.deepEqual(f.checks.map(p => [p.placementId, p.threshold]), skip ? [] : [['foe',2]]);
  assert.deepEqual(f.actors.foe.conditions.map(c => c.name), skip ? [] : ['prone']);
});

test('Lockjaw damage clocks on the grab at round start and cannot run twice at the same boundary', async t => {
  const f = monsterFixture(t, 'radenwight_grand_meddle', 'action', 'Lockjaw');
  const use = f.start();
  await f.roll('tier3');
  await use;
  const [grab] = f.actors.foe.conditions;
  assert.equal(grab.name,'grabbed');
  const [rider] = getPendingConditionRiders(grab, 'roundStart', 'round-2');
  assert.match(formatConditionRider(rider), /takes 2.*start of round/);
  const next = markConditionRiderExecuted(grab, rider.id, 'round-2');
  assert.equal(getPendingConditionRiders(next, 'roundStart', 'round-2').length,0);
  assert.equal(getPendingConditionRiders(next, 'turnStart', 'turn').length,0);
  assert.equal(getPendingConditionRiders(next, 'roundStart', 'round-3').length,1);
});

test('a burning object ticks at round end, a burning creature at the start of its own turn', async t => {
  const f = monsterFixture(t, 'devil-jurist', 'action', 'Fire and Brimstone');
  const picks = [f.actors.foe, f.actors.friend, {done:true}];
  const use = f.start({ selectTarget: () => picks.shift(), getTargetFacts:id => ({kind:id==='foe'?'object':'creature'}) });
  await f.roll('tier3');
  await use;
  for (const [actor, timing] of [[f.actors.foe, 'roundEnd'], [f.actors.friend, 'turnStart']]) {
    const [burn] = actor.conditions;
    const [rider] = getPendingConditionRiders(burn, timing, 'tick');
    assert.match(formatConditionRider(rider), /1d6 fire damage/);
    assert.equal(rider.effects[0].ignoreImmunity,true);
    assert.equal(getPendingConditionRiders(burn, timing==='roundEnd'?'turnStart':'roundEnd', 'tick').length,0);
  }
});

for (const move of [true,false]) test('Shadow Skulk leaves the darkness where the dragon started only on a shift · '+move, async t => {
  const f = monsterFixture(t,'gloom-dragon-simplified','maneuver','Shadow Skulk');
  const areas = [];
  Object.assign(f.actors.helper, {column:5,row:4});
  await f.start({
    getSpeed:()=>6,
    forceMove:() => {
      f.actors.helper.column = 10;
      return move ? {movedDistance:5} : {skipped:true};
    },
    registerPersistentZone:z=>{areas.push(z);return {registered:true};},
  });
  assert.equal(areas.length,move?1:0);
  if (move) {
    const z=areas[0];
    assert.equal(z.tag,'magic-darkness');
    assert.equal(z.area.predicate,'enemy');
    assert.deepEqual([z.area.template.column,z.area.template.row,z.area.template.width,z.area.template.height],[5,4,4,4]);
    assert.equal(z.triggers[0],'onOccupantTurnEnd');
    assert.equal(z.effects[0].threshold,3);
    assert.equal(z.expires.event,'combatEnd');
  }
});

test('Encroaching Darkness offers only the caster’s tagged areas and moves a cube at most once', async t => {
  const f=fixture(t);
  const a={name:'Encroaching Darkness',...repairs['gloom-dragon-simplified'].triggered_action['Encroaching Darkness']};
  const moves=[];
  const use=f.open('helper',a,{
    resolveTrigger:true, triggerPayload:{eventType:'move',placementId:'foe'},
    getPlacedArea:q=>{
      assert.equal(q.casterId,'helper'); assert.equal(q.tag,'magic-darkness');
      return [1,2,3].map(n=>({id:'z'+n,abilityName:'Cube '+n,template:{column:n,row:1,width:4,height:4}}));
    },
    selectAreaTarget:p=>({template:{column:5,row:2,width:p.width,height:p.height}}),
    movePlacedArea:p=>{moves.push(p);return {moved:true,squares:4};},
  });
  await f.click('[data-choice-option="area-1"]');
  await f.wait('[data-choice-option="area-0"]');
  assert.doesNotMatch(f.window.document.body.textContent,/Cube 2/);
  await f.click('[data-choice-option="area-0"]');
  await use;
  assert.deepEqual(moves.map(m=>[m.zoneId,m.maxDistance]),[['z2',10],['z1',10]]);
});

test('the saved Gloom Dragon variant makes harmless decoys and the original uses one Breath of Brume', async t => {
  const f=monsterFixture(t,'gloom-dragon-simplified','villain_action','Absence of All Light');
  const attacks=[],zones=[],copies=[];
  let n=0;
  const use=f.start({
    applyTeleport:()=>({moved:true}),
    selectAreaTarget:p=>({template:{column:++n,row:1,width:p.size,height:p.size},targets:p.size===4?[f.actors.foe]:[]}),
    summonCopies:p=>{copies.push(p);return p.squares.map((s,i)=>({id:'copy'+i}));},
    getTargetFacts:()=>({kind:'creature'}), getAbility:p=>{
      attacks.push(p.name);return {name:p.name,...repairs['gloom-dragon-simplified'].action[p.name]};
    },
    registerPersistentZone:z=>{zones.push(z);return {registered:true};},
  });
  await f.roll('tier3');
  await use;
  assert.equal(copies[0].squares.length,3);
  const image=summonCopyTemplate(f.source,copies[0].copySource);
  assert.equal(image.hp,1);
  assert.deepEqual(image.monster.abilities,{});
  assert.deepEqual(attacks,['Breath of Brume']);
  assert.deepEqual(f.hits.map(h=>h.amount),[6]);
  assert.deepEqual(zones.map(z=>z.tag),['magic-darkness']);
});

test('the summoner has one swap per round across all copies unless the GM overrides it', async () => {
  const code=read('../../vtt/assets/js/ui/board-interactions.js');
  const states={x:{id:'x',summonSwap:true,summonCopy:true,summonedBy:'a',summonedWith:'Illusion'},a:{id:'a',monster:{}}};
  states.y={...states.x,id:'y'};
  const keys=new Set(),swaps=[];
  let override=false;
  const deps={getPlacementFromStore:id=>states[id],isGmUser:()=>true,scopedFlagKey:x=>JSON.stringify(x),
    isScopedFlagSet:k=>keys.has(k),setScopedFlagMark:k=>keys.add(k),confirmBoardAction:()=>override,
    window:{VTTBoardCallbacks:{applySwap:async({targetId})=>{swaps.push(targetId);return {targetId};}}}};
  const swap=new Function(...Object.keys(deps),code.slice(code.indexOf('  async function swapSummonedCopy('),code.indexOf('  async function summonTokenForAbility('))+';return swapSummonedCopy;')(...Object.values(deps));
  await swap('x');await swap('y');assert.deepEqual(swaps,['x']);
  override=true;await swap('y');assert.deepEqual(swaps,['x','y']);
  assert.equal(JSON.parse([...keys][0]).scope,'round');
});

for(const early of [true,false]) for(const adjacent of [true,false]) test('I’ve Got You protects only the correct pair, early='+early+' adjacent='+adjacent,async t=>{
  const f=fixture(t);
  const perk=catalog['perk-ive-got-you-1'];
  for(const actor of Object.values(f.actors)) Object.assign(actor,{hp:{current:'20',max:'20'},tempStamina:2});
  const event={fallId:'fall:test',targetId:'friend',sourceId:'friend',landedOn:adjacent?['foe']:['helper','foe']};
  const strike={id:event.fallId,sourceId:'friend'};
  const hit=() => {
    for (const id of ['friend',...event.landedOn]) {
      const token=f.actors[id];
      Object.assign(token,placementStaminaChange(token,{mode:'damage',amount:6,strike:id==='foe'?null:strike}).patch);
    }
  };
  const answer=async()=>{
    assert.equal(perk.automation.cards[0].usesTriggeredAction,false);
    await f.open('helper',{...perk,actionLabel:'Triggered Action'},{
      consumeTriggeredAction:()=>assert.fail('The catch is free'),
      actionType:'triggers',triggerPayload:{payload:event,eventType:'fall',confirmedQuestion:perk.automation.confirmTrigger.question},
      answerStrike:p=>{const token=f.actors[p.placementId];const result=answerStrike(token,p);Object.assign(token,result.patch);return result;},
    });
  };
  if(early) await answer();
  hit();
  Object.assign(f.actors.friend,placementStaminaChange(f.actors.friend,{mode:'damage',amount:3}).patch);
  if(!early) await answer();
  assert.deepEqual([f.actors.friend.hp.current,f.actors.friend.tempStamina||0],['19',0]);
  assert.deepEqual([f.actors.helper.hp.current,f.actors.helper.tempStamina||0],['20',2]);
  assert.equal(f.actors.foe.hp.current,'16');
  assert.ok(f.chat.some(p=>/prone.*broken floors/.test(p.message)));
  assert.equal(!!f.actors.helper.recentStrikes,!adjacent);
});

for (const option of ['thrall','enthralled','cancel']) test('Elowin uses the recorded strike and swaps only when a target commits · '+option,async t=>{
  const f=monsterFixture(t,'elowin-level-4-leader','triggered_action','I Owe Her Everything');
  const answers=[],swaps=[];
  f.actors.friend.conditions=[{name:'Enthralled'}];
  const use=f.start({skipTriggeredConfirm:true,triggerPayload:{eventType:'targeted',sourceId:'foe',targetId:'helper',strikeId:'single',actionName:'Slash'},
    selectTarget:()=>option==='cancel'?{canceled:true}:f.actors.friend,
    applySwap:req=>{swaps.push(req.targetId);return {targetId:req.targetId,name:'Friend'};},
    answerStrike:req=>{answers.push(req);return {amount:9,refunded:9};},
  });
  await f.click('[data-choice-option="'+(option==='cancel'?'enthralled':option)+'"]');
  await use;
  assert.deepEqual(f.fees,option==='thrall'?[]:option==='cancel'?[1,-1]:[1]);
  assert.deepEqual(swaps,option==='cancel'?[]:['friend']);
  assert.equal(f.hits.length,0);
  assert.deepEqual(answers.map(p=>[p.id,p.placementId,p.mode]),option==='cancel'?[]:[['single','helper','redirect']]);
  if (option!=='cancel') assert.ok(f.chat.some(p=>/Redo Slash against Friend/.test(p.message)));
});

for (const [id,radius] of [['time-raider-feature-2-1',1],['human-feature-1',5]]) test(id+' only marks the range and leaves visibility to the GM', async t=>{
  const f=fixture(t), rings=[];
  await f.open('helper',catalog[id],{setAura:p=>{rings.push(p);return {enabled:true};}});
  assert.equal(rings[0].radius,radius);
  assert.equal(rings[0].automation.marker,true);
  assert.equal(rings[0].automation.effects.length,0);
  if(radius===1)assert.equal(rings[0].toggle,true);
  else assert.equal(rings[0].automation.expires.skipCurrent,true);
});

test('Wall of Ice sends its caster, stone hardness, lifetime and both enemy checks to the 3D wall picker', async t => {
  const f = fixture(t), picks = [], card = catalog['null-sub-2-6-1b'];
  await f.open('helper', card, {
    actionType: 'mains',
    selectAreaTarget: config => { picks.push(config); return {template:{squares:[{column:2,row:2}]},targets:[]}; },
  });
  assert.equal(picks.length,1);
  const {length,wallColor,wallType,wallCasterId,wallRule,wallAbilityName,structure,distance} = picks[0];
  assert.deepEqual([length,distance.within,wallColor,wallType,wallCasterId,wallAbilityName,structure],[10,10,'ice','stone','helper','Wall of Ice',true]);
  assert.ok(wallRule.passAllies && wallRule.clearOccupied && wallRule.untilDying && wallRule.untilEncounterEnd);
  for (const [key,name] of [['onAdjacent','slowed'],['onForcedContact','restrained']]) {
    const check = wallRule[key];
    assert.deepEqual([check.attribute,check.level,check.condition,check.duration],['Might','average',name,'saveEnds']);
  }
  assert.equal(f.events.filter(e=>e.eventType==='actionUsed').length,1);
});

for (const outcome of ['open','cancel','failed']) test('There is No Space Between · ' + outcome, async t => {
  const f = fixture(t), picks = [], linked = [];
  await f.open('helper', catalog['elementalist-sub-4-2-1'], {
    currentSceneId: () => 'arena',
    selectAreaTarget(config) {
      picks.push(config);
      if (picks.length === 2 && outcome === 'cancel') return { canceled: true };
      return { template: { column: picks.length === 1 ? 2 : 7, row: 4, levelId: 'base' } };
    },
    linkPortals(pair) { linked.push(pair); return outcome !== 'failed'; },
  });
  assert.deepEqual(picks.map(p => [p.distance.within, p.size, p.sourcePlacement.id]), [[10,1,'helper'],[10,1,'helper']]);
  assert.equal(linked.length, outcome === 'cancel' ? 0 : 1);
  if (linked.length) {
    assert.equal(linked[0].sceneId, 'arena');
    assert.equal(linked[0].extendAtTurnStart, true);
    assert.deepEqual(Array.from(linked[0].squares, s => s.column), [2,7]);
  }
  assert.equal(f.events.filter(e => e.eventType === 'actionUsed').length, outcome === 'open' ? 1 : 0);
});

for (const cancel of [false, true]) test('Every Face Is Hers · ' + (cancel ? 'cancel the third square' : 'place three distinct copies in one batch'), async t => {
  const f = monsterFixture(t, 'elowin-level-4-leader','villain_action','Every Face Is Hers — Villain Action 1');
  const asked = [], made = [], marks = [];
  await f.start({
    selectAreaTarget: request => {
      asked.push(request);
      if (asked.length === 3 && cancel) return { canceled:true };
      return {template:{column:asked.length,row:1,levelId:'base'}};
    },
    setScopedFlag: () => marks.push(1), clearScopedFlag: () => marks.pop(),
    summonCopies: request => { made.push(request); return request.squares.map((_,i) => ({ id:'copy-' + i })); },
  });
  assert.deepEqual(asked.map(p => [p.distance.within,p.sourcePlacement.id]), [[5,'helper'],[5,'helper'],[5,'helper']]);
  assert.equal(made.length, cancel ? 0 : 1);
  assert.equal(marks.length, cancel ? 0 : 1);
  if (!cancel) {
    assert.deepEqual(Array.from(made[0].squares, p => p.column), [1,2,3]);
    assert.equal(made[0].life.lasts, 'round');
    assert.deepEqual(Array.from(made[0].copySource.abilities), ['Undertow Song']);
  }
});

for (const [tier,expected] of [['tier1',3],['tier2',5],['tier3',7]]) {
  test('a temporary copy has its own turn, only Undertow Song, and rounds down · ' + tier, async t => {
    const f = monsterFixture(t, 'elowin-level-4-leader','action','Undertow Song');
    const original = f.source;
    original.hp = {current:'60',max:'75'};
    original.imageUrl = '/art/test.webp';
    original.mini = { model:'test' };
    original.monster.abilities.maneuver = [{name:'The Refrain'}];
    original.monster.abilities.triggered_action = [{name:'Reaction'}];
    original.monster.abilities.villain_action = [{name:'Original only'}];
    original.counters = { custom:9 };
    const effect = repairs['elowin-level-4-leader'].villain_action['Every Face Is Hers — Villain Action 1'].automation.cards[0].effects[0];
    const before = JSON.stringify(original);
    const template = summonCopyTemplate(original, effect.copySource);
    const copy = { ...template, id:'body', hp:{current:'1',max:'1'}, ...summonCopyFields(original,{copySource:effect.copySource,life:effect}) };
    assert.equal(template.hp, 1);
    assert.equal(copy.name,original.name); assert.equal(copy.imageUrl,original.imageUrl);
    assert.equal(copy.counters, undefined);
    assert.equal(copy.mini.model,'test');
    assert.equal(summonCopyTemplate(original, { ...effect.copySource, abilities:['Missing card'] }), null);
    assert.deepEqual(Object.keys(copy.monster.abilities), ['action']);
    const token = normalizePlacementEntry(copy);
    assert.equal(token.summonCopy, true);
    assert.deepEqual(summonsDueAt([original, token], 'roundEnd').remove, ['body']);
    assert.deepEqual(summonsDueAt([original, token], 'damage', 'body').remove, ['body']);
    assert.deepEqual(summonsDueAt([original, token], 'damage', original.id).remove, []);
    let swapped = '';
    f.window.VTTBoardCallbacks.swapSummonedCopy = id => { swapped = id; };
    f.window.VTTUniversalActions = {forMonster:()=>[{name:'Other actions'}]};
    f.window.eval(read('../../vtt/assets/js/ui/monster-ability-tray.js'));
    f.window.MonsterAbilityTray.openFor(token, token.monster);
    await f.click('[data-copy-swap]');
    assert.equal(swapped,'body');
    await f.click('[data-monster-tab="action"]');
    assert.match(f.window.document.body.textContent,/Undertow Song/);
    assert.doesNotMatch(f.window.document.body.textContent,/Other actions|The Refrain|Reaction|Original only/);
    f.actors.extra = {id:'extra',name:'Extra',conditions:[]};
    f.actors.body = token;
    const victims = [f.actors.foe, f.actors.friend, f.actors.extra];
    const use = f.window.MonsterAbilityRunner.start(token.monster, token.monster.abilities.action[0],'action',token,
      { selectTarget: () => victims.shift() || {done:true} });
    await f.roll(tier); await use;
    assert.deepEqual(f.hits.map(h => h.amount),[expected,expected,expected]);
    assert.deepEqual(f.fees,[2]);
    assert.equal(JSON.stringify(original), before);
  });
}

for (const [winded, outcome] of [[true, 'restore'], [false, 'restore'], [true, 'cancel'], [false, 'gone']]) {
  test('Kragen ' + outcome + ' with ' + (winded ? 'winded' : 'normal') + ' price on the original tokens', async t => {
    const f = monsterFixture(t, 'kragen-thornwhisper-level-4-leader', 'malice', 'Bring Them Back');
    f.ability.resource_cost = '3 Malice';
    f.actors.helper.hp = { current: winded ? 15 : 30, max: 40 };
    const held = [], logged = [];
    const use = f.start({
      fallenTokens: types => ({ sceneId: 'battle', bodies: types.slice(0,2).map((type, i) =>
        ({ id: 'body' + i, monsterId: type.id, max: type.max, name: 'Fallen ' + i, column: i, row: 2 })) }),
      selectAreaTarget: () => outcome === 'cancel' ? { canceled: true } : { template: { column: 11, row: 12 } },
      restoreFallen: spec => { held.push(spec); return outcome === 'restore'; },
      setScopedFlag: flag => logged.push('mark'), clearScopedFlag: flag => logged.push('clear'),
    });
    await f.click('[data-choice-option="body-0"]');
    await use;
    const price = winded ? 5 : 3;
    assert.deepEqual(f.fees, outcome === 'restore' ? [price] : [price,-price]);
    assert.deepEqual(logged, outcome === 'restore' ? ['mark'] : ['mark','clear']);
    assert.equal(held.length, outcome === 'cancel' ? 0 : 1);
    if (held.length) {
      assert.equal(held[0].picks[0].id, 'body0');
      assert.equal(held[0].picks[0].square.column, 11);
    }
    const edge = f.actors.helper.conditions[0];
    if (outcome === 'restore') assert.equal(edge.rider.side, 'against');
    else assert.equal(edge, undefined);
  });
}

for (const mode of ['all', 'override', 'cancel', 'tier2', 'zero', 'negative']) {
  test('Psychic Blast charges all current resources once and caps each tier · ' + mode, async t => {
    const f=fixture(t), charges=[], refunds=[];
    const current=mode==='negative'?-1:mode==='zero'?0:11;
    const use=f.open('helper', catalog['comp-psychicEruption-b'], {
      hero:{name:'Helper',level:4,stats:{presence:3},resource:{title:'Clarity',value:current}},
      getStrongestAttribute:()=>({attribute:'Presence',bonus:3}),
      selectAreaTarget:()=>({targets:mode==='tier2'?[f.actors.foe]:[f.actors.foe,f.actors.friend],template:{column:2,row:4}}),
      peekHeroicResource:()=>({resource:'Clarity',current,capacity:current+3}),
      spendHeroicResource:p=>{
        charges.push(p);
        return {spent:mode==='override'?0:p.amount,overrideAmount:mode==='override'?8:0,resource:'Clarity'};
      },
      refundAbility:p=>refunds.push(p.resourceSpend?.spent),
    });
    if (mode==='cancel') await f.click('[data-cancel-automation]');
    else if (mode==='tier2') await f.roll('tier2');
    else await opposedRows(f);
    await use;
    assert.deepEqual(charges.map(p=>[p.amount,p.maxAmount,p.allowOverride]),current>0?[[11,11,true]]:[]);
    assert.deepEqual(refunds,mode==='cancel'?[11]:[]);
    const expected=mode==='tier2'?[['foe',7]]:current<=0||mode==='cancel'?[]:[['foe',mode==='override'?8:11],['friend',4]];
    assert.deepEqual(f.hits.map(p=>[p.placementId,p.amount]),expected);
    assert.equal(f.events.filter(e=>e.eventType==='actionUsed').length,mode==='cancel'?0:1);
  });
}

async function opposedRows(f) {
  await f.wait('[data-power-roll-roll]');
  f.window.Math.random = () => 0.45;
  for (let i=0; i<2; i++) {
    await f.click('[data-roll-row="0"][data-row-adjust="edge"]');
    await f.click('[data-roll-row="1"][data-row-adjust="bane"]');
  }
  await f.roll();
}

for (const [id, count, perTier] of [
  ['censor-ability-18', 2, 1], ['conduit-faith-is-our-armor', 4, 5],
  ['tactician-battle-cry', 3, 1], ['troubadour-dramatic-reversal', 2, 1],
]) test(id + ' uses one roll and gives each ally their own result', async t => {
  const f = fixture(t);
  const allies = ['friend','next','third','last'].slice(0, count).map(id =>
    f.actors[id] = {id,name:id,team:'ally',conditions:[]});
  const applied = [];
  const record = p => {
    applied.push([p.placementId ?? p.targetId, p.amount ?? p.distance]);
    return {applied:p.amount, current:p.amount, movedDistance:p.distance};
  };
  let picked = 0;
  const use = f.open('helper', catalog[id], {
    getAttributeBonus: () => 3, getPowerRollSuggestions: () => [],
    selectTarget: () => allies[picked++],
    selectAreaTarget: () => ({ targets:allies, template:{column:2,row:4} }),
    applyHeal: record, applySurgeGain: record, forceMove: record,
    askTokenOwner: () => ({routed:true,answer:false}), runFreeStrike: () => ({skipped:true}),
  });
  await opposedRows(f);
  await use;
  const rolls = f.events.filter(e => e.eventType === 'powerRoll');
  assert.equal(rolls.length,1);
  const outcomes = rolls[0].payload.targetResults;
  assert.equal(outcomes[0].tier,'tier3');
  assert.equal(outcomes[1].tier,'tier1');
  assert.equal(outcomes.length,count);
  assert.deepEqual(applied,allies.map(({id},i)=>[id,(i===0?3:i===1?1:2)*perTier]));
});

test('Embrose’s optional strike also rolls once with independent damage and slides', async t => {
  const f = monsterFixture(t, 'dean-embrose_1786496449611', 'triggered_action', 'You Must Have Confused Me with Someone Else');
  Object.assign(f.window.VTTBoardCallbacks,{applyHeal:()=>({amount:4,current:10}),applyTeleport:()=>({moved:true}),getPowerRollSuggestions:()=>[]});
  const use = f.start({skipTriggeredConfirm:true,triggerPayload:{eventType:'damage',amount:8,targetId:'helper',sourceId:'foe'}});
  await f.click('[data-choice-option="use-word"]');
  await opposedRows(f);
  await use;
  assert.deepEqual(f.hits.map(p=>[p.placementId,p.amount]),[['foe',22],['friend',12]]);
  assert.deepEqual(f.moves.map(p=>p.distance),[10,5]);
});

for (const variant of ['strike', 'area']) {
  test('Haymaker ' + variant + ' spends once, rolls once, checks each target and assigns different results', async t => {
    const f = monsterFixture(t, 'bugbear_roughneck', 'action', 'Haymaker');
    const use = f.start();
    await f.click('[data-choice-option="' + variant + '"]');
    await f.wait('[data-power-roll-roll]');
    assert.ok(f.find('[data-roll-row="1"]'));
    await f.roll('tier3');
    await f.click('[data-choice-option="grab"]');
    await f.wait('[data-choice-option="push"]');
    assert.equal(f.find('[data-choice-option="grab"]'), null);
    await f.click('[data-choice-option="push"]');
    await use;
    assert.deepEqual(f.checks.map(c => [c.placementId,c.threshold]), [['foe',0], ['friend',0]]);
    assert.deepEqual(f.hits.map(h => [h.placementId, h.amount]), [['foe',14], ['friend',14]]);
    assert.equal(f.actors.foe.conditions.length, 1);
    assert.equal(f.actors.friend.conditions.length, 0);
    assert.deepEqual(f.moves.map(m => [m.targetId, m.verb, m.distance]), [['friend','verticalPush',3]]);
    assert.deepEqual(f.fees, variant === 'area' ? [5] : []);
    const aimed = f.events.filter(e => e.eventType === 'targeted');
    assert.equal(aimed.length, 2);
    assert.equal(!!aimed[0].payload.strikeId, variant === 'strike');
    if (variant === 'area') assert.equal(f.targets[0].shape, 'burst');
  });
}

test('Embrose offers one free strike per teleporter, even if another is declined', async t => {
  const f = monsterFixture(t, 'dean-embrose_1786496449611', 'malice', 'You Have Misunderstood the Assignment');
  const picks = [...Object.values(f.actors), { done: true }];
  const strikes = [], teleports = [];
  await f.start({
    selectTarget: () => picks.shift(),
    applyTeleport: p => { teleports.push([p.placementId, p.distance]); return { skipped: p.placementId === 'foe' }; },
    runFreeStrike: p => { strikes.push([...p.byCandidateIds]); return { skipped: p.byCandidateIds[0] === 'helper' }; },
  });
  assert.deepEqual(teleports, [['helper',10],['friend',10],['foe',10]]);
  assert.deepEqual(strikes, [['helper'], ['friend']]);
});

test('a granted signature rolls as its own actor, preserving the parent target, stats and action', async t => {
  const f = fixture(t);
  const pick = { type: 'target', name: 'primary', mode: 'token', predicate: 'creature', count: 1 };
  const hit = { kind: 'damage', amount: 2, attribute: 'Presence' };
  const signature = { name: 'Test signature', automation: { cards: [pick, { type: 'powerRoll', attribute: 'Presence', target: 'primary',
    tiers: Object.fromEntries(['tier1','tier2','tier3'].map(k => [k, { effects: [hit] }])) }] } };
  const parent = { name: 'Grant', automation: { cards: [pick, { type: 'effect', target: 'primary', effects: [
    { kind: 'useAbility', ability: 'signature', who: 'target' }, hit,
  ] }] } };
  const picks = [f.actors.friend, f.actors.foe];
  const use = f.open('helper', parent, {
    selectTarget: () => picks.shift(), getAbility: () => signature,
    getActorStats: id => { assert.equal(id, 'friend'); return { presence: 1 }; },
  });
  await f.roll('tier2');
  await use;
  assert.deepEqual(f.hits.map(h => [h.placementId, h.amount]), [['foe',3],['friend',5]]);
  assert.deepEqual(f.events.filter(e => e.eventType === 'actionUsed').map(e => e.payload.actorId), ['helper']);
});

for (const finish of ['cancel', 'accept', 'decline']) {
  test('Fire and Brimstone charges only for extra targets, ' + finish, async t => {
    const f = monsterFixture(t, 'devil-jurist', 'action', 'Fire and Brimstone', finish === 'decline' ? 0 : 4);
    const picks = [f.actors.foe, f.actors.friend, { id: 'a' }, { id: 'b' }, { done: true }];
    const use = f.start({ selectTarget: () => picks.shift() });
    if (finish === 'cancel') await f.click('[data-close-power-roll]');
    if (finish === 'accept') await f.roll('tier1');
    await use;
    assert.deepEqual(f.fees, finish === 'decline' ? [] : finish === 'cancel' ? [2,-2] : [2]);
    assert.equal(f.hits.length, finish === 'accept' ? 4 : 0);
  });
}

test('each target answers Embrose independently, including Skip and excess healing', async t => {
  const f = monsterFixture(t, 'dean-embrose_1786496449611', 'villain_action', 'Consider Your Next Words Carefully');
  const ally = Object.assign(f.actors.helper, { hp: { current: '11', max: '20' }, tempStamina: 7 });
  const selected = [f.actors.foe, f.actors.friend, { id: 'third', name: 'Third' }, { id: 'fourth', name: 'Fourth' }, { done: true }, ally];
  const use = f.start({
    selectTarget: () => selected.shift(),
    applyHeal(payload) {
      assert.equal(payload.placementId, 'helper');
      const { before, after, patch } = placementStaminaChange(ally, { mode: 'heal', ...payload });
      Object.assign(ally, patch);
      return { ...after, change: after.current - before.current };
    },
  });
  for (const [label, option] of [['Foe','corruption'], ['Friend','bane'], ['Third','skip'], ['Fourth','heal']]) {
    const button = await f.wait('[data-choice-option="' + option + '"]');
    assert.match(f.window.document.body.textContent, new RegExp(label));
    button.click();
  }
  await use;
  assert.deepEqual(f.hits.map(p => [p.placementId,p.amount]), [['foe',30]]);
  assert.equal(f.actors.friend.conditions.length, 1);
  assert.equal(f.actors.foe.conditions.length, 0);
  assert.deepEqual([ally.hp.current,ally.tempStamina], ['20',21]);
  assert.equal(placementStaminaChange(ally, { mode: 'heal', amount: 3, excessToTemp: true }).after.temp, 21);
  assert.equal(placementStaminaChange(ally, { mode: 'heal', amount: 50 }).after.temp, 21);
});

test('all player questions go out together, responses keep their own target and a missing player falls back to the GM', async t => {
  const f = monsterFixture(t, 'dean-embrose_1786496449611', 'villain_action', 'Consider Your Next Words Carefully');
  const selected = [f.actors.foe, f.actors.friend, { id: 'away', name: 'Away' }, { done: true }];
  const asked = [];
  let first;
  const use = f.start({
    selectTarget: () => selected.shift(),
    askTokenOwner: payload => {
      asked.push(payload);
      if (payload.placementId === 'foe') return new Promise(resolve => { first = resolve; });
      if (payload.placementId === 'friend') return { routed: true, choice: 'option-0' };
      first({ routed: true, choice: 'option-2' });
      return { routed: false, reason: 'asker' };
    },
  });
  await f.wait('[data-choice-option="skip"]');
  assert.deepEqual(asked.map(p => p.placementId), ['foe','friend','away']);
  assert.ok(asked.every(p => p.choices.length === 3 && p.choices.every(c => typeof c === 'string')));
  assert.match(f.window.document.body.textContent, /Away/);
  await f.click('[data-choice-option="skip"]');
  await use;
  assert.deepEqual(f.hits.map(p => [p.placementId, p.amount]), [['friend',30]]);
  assert.equal(f.actors.foe.conditions.length, 1);
  assert.equal(f.actors.friend.conditions.length, 0);
});

test('Defend Your Thesis rolls the subject’s own plain melee strike once, including adjacent allies', async t => {
  const f = monsterFixture(t, 'dean-embrose_1786496449611', 'villain_action', 'Defend Your Thesis');
  const selected = [f.actors.foe, f.actors.friend, { done: true }];
  const near = { id: 'near', name: 'Near', team: 'enemy' };
  const use = f.start({
    selectTarget(p) {
      if (!p.near) return selected.shift();
      assert.deepEqual(Array.from(p.preselectedIds), ['near']);
      return { done: true };
    },
    getActiveScenePlacements: () => [...Object.values(f.actors), near, { id: 'far', team: 'enemy' }],
    getDistanceBetween: (a,b) => b === 'far' ? 3 : 1,
    getActorStats: () => ({ agility: 4, might: 2 }),
  });
  await f.click('[data-choice-option="strike"]');
  await f.roll('tier2');
  await f.click('[data-choice-option="skip"]');
  await use;
  assert.deepEqual(f.hits.map(p => [p.placementId,p.amount]), [['foe',9],['near',9]]);
});

test('declining the Malice override spends nothing, and a canceled area pick returns the actual cost', async t => {
  for (const balance of [1, 6]) {
    const f = monsterFixture(t, 'bugbear_roughneck', 'action', 'Haymaker', balance);
    const use = f.start({ selectAreaTarget: () => ({ canceled: true }) });
    await f.click('[data-choice-option="area"]');
    await use;
    assert.equal(f.prompts.length, balance < 5 ? 1 : 0);
    assert.deepEqual(f.fees, balance < 5 ? [] : [5, -5]);
    assert.deepEqual(f.hits, []);
  }
});

for (const [id,amount] of [['null-ability-22',6],['null-ability-28',3],['null-sub-1-9-1a',6]]) {
  test('condition follows the action and expires with the bearer condition · '+id,async t=>{
    const f=fixture(t), a=catalog[id], grip=id==='null-ability-22', anchor=id==='null-ability-28';
    const use=f.open('helper',a,{
      actionType:grip?'mains':'triggers',
      ...(grip?{}:{triggerPayload:anchor?{eventType:'damage',sourceId:'foe',targetId:'friend',amount:10}
        :{eventType:'turnStart',placementId:'foe'}}),
      selectTarget:()=>f.actors.foe,
      checkPotency:()=>({passes:id!=='null-sub-1-9-1a',threshold:2,attributeValue:0}),
      getAttributeBonus:()=>3,
      applyHeal:()=>({change:5,current:20}),
    });
    if(!anchor) await f.roll('tier2');
    await use;
    const token=f.actors.foe, raw=token.conditions.find(c=>c.riders?.length);
    assert.ok(raw,JSON.stringify([token.conditions,f.chat]));
    const conditions = readSavedConditions(readBoardConditions([{...raw,instanceId:'held',sourceId:'helper',duration:{type:raw.duration}}]));
    token.conditions=conditions;
    const hold=conditions[0];
    assert.equal(hold.riders[0].effects[0].amount,amount);
    if(!grip) assert.equal(hold.riders[0].effects[0].damageType,'psychic');
    const event = { useId:'one',actorId:'foe',actionKind:grip?'maneuver':'main',actionId:grip?'universal-escape-grab':'attack' };
    const due = (action,key='one')=>getPendingConditionRiders(hold,'actionUsed',key,{action});
    assert.equal(due(event).length,1);
    assert.equal(due({...event,actionKind:'maneuver',actionId:'dash'}).length,0);
    assert.equal(getPendingConditionRiders(hold,'turnStart','turn').length,0);
    if(grip) {
      assert.equal(due({...event,actionId:'foe:maneuver:Escape Grab',universalId:event.actionId}).length,1);
      const escaped = f.open('foe',action('Escape Grab'));
      const chip = '[data-power-roll-suggestion-toggle^="condition-action-"]';
      assert.equal((await f.wait(chip)).getAttribute('aria-pressed'),'true');
      await f.click(chip);
      assert.equal(f.find(chip).getAttribute('aria-pressed'),'false');
      await f.roll('tier1');
      await escaped;
      const reported=f.events.filter(e=>e.eventType==='actionUsed'&&e.payload.actorId==='foe');
      assert.equal(reported.length,1);
      assert.ok(reported[0].payload.useId);
      assert.equal(due(reported[0].payload).length,1);
    }
    const js=read('../../vtt/assets/js/ui/board-interactions.js');
    const body=js.slice(js.indexOf('  async function runConditionRidersForPlacement('),js.indexOf('  function cancelActiveCombatantTurn('));
    const hits=[];
    const execute=new Function('env','with(env){'+body+';return runConditionRidersForPlacement;}')({
      getPlacementFromStore:key=>f.actors[key], ensurePlacementConditions:cs=>cs||[],
      getPendingConditionRiders,markConditionRiderExecuted,
      updatePlacementById:(key,change)=>{ change(f.actors[key]); return true; },
      syncConditionsAfterMutation:()=>{}, dispatchTokenSelectionSummary:()=>{},
      riderZoneVerdict:()=>({}),zoneTagsForPlacement:()=>[],tokenLabel:t=>t.name,
      applyOngoingAutomationEffects:req=>hits.push([req.sourceId,req.placements[0].id,req.effects[0].amount]),
    });
    const fire=action=>execute('foe','actionUsed',{action});
    await fire(event);
    await fire(event);
    await fire({...event,useId:'second'});
    await fire({...event,useId:'different',actionKind:'move',actionId:'advance'});
    token.conditions=[];
    delete token.condition;
    await fire({...event,useId:'after-save'});
    assert.deepEqual(hits,[['helper','foe',amount],['helper','foe',amount]]);
    assert.ok(!getPowerRollSuggestions({actor:token,targets:[token],context:event}).some(s=>s.id.startsWith('condition-action-')));
  });
}

for (const choice of ['keep','animal-Vuken','hybrid-Vuken']) test('Furious Change can keep the current form, with no second payment · '+choice, async t=>{
  const f=fixture(t), changes=[], temp=[];
  const use=f.open('helper',catalog['fury-furious-change'],{
    actionType:'triggers',triggerPayload:{eventType:'staminaChange',placementId:'helper',delta:-7},
    hero:{name:'Helper',kit:{name:'Vuken'}},getAttributeBonus:()=>3,
    applyHeal:req=>{assert.ok(req.allowTempHp);temp.push(req.amount);return {applied:true,change:req.amount};},
    setTokenForm:req=>{changes.push(req.form?.type);return {applied:true};},
    spendHeroicResource:()=>({canceled:true}),
  });
  await f.wait('[data-choice-option="keep"]');
  assert.equal(f.find('[data-choice-option="true"]'),null);
  await f.click('[data-choice-option="'+choice+'"]');
  await use;
  assert.deepEqual(temp,[3]);
  assert.deepEqual(changes,choice==='keep'?[]:[choice.split('-')[0]]);
});

test('Aspect of the Wild uses the equipped kit, supports a paid second change and returns to true form', async t => {
  const f = fixture(t), a = catalog['fury-aspect-of-the-wild'], calls = [];
  const options = {
    hero: { name: 'Helper', kit: { name: 'Boren' } },
    setTokenForm: payload => { calls.push(payload); return { applied: true }; },
    spendHeroicResource: ({ amount, resource }) => {
      assert.equal(amount, 1);
      assert.equal(resource, 'Ferocity');
      return { spent: 1, resource };
    },
  };
  const use = f.open('helper', a, options);
  await f.wait('[data-choice-option="animal-Boren"]');
  assert.equal(f.find('[data-choice-option="animal-Vuken"]'), null);
  await f.click('[data-choice-option="animal-Boren"]');
  await f.click('[data-choice-option="hybrid-Boren"]');
  await use;
  assert.deepEqual(calls.map(c => [c.placementId, c.form.label]), [['helper', 'Bear'], ['helper', 'Bear hybrid']]);
  const undo = f.open('helper', a, { ...options, spendHeroicResource: () => ({ canceled: true }) });
  await f.click('[data-choice-option="true"]');
  await undo;
  assert.equal(calls.length, 3);
  assert.equal(calls[2].form, null);
});

test('form art never replaces a linked character, prefers a unique personal match and clears the marker', t => {
  const f = fixture(t), actor = { id: 'h', name: 'Juno', tokenId: 'hero', imageUrl: 'hero.png', traits: { speed: 7 } };
  const form = { kit: 'Vuken', type: 'animal', animal: 'Wolf', label: 'Wolf' };
  const generic = { name: 'Wolf', imageUrl: 'wolf.png' };
  const art = [{ name: 'Werewolf', imageUrl: 'were.png' }, generic, { name: 'Juno - Wolf', imageUrl: 'personal.png' }];
  assert.equal(matchingFormArt(art.slice(0, 1), actor, form), '');
  assert.equal(matchingFormArt([generic, generic], actor, form), '');
  assert.equal(matchingFormArt(art, actor, { ...form, type: 'hybrid' }), '');
  const node = f.window.document.createElement('div');
  paintFormMarker(node, form);
  paintFormMarker(node, form);
  assert.equal(node.textContent, 'Wolf');
  const tokenForm = { ...form, imageUrl: matchingFormArt(art, actor, form) };
  const loaded = normalizePlacementEntry({ ...actor, tokenForm });
  assert.equal(loaded.imageUrl, 'hero.png');
  assert.equal(loaded.tokenId, 'hero');
  assert.equal(normalizePlacementForRender(loaded).imageUrl, 'personal.png');
  paintFormMarker(node, loaded.tokenForm);
  assert.equal(node.children.length, 0);
  delete loaded.tokenForm;
  assert.equal(normalizePlacementForRender(loaded).imageUrl, 'hero.png');
});

for(const id of ['null-ability-10','null-sub-2-2-2b']) test('Null Field temporary increase from '+id+' lasts only to next turn and survives loading', async t=>{
  const f=fixture(t), changes=[], auraCalls=[];
  const grow = p => { changes.push(p);return {applied:true,radius:4}; };
  await f.open('helper',catalog[id],{resizeAura:grow, selectAreaTarget:()=>({targets:[f.actors.foe]}), setAura:p=>{auraCalls.push(p);return {enabled:true};}});
  assert.equal(changes.length,1);
  assert.equal(changes[0].until,'turnStart');
  assert.equal(changes[0].aura,'Null Field');
  const initial={id:'field',enabled:true,radius:2,automation:{abilityName:'Null Field'}};
  const full=resizeAuraRecord(initial,{change:{key:'encounter bonus',by:1,until:'combatEnd'}});
  const changed=resizeAuraRecord(full,{change:changes[0]});
  assert.equal(resizeAuraRecord(changed,{change:changes[0]}).radius,4);
  const [loaded]=normalizePlacementEntry({id:'h',automationAuras:[changed]}).automationAuras;
  assert.equal(loaded.radius,4);
  assert.equal(resizeAuraRecord(loaded,{expire:'turnStart'}).radius,3);
  assert.equal(resizeAuraRecord(loaded,{expire:'combatEnd'}).radius,2);
  assert.equal(auraCalls.at(-1).automation.followsAura,'Null Field');
  if (id==='null-sub-2-2-2b') assert.equal(auraCalls[0].automation.affects,'selfOrAlly');
});

test('initial scene load retains the summon owner, command profile, retry flags and bounded strike history', () => {
  const loaded = normalizePlacementEntry({
    id: 'd', summonedBy: 'owner', summonProfile: 'dragon', summonedTurn: 't', summit: 'unrelated',
    summonLasts: 'encounter', summonGoneAtZero: true, scopedFlags: ['pending-strike-charge'],
    recentStrikes: Array.from({ length: 20 }, (_, id) => ({ id })),
  });
  assert.equal(loaded.summonedBy, 'owner');
  assert.equal(loaded.summonProfile, 'dragon');
  assert.equal(loaded.summonLasts, 'encounter');
  assert.equal(loaded.summonedTurn, 't');
  assert.equal(loaded.summonGoneAtZero, true);
  assert.deepEqual(loaded.scopedFlags, ['pending-strike-charge']);
  assert.equal(loaded.recentStrikes.length, 12);
  assert.equal(loaded.recentStrikes.at(-1).id, 19);
});

for (const [tier, modifier] of [['tier1', 'bane'], ['tier2', 'edge'], ['tier3', 'doubleEdge']]) {
  test('Assist ' + tier + ' travels to the next matching test, can be turned off, and is consumed only once', async t => {
    const f = fixture(t);
    const a = action('Make or Assist a Test');
    const use = f.open('helper', a);
    await f.setup('Presence', 'Flirt', 'Agility');
    assert.match(f.window.document.body.textContent, /Flirt\s*\+3/);
    await f.roll(tier);
    await use;
    const conditions = f.actors.friend.conditions;
    assert.equal(conditions.length, 1);
    assert.equal(conditions[0].rider.modifier, modifier);
    assert.equal(conditions[0].rider.appliesTo.attribute, 'Agility');
    assert.equal(f.events.filter(e => e.eventType === 'actionUsed').length, 1);
    assert.equal(f.events.find(e => e.eventType === 'abilityTest').payload.attribute, 'Presence');
    const suggestions = f.options('friend').getPowerRollSuggestions;
    const context = { actorId: 'friend', targetIds: ['friend'], attribute: 'Agility', rollEvent: 'abilityTest' };
    assert.ok(!suggestions({ ...context, rollEvent: 'powerRoll' }).some(s => s.conditionRef));
    assert.ok(!suggestions({ ...context, attribute: 'Might' }).some(s => s.conditionRef));
    assert.equal(suggestions({ ...context, skill: 'Flirt' }).find(s => s.conditionRef).active, false);
    assert.equal(suggestions(context).find(s => s.conditionRef).active, true);
    const skip = f.open('friend', a);
    await f.setup('Agility', 'Hide');
    const chip = '[data-power-roll-suggestion-toggle^="hidden-effect-friend"]';
    assert.equal((await f.wait(chip)).getAttribute('aria-pressed'), 'true');
    await f.click(chip);
    assert.equal(f.find(chip).getAttribute('aria-pressed'), 'false');
    await f.roll();
    await skip;
    assert.equal(conditions.length, 1);
    const asked = f.window.AbilityAutomationRunner.rollRequestedTest({
      target: f.actors.friend, profile: { name: 'Friend', stats: { agility: 1 } }, attribute: 'Agility', context: f.options('friend'),
    });
    await f.wait(chip);
    await f.roll();
    const result = await asked;
    assert.equal(result.edge, modifier === 'doubleEdge' ? 2 : modifier === 'edge' ? 1 : 0);
    assert.equal(result.bane, modifier === 'bane' ? 1 : 0);
    assert.equal(conditions.length, 0);
  });
}

test('Encore offers only recorded eligible strikes, uses Presence and converts all damage without modifying the source', async t => {
  const f = fixture(t);
  const strike = { schema: 'ability-automation/v3', keywords: ['Melee','Strike'], cards: [
    { type: 'target', mode: 'token', predicate: 'enemy', name: 'enemy', count: 1 },
    { type: 'powerRoll', target: 'enemy', flatBonus: 9, attribute: 'Might', tiers: Object.fromEntries(['tier1','tier2','tier3'].map(k =>
      [k, { effects: [{ kind: 'damage', amount: 4, damageType: 'fire', damageTypeOptions: ['fire','cold'] }, { kind: 'damage', amount: 2, damageType: 'poison' }] }])) },
  ] };
  const original = JSON.stringify(strike);
  const actor = 'Other';
  const log = [{ name: 'Slam', cost: 5, actor, automation: strike },
    { name: 'Too costly', cost: 6, actor, automation: strike }, { name: 'Area only', cost: 0, actor, automation: { ...strike, keywords: ['Area'] } }];
  const recorded = [];
  const use = f.open('helper', catalog['troubadour-encore'], {
    actionType: 'mains', getRecordedStrikes: () => log, recordAbilityUse: p => recorded.push(p),
    chooseDamageType: () => assert.fail('no original damage choice'), selectTarget: () => f.actors.foe,
  });
  await f.wait('[data-choice-option="strike-0"]');
  assert.doesNotMatch(f.window.document.body.textContent, /Too costly|Area only/);
  await f.click('[data-choice-option="strike-0"]');
  await f.wait('[data-power-roll-roll]');
  assert.match(f.window.document.body.textContent, /2d10\s*\+\s*3/);
  await f.roll('tier1');
  await use;
  assert.deepEqual(f.hits.map(p => [p.sourceId,p.amount,p.damageType]), [['helper',4,'sonic'],['helper',2,'sonic']]);
  assert.equal(JSON.stringify(strike), original);
  assert.equal(f.spends.length, 1);
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].catalogId, undefined);
});

test('Encore keeps both delayed events, restores their own effects on a later turn and pays only once', async t => {
  const f = fixture(t);
  const cards = [
    { type: 'target', mode: 'token', predicate: 'enemy', name: 'enemy', count: 1 },
    { type: 'powerRoll', target: 'enemy', attribute: 'Might', tiers: Object.fromEntries(['tier1','tier2','tier3'].map(k =>
      [k, { effects: [{ kind: 'damage', amount: 5 }] }])) },
    ...['move', 'forcedMovement'].map((event, index) => ({
      type: 'trigger', target:'enemy', match:{event,filter:{whose:'target'}}, effectTarget:'eventActor',
      effects:[{kind:'damage',amount:index + 1,damageType:'cold'}],
    })),
  ];
  const recorded = [], followIds = [];
  const options = {
    actionType:'mains', selectTarget: () => f.actors.foe, recordAbilityUse: event => recorded.push(event),
    getRecordedStrikes: ({follow}) => {
      followIds.push(follow);
      return [{name:'Delayed', catalogId:'delayed-strike', actor:'Friend', cost:3, automation:{
        schema:'ability-automation/v3', keywords:['Strike'], cards:follow ? cards.slice(2) : cards,
      }}];
    },
  };
  const a = { ...catalog['troubadour-encore'], id:'encore', _stableActionId:'encore', _fromCatalog:true, catalogId:'troubadour-encore' };
  const use = f.open('helper', a, options);
  await f.click('[data-choice-option="strike-0"]');
  await f.roll('tier2'); await use;
  assert.deepEqual(f.watches.map(w => [w.triggerIndex, w.copyCatalogId, w.abilityId]), [[0,'delayed-strike','encore'],[1,'delayed-strike','encore']]);
  assert.equal(recorded[0].copyCatalogId, 'delayed-strike');
  await f.open('helper', a, {...options, triggerPayload:{copyCatalogId:'delayed-strike',triggerIndex:1,eventType:'forcedMovement',payload:{actorId:'foe'}}});
  assert.deepEqual(followIds, ['', 'delayed-strike']);
  assert.equal(f.spends.length,1);
  assert.deepEqual(f.hits.map(h => [h.amount,h.damageType]), [[5,'sonic'],[2,'sonic']]);
  assert.equal(f.watches.length,2);
  assert.equal(recorded[1].excludeFromReplay, true);
});

test('a missed strike, a cancelled selection or a round change cannot charge Encore', async t => {
  const f = fixture(t);
  const action = catalog['troubadour-encore'];
  await f.open('helper', action, { getRecordedStrikes: () => [] });
  const entry = { name: 'Known', actor: 'Friend', cost: 0, automation: { keywords: ['Strike'], cards: [{ type: 'effect', target: 'self', effects: [{ kind: 'damage', amount: 5 }] }] } };
  let round = 1;
  for (const id of ['cancel', 'strike-0']) {
    const use = f.open('helper', action, { combatClock: () => ({ round, active: true, encounterId: 'test' }), getRecordedStrikes: () => [entry] });
    const button = await f.wait('[data-choice-option="' + id + '"]');
    round++;
    button.click();
    await use;
  }
  assert.deepEqual([f.events.length, f.hits.length, f.spends.length], [0,0,0]);
});

test('closing test setup does not emit a roll or use a maneuver', async t => {
  const f = fixture(t);
  const use = f.open('helper', action('Make or Assist a Test'));
  await f.click('[data-choice-option="make"]');
  await f.wait('[data-test-setup]');
  await f.click('[data-close-power-roll]');
  await use;
  assert.deepEqual(f.events, []);
});

test('choosing a recipient then cancelling Assist costs nothing', async t => {
  const f = fixture(t);
  const use = f.open('helper', action('Make or Assist a Test'));
  await f.click('[data-choice-option="assist"]');
  await f.wait('[data-test-setup]');
  await f.click('[data-close-power-roll]');
  await use;
  assert.deepEqual(f.events.filter(e => e.eventType === 'actionUsed'), []);
  assert.deepEqual(f.actors.friend.conditions, []);
});

test('summon definitions supply missing tokens, retain library art, expire with the summoner and render commands only on the summon', t => {
  const f = fixture(t);
  const profile = summonProfile(data, 'Divine Dragon');
  const template = summonTemplate(null, profile);
  assert.equal(template.size, '4x4');
  assert.equal(template.hp, 100);
  const dragon = { id: 'dr', name: template.name, summonedBy: 'helper', summonGoesWithSummoner: true, ...summonProfileFields(profile, 'now') };
  assert.equal(extractLocalSpeedValue(dragon), 6);
  assert.equal(dragon.traits.stability, 4);
  assert.deepEqual(defenseEntriesFromMonster(dragon.automationTraits, 'immunity').map(d => [d.type, d.value]), [['fire', 'all']]);
  assert.deepEqual(summonsDueAt([dragon], 'dying', 'helper').remove, ['dr']);
  const statue = summonProfile(data, 'Statue of Power');
  const art = summonTemplate({ id: 'mine', imageUrl: 'mine.webp', hp: 10 }, statue);
  assert.equal(art.hp, 20);
  assert.equal(art.imageUrl, 'mine.webp');
  assert.equal(summonProfileFields(statue).automationTraits.role, 'object');
  assert.deepEqual(summonCommands(statue), []);
  const clicks = [];
  showSummonCommands(f.window.document, dragon, f.actors.helper, summonCommands(profile), (...args) => clicks.push(args));
  assert.equal(f.window.document.querySelectorAll('[data-summon-command]').length, 4);
  f.find('[data-summon-command="divine-dragon-claw"]').click();
  assert.deepEqual(clicks, [['dr', 'divine-dragon-claw']]);
  showSummonCommands(f.window.document, f.actors.foe, null, [], () => {});
  assert.equal(f.find('[data-summon-command]'), null);
});

for (const [id, cost, damages] of [['breath','main',[5,9,12]], ['claw','maneuver',[6,8,11]], ['free-strike','free',[6,8,11]], ['move','maneuver',[0]]]) {
  for (const [tier, damage] of damages.entries()) test('Divine Dragon ' + id + ' tier ' + (tier + 1) + ' measures from the dragon, uses Intuition and charges the right actor', async t => {
    const f = fixture(t);
    const command = summonCommands(summonProfile(data, 'divine-dragon')).find(a => a.id === 'divine-dragon-' + id);
    const dragon = f.actors.dragon = { id: 'dragon', name: 'Dragon', summonedBy: 'helper', conditions: [], column: 4, row: 5 };
    const observed = [];
    const options = {
      sourcePlacement: dragon, actionPayer: f.actors.helper, getAttributeBonus: attribute => attribute === 'Intuition' ? 3 : 0,
      selectTarget: p => { observed.push(p); return f.actors.foe; },
      selectAreaTarget: p => { observed.push(p); return { targets: [f.actors.foe, f.actors.friend], template: { column: 5, row: 5 } }; },
      getSpeed: target => target === 'dragon' ? 6 : 1,
      forceMove: p => { observed.push(p); return { movedDistance: 4 }; },
    };
    const run = f.open('helper', command, options);
    if (damage) await f.roll('tier' + (tier + 1));
    await run;
    assert.equal(observed[0].sourcePlacement.id, 'dragon');
    if (id === 'move') assert.equal(observed[0].distance, 6);
    if (id === 'breath') assert.deepEqual([observed[0].size, observed[0].distance.within, observed[0].predicate], [3,1,'enemy']);
    assert.deepEqual(f.hits.map(h => h.amount), id === 'breath' ? [damage, damage] : damage ? [damage] : []);
    assert.deepEqual(f.events.filter(e => e.eventType === 'actionUsed').map(e => [e.payload.actorId,e.payload.actionKind]), [['helper',cost]]);
    if (id === 'move') {
      f.actors.helper.maneuverUsedThisTurn = true;
      const retry = f.open('helper', command, options);
      await f.click('[data-if-prompt-answer="no"]');
      await retry;
      assert.equal(observed.length, 1);
      f.actors.helper.maneuverUsedThisTurn = false;
      await f.open('helper', command, { ...options, forceMove: () => ({ skipped: true }) });
      assert.equal(f.events.filter(e => e.eventType === 'actionUsed').length, 1);
    }
  });
}

for (const [monster, name] of [['devil-jurist','Devilish Charm'], ['devil-magistrate','Devilish Charm'],
  ['devil-adjudicator','Devilish Charm'], ['antiphon_dead_mouth','Turnabout Echo']]) {
  for (const [tier, mode] of [['tier1', 'redirect'], ['tier2', 'half'], ['tier3', 'bane']]) {
    test(monster + ' requests Presence from the actual attacker, ' + mode + ' corrects only the original hit', async t => {
      const f = fixture(t);
      const a = { name, ...JSON.parse(read('monster-library.json'))[monster].triggered_action[name] };
      const token = Object.assign(f.actors.foe, { hp: { current: '25', max: '25' } });
      const strike = { id: 'first', sourceId: 'helper' };
      Object.assign(token, placementStaminaChange(token, { mode: 'damage', amount: 9, strike }).patch);
      const answers = [], asks = [];
      await f.open('foe', a, {
        actionType: 'triggered_action', triggerPayload: { sourceId: 'helper', targetId: 'foe', strikeId: strike.id, actionName: 'Slash' },
        getDistanceBetween: () => 3,
        requestTest: p => { asks.push(p); return { results: [{ tier, targetIds: ['helper'] }] }; },
        answerStrike: p => { answers.push(p); const out = answerStrike(token, p); Object.assign(token, out.patch); return out; },
      });
      assert.equal(asks.length, 1);
      assert.equal(asks[0].targets[0].id, 'helper');
      assert.equal(asks[0].attribute, 'Presence');
      assert.equal(answers[0].mode, mode);
      assert.equal(answers[0].placementId, 'foe');
      assert.equal(token.hp.current, mode === 'half' ? '21' : '25');
      assert.match(f.chat.at(-1).message, /9 damage/);
    });
  }
}

test('Drowning Dissertation uses one chosen area, links the center effects and remembers it on a delayed reply', async t => {
  const f = fixture(t), zones = [], moves = [];
  const name = 'Drowning Dissertation', a = { name, ...repairs['dean-embrose_1786496449611'].action[name] };
  let question;
  const context = {
    ...f.options('foe'),
    selectAreaTarget: () => ({
      targets: [f.actors.helper],
      template: { column: 6, row: 4, width: 5, height: 5, levelId: 'upper', imageUrl: 'do-not-copy' },
    }),
    requestTest: p => { question = p; return { results: [{ tier: 'tier1', targetIds: ['helper'] }] }; },
    registerPersistentZone: p => { zones.push(p); return { registered: true, zoneId: String(zones.length) }; },
    forceMove: p => { moves.push(p); return { movedDistance: 2 }; },
  };
  await f.open('foe', a, context);
  assert.equal(zones.length, 2);
  assert.equal(zones[0].area.predicate, 'enemy');
  assert.equal(zones[1].area.predicate, 'creature');
  assert.equal(zones[1].excludeCaster, true);
  assert.equal(zones[1].applyOnCreate, true);
  assert.ok(zones[1].excludeMonsterIds.includes('inkling-swarm'));
  const center = zones[1].area.template;
  assert.deepEqual([center.column,center.row,center.width,center.height,center.levelId], [8,6,1,1,'upper']);
  assert.equal(zones[1].effects.filter(e => e.duration === 'saveEnds').length, 1);
  assert.equal(zones[1].effects[1].name, 'restrained');
  assert.equal(zones[1].effects[0].link, zones[1].effects[1].link);
  assert.equal(question.attribute, 'Presence');
  assert.equal(question.continuation.areas.drowningArea.template.imageUrl, undefined);
  for (const tier of ['tier2','tier3']) {
    await f.window.AbilityAutomationRunner.applyRequestedTestContinuation({
      id: 'test', continuation: JSON.parse(JSON.stringify(question.continuation)), targetIds: ['helper'], result: { tier },
    }, context);
  }
  assert.deepEqual(moves.map(x => x.distance), [10,7,5]);
  assert.ok(moves.every(x => x.targetId === 'helper' && x.origin.column === 8 && x.origin.row === 6 && x.towardOrigin && !x.ignoreStability));
  const token = { column: 6, row: 6 };
  assert.equal(closesGap(center, token, center), true);
  assert.equal(closesGap(center, token, { column: 9, row: 6 }), false);
  assert.equal(closesGap(center, token, { column: 6, row: 5 }), false);
  assert.equal(closesGap(center, { ...token, width: 2 }, { column: 7, row: 6 }), true);
  const abort = { ...context, requestTest: () => ({ canceled: true }) };
  await f.open('foe', a, abort);
  assert.equal(zones.length, 2, 'canceling the test leaves no zone behind');
  assert.equal(moves.length, 3, 'canceling sends no slides');
});

test('a bane on a pending strike is shown on that roll, the accepted hit carries the original id', async t => {
  const f = fixture(t);
  const a = { ...catalog['troubadour-expert-fencer'], id: 'fence' };
  const use = f.open('helper', a, {
    actionType: 'mains', selectTarget: () => f.actors.foe, getDistanceBetween: () => 3,
    fireTriggerEvent: e => {
      f.events.push(e);
      if (e.eventType === 'targeted') {
        const { sourceId, strikeId } = e.payload;
        Object.assign(f.actors.foe, answerStrike(f.actors.foe, { id: strikeId, sourceId, mode: 'bane', label: 'Devilish Charm' }).patch);
      }
    },
  });
  await f.wait('[data-power-roll-suggestion-toggle^="strike-bane-"]');
  await f.roll('tier1');
  await use;
  assert.equal(f.hits[0].strikeId, f.events.find(e => e.eventType === 'targeted').payload.strikeId);
  assert.equal(f.hits[0].baneConsidered, true);
});

test('only unsupported creatures roll, one per opening, a shift precedes the break and only tier three prevents reductions', async t => {
  const f = fixture(t);
  const plate = { id: 'deck', height: 4, points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 0, y: 2 }] };
  const position = { column: 0, row: 0, width: 1, height: 1, _supportSurfaceId: 'deck' };
  const creatures = [
    Object.assign(f.actors.friend, position), Object.assign(f.actors.foe, position, { column: 1 }),
    { ...position, width: 2, height: 2, id: 'big' }, { ...position, movementMode: 'fly', id: 'flying' },
    { ...position, _supportSurfaceId: 'other', id: 'below' },
  ];
  const fallers = floorFallers({ roofs: [plate] }, ['deck@0,0','deck@1,0'], creatures);
  assert.deepEqual(fallers.map(f => f.placement.id), ['friend', 'foe']);
  const events = [];
  const spell = catalog['elementalist-ability-14'];
  const run = f.open('helper', spell, {
    getAttributeBonus: name => name === 'Reason' ? 3 : 0,
    breakTerrain: async p => {
      events.push([p.count, p.what, p.within]);
      const result = await p.beforeFall(fallers);
      events.push(['break', ...result.unreduced]);
      return { broke: true };
    },
    forceMove: p => { events.push([p.targetId, p.distance, p.walkKind, p.avoidCells.length]); return { movedDistance: 1 }; },
  });
  await f.roll('tier1');
  await f.roll('tier3');
  await run;
  assert.deepEqual(events, [[2, 'floor', 10], ['friend', 1, 'shift', 2], ['break', 'foe']]);
  assert.equal(f.events.filter(e => e.eventType === 'actionUsed').length, 1);
  const repeat = f.open('helper', { ...spell, _maintainRerun: true }, {
    breakTerrain: async p => {
      events.push([p.count, ...(await p.beforeFall(fallers.slice(0, 1))).unreduced]);
      return { broke: true };
    },
  });
  await f.roll('tier2');
  await repeat;
  assert.deepEqual(events.at(-1), [1]);
});

test('no breakable floor or cancelled picker spends no action or resource', async t => {
  const f = fixture(t);
  let returned = 0;
  for (const answer of [{ none: true }, { cancelled: true }]) {
    await f.open('helper', catalog['elementalist-ability-14'], {
      breakTerrain: () => answer, spendResource: () => ({ spent: 5, resource: 'heroic' }),
      refundAbility: p => { returned += p.resourceSpend.spent; },
    });
  }
  assert.equal(returned, 10);
  assert.deepEqual(f.events.filter(e => e.eventType === 'actionUsed'), []);
});

function charging(f, extra = {}) {
  const flags = new Set(), moves = [], picks = [];
  const key = payload => JSON.stringify(payload);
  const run = () => f.open('helper', action('Charge'), {
    actionType: 'mains', getSpeed: () => 7,
    forceMove: p => {
      moves.push(p);
      f.actors.helper = { ...f.actors.helper, column: 6 };
      return { movedDistance: 4 };
    },
    selectTarget: p => { picks.push(p); return f.actors.foe; },
    checkScopedFlag: p => ({ set: flags.has(key(p)) }),
    setScopedFlag: p => flags.add(key(p)),
    clearScopedFlag: p => flags.delete(key(p)),
    ...extra,
  });
  const mains = () => f.events.filter(e => e.eventType === 'actionUsed' && e.payload.actionKind === 'main');
  return { flags, moves, picks, run, mains };
}

test('Charge only counts on movement, and retrying the melee free strike does not charge or move again', async t => {
  const f = fixture(t);
  const stopped = charging(f, { forceMove: () => ({ skipped: true }) });
  await stopped.run();
  assert.equal(stopped.flags.size, 0);
  assert.equal(stopped.mains().length, 0);
  const charge = charging(f);
  const first = charge.run();
  await f.click('[data-close-power-roll]');
  await first;
  assert.equal(charge.flags.size, 1);
  assert.equal(charge.mains().length, 1);
  const [{ straightLine, avoidDifficultTerrain, distance, ignoreStability, walkKind }] = charge.moves;
  assert.deepEqual([straightLine, avoidDifficultTerrain, distance, ignoreStability, walkKind], [true, true, 7, true, 'walk']);
  f.actors.helper.mainActionUsedThisTurn = true;
  const retry = charge.run();
  await f.click('[data-choice-option="retry"]');
  await f.roll('tier1');
  await retry;
  assert.equal(charge.flags.size, 0);
  assert.equal(charge.moves.length, 1);
  assert.equal(charge.picks.at(-1).sourcePlacement.column, 6);
  assert.equal(charge.mains().length, 1);
  assert.equal(f.events.filter(e => e.eventType === 'actionResolved').length, 1);
  assert.equal(f.hits.length, 1);
  assert.equal(f.hits[0].amount, 3);
});

test('a paid Charge alternative refunds a cancelled shot, then pays once when accepted', async t => {
  const f = fixture(t);
  let paid = 0;
  const alt = { id: 'expert', cost: 3, ...catalog['troubadour-expert-fencer'] };
  const charge = charging(f, {
    getFollowUpAbilities: keyword => keyword === 'Charge' ? { alternatives: [alt] } : {},
    getDistanceBetween: () => 3,
    spendResource: a => { const spent = Number(a.cost) || 0; paid += spent; return { spent, resource: 'heroic' }; },
    refundAbility: ({ resourceSpend }) => { paid -= resourceSpend.spent; },
  });
  const initial = charge.run();
  await f.click('[data-choice-option="strike-1"]');
  await f.click('[data-power-roll-roll]');
  await f.click('[data-close-power-roll]');
  await initial;
  assert.equal(paid, 0);
  assert.equal(charge.flags.size, 1);
  const retry = charge.run();
  await f.click('[data-choice-option="retry"]');
  await f.click('[data-choice-option="strike-1"]');
  await f.roll('tier1');
  await retry;
  assert.equal(charge.moves.length, 1);
  assert.equal(charge.mains().length, 1);
  assert.equal(paid, 3);
  assert.equal(f.hits[0].amount, 16);
  assert.equal(charge.flags.size, 0);
});

test('a monster charges using its stat block free strike, even after canceling its target', async t => {
  const f = fixture(t);
  const attacks = [];
  const charge = charging(f, { getFollowUpAbilities: () => ({ flatStrike: true }),
    runFreeStrike: p => { attacks.push(p); return { skipped: attacks.length === 1 }; } });
  await charge.run();
  assert.equal(charge.flags.size, 1);
  const retry = charge.run();
  await f.click('[data-choice-option="retry"]');
  await retry;
  assert.equal(charge.flags.size, 0);
  assert.deepEqual([...attacks[1].byCandidateIds], ['helper']);
  assert.equal(charge.moves.length, 1);
  assert.equal(charge.mains().length, 1);
});

for (const id of ['shadow-into-the-shadows', 'shadow-sticky-bomb']) {
  test(id + ' leaves no action or watch on cancel and arms once on actual setup', async t => {
    const f = fixture(t);
    const a = { ...catalog[id], id, actionLabel: 'Main Action' };
    await f.open('helper', a, { actionType: 'mains', selectTarget: () => ({ canceled: true }) });
    assert.equal(f.events.length, 0);
    assert.equal(f.watches.length, 0);
    const setup = f.open('helper', a, { actionType: 'mains' });
    await f.click('[data-if-prompt-answer="no"]');
    await setup;
    assert.equal(f.events.filter(e => e.eventType === 'actionUsed').length, 1);
    assert.equal(f.watches.length, 1);
    if (id === 'shadow-sticky-bomb') assert.deepEqual([...f.watches[0].targetIds], ['friend']);
  });
}
