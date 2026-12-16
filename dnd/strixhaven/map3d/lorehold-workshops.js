import * as T from 'three';
import { Relief } from './relief.js';

const pi=Math.PI, signs=[-1,1];
const ivory=0xe2ccb0, pearl=0xf2e3c7, bronze=0x845134, gilt=0xdfae58, bright=0xffdb87;
const slate=0x253033, verdigris=0x376062, umber=0x4a3127, clay=0xb4865b, red=0x863124;
function finishes(group){
  const stone=new Relief(group,'Veined limestone','marble',{roughness:.56});
  const metal=new Relief(group,'Bronze and gold','',{roughness:.38,metalness:.56});
  return [stone,metal];
}
function arch(stone,metal,x,y,z,r,depth,count){
  const span=pi/count;
  for(let i=0;i<count;i++) {
    const a=span*(i+.5)-pi/2, cap=i===(count-1)/2;
    const height=r*(cap?.38:.275), ra=r+height*.5;
    stone.block(cap?pearl:i%2?ivory:0xcbb392,x,y+ra*Math.cos(a),z+ra*Math.sin(a),depth+(cap?.6:0),height,r*span*1.025,a);
  }
  // A thin metal archivolt just inside the cut voussoirs.
  for(const sg of signs)metal.ring(gilt,x+sg*(depth*.5+.035),y,z,r,.24,'x',22,pi);
}
function seal(metal,x,y,z,r,face,pattern){
  const f=k=>x+face*k;
  metal.drum(bronze,x,y,z,r,.8,24,0,0,pi/2);
  metal.drum(verdigris,f(.41),y,z,r*.88,.23,24,0,0,pi/2);
  metal.ring(gilt,f(.49),y,z,r*.94,.07*r,'x',32);
  for(let j=0;j<12;j++){
    const a=j*pi/6;
    metal.block(j%3?gilt:bright,f(.58),y+.75*r*Math.cos(a),z+.75*r*Math.sin(a),.18,r*(j%3?.11:.19),r*.039,a);
  }
  if(pattern==='hourglass'){
    for(const d of signs){
      metal.block(bright,f(.65),y+d*r*.44,z,.24,.068*r,r*.77);
      metal.rod(gilt,[f(.66),y+r*.43,z+d*r*.32],[f(.66),y-r*.43,z-d*r*.32],.035*r);
    }
    metal.gem(bright,f(.68),y,z,.22,.10*r,.112*r);
  }else{
    for(const d of signs) {
      metal.block(bright,f(.66),y,z+d*r*.235,.31,r*.57,r*.425,d*.13);
      for(let i=-1;i<2;i++)metal.block(bronze,f(.86),y+i*.116*r,z+d*r*.24,.11,r*.035,r*.29,d*.13);
    }
    metal.block(gilt,f(.88),y-r*.025,z,.18,r*.66,r*.06);
  }
}
function gear(metal,x,y,z,r,face=1){
  metal.drum(bronze,x,y,z,r*.77,1.1,20,0,0,pi/2);
  metal.drum(slate,x+face*.62,y,z,r*.67,.23,18,0,0,pi/2);
  metal.ring(gilt,x+.65*face,y,z,r*.78,r*.105,'x',20);
  for(let i=0;i<12;i++){
    const a=i*pi/6;
    metal.block(gilt,x,y+r*.9*Math.cos(a),z+r*.9*Math.sin(a),1.15,r*.25,r*.22,a);
    if(i%2===0)metal.block(0xb87837,x+.84*face,y+r*.37*Math.cos(a),z+r*.37*Math.sin(a),.27,r*.66,r*.10,a);
  }
  metal.drum(bright,x+face,y,z,r*.22,1.2,8,0,0,pi/2);
}

// The entrance faces local +X. Its stepped mountain blocks, stone stacks,
// rails and working yard remain in their original positions.
export function scriptorium(group,anim){
  const [s,m]=finishes(group);
  const lamp=new Relief(group,'Hot glass','',{emissive:0xff9b45,emissiveIntensity:1.65},false);
  const dark=0x392627;
  // Recessed bronze doors have an open slot wide enough for the tram.
  for (const d of signs){
    m.block(dark,-7.13,29,d*10.7,.62,58,10.1);
    for(let n=0;n<4;n++){
      const y=7.6+n*14.2;
      m.block(0x7b4930,-6.66,y,d*10.9,.38,12.9,8.6);
      m.block(0x442c20,-6.39,y,d*10.9,.24,11.4,7.2);
      m.block(0x936243,-6.21,y,d*10.9,.2,10.2,6.3);
      m.block(gilt,-6.02,y,d*10.9,.28,3.1,3.1,pi/4);
    }
    m.block(gilt,-6.02,29.5,d*5.8,.65,59,.45);
    m.block(0x55271b,-7.1,37,d*3.7,.52,48,3.9);
    lamp.block(0xffce7b,-6.62,35,d*1.65,.36,44,.42);
    for(let i=0;i<8;i++)lamp.block(0xffce7b,-5.95,6.6*i+12,d*3,.6,.26,2.7);
    for(const [y,h,w] of [[2.1,4.2,7],[5.1,1.8,6.1],[56,1.2,5.5],[58.5,3.8,7.8]]){
      s.block(ivory,6,y,d*15.5,5,h,w);
    }
    s.block(0xd3bb9e,5.75,31,d*15.5,4.4,50,4.9);
    for(const j of [-1,0,1])m.block(j?clay:bronze,8.04,31,d*15.5+j*1.15,.29,48,.32);
    // Slab joints and side buttresses follow the original receding wall.
    for(let i=0;i<7;i++){
      const y=4.55+9.1*i;
      s.block([ivory,0xd7c2a7,0xd4b99a][i%3],5.65,y,d*26.35,2.55,8.93,16.4);
      s.block(i%2?clay:0xb99875,-5.1,y,d*33.9,19.8,8.94,1.3);
    }
    m.block(red,7.27,40,d*26.4,.7,36,9);
    for(const e of signs)m.block(gilt,7.71,40,d*26.4+e*4.23,.22,36,.39);
    for(let i=0;i<3;i++)m.block(gilt,7.82,26+i*4,d*26.4,.28,.5,7.2);
    m.block(gilt,7.86,46,d*26.4,.4,5.2,5.2,pi/4);
    m.block(red,8.12,46,d*26.4,.23,3.65,3.65,pi/4);
    // A real bracket under each existing lantern point.
    m.block(bronze,8,10.7,d*22,3.8,5.7,3.2);
    for(const y of [13.3,18.6])m.drum(gilt,8.35,y,d*22,2.36,.86,8);
    lamp.drum(0xffdf93,8.35,16,d*22,1.48,4.5,8);
    for(let j=0;j<4;j++)m.block(bronze,8.35+Math.cos(j*pi/2)*1.63,16,d*22+Math.sin(j*pi/2)*1.63,.29,4.5,.29);
    for(const [y,x,h,w,l] of [[.9,-6.2,2.6,26,22],[30,-7,2.3,24,21],[48,-9,2.1,22,18],[60,-11,1.5,19,15]]){
      s.block(ivory,x,y,d*45,w,h,l);
      m.block(bronze,x,y-h*.5-.28,d*45,w-.4,.65,l-.4);
    }
    for(const x of [-2.8,2.6])s.block(0xd1b28d,x,15.8,d*48,3.1,26,5.3);
    s.block(clay,1.6,39,d*46,2.5,15,7.8);
    m.block(verdigris,3.05,39,d*46,1,11,4.5);
  }
  m.block(0x362722,-5.7,62,0,1,8.5,32);
  m.block(0x473025,7.32,71,0,.95,10,78);
  arch(s,m,7.95,56.75,0,12.55,3.05,17);
  for (const [y,w,h,c] of [[65.5,79,1.6,ivory],[76.4,80,1.8,ivory],[80.6,82,2.6,pearl],[91,56,1.6,pearl]]){
    if(y>70){
      s.block(c,-4,y,0,y>85?21:24,h,w);
      m.block(bronze,-4,y-h/2-.45,0,y>85?20.6:23.65,.76,w-.25);
    } else for(const d of signs)s.block(c,6,y,d*28,5,h,23);
  }
  for (let i=-4;i<=4;i++) {
    s.block(i%2?0xd2b295:ivory,3.42,86.5,i*5.7,2.4,7.19,5.54);
    m.block(0x967037,4.8,86.4,i*5.7,.75,4.1,1.3);
  }
  for(const d of signs)for(let i=0;i<6;i++){
    const z=d*(16+i*4.1);
    m.block(gilt,7.99,71,z,.4,3.92,1.81,pi/4);
    m.block(dark,8.28,71,z,.23,2.8,1.1,pi/4);
  }
  seal(m,9.35,77.8,0,10.8,1,'book');
  // Paves the strip under the original rails and seats the trestle.
  for(let i=0;i<8;i++)for(const d of signs){
    s.block(i%3?0x9e795b:0xad865e,.5+i*8,-.54,d*8.4,7.81,1.59,16.53);
    m.block(bronze,i*8-3.7,1.2,d*5,1.3,.52,2);
    m.block(gilt,i*8-3.7,1.64,d*5,.86,.42,1.1);
  }
  for (const d of signs){
    s.block(ivory,52,1.42,d*12,7,3.2,6.8);
    m.block(verdigris,52,4.3,d*12,4.9,2.85,4.65);
    for(const x of [50.6,53.4])m.block(0x73422b,x,16,d*12,.7,22,.84);
    for(const y of [5.8,23,27.2,31.4])m.block(gilt,52,y,d*12,5.1,1.2,4.8);
    m.rod(bronze,[52,21,d*12],[52,29,d*5],.76,6);
    gear(m,54,29,d*10,3.55);
    gear(m,50,29,d*10,3.55,-1);
    lamp.drum(bright,52,33.3,d*12,1,2.3,8);
  }
  m.block(verdigris,52,31.3,0,6.6,4.82,14.2);
  for(const y of [29.05,33.89])m.block(gilt,52,y,0,7.2,.6,14.6);
  m.drum(bronze,52,26.5,0,2.2,6.9);
  m.drum(gilt,52,23.5,0,2.86,1);
  gear(m,55.9,31.5,0,3.2);
  s.mount();m.mount();lamp.mount();

  const tram=new Relief(group,'Brass plate carriage','',{roughness:.46,metalness:.19});
  tram.block(umber,0,3.75,0,12,2.86,9);
  tram.block(bronze,0,4.78,0,12.7,.83,9.82);
  tram.block(pearl,0,6.2,0,11,2.1,8);
  for(const d of signs){
    tram.block(gilt,0,5.6,d*4.25,12,.78,.63);
    for(const x of [-4,4]){
      tram.drum(slate,x,2.5,d*4.76,1.53,.84,10,pi/2);
      tram.drum(gilt,x,2.5,d*5.2,.78,.31,8,pi/2);
    }
  }
  const cart=tram.mount();
  const die=new Relief(group,'Duplication die','',{roughness:.39,metalness:.47});
  die.block(slate,52,15,0,8,4.6,8);
  die.block(gilt,52,12.9,0,8.2,.68,8.2);
  die.drum(0xb6a994,52,22,0,1.4,15);
  die.block(bronze,52,17.15,0,8.4,.8,8.4);
  const stamp=die.mount(),travel=T.MathUtils.smoothstep;
  // The plate comes to a stop before the head lowers. Keep the die in
  // contact with the top of the marble until it retracts.
  anim.push(t=>{
    const phase=t%11;
    cart.position.x=6+46*(travel(phase,.65,4.3)-travel(phase,7,10.65));
    stamp.position.y=-5.3*(travel(phase,4.9,5.38)-travel(phase,5.7,6.51));
  });
}


// A low sealed display set into the rock. Each coffer sits below the lid,
// with a different amount of its casing still covered by sediment.
export function stasisVault(group,coffers) {
  const [s,m]=finishes(group);
  const rune=new Relief(group,'Preservation seals','',{emissive:0x58ddcf,emissiveIntensity:.92},false);
  const dark=0x173b42;
  // Copings along the case, including a local retaining plinth on the cliff.
  s.block(0x825f44,0,-8.2,0,67.4,16.56,47.5);
  for(const d of signs) {
    for(let j=0;j<8;j++)s.block(j%2?ivory:0xd3b792,-28+j*8,6,d*22.15,7.84,1.37,2.58);
    for(let j=0;j<6;j++)s.block(j%2?0xcfa781:ivory,d*32,6,-18.75+j*7.5,2.8,1.37,7.31);
    for(const y of [1.24,4.92,6.8]) {
      m.block(y===6.8?gilt:bronze,0,y,d*23.27,66.2,.48,.52);
      m.block(y===6.8?gilt:bronze,d*33.26,y,0,.59,.48,46.1);
    }
    for(let i=0;i<7;i++) {
      const x=-30+i*10;
      s.block(ivory,x,2.5,d*23.52,1.94,6.5,1.87);
      m.block(bronze,x,5.78,d*23.52,2.22,.6,2.16);
      m.block(bronze,x,1.3,d*23.52,2.22,.63,2.16);
    }
    for(const z of [-20.5,0,20.5]){
      s.block(ivory,33.6*d,3,z,4,7.8,4);
      m.block(bronze,33.6*d,7,z,4.66,.72,4.66);
      m.drum(verdigris,33.6*d,7.9,z,2,.95,8);
      rune.gem(0xbaf3e3,33.6*d,9.18,z,1.3,1.56,1.3);
    }
  }
  // The outer corner hangs over a steep face. Socket the rear wall and its
  // two flanking piers into the rock, including the low-resolution terrain.
  s.block(0x785640,-44,-22,0,9.83,45,59.73);
  for(const d of signs){
    for(let i=0;i<5;i++)s.block(i%2?0x966c4b:0x916545,-44,-3.57-i*7.08,d*26,12.2+i*.47,7.04,7.5+i*.41);
  }
  for(const y of [-1,-8.25,-15.4,-22.6])s.block(0x946e53,-44,y,0,10.5,1.16,58.8);
  // Three recessed niches on both sides, so the default view sees the seals.
  for (const face of signs) {
    const f=n=>-44+face*n;
    for(const z of [-18,0,18]){
      m.block(dark,f(4.79),8.9,z,1.1,17.8,10.35);
      m.drum(dark,f(4.79),17.7,z,5.19,1.09,18,0,0,pi/2);
      for(const d of signs){
        m.block(verdigris,f(5.42),10,z+d*2.28,.36,18.75,4.27);
        m.block(gilt,f(5.63),10.15,z+d*4.1,.29,18.4,.35);
        s.block(ivory,f(5.8),9.3,z+d*6.04,2.44,17.76,1.98);
        for(const y of [1.44,17.24])s.block(pearl,f(5.91),y,z+d*6.04,3.13,1.4,2.81);
      }
      arch(s,m,f(5.96),17.53,z,5.16,2.09,11);
      seal(m,f(5.97),11.85,z,4.12,face,'hourglass');
      rune.block(0xb4faf4,f(5.7),5,z,.27,5.1,.24);
    }
    for(let i=-5;i<=5;i++)m.block(gilt,f(5.2),26.34,i*5.4,.67,1.3,1.3,pi/4);
    for(const y of [24.55,28.46])m.block(gilt,f(5.38),y,0,.58,.57,63.1);
  }
  for(let i=-4;i<=4;i++)s.block(i%2?ivory:pearl,-44,29.53,i*7,11.38,1.35,6.89);
  for(const z of [-26,26]){
    s.block(clay,-44,30.74,z,7.3,1.66,7.26);
    m.drum(0x80502e,-44,31.83,z,3.58,1.16,8);
    m.drum(gilt,-44,32.7,z,2.6,.68,8);
    rune.gem(0xbcf8ec,-44,34.74,z,1.64,2.31,1.64);
  }
  // Fine saddle bars, bronze corner straps and the central circular lock.
  for(const x of [-30.38,-10.4,10.4,30.38]) {
    m.block(verdigris,x,6.71,0,1.14,.74,42);
    m.block(gilt,x,7.13,0,.34,.3,42);
    for (const z of [-20,0,20]){
      m.drum(bronze,x,7.04,z,1.63,.85,8);
      m.drum(gilt,x,7.57,z,1.13,.32,8);
      m.drum(slate,x,7.8,z,.44,.19,6);
      for(const side of signs)for(const end of signs){
        if(Math.abs(x+side*3)>31||Math.abs(z+end*3)>20.5)continue;
        m.rod(gilt,[x+side*3.53,6.8,z],[x,6.8,z+end*3.53],.22);
      }
    }
  }
  for(const z of [-20,0,20]){
    m.block(verdigris,0,6.68,z,61,.66,1.02);
    m.block(gilt,0,7.1,z,61,.24,.32);
  }
  for(const r of [4.23,5.36])m.ring(gilt,0,7.24,0,r,.26,'y',32);
  m.drum(dark,0,7.18,0,4.17,.77,20);
  for(let i=0;i<8;i++){
    m.block(bright,Math.sin(i*pi/4)*4.82,7.37,Math.cos(i*pi/4)*4.82,.63,.38,1.48,0,i*pi/4);
  }
  rune.gem(0x8cfcf5,0,7.76,0,2.4,1.22,2.4,pi/4);
  for (const [x,z,a,i] of coffers) {
    const h=[1.84,3.3,2.95,3.98,2.55][i%5],cs=Math.cos(a),sn=Math.sin(a);
    const metal=i%4===0?0xc19752:0xf3c376;
    const body=[0x793a20,0x93501f,0x1e5552,0x771f19][i%4];
    m.block(0x745432,x,.84,z,8.23,.59,6.53,0,a);
    m.block(body,x,h*.5+1.07,z,6,h,4.08,0,a);
    m.block(umber,x,h+1.15,z,6.31,.44,4.29,0,a);
    m.block(body,x,h+1.55,z,5.92,.54,3.85,0,a);
    for(const d of signs){
      m.block(metal,x+d*1.93*cs,h+1.87,z-d*1.93*sn,.62,.24,4.19,0,a);
      m.block(metal,x+d*1.93*cs,h*.5+1.35,z-d*1.93*sn,.55,h+1.04,4.2,0,a);
    }
    m.block(bright,x,h+1.97,z,1.24,.3,1.24,0,a+pi/4);
    if(i%5===0||i%5===4) {
      s.block(0xc39061,x-1.55,1.66,z+.84,5.94,1.31,4.27,.15,a,.19);
      s.gem(0xbb8453,x-2.15,2.1,z+.9,2.3,1.48,2.97,a);
    }
  }
  s.mount();m.mount();rune.mount();
  // One front-facing sheet avoids sorting two faces of a transparent box.
  const glass=new T.Mesh(new T.PlaneGeometry(62,42),new T.MeshStandardMaterial({
    name:'Sealed glacier glass',color:0x5cb9cb,envMapIntensity:.48,roughness:.16,
    transparent:true,opacity:.22,depthWrite:false,emissive:0x286775,emissiveIntensity:.17
  }));
  glass.rotation.x=-pi/2;glass.position.y=6.35;glass.userData.noShadow=true;group.add(glass);
}
