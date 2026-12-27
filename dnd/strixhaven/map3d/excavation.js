import * as T from 'three';
import {Carving,group,halos,lamps,TAU,pi,sin,cos,seed} from './deep-relief.js';
import {mergeUnder} from './deep-scene.js?v=2';

// Old Lorehold machinery reclaimed for the work at the bottom. The piston and
// ore buckets still belong to the original simulation. Bake the static sleepers,
// boulders and derricks together before fitting the moving parts.
function bake(pit){
  const runs=new Map();
  for(const m of [...pit.children]){
    if(!m.isMesh||m.material.transparent||m.material.vertexColors)continue;
    const material=m.material;
    if(!runs.has(material))runs.set(material,[]);
    runs.get(material).push(m);
  }
  for (const [material,models] of runs){
    if(models.length<3)continue;
    const list=models.map(m=>{
      m.updateMatrix();
      const geo=m.geometry.clone().applyMatrix4(m.matrix);
      m.removeFromParent();return geo;
    });
    mergeUnder(pit,material,list);
  }
}
export function excavation(pit,{at,floor,engine,carts,points,scale}){
  bake(pit);
  const rng=seed(49282),bed=group(pit,'The lower dig',0,floor,0),
    ground=new Carving(bed,'Working ground'),fire=lamps(bed,'Steam and lamp glass',1.4),glow=[];
  const timber=0x693f2b,iron=0x2d3032,ash=0x414344,shale=0x504540,brass=0xcc8341,
    gilt=0xe0ad6a,sand=0xc5a278,rust=0x9e5330,wine=0x832b24,teal=0x3d7472,night=0x231d1c,flame=0xffbe65;
  const light=([x,y,z],colour,k=55,dist=60)=>{
    points.push({x,y:y+floor,z,col:new T.Color(colour),k,dist,fl:.16,ph:rng()*TAU,pit:true});
  };
  const lamp=(p,u,v,w,s=1,tint=flame,energy=0)=>{
    const q=p.p(u,v,w);
    p.cap(iron,u,v+.75*s,w,.9*s,.68*s,6,.25);
    p.post(brass,u,v-.68*s,w,.68*s,.21*s,6);
    for(const dir of [-1,1])p.post(iron,u+.56*s*dir,v,w,.058*s,1.38*s,4);
    fire.drum(tint,...q,.56*s,1.2*s,6);
    glow.push([...q,10*s,tint,.76]);
    if(energy)light(q,tint,energy);
  };
  // A turntable around the existing churn drill. Local +z faces the track.
  const [mx,mz,heading]=at(.36,-.35),yard=ground.at(mx,0,mz,-heading),lit=fire.at(mx,0,mz,-heading);
  const cx=4.98;
  yard.post(shale,cx,.05,0,13.7,.62,32);yard.post(iron,cx,.38,0,10.77,.18,32);
  for(let i=0;i<40;i++){
    const a=i*TAU/40;
    const [x,y,z]=yard.p(cx+sin(a)*12.08,.45,cos(a)*12.08);
    const p=ground.at(x,y,z,a-heading);
    p.block(i%5===0?rust:i%2===0?timber:0x815037,0,0,0,1.76,.36,2.63);
    if(i%2===0)p.post(gilt,0,.22,1,.095,.08,6);
    if((i<18&&i>2)||(i>22&&i<38)){
      p.post(iron,0,1.27,1.27,.118,2.4,6);
      if(i!==17&&i!==37)p.rod(brass,[0,2.33,1.27],[2.1,2.33,1.105],.128,5);
    }
  }
  for (const r of [6,10.65,13.5])ground.hoop(brass,...yard.p(cx,.61,0),r,.131,0,pi/2,40);
  yard.post(night,cx,.51,0,4.22,.23,24);
  for(const r of [2.4,3,4.4])fire.hoop(0xff7b24,...yard.p(cx,.65,0),r,.086,0,pi/2,32);
  light(yard.p(cx,3.1,0),0xff7b31,36,35);
  for(const a of [-1,1])for(const b of [-1,1]){
    const x=cx+6.5*a,z=b*5.35;
    yard.block(shale,x,1.52,z,2.72,1.85,2.72);
    yard.block(brass,x,2.4,z,2.8,.22,2.86);
    yard.beam(timber,[x,2,z],[cx+2.58*a,28,b*2.5],1.31);
    yard.beam(rust,[x+.53*a,2.09,z+.43*b],[cx+3.13*a,28,b*2.94],.29);
    yard.beam(iron,[x,4,z],[cx-3.74*a,18.5,3.53*b],.48);
    yard.beam(brass,[x,4,z],[cx+4.41*a,16.1,-3.94*b],.34);
    for(const y of [4,12,19,24,27.75]){
      const xp=cx+(6.8-.15*y)*a,zp=(5.55-.108*y)*b;
      yard.block(y===27.75?gilt:iron,xp,y,zp,1.65,.68,1.68);
    }
    lamp(yard,x+.9*a,3.44,z+1.04*b,.9);
  }
  for(const b of [-1,1]){
    for(const y of [4,12,19,24,27.75]){
      const xd=6.8-.15*y,zd=5.55-.108*y;
      yard.block(brass,cx,y,zd*b,xd*2,.38,.41);
      yard.block(timber,cx+xd*b,y,0,.6,.51,zd*2);
    }
    yard.rod(iron,[cx+b*1.58,2.3,0],[cx+b*1.58,29,0],.32);
    for (const v of [2.3,10.5,17.5]){
      yard.post(brass,cx+b*1.58,v,0,.57,1.13);
      yard.post(gilt,cx+b*1.58,v+.51,0,.65,.2);
    }
    yard.beam(timber,[cx+3.8*b,28.12,0],[cx,32.1,0],.85);
    yard.beam(iron,[cx+3.8*b,28.12,2.65],[cx,32.1,2.65],.71);
    yard.rod(gilt,[cx+b*3.8,30.05,.1],[cx+b*6.24,19.7,-.11],.11);
    for(let i=0;i<3;i++)yard.block(i===1?brass:ash,cx+b*6.24,19.72+i*.68,-.1,1.72,.68,1.77);
    yard.post(brass,cx+b*3.1,29.36,0,.15,2.85);
    lamp(yard,cx+b*3.1,31.26,0,1.02);
  }
  yard.block(iron,cx,28,0,9.4,1.1,6.32);
  yard.rod(gilt,[cx,32.1,-3.1],[cx,32.1,3.1],.41);
  yard.block(wine,cx,30.2,1.6,4,2.73,.46);
  yard.block(brass,cx,30.2,1.88,1.41,1.41,.32,pi/4);
  yard.block(iron,cx,30.2,2.03,1,1,.32,pi/4);
  lit.gem(0xffb554,cx,30.2,2.25,.31,.61,.22);
  // A broad flywheel, its axle, teeth and an eccentric link to the sliding yoke.
  const hub=group(bed,'Flywheel axle',...yard.p(cx,18,5.26),-heading),wheel=group(hub,'Square cut wheel'),
        rotor=new Carving(wheel,'Brass flywheel');
  for (const [r,t] of [[6,.56],[5.2,.26],[1.72,.36]])rotor.hoop(r===5.2?gilt:brass,0,0,0,r,t,0,0,36);
  for(let i=0;i<28;i++){
    const a=TAU*i/28;
    rotor.block(i%7===0?gilt:rust,6.66*cos(a),6.66*sin(a),0,1.05,.82,1.08,0,0,a);
    if(i%2===0)rotor.beam(i%4===0?gilt:iron,[0,0,0],[5.6*cos(a),5.6*sin(a),0],.47,.58);
  }
  yard.rod(iron,[cx,18,-4.3],[cx,18,6],.97,14);
  rotor.rod(brass,[0,0,.63],[0,0,1.25],1.21,12);
  rotor.rod(gilt,[3.14,0,.2],[3.14,0,1.83],.6,10);rotor.mount();
  const link=group(hub,'Connecting rod'),linkMetal=new Carving(link,'Polished crank rod');
  linkMetal.block(gilt,0,-5,1.53,.68,10,.43);
  for(const y of [0,-10])linkMetal.rod(iron,[0,y,1.14],[0,y,1.9],.45,8);
  linkMetal.mount();
  const piston=group(hub,'Piston'),collar=new Carving(piston,'Lifting yoke');
  collar.block(rust,0,0,-1.82,3.76,1.38,6.82);
  collar.block(gilt,0,.61,-1.82,4.05,.19,7);collar.drum(iron,0,-1.74,-5.26,.83,3.6,10);
  collar.mount();
  light(yard.p(cx,20,12),0xffd197,31,43);
  // Pipework and fittings on the old steam drum.
  for(const u of [-3.35,-2,0,2,3.35])yard.rod(brass,[u-.12,2.6,0],[u+.12,2.6,0],2.33,14);
  for (const y of [5.26,8.94,9.89])yard.post(gilt,-2.5,y,0,.75,.29,10);
  for(const zz of [-1,1]){
    yard.rod(brass,[-3.46,2.2,2.67*zz],[2.34,2.2,2.67*zz],.26,7);
    yard.rod(brass,[-3.46,2.2,2.67*zz],[-3.46,2.2,0],.26,7);
  }
  yard.wheel(brass,-.8,3.64,2.07,.73,.18);
  lit.gem(0xffda98,-.8,3.64,2.07,.63,.63,.09);
  yard.rod(iron,[-.8,3.62,2.24],[-.43,3.84,2.27],.061);
  light(yard.p(0,6,-8),0x93dfd6,38,46);
  // Survey lanterns and lantern pools along the right of way.
  for(let i=0;i<16;i++){
    const t=.1+i*.052,u=(i%2?1:-1)*.25,[x,z,ry]=at(t,u),pole=ground.at(x,0,z,-ry);
    pole.post(brass,0,.94,0,.47,1.9);pole.post(iron,0,7.55,0,.27,2.22);
    pole.post(brass,0,8.65,0,.71,.23,8);pole.cap(iron,0,10.23,0,1.05,.9,7);
    pole.block(wine,0,6,1.44,.09,2.84,2.58);pole.block(gilt,0,4.69,1.44,.1,.23,2.59);
    pole.rod(brass,[0,7.44,0],[0,7.44,3],.14);
    glow.push([x,9.35,z,11,flame,.64]);
    light([x,8.15,z],flame,61,46);
  }


  // Survey cuts with pale mineral seams. Boards cross the scree, carrying the
  // lanterns on props with splayed feet. Keep an uninterrupted central rail bed.
  for(const [t,u] of [[.12,.55],[.2,-.6],[.296,-.66],[.365,.55],[.426,.59],[.52,.584],[.588,-.63],[.7,-.55],[.815,.55],[.891,-.51]]){
    const [x,z,ry]=at(t,u),angle=-ry+(u>0?pi:0),p=ground.at(x,0,z,angle),tip=fire.at(x,0,z,angle);
    const h=5.9+rng()*4;
    for(let i=-3;i<=3;i++){
      const v=h*(1-.062*i*i)+rng()*2;
      p.gem(i%2?0x594c42:0x68543f,i*3.7,2,-6,5,v,5.29);
      const a=rng()*2-1;
      for(let j=0;j<3;j++){
        const w=.6+rng()*1.4,bh=(j===1?4:1.9)+rng()*3;
        p.cap(j%2?teal:0x528179,i*3.7+a+j*1.1,v*.6+2,-2.75+a,w,bh,5,.61);
        const q=v*.6+2+bh*.5;
        tip.cap(j===1?0x77d3b1:0x438e89,i*3.7+a+j*1.1,q+.89*w,-2.75+a,w*.61,1.81*w,5);
      }
    }
    light(p.p(0,h,1.2),0x58dbc4,73,47);
    glow.push([...p.p(0,h+1,-1.6),23,0x66ccb2,.57]);
    for(const side of [-1,1]){
      for(const zz of [2,6.6]){
        p.beam(timber,[side*11,0,zz+.8],[side*9,h+4.53,zz],.82);
        p.block(iron,side*9,h+4,zz,1.04,.63,1.18);
        p.beam(rust,[side*9.25,h+3.31,zz],[side*4.58,h+7.17,zz],.72);
      }
      p.block(timber,side*9,h+4,4.25,.78,.9,7.68);
      lamp(p,side*8.5,h+2.86,6.6,.8);
      for(let j=0;j<3;j++){
        const px=side*(7+rng()*3),pz=8.11+rng()*2.6,yy=1.04+(j===2?2.18:0);
        p.block(timber,px,yy,pz,2.22,2.22,2.12);
        for(const d of [-.87,.87])p.block(brass,px+d,yy,pz,.14,2.28,2.19);
      }
    }
    p.block(timber,0,h+7.26,4.25,12,1.12,5.82);
    p.block(gilt,0,h+7.76,4.25,13,.18,6.1);
    p.rod(iron,[0,h+7.32,4.25],[0,h+4.48,4.25],.11);
    lamp(p,0,h+4.41,4.25,1.48,flame,83);
  }
  // Lanterns inside the open ends of canvas tents and an awning line.
  for(const [t,u,len] of [[.15,-.55,11],[.62,.6,13],[.85,-.45,10],[.3,.62,9],[.44,-.6,12]]){
    const [x,z,ry]=at(t,u),p=ground.at(x,0,z,-ry);
    for(const a of [-1,1]){
      p.cap(0xa65328,(len*.5+.3)*a,6.37,0,.44,1.22,6);
      p.rod(timber,[(len*.5+.3)*a,5.07,0],[(len*.5+2.4)*a,5.07,0],.16);
      lamp(p,(len*.5+2.12)*a,4.32,0,.76,flame,57);
    }
  }
  for(const cart of carts){
    const trim=new Carving(cart.g,'Ore bin straps');
    for(const b of [-1,1]){
      trim.block(gilt,0,2.1,b*1.11,3.34,.16,.2);
      trim.block(brass,b*1.3,1.35,0,.19,1.61,2.35);
      trim.rod(iron,[b*1.04,.5,-1.42],[b*1.04,.5,1.42],.18,6);
      for(let k=0;k<3;k++)trim.gem(teal,b*(k+.13)*.4,2.33,rng()-.5,.42,.58,.55);
    }
    trim.mount();
  }
  ground.mount();fire.mount();halos(bed,'Low work lamps',glow,scale,.94);
  return t=>{
    const rad=1.62*t,x=3.14*cos(rad),y=3.14*sin(rad);
    wheel.rotation.z=rad;
    link.position.set(x,y,0);link.rotation.z=-Math.asin(x/10);
    const v=y-Math.sqrt(100-x*x);
    piston.position.y=v;
    engine.children[3].position.y=7+(v+10)*.28;
  };
}
