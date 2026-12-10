// How loud each of the board's sounds is, and what to play each at so they are all about as loud as each other
// (Brandon, December 8, 2026: "Make sure they are all about the same db level so that lowering it doesn't lower some
// too much and others not enough").
//
//   node sound-levels.cjs <site> [target] [playwright]
//     <site>       a running copy of the site, e.g. http://127.0.0.1:18797
//     [target]     the loudness to bring each to (LUFS, default: as loud as the quietest turn sound can go)
//     [playwright] where Playwright is, if `require('playwright')` does not find it
//   SOUND_LEVELS_BROWSER=chrome uses the Chrome on this computer instead of Playwright's own browser.
//
// Each move sound is played by the board's own code (board3d/move-sounds.mjs) into a recording instead of the
// speakers, so it is measured as it leaves the limiter. Each turn sound (assets/js/ui/turn-sounds.mjs) is a file
// played as it is. Loudness is the loudest 0.4 seconds of each, weighted for the ear (ITU-R BS.1770 K-weighting).
// Prints the LEVEL table for move-sounds.mjs and the `level` of each turn sound. It changes no file.
const [site, targetArg, where] = process.argv.slice(2);
if (!site) { console.error('usage: node sound-levels.cjs <site> [target LUFS] [path to playwright]'); process.exit(2); }
const { chromium } = require(where || 'playwright');

const MOVES = { step: ['step', { seconds: 1, squares: 3 }], fling: ['draw', {}], hit: ['hit', {}], teleport: ['vanish', {}],
  wood: ['break', { materials: ['wood'] }], stone: ['break', { materials: ['stone'] }], glass: ['break', { materials: ['glass'] }], metal: ['break', { materials: ['metal'] }] };
const TURNS = { combat: 'combat-start.wav', choose: 'allies-choose.wav', turn: 'turn-taken.wav', end: 'turn-ended.wav' };

// Runs in the page: the loudest 0.4 s of these samples (48 kHz), K-weighted, in LUFS, and the highest peak.
function loudness(samples) {
  const filter = (x, b, a) => { const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i += 1) { const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; };
  const shelf = filter(samples, [1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585]);
  const k = filter(shelf, [1, -2, 1], [1, -1.99004745483398, 0.99007225036621]);
  const window = 19200, hop = 2400; let best = 0, peak = 0;
  for (let i = 0; i < samples.length; i += 1) peak = Math.max(peak, Math.abs(samples[i]));
  for (let start = 0; start + window <= k.length; start += hop) { let sum = 0; for (let i = start; i < start + window; i += 1) sum += k[i] * k[i]; best = Math.max(best, sum / window); }
  return { lufs: best > 0 ? -0.691 + 10 * Math.log10(best) : -120, peak };
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.SOUND_LEVELS_BROWSER || undefined, headless: true });
  const measureMove = async (name, level) => {
    const page = await browser.newPage();
    await page.goto(site + '/dnd/vtt/board3d/assets/sounds/README.md');
    const out = await page.evaluate(async ({ event, details, name, level, loud }) => {
      window.AudioContext = class extends OfflineAudioContext { constructor() { super(1, 48000 * 4, 48000); window.heard = this; } get state() { return 'running'; } resume() { return Promise.resolve(); } };
      localStorage.setItem('vtt-sound-volume', '1'); localStorage.removeItem('vttMoveSounds');
      const sounds = await import('/dnd/vtt/board3d/move-sounds.mjs?measure=' + Date.now());
      sounds.LEVEL[name] = level;
      document.dispatchEvent(new Event('pointerdown'));
      await new Promise((done) => setTimeout(done, 1200)); // the recordings are fetched
      if (!sounds.playMoveSound(event, details, 0)) return null;
      const buffer = await window.heard.startRendering();
      return new Function('return ' + loud)()(buffer.getChannelData(0));
    }, { event: MOVES[name][0], details: MOVES[name][1], name, level, loud: loudness.toString() });
    await page.close();
    return out;
  };
  const page = await browser.newPage();
  await page.goto(site + '/dnd/vtt/assets/sounds/README.md');
  const turns = {};
  for (const [name, file] of Object.entries(TURNS)) turns[name] = await page.evaluate(async ({ file, loud }) => {
    const bytes = await (await fetch('/dnd/vtt/assets/sounds/' + file)).arrayBuffer();
    const buffer = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytes);
    return new Function('return ' + loud)()(buffer.getChannelData(0));
  }, { file, loud: loudness.toString() });
  await page.close();

  const quietestTurn = Math.min(...Object.values(turns).map((m) => m.lufs));
  const target = Number.isFinite(Number.parseFloat(targetArg)) ? Number.parseFloat(targetArg) : quietestTurn;
  console.log('target', target.toFixed(1), 'LUFS');
  console.log('\nturn sounds (the file as it is, then the level to play it at)');
  for (const [name, m] of Object.entries(turns)) console.log(' ', name.padEnd(9), m.lufs.toFixed(1).padStart(6), 'LUFS  peak', m.peak.toFixed(2), ' level', Math.min(1, 10 ** ((target - m.lufs) / 20)).toFixed(2));
  console.log('\nmove sounds (through the limiter: at 0.8 or, the walk, 1; then the level that brings it to the target)');
  const table = {};
  for (const name of Object.keys(MOVES)) {
    let level = name === 'step' ? 1 : 0.8, m = await measureMove(name, level);
    if (!m) { console.log(' ', name, 'was not played'); continue; }
    const first = m.lufs;
    for (let round = 0; round < 4 && Math.abs(m.lufs - target) > 0.25; round += 1) { level = Math.max(0.02, Math.min(4, level * 10 ** ((target - m.lufs) / 20))); m = await measureMove(name, level); }
    table[name] = Number(level.toFixed(2));
    console.log(' ', name.padEnd(9), first.toFixed(1).padStart(6), 'LUFS ->', m.lufs.toFixed(1).padStart(6), 'LUFS  peak', m.peak.toFixed(2), ' level', level.toFixed(2));
  }
  console.log('\nLEVEL =', JSON.stringify(table));
  await browser.close();
})().catch((error) => { console.error(error); process.exit(1); });
