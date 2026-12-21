import * as T from 'three';
import {Carving, lamps, group, halos, cos, sin, pi, TAU, seed} from './deep-relief.js';

const walnut=0x573525,oak=0x936039,lightOak=0xc38850,tar=0x352527,rope=0xb78151,
      iron=0x373239,brass=0xc78942,leaf=0xeebd70,brick=0x915136,sand=0xe2ae77,
      red=0xb63226,oxide=0x6e211e,leather=0x7f3e29,torch=0xffab46;
const options=[red,0xc45127,0xe3b46c,0x8d2825,0xae542f,0x2a625d];
let grain;
function weatheredTimber(){
  if(grain)return grain;
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=128;
  const c=canvas.getContext('2d'),r=seed(133);
  c.fillStyle='#f8eee4';c.fillRect(0,0,256,128);
  for(let i=0;i<320;i++){
    const y=r()*134-4,x=r()*256-74;
    c.strokeStyle='rgba(48,20,14,'+(.025+r()*.19)+')';c.lineWidth=.35+r()*1.27;
    c.beginPath();c.moveTo(x,y);c.bezierCurveTo(x+43,y-2+r()*3,x+63,y+r()*2.4,x+99*r()+56,y+.55);c.stroke();
  }
  for(let j=0;j<4;j++){
    c.fillStyle='#45211775';c.fillRect(0,32*j,256,1.6);
    c.fillStyle='#ffffff94';c.fillRect(0,32*j+1.6,256,1.3);
  }
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;grain=tex;return grain;
}

// The survey lines come from the terrain sampler. Keep the original footprint,
// with an exterior aisle on the chasm side of each house for the work crews.
export function hangingWard(g,ctx){
  const {decks,lifts,mid,scaffolds,scale,anim,camera,active}=ctx;
  const root=group(g,'Pillardrop galleries');
  const stone=new Carving(root,'Cut ashlar and ochre plaster','masonry',true);
  const timber=new Carving(root,'Ochre mine timbers','',true);
  timber.material.map=weatheredTimber();
  const kit=new Carving(root,'Bronze brackets and sun cloth','plain3');
  const fine=group(root,'Close rigging'),trim=new Carving(fine,'Lashing, treenails and rope');
  const flame=lamps(root,'Lamps in the cliff',3.45),haze=[],r=seed(430);
  const lit=(p,size,col=0xffaf4f,k=1)=>haze.push([...p,size,col,k]);
  const bySection=new Map(),spans=[],lanes=[];
  for(const [x,y,z,tx,tz,side,i] of decks){
    const ry=Math.atan2(tz*side,-tx*side),X=x-mid[0],Z=z-mid[1];
    const p=timber.at(X,y,Z,ry),m=stone.at(X,y,Z,ry),u=kit.at(X,y,Z,ry),
          f=trim.at(X,y,Z,ry),a=flame.at(X,y,Z,ry);
    const rank=bySection.get(side*i)||[];bySection.set(side*i,rank);
    const storey=rank.length;
    const o={p,u,f,m,a,x:X,z:Z,y,side,storey,i,ry};
    rank.push(o);
    const main=(i+storey+(side===1?2:0))%4===0;
    const deck=main?13.7:11.2, front=deck-.75;
    o.edge=front;
    o.start=p.p(-11,.12,front-2.6);o.end=p.p(11,.12,front-2.6);lanes.push(o);
    // Suspended, cantilevered landing with flared struts driven into the rock.
    p.block(oak,0,-.57,3.4,26.5,1.12,2*(deck-3.4));
    p.block(walnut,0,-1.55,front,27,1.28,1.15);
    u.block(brass,0,-.88,front+.59,27,.22,.22);
    for(const ex of [-11,-3.7,3.7,11]){
      p.block(walnut,ex,-1.85,3.5,1.17,1.46,deck+8);
      p.beam(oak,[ex,-1.95,front],[ex,-14,-2],1.14);
      p.block(walnut,ex,-7,0,1.14,15,1.14);
      u.block(iron,ex,-1.36,front+.71,1.73,1.74,.28);
      f.block(leaf,ex,-1.3,front+.93,.62,.62,.26,.785);
    }
    for(let j=-12;j<=12;j+=4){
      p.block(oak,j,1.55,front,.47,3.35,.51);
      f.block(lightOak,j,3.21,front,.72,.31,.72);
    }
    for(const e of [1.3,2.83])p.block(walnut,0,e,front,26,.39,.43);
    for(let k=0;k<18;k++)f.block(walnut,(k-8.5)*1.47,.023,front-3,.062,.056,5.2);
    // Vaulted rock-cut entrances. The side faces extend into the cliff.
    const h=main?14:9+r()*2;
    const shade=options[(i*7+storey+(side>0?2:0))%options.length];
    const awningType=(i+2*storey+(side>0?1:0))%4;
    m.block(main?brick:0xa67049,0,h*.47,-2,19.5,h*.96,11);
    m.block(sand,0,h-.58,-1.54,21,1.16,11.55);
    m.block(0x75432b,0,h+.29,-1,21.6,.74,12.45);
    m.block(0xba895a,0,h+.89,-1.5,20,.5,11.5);
    u.block(0x21191b,0,2.95,3.65,5,6.3,.45);
    u.block(walnut,0,2.6,4,4.25,5.33,.31);
    a.block(0xff8a2c,0,2.67,4.26,.35,5.26,.21);
    for(const ex of [-1,1]){
      m.block(0xd4a266,ex*2.86,2.45,3.95,1.1,5.55,1.52);
      m.block(0xcc925e,ex*2.86,5.13,3.98,1.68,.72,1.72);
      u.block(tar,ex*6.35,4,3.69,3.36,4.55,.41);
      a.block(torch,ex*6.35,4.23,3.94,2.54,3.35,.2);
      u.block(walnut,ex*6.35,4.2,4.18,.27,3.47,.34);
      u.block(walnut,ex*6.35,4.67,4.18,2.78,.29,.28);
      f.block(sand,ex*6.35,2.42,4.24,3.89,.47,1.13);
      if(main)m.block(0xd8a46d,ex*9.4,h*.45,3.49,1.42,h,2.04);
    }
    p.arch(0xbb8045,0,5.42,4.08,2.83,1.07,1.55,7,leaf);
    if(main){
      for(let j=-3;j<=3;j++){
        u.block(tar,j*2.44,10.68,3.68,1.77,2.44,.53);
        a.block(torch,j*2.44,10.76,3.99,1.1,1.89,.21);
      }
      u.block(brass,0,8.96,4,18,.58,1.5);
    }
    // Sun-faded canvas, dyed stripes, scalloped ends and two guy lines.
    const awning=main?18:13+2*r(),high=main?10.2:8.93;
    if(awningType<=1){
     for(let j=0;j<7;j++){
      const width=awning/7,dx=(j-3)*width,col=awningType===1&&(j===0||j===6)?0xce9551:shade;
      u.block(col,dx,high-1,7,width+.026,.34,7.91,0,.26);
      u.block(col,dx,high-2.77,10.79,width,.69+1.02,.32);
      f.block(leaf,dx,high-3.42,10.98,width,.19,.12);
    }
    for(const e of [-1,1]){
      p.block(walnut,e*awning*.49,(high-2)*.5,10.47,.44,high-1.4,.45);
      f.beam(rope,[e*awning*.49,high-1.84,10.45],[e*10.5,h+1,2.8],.15);
    }
    }else{
      const crown=awningType===2;
      if(crown){
        for(const ex of [-1,1]){
          p.beam(lightOak,[ex*7,6,4],[ex*7,9.8,8.16],.64);
          p.block(walnut,ex*7,9.16,6.7,.68,1.5,5.7);
          p.block(0x79382b,ex*4.5,10.62,5,10.2,.77,10.04,-ex*.331);
          f.block(0xdb904c,ex*4.5,10.62,10.02,10.21,.67,.46,-ex*.331);
        }
        p.block(oak,0,12.35,5,1.04,.64,11.2);
        u.wheel(brass,0,10.42,8.58,.95,.25,10);
      } else {
        for(const ex of [-1,1]){
          u.block(oxide,ex*8.5,5,4.87,1.79,8.54,.23);
          u.gem(leaf,ex*8.5,6.78,5.11,.69,1.51,.19);
        }
        m.arch(0xb58354,0,5.3,4.7,4.46,1.28,1.2,9,sand);
        u.block(tar,0,1.3,8.5,6.4,2,2);
        u.block(lightOak,0,2.32,8.5,6.8,.43,2.43);
        f.block(sand,.6,2.6,8.64,3,.25,1.7);
      }
    }
    const sideL=i%2?1:-1;
    p.block(walnut,sideL*11.81,3.04,front,.61,6.31,.61);
    u.block(iron,sideL*11.81,5.92,front,1.83,1.97,1.83);
    a.block(0xffbb4a,sideL*11.81,5.98,front,1.64,1.66,1.94);
    u.cap(brass,sideL*11.81,7.51,front,1.6,1.47,4,.15);
    lit(p.p(sideL*11.81,6.03,front+.98),13.8);
    lit(p.p(0,4.3,5),18,0xff8c36,.64);
    // Hooped crates and copper-lined carriers beside the door.
    for(let j=0;j<(main?3:1);j++){
      const iX=-sideL*(11-j%2*2.8),iY=1.42+(j>1?2.84:0);
      f.block(0x97623d,iX,iY,6.1,2.6,2.8,2.8);
      for(const k of [-.91,.91])f.block(tar,iX+k,iY,6.1,.22,2.9,2.89);
      f.beam(lightOak,[iX-1,iY-1.1,7.55],[iX+1,iY+1.1,7.55],.36);
    }
  }
  // Follow surveyed ledges, matching heights one to one between stations.
  for(const [key,line] of bySection){
    const next=bySection.get(key+Math.sign(key));
    if(next){
      const pairs=[];
      for(const left of line)for(const right of next){
        const dy=Math.abs(right.y-left.y);
        if(dy>35)continue;
        const p=left.p.p(-left.side*10,.08,left.edge-2.54),q=right.p.p(right.side*10,.08,right.edge-2.54);
        const dd=Math.hypot(p[0]-q[0],p[2]-q[2]);
        if(dd<3||dd>47||dy>dd*1.64)continue;
        pairs.push({left,right,p,q,cost:dy+dd*.3});
      }
      const taken=new Set();
      for(const {left,right,p,q} of pairs.sort((a,b)=>a.cost-b.cost)){
        if(taken.has(left)||taken.has(right))continue;
        taken.add(left);taken.add(right); spans.push([p,q,false]);
      }
    }
    if(key<0||![3,6,8,16,19,22].includes(key))continue;
    const other=bySection.get(-key);if(!other)continue;
    const l=line[0],r=other[0];if(Math.abs(l.y-r.y)>32)continue;
    spans.push([l.p.p(0,0,l.edge-.1),r.p.p(0,0,r.edge-.1),true]);
  }
  for(const [a,b,cross] of spans) trestle(timber,kit,trim,flame,haze,a,b,cross);
  const posts=new Map();
  for(const [x,z,y,h,tx,tz,side,reach,rim,i] of scaffolds){
    // A hoist takes the place of the last tower on its survey line.
    if(lifts.some(([lx,lz,lo,hi])=>Math.abs((hi-13)-(y+h))<5 && Math.hypot(lx-mid[0]-x,lz-mid[1]-z)<19))continue;
    const p=timber.at(x,y,z,Math.atan2(tz*side,-tx*side));
    const n=Math.max(2,Math.round(h/14));
    const ladder=trim.at(x,y,z,Math.atan2(tz*side,-tx*side));
    for(const ex of [-1.28,1.28])ladder.block(lightOak,ex,h*.5,7.97,.33,h+2,.36);
    for(let j=1;j<h;j+=2.36)ladder.block(rope,0,j,8.01,2.78,.26,.29);
    for(const ex of [-3.8,3.8])for(const k of [1.5,7.2])p.block(walnut,ex,h/2,k,1.02,h+2,1.02);
    for(let j=1;j<=n;j++){
      const l=(j-1)*h/n,u=j*h/n,e=j%2?1:-1;
      p.block(oak,0,u-.63,4.4,9.6,1.04,7.6);
      for(const ex of [-3.8,3.8])ladder.block(iron,ex,u-1.15,7.18,1.31,1.22,1.37);
      p.beam(lightOak,[-3.84*e,l,7.35],[3.84*e,u,7.35],.74);
      if(j===n){
        const a=Math.max(4,reach);p.block(oak,0,u-.45,-a*.5,6.3,.96,a+3);
        for(const ex of [-2.91,2.91]){
          p.block(walnut,ex,u+2,-a*.5,.49,.52,a+3);
          for(const v of [0,-a*.5,-a])p.block(walnut,ex,u+1,v,.43,2.63,.43);
        }
        p.beam(walnut,[0,u-10,2],[0,u-1,-a*.74],.94);
        if(rim){
          const heading=Math.atan2(tz*side,-tx*side);
          const f=kit.at(x,y+h,z,heading),b=timber.at(x,y+h,z,heading),l=flame.at(x,y+h,z,heading);
          const type=(i+(side===1?1:0))%4;
          const shade=[oxide,0x345457,red,0xa35130][type];
          // Raised gate frames leave the ladder and the rim path usable.
          for(const e of [-1,1]){
            b.block(walnut,e*3.8,3.85,6.78,.8,8.1,.81);
            b.beam(oak,[e*3.8,4.6,6.78],[e*.86,7.59,6.78],.51);
            f.block(brass,e*3.8,6.95,6.78,1.06,.53,.92);
            for(const y of [1.45,2.84])b.block(oak,e*3.97,y,4.52,.37,.47,6.88);
          }
          b.block(walnut,0,7.81,6.78,10.36,.85,1.1);
          // Stop houses have fired-clay roofs. The open stations carry a
          // surveyor's standard or the tackle for hauling out small finds.
          if(type===0||type===1){
            for(const e of [-1,1]){
              b.block(oak,e*3.8,3.85,1.2,.69,8.06,.7);
              f.block(shade,e*2.66,9.42,3.95,6.35,.58,10.48,-e*.52);
              b.block(walnut,e*5.18,7.72,3.95,.65,.48,10.81);
              for(let j=1;j<5;j++)
                f.block(0xba7342,e*(.38+j*1.04),10.98-(.38+j*1.04)*.58,3.95,.21,.16,10.54,-e*.52);
            }
            f.block(brass,0,11.09,3.95,.68,.62,10.94);
            f.gem(leaf,0,11.41,8.91,.61,1.24,.61);
            f.block(shade,0,8.33,7.13,4.92,.97,.58);
          }else if(type===2){
            b.block(walnut,-3.8,11.5,6.78,.44,10.21,.44);
            f.gem(brass,-3.8,16.84,6.78,.52,1.27,.52);
            f.block(brass,-1.42,15.76,6.76,6.5,.32,.43);
            f.block(oxide,-1.24,12.2,6.74,4.49,6.77,.3);
            f.gem(leaf,-1.23,12.82,6.98,1.49,2.13,.19);
            f.block(brass,-1.24,9.26,6.97,4.55,.42,.24);
          }else{
            b.beam(walnut,[0,8.12,6.78],[0,12.72,12.47],.94);
            b.beam(oak,[0,7.94,1.76],[0,12.92,12.47],.69);
            f.wheel(iron,0,12.17,12.41,1.17,.24,12);
            f.rod(rope,[0,12.34,12.41],[0,2.66,12.41],.15,5);
            b.block(oak,0,1.35,12.41,3.13,2.87,2.85);
            for(const Y of [.42,2.3])f.block(iron,0,Y,12.41,3.35,.36,3);
          }
          const col=type===1?0x88d5ce:0xffbb58;
          f.post(iron,0,6.62,6.83,.12,2.44,5);
          f.cap(brass,0,6.13,6.83,.97,.85,6,.28);
          l.post(col,0,5.02,6.83,.68,1.49,6);
          f.post(brass,0,4.24,6.83,.83,.32,6);
          lit(f.p(0,5.16,7.51),14,col,.74);
          const point=f.p(3.8*side,7.91,6.78),prev=posts.get(side);
          if(prev&&prev.i===i-1&&Math.abs(prev.v[1]-point[1])<11){
            const A=prev.v,B=point,span=Math.hypot(A[0]-B[0],A[2]-B[2]);
            if(span>13&&span<61){
              let last=A;
              for(let t=1;t<=8;t++){
                const v=B.map((p,d)=>A[d]+(p-A[d])*t/8-(d===1?.11*span*sin(pi*t/8):0));
                kit.rod(tar,last,v,.14,4);
                if(t%2===0&&t<8){
                  const [px,py,pz]=v;
                  kit.drum(brass,px,py-.24,pz,.68,.43,5);
                  flame.gem(0xffae47,px,py-.97,pz,.55,.97,.55);
                  lit([px,py-.97,pz],9,0xffaa46,.43);
                }
                last=v;
              }
            }
          }
          posts.set(side,{i,v:f.p(-3.8*side,7.91,6.78)});
        }
      }
    }
  }
  const wanderers=workers(root,lanes),cages=lifts.map((l,i)=>hoist(root,l,i,mid,kit,timber,trim,flame,haze));
  stone.mount();timber.mount();kit.mount();trim.mount();flame.mount();halos(root,'Lamp smoke',haze,scale);
  anim.push(t=>{
    if(!active())return;
    const distance=Math.hypot(camera.position.x-mid[0],camera.position.y,camera.position.z-mid[1]);
    // The gallery spans ~700 units. Leave the uprights, canopies and
    // walkways intact at range but skip the thin lashings and plank seams.
    fine.visible=distance<(fine.visible?755:705);
    wanderers(t,distance);
    for(const move of cages)move(t);
  });
}

function trestle(timber,kit,trim,flame,haze,start,end,cross){
  const [x,y,z]=start,dx=end[0]-x,dz=end[2]-z,dy=end[1]-y;
  const n=Math.hypot(dx,dz),w=cross?2.38:1.82,sag=cross?.063*n:0;
  const count=Math.max(4,Math.ceil(n/2.51),Math.ceil(Math.abs(dy)/1.6)),yaw=Math.atan2(-dz,dx);
  const at=(t,h=0,off=0)=>[x+dx*t-off*dz/n,y+dy*t+h-sag*4*t*(1-t),z+dz*t+off*dx/n];
  for(let i=0;i<count;i++){
    const t=(i+.5)/count;
    timber.block(i%3?oak:lightOak,...at(t,-.3),n/count*.979,.62,w*2+.37,0,yaw);
  }
  const segments=cross?Math.max(4,Math.round(n/8)):3;
  for(const e of [-1,1])for(let i=0;i<=segments;i++){
    const t=i/segments,q=(i+1)/segments;
    const h=(i===0||i===segments)&&cross?6:3;
    timber.beam(walnut,at(t,-1,e*w),at(t,h,e*w),.42);
    if(i===segments)break;
    timber.beam(walnut,at(t,-.6,e*w),at(q,-.6,e*w),.58);
    kit.beam(rope,at(t,2.8,e*w),at(q,2.8,e*w),.27);
    if(cross)trim.beam(rope,at(t,.15,e*w),at(q,2.75,e*w),.18);
    if(cross&&e===1&&i%4===2){
      kit.beam(tar,at(t,-.6,e*w),at(t,-3,e*w),.16);
      flame.gem(torch,...at(t,-3.5,e*w),.67,.99,.67);
      haze.push([...at(t,-3.6,e*w),8.5,0xff9931,.9]);
    }
  }
}
function workers(root,lanes){
  const proto=new T.Group(),k=new Carving(proto,'Surveyor silhouette');
  k.cone(0x773525,0,1.38,0,.82,2.16,5,.67);
  k.block(0xd0985e,0,2.81,0,.84,.82,.84);
  k.drum(0x413239,0,3.23,0,.82,.19,6);
  k.drum(0xb58755,0,3.49,0,.53,.43,6);
  k.block(0x482f21,0,1.81,-.62,1.12,1.28,.62);
  k.beam(0xedc690,[.42,2.07,0],[.89,1.6,.83],.43);
  k.block(0xffc140,.91,1.43,.81,.48,.58,.48);
  const model=k.mount(),o=new T.Object3D();
  const walkers=new T.InstancedMesh(model.geometry,model.material,lanes.length);
  walkers.name='Gallery runners';walkers.raycast=()=>{};walkers.frustumCulled=false;root.add(walkers);
  return (t,d)=>{
    walkers.visible=d<(walkers.visible?792:738);if(!walkers.visible)return;
    lanes.forEach(({start,end,ry},i)=>{
      const phase=t*(.31+.07*(i%4))+i*1.77,v=.5+.45*sin(phase),q=cos(phase);
      o.position.set(start[0]+v*(end[0]-start[0]),start[1]+.065*Math.abs(sin(t*6+i)),start[2]+v*(end[2]-start[2]));
      o.rotation.y=ry+Math.atan(q*15);o.updateMatrix();walkers.setMatrixAt(i,o.matrix);
    });
    walkers.instanceMatrix.needsUpdate=true;
  };
}
function hoist(root,record,i,mid,kit,wood,trim,glow,haze){
  const [wx,wz,lower,upper,nx,nz]=record;
  const x=wx-mid[0],z=wz-mid[1],ry=Math.atan2(-nx,-nz),y=upper-13;
  const p=wood.at(x,y,z,ry),m=kit.at(x,y,z,ry),q=trim.at(x,y,z,ry),a=glow.at(x,y,z,ry);
  // Splayed derrick, paired cheeks with a horizontal flywheel and a weighted line.
  p.block(oak,0,-.47,-18,24,2.8,19);
  p.block(walnut,0,-2.4,-10.3,24,2,1.85);
  for(const ex of [-1,1]){
    const X=ex*4.1;
    p.block(walnut,X,10.5,-15.8,2.05,26,2.05);
    p.beam(lightOak,[X,.1,-24],[X,22.4,-15.8],1.48);
    p.beam(oak,[X,-11,-18.8],[X,-1,-8.7],1.93);
    p.beam(oak,[X,3,-15.8],[X,15,1],1.68);
    p.block(oak,X,15.22,-10,1.26,1.87,26.4);
    m.beam(tar,[X,22,-15.8],[X,15.6,1.7],.51);
    m.block(brass,X,21.57,-15.8,2.4,1.04,2.4);
    m.block(iron,X,15,1.01,1.94,2.44,3.42);
    m.block(brass,X,1.6,-16,2.5,1.6,2.53);
    p.block(oak,ex*10,6.12,-17,1,14,1);
    m.block(red,ex*10,5,-16.38,3.3,9,.47);
    m.gem(leaf,ex*10,6,-16.06,1.4,2.4,.43);
    a.block(torch,X,18.15,.3,1.47,2.2,1.4);
    m.cap(brass,X,19.8,.3,1.8,1.45,4,.22);
    haze.push([...p.p(X,18.23,1.4),16,0xff9c34,1]);
    q.rod(tar,[X,15.58,.91],[X,lower-y-2.5,.91],.17);
  }
  p.block(oak,0,22,-15.8,11,1.77,2);
  p.block(oak,0,15.31,.22,10,1.41,1.64);
  for(const e of [-1,1])m.block(oxide,e*2.63,23.98,-15.9,6.77,.85,9.6,-e*.26);
  m.block(brass,0,24.75,-15.9,1.24,1,10.16);
  m.wheel(iron,0,8,-11,5.4,.82);
  m.wheel(leaf,0,8,-10.35,5.25,.27);
  m.post(brass,0,8,-11,1.3,2.17);
  for(let j=0;j<8;j++){
    const th=j*TAU/8;
    m.beam(brass,[0,8,-11],[5*cos(th),8+5*sin(th),-11],.61);
    q.block(iron,5.95*cos(th),8+5.95*sin(th),-11,1.19,1.36,1.31,th);
  }
  // Cage and variable cable length share a single parameter. Both stay on
  // the rail even at the lower endpoint and pause level with the rim.
  const carriage=group(root,'Clockwork cage '+(i+1),x,y,z,ry),basket=new Carving(carriage,'Brass safety cage');
  for(const h of [-1.76,2.45]){
    basket.block(oak,0,h,0,7.65,.71,6);
    basket.block(brass,0,h,3.11,7.69,.4,.32);
  }
  for(const X of [-3.33,3.33])for(const Z of [-2.69,2.69])basket.block(iron,X,.49,Z,.59,5.16,.49);
  for(let j=-2;j<=2;j++)basket.block(brass,j*1.15,.13,2.69,.28,4.6,.37);
  basket.block(oxide,0,-.26,0,5.65,2.65,4.3);
  basket.cone(brass,0,3.69,0,4.31,1.95,4,.2,pi/4);
  basket.mount();
  const cable=new T.Mesh(new T.CylinderGeometry(.28,.28,1,6),new T.MeshStandardMaterial({name:'Twisted steel',color:iron}));
  cable.raycast=()=>{};cable.userData.noShadow=true;root.add(cable);
  const bottom=lower+.12,stop=y+2.3,top=y+15.33;
  return t=>{
    const f=.5-.5*cos(t*(.25+i*.011)+i*1.7),uy=bottom+(stop-bottom)*(f*f*(3-2*f));
    carriage.position.y=uy;cable.position.set(x,(uy+4.4+top)*.5,z);cable.scale.y=Math.max(.1,top-uy-4.4);
  };
}

// The ceremonial road and its hanging standards repeat the colours of the
// arcade visible from inside the shaft. Keep the existing effigies and piers.
export function processionalBridge(g,len,y,W,scale){
  const cut=new Carving(g,'Carved courses on Effigy Row','masonry',true),
        k=new Carving(g,'Burnished ochre and red silk','plain3'),
        light=lamps(g,'Bridge altars',2.6),spots=[];
  const span=len/8;
  for(let i=-4;i<4;i++){
    const x=(i+.5)*span;
    for(let j=0;j<7;j++){
      const xx=x+span*(j-3)/7;
      cut.block([0xe4b77c,0xd5a96e,0xc49764][(j+i+4)%3],xx,y+.22,0,span/7-.14,.58,20.4);
    }
    const p=k.at(x,y+.64,0);
    for(const e of [-1,1]){
      k.block(0x733524,x,y+.61,e*10.59,span,.24,.81);
      k.block(leaf,x,y+.68,e*11.46,span,.19,.57);
      k.block(0x754430,x,y+.28,e*15.36,span,.66,.59);
      k.block(0xb7793e,x,y+.48,e*13.56,span,.41,1.75);
      k.block(sand,x,y+4.68,e*(W/2-1.24),span-.17,1.01,3.4);
      const f=cut.at(x,y-9.64-(span*.5-3.2),e*17.77,e===1?0:pi);
      f.arch(0xc3915b,0,0,0,span*.5-3.2,3.96,2.24,13,sand);
      k.block(0x7e412d,x,y-5.84,19.82*e,span,1.87,1.62);
      k.block(brass,x,y-4.28,20.29*e,span,.81,1.18);
      const bx=i*span,az=e*22;
      if(i!==-4){
        cut.block(0xd0a16c,bx,y-16,e*18.63,7.9,30.6,5.22);
        for(const z1 of [-34,-4,1.3])cut.block(0x885330,bx,y+z1,az-1.3*e,10.67,2.48,6.34);
        // Two tails on either side of the sun disk.
        const h=32+(i%2===0?13:0),v=e*24.6;
        k.block(0x9d2820,bx,y-6-h*.42,v,8.16,h*.83,.64);
        for(const t of [-1,1]){
          k.block(0x7d231b,bx+t*2.16,y-5-h*.84,v,3.92,h*.28,.69);
          k.block(0xd59551,bx+t*3.62,y-5-h*.5,v+e*.41,.36,h*.92,.33);
        }
        k.drum(0xd09a51,bx,y-14,v+e*.51,3.15,.52,12,pi/2);
        k.hoop(leaf,bx,y-14,v+e*.96,2.34,.28);
        k.gem(leaf,bx,y-21,v+e*.52,1.95,4.7,.77);
      }
      const z=e*18.47;
      k.drum(0x55382a,x,y+7.2,z,.78,6.4,8);
      k.cone(brass,x,y+10,z,2.11,2.42,8,.4);
      light.gem(torch,x,y+11.74,z,1.4,2.41,1.4);
      spots.push([x,y+11.92,z,18,0xffb857,.95]);
    }
    if(i%2===0)for(let q=0;q<4;q++)p.beam(0x904920,[sin(q*pi/2)*6.74,0,cos(q*pi/2)*6.74],[sin((q+1)*pi/2)*6.74,0,cos((q+1)*pi/2)*6.74],.57);
  }
  for(const side of [-1,1]){
    for(let j=-2;j<2;j++){
      const r=span-6;
      const f=cut.at((j+.5)*span*2,y-46.6-r,16.65*side,side===1?0:pi);
      f.arch(0x995c38,0,0,0,r,6,3.2,19,0xd5a167);
      k.block(0xa77749,(j+.5)*span*2,y-40,18.18*side,span*2,2.12,3.43);
    }
    const X=len/2-7,Z=side*(W/2+4);
    for(const t of [0,13,38,49])cut.block(t===38?sand:0x8b583c,X,y+t,Z,15,2.13,15);
    for(const d of [-1,1]){
      k.block(0x2f2524,X+d*6.63,y+29,Z,1.08,13.42,4.2);
      light.block(0xff9a30,X+d*7.29,y+29,Z,.47,10.91,2.38);
    }
    k.block(oxide,X,y+25,Z+side*6.79,7,20,.44);
    k.gem(leaf,X,y+26,Z+side*7.3,2.87,6,.63);
  }
  cut.mount();k.mount();light.mount();halos(g,'Lamp line',spots,scale);
}

export function lostRim(g,h,radius,scale){
  const stone=new Carving(g,'Fractured survey ring','masonry',true),k=new Carving(g,'Oxidised anchor fittings','plain3');
  const lights=lamps(g,'Cold embers',2.9),spots=[],rng=seed(492);
  for(let i=-11;i<=11;i++){
    const angle=i*TAU/54,s=sin(angle),c=cos(angle),r=radius+20,level=h(s*r,c*r);
    if(level<-3||i===4||i===9||i===-10||Math.abs(angle+.62)<.21)continue;
    const p=stone.at(s*r,level,c*r,angle);
    p.block([0xaa8162,0x805036,0x93613e,0xb98a64][(i+12)%4],0,-1.1,0,6.31,5.7+rng(),10.6);
    if(i%6===0||i===-3)continue;
    p.block(0x674131,0,2.34,-3.85,6.22,2,2.6);
    p.block(0xdaa46b,0,3.36,-3.85,6.24,.54,3.06);
    if(i%4===0){
      const y=level+5+4*rng();
      k.drum(iron,r*s,y-2,r*c,2.11,8,6);
      k.drum(brass,r*s,y+.71,r*c,2.44,1.1,6);
      lights.gem(0x65d9cb,r*s,y+2,r*c,1.34,2.5,1.34);
      spots.push([r*s,y+2,r*c,13,0x71cfb1,.84]);
    }
  }
  // The survey platform faces the open side of the rock shelf.
  const alpha=-.62,s=sin(alpha),c=cos(alpha),y=h(s*(radius+20),c*(radius+20));
  const survey=k.at(s*(radius+4),y,c*(radius+4),alpha);
  for(const x of [-8,8]){
    for(const z of [-9,0,9])survey.post(iron,x,2.76,z,.4,4.55);
    survey.block(brass,x,5,0,.52,.44,19);
  }
  k.hoop(leaf,s*(radius+4),y+.62,c*(radius+4),5,.34,0,pi/2,20);
  survey.block(0x97724e,0,-1,13.7,17,2.8,6.3);
  for(const x of [-6.7,6.7]){
    survey.beam(0x654536,[x,-16.4,10],[x,-2,-9.6],1.3,1.4);
    survey.post(iron,x,-8,10,1.21,15);
  }
  for(let j=0;j<16;j++){
    const a=j*TAU/16;
    survey.gem(0xc69558,sin(a)*4.82,.81,cos(a)*4.82,.27,.12,.34);
  }
  stone.mount();k.mount();lights.mount();halos(g,'Guide lamps',spots,scale);
}
