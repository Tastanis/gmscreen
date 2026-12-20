import {coffeeSeat} from './campus-houses.js?dial=2';
import * as T from 'three';
import {tau,night,twilight,lights,pools,workshop,layer,nearby} from './campus-craft.js';
import {streams,mist} from './flow-craft.js';
import {rng} from './civic-plan.js';
const gilt=0xd09b48,glint=0xffdb86,mosaic=0x165369,ink=0x1f314b,pearl=0xf1e2ca;
const around=(a,r,y)=>[Math.sin(a)*r,y,Math.cos(a)*r];

// Use the texture and recesses already sculpted into both GLBs as masks.
// New glazing follows their silhouettes with no coplanar rectangles.
// The little highlights are intentionally wider than one texel at table scale.
export function readingRooms(model,group){
 const origin={value:group.position.clone()},unit={value:1/group.scale.x};
 model.traverse(o=>{
   if(!o.isMesh||!o.material.isMeshStandardMaterial)return;
   const m=o.material;
   m.onBeforeCompile=s=>{
     Object.assign(s.uniforms,{deepNight:night,bookCenter:origin,bookK:unit});
     s.vertexShader='varying vec3 hallPt;uniform vec3 bookCenter;uniform float bookK;\n'+s.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
       hallPt=((modelMatrix*vec4(transformed,1.)).xyz-bookCenter)*bookK;`);
     s.fragmentShader='varying vec3 hallPt;uniform float deepNight;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
       vec3 paint=diffuseColor.rgb;
       vec3 p=hallPt;
       float y=p.y,rad=length(p.xz),rho=atan(p.x,p.z);
       float f=1.-smoothstep(280.,690.,length(vViewPosition));
       float amber=smoothstep(.024,.16,paint.r-1.24*paint.b)*smoothstep(.068,.29,paint.r);
       float sill=smoothstep(3.,5.6,y)*(1.-smoothstep(13.5,15.2,y))
            +smoothstep(20.,21.6,y)*(1.-smoothstep(27.1,28.8,y));
       float door=1.-smoothstep(8.,9.8,abs(p.x));
       sill*=1.-door*step(39.,p.z);
       sill*=1.-step(20.,y)*smoothstep(26.68,27.03,rad);
       sill*=1.-smoothstep(.24,.45,abs(inverseTransformDirection(normal,viewMatrix).y));
       float portal=amber*sill*(1.-smoothstep(.19,.42,paint.b));
       vec2 panes=vec2(rho*40.+y*.67,rho*40.-y*.67);
       vec2 lead=abs(fract(panes)-.5);
       float thin=(1.-smoothstep(.018,.072,min(lead.x,lead.y)))*f;
       vec3 stain=mix(vec3(1.,.52,.14),vec3(.35,.85,.89),smoothstep(.63,.86,fract(sin(dot(floor(panes+.5),vec2(41.,73.)))*3248.)));
       diffuseColor.rgb=mix(paint,paint*.55+stain*.27,portal*.79);
       diffuseColor.rgb*=1.-.57*thin*portal;
       totalEmissiveRadiance+=portal*(.16+1.51*deepNight)*stain*(1.-.83*thin);
       // Glazed roof tiles with staggered seams and a gilded horizon.
       float teal=smoothstep(.012,.081,paint.b-paint.r)*smoothstep(.053,.27,paint.b);
       float roof=smoothstep(30.,32.,y)*(1.-smoothstep(49.,51.,y))*teal;
       vec2 tileMark=vec2(rho*20.372+floor(y*1.28)*.5,y*1.28);
       vec2 seams=abs(fract(tileMark)-.5);
       float joint=.31*(1.-smoothstep(.01,.07,min(seams.x,seams.y)));
       float stripe=1.-smoothstep(.022,.071,min(abs(y-33.6),abs(y-34.2)));
       diffuseColor.rgb*=1.+roof*f*(.085*sin(dot(floor(tileMark+.5),vec2(37.9,5.34)))-joint);
       totalEmissiveRadiance+=roof*(stripe*vec3(.53,.28,.1)*.54+deepNight*vec3(.013,.029,.052));
       float whorl=smoothstep(51.1,52.1,y)*(1.-smoothstep(55.1,56.3,y));
       totalEmissiveRadiance+=whorl*(1.-smoothstep(4.81,5.32,rad))*vec3(1.,.68,.26)*(0.32+deepNight*.81);`);
   };
   m.customProgramCacheKey=()=>'biblioplex-leaded';m.needsUpdate=true;
 });
}

export function library(site,camera,anim,time){
 const g=site.group;
 const crown=layer(g,'Biblioplex • the great reading rooms',[0,0,0]);
 crown.userData.keepHall=true;
 const w=workshop(crown,'Gilded pavilion and portal'),shine=[],foot=[];
 // Rosette on the carved oak doors, fitted between their archivolts.
 const medallion=(x,y,z,r,d)=>{
   w.cyl(ink,x,y,z,r,r,.19,28,[Math.PI/2,0,0]);
   w.band(gilt,x,y,z+d*.09,r,.078,[0,0,0],'metal',32);
   for(let j=0;j<8;j++){
     const a=j*tau/8,u=Math.cos(a),v=Math.sin(a),sz=j%2?.63:.92;
     w.bar(j%2?gilt:glint,[x,y,z+d*.18],[x+u*r*sz,y+v*r*sz,z+d*.18],r*.128,.027,5,'metal');
   }
   w.bead(0xffeb99,x,y,z+d*.3,.22,.22,.12,0,'lamp',1);
 };
 medallion(-.506,12.75,40.49,1.19,1);
 for(const s of [-1,1]){
   w.cyl(ink,s*6.51,3.21,44.31,.37,.27,.69);
   for(let j=0;j<3;j++){
     const y=5.33+2.58*j;
     w.box(gilt,s*3.28,y,40.74,1.43,.141,.083,0,'metal');
     w.bead(gilt,s*2.49,y,40.76,.22,.23,.068,0,'metal');
   }
   const x=s*6.51;
   w.cyl(0x52433d,x,5.71,44.31,.18,.105,6.72);
   for(const y of [3.8,8.1,10.1])w.cyl(gilt,x,y,44.31,.32,.38,.24,8,0,'metal');
   w.cyl(0xffdb87,x,9.11,44.31,.46,.57,1.61,6,0,'lamp');
   w.cyl(ink,x,10.27,44.31,.74,.07,.81,6);
   for(let j=0;j<6;j++){
     const a=tau*j/6;
     w.bar(ink,[x+.47*Math.sin(a),8.29,44.31+.47*Math.cos(a)],[x+.58*Math.sin(a),9.96,44.31+.58*Math.cos(a)],.044);
   }
   shine.push([x,9.09,44.31,8,0xffba5f,2.35]);
   foot.push([x,3.28,44,10,9,0xffb650,.38]);
 }
 // Pin the clockwork to the stone cornice, even as the sky changes.
 for(const [r,y,t] of [[27.61,29.35,.149],[27.45,29.94,.12],[5.53,50.6,.132],[5.51,56.05,.11],[4.89,56.54,.17]]){
   w.band(gilt,0,y,0,r,t,undefined,'metal',r>15?80:40);
 }
 for(let i=0;i<96;i++){
   const a=i*tau/96,large=!(i%6);
   if(large){
     const [x,y,z]=around(a,27.9,29.65);
     w.box(gilt,x,y,z,.7,1.11,.44,[0,a,.785,'YXZ'],'metal');
     w.bead(mosaic,x*1.01,y,z*1.01,.24,.34,.24);
   }else w.box(glint,...around(a,27.62,29.63),.14,.39,.177,a,'metal');
 }
 for(let i=0;i<10;i++){
   const a=i*tau/10,p=around(a,5.41,53.36);
   w.bar(gilt,around(a,5.35,50.43),around(a,5.32,56.25),.115,.127,6,'metal');
   w.bead(glint,...around(a,5.47,51.2),.21,.536,.21,0,'lamp');
   shine.push([...p,5.9,0xffdc84,.85]);
 }
 for(let d=0;d<3;d++)w.band(gilt,0,60.2+d*.49,0,2.16-.39*d,.113,undefined,'metal');
 w.finish();
 lights(crown,shine,time,.37,1330,.031);pools(crown,foot);
 // Five filaments meet above the lantern. The light does not obscure the finial.
 const snarl=layer(crown,'Fivefold light',[0,65.55,0]);
 const trace=workshop(snarl,'Five currents of the Snarl');
 for(let i=0;i<5;i++){
   const angle=i*tau/5,c=[0xffb773,0x73d6ff,0x91e9be,0xf4dda0,0xb99bff][i];
   const at=t=>around(angle+t*3.61,1.16+3.69*Math.sin(t*Math.PI),8.2*t-3.69);
   for(let j=0;j<16;j++)trace.bar(c,at(j/16),at((j+1)/16),.041+.059*Math.sin(j*Math.PI/16),undefined,5,'lamp');
   trace.bead(c,...at(.52),.291,.318,.291,0,'lamp',1);
 }
 trace.bead(0xfff6c9,0,3.67,0,.61,1.52,.61,0,'lamp',1);
 trace.finish();
 lights(snarl,[[0,3.67,0,19,0xffe9a6,2.85]],time,.61);
 nearby(crown,camera,anim,157,1770,(t,dt,d)=>{
    crown.visible=!!site.hallModel;snarl.rotation.y=.35*t;snarl.position.y=65.56+.276*Math.sin(t*1.76);
 });
 site.view=623;site.vantage={offset:[0,86,0],angle:.4,tilt:.46};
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
