// Tokens are shown moving (Brandon, December 3, 2026). A walk: "instead of teleporting them instantly to the end
// location, it would basically shift them or like slide them across the map, following the movement pattern ... for
// close ones, it should take about a second. For far away ones, it should never take longer than 2 seconds." A push or
// a pull: "almost like setting up a slingshot, move it the opposite direction that it's about to go, like a tiny bit
// ... and then it will fling forward ... if it hits a wall, it should hit the wall, shake the token, and then set it
// down in front of the wall." A teleport: "shake the token for a moment, and then have the token disappear and
// reappear". And: "it needs to not slow things down ... or be like the massive calculation. It just follows the path."
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planMotion, createTokenMotion, walkSeconds, pointOnLine } from '../../../../board3d/token-motion.mjs';
import { RECORDED, SOUNDS, playMoveSound } from '../../../../board3d/move-sounds.mjs';

const at = (x, y, z = 0) => ({ x, y, z });
const near = (a, b, by = 0.02) => Math.abs(a - b) <= by;

test('a walk takes about a second close by and never more than two', () => {
  assert.equal(walkSeconds(1), 0.9);
  assert.ok(walkSeconds(5) > 1.1 && walkSeconds(5) < 1.4);
  assert.equal(walkSeconds(14), 2);
  assert.equal(walkSeconds(60), 2);
});

test('a walk follows its corners, not the straight line between its ends', () => {
  const plan = planMotion({ kind: 'walk', points: [at(0, 0), at(4, 0), at(4, 4)] });
  assert.equal(plan.seconds, walkSeconds(8));
  assert.deepEqual(plan.at(0), at(0, 0));
  const corner = plan.at(plan.seconds / 2);
  assert.ok(near(corner.x, 4, 0.05) && near(corner.y, 0, 0.05), 'half way along it is at the corner, not at 2,2');
  const end = plan.at(plan.seconds);
  assert.ok(near(end.x, 4) && near(end.y, 4));
  assert.deepEqual(pointOnLine([at(0, 0, 0), at(2, 0, 2)], 0.5), at(1, 0, 1), 'and climbs with the ground between corners');
});

test('a push winds up the other way, flings, and shakes where it struck', () => {
  const plan = planMotion({ kind: 'push', points: [at(0, 0), at(0, 6)], hit: true });
  assert.ok(plan.at(0.3).y < -0.2, 'first it is drawn back, away from where it is going');
  assert.ok(plan.at(0.3).y > -0.6, 'by less than half a square');
  const [, flingMark] = plan.marks[0], landAt = plan.marks[1][0];
  assert.equal(flingMark, 'fling');
  assert.ok(landAt - plan.marks[0][0] <= 0.5, 'the fling itself is quick');
  const struck = plan.at(landAt + 0.01);
  assert.ok(struck.y > 6 && struck.shake > 0.8, 'it goes a little into what stopped it, and shakes');
  const settled = plan.at(plan.seconds - 0.001);
  assert.ok(near(settled.y, 6) && settled.shake < 0.05, 'and is set down on its square');
  // Nothing in the way: no shake.
  const clear = planMotion({ kind: 'pull', points: [at(0, 6), at(0, 1)] });
  assert.ok(clear.at(0.3).y > 6.2, 'a pull winds up away from the puller');
  assert.equal(clear.at(clear.marks[1][0] + 0.05).shake, 0);
});

test('observers follow a late bend beyond the former 24-corner cutoff', () => {
  const motion = createTokenMotion({ heightAt: () => 0 });
  const path = Array.from({length:28}, (_,i) => at(i+1, i%2));
  path.push(at(28,12), at(30,12));
  const plan = motion.begin('cal', {kind:'walk', from:at(0,0), to:at(30,0), path}, 0);
  assert.ok(plan && plan.seconds <= 2);
  let maxY = 0;
  for (let i=0;i<200;i++) maxY = Math.max(maxY,plan.at(plan.seconds*i/200).y);
  assert.ok(near(maxY,12));
  assert.equal(plan.to.x,30);
  assert.equal(plan.to.y,0);
});

test('a teleport shakes, is gone, and is back on its new square', () => {
  const plan = planMotion({ kind: 'teleport', points: [at(1, 1), at(9, 9)] });
  const early = plan.at(0.2);
  assert.ok(early.x === 1 && early.shake > 0 && !early.gone, 'it shakes where it stands');
  const [vanish, appear] = plan.marks;
  assert.deepEqual([vanish[1], appear[1]], ['vanish', 'appear']);
  assert.equal(plan.at((vanish[0] + appear[0]) / 2).gone, true);
  const back = plan.at(appear[0] + 0.05);
  assert.ok(back.x === 9 && !back.gone && back.grow > 0 && back.grow < 1, 'and grows back where it lands');
  assert.ok(plan.seconds < 1.2);
});

test('the board is watched for moves: the first sight of a token is not one, a change of square is', () => {
  const motion = createTokenMotion({ heightAt: () => 0 });
  const receipt = { a: { key: 'op-1', kind: 'walk', path: [], hit: false } };
  assert.deepEqual(motion.see([{ id: 'a', x: 0.5, y: 0.5, z: 0 }], (id) => receipt[id], 0), [], 'a board just opened moves nothing');
  assert.equal(motion.busy, false);
  // It walked, round a corner.
  receipt.a = { key: 'op-2', kind: 'walk', path: [{ x: 0.5, y: 0.5 }, { x: 4.5, y: 0.5 }, { x: 4.5, y: 3.5 }], hit: false };
  const begun = motion.see([{ id: 'a', x: 4.5, y: 3.5, z: 0 }], (id) => receipt[id], 1000);
  assert.equal(begun.length, 1);
  assert.equal(begun[0].plan.kind, 'walk');
  assert.ok(motion.busy);
  const start = motion.at('a', 1000);
  assert.ok(near(start.x, 0.5) && near(start.y, 0.5), 'it starts from where it stood');
  const half = motion.at('a', 1000 + begun[0].plan.seconds * 500);
  assert.ok(near(half.y, 0.5, 0.35) && half.x > 3.5, 'and goes by the corner');
  assert.deepEqual(motion.moments(1010).map((m) => m.event), ['step']);
  assert.equal(motion.at('a', 1000 + begun[0].plan.seconds * 1000 + 1), null, 'when it is there nothing more is said');
  assert.equal(motion.busy, false);
  // Height alone (the ground raised under it, a lift) is not a move.
  assert.deepEqual(motion.see([{ id: 'a', x: 4.5, y: 3.5, z: 3 }], (id) => receipt[id], 9000), []);
  // A change of square with no new receipt (an undo, going back in the History): it is set down there at once.
  // Brandon, December 3, 2026: "It should just pop everything to where it is."
  assert.deepEqual(motion.see([{ id: 'a', x: 0.5, y: 0.5, z: 3 }], (id) => receipt[id], 20000), []);
  assert.equal(motion.at('a', 20001), null);
  // The same when the undo leaves an older receipt as the newest one: it has a new key, but says no kind.
  receipt.a = { key: 'op-3', kind: 'push', path: [], hit: false };
  assert.equal(motion.see([{ id: 'a', x: 6.5, y: 0.5, z: 3 }], (id) => receipt[id], 21000).length, 1);
  receipt.a = { key: 'op-1', kind: null, path: [], hit: false };
  assert.deepEqual(motion.see([{ id: 'a', x: 0.5, y: 0.5, z: 3 }], (id) => receipt[id], 21100), [], 'an undo in the middle of a move stops it');
  assert.equal(motion.busy, false);
  // A token that leaves the board is forgotten.
  motion.see([], () => null, 30000);
  assert.equal(motion.busy, false);
});

test('a local animation already in progress is never replayed when the board catches up', () => {
  const motion = createTokenMotion();
  motion.see([{ id: 'a', x: 0.5, y: 0.5, z: 0 }], () => ({ key: 'op-1' }), 0);
  assert.ok(motion.begin('a', { kind: 'walk', from: { x: 0.5, y: 0.5, z: 0 }, to: { x: 5.5, y: 0.5, z: 0 } }, 100));
  // The board now has it on the new square, then the server's receipt arrives: neither starts it again.
  assert.deepEqual(motion.see([{ id: 'a', x: 5.5, y: 0.5, z: 0 }], () => ({ key: 'op-1' }), 300), []);
  assert.deepEqual(motion.see([{ id: 'a', x: 5.5, y: 0.5, z: 0 }], () => ({ key: 'op-2', kind: 'walk', path: [], hit: false }), 700), []);
  assert.ok(motion.at('a', 800).x > 1 && motion.at('a', 800).x < 5.5, 'it is still on its way from the first showing');
  // A drop the server refuses: stopped.
  motion.stop('a');
  assert.equal(motion.at('a', 810), null);
});

test('releasing the cursor alone cannot play a walk before its checks or a forced move before its receipt', async () => {
  const source = readFileSync(new URL('../../../../board3d/integration.mjs', import.meta.url), 'utf8');
  const body = source.slice(source.indexOf('async function commit(hit,'), source.indexOf('function settleRoute('));
  const make = new Function('deps', `with(deps){ ${body} return commit; }`);
  for (const kind of ['walk', 'forced']) for (const accepted of [false, true]) {
    const motion = createTokenMotion({heightAt: () => 0});
    const start = {id:'a', x:.5, y:.5, z:0}, dest = {...start, x:4.5};
    const goal = {column:4, row:0};
    let release, held = dest;
    const pending = new Promise(resolve => { release = resolve; });
    const displayed={pieces:[{points:[start,dest]}]},collapse=[];
    const ask=kind==='walk'&&!accepted;
    const commit = make({
      context:{busy:false}, mayMove:()=>true, movementKind:()=>kind, destination:()=>goal,
      heldRoute:kind==='walk'?displayed:null,walking:k=>k==='walk',
      getCurrentMeasurementPresentation:()=>null, cancelDrag(){ held = null; },
      view:{collapseMovementRoute(route){collapse.push(route);}}, document:{querySelector:()=>null}, motion,
      bridge:{ move(input){ assert.equal(held, null); assert.equal(input.routeOptions,undefined); return pending; }, getContext:()=>({}) },
    });
    motion.see([start], () => ({key:'before'}), 0);
    const result = commit({z:0}, {id:'a'}, {}, {placementId:'a', ...goal, surfaceElevation:0,needsChoice:ask});
    assert.equal(held, null);
    assert.deepEqual(collapse,[kind==='walk'&&!ask?{...displayed,walkPlan:true}:null]);
    if(collapse[0])assert.notEqual(collapse[0].pieces,displayed.pieces);
    assert.equal(motion.busy, false);
    assert.deepEqual(motion.see([start], () => ({key:'before'}), 9000), []);
    release({accepted, reason:'said'});
    await result;
    assert.equal(motion.busy, false);
    const position = accepted ? dest : start;
    const receipt = () => ({key:accepted ? 'after' : 'before', kind:kind==='forced'?'slide':'walk', path:[]});
    assert.equal(motion.see([position], receipt, 9100).length, Number(accepted));
    assert.deepEqual(motion.see([position], receipt, 9400), []);
  }
});

test('a push this page made learns from the server that it struck something', () => {
  const motion = createTokenMotion();
  const see = (x, known, now) => motion.see([{ id: 'g', x, y: 0.5, z: 0 }], () => known, now);
  see(0.5, { key: 'op-1' }, 0);
  // The page's own word for it first (no receipt yet): a push.
  const begun = see(6.5, { key: 'hint:1', kind: 'push', path: [], hit: false }, 1000);
  assert.equal(begun[0].plan.kind, 'push');
  assert.equal(begun[0].plan.hit, false);
  motion.settle(1000);
  // The receipt, while it is still winding up: it will shake when it lands.
  assert.deepEqual(see(6.5, { key: 'op-2', kind: 'push', path: [], hit: true }, 1200), []);
  assert.equal(begun[0].plan.hit, true);
  const landAt = 1000 + begun[0].plan.marks[1][0] * 1000;
  assert.ok(motion.at('g', landAt + 20).shake > 0.5);
  // Or the receipt comes after it has already landed and settled: it shakes then, and the page is told so.
  const late = createTokenMotion();
  late.see([{ id: 'g', x: 0.5, y: 0.5, z: 0 }], () => ({ key: 'op-1' }), 0);
  late.see([{ id: 'g', x: 6.5, y: 0.5, z: 0 }], () => ({ key: 'hint:1', kind: 'push', path: [], hit: false }), 1000);
  late.settle(1000);
  assert.equal(late.at('g', 4000), null);
  const told = late.see([{ id: 'g', x: 6.5, y: 0.5, z: 0 }], () => ({ key: 'op-2', kind: 'push', path: [], hit: true }), 4000);
  assert.equal(told.length, 1);
  assert.equal(told[0].late, true);
  assert.ok(late.at('g', 4010).shake > 0.5);
});

// Brandon, December 8, 2026: "With the pushing the sound doesn't match the movement. Let's hold the movement till the
// calculations are done then do the pull and slide thing. so that everything lines up."
test('a push stands still until the page is drawing smoothly, then its pull back, fling and sound start together', () => {
  const motion = createTokenMotion();
  const see = (x, known, now) => motion.see([{ id: 'g', x, y: 0.5, z: 0 }], () => known, now);
  see(0.5, { key: 'op-1' }, 0);
  see(6.5, { key: 'op-2', kind: 'push', path: [], hit: false }, 1000);
  // The page is still busy with the move (slow frames): the token has not stirred and nothing is heard.
  assert.equal(motion.settle(1100, false), 0);
  assert.deepEqual(motion.moments(1400), []);
  assert.equal(motion.at('g', 1400).x, 0.5, 'it stands where it was');
  assert.equal(motion.busy, true);
  // A quick frame: it goes, from its very beginning, whatever time has passed.
  assert.equal(motion.settle(1400, true), 1);
  assert.deepEqual(motion.moments(1400).map((m) => m.event), ['draw'], 'the stretch is heard as the pull back begins');
  assert.ok(motion.at('g', 1650).x < 0.5, 'drawing back');
  assert.deepEqual(motion.moments(1400 + 510).map((m) => m.event), ['fling']);
  assert.ok(motion.at('g', 1400 + 820).x > 2, 'flung');
  // A page that never has a quick frame lets it go anyway after a second and a half.
  const slow = createTokenMotion();
  slow.see([{ id: 'g', x: 0.5, y: 0.5, z: 0 }], () => ({ key: 'op-1' }), 0);
  slow.see([{ id: 'g', x: 6.5, y: 0.5, z: 0 }], () => ({ key: 'op-2', kind: 'push', path: [], hit: false }), 1000);
  assert.equal(slow.settle(2000, false), 0);
  assert.equal(slow.settle(2600, false), 1);
  // A walk does not wait.
  const walk = createTokenMotion();
  walk.see([{ id: 'g', x: 0.5, y: 0.5, z: 0 }], () => ({ key: 'op-1' }), 0);
  walk.see([{ id: 'g', x: 6.5, y: 0.5, z: 0 }], () => ({ key: 'op-2', kind: 'walk', path: [] }), 1000);
  assert.ok(walk.at('g', 1500).x > 0.5);
  const page = readFileSync(new URL('../../../../board3d/integration.mjs', import.meta.url), 'utf8');
  assert.match(page, /if\(motion\.busy\)motion\.settle\(now,dt<\.08&&!begun\?\.length\);/);
  assert.doesNotMatch(page, /motion\.begin\(/, 'a release cannot animate an unconfirmed walk, teleport or push');
});

test('it is wired to the board, costs nothing while nothing moves, and has a sound for each kind', () => {
  const board = readFileSync(new URL('../../../../board3d/integration.mjs', import.meta.url), 'utf8');
  // Looked for only when the board's tokens change; the drawn tokens are only made over while one is moving.
  assert.match(board, /if\(motionFor!==recordsCache\)\{motionFor=recordsCache;begun=motion\.see\(recordsCache\.records,moveOf,now\);\}/);
  assert.match(board, /const records=moving\|\|held\?recordsCache\.records\.map\(/);
  assert.match(board, /:recordsCache\.records;/);
  // The display starts only on submission of an approved walk leg.
  assert.match(board, /motion\.startWalk\(id,/);
  assert.match(board, /if\(held\?\.id===r\.id\)return \{\.\.\.r,\.\.\.held\}/);
  assert.match(board, /cancelDrag\(\);view\?\.collapseMovementRoute/);
  assert.doesNotMatch(board, /recordById\.set\(landing\.id/);
  assert.match(board, /if\(!guide\|\|guide\.committing\)/);
  // A new scene starts afresh: nothing slides in from where another scene's token stood.
  assert.match(board, /moveFx=createMoveFx\(view\.scene\);motion\.forget\(\);motionFor=null;/);
  assert.match(board, /else if\(m\.event==='vanish'\)\{playMoveSound\('vanish',\{\},now\);moveFx\?\.burst\('vanish',m\.plan\.from,size\);\}/);
  assert.match(board, /else if\(m\.event==='land'\)\{if\(m\.plan\.hit\)\{playMoveSound\('hit',\{\},now\);moveFx\?\.burst\('puff',m\.plan\.to,size\);\}\}/);
  // The page that makes a push or a teleport says so at once (the server's receipt comes a moment later).
  const page = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
  assert.match(page, /globalThis\.vttMoveHint = \{ id: placementId, at: globalThis\.performance\?\.now\?\.\(\) \?\? Date\.now\(\),/);
  const minis = readFileSync(new URL('../../../../board3d/minis.mjs', import.meta.url), 'utf8');
  assert.match(minis, /show=visible\(r\)&&!r\.gone;/, 'a model is not drawn while its token is gone in a teleport');
  assert.deepEqual(Object.keys(SOUNDS).sort(), ['appear', 'break', 'draw', 'fling', 'hit', 'step', 'vanish']);
  // No sound device here: asked for, it is simply not played, and nothing breaks.
  assert.equal(playMoveSound('step', { seconds: 1, squares: 3 }, 0), false);
  assert.equal(playMoveSound('nothing', {}, 0), false);
  // Brandon, December 8, 2026: the breaks, the teleport and the hit are recordings he picked by ear. Each one named
  // is a real sound file in the site, and the walk and the fling are still made in the page.
  assert.deepEqual(Object.keys(RECORDED).sort(), ['fling', 'glass', 'hit', 'metal', 'stone', 'teleport', 'wood']);
  for (const file of Object.values(RECORDED)) {
    const bytes = readFileSync(new URL(`../../../../board3d/assets/sounds/${file}`, import.meta.url));
    assert.equal(bytes.subarray(0, 4).toString('latin1'), 'RIFF', `${file} is a sound file`);
    assert.ok(bytes.length > 20000 && bytes.length < 200000, `${file} is a small file`);
  }
});

test('each sound builds and starts its parts on a sound device', () => {
  // A stand-in device that counts what is started (there is none in a test run).
  let started = 0;
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime(value) { assert.ok(value > 0, 'a ramp never aims at zero'); } });
  const part = (extra = {}) => ({ connect(next) { return next; }, start() { started += 1; }, stop() {}, ...extra });
  globalThis.AudioContext = class {
    constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 8000; this.destination = part(); }
    createBuffer(channels, length, rate) { return { sampleRate: rate, getChannelData: () => new Float32Array(length) }; }
    createBufferSource() { return part({ buffer: null, loop: false }); }
    createBiquadFilter() { return part({ type: '', Q: param(), frequency: param() }); }
    createGain() { return part({ gain: param() }); }
    createOscillator() { return part({ type: '', frequency: param() }); }
  };
  try {
    for (const [i, name] of ['step', 'fling', 'hit', 'vanish', 'appear', 'break'].entries()) {
      const before = started;
      assert.equal(playMoveSound(name, { seconds: 1.2, squares: 4 }, 1000 * (i + 1)), true, name);
      assert.ok(started > before, `${name} is heard`);
    }
    // Several tokens moving in the same instant are heard as one.
    assert.equal(playMoveSound('step', { seconds: 1, squares: 2 }, 50000), true);
    assert.equal(playMoveSound('step', { seconds: 1, squares: 2 }, 50020), false);
  } finally { delete globalThis.AudioContext; }
});

// Brandon, December 7, 2026: "the animation for being pushed, looks exactly the same as walk. it should do like a .5
// second pullback wind up for about half a square and then move it forward"; and a sound for each stuff a wall is of.
test('a forced move draws back half a second and half a square, and a broken wall is heard on the way', async () => {
  const { BREAKS } = await import('../../../../board3d/move-sounds.mjs');
  const points = [{ x: 2.5, y: 2.5, z: 0 }, { x: 7.5, y: 2.5, z: 0 }];
  for (const kind of ['push', 'pull', 'slide']) {
    const plan = planMotion({ kind, points });
    assert.equal(plan.marks[0][0], 0.5, `${kind}: the wind-up lasts half a second`);
    const back = plan.at(0.499);
    assert.ok(Math.abs((2.5 - back.x) - 0.5) < 0.02, `${kind}: it draws back about half a square`);
    assert.ok(plan.at(plan.marks[0][0] + plan.fling * 0.9).x > 5, `${kind}: then it is flung forward`);
  }
  // A push of one square still draws back, a little less.
  assert.ok(Math.abs(2.5 - planMotion({ kind: 'push', points: [points[0], { x: 3.5, y: 2.5, z: 0 }] }).at(0.499).x - 0.5) < 0.02);
  const through = planMotion({ kind: 'slide', points, broke: ['wall-a', 'wall-b'] });
  assert.deepEqual(through.marks.map(([, event]) => event), ['fling', 'break', 'land']);
  assert.ok(through.marks[1][0] > through.marks[0][0] && through.marks[1][0] < through.marks[2][0], 'the break is heard as it passes through');
  assert.deepEqual(planMotion({ kind: 'push', points }).marks.map(([, event]) => event), ['fling', 'land']);
  assert.deepEqual(Object.keys(BREAKS).sort(), ['glass', 'metal', 'stone', 'wood']);
});

test('an approved local leg starts immediately and a late receipt cannot replay it',()=>{
  for(const kind of ['walk','shift'])for(const delay of [85,1100,16500]){
    const motion=createTokenMotion(), id='walker';
    const start={id,x:.5,y:.5,z:9}, bend={x:1.5,y:.5,z:9}, end={id,x:1.5,y:2.5,z:6};
    const see=(p,key,t)=>motion.see([p],()=>({key,kind}),t);
    see(start,'before',0);
    const finish=motion.startWalk(id,{kind,points:[start,bend,end]},50);
    assert.ok(finish);
    assert.ok(motion.at(id,72).x>start.x);
    assert.equal(motion.at(id,72).y,start.y);
    assert.deepEqual(motion.moments(75).map(m=>m.event),['step']);
    assert.deepEqual(see(start,'before',80),[]);
    const pos=motion.at(id,50+delay);
    if(delay>2000){assert.equal(pos.x,end.x);assert.equal(pos.z,6);assert.equal(motion.walking(id),false);}
    finish(true);
    assert.deepEqual(see(end,'receipt',51+delay),[]);
    if(delay<300)assert.ok(motion.at(id,60+delay).x<1.5);
    assert.deepEqual(motion.moments(56+delay),[]);
    assert.equal(motion.at(id,3000+delay),null);
    assert.equal(motion.busy,false);
  }
});
test('a refusal restores the actual position and an old result cannot cancel a newer walk',()=>{
  const m=createTokenMotion(), id='a', start={id,x:1,y:2,z:3}, end={id,x:5,y:2,z:3};
  const preview=()=>m.startWalk(id,{kind:'walk',points:[start,end]},10);
  m.see([start],()=>null,0);
  const reject=preview(); assert.ok(m.at(id,140)); reject(false);
  assert.equal(m.at(id,145),null);
  const finish=preview(); reject(false); assert.ok(m.at(id,150));
  assert.deepEqual(m.see([end],()=>({key:'first',kind:'walk'}),175),[]);
  finish(true); assert.ok(m.walking(id));
  m.see([start],()=>null,185); assert.equal(m.busy,false);
  assert.ok(preview()); m.see([],()=>null,195); assert.equal(m.busy,false);
});
test('a vertical climb and a compact footprint have local playback, a push and a teleport do not',()=>{
  const m=createTokenMotion(),id='body', start={id,x:.5,y:.5,z:3}, end={...start,z:6};
  m.see([start],()=>null,0);
  for(const kind of ['forced','teleport','slide'])assert.equal(m.startWalk(id,{kind,points:[start,end]},10),null);
  assert.equal(m.startWalk(id,{kind:'walk',points:[start,{...end,z:NaN}]},20),null);
  assert.equal(m.startWalk(id,{kind:'walk',points:[{...start,z:6},start]},25),null);
  const body={width:1,height:1,bodyScale:1/3};
  const finish=m.startWalk(id,{kind:'walk',points:[start,end],body},30);
  assert.ok(m.at(id,500).z>3&&m.at(id,500).z<6);
  assert.deepEqual(m.body(id),body);
  finish(false); assert.equal(m.body(id),undefined);
});
test('a different confirmed destination supersedes pending playback, even with a late callback',()=>{
  const m=createTokenMotion(), id='x', start={id,x:.5,y:.5,z:6};
  const elsewhere={...start,x:4.5},target={...start,y:3.5};
  m.see([start],()=>({key:'first'}),0);
  const finish=m.startWalk(id,{kind:'walk',points:[start,target]},1);
  assert.equal(m.see([elsewhere],()=>({key:'peer',kind:'walk'}),100).length,1);
  finish(false);
  assert.ok(m.at(id,400).x>.5);
  assert.equal(m.at(id,400).y,.5);
  m.forget(); assert.equal(m.busy,false);
});

test('Open and go begins at approval, waits on the near side, then continues once',()=>{
  const m=createTokenMotion(),id='walk',start={id,x:.5,y:.5,z:6},end={...start,y:4.5};
  m.see([start],()=>null,0);
  const approve=()=>m.startWalk(id,{kind:'walk',points:[start,end],doorDistance:1},20);
  const finish=approve();
  assert.ok(m.at(id,62).y>.5);
  const hold=m.at(id,3500).y;
  assert.ok(hold>1.49&&hold<=1.5);
  assert.equal(m.walking(id),false);
  finish.opened(4000);
  assert.ok(m.walking(id));
  assert.equal(m.at(id,4000).y,hold);
  assert.ok(m.at(id,4300).y>hold);
  finish(false);
  assert.equal(m.at(id,4350),null);
  const reject=approve();
  assert.ok(m.at(id,5000).y<=1.5);
  reject(false); assert.equal(m.busy,false);
});
