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
const mill=()=>({baseName:'Stream',activeLevelId:'level-0',levels:[
 ['gate','Quay',6],['belt','Mill',9],['storage','Loft',12],
 ['walk','Walkway',15],['cap','Canopy',18],
].map(([id,name,elevationSquares],i)=>({id,name,elevationSquares,zIndex:i+1,
 ...(id==='cap'?{captionPrefixes:['pitch-','finial-']}: {})}))});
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
test('authored titles reach navigation, Height and preview without changing the saved map',()=>{
 const m=mill(),before=JSON.stringify(m),names=['Stream','Quay','Mill','Loft','Walkway','Canopy'];
 const n=titles.normalizeMapLevelsState(m);
 assert.deepEqual(titles.buildLevelViewModel({mapLevels:m}).map(l=>l.name),names);
 assert.deepEqual(getMapLevelNavigationControlState(m,{includeBaseLevel:true}).levels.map(l=>l.name),names);
 assert.deepEqual([0,6,9,12,15,18].map(h=>titles.heightViewTitle(n,h)),names);
 assert.deepEqual(n.levels.map(l=>l.id),m.levels.map(l=>l.id));
 assert.equal(describePlayerPreview({userId:'test',snapshot:{state:{routing:{activeSceneId:'m'},sceneConfig:{m:{mapLevels:m,userLevelState:{test:{levelId:'level-0'}}}}}}}).floorName,'Stream');
 assert.equal(JSON.stringify(m),before);
 m.levels[1].name='My Hall';assert.equal(titles.heightViewTitle(m,9),'My Hall');
 m.baseName='Cellar';assert.equal(titles.baseLevelName(m),'Cellar');
 assert.equal(titles.heightViewTitle(m,15),'Walkway');
});
test('hidden, ambiguous and intermediate heights never gain a label by inference',()=>{
 const m=mill();
 for(const z of [3,7,7.875,8.992,16,19])assert.equal(titles.heightViewTitle(m,z),'');
 m.levels[1].hidden=true;assert.equal(titles.heightViewTitle(m,9),'');
 const custom={baseName:'Sump',levels:[{id:'upper',elevationSquares:6,name:'Walk'}, {id:'other',elevationSquares:6,name:'Rock'}]};
 assert.equal(titles.heightViewTitle(custom,6),'');
 delete m.baseName;
 assert.equal(titles.baseLevelName(m),'Level 0');
 assert.equal(titles.heightViewTitle(m,15),'');
});
test('named Height is local for both roles and preserves token elevation on a pinned floor',()=>{
 const board=c.state.boardState,old=board.activeSceneId,ground=window.terrainPrototype.groundFor;
 board.activeSceneId='six';board.sceneState.six={mapLevels:mill()};board.placements.six=[{id:'pc',column:30,row:34,levelId:'gate'}];
 window.vtt3dActive=true;let feet=6;window.terrainPrototype.groundFor=()=>feet;c.levelId='gate';c.followId='pc';c.selectedIds=['pc'];
 const initial=JSON.stringify(board);
 try{
  for(const role of [true,false]){
   c.isGM=role;gmVision.follow();gmVision.syncNavigation();
   assert.match(label.textContent,/Height 6.*Quay/);
   for(let i=1;i<=12;i++){
    gmVision.step('up');
    if(i===1)assert.equal(label.textContent,'Height 7 · Token 6');
    if(i%3===0)assert.equal(label.textContent,'Height '+(6+i)+' · Token 6 · '+['Mill','Loft','Walkway','Canopy'][i/3-1]);
   }
   gmVision.follow();feet=7.875;gmVision.syncNavigation();assert.doesNotMatch(label.textContent,/Quay|Mill/);feet=6;
   gmVision.follow();for(let i=0;i<6;i++)gmVision.step('down');
   assert.equal(label.textContent,'Height 0 · Token 6 · Stream');gmVision.follow();
   assert.equal(JSON.stringify(board),initial);
  }
 }finally{board.activeSceneId=old;c.isGM=true;window.terrainPrototype.groundFor=ground;delete window.vtt3dActive;}
});

test('level titles come from the scene alone, including after import and ID reuse',()=>{
 const m=mill();
 m.levels.forEach((l,i)=>l.id='copy-'+i);
 const scene={mapLevels:m,get environment(){throw Error('Labels must not inspect map geometry');}};
 assert.equal(titles.sceneLevelTitles(scene),m);
 assert.equal(titles.heightViewTitle(titles.sceneLevelTitles(scene),9),'Mill');
 const next=structuredClone(m);
 next.baseName='River';next.levels[1].name='Bridge';delete next.levels[4].captionPrefixes;
 assert.equal(titles.heightViewTitle(titles.sceneLevelTitles({mapLevels:next}),9,'pitch-x'),'Bridge');
 assert.equal(titles.heightViewTitle(m,9,'pitch-x'),'Canopy');
 delete next.baseName;
 assert.equal(titles.baseLevelName(titles.sceneLevelTitles({mapLevels:next})),'Level 0');
 assert.equal(titles.heightViewTitle(next,9,'pitch-x'),'');
 assert.equal(titles.sceneLevelTitles(null),undefined);
});

test('the roof keeps its name at a shared eave and on a slope, independent of a pinned inspection height',()=>{
 const roof='pitch-edge';
 const map=titles.normalizeMapLevelsState(mill());
 assert.equal(titles.heightViewTitle(map,9,roof),'Canopy');
 assert.equal(titles.heightViewTitle(map,9.8727,'pitch-west'),'Canopy');
 assert.equal(titles.heightViewTitle(map,18.948,'finial-spire'),'Canopy');
 assert.equal(titles.heightViewTitle(map,15,'walk-landing'),'Walkway');
 assert.equal(titles.heightViewTitle(map,9),'Mill');
 assert.equal(titles.heightViewTitle(map,9,'mill-hall'),'Mill');
 const other=titles.normalizeMapLevelsState({baseName:'Cave',levels:[
  {id:'high',name:'High bridge',elevationSquares:7,captionPrefixes:['walkway-','walkway-',null,'',32]},
  {id:'low',name:'Pool',elevationSquares:2}]});
 assert.deepEqual(other.levels[0].captionPrefixes,['walkway-']);
 assert.equal(titles.heightViewTitle(other,2.25,'walkway-west'),'High bridge');
 other.levels[1].captionPrefixes=['walkway-'];assert.equal(titles.heightViewTitle(other,2.25,'walkway-west'),'');
 map.levels[4].hidden=true;assert.equal(titles.heightViewTitle(map,9,roof),'');
});
