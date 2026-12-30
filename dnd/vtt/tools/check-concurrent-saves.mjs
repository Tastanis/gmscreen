import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { waitForBrowserState } from './wait-for-browser-state.cjs';

// Called only inside the page-start runner's disposable checkout. Use the
// regular placement store, UI and command endpoint. No live routes or push.
export function seedSaveCheck(site, php, extensions, env, { combat = false, mapLevels, walls, extraPlacements = [] } = {}) {
  assert.ok(path.basename(site).startsWith('vtt-pages-start-'));
  assert.equal(env.VTT_SYNC_V2_DATABASE, path.join(site, 'concurrent-saves.sqlite'));
  assert.equal(existsSync(env.VTT_SYNC_V2_DATABASE), false);
  const map = { id: 'sample', name: 'Concurrency', playerVisible: true,
    mapUrl: '/dnd/strixhaven/map3d/images/torus-hall.webp',
    grid: { size: 52, visible: true, offsetX: 0, offsetY: 0 } };
  const storage = path.join(site, 'dnd/vtt/storage');
  mkdirSync(storage, { recursive: true });
  // The disk catalog uses "scenes". The API returns that array as "items".
  // Writing the response shape here drops the scene on the GM's first refresh.
  writeFileSync(path.join(storage, 'scenes.json'), JSON.stringify({ folders: [], scenes: [map] }));
  const sheets = path.join(site, 'dnd/character_sheet/data');
  mkdirSync(sheets, { recursive: true });
  writeFileSync(path.join(sheets, 'character_sheets.json'), JSON.stringify({
    cal: { hero: { name: 'Cal', vitals: { currentStamina: 20, staminaMax: 30, tempStamina: 4 } } },
  }));
  const board = {
    activeSceneId: map.id, playerActiveSceneId: map.id, mapUrl: map.mapUrl, playerMapUrl: map.mapUrl,
    sceneState: { sample: { grid: map.grid, mapLevels } },
    placements: { sample: [{
      id: 'target', name: 'Target', team: 'enemy', levelId: 'level-0', column: 8, row: 6, width: 1, height: 1,
      imageUrl: '/dnd/vtt/board3d/assets/textures/stone-diff.jpg', hp: { current: '20', max: '30' }, tempStamina: 0,
    }, {
      id: 'hero', name: 'Masked hero', team: 'ally', profileId: 'cal', primaryPc: true,
      levelId: 'level-0', column: 8, row: 8, width: 1, height: 1,
      imageUrl: '/dnd/vtt/board3d/assets/textures/stone-diff.jpg', hp: { current: '20', max: '30' }, tempStamina: 4,
    }, ...extraPlacements] },
  };
  if (combat) board.sceneState.sample.combat = {
    active: true, activeCombatantId: 'hero', round: 3, sequence: 2, updatedAt: Date.now(),
    startingTeam: 'ally', currentTeam: 'ally', encounterId: 'test-encounter',
  };
  const seed = spawnSync(php, [...extensions, '-r', `
    require 'dnd/vtt/lib/SyncV2Store.php';
    $store = new SyncV2Store(getenv('VTT_SYNC_V2_DATABASE'));
    $board = json_decode(stream_get_contents(STDIN), true, 512, JSON_THROW_ON_ERROR);
    $store->migrateLegacyPlacements($board);
    $store->migrateLegacyBoardDomains($board);
    if (isset($board['walls'])) {
      $s = $store->getSnapshot();
      $store->acceptBoardDomainCommand(['type'=>'environment.set','sceneId'=>'sample','operationId'=>'test-walls',
        'baseRevision'=>$s['revision'],'entityRevision'=>$s['state']['sceneConfig']['sample']['_revision'],
        'payload'=>['field'=>'walls','expectedRevision'=>0,'value'=>$board['walls']]], 'GM', true);
    }
    if (isset($board['sceneState']['sample']['combat'])) $store->migrateLegacyCombat($board);
  `], { cwd: site, env, input: JSON.stringify({ ...board, walls }), encoding: 'utf8' });
  assert.equal(seed.status, 0, seed.stderr || seed.stdout);
}

// Two concurrent linked-hero hits. Hold the first accepted response until the second
// save is confirmed. Also allow testing the legacy independent sheet adapter.
async function checkHeroHits(pages) {
  const commands = '**/api/v2/commands.php', sheets = '**/character_sheet/handler.php*';
  const legacy = process.env.VTT_TEST_LEGACY_SHEET === '1';
  const statuses = [], writes = new Set(), settled = [];
  let clicked, posted, arrived = 0;
  const barrier = new Promise(resolve => { clicked = resolve; });
  const laterHit = new Promise(resolve => { posted = resolve; });
  const release = setTimeout(() => { clicked(); posted(); }, 14000);
  const hit = request => request.postDataJSON()?.payload?.actions?.some(a => a.placementId === 'hero');
  try {
    await Promise.all(pages.map(async page => {
      if (!await page.locator('.vtt-damage-heal__input').isVisible()) await page.click('#vtt-damage-heal-btn');
      await page.fill('.vtt-damage-heal__input', '3');
      await page.locator('.vtt-damage-heal__actions .btn--danger').click();
      await page.route(commands, async route => {
        if (hit(route.request())) {
          if (++arrived === 2) clicked();
          await barrier;
          const request = route.request().postDataJSON();
          if (legacy) delete request.payload.staminaHero;
          // A matching event from the recovery poll can confirm the save and
          // abort the browser's pending POST while we hold its reply. Count
          // every server result before the delay, including conflicts/retries.
          const response = await route.fetch(legacy ? { postData: JSON.stringify(request) } : {});
          statuses.push(response.status());
          if (!legacy && response.status() === 200) {
            const result = await response.json();
            settled.push({ id: request.operationId, hero: request.payload.staminaHero, confirmed: result.event?.payload?.sheetSettled });
            if (settled.length === 1) await laterHit;
            else posted();
          }
          return route.fulfill({ response });
        }
        return route.continue();
      });
      await page.route(sheets, async route => {
        const body = new URLSearchParams(route.request().postData() || '');
        if (body.get('action') !== 'sync-stamina') return route.continue();
        writes.add(body.get('operationId'));
        if (body.get('tempDelta') === '-3') await laterHit;
        const response = await route.fetch();
        await route.fulfill({ response });
        if (body.get('delta') === '-2') posted();
      });
    }));
    await Promise.all(pages.map(page => page.locator('#vtt-token-layer [data-placement-id="hero"]').click()));
    await waitForBrowserState(pages[0], async () => {
      const party = await (await fetch('/dnd/character_sheet/handler.php?action=party-vitals')).json();
      return Number(party.party?.cal?.currentStamina) === 18 && Number(party.party.cal.tempStamina) === 0;
    }, null, { timeout: 20000, interval: 300 });
    // Allow the 3s settling period and at least one Director poll.
    await pages[0].waitForTimeout(4500);
    for (const page of pages) {
      await waitForBrowserState(page, async () => {
        const { getState } = await import('/dnd/vtt/assets/js/state/store.js');
        const token = getState().boardState.placements.sample.find(p => p.id === 'hero');
        return Number(token.hp.current) === 18 && !Number(token.tempStamina);
      }, null, { timeout: 10000 });
      assert.equal(await page.locator('[data-save-feedback]').isVisible(), false);
    }
    const response = await pages[0].request.get(new URL('/dnd/vtt/api/v2/snapshot.php', pages[0].url()).href);
    const token = (await response.json()).snapshot.state.placements.sample.hero;
    assert.deepEqual([Number(token.hp.current), Number(token.tempStamina) || 0], [18, 0]);
    assert.deepEqual(statuses.sort(), [200, 200, 409], 'No compensating write of an intermediate sheet total');
    if (legacy) {
      assert.equal(writes.size, 2);
      assert.ok(!writes.has(null));
    } else {
      assert.equal(writes.size, 0, 'a combined save should never post another sheet delta');
      assert.equal(settled.length, 2);
      assert.equal(new Set(settled.map(save => save.id)).size, 2);
      assert.ok(settled.every(save => save.id && save.hero === 'cal' && save.confirmed === true));
    }
  } finally {
    clearTimeout(release);
    clicked();
    posted();
    for (const page of pages) {
      await page.unroute(commands);
      await page.unroute(sheets);
    }
  }
}

// Both windows render a real 3D board. Use the site's low graphics setting
// in these disposable contexts so software rendering doesn't starve the clicks.
export function configureSaveContext(context) {
  return context.addInitScript(() => localStorage.setItem('vtt-quality', 'low'));
}

export async function checkConcurrentSaves(first) {
  const origin = new URL(first.url()).origin;
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  const second = await first.context().browser().newContext({ viewport: first.viewportSize() });
  const events = [], errors = [];
  const match = '**/api/v2/commands.php';
  const isHit = request => request.postDataJSON()?.payload?.actions?.some(a => a.placementId === 'target' && a.patch?.hp);
  const target = page => page.locator('#vtt-token-layer [data-placement-id="target"]');
  const readHp = async () => {
    const response = await first.request.get(origin + '/dnd/vtt/api/v2/snapshot.php');
    assert.equal(response.status(), 200);
    return Number((await response.json()).snapshot.state.placements.sample.target.hp.current);
  };
  let release, timer;
  const barrier = new Promise(resolve => { release = resolve; });
  try {
    await configureSaveContext(second);
    await second.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const other = await second.newPage();
    other.on('pageerror', error => errors.push(error.message));
    await other.goto(first.url());
    const pages = [first, other];
    let arrived = 0;
    await Promise.all(pages.map(async page => {
      await page.waitForFunction(() => document.documentElement.dataset.vttStarted === '1' && window.vtt3dRenderer?.ready);
      await target(page).waitFor();
      await page.click('#vtt-damage-heal-btn');
      await page.fill('.vtt-damage-heal__input', '5');
      await page.locator('.vtt-damage-heal__actions .btn--danger').click();
      page.on('response', response => {
        if (response.url().endsWith('/commands.php') && isHit(response.request())) events.push(response.status());
      });
      await page.route(match, async route => {
        if (isHit(route.request())) {
          // Both people clicked before either server response. Do not rely on timing.
          if (++arrived === 2) release();
          await barrier;
        }
        return route.continue();
      });
    }));
    assert.equal(await readHp(), 20);
    timer = setTimeout(release, 8000);
    await Promise.all(pages.map(page => target(page).click()));
    await Promise.all(pages.map(page => waitForBrowserState(page, async () => {
      const { getState } = await import('/dnd/vtt/assets/js/state/store.js');
      return Number(getState().boardState.placements.sample.find(p => p.id === 'target')?.hp?.current) === 10;
    }, null, { timeout: 20000 })));
    assert.deepEqual(events.slice().sort(), [200, 200, 409], 'One collision, two accepted changes');
    assert.equal(await readHp(), 10, 'Both hits persisted');
    for (const page of pages) {
      await page.unroute(match);
      assert.equal(await page.locator('[data-save-feedback]').isVisible(), false, 'Recovered conflict left no warning');
    }

    await checkHeroHits(pages);

    // A failure that cannot be reconciled must remain visible until dismissed.
    await first.route(match, route => isHit(route.request())
      ? route.fulfill({ status: 503, json: { success: false, error: 'Simulated outage' } }) : route.continue());
    await target(first).click();
    const issue = first.locator('[data-save-feedback][data-has-failure="true"]');
    await issue.waitFor({ timeout: 10000 });
    await first.unroute(match);
    await issue.locator('summary').click();
    assert.match(await issue.innerText(), /Simulated outage/);
    await issue.locator('[data-dismiss-save-issues]').click();
    await issue.waitFor({state: 'hidden'});
    assert.equal(await readHp(), 10);
    assert.deepEqual(errors, []);
  } finally {
    clearTimeout(timer);
    release();
    await second.close();
  }
}
