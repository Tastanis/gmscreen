// Writes down the files the opening view asks for (opening-files.txt), so that index.php can have them fetched from the first moment. Run it when what stands on the campus from the start has changed.
//   a Chrome with --remote-debugging-port=9333, signed in to a running copy of the site, then:   node tools/opening-files.mjs <address of map3d/index.php> opening-files.txt [the folder playwright-core is in]
import { createRequire } from 'node:module'; import { readFileSync, writeFileSync } from 'node:fs';
const [, , address, out, from = process.cwd()] = process.argv, { chromium } = createRequire(from + '/package.json')('playwright-core');
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333', { timeout: 20000 }), page = await browser.contexts()[0].newPage(); await page.setViewportSize({ width: 1920, height: 1080 });
await page.goto(address, { waitUntil: 'commit' }); await page.waitForFunction(() => window.__sx && __sx.U.uTime.value > .1 && !document.getElementById('opening'), null, { timeout: 80000, polling: 100 }); await page.waitForTimeout(2500);
const all = await page.evaluate(() => performance.getEntriesByType('resource').map(e => decodeURIComponent(e.name.split('?')[0]).split('/map3d/')[1] || ''));
const names = [...new Set(all.filter(n => /\.(glb|webp|png|jpg|bin)$/.test(n) && !/opening-|terrain\/|shaders-|woods-1/.test(n)))], building = n => /halls\/|silverquill/.test(n) ? 0 : 1; names.sort((a, b) => building(a) - building(b));
const head = readFileSync(out, 'utf8').split('\n').filter(l => l.startsWith('#')); writeFileSync(out, head.concat(names).join('\n') + '\n'); console.log(names.length + ' files'); process.exit(0);
