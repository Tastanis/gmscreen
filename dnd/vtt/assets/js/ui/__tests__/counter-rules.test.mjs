import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { extraActionsAtTurnEnd, extraActionsLeft, withExtraAction } from '../granted-ability.js';
import { counterActions, counterRule, immuneToCounter, resolveCounterStrike, fieldOffers } from '../counter-rules.js';

const base = new URL('../../../../../character_sheet/ability-automation/', import.meta.url);
const data = JSON.parse(readFileSync(new URL('universal-actions.json', base)));
const rule = counterRule(data, 'accursed-rage');
const actor = n => ({counters:{'accursed-rage':n}});

test('only the named counter opts in, and a Stormwight or matching kit guards against gains', () => {
  assert.equal(counterRule(data, 'rage'),null);
  assert.equal(immuneToCounter(rule,{class:'Fury',classTrack:'Stormwight'}),true);
  assert.equal(immuneToCounter(rule,{class:'Fury',classTrack:'Berserker'}),false);
  assert.equal(immuneToCounter(rule,{class:'Tactician'}),false);
  assert.equal(immuneToCounter(rule,{class:'Fury',kit:{name:'Raden'}}),true);
  assert.equal(immuneToCounter(rule,{}),null);
  assert.deepEqual(counterActions(data,actor(9),'turnStart'),[]);
  assert.deepEqual(counterActions(data,actor(10),'turnStart'),[rule]);
  assert.deepEqual(counterActions(data,actor(16),'turnStart'),[rule]);
  assert.deepEqual(counterActions(data,actor(2),'respite'),[rule]);
  assert.deepEqual(counterActions(data,actor(0),'respite'),[]);
});

for (const mode of ['stale','skip','immune','hit']) test('Rage threshold ' + mode, async () => {
  const events=[];
  const ok = await resolveCounterStrike(rule,{
    stillDue:()=>mode!=='stale',spend:()=>events.push('spend'),shift:()=>events.push('shift'),
    strike:()=>{events.push('strike');return {skipped:mode==='skip',againstId:'target',damageResult:{amount:mode==='immune'?0:3}};},
    give:(id,n)=>events.push([id,n]),
  });
  assert.equal(ok,mode!=='stale');
  assert.deepEqual(events,mode==='stale'?[]:['spend','shift','strike',...(mode==='hit'?[['target',1]]:[])]);
});

test('a counter spent in another window cannot trigger a second shift or strike', async () => {
  const ok=await resolveCounterStrike(rule, {
    stillDue:()=>true, spend:async()=>({skipped:true, reason:'changed'}),
    shift:()=>assert.fail('moved after a lost claim'), strike:()=>assert.fail('struck after a lost claim'),
  });
  assert.equal(ok,false);
});

test('Moonfall presents choices only while active, without deciding line of effect or changing any token', () => {
  const wolf={id:'wolf',counters:{moonfall:1}},hero={id:'hero',...actor(1)};
  const table=[wolf,hero,{id:'copy',counters:{moonfall:1}}];
  assert.deepEqual(fieldOffers(data,table,wolf,'turnStart')[0].actions,['move','maneuver']);
  assert.deepEqual(fieldOffers(data,table,hero,'turnStart'),[]);
  assert.deepEqual(fieldOffers(data,table,wolf,'turnEnd'),[]);
  const gains=fieldOffers(data,table,hero,'turnEnd');
  assert.equal(gains.length,1);
  assert.equal(gains[0].amount,2);
  assert.deepEqual(fieldOffers(data,[hero],hero,'turnEnd'),[]);
  assert.equal(hero.counters['accursed-rage'],1);
});

// Run the board's actual banner, counters and action grants together. This
// fixture has no terrain or visibility services. No geometry is needed to ask.
function fieldTable(t) {
  const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
  function section(start, end) {
    const first = board.indexOf(start);
    const last = board.indexOf(end, first + start.length);
    assert.ok(first >= 0 && last > first, start);
    return board.slice(first, last);
  }
  const dom = new JSDOM('<main></main>');
  t.after(() => dom.window.close());
  const document = dom.window.document;
  const wolf = { id:'wolf', counters:{moonfall:1} }, hero = { id:'hero', ...actor(1) };
  const turn = { lockedAt:10 };
  const chat = [];
  const options = {
    document, conditionBannerRegion:document.querySelector('main'), conditionBannerRegistry:new Map(),
    conditionEndedBannersShown:new Map(), MAX_CONDITION_BANNERS:6, nextConditionBannerId:1,
    fieldOffers, counterRule, extraActionsAtTurnEnd, withExtraAction, universalActionsData:()=>data, placementsV2Enabled:false,
    getActiveSceneId:()=>1, combatEncounterId:'fight', combatRound:1, combatActive:true,
    turnLockState:turn, activeCombatantId:'wolf', getGroupMembers:id=>[id],
    getPlacementFromStore:id=>({wolf,hero})[id], tokenLabel:p=>p.id, getPlacementsForActiveScene:()=>[wolf,hero],
    updatePlacementById:(id,apply)=>apply({wolf,hero}[id]), redrawAfterRuleChange:()=>{},
    announceToChat:text=>chat.push(text),
  };
  const api = new Function(...Object.keys(options), [
    section('  function showConditionBanner(', '  if (groupButton)'),
    section('  function offerFieldChoices(', '  function offerCounterActions('),
    section('  function tokenCounterDeclarations(', '  function paintTokenCounters('),
    section('  function grantExtraActionToToken(', '  function takeExtraActionFromToken('),
    'return { offer:offerFieldChoices, reset:resetTokenCounters };',
  ].join('\n'))(...Object.values(options));
  const buttons = () => Array.from(document.querySelectorAll('.vtt-condition-banner__action'));
  return { ...api, wolf, hero, chat, turn, buttons, document };
}

for (const kind of ['move', 'maneuver']) test('Moonfall grants only the chosen action on this turn (' + kind + ')', t => {
  const f = fieldTable(t);
  f.offer('wolf','turnStart');
  assert.match(f.document.body.textContent,/GM decides/);
  const choices = f.buttons();
  assert.deepEqual(choices.map(b=>b.textContent), ['Extra move','Extra maneuver','Skip']);
  choices.find(b=>b.textContent==='Extra '+kind).click();
  choices.find(b=>b.textContent!=='Extra '+kind).click();
  assert.equal(f.chat.length,1);
  assert.equal(extraActionsLeft(f.wolf.counters,kind),1);
  assert.equal(f.buttons().length,0);
  f.reset('turnEnd',{placementId:'wolf'});
  assert.deepEqual(f.wolf.counters,{moonfall:1});
  f.offer('wolf','turnStart');
  f.turn.lockedAt++; // a solo can act more than once in one round
  f.buttons()[0].click();
  assert.equal(f.chat.length,1);
  assert.deepEqual(f.wolf.counters,{moonfall:1});
});

test('Moonfall lets the table skip or accept Rage, and dismisses stale grants after combat', async t => {
  const f = fieldTable(t);
  const end = () => f.offer('hero','turnEnd');
  end();
  assert.deepEqual(f.buttons().map(b=>b.textContent),['Gain 2 Rage','Skip']);
  f.buttons()[1].click();
  assert.equal(f.hero.counters['accursed-rage'],1);
  end();
  f.buttons()[0].click();
  await Promise.resolve();
  assert.equal(f.hero.counters['accursed-rage'],3);
  end();
  f.reset('combatEnd');
  assert.equal(f.wolf.counters,undefined);
  f.buttons()[0].click();
  end();
  assert.equal(f.hero.counters['accursed-rage'],3);
  assert.equal(f.chat.length,1);
  assert.equal(f.buttons().length,0);
});

test('werewolf tier gains match each contributing power roll', () => {
  const library = JSON.parse(readFileSync(new URL('monster-library.json', base)));
  const abilities = Object.values(library['werewolf-level-3-solo']).reduce((all,group)=>Object.assign(all,group),{});
  for (const [name,expected] of Object.entries({'Accursed Bite':[2,4,5],'Ripping Claws':[0,1,3],'Berserker Slash':[0,1,3],'Rampage — Villain Action 3':[2,4,8]})) {
    const roll = abilities[name].automation.cards.find(c=>c.type==='powerRoll');
    const amounts = ['tier1','tier2','tier3'].map(t=>roll.tiers[t].effects.find(e=>e.kind==='counter' && e.name===rule.name)?.amount || 0);
    assert.deepEqual(amounts,expected,name);
  }
});
