import {spellwork} from './spectator-spells.js?v=snarl-1';
import {patrol,duration,snarlName,tableTime} from './spectator-route.js?v=snarl-1';
import {greatLids,neckAt,stalkHead,stalkSkin,tendril} from './spectator-stalks.js';
import {beamInks,wildMagic} from './snarl-surge.js';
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
// `depth` flattens the globe so that it lies in its socket.
function organ(parent,x,y,z,r,ordinal,hide,depth){
 const eye=layer(parent,'Lens '+ordinal,[x,y,z]);eye.scale.set(r,r,r*depth);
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
      // The lids shade the globe where it slips beneath them.
      c*=1.-.58*smoothstep(.56,.86,length(n.xy*vec2(1.,1.16)))-.22*smoothstep(.1,.7,n.y);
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

export function sculpt(parent,time){
 const body=layer(parent,'Spectator Prime',[0,0,0]);
 const head=layer(body,'Mantle',[0,0,0]),hide=skin();
 const orb=mesh(head,new T.SphereGeometry(1,44,26),hide,'Iridescent mantle');orb.scale.set(8.49,8.19,7.25);
 const flesh=stalkSkin();
 const central=organ(head,.46,.25,4.86,4.72,0,hide,.6);
 mesh(head,greatLids(),flesh,'Lids of the great eye').position.set(.46,.25,0);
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
 const stalks=[],feelers=[];
 for(const d of [-1,1]){
   for(const [j,curve] of [
     [[5*d,5,-1],[10*d,8,-4],[6*d,17,-4],[12*d,11,3]],
     [[6*d,-3,-1],[14*d,-2,-4],[18*d,-8,-3],[11*d,-10,3]]
   ].entries()){
     const i=stalks.length+1,move=tendril(head,curve,1.3,.93,i*1.38,flesh,mesh);
     const socket=layer(head,'Peripheral lens',[0,0,0]);
     const o=organ(socket,0,0,1.27,1.75,i,hide,.85);
     // The long corner points out on the upper pair and in on the lower.
     mesh(socket,stalkHead(j?-d:d),flesh,'Plated eyestalk');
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
 const rear=point(),back=point(),goal=point(),gaze=point(),ahead=point(),turn=new T.Quaternion();
 const corneas=stalks.map(()=>point());
 // While he circles the Snarl, `vigil` holds what every eye is looking at.
 const animate=(t,heading=0,dist=0,vigil=null)=>{
   const fixed=vigil?vigil.focus:0;
   magic.prepare(t,heading,dist,sat(fixed*3));
   const qx=.153*Math.tanh(3.31*sin(t*.831)),qy=.117*sin(t*.74)-.083;
   const glance=magic.eye<3?-1:1,high=magic.eye%2?1:-1;
   const attention=magic.power,idle=1-.85*fixed;
   central.aim(t,(qx+(glance*.177-qx)*attention)*idle,(qy+(high*.097-qy)*attention)*idle);
   head.rotation.set(.124+.072*sin(t*.812)-high*.1*attention,
     .24*sin(t*.832)*(1-attention)+glance*.15*attention,.062*sin(1.31*t),'YXZ');
   if(fixed>0){head.updateWorldMatrix(true,false);goal.copy(vigil.target);head.worldToLocal(goal)}
   for(const {i,d,move,socket,o} of stalks){
     const a=.91*t+i*2.13;
     const active=i===magic.eye;
     const reach=(active?magic.reach:0)+1.3*fixed;
     socket.position.copy(move.swing(t,reach));
     socket.rotation.set(.09+.22*cos(.71*a),.13*d+.25*sin(a),-.21*d,'YXZ');
     if(active)magic.focus(head,socket);
     if(fixed>0){
       gaze.subVectors(goal,socket.position).normalize();
       ahead.set(0,0,1).applyQuaternion(socket.quaternion);
       turn.setFromUnitVectors(ahead,gaze).multiply(socket.quaternion);
       socket.quaternion.slerp(turn,fixed);
     }
     back.set(0,0,-1).applyQuaternion(socket.quaternion);
     move.lay(t,rear.copy(socket.position).addScaledVector(back,neckAt),back,reach);
     if(fixed>0)head.localToWorld(corneas[i-1].copy(socket.position).addScaledVector(back,-2.76));
     const lit=vigil&&vigil.beams[i-1]>.002?{power:vigil.beams[i-1],tint:beamInks[i-1]}:null;
     o.aim(t,.14*cos(a*1.37)*idle,.123*sin(a*.73)*idle,active?magic:lit);
   }
   for(const tip of feelers)tip(t);
 };
 animate(0);
 return {body,animate,corneas};
}

export function spectralOrbit({scene,camera,anim,time,torus,movers,things,heightAt}){
 const survey=patrol(torus,things,heightAt),knot=things.find(o=>o.name===snarlName);
 const magic=knot&&wildMagic({scene,snarl:knot,heightAt,time,camera});
 const {enter}=survey.circle;
 let vigil=null;
 const prime=sculpt(scene,time);
 const relative=point(),previous=point(),future=point(),flight=prime.body;
 const origin=point(torus.x,0,torus.z),offset=point(),aim=point(),back=point();
 // Where he is belongs to the table's clock; `t` only stirs his eyes and limbs.
 const since=(now=tableTime())=>(((now-enter)%duration)+duration)%duration;
 function place(t,force=false){
   const now=tableTime();
   survey(now,relative);
   flight.position.copy(origin).add(relative);
   const dist=camera.position.distanceTo(flight.position);
   const state=magic?.show(since(now));
   vigil=state?.on?{focus:state.focus,beams:state.beams,target:magic.core}:null;
   flight.visible=force||!!vigil||dist<1670;
   if(!flight.visible)return;
   survey(now+1.1,future);survey(now-1.1,previous);
   const dx=future.x-previous.x,dz=future.z-previous.z;
   const heading=Math.atan2(dx,dz);
   const turn=Math.sin(Math.atan2(future.x-relative.x,future.z-relative.z)-Math.atan2(relative.x-previous.x,relative.z-previous.z));
   let face=heading+.18*sin(.52*t),pitch=-Math.atan2(future.y-previous.y,Math.hypot(dx,dz))*.62;
   if(vigil){
     // He turns to face the knot and drifts sideways round it.
     const bx=vigil.target.x-flight.position.x,by=vigil.target.y-flight.position.y,bz=vigil.target.z-flight.position.z;
     const swing=Math.atan2(bx,bz)-face;
     face+=Math.atan2(sin(swing),cos(swing))*.94*vigil.focus;
     pitch+=(-Math.atan2(by,Math.hypot(bx,bz))*.8-pitch)*vigil.focus;
   }
   flight.rotation.set(pitch,face,-.45*turn,'YXZ');
   prime.animate(t,face,dist,vigil);
   if(vigil)magic.paint(prime.corneas);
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
   offset.set(Math.sin(a)*82,21,Math.cos(a)*82);
   aim.copy(flight.position);aim.y+=1.63;
   if(vigil){
     // Swing out behind his shoulder, so the beams and the knot share the view.
     const k=vigil.focus,away=Math.atan2(flight.position.x-vigil.target.x,flight.position.z-vigil.target.z);
     const drift=away+.95-a,b=a+Math.atan2(sin(drift),cos(drift))*k,far=82+38*k;
     offset.set(sin(b)*far,21+23*k,cos(b)*far);
     back.subVectors(vigil.target,aim);aim.addScaledVector(back,.42*k);offset.addScaledVector(back,-.42*k);
   }
   offset.multiplyScalar(Math.max(1,1.35/camera.aspect));
   return {aim,offset};
 };
 const observer={object:flight,title:'Spectator Prime',min:36,anchor,place,since,get following(){return following},start(){following=true},stop(){following=false}};
 movers.push({o:flight,zone,target:()=>flight.visible?{watch:observer}:null});
 return observer;
}
