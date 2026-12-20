import * as T from 'three';
import {tau,point,night,layer,workshop,lights} from './campus-craft.js';

const gold=0xc09346,shine=0xffd178,deep=0x102a3e,bronze=0x8f603d,teal=0x246461,gem=0x8bf2d9;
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
 const yaw={value:new T.Vector2()},goldEye={value:ordinal%2?1:0};
 const m=new T.ShaderMaterial({uniforms:{gaze:yaw,goldEye,night},
   vertexShader:`varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec3 p;uniform vec2 gaze;uniform float night,goldEye;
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
      float pupil=length(at*vec2(1.28,.94));
      iris=mix(vec3(.002,.014,.037),iris,smoothstep(.248,.272,pupil));
      vec3 shell=mix(vec3(.28,.12,.076),vec3(.99,.88,.57),smoothstep(.09,.79,n.z));
      vec3 c=mix(iris,shell,smoothstep(.638,.666,r))*mix(.54,1.,smoothstep(-.41,.8,n.z));
      c*=.74+.34*max(0.,n.y)+.24*night;
      c+=vec3(.61,.97,1.)*pow(max(0.,dot(n,normalize(vec3(-.44,.73,.37)))),13.)*.38;
      c+=vec3(1.2,1.9,1.8)*(1.-smoothstep(.085,.109,length(at-vec2(-.197,.23))));
      c+=vec3(1.)*.91*(1.-smoothstep(.022,.041,length(at-vec2(-.04,.31))));
      c+=vec3(.24,.77,.74)*.68*(1.-smoothstep(.009,.018,abs(r-.543)))*max(0.,-sin(a));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
   }`});
 const count=ordinal?20:44;
 mesh(eye,new T.SphereGeometry(1,count,count*.5),m,'Iris');
 const upper=new T.SphereGeometry(1.022,count,10,0,pi,0,pi/2);
 const lids=[mesh(eye,upper,hide,'Upper lid'),mesh(eye,upper,hide,'Lower lid')];
 function aim(t,qx,qy){
   yaw.value.set(qx,qy);
   const b=(t+.39*ordinal)%(ordinal?5.82+.19*ordinal:6.94);
   const blink=smooth((b-2.85)/.128)*(1-smooth((b-3.008)/.199));
   const spread=1-blink;
   lids[0].rotation.set((-.881-.043*sin(1.9*t)-qy*.72)*spread,0,0,'ZXY');
   lids[1].rotation.set((-1.073+qy*.72)*spread,0,pi,'ZXY');
 }
 return {eye,aim};
}

// Continuous tapered rings transported along the curve keep the neck attached
// at both ends through head turns. No geometry or material allocation per frame.
function tendril(base,pts,r0,r1,wave,paint){
 const n=14,k=9,g=new T.BufferGeometry(),indices=[],colors=[];
 const pos=new T.BufferAttribute(new Float32Array(3*(n+1)*k),3).setUsage(T.DynamicDrawUsage);
 const normals=new T.BufferAttribute(new Float32Array(pos.array.length),3).setUsage(T.DynamicDrawUsage);
 for(let j=0;j<=n;j++)for(let l=0;l<k;l++){
   const q=j*k+l,p=j*k+(l+1)%k;
   if(j)indices.push(q-k,p-k,p,q-k,p,q);
   const color=new T.Color(l===2||l===3?0x5d9380:j%4?0x1a5b61:0x297578);
   colors.push(color.r,color.g,color.b);
 }
 g.setAttribute('position',pos);g.setAttribute('normal',normals);g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);
 const body=mesh(base,g,paint,'Articulated tendril');body.frustumCulled=false;
 g.boundingSphere=new T.Sphere(point(),26);
 g.boundingBox=new T.Box3(point(-18,-18,-12),point(18,19,9));
 const [a,b,c,d]=pts.map(p=>point(...p)),a1=b.clone(),a2=c.clone(),tip=d.clone(),right=point(),normal=point(),tan=point(),bin=point(),p=point();
 const at=(h,i)=>h.copy(a).multiplyScalar((1-i)**3).addScaledVector(a1,3*i*(1-i)**2)
     .addScaledVector(a2,3*i*i*(1-i)).addScaledVector(tip,i*i*i);
 return t=>{
   const s=t*1.18+wave;
   const m=sin(s),v=sin(.83*s+1.27),z=cos(1.19*s);
   a1.copy(b);a1.z+=.82*v;
   a2.copy(c);a2.y+=m*.79;a2.x+=cos(s)*.61;
   tip.copy(d);tip.x+=1.26*m;tip.y+=1.23*v;tip.z+=1.73*z;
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
 const central=organ(head,0,.73,5.24,5.38,0,hide);
 const w=workshop(head,'Lens of the observer');
 // The lens is held in a brass and lacquer astrolabe with unequal graduations.
 for(const [r,z,c,t] of [[6.35,4.26,deep,.64],[6.16,4.93,gold,.27],[5.69,5.06,teal,.46],[5.49,5.44,shine,.109]]){
   w.band(c,0,.73,z,r,t,[0,0,0],c===deep?'stone':'metal',52);
 }
 for(let i=0;i<56;i++){
   const a=i*tau/56,x=cos(a),y=sin(a),p=r=>[r*x,.73+r*y,5.381];
   w.bar(i%7?gold:shine,p(5.82),p(i%7?6.12:6.69),i%7?.044:.122,.065,5,'metal');
   if(!(i%7))w.bead(gem,...p(6.29),.174,.177,.179,0,'lamp',1);
 }
 for(let i=0;i<19;i++){
   const a=i*tau/19;
   w.bead(i%2?teal:deep,7.82*cos(a),7.64*sin(a),-.82,1.34,2.16,2.23,[0,0,a-pi/2],'matte',1);
   w.bead(i%2?gem:gold,8.59*cos(a),8.4*sin(a),.43,.243,.171,.187,[0,0,a],i%2?'lamp':'metal',1);
 }
 for(const s of [-1,1]){
   for(let j=0;j<3;j++){
     const from=[s*(6.1+.13*j),1.3-j*1.66,-3.1],to=[s*(9.51-.72*j),.67-1.78*j,-8.8];
     w.bar(teal,from,to,1.34,.044,7);
     w.bead(gold,...from,.66,.63,.53,0,'metal');
   }
   // A scholar's collar and a little suspended sighting compass.
   w.bar(gold,[6.69*s,-3.91,2.91],[2.14*s,-7.1,3.81],.189);
   w.bar(gold,[2.14*s,-7.1,3.81],[0,-8.71,4.19],.117);
 }
 w.band(gold,0,-9.93,4.17,1.45,.177,[0,0,0],'metal');
 w.cyl(gem,0,-9.94,4.17,.52,.043,2.21,5,[0,0,.44],'lamp');
 w.cyl(gold,0,-10.88,4.17,.05,.56,1.11,5,[0,0,.44],'metal');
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
     [[3*d,6,-1],[4.8*d,11.3,-2.3],[10.4*d,10,-1.26],[9*d,15,1.3]],
     [[6.6*d,2,-1.8],[12*d,1,-5],[11.8*d,8,-2.75],[16*d,6.36,1.24]]
   ].entries()){
     const i=stalks.length+1,move=tendril(head,curve,1.23,.674,i*1.38,paint);
     const socket=layer(head,'Peripheral lens',[0,0,0]);
     const o=organ(socket,0,0,.97,1.8,i,hide);
     const b=workshop(socket,'Brass collar');
     b.bead(teal,0,0,-.1,2.16,2.17,1.99,0,'stone',2);
     b.band(gold,0,0,1.07,1.88,.236,[0,0,0],'metal',22);
     b.finish().traverse(o=>{o.castShadow=false});
     stalks.push({i,d,move,socket,o});
   }
   for(let j=0;j<3;j++){
     feelers.push(tendril(head,[[d*(1+1.85*j),-5.2,-1.1],[d*(3.4+j),-10.7,-.1],
       [d*(2+j*3),-11.56+j,-4],[d*(3.88+3*j),-14.74+j*2,-2-1.6*j]],1.52,.083,(j+1)*d*1.13,paint));
   }
 }
 lights(head,[[0,-9.89,4.29,7,0x47ecbf,1.89]],time,.64,1310);
 const animate=t=>{
   const qx=.153*Math.tanh(3.31*sin(t*.831)),qy=.117*sin(t*.74)-.083;
   central.aim(t,qx,qy);head.rotation.set(.124+.072*sin(t*.812),.24*sin(t*.832),.062*sin(1.31*t),'YXZ');
   for(const {i,d,move,socket,o} of stalks){
     const a=.91*t+i*2.13;
     socket.position.copy(move(t));socket.rotation.set(.27+.43*cos(.71*a),.61*d+.6*sin(a),-.21*d,'YXZ');
     o.aim(t,.14*cos(a*1.37),.123*sin(a*.73));
   }
   for(const tip of feelers)tip(t);
 };
 animate(0);
 return {body,animate};
}

// Approximately a minute of observation, pausing at each of four readings.
// The innermost line stays beyond the outer glass roof and the moving hoops.
export function survey(t,out){
 const lap=t/84,sector=Math.floor(lap*4),progress=lap*4-sector;
 const a=(sector+smooth((progress-.26)/.71))*pi*.5;
 const r=230+13*sin(a*3)+4*cos(t*.55);
 out.set(sin(a)*r,171+47*(.5-.5*cos(a*2))+.7*29*(1-cos(a))+4*sin(.89*t),cos(a)*(r-7));
 return a;
}
export function spectralOrbit({scene,camera,anim,time,torus,movers}){
 const prime=sculpt(scene,time);
 const relative=point(),previous=point(),future=point(),flight=prime.body;
 const origin=point(torus.x,0,torus.z),offset=point(),aim=point();
 function place(t,force=false){
   const a=survey(t,relative);
   flight.position.copy(origin).add(relative);
   const dist=camera.position.distanceTo(flight.position);
   flight.visible=force||dist<1670;
   if(!flight.visible)return;
   const speed=survey(t+.18,future)-survey(t-.18,previous);
   flight.rotation.y=a+.52*Math.tanh(16*speed)+.158*sin(t*.46);
   flight.rotation.z=-speed*1.38;flight.rotation.x=.018*sin(t*.71);
   prime.animate(t);
 }
 place(0,true);
 // One simple interaction volume; stalks move within it and don't create
 // dozens of animated picking boxes. This resident owns no map-note hex.
 const zone=new T.Sphere(flight.position,14.2);
 anim.push(t=>{if(!following)place(t)});
 let following=false;
 const anchor=()=>{
   const a=flight.rotation.y+.26;
   // Keep the vantage mostly level while the creature glances about.
   offset.set(Math.sin(a)*82,21,Math.cos(a)*82).multiplyScalar(Math.max(1,.92/camera.aspect));
   aim.copy(flight.position);aim.y+=1.63;
   return {aim,offset};
 };
 const observer={object:flight,title:'Spectator Prime',min:36,anchor,place,get following(){return following},start(){following=true},stop(){following=false}};
 movers.push({o:flight,zone,target:()=>flight.visible?{watch:observer}:null});
 return observer;
}
