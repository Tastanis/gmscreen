import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import * as T from '../lib/three/build/three.module.js';

// Match the page's import map without loading the map or opening a renderer.
const loader=registerHooks({resolve(id,context,next){
  if(id==='three')return {url:new URL('../lib/three/build/three.module.js',import.meta.url).href,shortCircuit:true};
  return next(id,context);
}});
const {spellwork}=await import('../spectator-spells.js');
loader.deregister();

function rig(){
  const body=new T.Group(),head=new T.Group(),socket=new T.Group();
  body.add(head);head.add(socket);
  const magic=spellwork(body);
  const lines=body.getObjectByName('Pupil light and spell tracery');
  const props=lines.parent.children.filter(o=>o!==lines);
  const sample=(t,distance=84)=>{
    body.rotation.set(.13*Math.sin(t),t*.77,.07,'YXZ');
    head.rotation.set(.09,.15,.04);
    magic.prepare(t,t*.77,distance);
    if(!magic.eye)return;
    socket.rotation.set(.12,.23,-.1);
    socket.position.set(magic.eye<3?-12:12,magic.eye%2?11:-10,3);
    magic.focus(head,socket);
    body.updateMatrixWorld();
  };
  return {magic,sample,lines,socket,props};
}

test('each peripheral eye owns a distinct cast and the light starts on its moving cornea',()=>{
  const {magic,sample,lines,socket,props}=rig();
  for(const [t,eye,counts] of [[1,1,[]],[4,3,[8]],[7.5,2,[11,1]],[10.5,4,[6]]]){
    sample(t);
    assert.equal(magic.eye,eye);
    assert.equal(magic.power,1);
    assert.deepEqual(props.filter(o=>o.visible).map(o=>o.count||1),counts);
    const p=new T.Vector3().fromBufferAttribute(lines.geometry.attributes.startRadius,0);
    const tip=socket.localToWorld(new T.Vector3(0,0,2.76));
    assert.ok(lines.localToWorld(p).distanceTo(tip)<1e-4);
  }
});

test('time skips, distance changes and repeated casts leave no stale spells or extra buffers',()=>{
  const {sample,lines,props}=rig(),g=lines.geometry,base=g.attributes.startRadius.array;
  sample(4);
  const before=base.slice(0,g.instanceCount*4);
  sample(4,920);
  assert.equal(lines.parent.visible,false);
  assert.ok(props.every(o=>!o.visible));
  for(let i=0;i<720;i++){
    sample(i/30);
    assert.ok(g.instanceCount<=g.attributes.startRadius.count);
    assert.equal(g.attributes.startRadius.array,base);
    assert.ok(props.filter(o=>o.visible).length<=2);
  }
  for(const t of [12,6,9,2.4,0]){
    sample(t);
    assert.equal(g.instanceCount,0);
    assert.ok(props.every(o=>!o.visible));
  }
  sample(4);
  assert.deepEqual(base.slice(0,g.instanceCount*4),before);
});
