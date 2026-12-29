import { test } from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {wallBreakFields, wallStamina} from '../wall-break.mjs';
import {wallCubeModel, passesWall} from '../wall-cubes.js';
import {abilityWalls,nearestWallLandings,occupiedByWall,wallMovementEffects} from '../wall-effects.js';
import {normalizeTemplateEntry} from '../../state/normalize/templates.js';
import {createTemplateGeometry} from '../template-geometry.js';
import {teleportSurfaces} from '../teleport-choice.js';

const card = JSON.parse(readFileSync(new URL('../../../../../character_sheet/builder/ability-catalog.json',import.meta.url))).abilities['null-sub-2-6-1b'];
const config = card.automation.cards[0];
const body = (column,row=3,props={}) => ({column,row,width:1,height:1,id:'foe',levelId:'level-0',team:'enemy',...props});
const wall = normalizeTemplateEntry({id:'wall-A',levelId:'level-0',type:'wall',wallColor:config.wallColor,persistent:true,
  ...wallBreakFields({...config,wallRule:{...config.wallRule,casterId:'caster',team:'ally',abilityName:card.name}}),
  squares:[{column:4,row:3},{column:4,row:4},{column:4,row:3,elevation:1}]});
const template = createTemplateGeometry().normalizeSerializedTemplate(wall);
const plain = {type:'wall',id:'old',squares:[{column:10,row:8}]};
const checks = (data={}) => wallMovementEffects({mover:body(1),from:body(1),to:body(3),kind:'walk',
  walls:[template],after:[template],heightAt:p=>p.flightHeight??0,...data}).flatMap(hit=>hit.effects.map(e=>e.onFail[0].name));

test('wall rule survives both normalizers and ordinary templates retain their own geometry',()=>{
  assert.equal(wallStamina(wall),6);
  assert.equal(template.wallRule.onForcedContact.condition,'restrained');
  assert.equal(template.wallRule.onAdjacent.condition,'slowed');
  assert.deepEqual(abilityWalls([template,plain]),[template]);
  assert.equal(passesWall(plain,body(1)),false);
  assert.equal(wallCubeModel({},[plain,template]).segments.length,16);
  for (const [actor,expected] of [[body(1),16],[body(1,3,{team:'ally'}),4],[body(1,3,{id:'caster'}),4],[body(1,3,{team:'hero',combatTeam:'enemy'}),16]]) {
    const model = wallCubeModel({},[plain,template],{},()=>0,actor);
    assert.equal(model.segments.length,expected);
    assert.equal(model.roofs.length,expected/4);
  }
});

test('allies can teleport through the wall on the ground and enemies can land only on top',()=>{
  const context={isGM:false,state:{boardState:{activeSceneId:'s',templates:{s:[wall]},sceneState:{s:{}}}}};
  for(const [team,z] of [['ally',0],['enemy',2]]) {
    const surfaces=teleportSurfaces({from:body(1,3,{team}),to:{column:4,row:3},ground:()=>0,context});
    assert.deepEqual(surfaces.map(s=>s.height),[z]);
  }
});

test('entry checks the walked path including turns; teleports only check the landing',()=>{
  assert.deepEqual(checks(),['slowed']);
  assert.deepEqual(checks({to:body(2)}),[]);
  assert.deepEqual(checks({to:body(1,5),path:[body(3,3),body(3,5)]}),['slowed']);
  assert.deepEqual(checks({to:body(1,5),path:[body(3,3)],kind:'teleport'}),[]);
  assert.deepEqual(checks({from:body(3),to:body(3)}),[]);
  assert.deepEqual(checks({from:body(3),to:body(3,4)}),['slowed']);
  assert.deepEqual(checks({from:body(1,3,{width:2}),to:body(2,3,{width:2})}),['slowed']);
  assert.deepEqual(checks({to:body(3),kind:'teleport'}),['slowed']);
  assert.deepEqual(checks({mover:body(1,3,{team:'ally'})}),[]);
  assert.deepEqual(checks({mover:body(1,3,{id:'caster'})}),[]);
  assert.deepEqual(checks({from:body(1,3,{levelId:'above'}),to:body(3,3,{levelId:'above'})}),[]);
  assert.deepEqual(checks({from:body(1,3,{flightHeight:6}),to:body(3,3,{flightHeight:6})}),[]);
});

test('a shove beside a wall, into it, or through a broken cube are different outcomes',()=>{
  const push={kind:'forced',intent:body(12),collision:{wall:true}};
  assert.deepEqual(checks(push),['slowed','restrained']);
  assert.deepEqual(checks({...push,from:body(3)}),['restrained']);
  assert.deepEqual(checks({...push,collision:{wall:false,collidedIds:['other']}}),['slowed']);
  assert.deepEqual(checks({...push,intent:body(3,8)}),['slowed']);
  assert.deepEqual(checks({...push,to:body(1)}),[]);
  const broken={...template,squares:template.squares.map(s=>({...s,broken:true}))};
  assert.deepEqual(checks({...push,walls:[broken],after:[broken]}),[]);
  assert.deepEqual(checks({...push,to:body(7),after:[broken],collision:{wall:false,brokeThrough:true}}),['slowed','restrained']);
  assert.deepEqual(checks({...push,after:[]}),[]);
});

test('nearest empty space clears the entire footprint and opens the next ring when needed',()=>{
  const occupant=body(4);
  assert.equal(occupiedByWall(occupant,template),true);
  assert.equal(occupiedByWall({...occupant,levelId:'above'},template),false);
  const first=nearestWallLandings(occupant,template,p=>p.column!==3);
  assert.equal(first.distance,1);
  assert.ok(first.cells.every(p=>p.column!==3&&!occupiedByWall({...occupant,...p},template)));
  const larger=nearestWallLandings({...occupant,width:2,height:2},template,p=>p.column<3);
  assert.equal(larger.distance,2);
  assert.deepEqual(nearestWallLandings(occupant,template,()=>false,3),{distance:0,cells:[]});
});
