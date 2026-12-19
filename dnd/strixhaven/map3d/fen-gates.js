import {T,Garden,fen as f,seed,TAU,pi,sin,cos,shade,lerp,between,closeWork,finish,lamp,halos,placeMesh} from './marsh-craft.js';
import {threshold,creeper,mushroom,porthole,shingled} from './fen-studios.js';
import {terraces,waterline} from './fen-water.js';

// The unlit exterior, the bright filament underneath and its root each
// follow the boundary of the actual opening in the trunk.
export function mycelium(g,ctx,{rad,P,aw,AH,yb,TZ,K,RP,PZ,FL,steps}){
 const rnd=seed(7819),near=closeWork(g,ctx,780),m=new Garden(g,'Fungal cathedral','wood',true),
    fine=new Garden(near,'Etched rings and railings','stone'),leaf=new Garden(near,'Bog orchids','flora'),
    light=new Garden(g,'Heart of the mycelium','light'),spots=[];
 const vein=new Garden(g,'Sap rising through the bark','light');
 vein.material.onBeforeCompile=s=>{
   s.uniforms.tLife=ctx.time;
   s.vertexShader='uniform float tLife;\n'+s.vertexShader.replace('#include <color_vertex>',`#include <color_vertex>
     float phase=sin(position.y*.122-position.x*.058-tLife*1.59);
     vColor.rgb*=.52+.66*pow(.5+.5*phase,3.);`);
 };
 for(const sd of [-1,1]){
   const path=(angle,offset,stretch=1,n=22)=>Array.from({length:n+1},(_,j)=>{
     const y=(j/n)*AH*stretch;
     return P(sd*Math.max(aw(y)+angle,0),y,offset);
   });
   m.cane(t=>shade(0x6b4930,0x926b40,t),path(.05,1.45),6.3,2.54,31,9);
   m.cane(t=>shade(f.bark,f.iron,t),path(.19,.5,1.32),4.5,.62,30,7);
   m.cane(0x976334,path(-.03,5.23),2,.82,29,6);
   vein.cane(0xbeeb67,path(-.038,7.2,.99),.83,.5,33,6);
   const outer=path(.25,4,1.41);
   for(let i=0;i<11;i++){
     const p=outer[i+1];
     m.oval(0x585035,...p,2.53,4.5,2.82);
     leaf.fern(p,6.28,rnd,7);
     if(i%3===1){
       const [x,y,z]=p;
       mushroom(m,light,leaf,spots,x,y-1.2,z+2.43,4.46,2.39,0xffad55,rnd);
     }
   }
   for(let j=0;j<7;j++){
     const y=9+j*12.4,origin=P(sd*(aw(y)+.04),y,5.78);
     fine.oval(f.copper,...origin,1.37,1.79,1.46);
     light.oval(j%2?f.willow:f.flame,origin[0],origin[1],origin[2]+1.05,.86,1.31,.85);
     if(j%3===1)spots.push([origin[0],origin[1],origin[2]+2.15,12,f.willow,.8]);
     const pp=P(sd*(aw(y)+.05),y,6.8);
     m.cane(f.oak,[pp,[pp[0]+sd*3,pp[1]+2,pp[2]+1],P(sd*(aw(y+8)+.18),y+8,4.6)],.94,.28,7,6);
   }
 }
 for(let j=0;j<12;j++){
   const side=j%2?1:-1,a=(.1+rnd()*.12)*side,H=101+rnd()*16,path=[];
   for(let k=0;k<10;k++){
     const t=k/9,y=AH-6+t*H,angle=a+(.43+rnd()*.61)*t*side;
     path.push(P(angle,y,1.27));
   }
   vein.cane(t=>shade(0xe6d475,0x72d28f,t),path,.71,.12,24,5);
 }
 const [xc,yc,zc]=P(0,AH+2,7);
 const crest=m.at(xc,yc,zc+.41);
 m.oval(0x513522,xc,yc,zc-2.68,9.74,10.17,4.24,0,true);
 crest.wheel(f.copper,0,0,1.3,7,.64,28);
 crest.wheel(f.verdigris,0,0,1.08,5.91,.58,22);
 for(let j=0;j<9;j++){
   const a=j*TAU/9;
   const p=[xc+sin(a)*5,yc+cos(a)*5,zc+1.53];
   m.cane(f.verdigris,[[xc,yc,zc+1.53],crest.p(sin(a-.36)*2.9,cos(a-.36)*3.03,1.63),p],.48,.3,6);
   light.oval(j%3?f.willow:f.flame,...p,.68,.74,.67);
 }
 light.oval(0xeedc81,xc,yc,zc+2.29,1.96,2.07,1.64,0,true);
 spots.push([xc,yc,zc+3,17,0xfece78,.54]);
 // Hanging stalactites of sweet sap, with lanterns tied to living roots.
 for(let j=0;j<9;j++){
   const a=(j-4)*.13,p=P(a,AH+4-Math.abs(j-4)*3.4,4),h=12+Math.abs(j-4)*3+8*rnd();
   const chain=Array.from({length:5},(_,k)=>[p[0]+sin(k*1.16+j),p[1]-h*k/4,p[2]+cos(k*1.8+j)]);
   creeper(leaf,chain,rnd,2.11,f.lichen,true);
   m.cane(f.dark,chain,.46,.24,9,4);
   if(j%2===1){
     const v=chain[4];lamp(m,light,spots,...v,2.18,0xfbc06a,false);
   }
 }
 // Each ring has an edge bright enough to see inside the hollow.
 for(let j=0;j<3;j++){
   const y=yb+26+j*26,r=rad(pi,y-yb)*.84-9.25;
   const v=(t,h)=>[sin(t)*r,y+h,TZ+cos(t)*r];
   for(let q=0;q<18;q++){
     const a=pi-1.79+q*.2;
     fine.beam(f.copper,v(a,0),v(a+.2,0),.86,1.32);
     fine.rod(f.bronze,v(a,4.12),v(a+.2,4.12),.23,5);
     fine.rod(f.bark,v(a,0),v(a,4.12),.26,5);
   }
 }
 const deep=waterline(g,ctx.time);deep.pond(0,FL+3.5,PZ,25,3);deep.mount('Light pulsing at depth');
 // A masonry curb with a break over the descending stair.
 for(let i=0;i<34;i++){
   const a=i*TAU/34;
   if(Math.abs(a-.25)<.41)continue;
   const p=(b,d,y)=>[sin(b)*d,y,PZ+cos(b)*d];
   const A=p(a,RP+1,K);
   const h=.21+.42*rnd(),frame=m.at(A[0],A[1],A[2],a);
   frame.block(i%2?0x7b705b:0x63574a,0,-1.49,0,5.83,4.46,3.72);
   frame.block(0xab9977,0,.76,0,5.69,.71,4.08);
   frame.block(0x4c3a2f,0,-.01,-1.89,5.79,.42,.31);
   if(i%3===1){
     frame.post(f.bronze,0,2,0,.83,3.14,6);
     lamp(m,light,spots,...frame.p(0,4.72,0),1.64,i%2?0xfcc062:0xb1ed88);
     if(i<27){
       const rope=[];
       for(let q=0;q<=6;q++)rope.push(p(a+q*pi/34,RP+1,K+3.21-1.63*sin(q*pi/6)));
       m.cane(0xbb975d,rope,.18,.18,8,4);
     }
   }
   if(i%2===0){
     leaf.fern(frame.p(0,h+1.1,3.16),3.71,rnd,8);
     creeper(leaf,[frame.p(0,1,-.56),frame.p(0,1.3,-2),frame.p(.71,-3,-2.32),frame.p(.41,-9,-2.91)],rnd,1.16,f.leaf);
   }
 }
 // Distinct chain of pools beside the climb, fed from the same garden.
 terraces(g,ctx,steps,{x:-36,z:164,y:.06,r:2.5});
 const stair=(x,y,z,i,rot,side)=>{
   const k=fine.at(x,y,z,rot);
   k.block(i%3?0x716a56:0x8f8161,side*8.91,.41,0,2.01,2.31,3.24);
   k.block(f.bronze,side*8.91,1.67,0,.48,.23,3.11);
   if(i%3!==0)return;
   const p=k.p(side*11.42,1.42,0);
   leaf.fern(p,3.28,rnd,8);
   if((i/3)%2)mushroom(m,light,leaf,spots,...p,2.68,1.45,side>0?0x77cfab:0xeaba70,rnd,false);
 };
 const post=(x,y,z,h)=>{
   m.drum(f.bark,x,y+h*.44,z,.41,h+1.13,7);
   m.drum(f.verdigris,x,y+1.23,z,.76,1.41,6);
   m.drum(f.gold,x,y+h-.51,z,.61,.48,6);
   lamp(m,light,spots,x,y+h+1,z,1.72,0xffd472);
 };
 const pendant=(x,y,z,n)=>{
   const h=1.17;
   fine.cone(f.bronze,x,y+.95,z,.83,.84,6,.14);
   fine.cone(f.bark,x,y-.97,z,.78,-.64,6,.2);
   light.oval(n%3===1?0xffbf61:0x93dc93,x,y,z,.59,h,.59,0,true);
   if(n%3===1)spots.push([x,y,z,7.51,0xffb458,.72]);
 };
 const close=()=>{finish(near,m,fine,leaf,light,vein);halos(g,'Entrance lights',spots,ctx.scale,1.18)};
 // On the spiral stair these recesses are only visible from above
 // the lip. Share the close inlay batch, keeping the lit openings at range.
 const arch=(x,y,z,a,r)=>{
    const f0=fine.at(x,y,z,a);
    f0.wheel(0x785443,0,0,0,r,.37,12,pi);
    f0.block(f.bronze,0,r,0,.68,1.09,.91);
 };
 return {stair,post,pendant,arch,close};
}

// Follow only the wet notches in the original terrain. A single indexed
// curtain carries continuous world coordinates across the radial seam.
export function sinkhole(g,ctx,RM,WET,gh,depth,z0,deck){
 const near=closeWork(g,ctx,660),stone=new Garden(g,'Broken lip of the chasm','stone'),
       green=new Garden(near,'Hanging gardens','flora'),oak=new Garden(g,'Survey gantry','wood',true),
       trim=new Garden(near,'Gantry hardware','wood'),glass=new Garden(g,'Glowcaps','light'),
       spots=[],rnd=seed(8898);
 const xyz=[],uv=[],idx=[],n=RM.length,steps=22;
 for(let i=0;i<n;i++){
   const [x,z,a,r]=RM[i],u=cos(a),v=sin(a),head=xyz.length/3;
   const hit=(t,y)=>{
     // Do not bury the moving sheet in a sloping face on the east side.
     let inset=4.01-11.8*t;
     while(inset>-30&&gh((r+inset)*u,(r+inset)*v)>y-.47)inset-=.69;
     return inset;
   };
   if(WET[i]){
     let prev=r+11;
     for(let j=0;j<=steps;j++){
       const t=(j-2)/(steps-2),drop=Math.max(0,t)*Math.max(0,t)*(depth-2),y=.18-drop;
       const d=t<0?Math.min(prev,r+4.18-55*t):Math.min(prev,r+hit(t,y)-4.58*t+sin(a*17+t*5)*.62);
       xyz.push(u*d,y,v*d);
       uv.push(i/n,t);prev=d;
     }
     if(i>0&&WET[i-1])for(let j=0;j<steps;j++){
       const hi=head+j,lo=hi-steps-1;idx.push(lo,hi,hi+1,lo,hi+1,lo+1);
     }
     if(i===n-1&&WET[0])for(let j=0;j<steps;j++)idx.push(head+j,j,j+1,head+j,j+1,head+j+1);
     if(i%3===1)spots.push([x*.66,-depth+8,z*.66,16,0x6fafad,.34]);
   }
   if(!WET[i]&&i%2===1){
     const h=gh(x+3*u,z+3*v),ledge=[x+3*u,h,z+3*v];
     if(h>-5){
       stone.oval(i%4===1?0x465349:0x524939,...ledge,3.88,2.11+rnd()*1.86,3.76,a,true);
       green.fern([ledge[0],h+2.21,ledge[2]],5.72,rnd,7);
       const flank=RM[(i+1)%n];
       const A=[x+4*u,h+1.76,z+4*v],B=[x-u,Math.min(gh(x-u,z-v)+1,h-1),z-v],C=[x-6*u,-24-rnd()*28,z-6*v];
       if(!WET[(i+1)%n]&&Math.hypot(x-flank[0],z-flank[1])<14){
         const branch=[A,[x,h+2,z],B,[x-3*u,-11,z-3*v],C];
         stone.cane(0x48332b,branch,.94,.19,10,5);
         for(let j=0;j<5;j++)green.blade(between(A,B,j*.19),a+j,.8,-2.7-rnd()*6,.41,.82,f.leaf,f.moss,.39);
       }
     }
   }
   // Mushroom shelves continue into the gloom following the actual wall.
   if(i%3===2){
     const y=-9-rnd()*61;
     let d=r+3;
     while(d>12&&gh(u*d,v*d)>y)d-=.59;
     const q=[u*d,y,v*d];
     if(d>14&&i%4!==1&&!WET[i]){
       const w=2.41+rnd()*3.27;
       stone.oval(0x3f453b,...q,w,2.14,w,0,true);
       stone.cane(0x384039,[[q[0]-1.3*u,y-1.4,q[2]-1.3*v],[q[0]+u*3,y-3,q[2]+v*3],[x+4*u,y-9,z+4*v]],w*.48,w*1.05,5,7);
       green.fern([q[0],y+1.2,q[2]],w*.89,rnd,6);
       mushroom(oak,glass,green,spots,q[0]-u*w*.5,y+1.44,q[2]-v*w*.5,1.9+rnd()*1.42,w*.44,i%2?0x72d7cd:0xbcdd7c,rnd,false);
       spots.push([q[0]-u*w*.66,y+3.43,q[2]-v*w*.66,w*3.09,0x59bcab,.34]);
     }
   }
 }
 if(idx.length){
   const geo=new T.BufferGeometry();geo.setIndex(idx);
   geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
   geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
   const flow=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,uniforms:{t:ctx.time},depthWrite:false,
    vertexShader:`varying vec3 p;varying float down;uniform float t;
     void main(){
       p=position;down=uv.y;
       vec3 q=position;q.xz*=1.+.006*sin(12.*down-t*4.+p.x*.37)*down;
       gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);
     }`,
    fragmentShader:`varying vec3 p;varying float down;uniform float t;
     void main(){
       float a=atan(p.z,p.x),v=down;
       a+=.004*sin(p.x*1.39+v*16.-t*1.61)+.003*sin(v*69.-t*4.31+a*23.);
       float k=sin(53.*a+.8*sin(a*13.)+v*2.);
       float r=cos(198.*a+1.37*sin(a*24.+v*6.)+.26*sin(v*52.-t*7.));
       float f=.5+.5*sin(99.*v-t*14.+a*22.+1.4*r);
       float flow=.43+.24*r+.31*k+.12*f;
       float strands=smoothstep(.13,.79,flow);
       float lace=(1.-smoothstep(.045,.22,v))*(.51+.49*k)+.31*pow(f,4.);
       float curtain=smoothstep(-.096,.115,v)*(.114+.39*strands+.15*lace)*(1.-smoothstep(.39,.98,v))*(.71+.29*cos(a*11.));
       curtain*=smoothstep(-.61,-.14,v+.16*r);
       curtain*=.5+.5*smoothstep(-.08,.11,k+.33+v);
       vec3 tone=mix(vec3(.026,.135,.161),vec3(.4,.78,.72),clamp(.55*strands+.52*lace,0.,1.));
       gl_FragColor=vec4(tone,curtain);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }`});
   const fall=placeMesh(g,geo,flow,'Runoff into the Sinkhole',false);fall.renderOrder=1;
 }
 const area=waterline(near,ctx.time);area.pond(0,-depth+4.6,0,39.1,3,()=>1,.94);area.mount('Water far below');
 const p=oak.at(0,deck,z0);
 // The bucket runs over the end pulley and down the open side. The old
 // diagonal line went straight through the planking of the platform.
 for(const s of [-1,1]){
   const x=-4+s*2.7;
   p.post(f.bark,x,6.82,-5.3,.64,13.1,7);
   p.beam(f.cedar,[x,.64,-.52],[x,10.93,-5.21],.76,.97);
   p.beam(f.oak,[x,8.26,-5.22],[x,13.62,-11.67],.87,.97);
   p.block(f.copper,x,13.64,-8.48,.72,.86,8.26);
   p.block(f.iron,x,13.84,-5.36,1.51,1.18,1.63);
   p.post(f.copper,x,8.9,-5.3,.69,.46,7);
   p.block(f.bronze,x,1.12,-5.3,1.61,.53,1.42);
 }
 p.block(f.dark,-4,13.79,-11.78,6.42,.86,1.02);
 p.block(f.bark,-4,13.74,-4.68,6.76,1.09,1.2);
 p.beam(f.iron,[-6.6,13.48,-12.13],[-1.4,13.48,-12.13],.31);
 oak.drum(f.iron,-4,deck+13.48,z0-12.13,1.57,1.69,12,0,0,pi/2);
 for(const s of [-1,1]){
   oak.hoop(f.copper,-4+s*.89,deck+13.48,z0-12.13,1.53,.19,pi/2,0,12);
   oak.hoop(f.copper,-4+s*2.85,deck+6.6,z0-4.6,1.5,.22,pi/2,0,14);
 }
 for(let i=0;i<11;i++)trim.hoop(0xad8950,-6.12+i*.44,deck+6.6,z0-4.6,1.29,.16,pi/2,0,12);
 oak.hoop(f.gold,-8,deck+6.6,z0-4.6,2.01,.25,pi/2,0,13);
 for(let i=0;i<6;i++)p.rod(f.copper,[-8,6.6,-4.6],[-8,6.6+cos(i*pi/3)*2,-4.6+sin(i*pi/3)*2],.112,4);
 const line=[p.p(-4,6.91,-3.26),p.p(-4,13.1,-4.16),p.p(-4,14.99,-11.68),p.p(-4,14.78,-13.11),p.p(-4,13.37,-13.78),p.p(-4,10,-13.78)];
 for(let i=0;i<line.length-1;i++)oak.rod(0xad8d6b,line[i],line[i+1],.16,5);
 const low=-48;
 oak.rod(0xa58358,line.at(-1),[-4,low+2.34,z0-13.78],.18,6);
 const basket=oak.at(-4,low,z0-13.78);
 basket.post(f.oak,0,0,0,1.61,2.43,10);
 for(const y of [-.9,1.13])basket.post(f.iron,0,y,0,1.74,.26,10);
 for(const s of [-1,1])basket.rod(f.bronze,[s*1.51,1,0],[0,2.39,0],.15,4);
 lamp(oak,glass,spots,-4,low+3.61,z0-13.78,1.32,0x8bdcc6);
 for(const [x,y,z,s] of [[-6.7,13,-11.68,1.46],[12.3,9.61,-1,2.16],[.76,4.79,-7.26,1.1]]){
   p.post(f.dark,x,y*.5,z,.43,y,7);
   lamp(oak,glass,spots,...p.p(x,y,z),s,0xffc069);
 }
 for(const [x,y,z,r,a] of [[8,2.4,4,1.82,.3],[7.6,4.9,4.2,1.43,-.2]]){
   const q=trim.at(x,y+deck,z+z0,a);
   for(const s of [-1,1]){
     q.block(f.bark,s*r,.05,r,.29,r*1.56,.34);
     q.block(f.cedar,0,s*r*.71,r,2*r,.34,.38);
     q.beam(f.oak,[-r,-s*r*.71,r],[r,s*r*.71,r],.2,.27);
   }
 }
 for(const y of [1.68,3.32])p.post(f.iron,3.4,y,5,1.52,.26,9);
 finish(near,oak,stone,trim,green,glass);halos(g,'Last lights',spots,ctx.scale,1.41);
}
