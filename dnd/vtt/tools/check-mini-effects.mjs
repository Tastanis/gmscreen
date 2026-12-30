import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// Only pages-start.test.mjs may run this against its temporary PHP site.
const cast = [
  ['ashgrave-clawthesis','Clawthesis',14.5,9.5],
  ...['Man','Elf','Child','Woman','Elder'].map((label,i) =>
    ['ashgrave-prisoner-'+label.toLowerCase(),'Prisoner '+label,12.5+i,11.5]),
  ['monster_1768860554697','Vesper Nyxvale',13.5,10.5],
];
const imageUrl='/dnd/vtt/board3d/assets/textures/stone-diff.jpg';
const otherMap='/dnd/vtt/board3d/assets/textures/stone-diff.jpg';

export function seedMiniEffects(site) {
  assert.ok(path.basename(site).startsWith('vtt-pages-start-'));
  const folder=path.join(site,'dnd/strixhaven/monster-creator/data');
  mkdirSync(folder,{recursive:true});
  const monsters=cast.map(([id,name])=>({id,name,imageUrl,size:'1M',stamina:30,speed:5,level:1,role:'Soldier'}));
  writeFileSync(path.join(folder,'gm-monsters.json'),JSON.stringify({monsters}));
  const scenes=path.join(site,'dnd/vtt/storage/scenes.json');
  const catalog=JSON.parse(readFileSync(scenes,'utf8'));
  catalog.scenes.push({...catalog.scenes[0],id:'elsewhere',name:'Other scene',mapUrl:otherMap});
  writeFileSync(scenes,JSON.stringify(catalog));
}

export async function checkMiniEffects(page) {
  const url=new URL(page.url());
  assert.equal(url.hostname,'127.0.0.1');
  const api=url.origin+'/dnd/vtt/api/v2/';
  const snapshot=async()=>{
    const res=await page.request.get(api+'snapshot.php');
    assert.equal(res.status(),200);
    return (await res.json()).snapshot;
  };
  const token=(s,index)=>Object.values(s.state.placements.sample).find(p=>p.monsterId===cast[index][0]);
  const submit=async(s,command)=>{
    const res=await page.request.post(api+'commands.php',{data:{
      baseRevision:s.revision,operationId:crypto.randomUUID(),...command,
    }});
    assert.equal(res.status(),200,(await res.text()).slice(0,300));
  };
  const edit=async(indices,patch)=>{
    const s=await snapshot();
    const actions=indices.map(i=>{
      const p=token(s,i);
      assert.ok(p,'missing fixture '+i);
      const action={sceneId:'sample',placementId:p.id,entityRevision:p._entityRevision};
      if(patch && 'hidden' in patch)patch={...patch,isHidden:patch.hidden,flags:{...p.flags,hidden:patch.hidden}};
      return patch ? {...action,kind:'patch',patch,...('column' in patch?{movementKind:'teleport'}:{})} : {...action,kind:'remove'};
    });
    await submit(s,{type:'placement.batch',payload:{actions}});
  };
  const host=page.locator('iframe[title="Map"]');
  const frame=await (await host.elementHandle()).contentFrame();
  const ready=async(f,id='sample')=>f.waitForFunction(sceneId=>
    window.vtt3dRenderer?.ready && window.vtt3dRenderer.getContext()?.sceneId===sceneId &&
    !!window.vtt3d.view?.scene?.getObjectByName('vtt-hero-minis'),id,{timeout:30000});
  const state=f=>f.evaluate(()=>{
    const root=window.vtt3d?.view?.scene?.getObjectByName('vtt-hero-minis');
    const mesh=root?.getObjectByName('vtt-captive-chains');
    return {
      count:mesh?.count||0, version:mesh?.instanceMatrix.version,
      draws:root?.children.filter(m=>m.name==='vtt-captive-chains').length||0,
      models:root?.children.map(m=>m.userData.model).filter(Boolean)||[],
      loads:performance.getEntriesByType('resource').filter(r=>r.name.includes('/captive-chains.mjs')).length,
    };
  });
  const wait=async(f,condition,label,timeout=22000)=>{
    let current;
    const end=Date.now()+timeout;
    while (Date.now()<end) {
      current=await state(f);
      if (condition(current)) return current;
      await page.waitForTimeout(130);
    }
    assert.fail(label+' '+JSON.stringify(current));
  };
  const camera=f=>f.evaluate(()=>window.vtt3dRenderer.setCameraState({target:[12.5,0,10.5],position:[12.5,7,18]}));
  await ready(frame);
  await frame.waitForFunction(()=>window.vttTokenLibrary?.tokens().items.some(t=>t.monsterId==='ashgrave-clawthesis'));
  assert.equal((await state(frame)).loads,0);
  await camera(frame);
  const open=async()=>{
    await page.evaluate(()=>window.TableApps.creatures());
    await page.locator('.gallery-top [data-hidden]').waitFor();
  };
  const close=()=>page.evaluate(()=>window.Table.closeWindow(window.Table.windows.get('creatures')));
  const drop=async index=>{
    const [monsterId,name,x,y]=cast[index];
    const tile=page.locator('.tile[data-id="mon_'+monsterId+'"] .art');
    const box=await host.boundingBox();
    const landing=await frame.evaluate(({x,y})=>{
      const api=window.vtt3dRenderer, q=api.project({x,y,z:0}),rect=api.canvas.getBoundingClientRect();
      return {x:rect.x+q.x,y:rect.y+q.y};
    },{x,y});
    await tile.hover();
    await page.mouse.down();
    await page.mouse.move(box.x+landing.x,box.y+landing.y,{steps:8});
    await page.mouse.up();
    let s;
    for (let retry=0;retry<40;retry++) {
      await page.waitForTimeout(150);
      s=await snapshot();
      if (token(s,index)?.monster) {
        const p=token(s,index);
        console.log('Dropped',p.name,p.column,p.row,p.hidden);
        return p;
      }
    }
    assert.fail('Drop failed for '+name+' at '+JSON.stringify(landing)+' '+JSON.stringify(Object.values(s.state.placements.sample).map(p=>[p.name,p.monsterId,p.column,p.row,p.hidden,!!p.monster])));
  };
  await open();
  assert.match(await page.locator('.gallery-top [data-hidden]').innerText(),/on/i);
  for (const i of [1,2,3,4,5,0,6]) assert.equal((await drop(i)).hidden,true);
  await close();
  await wait(frame,s=>s.models.includes('clawthesis-chain-devil')&&s.models.filter(m=>m.startsWith('captive-')).length===5,'hidden models loaded');
  assert.equal((await state(frame)).loads,0,'hidden pairs must not load the effect, even for a GM');
  await edit([0],{hidden:false});
  await frame.waitForFunction(()=>window.vtt3dRenderer.getContext().placements.some(p=>p.name==='Clawthesis'&&!p.hidden));
  assert.equal((await state(frame)).draws,0);
  await edit([1],{hidden:false});
  const one=await wait(frame,s=>s.count>0,'first link');
  await edit([2,3,4,5],{hidden:false});
  const five=await wait(frame,s=>s.count>one.count*3.5,'all five links');
  assert.equal(five.draws,1,'one shared mesh');
  assert.equal(five.loads,1,'one lazy module load');
  console.log('one link, five links',one.count,five.count);
  if (process.env.MINI_SHOTS) {
    await frame.evaluate(()=>window.vtt3dRenderer.setCameraState({target:[14.5,0,10.7],position:[14.5,6.6,17.5]}));
    await page.waitForTimeout(220);
    await page.screenshot({path:process.env.MINI_SHOTS+'/five.png'});
    await camera(frame);
  }
  const playerContext=await page.context().browser().newContext({viewport:page.viewportSize(),serviceWorkers:'block'});
  const errors=[];
  try {
    await playerContext.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort());
    await playerContext.addInitScript(()=>localStorage.setItem('vtt-quality','low'));
    const player=await playerContext.newPage();
    player.on('pageerror',e=>errors.push(e.message));
    await player.goto(url.origin+'/dnd/vtt/?__start_as=cal');
    await ready(player);
    await camera(player);
    const allVisible=await wait(player,s=>s.count>one.count*3.5,'all five visible to player');
    await edit([1],{hidden:true});
    await wait(frame,s=>s.count>0 && s.count<five.count-25,'GM loses one hidden link');
    await wait(player,s=>s.count>0 && s.count<allVisible.count-25 && !s.models.includes('captive-man'),'player loses hidden captive and link');
    await edit([0],{hidden:true});
    await wait(frame,s=>!s.draws,'GM hidden holder');
    await wait(player,s=>!s.draws && !s.models.includes('clawthesis-chain-devil'),'player hidden holder');
    await edit([0,1],{hidden:false});
    await wait(player,s=>s.count>one.count*3.5,'links restored to player');
    assert.deepEqual(errors,[]);
    console.log('Player and GM hide, reveal and restore passed');
    if (process.env.MINI_SHOTS) await player.screenshot({path:process.env.MINI_SHOTS+'/player.png'});
    await checkSmoke(player);
    assert.deepEqual(errors,[]);
  } finally { await playerContext.close(); }
  async function checkSmoke(player) {
    await wait(frame,s=>s.count>one.count*3.5,'links restored to GM');
    await edit([3],{name:'Freed Child'});
    await wait(frame,s=>s.count>0 && s.count<five.count-22 && s.models.includes('captive-child'),'release keeps the mini');
    await edit([3],{name:'Prisoner Child'});
    await wait(frame,s=>s.count>five.count-12,'relabeled captive rejoins');
    await edit([1],{column:9,row:13});
    await wait(frame,s=>s.count>five.count+35,'moving pays out links');
    await edit([1],{column:12,row:11});
    await wait(frame,s=>s.count<five.count+15,'return retracts links');
    await edit([0],null);
    await wait(frame,s=>s.draws===0 && !s.models.includes('clawthesis-chain-devil'),'remove holder');
    await open();
    await page.locator('.tile[data-id="mon_ashgrave-clawthesis"] .art').waitFor();
    await page.locator('.gallery-top [data-hidden]').click();
    assert.equal((await drop(0)).hidden,false);
    await close();
    const cues=[];
    function collect(req) {
      if(req.method()==='POST' && req.url().includes('/api/v2/commands.php')){
        const data=req.postDataJSON();
        if(data.payload?.ping?.type==='miniEffect')cues.push(data);
      }
    }
    page.on('request',collect);
    player.on('request',collect);
    const hidden=token(await snapshot(),6);
    await frame.evaluate(sourceId=>document.dispatchEvent(new CustomEvent('ability-automation:committed',{
      detail:{sourceId,actionName:'Smoke Bomb'},
    })),hidden.id);
    await page.waitForTimeout(160);
    assert.equal(cues.length,0,'no hidden broadcast');
    assert.ok(!(await state(player)).models.includes('vesper-nyxvale'));
    await edit([6],{hidden:false});
    const vesper=token(await snapshot(),6);
    await frame.waitForFunction(()=>window.vtt3dRenderer.getContext().placements.some(p=>p.name==='Vesper Nyxvale'&&!p.hidden));
    await wait(frame,s=>s.count>one.count*3.5,'re-added holder');
    await wait(frame,s=>s.models.includes('vesper-nyxvale'),'Vesper model');
    await wait(player,s=>s.models.includes('vesper-nyxvale'),'Vesper in player browser');
    await player.evaluate(()=>window.vtt3dRenderer.setCameraState({target:[13.5,0,10.5],position:[13.5,5.8,16.5]}));
    const smoke=()=>frame.evaluate(()=>!!window.vtt3d.view.scene.getObjectByName('vtt-area-smoke'));
    assert.equal(await smoke(),false);
    // Run the actual three-card burst. Nearby allies are automatically selected,
    // so a synthetic targeted event would not cover Vesper's automation.
    await frame.evaluate(async caster=>{
      const ability={name:'Smoke Bomb',keywords:'Area',action_type:'Maneuver',automation:{
        schema:'ability-automation/v3',version:3,keywords:['Area'],keepsHidden:true,
        cards:[
          {type:'target',id:'t',name:'escapees',mode:'token',predicate:'ally',count:{value:1,mode:'exact'},
            near:{group:'self',within:1,confirm:false},distance:{form:'burst',value:1}},
          {type:'effect',id:'a',target:'escapees',effects:[{kind:'move',verb:'shift',distance:'halfSpeed'}]},
          {type:'effect',id:'b',target:'self',effects:[{kind:'ifPrompt',question:'Does Vesper shift and hide?',
            yesLabel:'Shift and hide',noLabel:'Skip',target:'self',then:[{kind:'move',verb:'shift',distance:'speed'},
            {kind:'hide',mode:'auto'}],else:[]}]},
        ],
      }};
      const ctx=window.MonsterAbilityRunner._buildContext(caster.monster,ability,'maneuver',caster);
      const order=[];
      const observe=e=>{if(e.detail.sourceId===caster.id)order.push('cast');};
      document.addEventListener('ability-automation:committed',observe);
      // Keep the movement decisions local to this test. Leave the board and actual
      // runner in charge of targeting, the committed cast and its visual.
      ctx.forceMove=async p=>{order.push('shift');return {movedDistance:p.distance};};
      ctx.requestHeroMove=async p=>{order.push('shift');return {results:p.moves.map(m=>({placementId:m.placementId,moved:true}))};};
      ctx.applyCondition=async()=>({applied:true});
      const choose=setInterval(()=>document.querySelector('[data-if-prompt-answer="yes"]')?.click(),30);
      try {
        await window.AbilityAutomationRunner.open(ctx);
        if(order[0]!=='cast'||order.filter(x=>x==='cast').length!==1||!order.includes('shift'))
          throw Error('Expected one cast before shifts, got '+JSON.stringify(order));
      } finally {
        clearInterval(choose);
        document.removeEventListener('ability-automation:committed',observe);
      }
    },vesper);
    await frame.waitForFunction(()=>!!window.vtt3d.view.scene.getObjectByName('vtt-area-smoke'),null,{timeout:4000});
    await player.waitForFunction(()=>!!window.vtt3d.view.scene.getObjectByName('vtt-area-smoke'),null,{timeout:4300});
    const clouds=f=>f.evaluate(()=>window.vtt3d.view.scene.getObjectByName('vtt-hero-minis').children.filter(o=>o.name==='vtt-area-smoke').map(o=>o.position.toArray()));
    const origin=await clouds(frame);
    assert.equal(origin.length,1,'no echoed cast');
    assert.deepEqual(await clouds(player),origin);
    assert.equal(cues.length,1,'one shared cue per cast across both browsers');
    assert.deepEqual(Object.keys(cues[0].payload.ping).sort(),['slot','sourceId','type']);
    assert.ok(!Object.values((await snapshot()).state.pings??{}).some(p=>p.type==='miniEffect'));
    await page.waitForTimeout(470);
    if(process.env.MINI_SHOTS) await page.screenshot({path:process.env.MINI_SHOTS+'/smoke.png'});
    if(process.env.MINI_SHOTS) await player.screenshot({path:process.env.MINI_SHOTS+'/player-smoke.png'});
    assert.equal(await smoke(),true);
    await edit([6],{column:11,row:10});
    await player.waitForFunction(()=>window.vtt3dRenderer.getContext().placements.some(p=>p.mini?.model==='vesper-nyxvale'&&p.column===11),null,{timeout:3500});
    assert.deepEqual(await clouds(player),origin,'cloud stays at the cast location');
    assert.deepEqual(await clouds(frame),origin);
    await frame.waitForFunction(()=>!window.vtt3d.view.scene.getObjectByName('vtt-area-smoke'),null,{timeout:5400});
    await player.waitForFunction(()=>!window.vtt3d.view.scene.getObjectByName('vtt-area-smoke'),null,{timeout:2500});
    const replay=(await (await player.request.get(api+'sync.php?after='+cues[0].baseRevision)).json()).recovery;
    const cue=replay.events.find(e=>e.entityId===cues[0].entityId);
    assert.ok(cue?.payload?.ping?.ageMs>=4500,'server ages fallback events across the five-second cast');
    await player.reload();
    await ready(player);
    await wait(player,s=>s.models.includes('vesper-nyxvale'),'restored Vesper');
    assert.deepEqual(await clouds(player),[]);
    assert.equal(cues.length,1);
    assert.ok((await state(frame)).count>150);
    console.log('Shared smoke at original square, single ping, expiry and reconnect passed');
    console.log('Release, movement, remove and re-add passed');
  }
  const original=(await snapshot()).state.routing.mapUrl;
  async function switchScene(id,mapUrl) {
    const s=await snapshot();
    await submit(s,{type:'routing.set',sceneId:id,entityRevision:s.state.routing._revision,
      payload:{routing:{activeSceneId:id,playerActiveSceneId:id,mapUrl,playerMapUrl:mapUrl,playerMapDisabled:false}}});
    await ready(frame,id);
  }
  await switchScene('elsewhere',otherMap);
  await wait(frame,s=>s.draws===0 && !s.models.length,'clean unrelated scene');
  await switchScene('sample',original);
  await wait(frame,s=>s.count>150,'restored after changing maps');
  console.log('Scene changes passed');
  await page.route('**/assets/minis/minis.json*',async route=>{
    const response=await route.fetch(), json=await response.json();
    json.effects['clawthesis-chain-devil'][0].enabled=false;
    await route.fulfill({response,json});
  });
  await page.reload();
  const disabled=await (await host.elementHandle()).contentFrame();
  await ready(disabled);
  await wait(disabled,s=>s.models.includes('clawthesis-chain-devil')&&s.models.filter(m=>m.startsWith('captive-')).length===5,'disabled models still show');
  await disabled.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const off=await state(disabled);
  assert.equal(off.draws,0);
  assert.equal(off.loads,0);
  console.log('Disabling in JSON leaves the models and no chain module request');
}
