import * as T from 'three';
import {layer,workshop,night,lights,pools,nearby,point,tau} from './campus-craft.js';
import {mist} from './flow-craft.js';
import {rng} from './civic-plan.js';
const gold=0xefbc68,cinder=0xff9a45,old=0x8b4e30,iron=0x3b2529,amber=0xff6c26;
const {sin,cos}=Math;
const smooth=v=>(v=Math.min(1,Math.max(0,v)),v*v*(3-2*v));

// Copy only the exposed canyon triangles, while the original terrain buffers
// are still on the CPU. They have adaptive diagonals. Resampling this area as
// a square grid causes the same characteristic z-fighting as an extra river.
export function underlight({terrain,chasm,scale,scene,time,heightAt,anim,camera}){
 const root=layer(scene,'Pillardrop • light from the galleries',[0,0,0]);
 const p=[],col=[],idx=[],seen=new Map(),deck=[],soot=[],r=rng(876);
 const a=chasm.pts,route=[],bounds=new T.Box3();
 for(let i=0;i<a.length;i+=2){
   const x=a[i]*scale,z=a[i+1]*scale,y=heightAt(x,z);
   route.push({x,y,z});bounds.expandByPoint(point(x,y,z));
   if(i>1&&i<a.length-2){
     for(let j=0;j<19;j++)soot.push([x+(r()-.5)*27,y+38*r(),z+(r()-.5)*28,j%3?0xff9b51:0xffe392]);
     deck.push([x,y+12,z,82,i%3?0xff8849:0xffc978,1]);
   }
 }
 bounds.expandByVector(point(99,260,99));
 const center=bounds.getCenter(point());
 function radiance(x,y,z){
   let d=1e12,floor=0,u=0;
   for(let j=1;j<route.length;j++){
     const A=route[j-1],B=route[j],dx=B.x-A.x,dz=B.z-A.z;
     const t=Math.max(0,Math.min(1,((x-A.x)*dx+(z-A.z)*dz)/(dx*dx+dz*dz)));
     const dist=(x-A.x-dx*t)**2+(z-A.z-dz*t)**2;
     if(dist<d){d=dist;floor=A.y+(B.y-A.y)*t;u=(j-1+t)/(route.length-1)}
   }
   const rim=smooth((u-.045)*9)*smooth((.955-u)*9);
   const deep=1-smooth((Math.max(0,y-floor)-21)/136);
   const k=rim*deep*(1-smooth((Math.sqrt(d)-6)/75));
   return [k,(.68+.25*cos(x*.083+z*.057)+.083*cos(z*.46)),u];
 }
 for(const tile of terrain.children){
    const g=tile.geometry,points=g.attributes.position;
    if(!g.boundingBox.intersectsBox(bounds)||!points.array||!g.index.array)continue;
    const {start,count}=g.drawRange,I=g.index.array;
    for(let k=start;k<start+count;k+=3){
       const entries=[];
       for(let j=k;j<k+3;j++){
         const n=I[j];let v=seen.get(n);
         if(!v){
           const x=points.getX(n),y=points.getY(n),z=points.getZ(n);
           v={p:[x,y,z],color:radiance(x,y,z),at:-1};seen.set(n,v);
         }
         entries.push(v);
       }
       if(entries.every(v=>v.color[0]<.001))continue;
       for(const e of entries){
          if(e.at<0){e.at=p.length/3;p.push(...e.p);col.push(...e.color)}
          idx.push(e.at);
       }
    }
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));
 g.setAttribute('radiance',new T.Float32BufferAttribute(col,3));g.setIndex(idx);
 const m=new T.ShaderMaterial({uniforms:{time,night},transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetUnits:-1,polygonOffsetFactor:-1,blending:T.AdditiveBlending,
   vertexShader:`attribute vec3 radiance;varying vec3 v,site;
     void main(){v=radiance;site=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`uniform float time,night;varying vec3 v,site;
     void main(){
       float lamp=.88+.061*sin(4.1*time+16.*v.b)+.091*sin(27.*v.b-time);
       float seam=site.y+.84*sin(site.x*.27)+2.7*sin(site.z*.157);
       float strata=.69+.062*sin(seam*.42+site.z*.006)+.042*sin(seam*.86+site.x*.135);
       vec3 orange=mix(vec3(1.,.21,.068),vec3(1.,.49,.15),v.g);
       gl_FragColor=vec4(orange*v.r*v.g*strata*lamp*(.138+.43*night),1.);
     }`});
 const floor=new T.Mesh(g,m);floor.name='Illuminated strata';floor.raycast=()=>{};floor.renderOrder=2;root.add(floor);
 lights(root,deck,time,.095,1840,.061);
 mist(root,soot,time,{height:84,spread:4,drift:7,size:1.81,speed:.113,opacity:.22,nightGain:.68,lit:1});
 anim.push(()=>{root.visible=center.distanceToSquared(camera.position)<1910**2});
}

// Bronze baskets and pierced six-legged bowls. Each flame leans and forks
// independently with the wind. A single instanced draw supplies the flames.
function firelight(parent,list,time,day=.15){
 if(!list.length)return;
 const base=workshop(parent,'Votive lamps'),embers=[],light=[],tiles=[];
 const geo=new T.SphereGeometry(1,9,7),mat=new T.ShaderMaterial({uniforms:{time,night},transparent:true,depthWrite:false,side:T.DoubleSide,
   vertexShader:`uniform float time;varying vec2 v;varying float heat;
    void main(){
      vec3 p=position;float h=p.y*.5+.5;
      float t=4.25*time+instanceMatrix[3].x*.126+instanceMatrix[3].z*.32;
      float w=.98+.13*sin(2.4*t-h*4.);
      p.xz*=w*(1.-.79*h);
      p.x+=h*h*(.43+.39*sin(t+h*3.));p.z+=h*h*.38*sin(1.26*t-h*4.);
      p.y=h*(2.4+.41*cos(1.36*t)+.17*cos(2.8*t));
      v=vec2(h,uv.x);heat=.92+.14*sin(1.72*t);
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
    }`,
   fragmentShader:`varying vec2 v;varying float heat;uniform float night;
    void main(){float h=v.x;
     vec3 c=mix(vec3(1.82,1.06,.31),vec3(1.39,.18,.035),smoothstep(.09,.87,h));
     gl_FragColor=vec4(c*heat*(.91+.32*night),(1.-smoothstep(.65,1.,h))*.96);
     #include <colorspace_fragment>
    }`});
 mat.forceSinglePass=true;
 const mesh=new T.InstancedMesh(geo,mat,list.length),pose=new T.Object3D();mesh.raycast=()=>{};mesh.renderOrder=3;mesh.name='Votive flames';
 for(let i=0;i<list.length;i++){
   const [x,y,z,s=1,level=true]=list[i];
   base.cyl(0x644239,x,y+1.15*s,z,1.02*s,.68*s,3.32*s,7);
   base.cyl(iron,x,y+3.46*s,z,.64*s,.53*s,2.13*s,7);
   for(const h of [.87,2.67,4.34])base.cyl(h<2?gold:old,x,y+h*s,z,1.06*s,1.06*s,.4*s,7,0,'metal');
   base.cyl(iron,x,y+4.92*s,z,1*s,2.26*s,1.24*s,9);
   base.cyl(gold,x,y+5.55*s,z,2.3*s,2.35*s,.24*s,9,0,'metal');
   for(let j=0;j<6;j++){
     const a=tau*j/6,c=s*cos(a),b=s*sin(a);
     base.bar(old,[x+1.87*c,y+5.2*s,z+1.87*b],[x+2.12*c,y+6.85*s,z+2.12*b],.234*s,.021*s,5,'metal');
   }
   const f=y+5.48*s;
   pose.position.set(x,f,z);pose.scale.set(s*2.01,s*1.81,s*2.01);pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
   light.push([x,f+s,z,15*s,cinder,2.67]);
   if(level)tiles.push([x,y+.123,z,32*s,32*s,amber,.388]);
   for(let j=0;j<8;j++)embers.push([x+.76*cos(j),f+1+j*.17,z+.76*sin(j),j%2?0xffba68:0xff7726,s*.81]);
 }
 base.finish().traverse(o=>{o.castShadow=false});parent.add(mesh);lights(parent,light,time,day,1400,.136);pools(parent,tiles,day);
 mist(parent,embers,time,{height:9,spread:1.08,drift:2.9,size:.78,speed:.39,opacity:.68,nightGain:.32,lit:1,wide:690});
}

// A local pool of orange light across the actual masonry (including vertical
// walls). Avoid adding one shadow-casting scene light for each brazier.
function wash(site,stands,time){
 const torches=stands.map(([x,y,z,s])=>new T.Vector4(x,y+6.48*s,z,1/(s*27)));
 const seen=new Set();
 site.group.traverse(o=>{
   const m=o.material;
   if(!o.isMesh||!m.isMeshStandardMaterial||m.transparent||seen.has(m))return;
   seen.add(m);const hook=m.onBeforeCompile,key=m.customProgramCacheKey();
   m.onBeforeCompile=(sh,engine)=>{
     hook.call(m,sh,engine);
     Object.assign(sh.uniforms,{flames:{value:torches},afterDark:night,candle:time});
     sh.vertexShader='varying vec3 nearFlame;\n'+sh.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
       vec4 firePos=vec4(transformed,1.);
       #ifdef USE_INSTANCING
         firePos=instanceMatrix*firePos;
       #endif
       nearFlame=(modelMatrix*firePos).xyz;`);
     sh.fragmentShader=`varying vec3 nearFlame;uniform vec4 flames[${torches.length}];uniform float afterDark,candle;\n`+sh.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
       float illum=0.;
       for(int i=0;i<${torches.length};i++){
         vec3 delta=flames[i].xyz-nearFlame;float d=length(delta)*flames[i].w;
         float falloff=max(0.,1.-d);
         illum+=falloff*falloff*(.97+.072*sin(4.3*candle+float(i)));
       }
       totalEmissiveRadiance+=(diffuseColor.rgb+.1)*vec3(1.34,.45,.095)*illum*(.21+afterDark*1.27);`);
   };m.customProgramCacheKey=()=>key+'-candle-'+torches.length;m.needsUpdate=true;
 });
}

// The gold sun medallions are on the hanging banners. Eight smaller
// suspended spirit lamps throw cold light into the high bridge arches.
function galleryLights(row,deck,time) {
 const group=layer(row.group,'Effigy Row • spirit lanterns',[0,deck,0]);
 const {bar,bead,cyl,band,finish}=workshop(group,'Suspended votives');
 const glow=[],span=34.8;
 for(const e of [-1,1]){
   for(let i=-3;i<=3;i++){
     const x=i*span,z=e*25.81;
     bead(0xffc765,x,-14,z,1.78,1.78,.52,0,'lamp');
     glow.push([x,-14,e*26.4,18,0xff8932,1.02]);
   }
   for(let j=-2;j<2;j++){
     const x=(j+.5)*span*2,z=16.5*e;
     bar(iron,[x,-45,z],[x,-52,z],.26,.26,6,'metal');
     cyl(gold,x,-52,z,.81,.32,1.4,8,0,'metal');
     cyl(old,x,-53.47,z,3.16,.83,1.77,8,0,'metal');
     cyl(gold,x,-60.58,z,.54,3.06,1.72,8,0,'metal');
     for(const d of [-1,1])for(const k of [-1,1])
       bar(gold,[x+d*1.95,-54,z+k*1.95],[x+d*1.95,-59.9,z+k*1.95],.16,.16,5,'metal');
     band(gold,x,-57,z,2.78,.16,[Math.PI/2,0,0],'metal',12);
     bead(0x88e3ff,x,-57,z,1.82,3.15,1.82,0,'lamp',1);
     glow.push([x,-57,z,41,0x48acff,1.74],[x,-48,z,32,0x2479ff,.66]);
   }
 }
 finish();
 lights(group,glow,time,.15,4700,.08);
}

export function lightLorehold({scene,things,anim,time,camera,heightAt,bridgeY}){
 const find=name=>things.find(t=>t.name===name);
 const row=find('Effigy Row'),lanterns=[],floor=[];
 galleryLights(row,bridgeY,time);
 const lane=layer(row.group,'Effigy Row • procession',[0,bridgeY,0]);
 for(const d of [-1,1]){
    for(let i=-4;i<4;i++)floor.push([(i+.5)*34.8,.68,d*14.5,34,31,0xf69b42,.213]);
    for(const x of [-145,-178,-214,-252]){
      lanterns.push([x,4.38,17.86*d,1.04,false]);
      floor.push([x,.127,13*d,40,38,0xff9442,.278]);
    }
    lanterns.push([132.2,54.1,24*d,1.58,false]);
 }
 firelight(lane,lanterns,time,.066);pools(lane,floor,.04);
 nearby(lane,camera,anim,265,1380);
 row.view=457;row.nearView=33;row.vantage={offset:[-18,bridgeY+9,-11],angle:.31,tilt:.489};
 // Place altars on the actual plinths of the galleries and the Crucible.
 // Points are in each building's frame, transformed before baking the light.
 const fires=layer(scene,'Lorehold • watchfires',[0,0,0]);
 const circle=Array.from({length:5},(_,i)=>[57*sin((i+.25)*tau/5),23.24,57*cos((i+.25)*tau/5),1.26]);
 const all=[];
 for(const [name,at] of [
    ['Phalanx Crucible',circle],
    ['Monument Heart',[-22,0,22].flatMap(x=>[-1,1].map(d=>[x,1.02,d*9, .82]))],
    ['Stasis Vault',[-1,1].flatMap(d=>[[-26,6.03,d*22,.98],[26,6.03,d*22,.98]])],
    ['Cronoline Scriptorium',[-1,1].map(d=>[8,0,d*15,1.22])],
 ]){
   const t=find(name);if(!t)continue;
   const list=at.map(([x,y,z,s])=>{
      const v=t.group.localToWorld(point(x,y,z));return [...v.toArray(),s];
   });
   wash(t,list,time);all.push(...list);
 }
 firelight(fires,all,time,.29);
 const center=point(-1404,162,-956);
 anim.push(()=>{fires.visible=center.distanceToSquared(camera.position)<1640**2});
 const mine=find('Pillardrop 492');
 const shaft=layer(mine.group,'Pillardrop 492 • the cold spring',[0,0,0]);
 const eye=[],r=rng(492);
 const base=heightAt(mine.x,mine.z)-mine.group.position.y;
 for(let i=0;i<16;i++){
    const a=i*2.3999,t=(i+.5)/16;
    eye.push([17*cos(a),base+(-42-base)*t,17*sin(a),4+r()*8,0x87ffcf]);
 }
 mist(shaft,eye.map(([x,y,z])=>[x,y,z,0x7edaba]),time,{height:85,spread:4,drift:4,size:1.57,speed:.145,opacity:.38,nightGain:.75,lit:1});
 lights(shaft,eye,time,.05,1050,.069);nearby(shaft,camera,anim,97,1130);
 mine.view=264;mine.vantage={offset:[0,-19,0],angle:-.11,tilt:.95};
}
