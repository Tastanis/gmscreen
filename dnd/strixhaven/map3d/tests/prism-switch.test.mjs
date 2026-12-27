import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const page = readFileSync(new URL('../index.php', import.meta.url), 'utf8'), php = spawnSync('php', ['-v']).status === 0;

test('only the GM can wake the prism, everybody sees it, and Undo and Clear leave it be', { skip: !php && 'PHP is not here' }, async () => {
  const site = mkdtempSync(join(tmpdir(), 'prism-')), port = 20000 + process.pid % 20000;
  mkdirSync(join(site, 'strixhaven/map/api'), { recursive: true }); mkdirSync(join(site, 'includes')); mkdirSync(join(site, 'sessions'));
  copyFileSync(new URL('../../map/api/player-path-api.php', import.meta.url), join(site, 'strixhaven/map/api/player-path-api.php'));
  writeFileSync(join(site, 'includes/players.php'), '<?php function players_gate() {}');
  writeFileSync(join(site, 'who.php'), "<?php if (session_status() !== PHP_SESSION_ACTIVE) session_start(); $_SESSION['logged_in'] = true; $_SESSION['user'] = $_SERVER['HTTP_X_TEST_USER'] ?? 'nobody';");
  const server = spawn('php', ['-d', 'session.save_path=' + join(site, 'sessions'), '-d', 'auto_prepend_file=' + join(site, 'who.php'), '-d', 'display_errors=0', '-S', '127.0.0.1:' + port, '-t', site], { stdio: 'ignore' });
  const url = `http://127.0.0.1:${port}/strixhaven/map/api/player-path-api.php`;
  const ask = async (user, body) => { const r = await fetch(body ? url : url + '?action=get_state', { method: body ? 'POST' : 'GET', headers: { 'X-Test-User': user, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return [r.status, await r.json()]; };
  try {
    for (let i = 0; i < 60; i++) { try { await ask('sharon'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    assert.equal((await ask('sharon'))[1].data.scene.prism, false, 'asleep to begin with');
    const [status, refused] = await ask('sharon', { action: 'set_scene', prism: true }); assert.notEqual(status, 200); assert.equal(refused.success, false); assert.equal((await ask('GM'))[1].data.scene.prism, false, 'a player cannot wake it');
    assert.equal((await ask('GM', { action: 'set_scene', prism: true }))[1].data.scene.prism, true); assert.equal((await ask('sharon'))[1].data.scene.prism, true, 'and the players see it');
    await ask('sharon', { action: 'save_marker', q: 1, r: 2, note: 'here' }); await ask('sharon', { action: 'undo' }); assert.equal((await ask('sharon', { action: 'clear_all' }))[1].data.scene.prism, true);
    assert.equal((await ask('GM', { action: 'set_scene', prism: false }))[1].data.scene.prism, false);
  } finally { server.kill(); await new Promise(r => server.once('exit', r)); rmSync(site, { recursive: true, force: true }); }
});

test('the prism button is for the GM alone, only below ground, and asks for nothing on a timer of its own', () => {
  assert.match(page, /<button id="prismToggle" class="gm-only" hidden/); assert.match(page, /#prismToggle\[hidden\] \{ display: none !important; \}/);
  assert.match(page, /\$\('prismToggle'\)\.hidden = on;/); assert.match(page, /function applyPath\(st\) \{ if \(st\.scene && window\.__sx\) setPrism/);
  assert.equal(page.split("'?action=get_state'").length, 2, 'one read of the shared state, as before');
});
