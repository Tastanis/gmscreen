import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {monsterMini} from '../../../../board3d/mini-variants.mjs';

const dir = new URL('../../../../board3d/assets/minis/',import.meta.url);
const config = JSON.parse(readFileSync(new URL('minis.json',dir),'utf8'));

test('the six Annex stat blocks resolve all 18 models for GM and player',()=>{
 const models = new Set();
 for (const [role,look] of Object.entries({clerk:'archivist',scrivener:'courier',notary:'waiter',
  magistrate:'captain',adjudicator:'contract-devil','high-judge':'eyeless'})) {
  const monster = 'devil-'+role, mini = config.monsters[monster];
  const count = ['archivist','courier','waiter'].includes(look)?5:1;
  for (let i=1;i<=count;i++) {
   const name = 'Staff #'+i;
   const model = 'annex-'+look+(i===1?'':'-'+i);
   assert.equal(monsterMini(config,{monster,name},'a').model,model);
   assert.deepEqual(monsterMini(config,{mini,name},'a'),{...mini,model});
   assert.equal(readFileSync(new URL(model+'.glb',dir)).toString('ascii',0,4),'glTF');
   models.add(model);
  }
 }
 assert.equal(models.size,18);
});

test('unnumbered copies are stable and overrides remain intact',()=>{
 const monster='devil-clerk', mini=config.monsters[monster];
 const choose=id=>monsterMini(config,{monster},id).model;
 const ids=['a','b','c','d','e'];
 const models=ids.map(choose);
 assert.equal(new Set(models).size,5);
 assert.deepEqual(ids.map(id=>monsterMini(config,{mini},id).model),models);
 assert.deepEqual([...ids].reverse().map(choose).reverse(),models);
 assert.equal(monsterMini(config,{name:'Devil Clerk 7'},'x').model,'annex-archivist-2');
 const custom={model:'other',scale:2,noBase:true};
 assert.equal(monsterMini(config,{monster,mini:custom,name:'Devil Clerk #4'},'x'),custom);
 assert.equal(monsterMini({names:{other:custom},variants:{}},{name:'other 2'},'a'),undefined);
});
