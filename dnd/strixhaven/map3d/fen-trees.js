import {T,Garden,seed,fen as f,sin,cos,pi,TAU,shade,lerp,between,closeWork,finish,lamp,halos} from './marsh-craft.js';
import {threshold,creeper,mushroom,porthole,shingled} from './fen-studios.js';

// All the ridges start from the same section as the underlying trunk.
// r,y,x,z control the flare and bend. Small grooves darken the bark without
// baked shadows on the sunward side.
export function flutes(tree,sections,n,depth,bark,edge,twist=.22){
 tree.patch(n*3,sections.length-1,(u,v,i,j)=>{
   const [radius,y,x=0,z=0]=sections[j],theta=u*TAU,phi=n*theta;
   const off=.46+.32*cos(7*theta+5*v)+.15*sin(14*theta-4*v);
   const r=radius+depth*(.58+.43*sin(phi)+.2*cos(3*theta)+.14*cos(5*theta+7*v));
   const a=theta+twist*sin(theta*3+v*5)+.04*v;
   return [x+r*sin(a),y,z+r*cos(a),shade(bark,edge,Math.max(0,off*(.55+.45*sin(phi))))];
 });
}
function setWind(kit,ctx){
 const flex=[];
 kit.material.onBeforeCompile=s=>{
   s.uniforms.tWillow=ctx.time;
   s.vertexShader='attribute float drape; uniform float tWillow;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
     float w=tWillow*.87+position.z*.094+position.x*.051;
     transformed.x+=drape*(1.02*sin(w)+.33*cos(position.y*.21+w*1.97));
     transformed.z+=drape*(.39*sin(w*1.34)+.26*sin(w*2.17+position.y*.43));`);
 };
 const tag=y=>{for(let i=flex.length;i<kit.positions.length/3;i++)flex.push(Math.min(1.74,Math.max(0,y-kit.positions[3*i+1])*.033))};
 return {tag,apply(){const object=kit.mount();if(object)object.geometry.setAttribute('drape',new T.Float32BufferAttribute(flex,1))}};
}
export function elder(g,ctx){
 const rnd=seed(2258),near=closeWork(g,ctx,543),bark=new Garden(g,'Living heartwood','wood',true),
      lichen=new Garden(near,'Bark whorls and beard','flora'),eyes=new Garden(g,'Honey amber','light'),
      drape=new Garden(g,'Willow boughs','flora'),leaf=new Garden(near,'Willow leaflets','flora');
 const wind=setWind(drape,ctx),breeze=setWind(leaf,ctx);
 flutes(bark,[[22,-2],[19,4],[14.6,9],[13.5,18],[12.5,26],[11.2,32],[10.5,40],[9.9,47],[8.3,56],[6.7,68]],24,1.93,0x462d26,0xb68252,.115);
 const chestnut=0x704532,light=0x926347,dark=0x4a3022;
 // An old face framed by two diverging growth rings. The sockets, lids,
 // cheekbones and brows join the wood across their full lengths.
 bark.oval(0x795337,0,36,9.4,10.26,15.7,5.16,0,true);
 bark.oval(0x745039,0,27,10,7.36,7.54,5.56,0,true);
 for(const s of [-1,1]){
   const p=(x,y,z)=>[s*x,y,z],path=(t,r,w=.37,c=chestnut)=>bark.cane(c,t.map(x=>p(...x)),r,w,11,6);
   path([[10,13,8],[7,26,12],[10.3,38,7.7],[9.3,46,8],[5,52,9],[4,64,5]],2.49,.8,0x714232);
   path([[8.61,24,10.5],[7.96,30,13],[10,36,10.8],[9,43,9],[11.65,54,1],[16,66,2]],1.83,1.19,0x865336);
   path([[.38,44,13.7],[3.9,45.32,14.3],[7.1,44.6,13.62],[10.3,43.4,10.21],[10.31,48.7,6.41]],1.53,.67,light);
   path([[.9,45.3,13.35],[3.3,47.37,13.53],[6,47.14,11.92],[9.2,45.33,10.7],[11.7,51,5.2]],1.22,.49,0x795239);
   path([[2.13,37.6,14.12],[6.1,36.7,14.1],[10.41,39.06,11.1],[12.1,42.7,6.91]],1.32,.31,light);
   path([[1.4,37.3,14],[5.9,35.2,14.18],[8.13,33.5,12.84],[7.61,27.44,12.73],[5.3,20.41,13.44]],1.4,.46);
   path([[1.88,34.5,14.71],[4.8,33.1,15.08],[6.41,30.15,14.7],[7.51,26.51,13.72]],.44,.16,dark);
   path([[3.92,25.16,15.21],[6.1,28.2,14.43],[6.34,30,14.37]],.34,.24,light);
   const lid=(u,sign)=>[s*(2.01+6.75*u),40.58+.67*u+sign*(.48+1.51*sin(u*pi)),14.63-1.46*u+.38*sin(u*pi)];
   bark.patch(12,4,(u,v)=>{const a=between(lid(u,-1),lid(u,1),v);return [...a,0x221616]});
   for(const sign of [-1,1])bark.cane(sign===1?dark:0x946140,Array.from({length:5},(_,i)=>lid(i/4,sign)),.46,.33,9);
   eyes.oval(0xc87932,...p(5.37,40.83,14.39),1.49,1.45,.53,0,true);
   eyes.oval(0xffc66b,...p(5.37,40.86,14.84),1.03,1.09,.32,0,true);
   bark.oval(0x311a15,...p(5.36,40.94,15.19),.48,.748,.187,0,true);
   eyes.oval(0xfff8d9,...p(5.08,41.34,15.38),.21,.23,.13);
   for(let i=0;i<4;i++){
     const h=46.23+i*1.57;
     path([[.1,h,13.92-i*.51],[3.2,h+.89,14-i*.66],[6,h+.26,12.28-i*.57],[8.73,h+1.5,9.71-i*.44]],.28,.18,i%2?0x805338:0x66432c);
   }
   for(let i=0;i<6;i++){
     const v=i/5;
     lichen.blade(p(3.4+5.9*v,46.44-1.71*v,14.02-2.2*v),s*1.12,3.27-v*.94,2.21-2.91*v,.64,1.29,f.leaf,f.lichen,.66,5);
   }
   path([[.9,43.7,14.02],[1.34,39.6,15],[1.52,35.4,16.13],[2.01,33.87,16.4],[3.31,34.21,15.61]],.75,.76,0x80543b);
   bark.gem(0x2a1b19,...p(1.84,33.36,16.77),.64,.41,.36);
   for(let i=0;i<5;i++){
     const x=s*(4.53+i*1.06);
     const p0=[x,26.92+i*1.82,14.39-i*.57];
     const end=[x*1.51,7.72+3.1*rnd(),13.24];
     creeper(lichen,[p0,[x*1.27,21.91,15.62],[x*1.19,15.21,14.96],end],rnd,1.3,f.moss);
   }
 }
 bark.cane(0x87593b,[[0,47.5,13.65],[0,43.1,14.62],[0,37.37,15.76],[0,34.45,16.65],[0,33.4,16.24]],.95,1.9,14,8);
 bark.cane(0x40231e,[[-5.97,28.97,14.87],[-3.86,28.4,15.9],[0,28.23,16.17],[3.37,28.5,15.9],[6.28,29.37,14.59]],.25,.23,11,5);
 bark.cane(0x946047,[[-4.81,27.87,14.96],[-1.28,27.08,15.8],[2.82,27.34,15.58],[5.38,28.58,14.74]],.53,.32,10,5);
 for(let j=-5;j<=5;j++){
   const x=j*1.04,y=13+rnd()*7;
   bark.cane(j%2?chestnut:0x896040,[[x,25.3,15.24-.082*j*j],[x+.42,22.4,15.31],[x-.34,y+2.3,15.68],[x*.83,y,15.3]],.74,.22,6,5);
   lichen.blade([x,22.3,15.45],.2,1.36,-7-rnd()*4,.57,.71,f.leaf,j%3?f.moss:f.lichen,x*.45,6);
 }
 for(let j=0;j<24;j++){
   const a=j*TAU/24,d=25+rnd()*10.4;
   const point=(r,y,k=0)=>[sin(a+k)*r,y,cos(a+k)*r];
   bark.cane(j%2?0x7c5239:0x62452d,[point(12.36,16),point(16,7,.07),point(21,3,-.036),point(d,1,-.06),point(d+6,-5,.05)],1.36+rnd()*1.46,.14,8,5);
   lichen.fern(point(21,3.6,-.036),5.22,rnd,8);
   if(j%3===2)lichen.blossom(...point(21,5.26,-.046),1.5,0xf2babe);
 }
 // Wind displacement grows with the distance down the stem, keeping each
 // branch fastened even when the ends of the long fronds swing wide.
 const hang=(top,h,q)=>{
   const theta=rnd()*TAU,swell=(rnd()-.5)*h*.143;
   const spot=v=>[top[0]+1.63*sin(v*4+theta)*v+swell*v,top[1]-v*h,top[2]-.87*cos(v*5+theta)*v];
   const hue=shade(0x467340,0xb0c149,rnd()*.84);
   drape.patch(2,7,(u,v)=>{
     const pos=spot(v),w=(u*2-1)*(.19+sin(v*pi)**.61*1.04)*(1-.36*v);
     return [pos[0]+w*cos(theta),pos[1]+.36*Math.abs(w),pos[2]+w*sin(theta),shade(0x26482c,hue,.27+v*.73)];
   });
   const count=h>26?12:6;
   for(let j=1;j<=count;j++){
     const v=j/(count+1),P=spot(v),a=theta+j*2.39,sz=1+sin(v*pi)*1.62;
     leaf.blade(P,a,sz,-sz*(1.41+rnd()),sz*.24,.55,f.leaf,j%3?f.lichen:0x659640,.61,3);
   }
   if(q%4===0)leaf.gem(0xf7cd73,...spot(.95),.32,.86,.33);
   wind.tag(top[1]);breeze.tag(top[1]);
 };
 const crown=(e,i)=>{
   bark.cane(0x82563b,[[0,52,0],[e[0]*.42,65,e[2]*.42],[e[0]*.8,e[1],e[2]*.81],e],2.21,1.12,7,6);
   for(let j=0;j<8;j++){
     const a=j*2.4;
     const p=[e[0]+sin(a)*6.7,e[1]+3.6+rnd()*5.71,e[2]+cos(a)*6.77];
     bark.oval(j%2?0x3b643b:0x577836,...p,7.8,4.34,6.4,a);
     lichen.fern(p,8.74,rnd,9);
   }
 };
 const close=()=>{wind.apply();breeze.apply();finish(near,bark,lichen,eyes);
   halos(g,'Willow gold',[[-5.4,40.72,15.62,9.3,0xfab250,.57],[5.4,40.72,15.62,9.3,0xfab250,.57]],ctx.scale)};
 return {hang,crown,close};
}

export function hollow(g,ctx){
 const near=closeWork(g,ctx,475),m=new Garden(g,'Sallowfen heartwood','wood',true),wood=new Garden(near,'Window seats and shakes','wood'),
    fire=new Garden(g,'Hearth lights','light'),plant=new Garden(near,'Shelf fungus and bog pinks','flora'),spots=[],rnd=seed(4322);
 flutes(m,[[21,-1.7],[18.6,1.26],[16.7,4.4],[15.12,9.5],[14.36,15],[13.85,22.6],[13.12,26.35]],23,1.61,0x472e26,0x976b4c,.113);
 // A ragged, hollow rim. Each split exposes the lighter inside of the wood.
 const n=32,split=[];
 for(let i=0;i<n;i++){
   const a=i*TAU/n;
   split.push({y:26.9+(1-cos(a))*1.56+rnd()*(i%2?6.5:2.9),r:13+.74*rnd(),da:(rnd()-.5)*.14});
 }
 const rag=(i,t,inner=false)=>{
   const {r,y,da}=split[i%n],a=TAU*i/n+da*t,d=r+.66*t+(inner?-1.44:.89);
   return [sin(a)*d,lerp(24,y,t),cos(a)*d];
 };
 for(let i=0;i<n;i++){
   const color=shade(f.bark,0x876241,rnd());
   m.patch(1,1,(u,v)=>[...rag(i+u,v),color]);
   m.patch(1,1,(u,v)=>[...rag(i+u,v,true),f.oak]);
   m.patch(1,1,(u,v)=>[...rag(i+u,1,v>0),f.cedar]);
   const a=i*TAU/n;
   if(i%3===1){
     const p=rag(i,.52);
     m.oval(i%2?f.moss:f.leaf,...p,3.21,2.39,2.3,a);
     plant.fern(p,5,rnd);
     creeper(plant,[p,[sin(a)*15.68,24,cos(a)*15.68],[sin(a+.09)*16,22.5,cos(a+.09)*16],[sin(a+.04)*16.52,18.71,cos(a+.04)*16.52]],rnd,1.31,f.lichen,i%2===1);
   }
 }
 for(let j=0;j<4;j++){
   const a=j*1.43+1.14;
   const p=[sin(a)*6.2,25.65,cos(a)*6.2];
   m.oval(f.leaf,...p,4.6,1.6,5.63,a);
   plant.fern(p,6.14,rnd);plant.blossom(p[0],p[1]+1.7,p[2],1.79,0xe7b291);
 }
 for(let j=0;j<11;j++){
   const a=(j+1)*.515;
   const q=(r,h,t=0)=>[sin(a+t)*r,h,cos(a+t)*r];
   m.cane(j%3?f.bark:f.oak,[q(14.91,12),q(18.72,5,.079),q(22,2.2,.13),q(26,1.23,.046),q(31,-3.9,.15)],1.55+rnd(),.46,9,6);
   plant.fern(q(22,2.65,.11),4.56,rnd,8);
   for(let k=0;k<3;k++){
     const h=7+j%3*5+k,r=18-h*.12;
     const pos=q(r,h,k*.08);
     if(h>10&&Math.abs(pos[0])>9&&pos[2]>7)continue;
     const w=2.14-rnd()*.97;
     plant.oval(k===2?0xa0653e:0xe2c995,...pos,w,.32,w*.87,a);
     plant.oval(0xbd8d65,pos[0],h+.24,pos[2],w*.82,.34,w*.76,a);
   }
 }
 // Recessed, amber portholes below the rough-cut lintels.
 for(const [a,y] of [[.82,12],[-.98,15],[2.26,12],[2.98,11],[-1.9,16]]){
   const x=sin(a)*16.26,z=cos(a)*16.26,r=2.24;
   porthole(m,fire,x,y,z,a,r,0xffcf81,f.bronze,3.26);
   spots.push([x+sin(a),y,z+cos(a),13.51,0xfcb061,.63]);
   const k=wood.at(x,y,z,a);
   for(const s of [-1,1]){
     k.block(f.verdigris,s*3.6,.1,-.24,1.26,4.29,.55);
     for(let j=0;j<4;j++)k.block(f.bark,s*3.6,-1.85+j*1.25,.07,1.37,.17,.21);
   }
   k.block(f.bark,0,-3.06,.62,5.6,.74,1.43);
   for(let j=0;j<4;j++){
     const p=k.p((j-1.5)*1.32,-2.6,1);
     plant.fern(p,1.21,rnd,5);plant.blossom(p[0],p[1]+.66,p[2],.71,0xec9f94);
   }
   k.wheel(f.oak,0,0,-.5,3.24,.58,13,pi);
 }
 m.block(f.bark,0,7.46,17,10.46,12.9,5.47);
 threshold(m,fire,spots,0,1.62,19.8,0,3.16,8.11,0xffcf6c,0x7a5134,false);
 for(const s of [-1,1]){
   m.block(f.dark,s*6.48,7.24,23.78,1.03,13.43,1.05);
   m.block(f.oak,s*6.48,12.58,20.26,1.21,1.19,10.31);
   m.beam(f.bronze,[s*6.43,8.92,23.71],[s*6.46,12.38,20.54],.62);
   m.beam(f.oak,[s*6.29,9.33,23.78],[s*3.48,13.34,23.78],.56);
   for(const h of [2.4,9.31,12.23])m.drum(f.copper,s*6.48,h,23.78,.86,.32,7);
   m.block(0x4b2b17,s*6.42,3.88,21.5,.58,.44,6.13);
   for(let j=0;j<4;j++)wood.drum(f.bronze,s*6.42,2.63,19.81+j*1.04,.175,2.53,5);
 }
 m.patch(8,1,(u,v)=>[(u*2-1)*7.33,12.72+v*4.96*(1-Math.abs(u*2-1)),23.5,0x53372a]);
 m.block(f.oak,0,12.78,23.71,13.02,.94,.91);
 shingled(m,[0,12.9,19.43],0,16.2,11.7,5.2,5,8,rnd,0x4b4741,0x89916b);
 porthole(m,fire,0,14.75,23.88,0,1.28,0xffd580,f.copper,.81,true);
 for(const s of [-1,1]){
   const x=4.13*s;
   m.drum(f.bronze,x,11.71,23.3,.11,1.8,5);
   lamp(m,fire,spots,x,9.6,23.3,1.33,0xffb752);
   plant.fern([s*6.41,13.43,22.81],3.51,rnd);
   creeper(plant,[[s*5.7,15.05,24.3],[s*7.48,13.54,24.81],[s*6.74,10.22,24.64],[s*7.32,6.73,24.72]],rnd,1.29,f.reed,true);
 }
 m.block(f.bark,0,.45,22,14.65,1.94,6.45);
 for(let j=0;j<9;j++)m.block(j%2?0x87573b:f.oak,0,1.47,19.33+j*.7,14.31,.35,.654);
 for(let j=0;j<3;j++)m.block(0x716656,0,1.03-.47*j,25.56+j*1.31,10.2-j,1.1,1.5);
 const floor=(x,z)=>ctx.heightAt(x+g.position.x,z+g.position.z)-g.position.y;
 for(let j=0;j<6;j++){
   const x=2.27*sin(j*.89),z=30+j*2.93,y=floor(x,z);
   m.oval(j%2?f.stone:0x807869,x,y,z,2.75,.59,1.53,rnd()*.19);
   plant.fern([x-3.1,y,z],1.96,rnd,6);
 }
 for(const [x,z] of [[-9,25.41],[9,25.9],[-12,22],[16.4,17]]){
   const y=floor(x,z);
   mushroom(m,fire,plant,null,x,y,z,3.44,2.17,0xb93b25,rnd);
   plant.fern([x,y,z],4.33,rnd,9);
 }
 for(let i=0;i<9;i++){
   const x=-12-i%3*1.5+Math.floor(i/3)*.75,y=.8+Math.floor(i/3)*1.3;
   wood.drum(0xc49565,x,y,21.53,.54,.16,7,pi/2);
   wood.drum(f.oak,x,y,21.65,.24,.16,7,pi/2);
 }
 const chimney=[[-6,24,-5],[-8.36,31,-6],[-7.92,34,-6],[-7,38.61,-6]];
 m.cane(f.bark,chimney,1.69,1.21,10,8);
 for(const [x,y,z] of chimney.slice(1))m.drum(f.copper,x,y,z,1.61,.71,8);
 m.cone(f.verdigris,-7,39.68,-6,2.14,1.76,9,.21);
 finish(near,m,wood,plant,fire);halos(g,'Hearth glow',spots,ctx.scale,1.22);
}

export function bitterroot(g,ctx,ground){
 const near=closeWork(g,ctx,407),trunk=new Garden(g,'The wind-scoured tree','wood',true),
      rocks=new Garden(g,'Stone witnesses','stone',true),bud=new Garden(near,'Bitterroot rosettes','flora'),
      flowers=new Garden(g,'Pink blooms','flora'),rnd=seed(1984),stem=0x745037;
 const tree=[[0,-1,0],[1.48,7,-1],[3.52,14,-.88],[7.3,19.8,.51],[9.83,26.32,1.1],[14.67,29.14,2.26],[20.37,32.83,4]];
 trunk.cane(t=>shade(0x453529,0xa38260,t),tree,3.66,.22,22,9);
 const branch=(nodes,r,level)=>{
   trunk.cane(t=>shade(0x5a3d2b,0x9c704c,t),nodes,r,Math.max(.06,r*.12),nodes.length*3,5);
   if(level<1)return;
   const A=nodes[nodes.length-2],B=nodes[nodes.length-1],k=rnd()>.5?1:-1;
   for(let j=0;j<2;j++){
     const P=between(A,B,.48+j*.45);
     const dx=(1.1+rnd()*2.67)*level,dy=(rnd()*3.4-1.03)*level,dz=(rnd()-.5)*5.34*level*k;
     const q=[P[0]+dx*.41,P[1]+dy*.74,P[2]+dz*.31];
     branch([P,q,[P[0]+dx,P[1]+dy,P[2]+dz]],r*.49,level-1);
   }
 };
 for(const [p,r,k] of [
  [[tree[2],[-2.8,18.6,-1.08],[-6.59,22,-3],[-11.72,23.62,-1.12],[-13,26,-2]],1.76,2],
  [[[-6.59,22,-3],[-8.23,24.1,-4.43],[-8.28,29.16,-7.72],[-5.41,31,-8]],.88,2],
  [[tree[3],[5.78,25.81,-2.89],[6.32,31,-5],[7.4,34,-6]],1.18,2],
  [[tree[4],[13.76,32.64,-.87],[14.42,36,-2]],.68,2],
  [[tree[5],[15.6,28.94,7],[20.8,29.1,9.16]],.79,2],
  [[tree[1],[6.74,9,3.56],[9,12,6],[16,14,5]],1.2,2],
  [[tree[2],[6.7,18,2],[9,18.73,4],[13.3,19,3]],.72,2]
 ])branch(p,r,k);
 for(let i=0;i<14;i++){
   const a=i*TAU/14,k=sin(a),l=cos(a),L=6+rnd()*8;
   const x=k*L,z=l*L;
   trunk.cane(i%2?stem:0x604631,[[4+k,13,l-1],[1.76+k*2.69,7,l*2.46-.66],[k*3.52,1.9,l*3.62],[x*.72,ground(x*.72,z*.72)+.71,z*.72],[x,ground(x,z)-1,z]],.69+rnd()*.68,.11,12,5);
 }
 for(let i=0;i<7;i++){
   const a=i*.9+.3,d=15+i%2*2,x=cos(a)*d,z=sin(a)*d,h=7+(i*5)%7;
   const lean=2.21*(rnd()-.5),leanZ=3.2*(rnd()-.5),yaw=.4+rnd(),y=ground(x,z)-.5;
   const section=(s,t)=>{
     const angle=s*TAU+yaw,w=2.53-.78*t**4+.32*sin(t*3);
     return [x+t*lean+w*sin(angle),y+t*(h+.48*sin(angle*2.68)),z+t*leanZ+w*cos(angle)*.69];
   };
   rocks.patch(8,4,(s,t)=>[...section(s,t),shade(0x49433b,0x989480,t*.77+.16*rnd())]);
   rocks.patch(8,1,(s,t)=>[...between([x+lean,y+h,z+leanZ],section(s,1),t),0x727058]);
   for(let j=0;j<6;j++){
     const p=section(j/6,.89+.087*rnd());
     rocks.oval(j%2?f.leaf:f.moss,...p,1.5,.73,1.17,yaw);
     bud.blade(p,a,.41,-2.6*rnd(),.41,.16,f.leaf,f.lichen,.28);
   }
   const p=section(.25,.29);
   bud.fern([x-2,y+.69,z],4.22,rnd,8);
   bud.fern([x+2,y+.57,z+1],3.12,rnd,6);
   bud.cane(0x50504d,[p,section(.267,.47),section(.229,.55),section(.263,.77)],.146,.09,6,4);
 }
 for(let i=0;i<46;i++){
   const a=i*2.4,d=6+i*11%44,x=cos(a)*d,z=sin(a)*d,y=ground(x,z);
   const color=shade(0xd86899,0xf5c9d4,rnd());
   for(let j=0;j<7;j++){
     const k=a+j*2.399,dx=cos(k)*(1.4+rnd()*1.38),dz=sin(k)*2.2;
     bud.blade([x,y-.19,z],Math.atan2(dx,dz),Math.hypot(dx,dz),ground(x+dx,z+dz)-y+.47+rnd()*.72,.65,1,0x305137,0x98b464,.3,3);
   }
   for(let k=0;k<1+i%3;k++){
     const xx=x+(k-1)*1.31,zz=z+(k%2)*1.2;
     const h=ground(xx,zz)+1.47+rnd()*.57;
     flowers.rod(f.leaf,[x,y-.34,z],[xx,h,zz],.11,4);
     flowers.blossom(xx,h,zz,k===1?1.36:.93,color,0xffc34d);
   }
 }
 // Exposed, pale roots surface for a short distance and dive back down.
 for(let j=0;j<12;j++){
   const a=j*.55+.2,rad=10+j*7%26,knots=[];
   for(let k=0;k<9;k++){
     const angle=a+.077*sin(k*1.31+j),x=cos(angle)*(rad+2.4*k),z=sin(angle)*(rad+2.4*k);
     knots.push([x,ground(x,z)-1.06+1.47*sin(k*pi/8)+.38*sin(k*1.52),z]);
   }
   rocks.cane(t=>shade(0xbaa788,0x927459,t),knots,.62,.12,14,5);
   const start=knots[3],x=start[0]+6*cos(a+.9),z=start[2]+6*sin(a+.9);
   rocks.cane(0xa78e72,[start,[x-2*cos(a+.9),ground(x,z)+.14,z-2*sin(a+.9)],[x,ground(x,z)-.47,z]],.33,.1,6,4);
 }
 finish(near,trunk,rocks,flowers,bud);
}

// Wiltroot's break line is a continuous thick shell with nine irregular
// splinters. Everything below it follows the original taper of the hall.
export function wiltroot(g,ctx){
 const rnd=seed(981433),near=closeWork(g,ctx,774),spots=[];
 const trunk=new Garden(g,'Wiltroot • storm break','wood',true),lodges=new Garden(g,'Willow oak galleries','wood',true),
       decor=new Garden(near,'Carved joinery','stone'),vine=new Garden(near,'Long moss','flora'),
       glass=new Garden(g,'Lime and honey panes','light'),R=y=>34-y/15;
 const point=(a,y,d=R(y))=>[sin(a)*d,y,cos(a)*d];
 const front=Math.atan2(30,60);
 flutes(trunk,[[51,-5],[45,2],[37,8],[34,14],[32.41,29],[31.8,48],[30,63],[29.3,82],[27.16,106],[25.2,125],[24,144]],39,3.69,0x28231d,0x805a3d,.083);
 const edge=[],n=54;
 for(let i=0;i<n;i++){
   const k=Math.floor(i/6),t=i%6,H=16+k*37%46;
   edge.push({y:145+(t===3?H:t===2?.53*H:t===4?.39*H:1+rnd()*12),tilt:.03*(rnd()-.5),lean:rnd()*3.16});
 }
 const crown=(j,v,w)=>{
   const {y,tilt,lean}=edge[j%n],a=j/n*TAU,rad=25.4+cos(a*9)*.98;
   return point(a+tilt*v+.041*sin(v*pi*2),lerp(138,y,v),rad-6.84*w+lean*v+.078*(y-148)*v);
 };
 for(let i=0;i<n;i++){
   const color=shade(0x3a2b23,0x63452d,rnd());
   for(const side of [0,1])trunk.patch(1,4,(u,v)=>[...crown(i+u,v,side),shade(side?0x281e1a:color,0xa87e4e,v**2*(side?.24:.72))]);
   trunk.patch(1,1,(u,v)=>[...crown(i+u,1,v),0xab845c]);
   if(i%2===1)trunk.cane(i%4===1?0x39241c:0x725239,[0,.26,.5,.75,1].map(t=>crown(i,t,0)),1.23,.23,9,5);
 }
 trunk.drum(0x221815,0,139,0,20.3,2,32);
 for(let i=0;i<39;i++){
   const a=i*TAU/39,paths=[];
   for(let j=0;j<10;j++){
     const y=3+j*15.42;
     paths.push(point(a+.056*sin(1.22*j+3*a),y,(j?R(y):41)+1.5+sin(j*.71+2*a)));
   }
   trunk.cane(t=>shade(i%2?0x3d2d23:0x6e4c33,0x362822,t*.5),paths,1.66+rnd()*1.28,.53,20,5);
   if(i%4===0){
     const u=3+i%6;
     trunk.oval(i%3?f.leaf:0x536337,...paths[u],2.65,4.1,2.64,a);
     vine.fern(paths[u],5.27,rnd,9);
   }
 }
 // Roots form low arches, each ending with several fingers embedded in the
 // island. The interval in front is kept open for the Tallowmoss landing.
 for(let i=0;i<7;i++){
   const a=pi/2-(i*TAU/7+.2)+(i===1?.48:0),r=18+i%3*5,h=18+i%3*4;
   const P=(w,y,d=0)=>point(a+d,y,32+w*r);
   const limb=[P(-.19,h+13),P(.34,h-1,.039),P(.99,h,.057),P(1.56,h*.69,-.02),P(1.97,2,-.074),P(2.1,-8,-.16)];
   trunk.cane(t=>shade(0x4f3527,0x271e1a,t),limb,6.3,3.16,14,8);
   for(const s of [-1,1]){
     trunk.cane(0x715336,[P(-.2,h+16,.07*s),P(.4,h+3,.08*s+.035),P(1,h+4,.063*s+.051),P(1.61,h*.81,.04*s-.011),P(1.97,1,.13*s-.074),P(2.27,-6,.24*s-.075)],1.64,.5,13,5);
   }
   for(let q=0;q<6;q++){
     const v=q/5,pt=between(limb[1],limb[2],v);
     pt[1]+=4.72;
     trunk.oval(q%2?f.leaf:0x4d5f32,...pt,3.8,1.7,4.12,a);
     vine.fern(pt,5.08,rnd,7);
   }
   if(i%2===0)creeper(vine,[P(.91,h+3,.13),P(.92,h,.145),P(.99,h-4,.15),P(.87,h-7,.131)],rnd,1.85,f.moss);
 }
 // Dead limbs, hollow fractures and hanging beards of moss.
 for(let i=0;i<4;i++){
   const a=pi/2-(i*1.7+.4),l=44-i*6,y=96+i*13;
   const P=(r,v,offset=0)=>point(a+offset,y+l*v,22+r*l);
   const nodes=[P(-.15,-.123),P(.29,.19,-.03),P(.62,.32,.04),P(.88,.53,.12)];
   trunk.cane(0x533a2c,nodes,7.22,2.78,11,8);
   trunk.oval(0x96744e,...nodes[3],2.73,1.64,2.48,a,true);
   for(let j=0;j<5;j++){
     const q=j*.06;
     trunk.cane(j%2?f.bark:0x70452e,[nodes[2],P(.76,.48,q-.03),P(.88+.12*rnd(),.58+.073*rnd(),q)],1,.02,5,4);
   }
   const s=P(.36,.24,-.042);
   trunk.cane(f.bark,[s,P(.4,.44,-.2),P(.59,.74,-.29)],2.69,.49,9,6);
   for(let j=0;j<8;j++){
     const top=between(nodes[1],nodes[3],.13*j),h=7+rnd()*17;
     trunk.oval(j%2?f.leaf:f.moss,top[0],top[1]+2,top[2],3.31,2.25,3.21,a);
     vine.blade(top,a+j,1.22,-h,.72,.88,f.leaf,j%2?f.lichen:f.moss,.43*h*sin(a+j)*.2,7);
     if(j===3||j===6){
       const bot=[top[0],top[1]-10.91,top[2]];
       lodges.rod(f.bronze,top,bot,.16,4);lamp(lodges,glass,spots,...bot,2.4,0xffc867);
     }
   }
 }
 // Original green windows gain deep reveals, crooked head mouldings and
 // sill planters. Upper entries share a landing on the spiral gallery.
 const bay=(theta,H,hue,large)=>{
   const r=R(H)+4.78,X=sin(theta)*r,Z=cos(theta)*r,at=lodges.at(X,H,Z,theta);
   const w=large?3.46:2.65,h=large?9.22:6.53;
   at.block(f.bark,0,0,-4.36,w*2.47,h+2.17,8.32);
   at.block(f.verdigris,0,-h*.47,-.61,w*2.88,1.21,4.93);
   const glow=glass.at(X,H,Z,theta);
   glow.block(hue,0,0,0,w*1.74,h,.36);
   for(const s of [-1,1]){
     at.block(0x443024,s*w,-.34,0,.74,h+1.21,1.14);
     at.block(f.oak,0,s*h*.53,0,2.2*w,.63,1.36);
     at.beam(f.copper,[s*(w+1.3),h*.43,1.24],[0,h*.5+2.61,1.24],.61,.83);
     at.beam(f.oak,[s*(w+1.34),h*.43,-.53],[0,h*.5+2.61,-.53],1.29,4.44);
   }
   for(const s of [-.2,0,.2])at.block(f.iron,0,h*s, .34,1.89*w,.23,.38);
   at.block(f.bark,0,0,.47,.42,h,.33);
   const pos=at.p(0,.27,1.21);spots.push([...pos,large?21:14,hue,.79]);
   for(const s of [-1,1])vine.fern(at.p(s*w,-h*.5,1.04),2.57,rnd,7);
 };
 for(let j=0;j<4;j++)for(let k=0;k<6;k++){
   const yaw=front+k*TAU/6+(j%2?.45:0),h=34+27*j+(k%2)*4.6;
   const stairYaw=j<2?front+2.34+2.84*(h-27.21)/53.48:front-.32-2.48*(h-80.95)/47.63;
   if(cos(yaw-stairYaw)>.811)continue; // keep a full stair width beside the frames
   bay(yaw,h,k%3?0xb9e78c:0xffc96c,j%2===0);
 }
 const gallery=(a,y,width,gaps=[])=>{
   const steps=28,r=R(y)+6.8;
   const p=(j,h,d=6)=>point(a+width*(j/steps-.5),y+h,r+d);
   for(let i=0;i<steps;i++){
     const A=p(i,0),B=p(i+1,0),k=a+width*((i+.5)/steps-.5);
     const span=(r+5)*width/steps;
     lodges.block(i%2?f.oak:0x63412d,...p(i+.5,0,-1.61),span,1.28,15.83,0,k);
     lodges.beam(f.bark,A,B,1.67,1.63);
     if(gaps.some(gap=>cos(k-gap)>.979))continue;
     lodges.rod(f.copper,p(i,5),p(i+1,5),.32,5);
     decor.rod(f.oak,p(i,2.68),p(i+1,2.68),.24,4);
     lodges.rod(f.dark,A,p(i,5.62),.37,5);
     if(i%3===0)lodges.beam(f.bark,p(i,-8.13,-7.83),A,1.27,1.31);
     if(i%7===0)lamp(lodges,glass,spots,...p(i,6.62),1.6,i%2?0xc1eda6:0xffc86b);
     if(i%3===2)creeper(vine,[p(i,2),p(i,-.3,7.5),p(i+.3,-4.6,7.4),p(i-.4,-7.3,7.42)],rnd,1.76,f.lichen,true);
   }
   lodges.rod(f.dark,p(steps,0),p(steps,5.62),.37,5);
 };
 gallery(front+.39,26.78,3.94,[front+2.34]);
 gallery(front-.66,80.69,3.9,[front+5.18,front-.32]);
 gallery(front+2.32,128.8,3.69,[front-2.8]);
 const ramp=(a,y,sweep,n,h)=>{
   for(let i=0;i<n;i++){
     const angle=a+sweep*i/n,level=y+i*h/n,r=R(level)+12.08;
     const P=(t,v=0,k=0)=>point(angle+sweep*t/n,level+v,r+k);
     lodges.block(i%2?f.oak:0x633822,...P(0),Math.abs(sweep)*(r+5)/n+.11,1.28,9.13,0,angle);
     lodges.rod(f.copper,P(0,4.8,4.27),P(1,4.8+h/n,4.27),.26,4);
     if(i%2===0){
       lodges.rod(f.bark,P(0,0,4.27),P(0,4.92,4.27),.38,4);
       lodges.beam(f.bark,P(0,-5.66,-11.88),P(0,-.73,4.11),.82,.76);
     }
   }
 };
 ramp(front+2.34,27.21,2.84,40,53.48);
 ramp(front-.32,80.95,-2.48,36,47.63);
 const door=lodges.at(0,0,0,front),Q=(r,h)=>door.p(0,h,r);
 door.block(f.bark,0,12,35,21,21.3,16);
 for(const s of [-1,1]){
   door.post(f.oak,s*10,11.89,44.1,1.46,19.71,8);
   door.block(f.verdigris,s*10,20.93,40.1,3.5,1.83,15.21);
   for(const y of [6,17.48])door.post(f.copper,s*10,y,44.1,1.72,.74);
 }
 threshold(lodges,glass,spots,...Q(43.27,4.31),front,7.05,10.88,0xb6f89c,f.verdigris);
 door.block(f.dark,0,3.21,48,23.67,1.79,17.62);
 for(let i=0;i<12;i++)door.block(i%2?0x624531:f.oak,0,4.16,41.3+i*1.47,23.42,.55,1.41);
 for(let i=0;i<7;i++)door.block(i%2?f.stone:f.slate,0,3.65-i*.083,57.9+i*1.55,18-i*.6,1.45,1.68);
 for(const sd of [-1,1]){
   for(let i=0;i<3;i++)door.post(f.dark,sd*6,-3,58+i*4.46,.79,12.6,6);
   door.block(f.oak,sd*6,2.41,62,.81,1.32,12.46);
 }
 for(const s of [-1,1]){
   for(let j=0;j<4;j++){
     const d=46+j*3.44;
     door.post(f.bark,s*10.84,2,d,.79,12);
     if(j<3)door.block(f.oak,s*10.84,7.69,d+1.75,.65,.76,4);
     if(j===3)lamp(lodges,glass,spots,...door.p(s*10.84,9.21,d),2.36,0xd3e781);
   }
 }
 for(let k=0;k<7;k++){
   const a=pi/2-2.1*k,y=40+k*14,rr=R(y)+1.44;
   for(let j=0;j<3;j++){
     const w=6.83-j*1.44,Y=y-j*2.26,angle=a+j*.13;
     lodges.oval(j?0xad7951:0xc99465,...point(angle,Y,rr),w,1.21,w*.98,angle,true);
     lodges.oval(0xf0d2a1,...point(angle,Y-.54,rr),w*.93,.83,w*.94,angle);
     vine.fern(point(angle,Y+.8,rr),3.86,rnd);
   }
 }
 finish(near,trunk,lodges,decor,vine,glass);halos(g,'Wiltroot lights',spots,ctx.scale,1.12);
}
