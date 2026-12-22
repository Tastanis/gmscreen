import * as T from 'three';
import {tau,point} from './campus-craft.js';

const {sin,cos,abs,max,min,pow,PI:pi}=Math;
const clamp=x=>max(0,min(1,x)),lerp=(a,b,t)=>a+(b-a)*t;
const paint=c=>new T.Color(c);
const ink=paint(0x04101a),gold=paint(0xd9a548),bone=paint(0xb39468);
const navy=paint(0x141f45),slate=paint(0x2b3f66),violet=paint(0x2c1f4d);
const sea=paint(0x0a4550),leafy=paint(0x0d6650),foam=paint(0x2f8f7c);

// Snake scales and malachite swirls, both faded out before they can shimmer.
// A negative u marks a plate that carries no scales.
export function stalkSkin(){
 const m=new T.MeshStandardMaterial({vertexColors:true,roughness:.47,metalness:.16,side:T.DoubleSide});
 m.onBeforeCompile=s=>{
   s.vertexShader='attribute vec2 scaleUv;varying vec2 vScale;varying vec3 vHide;\n'+s.vertexShader
     .replace('#include <begin_vertex>','#include <begin_vertex>\n vScale=scaleUv;vHide=position;');
   s.fragmentShader='varying vec2 vScale;varying vec3 vHide;\n'+s.fragmentShader
     .replace('#include <color_fragment>',`#include <color_fragment>
      float hideRim=pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),2.6);
      if(vScale.x>=0.){
        vec2 g=vec2(vScale.x+vScale.y,vScale.x-vScale.y);
        float lod=1.-smoothstep(.16,.62,max(fwidth(g.x),fwidth(g.y)));
        vec2 cell=abs(fract(g)-.5);
        float d=max(cell.x,cell.y);
        float lit=fract(g.x)*.5+.5*fract(1.-g.y);
        diffuseColor.rgb*=1.+lod*(.95*lit-.42-.62*smoothstep(.37,.49,d));
        diffuseColor.rgb+=lod*vec3(.13,.085,.03)*smoothstep(.36,.42,d)*(1.-smoothstep(.43,.48,d));
      }else{
        vec3 w=vHide+.55*sin(vHide.yzx*2.1)+.27*sin(vHide.zxy*4.7+1.3);
        float vein=sin(w.x*2.3+w.z*1.3)*sin(w.y*2.9-w.z*1.9);
        float sheen=1.-smoothstep(.12,.5,fwidth(vein));
        diffuseColor.rgb*=1.+sheen*(.42*vein-.12);
        diffuseColor.rgb+=sheen*vec3(.0,.055,.075)*smoothstep(.3,.9,-vein);
      }
      diffuseColor.rgb+=hideRim*vec3(.035,.09,.13);`)
     .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance+=diffuseColor.rgb*.17;');
 };
 m.customProgramCacheKey=()=>'spectator-stalk-1';
 return m;
}

function sculptor(){
 const pos=[],col=[],uv=[],idx=[],c=new T.Color();
 // Rows and columns of [x,y,z], a colour and optional scale coordinates.
 function sheet(rows,cols,at,shade,scales){
   const base=pos.length/3;
   for(let j=0;j<=rows;j++)for(let k=0;k<=cols;k++){
     const p=at(j/rows,k/cols,j,k);pos.push(p.x,p.y,p.z);
     shade(c,j/rows,k/cols,j,k);col.push(c.r,c.g,c.b);
     uv.push(...scales?scales(j/rows,k/cols):[-1,-1]);
     if(j&&k){const h=base+j*(cols+1)+k;idx.push(h-cols-2,h-cols-1,h,h-cols-2,h,h-1)}
   }
 }
 function finish(){
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
   g.setAttribute('color',new T.Float32BufferAttribute(col,3));
   g.setAttribute('scaleUv',new T.Float32BufferAttribute(uv,2));
   g.setIndex(idx);g.computeVertexNormals();return g;
 }
 return {sheet,finish};
}

// An almond: round over the pupil, drawn out to a point at both corners.
const almond=a=>sin(a)*pow(abs(sin(a)),.22);

// The great eye sits behind this lip. It meets the opening in the painted
// face outside and tucks in behind the cornea inside, so no gap shows.
export function greatLids(){
 const s=sculptor(),n=72;
 const ring=[[4.2,4.2,7.36],[4.16,4.02,7.72],[4.0,3.5,7.82],[3.9,3.16,7.66],[3.86,3.08,7.1],[3.95,3.2,6.1]];
 s.sheet(ring.length-1,n,(f,k,j)=>{
   const a=k*tau,[x,y,z]=ring[j],round=j<2?sin(a):lerp(sin(a),almond(a),.7);
   // The brow hangs a little further forward than the lower lid.
   return point(x*cos(a),y*round,z+(j&&j<4?.42*max(0,sin(a)):0));
 },(c,f,k,j)=>{
   c.copy([sea,sea,navy,gold,ink,ink][j]);
 },(f,k)=>[k*44,f*5]);
 return s.finish();
}

// One continuous skull from the rim of the eye back to the neck. `beak` is
// the side its long corner points to. The eye looks along +z.
const outline=[[1.4,.98,2.18],[1.56,1.13,2.52],[1.86,1.42,2.44],[2.24,1.86,1.5],[2.26,2.02,.2],[1.92,1.8,-1.2],[1.34,1.3,-2.5],[.98,.98,-3.5]];
export const neckAt=3.3;
export function stalkHead(beak){
 const s=sculptor(),n=outline.length-1;
 const profile=(f,i)=>{
   const u=clamp(f)*n,j=min(n-1,Math.floor(u)),t=u-j;
   const [a,b,c,d]=[-1,0,1,2].map(o=>outline[max(0,min(n,j+o))][i]);
   return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)));
 };
 const skull=(f,a,lift=0)=>{
   const rim=1-clamp((f-.12)/.3),x=cos(a),y=lerp(sin(a),almond(a),rim*.75);
   const edge=Math.exp(-(((f-.26)/.13)**2));
   const horn=pow(max(0,x*beak),9)*edge,chin=pow(max(0,-sin(a)),14)*edge;
   return point((profile(f,0)+lift)*x+beak*horn*1.95,
     (profile(f,1)+lift)*y-horn*.55-chin*1.35+.12*lift,
     profile(f,2)+.55*horn+.5*chin+.2*max(0,sin(a))*edge);
 };
 s.sheet(34,48,(f,k)=>skull(f,k*tau),(c,f,k)=>{
   const a=k*tau,x=cos(a)*beak,edge=Math.exp(-(((f-.26)/.12)**2));
   c.copy(navy).lerp(slate,.5+.5*sin(a*3+f*5));
   c.lerp(sea,clamp(.75*sin(a)+.25)*(1-f));
   c.lerp(violet,clamp(-sin(a))*.55);
   c.lerp(bone,clamp(1.1*edge*(pow(max(0,x),16)+pow(max(0,-sin(a)),26))));
   if(f<.15)c.copy(f<.06?ink:gold);
 },(f,k)=>[k*18,f*11]);
 // Long pointed plates follow the skull and lift only at their tips.
 function leaf(a0,a1,f0,f1,wide,lift,tone){
   const across=[-1,-.88,-.45,0,.45,.88,1];
   s.sheet(12,6,(f,k,j,l)=>{
     const q=across[l],w=wide*pow(sin(pi*min(1,.16+f*.9)),.72)*(1-pow(f,5));
     const rise=.1+lift*f*f+.16*(1-q*q)*(1-.6*f);
     return skull(lerp(f0,f1,f),lerp(a0,a1,pow(f,.8))+q*w,rise);
   },(c,f,k,j,l)=>{
     c.copy(sea).lerp(leafy,.35+.65*tone).lerp(foam,.5*pow(f,2.2));
     if(l===3)c.lerp(foam,.22);
     if(l===0||l===6||j===12)c.copy(gold);else if(l===1||l===5)c.lerp(sea,.5);
   });
 }
 const turn=a=>beak>0?a:pi-a;
 for(let i=0;i<6;i++){const a=.02+i*.62;leaf(turn(a),turn(lerp(a,1.7,.28)),.5,.97,.36,.42,i%2)}
 for(let i=0;i<6;i++){const a=.2+i*.54;leaf(turn(a),turn(lerp(a,1.75,.22)),.27,.72,.33,.55,(i+1)%2)}
 for(let i=0;i<4;i++){const a=-.5-i*.66;leaf(turn(a),turn(a+.12),.4,.82,.27,.34,i%2)}
 // The brow: a heavy plate from the inner corner out along the beak.
 const across=[-1,-.8,-.3,.3,.8,1];
 s.sheet(22,5,(f,k,j,l)=>{
   const a=turn(lerp(2.95,.05,f)),q=across[l],w=.095*pow(sin(pi*min(1,.1+f*.88)),.6)*(1-pow(f,7));
   const p=skull(.18+q*w,a,.2+.1*(1-q*q));
   p.z+=.46*sin(pi*f)*(1-.6*(q+1)/2);p.y-=.24*sin(pi*f)*(1-q);return p;
 },(c,f,k,j,l)=>{
   c.copy(leafy).lerp(foam,.4*sin(pi*f));if(l===0||l===5)c.copy(gold);
 });
 return s.finish();
}

// Tapered rings carried along a curve. The head is placed first, and the
// neck is then laid into the back of the skull, so they never part company.
export function tendril(base,pts,r0,r1,wave,skin,mesh){
 const n=44,k=14,cols=k+1,g=new T.BufferGeometry(),indices=[],colors=[],scales=[];
 const pos=new T.BufferAttribute(new Float32Array(3*(n+1)*cols),3).setUsage(T.DynamicDrawUsage);
 const normals=new T.BufferAttribute(new Float32Array(pos.array.length),3).setUsage(T.DynamicDrawUsage);
 const color=new T.Color();
 for(let j=0;j<=n;j++)for(let l=0;l<=k;l++){
   const h=j*cols+l;
   if(j&&l)indices.push(h-cols-1,h-cols,h,h-cols-1,h,h-1);
   const under=.5+.5*cos(tau*l/k);
   color.copy(navy).lerp(slate,under*.75).lerp(violet,.5*(1-under)).lerp(sea,.55*pow(j/n,3));
   colors.push(color.r,color.g,color.b);scales.push(l/k*9,j/n*19);
 }
 g.setAttribute('position',pos);g.setAttribute('normal',normals);
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 g.setAttribute('scaleUv',new T.Float32BufferAttribute(scales,2));g.setIndex(indices);
 const body=mesh(base,g,skin,'Articulated tendril');body.frustumCulled=false;
 g.boundingSphere=new T.Sphere(point(),26);
 g.boundingBox=new T.Box3(point(-18,-18,-12),point(18,19,9));
 const [a,b,c,d]=pts.map(p=>point(...p)),a1=point(),a2=point(),tip=point(),right=point(),normal=point(),tan=point(),bin=point(),p=point();
 const at=(h,i,end)=>h.copy(a).multiplyScalar((1-i)**3).addScaledVector(a1,3*i*(1-i)**2)
     .addScaledVector(a2,3*i*i*(1-i)).addScaledVector(end,i*i*i);
 function swing(t,reach=0){
   const s=t*1.18+wave;
   tip.copy(d);tip.x+=.77*sin(s)+Math.sign(d.x)*reach*.47;
   tip.y+=.88*sin(.83*s+1.27);tip.z+=1.73*cos(1.19*s)+reach;
   return tip;
 }
 function lay(t,rear,back,reach=0){
   const s=t*1.18+wave;
   a1.copy(b);a1.z+=.82*sin(.83*s+1.27);
   // Leave the skull in line with its gaze, then sweep out into the coil.
   a2.copy(c);a2.y+=.79*sin(s);a2.x+=.61*cos(s);a2.z+=reach*.6;
   p.copy(rear).addScaledVector(back,6.4);a2.lerp(p,.62);
   right.set(0,0,1);
   for(let j=0;j<=n;j++){
     const f=j/n;at(p,f,rear);at(tan,f+.006,rear).sub(p).normalize();
     bin.crossVectors(tan,right).normalize();right.crossVectors(bin,tan).normalize();
     const r=lerp(r0,r1,f)+.85*Math.exp(-f*11)+.09*sin(pi*f);
     for(let l=0;l<=k;l++){
       normal.copy(right).multiplyScalar(cos(tau*l/k)).addScaledVector(bin,sin(tau*l/k));
       const h=j*cols+l;
       pos.setXYZ(h,p.x+normal.x*r,p.y+normal.y*r,p.z+normal.z*r);
       normals.setXYZ(h,normal.x,normal.y,normal.z);
     }
   }
   pos.needsUpdate=true;normals.needsUpdate=true;
 }
 return {swing,lay};
}
