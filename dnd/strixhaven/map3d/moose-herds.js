import * as T from 'three';

// The tiny moose of the Terraced Beastward. Two cuts of the same animal share
// one painted hide. The hide is matte, lit by the map's own sun and moon, and
// mip-mapped, and with distance it settles into a plain coat, so the herds
// read as animals close to and never twinkle from across the board.
const lengthOf=2005/1000,scale=3/lengthOf,tall=1.62*scale;
const f=x=>x.toFixed(3);

const stride=`
 attribute vec4 herd;attribute vec3 beast;
 uniform vec3 hill;uniform float uTime;
 varying float vHerdFar,vHerdTone;
 vec2 herdTurn(vec2 q,float a){float c=cos(a),s=sin(a);return vec2(q.x*c-q.y*s,q.x*s+q.y*c);}
 // Where this animal stands on its ring, and which way it is heading.
 void herdPlace(out vec3 at,out vec2 way){
   float th=herd.y+uTime*herd.z+.08*sin(uTime*.1+beast.z);
   vec2 rd=vec2(cos(th),sin(th));way=vec2(-rd.y,rd.x)*sign(herd.z);
   float r=herd.x+1.5*sin(uTime*.4+beast.y);
   at=vec3(hill.x+rd.x*r,herd.w+.12,hill.z+rd.y*r);
 }
 vec3 herdPose(vec3 p){
   float gait=uTime*7.4+beast.y*4.,side=step(0.,p.z),hip=${f(tall*.5)};
   float leg=1.-smoothstep(${f(tall*.27)},${f(tall*.5)},p.y);
   float front=smoothstep(-.12,.12,p.x)*leg,rear=(1.-smoothstep(-.12,.12,p.x))*leg;
   vec2 q=herdTurn(vec2(p.x-.8,p.y-hip),sin(gait+side*.55)*.5*front);p.xy=mix(p.xy,q+vec2(.8,hip),front);
   q=herdTurn(vec2(p.x+.8,p.y-hip),sin(gait+2.6+side*.55)*.54*rear);p.xy=mix(p.xy,q+vec2(-.8,hip),rear);
   // The heavy head nods against the stride.
   float neck=smoothstep(.55,1.5,p.x)*(1.-leg);p.y+=neck*.09*sin(gait+1.3);
   p.y+=.1*max(0.,sin(gait+.5));
   return p*beast.x;
 }`;

function carry(material,uniforms,key,shadow=false){
 material.onBeforeCompile=s=>{
   Object.assign(s.uniforms,uniforms);
   s.vertexShader=stride+'\n'+s.vertexShader
     .replace('#include <beginnormal_vertex>',`vec3 herdAt;vec2 herdWay;herdPlace(herdAt,herdWay);
       vec3 objectNormal=${shadow?'vec3(0.,1.,0.)':'vec3(herdWay.x*normal.x-herdWay.y*normal.z,normal.y,herdWay.y*normal.x+herdWay.x*normal.z)'};`)
     .replace('#include <begin_vertex>',`${shadow?'vec3 herdP=position*beast.x;vec3 herdAt;vec2 herdWay;herdPlace(herdAt,herdWay);':'vec3 herdP=herdPose(position);'}
       vec3 transformed=herdAt+vec3(herdWay.x*herdP.x-herdWay.y*herdP.z,herdP.y,herdWay.y*herdP.x+herdWay.x*herdP.z);
       vHerdFar=smoothstep(90.,360.,distance(cameraPosition,herdAt));vHerdTone=fract(beast.y*1.7);`);
   s.fragmentShader='varying float vHerdFar,vHerdTone;\n'+s.fragmentShader
     .replace('#include <map_fragment>',shadow?
       `float herdD=length(vHerdSpot);diffuseColor.a*=(1.-smoothstep(.25,1.,herdD))*(1.-vHerdFar);`:
       `#include <map_fragment>
        // Warm the near-black hide enough for its form to show on a bright hill.
        diffuseColor.rgb=diffuseColor.rgb*1.45+vec3(.062,.036,.017);
        // Pale antlers are the first thing to flicker: hold them to a warm horn.
        float herdLuma=dot(diffuseColor.rgb,vec3(.3,.59,.11));
        diffuseColor.rgb*=min(1.,.34/max(.001,herdLuma))*mix(.82,1.2,vHerdTone);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.15,.125,.06),vHerdFar*.8);`);
   if(shadow){
     s.vertexShader='varying vec2 vHerdSpot;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>').replace('vec3 herdP=position*beast.x;','vHerdSpot=uv*2.-1.;vec3 herdP=position*beast.x;');
     s.fragmentShader='varying vec2 vHerdSpot;\n'+s.fragmentShader;
   }
 };
 material.customProgramCacheKey=()=>'moose-'+key;
 return material;
}

export function mooseHerds({scene,loader,camera,anim,time,low=false},c,list){
 const total=list.reduce((n,h)=>n+h.n,0),herd=new Float32Array(total*4),beast=new Float32Array(total*3);
 let seed=78;
 const rand=()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296};
 let o=0;
 list.forEach((h,k)=>{for(let i=0;i<h.n;i++,o++){
   herd.set([h.R+(rand()-.5)*h.w,h.a0+(rand()-.5)*h.spread,h.speed,h.y],o*4);
   beast.set([h.size*1.25*(.75+.5*rand()),rand()*6.3,k*2.3],o*3);
 }});
 const placed=[new T.InstancedBufferAttribute(herd,4),new T.InstancedBufferAttribute(beast,3)];
 // These animals are placed in world space by the shader, so give the
 // renderer the true bounds of all the rings together.
 const lowY=Math.min(...list.map(l=>l.y)),highY=Math.max(...list.map(l=>l.y));
 const reach=Math.max(...list.map(l=>l.R+.5*l.w+1.5));
 const bounds=new T.Sphere(new T.Vector3(c[0],(highY+lowY)/2,c[1]),Math.hypot(reach,(highY-lowY)/2)+10);
 const uniforms={uTime:time,hill:{value:new T.Vector3(c[0],0,c[1])}};
 const dress=geometry=>{
   const g=new T.InstancedBufferGeometry();g.index=geometry.index;
   for(const k of ['position','normal','uv'])g.setAttribute(k,geometry.attributes[k]);
   g.setAttribute('herd',placed[0]);g.setAttribute('beast',placed[1]);
   g.instanceCount=total;g.boundingSphere=bounds;return g;
 };
 const add=(g,m,name)=>{const mesh=new T.Mesh(dress(g),m);mesh.name=name;mesh.raycast=()=>{};mesh.visible=false;scene.add(mesh);return mesh};
 const hide=carry(new T.MeshLambertMaterial(),uniforms,'hide');
 const disc=new T.PlaneGeometry(3.3,1.7);disc.rotateX(-Math.PI/2);
 const shade=add(disc,carry(new T.MeshBasicMaterial({color:0x05080a,transparent:true,opacity:.42,depthWrite:false}),uniforms,'shade',true),'Moose shadows');
 const cuts={};
 const load=(cut,url)=>loader.load(url,gltf=>{
   let source=null;gltf.scene.updateMatrixWorld(true);
   gltf.scene.traverse(m=>{if(m.isMesh&&!source)source=m});
   const g=source.geometry.clone().applyMatrix4(source.matrixWorld);
   g.rotateY(Math.PI/2);g.computeBoundingBox();const b=g.boundingBox;
   g.translate(-(b.min.x+b.max.x)/2,-b.min.y,-(b.min.z+b.max.z)/2).scale(scale,scale,scale);
   if(source.material.map){
     const map=source.material.map;map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;map.anisotropy=4;
     map.needsUpdate=true;hide.map=map;hide.needsUpdate=true;
   }
   cuts[cut]=add(g,hide,cut==='near'?'Terraced Beastward herds':'Terraced Beastward herds, distant');
 },undefined,()=>console.warn('moose not loaded'));
 load('near','models/beast-moose-herd.glb');load('far','models/beast-moose-herd-far.glb');
 anim.push(()=>{
   const d=camera.position.distanceTo(bounds.center)-bounds.radius,ready=!!hide.map&&d<900;
   const near=!low&&d<150;
   if(cuts.near)cuts.near.visible=ready&&(near||!cuts.far);
   if(cuts.far)cuts.far.visible=ready&&(!near||!cuts.near);
   shade.visible=ready&&d<330;
 });
}
