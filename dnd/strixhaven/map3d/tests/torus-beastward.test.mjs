import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import * as T from '../lib/three/build/three.module.js';

const loader=registerHooks({resolve(id,ctx,next){
  if(id==='three')return {url:new URL('../lib/three/build/three.module.js',import.meta.url).href,shortCircuit:true};
  return next(id,ctx);
}});
const {torusHall,hallDeck}=await import('../torus-hall.js');
const {beastward}=await import('../quandrix-heights.js');
loader.deregister();

function stage(){
  return {anim:[],camera:new T.PerspectiveCamera(),time:{value:0},scale:{value:950},active:()=>true};
}

test('the gallery, basin walls and turning bands fit inside the seven Torus Hall hexes',()=>{
  const hall=new T.Group(),ctx=stage();
  torusHall(hall,ctx);
  const rock=hall.getObjectByName('Shale and ivy beneath the rim');
  assert.ok(rock);
  const basin=new T.Box3().setFromObject(rock);
  assert.ok(basin.min.x<-170&&basin.max.x>170&&basin.max.y<=hallDeck+3);
  for(const t of [0,9,34,67]){
    ctx.anim.forEach(f=>f(t));
    const {min,max}=new T.Box3().setFromObject(hall);
    assert.ok(Math.max(-min.x,max.x,-min.z,max.z)<195);
    assert.ok(max.y>380&&max.y<400);
  }
});

test('the five planted paddocks stay on the Beastward hill',()=>{
  const hill=new T.Group(),ctx=stage();
  beastward(hill,ctx,1.55,1.4,j=>(22+9.5*1.55*j)*1.4);
  const {min,max}=new T.Box3().setFromObject(hill);
  assert.ok(Math.max(-min.x,max.x,-min.z,max.z)<175);
  assert.ok(max.y>130&&max.y<200&&min.y>=0);
});
