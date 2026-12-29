import test from 'node:test';
import assert from 'node:assert/strict';
const label={textContent:''},buttons=[{disabled:true,setAttribute(){}},{disabled:true,setAttribute(){}}];
const nav={setAttribute(){},querySelector:()=>label,querySelectorAll:()=>buttons};
const savedPreferences=new Map();
globalThis.window={};globalThis.document={querySelector:()=>nav};
globalThis.localStorage={getItem:key=>savedPreferences.get(key),setItem:(key,value)=>savedPreferences.set(key,value),removeItem:k=>savedPreferences.delete(k)};
globalThis.requestAnimationFrame=()=>{};
const c={isGM:true,levelId:'level-0',selectedIds:[],state:{boardState:{activeSceneId:'a',placements:{a:[{id:'pc'}]},sceneState:{a:{mapLevels:{levels:[{id:'ground',elevationSquares:2,zIndex:1},{id:'roof',elevationSquares:6,zIndex:2}]}}}}}};
window.terrainContext=()=>c;window.terrainPrototype={groundFor:()=>3.5};
const {gmVision}=await import('../gm-vision.js');
test('GM inspection crosses floor gaps and zero without mutating shared state',()=>{
 const before=JSON.stringify(c.state);assert.equal(gmVision.height,0);gmVision.step('down');assert.equal(gmVision.height,-1);assert.equal(gmVision.playerFloorId,'level-0');
 for(let i=0;i<4;i++)gmVision.step('up');assert.equal(gmVision.height,3);assert.equal(gmVision.playerFloorId,'ground');
 for(let i=0;i<5;i++)gmVision.step('up');assert.equal(gmVision.height,8);assert.equal(gmVision.playerFloorId,'roof');
 assert.equal(JSON.stringify(c.state),before);assert.equal(label.textContent,'Height 8');assert.ok(buttons.every(b=>!b.disabled));
});
test('height control leaves a selected token viewpoint locally and holds its cutaway until follow is requested',()=>{
 assert.equal(gmVision.pinned,true);gmVision.follow();
 c.selectedIds=['pc'];assert.equal(gmVision.manual,false);assert.equal(gmVision.height,3.5);gmVision.step('down');/* a whole square down from the height shown (4), not 2.5 */assert.equal(gmVision.height,3);assert.equal(gmVision.manual,true);assert.equal(gmVision.lighting,false);assert.deepEqual(c.selectedIds,['pc']);
 c.selectedIds=[];assert.equal(gmVision.height,3);c.selectedIds=['pc'];assert.equal(gmVision.lighting,false);
 assert.equal(gmVision.height,3);assert.equal(gmVision.pinned,true);
 gmVision.follow();assert.equal(gmVision.pinned,false);assert.equal(gmVision.lighting,true);assert.equal(gmVision.height,3.5);
 c.selectedIds=[];assert.equal(gmVision.height,3.5);
});
test('player cannot enable GM inspection or change the saved preference',()=>{
 const saved=localStorage.getItem('gm-inspection-height:a');c.isGM=false;gmVision.step('down');assert.equal(gmVision.manual,false);assert.equal(gmVision.lighting,true);assert.equal(gmVision.playerFloorId,null);assert.equal(localStorage.getItem('gm-inspection-height:a'),saved);
});
test('fractional inspection displays the terrain square without changing exact height',()=>{
 c.isGM=true;c.selectedIds=[];
 const before=JSON.stringify(c.state);
 for(const [height,display] of [[.93,1],[2.5832915,3],[2.49,2],[-.93,-1],[-.5,0]]){
  c.state.boardState.activeSceneId='height-display-'+height;
  savedPreferences.set('gm-inspection-height:'+c.state.boardState.activeSceneId,JSON.stringify({height}));
  gmVision.syncNavigation();
  assert.equal(label.textContent,'Height '+display);
  assert.equal(label.title,'Height '+display+' · Use the arrows to inspect a height.');
  assert.equal(gmVision.height,height);
 }
 c.state.boardState.activeSceneId='a';
 assert.equal(JSON.stringify(c.state),before);
});
// Medpilis, October 25, 2026: the Director's page opened every scene at Height 0, the basement under the castle's
// floors at 3 (opening-height.mjs). Ground heights may arrive after the scene: it is worked out again then.
test('a castle opens at its main floor once its ground heights arrive; a step of his own is kept',()=>{
 c.isGM=true;c.selectedIds=[];c.levelId='level-0';
 c.state.boardState.sceneState.castle={mapLevels:{activeLevelId:'level-0',levels:[{id:'g3',elevationSquares:3,zIndex:1}]}};
 c.state.boardState.activeSceneId='castle';
 assert.equal(gmVision.height,0,'nothing to go on yet');
 c.state.boardState.sceneState.castle.environment={terrain:{value:{h:[3,3,3,0,-8]}}};
 assert.equal(gmVision.height,3);gmVision.syncNavigation();assert.equal(label.textContent,'Height 3');
 gmVision.step('up');assert.equal(gmVision.height,4);
 c.state.boardState.sceneState.castle.environment={terrain:{value:{h:[0,0,0]}}};assert.equal(gmVision.height,4,'his own step is kept');
 c.state.boardState.activeSceneId='a';
});

test('a player can inspect beneath a raised floor in 3D without sharing the cut or moving the hero',()=>{
 c.isGM=false;c.followId='pc';window.vtt3dActive=true;
 const before=JSON.stringify(c.state);
 gmVision.step('down');assert.equal(gmVision.raised,3);assert.equal(gmVision.pinned,true);
 assert.equal(gmVision.playerFloorId,null);assert.equal(gmVision.lighting,true);
 gmVision.step('up');assert.equal(gmVision.pinned,true,'manual cut at the feet stays manual until Follow');
 gmVision.step('up');assert.equal(gmVision.raised,5);
 gmVision.follow();assert.equal(gmVision.raised,null);
 assert.equal(JSON.stringify(c.state),before);delete window.vtt3dActive;
});

test('pin survives a creature passing through the inspected floor and reports both heights',()=>{
 const original=window.terrainPrototype.groundFor;
 let feet=6;window.terrainPrototype.groundFor=()=>feet;
 window.vtt3dActive=true;c.isGM=false;c.followId='pc';
 gmVision.follow();gmVision.step('up');
 assert.equal(label.textContent,'Height 7 · Token 6');
 feet=7;gmVision.syncNavigation();assert.equal(gmVision.pinned,true);
 feet=7.875;gmVision.syncNavigation();assert.equal(label.textContent,'Height 7 · Token 7.9');
 gmVision.follow();assert.equal(gmVision.pinned,false);
 c.isGM=true;c.selectedIds=['pc'];feet=6;gmVision.follow();gmVision.step('down');
 assert.equal(label.textContent,'Height 5 · Token 6');
 gmVision.step('up');assert.equal(gmVision.pinned,true,'manual cut at the feet stays manual until Follow');
 gmVision.follow();assert.equal(gmVision.pinned,false);
 window.terrainPrototype.groundFor=original;delete window.vtt3dActive;
});

const titles=await import('../../state/normalize/map-levels.js');
const {getMapLevelNavigationControlState}=await import('../token-levels.js');
const {describePlayerPreview}=await import('../player-preview.js');
const manor=()=>({activeLevelId:'level-0',levels:[
 ['ashgrave-ground','Ground floor',6],['ashgrave-floor2','Floor 2',9],['ashgrave-floor3','Floor 3',12],
 ['ashgrave-tower','Horned Tower',15],['ashgrave-roofs','Roofs',18],
].map(([id,name,elevationSquares],i)=>({id,name,elevationSquares,zIndex:i+1}))});
test('a base title names an existing support without creating a new floor',()=>{
 const map={baseName:'  Old Well  ',levels:[{id:'rim',name:'Rim',elevationSquares:3}]};
 const norm=titles.normalizeMapLevelsState(map);
 assert.equal(norm.baseName,'Old Well');
 const nav=getMapLevelNavigationControlState(norm,{includeBaseLevel:true});
 assert.deepEqual(nav.levels.map(l=>[l.id,l.name]),[['level-0','Old Well'],['rim','Rim']]);
 assert.deepEqual(titles.buildLevelViewModel({mapLevels:norm}).map(l=>l.elevationSquares),[0,3]);
 assert.equal(titles.baseLevelName({baseName:'  '}),'Level 0');
 assert.equal(titles.baseLevelName({baseName:{malformed:true}}),'Level 0');
 assert.deepEqual(titles.normalizeMapLevelsState(null),{levels:[],activeLevelId:null,baseStairs:[]});
 assert.equal(titles.heightViewTitle({levels:map.levels},3),'');
});
test('six old labels are mapped in place for display, preserving custom labels and the raw save',()=>{
 const m=manor(),before=JSON.stringify(m),names=['Basement','Ground','Second','3rd','Tower','Roof'];
 const n=titles.normalizeMapLevelsState(m);
 assert.deepEqual(titles.buildLevelViewModel({mapLevels:m}).map(l=>l.name),names);
 assert.deepEqual(getMapLevelNavigationControlState(m,{includeBaseLevel:true}).levels.map(l=>l.name),names);
 assert.deepEqual([0,6,9,12,15,18].map(h=>titles.heightViewTitle(n,h)),names);
 assert.deepEqual(n.levels.map(l=>l.id),m.levels.map(l=>l.id));
 assert.equal(describePlayerPreview({userId:'test',snapshot:{state:{routing:{activeSceneId:'m'},sceneConfig:{m:{mapLevels:m,userLevelState:{test:{levelId:'level-0'}}}}}}}).floorName,'Basement');
 assert.equal(JSON.stringify(m),before);
 m.levels[1].name='My Hall';assert.equal(titles.heightViewTitle(m,9),'My Hall');
 m.baseName='Cellar';assert.equal(titles.baseLevelName(m),'Cellar');
 assert.equal(titles.heightViewTitle(m,15),'Horned Tower');
});
test('hidden, ambiguous and intermediate heights never gain a label by inference',()=>{
 const m=manor();
 for(const z of [3,7,7.875,8.992,16,19])assert.equal(titles.heightViewTitle(m,z),'');
 m.levels[1].hidden=true;assert.equal(titles.heightViewTitle(m,9),'');
 const custom={baseName:'Sump',levels:[{id:'upper',elevationSquares:6,name:'Walk'}, {id:'other',elevationSquares:6,name:'Rock'}]};
 assert.equal(titles.heightViewTitle(custom,6),'');
 const changed=manor();changed.levels[3].id='tower';assert.equal(titles.baseLevelName(changed),'Level 0');
 const duplicate=manor();duplicate.levels[3]=duplicate.levels[1];assert.equal(titles.baseLevelName(duplicate),'Level 0');
 const other=manor();other.levels[3].elevationSquares=16;assert.equal(titles.baseLevelName(other),'Level 0');
 const partial=manor();partial.levels.pop();assert.equal(titles.baseLevelName(partial),'Level 0');
});
test('named Height is local for both roles and preserves token elevation on a pinned floor',()=>{
 const board=c.state.boardState,old=board.activeSceneId,ground=window.terrainPrototype.groundFor;
 board.activeSceneId='six';board.sceneState.six={mapLevels:manor()};board.placements.six=[{id:'pc',column:30,row:34,levelId:'ashgrave-ground'}];
 window.vtt3dActive=true;let feet=6;window.terrainPrototype.groundFor=()=>feet;c.levelId='ashgrave-ground';c.followId='pc';c.selectedIds=['pc'];
 const initial=JSON.stringify(board);
 try{
  for(const role of [true,false]){
   c.isGM=role;gmVision.follow();gmVision.syncNavigation();
   assert.match(label.textContent,/Height 6.*Ground/);
   for(let i=1;i<=12;i++){
    gmVision.step('up');
    if(i===1)assert.equal(label.textContent,'Height 7 · Token 6');
    if(i%3===0)assert.equal(label.textContent,'Height '+(6+i)+' · Token 6 · '+['Second','3rd','Tower','Roof'][i/3-1]);
   }
   gmVision.follow();feet=7.875;gmVision.syncNavigation();assert.doesNotMatch(label.textContent,/Ground|Second/);feet=6;
   gmVision.follow();for(let i=0;i<6;i++)gmVision.step('down');
   assert.equal(label.textContent,'Height 0 · Token 6 · Basement');gmVision.follow();
   assert.equal(JSON.stringify(board),initial);
  }
 }finally{board.activeSceneId=old;c.isGM=true;window.terrainPrototype.groundFor=ground;delete window.vtt3dActive;}
});

test('copied scene names require all remapped supports and heights, including the hoard',()=>{
 const m=manor(), ids=['ashgrave-ground-support-38-34-hoard','ashgrave-floor2-0','ashgrave-floor3-0','ashgrave-tower-0','ash-slate-ext-tower-crown-28-42'];
 m.levels.forEach((l,i)=>l.id='copy-'+i);
 const plates=ids.map((id,i)=>({id,levelId:'copy-'+i}));
 const scene={mapLevels:m,environment:{walls:{value:{roofs:plates}}}};
 assert.equal(titles.baseLevelName(m),'Level 0');
 assert.equal(titles.baseLevelName(titles.sceneLevelTitles(scene)),'Basement');
 assert.equal(titles.heightViewTitle(titles.sceneLevelTitles(scene),9),'Second');
 assert.equal(titles.mapLevelTitles(m,plates.slice(1)),m);
 assert.equal(titles.mapLevelTitles(m,plates.map(p=>({...p,levelId:'copy-0'}))),m);
 assert.equal(titles.mapLevelTitles(m,plates.map(p=>({...p,levelId:'mismatch'}))),m);
 m.levels[1].name='Custom';assert.equal(titles.heightViewTitle(titles.sceneLevelTitles(scene),9),'Custom');
 m.levels[1].elevationSquares=10;assert.equal(titles.sceneLevelTitles(scene),m);
});

test('the roof keeps its name at a shared eave and on a slope, independent of a pinned inspection height',()=>{
 const roof='ash-slate-roof-foyer-34-46';
 const map=titles.normalizeMapLevelsState(manor());
 assert.equal(titles.heightViewTitle(map,9,roof),'Roof');
 assert.equal(titles.heightViewTitle(map,9.8727,'ash-slate-roof-foyer-33-46'),'Roof');
 assert.equal(titles.heightViewTitle(map,18.948,'ash-slate-ext-tower-crown-28-42'),'Roof');
 assert.equal(titles.heightViewTitle(map,15,'ash-slate-turret-landing-36-30'),'Tower');
 assert.equal(titles.heightViewTitle(map,9),'Second');
 assert.equal(titles.heightViewTitle(map,9,'ashgrave-floor2-0'),'Second');
 const other=titles.normalizeMapLevelsState({baseName:'Cave',levels:[
  {id:'high',name:'High bridge',elevationSquares:7,captionPrefixes:['walkway-','walkway-',null,'',32]},
  {id:'low',name:'Pool',elevationSquares:2}]});
 assert.deepEqual(other.levels[0].captionPrefixes,['walkway-']);
 assert.equal(titles.heightViewTitle(other,2.25,'walkway-west'),'High bridge');
 other.levels[1].captionPrefixes=['walkway-'];assert.equal(titles.heightViewTitle(other,2.25,'walkway-west'),'');
 map.levels[4].hidden=true;assert.equal(titles.heightViewTitle(map,9,roof),'');
});
