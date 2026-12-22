import {T,group,Garden,seed,TAU,pi,sin,cos,lerp,between,shade,closeWork,finish,halos,placeMesh} from './marsh-craft.js';
import {polar,ring,palette as q,quartz} from './quandrix-garden.js';
import {surge} from './snarl-surge.js';

const coal=0x202b33,cast=0x364552,plate=0x576776,brass=0xb47b30,grey=0x8b9fa2,steel=0xb6ccca;
const carbon=0x172229,teak=0x6d4631;
// Lay out each machine in its own working coordinates, then move just
// the new vertices. All the stationary iron in the yard shares one draw.
function buildAt(sets,x,y,z,a,k,draw){
 const offsets=sets.map(m=>m.positions.length),c=cos(a),s=sin(a);
 draw();
 sets.forEach((m,i)=>{
   const p=m.positions,n=m.normals;
   for(let j=offsets[i];j<p.length;j+=3){
     const X=p[j],Z=p[j+2],nx=n[j],nz=n[j+2];
     p[j]=x+k*(c*X+s*Z);p[j+1]=y+k*p[j+1];p[j+2]=z+k*(-s*X+c*Z);
     n[j]=nx*c+nz*s;n[j+2]=nz*c-nx*s;
   }
 });
}

function wheel(m,fine,k,cx,cy,cz,angle,teeth=0){
 const f=m.at(cx,cy,cz,angle),d=fine.at(cx,cy,cz,angle),r=k;
 f.wheel(coal,0,0,0,r,r*.136,24);
 f.wheel(brass,0,0,r*.069,r*.96,r*.077,24);
 f.wheel(plate,0,0,-r*.076,r*.96,r*.077,24);
 if(teeth){
   for(let i=0;i<teeth;i++){
     const a=i*TAU/teeth;
     f.block(i%3?brass:0x946635,cos(a)*r*1.096,sin(a)*r*1.096,0,r*.268,r*2.85/teeth,.342*r,a);
   }
 }
 for(let j=0;j<8;j++){
   const a=j*pi/4;
   f.beam(cast,[0,0,0],[r*cos(a),r*sin(a),0],.15*r,.165*r);
   d.beam(0xad7843,[0,0,r*.09],[r*cos(a),r*sin(a),r*.09],.053*r,.021*r);
   d.gem(q.light,r*.95*cos(a),r*.95*sin(a),r*.139,r*.046);
 }
 f.rod(brass,[0,0,-.18*r],[0,0,.16*r],.273*r,10);
 f.rod(steel,[0,0,.15*r],[0,0,.23*r],.19*r,6);
 f.rod(coal,[0,0,.23*r],[0,0,.29*r],.12*r,6);
}

// The two inserts on the jaws meet the workpiece at x=-8 and x=0.
// Neither the screw nor its retaining collar extends through the stone.
function vice(m,iron,fine,lit,held){
 m.block(q.stone,0,.24,0,34,3.81,18);
 m.block(0x9a907c,0,1.91,0,34.84,.61,18.76);
 for(const s of [-1,1])for(let i=0;i<6;i++){
   const u=(i-2.5)*5.74;
   m.block(i%2?q.paper:0xc4c3ac,u,2.59,8.01*s,5.71,1.06,2.53);
   fine.block(carbon,u,2.47,9.34*s,.22,.42,.176);
 }
 iron.block(coal,0,3.57,0,31.83,2.33,14.76);
 for(const s of [-1,1]){
   iron.block(steel,.51,4.81,s*5.52,32.51,.79,1.27);
   iron.block(brass,0,4.04,s*7.53,31.83,.47,.32);
   for(const x of [-14,-9,4,13]){
     iron.block(cast,x,3.36,s*7.61,1.76,2.31,1.64);
     fine.drum(steel,x,4.71,s*7.86,.49,.46,6);
   }
   const x=-4+6.84*s;
   // Braced standards, steel cheek plates and stepped brass keepers.
   iron.block(coal,x,12.97,0,4.39,16.63,13.83);
   iron.block(cast,x,21.55,0,5.19,1.1,14.67);
   iron.block(brass,x,20.63,0,4.67,.46,14.43);
   fine.block(plate,x,22.13,0,4.46,.31,13.27);
   for(const z of [-5.66,5.66])for(const a of [-1,1])fine.drum(brass,x+1.57*a,22.36,z,.38,.25,6);
   for(let j=0;j<8;j++)fine.block(carbon,x,22.31,(j-3.5)*1.26,2.4+j%2,.07,.19);
   iron.block(plate,-4+4.37*s,17.36,0,.74,9.28,14.11);
   for(let j=-4;j<=4;j++)fine.block(steel,-4+4.06*s,17.36,j*1.48,.125,9.14,.36);
   for(const side of [-1,1]){
     iron.beam(plate,[x+3.52*s,5.29,side*5.15],[x,17.31,side*5.15],1.61,1.42);
     iron.block(cast,x,13.62,side*6.92,3.66,13.47,.48);
     for(const y of [8.14,18.88])fine.rod(brass,[x,y,side*7.12],[x,y,side*7.58],.55,6);
     // An engraved progression of three diamonds marks the scale.
     for(let j=0;j<3;j++){
       const y=10.73+j*2.61,t=.89+.24*j;
       fine.block(0x142431,x,y,side*7.24,t*1.52,t*1.52,.19,0,0,pi/4);
       lit.gem(j===2?0x84f6dc:q.aqua,x,y,side*7.39,.41*t,.77*t,.18);
     }
   }
   iron.block(brass,x,5.41,0,6.45,.74,15.02);
 }
 iron.block(0x3f505f,11.16,9.72,0,4.24,9.3,10.42);
 iron.rod(coal,[8.19,13,0],[14.17,13,0],3.47,12);
 for(const x of [8.29,14.18])iron.rod(brass,[x-.39,13,0],[x+.39,13,0],3.66,10);
 iron.rod(plate,[4.81,13,0],[25.01,13,0],1.61,12);
 // The lead screw is one continuous helix with a real pitch.
 for(const [start,amount] of [[5.18,1.4],[14.68,4.47]]){
   const count=Math.ceil(13*amount);
   fine.cane(steel,Array.from({length:count+1},(_,j)=>{
     const t=j/count*amount,a=t*TAU;
     return [start+t*1.97,13+1.64*sin(a),1.64*cos(a)];
   }),.31,.31,count,5);
 }
 wheel(iron,fine,6.79,24.32,13,0,pi/2);
 iron.rod(brass,[24.4,13.04,6.74],[27.54,13.04,6.74],.52,7);
 iron.rod(coal,[26,13.04,6.74],[28.11,13.04,6.74],.69,8);
 if(held===0){
   wheel(iron,fine,4.97,-4,17.4,0,pi/2,14);
   iron.rod(brass,[-8,17.4,0],[0,17.4,0],2.41,10);
 }else if(held===1){
   m.block(q.paper,-4,17.14,0,8,10.63,10.44);
   for(const s of [-1,1]){
     fine.block(0x668b89,-4,17.32,s*5.27,4.64,4.64,.18,0,0,.785);
     lit.block(0xb6ffef,-4,17.32,s*5.38,2.91,2.91,.15,0,0,.785);
     fine.block(q.ink,-4,17.32,s*5.49,2.13,2.13,.16,0,0,.785);
   }
 }else{
   iron.drum(brass,-4,17.28,0,4.06,16,12);
   for(const y of [10.19,23.71])iron.drum(plate,-4,y,0,4.15,1.76,12);
   lit.drum(q.aqua,-4,24.72,0,2.02,.55,10);
 }
}

export function foundry(g,ctx){
 const near=closeWork(g,ctx,529),rnd=seed(391),m=new Garden(g,'Coursed foundations','stone',true),
       iron=new Garden(g,'Black iron and brass','flora',true),fine=new Garden(near,'Helices and rivets','flora'),
       oak=new Garden(g,'Quarry timber','wood'),lit=new Garden(g,'Scale runes','light'),spots=[];
 iron.material.roughness=.47;iron.material.metalness=.43;
 fine.material.roughness=.33;fine.material.metalness=.49;
 const rigs=[[-54.8,-17,.15,1.12,0],[.1,-19,-.09,1.17,1],[55,-15,.14,1.05,2],[-26,36,3.07,1.097,1],[31,35,3.257,1.16,0]];
 for(const [x,z,a,k,h]of rigs)buildAt([m,iron,fine,lit],x,0,z,a,k,()=>vice(m,iron,fine,lit,h));
 for(const s of [-1,1]){
   const x=67*s,z=15;
   m.block(0x808888,x,.16,z,17.4,4,13.42);
   for(const side of [-1,1]){
     iron.beam(cast,[x+side*6.92,2,z-1.79],[x,18,z-1.79],2.41,2.21);
     iron.beam(coal,[x+side*6.92,2,z-3.16],[x,17.94,z-5.42],1.61,1.89);
     iron.block(brass,x+side*6.92,2.74,z-2.11,3.48,1.52,4.91);
   }
   iron.rod(plate,[x,18,z-6.71],[x,18,z+3],1.33,8);
   const rotor=group(g,'Quarry flywheel');rotor.position.set(x,18,z+2);
   const fly=new Garden(rotor,'Ratchet','flora');
   fly.material.metalness=.32;fly.material.roughness=.43;
   wheel(fly,fly,10.5,0,0,0,0,20);
   fly.rod(brass,[0,-10.42,.71],[0,-10.42,4.13],.77);
   fly.mount();
   ctx.anim.push(t=>{if(ctx.active()&&ctx.camera.position.distanceToSquared(g.position)<1600**2)rotor.rotation.z=s*t*.187});
 }
 // Stone comes up from the quarry by rail. Stop before both wheel stands.
 for(const x of [-63,63]){
   iron.block(coal,x,2.62,6.49,1.54,3.16,8.23);
   iron.block(brass,x,3.73,6.49,1.63,.69,8.27);
 }
 for(let j=0;j<27;j++){
   const x=(j-13)*4.51;
   oak.block(0x75503d,x,.61,6.49,1.69,.87,8.36,0,.06*sin(j));
   for(const s of [-1,1])fine.drum(steel,x,1.09,6.49+s*3.13,.28,.24,6);
 }
 for(const s of [-1,1])iron.block(plate,0,1.37,6.49+s*2.56,124.3,.83,.58);
 for(const x of [-39,20]){
   for(const s of [-1,1])for(const d of [-1,1])
     iron.rod(coal,[x+3.36*s,3.07,6.49+d*2.12],[x+3.36*s,3.07,6.49+d*3.01],1.31,10);
   oak.block(0x946443,x,4.86,6.49,10.61,.34,7.44);
   iron.block(cast,x,4.28,6.49,11,1.01,7.71);
   if(x<0)m.block(q.paper,x,7.51,6.49,7.89,5.38,6.38);
   else for(let i=0;i<3;i++)iron.drum(i%2?plate:brass,x,5.37+i*.71,6.49,3.04,.73,10);
 }
 for(let i=0;i<10;i++){
   const x=-59+i*12.9,z=-43-.76*sin(i),h=6+3*rnd();
   m.block(i%2?q.stone:0xc4baa4,x,h*.5-1,z,10.5,h+2,8.8,0,.12*sin(i));
   m.block(0x958e7a,x,h-.71,z,9.8,.6,8.9);
   if(i%3===1)m.block(q.paper,x,h+1.36,z,8.7,2.8,7.36,0,.24);
 }
 for(const x of [-51,51]){
   const z=-36;
   oak.block(teak,x,15,z,1.68,32,1.68);oak.block(teak,x,30,z+4,1.48,1.4,11.51);
   oak.beam(0x86614a,[x,21,z],[x,30,z+6],1.08);
   fine.rod(carbon,[x,30,z+9],[x,25,z+9],.21);
   lit.gem(0xffbb55,x,24,z+9,1.07,2.31,1.06);
   iron.hoop(brass,x,24,z+9,1.82,.28,0,0,10);
   spots.push([x,24,z+9,12,0xffb035,.46]);
 }
 finish(near,m,iron,lit,oak,fine);halos(g,'Quarry beacons',spots,ctx.scale,1.01);
}

// Strands run from the stone sockets into a continuous trefoil. The sweep
// has depth, so it crosses itself correctly both overhead and from the side.
function wound(g,ctx){
 const pos=[],uv=[],role=[],idx=[],lum=[];
 function strand(ctrl,r,steps,sides,kind,phase,closed=false){
   const path=new T.CatmullRomCurve3(ctrl.map(p=>new T.Vector3(...p)),closed);
   const frames=path.computeFrenetFrames(steps,closed),points=path.getSpacedPoints(steps);
   const v=new T.Vector3();
   for(let j=0;j<=steps;j++){
     const u=j/steps,rad=r*(closed?.97+.16*sin(31.4159*u):.42+sin(u*pi)*.49+.54*u);
     for(let i=0;i<=sides;i++){
       const start=pos.length/3,a=i/sides*TAU;
       v.copy(points[j]).addScaledVector(frames.normals[j],cos(a)*rad).addScaledVector(frames.binormals[j],sin(a)*rad);
       pos.push(v.x,v.y,v.z);uv.push(i/sides,u);role.push(kind,phase);
       if(i&&j){
         const b=start-sides-1;idx.push(b-1,b,start,b-1,start,start-1);
       }
     }
   }
 }
 const knot=(a,k=1)=>{
   const r=(2+cos(a*3)*.77)*9.36*k,x=sin(a*2)*r,y=cos(a*2)*r,z=sin(a*3)*11.54*k;
   return [x,100+y*.884-z*.468,y*.468+z*.884];
 };
 strand(Array.from({length:80},(_,i)=>knot(i*TAU/80)),1.78,176,8,1,.3,true);
 strand(Array.from({length:80},(_,i)=>knot(i*TAU/80,1.13)),.32,168,5,2,.14,true);
 for(let j=0;j<6;j++){
   const a=pi/6+j*TAU/6;
   const tail=Array.from({length:51},(_,k)=>{
     const v=k/50,t=v*TAU*(j%2?1.037:-.64)+.37*sin(4*v+j)*v;
     const r=lerp(26.6,8,v)+sin(v*pi*3.84+2*a)*6.13*v;
     const q=polar(a+t,r,11+86*v);
     return between(q,knot(a*2+.49),Math.pow(v,14));
   });
   strand(tail,j%2?.73:.56,63,6,0,j/6);
   lum.push([...polar(a,27,12.73),13,j%2?0x29eddf:0x98dafa,.47]);
 }
 const geo=new T.BufferGeometry();
 for(const [name,data,n] of [['position',pos,3],['uv',uv,2],['role',role,2]])geo.setAttribute(name,new T.Float32BufferAttribute(data,n));
 geo.setIndex(idx);geo.computeVertexNormals();geo.computeBoundingSphere();geo.boundingSphere.radius=geo.boundingSphere.radius*1.6+4;
 const mat=new T.ShaderMaterial({uniforms:{snarlClock:ctx.time,snarlSwell:surge.swell,snarlHeat:surge.heat},transparent:true,side:T.FrontSide,depthWrite:false,
   blending:T.AdditiveBlending,forceSinglePass:true,
   vertexShader:`uniform float snarlClock,snarlSwell,snarlHeat;
     attribute vec2 role;
     varying vec2 params;
     varying vec2 course;
     varying float side;
     void main(){
       vec3 p=position;
       float t=snarlClock;
       // A slow twist about the vertical. It dies away at each fixed socket.
       float ang=.26*sin(.41*t)+.125*sin(t*.64+1.43);
       ang*=smoothstep(12.,81.,p.y);
       p.xz=mat2(cos(ang),sin(ang),-sin(ang),cos(ang))*p.xz;
       float wave=sin(t*1.4-p.y*.086);
       p.y+=1.53*wave*smoothstep(14.,72.,p.y);
       // Under the Spectator's gaze the knot swells about its own middle.
       // The lower ends of the strands stay in their sockets.
       float loose=smoothstep(14.,70.,position.y);
       p=mix(p,vec3(0.,100.,0.)+(p-vec3(0.,100.,0.))*snarlSwell,loose);
       p+=loose*snarlHeat*.85*sin(position.yzx*.31+t*vec3(23.,29.,19.));
       vec4 view=modelViewMatrix*vec4(p,1.);
       side=abs(dot(normalize(normalMatrix*normal),normalize(view.xyz)));
       params=role;course=uv;
       gl_Position=projectionMatrix*view;
     }`,
   fragmentShader:`uniform float snarlClock,snarlHeat;
     varying vec2 params;varying vec2 course;varying float side;
     void main(){
       float p=course.y,a=params.x,t=snarlClock;
       float u=params.y+2.*p-t*.088;
       vec3 ink=.48+.46*cos(6.2831853*(u+vec3(.05,.38,.7)));
       vec3 hue=mix(ink*ink,vec3(.01,.21,.84),.12);
       float arc=pow(.5+.5*cos(31.41592654*p-4.21*t+params.y*6.283),5.);
       float bright=smoothstep(.27,.91,side);
       float crest=.14+.33*arc+.42*bright;
       if(a<.5)crest*=.52+.36*smoothstep(.08,.91,p)+.19*arc;
       gl_FragColor=vec4((hue+.26*arc+.065*bright)*(1.21+.42*snarlHeat),min(1.,crest*(1.+.12*snarlHeat)));
     }`});
 const strands=placeMesh(g,geo,mat,'Wound in the Snarl',false);
 strands.renderOrder=4;
 lum.push([0,100,0,39,0x9264eb,.59]);
 halos(g,'Field strength',lum,ctx.scale,1);
}

function observation(g,ctx,oak,m,trim,lights,i){
 const a=pi*.5-.5-i*TAU/3,[x,,z]=polar(a,66,0),p=oak.at(x,0,z,a),
       steel=m.at(x,0,z,a),d=trim.at(x,0,z,a),l=lights.at(x,0,z,a);
 const floor=([x,,z])=>ctx.heightAt(g.position.x+x,g.position.z+z)-g.position.y;
 const ground=floor(p.p(0,0,0)),top=ground+64+18*i;
 const legs=[-5.36,5.36],feet=[];
 // Each leg is independently bedded in the wrung valley floor.
 for(const s of legs)for(const w of legs){
   const y=floor(p.p(s,0,w));feet.push(y);
   p.block(teak,s,(y+top-3.47)*.5,w,1.64,top-y+3.47,1.78);
   steel.block(plate,s,y-.33,w,2.96,6.88,2.97);
   steel.block(brass,s,y+2.71,w,3.19,.78,3.19);
   p.block(0xb27849,s,top+1.92,w,1.28,4.62,1.29);
   d.cap(brass,s,top+4.73,w,1.16,1.62,6,.21);
 }
 const start=Math.max(...feet)+5.6;
 const levels=4,interval=(top-start)/levels;
 for(let j=0;j<=levels;j++){
   const h=start+interval*j;
   if(j===0)p.block(0x925e40,0,h-.6,0,13.25,1.1,13.41);
   else{
     for(const side of [-1,1])p.block(0x925e40,side*4.45,h-.6,0,4.43,1.1,13.41);
     p.block(0x855137,0,h-.6,j%2?5.48:-5.48,4.54,1.1,2.55);
   }
   for(const s of legs){
     p.block(carbon,s,h-1.18,0,2.08,1.08,14.2);
     p.block(cast,0,h-1.19,s,14.18,1.19,2.1);
     for(const w of legs)steel.post(brass,s,h,w,1.38,.67,6);
     if(j<levels){
       for(const f of [-1,1]){
         p.beam(f>0?0x915f3b:0x6d4939,[s+Math.sign(s)*.44*f,h+.4,f*4.89],[s+Math.sign(s)*.44*f,h+interval-1.61,-f*4.89],.5,.88);
         p.beam(0x97663e,[-f*4.98,h+.22,s+Math.sign(s)*f*.44],[f*4.98,h+interval-1.14,s+Math.sign(s)*f*.44],.63,.68);
       }
     }
   }
   if(j<levels){
     const t=j%2?1:-1;
     for(const side of [-1,1]){
       p.beam(0xc58c5b,[side*1.7,h,-4*t],[1.7*side,h+interval,4*t],.48,.68);
     }
     for(let k=0;k<9;k++)d.block(0x906240,0,h+k*interval/9,lerp(-4,4,k/9)*t,3.82,.46,1.03);
   }
 }
 for(let j=0;j<16;j++){
   const u=-6-j*2.21;
   p.block(j%2?0x946247:0x78513d,0,top+.09,u,7.39,.91,2.16);
   d.block(0xb6814a,0,top+.58,u,.61,.068,2.03);
 }
 for(const s of [-1,1]){
   p.block(teak,s*2.41,top-1.04,-20.49,1.37,1.73,39.79);
   p.beam(teak,[s*3.49,top-interval-1,-5.32],[s*2.26,top-1,-23.31],1.12,1.31);
   p.beam(plate,[s*5.42,top-interval,-5.38],[s*3.34,top-interval-1,-5.32],1.16,1.16);
   p.block(plate,s*3.11,top+3.48,-22.77,.52,.55,35.97);
   for(let j=0;j<7;j++){
     const v=-6.18-j*5.64;
     p.post(teak,s*3.12,top+1.44,v,.45,4.26,5);
     d.post(brass,s*3.12,top+3.51,v,.64,.44,5);
   }
   p.block(0x856148,s*5.33,top+3.23,0,.73,.67,11);
   p.block(plate,s*3.2,top+6.33,-36.71,.57,12.44,.59);
   // A tension cable ties the sight ring to the observation tower.
   trim.cane(q.night,[d.p(s*3.21,top+12.45,-36.71),d.p(s*4.23,top+3.18,-20),d.p(s*5.34,top+4.39,1.73)],.15,.148,9,5);
 }
 steel.wheel(brass,0,top+8.92,-36.71,3.43,.42,16);
 l.wheel(i===1?0xed9eff:q.aqua,0,top+8.92,-36.71,2.87,.18,16);
 l.gem(i===0?0xffbf68:0x92ffff,0,top+8.92,-36.71,.79,1.29,.82);
 steel.gem(brass,0,top+8.92,-36.71,1.02,1.55,.29);
 for(let k=0;k<12;k++){
   const t=k*TAU/12;
   d.rod(q.light,[cos(t)*2.69,top+8.92+sin(t)*2.69,-36.71],[cos(t)*4.01,top+8.92+sin(t)*4.01,-36.71],.128,4);
 }
 // Small log desk and an independent lamp on the outer landing.
 p.block(teak,-1.73,top+1.86,3.52,4.87,3.36,2.21);
 d.block(q.paper,-1.31,top+3.61,3.41,2.39,.15,1.69,.15);
 steel.block(plate,1.18,top+2.3,4,.41,5.06,.42);
 l.gem(0xffcc77,1.18,top+5.23,4,.64,1.27,.61);
}

export function snarl(g,ctx){
 const near=closeWork(g,ctx,626),oak=new Garden(g,'Observation gantries','wood',true),
       m=new Garden(g,'Inscribed stone','stone',true),fine=new Garden(near,'Sighting rings and teeth','stone'),
       lights=new Garden(g,'Station marks','light');
 m.drum(0x1d3b46,0,-.24,0,34.13,4.03,36);
 m.drum(0x264856,0,1.67,0,30.94,1.06,36);
 for(let j=0;j<24;j++){
   const a=j*TAU/24;
   const s=m.at(...polar(a,32.15,0),a);
   s.block(j%4?0xb1c3b8:q.stone,0,.24,0,8.24,4.82,4.88);
   s.block(q.gold,0,2.64,0,3.04,.46,3.61);
 }
 for(let i=0;i<6;i++){
   const a=pi/6+i*TAU/6;
   const k=m.at(...polar(a,26.56,0),a);
   k.post(q.night,0,2.88,0,4.67,2.42,8);k.post(brass,0,4.09,0,4.21,.58,8);
   quartz(m,k.p(0,4.39,0),k.p(0,14.61,0),2.63,0x167890,i%2?0x8ae2f2:q.lime,6);
   lights.gem(i%2?0x60ffdb:0x96d6ff,...k.p(0,13.41,0),1.42,2.48,1.46);
   fine.beam(q.light,k.p(0,2.28,-5),k.p(0,2.28,-18),.41,.33);
 }
 for(const r of [9,19,30.7]){
   ring(m,q.night,0,2.63,0,r,1.63,.97,48);
   ring(lights,q.aqua,0,3.13,0,r,.51,.093,48);
 }
 for(let j=0;j<60;j++){
   const t=j*TAU/60;
   fine.at(...polar(t,19,0),t).block(j%5?0xdee9c8:q.gold,0,2.51,-1.18,.43,.23,j%5?1.32:3.11);
 }
 for(let i=0;i<3;i++)observation(g,ctx,oak,m,fine,lights,i);
 finish(near,m,oak,fine,lights);wound(g,ctx);
}

// One cut-corner stone for all sixteen moving platforms. Its face UVs still
// carry the original six number and figure puzzles from the site.
export function courseStone(materials,canvas){
 const tile=canvas(256,256,c=>{
   const rnd=seed(717);
   const wash=c.createLinearGradient(0,2,98,249);
   wash.addColorStop(0,'#254448');wash.addColorStop(.44,'#173539');wash.addColorStop(1,'#10212f');
   c.fillStyle=wash;c.fillRect(0,0,256,256);
   for(let j=0;j<2000;j++){
     c.fillStyle=j%2?'#74999624':'#264c491f';
     c.fillRect(rnd()*256,rnd()*256,.5+rnd()*2.1,rnd()*2);
   }
   for(const [inset,size,color] of [[0,16,'#8d7046'],[6,4,'#d6b470'],[11,5,'#253e3a'],[21,3,'#759b78']]){
     c.strokeStyle=color;c.lineWidth=size;c.strokeRect(inset,inset,256-2*inset,256-2*inset);
   }
   for(let i=0;i<4;i++){
     c.save();c.translate(128,128);c.rotate(i*pi/2);c.translate(-128,-128);
     c.fillStyle='#977343';c.beginPath();c.moveTo(0,0);c.lineTo(38,0);c.lineTo(38,12);c.lineTo(20,29);c.lineTo(12,38);c.lineTo(0,38);c.fill();
     c.fillStyle='#eace8a';c.beginPath();c.arc(15,15,6,0,TAU);c.fill();
     c.strokeStyle='#b59a52';c.lineWidth=2;c.beginPath();
     for(let k=0;k<9;k++){const x=55+18*k;c.moveTo(x,15);c.lineTo(x,k%2?21:25)}
     c.stroke();c.restore();
   }
 });
 for(const m of materials){m.map=tile;m.color.setHex(0xffffff);m.emissiveIntensity=1.3;m.roughness=.44}
 const box=new T.BoxGeometry(24,24,24,3,3,3),p=box.attributes.position,n=box.attributes.normal,uv=box.attributes.uv;
 const v=new T.Vector3(),d=new T.Vector3();
 const edge=t=>Math.abs(t)===12?Math.sign(t):0;
 const face=t=>t<.1?0:t>.9?1:t<.5?.043:.957;
 for(let i=0;i<p.count;i++){
   v.fromBufferAttribute(p,i);
   d.set(edge(v.x),edge(v.y),edge(v.z)).normalize();
   v.set(Math.sign(v.x)*10.95,Math.sign(v.y)*10.95,Math.sign(v.z)*10.95).addScaledVector(d,1.05);
   p.setXYZ(i,...v.toArray());n.setXYZ(i,...d.toArray());uv.setXY(i,face(uv.getX(i)),face(uv.getY(i)));
 }
 return box;
}

export function deathfall(g,ctx){
 const near=closeWork(g,ctx,722),m=new Garden(g,'Octagonal measure','stone',true),
       gold=new Garden(near,'Graduated brass','stone'),
       fire=new Garden(g,'Jade dials','light');
 for(let i=0;i<4;i++){
   const r=27-i*3.96;
   m.drum(i%2?q.ink:q.stone,0,1.73*i-2.73,0,r,11.76,8,0,pi/8);
   m.drum(q.gold,0,1.73*i+2.44,0,r+.05,.39,8,0,pi/8);
 }
 m.cone(0x143142,0,126.16,0,12.03,245,8,.675,pi/8);
 for(let j=0;j<7;j++){
   const y=20+36*j,r=13.27-.53*j;
   for(const s of [-1,1]){
     m.drum(q.gold,0,y+s*1.86,0,r+.57,1.39,8,0,pi/8);
     m.drum(q.stone,0,y+s*3.78,0,r+.32,2.48,8,0,pi/8);
   }
   m.drum(q.night,0,y,0,r+.27,2.51,8,0,pi/8);
   fire.drum(0x5feebb,0,y,0,r+.48,1.24,8,0,pi/8);
   for(let i=0;i<8;i++){
     const a=i*pi/4,k=m.at(...polar(a,r*.875,y),a),l=fire.at(...polar(a,r*.875,y),a);
     k.block(q.sea,0,0,.97,2.83,5.23,1.27);
     k.block(q.gold,0,0,1.76,2.45,2.45,.52,pi/4);
     l.gem(q.lime,0,0,2.09,1.04,1.34,.56);
     const t=a+pi/8;
     if(j!==6){
       const u=m.at(...polar(t,r,y),t);
       u.beam(q.edge,[0,4.74,-.78],[0,31.1,-1.29],1.63,1.46);
       u.block(q.gold,0,5.61,-.54,2.22,2.23,2.38);
       u.block(q.gold,0,30.41,-1,2.22,2.23,2.38);
       k.block(q.sea,0,18,-.58,5.21,24.66,1.78);
       gold.at(...polar(a,r*.875,y),a).block(q.gold,0,18,.38,.45,22.31,.34);
       for(let b=0;b<4;b++){
         const bit=(j+1)&(1<<b);
         if(bit)l.gem(b%2?q.aqua:q.lime,0,10+b*5,.63,1.36,1.97,.56);
         else k.gem(plate,0,10+b*5,.57,1.04,1.65,.61);
       }
     }
   }
 }
 m.cone(q.ink,0,248,0,22,-13,8,.41,pi/8);
 for(let i=0;i<8;i++){
   const a=i*pi/4,k=m.at(0,0,0,a);
   k.beam(q.stone,[0,240,9],[0,254,20],2.71,2.39);
   k.post(q.paper,0,256,18,1.66,5.75,8);
   k.gem(q.gold,0,259.46,18,1.37,2.9,1.33);
 }
 m.drum(q.stone,0,254.43,0,22.56,2.91,16);
 m.drum(q.gold,0,255.39,0,22.77,.69,16);
 m.drum(q.night,0,256.06,0,18.26,.51,16);
 ring(fire,0x71ecc6,0,256.43,0,14,.88,.36,28);
 for(let i=0;i<20;i++){
   const t=i*TAU/20;
   gold.at(...polar(t,14,256.61),t).block(q.light,0,0,0,.56,.49,3.04);
 }
 m.hoop(q.gold,0,271,0,12.82,.79,.29,0,28);
 m.hoop(q.edge,0,271,0,11.43,.41,-.82,.43,28);
 fire.gem(0x51fda1,0,272,0,7.16,9.93,7.16);
 for(let i=0;i<4;i++){
   const a=pi*.5*i;
   quartz(m,polar(a,7.2,268),polar(a,6.51,275),1.39,q.ink,q.lime);
 }
 finish(near,m,fire,gold);
}
