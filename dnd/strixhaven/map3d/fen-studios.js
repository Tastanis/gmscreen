import {T,Garden,seed,fen as f,sin,cos,pi,TAU,shade,lerp,between,closeWork,finish,lamp,halos} from './marsh-craft.js';
import {waterline} from './fen-water.js';

// Clear wet glass with a stronger tint seen at low angles. Leading, the
// lanterns behind it, and the panes all use the same sweep parameters.
export function glazing(g,name,amount=.28){
 const kit=new Garden(g,name,'flora');
 const m=kit.material;
 Object.assign(m,{opacity:amount,transparent:true,forceSinglePass:true,depthWrite:false,roughness:.16,metalness:.21,envMapIntensity:1.28});
 m.onBeforeCompile=s=>{
   s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
     float sheen=pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),2.3);
     outgoingLight+=vec3(.106,.178,.189)*sheen;
     diffuseColor.a+=.29*sheen;
     #include <opaque_fragment>`);
 };
 return kit;
}

// Rounded doors and the fanlight are in a single coordinate frame. The
// jamb, latch and rail never separate as a door is scaled or rotated.
export function threshold(m,light,spots,x,y,z,rot,R,h,hue,oil=f.oak,hang=true){
 const a=m.at(x,y,z,rot),l=light.at(x,y,z,rot);
 const ring=R*.217,fn=(v)=>h+Math.sqrt(Math.max(0,R*R-v*v));
 m.patch(18,1,(p,t)=>{const u=(p*2-1)*R;return [...a.p(u,t*fn(u),0),f.dark]});
 for(let i=0;i<10;i++){
   const dx=(i-4.5)*R*.2,H=h+.03*R;
   a.block(i%2?oil:shade(oil,f.cedar,.21),dx,H*.5,.04*R,R*.188,H,R*.08);
 }
 light.patch(20,1,(s,t)=>{const u=(s*2-1)*R*.96;return [...l.p(u,lerp(h,fn(u),t),.046*R),hue]});
 for(const side of [-1,1]){
   a.post(f.dark,side*(R+ring*.5),h*.49,0,ring*.84,h*1.04,7);
   for(const v of [.22,h*.28,h*.93])a.post(f.bronze,side*(R+ring*.5),v,0,ring,ring*.48,8);
   if(hang)lamp(m,light,spots,...a.p(R*side*1.35,.84*h,R*.34),R*.32,hue);
   for(const v of [.21,.69]){
     a.block(f.iron,side*.67*R,v*h,.093*R,.72*R,.081*R,.07*R);
     a.gem(f.gold,side*.34*R,v*h,.15*R,.068*R,.062*R,.06*R);
   }
   a.gem(f.copper,side*.143*R,h*.51,R*.19,.078*R,.092*R,.09*R);
 }
 a.block(f.dark,0,h*.5,.117*R,.058*R,h,.062*R);
 a.block(f.copper,0,h,.132*R,R*2,.108*R,.15*R);
 a.arch(f.oak,0,h,0,R+ring*.44,ring*1.26,ring*1.81,13,f.copper);
 a.wheel(f.gold,0,h,.19*R,R+.04,.029*R,18,pi);
 for(let i=1;i<6;i++){
   const t=i*pi/6;a.rod(f.dark,[0,h,R*.105],[R*cos(t),h+R*sin(t),R*.105],R*.042,4);
 }
 a.wheel(f.dark,0,h,R*.128,R*.35,R*.054,9,pi);
 a.block(f.stone,0,.1,.48*R,R*2.58,.38,R*1.05);
}

export function creeper(kit,path,rnd,length=1.5,hue=f.lichen,flowers=false){
 kit.cane(f.leaf,path,.115*length,.028*length,path.length*2,4);
 for(let j=1;j<path.length;j++){
   for(let k=0;k<3;k++){
     const p=between(path[j-1],path[j],.11+k*.42),side=(j+k)%2?1:-1;
     kit.blade(p,1.29*side+rnd(),length*(.61+rnd()*.38),-length*(.36+rnd()*.42),length*.43,length*.3,0x26472d,hue,length*.24,3);
     if(flowers&&k===2&&rnd()>.52)kit.blossom(p[0],p[1],p[2],length*.53,0xf4bdd0);
   }
 }
}

function glasshouse(g,ctx,title){
 const near=closeWork(g,ctx,578),light=new Garden(g,title+' • lights','light'),
       structure=new Garden(g,title+' • joinery','wood',true),fine=new Garden(near,title+' • tracery','stone'),
       plants=new Garden(near,title+' • nursery','flora'),glass=glazing(g,title+' • leaded glass'),spots=[];
 const close=()=>{
   finish(near,structure,light,plants,fine,glass);
   halos(g,'Lamps & glow caps',spots,ctx.scale,1.2);
 };
 return {near,light,structure,fine,plants,glass,spots,close};
}

export function greenward(g,ctx){
 const {near,light,structure:m,fine,plants,glass,spots,close}=glasshouse(g,ctx,'Greenward');
 const rnd=seed(444),water=waterline(near,ctx.time);
 const at=(x,v,r=19.68)=>[x,2+sin(v)*r,cos(v)*r];
 const tints=[0xa7e0c7,0x84bbb7,0x8bcbbd,0x7fb4b3,0xa2d0bf];
 // Panels sit between six living arches. The small dormer over the
 // front door replaces the lower part of two panes in the central bay.
 for(let j=0;j<12;j++){
   const a=pi*j/12,b=a+pi/12;
   if(j!==0){
     const start=j<3?7.3:0;
     for(const sign of [-1,1])m.rod(j%3===0?f.copper:f.verdigris,at(sign*start,a),at(sign*30,a),j%3===0?.285:.171,5);
   }
   for(let i=0;i<10;i++){
     if(j<2&&(i===4||i===5))continue;
     const x=-30+i*6,XX=x+6,tone=tints[Math.floor(rnd()*5)];
     glass.patch(1,2,(u,v)=>[...at(lerp(x,XX,u),lerp(a,b,v)),tone]);
     if(i%2&&!(j<2&&(i===3||i===5)))fine.cane(f.copper,[at(x,a),at(x,(a+b)/2),at(x,b)],.124,.124,2,4);
     if(j===3||j===8||j===0){
       const r=19.82;
       for(const side of [x,XX])fine.rod(f.bronze,at(side,a,r),at(x+3,b,r),.083,4);
       fine.gem(f.gold,...at(x+3,b,r),.24,.29,.26);
     }
   }
 }
 for(const side of [-1,1]){
   const X=side*30.24;
   glass.patch(24,1,(u,v)=>[X,2+v*19.63*sin(pi*u),v*19.63*cos(pi*u),tints[1]]);
   for(let k=0;k<=10;k++){
     const u=k*pi/10;
     fine.rod(f.copper,at(X,u,5.2),at(X,u),.204,5);
   }
   for(const r of [4.9,6,12.6])m.hoop(f.verdigris,X,2,0,r,.32,pi/2,0,18,pi);
   for(let j=0;j<3;j++){
     const x=side*(6+12*j),h=3.64;
     for(const s of [-1,1]){
       m.cane(0x624733,[[x-2*s,-2,26*s],[x+.31*s,h,21*s],[x-1.11*s,10.4,18*s],[x+1*s,16.7,14*s],[x,21.94,1.1*s]],.93,.29,11,5);
       const kx=x+side*.6;
       creeper(plants,[[kx,18.6,22.7*s],[kx+1,14,23.6*s],[kx-.41,10.2,23.4*s],[kx,6.15,23.8*s]],rnd,1.5,f.lichen,j%2===0);
       const root=[x,1.8,s*23.1];
       plants.fern(root,4.55,rnd,10);
       for(let k=0;k<4;k++){
         const tip=[x+(rnd()-.5)*5,3.1+rnd()*2.32,s*(24.36+rnd()*3)];
         plants.rod(f.leaf,root,tip,.103,4);plants.blossom(...tip,.86,k%2?0xf3a6ac:0xffd590);
       }
     }
     for(const t of [-1,1]){
       const s=t*(1.2+1.25*rnd());
       plants.fern([x,24,s],5.6,rnd,9);
       creeper(plants,[[x,25,s],[x+1.46,22.68,t*4.2],[x+3,20.57,t*8.4],[x+1.8,17.81,t*13.49]],rnd,1.72,f.reed,true);
     }
   }
 }
 // Bent leaf ribs over a projecting entrance.
 for(let j=0;j<4;j++){
   const z=14.6+j*3.3,H=14.92+(j===0?3:0);
   for(const sign of [-1,1]){
     const path=[[sign*6,1.4,z],[sign*5.9,9,z],[sign*4.6,12.5,z],[0,H,z]];
     m.cane(j===3?f.verdigris:f.oak,path,.64,.56,7,6);
     if(j===3)continue;
     glass.patch(1,5,(u,v)=>[sign*(1-v)*6.4,10.31+v*4.9+(j===0?2.6*(1-u)*v:0)+.66*sin(v*pi),z+3.3*u,0x8fc7a1]);
   }
 }
 m.block(f.bark,0,6,23.7,11.61,9.1,1);
 m.patch(12,1,(u,v)=>[(2*u-1)*5.86,9.61+v*(5.3-Math.abs(2*u-1)*4),24.11,0x513829]);
 threshold(m,light,spots,0,1.6,24.37,0,3.76,7.3,0xffce84,f.verdigris);
 for(const sign of [-1,1]){
   m.cane(f.bronze,[[0,13,24.46],[sign*3.28,11.35,24.46],[sign*5.2,8.75,24.46]],.26,.124,6);
   for(let j=0;j<4;j++)plants.blade([.4*sign,13.5,24.51],pi/2*sign,3.28-j*.61,1.25+j*.65,.39,.16,f.leaf,f.lichen,.2);
   const p=[sign*9,6.3,22.6];plants.fern(p,4.3,rnd);
   plants.blossom(p[0],8.21,p[2],1.52,0xffbcc9);
 }
 // Exterior wash basins. Thin paired suture vines arch over the taps.
 for(const s of [-1,1]){
   const x=s*22,z=24.36;
   m.cone(f.stone,x,2.32,z,2.41,-4.17,10,.57);
   m.cone(f.verdigris,x,4.48,z,4.38,-2.09,12,.51);
   m.hoop(f.copper,x,5.53,z,4.16,.25,0,pi/2,18);
   water.pond(x,5.58,z,4.03,0);
   fine.cane(f.copper,[[x,2,z-4.69],[x,8.31,z-4.57],[x,9.42,z-2.57],[x,8.88,z-.86]],.31,.22,10,6);
   water.pour([x,8.83,z-.86],[x,5.58,z+.42],.42,.06);
   for(let i=0;i<2;i++){
     const path=[];
     for(let j=0;j<=8;j++)path.push([x+.76*sin(j*1.61+i*pi),1+j*1.91,z-3.95+.76*cos(j*1.61+i*pi)]);
     plants.cane(i?f.moss:f.teal,path,.18,.12,15,5);
     for(let j=1;j<path.length;j++)plants.blade(path[j],i?1.4:-1.4,1.7,.6,.53,.37,f.leaf,f.lichen,.37,3);
   }
 }
 water.mount('Greenward rinse water');
 // The old apothecary's shelves, seen through the gable.
 for(let j=0;j<3;j++){
   const z=-14+j*12;
   for(const s of [-1,1]){
     fine.block(f.cedar,43+4.26*s,2.51-.8*s,z,.36,.43,6.06);
     fine.block(f.bronze,43,2.69,z+s*2.68,9.17,.33,.34,0,0,-.18);
   }
   for(let i=-1;i<=1;i++)plants.fern([43+2.71*i,1.88,z+.71],1.68,rnd,5);
 }
 for(let i=0;i<6;i++){
   const x=-41-i%2*2.6,y=2+Math.floor(i/4)*2,z=6+i%4*2.8;
   fine.drum(0xc87c59,x,y,z,i>3?1.19:1.45,.37,9);
   fine.drum(f.dark,x,y+.19,z,i>3?.92:1.14,.1,9);
   if(i>1)plants.fern([x,y+.25,z],2.21,rnd,6);
 }
 for(let j=0;j<2;j++){
   fine.block(f.oak,-24,6.44+2.6*j,-14.12,10.66,.37,1.04);
   for(let i=0;i<6;i++){
     const x=-28+i*1.62,y=7.31+2.6*j;
     fine.cone([f.verdigris,0x965246,f.bronze][i%3],x,y,-14,.54,1.31,6,.7);
     fine.drum(f.gold,x,y+.71,-14,.24,.27,6);
   }
 }
 for(const x of [-29.1,-18.88])fine.block(f.bark,x,6.37,-14.1,.58,5.76,.92);
 // The final bones are six units above this bank. A curving stair joins
 // them to the stone landing before the doorway, keeping the pool clear.
 for(let i=0;i<7;i++){
   const t=i/6;
   m.block(i%2?0x877761:f.stone,-14+13*t,lerp(4.99,-1.1,t),33.11-2.65*t,2.46,4.3,8.01,0,-.196);
 }
 close();
}

const spores=[0xfb8f52,0xb788de,0x7cebc1];

// Bioluminescence concentrates in the thin gills and pin-pricks at the
// crown. Lobed, mottled caps keep their silhouettes under the glass.
export function mushroom(tissue,cap,detail,spots,x,y,z,h,r,tone,rnd,rich=true){
 const shift=rnd()*TAU,lean=r*(rnd()-.5)*.56,tip=[x,y+h,z],k=rnd()*.21+.48;
 tissue.cane(v=>shade(0x927259,0xf1d5ad,v),[[x+lean,y-.46,z-.38],[x-lean*.79,y+h*.51,z+.121],tip],r*.32,r*.175,6,6);
 const S=(a,t)=>{
   const d=r*t*(1+.063*sin(6*a+shift)*t+.026*sin(3*a-shift));
   return [x+d*sin(a),y+h+r*(k*Math.pow(Math.max(0,1-t*t),.77)+(.057*cos(6*a+shift)+.061*sin(2*a)+.14*sin(a+shift))*t),z+d*cos(a)];
 };
 const dark=shade(0x24152e,tone,.123);
 cap.patch(rich?16:9,rich?5:3,(u,v)=>{
   const a=u*TAU,t=sin(v*pi/2),mix=(.64+.15*cos(6*a+shift)*v+.04*sin(11*a+shift))*v;
   return [...S(a,t),shade(dark,tone,Math.min(1,mix+.081*(1-v)))];
 },true);
 tissue.patch(rich?16:9,1,(u,t)=>[...between([x,y+h-.29*r,z],S(u*TAU,1),t),shade(0x886658,0xc3ad8b,t)]);
 if(!rich)return;
 tissue.cone(0xd1b489,x,y+h*.71,z,.36*r,-r*.32,8,.47);
 for(let i=0;i<15;i++){
   const a=i/15*TAU;
   detail.rod(shade(f.bone,tone,.31),[x,y+h-.32*r,z],S(a,.998),r*.024,3);
   if(i%2===0){
     const p=S(a,.19+rnd()*.62),w=r*(.04+.07*rnd());
     cap.gem(shade(0xffecd5,tone,.32),p[0],p[1]+.05,p[2],w,w*.54,w);
   }
 }
 if(spots)spots.push([x,y+h+.12*r,z,r*4.3,tone,.61]);
}

export function sporewind(g,ctx){
 const {light,structure:m,fine,plants,glass,spots,close}=glasshouse(g,ctx,'Sporewind');
 const rnd=seed(16026),ring=.328,step=TAU/16;
 const pane=(a,v,r=30)=>[r*sin(v)*sin(a),4+r*cos(v),r*sin(v)*cos(a)];
 const rows=[ring,.58,.82,1.05,1.31,pi*.5];
 const hues=[0x82c5ad,0x7dabb3,0x8ac6c7,0x96cebc,0x91c6b7];
 // The ventilating crown is open. Glass teeth rise only from the broken
 // collar, leaving a real gap for the tree and its braid of vines.
 rows.forEach((v,i)=>{
   m.hoop(i===0?f.copper:i%2?f.bronze:0x42776d,0,4+30*cos(v),0,30.11*sin(v),i===0?.92:.37,0,pi/2,48);
 });
 for(let i=0;i<16;i++){
   const a=step*i,b=a+step;
   const ribs=Array.from({length:8},(_,j)=>pane(a,lerp(ring,pi/2,j/7),30.13));
   if(i!==0)m.cane(f.verdigris,ribs,.56,.52,10,5);
   else m.cane(f.verdigris,ribs.slice(0,5),.56,.44,8,5);
   for(let j=1;j<rows.length;j++){
     if((i===15||!i)&&j>=4)continue;
     const top=rows[j-1],bot=rows[j],tone=hues[(i+3*j)%hues.length];
     glass.patch(3,3,(s,t)=>[...pane(lerp(a,b,s),lerp(top,bot,t)),tone],true);
     const mid=(a+b)*.5;
     fine.cane(f.bronze,[pane(mid,top),pane(mid,(top+bot)/2),pane(mid,bot)],.14,.14,2,4);
     if(j%2===1){
       for(const angle of [a,b])fine.cane(0x87a591,[pane(angle,top),pane(lerp(angle,mid,.7),lerp(top,bot,.46)),pane(mid,bot)],.109,.106,4,4);
       fine.gem(f.gold,...pane(mid,bot,30.25),.36,.51,.37,mid);
     }
   }
   const edge=pane(a,ring),left=pane(b,ring);
   const peak=[edge[0]*1.22+sin(a+.5),edge[1]+1+rnd()*6,edge[2]*1.23+cos(a+.5)];
   if(i%4)glass.patch(1,1,(s,t)=>[...between(between(edge,left,s),peak,t),0xc7ebdf]);
   if(i%3===1)fine.rod(f.verdigris,edge,peak,.17,4);
   if(i>0){
     const pt=pane(a,pi/2,32);
     const k=m.at(...pt,a);
     k.post(f.stone,0,-1.94,0,1.14,7.6,7);k.cap(f.copper,0,2.72,0,1.27,2.35,7,.142);
     if(i%2===0){
       lamp(m,light,spots,...k.p(0,4.52,0),1.43,i%4?0x94f5bb:0xffcb64);
       plants.fern(k.p(0,.36,.63),3.87,rnd);
     }
     if(i%3!==0){
       const P=(v,k)=>pane(a+k,v,30.95);
       creeper(plants,[P(ring,0),P(.59,-.06),P(.86,.08),P(1.14,.02),P(1.35,.12)],rnd,1.92,i%2?f.lichen:f.leaf,i%3===2);
     }
   }
 }
 // Lower wall and entrance bays beneath the leaded dome.
 for(let i=0;i<32;i++){
   if(i===0)continue;
   const a=i*TAU/32,k=m.at(sin(a)*32.5,0,cos(a)*32.5,a);
   k.block(i%2?0x73685a:0x635e50,0,2.18,0,6.31,4.21,1.94);
   k.block(f.verdigris,0,4.22,0,6.58,.46,2.47);
   if(i%2)k.block(f.bronze,0,.26,.97,4.11,.31,.36);
 }
 m.block(f.iron,0,5.78,31.83,10.81,11.51,1.68);
 m.patch(16,1,(u,v)=>[5.56*cos(u*pi),11+v*5.54*sin(u*pi),32.48,0x483130]);
 const frame=m.at(0,0,32.38);
 // Fit both sides of the vestibule to the last uninterrupted ring.
 for(const sd of [-1,1]){
   const framePoint=(u,v)=>{
     const top=pane(sd*step*u,rows[3],30.1);
     const front=[sd*8.47*u,18.9-8.66*u*u,32.36-1.67*u*u];
     return between(top,front,v);
   };
   glass.patch(6,2,(u,v)=>[...framePoint(u,v),0x66978d]);
   glass.patch(4,1,(u,v)=>[...between(pane(sd*step,lerp(rows[3],pi/2,u)),between(framePoint(1,1),[sd*8.5,3.8,31.2],u),v),0x719a8b]);
   m.cane(f.verdigris,[0,.25,.5,.75,1].map(t=>framePoint(t,1)),.42,.39,6,6);
   for(const t of [0,.5,1])m.rod(f.bronze,framePoint(t,0),framePoint(t,1),.22,5);
   fine.rod(f.copper,[sd*6.87,1.2,33.88],[sd*6.87,10,33.88],.24,5);
   frame.block(f.slate,sd*6,.35,5.3,1.61,2.14,8.37,0,.31);
   plants.fern([6.6*sd,.91,37.89],3.87,rnd);
 }
 frame.wheel(f.copper,0,15.88,1.78,1.56,.24,15);
 light.drum(0xf7bf5c,0,15.88,34.15,1.37,.29,14,pi/2);
 frame.wheel(f.iron,0,15.88,1.97,.83,.18,12);
 for(let j=0;j<6;j++){
   const a=j*pi/3;
   frame.rod(f.bronze,[0,15.88,2],[1.53*cos(a),15.88+1.53*sin(a),2],.112,4);
 }
 for(let i=0;i<12;i++){
   const a=i*TAU/12;
   const xy=(r,h,shift=0)=>[r*sin(a+shift)+(h<40?h*.05:2-(h-40)*.116),h,r*cos(a+shift)+(h<40?h*.023:1-(h-40)*.076)];
   m.cane(t=>shade(f.bark,0x8b674d,t),[xy(5,11),xy(4.29,29,.24),xy(3.4,39,.31),xy(3.1,47,.08),xy(2.2,58,-.12),xy(1.8,65)],1.17,.54,13,6);
 }
 frame.arch(f.stone,0,11,0,5.98,1.44,3.32,13,f.verdigris);
 for(const s of [-1,1]){
   frame.block(f.slate,s*5.95,5.2,0,1.82,11.4,3.38);
   frame.block(f.copper,s*5.95,10.41,0,2.13,.72,3.67);
   m.cane(f.verdigris,[[s*8.5,3,31.42],[s*8,11,31],[s*4.68,16,29.14],[0,19.52,25.9]],.89,.54,7,6);
 }
 frame.block(f.stone,0,1.47,3.06,11.57,1.1,1.88);
 threshold(m,light,spots,0,1.74,32.94,0,4.24,9.41,0xa9f4c4,0x674833);
 for(let i=0;i<3;i++)m.block(i%2?0x706757:f.stone,0,.94-i*.82,37.1+i*1.8,11-i*1.24,1.46,1.82);
 for(let i=0;i<11;i++){
   const a=i*.57+.2,d=11+(i%3)*6,hh=6+(i*5)%10,x=cos(a)*d,z=sin(a)*d,r=3.2+(i%3);
   mushroom(m,light,plants,spots,x,4,z,hh,r,spores[i%3],rnd);
   if(i%2)mushroom(m,light,plants,null,x+2.4,4,z+1.6,2.4,1.2,spores[(i+1)%3],rnd,false);
 }
 for(const [i,a] of [.4,.9,2.3,2.9,3.6,4.6,5.6].entries()){
   const d=38+i%3*4,x=cos(a)*d,z=sin(a)*d;
   mushroom(m,light,plants,spots,x,-.73,z,6+(i*3)%6,3+i%3,spores[i%3],rnd);
   plants.fern([x,0,z],5.86,rnd,9);
   for(let j=0;j<3;j++){
     const k=j*2+a;
     mushroom(m,light,plants,null,x+cos(k)*3.27,-.58,z+sin(k)*3.11,2.9+j*.83,1.23+.37*rnd(),spores[(i+2)%3],rnd,false);
   }
 }
 // Fungal brackets grow out along a spiralling runner up the old trunk.
 for(let i=0;i<13;i++){
   const a=i*1.4,y=34+i*1.71,r=4.12-i*.096,x=1.9-.09*(y-40)+r*sin(a),z=.82-.07*(y-40)+r*cos(a);
   const size=1.63+rnd();
   plants.oval(i%2?0xb68451:0xd3b780,x-.4*sin(a),y,z-.4*cos(a),size,.37,size*.81,a);
   light.oval(i%3?0xefae57:0x8bb97f,x,y-.18,z,size*.78,.235,size*.79,a);
   if(i%3===2)plants.fern([x,y+.24,z],3.6,rnd);
 }
 const hanging=(e,idx)=>{
   m.cane(f.oak,[[.11,50+2*idx,-.2],[e[0]*.48,59+idx*1.41,e[2]*.48],[e[0]*.77,e[1],e[2]*.87],e],1.26,.8,6,6);
   for(let j=0;j<10;j++){
     const a=j*2.39,r=3.4+rnd()*3.98;
     const x=e[0]+sin(a)*r,z=e[2]+cos(a)*r,y=e[1]+rnd()*7.3-1;
     plants.oval(shade(0x284631,0x82a14f,rnd()*.72),x,y,z,4.76,2.88,4.14,a);
     plants.fern([x,y+2.43,z],3.85,rnd,5);
     if(j%2===0)plants.blossom(x,y+2.83,z,1.41,idx%2?0xf0be9e:0xa5a2c6);
   }
   for(let j=0;j<4;j++){
     const x=e[0]+(rnd()-.5)*8,z=e[2]+(rnd()-.5)*9;
     const p=[x,e[1]+2,z],D=Math.hypot(x,z),stop=3+Math.sqrt(Math.max(0,900-D*D))+rnd()*12;
     const string=Array.from({length:6},(_,k)=>[x+.94*sin(1.6*k+j),lerp(p[1],stop,k/5),z+.8*cos(k+j)]);
     creeper(plants,string,rnd,.89+rnd()*.63,j%2?f.moss:f.lichen,j===2);
     if(j===1&&idx%2===1){
       const bottom=string[5];lamp(fine,light,spots,...bottom,1.66,0x9de7ac);
     }
   }
 };
 return {hanging,close};
}

// A flush inset. Frames and muntins are constructed on the same plane as
// the glazing so the grid follows its window around curved trunks.
export function porthole(m,light,x,y,z,a,r,tone,band=f.copper,depth=.74,rose=false){
 const k=m.at(x,y,z,a);
 m.patch(18,1,(u,v)=>[...k.p(1.25*r*sin(TAU*u),1.25*r*cos(TAU*u),lerp(-depth,-.06,v)),f.bark]);
 light.patch(20,1,(u,v)=>[...k.p(v*r*sin(u*TAU),v*r*cos(u*TAU),0),tone]);
 k.wheel(f.iron,0,0,0,1.11*r,.19*r,18);
 k.wheel(band,0,0,.08*r,1.09*r,.103*r,18);
 for(let j=0;j<(rose?3:2);j++){
   const t=j*pi/(rose?3:2);
   k.block(f.bark,0,0,.09*r,2.04*r,r*.11,r*.14,t);
 }
 if(rose)k.wheel(band,0,0,.16*r,r*.51,r*.067,12);
 k.gem(band,0,0,r*.22,r*.121);
 k.block(f.oak,0,-1.19*r,-.02,r*2.71,r*.26,r*.63);
}
export function shingled(m,origin,angle,width,depth,rise,rows,tiles,rnd,dark=0x324449,pale=0x577067){
 const a=m.at(...origin,angle),slope=Math.atan2(rise,width/2),l=Math.hypot(width/2,rise);
 for(const s of [-1,1]){
   a.block(f.dark,s*width*.25,rise*.5,0,l+.4,.46,depth,-s*slope);
   for(let j=0;j<rows;j++){
     const n=j%2?tiles+1:tiles;
     for(let i=0;i<n;i++){
       const t=(j+.6)/rows,u=(i+.5)/n-.5;
       a.block(shade(dark,pale,rnd()),s*t*width*.5,(1-t)*rise+.25+.038*rnd(),u*depth,l/rows+.27,.36,depth/n-.038,-s*(slope-.076));
     }
   }
   for(const edge of [-1,1])a.block(f.cedar,s*width*.25,rise*.5,edge*depth*.51,l+.81,.74,.42,-s*slope);
   a.block(f.bark,s*width*.5,-.22,0,.61,.82,depth+.51);
 }
 a.block(f.bronze,0,rise+.37,0,.69,.63,depth+.67);
}
