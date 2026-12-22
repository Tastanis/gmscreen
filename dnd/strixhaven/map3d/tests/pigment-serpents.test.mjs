import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import * as T from '../lib/three/build/three.module.js';

const loader=registerHooks({resolve(id,ctx,next){
  if(id==='three')return {url:new URL('../lib/three/build/three.module.js',import.meta.url).href,shortCircuit:true};
  return next(id,ctx);
}});
const {pigments}=await import('../pigment-serpents.js');
loader.deregister();

function river(){
  const base=new T.Group(),camera=new T.PerspectiveCamera(),anim=[];
  pigments(base,{anim,camera});
  const shoal=base.getObjectByName('Pigment serpents');
  const heads=shoal.children.filter(o=>o.name==='Crowned river viper');
  const bodies=shoal.children.filter(o=>o.isMesh).map(o=>o.geometry.attributes.position);
  assert.equal(heads.length,2);
  assert.equal(bodies.length,2);
  return {camera,shoal,heads,bodies,advance:t=>anim.forEach(f=>f(t))};
}

test('both serpents crest the falls and turn underwater without a pose jump',()=>{
  const {heads,bodies,advance}=river();
  const last=heads.map(h=>h.clone(false));
  const bottom=[Infinity,Infinity],top=[-Infinity,-Infinity];
  for(let frame=1;frame<=30*24;frame++){
    advance(frame/30);
    heads.forEach((head,i)=>{
      const {position:p,quaternion:q}=head;
      bottom[i]=Math.min(p.y,bottom[i]);
      top[i]=Math.max(p.y,top[i]);
      assert.ok(last[i].position.distanceTo(p)<1.25);
      assert.ok(last[i].quaternion.angleTo(q)<.17);
      last[i].position.copy(p);
      last[i].quaternion.copy(q);
      // The neck must stay attached through the two sharpest turns.
      const collar=new T.Vector3().fromBufferAttribute(bodies[i],0);
      assert.ok(collar.distanceTo(p)<4.5);
    });
  }
  assert.ok(bottom.every(y=>y<0)&&top.every(y=>y>125));
});

test('distant serpents stop updating and rejoin the same current when revisited',()=>{
  const {camera,shoal,bodies,heads,advance}=river();
  advance(8.5);
  const sample=bodies.map(p=>p.array.slice());
  const poses=heads.map(h=>h.quaternion.clone());
  advance(17.32);
  const versions=bodies.map(p=>p.version);
  camera.position.set(0,2000,0);
  advance(19.83);
  assert.equal(shoal.visible,false);
  assert.deepEqual(bodies.map(p=>p.version),versions);
  camera.position.set(0,50,90);
  advance(8.5);
  assert.equal(shoal.visible,true);
  bodies.forEach((b,i)=>{
    assert.ok(b.array.every(Number.isFinite));
    assert.deepEqual(b.array,sample[i]);
    assert.ok(poses[i].equals(heads[i].quaternion));
  });
});
