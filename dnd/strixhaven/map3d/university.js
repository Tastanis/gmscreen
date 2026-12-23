import {coffeeSeat} from './campus-houses.js?dial=2';
import * as T from 'three';
import {tau,night,twilight,lights,pools,workshop,layer,nearby} from './campus-craft.js';
import {streams,mist} from './flow-craft.js';
import {rng} from './civic-plan.js';
const gilt=0xd09b48,glint=0xffdb86,ink=0x1f314b;
const around=(a,r,y)=>[Math.sin(a)*r,y,Math.cos(a)*r];

// The hall itself is a model (stonework.js). Above its lantern the five currents of the Snarl wind round the spire.
export function library(site,camera,anim,time){
 const crown=layer(site.group,'Biblioplex • the great reading rooms',[0,0,0]);
 crown.userData.keepHall=true;
 const spire=89.5,snarl=layer(crown,'Fivefold light',[0,spire,0]);
 const trace=workshop(snarl,'Five currents of the Snarl');
 for(let i=0;i<5;i++){
   const angle=i*tau/5,c=[0xffb773,0x73d6ff,0x91e9be,0xf4dda0,0xb99bff][i];
   const at=t=>around(angle+t*3.61,1.16+4.6*Math.sin(t*Math.PI),11.4*t-5.4);
   for(let j=0;j<24;j++)trace.bar(c,at(j/24),at((j+1)/24),.05+.08*Math.sin(j*Math.PI/24),undefined,5,'lamp');
   trace.bead(c,...at(.52),.34,.37,.34,0,'lamp',1);
 }
 trace.bead(0xfff6c9,0,5.6,0,.7,1.7,.7,0,'lamp',1);
 trace.finish();
 lights(snarl,[[0,5.6,0,22,0xffe9a6,2.85]],time,.61);
 nearby(crown,camera,anim,157,1770,t=>{
    crown.visible=!!site.hallModel;snarl.rotation.y=.35*t;snarl.position.y=spire+.276*Math.sin(t*1.76);
 });
 site.view=680;site.vantage={offset:[0,99,0],angle:.4,tilt:.40};
}

// Dawnbow. Mark each slab as it is built so the two streams of light
// converge on the kingstone and rise and fall with it.
export function dawnDial(bow,rd,blocks,time,camera,anim){
 const detail=layer(bow,'Dawnbow • meridian',[0,0,0]);
 const hand=workshop(detail,'Dawnbow • north star');
 for(const d of [-1,1]){
   for(const s of [-1,1]){
     const p=(x,y)=>[s*x,rd+y,(10.54+.022*y)*d];
     for(const [a,b] of [[p(0,26),p(11,6)],[p(11,6),p(0,-14)],[p(0,-14),p(6,-32)],[p(6,-32),p(0,-65)]]){
       hand.bar(gilt,a,b,1.05,.78,6,'metal');
     }
     hand.bar(gilt,p(0,7),p(9,7),1.43,.06,5,'metal');
   }
   hand.bar(glint,[0,rd-12,d*11.54],[0,rd+24,d*12.4],1.07,.37,7,'lamp');
   hand.bead(0x8bdbe5,0,rd+7,d*12.3,4.9,6.4,1.63,0,'lamp',1);
 }
 hand.finish();
 const list=[];
 for(const [x,y,z,th] of blocks)for(const s of [-1,1])list.push([x,y,z+s*th,30,0xffdc83,1]);
 const halos=lights(detail,list,time,.75,2300,.018);
 const col=halos.geometry.attributes.shade;
 const star=lights(detail,[[0,rd+7,13,104,0xffdf91,2.73],[0,rd+7,-13,104,0xffdf91,2.73]],time,.66,2900,.016);
 // A measured sweep on either side, with a pause at the crown.
 nearby(detail,camera,anim,551,2100,t=>{
   for(let i=0;i<blocks.length;i++){
     const [x,y]=blocks[i],q=t%19-7.4*Math.atan2(y,Math.abs(x));
     const k=.091+night.value*.29+2.42*Math.exp(-q*q*.81);
     for(const j of [2*i,2*i+1])col.setXYZ(j,k,k*(.68+.17*night.value),k*(.27+.69*night.value));
   }
   col.needsUpdate=true;
   star.material.uniforms.uDay.value=.4+Math.exp(-((t%19-11.8)**2)*.52);
 });
}

function commonsGarden(g,time,camera,anim){
 const par=layer(g,'Archway • fountain court',[0,0,0]);
 const w=workshop(par,'Founder’s garden'),spray=[],paths=[],lamps=[],foot=[],sub=rng(1167);
 const flower=(x,y,z,c)=>{
   const f=.4+.44*sub();
   w.bead(0x477147,x,y,z,1.13*f,.72*f,1.21*f,sub());
   for(let d=0;d<3;d++){
     const a=sub()*tau;
     w.bead(c,x+f*.64*Math.cos(a),y+f*(.4+.47*sub()),z+f*.69*Math.sin(a),f*.44,f*.45,f*.47,sub());
   }
 };
 const colours=[0xe3adbb,0xedbd50,0xb38de9,0xf18f61,0xffeee7];
 for(let j=0;j<6;j++){
   const a=j*tau/6;
   for(let k=0;k<29;k++){
     const b=k*tau/29,r=3.13+sub()*2.24;
     flower(Math.cos(a)*70+Math.cos(b)*r,3.04,70*Math.sin(a)+Math.sin(b)*r,colours[(j+(k%4===0))%5]);
   }
 }
 for(const d of [-1,1]){
   for(let k=0;k<59;k++){
      const a=-.4+k*.8/58;
      if(Math.abs(a)<.119)continue;
      const r=48+4*sub();
      flower(d*r*Math.cos(a),2.35,-22+r*Math.sin(a),colours[(k>>3)%5]);
   }
   for(let k=0;k<36;k++){
      const f=k*tau/72;
      flower(d*4.98*Math.sin(f),4.31,30+Math.cos(f)*9.34,colours[k%3===0?4:0]);
   }
   for(const z of [15.7,46.4]){
     w.box(0x69472a,d*13.12,3.45,z-2, .42,1.81,6.46);
     for(const h of [3,4.17])w.box(gilt,d*12.9,h,z-2,.16,.15,6.43);
   }
 }
 for(const radius of [6.7,15.26]){
   w.band(gilt,0,radius>9?4.31:7.91,-22,radius,.24,undefined,'metal',44);
 }
 w.cyl(0x217884,0,4,-22,14.93,14.93,.12,56);
 w.band(0x98dfcf,0,4.104,-22,14.35,.096,undefined,'lamp',64);
 for(let j=0;j<10;j++){
   const a=tau*j/10,b=Math.cos(a),c=Math.sin(a),height=(j%2)?5.7:8.27;
   const pos=(r,y)=>[r*b,y,-22+r*c];
   w.bead(gilt,...pos(6.48,7.23),.74,.71,.68,0,'metal',1);
   w.bar(gilt,pos(6.49,7.23),pos(7.24,8.05),.32,.38,7,'metal');
   paths.push(t=>pos(7.24+5.31*t,8.05-4.11*t+4*t*(1-t)*height));
   for(let i=0;i<6;i++)spray.push([...pos(12.57+sub()*.96,4.08),0xbbeeff]);
   w.band(0x9ececd,...pos(12.58,4.12),.91,.069,undefined,'lamp',13);
   lamps.push([...pos(12.59,4.36),9,0x78d5ea,1.12]);
 }
 for(const [x,z] of [[-10.5,22],[10.5,22],[-10.5,44],[10.5,44],[-10.5,-2],[10.5,-2],[-40,-30],[40,-30]]){
   w.cyl(ink,x,2.14,z,.97,.63,1.68);
   for(const y of [3.42,10.71])w.cyl(gilt,x,y,z,.67,.69,.49,8,0,'metal');
   w.cyl(ink,x,14.22,z,1.64,.26,1.46);
   w.bead(glint,x,15.26,z,.37,.64,.37,0,'lamp');
   foot.push([x,1.64,z,19,22,0xffcb79,.27]);
 }
 w.finish();lights(par,lamps,time,.18);pools(par,foot);
 streams(par,paths,time,{r:.208});mist(par,spray,time,{height:1.7,spread:1.1,drift:.4,opacity:.55,size:1.16,speed:.96,lit:1});
 nearby(par,camera,anim,63,718);
}
function coffee(g,time,camera,anim){
 const a=layer(g,'Coffee steam',[0,0,0]);
 const pos=[],rnd=rng(78),cup=[];
 for(let i=0;i<65;i++)pos.push([-7+rnd()*2-1,21.72,-5+rnd()*2-1,0xfff7e1]);
 for(let i=-2;i<=2;i++)for(const d of [-1,1]){
    const {cx,cz,drinking}=coffeeSeat(i,d);
    if(!drinking)for(let j=0;j<6;j++)cup.push([cx,3.082,cz,0xfff8ea]);
 }
 mist(a,pos,time,{height:10,spread:1.66,drift:3.1,opacity:.124,size:3.9,speed:.26});
 mist(a,cup,time,{height:1.86,spread:.24,drift:.16,opacity:.119,size:.51,speed:.48});
 const shine=[],spill=[];
 for(let i=-2;i<=2;i++){
   const x=i*6.62;
   shine.push([x,5.94,15.99,7.15,0xffbb59,1.49]);spill.push([x,.81,17,13,12,0xffbd78,.33]);
 }
 lights(a,shine,time,.035,840,.07);pools(a,spill,.03);
 nearby(a,camera,anim,38,540);
}
export function university({things,time,camera,anim}){
 const place=name=>things.find(t=>t.name===name);
 library(place('Biblioplex'),camera,anim,time);
 commonsGarden(place('Archway Commons').group,time,camera,anim);
 coffee(place('Firejolt Cafe').group,time,camera,anim);
}
