import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import * as T from '../lib/three/build/three.module.js';
import {ward,wardPose,contact,strikeTime,flightStart,flightEnd,shieldFade,shieldEnd,replayLength} from '../ward-flight.js';

const loader=registerHooks({resolve(id,ctx,next){
  if(id==='three')return {url:new URL('../lib/three/build/three.module.js',import.meta.url).href,shortCircuit:true};
  return next(id,ctx);
}});
const {buildEagle,wardFlight}=await import('../ward-eagle.js');
loader.deregister();

test('the great eagle crosses the hill low, recoils and flies home',()=>{
  const north=wardPose(5),west=wardPose(8),low=wardPose(10),wall=wardPose(strikeTime),home=wardPose(16);
  assert.ok(north.z<ward.z-320&&north.y<150);
  assert.ok(wardPose(18).z>ward.z+150);
  assert.ok(wardPose(18).presence>.99&&wardPose(flightEnd).presence===0);
  assert.ok(flightEnd<shieldFade&&shieldFade<shieldEnd&&shieldEnd<replayLength);
  assert.ok(west.x<ward.x&&low.y<165&&low.y>110);
  assert.ok(wall.x>ward.x+470&&wall.thrust>.99);
  assert.ok(wardPose(strikeTime+.18).x<wall.x-18);
  assert.ok(home.x<ward.x&&Math.cos(home.yaw)<-.5);
  const target=new T.Vector3(...contact);assert.ok(Math.abs(target.length()-1)<1e-8);
  const q=new T.Quaternion(),last=new T.Quaternion();
  for(let i=0;i<=(flightEnd-flightStart)*90;i++){
    const p=wardPose(flightStart+i/90);
    assert.ok(p.y<285&&p.y>110);
    q.setFromEuler(new T.Euler(p.bank,p.yaw,p.pitch,'YZX'));
    if(i)assert.ok(q.angleTo(last)<.067);
    last.copy(q);
  }
});

test('the talons touch the ward without pushing the body or either wing through it',()=>{
  const e=buildEagle(new T.Scene()),p=new T.Vector3();
  let hit=0;
  const time=[strikeTime,...Array.from({length:220},(_,i)=>flightStart+i*(flightEnd-flightStart)/220)];
  for(const t of time){
    e.pose(t);e.object.updateMatrixWorld(true);
    e.object.traverse(m=>{
      if(!m.isMesh)return;
      const pos=m.geometry.attributes.position;
      const claw=m.name==='Four hooked talons';
      let edge=0;
      for(let i=0;i<pos.count;i++){
        p.fromBufferAttribute(pos,i).applyMatrix4(m.matrixWorld);
        const r=((p.x-ward.x)/ward.radius)**2+((p.z-ward.z)/ward.radius)**2+((p.y-ward.base)/ward.height)**2;
        edge=Math.max(edge,r);
      }
      assert.ok(edge<(claw?1.002:1),m.name+' at '+t);
      if(claw&&t===strikeTime)hit=Math.max(hit,edge);
    });
  }
  assert.ok(hit>.999);
});

test('scrubbing between frames preserves the pose and the wave on the dome',()=>{
  const scene=new T.Scene(),u={uHit:{value:new T.Vector3()},uHitT:{value:0}};
  const f=wardFlight(scene,u,new T.PerspectiveCamera(38,1.5,1,4000));
  const e=scene.getObjectByName('Great eagle of the Beastward');
  const impact=strikeTime+.26;
  f.show(impact);e.updateMatrixWorld(true);
  const wing=e.getObjectByName('Right wing').children[0].geometry;
  const before=wing.attributes.position.array.slice(),m=e.matrixWorld.clone();
  assert.ok(Math.abs(u.uHitT.value-(impact-strikeTime))<1e-7);
  f.show(1.95);assert.equal(u.uHitT.value,99);
  f.show(strikeTime+1.5);
  assert.notDeepEqual(before,wing.attributes.position.array);
  f.show(impact);e.updateMatrixWorld(true);
  assert.deepEqual(before,wing.attributes.position.array);assert.ok(m.equals(e.matrixWorld));
  f.show(83);assert.equal(e.visible,false);
  f.observer.replay(74);f.observer.start();f.observer.place(77);
  assert.ok(Math.abs(f.clock(77,120)-3)<1e-6);
  for(const lap of [0,1,5]){
    const t=74+strikeTime+lap*replayLength;
    f.observer.place(t);f.show(f.clock(t,20));
    assert.equal(u.uHitT.value,0);
  }
  f.observer.place(77+replayLength);
  assert.ok(Math.abs(f.clock(77+replayLength,131)-3)<1e-6);
});
