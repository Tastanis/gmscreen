import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import * as T from '../lib/three/build/three.module.js';

const loader=registerHooks({resolve(id,ctx,next){
  if(id==='three')return {url:new URL('../lib/three/build/three.module.js',import.meta.url).href,shortCircuit:true};
  return next(id,ctx);
}});
const {burst,finish,surge,surgeAt,wildMagic}=await import('../snarl-surge.js');
const {patrol,snarlName}=await import('../spectator-route.js');
const {greatLids,stalkHead}=await import('../spectator-stalks.js');
loader.deregister();

function stage(){
  const time={value:0},group=new T.Group();group.position.set(-1085,42,-1758);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();camera.position.set(-900,200,-1600);
  const magic=wildMagic({scene,snarl:{group},heightAt:()=>40,time,camera});
  const eyes=[0,1,2,3].map(i=>new T.Vector3(-1085+150,150+(i%2?-10:10),-1758+(i<2?-12:12)));
  return {magic,time,eyes,lines:magic.site.getObjectByName('Pupil light and spell tracery'),
    sample(t){time.value=t;magic.show(t);magic.paint(eyes)}};
}

test('four beams hold through a full circle, then the Snarl swells and settles',()=>{
  const {circle}=patrol({x:0,z:-1819},[{x:-1085,z:-1758,name:snarlName,group:{position:{y:42}}}],()=>22);
  assert.ok(finish<circle.leave-circle.enter&&burst>circle.lap*.9);
  for(let t=8;t<burst-1;t+=.5)assert.ok(surgeAt(t).beams.every(k=>k>.99));
  assert.ok(surgeAt(burst+.6).beams.every(k=>k===0));
  const peak=Math.max(...Array.from({length:60},(_,i)=>surgeAt(burst+i*.03).swell));
  assert.ok(peak>2&&peak<2.4);
  for(const t of [-5,0,finish,finish+30]){
    const s=surgeAt(t);
    assert.ok(Math.abs(s.swell-1)<.01&&s.heat<.02&&s.focus===0);
  }
  // No visible jump in size at 60 frames a second.
  for(let t=0;t<finish+1;t+=1/60)assert.ok(Math.abs(surgeAt(t).swell-surgeAt(t+1/60).swell)<.08);
});

test('the beams leave the four eyes themselves',()=>{
  const {sample,eyes,lines,magic}=stage();sample(20);
  const g=lines.geometry,start=g.attributes.startRadius;
  for(const eye of eyes){
    const p=eye.clone().sub(magic.site.position);let near=1e9;
    for(let i=0;i<g.instanceCount;i++)near=Math.min(near,p.distanceTo(new T.Vector3().fromBufferAttribute(start,i)));
    assert.ok(near<1e-3);
  }
});

test('a jump in time repeats the same picture within one fixed buffer, and quiet leaves nothing on',()=>{
  const {sample,lines,magic}=stage(),g=lines.geometry,a=g.attributes.startRadius;
  sample(burst+1);const n=g.instanceCount,before=a.array.slice(0,n*4);let most=0;
  for(let t=0;t<finish;t+=1/15){
    sample(t);most=Math.max(most,g.instanceCount);
    assert.ok(a.array.slice(0,g.instanceCount*4).every(Number.isFinite));
  }
  assert.ok(most<a.count,`${most} strokes need more than ${a.count}`);
  sample(burst+1);assert.equal(g.instanceCount,n);assert.deepEqual(a.array.slice(0,n*4),before);
  sample(finish+1);assert.equal(magic.site.visible,false);
  assert.equal(surge.swell.value,1);assert.equal(surge.heat.value,0);
});

test('the eyelids and plated eyestalks are sound geometry',()=>{
  for(const g of [greatLids(),stalkHead(1),stalkHead(-1)]){
    for(const k of ['position','normal','color'])assert.ok(g.attributes[k].array.every(Number.isFinite),k);
    g.computeBoundingSphere();assert.ok(g.boundingSphere.radius<8);
  }
});
