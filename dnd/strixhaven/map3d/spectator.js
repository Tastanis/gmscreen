import {spellwork} from './spectator-spells.js';
import {patrol} from './spectator-route.js';
import * as T from 'three';
import {tau,point,night,layer,workshop} from './campus-craft.js';

const gold=0xc09346,shine=0xffd178,deep=0x102a3e,teal=0x246461,gem=0x8bf2d9;
const sat=x=>Math.min(1,Math.max(0,x));
const smooth=x=>(x=sat(x),x*x*(3-2*x));
const sin=Math.sin,cos=Math.cos,pi=Math.PI;
function mesh(parent,g,m,name){
 const o=new T.Mesh(g,m);o.name=name;o.castShadow=false;o.receiveShadow=false;o.raycast=()=>{};parent.add(o);return o;
}

function skin(){
 const m=new T.MeshStandardMaterial({color:0xffffff,roughness:.53,metalness:.08});
 m.onBeforeCompile=s=>{
   s.vertexShader='varying vec3 derm;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n derm=position;');
   s.fragmentShader='varying vec3 derm;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    vec3 q=normalize(derm);
    float a=atan(q.x,q.z);
    float v=asin(clamp(q.y,-1.,1.))*8.2;
    float u=a*6.366+.22*sin(v*.57+a*3.)+.5*floor(v);
    vec2 sc=fract(vec2(u,v))-.5;
    float shell=length(sc*vec2(1.,1.32));
    float tint=.5+.33*sin((a+q.y)*3.)+.14*cos(v+sin(u*.82));
    float detail=1.-smoothstep(.085,.91,fwidth(v)+fwidth(u));
    float line=1.-smoothstep(.02,.11,abs(shell-.44));
    vec3 pigment=mix(vec3(.014,.03,.103),vec3(.018,.271,.236),tint);
    float edge=pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),2.4);
    diffuseColor.rgb= pigment*(.86+.24*q.y+.16*tint+.5*detail*(.51-shell)) + detail*line*vec3(.053,.089,.079) + edge*vec3(.054,.156,.145);`);
 };
 m.customProgramCacheKey=()=>'prime-verdigris';
 return m;
}

// A real spherical cornea under two closing shells. The fine radial fibres,
// amber collarette and reflections stay with the iris as the gaze turns.
function organ(parent,x,y,z,r,ordinal,hide){
 const eye=layer(parent,'Lens '+ordinal,[x,y,z]);eye.scale.setScalar(r);
 const yaw={value:new T.Vector2()},goldEye={value:ordinal?1:0};
 const radiance={value:new T.Color(0)};
 const m=new T.ShaderMaterial({uniforms:{gaze:yaw,goldEye,night,radiance},
   vertexShader:`varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec3 p;uniform vec2 gaze;uniform vec3 radiance;uniform float night,goldEye;
   void main(){
      vec3 n=normalize(p);
      vec2 at=n.xy-gaze;
      float r=length(at),a=atan(at.y,at.x);
      float f=.4*sin(a*43.+2.*sin(22.*r+a*6.))+.41*cos(a*87.-r*5.)+.23*sin(a*143.+4.*r);
      float ring=smoothstep(.265,.396,r)*(1.-smoothstep(.49,.639,r));
      vec3 warm=vec3(1.14,.63,.076);
      vec3 hue=mix(vec3(.042,.84,.74),vec3(1.,.53,.1),goldEye);
      vec3 iris=mix(warm,hue,smoothstep(.28,.51,r))*(.19+ring*(.92+.38*f));
      iris+=.56*warm*(1.-smoothstep(.00,.018,abs(r-.315+.014*sin(a*17.))));
      float pupil=abs(at.x)*1.65+abs(at.y)*.73;
      float ringGlyph=abs(r-.715);
      float angle=mod(a+.19635,.3927)-.19635;
      float sigil=min(abs(r-.59),min(ringGlyph,abs(r-.774+abs(angle)*.65)));
      iris=mix(iris,vec3(.99,.72,.28),.8*(1.-goldEye)*(1.-smoothstep(.003,.014,sigil)));
      iris=mix(vec3(.002,.014,.037),iris,smoothstep(.248,.272,pupil));
      vec3 shell=mix(vec3(.009,.097,.111),vec3(.18,.053,.004),goldEye);
      vec3 c=mix(iris,shell,smoothstep(.782,.856,r))*mix(.54,1.,smoothstep(-.41,.8,n.z));
      c*=.74+.34*max(0.,n.y)+.24*night;
      c+=vec3(.61,.97,1.)*pow(max(0.,dot(n,normalize(vec3(-.44,.73,.37)))),13.)*.38;
      c+=vec3(1.2,1.9,1.8)*(1.-smoothstep(.085,.109,length(at-vec2(-.197,.23))));
      c+=vec3(1.)*.91*(1.-smoothstep(.022,.041,length(at-vec2(-.04,.31))));
      c+=vec3(.24,.77,.74)*.68*(1.-smoothstep(.009,.018,abs(r-.543)))*max(0.,-sin(a));
      float charge=min(1.,max(max(radiance.r,radiance.g),radiance.b));
      c*=1.-charge*.72*(1.-smoothstep(.69,.92,r));
      c+=radiance*(.82+.3*f+1.2*ring)*(1.-smoothstep(.6,.87,r))*smoothstep(.19,.26,pupil);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
   }`});
 const count=ordinal?20:44;
 mesh(eye,new T.SphereGeometry(1,count,count*.5),m,'Iris');
 const upper=new T.SphereGeometry(1.022,count,10,0,pi,0,pi/2);
 const lids=[mesh(eye,upper,hide,'Upper lid'),mesh(eye,upper,hide,'Lower lid')];
 function aim(t,qx,qy,cast){
   const power=cast?cast.power:0;
   if(cast)radiance.value.copy(cast.tint).multiplyScalar(power*1.4);
   else radiance.value.setRGB(0,0,0);
   yaw.value.set(qx,qy).multiplyScalar(1-power);
   const b=(t+.39*ordinal)%(ordinal?5.82+.19*ordinal:6.94);
   const blink=smooth((b-2.85)/.128)*(1-smooth((b-3.008)/.199));
   const spread=1-blink*(1-power);
   lids[0].rotation.set((-.881-.043*sin(1.9*t)-qy*.72)*spread,0,0,'ZXY');
   lids[1].rotation.set((-1.073+qy*.72)*spread,0,pi,'ZXY');
 }
 return {eye,aim};
}

// Continuous tapered rings transported along the curve keep the neck attached
// at both ends through head turns. No geometry or material allocation per frame.
function tendril(base,pts,r0,r1,wave,paint){
 const n=32,k=12,g=new T.BufferGeometry(),indices=[],colors=[];
 const pos=new T.BufferAttribute(new Float32Array(3*(n+1)*k),3).setUsage(T.DynamicDrawUsage);
 const normals=new T.BufferAttribute(new Float32Array(pos.array.length),3).setUsage(T.DynamicDrawUsage);
 for(let j=0;j<=n;j++)for(let l=0;l<k;l++){
   const q=j*k+l,p=j*k+(l+1)%k;
   if(j)indices.push(q-k,p-k,p,q-k,p,q);
   const color=new T.Color(l===2||l===3?0x446578:j%3?0x13263a:0x384960);
   colors.push(color.r,color.g,color.b);
 }
 g.setAttribute('position',pos);g.setAttribute('normal',normals);g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);
 const body=mesh(base,g,paint,'Articulated tendril');body.frustumCulled=false;
 g.boundingSphere=new T.Sphere(point(),26);
 g.boundingBox=new T.Box3(point(-18,-18,-12),point(18,19,9));
 const [a,b,c,d]=pts.map(p=>point(...p)),a1=b.clone(),a2=c.clone(),tip=d.clone(),right=point(),normal=point(),tan=point(),bin=point(),p=point();
 const at=(h,i)=>h.copy(a).multiplyScalar((1-i)**3).addScaledVector(a1,3*i*(1-i)**2)
     .addScaledVector(a2,3*i*i*(1-i)).addScaledVector(tip,i*i*i);
 return (t,reach=0)=>{
   const s=t*1.18+wave;
   const m=sin(s),v=sin(.83*s+1.27),z=cos(1.19*s);
   a1.copy(b);a1.z+=.82*v;
   a2.copy(c);a2.y+=m*.79;a2.x+=cos(s)*.61;
   tip.copy(d);tip.x+=0.77*m;tip.y+=.88*v;tip.z+=1.73*z+reach;
   tip.x+=Math.sign(d.x)*reach*.47;a2.z+=reach*.6;
   right.set(0,0,1);
   for(let j=0;j<=n;j++){
     const f=j/n;at(p,f);at(tan,f+.006).sub(p).normalize();
     bin.crossVectors(tan,right).normalize();right.crossVectors(bin,tan).normalize();
     const r=(r0+(r1-r0)*f)*(.965+.066*cos(29*f+s));
     for(let l=0;l<k;l++){
       normal.copy(right).multiplyScalar(cos(tau*l/k)).addScaledVector(bin,sin(tau*l/k));
       const index=j*k+l;
       pos.setXYZ(index,p.x+normal.x*r,p.y+normal.y*r,p.z+normal.z*r);
       normals.setXYZ(index,normal.x,normal.y,normal.z);
     }
   }
   pos.needsUpdate=true;normals.needsUpdate=true;
   return tip;
 };
}

export function sculpt(parent,time){
 const body=layer(parent,'Spectator Prime',[0,0,0]);
 const head=layer(body,'Mantle',[0,0,0]),hide=skin();
 const orb=mesh(head,new T.SphereGeometry(1,44,26),hide,'Iridescent mantle');orb.scale.set(8.49,8.19,7.25);
 const central=organ(head,.46,.25,5.55,4.72,0,hide);
 const atlas=new T.TextureLoader().load(new URL('./models/spectator-prime.png',import.meta.url).href);
 atlas.colorSpace=T.SRGBColorSpace;
 const shell=new T.MeshStandardMaterial({map:atlas,emissiveMap:atlas,emissive:0xffffff,emissiveIntensity:.235,roughness:.51,metalness:.12,side:T.DoubleSide,alphaTest:.42});
 // A convex shell with a recessed opening around the moving cornea.
 // Measurements are landmarks on the 1122 x 1402 portrait, clockwise.
 const border=[[640,111],[745,266],[784,305],[855,343],[961,336],[1098,241],[1010,424],[1054,411],[947,511],[1064,510],[944,615],[1019,613],[938,679],[851,729],[820,797],[766,773],[715,854],[636,946],[574,912],[534,962],[461,909],[377,879],[314,796],[286,734],[244,775],[211,683],[66,579],[144,580],[41,482],[152,463],[51,383],[124,389],[14,239],[149,335],[268,337],[359,262],[374,168],[449,122],[533,112]];
 const surface=(parent,name,rows,cols,build,mat=shell)=>{
   const p=[],uv=[],idx=[];
   for(let j=0;j<=rows;j++)for(let k=0;k<=cols;k++){
     const [x,y,z,u,v]=build(j/rows,k/cols);
     p.push(x,y,z);uv.push(u/1122,1-v/1402);
     const h=p.length/3-1;
     if(k&&j)idx.push(h-cols-2,h-cols-1,h,h-cols-2,h,h-1);
   }
   const geo=new T.BufferGeometry();
   geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
   geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
   return mesh(parent,geo,mat,name);
 };
 // Subdivide the concave crest before curving it so the recurved tips
 // never fold across the flatter plates behind them.
 const outline=border.map(([x,y])=>new T.Vector2(x,y));
 const hole=Array.from({length:64},(_,i)=>new T.Vector2(594+145*cos(i*tau/64),548+145*sin(i*tau/64)));
 let tris=T.ShapeUtils.triangulateShape(outline,[hole]);
 const points=outline.concat(hole);
 for(let j=0;j<3;j++){
   const cache=new Map(),next=[];
   const half=(a,b)=>{
     const key=Math.min(a,b)*65536+Math.max(a,b);
     if(!cache.has(key))cache.set(key,points.push(points[a].clone().lerp(points[b],.5))-1);
     return cache.get(key);
   };
   for(const [a,b,c] of tris){
     const l=half(a,b),m=half(b,c),r=half(c,a);
     next.push([a,l,r],[l,b,m],[r,m,c],[r,l,m]);
   }
   tris=next;
 }
 const crest=new T.BufferGeometry(),pp=[],uv=[];
 for(const {x:u,y:v} of points){
   const x=(u-594)/36,y=(548-v)/36,r=Math.hypot(x,y),a=Math.atan2(y,x);
   const f=sat((r-4)/7);
   const z=7.54-6.54*smooth(f)+sin(f*pi)*(.68+.42*sin(14*a+f*4))-.28*Math.max(0,r-11);
   pp.push(.46+x,.25+y,z);uv.push(u/1122,1-v/1402);
 }
 crest.setAttribute('position',new T.Float32BufferAttribute(pp,3));
 crest.setAttribute('uv',new T.Float32BufferAttribute(uv,2));crest.setIndex(tris.flat().reverse());crest.computeVertexNormals();
 mesh(head,crest,shell,'Fluted nautilus crown');
 const w=workshop(head,'Lens of the observer');
 w.band(gold,.46,.25,7.42,4.13,.108,[0,0,0],'metal',56);
 for(const d of [-1,1]){
   // Curved tusks arch forward from the lower jaw.
   for(const [x,y,r,h] of [[3.25,-5,.68,2.7],[1.7,-5.6,.44,-1.75]]){
     const path=new T.QuadraticBezierCurve3(point(.46+d*x,y,6.05),point(.46+d*(x+1.2),y-.27,8.21),point(.46+d*(x+.82),y+h,8.88));
     let prev=path.getPoint(0);
     for(let i=1;i<=11;i++){
       const next=path.getPoint(i/11);
       w.bar(0xffe1b0,prev.toArray(),next.toArray(),r*(12-i)/11,r*(11-i)/11,10,'matte');
       prev=next;
     }
   }
 }
 // Overlapping shell scutes continue the silhouette around the back.
 for(let j=0;j<4;j++)for(let k=0;k<18;k++){
   const a=(k+.5*(j%2))*tau/18,r=8.29-j*.76;
   const x=r*cos(a),y=r*sin(a),z=-.2-j*1.7;
   w.bead(j%2?0x155558:0x176869,x,y,z,1.74,1.16,2.07,[0,0,a-pi/2],'metal',2);
   w.bead(gold,x,y,z+.49,1.76,1.17,.21,[0,0,a-pi/2],'metal',1);
 }
 // A planisphere inlaid across the back of the hood, readable overhead.
 for(const [r,z] of [[4.68,-5.97],[3.99,-6.42],[2.11,-7.12]]){
   w.band(gold,0,0,z,r,.122,[0,0,0],'metal',40);
 }
 for(let j=0;j<16;j++){
   const a=j*pi/8,b=a+.16;
   const p=(t,r,z)=>[r*cos(t),r*sin(t),z];
   w.bar(j%2?teal:gold,p(a,2.04,-7.12),p(b,j%2?3.1:3.97,j%2?-6.9:-6.59),.136,.044,5,'metal');
   if(j%2===0)w.bead(gem,...p(b,3.88,-6.56),.205,.213,.171,0,'lamp',1);
 }
 w.bead(0x5ddcc7,0,0,-7.2,1.27,1.27,.57,0,'lamp',2);
 w.finish().traverse(o=>{o.castShadow=o.receiveShadow=false});
 const stalks=[],feelers=[],paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.49,side:T.DoubleSide});
 for(const d of [-1,1]){
   for(const [j,curve] of [
     [[5*d,5,-1],[10*d,9,-2],[4*d,14,2],[12*d,11,3]],
     [[6*d,-3,-1],[14*d,-4,-2],[16*d,-8,1],[11*d,-10,3]]
   ].entries()){
     const i=stalks.length+1,move=tendril(head,curve,1.23,.674,i*1.38,paint);
     const socket=layer(head,'Peripheral lens',[0,0,0]);
     const o=organ(socket,0,0,.97,1.8,i,hide);
     const b=workshop(socket,'Brass collar');
     b.bead(teal,0,0,-.1,2.16,2.17,1.99,0,'stone',2);
     b.band(gold,0,0,1.07,1.88,.236,[0,0,0],'metal',22);
     for(const side of [-1,1]){
       b.bar(teal,[0,side*1.7,.77],[side*3.18*d,side*.35,1.32],.812,.05,8,'metal');
       b.bar(shine,[0,side*2.37,.77],[side*3.18*d,side*.35,1.32],.079,.023,5,'metal');
     }
     for(let k=0;k<5;k++){
       const a=k*tau/5;
       b.bead(k%2?0x12666a:0x145357,cos(a)*1.41,sin(a)*1.41,-.25,1.22,.78,1.88,[0,0,a+pi/2],'metal',1);
       b.bar(gold,[cos(a)*2.18,sin(a)*2.18,.2],[cos(a)*.68,sin(a)*.68,-2.02],.07,.017,5,'metal');
     }
     b.finish().traverse(o=>{o.castShadow=false});
     stalks.push({i,d,move,socket,o});
   }
 }
 // Three flowing, cambered fins with gold leading edges.
 for(let j=-1;j<=1;j++){
   const fin=surface(head,'Streamers',26,8,(f,k)=>{
     const u=543+46*k+17*sin(f*5),v=192+108*f;
     return [0,0,0,u,v];
   });
   fin.frustumCulled=false;
   const g=fin.geometry,attr=g.attributes.position;
   feelers.push(t=>{
     for(let i=0;i<=26;i++){
       const f=i/26,s=t*1.93-f*5+j*.62,b=sin(s);
       const width=(1.4+.71*sin(f*pi))*(1-f**3);
       for(let l=0;l<=8;l++){
         const k=l/4-1;
         attr.setXYZ(i*9+l,j*(2.45+f*1.2)+f*2*b+width*k,-5-f*(14-2*Math.abs(j))+.5*f*cos(s)+k*f,-1-f*6+f*1.4*cos(s)-k*k*width*.36);
       }
     }
     attr.needsUpdate=true;g.computeVertexNormals();
   });
 }
 const magic=spellwork(body);
 const animate=(t,heading=0,dist=0)=>{
   magic.prepare(t,heading,dist);
   const qx=.153*Math.tanh(3.31*sin(t*.831)),qy=.117*sin(t*.74)-.083;
   const glance=magic.eye<3?-1:1,high=magic.eye%2?1:-1;
   const attention=magic.power;
   central.aim(t,qx+(glance*.177-qx)*attention,qy+(high*.097-qy)*attention);
   head.rotation.set(.124+.072*sin(t*.812)-high*.1*attention,
     .24*sin(t*.832)*(1-attention)+glance*.15*attention,.062*sin(1.31*t),'YXZ');
   for(const {i,d,move,socket,o} of stalks){
     const a=.91*t+i*2.13;
     const active=i===magic.eye;
     socket.position.copy(move(t,active?magic.reach:0));
     socket.rotation.set(.09+.22*cos(.71*a),.13*d+.25*sin(a),-.21*d,'YXZ');
     if(active)magic.focus(head,socket);
     o.aim(t,.14*cos(a*1.37),.123*sin(a*.73),active?magic:null);
   }
   for(const tip of feelers)tip(t);
 };
 animate(0);
 return {body,animate};
}

export function spectralOrbit({scene,camera,anim,time,torus,movers,things,heightAt}){
 const survey=patrol(torus,things,heightAt);
 const prime=sculpt(scene,time);
 const relative=point(),previous=point(),future=point(),flight=prime.body;
 const origin=point(torus.x,0,torus.z),offset=point(),aim=point();
 function place(t,force=false){
   survey(t,relative);
   flight.position.copy(origin).add(relative);
   const dist=camera.position.distanceTo(flight.position);
   flight.visible=force||dist<1670;
   if(!flight.visible)return;
   survey(t+1.1,future);survey(t-1.1,previous);
   const dx=future.x-previous.x,dz=future.z-previous.z;
   const heading=Math.atan2(dx,dz);
   const turn=Math.sin(Math.atan2(future.x-relative.x,future.z-relative.z)-Math.atan2(relative.x-previous.x,relative.z-previous.z));
   flight.rotation.set(-Math.atan2(future.y-previous.y,Math.hypot(dx,dz))*.62,heading+.18*sin(.52*t),-.45*turn,'YXZ');
   prime.animate(t,heading,dist);
 }
 place(0,true);
 // One simple interaction volume; stalks move within it and don't create
 // dozens of animated picking boxes. This resident owns no map-note hex.
 const zone=new T.Sphere(flight.position,14.2);
 anim.push(t=>{if(!following)place(t)});
 let following=false;
 const anchor=()=>{
   // Portrait framing needs a longer offset. Ease back toward the tangent
   // so the camera stays outside the glass canopy on the south turn.
   const shoulder=.26-.22*smooth((.95-camera.aspect)/.47);
   const a=Math.atan2(future.x-previous.x,future.z-previous.z)+shoulder;
   offset.set(Math.sin(a)*82,21,Math.cos(a)*82).multiplyScalar(Math.max(1,1.35/camera.aspect));
   aim.copy(flight.position);aim.y+=1.63;
   return {aim,offset};
 };
 const observer={object:flight,title:'Spectator Prime',min:36,anchor,place,get following(){return following},start(){following=true},stop(){following=false}};
 movers.push({o:flight,zone,target:()=>flight.visible?{watch:observer}:null});
 return observer;
}
