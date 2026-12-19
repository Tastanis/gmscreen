import {T, Garden, seed, fen as f, sin, cos, pi, TAU, shade, lerp, between, closeWork, finish, placeMesh, lamp, halos} from './marsh-craft.js';

// Only the boards inside the footprint receive lamplight. Use the same local
// basis as the crooked post so the wash tracks the path without point lights.
function washes(g,spots,clock){
 const xyz=[],uv=[],col=[],idx=[],tint=new T.Color();
 for(const [x,y,z,theta,w,d,tone] of spots){
   tint.set(tone);const o=xyz.length/3;
   for(const u of [-1,1])for(const v of [-1,1]){
     xyz.push(x+w*u*cos(theta)+d*v*sin(theta),y,z-w*u*sin(theta)+d*v*cos(theta));
     uv.push(u,v);col.push(tint.r,tint.g,tint.b);
   }
   idx.push(o,o+1,o+2,o+1,o+3,o+2);
 }
 const geom=new T.BufferGeometry();
 for(const [key,source,size] of [['position',xyz,3],['uv',uv,2],['color',col,3]])geom.setAttribute(key,new T.Float32BufferAttribute(source,size));
 geom.setIndex(idx);
 const sheen=new T.ShaderMaterial({uniforms:{clock},side:T.DoubleSide,depthWrite:false,transparent:true,blending:T.AdditiveBlending,
   vertexShader:`attribute vec3 color;varying vec3 c;varying vec2 q;uniform float clock;
    void main(){
      q=uv;c=color*(.89+.09*sin(3.7*clock+position.x*.1));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
   fragmentShader:`varying vec3 c;varying vec2 q;
    void main(){
      float f=max(1.-dot(q,q),0.);
      gl_FragColor=vec4(c,.23*f*f);
    }`});
 const light=placeMesh(g,geom,sheen,'Light on the walk',false);
 light.renderOrder=2;
}

function canopy(o,vine,fire,spots,x,y,z,theta,half,high,rnd){
 const arm=o.at(x,y,z,theta);
 const drop=high?14:11,col=high?0xffc24c:0x85f392;
 for(const s of [-1,1]){
   const w=(half+.64)*s;
   arm.post(f.bark,w,(drop-3)/2,0,.68,drop+5,7);
   for(const h of [1.1,3.6,drop-3,drop+.42])arm.post(f.copper,w,h,0,.82,.36,7);
   o.cane(f.oak,[arm.p(w,drop-6.3,0),arm.p(.96*w,drop-2,0),arm.p(w*.64,drop+.39,0),arm.p(0,drop+1.9,0)],.72,.42,7,6);
   arm.cap(f.gold,w,drop+1.83,0,.72,2.5,6,.04);
   arm.beam(f.bark,[w,drop,0],[0,drop+3.8,0],1.1,1.5);
   arm.beam(f.bronze,[w+s,drop-.17,0],[0,drop+3.96,0],.34,1.88);
   vine.fern(arm.p(w,drop+.84,.19),2.8,rnd,7);
   for(let i=0;i<5;i++){
     const k=i/5;
     vine.blade(arm.p(w*(1-k),drop+.33+3.8*k,.55),rnd(),1.5,-1.9-rnd()*3.3,.39,.88,f.leaf,high?f.lichen:f.teal,rnd()-.5,5);
   }
 }
 arm.wheel(f.gold,0,drop+2.73,0,1.45,.26,12);
 arm.post(f.copper,0,drop+.83,0,.14,1.6,5);
 lamp(o,fire,spots,...arm.p(0,drop-.88,0),1.57,col,false);
 for(const sign of [-1,1]){
   const [xx,yy,zz]=arm.p(0,drop+2.6,sign*.18);
   fire.gem(col,xx,yy,zz,.51,.98,.5);
 }
}

export function boardwalk(g,ctx,c,pts,deck,wax=false){
 const rnd=seed(wax?9048:812),near=closeWork(g,ctx,705);
 const timber=new Garden(g,'Old growth heartwood','wood',true),trim=new Garden(near,'Filigree and moss','flora'),
       glass=new Garden(g,'Bog lanterns','light'),glow=[],wash=[];
 const half=wax?4:4.5,y=wax?8:10,crook=wax?15:9;
 const spots=[],lampPost=(_g,x,h,z,_wx,_wz,s,ux,uz)=>spots.push([x,h,z,Math.atan2(uz*s,-ux*s)]);
 deck(g,c,pts,{y,w:half*2,post:crook,rope:!wax,miss:wax?0:.07,lamp:lampPost});
 spots.forEach(([x,h,z,rot],i)=>{
   const a=timber.at(x,h,z,rot),len=wax?3.55:1.92;
   const aim=a.p(0,0,len);
   if(spots.some(([X,H,Z,R],j)=>j<i&&Math.hypot(X+len*sin(R)-aim[0],Z+len*cos(R)-aim[2])<6.71)){a.cap(f.copper,0,.44,0,.72,1.31,6,.1);return;}
   const metal=wax?f.bronze:f.verdigris;
   const color=wax?shade(0xffb83e,0xffef7c,rnd()):shade(0x69efa5,0xbafa79,rnd());
   timber.cane(metal,[a.p(0,-1.81,0),a.p(0,.77,0),a.p(0,1.9,len*.43),a.p(0,1.36,len*.91),a.p(0,.35,len)],.41,.18,8,5);
   const [lx,ly,lz]=a.p(0,wax?-3.11:-2.26,len),s=wax?1.75:1.52;
   a.post(f.copper,0,(ly-h+s+.41)/2,len,.093,h-ly+.58-s,4);
   lamp(timber,glass,glow,lx,ly,lz,s,color,false);
   a.post(metal,0,-.45,0,.69,.69,6);
   a.post(f.gold,0,-1.26,0,.59,.18,6);
   a.post(f.iron,0,2.72-crook,0,.78,.68,6);
   a.beam(f.oak,[0,-3.86-crook,-.04],[0,-1-crook,half*.64],.71,.78);
   wash.push([...a.p(0,y-h+.42,half-.46),rot,6.7,half+.3,color]);
   const w=trim.at(x,h,z,rot);
   if(wax){
     trim.hoop(f.copper,...a.p(0,.07,1.06),1.07,.16,rot+pi/2,0,10);
     w.cap(f.copper,0,-4.93,len,.81,-1.02,6,.21);
     glass.gem(0xffb626,lx,ly-2.56,lz,.19,.4,.19);
   }
   const tip=a.p(0,1.21,.62);
   for(let j=0;j<3;j++)trim.blade(tip,rot-1.1-j*.56,.99+rnd(),.83+1.38*rnd(),.29,.23,f.leaf,f.lichen);
   const anchor=a.p(0,y-h,-.48);
   trim.fern(anchor,wax?2.43:1.82,rnd,5);
   for(let j=0;j<4;j++){
     const from=a.p((rnd()-.5)*3.21,y-h,-.45);
     trim.blade(from,rot+pi,.78,-2.19-rnd()*4,.24,.42,f.leaf,wax?0xded95d:f.moss,.31);
     if(wax){
       const d=rnd();
       trim.gem(f.leaf,...from,1.58,.61,1.32);
       glass.gem(shade(0x8a9927,0xd2ce52,d),from[0],from[1]+.48,from[2],.63,.44,.71);
     }
   }
   if(i%2===0){
     const p=a.p(0,-crook+.3,2.1);
     for(const sd of [-1,1])trim.drum(f.iron,p[0]+cos(rot)*sd*.7,p[1],p[2]-sin(rot)*sd*.7,.122,.37,5);
   }
 });
 // Keep the navigation line clear through a pair of old, vine-bound gates.
 const local=pts.map(([x,z])=>[x-c[0],z-c[1]]);
 for(let i=1;i<local.length;i++){
   const [u,v]=local[i-1],[x,z]=local[i],dx=x-u,dz=z-v,L=Math.hypot(dx,dz),rot=Math.atan2(dx,dz);
   if((i===2||i===4)&&L>74)canopy(timber,trim,glass,glow,u+dx*22/L,y,v+dz*22/L,rot,half,wax,rnd);
   for(let j=8;j<L;j+=24){
     const a=timber.at(u+dx*j/L,y,v+dz*j/L,rot);
     a.block(f.dark,0,-1.18,0,half*2+.7,.88,1.6);
     for(const s of [-1,1]){
       const q=s*(half-.89);
       a.beam(f.bark,[q,-1,0],[q,-2.52,3.9],.71,.81);
       a.post(f.bark,q,-y*.5-2,3.9,.55,y+2.7,6);
       const b=a.p(q,-1.3,0);trim.drum(f.copper,...b,.33,.38,5);
       if(wax){
         const pt=a.p(s*half,-.4,0);
         trim.gem(f.moss,...pt,1.71,.62,1.82);
         for(let k=0;k<3;k++){
           const u=a.p(s*half,-.1,.76*(k-1)),h=2.72+rnd()*2.9;
           glass.cane(v=>shade(0x819031,0xc9ca4e,v),[u,[u[0]+.38,u[1]-h*.49,u[2]+.4],[u[0]+.26,u[1]-h,u[2]-.35]],.27,.04,4,4);
         }
       }
     }
   }
 }
 for(const end of [0,local.length-1]){
   const [x,z]=local[end],[x1,z1]=local[end?end-1:1];
   const rot=Math.atan2(x-x1,z-z1),dock=timber.at(x,y,z,rot);
   for(const sd of [-1,1]){
     dock.post(f.bark,sd*half,(-y+1.5)/2,0,.69,y+5,6);
     dock.post(f.copper,sd*half,2.64,0,.76,.55,6);
   }
   // Follow the bank even where the water gives way to an island.
   if(wax&&end)continue; // Wiltroot Hall carries the last landing
   const meet=(j)=>Math.max(.62,ctx.heightAt(c[0]+x+sin(rot)*j,c[1]+z+cos(rot)*j)-.36);
   const n=Math.max(2,Math.ceil(Math.abs(y-meet(12))/1.33)),ground=meet(n*2);
   for(let j=0;j<=n;j++)dock.block(j%2?f.oak:0x61402f,0,(ground-y)*j/n-.51,2*j,half*2+.24,1.54,2.12);
   for(const sd of [-1,1]){
     dock.beam(f.bark,[half*.65*sd,-1.5,-.63],[half*.65*sd,ground-y-1.8,2*n],1,1.26);
     dock.post(f.bark,half*sd,ground-y-2,2*n,.53,8.3,6);
     dock.rod(f.oak,[half*sd,2,0],[half*sd,ground-y+1.79,2*n],.21,5);
   }
 }
 finish(near,timber,glass,trim);
 halos(g,'Lamplight along the walk',glow,ctx.scale,1.31);washes(near,wash,ctx.time);
}

// A single tapered shaft with flared condyles. The second harmonic pinches
// the two knuckles together at each end, eliminating separate joint meshes.
export function boneway(g,ctx,c,points,y){
 const near=closeWork(g,ctx,652);
 const ribs=new Garden(g,'Rain-worn ivory','stone',true),roots=new Garden(g,'Binding roots','wood'),
   ferns=new Garden(near,'Reclaiming the bones','flora'),fire=new Garden(g,'Cage fires','light'),spots=[],rnd=seed(4191);
 const u=new T.Vector3(),n=new T.Vector3(),b=new T.Vector3(),ax=new T.Vector3(),az=new T.Vector3(0,0,1),ay=new T.Vector3(0,1,0);
 function bone(col,A,B,r){
   u.fromArray(B).sub(ax.fromArray(A)).normalize();
   n.crossVectors(u,Math.abs(u.y)>.96?az:ay).normalize();b.crossVectors(u,n);
   const seg=r<.7?4:6,mid=shade(col,0xc19c6a,.28);
   ribs.patch(seg,5,(v,t,i,j)=>{
     const a=TAU*v,uz=cos(a),uy=sin(a),tip=j===0||j===5,flare=j===1||j===4;
     const dt=tip?0:flare?.12:.31;
     const p=between(A,B,j>=3?1-dt:dt),l=r*(tip?.04:flare?1:.679);
     const x=uz*l*(flare?1.44:1),z=uy*l*(flare?.64+.43*Math.abs(uz):1);
     const push=tip?(j===0?-1:1)*r*(.42+.26*Math.abs(uz)):0;
     return [p[0]+x*n.x+z*b.x+push*u.x,p[1]+x*n.y+z*b.y+push*u.y,p[2]+x*n.z+z*b.z+push*u.z,flare?col:mid];
   });
 }
 function tunnel(){
   for(let i=0;i<4;i++){
     const seg=1+Math.floor(i/2),t=i%2?.756:.244,A=points[seg],B=points[seg+1];
     const ox=lerp(A[0],B[0],t)-c[0],oz=lerp(A[1],B[1],t)-c[1];
     const yaw=Math.atan2(B[0]-A[0],B[1]-A[1]),a=ribs.at(ox,y,oz,yaw),r=[22,26,21,25][i],path=[];
     for(let q=0;q<8;q++){
       const k=q/7,bulge=.59+.42*sin(pi*k+.2),d=(q-3.5)*5.86,H=7+bulge*r,R=6+bulge*r*.677;
       const center=a.p((k-.5)*1.85,H,d);
       path.push(center);
       const hue=shade(0x99896c,0xe0d3af,.52+rnd()*.48);
       ribs.gem(hue,...center,2.48,1.87,2.54,yaw);
       ribs.cane(t=>shade(0xae9b7b,f.bone,t),[center,a.p((k-.5)*2,H+2.7,d+.44),a.p(k-.5,H+3+4*bulge,d+2.25)],1.37,.055,5,5);
       for(const sd of [-1,1]){
         const trail=d+sd*.21+1.3+sin(k*4)*1.8,wide=R*(.98+.04*rnd());
         // Sweep out from the joint then return inwards to the wet bank.
         const spine=[center,a.p(sd*wide*.52,H-2.21,d+.56),a.p(sd*wide*.93,H*.57+3,trail),
          a.p(sd*wide,H*.31,trail+1.6),a.p(sd*wide*.88,-.71,trail+3.2),a.p(sd*wide*.63,-13.32,trail+3.7)];
         ribs.cane(t=>shade(hue,0x615031,Math.pow(t,1.41)),spine,2.05+.23*rnd(),.83,11,6);
         const foot=spine[4],base=a.p(sd*(wide*.72),-9.9,trail+3.55);
         if(rnd()<.58){
           const k=trail+(rnd()-.5)*13;
           roots.cane(t=>shade(0x81784b,f.bark,t),[between(spine[3],foot,.61),foot,a.p(sd*(wide*.82+3*rnd()),-7.14,k),a.p(sd*(wide+1.9+rnd()*6),-16,k-3.93)],.94,.44,8,5);
         }
         roots.gem(rnd()<.5?0x576541:0x3f4838,...base,3+rnd()*2,2.75+rnd()*2,4.81,yaw+rnd());
         ferns.fern([base[0]+sd,base[1]+2.11,base[2]],4.8+rnd()*3.2,rnd,6);
         if((q+i)%3===1){
           const anchor=spine[2];
           for(let j=0;j<6;j++){
             const h=4.3+rnd()*10;
             ferns.blade(between(anchor,spine[1],j*.073),yaw+j,.8,-h,.37,.18,f.leaf,j%2?f.lichen:f.moss,.73,5);
           }
           ferns.fern(anchor,4.37,rnd,6);
           roots.gem(f.moss,...anchor,2.1,1.46,1.78,yaw);
         }
         if((q+sd)%2===0){
           ferns.fern(foot,4.65,rnd,8);
           roots.gem(f.moss,...foot,1.71,1.06,2.16,yaw);
           roots.cane(f.leaf,[spine[4],a.p(sd*wide-1,H*.31,trail+2.26),a.p(sd*wide*.97,H*.52,trail+.95)],.64,.075,5,4);
         }
       }
       if(q===1||q===6){
         const s=1.85,yl=H-6.7;
         roots.rod(f.bronze,center,a.p(0,yl+2, d),.145,4);
         lamp(roots,fire,spots,...a.p(0,yl,d),s,i%2?0xf4b965:0xb4eda9);
       }
       if(q===2||q===5){ferns.fern(a.p(1,H+1.3,d+1),5.24,rnd,8);roots.gem(f.leaf,...a.p(1,H+1.15,d),2,1.28,2.12,yaw);}
     }
     ribs.cane(0xa79f83,path,1.95,1.39,17,7);
   }
   finish(near,ribs,roots,ferns,fire);halos(g,'Votive light',spots,ctx.scale,1.55);
 }
 return {bone,tunnel};
}
