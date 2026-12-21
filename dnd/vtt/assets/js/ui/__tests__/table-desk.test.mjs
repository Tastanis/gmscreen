import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

// The Table (dnd/table): its window manager and rail, run as the file version (?mock: made-up data, no site).
// Found by the end-to-end test of Build 578 (October 2026).

const root = new URL('../../../../../table/', import.meta.url);
const read = (name) => readFileSync(new URL(name, root), 'utf8');

function openTable(roster, setup) {
  // The page is PHP since October 27, 2026 (versions on its files, settings from the server): its PHP and scripts are left out.
  const html = read('index.php').replace(/^<\?php[\s\S]*?\?>/, '').replace(/<script[^>]*>[\s\S]*?<\/script>/g, '');
  const dom = new JSDOM(html, { url: 'http://localhost/dnd/table/' + (roster ? '' : '?mock'), runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  // index.php supplies the signed-in account before the roster request.
  if (roster) w.TABLE_CONFIG = { currentUser: 'alice', isGM: false };
  if (roster) w.fetch = async (url) => ({
    status: 200,
    json: async () => url.includes('action=heroes') ? { success: true, heroes: roster, user: 'alice', is_gm: false } : {},
  });
  w.Element.prototype.setPointerCapture = () => {};
  w.Element.prototype.releasePointerCapture = () => {};
  // The table is 1546 × 900 (a 1600 × 900 screen less the rail).
  const table = w.document.getElementById('table');
  table.getBoundingClientRect = () => ({ left: 54, top: 0, right: 1600, bottom: 900, width: 1546, height: 900, x: 54, y: 0 });
  setup?.(w);
  w.eval(read('table.js'));
  w.eval(read('table-apps.js'));
  return dom;
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const pointer = (w, type, x, y) => { const e = new w.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }); e.pointerId = 1; return e; };
const savedLayout = (w) => JSON.parse(w.localStorage.getItem('table-proto-layout-v1'));

function installClock(w) {
  const sent = [];
  w.PartyTime = {
    changes: [], async change(command) { this.changes.push(command.action); },
    selection: query => query.has('week') ? Object.fromEntries(query) : null,
    icon: b => `<svg data-phase="${b}"></svg>`,
    targets: ['map', 'sheet', 'Schedule', 'dice'], sent, clock: { week: 2, day: 'tuesday', block: 'block3' },
    labels: { block3: 'Evening' }, describe: () => 'Week 2 · Tuesday · Evening (half block)',
    status: '', subscribe: fn => fn(), open: async target => sent.push(target),
    start(receive) { this.receive = receive; },
  };
}

test('calendar shortcuts reuse an existing project window and cannot open unrelated pages', async () => {
  const dom = openTable([], installClock);
  const w = dom.window;
  try {
    const date = { week: '5', day: 'thursday', block: 'block3' };
    assert.equal(w.TableApps.openBlock('Players', date), false);
    assert.equal(w.TableApps.openBlock('Projects', {}), false);
    assert.equal(w.TableApps.openBlock('Projects', date), true);
    const projects = w.Table.windows.get('page-Projects');
    const frame = projects.node.querySelector('iframe');
    const dates = [];
    frame.contentWindow.showPartyBlock = at => dates.push(at);
    frame.dispatchEvent(new w.Event('load'));
    assert.equal(w.TableApps.openBlock('Projects', { ...date, block: 'block4' }), true);
    assert.equal(w.Table.windows.get('page-Projects'), projects);
    assert.deepEqual(dates, [date, { ...date, block: 'block4' }]);
    assert.deepEqual(w.PartyTime.changes, []);
    await settle(); // Let the initial roster request finish before closing the Table.
  } finally { w.close(); }
});

test('project rollers keep their own pinned slot, survive closing Projects and never persist as apps', async () => {
  const { window: w } = openTable([], installClock);
  try {
    await settle();
    const slot = { week: '5', day: 'thursday', block: 'block3', actor: 'alice', followerId: 'f1' };
    const request = new URLSearchParams({ view: 'roll', owner: 'sharon', project: 'p1', ...slot });
    w.TableApps.openBlock('Projects', slot);
    w.TableApps.openProjectRoll(request, '<Compass>');
    w.TableApps.openProjectRoll(request, '<Compass>');
    const rolls = () => [...w.Table.windows.values()].filter(v => v.spec.app === 'project-roll');
    assert.equal(rolls().length, 1);
    const roll = rolls()[0], frame = roll.content.querySelector('iframe');
    const url = new URL(frame.src);
    for (const [key, value] of Object.entries({ view: 'roll', owner: 'sharon', project: 'p1', ...slot })) {
      assert.equal(url.searchParams.get(key), value);
    }
    assert.equal(roll.node.querySelector('compass'), null);
    w.Table.closeWindow(w.Table.windows.get('page-Projects'));
    assert.equal(frame.isConnected, true);
    assert.ok(!w.localStorage.getItem('table-proto-layout-v1:alice:desktop').includes('project-roll'));
    w.TableApps.closeProjectRoll(w);
    assert.equal(rolls().length, 1);
    const pending = { sending: true };
    frame.contentWindow.dashboardDiceRoller = { calendarRoll: pending };
    w.Table.closeWindow(roll);
    assert.equal(frame.isConnected, true);
    pending.sending = false;
    w.TableApps.closeProjectRoll(frame.contentWindow);
    assert.equal(rolls().length, 0);
    assert.deepEqual(w.PartyTime.changes, []);
  } finally { w.close(); }
});

test('a follower portrait can be dragged from the Table without opening chat or saving private pictures', async () => {
  const { window: w } = openTable([], installClock);
  try {
    await settle();
    w.eval(read('follower-portrait.js'));
    if (w.Table.windows.has('chat')) w.Table.closeWindow(w.Table.windows.get('chat'));
    const photo = 'data:image/jpeg;base64,/9j/AA==';
    w.showFollowerPortrait(photo, 'Briar <b>II</b>');
    const dialog = w.Table.windows.get('follower-portrait');
    const image = dialog.content.querySelector('img');
    assert.ok(image.draggable);
    assert.equal(dialog.node.querySelector('.title').textContent, 'Briar <b>II</b>');
    assert.equal(dialog.node.querySelector('.title b'), null);
    const event = new w.Event('dragstart'), data = new Map();
    event.dataTransfer = { setData: (k, v) => data.set(k, v) };
    image.dispatchEvent(event);
    assert.equal(data.get('text/uri-list'), photo);
    assert.equal(data.get('text/plain'), photo);
    assert.equal(event.dataTransfer.effectAllowed, 'copy');
    assert.equal(w.Table.windows.has('chat'), false);
    assert.doesNotMatch(JSON.stringify(w.localStorage), /follower-portrait|data:image/);
    w.showFollowerPortrait(photo, 'Rune');
    assert.equal(dialog.content.querySelector('img').alt, 'Rune');
    assert.equal(dialog.content.querySelectorAll('img').length, 1);
  } finally { w.close(); }
});

test('the compact Schedule replaces its old default size and preserves customized layouts', async () => {
  for (const [width, height, expected] of [[850, 628, [640, 352]], [730, 460, [730, 460]]]) {
    const dom = openTable([], w => {
      installClock(w);
      const windows = [{ app: 'page', arg: 'Schedule', x: 45, y: 38, w: width, h: height }];
      w.localStorage.setItem('table-proto-layout-v1:alice:desktop', JSON.stringify({ windows }));
    });
    try {
      const { state } = dom.window.Table.windows.get('page-Schedule');
      assert.deepEqual([state.x, state.y, state.w, state.h], [45, 38, ...expected]);
      await settle();
    } finally { dom.window.close(); }
  }
});

test('the GM eye sends a one-shot launcher, including the same window twice, and Schedule collapses to the rail', async () => {
  const dom = openTable([], w => {
    w.TABLE_CONFIG.isGM = true;
    installClock(w);
  });
  const w = dom.window;
  try {
    const clock = w.document.querySelector('#rail .rail-clock');
    assert.match(clock.textContent, /Evening ½/);
    assert.equal(clock.querySelector('svg').dataset.phase, 'block3');
    w.document.querySelector('#rail .rail-next').click();
    assert.deepEqual(w.PartyTime.changes, ['next']);
    assert.ok(!w.Table.windows.has('page-Schedule'));
    clock.dispatchEvent(new w.MouseEvent('mouseenter'));
    assert.match(w.document.querySelector('#tip').textContent, /Tuesday · Evening \(half block\)/);
    clock.click();
    const schedule = w.Table.windows.get('page-Schedule');
    assert.deepEqual([schedule.state.w, schedule.state.h], [640, 352]);
    const eye = schedule.node.querySelector('[data-b=share]');
    eye.click();
    await settle();
    eye.click();
    await settle();
    assert.deepEqual(w.PartyTime.sent, ['Schedule', 'Schedule']);
    schedule.node.querySelector('[data-b=min]').click();
    assert.ok(schedule.state.min);
    assert.equal(w.document.querySelectorAll('#tray button').length, 0);
    clock.click();
    assert.equal(w.Table.windows.get('page-Schedule'), schedule);
    assert.ok(!schedule.state.min);
  } finally { w.close(); }
});

test('an incoming player request restores one local window and can only open the owner’s sheet', async () => {
  const dom = openTable([{ id: 'other', name: 'Other', own: false }, { id: 'alice', name: 'Alice', own: true }], installClock);
  assert.equal(dom.window.document.querySelector('.rail-next'), null);
  const w = dom.window;
  try {
    await w.PartyTime.receive('sheet');
    assert.ok(w.Table.windows.has('sheet-alice'));
    assert.ok(!w.Table.windows.has('sheet-other'));
    await w.PartyTime.receive('Players');
    assert.ok(!w.Table.windows.has('page-Players'));
    await w.PartyTime.receive('Schedule');
    const schedule = w.Table.windows.get('page-Schedule');
    w.Table.dock(schedule, 'left', false);
    await w.PartyTime.receive('Schedule');
    assert.ok(schedule.state.open);
    assert.equal(w.document.querySelectorAll('iframe[title="Schedule"]').length, 1);
    assert.equal(w.document.querySelectorAll('[data-b=share]').length, 0);
  } finally { w.close(); }
});

test('slow party and test reads coalesce, back off after failure, and resume from the last successful stamp', async () => {
  const ticks = new Map(), reads = [], finish = [];
  let now = 100000;
  const dom = openTable([{ id: 'alice', name: 'Alice', own: true }], w => {
    const original = w.fetch;
    w.Date.now = () => now;
    w.setInterval = (fn, ms) => ticks.set(ms, fn);
    w.fetch = (url, options) => {
      url = String(url);
      if (!url.includes('party-vitals') && !options?.body?.includes('chat_test_state')) return original(url);
      reads.push(url.includes('party-vitals') ? url : options.body);
      return new Promise(resolve => finish.push(resolve));
    };
  });
  try {
    await settle();
    const tick = () => { ticks.get(4000)(); ticks.get(3000)(); };
    tick(); tick(); tick();
    assert.equal(reads.length, 2);
    for (const resolve of finish.splice(0)) resolve({ json: async () => ({ success: true, stamp: 'saved', party: {}, tests: [] }) });
    await settle(); now += 4000; tick(); await settle();
    assert.match(reads[2], /since=saved/); assert.match(reads[3], /stamp=saved/);
    for (const resolve of finish.splice(0)) resolve({ json: async () => { throw Error('522'); } });
    await settle(); now += 4000; tick(); await settle();
    assert.equal(reads.length, 4);
    now += 4000; tick(); await settle();
    assert.deepEqual(reads.slice(4), reads.slice(2, 4));
  } finally { dom.window.close(); }
});

test('a full chat history still counts arrivals, read messages and a clear in the Table', async () => {
  const ticks = new Map();
  const dom = openTable([{ id: 'alice', name: 'Alice', own: true }], w => {
    w.setInterval = (fn, ms) => ticks.set(ms, fn);
  });
  const w = dom.window;
  try {
    await settle();
    const chat = w.Table.windows.get('chat');
    const history = Array.from({ length: 100 }, (_, i) => ({ id: String(i + 1), time: i + 1 }));
    chat.node.querySelector('iframe').contentWindow.dashboardChat = { historyCursor: () => history };
    const update = () => {
      ticks.get(1000)();
      return w.document.querySelector('#rail [data-k="chat"] .count')?.textContent || '';
    };
    assert.equal(update(), '');
    history.shift();
    history.push({ id: '101', time: 101 });
    assert.equal(update(), '1');
    w.Table.setOpen(chat, true);
    assert.equal(update(), '');
    w.Table.setOpen(chat, false);
    history.shift();
    history.push({ id: '102', time: 102 });
    assert.equal(update(), '1');
    history.length = 0;
    assert.equal(update(), '');
    history.push({ id: 'new', time: 103 });
    assert.equal(update(), '1');
  } finally { w.close(); }
});

test('a shared Table read covers only the same account, channel and cursor. Each frame gets its own data', async () => {
  const dom = openTable([{ id: 'alice', name: 'Alice', own: true }]);
  const read = dom.window.Table.sharedRead;
  const caller = {}, frame = {};
  let count = 0;
  const load = async () => ({ items: [++count] });
  try {
    const a = read(caller, 'alice', 'chat', 'abc', load);
    const b = read(frame, 'alice', 'chat', 'abc', load);
    (await a).items.push(99);
    assert.deepEqual(Array.from((await b).items), [1]);
    assert.equal((await read(frame, 'bob', 'chat', 'abc', load)).items[0], 2);
    assert.equal((await read(frame, 'alice', 'chat', 'xyz', load)).items[0], 3);
    assert.equal((await read(caller, 'alice', 'party', 'other', load)).items[0], 4);
    await assert.rejects(read(frame, 'alice', 'party', 'new', async () => { throw Error('503'); }));
    assert.equal((await read(caller, 'alice', 'party', 'new', load)).items[0], 5);
  } finally { dom.window.close(); }
});

// Brandon, December 8, 2026: "Get rid of the prep button. Get rid of the map quality (don't need that in there). Put
// the aura boxes into a dropdown so it doesn't take up so much space. And add a sound slider for the extra sounds."
test('the S menu: no Prep, no map quality, the aura boxes in a dropdown, and a sound slider', async () => {
  const dom = openTable(); const w = dom.window;
  try {
    await settle();
    w.document.querySelector('#rail .logo').click();
    const names = [...w.document.querySelectorAll('.flyout .menu-row span')].map((n) => n.textContent);
    assert.ok(names.includes('Clear the table'));
    assert.ok(!names.includes('Prep'));
    assert.doesNotMatch(w.document.querySelector('.flyout').textContent, /Map quality/);
  } finally { dom.window.close(); }
  const apps = read('table-apps.js');
  assert.doesNotMatch(apps, /qualityRows|setQuality|t: 'Prep'/);
  assert.match(apps, /<select data-aura-box /, 'one dropdown, not a row for each strength');
  assert.match(apps, /<input type="range" min="0" max="100" step="5" value="\$\{percent\}" data-sound-volume /);
  assert.match(apps, /localStorage\.setItem\(MQ\.SOUND_VOLUME_KEY, String\(value \/ 100\)\)/);
  assert.match(apps, /shown\.forEach\(\(r\) => r\.wire\?\.\(f\)\);/);
});

test('a window grip resizes by how far the pointer moved (not by where the window is)', async () => {
  const dom = openTable(); const w = dom.window;
  try {
    await settle();
    const map = w.Table.windows.get('map');
    const before = { ...map.state };
    const grip = map.node.querySelector('.grip.se');
    grip.dispatchEvent(pointer(w, 'pointerdown', 900, 700));
    grip.dispatchEvent(pointer(w, 'pointermove', 850, 650));
    grip.dispatchEvent(pointer(w, 'pointerup', 850, 650));
    assert.equal(map.state.w, before.w - 50);
    assert.equal(map.state.h, before.h - 50);
    assert.equal(map.state.x, before.x, 'the window stays where it is');
  } finally { dom.window.close(); }
});

test('a hero card is not moved in the page by a press (that lost the click, and the double-click that opens the sheet)', async () => {
  const dom = openTable(); const w = dom.window;
  try {
    await settle();
    const cards = () => [...w.document.querySelectorAll('.card[data-hero]')];
    const first = cards()[0];
    assert.notEqual(cards().at(-1), first);
    first.dispatchEvent(pointer(w, 'pointerdown', 60, 60));
    first.dispatchEvent(pointer(w, 'pointerup', 60, 60));
    assert.equal(cards()[0], first, 'a plain press leaves the card where it is in the page');
    // The second quick press, a few pixels off (a real hand wobbles), is the double-click that opens the sheet.
    first.dispatchEvent(pointer(w, 'pointerdown', 64, 63));
    first.dispatchEvent(pointer(w, 'pointermove', 66, 64));
    first.dispatchEvent(pointer(w, 'pointerup', 66, 64));
    assert.ok(w.Table.windows.has('sheet-' + first.dataset.hero), 'the double-click opens that hero\'s sheet');
    // A drag still brings the card to the front.
    first.dispatchEvent(pointer(w, 'pointerdown', 60, 60));
    first.dispatchEvent(pointer(w, 'pointermove', 120, 90));
    first.dispatchEvent(pointer(w, 'pointerup', 120, 90));
    assert.equal(cards().at(-1), first);
    assert.equal(first.style.left, '60px', 'moved by the drag (jsdom has no layout: it starts from offsetLeft 0)');
  } finally { dom.window.close(); }
});

test('closing a full-screen map takes its tools off the rail', async () => {
  const dom = openTable(); const w = dom.window;
  try {
    await settle();
    const map = w.Table.windows.get('map');
    w.Table.maximize(map, true);
    w.document.getElementById('map-tools').innerHTML = '<button class="rail-btn" data-rtool="view"></button>';
    w.Table.closeWindow(map);
    assert.equal(w.document.querySelectorAll('#map-tools [data-rtool]').length, 0);
    assert.equal(w.document.body.classList.contains('map-docked'), false);
  } finally { dom.window.close(); }
});

test('flyout search hides rows (the rows\' display does not win over [hidden]); the hero list draws no initials over portraits', () => {
  const css = read('table.css');
  assert.match(css, /\.flyout \[hidden\] \{ display: none !important; \}/);
  assert.match(css, /@media \(max-height: 860px\) \{\s*body\.map-docked #rail \.rail-label \{ display: none; \}/, 'a short screen keeps every map tool on the rail in sight');
  assert.match(read('table-apps.js'), /\$\{\(h\.pic \|\| h\.picUrl\) && SERVED \? '' : initials\(h\.name\)\}<\/div><div class="txt">/);
});

test('the map strip: menus open under the two-row top bar (106px), a second press closes them, the damage box opens beside the strip', () => {
  const js = read('vtt-embed.js');
  assert.match(js, /const TOP_BAR = 106;/);
  assert.match(js, /menu\.style\.top = Math\.max\(topBarBottom\(\) \+ 6,/);
  assert.match(js, /if \(t\?\.menu && menu && menuTool === id\) \{ closeMenu\(\); return true; \}/);
  assert.match(js, /classList\.contains\('vtt-damage-heal'\)/);
  assert.match(read('vtt-embed.css'), /html\.vtt-embed \.vtt-board__condition-banner-region \{ z-index: 1290; \}/, 'the new-fight banner and its Undo sit above the hero panel');
});
