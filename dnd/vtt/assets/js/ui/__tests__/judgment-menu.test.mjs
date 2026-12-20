import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgmentTray, judgmentQuestion, claimJudgment } from '../judgment-menu.js';
import { buildAutomationTriggerPredicate } from '../automation-trigger-predicate.js';

const options = ['Stop Shift','Bane Power Roll','Reduce Potency'].map((n,i)=>({
  name:'Judgment - Wrath: '+n,id:'option'+i,cost:'1 Wrath',description:'Rule '+i,automation:{cards:[{type:'trigger'}]}
}));
test('One Judgment hover card keeps every choice, its cost and the ready option',()=>{
 const rows = judgmentTray([...options,{name:'Other'}],['option2']);
 assert.equal(rows.length,2);
 assert.equal(rows[0].name,'Judgment');
 assert.equal(rows[0]._injectedTriggerId,'option2');
 for (const a of options) assert.ok(rows[0].description.includes(a.description));
 assert.match(judgmentQuestion({payload:{actionName:'Strike',rollTotal:17}},'Bane'),/Strike · Roll 17/);
});
test('Two Judgment options on the same event share one claim. A second hit remains ready.',()=>{
 const first={offerId:'1',undoGroup:'hit',payload:{actorId:'orc'}};
 const second={...first,offerId:'2',undoGroup:'next'};
 const p={readyTriggerAbilities:['option1','option2'],readyTriggerPayloads:{option1:first,option2:{...second,earlierOffers:[first]}}};
 const ids=options.map(a=>a.id);
 const updated={...p,...claimJudgment(p,'option1','1',first,ids)};
 assert.deepEqual(updated.readyTriggerAbilities,['option2']);
 assert.equal(updated.readyTriggerPayloads.option2.offerId,'2');
 assert.equal(claimJudgment(updated,'option2','1',first,ids),null);
});
test('Stop Shift checks the judged mover at the start, even when it stays adjacent',()=>{
 const predicate=buildAutomationTriggerPredicate({casterId:'cal',casterTeam:'ally',freeTriggered:true,match:{event:'move',filter:{whose:'judgedTarget',withinSquares:1,verb:'shift'}}},
 {getTeamForPlacementId:id=>id==='cal'?'ally':'enemy',getJudgedTargetForSource:()=>({id:'enemy'}),getSquareDistance:()=>4,getPlacementFromStore:()=>null});
 const move=(kind,startDistance,id='enemy')=>({placementId:id,sourceId:id,kind,distance:3,perWatcher:new Map([['cal',{leaves:false,startDistance}]])});
 assert.equal(predicate(move('shift',1)),true);
 assert.equal(predicate(move('walk',1)),false);
 assert.equal(predicate(move('shift',2)),false);
 assert.equal(predicate(move('shift',1,'other')),false);
});
