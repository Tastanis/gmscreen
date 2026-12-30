import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkConcurrentSaves, configureSaveContext, seedSaveCheck } from '../../../../tools/check-concurrent-saves.mjs';
import { checkAbilitySaves } from '../../../../tools/check-ability-saves.mjs';
import { breakFixture, checkBreakModes } from '../../../../tools/check-break-modes.mjs';
import { checkMiniEffects, seedMiniEffects } from '../../../../tools/check-mini-effects.mjs';
import { checkTableControls, tableControlsFixture } from '../../../../tools/check-table-controls.mjs';

// Every page is STARTED here, in a real browser with no window, and the test fails if one does not start.
//
// Twice in one night a page would not start and every other test passed, because none of them starts a page:
//  - Build 493: the Director's map page threw "Cannot access 'PARTY_VITALS_INTERVAL_MS' before initialization"
//    part-way through its start-up.
//  - Build 491: the character sheet page came up with its frame and tabs and every pane empty (its script waited
//    at its top level and missed the signal the sheet starts on). It logged nothing at all.
// So "started" is not "no error": each page says when it has finished starting (bootstrap.js sets vttStarted,
// sheet.js sets sheetStarted), and that is what is waited for. An uncaught error on the way fails the test too.
//
// How: the tracked files of dnd/ as they stand in the working folder (and any new code file not yet added) are
// copied to a temporary folder, PHP's own command-line server serves that copy, and Chrome is driven through
// Playwright. Nothing is written in the working folder and nothing outside this machine is asked for. Each page
// gets a server of its own: PHP's server answers one request at a time, and a page left waiting on another
// page's slow request would look like a page that did not start.
//
// Without PHP, Playwright or Chrome it FAILS, saying what is missing: a check that quietly skips itself is how
// this got through. SKIP_PAGE_START_CHECK=1 turns it off for a machine that has none of them.
// It is a heavy check (a browser and a server, about half a minute): on a machine shared with other runs, say
// so before starting the suite.
// When it fails: dnd/vtt/tools/page-start-probe.cjs prints what one page logged and how far it got.

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../../..');

function findPhp() {
  if (process.env.PHP_BIN && existsSync(process.env.PHP_BIN)) return process.env.PHP_BIN;
  const onPath = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['php'], { encoding: 'utf8' });
  const first = onPath.status === 0 ? onPath.stdout.split(/\r?\n/).find(Boolean) : '';
  if (first && existsSync(first.trim())) return first.trim();
  const packages = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  if (existsSync(packages)) {
    for (const folder of readdirSync(packages).filter((name) => /^PHP\.PHP\./i.test(name)).sort().reverse()) {
      const candidate = path.join(packages, folder, 'php.exe');
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

// A valid fallback color can conceal a missing background. Check the export,
// including styles used on pages outside the board startup journeys.
function checkStyleAssets(files) {
  const exported = new Set(files);
  for (const file of files.filter(file => file.endsWith('.css'))) {
    const source = path.join(repo, file);
    if (!existsSync(source)) continue;
    const css = readFileSync(source, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const match of css.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/gi)) {
      const resource = match[2].trim();
      if (!resource || /^(?:#|\/\/|[a-z]+:|var\()/i.test(resource)) continue;
      const name = decodeURIComponent(new URL(resource, 'https://local.invalid/' + file).pathname.slice(1));
      // This hidden legacy timer accepts optional artwork from the host.
      if (/^dnd\/vtt\/assets\/images\/turn-timer\/sand-timer-(?:full|half|low)\.png$/.test(name)
          && file === 'dnd/vtt/assets/css/board.css') continue;
      assert.ok(exported.has(name) && existsSync(path.join(repo, name)), file + ' requires packaged asset ' + name);
    }
  }
}

/** The code of dnd/ as it stands in the working folder, in a folder of its own: tracked files, and new code files. */
async function copyOfTheSite() {
  const list = (args) => spawnSync('git', ['-C', repo, 'ls-files', '-z', ...args, 'dnd'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).stdout.split('\0').filter(Boolean);
  const files = [...list([]), ...list(['--others', '--exclude-standard']).filter((file) => /\.(?:php|m?js|cjs|css|html)$/i.test(file)
    || file === 'dnd/character_sheet/builder/rules.json' || file === 'dnd/character_sheet/ability-automation/monster-library.json')];
  assert.ok(files.length > 100, 'the list of the site\'s files could not be read from git');
  checkStyleAssets(files);
  const copy = mkdtempSync(path.join(tmpdir(), 'vtt-pages-start-'));
  // Copy the same tracked files, including all assets. Rechecking directories
  // for every file can take longer than opening every page on a large site.
  // Always make independent copies so the fixture can safely edit its data.
  const directories = new Set();
  const pending = files.values();
  async function copyNext() {
    for (const file of pending) {
      const from = path.join(repo, file);
      const to = path.join(copy, file);
      const dir = path.dirname(to);
      if (!directories.has(dir)) {
        mkdirSync(dir, { recursive: true });
        directories.add(dir);
      }
      try { await copyFile(from, to); }
      catch (error) {
        if (error.code !== 'ENOENT' || existsSync(from)) throw error;
      }
    }
  }
  const done = await Promise.allSettled(Array.from({length: 4}, copyNext));
  const failure = done.find(result => result.status === 'rejected');
  if (failure) {
    rmSync(copy, { recursive: true, force: true, maxRetries: 5 });
    throw failure.reason;
  }
  return copy;
}

const freePort = () => new Promise((resolve, reject) => {
  const probe = createServer();
  probe.once('error', reject);
  probe.listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
});

async function answers(origin, tries = 60) {
  for (let i = 0; i < tries; i += 1) {
    try { await fetch(origin + '/dnd/data/version.json'); return true; } catch { await new Promise((r) => setTimeout(r, 250)); }
  }
  return false;
}

const SCRIPT_DELAY_MS = 250;

// Open through the same S menu as a player or Director. Only the Table's own map may contact a sheet.
async function openBuilder(page) {
  await page.getByRole('button',{name:'Table menu'}).click();
  await page.getByText('Character builder',{exact:true}).click();
  const frame=page.frameLocator('iframe[src="/dnd/character_sheet/builder/"]');
  await frame.locator('[name="hero-name"]').waitFor();
}

async function finishTableHeroes(page, ...classes) {
  await openBuilder(page);
  const frame = page.frames().find(f => f.url().endsWith('/character_sheet/builder/'));
  assert.ok(frame);
  for (const [index, classId] of classes.entries()) {
    if (index) {
      page.once('dialog', dialog => dialog.accept());
      await frame.getByRole('button',{name:'Start another hero'}).click();
    }
    await finishIndependentHero(page, frame, classId);
  }
  return frame;
}
async function finishPlayerBuilds(page) {
  await page.getByRole('button', { name: 'Table menu' }).click();
  await page.getByText('My Characters', { exact: true }).click();
  await page.frameLocator('iframe[src*="builder/library.php"]').getByRole('link', { name: 'Open character builder' }).waitFor();
  const frame = await finishTableHeroes(page, 'null', 'conduit');
  await frame.locator('nav [data-step="Identity"]').click();
  await finishIndependentHero(page, frame, 'shadow');
  await frame.locator('nav [data-step="Identity"]').click();
  await finishIndependentHero(page, frame, 'talent');
}
async function finishDirectorBuilds(page) {
  const frame = await finishTableHeroes(page, 'censor');
  await frame.locator('nav [data-step="Identity"]').click();
  await finishIndependentHero(page, frame, 'fury');
  await frame.locator('nav [data-step="Identity"]').click();
  await finishIndependentHero(page, frame, 'tactician');
  await frame.locator('nav [data-step="Identity"]').click();
  await finishIndependentHero(page, frame, 'troubadour');
}

async function finishIndependentHero(page, builder = page.mainFrame(), classId = 'elementalist') {
  const isNull = classId === 'null';
  const isCensor = classId === 'censor';
  const specialization = { censor: 'Paragon', conduit: 'Life and Protection', fury: 'Stormwight', null: 'Cryokinetic', elementalist: 'Fire', shadow: 'College of Caustic Alchemy', tactician: 'Vanguard', talent: 'Telepathy', troubadour: 'Virtuoso' }[classId];
  const heroName = { censor: 'Cavall Polder', conduit: 'Polder of Adûn', fury: 'Wolf Polder', null: 'Frost Polder', elementalist: 'Ember Polder', shadow: 'Nightshade Polder', tactician: 'Banner Polder', talent: 'Dream Polder', troubadour: 'Ballad Polder' }[classId];
  page.setDefaultTimeout(5000);
  const unrelatedStorage=()=>page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>!k.startsWith('draw-steel.builder.'))));
  const before=await unrelatedStorage();
  await builder.locator('[name="hero-name"]').fill(heroName);
  await builder.locator('[name="hero-class"]').selectOption(classId);
  if (classId !== 'elementalist') await builder.locator('[name="hero-level"]').selectOption('2');
  await builder.locator('nav [data-step="Ancestry"]').click();
  const ancestry = builder.locator('[data-slot="ancestry"]');
  if (!await ancestry.locator('[data-option="ancestry-polder"][aria-pressed="true"]').count()) {
    await ancestry.getByRole('button',{name:'Polder',exact:true}).click();
    // A full reload fetches the rules and compiled ability catalog. Give it
    // the same navigation budget as page.goto, keeping UI actions at 5s.
    await builder.goto(builder.url(), { timeout: 30000 });
    await builder.locator('[data-slot="ancestry"] button[aria-pressed="true"]').waitFor();
  }
  for(const step of ['Ancestry','Background','Class','Training']){
    await builder.locator('nav [data-step="'+step+'"]').click();
    for(let i=0;i<70;i++){
      const key=await builder.locator('fieldset[data-slot]').evaluateAll(groups=>{
        return groups.find(group=>{const [used,max]=group.querySelector('legend small').textContent.split('/').map(parseFloat);return used!==max;})?.dataset.slot;
      });
      if(!key)break;
      const slot=builder.locator('fieldset[data-slot="'+key+'"]');
      if(key==='subclass'){await slot.getByRole('button',{name:specialization,exact:true}).click();continue;}
      if (key === 'tactician-kits') {
        await slot.getByRole('button',{name:'Martial Artist',exact:true}).click();
        await slot.getByRole('button',{name:'Mountain',exact:true}).click();
        continue;
      }
      if (key === 'tactician-kits-meleeDamage') {
        const mountain = slot.locator('button[data-option="kit-mountain"]');
        assert.match(await mountain.innerText(), /\+0\/\+0\/\+4/);
        await mountain.click();
        continue;
      }
      if(key==='conduit-domain'){
        await slot.getByRole('button',{name:'Life',exact:true}).click();
        await slot.getByRole('button',{name:'Protection',exact:true}).click();
        continue;
      }
      const preferred = {
        'censor-1-2': 'Cavall', 'censor-domain': 'War', 'censor-1-5': 'Warrior Priest',
        'conduit-deity': 'Adûn', 'conduit-feature-1': 'Protection', 'conduit-domain-ability-2': 'Wellspring of Grace',
        'fury-stormwight-kit': 'Vuken', 'fury-stormwight-ability-2': 'Visceral Roar', 'fury-perk-2': 'Expert Artisan',
        'shadow-kit': 'Cloak and Dagger', 'shadow-caustic-alchemy-ability-2': 'Sticky Bomb',
        'tactician-vanguard-ability-2': 'Squad! On Me!',
        'talent-augmentation': 'Distance Augmentation', 'talent-ward': 'Vanishing Ward',
        'talent-telepathy-ability-2': 'Synaptic Override',
        'troubadour-kit': 'Swashbuckler', 'troubadour-virtuoso-ability-2': 'Encore',
        'troubadour-invocation': 'Formal Introductions',
      }[key];
      if (preferred) {
        await slot.getByRole('button', { name: preferred, exact: true }).click();
        continue;
      }
      if(key==='elementalist-1-7'){await slot.getByRole('button',{name:'Enchantment of Celerity',exact:true}).click();continue;}
      if(step==='Training' && key==='env-nomadic'){
        const houseRules = slot.locator('details.house-pool');
        if (!await houseRules.evaluate(el => el.open)) await houseRules.locator(':scope > summary').click();
        assert.equal(await houseRules.locator('.soft button').first().isVisible(), true);
        await slot.locator('.soft button').first().click();
        await builder.getByRole('button',{name:'Keep choosing'}).click();
        await slot.locator('.soft button').first().click();
        await builder.getByRole('button',{name:'Use this choice'}).click();
        await slot.locator('.soft button[aria-pressed="true"]').waitFor();
      }else await slot.locator('.choice:not(.soft) button[aria-pressed="false"]:enabled').first().click();
    }
  }
  await builder.locator('nav [data-step="Review"]').click();
  assert.ok(await builder.getByRole('heading',{name:'Accepted house rules'}).count());
  const download=page.waitForEvent('download');
  await builder.getByRole('button',{name:'Download hero JSON'}).click();
  const saved=await download;
  const sheet=JSON.parse(readFileSync(await saved.path(),'utf8'));
  assert.equal(sheet.hero.name,heroName); assert.equal(sheet.hero.classTrack,specialization);assert.equal(sheet.hero.vitals.size,'1S');
  assert.ok(sheet.features.some(f=>f.title==='House rules'));
  if (isNull) {
    assert.equal(sheet.hero.resource.title,'Discipline');
    assert.equal(sheet.hero.level,2);
    assert.ok(sheet.actions.mains.some(a=>a.name==='Entropic Field' && a.cost==='5 Discipline'));
    assert.ok(!Object.values(sheet.actions).flat().some(a=>a.id.startsWith('elementalist')));
  } else if (isCensor) {
    assert.equal(sheet.hero.resource.title, 'Wrath');
    assert.equal(sheet.hero.kit.name, 'Warrior Priest');
    assert.ok(sheet.features.some(f => f.title === 'Sanctified Weapon'));
    assert.ok(sheet.actions.maneuvers.some(a => a.name === 'Blessing of the Faithful' && a.cost === '5 Wrath'));
    assert.ok(sheet.actions.mains.some(a => a.name === 'Weakening Brand'));
  } else if (classId === 'fury') {
    assert.equal(sheet.hero.resource.title, 'Ferocity');
    assert.equal(sheet.hero.kit.name, 'Vuken');
    assert.ok(sheet.actions.maneuvers.some(a=>a.name==='Aspect of the Wild'));
    const roar = sheet.actions.mains.find(a=>a.name==='Visceral Roar');
    assert.equal(roar.cost,'5 Ferocity');
    assert.equal(roar.tests[0].tiers.low.damageType,'lightning');
    assert.ok(!Object.values(sheet.actions).flat().some(a=>a.name==='Judgment' || a.name==='Weakening Brand'));
  } else if (classId === 'tactician') {
    assert.equal(sheet.hero.resource.title, 'Focus');
    assert.equal(sheet.hero.kit.name, 'Martial Artist and Mountain');
    assert.ok(sheet.actions.maneuvers.some(a => a.name === 'Squad! On Me!' && a.cost === '5 Focus'));
    assert.ok(sheet.actions.triggers.some(a => a.name === 'Parry'));
    const grace = sheet.actions.mains.find(a => a.name === 'Battle Grace');
    assert.equal(grace.tests[0].tiers.high.damage, String(13 + Math.max(sheet.hero.stats.might, sheet.hero.stats.agility)));
    assert.ok(sheet.actions.mains.some(a => a.name === 'Pain for Pain'));
    assert.ok(!Object.values(sheet.actions).flat().some(a => a.name === 'Visceral Roar' || a.name === 'Overwatch'));
  } else if (classId === 'troubadour') {
    assert.equal(sheet.hero.resource.title, 'Drama');
    assert.equal(sheet.hero.kit.name, 'Swashbuckler');
    assert.ok(sheet.sidebar.skills.Music);
    assert.ok(sheet.features.some(f => f.title === 'Formal Introductions'));
    assert.ok(sheet.actions.mains.some(a => a.name === 'Encore' && a.cost === '5 Drama'));
    assert.ok(sheet.actions.mains.some(a => a.name === 'Thunder Mother' && a.actionLabel === 'No action'));
    assert.ok(sheet.actions.triggers.some(a => a.name === 'Harmonize'));
    assert.ok(!Object.values(sheet.actions).flat().some(a => ['Riposte', 'Mark', 'Guest Star'].includes(a.name)));
  } else if (classId === 'talent') {
    assert.equal(sheet.hero.resource.title, 'Clarity');
    assert.equal(sheet.hero.resource.allowNegative, true);
    assert.ok(sheet.sidebar.lists.languages.includes('Mindspeech'));
    assert.equal(sheet.actions.freeStrikes.find(a => a.name === 'Mind Spike').range, 'Ranged 12');
    assert.ok(sheet.actions.mains.some(a => a.name === 'Synaptic Override' && a.cost === '5 Clarity'));
    assert.ok(sheet.features.some(f => f.title === 'Vanishing Ward'));
    assert.ok(!Object.values(sheet.actions).flat().some(a => a.name === 'Minor Telekinesis' || a.name === 'Sticky Bomb'));
  } else if (classId === 'shadow') {
    assert.equal(sheet.hero.resource.title, 'Insight');
    assert.equal(sheet.hero.resource.discountOnPowerRollEdge, true);
    assert.equal(sheet.hero.kit.name, 'Cloak and Dagger');
    assert.ok(sheet.actions.mains.some(a => a.name === 'Sticky Bomb' && a.cost === '5 Insight'));
    assert.ok(sheet.actions.triggers.some(a => a.name === 'Defensive Roll'));
    assert.ok(!Object.values(sheet.actions).flat().some(a => a.name === 'Black Ash Teleport' || a.name === 'Healing Grace'));
  } else if (classId === 'conduit') {
    assert.equal(sheet.hero.resource.title,'Piety');
    assert.ok(sheet.actions.mains.some(a=>a.name==='Wellspring of Grace' && a.cost==='5 Piety'));
    assert.ok(sheet.features.some(f=>f.title==='Revitalizing Ritual'));
    assert.ok(sheet.features.some(f=>f.title==='Protective Circle'));
    assert.ok(!Object.values(sheet.actions).flat().some(a=>a.name==='Sacred Bond'));
  } else assert.ok(sheet.actions.mains.some(a=>a.name==='Hurl Element'));
  if (builder === page.mainFrame()) assert.deepEqual(await unrelatedStorage(),before);
}

// Each page: who opens it, where, and how it shows that it has started.
async function finishAndKeepHero(page) {
  await finishIndependentHero(page);
  await page.getByRole('button', { name: 'Save to My Characters' }).click();
  await page.waitForURL(/\/builder\/library\.php\?id=/);
  const name = 'Ember Polder';
  await page.getByRole('heading', { name, exact: true }).waitFor();
  const savedUrl = page.url();
  await page.getByRole('tab', { name: 'Abilities' }).click();
  await page.getByRole('heading', { name: 'Hurl Element', exact: true }).waitFor();
  assert.equal(await page.locator('[data-sheet-use], [data-character-stamina-action], [data-sheet-edit], [data-sheet-chat]').count(), 0);
  await page.getByRole('tab', { name: 'Background' }).click();
  await page.getByRole('heading', { name: 'Background', exact: true }).waitFor();
  await page.getByRole('tab', { name: 'Features' }).click();
  await page.getByRole('heading', { name: 'House rules' }).waitFor();
  const exported = await page.request.get(savedUrl + '&download=1');
  const sheet = await exported.json();
  assert.equal(sheet.hero.name, name);

  const gm = await page.context().browser().newContext();
  const other = await page.context().browser().newContext();
  const owner = await page.context().browser().newContext();
  const list = new URL('library.php', savedUrl).href;
  try {
    const fresh = await owner.newPage();
    await fresh.goto(list + '?__start_as=cal');
    await fresh.getByRole('link', { name: new RegExp(name) }).click();
    assert.equal(fresh.url(), savedUrl);
    const headers = { 'X-Character-Token': await fresh.locator('input[name="token"]').inputValue() };
    const saveUrl = new URL('save.php', savedUrl).href;
    const retry = await owner.request.post(saveUrl, { headers, data: sheet });
    assert.equal((await retry.json()).id, new URL(savedUrl).searchParams.get('id'));
    const second = await owner.request.post(saveUrl, { headers, data: { ...sheet, hero: { ...sheet.hero, name: 'Second Polder' } } });
    const secondId = (await second.json()).id;
    assert.ok(secondId && secondId !== new URL(savedUrl).searchParams.get('id'));
    const director = await gm.newPage();
    await director.goto(list + '?scope=pcs&__start_as=GM');
    assert.equal(await director.getByRole('link', { name: new RegExp(name) }).count(), 0);
    assert.equal((await gm.request.get(savedUrl)).status(), 404);
    await other.request.get(list + '?__start_as=sharon');
    assert.equal((await other.request.get(savedUrl + '&download=1')).status(), 404);
    assert.equal((await other.request.get(list + '?scope=pcs')).status(), 403);
    assert.equal((await owner.request.post(savedUrl, { form: { action: 'submit' } })).status(), 403);
    await page.getByRole('button', { name: 'Send to GM’s PCs' }).click();
    await page.getByText('Shared with the GM').waitFor();
    assert.equal((await gm.request.get(list + '?id=' + secondId)).status(), 404);
    await director.goto(new URL('/dnd/players.php', savedUrl).href);
    await director.getByRole('link', { name: 'View submitted PCs' }).click();
    await director.getByRole('link', { name: new RegExp(name) }).click();
    await director.getByRole('tab', { name: 'Abilities' }).click();
    await director.getByRole('heading', { name: 'Hurl Element', exact: true }).waitFor();
    assert.equal((await other.request.get(savedUrl)).status(), 404);
  } finally {
    await Promise.all([gm.close(), other.close(), owner.close()]);
  }
}

async function checkBuilderWindow(table) {
  const win = table.locator('.win').filter({ has: table.locator('iframe[src="/dnd/character_sheet/builder/"]') });
  const frame = win.frameLocator('iframe');
  await frame.locator('[name="hero-name"]').fill('Keep my draft');
  await win.locator('[data-b="close"]').click();
  assert.equal(await win.count(), 0);
  await table.reload();
  await table.getByRole('button', { name: 'Table menu' }).waitFor();
  assert.equal(await win.count(), 0);
  await openBuilder(table);
  assert.equal(await frame.locator('[name="hero-name"]').inputValue(), 'Keep my draft');

  const popup = table.waitForEvent('popup');
  await win.locator('[data-b="pop"]').click();
  const detached = await popup;
  try {
    assert.equal(await detached.locator('[name="hero-name"]').inputValue(), 'Keep my draft');
    // Stop the Table's chat/layout writers before measuring storage changes made by the detached builder.
    await table.goto('about:blank');
    await finishAndKeepHero(detached);
  } finally {
    await detached.close();
  }
}

async function checkPartyCalendar(page) {
  const days = ['monday', 'tuesday', 'thursday', 'friday', 'saturday', 'sunday'];
  const heads = page.locator('.plan-head [data-day]');
  const rows = page.locator('.plan-row');
  assert.deepEqual(await heads.evaluateAll(items => items.map(el => el.dataset.day)), days);
  assert.deepEqual(await rows.evaluateAll(items => items.map(el => el.dataset.block)), ['block1', 'block2', 'block3', 'block4']);
  for (const width of [850, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const columns = await heads.evaluateAll(items => items.map(el => el.getBoundingClientRect().left));
    assert.ok(columns.every((x, i) => x > (columns[i - 1] ?? 0) && x < width), 'Days run across the top');
    for (const row of await rows.all()) {
      const cells = row.locator('.cell');
      assert.deepEqual(await cells.evaluateAll(items => items.map(el => el.dataset.day)), days);
      assert.deepEqual(await cells.evaluateAll(items => items.map(el => el.getBoundingClientRect().left)), columns);
    }
  }
  assert.equal(await page.locator('.clock-actions, #timeDialog, #setHere').count(), 0);
  const url = new URL('/dnd/table/party.php', page.url()).href;
  const denied = await page.request.post(url, { headers: { 'X-Table-User': 'cal' }, data: { action: 'next', revision: 0 } });
  assert.equal(denied.status(), 403, 'Players may only read party time');
  await page.locator('.plan-row[data-block="block3"] .cell[data-day="thursday"]').click();
  assert.equal(await page.locator('#cal-thursday-block3').isEditable(), true);
  assert.equal(await page.locator('.cell[aria-current="time"]').getAttribute('data-label'), 'Monday · Morning');
}

const PAGES = [
  { name: 'the shared calendar as a player', as: 'cal', path: '/dnd/schedule/', check: checkPartyCalendar,
    started: () => !!document.querySelector('#saveStatus.ready') },
  { name: 'the map, as the Director', as: 'GM', path: '/dnd/vtt/', started: () => document.documentElement.dataset.vttStarted === '1' },
  { name: 'the map, as a player', as: 'cal', path: '/dnd/vtt/', started: () => document.documentElement.dataset.vttStarted === '1' },
  // Changed on purpose (October 2026): the sheet was rebuilt (app.js draws it from parts/); its status bar is drawn
  // once it has started. The classic sheet (classic.php) was retired when the new one was approved.
  { name: 'the character sheet, as its player', as: 'cal', path: '/dnd/character_sheet/index.php',
    started: () => document.documentElement.dataset.sheetStarted === '1' && Boolean(document.querySelector('[data-sp-status]')) },
  { name: 'the main page, as the Director', as: 'GM', path: '/dnd/table/', check:finishDirectorBuilds, started: () => !!window.Table && !!document.querySelector('iframe[title="Map"]') },
  { name: 'the main page, as a player', as: 'cal', path: '/dnd/table/', check:finishPlayerBuilds, started: () => !!window.Table && !!document.querySelector('iframe[title="Map"]') },
  { name: 'a direct character builder link as a player', as: 'cal', path: '/dnd/character_sheet/builder/', landing: '/dnd/table/', check:checkBuilderWindow,
    started: () => !!document.querySelector('.win iframe[src="/dnd/character_sheet/builder/"]') },
];

const skip = process.env.SKIP_PAGE_START_CHECK === '1' ? 'SKIP_PAGE_START_CHECK=1' : false;
test('every page starts: the party calendar, map as Director and as a player, character sheet, Table and standalone character builder',
  { timeout: 240000, skip }, () => runPages(PAGES));
test('two map windows save both hits and surface a failed write', { timeout: 180000, skip }, () => runPages([
  { name: 'two map windows saving at once', as: 'GM', path: '/dnd/vtt/', check: checkConcurrentSaves,
    started: () => document.documentElement.dataset.vttStarted === '1' },
]));

// Optional, with its own fresh database. Run with --test-name-pattern="ability answers".
if (process.env.VTT_TEST_ABILITY_SAVES === '1') {
  test('ability answers, GM takeover and recorded strikes survive a two-browser reload', { timeout: 360000, skip }, () => runPages([
    { name: 'ability answers', as: 'GM', path: '/dnd/vtt/', check: checkAbilitySaves,
      started: () => document.documentElement.dataset.vttStarted === '1' },
  ]));
}

if (process.env.VTT_TEST_BREAK_MODES === '1') {
  test('GM Break modes use the same targets for outlines, hover, click and repair', { timeout: 240000, skip }, () => runPages([
    { name: 'Break in The Table', as: 'GM', path: '/dnd/table/', check: checkBreakModes,
      started: () => !!window.Table && !!document.querySelector('iframe[title="Map"]') },
  ]));
}

if (process.env.VTT_TEST_MINI_EFFECTS === '1') {
  test('3D mini effects follow real Creatures drops in The Table', { timeout: 300000, skip }, () => runPages([
    { name: 'Mini effects', as: 'GM', path: '/dnd/table/', check: checkMiniEffects,
      started: () => !!window.Table && !!document.querySelector('iframe[title="Map"]') },
  ]));
}

if (process.env.VTT_TEST_TABLE_CONTROLS === '1') {
  test('Table controls share the pool and respect turn and door visibility', { timeout: 300000, skip }, () => runPages([
    { name: 'Party controls', as: 'GM', path: '/dnd/table/', check: checkTableControls,
      started: () => !!window.Table && !!document.querySelector('iframe[title="Map"]') },
  ]));
}

async function runPages(pages) {
  const php = findPhp();
  assert.ok(php, 'PHP was not found (set PHP_BIN): the pages cannot be started, so this check cannot pass');
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch (error) { assert.fail('Playwright is not installed (npm install): the pages cannot be started. ' + error.message); }
  const ext = path.join(path.dirname(php), 'ext');
  const extensions = existsSync(path.join(ext, 'php_pdo_sqlite.dll'))
    ? ['-d', `extension_dir=${ext}`, ...['pdo_sqlite', 'sqlite3', 'mbstring', 'gd', 'fileinfo'].flatMap((name) => ['-d', `extension=${name}`])] : [];

  const site = await copyOfTheSite();
  const router = path.join(site, 'dnd', 'vtt', 'tools', 'page-start-router.php');
  let browser;
  const failures = [];
  try {
    try { browser = await chromium.launch({ channel: 'chrome', headless: true }); }
    catch (error) { assert.fail('Chrome could not be started through Playwright: ' + error.message); }
    for (const one of pages) {
      const saveCheck = one.check === checkConcurrentSaves || one.check === checkAbilitySaves;
      const boardCheck = saveCheck || one.check === checkBreakModes || one.check === checkMiniEffects || one.check === checkTableControls;
      const port = await freePort(), origin = `http://127.0.0.1:${port}`;
      const env = { ...process.env, PAGE_START_CHECK: '1', VTT_SYNC_V2_PUSHER_ENABLED: '0',
        VTT_SYNC_V2_DATABASE: path.join(site, boardCheck ? 'concurrent-saves.sqlite' : 'pages.sqlite') };
      if (boardCheck) seedSaveCheck(site, php, extensions, env, one.check === checkBreakModes ? breakFixture()
        : one.check === checkTableControls ? tableControlsFixture(site, php, extensions) : { combat: one.check === checkAbilitySaves });
      if (one.check === checkMiniEffects) seedMiniEffects(site);
      const server = spawn(php, [...extensions, '-S', `127.0.0.1:${port}`, '-t', site, router], { env, stdio: 'ignore' });
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const errors = [];
      try {
        assert.ok(await answers(origin), 'PHP\'s own server did not come up');
        if (boardCheck) await configureSaveContext(context);
        if (one.check === checkMiniEffects) await context.addInitScript(()=>performance.setResourceTimingBufferSize(4096));
        const page = await context.newPage();
        const storedPCs = ['dnd/data/players.json', 'dnd/data/characters.json', 'dnd/character_sheet/data/character_sheets.json', 'dnd/character_sheet/data/hero_tokens.json'];
        const pcContents = () => storedPCs.map(file => existsSync(path.join(site, file)) ? readFileSync(path.join(site, file), 'utf8') : null);
        const before = one.check === checkBuilderWindow ? pcContents() : null;
        if([checkBuilderWindow,finishPlayerBuilds,finishDirectorBuilds].includes(one.check))context.on('request',request=>{
          // The first navigation of a pop-out is emitted before its frame exists.
          const source = request.isNavigationRequest() ? request.headers().referer || request.url() : request.frame().url();
          if (!source.includes('/character_sheet/builder/')) return;
          const url=new URL(request.url());
          const libraryWrite = one.check === checkBuilderWindow && request.method() === 'POST' && /^\/dnd\/character_sheet\/builder\/(?:save|library)\.php$/.test(url.pathname);
          if((request.method()!=='GET' && !libraryWrite) || url.pathname.endsWith('handler.php') || url.pathname.includes('/character_sheet/data/'))errors.push('Unexpected builder request '+request.method()+' '+url.pathname);
        });
        page.on('pageerror', (error) => errors.push(error.message));
        // A page can announce that it started even when a required API call failed.
        page.on('response', response => {
          const url = new URL(response.url());
          if (url.origin !== origin || response.status() < 400) return;
          if (saveCheck && url.pathname === '/dnd/vtt/api/v2/commands.php' &&
            (response.status() === 409 || (one.check === checkConcurrentSaves && response.status() === 503))) return;
          if (/\.(?:m?js|css)$/.test(url.pathname) || ['fetch', 'xhr'].includes(response.request().resourceType())) {
            errors.push(`${response.status()} ${url.pathname}`);
          }
        });
        // Nothing outside this machine is asked for. And every script of ours arrives a little late, as it does
        // over a real connection: the blank sheet page of Build 491 was a race (a file fetched after the rest
        // against the browser's "page is ready"), and on a fast local server the page won it and looked fine.
        await page.route('**/*', async (route) => {
          if (new URL(route.request().url()).origin !== origin) return route.abort();
          if (route.request().resourceType() === 'script') await new Promise((r) => setTimeout(r, SCRIPT_DELAY_MS));
          return route.continue();
        });
        await page.goto(`${origin}${one.path}?__start_as=${one.as}`, { waitUntil: 'load', timeout: 30000 });
        if (one.landing) await page.waitForURL(url => url.pathname === one.landing);
        assert.ok(new URL(page.url()).pathname.startsWith((one.landing || one.path).replace(/index\.php$/, '')), `was sent away to ${new URL(page.url()).pathname} (not signed in?)`);
        await page.waitForFunction(one.started, null, { timeout: 20000 });
        if (one.path === '/dnd/vtt/') {
          if (!saveCheck) {
            const empty = await page.locator('.vtt-board__empty').textContent();
            assert.match(empty, one.as === 'GM' ? /Drag a scene map/ : /Waiting for the Director/);
          }
          const tokens = await page.request.get(origin + '/dnd/vtt/api/tokens.php');
          assert.equal(tokens.status(), 200);
          const { success, data } = await tokens.json();
          assert.ok(success && Array.isArray(data?.items) && Array.isArray(data?.folders), 'Token library responded with valid lists');
        }
        // Listen for late start-up errors while the longer interactive checks run.
        await Promise.all([page.waitForTimeout(1500), one.check?.(page)]);
        if (before) assert.deepEqual(pcContents(), before, 'Saving, viewing and sharing a character must leave campaign files intact');
        if (errors.length) failures.push(`${one.name}: ${errors.slice(0, 3).join(' | ')}`);
      } catch (error) {
        failures.push(`${one.name}: DID NOT START. ${error.message}${errors.length ? ' Errors: ' + errors.slice(0, 3).join(' | ') : ' No error was logged.'}`);
      } finally {
        await context.close().catch(() => {});
        server.kill();                                                 // this server, by its own handle; never by name
      }
    }
    assert.deepEqual(failures, [], 'pages that did not start cleanly');
  } finally {
    await browser?.close().catch(() => {});
    await new Promise((r) => setTimeout(r, 300));
    try { rmSync(site, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* a temporary folder; the system clears it */ }
  }
}
