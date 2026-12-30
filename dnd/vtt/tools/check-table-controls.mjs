import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

// Disposable map, synthetic accounts, independent cookies and no Pusher transport.
export function tableControlsFixture(site, php, extensions) {
  assert.ok(path.basename(site).startsWith('vtt-pages-start-'));
  // Exercise the real allocator and rename path in the disposable site. No
  // fixed set of four logins or special handling of player6 should be needed.
  const id = execFileSync(php, [...extensions, '-r', `
    require 'dnd/includes/players.php';
    players_save([...players_defaults(), ['id'=>'player6','name'=>'Pippa','login'=>'pippa','active'=>true]]);
    $id = players_next_id();
    $players = players_save([...players_all(), ['id'=>$id,'active'=>true]]);
    $players[count($players)-1]['name'] = 'Kai Storm';
    $players[count($players)-1]['login'] = 'kai23';
    players_save($players);
    echo $id;
  `], { cwd:site, encoding:'utf8' });
  assert.equal(id,'player7');
  const nodes = [], segments = [];
  for (const [id,x,secret] of [['locked',11,false], ['secret',14,true]]) {
    const a=id+'-a', b=id+'-b';
    nodes.push({id:a,x,y:10},{id:b,x,y:11});
    segments.push({id,a,b,baseMode:'fixed',base:0,height:2,material:'wood',group:id,
      interaction:'door',open:false,locked:true,secret});
  }
  // No profileId. Only the display name matches the roster.
  const extraPlacements = [{
    id:'renamed', name:'Pippa', team:'ally', levelId:'level-0', column:9, row:7, width:1, height:1,
    imageUrl:'/dnd/vtt/board3d/assets/textures/stone-diff.jpg', hp:{current:'20',max:'30'},
  },{
    id:'new-hero', name:'Kai Storm', team:'ally', levelId:'level-0', column:7, row:7, width:1, height:1,
    imageUrl:'/dnd/vtt/board3d/assets/textures/stone-diff.jpg', hp:{current:'20',max:'30'},
  }];
  return { combat:true, extraPlacements, walls:{ version:1,nodes,segments,roofs:[],objects:[] } };
}

export async function checkTableControls(page) {
  const {origin,hostname} = new URL(page.url());
  assert.equal(hostname,'127.0.0.1');
  const frame = await (await page.locator('iframe[title="Map"]').elementHandle()).contentFrame();
  const wait = (f, pair) => f.waitForFunction(values =>
    window.vttPartyTokens?.getTokens()?.every((t,i) => t === values[i]), pair, {timeout:18000});
  const ready = async f => {
    await f.waitForFunction(() => !!(window.vtt3dRenderer?.ready && window.wallPrototype),null,{timeout:50000}).catch(async error=>{
      const state=await f.evaluate(()=>({path:location.pathname,started:document.documentElement.dataset.vttStarted,
        bridge:!!window.vtt3dBridge,ready:window.vtt3dRenderer?.ready,walls:!!window.wallPrototype,
        summary:document.body.innerText.slice(0,140)}));
      throw new Error(error.message+' '+JSON.stringify(state));
    });
  };
  await ready(frame);
  await frame.waitForFunction(() => !!window.vttEmbed);
  await wait(frame,[false,false]);
  const checkTurn = async f => {
    const active = f.locator('[data-combat-tracker-current] [data-combatant-id="hero"]');
    await active.waitFor({timeout:10000});
    const geometry = await active.evaluate(node => {
      const parent = node.closest('.vtt-combat-tracker').getBoundingClientRect();
      const current = node.getBoundingClientRect();
      const next = document.querySelector('[data-combat-tracker-waiting] [data-combatant-id]')?.getBoundingClientRect();
      const host = node.closest('.vtt-board__tracker').getBoundingClientRect();
      return [current.width, next?.width, current.x+current.width/2-parent.x-parent.width/2,
        Math.min(current.top-host.top, host.bottom-current.bottom)];
    });
    console.log('Active / waiting / offset / clearance in pixels', geometry);
    assert.ok(geometry[0] > geometry[1] && Math.abs(geometry[2]) < 3);
    assert.ok(geometry[3] >= 0,'the whole portrait fits in the tracker');
    assert.equal(await f.locator('[data-combatant-id="hero"]').count(),1);
  };
  await checkTurn(frame);
  if (process.env.TABLE_CHECK_SHOTS) await page.screenshot({path:process.env.TABLE_CHECK_SHOTS+'/gm-start.png'});
  page.setDefaultTimeout(9000);
  const doors = frame.locator('.wall-portal');
  await doors.first().waitFor({timeout:10000});
  const secondary = await page.context().browser().newContext({viewport:{width:1280,height:800}});
  try {
    await secondary.addInitScript(() => localStorage.setItem('vtt-quality','low'));
    await secondary.route('**/*',route => new URL(route.request().url()).origin===origin ? route.continue() : route.abort());
    const player = await secondary.newPage();
    const errors = [];
    player.on('pageerror',e=>errors.push(e.message));
    await player.goto(origin+'/dnd/vtt/?__start_as=cal');
    player.setDefaultTimeout(9000);
    await wait(player,[false,false]);
    await ready(player);
    await checkTurn(player);
    if (process.env.TABLE_CHECK_SHOTS) await player.screenshot({path:process.env.TABLE_CHECK_SHOTS+'/player-playing.png'});
    if (process.env.TABLE_CHECK_SHOTS) await page.screenshot({path:process.env.TABLE_CHECK_SHOTS+'/gm-playing.png'});
    assert.ok(await frame.locator('#te-top [data-party-tokens]').evaluate(pool=>{
      const rect = pool.getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth && rect.width > 0;
    }), 'Hero Tokens fit on The Table');
    const pip = f=>f.locator('[data-party-tokens] button').first();
    await frame.locator('#te-top [data-party-tokens] button').first().click();
    await frame.locator('[data-cancel-hero-token]').click();
    await wait(frame,[false,false]);
    await pip(player).click();
    assert.match(await player.locator('.vtt-character-token-confirmation').textContent(),/agree to use/);
    await player.locator('[data-confirm-hero-token]').click();
    await wait(player,[true,false]);
    await wait(frame,[true,false]);
    const sheet = origin+'/dnd/character_sheet/handler.php';
    const read = async () => (await player.request.get(sheet+'?action=sync-hero-tokens&character=cal')).json();
    assert.deepEqual((await read()).heroTokens,[true,false]);
    await pip(frame).click();
    assert.match(await frame.locator('.vtt-character-token-confirmation').textContent(),/agree to restore/);
    await frame.locator('[data-confirm-hero-token]').click();
    await wait(frame,[false,false]);
    await wait(player,[false,false]);
    const spend = () => player.request.post(sheet,{form:{action:'sync-hero-tokens',character:'cal',tokenIndex:'1',tokenState:'1'}});
    const results = await Promise.all([spend(),spend()].map(async req => (await req).json()));
    assert.equal(results.filter(x=>x.alreadySet).length,1);
    await wait(frame,[false,true]);
    await wait(player,[false,true]);
    const card = await secondary.newPage();
    card.setDefaultTimeout(12000);
    card.on('pageerror',e=>errors.push(e.message));
    await card.goto(origin+'/dnd/character_sheet/index.php?character=cal');
    const sheetPip = card.locator('[data-character-hero-token="1"]');
    await card.locator('[data-character-hero-token="1"].is-spent').waitFor();
    await sheetPip.click();
    await card.getByText('Does everyone agree to restore a hero token?').waitFor();
    await card.getByRole('button',{name:'Yes',exact:true}).click();
    await card.locator('[data-character-hero-token="1"].is-ready').waitFor();
    await wait(frame,[false,false]);
    await wait(player,[false,false]);
    await pip(player).click();
    await player.locator('[data-confirm-hero-token]').click();
    await card.locator('[data-character-hero-token="0"].is-spent').waitFor();
    await card.close();
    await wait(frame,[true,false]);
    console.log('Confirmed player spend, GM restore, cancellation, simultaneous writes and two-way sheet sync');
    const door = (f,id)=>f.locator('.wall-portal[data-portal-id="'+id+'"]');
    if (process.env.TABLE_CHECK_SHOTS) await player.screenshot({path:process.env.TABLE_CHECK_SHOTS+'/player-doors.png'});
    assert.equal(await door(player,'secret').count(),0);
    await door(player,'locked').click({timeout:10000});
    assert.equal(await door(player,'locked').getAttribute('data-open'),'false');
    const toggle = async (id,open) => {
      const control = door(frame,id);
      await control.click({timeout:12000});
      await frame.waitForFunction(({id,open}) => {
        const list=window.terrainContext().state.boardState.sceneState.sample.environment.walls.value.segments;
        const d=list.find(s=>s.id===id);
        return !!d && !!d.open===open && !d.locked && !window.wallPrototype.saving;
      },{id,open},{timeout:13000});
      assert.equal(await control.getAttribute('data-open'),String(open));
    };
    await toggle('locked',true);
    await player.locator('.wall-portal[data-portal-id="locked"][data-open="true"]').waitFor({timeout:18000});
    await toggle('secret',true);
    await player.locator('.wall-portal[data-portal-id="secret"][data-open="true"]').waitFor({timeout:18000});
    await toggle('secret',false);
    await door(player,'secret').waitFor({state:'detached',timeout:18000});
    assert.deepEqual(errors,[]);
    console.log('Player cannot unlock, GM unlocked regular and secret doors by pointer and closed the secret again');
    await frame.evaluate(() => {
      window.moveReply=window.VTTBoardCallbacks.requestHeroMove({moves:[{placementId:'hero',distance:3,verb:'shift'}],
        abilityName:'Smoke Bomb',sourceName:'Vesper'});
    });
    await frame.locator('.vtt-hero-move-popup[data-placement-id="hero"]').waitFor();
    await player.locator('[data-hero-move-skip]').click({timeout:16000});
    await frame.locator('.vtt-hero-move-popup').waitFor({state:'detached',timeout:15000});
    const reply=await frame.evaluate(()=>window.moveReply);
    assert.equal(reply.results[0].moved,false);
    console.log('Affected player received the GM shift prompt and declined');
    const vision = await page.request.post(origin+'/dnd/vtt/api/v2/vision.php',{data:{on:true,look:'Grey'}});
    assert.equal((await vision.json()).vision?.on, true);
    await player.waitForFunction(()=>window.vttSightTest?.viewerIds?.includes('hero'),null,{timeout:15000});
    await frame.evaluate(() => {
      window.moveReply=window.VTTBoardCallbacks.requestHeroMove({moves:[{placementId:'renamed',distance:3,verb:'shift'}],
        abilityName:'Smoke Bomb',sourceName:'Vesper'});
    });
    await frame.locator('.vtt-hero-move-popup[data-placement-id="renamed"]').waitFor();
    await player.waitForFunction(()=>!!window.vtt3dRenderer.getContext().placements
      .find(p=>p.id==='renamed' && p.canMove && p.pendingMove),null,{timeout:18000});
    assert.equal(await player.locator('.vtt-hero-move-popup').count(),0,'Cal can move Pippa but cannot answer for her');
    await player.goto(origin+'/dnd/vtt/?__start_as=player6');
    await ready(player);
    await player.waitForFunction(()=>window.vttSightTest?.viewerIds?.includes('renamed'),null,{timeout:15000});
    assert.deepEqual(await player.evaluate(()=>window.vttSightTest.viewerIds),['renamed']);
    await player.locator('.vtt-hero-move-popup[data-placement-id="renamed"] [data-hero-move-skip]').click();
    await frame.locator('.vtt-hero-move-popup').waitFor({state:'detached',timeout:15000});
    assert.equal((await frame.evaluate(()=>window.moveReply)).results[0].moved,false);
    assert.deepEqual(errors,[]);
    console.log('The renamed player sees through her own hero and receives the decision that Cal did not');
    // Make the model arrive after the aura record. No camera or token move
    // should be necessary before either viewer sees the vines.
    let downloads=0;
    await player.route('**/thorn-vines.glb*',async route=>{
      assert.equal(new URL(route.request().url()).origin,origin);
      downloads++;
      await new Promise(resolve=>setTimeout(resolve,450));
      await route.continue();
    });
    const field = enabled => frame.evaluate(on => window.VTTBoardCallbacks.setAura({
      placementId:'renamed', enabled:on, radius:1, automation:{
        abilityName:'Null Field',sourceId:'renamed',potency:{occupants:-1},autoOn:'combatStart',
      },
    }),enabled);
    const vines = (f, visible) => f.waitForFunction(expected=>{
      const root=window.vtt3d.view.scene.getObjectByName('vtt-thorn-vines');
      return root?.children.some(child=>child.userData.thornRig && child.children.length>0)===expected;
    },visible,{timeout:18000});
    assert.equal((await field(true)).enabled,true);
    await Promise.all([vines(frame,true),vines(player,true)]);
    assert.equal(downloads,1);
    assert.equal((await field(false)).enabled,false);
    await Promise.all([vines(frame,false),vines(player,false)]);
    assert.deepEqual(errors,[]);
    console.log('Delayed thorn model arrived on a stationary board and the aura cleared on both browsers');
    await frame.evaluate(() => {
      window.moveReply=window.VTTBoardCallbacks.requestHeroMove({moves:[{placementId:'new-hero',distance:3,verb:'shift'}],
        abilityName:'Smoke Bomb',sourceName:'Vesper'});
    });
    await frame.locator('.vtt-hero-move-popup[data-placement-id="new-hero"]').waitFor();
    await player.waitForFunction(()=>window.vtt3dRenderer.getContext().placements
      .some(p=>p.id==='new-hero' && p.canMove && p.pendingMove),null,{timeout:18000});
    assert.equal(await player.locator('.vtt-hero-move-popup').count(),0,'Pippa can move Kai but cannot answer for Kai');
    await player.goto(origin+'/dnd/vtt/?__start_as=player7');
    await ready(player);
    await player.waitForFunction(()=>window.vttSightTest?.viewerIds?.includes('new-hero'),null,{timeout:15000});
    assert.deepEqual(await player.evaluate(()=>window.vttSightTest.viewerIds),['new-hero']);
    await player.locator('.vtt-hero-move-popup[data-placement-id="new-hero"] [data-hero-move-skip]').click();
    await frame.locator('.vtt-hero-move-popup').waitFor({state:'detached',timeout:15000});
    assert.equal((await frame.evaluate(()=>window.moveReply)).results[0].moved,false);
    assert.deepEqual(errors,[]);
    console.log('Newly allocated player got their own vision and shift decision while shared movement stayed on');
  } finally { await secondary.close(); }
  // Use the regular Table toolbar and its actual material selector.
  const mark = page.locator('[data-rtool="mark"]');
  await (await mark.isVisible() ? mark : frame.locator('#te-strip [data-tool="mark"]')).click();
  await frame.locator('[data-m="templates"]').click();
  await frame.locator('[data-template="wall"]').click({timeout:7000});
  const strength=frame.locator('#vtt-wall-stamina');
  if (process.env.TABLE_CHECK_SHOTS) await page.screenshot({path:process.env.TABLE_CHECK_SHOTS+'/wall-menu.png'});
  for (const [material,value] of Object.entries({wood:3,stone:6,glass:1,metal:9,ice:1,dirt:3,fire:null})) {
    await frame.selectOption('#vtt-wall-material', material);
    await frame.locator('.vtt-wall-material__choice span').evaluate(async swatch => {
      const image = new Image();
      image.src = getComputedStyle(swatch).backgroundImage.slice(5,-2);
      await image.decode();
    });
    assert.equal(await strength.isDisabled(), value===null);
    if (value!==null) assert.equal(await strength.getAttribute('placeholder'),String(value));
  }
  console.log('Table wall materials, Stamina and nonbreakable fire passed');
  await frame.selectOption('#vtt-wall-material', 'glass');
  await frame.locator('#vtt-template-field-squares').fill('1');
  await strength.fill('11');
  await frame.locator('.vtt-template-menu__confirm').click();
  const point = await frame.evaluate(() => {
    const q = window.vtt3d.view.project({x:10.5,y:8.5,z:0});
    const rect = window.vtt3dRenderer.canvas.getBoundingClientRect();
    return { x:rect.left+q.x, y:rect.top+q.y };
  });
  const box = await page.locator('iframe[title="Map"]').boundingBox();
  const saved = page.waitForResponse(r => r.url().endsWith('/commands.php') &&
    r.request().postDataJSON()?.type==='template.upsert', { timeout:15000 });
  await page.mouse.click(box.x+point.x, box.y+point.y);
  assert.equal((await saved).status(),200);
  const response = await page.request.get(origin+'/dnd/vtt/api/v2/snapshot.php');
  const templates = (await response.json()).snapshot.state.templates.sample;
  const wall = Object.values(templates).find(t => t.type==='wall');
  assert.deepEqual([wall.wallColor,wall.wallType,wall.wallStamina,wall.squares.length], ['glass','glass',11,1]);
  console.log('A real 3D pointer placement persisted the glass material and custom Stamina');
}
