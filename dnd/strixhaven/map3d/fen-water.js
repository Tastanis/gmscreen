import {T,Garden,seed,fen as f,sin,cos,pi,TAU,shade,lerp,between,closeWork,finish,placeMesh,halos} from './marsh-craft.js';

// Each surface carries its own radial coordinate. Preserve the outline of each
// hollow, including the notches in the quicksilver pools. All water in a
// garden, including the pours, shares a clock and a single draw.
export function waterline(g,time){
 const xyz=[],uv=[],type=[],index=[];
 function sheet(n,m,kind,fn){
  for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
   const u=i/n,v=j/m,[x,y,z,a,b]=fn(u,v),p=xyz.length/3;
   xyz.push(x,y,z);uv.push(a,b);type.push(kind);
   if(i&&j)index.push(p-n-2,p-1,p-n-1,p-n-1,p-1,p);
  }
 }
 function pond(x,y,z,r,kind=0,rad=()=>1,aspect=1){
  sheet(42,1,kind,(u,v)=>{
   const a=TAU*u,d=r*rad(a)*v;
   return [x+d*sin(a),y,z+d*cos(a)*aspect,sin(a)*v,cos(a)*v];
  });
 }
 function pour(from,to,width,h=0){
  const dx=to[0]-from[0],dz=to[2]-from[2],len=Math.max(.1,Math.hypot(dx,dz));
  sheet(6,12,2,(u,v)=>{
    const t=1-(1-v)**1.8,k=(u-.5)*width*(.96+.1*cos(v*TAU));
    return [from[0]+dx*t+dz/len*k,lerp(from[1],to[1],v**2.42)+h*sin(v*pi)+.09*cos(u*18),from[2]+dz*t-dx/len*k,u,v];
  });
 }
 function mount(name){
   const geo=new T.BufferGeometry();
   for(const [key,buf,n] of [['position',xyz,3],['uv',uv,2],['kind',type,1]])geo.setAttribute(key,new T.Float32BufferAttribute(buf,n));
   geo.setIndex(index);
   const water=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{time},
    vertexShader:`attribute float kind;varying vec2 q; varying vec3 p;varying float k;
      void main(){k=kind;q=uv;p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float time;varying vec2 q;varying vec3 p;varying float k;
     void main(){
      float t=time*1.22;
      float r=length(q),a=sin(p.z*1.21+sin(p.x*.51+t)+t),b=sin(p.x*.83-t+sin(1.28*p.z-t*.33));
      float h=.5+.25*a+.25*b;
      float band=sin(32.*r-2.6*t+.62*a+.58*b+sin(t+p.z*.45));
      float ripple=pow(max(0.,band),6.)*.33+pow(h,6.)*.53;
      float edge=smoothstep(.78,1.,r);
      vec3 col;
      if(k>1.5&&k<2.5){
        float veins=sin(41.*q.x+sin(q.y*11.-t*3.7)+h*.8);
        float w=.5+.5*sin(q.x*21.+sin(q.y*31.-5.*t));
        float foam=smoothstep(.73,1.,q.y)+.36*(1.-smoothstep(0.,.24,q.y))+.34*pow(abs(2.*q.x-1.),8.);
        col=mix(vec3(.023,.172,.19),vec3(.56,.91,.79),clamp(.24*w+.21*h+.15*veins+foam,0.,1.));
      }else if(k>2.5){
        float ring=pow(.5+.5*sin(25.*r-t*2.8+.36*a),7.);
        col=vec3(.006,.032,.035)+vec3(.1,.43,.33)*((1.-r)*(.19+ring*.69)+.1*h);
      }else if(k>.5){
        float cloud=sin(p.x*.31+p.z*.59+1.5*h+t*.42);
        float glint=smoothstep(.58,.95,cloud);
        col=mix(vec3(.014,.031,.042),vec3(.108,.203,.246),.5+cloud*.46)
            +vec3(.47,.59,.57)*(.29*glint+.51*ripple);
        col*=1.-.56*edge;
      }else{
        col=mix(vec3(.012,.067,.066),vec3(.04,.235,.217),h)
           +vec3(.18,.54,.41)*(.46*ripple+.21*edge);
        col*=1.-.41*edge;
      }
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
     }`});
   return placeMesh(g,geo,water,name);
 }
 return {sheet,pond,pour,mount};
}

// Cupped petals have a raised vein and curled shoulders. Outer petals rest
// almost flat at the waterline. The inner whorl closes around the anthers.
export function lotus(plant,light,x,y,z,r,tone=0xe2bdcf,bud=false){
 const whorls=bud?[[7,.87,.59,.24]]:[[11,1,.21,.255],[8,.79,.55,.237],[6,.55,.91,.205]];
 for(const [n,l,angle,w] of whorls)for(let j=0;j<n;j++){
  const a=TAU*j/n+angle*2.7,ax=sin(a),az=cos(a),lift=angle+sin(a*3)*.074;
  const hue=shade(tone,0xf8efed,(.42+.39*cos(a*2)));
  plant.patch(bud?2:4,bud?3:6,(u,v)=>{
    const k=u*2-1,off=k*w*(.021+sin(pi*v)**.68)*(1.2-.37*v);
    const d=.068+v*l*cos(lift)+.035*sin(v*pi);
    const up=l*v*sin(lift)+w*(.37*k*k*sin(pi*v)-.37*sin(v*pi)+.48*v**4);
    const c=shade(0x9f5972,hue,Math.min(1,.2+v*.84+Math.abs(k)*.31));
    return [x+r*(d*ax+off*az),y+r*(up+.042),z+r*(d*az-off*ax),Math.abs(k)<.1?shade(c,0xfff9ce,.34):c];
  },true);
 }
 const top=y+r*.31;
 light.drum(0xf9bc51,x,top,z,.17*r,.26*r,8);
 if(bud)return;
 for(let j=0;j<13;j++){
   const a=j*TAU/13,tx=x+.23*r*sin(a),tz=z+.23*r*cos(a),h=top+r*(.132+.071*sin(j*8.1));
   plant.rod(0xf1b058,[x,y+.08*r,z],[tx,h,tz],.015*r,4);
   light.gem(0xffdf8b,tx,h,tz,r*.036,r*.063,r*.036);
 }
}
function lily(m,x,y,z,s,a){
 m.patch(11,1,(u,v)=>{
  const angle=u*5.85+a;
  return [x+s*sin(angle)*v,y+(.025+.035*cos(angle*4))*s*v,z+s*cos(angle)*v,v?0x72864d:0x2d5940];
 },true);
}
const angleGap=(a,b)=>Math.abs(Math.atan2(sin(a-b),cos(a-b)));
export function terraces(g,ctx,shelves,outflow=null){
 const near=closeWork(g,ctx,480),bank=new Garden(g,'Lichen on cut basalt','stone',true),
    foliage=new Garden(g,'Medicinal blooms','flora'),filigree=new Garden(near,'Overgrown cisterns','flora'),
    pollen=new Garden(g,'Lampwarm stamens','light'),water=waterline(g,ctx.time),lights=[],rnd=seed(3971);
 const pools=shelves.map(([x,z,h,r],i)=>{
  let limit=r*.92;
  for(const j of [i-1,i+1]){
    if(!shelves[j])continue;
    const [u,v,,r2]=shelves[j];
    limit=Math.min(limit,Math.hypot(x-u,z-v)*r/(r+r2)-.76);
  }
  return {x,z,y:h+2.45,r:limit};
 });
 const colors=[0xc4abeb,0xffc5a1,0xdcb0ce,0xaacade,0xe6928c];
 pools.forEach(({x,z,y,r},i)=>{
  const next=pools[i+1]||outflow,a0=next?Math.atan2(next.x-x,next.z-z):0;
  const n=24,t=TAU/n,sc=r/12;
  // A recessed, continuous skin, well clear of the cap of the retaining wall.
  bank.drum(0x354c45,x,y-5.04,z,r+.44,8.8,n,0,a0);
  water.pond(x,y,z,r-.28);
  for(let k=0;k<n;k++){
    const a=a0+k*t,l=sin(a),b=cos(a);
    const p=bank.at(x+r*l,y,z+r*b,a),lip=k===0&&next;
    const w=2*r*Math.tan(t/2);
    p.block(f.grout,0,-.49,0,w*1.03,.79,1.87);
    if(!lip){
     const col=[0x74695f,0x8a8981,0x686f67,0x827c6d][(i*2+k*3)%4];
     p.block(col,0,.23,0,w*.994,1.36,2.08);
     if(k%4===2){
      p.block(f.bronze,0,.92,0,w*.92,.15,2.14);
      p.block(f.gold,0,1.03,0,.64,.12,.64,pi/4,0);
     }
    }
    const tendril=filigree.at(x+r*l,y,z+r*b,a);
    if(k%2){
      p.block(0x484e46,0,-3.64,.5,1.34,6.44,1.97);
      p.block(f.stone,0,-1.1,.61,1.75,1.26,2.18);
    }
    if(!lip&&rnd()<.63&&angleGap(a,a0)>.32){
      const drop=2+rnd()*6,off=rnd()-.5;
      filigree.cane(f.leaf,[tendril.p(off,.94,.29),tendril.p(off+.25,.91,1.13),tendril.p(off,.12,1.62),tendril.p(off-.09,-drop,1.94)],.25,.036,6,4);
      for(let j=0;j<6;j++){
        const h=j/6;
        filigree.blade(tendril.p(off,-drop*h,1.63+h*.35),a+(j%2?1.15:-1.15),.87-h*.36,-.74,.29,.24,f.leaf,j%2?f.lichen:f.moss,.18,3);
      }
      filigree.fern(tendril.p(0,.78,.84),1.78*rnd()+.9,rnd,4);
    }
    if(k%3===1){
      const d=r*(.63+.137*rnd());
      lily(foliage,x+l*d,y+.094,z+b*d,r*(.06+.071*rnd()),a);
    }
  }
  const hue=colors[i%5];
  lotus(foliage,pollen,x,y+.15,z,r*.572,hue);
  lights.push([x,y+.28*r,z,r*1.49,0xffc464,.77]);
  for(const dir of [-1,1]){
   const a=a0+dir*(1.08+.37*rnd()),d=r*.716,bx=x+sin(a)*d,bz=z+cos(a)*d;
   lotus(filigree,pollen,bx,y+.15,bz,r*(.09+rnd()*.06),hue,true);
  }
  if(!next)return;
  const dx=sin(a0),dz=cos(a0),d=Math.hypot(next.x-x,next.z-z);
  const port=bank.at(x,y,z,a0),w=Math.tan(t/2)*r*1.88;
  const end=d-next.r+2.4;
  port.block(0x5d665d,0,-.42,r+.38,w+1.1,.61,3.54);
  for(const q of [-1,1]){
    port.block(f.bronze,q*(w*.5+.19),.33,r+.42,.54,.99,3.52);
    port.block(f.gold,q*(w*.5+.19),.84,r+.42,.58,.12,3.54);
  }
  water.pour(port.p(0,.075,r-1.11),port.p(0,next.y-y-.19,end),w,.28);
  for(let j=0;j<9;j++)filigree.gem(0xc4e1cf,...port.p((rnd()-.5)*(w+1),next.y-y+.05+rnd()*.18,end+rnd()*.63),.31,.22,.38);
  lights.push([x+dx*end,next.y+.21,z+dz*end,sc*7,0x8fd9c8,.46]);
 });
 water.mount('Spring water from terrace to terrace');
 finish(near,bank,foliage,filigree,pollen);
 halos(g,'Nectar and foam',lights,ctx.scale,.72);
}

// Keep the original seven pool outlines. Their creatures share one articulated
// strip instead of submitting two independent meshes for every leech.
export function silverPools(g,ctx,pools){
 const near=closeWork(g,ctx,480),reeds=new Garden(near,'Shaded banks','flora'),
   mud=new Garden(g,'Pockets of black soil'),water=waterline(g,ctx.time),paths=[],rnd=seed(1232);
 pools.forEach(([x,z,r],i)=>{
   const radius=a=>1+.22*sin(a*2+i)+.14*sin(a*3+i*2.3)+.08*sin(a*5+i);
   water.pond(x,.245,z,r,1,a=>radius(a-pi/2));
   mud.patch(42,3,(u,v)=>{
     const angle=TAU*u,d=radius(angle)*r+v*2.4-.04;
     const h=.11+sin(pi*v)*(.43+.17*cos(7*angle)+.14*sin(11*angle+z));
     return [x+cos(angle)*d,h,z-sin(angle)*d,shade(0x291c1a,0x5b5f36,v)];
   });
   for(let j=0;j<16;j++){
     const a=j*TAU/16,d=r*radius(a)+.45+rnd()*.74;
     const px=x+cos(a)*d,pz=z-sin(a)*d;
     if(j%4===2){
       reeds.fern([px,.33,pz],3.42,rnd,6);
       reeds.blossom(px,2.4,pz,.95,j%3?0xae88d1:0xddbeb8);
     }else if(j%3){
       const h=.47+rnd()*.66;
       mud.gem(j%2?0x707365:0x524239,px,.45,pz,1.22*h,h,1.31*h,a);
       for(let q=0;q<3;q++)reeds.blade([px,.2,pz],a+.87*q,rnd()+.61,1.24+rnd()*2,.35,1.11,f.teal,f.lichen,.3);
     }
   }
   for(let j=0;j<(r>7?3:1);j++)paths.push({x,z,r:r*(.19+.157*j),phase:j*2.1+x,rate:(j%2?-1:1)*(.16+.05*j),size:Math.min(1,r*.102)});
 });
 water.mount('Quick silver');
 for(let j=0;j<12;j++){
  const t=j/11,x=-10+19*t,y=.6+1.4*t,z=6-11*t;
  for(const angle of [.3,1.16]){
   const q=1.75-.45*t;
   reeds.gem(j%3?f.moss:f.leaf,x+.5*q*sin(angle),y+q*cos(angle),z+.85*q*sin(angle),1.33,.38,1.01,.47);
  }
  if(j===5||j===8)reeds.fern([x,y+1.18,z],3.51,rnd,8);
 }
 const notice=new Garden(near,'Caution','wood'),plaque=notice.at(-19,8,28.61,0);
 for(const q of [-1,1])plaque.block(f.gold,0,q*1.28,0,6.93,.12,.12,.12);
 for(const q of [-1,1]){
   plaque.post(f.gold,2.92*q,.35*q,0,.14,.21,6);
   plaque.block(f.grout,2.08*q,.24*q,0,1.2,.19,.12,.12);
 }
 notice.cane(f.bone,[[-20,7.57,28.62],[-19.64,8.41,28.62],[-18.39,7.73,28.62],[-17.96,8.8,28.62]],.19,.29,9,5);
 finish(near,mud,reeds,notice);
 const body=new T.SphereGeometry(1,8,12);
 body.rotateZ(pi/2);const p=body.attributes.position;
 for(let j=0;j<p.count;j++){
   const u=p.getX(j);
   p.setXYZ(j,u*2.46,p.getY(j)*.41,p.getZ(j)*(.42+.21*u));
 }
 body.computeVertexNormals();
 const mat=new T.MeshStandardMaterial({name:'Mercury backs',color:0xd9fff0,emissive:0x335454,roughness:.25,metalness:.36});
 mat.onBeforeCompile=s=>{
   s.uniforms.t=ctx.time;
   s.vertexShader='uniform float t;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    float phase=t*3.8+instanceMatrix[3].x*.52+position.x*1.56;
    transformed.z+=sin(phase)*(.39-position.x*.089);
    transformed.x*=.96+.13*cos(phase-1.56*position.x);`);
 };
 const leeches=new T.InstancedMesh(body,mat,paths.length),agent=new T.Object3D();
 leeches.name='Silverleech shoal';leeches.userData.localFinish=true;leeches.userData.noShadow=true;
 leeches.raycast=()=>{};leeches.boundingSphere=new T.Sphere(new T.Vector3(),58);
 near.add(leeches);
 ctx.anim.push(t=>{
  if(!near.visible||!ctx.active())return;
  paths.forEach(({x,z,r,phase,rate,size},i)=>{
    const a=phase+t*rate;
    agent.position.set(x+r*cos(a),.46+.06*sin(phase+t*2),z+r*sin(a));agent.rotation.y=-a-Math.sign(rate)*pi/2;
    agent.scale.setScalar(size);agent.updateMatrix();leeches.setMatrixAt(i,agent.matrix);
  });
  leeches.instanceMatrix.needsUpdate=true;
 });
}

// Thin streams of mist trade places over the water, alternately drawing
// breath and releasing it. The plume silhouettes come from a soft column
// of particles rather than a row of opaque, camera-facing discs.
export function breath(g,ctx){
 const rnd=seed(398),lights=[],vines=new Garden(g,'Bog cypress knees','wood',true),near=closeWork(g,ctx,490),
   bank=new Garden(near,'Bog irises and rushes','flora'),water=waterline(g,ctx.time);
 const vents=[[-10,4,10],[14,6,7],[-3,-14,6.3],[-26,-11,4.7],[3,20,5.8]];
 const points=[],meta=[];
 vents.forEach(([x,z,r],i)=>{
   water.pond(x,.19,z,r,3,()=>1,.88);
   for(let j=0;j<12;j++){
    const a=TAU*j/12;
    lily(bank,x+sin(a)*(r+.54),.29,z+cos(a)*(.88*r+.43),.54+rnd(),a+.52);
   }
   lights.push([x,1.12,z,r*2.5,0x60ebca,.49]);
   for(let j=0;j<108;j++){
    points.push(x,.26,z);
    meta.push(i,rnd(),rnd()*TAU,(j<94?1:-1)*(.18+.77*rnd()));
   }
 });
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
 geo.setAttribute('breath',new T.Float32BufferAttribute(meta,4));
 geo.boundingSphere=new T.Sphere(new T.Vector3(0,18,0),69);
 const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  uniforms:{clock:ctx.time,k:ctx.scale},
  vertexShader:`attribute vec4 breath;uniform float clock,k;varying vec4 tint;
    void main(){
      float id=breath.x, a=breath.z, jitter=abs(breath.w), mote=1.-step(0.,breath.w);
      float t=clock*.62+id*2.13;
      float air=.5+.5*sin(t),h=fract(breath.y+clock*(.155+.013*id));
      float w=sin(3.14159*h);
      vec3 p=position;
      p.y+=h*(24.+5.*sin(id*1.6)+8.*air);
      float phase=a+2.*t+h*6.;
      p.xz+=(.8+3.*h+3.*h*h)*jitter*vec2(cos(phase),sin(phase));
      p.xz+=vec2(sin(t*.58+h*6.)*4.+6.*cos(id),cos(t+h*5.)*5.)*h;
      if(id<1.5){
        float s=3.14159*fract(breath.y+clock*.112);
        p.xz=mix(p.xz,mix(vec2(-10.,4.),vec2(14.,6.),.5-.5*cos(s)),.69*w);
        p.y+=w*(5.6+4.*sin(t));
      }
      vec4 mv=modelViewMatrix*vec4(p,1.);
      float sz=mix((3.15+7.1*jitter)*(1.+.34*h),1.15,mote);
      gl_PointSize=clamp(sz*k/max(1.,-mv.z),1.,173.);
      gl_Position=projectionMatrix*mv;
      tint=vec4(mix(vec3(.31,.94,.74),vec3(.56,.81,.92),.18+.7*h),w*mix(.012+.036*air,.69,mote));
    }`,
  fragmentShader:`varying vec4 tint;
    void main(){vec2 uv=gl_PointCoord*2.-1.;float b=max(0.,1.-dot(uv,uv));gl_FragColor=vec4(tint.rgb,tint.a*b*b*b);}`});
 const trace=new T.Points(geo,mat);trace.name='Borrowed Breath';trace.raycast=()=>{};trace.renderOrder=4;g.add(trace);
 for(const [x,z,h,ln] of [[-20,8,16,.4],[16,-14,22,-.3],[30,12,13,.5],[-6,-30,19,.2],[8,26,11,-.5]]){
   for(let k=0;k<5;k++){
    const a=k*TAU/5+x,bx=x+cos(a)*6,bz=z+sin(a)*6;
    vines.cane(k%2?f.bark:0x483839,[[x,4.41,z],[x+cos(a),1.76,z+sin(a)],[bx,1.38,bz],[bx+cos(a)*4,-2,bz+sin(a)*3]],1.07,.26,6,5);
    bank.fern([bx,1,bz],2.61,rnd,4);
    const ry=2.2+rnd()*1.8;
    vines.cone(f.dark,bx+1,.59,bz-1.6,.63,ry,6,.06);
    if(k===2||k===3)bank.blossom(bx,1.21,bz,1.82,0xeca4db);
   }
   for(const dir of [-1,1]){
    const p=[x+ln*h*.256,h*.48,z+ln*1.54],e=[x+dir*5.9,h*.86,z+2.4];
    vines.cane(0x36242a,[p,[x+dir*3.2,h*.51,z],e],.79,.16,5,5);
    for(let j=0;j<5;j++){
      const knot=between(e,[x+dir*3.2,h*.51,z],j*.111);
      bank.blade(knot,j,.68,-2.5-rnd()*3.7,.15,.11,f.leaf,f.teal,.14,3);
    }
   }
 }
 for(let i=0;i<47;i++){
   const a=rnd()*TAU,d=31+10*rnd(),x=sin(a)*d,z=cos(a)*d;
   for(let j=0;j<4;j++)bank.blade([x,.06,z],a+j*1.61,1+rnd()*2,1.2+rnd()*4.69,.26,1.88,0x173329,f.reed,.54,3);
   if(i%3===2)lotus(bank,bank,x,.11,z,1.2+rnd()*.83,0xcf93b9,true);
 }
 water.mount('Disturbances on the fen');
 finish(near,vines,bank);halos(g,'Green mist on the water',lights,ctx.scale);
}
