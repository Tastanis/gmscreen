import {T,Garden,seed,TAU,pi,sin,cos,lerp,shade,between,closeWork,finish,halos} from './marsh-craft.js';
import {glazing} from './fen-studios.js';

export const phi=pi*(3-Math.sqrt(5));
export const palette={
  night:0x152e39,ink:0x1d4851,sea:0x146065,reed:0x208678,jade:0x479e82,
  gold:0xc7944d,light:0xf2cf84,paper:0xf5eed7,stone:0xa5c6be,edge:0x498787,
  aqua:0x67f1e6,lime:0xb2ee97,dark:0x123d32,moss:0x83974e
};
const q=palette;
export const polar=(angle,r,y,x=0,z=0)=>[x+r*sin(angle),y,z+r*cos(angle)];

// A petal is a cupped sheet with a swept tip. Its vein pattern shares the
// surface coordinates so the filaments open with the changing curvature.
function petalSkin(kit,clock){
 const uv=[];
 kit.material.roughness=.43;
 kit.material.onBeforeCompile=s=>{
   s.uniforms.bloomClock=clock;
   s.vertexShader='attribute vec2 petalUV;varying vec2 vPetal;uniform float bloomClock;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    vPetal=petalUV;
    float lift=sin(bloomClock*.69-length(position.xz)*.043+position.z*.014);
    transformed.y+=1.08*lift*petalUV.y*petalUV.y;
   `);
   s.fragmentShader='varying vec2 vPetal;uniform float bloomClock;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    float x=abs(vPetal.x*2.-1.),y=vPetal.y;
    float wing=abs(fract(5.*y-1.62*x-.34*x*x)-.5);
    float w=max(.015,fwidth(wing)*.92);
    float side=(1.-smoothstep(.015,.015+w,wing))*smoothstep(.01,.3,x)*(1.-smoothstep(.66,.89,x));
    float spine=(1.-smoothstep(.003,.052+fwidth(x),x));
    float edge=smoothstep(.872,.996,x);
    float glint=.74+.25*sin(7.*y-bloomClock*1.19);
    diffuseColor.rgb*=.72+.25*y;
    diffuseColor.rgb+=vec3(.138,.245,.173)*(.54*side+.67*spine+.52*edge)*glint;
   `).replace('#include <opaque_fragment>',`
    float lit=pow(1.-abs(clamp(dot(normal,normalize(vViewPosition)),-1.,1.)),2.);
    outgoingLight+=diffuseColor.rgb*(.19+.35*lit)+vec3(.04,.13,.18)*edge;
    #include <opaque_fragment>`);
 };
 return {
   sample(u,v){uv.push(Math.round(65535*u),Math.round(65535*v))},
   mount(){kit.mount().geometry.setAttribute('petalUV',new T.BufferAttribute(new Uint16Array(uv),2,true))}
 };
}
export function esix(g,ctx){
 const near=closeWork(g,ctx,526),rnd=seed(1346),
       petal=new Garden(g,'Fibonacci whorls','flora',true),skin=petalSkin(petal,ctx.time),
       calyx=new Garden(g,'Calyx and leaves','flora',true),
       pollen=new Garden(near,'Anthers','stone'),light=new Garden(g,'Heart of the bloom','light'),
       spots=[];
 const hues=[0xdc77bd,0xbd72ee,0x8060e1,0x4176d6,0x12b6cf,0x35d5c3];
 const count=55;
 // Successive florets lie on a golden-angle spiral, not concentric rings.
 for(let i=0;i<count;i++){
   const t=(i+.33)/count,theta=i*phi,turn=.24+.34*t;
   const reach=10+44*Math.pow(t,.73),wide=4.15+8.13*Math.pow(t,.78),lift=18.9-32.8*t;
   const root=1.6+6*t,y0=33.48-9*t;
   const j=Math.min(hues.length-2,Math.floor(t*5)),hue=shade(hues[j],hues[j+1],t*5-j);
   petal.patch(8,10,(u,v)=>{
     const edge=2*u-1,fold=sin(pi*v),mid=theta-turn*fold*.21+turn*v*v;
     const side=edge*wide*(.029+Math.pow(fold,.67)*(.62+.39*v));
     const r=lerp(root,reach,v)-side*edge*.18;
     const y=lerp(y0,root+26.84+lift,v)+
       (2.4-.7*t)*fold+4.8*t*v**5+3.51*edge*edge*fold-.87*fold*Math.abs(edge);
     const tint=shade(shade(0x251653,hue,.3+.7*Math.sqrt(v)),0xf2f3ee,.183*(v**3+.15*edge*edge));
     const p=polar(mid,r,y);
     skin.sample(u,v);
     return [p[0]+side*cos(mid),p[1],p[2]-side*sin(mid),tint];
   },true);
 }
 // A fluted stem and recurved sepals are visible from below the flower.
 calyx.patch(32,9,(u,t)=>{
   const a=u*TAU+t*1.4,flute=cos(u*TAU*8);
   const r=3.1+6.7*(1-t)**5+9*t**5+.49*flute;
   return [...polar(a,r,32*t-1.6),shade(q.dark,q.jade,.5+.24*flute+.21*t)];
 });
 for(let j=0;j<13;j++){
   const a=j*phi;
   calyx.blade(polar(a,2.4,2+j%3),a,23+rnd()*16,9+rnd()*6,5.4,5.46,q.dark,0x268778,7,8);
   calyx.blade(polar(a,3.2,17),a,21+rnd()*14,3.89,4.92,3.2,0x0f4241,0x309396,3.6,6);
   calyx.cane(q.dark,[polar(a,3.3,6),polar(a+.12,9,1.33),polar(a+.32,24,-.73)],1.21,.142,7);
 }
 calyx.oval(0x9c4845,0,42,0,8.6,3.97,8.6,0,true);
 for(let j=0;j<21;j++){
   const t=j/21;
   calyx.blade(polar(j*phi,2,39),j*phi,7.98+t*1.76,7.7-t*3.25,1.92,-1.24,0x8b3765,0xe17a9e,.96,5);
   calyx.blade(polar(j*phi,2,1.52),j*phi,18+8*rnd(),.74,3,1.82,0x0f4a44,0x318363,2.58,4);
 }
 for(let i=0;i<55;i++){
   const t=i/55,a=i*phi,r=2.6+6.3*Math.sqrt(t),y=49.8-5.8*t;
   pollen.cane(0xffb356,[polar(a,2.5,42),polar(a-.062,r*.81,y-2.5),polar(a,r,y)],.28,.12,4,4);
   const p=polar(a,r,y);
   light.gem(i%3?q.light:0xff9657,...p,.56,.87,.56,a);
 }
 light.oval(0xffde7e,0,48.58,0,3.16,3.49,3.16,0,true);
 spots.push([0,49.8,0,28,0xffbd56,.67]);
 skin.mount();finish(near,calyx,pollen,light);halos(g,'Amber pollen',spots,ctx.scale,1.13);
}

// Local tangent u runs around the ring, z points out of the enclosure.
export function ring(kit,col,x,y,z,r,w,h,n=56){
 kit.patch(n,1,(u,v)=>[...polar(u*TAU,r+(v-.5)*w,y+h*.5,x,z),col]);
 for(const s of [-1,1])kit.patch(n,1,(u,v)=>[...polar(u*TAU,r+s*w*.5,y+(v-.5)*h,x,z),col],s<0);
}
export function quadrant(kit,col,a,y,r,x,z,w,h,d,lean=0){
 kit.at(...polar(a,r,y,x,z),a).block(col,0,0,0,w,h,d,lean);
}

export function stoneGate(m,inlay,fire,spots,base,yaw,wide=6,high=8,hue=q.aqua){
 const a=m.at(...base,yaw),b=inlay.at(...base,yaw),l=fire.at(...base,yaw),s=wide/6;
 for(const side of [-1,1]){
   const x=side*(wide+1.38*s);
   a.block(q.stone,x,high*.49,0,2.53*s,high+1.53*s,3.12*s);
   a.block(q.paper,x,high*.48,.32*s,1.94*s,high,3.36*s);
   a.block(q.edge,x,high*.42,1.99*s,.68*s,high*.86,.24*s);
   for(const v of [.51*s,high]){
     a.block(q.paper,x,v,0,3.7*s,s*1.64,4.69*s);
     a.block(q.gold,x,v+.61*s,0,3.93*s,s*.42,4.89*s);
   }
   a.cap(q.ink,x,high+1.8*s,0,1.94*s,3.4*s,4,.04);
   b.gem(q.gold,x,high+3.46*s,0,.42*s,.85*s,.42*s);
   b.block(q.gold,x,high*.43,2.22*s,.87*s,.87*s,.21*s,pi*.25);
 }
 a.arch(q.paper,0,high,0,wide+1.04*s,2.06*s,3.47*s,15,q.light);
 a.wheel(q.ink,0,high,.28*s,wide,.41*s,23,pi);
 b.wheel(q.gold,0,high,1.91*s,wide+1.49*s,.27*s,23,pi);
 a.gem(q.ink,0,high+wide+1.12*s,1.74*s,1.77*s,2.54*s,.98*s);
 l.gem(hue,0,high+wide+1.18*s,2.67*s,.82*s,1.22*s,.31*s);
 spots.push([...a.p(0,high+wide+1.18*s,3*s),s*6.76,hue,.29]);
}

// A folded lantern roof. The ribs and the pane edges use identical stations.
function hothouse(m,glass,fire,fine,growth,spots,rnd){
 const sides=16,pitch=TAU/sides,tiers=[[22.7,8],[22.55,13.5],[21.3,18.65],[18.6,23.8],[14.9,28.4],[9.6,31.83],[4.78,33.78]];
 for(const [k,[r,h]] of tiers.entries()){
   ring(m,k%2?q.edge:q.ink,0,h,0,r,.71,k===0?1.02:.42,48);
   if(!k)continue;
   const [r0,h0]=tiers[k-1];
   for(let j=0;j<sides;j++){
     const a=j*pitch,tone=(j+k)%3?0x84d7bf:0xb7ece0;
     glass.patch(3,2,(u,v)=>[...polar(a+u*pitch,lerp(r0,r,v),lerp(h0,h,v)),tone]);
     if(k===5||k===1)fine.beam(q.light,polar(a,r0+.17,h0),polar(a+pitch,r+.23,h),.175);
   }
 }
 for(let j=0;j<sides;j++){
   const a=j*pitch;
   m.cane(j%2?q.sea:q.gold,tiers.map(([r,h])=>polar(a,r+.22,h)),.61,.38,12,5);
   const base=m.at(...polar(a,22.17,0),a);
   base.post(q.paper,0,5.23,0,.74,6.44,7);
   base.post(q.gold,0,7.68,0,1.03,.73,7);
   if(j===0||j===sides-1)continue;
   const mid=a+pitch/2;
   glass.patch(3,1,(u,v)=>[...polar(a+pitch*u,22.3,2.1+v*5.73),0x79deb6]);
   for(const s of [-1,1])fine.rod(q.edge,polar(mid+s*.14,22.37,2.3),polar(mid-s*.14,22.37,7.77),.1,4);
 }
 m.drum(q.paper,0,1.37,0,23.55,2.61,48);
 m.drum(q.sea,0,2.67,0,22.38,.36,48);
 m.drum(q.stone,0,33.94,0,5.44,.8,16);
 m.cone(q.ink,0,36.42,0,5.66,4.55,16,.21);
 m.drum(q.gold,0,38.6,0,1.21,2,12);
 fire.gem(q.lime,0,40.67,0,1.73,2.72,1.73);
 for(let i=0;i<4;i++){
   m.block(i%2?q.paper:q.stone,0,2.34-i*.51,23+i,13.71+i*1.41,.98,2.3);
 }
 stoneGate(m,fine,fire,spots,[0,2.48,22.81],0,4.4,4.22,q.lime);
 for(const s of [-1,1]){
   m.block(q.ink,s*1.87,4.75,21.92,3.72,5.88,1.12);
   fire.block(0xffd582,s*1.87,5.37,22.49,2.62,3.21,.26);
   fine.block(q.gold,s*1.87,5.37,22.69,.27,3.37,.22);
   fine.block(q.gold,s*1.87,5.37,22.69,2.74,.22,.22);
 }
 for(let i=0;i<19;i++){
   const a=i*phi,x=sin(a)*(i%2?12:5),z=cos(a)*(i%2?12:5);
   const h=12+rnd()*7-(i%2)*5;
   growth.blade([x,2.64,z],a,6,h,2.44,5.78,q.dark,i%2?0x69b74a:0xa9d55f,-2.12,6);
   if(i%3===1){
     const b=[x*.87,h+3.78,z*.87];
     growth.rod(q.jade,[x,2.5,z],b,.49);
     growth.blossom(...b,4.1,0xff818b);
   }
 }
}

// Advance along a narrowing logarithmic curl after the straight stalk.
// Use a second chain of smaller pinnae on the outside of the curl.
function fiddlehead(leaf,fine,base,theta,h,rnd){
 const ref=leaf.at(...base,theta),r=h*.212;
 const stem=v=>ref.p(.058*h*sin(v*pi)-.64*v,h*v,1.44*sin(v*pi));
 const tip=v=>{
   const a=pi-TAU*1.52*v,rho=r*Math.exp(-1.94*v);
   return ref.p(r+cos(a)*rho-.64,h+sin(a)*rho,0);
 };
 const curve=[...Array.from({length:7},(_,i)=>stem(i/7)),...Array.from({length:34},(_,i)=>tip(i/33))];
 leaf.cane(t=>shade(0x175d43,0x9fd765,t),curve,1.52,.34,44,7);
 for(let j=0;j<10;j++){
   const v=.24+j*.074,l=h*(.087+.12*sin(pi*v));
   for(const s of [-1,1]){
     const p=stem(v+(s+1)*.014),a=theta+s*(1.07+.55*sin(v*4.3))+.52;
     leaf.blade(p,a,l,3.7,l*.16,1.58,q.dark,j%2?0x84ce58:0x47ab55,.67*s,4);
     fine.blade(p,a,l*.94,3.87,.11,1.62,0x509944,0xbbdc64,.67*s,4);
   }
 }
 for(let j=0;j<15;j++){
   const p=tip(.022+j*.027),a=pi-TAU*1.52*(.022+j*.027);
   const rad=(2.2+rnd()*2.27)*(1-j/19);
   fine.blade(p,theta+(j%2?1.14:1.98),rad*cos(a),rad*sin(a),.64,.23,q.jade,0xc5d662);
 }
 leaf.oval(0xd8e17c,...tip(1),.62,.88,.62);
}

function romanesco(plant,accent,x,z,h,rnd){
 const r=h*.37;
 plant.cone(0x35763c,x,2+h*.5,z,r,h,11,.02);
 for(let i=0;i<34;i++){
   const t=i/34,a=phi*i,rad=r*(1-t),k=r*(.36-.28*t);
   const p=polar(a,rad,2+h*t+k*.61,x,z);
   plant.cone(shade(0x388b42,0xc1df54,.27+.44*t+.25*rnd()),...p,k,k*2.23,6,.076,a);
   if(i<21)for(let j=0;j<3;j++){
     const e=polar(a+(j-1)*1.21,k*.6,p[1]+(j%2?.15:.71)*k,p[0],p[2]);
     accent.gem(j%2?0xbcd858:0x7fba3a,...e,k*.34,k*.62,k*.39);
   }
   if(i<13)plant.blade(polar(a,r*.41,1.99,x,z),a,r,2.87+rnd()*3.76,r*.26,1.13,q.dark,q.moss);
 }
}


export function cultivarium(g,ctx){
 const near=closeWork(g,ctx,542),rnd=seed(9031),
       m=new Garden(g,'Glasshouse and garden wall','stone',true),
       leaf=new Garden(g,'Fiddleheads and romanesco','flora',true),
       glass=glazing(g,'Six courses of glass',.35),
       fine=new Garden(near,'Brass ties and mosaic','stone'),
       herbs=new Garden(near,'Underplanting','flora'),
       fire=new Garden(g,'Garden lanterns','light'),spots=[];
 // Six sectors of the same spiral. There is a continuous aisle between
 // facing walls, and two wide openings opposite each other on the perimeter.
 m.drum(0xc1bca0,0,-1.35,0,83.78,3.62,84);
 ring(m,0x86a99a,0,.48,0,76.39,6.19,.31,72);
 for(const r of [24.8,28.35,72.48,80.55])ring(m,q.paper,0,.61,0,r,1.58,.47,72);
 for(let k=0;k<6;k++){
   const theta=k*pi/3;
   const bed=(t,s=0,y=1.89)=>{
     const r=30.11+39.79*t;
     const a=theta+.069+.925*t+.026*sin(t*TAU);
     const width=s*(.07+Math.pow(Math.max(0,sin(pi*t)),.74)*.285);
     return polar(a+width,r,y);
   };
   m.patch(20,3,(t,u)=>[...bed(t,2*u-1),0x403c2b]);
   for(const s of [-1,1]){
     m.patch(20,1,(t,v)=>[...bed(t,s,lerp(.21,2.14,v)),v?q.stone:q.ink]);
     m.cane(q.edge,Array.from({length:19},(_,j)=>bed(j/18,s,2.12)),.58,.62,24,5);
   }
   for(const t of [0,1])m.beam(q.edge,bed(t,-1,1.47),bed(t,1,1.47),1.68,.92);
   leaf.cane(t=>shade(0x287040,0x537d32,t),Array.from({length:15},(_,j)=>bed(j/14,.74,2.82)),1.96,1.75,21,6);
   for(let i=0;i<21;i++){
     const v=i/21;
     const H=bed(v,.67,3.46);
     herbs.oval(i%2?0x397d37:0x5a9439,...H,1.72,1.38,2.31,i*phi);
     if(i%2)herbs.blossom(...bed(v,.72,4.96),1.18,i%4===1?0xffdb55:0xff8963);
     if(i%3===1)herbs.fern(bed(v,-.75,2.21),3.53,rnd,5,i);
     if(i%2===0){
       const p=bed(v,-1.39,.53);
       fine.block(i%4?q.paper:q.stone,...p,2.36,.34,3.31,0,theta+v*.89-.23);
     }
   }
   // Low rosettes fill the exposed earth around the fern without
   // obscuring the path. Keep the large leaf at each centre at distance.
   for(let j=0;j<16;j++){
     const t=.081+.52*(j+.5)/16,s=sin(j*phi)*.62,p=bed(t,s,1.95);
     const a=theta+j*phi;
     for(let i=0;i<5;i++){
       const l=1.78+2.02*rnd();
       herbs.blade(p,a+i*phi,l,1.48+1.81*rnd(),.68,1.37,0x14523f,j%4?0x87ca66:0x7cbacf,.34,2);
     }
     leaf.oval(j%3?0x3e9045:0x418653,...p,2.26,1.45,2.46,a);
     if(j%3===1)herbs.blossom(p[0],p[1]+3.13,p[2],1.49,k%2?0xe99499:0xffbc63);
   }
   const P=bed(.702,-.015,1.66);
   if(k!==5)romanesco(leaf,herbs,P[0],P[2],19.71+(k%2)*4.28,rnd);
   else{
     for(let i=0;i<14;i++){
       const a=i*phi,start=polar(a,1.83,1.88,P[0],P[2]);
       leaf.blade(start,a,9.4,7.73,1.99,3.61,q.dark,q.jade);
       const top=polar(a,7.42,11.11+rnd()*5.47,P[0],P[2]);
       leaf.cane(q.jade,[start,polar(a+.22,6,6,P[0],P[2]),top],.61,.31,5);
       herbs.blossom(...top,2.46,0xff8b68);
     }
   }
   fiddlehead(leaf,herbs,bed(.217,-.22),theta+.61,36+(k%3)*8,rnd);
   const s=theta+.34;
   for(let j=0;j<4;j++)herbs.fern(polar(s+j*.063,36,2.63),4.36,rnd,6,s);
 }
 for(let i=0;i<72;i++){
   const a=(i+.5)*TAU/72,
         b=m.at(...polar(a,84,0),a),c=fine.at(...polar(a,84,0),a);
   if(Math.abs(sin(a))<.129)continue;
   b.block(i%2?q.stone:0xb6cfc0,0,1.04,0,7.36,5.43,3.06);
   b.block(q.paper,0,4,0,7.64,.91,3.76);
   b.block(q.gold,0,3.11,0,7.48,.43,3.24);
   if(i%3===2||i%36===1){
     const t=i%36===1||i%36===34?1.24:1;
     b.post(q.stone,0,2.93,0,2.34,7.86*t,8);
     b.post(q.gold,0,6.75*t,0,2.81,.8,8);
     b.cap(q.ink,0,8.23*t,0,2.8,2.9*t,8,.14);
     b.gem(q.light,0,10*t,0,.89,1.28,.89);
   }else c.gem(q.ink,0,1.91,1.6,1.58,.78,.21);
   c.block(i%2?q.paper:q.stone,0,.73,-7.72,5.86,.29,4.91);
 }
 for(const a of [0,pi]){
   stoneGate(m,fine,fire,spots,polar(a,84,.32),a,7.48,10.22);
   quadrant(m,q.paper,a,-.46,83.7,0,0,17.61,2.27,9.61);
   quadrant(m,q.stone,a,-1.16,89.37,0,0,18.76,2.74,2.51);
   quadrant(m,q.paper,a,-1.61,91.23,0,0,20.31,2.15,2.34);
 }
 hothouse(m,glass,fire,fine,herbs,spots,rnd);
 finish(near,m,glass,leaf,fine,herbs,fire);
 halos(g,'Honey green light',spots,ctx.scale,1.04);
 // Keep gravel above the ridges of the prebuilt grass mesh.
 for(const child of g.children)child.position.y+=1.01;
}

// The same crystal appears as a hard quartz face in daylight and as a
// narrow light at depth. Prism points are built along the given axis.
export function quartz(m,base,tip,r,low,high,n=5){
 const ax=new T.Vector3(...tip).sub(new T.Vector3(...base)),y=ax.length();
 if(y<.002)return;
 const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),ax.normalize());
 const off=new T.Vector3(),p=(i,s,t)=>{
   const a=i*TAU/n;off.set(s*sin(a),t*y,s*cos(a)).applyQuaternion(q);
   return [off.x+base[0],off.y+base[1],off.z+base[2]];
 };
 for(let i=0;i<n;i++){
   const c=shade(low,high,.145+.18*(i%3)),l=shade(low,high,i%2?.73:1);
   const A=p(i,r,0),B=p(i+1,r,0),C=p(i,.79*r,.69),D=p(i+1,.79*r,.69);
   m.patch(1,1,(u,v)=>[...(v?(u?D:C):(u?B:A)),v?shade(c,l,.4):c]);
   m.patch(1,1,(u,v)=>[...(v?tip:u?D:C),v?high:l]);
 }
}
function blueGeode(rock,vein,light,dust,spots,theta,rnd){
 const a=rock.at(...polar(theta,9.83,7.88),theta),num=23;
 const p=(u,r,w)=>{
   const t=u*TAU,k=1+.074*sin(3*t+.41)+.043*cos(7*t);
   return a.p(7.01*k*r*sin(t),7.62*k*r*cos(t)+.19*w,w);
 };
 const layers=[[.11,-6,0x182f39],[.72,-5,0x384349],[1.13,-1,0x4a6566],[1.08,1.47,0x698286],[.94,2.11,0x9ebed3],[.86,2.22,0x375988],[.78,1.94,0x557fb0],[.74,1.85,0x96e7ff],[.72,1.66,0x1570ab],[.63,.76,0x203e94],[.42,-1.72,0x133771],[0,-2.32,0x4caaef]];
 for(let i=1;i<layers.length;i++){
   const low=layers[i-1],high=layers[i];
   rock.patch(num,1,(u,v,j)=>{
     const [r,w,c]=v?high:low;
     return [...p(u,r,w),shade(c,0x052943,(j%4)*.06)];
   });
 }
 for(let i=0;i<21;i++){
   const t=i/21,v=.57+rnd()*.14,start=p(t,v,.04),end=p(t+.021,v*.68,1.31+2.11*rnd());
   quartz(vein,start,end,.69+.47*rnd(),0x1542a9,i%3?0x86efff:0xd9ffff,5);
   if(i%3===2)dust.gem(0xa6e9ff,...end,.27,.36,.25);
 }
 for(let i=0;i<11;i++){
   const a=i/11;
   quartz(light,p(a,.36,-1.81),p(a+.037,.19+rnd()*.16,.42+rnd()*2.04),.72,0x082e8a,0x59ceff,4);
 }
 quartz(light,p(0,.07,-1),p(0,.129,3.34),1.5,0x0c59d7,0xd3fcff);
 spots.push([...p(0,0,2.13),21,0x249afa,.75]);
}
export function echoTree(g,ctx){
 const rnd=seed(4331),near=closeWork(g,ctx,443),
       trunk=new Garden(g,'Twisted walnut','wood',true),leaves=new Garden(g,'Sea-glass leaves','flora',true),
       crystal=new Garden(g,'Blue geode and quartz','stone'),
       crown=new Garden(near,'Cut leaf edges','flora'),pin=new Garden(near,'Branches and trailing moss','wood'),
       core=new Garden(g,'Echo','light'),spots=[];
 core.material.onBeforeCompile=s=>{
   s.uniforms.pulseTime=ctx.time;
   s.vertexShader='uniform float pulseTime;\n'+s.vertexShader.replace('#include <color_vertex>',`#include <color_vertex>
     vColor.rgb*=.82+.33*sin(pulseTime*1.28+position.y*.36);`);
 };
 const start=1.043;
 const bark=0x4e3d3a,sap=0x92734b;
 const spotY=(x,z)=>ctx.heightAt(g.position.x+x,g.position.z+z)-g.position.y;
 const growth=(p,r,light=false)=>{
   const [x,y,z]=p,c=light?0x70b7af:0x43878a;
   leaves.oval(c,x,y,z,r*.84,r*.64,r*.94,rnd()*6);
   for(let i=0;i<6;i++){
     const t=i*phi,base=polar(t,r*.58,y+r*(.1+rnd()*.26),x,z),h=r*(.52+.48*rnd());
     const color=shade(c,i%2?0x8fdacc:0x95daf9,rnd()*.76);
     leaves.oval(color,...base,h*.66,h*.57,h*.78,t);
     if(i%2===1){
       const a=t+.88;
       for(let j=0;j<4;j++)crown.blade(base,a+j*.83,h*.83,h*(.63+.47*rnd()),h*.26,.17*h,0x2c8987,j%2?0xb8f9e5:0x83ccef,.71,2);
     }
   }
 };
 // Separate buttresses leave the front face of the geode readable.
 const levels=[[8.24,-1,0,0],[6.63,5.81,-.81,0],[5.44,11.7,-1.61,-.69],[5.68,18,-2.33,-.89],[4.76,24,-.91,-1.76],[3.91,30,1,-.85],[2.63,37,2,.37],[.91,46,-.31,1.15]];
 trunk.patch(40,levels.length-1,(u,t,i,j)=>{
   const [r,y,x,z]=levels[j],a=u*TAU,flute=.5+.5*sin(8*a+5*t);
   return [...polar(a+t*.23,r+.72*flute,y,x,z),shade(0x392d32,0x896446,.65*flute+.14*t)];
 });
 for(let i=0;i<12;i++){
   const a=start+.51+(TAU-1.02)*i/11,d=16+rnd()*9;
   const [x,,z]=polar(a+.32,d,0);
   const root=[polar(a-.21,3.6,18),polar(a,6.03,9.58),polar(a+.03,8.39,3.67),polar(a+.15,d*.7,1.57),[x,spotY(x,z)-1.17,z]];
   trunk.cane(i%3?bark:0x564838,root,2.3,.2,10,6);
   crown.fern(root[3],3.21,rnd,6,a);
 }
 for(const s of [-1,1]){
   const a=trunk.at(0,0,0,start);
   trunk.cane(0x594032,[a.p(0,23,1),a.p(5.93*s,15.66,6.77),a.p(7.54*s,9.67,10.02),a.p(6.31*s,3.71,11.37),a.p(3.72*s,1.57,13.4),a.p(1.3*s,-2.38,14.38)],2.07,.68,15,7);
   pin.cane(sap,[a.p(1.81*s,20,2),a.p(6.43*s,16,6.94),a.p(8.21*s,10.29,10.83),a.p(6.68*s,3.02,13.12)],.47,.14,10,5);
 }
 blueGeode(crystal,crystal,core,crown,spots,start,rnd);
 for(let j=0;j<21;j++){
   const a=start+(j-10)*.101,b=start+phi*j,d=12.88+(j%4)*1.63;
   const p=polar(a,d,0);p[1]=spotY(p[0],p[2]);
   const h=(.56+.098*Math.abs(j-10))*(1.21+rnd()*2.13);
   trunk.oval(j%3?0x3f5953:0x39644b,...p,2.01,.45*h,2.06,a);
   if(j%3)quartz(crystal,p,[p[0]+sin(b)*1.37,p[1]+h,p[2]+cos(b)*1.37],.79,0x284265,j%2?0x8addff:0x658ec9,4);
   crown.fern([p[0],p[1]+.38,p[2]],1.73,rnd,5,b);
 }
 for(let i=0;i<9;i++){
   const a=phi*i,d=12+5*(i%3),top=32+5*(i%4),b=polar(a,d*.69,top-6.43),tip=polar(a+.12,d,top+1.64);
   const stem=[[-1,17+2*i,0],polar(a-.23,7,top-10.5),b,tip];
   trunk.cane(t=>shade(bark,sap,t),stem,2.44,.86,9,7);
   growth(tip,7.47+2.14*rnd(),i%3!==2);
   for(const s of [-1,1]){
     const branch=polar(a+s*.51,d*.93,top-.22+rnd()*3.71);
     trunk.cane(bark,[b,between(b,branch,.6),branch],1.23,.42,5);
     growth(branch,4.82,i%2);
     if(s===1){
       const root=between(b,branch,.57),tail=[root[0]+.31,root[1]-4-rnd()*5,root[2]+.56];
       pin.cane(q.sea,[root,[tail[0],tail[1]+2,tail[2]],tail],.28,.14,5);
       crown.gem(0x84e1db,...tail,.66,1.49,.61);
     }
   }
 }
 growth([.12,49.74,.76],10.41,true);
 // Fourteen saplings stand on the actual slope. Keep the opening between
 // the front pair clear down to the quartz in the trunk.
 for(let j=0;j<14;j++){
   const a=start+.42+(TAU-.84)*j/13,d=31+(j*11)%24;
   const [x,,z]=polar(a,d,0),y=spotY(x,z),h=12+1.97*(j%4),k=h/16,top=polar(a+.51,2.83,y+h,x,z);
   const mid=polar(a-.41,1.24,y+h*.49,x,z);
   trunk.cane(bark,[[x,y-1,z],mid,top],1.38*k,.45*k,6,5);
   growth(top,5.12*k,j%2);
   for(const s of [-1,1]){
     const tip=polar(a+s*1.67,3.92*k,y+h*.79,x,z);
     trunk.cane(bark,[mid,polar(a+s*1.38,3*k,y+h*.62,x,z),tip],.79*k,.4*k,4);
     leaves.oval(j%2?0x90d1c4:0x508b98,...tip,3.67*k,3.41*k,3.93*k,s*a);
     const o=polar(a+s*.94,1.15,y+.14,x,z);
     crown.fern(o,3.14*k,rnd,5,a);
     trunk.cane(bark,[mid,[x,y+2.39,z],[o[0],y+.81,o[2]],polar(a+s*1.3,4.15,y-1.2,x,z)],.84,.28,5);
   }
   if(j%2===1)quartz(crystal,[x,y-1,z],polar(a+2.36,3.3,y+3.56,x,z),1.31,0x185783,0xa9f1ff);
 }
 finish(near,trunk,leaves,crystal,core,pin,crown);
 halos(g,'Memory in the stone',spots,ctx.scale,1.21);
}
