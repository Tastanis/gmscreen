import {T,Relief,PI,TAU,cos,sin,polar,rand,group,detail,mount,glass,spike,beam,unitRock} from './prismari-craft.js';
import {arch,pediment,lathe,smoke} from './prismari-masonry.js';

// Pierced wheels retain the original pivot and dimensions. All wheels
// of a given size share one geometry, including the visible bearing.
const patterns=new Map();
export function escapement(r,teeth,H){
  const key=[r,teeth,H].join('/');
  if(patterns.has(key))return patterns.get(key);
  const g=new T.Shape(),n=TAU/teeth;
  g.moveTo(r,0);
  for(let i=0;i<teeth;i++){
    for(let [t,s] of [[.16,1],[.3,1.175],[.68,1.175],[.8,1],[1,1]]){
      let a=(i+t)*n;g.lineTo(cos(a)*s*r,sin(a)*s*r);
    }
  }
  g.closePath();
  const count=r>13?10:6;
  for(let i=0;i<count;i++){
    const w=new T.Path(),a=i*TAU/count,b=(i+1)*TAU/count;
    w.absarc(0,0,.827*r,a+.073,b-.073,false);
    w.absarc(0,0,.32*r,b-.23,a+.23,true);
    w.closePath();g.holes.push(w);
  }
  const hole=new T.Path();hole.absarc(0,0,r*.118,0,TAU,true);g.holes.push(hole);
  const bevel=Math.min(.18,r*.023);
  const gear=new T.ExtrudeGeometry(g,{depth:H-2*bevel,steps:1,curveSegments:4,bevelEnabled:r>=9,bevelSegments:1,bevelSize:bevel,bevelThickness:bevel});
  gear.translate(0,0,bevel-H*.5).rotateX(-PI/2);
  patterns.set(key,gear);return gear;
}
function clockFace(b,ctx){
  const {metal,windows,root,fine,brass,green}=b;
  const y=27.6,z=27.74;
  metal.drum(0x231a28,0,y,z,9.18,2.15,36,PI/2);
  for(let [radius,t,color] of [[9.44,.55,0xd59a4d],[8.1,.34,0x9b5e32],[5.67,.28,0xa5703a]]){
    brass.ring(color,0,y,z+1.1,radius,t,'z',36);
  }
  for(let j=0;j<48;j++){
    const a=j*TAU/48,large=!(j%4);
    (large?windows:fine).block(large?0xffc461:0xaf8656,7.06*sin(a),y+7.06*cos(a),z+1.22,large?.63:.21,large?1.74:.63,.44,0,0,-a);
  }
  const hub=group(root,'The workshop clock',0,y,z+1.62);
  const hands=[];
  for(let i=0;i<2;i++){
    const arm=new Relief(hub,'Golden clock hand','',{metalness:.28,roughness:.41,emissive:0x662e07,emissiveIntensity:.64},false);
    const l=i===0?6.61:4.22;
    arm.block(0xfbd274,0,l*.5-.71,0,.58,l+1.13,.38);
    arm.gem(0xffe299,0,l*.85,0,.92,1.85,.51);
    const hand=arm.mount();hand.position.z=i*.59;hands.push(hand);
  }
  ctx.anim.push(t=>{hands[0].rotation.z=.87-.216*t;hands[1].rotation.z=-.84-t*.018});
  brass.drum(0xe7ba68,0,y,z+2.61,1.16,.96,12,PI/2);
  windows.gem(0xffb549,0,y,z+3.32,.79,.79,.56);
}
export function theo(anchor,ctx){
  const g=group(anchor,'North gateway and exterior brasswork',0,0,0,PI);
  const near=detail(g,ctx,'Gilding and fine work',598,34);
  const parts={
    metal:new Relief(g,'Darkened clock cases','rock',{roughness:.51,metalness:.28}),
    brass:new Relief(g,'Gilded ribs','',{roughness:.42,metalness:.42}),
    green:new Relief(g,'Verdigris shingles','rock',{roughness:.49,metalness:.29}),
    windows:glass(g,'Honey-coloured glass',.73,0xff982e),
    fine:new Relief(near,'Rivets and gauge marks','',{roughness:.44,metalness:.49},false)
  };
  const {metal,brass,green,windows,fine}=parts;
  // Clock in an arched bay above a projecting pair of bronze doors.
  metal.block(0x49332b,0,15.8,21.42,22.6,25.1,10.47);
  pediment(metal,0x553833,0,28.26,21.64,22.75,3.39,10.4);
  arch(brass,0xd59452,0,4.06,26.91,16.61,13.36,2.18,1.26);
  arch(windows,0xffc168,0,4.33,27.31,14.5,11.69,.64);
  for(const sd of [-1,1]){
    arch(metal,0x3d2a29,sd*3.54,4,27.67,6.8,10.77,1.04);
    arch(brass,0xa47741,sd*3.54,4.8,28.24,5.4,9.34,.54,.52);
    brass.ring(0xcc9140,sd*2.4,9.38,28.94,.98,.27,'z',12);
    const x=sd*9.97;
    green.drum(0x21535a,x,15,27.33,2.11,25,8);
    for(let y of [6,10,17,26,29])brass.drum(0xa77037,x,y,27.33,2.3,1,8);
    windows.gem(0xffcd66,x,17,29.31,.94,2,.91);
    beam(green,0x25576b,[x,28.44,22],[0,31.5,22],1.34,12.74);
    beam(brass,0xe0ad56,[sd*12.28,27.76,28.84],[0,31.57,28.84],.85,.91);
    spike(brass,0xbf874b,[x,29.21,27.33],[x,31.14,27.33],1.85);
  }
  for(let i=0;i<6;i++)metal.block(i%2?0x655048:0x564139,0,4.38-i*.23,29+i*1.42,16.84+i*.88,.49,1.54);
  // Carry the entry down beyond the bevel of the octagonal platform.
  const ground=(x,z)=>ctx.heightAt(anchor.position.x-x,anchor.position.z-z)-anchor.position.y;
  const landing=Math.max(ground(0,56),ground(-6,55),ground(6,55))+.4;
  metal.block(0x5b423a,0,3.45,39.56,18.17,.56,6.38);
  for(let j=0;j<8;j++){
    const z=43.71+1.64*j,top=3.65+(landing-3.65)*(j+1)/8;
    const bot=Math.min(top-1.26,ground(-8,z),ground(8,z),ground(0,z))-1.3;
    metal.block(j%2?0x54433a:0x695349,0,(top+bot)/2,z,17.88+j*.37,top-bot,1.81);
    for(let side of [-1,1]){
      const x=(8.57+j*.185)*side;
      green.block(0x2b5153,x,top-.21,z,1.27,1.87,1.8);
      if(j%7===0){
        green.drum(0x18445c,x,top+1.42,z,1.01,4.46,8);
        brass.drum(0xbc8f4b,x,top+3.66,z,1.24,.51,8);
        windows.gem(0xffbc53,x,top+4.63,z,.75,1.12,.75);
      }
    }
  }
  const bay=group(g,'Recessed clock face',0,23.38-.72*27.6,27.87-.72*27.74);
  bay.scale.setScalar(.72);
  const clock={
    metal:new Relief(bay,'Clock case','',{roughness:.41,metalness:.31}),
    brass:new Relief(bay,'Bevelled clock trim','',{roughness:.53,metalness:.39}),
    windows:glass(bay,'Hour markers',.43,0xff9633)
  };
  clockFace({...clock,root:bay,fine:clock.brass},ctx);
  mount(...Object.values(clock));
  // Raised seams follow the real curvature of all five domes.
  function dome(x,y,z,r){
    const n=r>7?18:10;
    for(let j=0;j<n;j++){
      const a=j*TAU/n;
      const p=u=>polar(a,(r+.14)*cos(u),y+(r+.14)*sin(u),x,z);
      for(let l=0;l<7;l++)brass.rod(j%2?0xc98b44:0xefbd69,p(l*PI/14),p((l+1)*PI/14),.22+r*.009,5);
    }
    for(let u of [0,.34,.94])brass.ring(0xb87231,x,y+(r+.22)*sin(u),z,(r+.22)*cos(u),.21+r*.016,'y',24);
    if(r<8)spike(brass,0xb27a38,[x,y+r-.57,z],[x,y+r+4.87,z],.93);
  }
  dome(0,47,0,15);
  for(let i=0;i<4;i++){
    const a=i*PI*.5+PI*.25,x=30*cos(a),z=30*sin(a);
    dome(x,51,z,5);
    // The drum has ten actual faces. Window frames and mullions use their
    // midline, just outside the taper of the existing copper shell.
    for(let j=0;j<10;j++){
      const t=(j+.5)*PI*.2;
      const q=(d,y)=>polar(t,d,y,x,z);
      if(cos(a)*sin(t)+sin(a)*cos(t)<-.32)continue;
      for(let y of [13.37,22.18]){
        const rr=8.24-(y-10)*.022;
        arch(metal,0x382622,...q(rr,y),3.67,7.51,.64,0,t);
        arch(windows,0xffb351,...q(rr+.41,y+.57),2.35,5.83,.34,0,t);
        fine.block(0x714427,...q(rr+.73,y+3.42),.24,5.73,.24,0,t);
        fine.block(0x614135,...q(rr+.72,y+2.95),2.54,.24,.31,0,t);
      }
      metal.block(0x392638,...q(7.91,40.75),3.83,4.39,.58,0,t);
      for(let k=0;k<3;k++)fine.block(0xb57941,...q(8.33,39.62+k*1.21),3.26,.31,.46,0,t);
      const u=t+PI*.1;
      brass.rod(0xab672e,polar(u,8.66,5.09,x,z),polar(u,7.76,44.96,x,z),.36);
    }
    for(const [yy,r,h] of [[5.74,9.57,3.1],[11.59,8.73,1.14],[29.93,8.52,1.32],[37.48,8.67,1.48],[44,9,1.25]]){
      green.drum(0x215263,x,yy,z,r,h,10);
      brass.ring(0xc78639,x,yy+.52*h,z,r,.39,'y',20);
    }
    const u=i*PI*.5+PI*.25;
    const q=t=>polar(u,33.27,t);
    metal.drum(0x473129,...q(6),1.91,7,8);
  }
  for(let j=0;j<12;j++){
    const a=(j+.5)*TAU/12;
    arch(metal,0x2d3436,...polar(a,16.14,38.3),5.45,7.72,.7,0,a);
    arch(windows,0xffc76b,...polar(a,16.67,38.84),3.44,6.26,.54,0,a);
    fine.block(0x734221,...polar(a,17,41.75),.49,6.44,.28,0,a);
    fine.block(0x734221,...polar(a,17,41.75),3.82,.49,.32,0,a);
  }
  brass.ring(0xc58a44,0,46.74,0,15.63,.83,'y',30);
  green.drum(0x254c55,0,64.74,0,3.41,4.43,12);
  // Deep courses ground the octagonal platform on the irregular hillside.
  metal.drum(0x423a40,0,-6.6,0,48.8,14.21,8);
  for(let j=0;j<8;j++){
    const a=(j+.5)*TAU/8;
    brass.block(0x9c6033,...polar(a,44.72,2.58),36.5,.93,.84,0,a);
    for(let u=0;u<5;u++){
      const t=a+(u-2)*.155,p=polar(t,46.96,-1.5);
      const H=ctx.heightAt(anchor.position.x-p[0],anchor.position.z-p[2])-anchor.position.y;
      if(H<-5.5)metal.put(unitRock,0x372d3d,p[0],H,p[2],7.13,Math.abs(H)+1,7.24,.13,t,.04);
    }
  }
  smoke(g,ctx,[[0,79.37,0,26.42,7,0x9fa5a1,0xa9bfc5]],.84,.73,true);
  mount(...Object.values(parts));
}
