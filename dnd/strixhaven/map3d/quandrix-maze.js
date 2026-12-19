import {T,Garden,seed,TAU,pi,sin,cos,lerp,between,shade,closeWork,finish,halos} from './marsh-craft.js';
import {polar,ring,palette as q,phi,stoneGate,quartz} from './quandrix-garden.js';
import {glazing} from './fen-studios.js';
import {waterline} from './fen-water.js';

// South is zero and positive angles turn towards +x. Retain the two gaps
// of each inner ring. Move the crossing hedges clear of those gaps and open
// the outer ring AT its three original gates. All three lead to the pool.
// Each tuple is [radius, openings in degrees, cross-walls in degrees].
export const hedgePlan=[
 [24,[145,337],[50,308,177]],
 [35.5,[93,239],[344,208,123]],
 [47,[5,228],[170,351,294]],
 [58.5,[15,156],[65,295]],
 [70,[113,253],[14,125]],
 [81.5,[67,187,307],[]]
];
const rad=pi/180;

// Eight narrow unbroken streams. Highlights and trapped air follow the
// parabolic path, including the return to the surface at the foot of the jet.
export function streams(g,ctx,spouts,col=0x84daf9){
 const body=new Garden(g,'Falling streams','flora');
 const distances=[];
 for(const [start,end,h,r] of spouts){
   const p=Array.from({length:9},(_,i)=>{
     const a=i/8,k=between(start,end,a);
     k[1]+=4*h*a*(1-a);return k;
   });
   const n=17;
   body.cane(col,p,r*.81,r,n,5);
   for(let i=0;i<=n;i++)for(let j=0;j<5;j++)distances.push(i/n);
 }
 const m=body.material;
 m.transparent=true;m.opacity=.78;m.depthWrite=false;m.forceSinglePass=true;
 m.roughness=.11;m.metalness=.13;
 m.onBeforeCompile=s=>{
   s.uniforms.springTime=ctx.time;
   s.vertexShader='attribute float arcLength; varying float arc; \n'+s.vertexShader.replace('#include <begin_vertex>','\n#include <begin_vertex>\n arc=arcLength;');
   s.fragmentShader='uniform float springTime;varying float arc;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
      float band=.5+.5*sin(arc*31.4-springTime*6.);
      float rim=pow(1.-abs(clamp(dot(normal,normalize(vViewPosition)),-1.,1.)),2.);
      outgoingLight+=vec3(.13,.41,.55)*(.51+band*band+rim);
      diffuseColor.a=clamp(.31+rim*.41+band*.23,.25,.99);
      #include <opaque_fragment>`);
 };
 const drip=body.mount();drip.geometry.setAttribute('arcLength',new T.Float32BufferAttribute(distances,1));
 drip.renderOrder=3;drip.raycast=()=>{};
}

function pavilion(g,ctx,m,glass,lamp,trim,blooms,spots,rnd){
 for(let j=0;j<4;j++){
   m.drum(j===2?q.edge:q.paper,0,1.04+j*.74,0,16.11-1.12*j,.88,16,0,pi/16);
   m.drum(j%2?q.light:q.ink,0,1.04+j*.74,0,16.16-1.12*j,.22,16,0,pi/16);
 }
 // Facets of the glass roof sit on eight arches. The slender ribs curl
 // back up at the lip, leaving a clear view between the crystal columns.
 for(let i=0;i<8;i++){
   const a=(i+.5)*pi/4,b=a+pi/4,t=a+pi/8,k=m.at(...polar(a,10.85,0),a);
   k.post(q.stone,0,4.18,0,1.68,1.46,8);
   k.post(q.gold,0,5,0,1.36,.49,8);
   k.post(q.sea,0,11.1,0,.62,12.23,8);
   for(let j=0;j<4;j++){
     const u=TAU*j/4;
     trim.rod(q.light,k.p(.83*sin(u),5,.83*cos(u)),k.p(.83*sin(u),17,.83*cos(u)),.106,4);
   }
   glass.drum(0x9ffff6,...k.p(0,11.05,0),1.02,12.1,6);
   k.post(q.gold,0,16.92,0,1.52,.73,8);
   k.cap(q.paper,0,17.91,0,1.21,-1.97,8,1.74);
   m.at(...polar(t,10.11,15.43),t).arch(0xc1e1d6,0,0,0,4.03,.59,1.23,9,q.gold);
   const edge=(u,v,dr=0)=>{
     const top=t+.068;
     const p=between(polar(a,15.71,19.37),polar(b,15.71,19.37),u);
     const r=.32*(1-v)+.68*(1-v)**1.37;
     return [p[0]*r+sin(top)*v*1.6,19.3+10.8*v+1.67*(1-v)**3*Math.abs(2*u-1)+dr,p[2]*r+cos(top)*v*1.6];
   };
   glass.patch(6,7,(u,v)=>[...edge(u,v),shade(i%2?0x61d3c6:0x9beee1,0x358ebb,v)]);
   m.cane(q.ink,Array.from({length:9},(_,j)=>edge(0,j/8)),.54,.34,10,5);
   m.beam(q.gold,edge(0,0),edge(.5,0),.58,.62);m.beam(q.gold,edge(.5,0),edge(1,0),.58,.62);
   for(const s of [0,1]){
     trim.cane(q.light,[edge(s,0,.21),edge(s*.67+.165,.26,.16),edge(.5,.47,.17)],.18,.11,6,4);
   }
   const peak=polar(a,15.2,24.14);
   quartz(m,edge(0,0),peak,1.05,0x247481,q.aqua);
   lamp.gem(q.aqua,...peak,.43,.94,.43);
   for(let j=0;j<8;j++){
     const p=polar(a-.207+.057*j,18.56+.9*sin(j*phi),.61);
     blooms.fern(p,1.93,rnd,4,j);
     blooms.blossom(p[0],p[1]+1.51,p[2],1.15,[0xf9bf61,0xeb8196,0xcda4eb][i%3]);
   }
 }
 m.drum(q.gold,0,19.62,0,12.04,1.16,8,0,pi/8);
 m.drum(q.ink,0,20.22,0,11.86,.43,8,0,pi/8);
 m.drum(q.gold,0,29.99,0,2.78,.67,8);
 quartz(m,[0,30,0],[0,38,0],2.26,q.sea,q.aqua,6);
 lamp.gem(q.aqua,0,37.82,0,.8,1.28,.8);
 spots.push([0,37.46,0,13,q.aqua,.42]);
 const basin=waterline(g,ctx.time),spouts=[];
 ring(m,q.stone,0,4.46,0,6.12,.91,1.91,22);
 ring(m,q.gold,0,5.43,0,6.11,1.15,.31,22);
 m.drum(q.ink,0,4.21,0,5.76,1.44,24);basin.pond(0,5.21,0,5.84,0);
 m.cone(q.sea,0,7.24,0,1.72,4.42,8,.48);
 m.cone(q.light,0,9.34,0,2.88,-1.49,12,.38);
 lamp.gem(0x8afcff,0,10.83,0,.91,1.63,.91);
 for(let i=0;i<8;i++){
   const a=i*pi/4;
   spouts.push([polar(a,2.02,9.92),polar(a,4.89,5.13),2.14,.244]);
 }
 spouts.push([[0,10,0],[.27,9.8,.12],5.19,.31]);
 basin.mount('Fountain pool');
 streams(g,ctx,spouts);
}

function greenArc(leaf,fine,a,b,r,rnd,idx){
 const length=(b-a)*r,n=Math.ceil(length/2.7),pale=idx%2?0x508643:0x428553;
 const surround=[[2.14,.33,0x173722],[1.91,6.24,0x295530],[1.65,7.77,0x307633],[.81,8.54,pale],[-.74,8.52,pale],[-1.6,7.72,0x387c3d],[-1.96,6.04,0x275329],[-2.16,.31,0x142e21]];
 const pts=[];
 for(let i=0;i<=n;i++){
   const angle=lerp(a,b,i/n);
   pts.push(surround.map(([w,y,c])=>[...polar(angle,r+w+(rnd()-.5)*.34,y+(y<1?0:.52*(rnd()-.45))),shade(c,0x8d9f3d,rnd()*.093)]));
   if(i===0||i===n)continue;
   if(i%3===0){
     fine.oval(idx%2?0x54843c:0x428446,...polar(angle,r,8.27),1.84,.87,1.79,angle);
     if((i+idx)%2)fine.oval(0x3b6534,...polar(angle,r+1.63,6.92),1.51,1.25,.78,angle);
   }
   if(i%14===7){
     leaf.drum(q.dark,...polar(angle,r,9.13),.58,3.32,6);
     if((i+idx)%3){
       leaf.oval(0x285032,...polar(angle,r,10.93),2.09,2.59,2.13);
       leaf.oval(0x43743a,...polar(angle,r,12.37),1.51,1.64,1.47);
     }else{
       leaf.cone(0x387537,...polar(angle,r,11.3),2.08,4.31,8,.17);
       leaf.cone(0x56964e,...polar(angle,r,13.09),1.47,3.25,8);
     }
   }
   if(i%4===1){
     const s=i%8===1?-1:1;
     for(let j=0;j<3;j++){
       const t=angle+.61*(j-1)/r;
       fine.gem(idx%3===0?0xedb973:0xf8b9b1,...polar(t,r+s*2.03,6.21+rnd()*.67),.26,.31,.28);
     }
   }
 }
 leaf.patch(n,7,(u,v,i,j)=>pts[i][j],true);
 for(const k of [0,n])leaf.patch(1,3,(u,v,i,j)=>pts[k][i?7-j:j],!!k);
}

export function maze(g,ctx,statue){
 const near=closeWork(g,ctx,562),rnd=seed(644),
       deck=new Garden(g,'Pavilion and pale gravel','stone',true),
       hedge=new Garden(g,'Clipped yew','stone',true),
       glass=glazing(g,'Crystal vault',.53),torch=new Garden(g,'Aqua lamps','light'),
       fine=new Garden(near,'Rosettes and tracery','stone'),
       blooms=new Garden(near,'Flowering edges','flora'),spots=[];
 const speckle=hedge.material.onBeforeCompile;
 hedge.material.onBeforeCompile=s=>{
   speckle(s);
   s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
      float bud=texture2D(uEtch,(vEtch.xz+vEtch.y*vec2(.28,.91))*.038).r;
      float sun=texture2D(uEtch,(vEtch.xz+vEtch.y*vec2(.93,.24))*.181).r;
      outgoingLight*=.71+.46*sun+.18*bud;
      outgoingLight+=vec3(.031,.054,.011)*smoothstep(.59,.86,bud*sun+.2*sun);
      #include <opaque_fragment>`);
 };
 hedge.material.customProgramCacheKey=()=>'quandrix-leaf-v1';
 deck.drum(0xd3cab1,0,-.51,0,87.91,2.04,96);
 ring(deck,q.edge,0,.34,0,87.28,1.12,.84,96);
 ring(deck,q.paper,0,.71,0,86.06,1.67,.39,96);
 for(const [j,[r,gaps,spokes]] of hedgePlan.entries()){
   const gate=j===hedgePlan.length-1,hole=(gate?7.68:5.63)/r;
   for(let i=0;i<gaps.length;i++){
     const a=gaps[i]*rad,b=(i===gaps.length-1?gaps[0]+360:gaps[i+1])*rad;
     greenArc(hedge,blooms,a+hole,b-hole,r,rnd,j);
     if(gate){
       stoneGate(deck,fine,torch,spots,polar(a,84,.53),a,6.54,11.24,q.aqua);
       for(const s of [-1,1]){
         const at=a+(hole+.027)*s;
         quartz(deck,polar(at,84,2),polar(at,84,15.1),1.72,q.sea,q.aqua,6);
       }
     }else for(const s of [-1,1]){
       const angle=a+s*(hole+.91/r),p=polar(angle,r,0);
       deck.drum(q.ink,p[0],5,p[2],.76,9.31,7);
       deck.drum(q.gold,p[0],9.32,p[2],.97,.57,7);
       torch.gem(q.light,p[0],10.64,p[2],.91,1.54,.91);
       fine.cone(q.sea,p[0],12,p[2],1.17,1.06,6,.05);
       spots.push([p[0],10.68,p[2],6.21,0xffc76a,.46]);
     }
     const count=Math.ceil((b-a)*r/7);
     for(let l=0;l<count;l++){
       const angle=lerp(a,b,(l+.5)/count),u=fine.at(...polar(angle,r-5.28,.54),angle);
       u.block(l%4?0xc7bea4:0xb7b9a2,0,0,0,(b-a)*(r-5.5)/count-.31,.143,4.89);
       if(l%5===1)u.gem(q.edge,0,.097,0,.66,.03,1.11);
     }
   }
   for(let i=0;i<spokes.length;i++){
     const a=spokes[i]*rad,o=hedge.at(...polar(a,r+5.75,0),a);
     o.block(0x22532e,0,4.17,0,3.87,7.63,11.63);
     o.block(0x3a7b3d,0,7.83,0,3.14,1.16,11.66);
     if(i===0){
       const p=polar(a+3.86/(r+5.75),r+5.75,.59);
       statue(p[0],p[1],p[2],a+pi/2,j%4);
     }
   }
 }
 pavilion(g,ctx,deck,glass,torch,fine,blooms,spots,rnd);
 finish(near,deck,hedge,glass,torch,fine,blooms);
 halos(g,'Wayfinding lights',spots,ctx.scale,1.12);
}
