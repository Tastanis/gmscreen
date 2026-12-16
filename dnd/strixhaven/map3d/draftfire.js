import {T,Relief,PI,TAU,cos,sin,polar,rand,V,group,detail,mount,glass,beam,spike,unitRock,rock2,cone,tube} from './prismari-craft.js';
import {arch,pediment,lathe,smoke,flecks} from './prismari-masonry.js';

function iceShelf(parent,ctx,sl,floor){
  const r=rand(2047), basalt=new Relief(parent,'Split basalt shelf','striated'),
    ice=new Relief(parent,'Frozen cascades','glacial',{metalness:.19,roughness:.27,emissive:0x074582,emissiveIntensity:.34}),
    blue=glass(parent,'Light through the ice',.37,0x55cfff),
    hot=glass(parent,'Heat in the rock',1.17,0xe83406);
  // The heart of the shelf meets the hillside. A separate unsupported lip
  // hangs over the valley with ice running nearly to the ground beneath it.
  const space=detail(parent,ctx,'Frost ridges',440,floor);
  const air=new Relief(space,'Frost ridges','',{metalness:.15,roughness:.31,emissive:0x327dae,emissiveIntensity:.41},false);
  const colour=[0x5a9cd0,0x3766a4,0x6ab1dc,0x255987,0x4e89bf],rock=[0x332940,0x494359,0x262138];
  for(let i=-4;i<=4;i++){
    const x=i*5.9,z=10.1-Math.abs(i)*.98,base=Math.min(-20,sl.gh(-z,x)-4),h=floor-base;
    basalt.put(unitRock,rock[(i+6)%3],x,base+h*.44,z-5.6,8+r()*2,h*.63,15+r()*5,0,.37*i,-.07);
    basalt.block(rock[(i+5)%3],x,floor-4.4,0,6.21,5.94,27.4-Math.abs(i)*.71);
    ice.block(0x508ac0,x,floor-1.18,.6,6.06,1.68,31.8-((i===4||i===-4)?7:0));
  }
  // The rim has a different profile on each face. Shards share their roots
  // with a cracked, translucent blue cornice.
  for(let j=0;j<64;j++){
    const a=j*TAU/64,q=cos(a),x=28.7*Math.sign(sin(a))*Math.pow(Math.abs(sin(a)),.75);
    const z=(q>=0?21.5:16.1)*Math.sign(q)*Math.pow(Math.abs(q),.64)+1.15*sin(a*7)+.91*cos(a*14);
    const ground=sl.gh(-z,x),shelf=floor-.73;
    ice.put(unitRock,colour[(j>>3)%5],x*.911,shelf-2.88,z*.923,3.55+r()*3.4,2.55+r()*3.82,3.6+r()*2.2,-.212*r(),a,.18*sin(a*5));
    ice.put(unitRock,j%3?0xbdd5ec:0x9bbbdc,x*.904,shelf-.84,z*.89,4.61,1.29,4.23,-.083,a,.087);
    if(q<-.24)continue;
    const length=Math.max(2,shelf-ground-1.2);
    const size=Math.min(length*1.1,(3.93+length*(.046+r()*.46))*(j%5===1?2.44:1));
    const tip=[x-.87,shelf-size,z+.5*r()];
    spike(ice,colour[(j+1)%5],[x*.969,shelf-1,z*.93],tip,1.19+r()*1.14);
    for(let l=0;l<5;l++){
      const dx=r()*3-1.5;
      const start=[x+dx,shelf-1.61,z+r()-.75],to=[start[0]-.36,shelf-(.17+.91*r())*size,start[2]+.1];
      spike(air,l===1?0xd4eaff:0x86c4f4,start,to,.25+.71*r(),4);
    }
    if(j%4===0)blue.rod(0xabe6ff,[x,shelf-2,z],tip,.162,4);
  }
  // Hairline vents beneath the blue overhang.
  for(let i=0;i<9;i++){
    const x=-10+i*3.78,z=12.4-.12*Math.abs(x);
    const y=sl.gh(-z,x);
    if(floor-y<11)continue;
    const p=[];
    for(let j=0;j<6;j++)p.push([x+r()*2.4-1.2,y+(floor-6-y)*j*.2,z+1.9*r()]);
    tube(hot,0xe5481c,p,.29+r()*.54,10,4);
    for(let t=0;t<6;t++){
      const x0=x+r()*6-3,z0=z+1+r()*6;
      basalt.put(unitRock,rock[t%3],x0,sl.gh(-z0,x0),z0,1.8+r()*1.73,1+r()*4,1+r()*2,0,r(),.13);
    }
  }
  flecks(space,ctx,[[9,-19,15,26,6],[20,-27,12,24,6]],0xff6e1e,32,.49);
  mount(basalt,ice,blue,hot,air);
}

function roof(b,x,z,y,w,d,h,turn=0){
  const {frame,timber,slate,trim}=b,half=w*.5;
  const p=(u,v,l)=>[x+u*cos(turn)+l*sin(turn),v,z+l*cos(turn)-u*sin(turn)];
  pediment(timber,0x422836,x,y,z,w,h,d,turn);
  for(const s of [-1,1]){
    const end=half+1.23,hh=h+h*1.23/half;
    const q=u=>p(s*end*u,y+h+.31-hh*u,0);
    const slope=Math.atan2(hh,end),len=Math.hypot(hh,end);
    // Overlapping horizontal slate courses terminate at the same copper edge.
    const n=Math.max(4,Math.floor(len/1.51));
    const rot=new T.Quaternion();
    rot.setFromEuler(new T.Euler(0,turn,-s*slope,'YXZ'));
    for(let j=0;j<n;j++){
      const a=(j+.5)/n;slate.block([0x242038,0x372944,0x2c243d,0x392a39][j%4],...q(a),len/n+.14,.57,d+1.85,rot);
    }
    for(const v of [-1,1]){
      const u=(d*.5+1.05)*v;
      beam(frame,0x201423,p(.0,y+h+.39,u),p(s*end,y+h-hh+.39,u),.69,.69);
      trim.rod(0xb07444,p(0,y+h+.83,u+.22*v),p(s*end,y+h-hh+.86,u+.22*v),.16,5);
      for(let i=0;i<3;i++){
        const t=.46+.16*i;
        const q=p(t*s*half,y+h*(1-t)-.45,v*(d*.5+.1));
        beam(frame,0x2a1721,q,p(t*s*half,y,v*(d*.5+.1)),.32,.4);
      }
    }
    beam(frame,0x392028,p(s*end,y+h-hh,-d*.5-1.3),p(s*end,y+h-hh,d*.5+1.3),.78);
  }
  beam(frame,0x8e4f30,p(0,y+h+.38,-d*.5-1.25),p(0,y+h+.38,d*.5+1.25),.88);
  for(let s of [-1,1]){
    const q=p(0,y+h+.55,s*(d*.5+.5));
    frame.drum(0x633832,...q,.35,2,6);
    spike(trim,0xcd9859,q,p(0,y+h+3.6,s*(d*.5+.5)),.47);
  }
}
function windowBay(b,x,y,z,w,h,turn=0){
  const {light,frame,trim}=b;
  const p=(dx,dy,dz)=>[x+dx*cos(turn)+dz*sin(turn),y+dy,z-dx*sin(turn)+dz*cos(turn)];
  arch(frame,0x211326,...p(0,-.27,.17),w+.78,h+.92,.52,0,turn);
  arch(light,0xffbf5d,...p(0,0,.49),w,h,.27,0,turn);
  trim.block(0x341d28,...p(0,.475*h,.705),.17,.95*h,.21,0,turn);
  trim.block(0x4e2a29,...p(0,.54*h,.71),w,.2,.24,0,turn);
  frame.block(0x8a5134,...p(0,-.23,.39),w+.93,.39,1.08,0,turn);
}
function stacks(b,ctx,root){
  const {frame,timber,light,trim}=b;
  const vents=[];
  for(const [x,y,z,h,v,w,lo,hi] of [
    [-17,17,-2,17,36,8.1,0xff551f,0xff9898],[-8,21,-5,17.8,41,8,0xff8a2f,0xffeb70],
    [.9,22,-3,12,31,8.5,0x6aff98,0x3afaca],[8.8,18,-3,22,40,8.4,0x88cbff,0x685bff],
    [17,16,-6,13,37,7.4,0x9d51ff,0xff7ab0]
  ]){
    timber.block(0x654449,x,y+h/2,z,2.41,h,2.41);
    for(let i=0;i<4;i++){
      const top=y+h-i*(i?1.15:0);
      frame.block(i>1?0x76534b:0x36232a,x,top,z,3.16-i*.13,i?.58:1.26,3.16-i*.13);
    }
    light.drum(lo,x,y+h+.69,z,1.15,.27,8);
    trim.block(0xbf7742,x,y+h-1.76,z,2.77,.33,2.77);
    vents.push([x,y+h+.58,z,v,w,lo,hi]);
  }
  const smokeBank=smoke(root,ctx,vents,-1.44,-.68);
  // From the balcony behind the house, the rising smoke passes right
  // through the view of the Stormforge door. Feather it at that focus.
  // addThing clones the shader while installing the model. Use the live uniform.
  ctx.anim.push(()=>{
    const t=ctx.workshop.target,gate=ctx.workshop.gate;
    const r=Math.hypot(t.x-gate[0],t.z-gate[1]);
    const near=1-T.MathUtils.smoothstep(ctx.camera.position.distanceTo(t)/Math.max(1,1.15/ctx.camera.aspect),365,650);
    smokeBank.material.uniforms.uDensity.value=1-.986*near*(1-T.MathUtils.smoothstep(r,34,Math.max(36,ctx.workshop.distance*.88)));
  });
}


export function draftfire(g,ctx,sl){
  const floor=16;
  const root=group(g,'Draftfire House • downhill facade',0,0,0,sl.ry-PI/2);
  iceShelf(root,ctx,sl,floor);
  const house=group(root,'Lantern windows and copper stacks',0,floor,0);
  const fine=detail(house,ctx,'Roof cresting and porch rails',509,10);
  const b={
    frame:new Relief(house,'Oak beams and charcoal','',{roughness:.56}),
    timber:new Relief(house,'Old cedar and flues','rock'),
    slate:new Relief(house,'Smoke-stained slate','rock',{roughness:.52,metalness:.19}),
    trim:new Relief(fine,'Copper flashing and window leads','',{roughness:.43,metalness:.48},false),
    light:glass(house,'Firelit panes',.69,0xff6d18)
  };
  const {frame,timber,slate,trim,light}=b;
  timber.block(0x573238,-2,7.6,-.1,36,15.5,18.2);
  roof(b,-2,-.1,15.15,18.2,36,11.9,PI/2);
  for(let sd of [-1,1]){
    for(let i=0;i<3;i++){
      const z=-6.3+i*6;
      for(let y of [1.47,8.58])windowBay(b,-2+sd*18,y,z,2.38,4.72,sd*PI*.5);
    }
    for(let k=0;k<7;k++)windowBay(b,-17+5*k,3.42,-9.2,2.17,6.15,PI);
  }
  for(const [x,z,w,d,h,r] of [[-12,4,11,19,16.8,9.33],[3.9,6,12.5,17.8,20,13.1]]){
    const front=z+d/2;
    timber.block(0x623945,x,h*.5,z,w,h,d);roof(b,x,z,h,w,d,r);
    for(const sd of [-1,1]){
      const side=x+sd*(w*.5-.32);
      frame.block(0x311c25,side,h*.5,front,.86,h,.81);
      trim.block(0x92542c,side,h*.5,front+.46,.16,h,.17);
      windowBay(b,x+sd*w*.227,h*.54,front,w*.225,h*.34);
      if(x<0)windowBay(b,x+sd*w*.227,1.69,front,w*.219,5.36);
    }
    windowBay(b,x,h+.29,front,2.93,r*.53);
    frame.block(0x3a1e27,x,h*.465,front+.51,w+.56,.73,1.42);
    frame.block(0x8c5034,x,h-.55,front+.28,w+.7,.69,1.28);
    trim.ring(0xc98747,x,h+r*.31,front+.45,2.25,.19,'z',14);
  }
  for(const x of [-4.7,-1.81,12.3])for(let y of [1.46,8.56])windowBay(b,x,y,9,1.89,4.87);
  for(const [x,z,base,rad,H] of [[-18,-4,0,5.1,20.4],[17,5,0,5.63,18.7]]){
    timber.drum(0x5c3540,x,H/2,z,rad,H,10);
    for(let j=0;j<10;j++){
      let a=j*TAU/10+PI/10;if(z<0?cos(a)>.15&&sin(a)>-.3:sin(a)<-.34)continue;
      for(let y of [2.3,11.1])windowBay(b,...polar(a,rad*.958,y,x,z),1.75,4.95,a);
    }
    for(let [y,w] of [[1,.87],[9,1.11],[H-1,.8]])frame.drum(0x2d1a28,x,y,z,rad+.65,w,10);
    lathe(slate,0x29203d,x,H,z,[[0,-1],[rad+2,0],[rad+1,.86],[rad*.72,5.3],[rad*.34,11.2],[.27,17.1],[0,17.8]],10);
    for(let j=0;j<10;j++) {
      const a=j*TAU/10;
      trim.rod(0xad7145,polar(a,rad+1.8,H+.4,x,z),polar(a,rad*.75,H+5.28,x,z),.112,4);
      trim.rod(0x92533c,polar(a,rad*.75,H+5.28,x,z),[x,H+17.5,z],.118,4);
    }
    frame.drum(0xb6773a,x,H+17.1,z,.32,5.1,6);trim.gem(0xebc576,x,H+18.6,z,.7,1.3,.7);
  }
  // A deep porch with a standing-open door and an illuminated transom.
  arch(frame,0x22151a,3.9,.1,15.2,5.4,8.28,.87);
  arch(light,0xffb43c,3.9,.35,15.66,3.85,6.97,.19);
  frame.block(0x462329,1.55,3.31,17.4,.63,6.1,4.1,0,-.22);
  frame.block(0x9e6039,3.9,6.65,15.83,4.41,.4,.21);
  frame.block(0x3a2024,3.9,8.45,17.3,13.45,.7,6.55,.077);
  for(let sd of [-1,1]){
    // Timber lintels, storm shutters and a broken run of gallery rails.
    for(const [x,z,w] of [[-12,13.5,11],[3.9,14.93,12.51]]){
      const xx=x+sd*(w/2-.64);
      frame.block(0x5f331e,xx,6.06,z+.52,.83,10.8,.74);
      for(let k=0;k<4;k++)trim.block(0xb47842,xx,2.03+3.18*k,z+.76,1.25,.19,.86);
      trim.rod(0xbc8252,[x,7.68,z+1.14],[xx,7.68,z+1.14],.105,5);
    }
    frame.drum(0x562a25,3.9+4.87*sd,4.37,19.66,.5,8.7,8);
    light.gem(0xfeb043,3.9+4.87*sd,5.8,20.18,.52,1.32,.52);
  }
  for(let i=0;i<3;i++)frame.block(0x79534b,3.9,.4-i*.29,16+i*1.38,8.7+i*.55,.55,1.65);
  stacks(b,ctx,house);mount(...Object.values(b));
  sl.lamp(-18,3.9,floor+5.1,{c:[2.8,1.48,.28],size:9,drift:.08,speed:.48});
  sl.lamp(-16,12,floor-23,{c:[2.6,.44,.084],size:14,drift:.21,speed:.68});
}
