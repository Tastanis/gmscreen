import * as T from 'three';
import {layer,workshop,tau,lights,night,nearby,point} from './campus-craft.js';
import {mist} from './flow-craft.js';
import {rng} from './civic-plan.js';

// A tesseract in two independent planes, projected from 4D down to 3D.
// The same 32 edges remain joined while the inner cube turns inside out.
export function tesseract(t,out){
 const a=.269*t,b=t*.184;
 for(let i=0;i<16;i++){
   const x=(i&1)?1:-1,y=(i&2)?1:-1,z=(i&4)?1:-1,w=(i&8)?1:-1;
   const W=w*Math.cos(a)-x*Math.sin(a),k=1.46/(3.17-W);
   out[3*i]=(w*Math.sin(a)+x*Math.cos(a))*k;
   out[3*i+1]=(y*Math.cos(b)-z*Math.sin(b))*k;
   out[3*i+2]=(y*Math.sin(b)+z*Math.cos(b))*k;
 }
}
function fourSpace(root,time){
 const edge=[],cols=[],pos=new T.BufferAttribute(new Float32Array(48),3).setUsage(T.DynamicDrawUsage);
 for(let i=0;i<16;i++){
   for(let j=1;j<16;j*=2)if(!(i&j))edge.push(i,i|j);
   cols.push(...new T.Color(i&8?0x76fff0:0xe6c4ff).toArray());
 }
 const g=new T.BufferGeometry();g.setAttribute('position',pos);g.setAttribute('color',new T.Float32BufferAttribute(cols,3));g.setIndex(edge);
 const lines=new T.LineSegments(g,new T.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
 lines.raycast=()=>{};lines.frustumCulled=false;root.add(lines);
 const stars=lights(root,Array.from({length:16},(_,i)=>[0,0,0 , .173,i&8?0x7fffee:0xf3c5ff,3.38]),time,.36,1660,.025);
 stars.geometry.setAttribute('position',pos);stars.frustumCulled=false;
 return t=>{tesseract(t,pos.array);pos.needsUpdate=true;lines.material.opacity=.38+.44*night.value;root.rotation.y=.146*t};
}
// The western garden and eastern court carry paired constellations; at
// night the stars trace the branches of a recursively subdivided triangle.
function garden(root,time,seed,hue){
 const w=workshop(root,'Branching star chart'),pos=[],dust=[],rnd=rng(seed);
 function draw(a,b,c,n){
   if(n>0){
    const ab=a.clone().lerp(b,.5),ac=a.clone().lerp(c,.5),bc=b.clone().lerp(c,.5);
    draw(a,ab,ac,n-1);draw(ab,b,bc,n-1);draw(ac,bc,c,n-1);
   }else {
    const p=a.toArray(),q=b.toArray(),r=c.toArray();
    for(const [u,v] of [[p,q],[q,r],[r,p]])w.bar(hue,u,v,.161,.161,4,'lamp');
    w.bead(hue,...p,.57,.57,.57,0,'lamp');pos.push([...p,6.52,hue,1.87]);
   }
 }
 for(let j=0;j<3;j++){
   const polar=k=>point(29*Math.cos(tau*k/3),-15,29*Math.sin(tau*k/3));
   draw(polar(j),polar(j+1),point(0,33,0),2);
 }
 for(let i=0;i<42;i++){
   const a=tau*rnd(),r=16+rnd()*27;
   dust.push([Math.cos(a)*r,-29+24*rnd(),Math.sin(a)*r,hue]);
 }
 w.finish().traverse(o=>{if(o.material){o.material.transparent=true;o.material.depthWrite=false;o.material.blending=T.AdditiveBlending}});
 lights(root,pos,time,0,1650,.046);
 mist(root,dust,time,{height:64,spread:5,drift:.3,size:1.37,speed:.071,lit:1,opacity:.11,nightGain:.86});
}
export function nightMath({scene,camera,things,anim,time}){
 const find=name=>things.find(t=>t.name===name);
 const t=find('Torus Hall');t.view=785;t.vantage={offset:[0,193,0],angle:.36,tilt:.39};
 const chart=layer(scene,'Quandrix • observatory',[0,0,0]);
 const court=find('Tesseract Commons');
 const poly=layer(scene,'Fourth projection',[court.x,court.group.position.y+151,court.z]);
 poly.scale.setScalar(35);
 const morph=fourSpace(poly,time);
 nearby(poly,camera,anim,55,1430,(t,dt,d)=>{morph(t);poly.position.y=court.group.position.y+151+5*Math.sin(.54*t)});
 const pairs=[];
 for(const [j,name] of ['Arithmodrome','Cultivarium','Mobius Cloister','Crystal Pavilion Hedgemaze'].entries()){
   const p=find(name);if(!p)continue;
   const group=layer(chart,name+' • sky',[p.x,p.group.position.y+[163,149,114,119][j],p.z]);
   garden(group,time,j+12,[0x96efe8,0x95feda,0xaeafff,0xb2fdff][j]);
   const mt=[];group.traverse(o=>{if(o.isMesh)mt.push(o.material)});
   pairs.push({group,mt,j,base:group.position.y});
 }
 const light=layer(scene,'Helix • Torus Hall',[t.x,t.group.position.y,t.z]);
 const paths=[],samples=[],rnd=rng(732);
 for(let j=0;j<3;j++)for(let i=0;i<53;i++){
   const f=i/52,a=tau*(j/3+f*.684),r=188+4*Math.sin(i*.41+j);
   paths.push([Math.cos(a)*r,91+f*164,Math.sin(a)*r,5.2,(j===2)?0xc5a2ff:0x64f2ff,1.31]);
 }
 for(let i=0;i<155;i++){
   const angle=tau*rnd(),r=123+rnd()*85;
   samples.push([Math.cos(angle)*r,65+rnd()*64,Math.sin(angle)*r,0x7eefff]);
 }
 lights(light,paths,time,.028,2000,.08);
 mist(light,samples,time,{height:87,spread:6,size:2.22,speed:.09,drift:3,opacity:.19,lit:1,nightGain:.84});
 anim.push(t=>{
   const dark=night.value;
   chart.visible=dark>.18;
   if(chart.visible)for(const {group,mt,j,base} of pairs){
     group.visible=group.position.distanceToSquared(camera.position)<1640**2;
     if(!group.visible)continue;
     group.rotation.y=t*(.14-.014*j)+j;
     group.position.y=base+5*Math.sin(.54*t+j);
     group.scale.setScalar(.32+.54*dark);
     for(const m of mt)m.opacity=.64*dark;
   }
   light.visible=dark>.12&&light.position.distanceToSquared(camera.position)<2180**2;
   light.rotation.y=-.096*t;
 });
}
