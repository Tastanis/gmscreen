import * as T from 'three';
import {coffeeSeat} from './campus-houses.js?dial=2';
import {duet} from './prismari-show.js';
import {rng,world} from './civic-plan.js';
import {lights,workshop,layer,tau,night,pools} from './campus-craft.js';

import {miniature} from './student-sculpt.js';

// +Z forward; model units are metres, heel on y=0, eyes at 1.61.
const colleges=[
 [0x5d2243,0xffad55],  // Lorehold
 [0x214693,0xef5940],  // Prismari
 [0x183d52,0x64dfb8],  // Quandrix
 [0x262038,0xf1e6d7],  // Silverquill
 [0x264632,0xd8a55e],  // Witherbloom
 [0x3b3664,0xd7b457]   // First-year
];
const skin=[0x874c36,0xedb68b,0xb06d4b,0xf0cab2,0x633825,0xc2895b,0xb77c69,0xddae7d];
const hair=[0x291722,0x4c2925,0x9d512c,0x171222,0xcc953f,0xbfb9b5,0x62233a];
const STAND=0,WALK=1,SEAT=2,READ=3,CHEER=4,TORCH=5,DUET=6,SIP=7,WHISPER=8;
// The limbs use authored joint centres. A heel plant, forward swing and
// delayed cloak drag read even when the model is only a dozen pixels high.
const footPath=`
vec3 bootPath(float stepPhase,float d,float pace){
  float q=fract(stepPhase*.159154943+((d<0.)?.25:.75))*2.;
  bool planted=q<1.;
  float r=planted?q:q-1.;
  float sweep=planted?1.-2.*r:-1.+2.*smoothstep(0.,1.,r);
  float liftFoot=planted?0.:.117*sin(3.141593*r);
  float rollFoot=pace*(planted?-.145*(1.-smoothstep(0.,.19,r))+.385*smoothstep(.69,1.,r)
    :.385-.53*smoothstep(.06,.88,r));
  float edge=rollFoot>0.?.209:-.079, depth=rollFoot>0.?.107:.119;
  float ankleY=max(.119*cos(rollFoot),depth*cos(rollFoot)+edge*sin(rollFoot))+.003+liftFoot*pace;
  float z=.28717*pace*sweep+depth*sin(rollFoot)+edge*(1.-cos(rollFoot));
  return vec3(rollFoot,ankleY,z);
}
`;
const deform=`
${footPath}
attribute vec2 jointTone;
attribute vec4 move;
attribute vec3 uniformCoat,uniformTrim,skinTint,hairTint,lampTint;
uniform float schoolTime;
mat3 pitch(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0., 0.,c,s, 0.,-s,c);}
mat3 turn(float a){float c=cos(a),s=sin(a);return mat3(c,0.,-s, 0.,1.,0., s,0.,c);}
mat3 roll(float a){float c=cos(a),s=sin(a);return mat3(c,s,0.,-s,c,0.,0.,0.,1.);}
void bend(inout vec3 p,inout vec3 n,vec3 pivot,mat3 rotation){p=pivot+rotation*(p-pivot);n=rotation*n;}

// Map the sleeve and cuff between two moving joints without shearing them.
void sleeve(inout vec3 p,inout vec3 n,vec3 a,vec3 b,vec3 base,vec3 tip){
 vec3 e=normalize(b-a),f=normalize(tip-base);
 vec3 axis=cross(e,f);
 float k=1./max(.0001,1.+dot(e,f));
 vec3 v=p-a;
 p=base+v+cross(axis,v)+k*cross(axis,cross(axis,v));
 n=n+cross(axis,n)+k*cross(axis,cross(axis,n));
}
void sip(inout vec3 p,inout vec3 n,float j,float lift,float tip){
 // The saucer is fixed. Keep the cup upright until it reaches the lips.
 vec3 cup=mix(vec3(.19,1.347,.541),vec3(.038,1.49,.313),lift);
 cup.y+=.074*sin(lift*3.14159);
 mat3 tilt=pitch(-.46*tip);
 if(j==16.){p=cup+tilt*p;n=tilt*n;return;}
 vec3 wrist=cup+tilt*vec3(.135,-.004,-.083);
 vec3 a=vec3(.212,1.396,0.),b=vec3(.27,1.102,.012),c=vec3(.27,.785,.02);
 vec3 span=wrist-a,dir=normalize(span),outward=vec3(.36,-1.,.03);
 float len=length(span),arm=distance(b,a),cuff=distance(c,b);
 float mid=(arm*arm-cuff*cuff+len*len)/(2.*len);
 vec3 elbow=a+dir*mid+normalize(outward-dot(outward,dir)*dir)*sqrt(max(arm*arm-mid*mid,0.));
 if(j==7.)sleeve(p,n,a,b,a,elbow);
 else sleeve(p,n,b,c,elbow,wrist);
}
void animateStudent(inout vec3 p,inout vec3 n){
 float j=jointTone.x;
 bool lantern=lampTint.b>.32;
 bool drinking=move.x==7.;
 bool seated=move.x==2.||move.x==3.||drinking, walking=move.x==1.||move.x==5.;
 bool reads=move.x==3., lamp=move.x==5., crowd=move.x==4.;
 float t=schoolTime+move.y*1.87, stepPhase=schoolTime*move.z+move.y;
 bool carries=move.x==1.&&move.w>=4.;
 float style=mod(floor(move.w),4.),pace=walking?1.-2.*fract(move.w):0.;
 float step=pace*sin(stepPhase),rise=pace*(-.009-.055*step*step);
 float breath=sin(2.3*t),chat=sin(t*1.59),gesture=smoothstep(.26,.98,sin(t*.92));
 float cheer=smoothstep(-.5,.64,sin(schoolTime*1.6+move.y*.21));
 bool curls=style==0.,specs=fract(move.y*1.91+.04)<.23;
 if((j==30.&&!carries)||(j==20.&&!curls)||(j==23.&&curls)||(j==22.&&!specs)||(j==24.&&(seated||move.y<2.4))||
    (j==18.&&!lantern)||(j==19.&&lantern)||((j==18.||j==19.)&&!lamp)||(j==11.&&style!=1.)||(j==12.&&style!=2.)||(j==13.&&style!=3.)||(j==14.&&!reads)||(j==15.&&!lamp)||(j==16.&&!drinking)){
   p=vec3(0.);return;
 }
 if(j==30.)j=0.;
 bool shoe=j==28.||j==29.;
 if(shoe)j=j==28.?6.:10.;
 if(j==18.||j==19.)j=15.;
 if(j==21.){
   // A hint of conversation, with pauses to listen.
   float voice=gesture*(.5-.5*cos(t*14.));
   float open=(!walking&&!reads&&!drinking&&!crowd)?voice:0.;
   p.y-=.005*open*(1.-smoothstep(1.533,1.541,p.y));
   p.y+=abs(p.x)*.195*sin(move.y*4.);
 }
 if(j==20.||j==21.||j==22.||j==23.)j=1.;
 if(j==1.){
    float jaw=1.-smoothstep(1.472,1.61,p.y);
    p.x*=1.+(curls?.21:-.045)*jaw;
    p.z+=jaw*(curls?.009:-.002);
    p.y-=jaw*(curls?.013:0.);
 }
 if(j==17.){
   float eyelids=smoothstep(.016,.091,abs(mod(t+1.,4.86)-2.43));
   p.y=1.611+(p.y-1.611)*(.06+.94*eyelids);
   j=1.;
 }
 if(j==12.)p.x+=.027*step*(1.-smoothstep(1.25,1.60,p.y));
 float shoulderFollow=1.;
 if(j==25.){
   // The front hem rides over the thigh when raised. The back hangs
   // down beside the stool. Keep the belt rigid at the waist.
   float lower=clamp((1.005-p.y)/.247,0.,1.);
   if(seated){
     float top=smoothstep(-.012,.076,p.z);
     p.y=mix(p.y,1.018-.012*lower,top);
     p.z+=.132*top*lower;
     p.x*=1.+.073*lower;
   }else if(walking){
     // The cloth goes forward with the leading thigh. Keep this part
     // independent of the counter-rotation of the shoulders.
     float side=clamp(p.x*8.,-1.,1.);
     float front=smoothstep(-.04,.105,p.z);
     float advance=max(0.,side*step);
     float highKnee=max(0.,side*cos(stepPhase))*pace;
     p.z+=lower*(.026*side*step+front*(.024+.052*advance+.047*highKnee));
     p.x*=1.+.042*lower;
     p.y+=.018*lower*abs(step);
     shoulderFollow=1.-smoothstep(.035,.46,lower);
   }
   j=0.;
 }
 if(j==26.||j==27.){
   float d=j==26.?-1.:1.;
   float showPalm=reads?.21:(crowd||move.x==6.?1.:move.x==8.?0.:walking||drinking||d<0.?0.:gesture);
   if(showPalm>.001){
     float fingers=1.-smoothstep(.728,.785,p.y);
     p.y-=.039*fingers*showPalm;
     p.x+=.022*d*fingers*showPalm;
     p.z+=.26*(p.z-.02)*fingers*showPalm;
     bend(p,n,vec3(.27*d,.833,.018),turn(d*showPalm*.96)*pitch(-showPalm*.41));
   }
   j=d<0.?4.:8.;
 }
 float moment=drinking?mod(schoolTime+move.y*2.3,9.8):0.;
 float lift=smoothstep(.4,1.34,moment)*(1.-smoothstep(2.64,3.76,moment));
 float tip=smoothstep(1.3,1.82,moment)*(1.-smoothstep(2.16,2.64,moment));
 if(drinking&&(j==7.||j==8.||j==16.)){
   sip(p,n,j,lift,tip);
   p.y-=.342;return;
 }
 float shoulder=drinking?.022*chat:reads?.034*chat:walking?(carries?.071:.117)*step:.12*chat;
 if(j==1.||j==11.||j==12.||j==13.){
   float look=reads?.507+.046*chat:crowd?-.25:.06*breath+(seated?.082:-.03);
   if(move.x==8.){
      float listen=smoothstep(-.7,.62,sin(t*1.24));
      look=-.173+.092*listen-.031*sin(t*3.4);
      bend(p,n,vec3(0.,1.472,0.),turn(.92*listen)*roll(-.21*listen));
   }
   if(drinking)look=mix(look,.077-.19*tip,lift);
   bend(p,n,vec3(0.,1.474,0.),turn((1.-lift)*(reads?.116:.25)*sin(t*.94)-shoulder)*pitch(look)*roll(.046*chat));
 }else if(j==2.){
   if(seated){
      // Tuck the hem inside the chair rail while seated.
      p.y=1.414+(p.y-1.414)*.626;
      p.z=-.142+(p.z+.151)*.407;
      p.x*=.83;
   }else{
     float hem=max(0.,1.414-p.y);
     p.x+=hem*hem*(.063*step+.018*sin(t*1.72));
     p.z+=hem*hem*(.039*sin(5.*p.x+t*2.3)+.051*step*p.x);
     bend(p,n,vec3(0.,1.414,-.151),pitch(.051+.17*pace+.045*breath+.06*step)*roll(shoulder*.54));
   }
 }else if(j>=3.&&j<=10.){
   float d=j<7.?-1.:1., part=j<7.?j-3.:j-7.;
   if(part<2.){
     float elbow=walking?-.46+.19*d*step:(-.76-.18*chat);
     float upper=walking?.16+.46*d*step:.12+.13*breath;
     float outward=walking?.02:.03+.105*gesture;
     if(!walking&&!seated&&d>0.){upper-=.39*gesture;elbow-=.68*gesture;outward+=.23*gesture;}
     if(reads){upper=-.72;elbow=-1.415;outward=-.114;}else if(seated){
       float signal=d>0.?gesture:0.;
       upper=-.47-.32*signal;elbow=-1.57-.39*signal+.028*breath;
       outward=.018+.225*signal;
     }
     if(move.x==8.){
       // Both hands brace on the rolled edge, even as the student
       // leans in to speak, then turns to listen.
       vec3 a=vec3(.212*d,1.396,0.),b=vec3(.27*d,1.102,.012),c=vec3(.27*d,.785,.02);
       vec3 point=a,up=vec3(0.,1.,0.);
       bend(point,up,vec3(0.,.91,0.),turn(shoulder)*pitch(.212+.034*breath)*roll(.018*chat));
       point.y+=breath*.012;
       vec3 wrist=vec3(.376*d,1.144+.018*d,.348);
       vec3 dir=normalize(wrist-point),pole=vec3(.25*d,-1.,-.34);
       float len=distance(point,wrist),arm=distance(a,b),cuff=distance(b,c);
       float m=(arm*arm-cuff*cuff+len*len)/max(.01,2.*len);
       vec3 elbowPt=point+dir*m+normalize(pole-dir*dot(pole,dir))*sqrt(max(.0,arm*arm-m*m));
       if(part==0.)sleeve(p,n,a,b,point,elbowPt);
       else sleeve(p,n,b,c,elbowPt,wrist);
       return;
     }
     if(lamp&&d>0.){upper=-.39;elbow=-1.21;outward=0.;}
     if(move.x==6.){
       float sweepHeight=.5+.5*sin(t*2.17+1.1*d);
       upper=-1.12-.91*sweepHeight;elbow=-.29-.41*sin(t*1.07+d);outward=.52+.32*sin(t*1.56);
     }
     if(crowd){upper=-.7-1.72*cheer+.13*breath;elbow=-.58;outward=.45;}
     if(carries&&d>0.){
       // Raise the elbow first, then turn in towards the spine. The arm
       // and its load receive the same rolling shoulder and heel rise.
       upper=-.306;outward=.021;elbow=-1.296;
       if(part==1.){
         bend(p,n,vec3(.27,1.102,.012),pitch(upper+elbow));
         bend(p,n,vec3(.27,1.102,.012),turn(-.862));
         bend(p,n,vec3(.27,1.102,.012),pitch(-upper));
       }
     }else if(part==1.)bend(p,n,vec3(.27*d,1.102,.012),pitch(elbow));
     bend(p,n,vec3(.212*d,1.396,0.),pitch(upper)*roll(outward*d));
   }else{
     float knee=seated?1.64:.03, hip=seated?-1.56:-.015;
     if(walking){
       // Constant world velocity on contact. Roll on the heel and toe and
       // solve the knee from the ankle target rather than bobbing a rigid boot.
       vec3 foot=bootPath(stepPhase,d,pace);
       float rollFoot=foot.x,ankleY=foot.y,z=foot.z;
       float h=.88+rise-ankleY,L=clamp(length(vec2(h,z)),.08,.75299);
       float upperLeg=.406,lowerLeg=.349;
       float flex=acos(clamp((upperLeg*upperLeg+L*L-lowerLeg*lowerLeg)/(2.*upperLeg*L),-1.,1.));
       float shin=acos(clamp((lowerLeg*lowerLeg+L*L-upperLeg*upperLeg)/(2.*lowerLeg*L),-1.,1.));
       knee=flex+shin;hip=atan(-z,h)-flex;
       if(shoe)bend(p,n,vec3(.106*d,.125,0.),pitch(rollFoot-hip-knee));
     }
     if(!seated&&part==2.){
       float inset=smoothstep(.61,.875,p.y);
       p.z*=1.-.36*inset;
       p.x=mix(p.x,.097*d,.22*inset);
     }
     if(part==3.)bend(p,n,vec3(.108*d,.474,0.),pitch(knee));
     bend(p,n,vec3(.108*d,.88,0.),pitch(hip));
   }
 }else if(j==15.){
   p.z+=.009*step;p.x+=.006*breath;
   if(jointTone.y==5.&&!lantern){p.y+=(p.y-1.91)*.26*sin(t*15.);p.x+=.025*sin(t*11.);}
 }
 if(j<5.||j==7.||j==8.||j>10.){
    float lean=move.x==8.?.212+.011*breath:drinking?.015*lift:reads?.145:walking?.083:seated?.052:0.;
    bend(p,n,vec3(0.,.91,0.),turn(shoulder*shoulderFollow)*pitch((lean+.023*breath)*shoulderFollow)*roll(.018*chat*shoulderFollow));
    p.y+=breath*.012*shoulderFollow;
 }
 if(j==14.){p.y+=.174;p.z+=.067;}
 if(seated)p.y-=.342;
 if(walking)p.y+=rise;
 if(crowd)p.y+=.09*cheer;
 if(move.x==6.){
    if(j<5.||j==7.||j==8.||j>10.)bend(p,n,vec3(0.,.9,0.),turn(.39*sin(t*1.73))*roll(.17*chat));
    if(j==1.||j==11.||j==12.||j==13.)bend(p,n,vec3(0.,1.474,0.),pitch(-.54));
 }
}
`;
function fabric(time){
 const m=new T.MeshStandardMaterial({roughness:.85,vertexColors:true});
 m.onBeforeCompile=s=>{
  s.uniforms.schoolTime=time;
  s.vertexShader=deform+s.vertexShader
   .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
      vec3 sxStudentPosition=position;
      animateStudent(sxStudentPosition,objectNormal);`)
   .replace('#include <begin_vertex>',`vec3 transformed=sxStudentPosition;`)
   .replace('#include <color_vertex>',`#include <color_vertex>
      float shade=jointTone.y;
      if(shade==1.)vColor.rgb*=uniformCoat;
      if(shade==2.)vColor.rgb*=uniformTrim;
      if(shade==3.)vColor.rgb*=skinTint;
      if(shade==4.)vColor.rgb*=hairTint;
      if(shade==5.)vColor.rgb*=lampTint*4.;`);
 };
 m.customProgramCacheKey=()=> 'scholars-v4';return m;
}

function contact(count,time,scene){
 // The large, cached terrain shadow doesn't refresh at walking speed. Anchor two
 // soft footprints to the same ankle trajectory in the existing instanced pass.
 const plane=new T.PlaneGeometry(1.68,1.76).rotateX(-Math.PI/2);
 plane.setAttribute('stride',new T.InstancedBufferAttribute(new Float32Array(4*count),4).setUsage(T.DynamicDrawUsage));
 const sun=scene.children.find(t=>t.isDirectionalLight&&t.castShadow);
 const axis=new T.Vector2();
 if(sun)axis.set(-sun.position.x,-sun.position.z).normalize();
 const shade=new T.ShaderMaterial({transparent:true,depthWrite:false,
  uniforms:{schoolTime:time,afterDark:night,bearing:{value:axis}},
  vertexShader:`
    uniform float schoolTime;
    uniform vec2 bearing;
    attribute vec4 stride;
    varying vec2 local,axis;
    varying vec3 leftFoot,rightFoot;
    ${footPath}
    vec3 imprint(float d){
      float z=.066, contact=1.;
      if(stride.x==1.||stride.x==5.){
        vec3 f=bootPath(schoolTime*stride.z+stride.y,d,stride.w);
        z=f.z+.066*cos(f.x)+.106*sin(f.x)+.066*clamp(6.*f.x,-1.,1.);
        contact=1.-.81*smoothstep(.143,.24,f.y);
      }else if(stride.x==2.||stride.x==3.||stride.x==7.){
        z=.442;
      }else if(stride.x==4.)contact=1.-.56*smoothstep(-.5,.64,sin(schoolTime*1.6+stride.y*.21));
      return vec3(.107*d,z,contact);
    }
    void main(){
      local=position.xz;
      leftFoot=imprint(-1.);rightFoot=imprint(1.);
      axis=vec2(dot(normalize(instanceMatrix[0].xz),bearing),dot(normalize(instanceMatrix[2].xz),bearing));
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
    }`,
  fragmentShader:`
    uniform float afterDark;
    varying vec2 local,axis;
    varying vec3 leftFoot,rightFoot;
    float blur(vec2 v){float a=max(0.,1.-dot(v,v));return a*a*a;}
    float foot(vec3 sole){
       vec2 p=(local-sole.xy)*vec2(6.,3.93);
       return .61*sole.z*blur(p);
    }
    void main(){
       vec2 p=local-vec2(0.,.064);
       vec2 fall=p-.225*axis;
       fall-=axis*(.424*dot(fall,axis));
       float contact=.234*blur(p*vec2(1.69,1.55))+.15*(1.-afterDark)*blur(fall*2.88);
       float a=1.-(1.-contact)*(1.-foot(leftFoot))*(1.-foot(rightFoot));
       gl_FragColor=vec4(.067,.043,.103,a);
    }`});
 return new T.InstancedMesh(plane,shade,count);
}

// Campus-local batches become dormant off camera. Vary the cadence by pace,
// independent of frame rate. Lights and shadows follow the same coordinates.
export function school({scene,camera,anim,time,heightAt}){
 const poses=[],rnd=rng(663);
 function person(parent,x,y,z,bearing,role=STAND,college=5,k=2.4,options={}){
   const point=new T.Vector3(x,y,z);
   if(parent){parent.localToWorld(point);bearing+=parent.rotation.y;k*=parent.scale.x;}
   const color=colleges[college];
   const actor={base:point,k,role,bearing,phase:rnd()*tau,skin:skin[Math.floor(rnd()*skin.length)],hair:hair[Math.floor(rnd()*hair.length)],
    style:Math.floor(rnd()*4),coat:options.coat??color[0],trim:options.trim??color[1],...options};
   poses.push(actor);return actor;
 }
 function stroll(a,b,college,k=2.75,{ground,offset=rnd(),pace=1.26,role=WALK,y=0,approach,...rest}={}){
   const [x,z]=a,dx=b[0]-x,dz=b[1]-z,len=Math.hypot(dx,dz),dir=Math.atan2(dx,dz);
   const duration=len/(pace*k),period=2*duration+2;
   return person(null,x,y,z,dir,role,college,k,{pace,route(t,pos){
     const s=(t+offset*period)%period,back=s>duration+1,r=back?s-duration-1:s,walk=Math.min(r/duration,1);
     const across=back?1-walk:walk;
     pos.x=x+dx*across;pos.z=z+dz*across;
     let heading=dir;
     if(approach){
       const distance=51+len*(1-across),shift=approach.offset(distance);
       pos.x+=dz/len*shift;pos.z-=dx/len*shift;
       heading-=Math.atan((approach.offset(distance+1)-approach.offset(distance-1))*.5);
     }
     pos.y=(typeof ground==='function'?ground(walk,back):ground??heightAt(pos.x,pos.z))+y;
     const turn=Math.max(0,r-duration);
     this.brake=.5*(1.-Math.min(1,Math.max(0,Math.min(r,duration-r)/.22)));
     return heading+(back?Math.PI:0)+Math.PI*turn*turn*(3-2*turn);
   },...rest});
 }
 function start(){
   if(!poses.length)return;
   const n=poses.length,material=fabric(time),shadows=contact(n,time,scene);
   function batch(name,near){
     // Share immutable sculpt buffers. Instance streams belong to this batch.
     const sculpt=miniature(near),geo=new T.BufferGeometry();
     for(const [key,a] of Object.entries(sculpt.attributes))geo.setAttribute(key,a);
     geo.setIndex(sculpt.index);
     for(const key of ['move','uniformCoat','uniformTrim','skinTint','hairTint','lampTint']){
       const size=key==='move'?4:3;
       geo.setAttribute(key,new T.InstancedBufferAttribute(new Float32Array(n*size),size).setUsage(T.DynamicDrawUsage));
     }
     const actors=new T.InstancedMesh(geo,material,n);
     actors.name=name;actors.receiveShadow=true;
     return actors;
   }
   const mesh=batch('Strixhaven • students',true),street=batch('Strixhaven • street silhouettes',false),distant=batch('Strixhaven • distant students','distant');
   for(const m of [mesh,street,distant,shadows]){
     m.frustumCulled=false;m.instanceMatrix.setUsage(T.DynamicDrawUsage);m.raycast=()=>{};m.count=0;
     scene.add(m);
   }
   shadows.name='Student contact';
   const body=new T.Object3D(),pos=body.position,at=new T.Color(),clip=new T.Frustum(),m=new T.Matrix4(),ball=new T.Sphere();
   const torches=poses.filter(a=>a.role===TORCH),torch=torches.length&&lights(scene,torches.map(()=>[0,0,0,7.2,0xff9a34,1.63]),time,.02,1400);
   const spill=torches.length&&pools(scene,torches.map(()=>[0,0,0,19,17,0xff9331,.44]),.039);
   const groundLamp=new T.Object3D();groundLamp.scale.set(19,1,17);
   if(torch){torch.frustumCulled=false;spill.frustumCulled=false;spill.count=0}
   mesh.userData.population=n;
   anim.push(t=>{
     m.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);clip.setFromProjectionMatrix(m);
     mesh.count=street.count=distant.count=0;
     const pixels=camera.projectionMatrix.elements[5]*Math.max(600,Math.min(1440,window.innerHeight||900));
     let shade=0,k=0;
     for(const a of poses){
       const fire=a.role===TORCH;
       pos.copy(a.base);const angle=a.route?a.route(t,pos):a.bearing;
       const kScale=a.k,range=a.range??(fire?1340:Math.max(270,225*kScale));
       const d2=pos.distanceToSquared(camera.position);
       if(d2>range*range)continue;
       ball.center.copy(pos);ball.radius=kScale*2.5;
       if(!clip.intersectsSphere(ball))continue;
       // Choose per student with hysteresis so a group never changes in unison.
       const height=kScale*.945*pixels;
       a.close=d2<(height/(a.close?43:51))**2;
       a.street=a.close||d2<(height/(a.street?14:17))**2;
       const current=a.close?mesh:a.street?street:distant,geo=current.geometry,i=current.count++;
       if(fire){
         groundLamp.position.set(pos.x,pos.y+.112,pos.z);groundLamp.rotation.y=angle;groundLamp.updateMatrix();
         spill.setMatrixAt(k,groundLamp.matrix);
         at.set(a.light??0xff9933);
         geo.attributes.lampTint.setXYZ(i,at.r,at.g,at.b);
         spill.setColorAt(k,at.multiplyScalar(a.light ? .77 : .44));
         at.set(a.light??0xff9a34).multiplyScalar(a.light?2.95:1.63);
         torch.geometry.attributes.shade.setXYZ(k,at.r,at.g,at.b);
         torch.geometry.attributes.position.setXYZ(k++,pos.x+kScale*(.28*Math.cos(angle)+.51*Math.sin(angle)),pos.y+2.04*kScale,pos.z+kScale*(.51*Math.cos(angle)-.28*Math.sin(angle)));
       }
       body.rotation.set(0,angle,0);
       const breadth=(a.style===0?1.038:.93)+.064*Math.sin(4*a.phase);
       body.scale.set(kScale*breadth,kScale,kScale);body.updateMatrix();current.setMatrixAt(i,body.matrix);
       pos.y+=.062;body.scale.y=1;body.updateMatrix();
       shadows.geometry.attributes.stride.setXYZW(shade,a.role,a.phase,(a.pace??1.26)*5.47,1-2*(a.brake||0));
       shadows.setMatrixAt(shade++,body.matrix);
       geo.attributes.move.setXYZW(i,a.role,a.phase,(a.pace??1.26)*5.47,a.style+(a.brake||0)+((a.carries??(a.phase<2.33))?4:0));
       at.set(a.coat);geo.attributes.uniformCoat.setXYZ(i,at.r,at.g,at.b);
       at.set(a.trim);geo.attributes.uniformTrim.setXYZ(i,at.r,at.g,at.b);
       at.set(a.hair);geo.attributes.hairTint.setXYZ(i,at.r,at.g,at.b);
       at.set(a.skin);geo.attributes.skinTint.setXYZ(i,at.r,at.g,at.b);
     }
     if(torch){torch.geometry.attributes.position.needsUpdate=!!k;torch.geometry.attributes.shade.needsUpdate=!!k;spill.instanceColor.needsUpdate=!!k;torch.geometry.setDrawRange(0,k);torch.visible=k>0;spill.visible=k>0;spill.count=k;spill.instanceMatrix.needsUpdate=true}
     shadows.count=shade;
     for(const o of [mesh,street,distant,shadows]){
       o.visible=o.count>0;
       if(!o.visible)continue;
       o.instanceMatrix.needsUpdate=true;
       for(const a of Object.values(o.geometry.attributes))if(a.isInstancedBufferAttribute)a.needsUpdate=true;
     }
   });
 }
 return {person,stroll,start};
}

function tavern(scene,inn,person,time){
 const {x,y,z}=inn.position;
 const pub=layer(scene,"Bow's End • starlight terrace",[x,y,z],inn.rotation.y);
 pub.scale.copy(inn.scale);const w=workshop(pub,'Star-carved terrace'),lamps=[];
 const wood=0x74402a,chair=0xa36943,metal=0x312433,brass=0xb89252;
 for(const d of [-1,1]){
   // Two low decks meet the stair without obstructing the carriage doors.
   w.box(wood,d*12.6,.18,36.47,15.3,.93,13.2);
   for(let j=0;j<17;j++)w.box(j%3?0x9c6341:0x865335,d*12.6,.69,30.31+j*.766,15.2,.2,.727);
   for(let j=0;j<2;j++)w.box(0x8d8171,d*12.6,.15+j*.27,43.7-j*.66,8,.32,.7);
   for(const x0 of [9.3,16]){
     const x1=d*x0,z1=36.8+(x0===16?.8:-.42);
     w.cyl(wood,x1,1.62,z1,.32,.32,1.68);
     w.cyl(chair,x1,2.47,z1,1.73,1.73,.23,12);
     w.band(brass,x1,2.58,z1,1.59,.06,[Math.PI/2,0,0],'metal',12);
     w.cyl(metal,x1,2.89,z1,.19,.21,.56,6);
     w.bead(0xffd578,x1,3.29,z1,.16,.41,.16,0,'lamp');lamps.push([x1,3.36,z1,5,0xffb56a,1.9]);
     for(const e of [-1,1]){
       w.cyl(wood,x1,1.22,z1+e*2.31,.46,.35,1.05);
       w.cyl(chair,x1,1.67,z1+e*2.31,.83,.83,.2,9);
       w.cyl(0xc2a17a,x1+e*.4,2.84,z1+e*1.01,.28,.29,.56);
       w.cyl(0xf4e6d3,x1+e*.4,3.15,z1+e*1.01,.301,.318,.08);
       if(!(d===1&&x0===9.3&&e===-1))person(pub,x1,.79,z1+e*2.31,e>0?Math.PI:0,SEAT,Math.round(x0+3*d+e)%6,2.05);
     }
   }
   for(const a of [29.9,42.8]){
     w.cyl(metal,d*19.9,4.12,a,.183,.15,8.5,7);
     w.bead(0xffe398,d*19.9,8.62,a,.48,.89,.48,0,'lamp',1);
     lamps.push([d*19.9,8.58,a,8,0xffb054,2]);
   }
   for(const y0 of [1.6,2.52])w.box(wood,d*19.92,y0,36.35,.28,.21,12.9);
   for(let i=0;i<12;i++)w.box(wood,d*19.92,1.65,30.59+i, .18,1.83,.18);
   // A suspended string of pierced stars, sagging between iron posts.
   const at=t=>[d*19.9,8.14-Math.sin(Math.PI*t)*1.32,29.9+t*12.9];
   for(let i=0;i<10;i++){
     w.bar(metal,at(i/10),at((i+1)/10),.038);
     if(!(i%2))continue;
     const [px,py,pz]=at(i/10);
     for(let a=0;a<4;a++)w.box(0xffdc81,px,py-.44,pz,.12,1.31,.1,Math.PI*a/4===0?0:[Math.PI*a/4,0,0],'lamp');
     lamps.push([px,py-.44,pz,3.6,0xffaa59,1.55]);
   }
 }
 w.finish();lights(pub,lamps,time,.3,680);
}
export function populate(ctx){
 const {scene,things,anim,time,heightAt,walks,scale,bridge}=ctx;
 const {person,stroll,start}=school(ctx),rnd=rng(53);
 const at=name=>things.find(t=>t.name===name)?.group;
 const cafe=at('Firejolt Cafe'),pub=at("Bow's End Tavern"),commons=at('Archway Commons');
 for(const t of things){
   if(t.group===cafe){t.nearView=23;t.view=137;t.vantage={offset:[-18,17,-9],angle:-1.47,tilt:.313}}
   if(t.group===pub){t.nearView=29;t.view=188;t.vantage={offset:[43,20,-4],angle:1.76,tilt:.34}}
   if(t.group===commons){t.nearView=34;t.view=211;t.vantage={offset:[0,13,-4],angle:.25,tilt:.58}}
 }
 if(cafe){
   for(let i=-2;i<=2;i++)for(const d of [-1,1]){
     const s=coffeeSeat(i,d);
     if(s.occupied)person(cafe,s.x,.767,s.z,s.bearing,s.drinking?SIP:s.reading?READ:SEAT,(i+8+d)%6,2.05);
   }
   // Standing conversations off either end of the terrace.
   for(const d of [-1,1])person(cafe,-15+d*1.15,.78,10+d*.42,-d*1.57-.3,STAND,d>0?2:3,2.01);
   const w=workshop(cafe,'Coffee and curiosities');
   for(const d of [-1,1]){
     w.box(0x693b23,d*17.43,1.04,16.3,1,.76,8);
     for(let j=0;j<18;j++){
       const x=d*(17.48+Math.sin(j*3)*.24),z=12.58+j*.434;
       w.bead(j%2?0x345a38:0x587b4e,x,1.52,z,.55,.51,.47);
       w.bead([0xffb04f,0xf78a84,0xffdbb8][j%3],x,2+rnd()*.38,z,.26,.25,.28);
     }
   }
   w.finish();
   cafe.userData.social=true;
 }
 if(pub)tavern(scene,pub,person,time);
 if(commons){
   for(const d of [-1,1]){
     for(const z of [14,44])person(commons,d*12,1.1,z,-d*Math.PI/2,z===14?READ:SEAT,d===1?1:2,3.42);
     const p1=commons.localToWorld(new T.Vector3(20*d,1.43,-22)),p2=commons.localToWorld(new T.Vector3(37*d,1.43,-22));
     stroll([p1.x,p1.z],[p2.x,p2.z],d>0?0:5,2.55,{ground:p1.y,pace:1});
   }
   for(const [x,z,a] of [[1,74,1.2],[4.7,75,-1.62],[-4,59,.5]])person(commons,x,1.4,z,a,STAND,x>0?0:4,3.62);
 }
 // Follow the actual radial campus paving up to the pools and beyond.
 for(const [wi,path] of walks.entries()){
   const [x,z,x1,z1]=path.pts,dx=(x1-x)*scale,dz=(z1-z)*scale,n=Math.hypot(dx,dz);
   const pos=(along,lateral)=>[x*scale+(dx*along-dz*lateral)/n,z*scale+(dz*along+dx*lateral)/n];
   for(let j=0;j<5;j++){
     const a=wi===0?290:166,b=Math.min(n-32,wi===4?494:wi===2?302:389);
     if(b<=a+30)continue;
     const s=(j-2)*2.19;
     stroll(pos(a,s),pos(b,s),[2,3,4,1,0][wi],2.61,{pace:1.19+.08*rnd(),offset:[.07,.42,.81,.21,.23][j]});
   }
 }
 for(const d of [-1,1]){
   for(const [u,v,r,h] of [[154,-133,154,167],[317,188,317,-155],[82,-155,298,-155],[78,189,299,189]]){
     for(const lane of [-2,2])stroll(world(d*u+(u===r?lane:0),v+(v===h?lane:0)),world(d*r+(u===r?lane:0),h+(v===h?lane:0)),3,2.66,
       {ground:u===317&&u===r?(t,back)=>Math.abs(v+(h-v)*(back?1-t:t))<13?22.84:22.55:22.55,coat:d>0?0xe9ddc8:0x302341,trim:d>0?0xbb803c:0xb371d7});
   }
 }
 for(const lane of [-5,0,5]){
   stroll(world(lane,188),world(lane,307),3,2.96,{ground:22.57});
 }
 // Residents and lamplighters on the deep indigo and pale marble walks.
 for(const side of [-1,1]){
   for(const [j,lane] of [-4.8,-1.7,1.7,4.8].entries()){
     stroll(world(169*side,lane),world(319*side,lane),3,j%2?2.64:2.83,{
       ground:22.84,pace:1.1+.06*j,offset:[.09,.138,.76,.36][j],
       coat:side<0?0x362643:0xcdc9af,trim:side<0?0xbb88ee:0x966133,
       role:j===1?WALK:TORCH,carries:j===1,light:side>0?0xfff1cf:0xbf64ff,range:847});
   }
 }
 const ward=scene.getObjectByName('Silverquill • the divided city');
 if(ward)for(const {u,v,side,kind,yaw} of ward.userData.frontages){
   const a=Math.cos(yaw),b=Math.sin(yaw);
   const actor=(x,y,z,turn,role,k)=>person(ward,u+a*x+b*z,y,v+a*z-b*x,yaw+turn,role,3,k,
     {coat:side<0?0x37264c:0xe2d6c0,trim:side<0?0xb98feb:0x866133,range:490});
   if(kind==='stall'){
     actor(.1,.59,.74,.02,STAND,2.35);
     actor(-2,.14,6.7,Math.PI-.12,STAND,2.44);
     if(side>0)actor(2.61,.14,7.42,Math.PI+.38,STAND,2.66);
   }
   if(kind==='bench'&&rnd()<.73)actor(-.52,.146,.626,.134,READ,2.84);
 }
 // Students change classes on the skybridge, above the common room court.
 const dorm=at('First Year Dorms');
 if(dorm){
   const gangway=(x,z)=>dorm.localToWorld(new T.Vector3(x,18.435,z));
   for(const [j,z] of [20.97,22.87,22.91].entries()){
     const a=gangway(-20.3,z),b=gangway(20.3,z);
     stroll([a.x,a.z],[b.x,b.z],j,1.77,{ground:a.y,pace:1.07,offset:[.13,.63,.71][j]});
   }
   for(const s of [-1,1]){
     person(dorm,s*13.64,.33,4-s*3.76,s===1?0:Math.PI,READ,s===1?4:2,1.31);
     person(dorm,s*1.22,.29,15+s*.18,-s*1.68,STAND,s===1?0:1,1.32);
   }
 }
 const shop=at('Verdant Elixirs');
 if(shop){
   person(shop,6.59,.16,19.54,Math.PI-.31,STAND,4,2.49);
   person(shop,10.42,.16,20.47,-2.54,STAND,1,2.43);
 }
 // Walkers on the upper level of Effigy Row carry their lights above the stone.
 if(bridge){
   const {a,b,y}=bridge,dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
   for(let i=0;i<10;i++){
     const side=(i%4-1.5)*3.54;
     stroll([a[0]-dz*side/len,a[1]+dx*side/len],[b[0]-dz*side/len,b[1]+dx*side/len],0,3.07,
       {ground:y+.533,role:TORCH,offset:[0,.014,.162,.174,.33,.345,.61,.669,.83,.95][i],pace:1.13});
   }
 }
 // The continuing viaduct is a little lower than the engraved bridge.
 // Keep the parties clear of the actual wall and inside the existing paving.
 if(bridge){
   const {a,b,y}=bridge,x=(a[0]+b[0])/2,z=(a[1]+b[1])/2,
      len=Math.hypot(a[0]-b[0],a[1]-b[1]),vx=(a[0]-b[0])/len,vz=(a[1]-b[1])/len;
   const at=(along,across)=>[x+vx*along-vz*across,z+vz*along+vx*across];
   for(const [j,lane] of [-4,-1.78,2.2,4.8,5.9,-2.8].entries())
    stroll(at(-158,lane),at(-251,lane),0,3.13,{ground:y+.053,role:TORCH,offset:[.1,.12,.33,.81,.28,.545][j],pace:1.13});
   const [cx,cz,bx,bz]=walks[4].pts,dx=(bx-cx)*scale,dz=(bz-cz)*scale,n=Math.hypot(dx,dz);
   const place=(d,s)=>[cx*scale+(d*dx-s*dz)/n,cz*scale+(d*dz+s*dx)/n];
   for(const [j,lane] of [-3,0,3,-2,2,-2,1,3].entries()){
     stroll(place(579,lane),place(n-51,lane),0,3.01,{approach:walks[4].approach,role:TORCH,offset:[.024,.036,.054,.32,.34,.69,.7,.732][j],pace:1.19});
   }
 }
 // Fronts of the occupied seating blocks were sampled on the arena's
 // actual stepped tiers. Aisles and the six flag poles stay clear.
 const arena=at('Strixhaven Stadium');
 if(arena)for(const [x,,z] of [[25.03,19.71,44.98],[26.56,19.73,44.16],[28.06,19.67,43.3],[29.54,19.75,42.39],[30.98,19.77,41.43],[25.68,22.3,48.05],[27.32,23.1,47.21],[28.93,23.21,46.32],[30.51,23.22,45.38],[32.05,23.2,44.39],[33.56,23.16,43.35],[46,19.3,25.5],[46.85,20.86,24.03],[47.27,23.96,29.29],[48.25,23.86,27.77],[49.18,23.32,26.23],[51.64,23.24,21.43],[53,18.02,3.36],[53.09,18.03,1.68],[53.12,18.06,0],[53.09,18.02,-1.68],[53,17.9,-3.36],[52.86,17.87,-5.04],[56.25,21.46,-0.89],[56.19,21.44,-2.67],[56.07,21.46,-4.45],[48.4,17.17,-21.01],[47.65,17.41,-22.53],[-47.65,17.11,-22.53],[-48.4,17.18,-21.01],[-50.87,20.4,-23.06],[-51.64,20.42,-21.43],[-52.86,17.93,-5.04],[-53,17.96,-3.36],[-53.09,18.01,-1.68],[-53.12,17.94,0],[-53.09,18.06,1.68],[-53,18.03,3.36],[-56.19,21.47,-2.67],[-56.25,21.49,-0.89],[-56.25,21.55,0.89],[-55.89,22.72,6.22],[-44.15,21.34,28.35],[-48.25,23.85,27.77],[-47.27,23.87,29.29],[-46.24,23.56,30.77],[-45.16,23.22,32.22],[-30.98,19.73,41.43],[-29.54,19.75,42.39],[-28.06,19.78,43.3],[-26.56,19.76,44.16],[-25.03,19.74,44.98],[-25.68,22.35,48.05],[-24.02,22.38,48.84],[-22.33,22.99,49.57]]){
   {
   // the tiers of the stands (stadium-2.glb): twelve, two map units deep and 2.3 high, on rings a little narrower north to south
   const a=Math.atan2(x,z/.95),tier=Math.max(0,Math.min(11,Math.round((Math.hypot(x,z/.95)*1.8-82.6)/2))),r=(82.6+2*tier)/1.8;
   const X=Math.sin(a)*r,Z=Math.cos(a)*r*.95;
   person(arena,X,(29+2.3*tier)/1.8,Z,Math.atan2(-X,-Z),CHEER,x>0?2:0,.93+rnd()*.19,{range:542});
   }
 }
 duet({...ctx,person,perform:DUET,watch:STAND});
 // Finish the inhabited courtyards after the ordinary walkers so existing
 // residents keep their clothes, routes and timing across map revisions.
 const listen=at('Whispertube Tenements'),ink=at('Inkfall Streets');
 const purple={coat:0x32243c,trim:0xc6a2ef};
 if(listen){
   for(const [sign,z] of [[1,35.76],[-1,-29.87]]){
     person(listen,sign*9.47,1.844,z,sign*1.571,WHISPER,3,3.12,{...purple,style:sign===1?1:0,range:329});
   }
 }
 for(const lot of [ink,listen]){
   if(!lot)continue;
   const weight=lot===ink;
   for(const side of [-1,1]){
     const pt=z=>{
        const p=lot.localToWorld(new T.Vector3(1.7*side,0,z));
        return [p.x,p.z];
     };
     const depth=weight?37:46;
     stroll(pt(-depth),pt(depth),3,2.73,{...purple,
       ground:lot.position.y+(weight?2.72:1.94),pace:1.09,offset:side>0?.235:.64,
       carries:side>0,range:489});
   }
 }
 // Keep to the tiled rings between the clipped hedges. The middle
 // ring belongs to the four plinths and the innermost one to the fountain.
 const court=at('Ewfall Guardens');
 if(court){
   const ground=court.position.y+.698*court.scale.x;
   for(const [j,r0] of [35,35,75,75,75,75].entries()){
     const r=r0*court.scale.x,sgn=j<2?-1:1,k=2.46+.117*(j%3);
     const a0=[-.67,2.63,.71,2.35,4.42,5.47][j],pace=2.29/k;
     const forward=sgn*k*pace/r;
     person(null,court.position.x,ground,court.position.z,0,WALK,3,k,{
        range:419,pace,carries:j===1||j===4,
        coat:j%2?0x353354:0xe9dfc5,trim:j%2?0xf2d69e:0x89613c,
        route(t,pos){
          const a=a0+forward*t;
          pos.x+=r*Math.sin(a);pos.z+=r*Math.cos(a);
          return a+sgn*Math.PI*.5;
        }
     });
   }
 }
 start();
}
