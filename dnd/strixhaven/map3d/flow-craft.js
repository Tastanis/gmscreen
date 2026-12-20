import * as T from 'three';
import {tau,night,point} from './campus-craft.js';
import {rng} from './civic-plan.js';

// Gravity arcs, laid as continuous tapered stream surfaces. The highlights run
// from the nozzle to the splash, even when a path curves or falls vertically.
export function streams(parent,paths,time,{r=.18,n=21,colour=0x97e6f4,flare=0xf8ffff,opacity=.86,speed=2.61}={}){
 const p=[],v=[],idx=[],c=[],seg=6;
 for(const [i,s] of paths.entries()){
   const at=typeof s==='function'?s:s.at,rad=s.radius??r;
   const base=p.length/3;
   const normal=point(1,0,0),tangent=point(),side=point();
   const shade=new T.Color(s.tint??colour);
   for(let j=0;j<=n;j++){
     const t=j/n,a=point(...at(t));
     tangent.copy(point(...at(Math.min(t+.002,1)))).sub(point(...at(Math.max(0,t-.002)))).normalize();
     side.crossVectors(tangent,normal);if(side.lengthSq()<.00001)side.crossVectors(tangent,point(0,1,0));
     side.normalize();normal.crossVectors(side,tangent).normalize();
     for(let k=0;k<seg;k++){
       const f=k/seg*tau,w=rad*(1-.27*t+.25*t**9);
       p.push(...a.clone().addScaledVector(side,Math.sin(f)*w).addScaledVector(normal,Math.cos(f)*w).toArray());
       v.push(t,i*.653,k/seg);c.push(shade.r,shade.g,shade.b);
       const h=base+j*seg+k,l=base+j*seg+(k+1)%seg;
       if(j>0)idx.push(h-seg,l-seg,l,h-seg,l,h);
     }
   }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('place',new T.Float32BufferAttribute(v,3));g.setAttribute('tint',new T.Float32BufferAttribute(c,3));g.setIndex(idx);g.computeBoundingSphere();
 const m=new T.ShaderMaterial({transparent:opacity<1,depthWrite:opacity>=1,side:T.DoubleSide,
  uniforms:{uTime:time,shine:{value:new T.Color(flare)},strength:{value:opacity},speed:{value:speed},night},
  vertexShader:`attribute vec3 place,tint;varying vec3 arc,c;
  void main(){c=tint;arc=place;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform float uTime,strength,speed,night;uniform vec3 shine;varying vec3 arc,c;
    void main(){float x=arc.x*5.3+arc.y-uTime*speed;
       float wave=.5+.5*sin(6.283*x+sin(x*3.66)+.74*sin(6.28*arc.z));
       float glow=pow(wave,3.)*.6+.12+.22*sin(6.283*arc.z);
       gl_FragColor=vec4(mix(c,shine,glow)*(.86+night*.15),strength*(.86+.14*wave));
       #include <colorspace_fragment>
    }`});
 m.forceSinglePass=true;
 const jets=new T.Mesh(g,m);jets.raycast=()=>{};jets.renderOrder=2;jets.name='Running water';parent.add(jets);return jets;
}

// A point sprite per particle, deterministic and animated entirely on the GPU.
// motion is local-space velocity, drift and height are in model coordinates.
export function mist(parent,seeds,time,{height=4,spread=1,drift=1,size=1,speed=.37,opacity=.5,lit=0,nightGain=0,sway=1,wide=2250}={}){
 if(!seeds.length)return;
 const g=new T.BufferGeometry(),p=[],c=[],attr=[],random=rng(749);
 for(const [x,y,z,tint,scale=1] of seeds){
   p.push(x,y,z);c.push(...new T.Color(tint).toArray());
   attr.push(random(),scale*(.63+.72*random()),.67+random()*.59,random()*tau);
 }
 g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('shade',new T.Float32BufferAttribute(c,3));g.setAttribute('seed',new T.Float32BufferAttribute(attr,4));
 g.computeBoundingSphere();g.boundingSphere.radius+=Math.abs(height)+Math.abs(drift)+2*spread;
 const m=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:lit?T.AdditiveBlending:T.NormalBlending,
  uniforms:{uTime:time,night,height:{value:height},spread:{value:spread},drift:{value:drift},size:{value:size},speed:{value:speed},
    opacity:{value:opacity},sway:{value:sway},sky:{value:900},wide:{value:wide},extra:{value:nightGain}},
  vertexShader:`attribute vec3 shade;attribute vec4 seed;varying vec4 c;
    uniform float uTime,night,extra,spread,height,drift,sky,size,speed,opacity,sway,wide;
    void main(){
     float f=fract(seed.x+speed*uTime*seed.z),fade=sin(f*3.14159),s=seed.w+sway*f*6.;
     vec3 p=position+vec3(drift*f+spread*(.22+f)*sin(s),height*f*seed.z,spread*(.2+f)*cos(s*.85));
     vec4 v=modelViewMatrix*vec4(p,1.);
     float sz=size*(.55+f*1.32)*seed.y*length(modelMatrix[0].xyz)*sky*projectionMatrix[1][1]/max(.1,-v.z);
     gl_Position=projectionMatrix*v;gl_PointSize=clamp(sz,1.,196.);
     c=vec4(shade,fade*(opacity+extra*night)*min(1.,sz*.55)*(1.-smoothstep(wide*.54,wide,-v.z)));
    }`,
  fragmentShader:`varying vec4 c;void main(){vec2 u=gl_PointCoord-.5;float d=max(0.,1.-4.*dot(u,u));
    gl_FragColor=vec4(c.rgb,c.a*d*d*d);
    #include <colorspace_fragment>
  }`});
 const a=new T.Points(g,m);a.onBeforeRender=r=>{m.uniforms.sky.value=r.domElement.height};
 a.name='Airborne motes';a.raycast=()=>{};a.renderOrder=3;parent.add(a);return a;
}
