import assert from 'node:assert/strict';

// A disposable stacked map. The upper wall starts on the same line where the
// lower one ends. The table spans two floor tiles, so area alone picks wrong.
export function breakFixture() {
  const rect = (x, y, w, h) => [{ x, y }, { x:x+w, y }, { x:x+w, y:y+h }, { x, y:y+h }];
  const levels = ['deck', 'roof'].map((id,i) => ({
    id, name:id, zIndex:i+1, elevationSquares:2*(i+1), stairs:[], hidden:false,
  }));
  const nodes = [], segments = [];
  function wall(id, x, y, base, props = {}) {
    const a=id+'-a', b=id+'-b';
    nodes.push({id:a,x,y},{id:b,x,y:y+1});
    segments.push({id, a, b, baseMode:'fixed', base, height:2, material:'stone', group:id, ...props});
  }
  wall('low', 13, 10, 0);
  wall('high', 13, 10, 2);
  wall('above', 13, 10, 4);
  wall('door', 12, 9, 2, { interaction:'door', material:'wood' });
  const roofs = ['level-0', 'deck', 'roof'].map((levelId,i) => ({
    id:levelId, levelId, kind:'floor', height:2*i, material:'wood', points:rect(11,9,6,3),
  }));
  const objects = [{ id:'table', kind:'table', label:'Table', levelId:'deck',
    base:2, top:3, material:'metal', points:rect(14.1,10.1,1.8,.8) }];
  return { mapLevels:{ levels }, walls:{ version:1, nodes, segments, roofs, objects } };
}

// Run only through pages-start.test.mjs, which creates a fresh private site,
// fake party and SQLite file. No map is imported into an existing sandbox.
export async function checkBreakModes(page) {
  const url = new URL(page.url());
  assert.equal(url.hostname, '127.0.0.1');
  const host = page.locator('iframe[title="Map"]');
  const frame = await (await host.elementHandle()).contentFrame();
  const ready = () => frame.waitForFunction(() => window.vtt3dRenderer?.ready && window.vttEmbed &&
    window.wallPrototype && !window.wallPrototype.saving &&
    window.terrainContext?.()?.state.boardState.sceneState.sample?.environment?.walls?.value?.roofs?.length === 3,
    null, { timeout:30000 });
  await ready();
  const menu = async () => {
    const rail = page.locator('[data-rtool="edits"]');
    await (await rail.isVisible() ? rail : frame.locator('#te-strip [data-tool="edits"]')).click();
    await frame.locator('[data-m="break"]').waitFor();
  };
  const choose = async mode => {
    const choice = frame.locator('[data-m-break="'+mode+'"]');
    await choice.click();
    assert.equal(await choice.getAttribute('aria-pressed'), 'true');
    assert.equal(await frame.locator('[data-break-mode="'+mode+'"]').getAttribute('aria-pressed'), 'true');
  };
  const strokes = () => frame.evaluate(() => (window.vtt3d.overlays.get('break') || [])
    .map(s => [s.color, Number((s.points[0].z-.02).toFixed(2)), !!s.dash]));
  const hover = async (x,y,z=2) => {
    const screen = await frame.evaluate(p => {
      const q = window.vtt3d.view.project(p), c = window.vtt3dRenderer.canvas.getBoundingClientRect();
      const x=c.x+q.x, y=c.y+q.y, hit=window.vtt3d.clientToMap(x,y);
      return {x,y,hit:hit?.height};
    }, {x,y,z});
    const box = await host.boundingBox();
    await page.mouse.move(box.x+screen.x,box.y+screen.y);
    return screen;
  };
  const saved = async () => {
    const response = await page.request.get(url.origin+'/dnd/vtt/api/v2/snapshot.php');
    assert.equal(response.status(),200);
    const value = (await response.json()).snapshot.state.sceneConfig.sample.environment.walls.value;
    return {
      walls:value.segments.filter(s=>s.broken&&!s.object).map(s=>s.id),
      objects:[...new Set(value.segments.filter(s=>s.broken&&s.object).map(s=>s.object))],
      tiles:value.roofs.flatMap(r=>(r.broken||[]).map(p=>r.id+'@'+p)),
    };
  };
  const change = async (action, expected={}) => {
    const response = page.waitForResponse(r => r.url().endsWith('/commands.php') &&
      r.request().method()==='POST' && r.request().postDataJSON()?.type==='environment.set', {timeout:10000});
    await action();
    assert.equal((await response).status(),200);
    await ready();
    assert.deepEqual(await saved(), { walls:[], objects:[], tiles:[], ...expected });
  };
  const click = async (x,y,expected,z=2) => {
    const screen = await hover(x,y,z);
    try {
      await frame.waitForFunction(() => window.vtt3d.overlays.get('break')?.some(s=>s.color==='#ffffff'),null,{timeout:4000});
      await change(async()=>{await page.mouse.down();await page.mouse.up();},expected);
    } catch (error) {
      throw new Error(`Break at (${x}, ${y}) over height ${screen.hit} failed. ${error.message}`);
    }
  };
  for (let i=0;i<2;i++) await frame.locator('#te-top [data-l="up"]').click();
  await frame.waitForFunction(()=>window.gmVision.height===2 && window.vtt3d.helpers.cutawayHeight===4, null, {timeout:8000});
  await menu();
  await frame.locator('[data-m="break"]').click();
  assert.equal(await frame.locator('[data-m-break="walls"]').getAttribute('aria-pressed'),'true');
  const wallList = await strokes();
  assert.equal(wallList.filter(([c])=>c==='#d0d0d0').length,2);
  assert.equal(wallList.filter(([c])=>c==='#d39a55').length,2,'only the wooden door');
  assert.ok(wallList.some(([c])=>c==='#8fb3e2'),'object is outlined in Walls');
  assert.equal(await frame.locator('#wall-portals button:visible').count(),0);
  await hover(13.06,10.5);
  assert.ok((await strokes()).some(([c])=>c==='#ffffff'));
  await choose('floors');
  const floorList = await strokes();
  assert.ok(!floorList.some(([c])=>['#ffffff','#d0d0d0'].includes(c)), 'no stale hover or walls');
  assert.ok(floorList.some(([c])=>c==='#8fb3e2'),'object is outlined in Floors');
  assert.equal(floorList.filter(([c,z])=>c==='#d39a55' && z===2).length,45,'6 by 3 deck grid');
  assert.equal(await frame.evaluate(()=>window.vtt3d.wallOverlay.length),0);
  await choose('walls');
  await click(12.94,10.5,{walls:['high']});
  await menu(); await choose('floors');
  await click(13.06,10.5,{walls:['high'],tiles:['deck@13,10']});
  await menu(); await choose('walls');
  await click(13.06,10.5,{tiles:['deck@13,10']});
  await menu(); await choose('floors');
  await click(13.5,10.5);
  await click(14.5,10.5,{objects:['table']});
  await menu(); await choose('walls');
  await click(14.5,10.5);
  await click(12,9.5,{walls:['door']});
  await menu();
  await frame.locator('[data-m="edits"]').click();
  await frame.locator('#edits-panel [data-action="terrain-walls"]').click();
  assert.equal((await strokes()).length,0);
  await change(()=>frame.locator('[data-wall-undo]').click());
  await frame.locator('[aria-label="Close walls"]').click();
  await menu(); await frame.locator('[data-m="edits"]').click();
  await frame.locator('[data-break-mode="floors"]').click();
  await frame.locator('[data-action="map-break"]').click();
  await click(12.94,10.5,{tiles:['deck@12,10']});
  // The broken tile, its neighbours and the table are all below this slice.
  // The roof stays above the cutaway until we reach the next story.
  await frame.locator('#te-top [data-l="up"]').click();
  await frame.waitForFunction(()=>window.gmVision.height===3 && !window.vtt3d.overlays.get('break')?.length,
    null,{timeout:8000});
  await frame.locator('#te-top [data-l="up"]').click();
  await frame.waitForFunction(()=>window.gmVision.height===4 && window.vtt3d.overlays.get('break')?.length>0,
    null,{timeout:8000});
  assert.ok((await strokes()).every(([,z,dashed])=>z===4 && !dashed),'only the intact roof should show');
  await click(12.5,10.5,{tiles:['deck@12,10','roof@12,10']},4);
  await click(12.5,10.5,{tiles:['deck@12,10']},4);
  for (let i=0;i<2;i++) await frame.locator('#te-top [data-l="down"]').click();
  await frame.waitForFunction(()=>window.gmVision.height===2 && window.vtt3d.overlays.get('break')?.some(s=>s.dash),
    null,{timeout:8000});
  await menu();
  assert.equal(await frame.locator('[data-m-break="floors"]').getAttribute('aria-pressed'),'true');
  await page.keyboard.press('Escape');
  assert.equal((await strokes()).length,0);
  assert.equal(await frame.locator('[data-action="map-break"]').getAttribute('aria-pressed'),'false');
  assert.equal(await frame.locator('[data-m="break"]').count(),0);
  await frame.locator('#wall-portals [data-portal-id="door"]').waitFor({state:'attached'});
  await page.goto(url.origin+'/dnd/table/?__start_as=cal');
  const player = await (await host.elementHandle()).contentFrame();
  await player.waitForFunction(()=>window.vttEmbed && window.vtt3dRenderer?.ready &&
    window.terrainContext?.()?.isGM===false && document.querySelector('[data-action="map-edits"]')?.hidden,
    null,{timeout:30000});
  assert.equal(await player.locator('[data-tool="edits"], [data-break-mode]:visible, [data-m-break]').count(),0);
  assert.equal(await page.locator('[data-rtool="edits"]:visible').count(),0);
}
