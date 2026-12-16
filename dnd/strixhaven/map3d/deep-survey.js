import * as T from 'three';
import {Carving,group,lamps,halos,seed,pi,TAU,sin,cos} from './deep-relief.js';

// Four workshops take their colours from the passage walls. A common moulding,
// fanlight, and copper line at the foot keep the plan legible as a single place.
const verdigris=0x316c69,shadow=0x182c37,slate=0x31464b,black=0x18222b,brass=0xb9904f,leaf=0xd1b365,
      silver=0xc5d6c8,stone=0x829485,limestone=0xacb5a0,spring=0x6ce3be,ice=0x80d4df,sky=0x4e9dc0,
      jade=0x306758,fern=0x547a45,green=0x386538,ink=0x293553,iris=0x756693,light=0xefd38a;
const sides=[-1,1],base=[stone,verdigris,ink,slate],colour=[ice,spring,0xb09ee8,light];

function facing(style){
  const g=document.createElement('canvas');g.width=320;g.height=256;
  const c=g.getContext('2d'),r=seed(8273+style),gold=style===3?'#c49758':'#ae9861';
  const palette=[['#5d796b','#c6c5ac','#9aae9b'],['#16494a','#377f7c','#609f84'],['#302f55','#4f4678','#435479'],['#112e38','#27434a','#393738']][style];
  const grad=c.createLinearGradient(0,0,0,256);grad.addColorStop(0,palette[1]);grad.addColorStop(1,palette[0]);
  c.fillStyle=grad;c.fillRect(0,0,320,256);
  const line=(a,b,x,y,w,t)=>{
    c.strokeStyle=t;c.lineWidth=w;c.beginPath();c.moveTo(a,b);c.lineTo(x,y);c.stroke();
  };
  const box=(x,y,w,h,t,z)=>{c.strokeStyle=t;c.lineWidth=z;c.strokeRect(x,y,w,h)};
  const wheel=(x,y,r,t,z)=>{c.strokeStyle=t;c.lineWidth=z;c.beginPath();c.arc(x,y,r,0,TAU);c.stroke();};
  if(style===0){
    for(let i=0;i<8;i++){
      for(let j=-1;j<5;j++){
        const x=j*80+i%2*40,y=i*32;
        c.globalAlpha=.08+.36*r();c.fillStyle=palette[Math.floor(r()*3)];c.fillRect(x,y,80,32);c.globalAlpha=1;
        box(x,y,80,32,'#44534b',1.6);box(x+2,y+2,76,28,'#adb4a0',1);
      }
    }
  } else if(style===2){
    for(let i=0;i<10;i++)for(let j=-1;j<9;j++){
      const x=j*39+19.5*(i%2),y=i*34;
      c.fillStyle=palette[Math.floor(r()*3)];c.strokeStyle='#7d7a94';c.beginPath();
      for(let k=0;k<6;k++)c.lineTo(x+22*cos(k*pi/3+pi/6),y+22*sin(k*pi/3+pi/6));
      c.closePath();c.fill();c.stroke();
    }
  } else if(style===3){
    for(let j=0;j<8;j++){
      let x=r()*320;
      for(let y=0;y<256;y+=4){
        const next=x+8*sin(y*.037+j)+r()*15-7;
        line(x,y,next,y+4,1.3,'#64817966');x=next;
      }
    }
  }
  for(let n=0;n<10500;n++){
    c.fillStyle=r()<.5?'rgba(0,0,0,.084)':'rgba(255,249,212,.057)';
    c.fillRect(r()*320,r()*256,.5+r()*2,.4+r()*3);
  }
  for(const x of [89,231]){
    const col=style===1?'#2d5957':'rgba(12,23,31,.15)';
    c.beginPath();c.arc(x,102,59,pi,TAU);c.lineTo(x+59,219);c.lineTo(x-59,219);c.closePath();
    c.fillStyle=col;c.fill();c.strokeStyle=palette[0];c.lineWidth=6;c.stroke();
    c.strokeStyle=gold;c.lineWidth=1.7;c.stroke();
    line(x,43,x,216,1.66,gold);line(x-58,104,x+58,104,1.66,gold);
    wheel(x,103,45,gold,1.87);
    for(const k of sides){
      line(x,55,x+k*45,104,2,gold);line(x,153,x+k*45,104,2,gold);
      line(x,158,x+k*33,193,1.7,gold);line(x+k*33,193,x+k*33,217,1.7,gold);
      if(style===1)wheel(x+k*21,103,22,'#84cabe',2.4);
    }
    wheel(x,103,10,gold,4.14);
  }
  for(const v of [6,16,23,223,229,246])line(0,v,320,v,v===229?5:2,gold);
  for(const x of [12,160,308])line(x,10,x,225,2.44,gold);
  for(let i=0;i<14;i++){const x=8+i*23;line(x,237,x+8,237,3,'#c2b598');}
  const tex=new T.CanvasTexture(g);tex.anisotropy=4;tex.colorSpace=T.SRGBColorSpace;
  const m=new T.MeshStandardMaterial({name:'Gallery '+style,map:tex,roughness:style===1?.25:.69,metalness:.08,
    emissiveMap:tex,emissive:style===1?0x709790:0x4c514d,bumpMap:tex,bumpScale:.15});
  if(style===1){m.transparent=true;m.opacity=.83;m.depthWrite=true;}
  return m;
}

export function survey(g,K,ctx){
  const walls=[0,1,2,3].map(facing);
  const root=group(g,'The living labyrinth'),m=new Carving(root,'Gilded limestone'),
    f=new Carving(root,'Crystal hedges'),glow=lamps(root,'Under glass',1.32),spots=[],rng=seed(783392);
  const mark=(p,r,col,k=.65)=>spots.push([...p,r,col,k]);
  const trace=[0x50b5c6,0x61b69d,0x9781bf,0xddae6d].map((col,i)=>new T.MeshStandardMaterial({
    color:col,emissive:col,emissiveIntensity:.28,roughness:.32,metalness:.24
  }));
  const cluster=(tool,x,y,z,s)=>{
    for(let i=0;i<3;i++){
      const q=rng(),t=i*2.4;
      tool.gem(q<.26?green:q<.67?jade:fern,x+s*.66*sin(t),y+s*q*.65,z+s*.45*cos(t),s*1.26,s*(.86+q*.53),s*.89);
    }
  };
  function edge(x,z,along,q){
    const a=along?pi*.5:0,u=m.at(x,0,z,a);
    u.block(base[q],0,2.09,0,19.89,2.24,3.02);
    u.block(q===1?verdigris:brass,0,3.03,0,19.94,.42,3.07);
    u.block(q===0?limestone:base[q],0,16.61,0,19.88,1.14,3.24);
    u.block(brass,0,17.24,0,19.74,.43,3.21);
    if(rng()<.32){
      const hedge=f.at(x,0,z,a);
      for(let i=0;i<5;i++)cluster(hedge,-6.1+i*3.19,18,0,1.14+rng()*.67);
      for(const j of [-1,0,1]){
        hedge.gem(q===2?iris:verdigris,j*4.7,19.58,0,.84,rng()*2+1.24,.81);
        const side=rng()>.5?1:-1;
        for(let h=0;h<3;h++)hedge.gem(h%2?green:jade,j*4.7+rng()*.91,18.18-h*1.25,side*1.39,1.11,1.51,.69);
      }
    }
  }
  function pier(x,z,q,i,j){
    m.block(base[q],x,2.35,z,4.23,2.71,4.26);
    m.block(brass,x,18.9,z,4.16,.81,4.12);
    m.block(q===0?limestone:base[q],x,19.8,z,3.95,.97,3.99);
    if((i+2*j)%4===0){
      m.block(leaf,x,20.37,z,2.87,.43,2.87);
      glow.gem(colour[q],x,21.75,z,1.09,1.77,1.09);
    }else if(rng()<.32)cluster(f,x,20.84,z,1.36);
  }


  // A guide line used to read as a solid object over the whole maze. Only
  // pulses travel between the matching plates, leaving the view open below.
  const trails=[];
  function pair(path,col){
    const curve=new T.CatmullRomCurve3(path),dabs=8;
    const points=new T.BufferGeometry(),position=new T.BufferAttribute(new Float32Array(dabs*3),3);
    points.setAttribute('position',position);
    const body=new T.Points(points,new T.PointsMaterial({color:col,opacity:.68,transparent:true,depthWrite:false,size:1.86}));
    body.name='Matched plates';body.raycast=()=>{};body.frustumCulled=false;root.add(body);
    const v=new T.Vector3();
    trails.push(t=>{
      for(let j=0;j<dabs;j++){
        curve.getPoint((t*.056+1-j*.006)%1,v);
        position.setXYZ(j,v.x,v.y,v.z);
      }
      position.needsUpdate=true;
    });
  }
  function cube(size,q){
    const mesh=new T.Mesh(new T.BoxGeometry(size,size,size),walls[(q+1)%4]);
    const lines=new T.LineSegments(new T.EdgesGeometry(mesh.geometry),new T.LineBasicMaterial({color:colour[(q+1)%4]}));
    mesh.add(lines);lines.raycast=mesh.raycast=()=>{};return mesh;
  }
  function hinge(node,x,z,along,q){
    node.name='Rising wall';
    const v=new Carving(node,'Sliding partition'),s=v.at(0,0,0,along?pi*.5:0);
    for(const e of sides){
      s.block(base[q],e*8,8.9,0,1.52,15.94,3.08);
      s.block(brass,e*8,15.83,0,1.85,.91,3.22);
      s.block(brass,e*8,2.44,0,1.85,.91,3.22);
      s.block(slate,0,12,e*1.36,4.74,4.74,.41,pi/4);
      s.block(leaf,0,12,e*1.68,3.49,3.49,.29,pi/4);
      s.block(verdigris,0,12,e*1.94,2.72,2.72,.31,pi/4);
    }
    s.block(brass,0,16.85,0,18.98,.55,3.08);v.mount();
    const a=m.at(x,0,z,along?pi*.5:0);
    for(const e of sides)a.block(brass,0,1.12,e*1.63,18.4,.22,.53);
  }
  function drive(x,z){
    const a=m.at(x,0,z);
    for(let j=0;j<36;j++){
      const t=j*pi/18;
      m.block(j%2?brass:leaf,x+16.72*sin(t),2.08,z+16.72*cos(t),1.48,.84,2,0,t);
    }
    for(const e of sides)for(const f of sides){
      const u=e*15,v=f*15;
      a.post(slate,u,6,v,2.26,10.5);
      for(const h of [2,9.76,11.74])a.post(brass,u,h,v,2.63,.96);
      a.cap(verdigris,u,13.44,v,2.49,3.46,8,.53);
      glow.gem(ice,x+u,16.25,z+v,1.03,2.4,1.03);
      mark([x+u,16,z+v],10,ice);
    }
  }
  function gear(part,x,y,z,r,teeth){
    part.hoop(brass,x,y,z,r,r*.072,0,pi/2,teeth*2);
    part.hoop(verdigris,x,y,z,r*.8,r*.061,0,pi/2,teeth*2);
    part.drum(slate,x,y,z,r*.25,r*.25,10);
    part.drum(leaf,x,y+r*.09,z,r*.16,r*.17,10);
    for(let i=0;i<teeth;i++){
      const t=i*TAU/teeth,b=part.at(x,y,z,t);
      b.block(i%3===0?leaf:brass,0,0,r*1.085,r*2.82/teeth,r*.138,r*.225);
      if(i%3===0)b.block(brass,0,0,r*.52,r*.11,r*.12,r*.89);
    }
  }
  function platform(st,t,u,y,v,r,accent){
    const w=t.p(u,y,v);
    t.cap(slate,u,y-4.83,v,r*.97,-8.54,8,.45);
    t.post(verdigris,u,y-2.46,v,r*1.03,1.27);
    t.post(brass,u,y-1.64,v,r*1.06,.48);
    t.post(stone,u,y-.86,v,r*1.03,1.12);
    t.post(limestone,u,y-.24,v,r,.48);
    t.post(slate,u,y+.04,v,r*.78,.11);
    st.hoop(brass,w[0],y+.16,w[2],r*.69,.32,0,pi/2,24);
    st.hoop(silver,w[0],y+.16,w[2],r*.55,.17,0,pi/2,8);
    t.cap(verdigris,u,y-11.41,v,r*.41,-5.67,8,.3);
    t.post(brass,u,y-9.2,v,r*.53,.89);
    glow.gem(accent,w[0],y-14.57,w[2],1.23,2.83,1.23);
    mark([w[0],y-14.57,w[2]],12,accent,.64);
    for(let j=0;j<4;j++){
      const a=j*pi/2+pi/4,x=u+sin(a)*r*.86,z=v+cos(a)*r*.86;
      t.post(verdigris,x,y+1.4,z,1.31,3);
      t.post(brass,x,y+3.1,z,1.47,.6);
      if(j%2)t.cap(slate,x,y+5.71,z,1.38,5.13,4,.16);
      else cluster(t,x,y+4.24,z,1.33);
    }
  }
  function stair(t,A,B){
    const [x,y,z,r]=A,[X,Y,Z,R]=B,dx=X-x,dz=Z-z,L=Math.hypot(dx,dz),cx=dx/L,cz=dz/L;
    const start=r*.83,end=L-R*.83,span=end-start,n=Math.max(1,Math.ceil(Math.abs(Y-y)/1.05));
    const pt=(f,side=0,h=0)=>[x+(start+f*span)*cx-cz*side,y+(Y-y)*f+h,z+(start+f*span)*cz+cx*side];
    for(let j=0;j<n;j++){
      const [u,,v]=pt((j+.5)/n),height=y+(Y-y)*(j+(Y>y?1:0))/n;
      const len=span/n;
      t.block(j%4===1?stone:limestone,u,height-.78,v,Math.abs(cx)*len+Math.abs(cz)*7.41+.08,1.56,Math.abs(cz)*len+Math.abs(cx)*7.41+.08);
      if(!(j%2)){
        t.block(brass,u,height+.047,v,Math.abs(cx)*.26+Math.abs(cz)*7.41,.089,Math.abs(cz)*.26+Math.abs(cx)*7.41);
      }
    }
    for(const s of sides){
      t.beam(slate,pt(0,s*3.35,-1.22),pt(1,s*3.35,-1.22),1.32);
      t.rod(brass,pt(0,s*3.35,3.36),pt(1,s*3.35,3.36),.31);
      t.rod(verdigris,pt(0,s*3.35,2.22),pt(1,s*3.35,2.22),.21);
      const bays=Math.ceil(span/5);
      for(let j=0;j<=bays;j++)t.beam(brass,pt(j/bays,s*3.35,-.34),pt(j/bays,s*3.35,3.48),.35);
    }
  }
  function circuit(x,z,flip){
    const rot=flip?pi:0,t=m.at(x,0,z,rot);
    // Continue the old staircase with the same inlaid lips as the upper loop.
    for(const [u,y,v,r] of [[11,18,12,5.4],[-24,38,12,5.4],[-24,55,-18,5.4],[11,69,-18,9.3],[11,69,15,6],[-11,69,15,11]]){
      const [ax,,az]=t.p(u,y,v);
      t.cap(verdigris,u,y-3.76,v,r*.87,-3.16,8,.53);
      t.post(brass,u,y-2.19,v,r*.96,.51);
      t.post(brass,u,y-5.1,v,r*.55,.91,8);
      t.cap(slate,u,y-6.23,v,r*.46,-1.47,8,.4);
      if(r>8){
        m.hoop(brass,ax,y+.27,az,r*.85,.19,0,pi/2,24);
        for(let j=0;j<4;j++){
          const a=j*pi/2+pi/4,x=u+sin(a)*r*.83,z=v+cos(a)*r*.83;
          t.post(verdigris,x,y+1.4,z,1.03,3);
          t.post(brass,x,y+3.1,z,1.2,.6);
          glow.gem(ice,...t.p(x,y+4.38,z),.79,1.23,.79);
        }
      }
    }
    // These share a landing with surveyStairs. B, C and F have equal height.
    // The span at C rotates between B and F without sweeping through a flight.
    const A=[-11,69,15,11], B=[-55,47,15,9], C=[-55,47,-29,10], D=[-55,77,-77,12],
          E=[-100,54,-77,9], F=[-100,47,-29,9];
    for(const a of [B,C,D,E,F])platform(m,t,...a,a===D?light:ice);
    for(const [a,b] of [[A,B],[C,D],[D,E],[E,F]])stair(t,a,b);
    const [cx,,cz]=t.p(...C),pivot=group(root,'Swinging bridge',cx,C[1],cz);
    const draw=new Carving(pivot,'Bridge of equal arcs'),side=draw.at(0,0,0);
    stair(side,[0,0,0,9],[0,0,44.65,9]);
    gear(draw,0,-2.63,0,11,18);
    draw.mount();
    trails.push(t=>{
      const f=(t/10)%2,v=Math.min(1,Math.max(0,(Math.min(f,2-f)-.24)/.52));
      pivot.rotation.y=rot-pi*.5*v*v*(3-2*v);
    });
    const [ax,ay,az]=t.p(...D);
    for(const e of sides){
      t.post(slate,D[0]+e*5,ay+5.75,D[2]-3.21,1,11.7);
      t.post(brass,D[0]+e*5,ay+11.43,D[2]-3.21,1.37,.75);
    }
    t.arch(verdigris,D[0],ay+12,D[2]-3.21,5,1.75,2.4,11,brass);
    t.wheel(brass,D[0],ay+12,D[2]-3.21,4.36,.31,18);
    glow.gem(spring,ax,ay+11,az,1.47,3.92,1.47);
    mark([ax,ay+11,az],18,spring,.82);
    K.mark('equal-arcs',cx,48,cz);
  }

  function heart(x,z,inv){
    // A working escapement above the heart, with an open hub. Preserve the
    // inverted maze and the view through it to the small solids below.
    const frame=new Carving(inv,'Inverted orrery'),f1=lamps(inv,'Engraved hubs');
    for(const r of [29.5,34.1,38.44])
      frame.hoop(r>36?brass:verdigris,0,0,0,r,.69,0,pi/2,56);
    for(let i=0;i<48;i++){
      const t=i*TAU/48,side=frame.at(0,0,0,t);
      side.block(i%2?slate:verdigris,0,0,31.7,4.27,.91,4.81);
      side.block(i%6?brass:leaf,0,.54,33.4,1.31,.71,3.07);
      if(!(i%3)){
        side.block(brass,0,0,36.23,2.63,.88,5.12);
        side.block(slate,0,0,38.44,3.47,2.68,3.37,pi/4);
        f1.gem(i%6?ice:spring,...side.p(0,0,38.44),1.62,3.32,1.62);
      }
      if(!(i%6)){
        side.cap(verdigris,0,-4.27,31.47,2.67,-9.27,6,.4);
        f1.gem(light,...side.p(0,-9.4,31.47),.87,2.1,.87);
      }
    }
    frame.mount();f1.mount();
    m.hoop(brass,x,2.24,z,42.51,.57,0,pi/2,72);
    m.hoop(verdigris,x,2,z,39.04,.78,0,pi/2,72);
    for(let j=0;j<8;j++){
      const a=j*pi/4,px=x+47*sin(a),pz=z+47*cos(a),b=m.at(px,0,pz,a);
      b.post(slate,0,3,0,3.82,4);
      b.post(brass,0,5.4,0,3.5,.8);
      b.post(verdigris,0,21.46,0,2.44,4);
      for(const y of [6.3,19,23.7,25.4])b.post(brass,0,y,0,y<21?2.58:3.51,1.02);
      for(const e of sides){
        b.post(slate,e*1.71,13,0,.69,14,6);
        b.beam(verdigris,[e*1.31,18,0],[e*8.1,25,-2.52],1.38);
        b.beam(brass,[e*1.51,23,0],[e*8.1,25,-2.52],.69);
      }
      b.cap(slate,0,27.1,0,2.79,3.26,8,.47);
      glow.gem(spring,px,30.73,pz,1.73,3.03,1.73);
      mark([px,30.7,pz],14,ice,.67);
      const la=a+pi/8,ring=m.at(x,0,z,la);
      ring.arch(verdigris,0,13.55,43.43,18.01,2.92,2.68,17,brass);
      ring.wheel(brass,0,13.55,42.03,16.83,.47,22,pi);
      ring.block(leaf,0,31.45,43.43,4.85,4.89,3.44,pi/4);
      glow.gem(ice,...ring.p(0,31.45,45.34),1.18,1.83,1.18);
      ring.block(brass,0,2,40.96,2.45,.6,5.68);
    }
    const pedestal=m.at(x,0,z);
    for(const y of [2.38,5.16,7.42])pedestal.post(brass,0,y,0,9-y*.38,1.21,12);
    mark([x,32,z],26,ice,.78);
  }
  function finish(){
    m.mount();f.mount();glow.mount();
    halos(root,'Gemstone light',spots,ctx.scale);
    ctx.animate.push(t=>{if(ctx.active())for(const update of trails)update(t)});
  }
  return {walls,trace,edge,pier,drive,hinge,pair,heart,circuit,cube,finish};
}
