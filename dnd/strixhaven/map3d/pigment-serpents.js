import {T,Garden,TAU,sin,cos,lerp,shade,group} from './marsh-craft.js';
import {night} from './campus-craft.js';

const lap=x=>x-Math.floor(x),clamp=t=>Math.max(0,Math.min(1,t));
const pigment=[
 {back:0x072052,scale:0x08679a,shadow:0x091033,belly:0xa7fdf0,crest:0x18dce5,edge:0xffcf74,eye:0xffc131,
  gems:[0x24ffd0,0x46bffa,0x3e66fb,0x23efcc,0x79e2fb,0x1f4abe]},
 {back:0x760f21,scale:0xcb4514,shadow:0x350c32,belly:0xffce73,crest:0xff7f21,edge:0xffdc86,eye:0x52ffd1,
  gems:[0xffcc4a,0xf2373d,0xf78832,0xffda66,0xf64635,0xff9439]}
];
// Paths are loops seen edge-on in places, with a front and a submerged
// return. There is no teleport at the crest or scale-to-zero at the foot.
const paths=[
 [[-9,13,64],[11,32,51],[1,54,48],[16,74,48],[4,96,47],[-8,117,32],[10,139,24],
  [25,136,16],[39,114,30],[32,96,30],[46,72,41],[32,51,45],[17,27,36],[4,8,49],[-7,-4,60],[-15,0,66]],
 [[-35,16,51],[-43,34,44],[-60,55,47],[-53,74,48],[-40,95,36],[-51,111,36],[-32,130,25],
  [-13,121,17],[-17,106,21],[-26,90,27],[-20,72,33],[-28,51,35],[-19,32,41],[-14,13,56],[-22,-3,66],[-32,1,63]]
];
// Use a distance table rather than a parametric step. A bend high on
// the falls travels the full length of the body without stretching it.
function current(k){
 const curve=new T.CatmullRomCurve3(paths[k].map(p=>new T.Vector3(...p)),true);
 curve.arcLengthDivisions=800;
 const n=600,points=curve.getSpacedPoints(n),length=curve.getLength();
 return (out,t,behind)=>{
   const x=lap(t/(k?21.8:18.34)+(k?.053:.036)-behind/length)*n;
   const i=Math.floor(x),f=x-i;
   out.lerpVectors(points[i],points[i+1],f);
   // The travelling muscle wave moves independently of the track.
   const left=points[(i+n-5)%n],right=points[(i+5)%n];
   const l1=points[(i+n-4)%n],r1=points[(i+6)%n];
   const dx=lerp(right.x-left.x,r1.x-l1.x,f),dy=lerp(right.y-left.y,r1.y-l1.y,f);
   const a=t*2.85-behind*.146+k*3;
   const m=clamp((out.y+1)/30)*(.91+.16*sin(.08*behind));
   const d=(sin(a)*3.11+sin(2*a+.21*t)*.57)*m/Math.max(.01,Math.hypot(dx,dy));
   out.x+=d*dy;out.y-=d*dx;out.z+=m*(2.32*cos(a)+sin(t*1.44-.096*behind));
 };
}
function skull(root,c){
 const head=group(root,'Crowned river viper');
 const skin=new Garden(head,'Cheek shields and flared ruff','enamel');
 const eyes=new Garden(head,'Pigment eyes','light');
 // Broad shield-shaped skull, nose and lower jaw, facing +Y.
 function shell(dst,rings){
   dst.patch(18,rings.length-1,(u,v,i,j)=>{
     const [y,w,z,h,color]=rings[j];
     return [w*sin(TAU*u),y,z+h*cos(TAU*u),shade(color,c.shadow,clamp(.34-.4*cos(TAU*u)))];
   });
 }
 shell(skin,[[-2.7,2.7,0,2.47,c.scale],[-.75,4.19,.1,3.41,c.back],[1.58,5.04,.56,3.09,c.scale],
     [4.22,4.44,.31,2.87,c.scale],[6.17,3.25,.03,2.03,c.back],[8.46,3.02,.16,1.69,c.scale],[9.18,1.9,.07,1.02,c.edge],[9.5,.04,.16,.07,c.back]]);
 const jaw=group(head,'Jaw hinge',0,1.37,-1.53);
 const lower=new Garden(jaw,'Lower jaw and tongue','enamel');
 shell(lower,[[-1.5,2.21,0,1.25,c.belly],[1.1,4.05,-.22,1.48,c.scale],[4.9,2.84,-.29,.95,c.belly],[7.38,2.34,.1,.65,c.edge],[7.8,.1,.11,.1,c.back]]);
 lower.oval(0x5b1529,0,4.25,.33,2.42,3.17,.63,0,true);
 for(let j=0;j<4;j++){
   const y=5.31+j*.88;
   skin.cane(shade(c.back,c.scale,.71),[[-1.85,y-.45,1.92],[0,y+.36,2.39-.14*j],[1.85,y-.45,1.92]],.34,.28,6);
 }
 const tongue=group(jaw,'Tongue',0,6.2,.83);
 const taste=new Garden(tongue,'Forked tongue','enamel');
 taste.cane(0xe94e5c,[[0,0,0],[0,2.99,.16],[0,4.17,-.1]],.27,.18,6);
 for(const s of [-1,1]){
   taste.cane(0xff7784,[[0,4.11,-.1],[s*.35,5,-.45],[s*.93,6.23,-.29]],.17,.025,4);
   // Long translucent-looking crests and three spurs sweeping back.
   const tips=[[4.3,2.5,.15],[8.53,-1,1.46],[9.4,-5.41,2.44],[7.32,-8.72,1.84],[4.75,-10.64,.86],[2.6,-8.68,0]];
   skin.patch(tips.length-1,4,(u,v,i)=>{
     const [x,y,z]=tips[i];
     return [s*lerp(2.3,x,v),lerp(-2.88,y,v),lerp(.5,z,v)+sin(v*Math.PI)*1.24,
       shade(c.back,c.crest,v*(.64+.32*sin(i*2.9)))];
   });
   for(const i of [1,2,3,4]){
     const [x,y,z]=tips[i];
     skin.cane(c.edge,[[s*2.31,-1,1.12],[s*x*.72,.49*y,2.74],[s*x,y,z]],.47,.064,6);
   }
   skin.cane(c.edge,[[s*2.35,1.21,2.1],[s*3.36,-2.09,4.12],[s*3.64,-5.18,5.7]],.83,.075,6,7);
   skin.cane(c.shadow,[[s*3.87,1.32,1.54],[s*3.67,4.43,1.34],[s*2.73,7.08,1.04]],1.08,.17,7,7);
   skin.cane(c.scale,[[s*2.0,1.74,2.92],[s*2.73,3.92,2.86],[s*3.3,5.47,2.18]],.81,.49,7);
   skin.cane(c.edge,[[s*1.6,-.8,3.1],[s*2.72,2.95,3.02],[s*3.63,5.33,1.86]],.47,.39,7);
   skin.oval(0x160c25,s*3.52,3.48,1.86,1.35,1.53,1.23,0,true);
   eyes.oval(c.eye,s*3.79,3.79,2.26,1.07,1.13,1.03,0,true);
   skin.oval(0x180a19,s*4.24,4.06,3.05,.37,.91,.47,.24*s,true);
   eyes.oval(0xfffdf0,s*4.49,4.52,3.44,.23);
   skin.oval(c.shadow,s*1.28,8.17,1.51,.48,.68,.22);
   skin.cane(c.belly,[[s*1.85,7.74,-1.06],[s*1.72,7.91,-2.04],[s*1.61,7.49,-2.95]],.46,.03,5);
   skin.cane(c.edge,[[s*4.5,1.37,-.52],[s*3.86,4.71,-1.05],[s*2.62,8.37,-.91]],.35,.16,7);
 }
 skin.gem(c.edge,0,2.5,3.42,1.78,3.38,.89);
 eyes.gem(c.gems[1],0,2.6,3.76,1.14,2.62,.78);
 skin.mount();eyes.mount();lower.mount();taste.mount();
 return {head,move(t){
   const flick=clamp(1.7*sin(1.43*t+.39*sin(t))-.66);
   jaw.rotation.x=-.175-flick*.194+.043*sin(3.67*t);
   tongue.scale.y=.12+.93*flick;tongue.rotation.z=.17*sin(17*t)*flick;
 }};
}

function swimmer(c,radius,length,parent,sample){
 const a=new Garden(parent,'Overlapping scales and pigment scutes','enamel');
 const N=88,n=18,uv=[];
 const r=t=>radius*(.92+.116*sin(14*t)+.036*cos(t*25))
     *(.86+.16*sin(t*Math.PI))*(1-.25*t)*(1-.982*t**4);
 a.patch(n,N,(u,t)=>{
    const phi=u*TAU,cs=cos(phi),w=r(t);
    const band=.5+.5*sin(t*48.5+sin(2*phi)*1.6);
    let color=shade(c.back,c.scale,band*.79);
    if(cs<-.5)color=shade(c.scale,c.belly,(-cs-.5)*2);
    if(Math.abs(cs+.36)<.24)color=shade(c.edge,c.scale,.47+t*.37);
    uv.push(u,t);
    return [w*sin(phi),-t*length,w*.93*cs,color];
 },true);
 // Distinct, gem-bearing segments: only the deposits on the back glow.
 for(let j=0;j<18;j++){
   const a0=(j+.67)/19.2,w=r(a0),y=-length*a0;
   const glint=c.gems[j%c.gems.length];
   a.gem(c.edge,0,y,w*.9,w*.58,w*.77,w*.31);
   a.gem(glint,0,y+.09,w*1.08,w*.49,w*.64,w*.32);
   for(const s of [-1,1]){
     a.patch(3,3,(u,v)=>{
       const q=TAU*(.054+u*.082),b=w*(.963+.12*v);
       return [s*sin(q)*b,y+w*(.68-v*(1.31+.41*sin(u*Math.PI))-.52*u),cos(q)*b,
         shade(c.back,v<.95?c.scale:c.edge,.12+.37*v)];
     });
   }
 }
 // The fin is a continuous folded membrane with individually edged rays.
 for(const s of [-1,1]){
    a.patch(4,14,(v,t)=>{
      const width=(1.02+.42*sin(12*t))*sin(Math.PI*t);
      return [s*(.42+width*v*4),-length*(.865+.134*t),.11+sin(4*t)*v*.93,
         shade(c.crest,c.back,.2+.77*v)];
    });
 }
 const m=a.mount(),g=m.geometry,src=g.attributes.position.array.slice();
 const normal=g.attributes.normal.array;
 const texels=new Float32Array(src.length/3*2);texels.fill(-1);texels.set(uv);
 g.setAttribute('mark',new T.BufferAttribute(texels,2));
 const prior=m.material.onBeforeCompile;
 m.material.metalness=.21;m.material.roughness=.35;
 m.material.onBeforeCompile=function(sh,renderer){
    prior.call(this,sh,renderer);sh.uniforms.dusk=night;
    sh.vertexShader='attribute vec2 mark; varying vec2 scales;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n scales=mark;');
    sh.fragmentShader='uniform float dusk; varying vec2 scales;\n'+sh.fragmentShader.replace('#include <color_fragment>',`
       #include <color_fragment>
       if(scales.x>=0.){
         vec2 q=scales*vec2(9.,38.);
         float k=1.-smoothstep(.18,1.18,length(fwidth(q)));
         float x=fract(q.x+.5*floor(q.y))-.5;
         float rim=abs(fract(q.y+1.6*x*x)-.5);
         float edge=smoothstep(.29,.48,rim);
         diffuseColor.rgb*=1.+k*(.24-.73*edge-.26*abs(x));
         diffuseColor.rgb+=vec3(.21,.16,.08)*k*smoothstep(.27,.49,rim)*max(0.,.5-x);
       }
    `).replace('#include <emissivemap_fragment>',`
       #include <emissivemap_fragment>
       totalEmissiveRadiance+=diffuseColor.rgb*(scales.x<0.?.24+dusk*.41:.11*dusk);
    `);
 };
 m.material.customProgramCacheKey=()=>'pentachrome-scales';
 const dst=g.attributes.position.setUsage(T.DynamicDrawUsage);
 const normals=new T.BufferAttribute(new Float32Array(src.length),3).setUsage(T.DynamicDrawUsage);
 g.setAttribute('normal',normals);g.boundingSphere=new T.Sphere(new T.Vector3(-11,74,35),114);
 const bins=new Uint8Array(src.length/3);
 for(let i=0;i<bins.length;i++)bins[i]=Math.round(clamp(-src[3*i+1]/length)*N);
 const line=Array.from({length:N+11},()=>new T.Vector3());
 const frames=new Float32Array(12*(N+1));
 const b=new T.Vector3(),f=new T.Vector3(),up=new T.Vector3(),matrix=new T.Matrix4();
 const {head,move}=skull(parent,c);head.scale.setScalar(radius/3.62);
 return t=>{
   for(let j=0;j<line.length;j++)sample(line[j],t,(j-5)*length/N);
   for(let j=0;j<=N;j++){
      const p=line[j+5];
      f.subVectors(line[j],line[j+10]).normalize();
      b.set(f.y,-f.x,0).normalize().applyAxisAngle(f,.83*sin(.09*j-1.73*t)+.53*cos(.94*t-j*.032));
      up.crossVectors(b,f);
      if(j===0){
        head.position.copy(p);head.quaternion.setFromRotationMatrix(matrix.makeBasis(b,f,up));
        head.rotateX(.21+.18*sin(1.97*t));head.rotateZ(.25*sin(1.48*t));move(t);
      }
      const o=j*12; p.toArray(frames,o);b.toArray(frames,o+3);
      f.toArray(frames,o+6);up.toArray(frames,o+9);
   }
   const v=dst.array,nn=normals.array;
   for(let i=0,j=0;i<v.length;i+=3,j++){
      const h=bins[j],o=12*h,dy=src[i+1]+h*length/N;
      for(let k=0;k<3;k++){
        const q=o+k,x=frames[q+3],y=frames[q+6],z=frames[q+9];
        v[i+k]=frames[q]+x*src[i]+y*dy+z*src[i+2];
        nn[i+k]=(x*normal[i]+y*normal[i+1]+z*normal[i+2])/127;
      }
   }
   dst.needsUpdate=normals.needsUpdate=true;
 };
}
export function pigments(base,ctx){
 const shoal=group(base,'Pigment serpents');
 const blue=swimmer(pigment[0],3.97,91,shoal,current(0));
 const red=swimmer(pigment[1],3.32,74,shoal,current(1));
 shoal.traverse(o=>{o.raycast=()=>{};o.userData.noShadow=true});
 const at=base.localToWorld(new T.Vector3(-11,72,37));
 function update(t){
   shoal.visible=ctx.camera.position.distanceToSquared(at)<(shoal.visible?1390:1330)**2;
   if(!shoal.visible)return;
   blue(t);red(t);
 }
 update(0);ctx.anim.push(update);
}
