import { T, V, TAU, PI, sin,cos,rand,mesh,cloth,glowTexture,particles } from './prismari-craft.js';

// Pointed arches and inset doors. Local +Z is the front of every building.
const profiles=new Map();
export function arch(b,c,x,y,z,w,h,d,rim=0,angle=0){
  const key=[w,h,d,rim].join('/');
  let arch=profiles.get(key);
  if(!arch){
    const s=new T.Shape(),r=w/2,k=h-Math.min(1.23*r,.55*h);
    s.moveTo(-r,0);s.lineTo(-r,k);s.quadraticCurveTo(-r,k+.55*(h-k),0,h);
    s.quadraticCurveTo(r,k+.55*(h-k),r,k);s.lineTo(r,0);
    if(rim){
      const f=r-rim;
      s.lineTo(f,0);s.lineTo(f,k);
      s.quadraticCurveTo(f,k+.5*(h-k-rim),0,h-rim*1.34);
      s.quadraticCurveTo(-f,k+.5*(h-k-rim),-f,k);s.lineTo(-f,0);
    }
    s.closePath();
    arch=new T.ExtrudeGeometry(s,{depth:d,curveSegments:5,bevelEnabled:false}).translate(0,0,-d*.5);
    profiles.set(key,arch);
  }
  b.put(arch,c,x,y,z,1,1,1,0,angle);
}
export function pediment(b,c,x,y,z,w,h,d,angle=0){
  const key=['gable',w,h,d].join('/');
  let geo=profiles.get(key);
  if(!geo){
    const a=new T.Shape();a.moveTo(-w/2,0);a.lineTo(0,h);a.lineTo(w/2,0);a.closePath();
    geo=new T.ExtrudeGeometry(a,{depth:d,curveSegments:1,bevelEnabled:false}).translate(0,0,-d/2);
    profiles.set(key,geo);
  }
  b.put(geo,c,x,y,z,1,1,1,0,angle);
}
export function lathe(b,c,x,y,z,rows,n=24){
  b.put(new T.LatheGeometry(rows.map(([r,h])=>new T.Vector2(r,h)),n),c,x,y,z);
}
// Links follow the tangent of the catenary. Each alternate link is turned
// about that tangent so it actually passes through its neighbour.
export function chain(b,c,p,q,dip,links=18,r=.68){
  const path=t=>V(...p).lerp(V(...q),t).add(V(0,-4*dip*t*(1-t),0));
  const g=new T.TorusGeometry(1,.258,4,8);
  for(let i=0;i<links;i++){
    const a=path(i/links),z=path((i+1)/links),point=a.clone().lerp(z,.5),dir=z.clone().sub(a);
    const len=dir.length(),rot=new T.Quaternion().setFromUnitVectors(V(1,0,0),dir.normalize());
    rot.multiply(new T.Quaternion().setFromAxisAngle(V(1,0,0),i%2?1.43:.14));
    b.put(g,c,...point.toArray(),.63*len,r,r,rot);
  }
}
// A stack of moving, noise-masked tufts. Stacks share a single draw call.
// Each tuple is [x, top, z, height, end width, low colour, high colour].
export function smoke(parent,ctx,stacks,dx=1,dz=0,soot=false){
  const position=[],phase=[],base=[],cap=[],ix=[];
  const count=soot?13:20;
  stacks.forEach(([x,y,z,h,width,c1,c2],k)=>{
    let lo=new T.Color(c1),hi=new T.Color(c2);
    for(let j=count-1;j>=0;j--){
      const a=position.length/3;
      for(const u of [0,1,3,2]){
        position.push(x,y-.44,z);phase.push((j+.01)/count,k*17.55,h,width);
        base.push(...lo.toArray(),(u%2)*2-1);cap.push(...hi.toArray(),u>1?1:-1);
      }
      ix.push(a,a+1,a+2,a,a+2,a+3);
    }
  });
  const f=cloth(parent,'Smoke drawn out by the gale',ctx,{position:[position,3],phase:[phase,4],base:[base,4],cap:[cap,4]},ix,`
    uniform float uTime;uniform vec2 wind;
    attribute vec4 phase,base,cap;
    varying vec4 p; varying vec3 rgb;
    void main(){
      float k=phase.y,t=fract(phase.x+uTime*(.184+.017*sin(k)));
      float t2=t*t,s=t*14.-uTime*1.29+k;
      vec2 drift=wind*(.47*t2+.041*t*sin(s*.52))+.055*t*vec2(cos(s),sin(s*.84+k));
      vec4 ctr=modelViewMatrix*vec4(position+phase.z*vec3(drift.x,t*.94,drift.y),1.);
      float R=phase.w*(.106+pow(t,.72))*(.96+.12*cos(s));
      vec2 q=vec2(base.w,cap.w);
      ctr.xy+=q*R;
      float a=t*4.+k+.41*sin(uTime*.73+k);
      p=vec4(mat2(cos(a),sin(a),-sin(a),cos(a))*q,t,k);
      rgb=mix(base.rgb,cap.rgb,smoothstep(.17,.83,t+.22*sin(s*.7)));
      gl_Position=projectionMatrix*ctr;
    }`,`
    uniform sampler2D uGrain;uniform float uTime,uDensity;varying vec4 p;varying vec3 rgb;
    void main(){
      vec3 n=texture2D(uGrain,p.xy*.32+vec2(.06*p.w+.46*p.z,-.082*uTime)).rgb;
      float a=.54*n.r+.32*n.g+.14*n.b;
      float f=clamp(.79+(a-.51)*1.45-length(p.xy),0.,1.);
      float alpha=f*(1.-smoothstep(.43,.987,p.z))*(.69+.26*a)*smoothstep(.0,.045,p.z);
      float light=.53+.95*a+.21*p.y;
      gl_FragColor=vec4(rgb*light,alpha*uDensity);
    }`,{...glowTexture(),wind:{value:new T.Vector2(dx,dz)},uDensity:{value:1}},{side:T.FrontSide});
  f.geometry.computeBoundingSphere();f.geometry.boundingSphere.radius+=Math.max(...stacks.map(v=>v[3]*1.5));f.renderOrder=4;
  return f;
}
export function flecks(parent,ctx,sources,colour,qty=46,size=1){
  const p=[],a=[],v=[],q=new T.Color(colour),r=rand(269);
  for(const [x,y,z,h,w] of sources)for(let j=0;j<qty;j++){
    p.push(x,y,z);a.push(r(),TAU*r(),h,w);v.push(.16+.188*r(),r(),r());
  }
  const box=new T.Box3().setFromArray(p),H=Math.max(...sources.map(s=>s[3]));
  return particles(parent,'Rising sparks',ctx,{position:[p,3],a:[a,4],v:[v,3]},`
    uniform float uTime,uScale,sz;attribute vec4 a;attribute vec3 v;varying float alpha;
    void main(){
      float t=fract(a.x+uTime*v.x),b=a.y+3.65*t,r=a.w*(.35+v.z+t*.32);
      vec3 shift=vec3(r*sin(b)+.24*t*t*a.z,t*a.z,r*cos(b));
      vec4 mv=modelViewMatrix*vec4(position+shift,1.);
      float pixel=(.29+.9*v.y)*sz*uScale/max(1.,-mv.z);
      gl_Position=projectionMatrix*mv;gl_PointSize=clamp(pixel,1.,11.);
      alpha=sin(3.14159*t)*clamp(pixel,.0,1.);
    }`,`varying float alpha;uniform vec3 rgb;void main(){
      gl_FragColor=vec4(rgb,alpha*(1.-smoothstep(.1,.5,length(gl_PointCoord-.5))));
    }`,box.getCenter(V()).toArray(),box.getSize(V()).length()+H*1.7,
    {blending:T.AdditiveBlending,uniforms:{uTime:ctx.time,uScale:ctx.pixels,sz:{value:size},rgb:{value:q.multiplyScalar(2.3)}}});
}
