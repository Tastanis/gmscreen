import { test } from 'node:test';
import assert from 'node:assert/strict';
import { portalGroups, portalRecords, portalMovement, portalExitCells, collisionReminder, sameSpot } from '../linked-areas.js';
import { settleCollisionEffects } from '../../services/collision-effects.js';
import { expiredTethers, shiftStopWarning, vacatedCells } from '../linked-areas.js';
import { normalizePlacementEntry } from '../../state/normalize/placements.js';

const cell = (column, row=2, levelId='level-0') => ({column,row,levelId,width:1,height:1});

test('vacated cells depend on the accepted landing and exclude all squares still occupied', () => {
  assert.deepEqual(vacatedCells(cell(5),cell(5)),[]);
  assert.deepEqual(vacatedCells(cell(5),cell(3)),[{column:5,row:2},{column:4,row:2}]);
  assert.deepEqual(vacatedCells({...cell(5),width:2,height:2},cell(6)),[{column:5,row:2},{column:5,row:3}]);
  assert.deepEqual(vacatedCells(cell(5),cell(6,2,'elsewhere')),[]);
});

test('changing a willing target releases only that actor’s matching tether and movement honors the ten-square boundary', () => {
  const a={...cell(4),id:'caster'};
  const b={...cell(14),id:'old',conditions:[]};
  const c={...cell(11),id:'new',conditions:[]};
  const condition={sourceId:'caster',rider:{tether:{key:'senses',range:10,exclusive:true}}};
  b.conditions.push(condition,{...condition,sourceId:'another'});
  c.conditions.push(condition);
  const all=[a,b,c];
  assert.deepEqual(expiredTethers(all,{replacement:{targetId:'new',sourceId:'caster',key:'senses'}}),[{bearer:b,condition}]);
  assert.deepEqual(expiredTethers(all,{replacement:{targetId:'new',sourceId:'caster',key:'unrelated'}}),[]);
  assert.deepEqual(expiredTethers(all,{moved:a}),[]);
  assert.deepEqual(expiredTethers(all,{moved:{...a,column:3}}),[{bearer:b,condition}]);
  assert.deepEqual(expiredTethers(all,{moved:{...b,column:15}}),[{bearer:b,condition}]);
});

test('Lockdown permits the first adjacent square, warns on crossing it, starting there or curving through it', () => {
  const stop=[{placement:{...cell(5),width:2,height:2},label:'Lockdown'}];
  const check=(from,to,path=[])=>shiftStopWarning(from,path,to,stop);
  assert.equal(check(cell(1),cell(4)), '');
  assert.equal(check(cell(1,0),cell(9,0)), '');
  assert.match(check(cell(1,1),cell(9,1)),/Lockdown/);
  assert.match(check(cell(7),cell(9)),/Lockdown/);
  assert.match(check(cell(1,0),cell(9,0),[cell(5,1)]),/Lockdown/);
  assert.equal(shiftStopWarning(cell(1),[],cell(9),[]),'');
});
const spec = {casterId:'caster',ownerName:'Caster',abilityName:'Gates',sceneId:'arena',within:10,
  extendAtTurnStart:true,link:'A',squares:[cell(7),cell(4)]};
const zones = portalRecords(spec);
const team = id => id === 'foe' ? 'enemy' : id === 'stone' ? null : 'ally';
const move = opts => portalMovement({zones,team,moverId:'hero',from:cell(0),to:cell(9),kind:'walk',...opts});

test('portals are one linked cast and survive a reload with the caster', () => {
  const stored = normalizePlacementEntry({id:'caster',team:'ally',persistentZones:zones});
  assert.deepEqual(stored.persistentZones,zones);
  assert.equal(stored.persistentZones[0].expires.whenDying,true);
  assert.equal(stored.persistentZones[0].tickAt,'never');
  assert.deepEqual(portalRecords({...spec,squares:[cell(2),cell(2)]}),[]);
  assert.deepEqual(portalRecords({...spec,squares:[cell(2)]}),[]);
  assert.equal(sameSpot(cell(0),cell(0,2,'upper')),false);
});

test('a third exit is offered only to its own group, from the first portal crossed', () => {
  const extra = portalRecords({...spec,start:2,turn:'T',squares:[cell(9,7)]});
  const other = portalRecords({...spec,link:'B',squares:[cell(5),cell(7,3)]});
  const all = [...zones,...other,...extra];
  assert.equal(portalGroups(all).length,2);
  const { contact } = move({zones:all,moverId:'foe',kind:'forced'});
  assert.equal(contact.entry.id,'A_2');
  assert.deepEqual(contact.exits.map(z => z.id),['A_1','A_3']);
  assert.equal(contact.forced,true);
  assert.equal(contact.exits[1].portal.turn,'T');
  assert.equal(move({zones:zones.slice(0,1)}).contact,undefined);
});

test('ally and caster can use a portal, an enemy must be forced, objects never use one', () => {
  assert.equal(move({}).contact.forced,false);
  assert.equal(move({moverId:'caster'}).contact.entry.id,'A_2');
  for (const kind of ['shift','teleport','walk']) assert.equal(move({moverId:'foe',kind,to:cell(4)}).contact,undefined);
  assert.equal(move({moverId:'stone',kind:'forced'}).contact,undefined);
  assert.equal(move({moverId:'foe',kind:'forced',to:cell(3)}).contact,undefined);
});

test('confirmed path, footprints and landing decide entry, with no phantom path or re-entry loop', () => {
  assert.equal(move({path:[cell(0,4),cell(9,4)]}).contact,undefined);
  assert.equal(move({to:cell(3),from:cell(4)}).contact,undefined);
  assert.equal(move({from:cell(4),path:[cell(2)],to:cell(4)}).contact.entry.id,'A_2');
  assert.equal(move({kind:'teleport'}).contact,undefined);
  assert.equal(move({kind:'teleport',to:cell(7)}).contact.entry.id,'A_1');
  assert.equal(move({kind:'teleport',to:cell(7),exiting:true}).contact,undefined);
  assert.equal(move({to:cell(7,2,'upper')}).contact,undefined);
  assert.equal(move({from:{...cell(0,1),width:2,height:2},to:{...cell(3,1),width:2,height:2}}).contact.entry.id,'A_2');
  assert.equal(move({to:{...cell(7),movementMode:'fly',flightHeight:4},heightAt:()=>2}).contact,undefined);
});

test('range is to each portal and checks bends even if the caster walks back in range', () => {
  const result = move({moverId:'caster',path:[cell(15)],to:cell(12)});
  assert.deepEqual(result.end.map(z => z.id),['A_1','A_2']);
  assert.equal(result.contact,undefined);
  assert.deepEqual(move({moverId:'hero',to:cell(25)}).end,[]);
  assert.deepEqual(move({moverId:'caster',to:cell(14)}).end,[]);
  assert.equal(move({zones:zones.map(z => ({...z,endDue:{}}))}).contact,undefined);
});

test('exit placement excludes the portal itself, overlap, and occupied cells, including size 2', () => {
  const open = portalExitCells(zones[0],cell(0),()=>false);
  assert.equal(open.length,8);
  assert.ok(!open.some(p => sameSpot(p,cell(7))));
  const wide = portalExitCells(zones[0],{width:2,height:2},p=>p.column===5);
  assert.equal(wide.length,8);
  assert.ok(!wide.some(p => p.column===5 || (p.column<=7 && p.row<=2 && p.row>0)));
});

test('post-push warning uses the confirmed spent pools without a second read, replay, or undo',async () => {
  const calls = [];
  const api = async input => {
    calls.push(input?.action || 'get');
    if (!input) return [{targetId:'foe',status:'pending'},{targetId:'hero',status:'completed',amount:6,
      details:{damagePools:{regular:4,temporary:2}}},{kind:'fall',targetId:'foe'}];
    if (input.action==='start') return {granted:true,amount:8};
  };
  const settled = await settleCollisionEffects('push',async () => ({damagePools:{regular:3,temporary:1}}),{api});
  const review = collisionReminder({settled,brokeThrough:true,damage:8,collidedIds:['hero']},id=>id);
  assert.match(review,/wall was broken/);
  assert.match(review,/foe . 3 Stamina and 1 temporary Stamina/);
  assert.match(review,/hero . 4 Stamina and 2 temporary Stamina/);
  assert.doesNotMatch(review,/8 collision/);
  assert.deepEqual(calls,['get','start','finish']);
  assert.equal(collisionReminder({damage:0},id=>id),'');
});
