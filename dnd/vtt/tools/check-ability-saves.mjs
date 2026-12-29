import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { configureSaveContext } from './check-concurrent-saves.mjs';

// Only called by pages-start.test.mjs, with a throwaway scene and PHP database.
// Run this separately from the regular startup test to keep its time budget.
export async function checkAbilitySaves(gm) {
  const origin = new URL(gm.url()).origin;
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  const context = await gm.context().browser().newContext({ viewport: gm.viewportSize(), serviceWorkers: 'block' });
  const errors = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const ready = page => page.waitForFunction(() => window.vtt3dRenderer?.ready &&
    window.VTTBoardCallbacks?.combatClock().round === 3 && !!window.VTTBoardCallbacks.getPlacementById('hero'));
  const ask = question => gm.evaluate(question => {
    window.testAnswer = null;
    window.VTTBoardCallbacks.askTokenOwner({
      placementId: 'hero', sourcePlacement: { id: 'target' }, question,
      choices: ['First choice', 'Second choice', 'Third choice'],
    }).then(answer => { window.testAnswer = answer; });
  }, question);
  const result = async () => {
    await gm.waitForFunction(() => !!window.testAnswer);
    return gm.evaluate(() => window.testAnswer);
  };
  const defend = JSON.parse(readFileSync(new URL('../../character_sheet/ability-automation/universal-actions.json', import.meta.url))).actions.find(a => a.name === 'Defend');
  const inspect = async page => {
    await page.waitForFunction(() => window.VTTBoardCallbacks.getPlacementById('target').conditions?.length === 2);
    const effects = await page.evaluate(() => window.VTTBoardCallbacks.getPlacementById('target').conditions.map(c => c.rider?.modifier));
    assert.deepEqual(effects.sort(), ['doubleBane', 'doubleEdge']);
    await page.waitForFunction(() => window.VTTBoardCallbacks.getAbilityLog('hero').some(e => e.catalogId === 'elementalist-1-4'));
    const ids = await page.evaluate(async () => (await window.VTTBoardCallbacks.getRecordedStrikes()).map(e => e.catalogId));
    assert.deepEqual(ids, ['elementalist-1-4']);
  };
  try {
    await configureSaveContext(context);
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const player = await context.newPage();
    player.on('pageerror', e => errors.push(e.message));
    player.on('response', r => {
      if (r.status() >= 400 && r.status() !== 409 && ['fetch', 'xhr', 'script'].includes(r.request().resourceType())) errors.push(r.status() + ' ' + r.url());
    });
    await player.goto(origin + '/dnd/vtt/?__start_as=cal');
    await Promise.all([ready(gm), ready(player)]);
    await gm.evaluate(action => {
      const b = window.VTTBoardCallbacks;
      window.AbilityAutomationRunner.open({ ...b, hero: { name: 'Target', stats: {} }, sourcePlacement: b.getPlacementById('target'),
        action, automation: action.automation, actionType: 'mains' });
    }, defend);
    await player.waitForFunction(() => window.VTTBoardCallbacks.getPlacementById('target').conditions?.length === 2);
    assert.ok(await gm.evaluate(() => window.VTTBoardCallbacks.recordAbilityUse({
      name: 'Hurl Element', catalogId: 'elementalist-1-4', actionId: 'elementalist-1-4', sourceId: 'hero',
      targets: ['target'], cost: '0', kind: 'main', keywords: ['Strike', 'Magic'],
    })));
    await inspect(player);

    // Click while the earlier "I have opened this" receipt is still in flight.
    let claimHeld = false;
    await player.route('**/api/v2/commands.php', async route => {
      const edits = route.request().postDataJSON()?.payload?.actions || [];
      if (!claimHeld && edits.some(a => a.patch?.pendingHeroResourcePrompts?.some(p => p.claimedBy))) {
        claimHeld = true;
        await gate;
      }
      return route.continue();
    });
    await ask('Choose an effect');
    const option = player.getByText('Second choice', { exact: true });
    await option.waitFor();
    await player.waitForFunction(() => !window.vttPopupAttention?.isHolding());
    await option.click();
    await option.waitFor({ state: 'hidden' });
    assert.ok(claimHeld);
    release();
    assert.deepEqual(await result(), { routed: true, answer: true, choice: 'option-1', by: 'cal' });

    await ask('Let the GM answer');
    await option.waitFor();
    await gm.bringToFront();
    await gm.waitForFunction(() => !window.vttPopupAttention?.isHolding());
    await gm.getByText('Answer it myself', { exact: true }).click();
    assert.equal((await result()).reason, 'asker');
    await option.waitFor({ state: 'hidden' });
    for (const page of [gm, player]) {
      await page.reload();
      await ready(page);
      await inspect(page);
      const [pending, answers] = await page.evaluate(() => {
        const hero = window.VTTBoardCallbacks.getPlacementById('hero');
        return [hero.pendingHeroResourcePrompts?.length || 0, Object.values(hero.questionAnswers || {}).map(a => a.choice)];
      });
      assert.equal(pending, 0);
      assert.deepEqual(answers, ['option-1']);
    }
    try {
      await checkFieldChoices(gm, player);
    } catch (error) {
      const state = await gm.evaluate(() => ({
        loaded: window.VTTUniversalActions?.loaded, malice: window.MaliceTracker?.get(),
        clock: window.VTTBoardCallbacks.combatClock(),
        turn: ['hero','target'].find(id => window.VTTBoardCallbacks.isTurnOf(id)),
        counters: window.VTTBoardCallbacks.getPlacementById('target')?.counters,
        dialogs: Array.from(document.querySelectorAll('[role=dialog]'), e => e.offsetWidth ? e.innerText?.slice(0,140) : null).filter(Boolean),
        notices: Array.from(document.querySelectorAll('.vtt-condition-banner'), e => e.innerText),
      }));
      throw new Error('Encounter choices failed. ' + error.stack + ' ' + JSON.stringify(state));
    }
    assert.deepEqual(errors, []);
  } catch (error) {
    throw new Error(error.stack + (errors.length ? '\nPlayer page errors: ' + errors.slice(0,3).join(', ') : ''));
  } finally {
    release();
    await context.close();
  }
}

// Exercise an encounter effect through the monster runner, canonical combat
// transitions and actual buttons. The GM alone should get one offer each time.
async function checkFieldChoices(gm, player) {
  gm.setDefaultTimeout(12000);
  const library = JSON.parse(readFileSync(new URL('../../character_sheet/ability-automation/monster-library.json', import.meta.url)));
  const automation = library['werewolf-level-3-solo'].malice.Moonfall.automation;
  const move = page => page.getByRole('button', { name:'Extra move', exact:true });
  const gain = page => page.getByRole('button', { name:'Gain 2 Rage', exact:true });
  const turn = async id => {
    const result = await gm.evaluate(placementId => window.VTTBoardCallbacks.startTurn({
      placementId, condition:'any', preflightAccepted:true,
    }), id);
    assert.equal(result.started, true, JSON.stringify(result));
    await gm.waitForFunction(id => window.VTTBoardCallbacks.isTurnOf(id), id);
  };
  await gm.waitForFunction(() => window.VTTUniversalActions?.loaded);
  await gm.bringToFront();
  const spent = await gm.evaluate(automation => {
    const b = window.VTTBoardCallbacks;
    const tracker = window.MaliceTracker;
    tracker.add(10);
    const before = tracker.get();
    const ability = {name:'Moonfall', resource_cost:'10 Malice', automation};
    return window.MonsterAbilityRunner.start({name:'Werewolf'}, ability, 'malice', b.getPlacementById('target'))
      .then(() => before - tracker.get());
  }, automation);
  assert.equal(spent, 10);
  await gm.waitForFunction(() => window.VTTBoardCallbacks.getPlacementById('target').counters?.moonfall === 1);
  await turn('target');
  await move(gm).waitFor();
  assert.equal(await gm.locator('.vtt-condition-banner').filter({hasText:'hiddenEffect'}).count(), 0);
  assert.match(await gm.locator('.vtt-condition-banner').filter({has:move(gm)}).innerText(), /GM decides/);
  assert.equal(await move(player).count(), 0);
  await gm.waitForFunction(() => !window.vttPopupAttention?.isHolding());
  await move(gm).click();
  await gm.waitForFunction(() => window.VTTBoardCallbacks.getPlacementById('target').counters?.['extra move action'] === 1);
  // The Rage save is still in flight as the GM starts another turn. Hold
  // its outbound request until that switch has actually reached the board.
  let release, held;
  const delayed = new Promise(resolve => { release = resolve; });
  const inFlight = new Promise(resolve => { held = resolve; });
  let intercepted = false;
  await gm.route('**/api/v2/commands.php', async route => {
    const edits = route.request().postDataJSON()?.payload?.actions || [];
    if (!intercepted && edits.some(e => e.patch?.counters?.['accursed-rage'] === 1)) {
      intercepted = true;
      held();
      await delayed;
    }
    return route.continue();
  });
  const give = gm.evaluate(() => window.VTTBoardCallbacks.changeCounter({placementId:'target', name:'accursed-rage', amount:1}));
  try {
    await Promise.race([inFlight, give]);
    assert.ok(intercepted, 'the counter must be saved');
    await turn('hero');
  } finally {
    release();
  }
  const result = await give;
  assert.equal(result.value,1, JSON.stringify(result));
  await gain(gm).waitFor();
  assert.equal(await gain(player).count(), 0);
  await gm.waitForFunction(() => !window.vttPopupAttention?.isHolding());
  await gain(gm).click();
  await gm.waitForFunction(() => window.VTTBoardCallbacks.getPlacementById('target').counters?.['accursed-rage'] === 3);
  const counters = await gm.evaluate(() => window.VTTBoardCallbacks.getPlacementById('target').counters);
  assert.deepEqual(counters, {moonfall:1, 'accursed-rage':3});
  await gm.reload();
  await gm.waitForFunction(() => window.VTTBoardCallbacks?.isTurnOf('hero'));
  assert.deepEqual(await gm.evaluate(() => window.VTTBoardCallbacks.getPlacementById('target').counters), counters);
  assert.equal(await gain(gm).count(),0);
  assert.equal(await move(gm).count(),0);
}
