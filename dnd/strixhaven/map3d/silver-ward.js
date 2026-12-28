import {ornamental} from './silver-arbor.js?streets=2';
import {formalGarden} from './silver-garden.js';
import {avenues} from './silver-avenues.js';
import {courts} from './silver-courts.js';
import {streetMesh,lamps as roadsideLamps} from './silver-roads.js';
import * as T from 'three';
import {world,walks,plazas,routes,parcels,buildLots,boundary,YAW,GRADE,rng} from './civic-plan.js';
import {workshop,layer,lights,pools,nearby,tau,night} from './campus-craft.js';

const colorOf=d=>d<0?0xbc82ff:0xfff1b9;
const brass=0xb08849, gold=0xe4b86b, obsidian=0x25223b, pale=0xdad0b0;

// A single illuminated manuscript of the city floor. All streets are stroked
// together, kerbs first, so no caps or trim cross an intersection.
function pave(group,sites,houses,renderer){
 const resolution=renderer.capabilities.maxTextureSize>=2048?2:1;
 const sheet=document.createElement('canvas');sheet.width=1024*resolution;sheet.height=704*resolution;
 const g=sheet.getContext('2d',{alpha:false,willReadFrequently:true}), random=rng(558);   // read back below for its grain: painted on the card, the page would stand still until the card had got to it
 g.scale(resolution,resolution);g.translate(512,352);g.lineJoin='round';g.lineCap='round';
 const line=(a,b,w,c)=>{g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke()};
 function circle(x,z,r,col,w=0){
   g.beginPath();g.arc(x,z,r,0,tau);
   if(w){g.lineWidth=w;g.strokeStyle=col;g.stroke()}else{g.fillStyle=col;g.fill()}
 }
 function blocks(x,z,w,h,palette,rw,rh){
   g.fillStyle=palette[0];g.fillRect(x,z,w,h);
   for(let a=z,j=0;a<z+h;a+=rh,j++)for(let b=x-(j%2)*rw*.5;b<x+w;b+=rw){
     g.fillStyle=palette[1+Math.floor(random()*(palette.length-1))];
     g.fillRect(b+.18,a+.18,rw-.31,rh-.31);
     g.fillStyle='rgba(255,243,200,.095)';g.fillRect(b+.18,a+.18,rw-.36,.44);
   }
 }
 blocks(-512,-354,1024,714,['#333045','#423d55','#47425a','#454159','#4c465b'],8,5.8);
 g.save();g.beginPath();g.rect(0,-354,512,710);g.clip();
 blocks(-8,-354,530,714,['#a99273','#d5c4ac','#d3c4ae','#cbbca6','#d9cbb2'],8,5.8);g.restore();
 function seal(x,z,r,inverted=false){
   g.save();g.translate(x,z);
   const dark=x<0||inverted,mid=dark?'#39334f':'#dfd0b1',accent=dark?'#cfb0de':'#785c44',ink=dark?'#24223a':'#ab9279';
   circle(0,0,r,ink);circle(0,0,r*.93,mid);circle(0,0,r*.98,'#caa66b',1.2);
   for(let j=0;j<24;j++){
     g.rotate(tau/24);line([0,r*.83],[0,r*.93],.68,accent);
     g.fillStyle=j%3?'#9e8056':accent;
     g.beginPath();g.moveTo(0,0);g.lineTo(-r*.075,r*.25);g.lineTo(0,r*(j%3?.51:.78));g.lineTo(r*.035,r*.24);g.closePath();g.fill();
   }
   for(const k of [.84,.59,.25])circle(0,0,k*r,accent,.84);
   circle(0,0,r*.15,'#b99451');circle(0,0,r*.096,ink);
   g.restore();
 }
 // Shadow under the eaves and the fitted stone aprons under the larger lots.
 for(const {u,v,r} of houses){
   g.fillStyle='rgba(20,14,24,.23)';g.fillRect(u-r-1,v-r-1,r*2+2,r*2+2);
   g.fillStyle='rgba(20,15,20,.24)';g.fillRect(u-r*.94,v-r*.94,r*1.88,r*1.88);
 }
 for(const [name,[x,z,a]] of Object.entries(parcels)){
   if(!sites[name]||name==='Grandloft Hall')continue;
   const [l,n,r,s]=sites[name].bounds;
   g.save();g.translate(x,z);g.rotate(-a*Math.PI/180);
   g.fillStyle=x<0?'#322d46':'#b6a284';g.fillRect(l-4,n-4,r-l+8,s-n+8);
   g.strokeStyle='#c7a15e';g.lineWidth=.85;g.strokeRect(l-3,n-3,r-l+6,s-n+6);
   g.restore();
 }
 // Tessellated round library forecourt with a split sun.
 for(let i=0;i<48;i++){
   const a=i*tau/48;
   g.fillStyle=(i<12||i>=36)?(i%2?'#d9c8aa':'#e4d6b7'):(i%2?'#554962':'#494059');
   g.beginPath();g.moveTo(0,0);g.arc(0,0,152,a,a+tau/48+.001);g.closePath();g.fill();
 }
 circle(0,0,143,'#ba9758',1.8);circle(0,0,147,'#dfbf79',.7);
 for(const step of [0,1,2,3]){
  for(const {a,b,width:w,type} of routes){
   if(type==='door')continue;
   const u=(a[0]+b[0])/2,main=type==='spine'||type==='approach',dark=u<0,trans=a[0]<0&&b[0]>0;
   const tone=trans?g.createLinearGradient(-12,0,12,0):null;
   if(tone){tone.addColorStop(0,'#90829b');tone.addColorStop(1,'#aa8b6a')}
   if(step===0)line(a,b,w+2.5,'#312b3c');
   if(step===1)line(a,b,w+1,main?'#e5be74':'#b7965d');
   if(step===2)line(a,b,w-1.25,dark?'#60536f':'#705a50');
   if(step===3)line(a,b,w-3.4,tone||(main?(dark?'#4f4365':'#f1e5c8'):dark?'#837794':'#ab9076'));
  }
 }
 for(const {a,b,width:w,type} of routes){
   const dark=a[0]+b[0]<0,len=Math.hypot(b[0]-a[0],b[1]-a[1]);
   g.save();g.translate(...a);g.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]));
   if(type==='door'){
     // Short entries stop at the threshold; the tenements and Inkfall have through alleys.
     const trim=(a[0]===-235||a[0]===-234)?13:0;
     line([trim,0],[len<18?len:len-10,0],w,dark?'#635874':'#bda885');
     for(const side of [-1,1])line([trim,side*w*.44],[len<18?len:len-10,side*w*.44],.9,'#c9a769');
   }
   if(type==='approach'){
     for(const sign of [-1,1])line([0,sign*w*.216],[len,sign*w*.216],w*.432,sign>0?'#453959':'#efe2cd');
     line([0,0],[len,0],1.2,'#d9af58');
     for(let j=15;j<len;j+=30){
       for(const sign of [-1,1]){
         line([j-8,0],[j,sign*4],1,'#d9af58');
         line([j,sign*4],[j+8,0],1,'#d9af58');
       }
     }
   }
   for(let j=5;j<len;j+=4.5){
     line([j,2-w/2],[j,w/2-2],.42,'rgba(34,22,26,.32)');
     if(type==='approach'||type==='spine')line([j-3,0],[j-.5,0],.65,'#c69c4c');
   }
   g.restore();
 }
 for(const [u,v,r] of plazas)seal(u,v,r,u===0);
 for(const side of [-1,1])for(const [u,v] of [[154,-155],[317,-155],[154,190],[317,190],[317,92],[317,-91],[154,-292],[71,248],[237,248]]){
   seal(side*u,v,11);
 }
 // Small irregular mineral grains keep the stone legible up close.
 const bits=g.getImageData(0,0,sheet.width,sheet.height);
 for(let i=0;i<bits.data.length;i+=4){const a=(random()-.5)*13;for(let j=0;j<3;j++)bits.data[i+j]+=a}
 g.putImageData(bits,0,0);
 const tex=new T.CanvasTexture(sheet);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 const geo=new T.BufferGeometry(),pos=[],uv=[],indices=[];
 for(const [u,v] of boundary){pos.push(u,.085,v);uv.push(u/1024+.5,.5-v/704)}
 for(let i=2;i<boundary.length;i++)indices.push(0,i,i-1);
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();
 const floor=new T.Mesh(geo,new T.MeshStandardMaterial({map:tex,roughness:.58,metalness:.08}));
 floor.material.onBeforeCompile=sh=>{
    sh.vertexShader='varying vec2 sqP;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nsqP=position.xz;');
    sh.fragmentShader='varying vec2 sqP;\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    // Fine-grained dressed pavers converge to the hand-drawn street texture at distance.
    vec2 block=sqP/vec2(4.5,2.85);block.x+=.5*mod(floor(block.y),2.);
    vec2 seam=abs(fract(block)-.5)*2.;
    float edge=1.-max(seam.x,seam.y);
    float fade=1.-smoothstep(.24,1.35,length(fwidth(sqP)));
    float grain=fract(sin(dot(floor(block),vec2(17.73,136.73)))*35463.3);
    diffuseColor.rgb*=1.+fade*((grain-.5)*.14-.27*(1.-smoothstep(.0,.068,edge))+.09*smoothstep(.065,.1,edge)*(1.-smoothstep(.1,.17,edge)));
    `);
 };
 floor.raycast=()=>{};floor.receiveShadow=true;floor.name='Inlaid paving • all wards';group.add(floor);
}

// Recessed masonry, pointed traceries and gold-capped octagonal sentry towers.
// A literal break in the parapet receives the existing two-tower gate.
function rampart(group,lamps,halos){
 const {bar,box,cyl,bead,finish}=workshop(group,'Silverquill • curtain and spires');
 const stone=0x433d54, slate=0x34304a, bone=0xb2a292;
 function turret(x,z,major){
   const r=major?14:10,h=major?56:43,clr=colorOf(x);
   cyl(obsidian,x,h/2,z,r,r,h);
   cyl(stone,x,3,z,r*1.24,r,6);
   cyl(stone,x,h-4,z,r,r*1.25,6);
   for(const [y,w] of [[8,1.04],[h-9,1.06],[h-2,1.29],[h+1,1.24]])cyl(brass,x,y,z,r*w,r*w,1,8,0,'metal');
   cyl(slate,x,h,z,r*1.21,r*1.21,3);
   cyl(0x1f2037,x,h+r*1.28,z,r*1.31,0,r*2.5);
   for(let i=0;i<8;i++){
     const a=tau*i/8,s=Math.sin(a),c=Math.cos(a),dx=r*s,dz=r*c;
     bar(brass,[x+1.31*dx,h+1,z+1.31*dz],[x,h+r*2.54,z],.32,.32,5,'metal');
     const angle=a+Math.PI/8,u=Math.sin(angle)*r*.932,v=Math.cos(angle)*r*.932;
     box(bone,x+u,h-15,z+v,2.4,9,1.15,angle);
     box(clr,x+u*1.04,h-15,z+v,1.18,7,1.2,angle,'lamp');
   }
   cyl(gold,x,h+2.61*r,z,1.4,0,11,6);
   bead(clr,x,h+2.54*r,z,1.5,2.7,1.5,0,'lamp');
   lamps.push([x,h+2.54*r,z,14,clr,1.85]);
 }
 function span([x,z],[u,v]){
   const len=Math.hypot(u-x,v-z),a=Math.atan2(z-v,u-x),ux=(u-x)/len,uz=(v-z)/len;
   const pt=(s,h,d=0)=>[x+s*ux-uz*d,h,z+s*uz+ux*d];
   const run=(s,y,w,h,d,c,f)=>box(c,...pt(s,y),w,h,d,a,f);
   const count=Math.max(1,Math.round(len/91)),pitch=len/count;
   for(let j=0;j<count;j++){
     const m=(j+.5)*pitch,side=x+m*ux,light=colorOf(side);
     if(j>0)turret(...[pt(j*pitch,0)[0],pt(j*pitch,0)[2]],false);
     run(m,14,pitch+.25,31,10,stone);
     for(const [y,w,h,c] of [[2,14,5,slate],[6,11.8,1.5,bone],[25.5,11,1.5,obsidian],[28,12,2,brass],[30,14,2.1,obsidian],[32,12.8,2,stone]])run(m,y,pitch+.24,h,w,c);
     run(m,29,pitch+.2,.72,13,light,'lamp');
     const bays=Math.max(3,Math.round(pitch/16)),w=pitch/bays;
     for(let k=0;k<bays;k++){
       const t=j*pitch+k*w;
       run(t,17,2.5,24,12,slate);
       run(t,34,5.1,5,11.6,stone);
       run(t,36.6,5.4,.6,12,brass,'metal');
       for(const f of [-1,1]){
         box(obsidian,...pt(t+w/2,15,5*f),w-4,15,.34,a);
         for(const s of [-1,1])bar(bone,pt(t+w/2,24,5.22*f),pt(t+w/2+s*(w/2-2),19,5.22*f),.58,.58,5);
         box(light,...pt(t+w/2,16.4,5.25*f),.93,7,.4,a,'lamp');
       }
     }
   }
 }
 for(let j=0;j<boundary.length;j++){
   const p=boundary[j],q=boundary[(j+1)%boundary.length];
   if(p[1]===348&&q[1]===348){span(p,[75,348]);span([-75,348],q)}
   else span(p,q);
   turret(...p,true);
 }
 finish();
}
function streets(group,lamps,halos,anim,camera,time){
 const {box,bar,cyl,bead,band,finish}=workshop(group,'Lamplighters and quill gardens');
 function lamp(x,z,k,side){
   const bright=(side??x)>0,c=bright?0xfff8d3:0xb574ff;
   const stem=bright?brass:obsidian;
   cyl(stem,x,1.1*k,z,1.52*k,1*k,2.2*k);
   cyl(stem,x,6.7*k,z,.61*k,.39*k,10.5*k,6);
   for(const y of [2.3,10.5,14.5])cyl(gold,x,y*k,z,1.16*k,1.16*k,.48*k,6,0,'metal');
   bead(c,x,12.5*k,z,1.03*k,2.46*k,1.03*k,0,'lamp',1);
   cyl(stem,x,15.7*k,z,1.46*k,0,2.9*k,6);
   for(const d of [-1,1])bar(brass,[x+1.34*d*k,12*k,z],[x+.56*d*k,15.8*k,z],.19*k);
   if(k>1.1){
     band(gold,x,12.9*k,z,2.6*k,.22,[0,Math.PI/2,0],'metal',18);
     for(const d of [-1,1]){
       bar(stem,[x,8*k,z],[x,12*k,z+4.1*k*d],.4*k,.21*k);
       bead(c,x,12.1*k,z+4.1*k*d,.49*k,1.42*k,.49*k,0,'lamp');
     }
   }
   lamps.push([x,12.5*k,z,k*15,c,k>1.1?2.45:1.65]);halos.push([x,.255,z,24*k,26*k,c,bright?.39:.61]);
 }
 for(const side of [-1,1]){
   for(const u of [144,165,306,328])for(const v of [-144,178])lamp(side*u,v,.87,side);
   for(const v of [-276,-204,-128,-59,53,136,207,269])lamp(side*307,v,.84,side);
   for(const v of [-281,-168,207,284])lamp(side*14,v,1.03,side);
   for(const v of [283,307,331])lamp(side*22,v,1.2,side);
   // Tall feather-like gilt leaves and a small reflecting pool flank the entrance.
   for(const [x,z,r] of [[side*47,215,8.2],[side*46,257,7],[side*38,-193,6]]){
     cyl(side<0?obsidian:pale,x,.81,z,r*1.14,r,1.46,12);
     cyl(brass,x,1.63,z,r,r,.43,12,0,'metal');
     cyl(side<0?0x5d398b:0x96c3c4,x,1.88,z,r*.93,r*.93,.28,12);
     for(let j=0;j<7;j++){
       const a=j*tau/7;
       bead(side<0?0x6f6781:0xf1ebd3,x+Math.cos(a)*2,6+j*.55,z+Math.sin(a)*2,1.9,6+j*.62,1.4,[0,-a,-.15-j*.03,'YXZ']);
       bar(brass,[x,2,z],[x+Math.cos(a)*4.3,10+j*1.23,z+Math.sin(a)*4.3],.38,.11,5);
     }
     lamp(x,z,1.47,side);
   }
 }
 // Living courts soften the empty corners of the circular plinth without
 // interrupting the approach. Silver saplings have curled brass tree guards.
 const rnd=rng(5319);
 for(const side of [-1,1]){
   for(const [u,v,n] of [[111,146,4],[112,-117,3],]){
     for(let j=0;j<n;j++){
       const x=side*(u+(j-(n-1)/2)*13),z=v+(v===146?10*Math.cos(j*.9):v===-117?-11*Math.sin(j*.93):0);
       if(Math.hypot(x,z)<144)continue;
       const r=5.35,h=17+8*rnd();
       cyl(side<0?0x6e657c:pale,x,.84,z,r,r-.25,1.52,10);
       cyl(0x3b362f,x,1.67,z,r-1,r-1,.43,10);
       band(brass,x,1.68,z,r-.44,.42,[Math.PI/2,0,0],'metal',10);
       ornamental(group,camera,anim,x,1.831,z,7.065,h,.51*j+.81*side,side<0?'dusk':'radiant');
       for(let k=0;k<4;k++){
         const a=k*tau/4+.38*j;
         const dx=x+2.76*Math.sin(a),dz=z+2.76*Math.cos(a);
         const light=h*(.441+.043*(k%2));
         bar(brass,[x,h*.46,z],[dx,light+1.681,dz],.064,.063,5,'metal');
         bar(brass,[dx,light+1.681,dz],[dx,light,dz],.044,.042,4,'metal');
         bead(colorOf(side),dx,light,dz,.397,.61,.396,0,'lamp');
       }
       lamps.push([x,h*.5,z,17,colorOf(side),.9]);
     }
   }
 }
 finish();
 lights(group,lamps,time,.57,2250);pools(group,halos,.16);
}

// One repeatable strip of banded limestone and a rosette for the junctions.
// Gutter pixels on both sides keep the two halves separate under mipmapping.
function inlaidStone(){
 const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=512;
 const c=canvas.getContext('2d',{willReadFrequently:true}),random=rng(28931);
 function fill(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
 function slab(x,y,w,h,colors){
   fill(x+1,y+1,w-2,h-2,colors[Math.floor(random()*colors.length)]);
   fill(x+1,y+1,w-2,1.6,'#ffe6be59');fill(x+1,y+1,1.5,h-2,'#ffe6be40');
   fill(x+1,y+h-2,w-2,1.4,'#3c293944');
 }
 function circle(r,color,w=0){
   c.beginPath();c.arc(0,0,r,0,tau);
   if(w){c.strokeStyle=color;c.lineWidth=w;c.stroke()}else{c.fillStyle=color;c.fill()}
 }
 function facet(points,color){
   c.beginPath();for(const pt of points)c.lineTo(...pt);c.closePath();c.fillStyle=color;c.fill();
 }
 function sun(n,r){
   for(let i=0;i<n;i++){
     const h=i%2?r*.77:r;
     facet([[-r*.15,0],[0,-h],[r*.15,0]],'#edca84');
     facet([[0,0],[0,-h],[r*.15,0]],'#a27043');
     c.rotate(tau/n);
   }
   circle(r*.16,'#724541');circle(r*.126,'#ffde8a');
 }
 // Each row is a half-bond offset from the next. Paired brass rules
 // run the length of the pavement on either side of the centre inlay.
 const rose=['#b39b91','#b8a199','#ad968c','#bca199','#ae938a','#b49a8f'];
 const kerb=['#685865','#756472','#6f5e68','#7b6469','#6c5d6e'];
 fill(0,0,512,512,'#66535a');
 for(let j=0;j<8;j++)for(let i=0;i<5;i++){
   slab(104+(i-j%2*.5)*76,j*64,76,64,rose);
 }
 for(let s=0;s<2;s++){
   c.save();if(s){c.translate(512,0);c.scale(-1,1)}
   fill(0,0,105,512,'#493e51');
   for(let j=0;j<8;j++)slab(32,j*64,44,64,kerb);
   fill(76,0,8,512,'#d9b275');fill(77,0,2,512,'#ffe3a5');
   fill(89,0,12,512,'#785d6c');fill(96,0,2,512,'#cba674');
   fill(245,0,12,512,'#7b6069');fill(248,0,2,512,'#ac8881');
   c.restore();
 }
 fill(254,0,4,512,'#d6ad67');
 for(const y of [128,384]){
   c.save();c.translate(256,y);c.rotate(Math.PI/4);
   fill(-18,-18,36,36,'#725767');fill(-15,-15,30,30,'#dbb86e');fill(-12,-12,24,24,'#725767');
   sun(4,11);c.restore();
 }
 fill(512,0,512,512,'#51455a');c.save();c.translate(768,256);
 circle(219,'#847079');circle(210,'#d8b373');circle(204,'#534154');
 for(let i=0;i<32;i++){
   c.beginPath();c.arc(0,0,187,.005,tau/32-.005);
   c.lineWidth=30;c.strokeStyle=i%2?'#a88c79':'#b79e8c';c.stroke();
   c.rotate(Math.PI/32);
   if(!(i%2))facet([[-6,-187],[0,-199],[6,-187],[0,-175]],'#f3cd85');
   c.rotate(Math.PI/32);
 }
 circle(164,'#d0a66c',4);circle(158,'#705965');circle(140,'#96766e',2);
 circle(95,'#c29a66',2);circle(86,'#573d55');circle(81,'#b6926a',3);
 c.rotate(Math.PI/4);sun(16,149);c.restore();
 const data=c.getImageData(0,0,1024,512);
 for(let i=0;i<data.data.length;i+=4){
   const k=(random()+random()-1)*21;
   for(let j=i;j<i+3;j++)data.data[j]+=k;
 }
 c.putImageData(data,0,0);
 const map=new T.CanvasTexture(canvas);map.wrapT=T.RepeatWrapping;
 map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;return map;
}

export function paveApproaches(scene,terrain,plants){
 // Terrain tiles share buffers. Clip once, before upload releases them.
 const {attributes:{position,normal},index}=terrain.children[0].geometry;
 const spans=terrain.children.map(({geometry:g})=>({...g.drawRange,box:g.boundingBox}));
 const {stone:{P,N,UV,I,procession},light}=streetMesh(position.array,normal.array,index.array,spans,plants);
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(P,3));
 geo.setAttribute('normal',new T.Float32BufferAttribute(N,3));
 geo.setAttribute('uv',new T.Float32BufferAttribute(UV,2));geo.setIndex(I);
 geo.setAttribute('procession',new T.Float32BufferAttribute(procession,1));
 const o=new T.Mesh(geo,new T.MeshStandardMaterial({map:inlaidStone(),roughness:.76,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}));
 // Only the brass inlay catches the last light along the approach.
 o.material.onBeforeCompile=s=>{
   s.uniforms.evening=night;
   s.vertexShader='attribute float procession; varying float mainWalk;\n'+s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n mainWalk=procession;');
   s.fragmentShader='varying float mainWalk; uniform float evening;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`
     #include <emissivemap_fragment>
     if(abs(mainWalk)>.5){
       float u=(vMapUv.x-.25)*mainWalk;
       float aa=clamp(fwidth(vMapUv.x)*.52,.002,.05);
       vec3 stone=mix(vec3(.079,.052,.124),vec3(.75,.69,.62),smoothstep(-aa,aa,u));
       float nib=abs(u)+abs(fract(vMapUv.y)-.5)*.36;
       float gilt=1.-smoothstep(.006,.012+aa,min(abs(u),abs(nib-.082)));
       diffuseColor.rgb=mix(diffuseColor.rgb,mix(stone*(.73+diffuseColor.r),vec3(.88,.56,.18),gilt),1.-smoothstep(.158,.18,abs(u)));
     }
     float gilding=smoothstep(.18,.39,diffuseColor.r-diffuseColor.b);
     float medallion=step(.5,vMapUv.x);
     totalEmissiveRadiance+=evening*gilding*vec3(.98,.57,.21)*(.044+medallion*.22);
   `);
 };
 o.name='Silverquill • public approaches';o.receiveShadow=true;o.raycast=()=>{};scene.add(o);
 // Premultiplied light adds amber on the pavement. The alpha channel
 // only darkens the contact patch beneath each planter or standard.
 const shade=new T.BufferGeometry();
 shade.setAttribute('position',new T.Float32BufferAttribute(light.P,3));
 shade.setAttribute('uv',new T.Float32BufferAttribute(light.UV,2));
 shade.setAttribute('lamp',new T.Float32BufferAttribute(light.source,1));
 shade.setIndex(light.I);
 const pools=new T.Mesh(shade,new T.ShaderMaterial({
   transparent:true,depthWrite:false,premultipliedAlpha:true,
   polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-3,
   uniforms:{dark:night},
   vertexShader:`attribute float lamp; varying vec3 uvw;
     void main(){uvw=vec3(uv,lamp);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec3 uvw;uniform float dark;
     void main(){
       float r=length(uvw.xy);
       float ao=uvw.z>.5?.64*(1.-smoothstep(.045,.23,r)):.72*(1.-smoothstep(.38,.94,r));
       float glow=uvw.z*dark*pow(max(0.,1.-r*r),3.)*.186;
       gl_FragColor=vec4(glow*vec3(1.,.625,.258),ao);
     }`
 }));
 pools.name='Silverquill • lantern pools and planting beds';pools.raycast=()=>{};pools.renderOrder=1;
 scene.add(pools);
}

function publicPaths(scene,heightAt,time){
 const lamps=[];
 const profile=[[1.44,-1.7],[1.44,.25],[1.74,.32],[1.74,.58],[1.25,.73],[1.04,1.56],
   [1.33,1.74],[1.33,1.97],[.71,2.43],[.56,2.51],[.39,7.55],[.68,7.72],[.69,8.05],
   [.41,8.27],[.61,8.69],[1.1,9.26],[1.1,9.47],[.71,9.54],[1.08,11.94],
   [1.41,12.04],[1.41,12.26],[1.15,12.4],[.38,13.47],[.25,13.97],[.4,14.14],[0,14.76]];
 const g=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),8);
 const metal=new T.MeshStandardMaterial({color:obsidian,flatShading:true,metalness:.29,roughness:.42});
 metal.onBeforeCompile=s=>{
   s.uniforms.evening=night;
   s.vertexShader='varying vec3 posLamp;\n'+s.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nposLamp=position;');
   s.fragmentShader='uniform float evening; varying vec3 posLamp;\n'+s.fragmentShader
    .replace('#include <color_fragment>',`#include <color_fragment>
      float y=posLamp.y;
      if(abs(y-.49)<.3||abs(y-1.8)<.22||abs(y-7.83)<.23||abs(y-9.38)<.18||abs(y-12.16)<.19||y>13.8)
        diffuseColor.rgb=vec3(.62,.35,.13);
      float a=atan(posLamp.z,posLamp.x+.0001);
      bool glass=abs(y-10.74)<1.2&&abs(sin(a*4.))>.135;
      if(glass)diffuseColor.rgb=vec3(1.,.78,.43);
    `).replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      if(glass)totalEmissiveRadiance+=vec3(1.,.60,.2)*(.38+evening*3.4);
    `);
 };
 const fixtures=new T.InstancedMesh(g,metal,roadsideLamps.length);
 roadsideLamps.forEach(([x,z],i)=>{
   const y=heightAt(x,z);
   fixtures.setMatrixAt(i,new T.Matrix4().makeTranslation(x,y,z));
   lamps.push([x,y+10.75,z,15.6,0xffc582,1.28]);
 });
 fixtures.name='Silverquill • verge lanterns';fixtures.raycast=()=>{};
 fixtures.receiveShadow=fixtures.castShadow=true;scene.add(fixtures);
 lights(scene,lamps,time,.26,2350);
}

export function raiseWard({scene,things,sites,camera,renderer,anim,time,heightAt,housing}){
 // Arrive over the public street, clear of the dome and corner towers.
 const entries={
   "Grandloft Hall":[536,-0.98,0.59,70],
   "Vellum Gargoyle Gate":[340,-0.498,0.44,57],
   "Vellum Gargoyle":[281,-1.15,0.335,62],
   "Dramatorium":[213,1.593,0.58,22],
   "Strixhaven Star":[134,1.21,0.405,23],
   "Ewfall Guardens":[244,0.52,0.853,5],
   "Clarentine's House":[104,0.695,0.344,11],
   "Annex of Addenda":[298,0.47,0.534,29],
   "Hecklebox Balcony":[130,2.631,0.51,11],
   "Whispertube Tenements":[211,2.601,0.584,25],
   "Duskwalk":[93,0.683,0.29,8],
   "Inkfall Streets":[153,-0.698,0.521,16],
   "Umbral Blade Loom":[225,-0.38,0.6,47],
   "Vainglory":[225,-1.106,0.821,24],
   "Spotlight Lance Plaza":[269,-0.47,0.43,47],
   "Illumination Hall":[294,-2.1,0.69,34],
   "Ray Promenade":[98,-2.208,0.323,8],
   "Clause Net Driftways":[234,-0.578,0.728,18],
   "Meterworks Stage":[281,-1.323,1.148,22],
   "Sealwright Foundry":[185,2.696,0.536,23],
   "Ashgrave Mannor":[332,-2.81,0.49,56],
   "Arbitration Steps":[242,-2.009,0.647,31],
   "Rose Stage":[358,-1.15,0.834,24],
   "Inkwell Lake":[464,0.328,1.011,22],
   "Damatha Inkfountains":[486,-0.386,0.716,18],
   "Inkling Hatchery Vats":[155,0.388,0.58,12],
   "Cold Anchor Stones":[240,0.277,0.54,40],
 };
 for(const t of things)if(t.campus==='Silverquill'&&entries[t.name]){
   const [distance,angle,tilt,y,x=0,z=0]=entries[t.name];
   t.nearView=16;t.view=distance;t.vantage={angle,tilt,offset:[x,y,z]};
 }
 const [cx,cz]=world(0,0),g=layer(scene,'Silverquill • the divided city',[cx,GRADE,cz],YAW);
 const {houses,reserved}=buildLots(sites);
 pave(g,sites,houses,renderer);
 const lamps=[],halos=[];
 rampart(g,lamps,halos);streets(g,lamps,halos,anim,camera,time);
 avenues(things,renderer,time);
 courts(g,{houses,reserved},lamps,time,camera,anim);
 publicPaths(scene,heightAt,time);
 formalGarden({things,renderer,anim,camera,time});
 housing(houses,[],GRADE+.12,scene,camera,renderer,anim,things.find(t=>t.name==='Clause Net Driftways'));
 g.userData.lots=houses;g.userData.reserved=reserved;
 return g;
}


// The glazing and metal catches use the same uniform at all three detail
// levels. No additional scene lights or per-building animation loops.
const prepared=new WeakSet();
export function illuminate(material){
 if(!material?.isMeshStandardMaterial||prepared.has(material))return;
 prepared.add(material);
 const n=material.name||'';
 const purple=/leaded-violet|violetGlass|^violet$|^voidGlass$/i.test(n);
 const white=/leaded-pearl|leaded-glass|^lens$|^amber$|leaded-amber/i.test(n);
 const rim=/^gilt$|^brass$|^steel$/i.test(n);
 if(!purple&&!white&&!rim)return;
 const paint=purple?'vec3(.45,.102,.97)':rim?'vec3(.091,.065,.049)':'vec3(.99,.758,.44)';
 const previous=material.onBeforeCompile;
 material.onBeforeCompile=function(shader,renderer){
   previous.call(this,shader,renderer);
   shader.uniforms.sqHour=night;
   shader.fragmentShader='uniform float sqHour;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',
   '#include <emissivemap_fragment>\ntotalEmissiveRadiance += '+paint+' * ('+(rim?'.012':'.065')+'+sqHour*'+(purple?'1.4':white?'1.2':'.65')+') * (.38+diffuseColor.g*1.4);');
 };
 material.customProgramCacheKey=()=>purple?'ink-light':rim?'night-edges':'sun-light';
 material.needsUpdate=true;
}
