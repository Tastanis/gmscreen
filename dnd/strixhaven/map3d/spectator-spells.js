import * as T from 'three';

const {sin,cos,PI}=Math, tau=PI*2;
const V=T.Vector3;
const ease=(lo,hi,x)=>T.MathUtils.smoothstep(x,lo,hi);
const pulse=(x,start,rise,fall,end)=>ease(start,rise,x)*(1-ease(fall,end,x));
const amber=new T.Color(0xff781b),jade=new T.Color(0x23ffbf);
const violet=new T.Color(0xc45aff),blue=new T.Color(0x448cff);
const gold=new T.Color(0xffc65e),ice=new T.Color(0xa8f8ff);
const forward=new V(0,0,1),up=new V(0,1,0);
const noPick=()=>{};

// Short strokes, sparks and halos share a single draw. Expand the strokes
// in view space so their width survives changes in the viewing angle.
export function filaments(parent,limit=256){
 const g=new T.InstancedBufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute([0,-1,0,1,-1,0,1,1,0,0,1,0],3));
 g.setIndex([0,1,2,0,2,3]);
 const attr=name=>{
   const a=new T.InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage);
   g.setAttribute(name,a);return a;
 };
 const start=attr('startRadius'),end=attr('endIntensity'),ink=attr('pigment');
 const mat=new T.ShaderMaterial({
   transparent:true,depthWrite:false,blending:T.CustomBlending,
   blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
   vertexShader:`
     attribute vec4 startRadius,endIntensity,pigment;
     varying vec3 local;
     varying vec4 tint;
     varying float strength;
     void main(){
       vec3 a=(modelViewMatrix*vec4(startRadius.xyz,1.)).xyz;
       vec3 b=(modelViewMatrix*vec4(endIntensity.xyz,1.)).xyz;
       float len=length(b.xy-a.xy);
       // Turn the stroke along its path on screen, so that the pieces of a
       // long curve meet cleanly while it runs toward or away from the eye.
       vec2 diff=a.z<-1.&&b.z<-1.?a.z*b.xy/b.z-a.xy:b.xy-a.xy;
       float run=length(diff);
       vec2 dir=run>.0001?diff/run:vec2(1.,0.);
       float r=startRadius.w;
       float extra=(position.x*2.-1.)*r;
       vec3 p=mix(a,b,position.x);
       p.xy+=extra*dir+position.y*r*vec2(-dir.y,dir.x);
       local=vec3((position.x*len+extra)/r,position.y,len/r);
       tint=pigment;strength=endIntensity.w;
       gl_Position=projectionMatrix*vec4(p,1.);
     }`,
   fragmentShader:`
     varying vec3 local;
     varying vec4 tint;
     varying float strength;
     void main(){
       float d=length(vec2(local.x-clamp(local.x,0.,local.z),local.y));
       float halo=pow(max(0.,1.-d),3.);
       float aa=clamp(fwidth(d)*.64,.018,.7);
       float core=(1.-smoothstep(.13-aa,.13+aa,d))*min(1.,.24/aa)*tint.a;
       vec3 light=(tint.rgb*(core*1.9+halo*.59)+vec3(.53)*core*core)*strength;
       gl_FragColor=vec4(light,clamp(strength*(core*.96+halo*.13),0.,1.));
     }`
 });
 const o=new T.Mesh(g,mat);
 o.name='Pupil light and spell tracery';o.frustumCulled=false;o.renderOrder=8;o.raycast=noPick;
 parent.add(o);
 let n=0;
 function line(a,b,r,c,p=1,core=1){
   if(r<=0||p<=.001||n>=limit)return;
   start.setXYZW(n,a.x,a.y,a.z,r);end.setXYZW(n,b.x,b.y,b.z,p);
   ink.setXYZW(n++,c.r,c.g,c.b,core);
 }
 const halo=(a,r,c,p)=>line(a,a,r,c,p,0);
 function flush(){
   g.instanceCount=n;o.visible=n>0;
   start.needsUpdate=end.needsUpdate=ink.needsUpdate=true;
   n=0;
 }
 return {line,halo,flush};
}

function copies(parent,name,geo,mat,n){
 const o=new T.InstancedMesh(geo,mat,n);
 o.instanceMatrix.setUsage(T.DynamicDrawUsage);
 o.name=name;o.raycast=noPick;o.frustumCulled=false;
 parent.add(o);return o;
}

// Mark each face of the puzzle with a brass lozenge and an inset seam.
// The blocks are solid from all sides, including when viewed from above.
function puzzle(parent){
 const paint=new T.ShaderMaterial({
   vertexShader:`
     varying vec2 tile;
     varying vec3 norm;
     void main(){
       norm=normalize(normalMatrix*mat3(instanceMatrix)*normal);
       tile=uv*2.-1.;
       gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
     }`,
   fragmentShader:`
     varying vec2 tile;
     varying vec3 norm;
     void main(){
       vec2 v=abs(tile);
       float d=max(v.x,v.y),a=max(.015,fwidth(d)*.55);
       float gold=smoothstep(.842-a,.842+a,d)+1.-smoothstep(.025,.05+a,abs(v.x+v.y-.58));
       vec3 stone=mix(vec3(.003,.029,.058),vec3(.01,.286,.172),1.-d);
       vec3 color=mix(stone,vec3(.95,.56,.125),min(1.,gold));
       color*=.65+.41*norm.y+.24*norm.x;
       color+=vec3(.017,1.32,.75)*(smoothstep(.951,1.,d)+1.-smoothstep(.1,.16+a,v.x+v.y));
       gl_FragColor=vec4(color,1.);
       #include <colorspace_fragment>
     }`
 });
 return copies(parent,'Eight pieces of the jade cube',new T.BoxGeometry(),paint,8);
}

function ward(parent){
 const panel=new T.BufferGeometry();
 // A curved, translucent kite pivots about the centre of the escutcheon.
 panel.setAttribute('position',new T.Float32BufferAttribute([
   0,0,0, .61,-.342,0, 1,0,0, .61,.342,0, .56,0,.09
 ],3));
 panel.setIndex([0,1,4,1,2,4,2,3,4,3,0,4]);
 panel.setAttribute('color',new T.Float32BufferAttribute([
   .018,.082,.28, .018,.11,.42, .02,.59,1.1, .01,.06,.18, .011,.025,.081
 ],3));
 const glass=new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.74,
   side:T.DoubleSide,depthWrite:false,toneMapped:false});
 glass.forceSinglePass=true;
 return copies(parent,'Six leaves of the ward',panel,glass,6);
}

// All coordinates are local to the flight path. The gaze follows a real
// point in front of the creature even when the player circles behind him.
export function spellwork(body){
 const frame=new T.Group();frame.name='Spectator spells';body.add(frame);
 const {line,halo,flush}=filaments(frame);
 const blocks=puzzle(frame),panels=ward(frame);
 const fragments=copies(frame,'Stones in free fall',new T.DodecahedronGeometry(1),
   new T.MeshStandardMaterial({color:0x776399,emissive:0x1c0a34,flatShading:true,roughness:.41}),11);
 const pit=new T.Mesh(new T.SphereGeometry(1,28,16),new T.MeshBasicMaterial({color:0x0d051e}));
 pit.name='Gravity well';pit.raycast=noPick;frame.add(pit);
 const toFrame=new T.Quaternion(),toHead=new T.Quaternion(),facing=new T.Quaternion();
 const aim=new T.Quaternion(),path=new T.Euler(),pose=new T.Object3D();
 const from=new V(),target=new V(),axis=new V(),right=new V(),vertical=new V();
 const a=new V(),b=new V(),c=new V(),d=new V(),center=new V(),normal=new V();
 const rot=new T.Quaternion(),angles=new T.Euler();
 const cast={eye:0,power:0,tint:amber,reach:0,prepare,focus};
 let u,time,level;
 // `hush` quiets the everyday spells while all four eyes are on the Snarl.
 function prepare(t,heading,dist,hush=0){
   blocks.visible=panels.visible=pit.visible=fragments.visible=false;
   level=(1-ease(540,890,dist))*(1-hush);
   frame.visible=level>0;
   cast.eye=0;cast.power=cast.reach=0;
   if(!frame.visible)return;
   // Use the same clock as the patrol. A seek, pause or skipped frame
   // always produces the same pose, with no queue of delayed effects.
   time=t;
   const phase=t%12;
   if(phase<2.4){
     cast.eye=1;cast.tint=amber;u=phase/2.4;
     const sweep=ease(.19,.68,u),arc=cos((t-phase)*.27);
     target.set(-22.1-1.38*sweep,11.5+arc*(3-6*sweep),16.6+1.28*sin(PI*sweep));
   }else if(phase<6){
     cast.eye=3;cast.tint=jade;u=(phase-2.4)/3.6;
     target.set(19.55-2.08*cos(tau*u)+.75*sin(t*.92),9.25+3.55*sin(2*tau*u-1.9),14+3.4*sin(tau*u));
   }else if(phase<9){
     cast.eye=2;cast.tint=violet;u=(phase-6)/3;
     target.set(-17.6+1.08*sin(1.43*t),-10.5+1.66*cos(2*t),15+1.6*sin(t));
   }else{
     cast.eye=4;cast.tint=blue;u=(phase-9)/3;
     target.set(19.98+.46*sin(t),-10.55+1.29*sin(1.86*t),13.4+4.8*ease(.27,.67,u));
   }
   cast.power=level*pulse(u,0,.18,.83,1);
   cast.reach=cast.power*(1.28-(cast.eye===1?1.98*pulse(u,.268,.323,.34,.52):0));
   facing.setFromEuler(path.set(-.145,heading+.2,0,'YXZ'));
   frame.quaternion.copy(body.quaternion).invert().multiply(facing);
 }
 function focus(head,socket){
   // Preserve the socket's roll and point its local +Z directly at the prop.
   toFrame.copy(frame.quaternion).invert().multiply(head.quaternion);
   toHead.copy(toFrame).invert();
   from.copy(socket.position).applyQuaternion(toFrame);
   axis.subVectors(target,from).normalize();
   normal.copy(axis).applyQuaternion(toHead);
   a.copy(forward).applyQuaternion(socket.quaternion);
   aim.setFromUnitVectors(a,normal).multiply(socket.quaternion);
   socket.quaternion.slerp(aim,cast.power);
   a.copy(forward).applyQuaternion(socket.quaternion).applyQuaternion(toFrame);
   from.addScaledVector(a,2.76);
   axis.subVectors(target,from).normalize();
   right.crossVectors(up,axis).normalize();vertical.crossVectors(axis,right);
   const power=cast.power,col=cast.tint;
   halo(from,5.9,col,power*1.16);
   if(u<.29)ring(from,1.78*(1-ease(.05,.29,u))+.2,right,vertical,col,power*.86,22,.25);
   if(cast.eye===1)ray();
   else if(cast.eye===3)levitate();
   else if(cast.eye===2)gravity();
   else shield();
   flush();
 }
 function ring(p,r,x,y,col,power,n,width,angle=0,sweep=tau){
   if(power<=.001||r<.03)return;
   a.copy(p).addScaledVector(x,r*cos(angle)).addScaledVector(y,r*sin(angle));
   for(let i=1;i<=n;i++){
     const f=angle+sweep*i/n;
     b.copy(p).addScaledVector(x,r*cos(f)).addScaledVector(y,r*sin(f));
     line(a,b,width,col,power);a.copy(b);
   }
 }
 function thread(col,weight,r,phase){
   a.copy(from);
   for(let j=1;j<=21;j++){
     const f=j/21,w=r*sin(f*PI),v=tau*f+phase;
     b.lerpVectors(from,target,f).addScaledVector(right,w*sin(v)).addScaledVector(vertical,w*cos(v));
     line(a,b,.28,col,weight*(.62+.38*cos(11*f-time*8)));a.copy(b);
   }
 }
 function sparks(p,col,age,scale,power){
   if(age<=0||age>=1)return;
   for(let j=0;j<25;j++){
     const v=j*2.4,r=scale*(.53+.47*sin(63*j));
     c.set(cos(v),sin(v),.84*sin(3.1*v));
     const speed=r*(2-age);
     b.copy(p).addScaledVector(c,speed*age);b.y-=age*age*1.83;
     a.copy(b).addScaledVector(c,-.077*speed*(1-age));
     line(a,b,.35,col,power*(1-age)*ease(0,.066,age));
   }
 }
 function ray(){
   const release=ease(.24,.31,u),hot=pulse(u,.24,.32,.57,.73)*level;
   const hit=pulse(u,.298,.35,.58,.83)*level;
   const charge=pulse(u,.05,.24,.27,.44)*level;
   halo(from,7.5,amber,charge*2);
   if(hot>0){
     center.lerpVectors(from,target,release);
     line(from,center,2.1,amber,hot*1.3);
     line(from,center,.91,gold,hot*2.7);
     if(release===1)thread(amber,hot,.62,-time*14);
     for(let i=0;i<3;i++){
       const k=(i+u*4)%3/3;
       c.lerpVectors(from,center,k);
       ring(c,.94+1.43*k,right,vertical,gold,hot*sin(k*PI),24,.24);
     }
   }
   halo(target,7.9,gold,hit*2.2);
   ring(target,ease(.3,.86,u)*4.9,right,vertical,amber,hit*.87,36,.38);
   sparks(target,gold,(u-.3)/.67,6,level*1.86);
 }
 function levitate(){
   const size=pulse(u,.14,.29,.84,.97)*level;
   if(size<=0)return;
   blocks.visible=true;
   const open=pulse(u,.31,.49,.61,.78);
   const turn=(ease(.4,.7,u)*PI*.5);
   const gap=size*(1.02+1.03*open);
   rot.setFromEuler(angles.set(.39+.37*sin(time*2),time*1.27,.33*cos(time*2.6)));
   for(let j=0;j<8;j++){
     const side=(j&2)?1:-1;
     pose.quaternion.setFromAxisAngle(up,turn*side).premultiply(rot);
     pose.position.set(j&1?gap:-gap,gap*side,j&4?gap:-gap).applyQuaternion(pose.quaternion).add(target);
     pose.scale.setScalar(size*1.88);pose.updateMatrix();blocks.setMatrixAt(j,pose.matrix);
   }
   blocks.instanceMatrix.needsUpdate=true;
   thread(jade,size*.97,1.22,time*4.1);
   thread(ice,size*.73,1.22,time*4.1+PI);
   halo(target,7.5,jade,size*(.6+open*.94));
   line(target,target,2.8,ice,size*open*2);
   sparks(target,jade,(u-.72)/.28,5.6,level);
 }
 function gravity(){
   const size=pulse(u,.14,.37,.7,.871)*level,drop=ease(.54,.85,u);
   if(size>0){
     pit.visible=fragments.visible=true;
     pit.position.copy(target);pit.scale.setScalar(1.7*size);
     thread(violet,size,1.61,-time*4);
     rot.setFromEuler(angles.set(.29+sin(time*2)*.2,.29,.42));
     c.set(1,0,0).applyQuaternion(rot);d.set(0,1,0).applyQuaternion(rot);
     ring(target,1.79*size,c,d,violet,1.7*size,34,.85);
     ring(target,2.15*size,c,d,ice,size,29,.22);
     rot.setFromEuler(angles.set(.98,.33,.29+.35*sin(time),'ZXY'));
     c.set(1,0,0).applyQuaternion(rot);d.set(0,1,0).applyQuaternion(rot);
     for(let j=0;j<11;j++){
       const v=j*2.4+u*(5+j%3)+drop*5.6;
       const r=(3.63+j%3*1.14)*(1-drop)*(1+.23*(1-ease(.12,.46,u)));
       const s=(.36+.21*(j%3))*size;
       pose.position.copy(target).addScaledVector(c,r*cos(v)).addScaledVector(d,r*sin(v));
       pose.position.y+=sin(j*17+time)*s*.43;
       pose.scale.set(s,s*1.45,s*.78);pose.rotation.set(v,j*1.92,v*1.53);
       pose.updateMatrix();fragments.setMatrixAt(j,pose.matrix);
       ring(target,r,c,d,j%2?violet:ice,size*.86,7,.31,v,-.64);
       // A bright leading chip flies just ahead of each tumbling stone.
       a.copy(target).addScaledVector(c,r*cos(v+.21)).addScaledVector(d,r*sin(v+.21));
       line(a,a,.56,j%2?violet:ice,size*.9);
     }
     fragments.instanceMatrix.needsUpdate=true;
     halo(target,10,violet,.85*size);
     for(let j=0;j<3;j++)ring(target,2.66*size,c,d,violet,size,12,.29,u*12+j*tau/3,1.39);
   }
   halo(target,7.5,ice,pulse(u,.79,.85,.86,.97)*level*1.7);
   sparks(target,violet,(u-.829)/.17,4.7,level*1.55);
 }
 function shield(){
   const size=pulse(u,.135,.306,.798,.963)*level;
   if(size<=0)return;
   panels.visible=true;
   thread(blue,size*.88,1.14,2.3*time);
   rot.setFromEuler(angles.set(-.22,.35+.21*sin(time*2),.38*time,'YXZ'));
   c.set(1,0,0).applyQuaternion(rot);d.set(0,1,0).applyQuaternion(rot);
   const r=5.4*size,unfold=pulse(u,.19,.476,.724,.92);
   const angle=1.34-1.118*unfold;
   pose.scale.setScalar(r);
   for(let j=0;j<6;j++){
     const v=tau*j/6;
     pose.position.copy(target);
     pose.rotation.set(0,angle,v,'ZXY');
     pose.quaternion.premultiply(rot);pose.updateMatrix();panels.setMatrixAt(j,pose.matrix);
     a.set(1,0,0).applyMatrix4(pose.matrix);
     b.set(.61,.342,0).applyMatrix4(pose.matrix);
     center.set(.61,-.342,0).applyMatrix4(pose.matrix);
     line(target,a,.23,ice,size*.63);line(a,b,.43,blue,size*1.25);line(a,center,.43,blue,size*1.25);
     line(target,b,.23,gold,size*.62);line(target,center,.23,gold,size*.62);
     halo(a,2.33,ice,size);
   }
   panels.instanceMatrix.needsUpdate=true;
   normal.crossVectors(c,d);
   center.copy(target).addScaledVector(normal,-r*sin(angle));
   const rim=r*cos(angle);
   ring(center,rim,c,d,blue,size*unfold,48,.37);
   for(let i=0;i<6;i++){
     const v=tau*i/6+u*1.8;
     ring(center,rim*1.092,c,d,ice,size*unfold,8,.31,v,.81);
     for(let j=0;j<3;j++){
       const az=v+.866+j*.066;
       a.copy(center).addScaledVector(c,rim*cos(az)).addScaledVector(d,rim*sin(az));
       b.lerpVectors(center,a,j===1?1.19:1.1);
       line(a,b,.3,gold,size*unfold);
     }
   }
   // The pupil's diamond in miniature, at the apex of the shield.
   for(const sign of [-1,1]){
     a.copy(target).addScaledVector(c,.13*r*sign);
     b.copy(target).addScaledVector(d,.258*r);line(a,b,.33,gold,size*unfold);
     b.copy(target).addScaledVector(d,-.258*r);line(a,b,.33,gold,size*unfold);
   }
   ring(target,r*.3,c,d,ice,size*unfold,23,.26);
   halo(target,4,blue,.94*size);
 }
 return cast;
}
