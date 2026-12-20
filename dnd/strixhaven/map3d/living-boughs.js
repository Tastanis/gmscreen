import * as T from 'three';
import {layer,workshop,lights,pools,night,nearby,point,tau} from './campus-craft.js';
import {mist} from './flow-craft.js';
import {rng} from './civic-plan.js';
const pi=Math.PI,{sin,cos}=Math;
const bark=0x523726,cedar=0x916343,green=0x485e39,brass=0xd09b4e,bronze=0x8d572e,pine=0x185446;
const polar=(a,r,y)=>[r*sin(a),y,r*cos(a)];

// A tileable raised grain field, shared by the dead oak and the living
// forest. Broad wet seams, vertical fibre and the lichen mask occupy RGB.
let grain;
function grainMap(){
 if(grain)return grain;
 const n=256,r=rng(25),s=new Float32Array(n*n),a=new Uint8Array(n*n*4);
 for(let i=0;i<s.length;i++)s[i]=r();
 const key=(x,y,w,h)=>s[(x&(w-1))+(y&(h-1))*n];
 function sample(u,v,w,h){
   let x=u*w,y=v*h;const i=Math.floor(x),j=Math.floor(y);x-=i;y-=j;x=x*x*(3-2*x);y=y*y*(3-2*y);
   return (1-y)*((1-x)*key(i,j,w,h)+x*key(i+1,j,w,h))+y*((1-x)*key(i,j+1,w,h)+x*key(i+1,j+1,w,h));
 }
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const u=x/n,v=y/n,o=(x+y*n)*4,
    l=sample(u,v,8,8)*.58+sample(u,v,32,32)*.31+sample(u,v,128,128)*.11,
    warp=u+(sample(u,v,8,4)-.5)*.092+(l-.5)*.036;
   const ridge=sample(warp,v,32,8)*.73+sample(warp,v,64,16)*.27;
   const fibre=sample(warp,v,128,32)*.83+sample(warp,v,256,128)*.17;
   a[o]=ridge*255;a[o+1]=fibre*255;a[o+2]=l*255;a[o+3]=255;
 }
 grain=new T.DataTexture(a,n,n,T.RGBAFormat);
 grain.wrapS=grain.wrapT=T.RepeatWrapping;grain.minFilter=T.LinearMipmapLinearFilter;grain.magFilter=T.LinearFilter;
 grain.generateMipmaps=true;grain.needsUpdate=true;return grain;
}
function livingBark(m,wild){
 const prev=m.onBeforeCompile,key=m.customProgramCacheKey();
 m.onBeforeCompile=(s,r)=>{
   prev.call(m,s,r);
   Object.assign(s.uniforms,{heartWood:{value:grainMap()},dew:night});
   s.vertexShader='varying vec3 woodLocation;\n'+s.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
      woodLocation=(modelMatrix*vec4(transformed,1.)).xyz;`);
   s.fragmentShader='varying vec3 woodLocation;uniform sampler2D heartWood;uniform float dew;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
     vec3 woodNormal=abs(inverseTransformDirection(normal,viewMatrix));
     vec3 band=mix(texture2D(heartWood,woodLocation.xy/vec2(32.,53.)).rgb,
                 texture2D(heartWood,woodLocation.zy/vec2(32.,53.)).rgb,smoothstep(.25,.68,woodNormal.x));
     float cracked=1.-smoothstep(.026,.098,abs(band.r-.321));
     float moss=smoothstep(.654,.847,band.b+.10*woodNormal.y+.056*(band.g-.5));
     float fibre=.68+.61*band.r+.41*(band.g-.5)-.57*cracked;
     vec3 cedar=diffuseColor.rgb*vec3(1.016,.905,.806)+vec3(.061,.028,.012);
     vec3 tint=mix(cedar,vec3(.069,.138,.047),moss);
     diffuseColor.rgb=tint*fibre;
     totalEmissiveRadiance+=tint*(.12+.069*dew)*fibre+vec3(.018,.086,.04)*moss*(.43+dew);
     ${wild?'totalEmissiveRadiance+=vec3(.015,.018,.009)*band.r;':''}`);
 };
 m.customProgramCacheKey=()=>key+'-grain-'+wild;m.needsUpdate=true;
}

export function leafLight(m){
 const prev=m.onBeforeCompile;
 m.onBeforeCompile=(s,r)=>{
   prev.call(m,s,r);
   s.uniforms.dew=night;
   s.vertexShader='varying vec3 foliole;\n'+s.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
     vec3 site=(modelMatrix*vec4(transformed,1.)).xyz;
     float layer=.5+.5*sin(dot(site,vec3(.084,.163,.071))+1.4*sin(site.x*.22));
     float high=smoothstep(60.,355.,site.y);
     foliole=mix(vec3(.68,.98,.94),vec3(1.32,1.23,.77),layer*.58+high*.42);`);
   s.fragmentShader='varying vec3 foliole;uniform float dew;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
     diffuseColor.rgb*=foliole*vec3(.78,.86,1.08);
     totalEmissiveRadiance=totalEmissiveRadiance*foliole*mix(.95,.35,dew)+diffuseColor.rgb*mix(.071,.036,dew)
       +vec3(.008,.019,.013)*foliole;
     diffuseColor.rgb*=mix(1.,.69,dew);`);
 };
 m.customProgramCacheKey=()=>'alder-lanterns';m.needsUpdate=true;
}

// Respond to the authored window cards directly. Exclude tangled leaf cards
// and crooked quads. The visible sill is calculated on the same plane as the
// glass, so a moving bridge can never appear to be wearing a loose grille.
function joinery(model,w,lightsOut){
 const tr=new T.Matrix4(),v=[point(),point(),point(),point()],up=point(),right=point(),normal=point(),center=point();
 model.updateWorldMatrix(true,true);
 const inv=model.matrixWorld.clone().invert();
 model.traverse(o=>{
   if(!o.isMesh||o.material.name!=='window')return;
   tr.multiplyMatrices(inv,o.matrixWorld);
   const a=o.geometry.attributes.position;
   for(let i=0;i+3<a.count;i+=4){
     v.forEach((p,j)=>p.fromBufferAttribute(a,i+j).applyMatrix4(tr));
     right.subVectors(v[1],v[0]);up.subVectors(v[3],v[0]);
     const wide=right.length(),h=up.length();
     if(wide<2.3||Math.abs(right.y)>.79||h<3.89||Math.abs(up.y/h)<.947||up.y<0)continue;
     if(v[2].distanceToSquared(center.copy(v[0]).add(up).add(right))>.57)continue;
     normal.crossVectors(right,up).normalize();right.normalize();up.normalize();
     const p=(x,y,d=0)=>v[0].clone().addScaledVector(right,x*wide).addScaledVector(up,y*h).addScaledVector(normal,d).toArray();
     const beam=(a,b,r,c=bark)=>w.bar(c,a,b,r,r,5);
     const large=wide>5.19;
     for(const d of [-1,1]){
       const x=.5+.41*d;
       beam(p(.5,.99,.22),p(x,.62,.25),wide*.056,large?bronze:cedar);
       beam(p(x,.62,.25),p(x,.12,.21),wide*.062);
       beam(p(x,.12,.21),p(.5,.017,.19),wide*.067);
     }
     beam(p(.5,.074,.28),p(.5,.935,.28),wide*.026,bronze);
     beam(p(.1,.48,.29),p(.89,.48,.29),wide*.034,bronze);
     beam(p(-.054,.034,.46),p(1.054,.034,.46),.086*wide,cedar);
     if(!large)continue;
     const yaw=Math.atan2(normal.x,normal.z);
     lightsOut.push([...p(.5,.49,1.14),wide*2.43,i%12?0xffc16f:0x9efbb5,1.05]);
     // Eaves of split cedar and copper, with fan ribs and a leaf finial.
     const peak=p(.5,1.22,1.11);
     for(const s of [-1,1]){
       const end=p(.5+s*.76,.72,1.73);
       w.bar(brass,peak,end,.31,.24,6,'metal');
       for(let j=0;j<6;j++){
         const f=(j+.61)/6;
         w.box(j%2?0x266354:0x2f7367,...p(.5+s*f*.73,1.2-f*.48,.51),wide*.256,.46,3.78,[0,yaw,-s*.78,'YXZ']);
       }
       const side=.5+s*.61;
       w.bar(cedar,p(side,-.14,-2.25),p(side,.026,2.86),.48,.31,5);
       w.bar(bark,p(side,.043,2.69),p(side,.37,2.69),.194,.173,5);
     }
     w.bead(brass,...peak,.45,.96,.45,0,'metal',1);
     w.box(cedar,...p(.5,.018,.87),wide*1.38,.61,4.74,yaw);
     if(v[0].y>24&&wide<8.41)beam(p(-.11,.34,2.72),p(1.11,.34,2.72),.19,brass);
   }
 });
}

export function treeSchool(model,root,coords,camera,anim,time,site){
 const pergola=layer(root,'Widdershins • window seats',[0,0,0]);
 const w=workshop(pergola,'Window seats and bridge lanterns'),spots=[],puffs=[];
 model.traverse(o=>{
   if(!o.isMesh)return;
   const m=o.material;
   if(m.name==='bark')livingBark(m,true);
   if(m.name==='leaf'||m.name==='moss')leafLight(m);
   if(m.name==='window'){m.emissiveIntensity=2.32;m.color.setRGB(.9,.85,.64)}
   if(m.name==='wood'){m.color.setRGB(1.68,1.34,1.07);m.emissive.setRGB(.044,.016,.003)}
 });
 joinery(model,w,spots);
 for(const [i,p] of (coords.lamps||[]).entries()){
   const [x,z0,y]=p,z=-z0,s=i<14?1.52:1.13,k=i%7;
   w.cyl(bark,x,y-3.6*s,z,.216*s,.177*s,5.81*s,6);
   for(const a of [-1,1])w.bar(bronze,[x+a*.49*s,y-.79*s,z],[x+a*.61*s,y+.81*s,z],.066*s);
   w.cyl(bronze,x,y-.94*s,z,.43*s,.72*s,.57*s,7);
   w.bead(k?0xffdc77:0x9dfcca,x,y,z,.69*s,1.24*s,.69*s,0,'lamp',1);
   w.cyl(pine,x,y+1.13*s,z,1.07*s,.24*s,.93*s,7);
   w.bead(brass,x,y+1.73*s,z,.216*s,.414*s,.216*s,0,'metal');
   spots.push([x,y,z,11.61*s,k?0xffb268:0x8ae3ad,2.16]);
   if(i%3===0)puffs.push([x,y,z,0xcdffa4]);
 }
 w.finish().traverse(o=>{o.castShadow=false});
 lights(root,spots,time,.36,1370);
 mist(pergola,puffs,time,{height:7,spread:1.26,size:1.46,speed:.15,lit:1,opacity:.45,nightGain:.52});
 // This group is created before its LOD pivot has been attached.
 const center=site.group.position.clone();center.y+=142;
 anim.push(()=>{pergola.visible=camera.position.distanceToSquared(center)<935**2});
}

// Replacement silhouette for the planted mangroves, within the same
// triangle budget: root knees, two bent branches and five overlapping tufts.
export function mangrove(part){
 const out=[],v=point(),rot=new T.Quaternion(),up=point(0,1,0);
 function limb(a,b,r,s){
   v.subVectors(point(...b),point(...a));rot.setFromUnitVectors(up,v.clone().normalize());
   const g=new T.CylinderGeometry(s,r,v.length(),3,1,true);g.applyQuaternion(rot);
   g.translate((a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5);out.push(part(g,0x4a3628));
 }
 limb([0,2,0],[.61,6.8,.11],.83,.42);limb([.25,4.6,0],[-3.4,7,.46],.5,.18);limb([.33,4.19,.15],[2.56,6.26,1.72],.461,.14);
 for(let i=0;i<5;i++){
   const a=i*tau/5,m=polar(a,1.53,2.4);
   limb([0,3.85,.1],m,.48,.21);limb(m,polar(a+.27,2.33,-.61),.268,.142);
 }
 for(const [j,[x,y,z,r,h,c]] of [
    [0,7.76,.5,3.95,2.22,0x335844],[-2.66,7.39,.28,2.78,1.74,0x425f38],
    [2.74,7.01,1.71,2.71,1.66,0x345238],[1.61,8.14,-2.01,2.74,2.1,0x3e6a47],
    [-.33,9.36,-.31,2.61,1.47,0x537444]
 ].entries()){
    const g=part(new T.IcosahedronGeometry(1,0),c,{x,y,z,sx:r,sy:h,sz:r,ry:j*1.42,rz:.11*cos(j)});
    const {position:a,color:col}=g.attributes;
    for(let k=0;k<a.count;k++){
      const light=.917+.26*(a.getY(k)-y)/h+.11*sin(a.getX(k)*4+a.getZ(k)*7);
      col.setXYZ(k,col.getX(k)*light,col.getY(k)*light,col.getZ(k)*light);
    }
    out.push(g);
 }
 return out;
}

// One instanced, scallop-rimmed mushroom mesh for all banks. The cap
// shades the stem by day; radial gills and luminous margins wake at dusk.
function toadstools(parent,sites,time){
 if(!sites.length)return;
 const outline=[[.11,-.16],[.133,.079],[.083,.54],[.14,.79],[.41,.667],[.542,.681],[.504,.79],[.377,.95],[.178,1.065],[.009,1.088]];
 const g=new T.LatheGeometry(outline.map(([r,y])=>new T.Vector2(r,y)),12);
 const a=g.attributes.position;
 for(let i=0;i<a.count;i++){
   const x=a.getX(i),z=a.getZ(i),y=a.getY(i),c=Math.atan2(x,z);
   a.setXYZ(i,x+.13*y*y,y+.05*Math.cos(c*4+.86)*Math.hypot(x,z),z+.043*Math.sin(y*5));
 }
 g.computeVertexNormals();
 const m=new T.ShaderMaterial({uniforms:{uTime:time,night},side:T.DoubleSide,
  vertexShader:`varying vec2 v;varying vec3 tone;varying float phase;
   void main(){v=uv;tone=instanceColor;phase=instanceMatrix[3].x*.74;
    gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform float uTime,night;varying vec2 v;varying vec3 tone;varying float phase;
   void main(){
      float cap=smoothstep(.49,.558,v.y);
      float bright=.515+.19*sin(phase+uTime*1.17);
      float stripe=.5+.5*cos(150.796*v.x);
      float margin=1.-smoothstep(.012,.086,abs(v.y-.56));
      float spots=(1.-smoothstep(.016,.096,length(fract(v*vec2(16.,9.))-.5)))*smoothstep(.56,.73,v.y);
      vec3 stem=mix(vec3(.085,.104,.071),vec3(.59,.64,.41),smoothstep(-.1,.29,v.y));
      vec3 bell=vec3(.054,.053,.15)+tone*(.38+.54*v.y+.11*stripe);
      float fire=night*(.139+.57*bright);
      vec3 paint=mix(stem,bell,cap)*(.56+.2*(1.-night));
      paint+=tone*((.16+.81*fire)*(1.-cap)*stripe*smoothstep(.18,.37,v.y)+fire*(.27+cap*.43));
      paint+=vec3(.52,.76,.6)*(.34+fire)*(spots+margin);
      gl_FragColor=vec4(paint,1.);
      #include <colorspace_fragment>
   }`});
 const meshes=new T.InstancedMesh(g,m,sites.length),o=new T.Object3D();
 const shine=[],foot=[],dust=[];
 sites.forEach(([x,y,z,h,col,a],i)=>{
   o.position.set(x,y,z);o.scale.setScalar(h);o.rotation.set(.17*cos(a),a,.19*cos(i),'YXZ');o.updateMatrix();
   meshes.setMatrixAt(i,o.matrix);meshes.setColorAt(i,new T.Color(col));
   if(h>2.25 && (i%3||h>5)){
      shine.push([x,y+.75*h,z,h*2.16,col,.385]);
      foot.push([x,y+.47,z,h*3.47,h*3.47,col,.046]);
      dust.push([x,y+.69*h,z,col,1.2]);
   }
 });
 meshes.name='Lamp caps';meshes.raycast=()=>{};parent.add(meshes);
 lights(parent,shine,time,.037,1630,.14);pools(parent,foot,.044);
 mist(parent,dust,time,{height:6.3,spread:2.31,drift:1.08,size:1.39,speed:.19,lit:1,opacity:.09,nightGain:.9,wide:1040});
}

export function fungusBanks({camera,scene,time,anim,banks,heightAt}){
 const r=rng(9138),col=[0x55ffd5,0xa6f67c,0x7bd8ff,0xffad62],sites=[];
 // The groves already respect water, paths, structures and the tree-free
 // islands. Use their actual planted coordinates with a fresh random seed.
 for(let i=0;i<banks.length;i++){
   const p=banks[i];
   if(i%10!==2||p.s>2.8||p.y<.63)continue;
   const c=col[Math.floor(r()**1.5*4)];
   const a=r()*tau,x=p.x+cos(a)*p.s*2.71,z=p.z+sin(a)*p.s*2.71;
   for(let j=0;j<5;j++){
     const X=x+(r()-.5)*9.1,Z=z+(r()-.5)*9.1,y=heightAt(X,Z);
     if(y<.91||Math.abs(y-p.y-.6)>3.87)continue;
     sites.push([X,y-.049,Z,(j?1.42:3.08)*(.64+r()*.83),c,tau*r()]);
   }
 }
 const clusters=new Map();
 for(const p of sites){
   const key=Math.floor(p[0]/625)+16*Math.floor(p[2]/625);
   if(!clusters.has(key))clusters.set(key,[]);clusters.get(key).push(p);
 }
 for(const [id,pts] of clusters){
   const patch=layer(scene,'Witch lights '+id,[0,0,0]);toadstools(patch,pts,time);
   const center=point(...pts[0].slice(0,3));
   anim.push(()=>{patch.visible=center.distanceToSquared(camera.position)<1800**2});
 }
}

// Bracket fungi and rope planters climb the dead stump. Keep the existing
// ramp gaps, landing, broken edge and door; all living growth is secondary.
export function enrichFen({things,time,camera,anim,heightAt}){
 const school=things.find(t=>t.name==='Widdershins Hall');
 school.view=777;school.vantage={offset:[-5,153,0],angle:.49,tilt:.22};
 const wilt=things.find(t=>t.name==='Wiltroot Hall'),g=wilt.group;
 g.traverse(o=>{
   if(!o.isMesh||!o.material?.isMeshStandardMaterial)return;
   if(o.name.includes('storm break')||o.name.includes('oak galleries')){
     const m=o.material;
     livingBark(m,false);
   }
 });
 const par=layer(g,'Wiltroot • the Cressets',[0,0,0]),r=rng(871);
 const w=workshop(par,'Hollow oak • shell fungi'),puff=[],spots=[],rootCaps=[];
 const front=Math.atan2(30,60);
 const shelf=(a,y,size,d,tint)=>{
   const p=(radius,h)=>polar(a,d+radius*size,y+h*size);
   w.bead(0xc6a770,...p(.32,-.133),1.19*size,.279*size,1.04*size,[.146,a,0,'YXZ'],'matte',1);
   w.bead(tint,...p(.39,.009),1.25*size,.331*size,1.01*size,[.146,a,0,'YXZ'],'matte',1);
   for(let i=-3;i<=3;i++){
     const angle=a+.325*i;
     const base=p(.167,-.42);
     w.bar(0xffb853,base,[base[0]+size*sin(angle),base[1]+.14*size,base[2]+size*cos(angle)],.036*size,.013*size,4,'lamp');
   }
   if(size>1.9)spots.push([...p(1.13,-.163),size*2.6,0xff9e44,.6]);
 };
 for(let j=0;j<17;j++){
   const a=front+.34+j*2.3999,y=[43,72,97,121,139][j%5]+r()*4.54;
   for(let i=0;i<5;i++){
     const h=y+2.01*i,d=34-h/15+1.32;
     shelf(a+i*.092,h,1.67+r()*3.24,d,i%3?0xa64122:0xc1772e);
   }
 }
 // Small copper hoods over the lanterns along each circular landing,
 // curtains of marsh moss, trailing leaves and white blossoms.
 for(const [a,y,width] of [[front+.39,26.78,3.94],[front-.66,80.69,3.9],[front+2.32,128.8,3.69]]){
   const rad=34-y/15+12.8;
   for(let i=0;i<28;i++){
     const t=a+width*(i/28-.5),p=(d,v,q=0)=>polar(t+q,rad+d,y+v);
     if(i%7===0){
       w.cyl(bronze,...p(0,8.33),1.86,.26,1.35,7);
       w.cyl(brass,...p(0,5.76),.74,.98,.72);
       w.bead(brass,...p(0,9.17),.36,.66,.36,0,'metal');
     }
     if((i%7===0||i%7===6)||i%3!==1)continue;
     const m=p(0,.96);
     w.box(cedar,...m,5.27,1.34,2.69,t);
     for(let v=-2;v<=2;v++){
       const c=v*.024,h=5+r()*11,b=p(1.37,1.34,c);
       w.bead(v%2?green:0x608643,...p(.76,2.01,c),1.74,1.27,1.23,t);
       w.bead(v%2?0xffe7c1:0xf09597,...p(1.49,2.59,c),.61,.68,.59,t);
       let last=b;
       for(let j=1;j<=6;j++){
         const next=p(1.26+.4*sin(v+j),1.46-h*j/6,c+.018*sin(j));
         w.bar(j%2?0x54733c:0x6f8f49,last,next,.296,.137,4);
         if(j%2)w.bead(0x87a753,...next,.519,1.48,.661,[0,t,.32*sin(v)]);
         last=next;
       }
     }
   }
 }
 // Gnarled remains of the wind-broken lateral limbs at the rim.
 for(let i=0;i<6;i++){
   const a=front+.86+i*tau/6;
   const at=(h,d,q=0)=>polar(a+q,d,h);
   const nodes=[at(128,18),at(142,26),at(144+r()*7,35,.08),at(148+r()*13,38,.11),at(160+r()*9,45,.13)];
   for(let j=1;j<5;j++){
     const bot=5.41-1.12*j;
     w.bar(j%2?bark:0x60452d,nodes[j-1],nodes[j],bot,bot-.97,7);
     w.bead(bark,...nodes[j],bot-.98,bot-.66,bot-.98);
     if(j>1){
       const p=at(154+j*1.31,38+j*1.88,-.054);
       w.bar(bark,nodes[j-1],p,bot*.45,.35,5);w.bar(bark,p,at(p[1]+7,45+j*2,-.07),.47,.05,4);
     }
   }
   const c=nodes[2],e=[c[0]+sin(a)*4,c[1]-10.3,c[2]+cos(a)*4];
   w.bar(bronze,c,e,.18);
   w.cyl(pine,e[0],e[1]+1.1,e[2],1.94,.34,2.09,7);
   w.bead(0xbef593,e[0],e[1]-.29,e[2],1.44,2.37,1.51,0,'lamp',1);
   spots.push([...e,12,0xb5fa8a,1.11]);
 }
 w.cyl(0x5d442f,0,139.48,0,18.61,18.69,1.51,30);
 for(let i=0;i<34;i++){
   const p=polar(tau*r(),Math.sqrt(r())*16.1,140.22);
   rootCaps.push([...p,1.98+r()*5.3,i%3?0xa4f998:0x63ffe3,tau*r()]);
   puff.push([...p,0xadf8ad]);
 }
 for(let i=0;i<7;i++){
   const a=pi/2-(i*tau/7+.2)+(i===1?.48:0),d=18+i%3*5,h=18+i%3*4;
   const ends=[polar(a+.039,32+.34*d,h-1),polar(a+.057,32+.99*d,h)];
   for(let j=0;j<9;j++){
     const f=r(),pos=ends[0].map((v,k)=>v+f*(ends[1][k]-v));
     pos[1]+=5.27;pos[0]+=r()*2.4-1.2;
     rootCaps.push([...pos,(1.67+r()*3.97),i%3?0x99fca3:0x59fff1,tau*r()]);
   }
 }
 w.finish();lights(par,spots,time,.11,1060);
 toadstools(par,rootCaps,time);
 mist(par,puff,time,{height:35,spread:4.5,drift:3.9,size:1.9,speed:.13,lit:1,opacity:.31,nightGain:.66});
 nearby(par,camera,anim,130,1010);
 wilt.nearView=43;school.nearView=51;
}
