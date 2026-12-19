import {T,group,Garden,seed,pi,TAU,sin,cos,lerp,shade,between,closeWork,finish,halos} from './marsh-craft.js';
import {rock as l,atR,repeatCarving} from './lorehold-bronze.js';

const coal=0x2c2627, tile=0x493637, soot=0x322928, iron=0x44383b,
 verdigris=0x46746a, copper=0xb76e3e,brick=0xa05d3f,bone=0xe3c59a,black=0x1b1616;

// Staggered mortar and darker, worn brick edges. Use the same stain and
// local coordinates as the masonry so every patch follows the building.
function fired(k){
 const mat=k.material,prior=mat.onBeforeCompile;
 mat.onBeforeCompile=s=>{
    prior(s);
    s.fragmentShader=s.fragmentShader.replace('vec2 uvStone=',`
       float side=vEtch.x+vEtch.z;
       vec2 bond=vec2(side/4.12,vEtch.y/1.71);
       bond.x+=.5*mod(floor(bond.y),2.);
       vec2 sq=abs(fract(bond)-.5);
       float grain=texture2D(uEtch,(floor(bond)+.5)*.036).r;
       float shape=max(sq.x,sq.y);
       float width=max(.015,fwidth(shape));
       float grout=1.-smoothstep(.456-width,.456+width,shape);
       float nearby=1.-smoothstep(.28,1.2,max(fwidth(vEtch.y*.6),fwidth(side*.26)));
       diffuseColor.rgb*=mix(1.,(.52+.23*grain)+grout*(.15+.61*grain),nearby);
       vec2 uvStone=`);
 };
 mat.customProgramCacheKey=()=>'lorehold-fired-clay-v1';
 return k;
}

function gable(m,roof,details,x,y,z,len,d,rise,colour,warm=false){
 // Extruded gables, oversailing tile planes, rolled ridge and ridge straps.
 for(const side of [-1,1]){
   m.patch(2,1,(u,v)=>[x+side*len*.5,y+rise*v,z+(2*u-1)*(1-v)*d*.5,colour]);
   roof.patch(1,1,(u,v)=>[x+(u-.5)*(len+3.6),y+rise+.65-v*(rise+1.13),z+v*(d*.5+1.78)*side,warm?0x704434:tile]);
   const levels=Math.ceil(d/2.97);
   for(let j=1;j<=levels;j++){
     const v=(j-.3)/levels;
     details.block(j%4?0x604b42:0x715242,x,y+rise+.67-v*(rise+1.13),z+v*(d*.5+1.78)*side,len+3.46,.19,.34);
   }
   const rafters=Math.ceil(len/8);
   for(let i=0;i<=rafters;i++){
     const xx=x+(i/rafters-.5)*(len+2.4);
     roof.beam(i===0||i===rafters?copper:iron,[xx,y+rise+.87,z],[xx,y-.39,z+side*(d*.5+1.82)],.81,.79);
   }
   roof.block(coal,x,y-.46,z+side*(d*.5+1.47),len+4,1.04,1.16);
   details.block(copper,x,y-.38,z+side*(d*.5+2.02),len+4,.42,.44);
 }
 roof.rod(copper,[x-len*.5-2,y+rise+.84,z],[x+len*.5+2,y+rise+.84,z],.81,7);
}

function archWindow(m,frame,glass,x,y,z,a,r,h,colour,bars=3){
 const b=m.at(x,y,z,a),f=frame.at(x,y,z,a),lume=glass.at(x,y,z,a);
 b.block(black,0,h*.5,.01,r*2+.58,h+.36,.62);
 lume.block(colour,0,h*.5,.37,r*1.88,h,.263);
 glass.patch(9,1,(u,v)=>[...lume.p(cos(u*pi)*v*r,h+sin(u*pi)*v*r,.48),colour]);
 b.arch(l.sand,0,h,.48,r+.24,Math.max(.56,r*.247),1.16,9,l.marble);
 for(const s of [-1,1])b.block(l.earth,s*(r+.31),h*.5,.5,.73,h,1.01);
 b.block(l.sand,0,.02,.49,2*r+1.68,.71,1.52);
 f.block(iron,0,h,.66,r*2.05,.39,.43);
 f.block(iron,0,h*.53,.66,r*2,.23,.41);
 for(let i=1;i<bars;i++){
   const d=r*(2*i/bars-1),H=h+Math.sqrt(r*r-d*d);
   f.block(iron,d,H*.5,.69,.19,H,.28);
 }
}

function gear(m,x,y,z,r,a=0,c=l.gold,n=14){
 const f=m.at(x,y,z,a);
 f.wheel(c,0,0,0,r*.83,r*.17,n*2);
 m.rod(iron,f.p(0,0,-.24*r),f.p(0,0,.22*r),.29*r,9);
 for(let i=0;i<n;i++){
   const t=i*TAU/n;
   f.block(c,r*cos(t),r*sin(t),0,r*.318,r*2.61/n,r*.276,t);
   if(i%2===0)f.beam(c,[0,0,0],[r*.86*cos(t),r*.86*sin(t),0],r*.135);
 }
}

function cask(m,trim,x,y,z){
 m.drum(l.oak,x,y+2.21,z,1.97,4.36,10);
 m.drum(0xca8a4b,x,y+4.37,z,1.83,.21,10);
 for(const h of [.63,3.83])trim.drum(iron,x,y+h,z,2.04,.36,10);
 trim.drum(l.gold,x+.73,y+4.52,z-.21,.29,.17,6);
}

function flue(brickwork,roof,d,fire,x,z,h){
 // A dark throat below the cap keeps the open stack readable from above.
 brickwork.cone(0x875039,x,h*.5-1.86,z,4.26,h-3.72,12,.739);
 roof.drum(black,x,h-1.12,z,3.43,.31,12);
 roof.patch(12,3,(u,t,i,j)=>{
   const r=[3.97,4.02,3.28,3.26][j],y=[h-3.78,h+.51,h+.51,h-1.44][j];
   return [...atR(u*TAU,r,y,x,z),[l.earth,coal,l.ash,black][j]];
 });
 roof.drum(coal,x,h-4.19,z,3.81,1.28,12);
 for(const y of [35.43,h-8.88,h-4.17])d.drum(copper,x,y,z,3.82,.57,12);
 d.hoop(l.bronze,x,h+.4,z,3.84,.282,0,pi/2,16);
 // Heat below the lip.
 fire.drum(0xad3c18,x,h-1.11,z,2.16,.33,12);
}

function fireDoor(m,f,ironwork,fire,x,z,spots){
 const b=m.at(x,0,z,0),d=f.at(x,0,z,0),rail=ironwork.at(x,0,z,0);
 b.block(coal,0,4.78,.31,12.92,9.68,.94);
 b.arch(l.earth,0,9.16,1.22,5.37,2.57,2.27,13,l.sand);
 for(const s of [-1,1])for(let j=0;j<4;j++){
   b.block(j%2?l.earth:l.ochre,s*5.48,1.29+2.23*j,1.12,2.31,2.19,2.37);
 }
 const plume=fire.at(x,0,z,0);
 plume.block(0xff541e,0,4.83,.97,8.69,8.93,.47);
 fire.patch(14,3,(u,v)=>[x+cos(pi*u)*4.28*v,9.19+sin(pi*u)*4.18*v,z+1.02,v>.84?0xb42d12:0xff6418]);
 for(let j=-3;j<=3;j++){
    const h=9+3.68*cos(.47*j);
    rail.block(iron,j*1.24,h*.5,1.314,.35,h,.32);
    plume.gem(j%2?0xff9632:0xffcf52,j*1.16,3,1.61,.89,3.83+cos(j*1.79),.47);
 }
 for(let i=0;i<4;i++)d.block(coal,0,.94+i*.75,1.87,9.11,.39,.33);
 for(const s of [-1,1]){
   rail.block(coal,0,s*1.27+7.46,1.38,8.92,.63,.61);
   rail.block(l.iron,5.81*s,9.42,1.25,3.81,.84,3.07);
   for(let i=0;i<3;i++)d.gem(l.gold,s*(4.72+i*1.04),9.39,2.89,.17,.19,.29);
 }
 b.block(l.earth,0,.42,1.94,14.34,1.17,4.61);
 gear(f,x,17.25,z+1.22,2.5,0,l.gold,10);
 spots.push([x,5.33,z+2.11,21.78,0xff661e,.91]);
}

export function breach(g,ctx,gy,chimneys){
 const near=closeWork(g,ctx,469),rnd=seed(734),spots=[];
 const m=fired(new Garden(g,'Firebrick works','stone',true)),roof=new Garden(g,'Black iron and copper','wood',true),
   fire=new Garden(g,'Open crucibles','light'),f=new Garden(near,'Ironwork and folded tile','wood'),
   yard=new Garden(g,'Proving ground and store','stone',true);
 yard.block(l.earth,0,-1.482,8,82,5.94,64);
 for(let j=0;j<31;j++){
    const x=-39.72+2.643*j;
    for(const s of [-1,1]){
       const z=8+s*32.52;
       const bottom=gy(x,z)-1.62;
       if(bottom>=1.09||(s>0&&Math.abs(x-20)<9))continue;
       const upper=1.52+.19*rnd();
       yard.block(shade(l.ash,l.ochre,rnd()),x,(bottom+upper)*.5,z,2.66,upper-bottom,1.68);
       for(let k=0;k<3;k++){
          const u=x+rnd()*2.31,v=z+s*(.81+4.77*rnd()),r=.47+rnd()*1.67;
          f.oval(shade(l.earth,l.ash,rnd()),u,gy(u,v)-.26,v,r,r*.84,r*1.23,u);
       }
    }
 }
 m.block(brick,0,11,0,72,22,34);
 m.block(l.earth,20,8,27,30,16,22);
 gable(m,roof,f,0,22,0,72,34,13,brick);
 gable(m,roof,f,20,16,27,30,22,9,l.earth,true);
 for(const [x,z,h]of [[-24,-8,52],[0,-8,60],[24,-8,48]]){
    flue(m,roof,f,fire,x,z,h);
    chimneys.push([g.position.x+x,g.position.y+h+4,g.position.z+z]);
 }
 // Recessed shutters and open mouths on the working side.
 for(const x of [-22.12,-5.21])fireDoor(m,f,roof,fire,x,17,spots);
 for(const s of [-1,1]){
   const a=s*pi*.5;
   for(const z of [-12.2,-4.1,4.1,12.2])archWindow(m,f,fire,s*36,5.71,z,a,2.29,7.71,0xffac51);
   for(const z of [-16.94,16.94]){
     m.block(l.earth,s*35.74,11,z,2.74,22.81,2.68);
     for(let j=0;j<5;j++)f.block(l.sand,s*35.79,2.17+4.6*j,z,2.96,1.31,2.86);
   }
   roof.block(l.iron,36.38*s,18.63,0,1.61,1.24,34.15);
   gear(roof,s*36.38,24.34,0,5.92,a,l.gold,16);
   m.block(l.earth,36*s,2.83,0,2.11,3.52,35.16);
 }
 for(let j=0;j<6;j++)archWindow(m,f,fire,-29.18+j*11.74,6,-17,pi,3.21,7.92,0xf58a36,4);
 for(let i=0;i<7;i++){
    const x=-35+i*11.67;
    roof.block(iron,x,11,-17.88,1.27,22.23,1.94);
    f.block(l.bronze,x,5.11,-18.76,1.87,1.31,.63);
 }


 roof.block(iron,0,19.39,-18.11,74,2.28,1.6);
 roof.block(l.ochre,0,20.38,-18.27,73,.64,1.9);
 // Loading doors on the annex. A separate lintel keeps the grilles clear.
 for(const s of [-1,1]){
   const x=20+s*3.11;
   roof.block(l.oak,x,6.08,38.54,6.12,10.54,1.13);
   for(let j=-2;j<=2;j++)f.block(j%2?l.cedar:0x814634,x+j*1.15,6.13,39.13,1.08,9.61,.33);
   for(const h of [2.91,9.83])f.block(iron,x,h,39.42,5.94,.75,.34);
   f.drum(l.gold,20+s*.74,6.13,39.74,.43,.33,7,pi/2);
   archWindow(m,f,fire,20+10.77*s,5,38,0,1.95,5.22,0xffc274);
   archWindow(m,f,fire,20+15*s,5,27,s*pi/2,3.26,4.39,0xffc274);
 }
 roof.block(iron,20,11.98,39.03,14.64,1.16,2.36);
 for(let i=0;i<3;i++)m.block(l.ash,20,.56-i*.42,41.46+i*1.29,14.37,1.42,1.8);
 // A service catwalk and a vent above the ovens.
 for(let j=0;j<4;j++){
   const x=-31.16+j*11.79;
   roof.block(iron,x,26.91,8.83,8.32,5.92,5.61);
   roof.block(copper,x,30.32,8.72,9.24,1.33,6.82,-.13);
   fire.block(0xfb8527,x,28.27,11.67,7.31,1.94,.11);
   for(let u=0;u<3;u++)f.block(iron,x,27.53+.67*u,11.93,7.65,.348,.668);
 }
 for(const x of [-35,-23.33,-11.66,0,11.66,23.33,35]){
    f.beam(0x754e3c,[x,2,-22.91],[x,17.19,-18.12],1.06);
    f.block(iron,x,2,-22.88,1.61,1.29,1.76);
    f.block(l.gold,x,18.87,-19.11,1.71,1.24,.69);
 }
 // Storage, not a continuous barricade in front of the loading doors.
 for(let i=0;i<11;i++){
    const x=-34.86+4.46*(i%6),z=32.47+4.51*Math.floor(i/6);
    cask(roof,f,x,1.48,z);
    if(i<4)cask(roof,f,x+2.2,5.92,z+.11);
 }
 for(let i=0;i<6;i++){
   const x=43+(i%2)*5.96,z=-10+(i%2)*1.42,y=gy(x,z)+2.03+Math.floor(i/2)*4.08;
   roof.block(l.oak,x,y,z,5.23,4.1,5.32);
   for(const s of [-1,1])f.block(copper,x+1.87*s,y,z,.42,4.17,5.43);
 }
 for(let i=0;i<3;i++){
    const x=-78-i*24,z=-72+i*10,y=gy(x,z);
    yard.oval(0x8e5e3c,x,y-5.11,z,12.47,14.35,11.92,0,true);
    const b=yard.at(x,y,z,pi*.5);
    b.block(l.ochre,0,-1.58,8.59,10.83,19.73,3.31);
    b.block(iron,0,3.4,10.32,6.84,7.21,.92);
    b.arch(l.sand,0,6.14,10,3.98,1.71,1.44,8);
    for(const s of [-1,1])b.block(copper,0,3.92+s*2.01,10.91,6.91,.36,.42);
 }
 const by=gy(-66,-34),d=yard.at(-66,by,-34,.15);
 d.block(l.earth,0,-5.16,0,46,28,3);
 for(let i=-2;i<=2;i++){
   d.block(l.sand,10.64*i,-4.79,0,2.79,29.55,4.83);
   d.block(iron,10.64*i,9.51,0,3.04,.62,5.16);
 }
 for(let i=0;i<5;i++){
    const px=-24.61+i*5.14;
    roof.block(iron,px,1.52,-22,4.71,.13,2.43);
    f.block(l.bronze,px,1.64,-22,3.9,.19,.36);
 }
 fire.material.onBeforeCompile=s=>{
    s.uniforms.clock=ctx.time;
    s.vertexShader='uniform float clock;\n'+s.vertexShader.replace('#include <color_vertex>',`
       #include <color_vertex>
       float x=clock*3.73+position.x*.42;
       vColor.rgb*=.95+.118*sin(x)+.07*sin(x*1.53+position.y*.61);
    `);
 };
 fire.material.customProgramCacheKey=()=>'amber-oven-v1';
 finish(near,m,roof,f,fire,yard);
 halos(g,'Furnace light',spots,ctx.scale,.86);
}


// Static towers are seated on four independent foundations. Only the jib
// and its slung load pivot. The original two sweeps and fixed derrick stay.
function derrick(g,ctx,root,ironwork,inlay,lamp,glints,index,x,z,ground){
 const stand=ground(x,z),a=Math.atan2(z,-x);
 const floor=root.at(x,stand,z,0);
 let deck=stand+4;
 const feet=[];
 for(const s of [-1,1])for(const t of [-1,1]){
   const X=x+s*3.44,Z=z+t*3.44,y=ground(X,Z);
   deck=Math.max(deck,y+2.2);
   feet.push([X,y,Z]);
 }
 const pivot=Math.max(stand+38,deck+26),h=pivot-deck;
 root.block(l.earth,x,deck-11.59,z,9.41,22.76,9.41);
 for(let k=0;k<4;k++)root.block(l.ochre,x,deck-2.15-4.41*k,z,9.46,.79,9.46);
 ironwork.drum(l.iron,x,deck+1.27,z,3.73,.72,8);
 for(const [u,y,w]of feet){
   const low=Math.min(deck-2,y-8);
   root.block(l.earth,u,(deck+low)/2,w,3.63,deck-low+1.17,3.63);
   root.block(l.ochre,u,deck-1.1,w,4.11,1.31,4.11);
   const p=[x+.551*(u-x),pivot-1,z+.551*(w-z)];
   ironwork.beam(l.oak,[u,deck,w],p,1.12);
   inlay.rod(copper,[u,deck+.1,w],[u,deck+1.26,w],1.04,7);
 }
 floor.block(l.iron,0,deck-stand,.15,10.11,1.82,10.23);
 for(let i=1;i<4;i++){
   const y=deck+i*h*.254,r=3.66-.424*i;
   for(const s of [-1,1]){
     ironwork.block(l.iron,x+r*s,y,z,.84,1.05,r*2.22);
     ironwork.block(l.iron,x,y,z+r*s,r*2.22,1.05,.84);
     ironwork.beam(l.cedar,[x-r*s,y,z+r*s],[x+r*s,y-h*.249,z+(r+.29)*s],.71);
     ironwork.beam(l.cedar,[x+r*s,y,z+r*s],[x+(r+.26)*s,y-h*.249,z-(r+.23)*s],.71);
   }
 }
 ironwork.drum(iron,x,pivot-.87,z,4.58,1.32,12);
 ironwork.drum(l.gold,x,pivot-.19,z,4.1,.61,12);
 const arm=group(g,'Salvage crane '+(index+1)),w=new Garden(arm,'Travelling jib','wood',true);
 arm.position.set(x,pivot,z);
 for(const s of [-1,1]){
    w.beam(l.cedar,[-7.66,2.06,s*1.02],[38.93,9.79,s*1.02],1.11);
    w.beam(l.oak,[-7.51,4.53,s],[38.87,12.22,s],.83);
    w.beam(l.oak,[0,0,1.61*s],[0,18.61,s*.41],1.21);
    w.beam(l.iron,[0,17.67,s*.62],[37.84,12.36,s],.39);
    w.beam(iron,[0,17.67,s*.62],[-7.21,4.92,s],.34);
    for(let i=0;i<11;i++){
      const u=-6.36+3.95*i,y=2.22+i*.65;
      const d=i%2?-1:1;
      w.beam(i%3?copper:l.sand,[u,y+(d>0?0:2.55),s],[u+3.95,y+.658+(d<0?0:2.55),s],.46);
    }
    w.block(iron,-5.81,2.46,1.44*s,5,5.72,.48);
    w.rod(iron,[37.26,11.51,s*.56],[37.26,-13.68,s*.56],.193,5);
    w.beam(copper,[37.26,-13.68,s*.56],[37.26,-18.41,3.13*s],.364);
    w.block(iron,37.26,-19.33,s*3.23,1.1,3.54,.47);
 }
 w.block(l.earth,-5.81,2.46,0,4.91,5.71,3.19);
 w.block(iron,0,.88,0,4.88,1.41,4.67);
 for(const x of [0,37.26]){
    const y=x===0?18.08:11.47;
    w.drum(l.iron,x,y,0,1.71,2.57,10,pi*.5);
    for(const s of [-1,1])w.drum(l.gold,x,y,s*1.43,1.17,.49,9,pi*.5);
 }
 w.block(l.oak,37.26,-21.05,0,8.29,.94,7.04);
 if(index===2)w.block(l.sand,37.26,-18.63,0,6.21,4.26,5.67);
 else{
   w.block(l.iron,37.26,-19.82,0,7.62,1.72,6.21);
   for(let k=0;k<3;k++)w.drum(index?l.bronze:l.cedar,37.26,-18.13,-1.88+k*1.86,.83,6.98,7,0,0,pi*.5);
 }
 w.mount();arm.rotation.y=a;
 if(index!==1)ctx.anim.push(t=>{if(ctx.active())arm.rotation.y=a+.5*sin(t*.25+index*2)});
 for(const s of [-1,1]){
   lamp.gem(l.light,x+3.51*s,deck+1.61,z+3.51*s,.89,1.44,.89);
   glints.push([x+3.51*s,deck+1.61,z+3.51*s,10.42,l.light,.66]);
 }
}


export function heapworks(g,ctx,fl){
 const ground=(x,z)=>ctx.heightAt(g.position.x+x,g.position.z+z);
 const rng=seed(834),near=closeWork(g,ctx,518);
 const mound=new Garden(g,'Slag and freestone','stone',true),
   metal=new Garden(g,'Discarded engines','wood',true),
   inlay=new Garden(near,'Scrap and shavings','stone'),
   lamps=new Garden(g,'Salvage lamps','light'),spots=[];
 const gears=[[],[],[]];
 const crest=r=>fl+21.26*Math.sqrt(Math.max(0,1-r*r/(44*44)));
 mound.patch(32,10,(u,v,i,j)=>{
   const r=44*v,a=u*TAU;
   return [r*cos(a),crest(r)-1.5-5*v+.76*sin(a*9)*v,.82*r*sin(a),shade(l.earth,coal,.24+.48*rng())];
 });
 for(let i=0;i<128;i++){
   const a=2.39996*i,r=46*Math.sqrt((i+.6)/128);
   const x=cos(a)*r,z=sin(a)*r*.82,h=ground(x,z);
   const y=Math.max(crest(r)-2.16-4*r/44,h);
   if(i%5===2&&r>26)mound.oval(0x634531,x,y-4.13,z,4.45,4.72,3.39,a);
   const col=shade(0x58362b,0xb27346,rng());
   if(i%5===0){
      const size=(i%10?4.52:8.37)+rng()*3.72;
      // Bury a portion of each tilted wheel in the slag.
      gears[(i/5)%3].push([x,y+.39,z,a,size*.1,-pi/2+1.02*sin(1.36*i),i*.72]);
   }else if(i%5===2){
     const w=rng()*6.87+3.57;
     mound.block(i%3===0?bone:0x987452,x,y-.71,z,w,4.28,w*.72,.42*rng(),a,.53*rng());
   }else if(i%4===0){
     const tip=[x+sin(a)*9,y+2.61,z+cos(a)*9];
     metal.rod(i%8?iron:copper,[x,y-2,z],tip,1.39,8);
     inlay.rod(black,between([x,y-2,z],tip,.947),between([x,y-2,z],tip,1.011),1.19,8);
   }else {
     mound.oval(col,x,y-1.49,z,3.01+3.46*rng(),3.71,4.17,i);
     if(i%3)metal.block(i%2?l.iron:0x784533,x,y+1.18,z,11,1.14,1.13,0,a,.68*sin(a));
   }
   for(let k=0;k<3;k++){
     const u=x+3.04*(rng()-.5),v=z+2.61*(rng()-.5),yy=Math.max(ground(u,v),crest(Math.hypot(u,v/.82))-2.05-5*r/44);
     inlay.gem(k===0?copper:k===1?l.ash:0x423735,u,yy+.63,v,.83,.94,1.39,a);
   }
 }
 for(let j=0;j<gears.length;j++){
   const teeth=new Garden(g,'Scrapped flywheels '+j,'stone',true);
   teeth.material.metalness=.32;
   const c=[0x835035,0x9e6e33,0x3b5354][j];
   gear(teeth,0,0,0,10,0,c,12+j*2);
   teeth.hoop(l.iron,0,0,0,5.91,.6,0,0,16);
   teeth.drum(j===0?copper:0xe6c07d,0,0,2.14,1.61,1.18,7,pi/2);
   repeatCarving(teeth,gears[j]);
 }
 for(const [i,a] of [.6,2.7,4.6].entries()){
   derrick(g,ctx,mound,metal,inlay,lamps,spots,i,70*cos(a),56*sin(a),ground);
 }
 finish(near,mound,metal,inlay,lamps);halos(g,'Hoist light',spots,ctx.scale,.73);
}


const soul=0x82e5fb;
function bell(b,h,x,y,z,s){
 const profile=[[0,.12],[-.16,.32],[-.29,.37],[-.82,.45],[-1.1,.64],[-1.16,.73],[-1.28,.71],[-1.28,.61],[-.37,.21]];
 b.patch(12,8,(u,v,i,j)=>{
   const [dy,r]=profile[j];
   return [...atR(u*TAU,r*s,y+s*dy,x,z),j>6?0x674126:j===5||j===2?l.light:j===3?l.gold:l.bronze];
 });
 b.drum(l.iron,x,y-.83*s,z,.061*s,1.24*s,5);
 b.oval(l.bronze,x,y-1.39*s,z,.146*s,.17*s,.16*s);
 b.hoop(l.iron,x,y+.19*s,z,.233*s,.058*s,0,0,8);
 h.drum(l.gold,x,y-.93*s,z,.508*s,.057*s,12);
}

function spiritWheel(g,ctx){
 const wheel=group(g,'Spirit mill wheel');
 wheel.position.set(4,20.64,19.33);
 const mill=new Garden(wheel,'Wheel, paddles and iron tyres','wood',true),strip=new Garden(wheel,'Spirit scoops','light');
 for(const s of [-1,1]){
   const z=s*2.74;
   mill.hoop(l.oak,0,0,z,17.75,1.11,0,0,32);
   mill.hoop(copper,0,0,z*1.22,17.95,.347,0,0,32);
   mill.hoop(iron,0,0,z,13.52,.677,0,0,32);
   for(let j=0;j<12;j++){
      const a=TAU*j/12,p=r=>[r*cos(a),r*sin(a),z];
      mill.beam(j%2?l.cedar:l.oak,p(2.72),p(17.47),1.02,.93);
      mill.beam(copper,p(3.11),[13.61*cos(a+.52),13.61*sin(a+.52),z],.42);
      mill.drum(l.gold,...p(13.65),.669,1.65,7,pi/2);
   }
   mill.drum(iron,0,0,z,4.37,1.66,12,pi/2);
   mill.drum(l.bronze,0,0,1.36*z,3.42,.86,12,pi/2);
 }
 for(let i=0;i<24;i++){
    const t=i*TAU/24;
    mill.block(i%3?0x995f3a:verdigris,18.56*cos(t),18.56*sin(t),0,2.52,.56,6.42,0,0,t-.21);
    strip.block(soul,19.75*cos(t),19.75*sin(t),0,.347,.62,5.91,0,0,t-.21);
    mill.drum(iron,17.49*cos(t),17.49*sin(t),0,.37,7.59,7,pi/2);
 }
 gear(mill,0,0,4.66,4.36,0,l.gold,12);
 strip.gem(soul,0,0,5.81,1.04,1.48,.634);
 mill.drum(l.iron,0,0,-1.26,1.67,12.52,9,pi/2);
 finish(null,mill,strip);
 // The submerged edge travels downstream along local +X.
 ctx.anim.push(t=>{if(ctx.active())wheel.rotation.z=t*.5});
}

export function boneMill(g,ctx){
 const near=closeWork(g,ctx,493),spots=[];
 const mill=fired(new Garden(g,'Ossuary mill','stone',true)),
   wood=new Garden(g,'Clerestory and belfry','wood',true),
   lights=new Garden(g,'Windows of the mill','light'),
   fine=new Garden(near,'Belfry chains and louvres','wood');
 const ox=g.position,cy=cos(g.rotation.y),sy=sin(g.rotation.y);
 const floor=(x,z)=>ctx.heightAt(ox.x+cy*x+sy*z,ox.z+cy*z-sy*x)-ox.y;
 mill.block(0xb28862,0,11.61,0,36,28.79,26);
 gable(mill,wood,fine,0,26,0,36,26,12,l.earth);
 for(const s of [-1,1]){
   const x=s*18;
   mill.block(l.earth,x,2.3,0,2.14,6.66,27.83);
   wood.block(verdigris,x,22.44,0,1.21,1.81,26.76);
   for(let i=-1;i<=1;i++)archWindow(mill,fine,lights,x,7.37,8.21*i,s*pi/2,2.22,8.32,soul,3);
   gear(wood,x,s===1?28.4:28.15,0,4.54,s*pi/2,copper,12);
   for(const t of [-1,1]){
      mill.block(l.earth,x,12.5,12.53*t,2.07,26.81,2.71);
      for(let i=1;i<5;i++)fine.block(l.sand,x,i*5.52,12.53*t,2.45,1.18,2.82);
   }
 }
 for(let i=-1;i<=1;i++){
    archWindow(mill,fine,lights,9.53*i+3.59,7.15,13,0,2.78,8.32,soul,3);
    archWindow(mill,fine,lights,8.92*i+4.28,8,-13,pi,2.43,8.83,0xffbd57,3);
 }
 wood.block(iron,0,20.19,13.33,35.39,3.46,.97);
 wood.block(l.bronze,0,22.14,13.57,35.42,.51,1.19);
 for(const x of [-16.88,16.88]){
    wood.block(l.oak,x,10.52,13.73,1.43,21.14,1.13);
    wood.beam(l.cedar,[x,11.57,13.67],[x*.61,20.3,13.79],1.32);
 }
 spiritWheel(g,ctx);


 const bx=-12,bz=-14;
 mill.block(l.earth,bx,21.21,bz,12.24,48.82,12.41);
 for(const y of [11.6,22.45,35.61,42.27,45.79])mill.block(l.sand,bx,y,bz,13.35,1.39,13.71);
 for(const s of [-1,1]){
    archWindow(mill,fine,lights,bx+s*6.12,36.72,bz,s*pi/2,1.39,3.25,soul,2);
    archWindow(mill,fine,lights,bx+s*2.61,28.97,bz-6.21,pi,1.31,4.25,soul,2);
    for(const t of [-1,1]){
       const x=bx+s*5.87,z=bz+t*5.87;
       wood.block(l.oak,x,51.27,z,1.41,11.19,1.41);
       wood.block(l.gold,x,46.53,z,1.72,.91,1.72);
       fine.beam(copper,[x,50.82,z],[x-s*4.56,55.33,z],.637);
       fine.beam(copper,[x,50.82,z],[x,55.33,z-t*4.56],.637);
    }
 }
 wood.block(l.iron,bx,56.15,bz,15.46,1.77,15.46);
 wood.block(l.oak,bx,55.02,bz,12.51,1.54,1.02);
 mill.cone(verdigris,bx,61.58,bz,10.82,10.31,4,.21,pi/4);
 for(const s of [-1,1])for(const t of [-1,1])wood.beam(l.gold,[bx+s*7.66,56.52,bz+t*7.66],[bx,69,bz],.51);
 wood.drum(l.gold,bx,67.37,bz,1.68,1.39,8);
 lights.gem(soul,bx,69.45,bz,1.19,2.36,1.22);
 spots.push([bx,69.31,bz,11.56,soul,.57]);
 for(let i=-1;i<=1;i++){
    const pin=group(g,'Bell '+(i+2));
    pin.position.set(bx+i*3.44,54.06,bz);
    const cast=new Garden(pin,'Bronze sorting bell','stone',true);
    cast.material.metalness=.36;cast.material.roughness=.44;
    bell(cast,cast,0,-.24,0,i===0?2.77:1.61);cast.mount();
    ctx.anim.push(t=>{
       if(!ctx.active())return;
       const dt=(t+6+i*1.88)%9.18;
       pin.rotation.x=.81*sin(dt*6.33)*Math.exp(-1.14*dt);
    });
 }
 // Recesses follow the hillside, with arches cast around each opening.
 // Leave a clear slot under the waterwheel for the current.
 for(let i=0;i<11;i++){
    const z=-33+i*6.6,x=-29.13;
    const h=floor(x,z);
    const a=mill.at(x,h-.91,z,pi/2),w=fine.at(x,h-.91,z,pi/2),b=lights.at(x,h-.91,z,pi/2);
    if(Math.abs(z-19)<4){
       a.block(l.earth,0,16.51,0,6.91,9.76,5.38);
       a.arch(l.sand,0,9.43,2.87,3.46,.91,1.33,9,l.marble);
    }else a.block(l.earth,0,8.21,0,6.69,25.44,5.36);
    a.block(l.sand,0,20.85,0,6.79,1.13,6.17);
    for(let j=0;j<3;j++){
      if(j<2&&Math.abs(z-19)<4)continue;
      const y=4.16+j*6.12;
      a.block(black,0,y,2.72,4.63,3.73,.34);
      a.arch(l.ochre,0,y+1.26,2.96,2.14,.861,.81,6,l.sand);
      a.block(l.ash,0,y-1.78,3.18,5.46,.68,1.69);
      w.block(l.marble,0,y-.88,3.28,2.99,.91,.93);
      b.gem((i+j)%3?soul:l.light,0,y,3.39,.61,.79,.38);
    }
 }
 finish(near,mill,wood,lights,fine);
 halos(g,'Belfry glimmer',spots,ctx.scale,.91);

}


// One continuous flow coordinate up to the fork and down both branches.
// The middle of the current hugs the terrain independently of the edges.
export function spiritStream(scene,ctx,start,E,H1,H2){
 const pos=[],uv=[],idx=[],edges=[];
 const ribbon=(p,q,r,phase,root)=>{
   const dx=q[0]-p[0],dz=q[1]-p[1],len=Math.hypot(dx,dz);
   const nx=-dz/len,nz=dx/len,rows=Math.ceil(len/1.34),cols=8;
   for(let i=0;i<=rows;i++){
     const t=i/rows,d=t*len;
     const meander=root?.39:3.1;
     const curl=meander*sin(t*pi)*(sin(t*7.8+phase)+.38*sin(t*15.34));
     for(let j=0;j<=cols;j++){
       const u=j/cols*2-1,spread=r*(1.19+.132*sin(d*.148))*(root?1:1+.44*Math.exp(-t*9));
       const x=p[0]+dx*t+nx*(u*spread+curl),z=p[1]+dz*t+nz*(u*spread+curl);
       const y=ctx.heightAt(x,z)+1.14+.39*(1-u*u);
       const k=pos.length/3;
       pos.push(x,y,z);uv.push(u,phase+d);
       edges.push(root?Math.min(1,d/13,(len-d)/6):Math.min(1,(d+5)/12,(len-d)/8));
       if(i&&j)idx.push(k-cols-2,k-1,k,k-cols-2,k,k-cols-1);
     }
   }
   return len;
 };
 const len=ribbon(start,E,3.58,0,true);
 ribbon(E,H1,2.98,len,false);ribbon(E,H2,3.08,len,false);
 // The two pools share the stream material and draw call. Negative rim
 // marks the disks. Their UVs measure distance from each bell, not the fork.
 for(const [x,z] of [H1,H2]){
   const y=ctx.heightAt(x,z)+3.27,o=pos.length/3;
   pos.push(x,y,z);uv.push(0,0);edges.push(-1);
   for(let i=0;i<24;i++){
      const u=cos(i*TAU/24),v=sin(i*TAU/24);
      pos.push(x+10.08*u,y,z+10.08*v);uv.push(u,v);edges.push(-1);
      idx.push(o,o+1+(i+1)%24,o+i+1);
   }
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 geo.setAttribute('rim',new T.Float32BufferAttribute(edges,1));geo.setIndex(idx);
 const mat=new T.ShaderMaterial({
   side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
   uniforms:{clock:ctx.time},
   vertexShader:`
     attribute float rim;varying vec3 st;
     void main(){
       st=vec3(uv,rim);
       gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
     }`,
   fragmentShader:`
     uniform float clock; varying vec3 st;
     void main(){
       if(st.z<0.){
         vec2 v=st.xy;
         float r=length(v),q=length(v-vec2(.35*sin(clock*.97),.38*cos(clock*1.2)));
         float wave=sin(23.*r-clock*3.7+sin(4.2*v.x+clock*.5))*.5+.5;
         float flicker=.5+.5*cos(q*16.-clock*4.);
         float rim=1.-smoothstep(.86,.995,r);
         float spark=pow(wave,6.)*(.32+.46*flicker)+.24*pow(flicker,5.);
         vec3 c=mix(vec3(.065,.26,.315),vec3(.24,.67,.74),rim*(.31+.49*(1.-r)));
         gl_FragColor=vec4(c+rim*spark*vec3(.37,.48,.51),.94);
         return;
       }
       float a=st.y*.165-clock*1.72;
       float u=st.x+.107*sin(a+sin(st.y*.12))+.053*sin(.583*a+st.x*7.);
       float edge=1.-smoothstep(.41,.998,abs(u));
       float centre=exp(-4.52*u*u);
       float smoke=sin(3.45*a+u*13.+cos(st.y*.371))*.42+.51;
       float mote=fract(st.y/17.-clock*.91+.17);
       float echo=.41*cos(.101*st.y+clock)+.08*sin(st.y*.36-clock*4.);
       float tail=exp(-18.*(u-echo)*(u-echo))*smoothstep(.0,.81,mote)*(1.-smoothstep(.78,.965,mote));
       float ripple=.5+.5*sin(21.*length(vec2(u,.26*sin(a)))-5.*clock);
       float braid=.5+.5*cos(24.*u+1.7*sin(.74*a+u*3.));
       float strength=clamp(.19*centre+.72*tail+.21*smoke+.12*ripple+.16*braid,0.,1.);
       float alpha=edge*(.31+.41*strength+.29*centre)*st.z;
       vec3 tint=mix(vec3(.09,.46,.71),vec3(1.18,1.28,1.36),strength);
       gl_FragColor=vec4(tint,alpha);
     }`});
 const flow=new T.Mesh(geo,mat);flow.name='Forked spirit current';flow.raycast=()=>{};
 flow.renderOrder=1;scene.add(flow);
}

export function sortingBells(g,x,y,z){
 const b=new Garden(g,'Receiving bells','stone'),c=new Garden(g,'Cantilevered frames','wood');
 const side=c.at(x,y,z);
 side.block(coal,0,20.68,0,17.61,1.21,2.61);
 side.block(copper,0,21.49,0,18.21,.46,3.26);
 for(const s of [-1,1]){
   for(const t of [-1,1]){
     side.beam(l.cedar,[s*8,14,t*8],[s*3.26,19.87,t*8],.86);
     side.post(l.gold,s*8,19.04,t*8,1.01,.83,8);
   }
   side.block(l.oak,8*s,20,0,1.66,1.61,17.67);
 }
 for(let i=-1;i<=1;i++)bell(b,b,x+4.87*i,y+19.19,z,i===0?3.14:2.33);
 b.hoop(l.ochre,x,y+3.16,z,10.42,.56,0,pi/2,24);
 finish(null,c,b);
}


export function receivingYard(g,o,y,hAt,side){
 const rng=seed(615+side),m=new Garden(g,'Sorting bays','stone',true),
       wood=new Garden(g,'Overhead carriers','wood'),rim=new Garden(g,'Signs of the ossuary','light');
 sortingBells(g,o[0],y,o[1]);
 // All five carriers start at the head of the bell frame. Their outer
 // supports straddle the sorting bins because the ground is steep here.
 wood.drum(iron,o[0],y+21.83,o[1],7.41,1.74,12);
 wood.cone(verdigris,o[0],y+23.63,o[1],7.82,3.1,12,.23);
 rim.gem(soul,o[0],y+26.88,o[1],1.67,3.11,1.67);
 for(let i=0;i<5;i++){
   const a=i*1.2566+.6*side,co=cos(a),si=sin(a),height=(r,s=0)=>hAt(r*co-s*si,r*si+s*co);
   const base=height(36);
   const p=(r,h,s)=>[o[0]+r*co-s*si,h,o[1]+r*si+s*co];
   const b=m.at(...p(36,base,0),-a);
   const top=base+8.34;
   // The old walls started at a single centre height, leaving an open
   // underside on the downhill corners. Embed each stone into the bank.
   for(const s of [-1,1]){
     for(let q=0;q<4;q++){
       const r=28.5+5*q,low=Math.min(base-1,height(r,s*10.6)-4.1);
       b.block(q%2?l.ochre:l.earth,r-36,(low+top)*.5-base,s*10.6,5.07,top-low,1.81);
       b.block(l.sand,r-36,8.41,s*10.6,5.01,.93,2.41);
     }
   }
   for(let k=0;k<4;k++){
     const s=(k-1.5)*5.6,lo=Math.min(base-1,height(46,s)-4.5);
     b.block(l.earth,10,(lo+top)*.5-base,s,2.38,top-lo,5.74);
     b.block(l.sand,10,8.42,s,2.91,.96,5.78);
   }
   const floor=Math.min(base-4,height(27,-9)-3,height(27,9)-3,height(44,9)-3,height(44,-9)-3);
   b.block(0x726052,0,(floor-base)*.5,0,18.96,base-floor,19.6);
   for(let j=0;j<12;j++){
      const t=j*pi/6;
      m.oval(j%2?0xb7a082:0x9c8264,...p(36+5.66*cos(t),base+1.13,5.81*sin(t)),3.21,2.61,3.86,a);
   }
   m.oval(0xcdbb99,...p(36,base+1.63,0),6.63,3.33,6.38,-a,true);
   const head=Math.max(top+5.51,height(26)+16,height(23)+15,y+14.77);
   const mid=Math.max(y+21.89,height(18)+15,(head+y+22)*.5);
   for(const s of [-1,1]){
     const z=4.59*s,lo=Math.min(height(30,z)-1.46,base-3.71);
     wood.beam(l.oak,p(30,lo,z),p(30,head,z),1.04);
     wood.beam(l.cedar,p(30,head-5.71,z),p(30,head,.38*s),.77);
     wood.beam(iron,p(30,head-6.2,z),p(21,lerp(mid,head,.26),1.31*s),.48);
     for(const [d0,d1,h0,h1] of [[4,18,y+22,mid],[18,30,mid,head]]){
       const A=p(d0,h0,1.39*s),C=p(d1,h1,1.39*s);
       wood.rod(copper,A,C,.36,6);
       wood.rod(l.oak,p(d0,h0-.81,1.39*s),p(d1,h1-.81,1.39*s),.39,5);
       if(s<0)for(let n=0;n<6;n++){
          const t=(n+.5)/6;
          wood.block(n%3===2?verdigris:l.cedar,...p(lerp(d0,d1,t),lerp(h0,h1,t)-.42,0),1.83,.65,3.18,0,-a);
       }
     }
   }
   wood.beam(iron,p(30,head,-5.61),p(30,head,5.61),1.32);
   wood.beam(l.earth,p(30,head-.57,0),p(33,base+6.83,0),2.21,2.06);
   rim.gem(i%3===0?soul:l.light,...p(30,head+1.32,0),.9,1.41,.9);
 }
 for(let k=0;k<7;k++){
   const a=k*TAU/7+.49+side,d=54+8*rng();
   const scale=3+2.87*rng();
   for(let j=0;j<9;j++){
     const u=cos(a)*d+cos(j*2.3999)*scale*rng(),v=sin(a)*d+sin(j*2.3999)*scale*rng();
     const h=hAt(u,v),x=o[0]+u,z=o[1]+v;
     m.oval(j%3?0xad967b:bone,x,h-.31,z,2.41,1.84,2.24,-a);
     wood.block(l.marble,x,h+1.15,z,3.42,.62,.71,0,j*.98,.38);
   }
 }
 finish(null,m,wood,rim);
}
