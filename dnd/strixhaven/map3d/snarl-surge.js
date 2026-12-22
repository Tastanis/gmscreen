import * as T from 'three';
import {night} from './campus-craft.js';
import {filaments} from './spectator-spells.js?v=snarl-1';

// Once a patrol the Spectator circles the Great Snarl with four eyes fixed on
// it. The knot drinks the beams, swells to twice its size and lets go.
// Everything is a function of the map clock: a pause, a skipped frame or a
// jump in time always lands on the same picture, and nothing is left behind.
const {sin,cos,PI,exp,min,max}=Math,tau=PI*2;
const V=T.Vector3;
const ease=(lo,hi,x)=>T.MathUtils.smoothstep(x,lo,hi);
const pulse=(x,start,rise,fall,end)=>ease(start,rise,x)*(1-ease(fall,end,x));
const fract=x=>x-Math.floor(x);
const chance=n=>fract(sin(n*127.1+11.7)*43758.5453);
const noPick=()=>{};

// Seconds after he joins the circle.
export const burst=33,finish=46;
// The knot has settled and his eyes have let go: this sets off the Axiom
// Pylons, and with them the ward over the Beastward and its eagle.
export const wardCue=42;
// Shared with the Snarl's own strands, mist and field shell.
export const surge={swell:{value:1},heat:{value:0},mist:[]};
export const beamInks=[0xff781b,0xc45aff,0x23ffbf,0x448cff].map(c=>new T.Color(c));
const wild=[0xff4fd8,0x3df5ff,0xb6ff3d,0xffb52e,0x9a5cff,0xff5a3c,0x5effa8,0x6a8bff].map(c=>new T.Color(c));
const pearl=new T.Color(0xf4e8ff);

export function surgeAt(T0){
 const x=T0,after=x-burst;
 const charge=ease(3.6,burst-1.4,x)*(1-ease(burst+.2,burst+5.5,x));
 // The trembling hands over to the burst instead of stopping dead.
 const held=charge*(1-ease(-.4,.42,after));
 let swell=1+.24*held+held*held*(.035*sin(x*7.3)+.022*sin(x*17.9));
 // A held breath, then the whole knot heaves outward and slowly settles.
 swell-=.42*pulse(x,burst-1.35,burst-.42,burst-.4,burst-.1);
 if(after>-.4){
   const up=ease(-.4,.42,after),down=1-ease(1.7,6.4,after);
   swell=T.MathUtils.lerp(swell,1+1.12*down+.13*exp(-after*.8)*sin(after*9),up);
 }
 return {
   focus:pulse(x,.5,3.4,burst+1.4,burst+4.8),
   beams:[0,1,2,3].map(i=>pulse(x,3+.6*i,4.5+.6*i,burst-.05,burst+.4)),
   charge,swell:x<0||x>finish?1:swell,after,
   flash:after<-.12?0:ease(-.12,.05,after)*exp(-max(0,after)*1.25),
   heat:min(1.6,charge*.75+(after<-.12?0:ease(-.12,.05,after)*exp(-max(0,after)*.42)*1.25)),
   on:x>0&&x<finish
 };
}

// Violet, magenta, gold, jade and blue, always in that order.
const palette=`vec3 wildInk(float h){float x=fract(h)*5.;
   vec3 v=vec3(.42,.13,1.),m=vec3(1.,.16,.66),g=vec3(1.,.6,.14),j=vec3(.08,.95,.62),b=vec3(.1,.46,1.);
   vec3 c=mix(v,m,smoothstep(0.,1.,x));c=mix(c,g,smoothstep(1.,2.,x));c=mix(c,j,smoothstep(2.,3.,x));
   c=mix(c,b,smoothstep(3.,4.,x));return mix(c,v,smoothstep(4.,5.,x));}`;

function shellOf(parent,u){
 const m=new T.Mesh(new T.SphereGeometry(1,56,32),new T.ShaderMaterial({
   // The far wall alone reads the same from outside and from within.
   transparent:true,depthWrite:false,side:T.BackSide,blending:T.AdditiveBlending,uniforms:u,
   vertexShader:`varying vec3 vN,vV,vP;void main(){vec4 e=modelViewMatrix*vec4(position,1.);vP=position;
     vN=normalize(normalMatrix*normal);vV=normalize(-e.xyz);gl_Position=projectionMatrix*e;}`,
   fragmentShader:`uniform float power,clock,dark;varying vec3 vN,vV,vP;${palette}
     void main(){float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),3.);
       float w=sin(vP.y*9.+3.*sin(vP.x*5.+clock*2.)+clock*3.);
       f=f*f;if(f<.0015&&w*w<.1)discard;
       vec3 c=wildInk(vP.y*.34+vP.x*.16+.07*w+clock*.1);
       gl_FragColor=vec4(c*(f*2.1+.02+.08*w*w*f)*power*mix(.5,.85,dark),1.);}`}));
 m.name='Wild magic shock';m.raycast=noPick;m.frustumCulled=false;m.renderOrder=6;parent.add(m);return m;
}

// Coloured light thrown on the ground, following the wrung ridges.
function groundLight(parent,u,floor){
 const rings=44,sides=96,reach=235,p=[],uv=[],idx=[];
 for(let j=0;j<=rings;j++)for(let i=0;i<=sides;i++){
   const a=i/sides*tau,r=30+(reach-30)*j/rings,x=r*cos(a),z=r*sin(a);
   p.push(x,floor(x,z)+1.5,z);uv.push(r,a);
   if(i&&j){const h=j*(sides+1)+i;idx.push(h-sides-2,h-1,h,h-sides-2,h,h-sides-1)}
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(p,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);
 const m=new T.Mesh(g,new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
   blending:T.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3,uniforms:u,
   vertexShader:`varying vec2 at;void main(){at=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`uniform float heat,after,clock,dark;varying vec2 at;${palette}
     void main(){
       float r=at.x,a=at.y;
       float arms=.5+.5*sin(a*3.+r*.055-clock*1.7+sin(a*5.-clock));
       float glow=heat*exp(-r/64.)*(.35+.9*arms*arms);
       float wave=0.;
       for(int i=0;i<3;i++){float q=after-float(i)*.62;
         if(q>0.)wave+=exp(-pow((r-q*92.)/(7.+q*5.),2.))*exp(-q*.8);}
       float edge=1.-smoothstep(165.,235.,r);
       // Most of the valley floor is dark at any moment: don't mix ink for it.
       if((glow*.5+wave*.62)*edge<.004)discard;
       vec3 c=wildInk(sin(a*2.+clock*.3)*.16+r*.0042-clock*.09);
       gl_FragColor=vec4(c*(glow*.5+wave*.62)*edge*mix(.28,1.,dark),1.);}`}));
 m.name='Wild light on the ground';m.raycast=noPick;m.renderOrder=2;parent.add(m);return m;
}

// Curtains that wind up out of the knot and hang over the valley after dark.
function aurora(parent,u){
 const n=80,k=5,p=[],idx=[];
 for(let s=0;s<4;s++)for(let j=0;j<=n;j++)for(let l=0;l<=k;l++){
   p.push(j/n,l/k,s);const h=p.length/3-1;
   if(j&&l)idx.push(h-k-2,h-k-1,h,h-k-2,h,h-1);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(idx);
 const m=new T.Mesh(g,new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
   blending:T.AdditiveBlending,uniforms:u,
   vertexShader:`uniform float clock,heat;varying vec3 q;
     void main(){q=position;float v=q.x,a=q.z*1.5708+v*(3.6+.5*q.z)+clock*.42;
       float r=14.+v*(62.+34.*heat)+7.*sin(v*9.-clock*1.6+q.z);
       float tall=(26.+34.*v)*q.y;
       vec3 w=vec3(cos(a)*r,104.+v*(120.+55.*heat)+tall+6.*sin(v*7.+clock+q.z*2.),sin(a)*r);
       gl_Position=projectionMatrix*modelViewMatrix*vec4(w,1.);}`,
   fragmentShader:`uniform float clock,heat,dark;varying vec3 q;${palette}
     void main(){float fold=.5+.5*sin(q.x*46.+3.*sin(q.x*13.-clock*1.3)+q.z*2.);
       float body=pow(max(0.,1.-q.y),1.6)*smoothstep(0.,.08,q.y)*smoothstep(0.,.14,q.x)*(1.-smoothstep(.55,1.,q.x));
       if(body*heat<.006)discard;
       vec3 c=mix(wildInk(.36+.13*q.z+q.x*.35),wildInk(.72+q.x*.3),q.y);
       gl_FragColor=vec4(c*body*(.35+.65*fold)*heat*mix(.1,.62,dark),1.);}`}));
 m.name='Aurora over the Snarl';m.raycast=noPick;m.frustumCulled=false;m.renderOrder=5;parent.add(m);return m;
}

function embers(parent,u){
 const n=760,seed=new Float32Array(n*4),g=new T.BufferGeometry();
 for(let i=0;i<n*4;i++)seed[i]=chance(i*1.37+3);
 g.setAttribute('position',new T.BufferAttribute(new Float32Array(n*3),3));
 g.setAttribute('seed',new T.BufferAttribute(seed,4));
 const m=new T.Points(g,new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:u,
   vertexShader:`attribute vec4 seed;uniform float after,clock,high,dark;varying vec3 tint;${palette}
     void main(){float age=after-seed.x*seed.x*3.4,life=3.+5.*seed.w;
       float az=seed.y*6.2831853+age*.32,up=seed.z*1.75-.45;
       float run=(38.+95.*seed.w*seed.y+24.*seed.z)*(1.-exp(-1.05*max(age,0.)))/1.05;
       vec3 p=vec3(cos(az)*cos(up),sin(up),sin(az)*cos(up))*(12.+run);
       p.y+=100.-1.9*age*age*(.4+seed.z)+3.*sin(age*2.+seed.x*40.);
       vec4 e=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*e;
       float on=step(0.,age)*(1.-smoothstep(life*.45,life,age))*smoothstep(-3.,12.,p.y);
       float size=(1.6+3.6*seed.w*seed.w)*high*projectionMatrix[1][1]/max(1.,-e.z);
       gl_PointSize=clamp(size,1.6,60.);
       tint=wildInk(seed.z+seed.x*.3)*on*(.55+.45*sin(clock*(6.+9.*seed.x)+seed.y*50.))*min(1.,size*.5)*mix(.75,1.3,dark);
       if(on<=0.)gl_Position=vec4(2.,2.,2.,1.);}`,
   fragmentShader:`varying vec3 tint;void main(){float d=length(gl_PointCoord-.5)*2.;float a=max(0.,1.-d);
     gl_FragColor=vec4(tint*(.55*a*a+1.6*pow(a,7.)),1.);}`}));
 m.name='Wild magic embers';m.raycast=noPick;m.frustumCulled=false;m.renderOrder=7;
 m.onBeforeRender=r=>{u.high.value=r.domElement.height};parent.add(m);return m;
}

// Twenty-sided stones, tumbling end over end out of the burst.
function dice(parent,u){
 const m=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.ShaderMaterial({uniforms:u,
   vertexShader:`varying vec3 n,l;void main(){l=normal;n=normalize(normalMatrix*mat3(instanceMatrix)*normal);
     gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
   fragmentShader:`uniform float clock;varying vec3 n,l;${palette}
     void main(){vec3 c=wildInk(dot(l,vec3(.31,.47,.22))+clock*.2);
       gl_FragColor=vec4(c*(.38+.75*max(0.,n.y*.6+n.z*.6)),1.);
       #include <colorspace_fragment>
     }`}),11);
 m.instanceMatrix.setUsage(T.DynamicDrawUsage);m.name='Tumbling dice';m.raycast=noPick;m.frustumCulled=false;
 parent.add(m);return m;
}

export function wildMagic({scene,snarl,heightAt,time,camera}){
 const site=new T.Group();site.name='Wild magic at the Great Snarl';
 site.position.copy(snarl.group.position);scene.add(site);
 const base=site.position,middle=new V(0,100,0),core=base.clone().add(middle);
 const heat=surge.heat,after={value:-1},power={value:0},power2={value:0},high={value:900};
 const shared={clock:time,heat,after,dark:night};
 const shells=[power,power2].map(p=>shellOf(site,{clock:time,power:p,dark:night}));
 const wash=groundLight(site,shared,(x,z)=>heightAt(base.x+x,base.z+z)-base.y);
 const veil=aurora(site,shared),sparksOut=embers(site,{...shared,high}),stones=dice(site,shared);
 const {line,halo,flush}=filaments(site,1300);
 const a=new V(),b=new V(),c=new V(),d=new V(),side=new V(),lift=new V(),dir=new V(),pose=new T.Object3D();
 const up=new V(0,1,0);
 const eyes=[new V(),new V(),new V(),new V()];
 let state=surgeAt(-1);

 function ring(p,r,x,y,ink,weight,n,width,turn=0,ragged=0){
   if(weight<=.002||r<.05)return;
   for(let i=0;i<=n;i++){
     const f=turn+tau*i/n,q=r*(1+ragged*sin(f*7+time.value*5));
     b.copy(p).addScaledVector(x,q*cos(f)).addScaledVector(y,q*sin(f));
     if(i)line(a,b,width,ink,weight);a.copy(b);
   }
 }
 function basis(axis){
   side.crossVectors(up,axis);if(side.lengthSq()<1e-6)side.set(1,0,0);
   side.normalize();lift.crossVectors(axis,side).normalize();
 }
 function beam(eye,i,weight,t){
   const ink=beamInks[i],s=state.swell;
   dir.subVectors(eye,middle).normalize();
   // Each beam bites the knot at its own wandering point.
   d.copy(middle).addScaledVector(dir,(15+3*sin(t*2.3+i))*s);
   d.x+=5*sin(t*1.7+i*2)*s;d.y+=6*cos(t*1.3+i*1.6)*s;d.z+=5*sin(t*1.1+i*2.7)*s;
   const reach=min(1,weight*1.6);c.lerpVectors(eye,d,reach);
   const hot=weight*(1+.5*state.charge)*(.9+.1*sin(t*31+i*2));
   line(eye,c,6.2,ink,hot*.6,0);line(eye,c,2.3,ink,hot*1.35);line(eye,c,.7,pearl,hot*1.5);
   halo(eye,7.4,ink,hot*1.5);
   dir.subVectors(c,eye);const len=dir.length();basis(dir.divideScalar(len||1));
   // Two threads wind about it and bright beads run down it to the Snarl.
   for(const half of [0,PI]){
     a.copy(eye);
     for(let j=1;j<=26;j++){
       const f=j/26,r=(1.2+2.3*state.charge)*sin(f*PI),v=f*17-t*9+half+i;
       b.copy(eye).addScaledVector(dir,len*f).addScaledVector(side,r*cos(v)).addScaledVector(lift,r*sin(v));
       line(a,b,.36,half?pearl:ink,hot*.85);a.copy(b);
     }
   }
   for(let j=0;j<4;j++){
     const f=fract(j/4+t*.85+i*.13);b.copy(eye).addScaledVector(dir,len*f);
     halo(b,3.4,ink,hot*1.4*sin(f*PI));
   }
   if(reach<1)return;
   halo(c,13+6*state.charge,ink,hot*1.2);halo(c,4.5,pearl,hot*1.4);
   for(let j=0;j<9;j++){
     const age=fract(t*1.9+chance(j+i*9)),v=chance(j*3.1+i)*tau+Math.floor(t*1.9+chance(j+i*9))*2.4;
     b.copy(c).addScaledVector(side,cos(v)*age*13).addScaledVector(lift,sin(v)*age*13).addScaledVector(dir,-age*7);
     a.copy(b).lerp(c,.26);line(a,b,.34,ink,hot*(1-age)*1.5);
   }
 }
 function lightning(t){
   const wildness=max(ease(.3,.95,state.charge),state.after>0?1.3*exp(-state.after*.5):0);
   if(wildness<=.02)return;
   for(let i=0;i<9;i++){
     const beat=Math.floor(t*11+i*.37),r=chance(beat*7.7+i*31);
     if(r>.22+.6*wildness)continue;
     const flying=state.after>0&&i>2,az=i<6&&!flying?PI/6+i*PI/3:chance(beat+i*5.1)*tau;
     const far=flying?55+75*chance(beat*1.9+i):26.6,x=cos(az)*far,z=sin(az)*far;
     c.set(x,flying&&i>6?120+80*chance(beat+i):i<6&&!flying?14:heightAt(base.x+x,base.z+z)-base.y+1,z);
     d.set(cos(az),.2,sin(az)).multiplyScalar(17*state.swell).add(middle);
     a.copy(d);const ink=wild[(beat+i)%8],n=10,jag=.09*c.distanceTo(d);
     for(let j=1;j<=n;j++){
       b.lerpVectors(d,c,j/n);
       if(j<n){const h=beat*3.3+i*17+j;b.x+=(chance(h)-.5)*2*jag;b.y+=(chance(h+.4)-.5)*2*jag;b.z+=(chance(h+.8)-.5)*2*jag}
       line(a,b,.95,ink,wildness*1.25);
       a.copy(b);
     }
     halo(c,7,ink,wildness);
   }
 }
 // Motes fall inward while the knot is feeding.
 function inward(t){
   const draw=state.charge*(state.after<0?1:0);if(draw<=.02)return;
   for(let i=0;i<64;i++){
     const f=fract(t*(.22+.12*chance(i))*(1+draw*.25)+chance(i*2.3)),r=(1-f)**1.4*105+14;
     const h=chance(i*5.9),v=i*2.4+f*5.5+t*.2;
     b.set(cos(v)*r,100+(h-.4)*150*(1-f),sin(v)*r);
     const g=max(0,f-.028),q=(1-g)**1.4*105+14,w=i*2.4+g*5.5+t*.2;
     a.set(cos(w)*q,100+(h-.4)*150*(1-g),sin(w)*q);
     line(a,b,.5,wild[i%8],draw*sin(f*PI)*1.15);
   }
 }
 function shafts(t){
   const open=max(.38*ease(.55,1,state.charge)*(state.after<0?1:0),
     state.after>-.1?1.15*exp(-max(0,state.after)*.62):0);
   if(open<=.02)return;
   for(let i=0;i<18;i++){
     const v=i*2.39996+t*.23,y=1-2*(i+.5)/18,r=Math.sqrt(1-y*y),long=(48+70*open)*(.7+.6*chance(i*4.4));
     dir.set(cos(v)*r,y*.9+.12,sin(v)*r).normalize();
     const flick=.65+.35*sin(t*(5+4*chance(i))+i);
     a.copy(middle).addScaledVector(dir,12*state.swell);
     for(let k=0;k<3;k++){
       b.copy(middle).addScaledVector(dir,12*state.swell+long*(k+1)/3);
       line(a,b,5.4-k*1.1,wild[i%8],open*flick*(.62-.19*k),0);a.copy(b);
     }
   }
 }
 // Corkscrewing comets go up in waves, and each ends in a small star.
 function comet(out,i,age){
   const v=i*2.39996+chance(i)*.5,e=.2+1.15*chance(i*3.7),speed=52+52*chance(i*1.9);
   const run=speed*(1-exp(-.62*age))/.62+16,coil=(2+5.5*age)*.9,w=age*(5+4*chance(i*8))+i;
   out.set(cos(v)*cos(e)*run-sin(v)*coil*cos(w),100+sin(e)*run-3.6*age*age+coil*sin(w),
     sin(v)*cos(e)*run+cos(v)*coil*cos(w));
 }
 function comets(){
   if(state.after<=0)return;
   for(let i=0;i<34;i++){
     const age=state.after-(i%6)*.46-chance(i*6.1)*.3,life=2.3+1.5*chance(i*2.9);
     if(age<=0||age>life+1.1)continue;
     const ink=wild[i%8];
     if(age<life){
       const live=ease(0,.12,age)*(1-.4*age/life);comet(a,i,age);
       halo(a,6.5,ink,live*1.5);halo(a,2.1,pearl,live*1.6);
       for(let k=1;k<=11;k++){
         const q=age-k*.058;if(q<0)break;comet(b,i,q);
         line(a,b,1.25*(1-k/13),ink,live*1.35*(1-k/12));a.copy(b);
       }
     }else{
       const q=(age-life)/1.1,size=(9+12*chance(i*7))*(1-(1-q)**3);comet(d,i,life);
       halo(d,17,ink,(1-q)**2*1.5);
       for(let k=0;k<11;k++){
         const y=1-2*(k+.5)/11,r=Math.sqrt(1-y*y),v=k*2.39996+i;
         c.set(cos(v)*r,y,sin(v)*r);b.copy(d).addScaledVector(c,size);b.y-=5*q*q;
         a.copy(b).addScaledVector(c,-size*.34*(1-q));line(a,b,.62,k%3?ink:pearl,(1-q)*1.5);
       }
     }
   }
 }
 function tumble(t){
   const live=state.after>0&&state.after<9;stones.visible=live;if(!live)return;
   for(let i=0;i<stones.count;i++){
     const age=max(0,state.after-.08*i),v=i*2.39996+.7,out=(24+17*chance(i*3))*age*exp(-.1*age)+8;
     const drop=100+(44+16*chance(i*5))*age-14.5*age*age;
     const x=cos(v)*out,z=sin(v)*out,floor=heightAt(base.x+x,base.z+z)-base.y+2.4;
     pose.position.set(x,max(floor,drop),z);
     const spin=drop>floor?age:2.5;pose.rotation.set(spin*(3+i%3),spin*2.3+i,spin*1.7);
     pose.scale.setScalar(3.1*ease(0,.3,age)*(1-ease(6.2,8.4,age)));pose.updateMatrix();stones.setMatrixAt(i,pose.matrix);
   }
   stones.instanceMatrix.needsUpdate=true;
 }
 // `since` is the time since he joined the circle, `corneas` the four small
 // eyes in the world. The site only ever moves, so its own space is an offset.
 function show(since){
   state=surgeAt(since);
   surge.swell.value=state.swell;surge.heat.value=state.on?state.heat:0;after.value=state.on?state.after:-1;
   for(const m of surge.mist)m.scale.setScalar(1+(state.swell-1)*.7);
   site.visible=state.on&&camera.position.y>-300;
   return state;
 }
 function paint(corneas){
   if(!site.visible)return;
   const t=time.value;
   corneas.forEach((p,i)=>eyes[i].copy(p).sub(base));
   [0,.75].forEach((late,i)=>{
     const q=state.after-late,live=q>0&&q<2.3;shells[i].visible=live;
     if(live){shells[i].position.copy(middle);shells[i].scale.setScalar(24+215*(1-exp(-q*1.15)));
       (i?power2:power).value=(exp(-q*1.5)-exp(-3.45))*(i?.8:1.25)}
   });
   wash.visible=heat.value>.01;veil.visible=heat.value>.05;sparksOut.visible=state.after>0;
   tumble(t);
   state.beams.forEach((k,i)=>{if(k>.004)beam(eyes[i],i,k,t)});
   inward(t);lightning(t);shafts(t);comets();
   const s=state.swell;
   halo(middle,62*s,wild[4],.26*heat.value+.5*state.flash);
   halo(middle,34*s,wild[Math.floor(t*3)%8],.2*state.charge+.4*state.flash);
   halo(middle,20*s,pearl,.9*state.flash);
   // Tilted hoops of force race out over the gantries.
   for(let i=0;i<3;i++){
     const q=state.after-.28*i;if(q<=0||q>2.6)continue;
     dir.set(sin(i*2.1)*.42,1,cos(i*2.1)*.42).normalize();basis(dir);
     ring(middle,20+190*(1-exp(-q*1.2)),side,lift,wild[(i*3+1)%8],exp(-q*1.45)*1.7,76,2.1-.4*q,t*.8,.018);
   }
   flush();
 }
 return {show,paint,site,core,get state(){return state}};
}
