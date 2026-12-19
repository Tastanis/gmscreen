import {T,group,Garden,fen as f,seed,TAU,pi,sin,cos,shade,lerp,between,closeWork,finish,lamp,halos} from './marsh-craft.js';
import {threshold,creeper,porthole,shingled} from './fen-studios.js';
import {lotus} from './fen-water.js';

// Give the stilt house and the punt a clear channel. Apply one continuous
// displacement field to the finished thorns and stems before welding. This
// keeps both detail levels attached and the rest of the bramble unchanged.
export function pondMargin(parts,cx,cz){
 const edge=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
 for(const mesh of parts){
   const p=mesh.attributes.position;
   let changed=false;
   for(let i=0;i<p.count;i++){
     const x=p.getX(i)-cx,z=p.getZ(i)-cz;
     if(x<=-158||z< -93||z>109)continue;
     const w=edge((x+158)/154)*edge((z+93)/68)*edge((109-z)/72);
     if(w>.00001){
       p.setX(i,cx+x-59*w);changed=true;
     }
   }
   if(changed)mesh.computeVertexNormals();
 }
}

function punt(g,ctx){
 const boat=group(g,'Reed punt',10.4,1.04,32.37,.42);
 const o=new Garden(boat,'Punt • oak and copper','wood',true);
 const P=(s,u,t)=>[(u-.5)*14,1.69*(u*2-1)**4+t*1.82-1.38,s*(1.22+t*1.24)*(.124+.876*sin(pi*u)**.66)];
 for(const s of [-1,1]){
   for(let j=0;j<4;j++){
     const tone=[0x47271c,0x754229,0x865535,0x916343][j];
     o.patch(14,1,(u,t)=>[...P(s,u,(j+t)*.25),tone]);
   }
   const path=Array.from({length:11},(_,j)=>P(s,j/10,1));
   o.cane(f.dark,path,.19,.19,15,5);
   for(let i=0;i<5;i++){
     const u=.14+i*.18;
     o.beam(f.oak,P(s,u,0),P(s,u,.96),.24,.27);
   }
   const x=7*s;
   o.block(f.bronze,x,1.16,0,.46,2.43,.71);
 }
 for(let i=0;i<13;i++){
   const u=(i+.5)/13,p=P(1,u,.37);
   o.block(f.oak,p[0],p[1],0,1.12,.19,p[2]*2);
 }
 for(const u of [.24,.5,.76])o.beam(f.cedar,P(-1,u,.86),P(1,u,.86),1.13,.14);
 o.rod(f.copper,[-4,.67,1.26],[5,.68,-1.57],.124,5);
 o.block(f.bark,4.82,.72,-1.53,2.27,.27,.71,0,.31);
 o.drum(0x624027,-2,.31,0,.71,1.16,7);
 o.hoop(f.copper,-2,.95,0,.74,.092,0,pi/2,10);
 o.mount();
 ctx.anim.push(t=>{
   if(!ctx.active()||ctx.camera.position.distanceToSquared(g.position)>740*740)return;
   boat.position.y=1.047+.139*sin(t*1.32);
   boat.rotation.z=.023*sin(t*1.85+.45);
   boat.rotation.x=.052*sin(t*.94);
 });
}

export function stiltHouse(g,ctx,deck){
 const near=closeWork(g,ctx,465),m=new Garden(g,'Kregan’s cottage','wood',true),detail=new Garden(near,'Reed baskets and thatch','wood'),
       herb=new Garden(near,'Drying herbs','flora'),fire=new Garden(g,'Marsh light','light'),rnd=seed(3998),spots=[];
 const at=(a,d,y)=>[sin(a)*d,y,cos(a)*d];
 // Two overhanging eaves. Individual bunches of rushes sit on a coarse
 // thatch roof so they can disappear at a distance without losing the roof.
 const straw=(Y,R,H,N,top,offset=0)=>{
   const radius=v=>top+(R-top)*(1-v)**1.27;
   const point=(a,v,shift=0)=>{
     const r=radius(v)+shift+.19*cos(9*a+3*v);
     return [sin(a)*r+.41*v+offset,Y+H*v+.25*sin(a*4+v*.71),cos(a)*r+.11*sin(5*a)];
   };
   const tones=[0x93703e,0xb08950,0x906033,0xa5824f,0xb59354];
   m.patch(N,7,(u,v,i,j)=>[...point(u*TAU,v),shade(tones[i%5],0x5d4025,j%2?.11:.37)]);
   m.patch(N,1,(u,v)=>[...point(u*TAU,0,-1.14*v),0x563621]);
   for(let i=0;i<N;i++){
     const a=i*TAU/N,D=TAU/N;
     const hue=tones[Math.floor(rnd()*tones.length)];
     for(let j=0;j<4;j++){
       const lo=j/4-.1*rnd(),hi=(j+1)*.25;
       const base=shade(hue,0x382617,j%2?.32:.17);
       detail.patch(2,3,(u,v)=>{
         const t=lerp(lo,hi,v),d=(u-.5)*.98+.47;
         const p=point(a+d*D,t,(1-v)*.51+.11-.11*Math.abs(2*u-1));
         return [...p,shade(hue,base,v)];
       });
     }
     if(i%2===0){
       const p=point(a,0,.23);
       detail.cane(0x876238,[p,point(a+.007,.158,.48),point(a+.018,.4,.23)],.124,.084,5,4);
     }
   }
   for(const v of [.34,.73]){
     const nodes=Array.from({length:33},(_,j)=>point(j/32*TAU,v,.36));
     m.cane(0x634327,nodes,.23,.22,32,4);
   }
 };
 straw(15.16,14.57,7.36,57,4.38);
 straw(20.38,10.12,9.24,46,1.81,.11);
 m.cone(f.bark,.61,29.7,0,2.15,1.72,9,.91);
 for(let i=0;i<6;i++)m.drum(f.cedar,.61+1.64*sin(i*pi/3),31,1.64*cos(i*pi/3),.23,2.61,5);
 m.cone(0x8d6739,.61,33.05,0,3.62,3.49,10,.11);
 m.cone(f.verdigris,.61,35,0,.83,2.32,7,.13);
 m.oval(f.gold,.61,36.12,0,.46,.61,.46);
 m.cane(f.slate,[[-4,17,-3],[-4.66,24,-3.3],[-5,29.7,-3.6]],1.41,1.03,9,8);
 for(const y of [26.41,29.4])m.drum(f.copper,-5,y,-3.6,1.27,.64,9);
 for(let j=0;j<24;j++){
   const a=TAU*j/24,b=a+TAU/24,k=m.at(...at(a,11.79,6),a);
   // Radial boards with a gap between the rail posts at the jetty.
   m.patch(1,1,(u,t)=>[...at(lerp(a,b,u),9+5*t,6.06),j%3?0x6d4329:0x895b38]);
   m.beam(f.bark,at(a,13.82,5.61),at(b,13.82,5.61),1.02,1.24);
   if(j>=2&&j<=22){
     k.post(f.bark,0,1.26,1.47,.26,3.96,5);
     k.post(f.copper,0,3.19,1.47,.34,.53,6);
     if(j<22)m.cane(0xad8959,[at(a,13.26,8.98),at((a+b)/2,13.46,8.45),at(b,13.26,8.98)],.112,.12,3,4);
   }
   if(j%3===0){
     k.post(f.iron,0,-1.68,-.8,.88,.46,8);
     k.post(f.copper,0,-4.19,-.56,.82,.44,8);
     if(j!==0)k.beam(f.bark,[0,-.27,-1],[0,7.45,-2.15],.53,.53);
     if(j%2){
       k.post(f.dark,0,7.64,.63,.12,1.78,5);
       lamp(m,fire,spots,...k.p(0,5.99,.63),1.26,j%4===1?0x8bffbe:0xffbc56,false);
       creeper(herb,[k.p(0,8,1.91),k.p(.84,6.38,2.9),k.p(.6,4.28,2.8),k.p(1.04,2.4,2.58)],rnd,1.23,f.leaf,true);
     }
   }
 }
 for(const a of [.81,2.24,3.51,5.48]){
   const [x,y,z]=at(a,9.89,10.91);
   porthole(m,fire,x,y,z,a,1.48,a<3?0xffd68e:0xbbe097,f.bronze,1.46);
   spots.push([...at(a,10.41,11),8.77,0xffbd63,.55]);
 }
 m.block(f.bark,0,10.52,9.41,5.58,8.04,1.14);
 threshold(m,fire,spots,0,6.05,10.02,0,1.94,5.36,0xffd184,f.verdigris,false);
 shingled(m,[0,12.92,11.85],0,8.1,6.58,2.07,4,5,rnd);
 for(const s of [-1,1]){
   m.block(f.bark,s*3.26,9.65,13.29,.57,7.37,.64);
   m.block(f.copper,s*3.26,11.91,13.29,.69,.38,.68);
   lamp(m,fire,spots,s*2.71,10.97,13.36,.96,0xffbf60);
   m.beam(f.oak,[s*3.26,10.44,13.33],[s*.94,13.84,13.38],.31);
 }
 m.block(f.verdigris,0,13.23,14.56,6.47,.41,.41);
 // Herb frame and a plaited row of conical eel pots.
 for(const z of [-4,4])m.drum(f.oak,-11.92,9,z,.21,6.2,5);
 m.rod(f.bark,[-11.92,11.86,-4.44],[-11.92,11.86,4.44],.21);
 for(let j=0;j<6;j++){
   const z=3.5-j*1.4,col=j%2?f.moss:0xd29985;
   for(let i=0;i<5;i++)herb.blade([-11.92,11.85,z],i*1.25,.59,-1.68-rnd()*1.84,.21,.22,f.leaf,col);
   detail.drum(f.gold,-11.92,11.44,z,.215,.18,6);
 }
 for(let i=0;i<3;i++){
   const x=10+i*.63,z=-7.19+i*2.31;
   for(let k=0;k<5;k++)detail.hoop(0xb28650,x,7.26+k*.71,z,1.07-.111*k,.091,0,pi/2,10);
   for(let k=0;k<8;k++){
     const a=k*pi*.25;detail.rod(f.oak,[x+sin(a),6.39,z+cos(a)],[x+sin(a)*.61,10.05,z+cos(a)*.61],.074,4);
   }
   detail.hoop(f.copper,x,6.49,z,1,.127,0,pi/2,10);
 }
 deck(g,[0,0],[[0,13],[3,46]],{y:5.4,w:6,post:7,rope:true,lamp:(_,x,y,z)=>lamp(m,fire,spots,x,y+.68,z,1.45,0x99ecc0)});
 for(const s of [-1,1]){
   m.drum(f.bark,3+s*2.74,2.21,45.33,.51,11.17,7);
   m.drum(f.copper,3+s*2.74,7.1,45.33,.56,.39,7);
 }
 m.block(f.dark,3,4.67,45.16,6.96,.71,1.43,0,.092);
 punt(g,ctx);
 m.rod(0x917958,[4.06,2.1,35.1],[4.67,6.45,35],.125,4);
 for(let j=0;j<16;j++){
   const a=j*1.9,d=16+j*7%20;
   if(j%5===0)lotus(herb,herb,cos(a)*d,.41,sin(a)*d,1.89,0xf0ae93,true);
 }
 finish(near,m,detail,herb,fire);halos(g,'Kregan’s lanterns',spots,ctx.scale,1.29);
}

// A hidden market in the remains of the botany hall. Retain an open
// sightline over the four old bench tiers and down to the teaching wall.
export function den(parent,ctx,d,y){
 const g=group(parent,'Thornbriar Den',d[0],y,d[1]);
 const local={...ctx,origin:new T.Vector3(parent.position.x+d[0],y,parent.position.z+d[1])};
 const near=closeWork(g,local,471),wall=new Garden(g,'Ruined limestone','stone',true),
     teak=new Garden(g,'Ink sellers','wood',true),growth=new Garden(near,'Briar cloister','flora'),
     tools=new Garden(near,'The inkwright’s tools','wood'),fire=new Garden(g,'Ichor','light'),spots=[],rnd=seed(1141);
 const block=[0x716d64,0x898571,0x9a866b,0x535553,0x736861];
 for(const s of [-1,1]){
   const N=s<0?9:12;
   for(let j=0;j<N;j++){
     const end=s<0?13.3:3.76;
     for(let z=-12.3+j%2*1.76;z<end;z+=3.68){
       if(j>6&&j>11.39-Math.abs(z)*.26+rnd()*2)continue;
       wall.block(block[Math.floor(rnd()*5)],s*(18.62-.31*rnd()),1.2+j*1.52,z,.71,1.467,3.61);
     }
   }
   for(let i=0;i<6;i++){
     const X=s*(2+i*3.34),h=25-Math.abs(X)*.48;
     for(let j=1;j<h;j+=1.93)wall.block(block[Math.floor(rnd()*5)],X,j,-12.56,3.3,1.86,.55);
     wall.oval(f.leaf,X,h,-12.8,3.74,1.16,2.2);
     growth.fern([X,h+.47,-12.56],4.61,rnd,8);
     creeper(growth,[[X,h+.67,-12.37],[X+.41,h-2,-11.7],[X-.84,h-5.41,-11.57],[X+.24,h-7.63-rnd()*4,-11.09]],rnd,1.41,f.lichen,true);
   }
   for(let j=0;j<2;j++){
     const x=15.54*s,z=-9+j*17.24,h=j?8.33:15.31;
     wall.drum(f.stone,x,h*.5+1,z,1.26,h,9);
     for(const v of [1.65,h+.41]){
       wall.block(f.slate,x,v,z,3.84,.62,3.84);
       wall.drum(f.chalk,x,v+.56,z,1.94,.52,8);
     }
     lamp(teak,fire,spots,x,h+2.68,z,1.86,j?0xec6948:0xffb364);
     growth.fern([x+1.47*s,2,z],4.63,rnd);
   }
   for(let j=0;j<7;j++){
     const x=s*(5.71+rnd()*11),z=13+rnd()*3.54;
     wall.oval(block[j%5],x,1.32,z,.87+rnd(),.61+.89*rnd(),.98+rnd(),rnd());
     if(j%2===0)growth.fern([x,1.42,z],3.86,rnd,6);
   }
 }
 for(let j=0;j<4;j++){
   const h=2.21+j*1.5,z=2+j*3.6;
   for(const s of [-1,1]){
     const w=12.26-j;
     for(let i=0;i<3;i++)teak.block(i===1?0x6c3522:0x764533,s*(w*.5+1.51),h+.1,z-1+i,w,.29,.93);
     for(let i=0;i<4;i++)tools.block(f.bronze,s*(2.04+i*w*.28),h+.19,z, .17,.22,3);
   }
   teak.block(f.stone,0,h+.19,z,3.17,.41,3.43);
 }
 for(let j=0;j<5;j++)for(let i=0;i<7;i++)wall.block(block[(i*3+j*5)%5],(i-3)*4.62,1.19,-11.1+j*2.58,4.55,.24,2.52);
 teak.block(0x162b25,0,9.6,-11.92,20,8.2,.63);
 for(const x of [-10.21,10.21])teak.block(f.cedar,x,9.6,-11.63,.62,9.49,.86);
 for(const v of [5.17,14.02])teak.block(f.cedar,0,v,-11.63,21.16,.54,.81);
 // A chalk herbarium sketch behind the lecture desk, with handwritten marks.
 for(const s of [-1,1]){
   tools.cane(f.chalk,[[0,5.56,-11.49],[s*1.64,8,-11.49],[s*4.62,10,-11.49],[s*3.24,12.77,-11.49]],.082,.041,11,4);
   for(let j=0;j<4;j++){
     const x=s*(1.72+.73*j),h=8.12+j*.68;
     tools.rod(0xabc99a,[x,h,-11.47],[x+s*1.7,h+1.52,-11.48],.09,4);
     tools.rod(f.chalk,[s*6.27,h,-11.5],[s*(7.62+rnd()*1.9),h,-11.5],.08,4);
   }
 }
 const bottle=(x,h,z,tone,r)=>{
   tools.cone(0x3a2922,x,h+.62*r,z,.63*r,1.41*r,8,.74);
   fire.drum(tone,x,h+.74*r,z,.605*r,.84*r,7);
   tools.drum(f.bronze,x,h+1.33*r,z,.53*r,.19*r,7);
   tools.drum(f.cedar,x,h+1.57*r,z,.32*r,.36*r,6);
 };
 const hues=[0x991836,0xaf402d,0x6e3083,0xb55329,0x3b7f6e];
 for(const side of [-1,1]){
   const X=side*10.39;
   // Faded, scalloped canvas with a clear strip of sky over the central aisle.
   for(let j=0;j<5;j++){
     const color=side<0?0x563253:0x902f40;
     const fabric=(u,v)=>[X+(j+u-2.5)*2.32,14.52-2.92*v-1.41*sin(pi*v)+.12*sin(pi*u),-10.24+9.74*v];
     teak.patch(2,6,(u,v)=>[...fabric(u,v),j%2?shade(color,0xf19f7a,.094):color]);
     teak.patch(5,1,(u,v)=>[X+(j+u-2.5)*2.32,11.62-(.66+.89*sin(u*pi))*v,-.47,j%2?0xa26446:color]);
   }
   for(const s of [-1,1]){
     const x=X+s*5.82;
     teak.drum(f.bark,x,6.42,-.49,.28,11.11,6);
     teak.drum(f.copper,x,11.62,-.49,.42,.84,6);
     teak.rod(f.oak,[x,11.61,-.49],[x,14.53,-10.26],.24);
     teak.rod(f.oak,[x,14.53,-10.41],[x,14.53,-12.13],.25);
   }
   teak.rod(f.bronze,[X-5.9,11.6,-.5],[X+5.9,11.6,-.5],.241,5);
   for(const z of [-5.53,-3.11])teak.block(f.iron,X,2.8,z,8.63,3.22,.62);
   teak.block(f.cedar,X,4.69,-4.2,10.23,.67,3.94);
   for(let k=0;k<7;k++)bottle(X-3.76+k*1.21,5.05,-4.8,hues[(k+2)%5],.57+rnd()*.48);
   for(const x of [X-3.11,X+3.11]){
     teak.rod(f.dark,[x,11.39,-1.21],[x,9.3,-1.21],.127);
     lamp(teak,fire,spots,x,8.14,-1.21,1.34,side<0?0xfb6e59:0xffb962,false);
   }
 }
 // The old lectern survives as an ink stand. An empty leather chair and
 // separate armrest identify the tattooist's station.
 teak.block(f.bark,-.54,3.42,-8,4.83,4.4,2.74);
 teak.block(f.oak,-.54,5.79,-8,5.42,.47,3);
 for(let j=0;j<3;j++)bottle(-1.46+j*1.32,6.06,-8,hues[j],.84);
 teak.drum(f.bronze,.22,2.4,-2,1.21,2.39,6);
 teak.block(0x591f26,.22,3.84,-2,3.51,1.11,3.33);
 teak.block(0x62232a,.22,6.16,-3.56,3.49,4.59,1.16,-.17);
 for(const s of [-1,1]){
   teak.drum(f.bronze,.22+s*1.91,4.61,-2,.21,1.81,6);
   teak.block(f.oak,.22+s*1.91,5.66,-2,.84,.48,3.63);
 }
 // Broken quoins and fragments of paving pick out the way in.
 for(let j=0;j<6;j++){
   const x=-18.36+j*3.43,H=j%2?7+rnd():8.16+rnd();
   for(let k=0;k<5;k++)wall.block(block[(j+k)%5],x,1.71+k*1.49,15.48,3.34,1.44,.93);
   wall.block(block[(j+2)%5],x,9.19,14.41,3.36,.72+rnd()*.76,3.82,0,0,(rnd()-.5)*.17);
   if(j%2===0){
     wall.oval(f.moss,x,9.71,14.79,1.81,.71,1.12);
     creeper(growth,[[x,10,14.25],[x+.72,9.28,16.13],[x+.36,7.24,16.67],[x+.96,3.87,16.67]],rnd,1.14,f.moss);
   }
 }
 for(const s of [-1,1]){
   for(let j=0;j<6;j++){
     const z=-10+j*(s===1?2.67:4.38),h=s===1?20.08:12.08;
     wall.block(block[j%5],20*s,h,z,3.62,.9+rnd()*1.84,s===1?2.61:4.33,0,0,(rnd()-.5)*.14);
     if(j%2===1)growth.fern([20*s,h+.72,z],2.56,rnd);
   }
 }
 for(let j=0;j<6;j++){
   wall.block(block[j%5],.73,6.37-j*1.11,13.01+j*1.48,4.11,1.69,1.49);
   for(const s of [-1,1])wall.oval(f.stone,.73+s*2.2,6.41-j*1.19,13.01+j*1.48,.68,.96,1.08);
 }
 for(let i=0;i<12;i++){
   const p=[2+sin(i)*5,1.21,19+1.81*i],x=p[0],z=p[2],h=ctx.heightAt(local.origin.x+x,local.origin.z+z)-local.origin.y;
   wall.oval(block[i%5],x,h,z,2.63,.66,2.3,i*1.84);
   growth.fern([x+3,h,z],2.66,rnd);
 }
 // A leaking cane is tied into the wall above the collection jar.
 const tube=[[-17.91,24,-7.77],[-17,19.29,-1.51],[-16.9,16,5.02],[-14,10.63,5.6],[-11.3,10.22,4.2]];
 teak.cane(0x38202c,tube,1.21,.57,13,6);
 for(let j=0;j<9;j++){
   const P=between(tube[Math.floor(j/3)],tube[1+Math.floor(j/3)],j%3/3);
   teak.cane(0xc9b4a4,[P,[P[0]+.68,P[1]+.62,P[2]+.87],[P[0]+1.21,P[1]+1.89,P[2]+1.34]],.41,.035,5,5);
 }
 const A=tube.at(-1);
 fire.oval(0xcc2b31,A[0],A[1]-.28,A[2],.42,.84,.42);
 bottle(-11.3,3.83,4.2,0xc02835,2.16);
 spots.push([-11.3,8.61,4.2,10,0xf8384b,.87]);
 finish(near,wall,teak,growth,tools,fire);halos(g,'Private trade',spots,ctx.scale,1.21);
}

export function condemned(g,ctx){
 const rnd=seed(2116),near=closeWork(g,ctx,538),a=new Garden(g,'Cracking limestone','stone',true),
       copper=new Garden(g,'Patinated copper dome','stone',true),oak=new Garden(g,'Splintered rafters','wood'),
       nails=new Garden(near,'Ironwork','wood'),ivy=new Garden(near,'Ferns in the cracks','flora');
 const hues=[0x46756c,0x45675c,0x56756b,0x314f4b,0x4a796c,0x698279];
 const stones=[0x928775,0xaea594,0xa49886,0x827d73,0x999382];
 const at=(theta,y,r=22.23)=>[sin(theta)*r,y,cos(theta)*r];
 const shell=(t,v,d=0)=>at(t,22.91+(18.42+d)*cos(v),(21.66+d)*sin(v));
 const n=44,step=TAU/n,pitch=pi/18;
 const gaps=[];
 for(let j=0;j<n;j++){
   const a=(j+.5)*step,b=Math.abs(Math.atan2(sin(a-.96),cos(a-.96)));
   // About a third of the roof has caved in. The gap follows the actual
   // individual courses and leaves rafters of differing lengths exposed.
   gaps.push(b<1.14?Math.round(6.1-2*b+2.4*rnd()):b<1.39?Math.floor(rnd()*3):0);
 }
 for(let j=0;j<n;j++){
   const theta=j*step,lo=gaps[j];
   for(let k=lo;k<9;k++){
     const tint=hues[Math.floor(rnd()*hues.length)];
     copper.patch(2,2,(u,v)=>{
       const off=.15*sin(pi*v)+.08*sin(pi*u);
       return [...shell(theta+step*u,pitch*(k+v),off),shade(tint,0xaa7642,.17*rnd())];
     });
     if(k===lo&&lo){
       const P=shell(theta,pitch*k),Q=shell(theta+step,pitch*k);
       oak.beam(0x4c2e21,P,Q,.66,.78);
       if(j%2===0)copper.patch(1,1,(u,v)=>[...shell(theta+u*step,pitch*(k-v*(.3+.47*u)),-v*.6),0x8e6a47]);
     }
     if(k<gaps[(j+1)%n])oak.beam(f.oak,shell(theta+step,k*pitch),shell(theta+step,(k+1)*pitch),.72,.72);
   }
   if(j%2===0){
     const seam=Array.from({length:10-lo},(_,q)=>shell(theta,(lo+q)*pitch,.257));
     if(seam.length>=2)copper.cane(0x9b7848,seam,.29,.24,Math.max(5,seam.length*2),5);
   }
   if(j%4===0){
     const rib=Array.from({length:9},(_,q)=>shell(theta,lerp(Math.max(.12,lo*pitch-.24),pi/2,q/8),-.62));
     oak.cane(f.oak,rib,.64,.83,12,6);
   }
 }
 copper.hoop(0x916b42,0,23.11,0,21.89,.73,0,pi/2,44);
 copper.hoop(f.verdigris,0,24.26,0,21.84,.42,0,pi/2,44);
 // Fallen roof timbers collect below the opening. Both ends sit in the
 // debris or on the fracture line, so no wood hangs loose in the air.
 a.drum(0x241e1b,0,23.21,0,21.35,.42,40);
 for(let i=0;i<26;i++){
   const yaw=rnd()*TAU,w=6+rnd()*12;
   const p=at(yaw,23.65+rnd()*.49,2+rnd()*11);
   p[0]+=2.9;p[2]+=1.8;
   a.block(i%2?stones[i%5]:hues[i%6],...p,2.2+rnd(),1.4,3.16,rnd()-.5,yaw,rnd()-.5);
   if(i%3===1)oak.beam(f.bark,p,at(yaw+.76,23.66+rnd()*.36,w),1.23,.9);
 }
 for(const j of [1,4,8,11,13]){
   const theta=j*step,t=gaps[j]*pitch,P=at(theta-.37,24,8);
   const top=shell(theta,t+.071,-1.6);
   oak.beam(f.dark,P,top,.91,1.14);
   oak.beam(f.oak,top,at(theta+.13,top[1]+4.33,Math.hypot(top[0],top[2])-4.53),.73,.91);
 }
 for(let i=0;i<32;i++){
   const theta=i*TAU/32;
   const k=a.at(...at(theta,0,22.15),theta);
   k.block(stones[i%5],0,3.73,0,4.29,.81,1.54);
   k.block(stones[(i+3)%5],0,21.14,0,4.52,1.61,1.87);
   k.block(i%2?0x97734a:f.bronze,0,22.16,.88,4.52,.33,.41);
   k.block(f.stone,0,23.15,0,4.67,.41,2.13);
 }
 for(let i=0;i<12;i++){
   const theta=i*TAU/12;
   const A=a.at(...at(theta,0),theta),B=oak.at(...at(theta,0,22.6),theta);
   const D=nails.at(...at(theta,0,22.91),theta);
   const entry=!i,w=entry?4.21:2.54,y=entry?3:8.2,h=entry?10.73:7.26;
   B.block(0x17110f,0,y+h*.5,0,w*2,h,.66);
   oak.patch(12,1,(u,v)=>[...B.p(w*cos(pi*u),y+h+v*w*sin(pi*u),.26),0x201712]);
   A.arch(0xb4ac93,0,y+h,.63,w+.42,.82,1.37,11,0x7c6b53);
   for(const side of [-1,1]){
     A.block(0x766855,(w+.27)*side,y+h*.47,.62,.83,h+1,1.47);
     A.block(0x827565,(w+.27)*side,y+h,.62,1.11,.56,1.71);
   }
   for(let j=0;j<4;j++){
     const pg=-.73+j*.485;
     B.block(j%2?f.dark:0x382922,w*pg,y+(h+1)*.51,.32,.46*w,h+1,.31);
   }
   for(let j=0;j<(entry?4:2);j++){
     const tilt=entry?.16*(j%2?-1:1)+.08*rnd():.46*(j%2?-1:1);
     const ht=y+(entry?2.11+j*2.41:3.93);
     B.block(j%2?0x674530:0x936341,0,ht,.93+j*.19,w*2.76,entry?1.36:1.07,.39,tilt);
     for(const side of [-1,1])D.gem(f.iron,side*w,ht+w*side*sin(tilt),1.03+j*.19,.13);
   }
   A.block(f.stone,0,y-.28,1.14,w*2.7,.71,2.15);
   if(i%3===1)ivy.fern(A.p(-1,y+.23,2.17),2.39,rnd);
   // Columns occupy the intervals between openings, including the
   // two sides of the entrance. Leave the lost column's plinth.
   const b=theta+pi/12,K=a.at(...at(b,0,24.04),b);
   const down=i===10,H=down?3:18.3;
   K.block(0x847669,0,2.39,0,4.51,1.36,4.52);
   K.post(0x988976,0,2.96+H*.5,0,1.23,H,12);
   for(const v of [3.83,H+2.64]){
     K.post(0xb8ad95,0,v,0,1.68,.84,12);
     K.post(f.bronze,0,v-.56,0,1.49,.27,12);
   }
   for(let q=0;q<8;q++){
     const s=q*TAU/8;
     nails.drum(0xbbae96,...K.p(1.2*sin(s),3+H*.5,1.2*cos(s)),.11,H-.81,5);
   }
   if(!down)K.block(f.stone,0,21.79,0,4.11,1.11,4.23);
   if(i>=6&&i<=10){
     const p=K.p(0,22.76,0);
     a.oval(f.moss,...p,2.37,.81,2.71,b);ivy.fern(p,4.08,rnd);
     creeper(ivy,[p,K.p(.68,21,2.29),K.p(-1.12,17.1,1.44),K.p(.98,11.82,1.37),K.p(.32,7.23,2.31)],rnd,1.78,f.lichen,true);
   }
 }
 // The outer scaffold has been abandoned part way through the repair.
 for(let j=0;j<3;j++){
   for(let i=0;i<5;i++){
     const z=(i-2)*3.13;
     if(!(j===2&&i===2))oak.block(i%2?0x815536:0x624534,28.66,7.31+j*7,z,7.63,.24,3.04);
   }
   oak.rod(f.bark,[31.66,4.11+j*7,-7],[31.66,4.11+j*7,7],.24);
   for(const s of [-1,1])nails.drum(f.copper,31.62,6.38+j*7,s*7,.46,.81,6);
 }
 for(const s of [-1,1])oak.rod(0x89623a,[33.7,0,s*1.66],[31.8,22,s*1.66],.24,5);
 for(let i=0;i<12;i++)nails.rod(0xad7754,[33.6-.157*i,1.41+1.81*i,-1.71],[33.6-.157*i,1.41+1.81*i,1.71],.16,4);
 for(let i=0;i<18;i++){
   const x=(rnd()-.5)*61;
   const z=(i%2?-1:1)*Math.sqrt(33.68**2-x*x);
   if(z>0&&Math.abs(x)<9)continue;
   a.oval(stones[i%5],x,.68,z,1+rnd()*1.71,.88+rnd(),1.42,i);
   ivy.fern([x,.23,z+1],2.7+rnd()*1.42,rnd);
 }
 for(let j=0;j<5;j++){
   const a0=-2.38+.26*j,s=12+rnd()*7;
   const nodes=Array.from({length:7},(_,k)=>shell(a0+.084*sin(k+j),1.52-.125*k,.62));
   creeper(ivy,nodes,rnd,1.57,f.moss);
 }
 finish(near,a,copper,oak,nails,ivy);
}

// Verdant Elixirs. Keep the old lean by building the joinery, the windows
// and the upper planters in the same frame as the top storey.
export function elixirs(g,ctx,up){
 const rnd=seed(2029),near=closeWork(g,ctx,414),upper=group(near,'Upper window boxes');
 upper.position.copy(up.position);upper.quaternion.copy(up.quaternion);
 const roof=new Garden(up,'Green slate and oak','wood',true),
       panes=new Garden(up,'Crown glass','light'),
       planters=new Garden(upper,'Window herbs','flora'),
       oak=new Garden(g,'Apothecary and garden','wood',true),
       light=new Garden(g,'Honey glass and potion light','light'),
       items=new Garden(near,'Counter stock','stone'),
       herbs=new Garden(near,'Three beds of healing herbs','flora'),spots=[];
 const spruce=0x174b3d,leaf=0x437652,paint=0x2b5a40;
 const glass=[0xffcb70,0xb5ec90,0xf8b06e];
 shingled(roof,[0,8.03,0],0,23.22,19.43,11.42,9,12,rnd,0x1d4532,0x586d44);
 for(const s of [-1,1]){
   const a=roof.at(0,8,s*9.53,s<0?pi:0);
   a.block(f.bark,0,.09,0,23,.7,.76);
   for(const side of [-1,1]){
     a.block(f.bark,side*5.47,5.31,0,15.7,.62,.66,-side*.776);
     a.block(f.bark,side*3.14,3.68,0,.51,7.39,.51);
     a.block(f.bark,side*1.44,8.17,0,4.18,.42,.54,side*.77);
     a.block(f.bark,side*5.31,1.73,0,5.39,.42,.59,side*.62);
   }
   a.block(f.oak,0,6.2,0,.72,11.83,.72);
   a.gem(f.gold,0,11.98,0,.37,.81,.37);
   porthole(roof,panes,0,13.63,s*10.056,s<0?pi:0,1.88,glass[s+1],f.copper,1.05,true);
   for(const side of [-1,1]){
     const x=side*3.26,z=s*8.32;
     const win=roof.at(x,4.31,z,s<0?pi:0);
     win.block(f.dark,0,0,0,4.22,4.41,.64);
     panes.block(glass[(side+s+2)/2],x,4.31,z+s*.35,3.66,3.82,.17);
     for(const ux of [-1,0,1])win.block(paint,ux*1.9,0,.48,.27,4.18,.26);
     for(const uy of [-1,0,1])win.block(paint,0,uy*1.93,.49,4.28,.24,.25);
     for(const sx of [-1,1]){
       win.block(f.oak,sx*1.08,-2.97,.39,.28,.99,1.42,0,-.64);
       for(const sy of [-1,1])win.block(f.bronze,.94*sx,sy*.96,.51,2.58,.11,.085,sx*sy*.791);
     }
     win.block(spruce,0,-2.46,.87,4.74,.88,1.31);
     win.block(f.cedar,0,-2.08,.91,4.97,.17,1.43);
     for(let i=0;i<5;i++){
       const p=win.p(-1.8+i*.88,-2,.91);
       planters.fern(p,.68+rnd()*.4,rnd,5,i);
       planters.blossom(p[0],p[1]+.52+rnd()*.38,p[2],.4,i%2?0xffb0a0:0xfedc78);
     }
   }
   for(const z of [-3.91,3.91]){
     porthole(roof,panes,s*10.42,4.61,z,s*pi/2,1.83,glass[s+1],spruce,.63);
     const p=roof.at(s*10.12,7.71,z,s*pi/2);
     p.block(f.dark,0,0,0,7.96,.72,.66);
     for(const side of [-1,1])p.block(f.oak,side*3.25,-.81,.66,.48,2.14,.49,0,.76);
   }
 }
 // Dormer set into the east pitch. A long backing returns into the roof.
 roof.block(0xcdbe95,6.41,12.88,1.4,5.32,4.29,5.62);
 for(const z of [-1.41,4.21]){
   roof.block(f.bark,8.83,11,z,1.1,.6,.68);
   roof.block(f.oak,9.06,13.04,z,.41,4.54,.44);
 }
 roof.patch(1,1,(u,v)=>[9.09,15+v*2.47,1.4+(u*2-1)*2.81*(1-v),f.oak]);
 shingled(roof,[6.48,15,1.4],pi/2,6.84,6.98,2.55,3,5,rnd,0x183e33,0x436442);
 porthole(roof,panes,9.51,13.8,1.4,pi/2,1.46,f.butter,f.gold,.8);
 for(const s of [-1,1]){
   const edge=roof.at(0,0,0);
   edge.block(f.oak,s*10.23,-.26,0,.61,.84,17.02);
   for(let j=0;j<5;j++)edge.block(f.bark,s*5.09,-.44,-7.64+j*3.86,10.6,.86,.78);
   for(let i=0;i<12;i++){
     const p=[s*(11.03+rnd()*.61),8.48,rnd()*19-9.5];
     planters.oval(shade(0x31633a,0x89a240,rnd()),...p,.75,.39,.96);
     if(i%3===1)creeper(planters,[p,[p[0]+s*.51,7.43,p[2]],[p[0]+s*.41,5.2+rnd(),p[2]+.38]],rnd,.67);
   }
 }
 // Brick chimney, with its mouth directly under the existing smoke emitter.
 for(let i=0;i<14;i++){
   const t=i/13;
   oak.block(i%2?0x734637:0x985d48,7.4+t,16.5+i*1.03,-3-.4*t,2.83,1.01,2.91,0,.15+.023*sin(i));
 }
 for(const y of [27.48,30.57])oak.block(f.stone,8.4,y,-3.4,3.48,.71,3.63,0,.15);
 oak.drum(0x995438,8.4,31.73,-3.4,1.17,1.73,9);
 oak.drum(0xb86d49,8.4,32.61,-3.4,1.39,.48,9);
 oak.drum(0x292225,8.4,32.86,-3.4,1.01,.13,9);
 threshold(oak,light,spots,-3,.11,7.63,0,2.18,4.6,0xffcb6b,paint);
 porthole(oak,light,4.26,4.74,7.87,0,2.27,0xffc45e,f.bronze,.94,true);
 for(const s of [-1,1]){
   porthole(oak,light,9.37*s,4.27,-.34,s*pi/2,2.28,0xdde777,f.verdigris,.66);
   porthole(oak,light,4.18*s,4.27,-7.37,pi,1.85,0xffb960,f.verdigris,.68);
 }
 for(let j=0;j<3;j++)oak.block(0x94816a,-3,.29-j*.13,8.31+j*.93,6.15+j*.93,.52,1.26);
 // A caged green flask projects over the path, visible from both directions.
 oak.beam(f.oak,[-9,12,7.6],[-9,12,14.39],.55);
 oak.beam(f.oak,[-9,9.47,8.13],[-9,12,11.36],.42);
 oak.gem(f.gold,-9,12,14.56,.34,.34,.63);
 const bracket=oak.at(-9,9.46,12.54,-.76);
 bracket.wheel(f.bronze,0,0,0,2.11,.16,19);
 bracket.post(f.gold,0,1.93,0,.22,1.27);
 light.oval(0x6ada92,-9,9.04,12.54,1.17,1.14,1.17,0,true);
 light.drum(0xb5ff98,-9,10.13,12.54,.37,1.46,8);
 for(const v of [-1.34,.18,1.33])bracket.post(f.gold,0,v,0,v<0?.73:v>1?.6:1.09,.22);
 spots.push([-9,9,12.54,6.4,0x89e98f,.48]);
 shopCounter(oak,light,items,herbs,spots,rnd);
 finish(near,roof,panes,planters,oak,light,items,herbs);
 halos(g,'Elixir light',spots,ctx.scale,1.22);
}

function shopCounter(oak,light,items,herbs,spots,rnd){
 for(const s of [-1,1]){
   const x=9+s*5.73;
   oak.beam(f.oak,[x,0,18],[x,9.57,17.77],.42);
   oak.beam(f.oak,[x,0,11.24],[x,11.48,11.24],.42);
   oak.beam(f.bark,[x,11.42,11.24],[x,9.37,17.88],.28);
   oak.block(f.bronze,x,7.86,17.81,.53,.38,.55);
   oak.gem(f.gold,x,9.74,17.79,.33,.67,.33);
   oak.beam(f.cedar,[x,7.19,17.88],[x-s*2,9.15,17.88],.31);
 }
 for(const [z,y] of [[17.8,9.17],[11.31,11.18]])oak.block(f.dark,9,y,z,12.47,.32,.37);
 for(let i=0;i<7;i++){
   const x=3+i*12/7,col=i%2?0xf5dca1:0x286244;
   oak.patch(4,8,(u,v)=>[x+12*u/7,11.58-2.1*v-.52*sin(pi*v)+.11*sin(pi*u),10.93+7.44*v,shade(col,0xf2e0aa,.12*sin(pi*u))]);
   oak.patch(6,2,(u,v)=>[x+12*u/7,9.49+.09*sin(pi*u)-(.73+.55*sin(pi*u))*v,18.35+.17*sin(pi*v),col]);
   items.patch(6,1,(u,v)=>[x+12*u/7,8.77-.46*sin(pi*u)+.16*v,18.38+.06*v,0xeeb76c]);
 }
 oak.block(0x285344,9,2.67,17,9.74,2.41,.21);
 oak.block(f.bronze,9,1.55,17.11,9.81,.23,.24);
 for(const side of [-1,1])items.block(f.cedar,9+side*4.17,2.6,17.18,.29,2.47,.31,0);
 for(let i=0;i<9;i++)items.gem(f.gold,5.63+.84*i,2.74,17.16,.19,.49,.12);
 oak.block(f.bark,9,4.72,14,9.42,.84,1.57);
 for(let i=0;i<13;i++){
   const x=4.97+(i%7)*1.342,z=i<7?14:15.97,y=i<7?5.12:4.3;
   const r=.37+.19*rnd(),h=(i<7?1.28:.81)+.61*rnd();
   const c=[0x32ce9c,0x82d653,0xf0b046,0x348657,0x74e6c1][i%5];
   const bottle=i%5===3?oak:light;
   bottle.cone(c,x,y+.4*h,z,r,.8*h,8,.89);
   bottle.cone(c,x,y+.91*h,z,r*.89,.22*h,8,.38);
   bottle.drum(c,x,y+1.16*h,z,r*.39,.33*h,6);
   items.drum(f.bone,x,y+.44*h,z,r*1.009,.34*h,8);
   items.drum(f.bronze,x,y+1.31*h,z,.53*r,.19,8);
   items.drum(f.cedar,x,y+1.43*h,z,.32*r,.24,6);
 }
 // The tripod hangs over an open, flared rim. Leave room for the steam
 // below the apex so it actually escapes the liquid.
 const iron=0x262b27;
 for(let i=0;i<3;i++){
   const a=i*TAU/3+.4;
   oak.rod(f.bark,[-6+sin(a)*3.31,0,15+cos(a)*3.31],[-6-sin(a)*.46,7.38,15-cos(a)*.46],.21);
   items.gem(0x874829,-6+sin(a)*1.55,.46,15+cos(a)*1.55,.74,.52,.66);
 }
 for(let i=0;i<7;i++){
   const a=i*TAU/7;
   items.oval(f.slate,-6+sin(a)*1.91,.34,15+cos(a)*1.91,.72,.49,.71);
   light.gem(i%2?0xff8c24:0xf74316,-6+sin(a)*1.46,.72,15+cos(a)*1.46,.41,.57+rnd()*.59,.44);
 }
 oak.cone(iron,-6,1.77,15,1.37,1.32,16,1.64);
 oak.cone(iron,-6,2.94,15,2.25,1.05,16,.85);
 oak.hoop(0x785440,-6,3.51,15,1.93,.22,0,pi/2);
 oak.hoop(iron,-6,3.43,15,2.1,.14,0,0,16,pi);
 oak.rod(iron,[-6,6.72,15],[-6,5.41,15],.12);
 light.drum(0x75dc69,-6,3.48,15,1.79,.09,18);
 for(let i=0;i<7;i++)items.oval(0xc4e8a3,-6+sin(i*2.4)*(.2+.18*i),3.55,15+cos(i*2.4)*(.2+.18*i),.25,.16,.23);
 spots.push([-6,3.87,15,6.6,0x98ff64,.47],[-6,.81,15,7,0xff671d,.81]);
 // A wattle screen returns around three raised beds. Offset the alternating
 // courses to weave them in and out of the uprights.
 for(const [x,z,yaw,len] of [[12.2,8.62,0,11.38],[23.58,8.62,pi/2,17.04],[23.58,-8.42,pi,11.38]]){
   const A=oak.at(x,0,z,yaw),n=Math.round(len/2.16);
   for(let j=0;j<=n;j++)A.post(f.bark,j*len/n,1.47,0,.209,3.19+.47*rnd(),5);
   for(let k=0;k<4;k++)oak.cane(k%2?f.cedar:f.oak,Array.from({length:n+1},(_,j)=>A.p(j*len/n,1.13+k*.43,(j+k)%2?.24:-.24)),.169,.121,n*3,4);
 }
 for(let row=0;row<3;row++){
   const x=14.21+row*3.46;
   oak.block(0x4c3224,x,.45,.31,2.54,.84,14.93);
   for(const s of [-1,1]){
     oak.block(f.oak,x+s*1.31,.52,.31,.22,.94,15.1);
     oak.block(f.oak,x,.54,.31+s*7.36,2.82,1.01,.23);
   }
   for(let i=0;i<6;i++){
     const z=-6.06+i*2.53;
     oak.oval([0x476e33,0x37543d,0x81994a][row],x,1.35,z,.99,.71+rnd()*.32,1.32);
     herbs.fern([x,1.19,z],1.79+rnd()*.49,rnd,7,i);
     for(let j=0;j<3;j++){
       const p=[x+sin(j*2+i)*.84,2.36+rnd()*1.22,z+cos(j*2+i)*.66];
       herbs.rod(f.leaf,[x,1.29,z],p,.053,4);
       herbs.blossom(...p,.39+rnd()*.29,[0xffc946,0xe6b5ed,0xff6685][row]);
     }
   }
 }
}
