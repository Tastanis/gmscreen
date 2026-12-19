const { waitForBrowserState } = require('./wait-for-browser-state.cjs');
const { frameStairs, dragToCell, addBalcony } = require('./floor-gestures.cjs');
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const origin = 'http://127.0.0.1:8129';
(async () => {
  const manifest = await fetch(origin + '/diagnostic-manifest.json').then(r => r.json());
  assert.equal(manifest.test_fixture, 'floor-regression');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  try {
    async function client(user) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      page.setDefaultTimeout(30000);
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      await page.goto(origin + '/test-login.php?user=' + user);
      await page.waitForFunction(() => document.querySelector('#vtt-map-image')?.naturalWidth > 0);
      return page;
    }
    const gm = await client('GM');
    const sceneId = manifest.test_scene_id;
    // The 3D toolbar displays local viewing height. Check the actual floor
    // being followed separately from the height the camera is inspecting.
    const floor = page => page.evaluate(() => window.terrainContext()?.levelId);
    const onFloor = (page, id) => page.waitForFunction(id => window.terrainContext()?.levelId === id, id);
    const center = async () => {
      const button = pc.getByRole('button', { name: 'Center on my token', exact: true });
      await button.click();
      await pc.waitForFunction(() => !document.querySelector('[data-action="return-token-floor"]')?.disabled);
    };
    const snapshot = async () => (await (await gm.request.get(origin + '/dnd/vtt/api/v2/snapshot.php')).json()).snapshot;
    let initial = await snapshot();
    await addBalcony(gm.request, origin, sceneId, initial);
    initial = await snapshot();
    const original = initial.state.placements[sceneId]['floor-cal'];
    const response = await gm.request.post(origin + '/dnd/vtt/api/v2/commands.php', { data: {
      type: 'placement.batch', operationId: 'primary-browser-setup', baseRevision: initial.revision,
      payload: { actions: [
        {kind:'patch',sceneId,placementId:'floor-cal',entityRevision:original._entityRevision,patch:{column:10,primaryPc:false}},
        {kind:'add',sceneId,placementId:'primary-copy',placement:{...original,id:'primary-copy',column:2,primaryPc:false}}
      ] }
    } });
    assert.equal(response.status(), 200);
    const pc = await client('cal'), other = await client('sharon');
    const token = id => `#vtt-token-layer [data-placement-id="${id}"]`;
    await gm.locator(token('primary-copy')).waitFor();
    await frameStairs(gm);
    async function choose(id) {
      await gm.locator(token(id)).click({button:'right'});
      const checkbox = gm.locator('[data-token-primary-pc]');
      await checkbox.waitFor();
      assert.equal(await checkbox.isChecked(), false, id + ' should be available for selection');
      const [result] = await Promise.all([
        gm.waitForResponse(r => r.url().endsWith('/commands.php') && r.request().postDataJSON()?.payload?.actions?.some(a => a.placementId === id && a.patch?.primaryPc)),
        checkbox.check()
      ]);
      assert.equal(result.status(), 200, await result.text());
      await gm.waitForFunction(() => !document.querySelector('[data-token-primary-pc]')?.disabled);
      await gm.keyboard.press('Escape');
    }
    await choose('floor-cal');
    const beforeSwitch = (await snapshot()).revision;
    await choose('primary-copy');
    const switched = await snapshot();
    assert.equal(switched.revision, beforeSwitch + 1);
    assert.equal(switched.state.placements[sceneId]['floor-cal'].primaryPc, false);
    assert.equal(switched.state.placements[sceneId]['primary-copy'].primaryPc, true);
    await gm.reload();
    await frameStairs(gm);
    await gm.locator(token('primary-copy')).click({button:'right'});
    assert.equal(await gm.locator('[data-token-primary-pc]').isChecked(), true);
    await gm.keyboard.press('Escape');
    await frameStairs(pc);
    await pc.locator(token('primary-copy')).click({button:'right'});
    assert.equal(await pc.locator('[data-token-primary-pc]').count(), 0);
    await pc.keyboard.press('Escape');
    async function drag(column, expectedRow) {
      await frameStairs(pc);
      await dragToCell(pc, pc.locator(token('primary-copy')), column, expectedRow);
      for (let i=0;i<60;i++) {
        const moved = (await snapshot()).state.placements[sceneId]['primary-copy'];
        if (moved.row === expectedRow && moved.column === column) return;
        await new Promise(resolve => setTimeout(resolve,100));
      }
      throw Error('Primary token drag did not save: ' + await pc.locator('#active-scene-status').textContent());
    }
    await pc.getByRole('combobox',{name:'Floor following',exact:true}).selectOption('browse');
    await waitForBrowserState(pc, async sceneId => {
      const {getState} = await import('/dnd/vtt/assets/js/state/store.js');
      return getState().boardState.sceneState[sceneId]?.userLevelState?.cal?.followToken === false;
    }, sceneId);
    await drag(2,3);
    await pc.reload();
    await pc.waitForFunction(()=>document.querySelector('[data-floor-follow-mode]')?.value==='browse');
    await drag(2,5);
    assert.equal(await floor(pc), 'level-0', 'Browse mode does not follow the primary upstairs.');
    await center();
    await onFloor(pc, 'test-upper');
    assert.equal(await pc.getByRole('combobox',{name:'Floor following',exact:true}).inputValue(), 'browse', 'One-time floor return preserves browse mode.');
    await pc.getByRole('combobox',{name:'Floor following',exact:true}).selectOption('follow');
    await waitForBrowserState(pc, async sceneId => {
      const {getState} = await import('/dnd/vtt/assets/js/state/store.js');
      return getState().boardState.sceneState[sceneId]?.userLevelState?.cal?.followToken === true;
    }, sceneId);
    const final = await snapshot();
    assert.equal(final.state.sceneConfig[sceneId].userLevelState.cal.tokenId, 'primary-copy');
    assert.equal(final.state.placements[sceneId]['floor-cal'].levelId, 'level-0');
    assert.equal(await floor(other), 'level-0', 'Another player keeps their own floor.');
    await gm.locator('[data-action="view-map-level-up"]').click();
    await gm.waitForFunction(() => window.gmVision?.playerFloorId === 'test-upper');
    await gm.getByRole('button', { name: 'Show players this floor', exact: true }).click();
    await onFloor(other, 'test-upper');
    async function hidden(value) {
      const current = await snapshot();
      const response = await gm.request.post(origin + '/dnd/vtt/api/v2/commands.php', {data:{
        type:'placement.batch',operationId:`primary-browser-hidden-${value}`,baseRevision:current.revision,
        payload:{actions:[{kind:'patch',sceneId,placementId:'primary-copy',entityRevision:current.state.placements[sceneId]['primary-copy']._entityRevision,patch:{hidden:value}}]}
      }});
      assert.equal(response.status(), 200);
    }
    await hidden(true);
    await waitForBrowserState(pc, async sceneId => {
      const {getState} = await import('/dnd/vtt/assets/js/state/store.js');
      return getState().boardState.sceneState[sceneId]?.pcTokenAssociations?.cal === null;
    }, sceneId);
    await center();
    assert.equal(await floor(pc), 'test-upper', 'Hidden primary does not fall back to base-floor duplicate.');
    const reload = await pc.reload();
    await onFloor(pc, 'test-upper');
    assert.equal((await reload.text()).includes('primary-copy'), false, 'Initial HTML does not reveal the hidden primary ID.');
    await center();
    assert.equal(await floor(pc), 'test-upper');
    await hidden(false);
    await waitForBrowserState(pc, async sceneId => {
      const {getState} = await import('/dnd/vtt/assets/js/state/store.js');
      return getState().boardState.sceneState[sceneId]?.pcTokenAssociations?.cal === 'primary-copy';
    }, sceneId);
    await gm.locator('[data-action="view-map-level-down"]').click();
    await gm.waitForFunction(() => window.gmVision?.playerFloorId === 'level-0');
    await gm.getByRole('button', {name:'Show players this floor',exact:true}).click();
    await onFloor(pc, 'level-0');
    await center();
    await onFloor(pc, 'test-upper');
    assert.deepEqual(errors, []);
    await drag(6,5);
    await onFloor(pc, 'level-0');
    assert.equal((await snapshot()).state.sceneConfig[sceneId].userLevelState.cal.followToken, true, 'Resumed following persists through a fall.');
    await pc.setViewportSize({width:1280,height:720});
    await pc.screenshot({path:'.playwright-mcp/player-floor-follow.png'});
    assert.deepEqual(errors, []);
    console.log('PASS: primary switching, browse/reload/stairs, one-time return, resumed follow/fall, hidden privacy and live reveal.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
