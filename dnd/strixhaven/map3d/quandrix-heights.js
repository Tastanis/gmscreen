import {habitats} from './ward-gardens.js';
import {T,Garden,seed,TAU,pi,sin,cos,lerp,between,shade,closeWork,finish,halos,placeMesh} from './marsh-craft.js';
import {polar,phi,palette as q,quartz} from './quandrix-garden.js';

const tau=TAU,clamp=t=>Math.max(0,Math.min(1,t));
const ease=t=>{t=clamp(t);return t*t*(3-2*t)};

// One connected surface from the trough on the plateau down to the dust
// plume. Its top edge follows the carved channel in the terrain. As the
// grains accelerate the veil thins into separate fingers and then disperses.
function fallingChalk(g,ctx,lip,bottom,mz,ground){
 const pos=[],uv=[],idx=[],nu=32,run=56,drop=34;
 for(let row=0;row<=run+drop;row++){
   const v=row/run,t=Math.max(0,(row-run)/drop),z=lerp(mz-12,lip-12,Math.min(v,1));
   const centre=9.8*sin((z-mz)/36.4);
   for(let j=0;j<=nu;j++){
     const a=j/nu,u=a*2-1,w=12.44+1.54*cos(z*.139)+1.77*sin(Math.min(v,1)*7.62);
     const x=centre+w*u;
     const level=ground(x,z)+.96+.43*sin(a*12.5)+.27*cos(v*31.41+a*20);
     const fall=23.9*t+15.2*t*t;
     const X=x+u*17.62*t*t+t*(1.61+1.87*sin(t*7+u*8));
     const Z=z+fall+(1.45*cos(u*15.34)+3*u*u)*t;
     const Y=lerp(level,bottom-1,t*t)+t*1.89*sin(24*u+3*t);
     pos.push(X,Y,Z);uv.push(a,row<run?v:1+t);
     const k=pos.length/3-1;
     if(row&&j)idx.push(k-2-nu,k-1,k,k-2-nu,k,k-1-nu);
   }
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);
 const mat=new T.ShaderMaterial({uniforms:{uChalk:ctx.time},side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
  vertexShader:`
   uniform float uChalk;
   varying vec2 st;
   void main(){
     st=uv;vec3 p=position;
     float down=smoothstep(1.,2.,st.y);
     p.x+=down*(1.88*sin(18.*st.x+st.y*8.-uChalk*1.6)+1.17*cos(29.*st.x+uChalk*.68));
     p.z+=down*1.56*sin(st.x*16.+st.y*10.-uChalk);
     gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
   }`,
  fragmentShader:`varying vec2 st; uniform float uChalk;
    float hash21(vec2 p){
       vec3 p3=fract(p.xyx*.1031);
       p3+=dot(p3,p3.yzx+33.33);
       return fract((p3.x+p3.y)*p3.z);
    }
    float dust(vec2 p){
       vec2 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);
       return mix(mix(hash21(a),hash21(a+vec2(1.,0.)),f.x),
                  mix(hash21(a+vec2(0.,1.)),hash21(a+vec2(1.)),f.x),f.y);
    }
    void main(){
      float fall=clamp(st.y-1.,0.,1.);
      float t=st.y*7.-uChalk*1.46;
      float x=st.x+.023*sin(st.y*13.+uChalk*.99+st.x*16.);
      float broad=dust(vec2(x*11.,t*.52)),fine=dust(vec2(x*59.,t*3.1));
      float grains=dust(vec2(x*147.,t*15.31));
      float cuts=.56*broad+.31*fine+.13*grains;
      float edge=min(st.x,1.-st.x)+.194*(broad-.64);
      float rim=smoothstep(.013,.159,edge)*smoothstep(.0,.102,st.y);
      float opacity=rim*mix(.93,.67,fall)*(1.-smoothstep(.69+.15*cuts,.99,fall));
      opacity*=smoothstep(.025+.36*fall,.51+.22*fall,cuts);
      if(opacity<.009)discard;
      vec3 colour=mix(vec3(.55,.635,.695),vec3(1.18,1.09,.91),clamp(.22+cuts,0.,1.));
      gl_FragColor=vec4(colour,opacity);
    }`});
 const m=placeMesh(g,geo,mat,'The chalk river',false);m.renderOrder=1;
}

// Fine lines of chalk curl outward in a seven-armed fan. Each side of the
// pattern is sampled separately, including where the slope changes direction.
function signs(m,ground,z,rnd){
 for(let i=0;i<7;i++){
   const a=-1.14+i*.38,l=47+9*sin(i*phi)+3*rnd(),r=7.5+3.81*rnd(),b=i%2?-1:1;
   const c=[sin(a)*l,z+20+cos(a)*l];
   const track=t=>{
     const angle=a+pi+b*(.36+.64*t)*t*t*10.51;
     const r0=r*Math.pow(1-t,.77);
     return [c[0]+r0*sin(angle),c[1]+r0*cos(angle)];
   };
   const K=track(0),P=[sin(a)*3.4,z+20+3.4*cos(a)];
   for(const n of [0,1]){
     const point=t=>{
       if(t>=.44)return track((t-.44)/.56);
       const w=t/.44,v=w*(1+.876*(1-w)),off=sin(v*pi)*b*3.82*(1-v);
       return [lerp(P[0],K[0],v)+cos(a)*off,lerp(P[1],K[1],v)-sin(a)*off];
     };
     if(!n)for(let i=0;i<95;i++){
       const t=rnd(),[x,d]=point(t),l=(1-t)*4.1+.4,X=x+(rnd()-.5)*l*1.81,Z=d+(rnd()-.5)*l*1.81;
       const r=(.14+.34*rnd())*(1.13-t);
       m.patch(1,1,(u,v)=>[X+r*(u-.5),ground(X,Z)+.64,Z+r*(v-.5),0xebead3],true);
     }
     m.patch(2,78,(u,t)=>{
       const [x,y]=point(t),[nx,ny]=point(Math.min(1,t+.005)),[px,py]=point(Math.max(0,t-.005));
       const len=Math.hypot(nx-px,ny-py)||1,w=(2*u-1)*(n?.13:1.07)*(1-.92*t)+n*(2.51-1.51*t);
       const a=x+(ny-py)/len*w,d=y-(nx-px)/len*w;
       return [a,ground(a,d)+.643,d,n?0xe8e2c7:u===.5?0xfff8df:0xd2cfb7];
     },true);
   }
 }
}

export function chalkfall(g,ctx,mz,lip,top,bot){
 const rnd=seed(1315),near=closeWork(g,ctx,641),
       ledge=new Garden(g,'Strata of the chalk mesa','stone',true),
       fine=new Garden(near,'Powder tracery','flora'),gauges=new Garden(g,'Reading stones','stone'),
       lamp=new Garden(g,'Prediction marks','light'),spots=[];
 const ground=(x,z)=>ctx.heightAt(g.position.x+x,g.position.z+z);
 // Sample the most forward point on each contour. The mesa doubles
 // back on itself on both sides and its upper shelf overhangs the lip.
 // The first and last rows extend into the existing ground mesh.
 const count=134,cols=[],limit=106;
 for(let i=0;i<=count;i++){
   const x=(i/count*2-1)*limit;
   const foot=ground(x,lip+47),profile=[];
   let z=lip+42;
   for(let k=0;k<=16;k++){
     const y=lerp(foot+4,top-6,k/16);
     while(z>lip-111&&ground(x,z)<y)z-=.93;
     const front=z+clamp((ground(x,z)-y)/Math.max(.05,ground(x,z)-ground(x,z+.93)))*.93;
     profile.push(front);
   }
   const sides=ease((limit-Math.abs(x))/15);
   const notch=1-ease((Math.abs(x+3)-7)/13);
   const upper=profile[16];
   for(let k=0;k<16;k++)profile[k]=Math.min(profile[k],upper+7+1.16*(16-k));
   const height=ground(x,upper-6.15)+.62-1.73*rnd();
   const rise=sin(x*.15)*1.45+cos(x*.044)*1.91;
   const split=.83*cos(x*1.7)+1.26*sin(x*.61)+rnd()*1.42;
   const tint=.076+.09*cos(x*.55)+.22*rnd();
   const stone=(t,push,tone,sharp)=>{
     let y=lerp(foot-6.6,height,t)+4*t*(1-t)*(rise+sharp*split*.64);
     const k=clamp((y-foot-4)/(top-foot-10))*16,b=Math.min(15,Math.floor(k));
     const depth=lerp(profile[b],profile[b+1],k-b);
     const d=push+4.26-1.68*t+split+1.21*sin(9*t+1.3*x);
     let zz=depth+lerp(-5,d,sides);
     const veil=notch*ease(t/.16);
     zz=lerp(zz,Math.min(zz,lip-4+23*(1-t)),veil);
     if(t<.27)y=lerp(Math.min(foot-6.6,ground(x,zz)-6.6),y,ease(t/.27));
     if(t===1&&push<0){zz=upper-6.61;y=ground(x,zz)-.97}
     return [x,y,zz,shade(tone,0x718790,tint+.09*sharp)];
   };
   cols.push(stone);
   if(i%2&&sides>.27&&notch<.93){
     const lo=stone(.13,2,0,0),r=2.13+rnd()*4.29;
     const d=lo[2]+rnd()*6.34;
     ledge.oval(shade(q.paper,0x98a99e,.22+.42*rnd()),x,ground(x,d)-1.24,d,r*1.24,r*.81,r,i*phi);
     if(rnd()>.64){
       const up=stone(.991,.45,0,0);
       fine.oval(0x586549,x,up[1]-.31,up[2]-.9,3.48,1.47,2.6,i*phi);
       for(let j=0;j<3;j++){
         const p=stone(.989,1,0,0),b=stone(.852+.09*rnd(),2.1,0,0);
         fine.cane(j===1?0x54723b:0x738746,[p,[p[0]+.84*j,p[1]-1.03,p[2]+2.16],b],.76,.13,4,4);
       }
     }
   }
 }
 const layers=[
  [0,1,0x626e6d],[.144,1.8,0x969e92],[.223,.08,0xbebcad],[.31,1,0xadafa8],
  [.324,-.24,0x717571],[.333,.51,0x90988f],[.359,.87,0xe9e7d3],
  [.536,.27,0xd8d7c3],[.547,-.11,0xa1a799],[.561,.85,0xc3c1ad],
  [.65,.05,0xd2d2c1],[.772,1.47,0xf2ead4],[.786,.57,0x81837d],
  [.801,1.1,0xacb4a6],[.833,1.9,0xece0c5],[.934,1.29,0xe0dcc5],
  [.989,.57,0xfff2d8],[1,-.31,0x908d6b]
 ];
 ledge.patch(count,layers.length-1,(u,v,i,j)=>cols[i](...layers[j],.44+sin(j*.41)));
 for(let i=0;i<9;i++){
   const t=-1.2+i*.3,x=sin(t)*100,z=lip+54+cos(t)*82,y=ground(x,z),h=(i===4?12:6.84)+1.78*cos(t*6);
   const a=-pi*.5+Math.atan2(z-lip-43,-x);
   const b=gauges.at(x,y,z,a),l=lamp.at(x,y,z,a);
   b.cap(q.stone,0,.48,0,3.84,3.35,8,.88);
   b.post(q.gold,0,2.13,0,3.21,.58,8);
   b.cap(q.paper,0,1+h*.5,0,2.22,h,6,.69);
   b.post(q.edge,0,1+h,0,2.16,.61,6);
   b.wheel(q.gold,0,h+2.37,0,1.43,.31,13);
   l.gem(q.aqua,0,h+2.37,0,.68,1.11,.61);
   for(const s of [-1,1])for(let j=0;j<5;j++)b.block(q.edge,0,2.81+j*h*.134,s*1.73,j%2?1.22:2.23,.24,.34);
   spots.push([x,y+h+2.56,z,6.71,q.aqua,.36]);
 }
 signs(fine,ground,lip,rnd);
 fallingChalk(g,ctx,lip,bot,mz,ground);
 finish(near,ledge,fine,gauges,lamp);halos(g,'Chalk readers',spots,ctx.scale,1);
}

// Only the strip over each steep bank is usable. In particular, the larger
// of the two frogs lands with its toes just 6.7 units outside this radius.
export function beastward(g,ctx,BK,S,lvl){
 const rnd=seed(1118),near=closeWork(g,ctx,705);
 habitats(g,near,ctx,BK,S,lvl);
 const wall=new Garden(g,'Paddock walls','stone',true),
       rail=new Garden(g,'Split chestnut rails','wood'),
       dial=new Garden(g,'Weather stones','stone',true),
       lit=new Garden(g,'Weather glass','light'),
       leaf=new Garden(near,'Cascading ivy','flora'),
       fine=new Garden(near,'Wind dials and paddock gates','wood'),
       pennant=new Garden(g,'Wind ribbons','flora');
 const cloth=[],spots=[];
 const seasons=[
    [0x738a83,0x778e65,0xb7cdbf,0x9eecea], // damp lower band
    [0x9b794b,0xa39143,0xfdd17f,0xffd15e], // dry meadow
    [0x486569,0x39604d,0x74bcb0,0x81d6e6], // cold mist
    [0x8d8470,0x8c954c,0xebe0af,0xffb96a], // airy
    [0x526654,0x57753d,0xaabe78,0xc3f487]
 ];
 for(let j=1;j<=5;j++){
   const R=(80-12.8*j)*BK*S-2.5,y=lvl(j),low=lvl(j-1);
   const [c,moss,bright,glow]=seasons[j-1];
   const groups=2+Math.floor(R/32),n=groups*5,step=tau/n,shift=.91*j-.37;
   const xyz=(a,dy,dr)=>polar(a,R+dr,y+dy);
   const top=shade(c,0xf2daa7,.32),basalt=shade(0x253032,c,.35);
   // A battered wall and a cap of staggered slabs return into the slope.
   // The weathered base follows the curve without bridging the paddocks.
   const levels=[[low-y-1,6.04,basalt],[-9.6,6.07,basalt],[-8.8,5.98,c],[-5.2,5.06,c],[-4.8,4.92,basalt],[-4.3,4.95,c],[-1.7,4.11,c],[-1.5,4.47,basalt],[-.5,4.5,top],[.15,4.22,top],[.31,1.73,moss],[-.76,-.31,moss]];
   wall.patch(n*3,levels.length-1,(u,v,i,k)=>{
      const [dy,dr,color]=levels[k];
      const a=shift+tau*u,w=Math.cos(a*17+j)+.51*sin(a*36);
      return [...xyz(a,dy+.29*w,dr+.173*w),shade(color,basalt,.13+.11*sin(1.72*k+w))];
   });
   // Replace the floating hoop with two rails following the posts exactly.
   const offsets=Array.from({length:n},()=>.35*rnd());
   for(let i=0;i<n;i++){
     const a=shift+step*i,d=offsets[i],b=a+step;
     const foot=xyz(a,-.47,.89),end=xyz(a,4.71+d,.89);
     const wood=shade(0x4b332b,0xa9895b,.14+.34*rnd());
     rail.beam(wood,foot,end,.86,.92);
     for(const h of [1.9,3.88]){
       rail.beam(h>3?0x966a42:0x503724,xyz(a,d+h,.89),xyz(b,offsets[(i+1)%n]+h,.89),.62,.58);
     }
     const L=R*step;
     if(i%5===2){
       for(const s of [0,1]){
         fine.beam(0xac7545,xyz(a,.88+3*s,1.25),xyz(b,3.88-3*s,1.25),.44,.43);
       }
       const A=dial.at(...xyz((a+b)/2,2.6,.87),a+step*.5);
       A.block(q.gold,0,0,.79,1.65,1.65,.44,pi/4);
       A.block(q.ink,0,0,.99,1.31,1.31,.36,pi/4);
     }
     if(i%5!==0){
       fine.block(0xd2bc80,...xyz(a,4.44+d,.89),1.04,.34,1.02,0,a);
       const [x,yy,z]=xyz(a,-4.44,3.61);
       wall.block(shade(c,top,rnd()*.6),x,yy,z,1.84,10.67,2.94,0,a);
       wall.block(top,x,y+.74,z,2.52,1.23,3.52,0,a);
       if(i%2!==0||j===3){
         const r=j===2?.63:j===3?1.12:.91;
         for(let k=0;k<4;k++){
           const u=a+(k-1.5)*2.04/R,h=3.65+6.87*rnd();
           const color=shade(moss,j===2?0xd9b758:0x81a355,rnd()*.57);
           const root=xyz(u,.34,3.54),tip=xyz(u+(rnd()-.5)*.055,-r*h,5.89);
           leaf.oval(color,...root,r*2.2,r*1.33,r*1.9,u);
           if(j===2&&k%2===0)leaf.fern(root,3.72,rnd,6,u);
           else {
             const middle=xyz(u,-2.3,5.74);
             leaf.cane(color,[root,xyz(u,-.46,5.67),middle,tip],.58,.095,4,3);
             for(let k=0;k<3;k++){
               const p=between(middle,tip,k*.33);
               leaf.gem(shade(color,bright,.082),...p,1.22-k*.21,1.65,.51,u);
             }
           }
         }
       }
       continue;
     }
     // Carved stones control the weather. The glass between the twin
     // horns matches the climate of this paddock.
     const rr=R+2.63,post=dial.at(...polar(a,rr,y),a);
     const gold=fine.at(...polar(a,rr,y),a),light=lit.at(...polar(a,rr,y),a);
     const H=j===5?6.8:10.61;
     post.block(basalt,0,-4.52,0,6.34,12.36,4.52);
     post.block(top,0,1.13,0,6.77,1.26,5.14);
     post.cap(c,0,H*.5+.68,0,3.25,H,6,.53);
     post.post(q.gold,0,H*.72,0,2.44,.63,6);
     post.post(q.ink,0,H+.49,0,2.22,.91,6);
     post.post(q.gold,0,H+1.04,0,2.39,.48,6);
     const Y=H+3.33;
     for(const s of [-1,1]){
       post.beam(q.gold,[s*1.22,H,0],[s*2.91,Y-.13,0],.68);
       post.beam(bright,[s*2.9,Y-.13,0],[s*2.04,Y+2.39,0],.45);
     }
     gold.wheel(q.gold,0,Y,0,2.11,.21,14);
     light.gem(glow,0,Y,0,1.11,1.93,1.18);
     gold.block(q.gold,0,-3.62,2.29,3.2,3.2,.28,pi/4);
     gold.block(q.ink,0,-3.62,2.48,2.82,2.82,.28,pi/4);
     light.gem(bright,0,-3.62,2.68,.64,1.11,.16);
     spots.push([...polar(a,rr,y+Y),7.04,glow,.34]);
     if(j===2||j===4){
       const len=Math.min(L*.91,13);
       pennant.patch(9,2,(u,v)=>{
         const h=Y+1.51-u*3+cos(u*4.5)*.48-(v-.5)*(2.67-1.55*u);
         cloth.push(u,a);
         return [...xyz(a+(1.93+len*u)/R,h,2.65+.82*sin(4.1*u)*u),v===.5?j===4?q.jade:0xa3452a:bright];
       });
     }
   }
 }
 pennant.material.onBeforeCompile=s=>{
   s.uniforms.clock=ctx.time;
   s.vertexShader='uniform float clock;attribute vec2 sail;\n'+s.vertexShader.replace('#include <begin_vertex>',`
     #include <begin_vertex>
     float wave=sin(clock*2.58-sail.x*7.8+sail.y*4.36);
     transformed+=sail.x*vec3(sin(sail.y)*wave*1.25,.89*cos(clock*3.62-sail.x*8.),cos(sail.y)*wave*1.25);
   `);
 };
 pennant.material.customProgramCacheKey=()=>'paddock-wind-v1';
 const mesh=pennant.mount();mesh.geometry.setAttribute('sail',new T.Float32BufferAttribute(cloth,2));
 finish(near,wall,rail,dial,lit,leaf,fine);
 halos(g,'Small weather halos',spots,ctx.scale,.76);
}

// Tint the original soil only at these two sites. Work in the vertex
// stage, before the shared detail textures and lighting, so this adds no
// draw calls, does not paint over the hex marks and leaves the cache intact.
export function highlandSoil(mat,beast,chalk){
 const prior=mat.onBeforeCompile;
 const origin=new T.Vector4(...beast,...chalk);
 mat.onBeforeCompile=function(shader,renderer){
   prior.call(this,shader,renderer);
   shader.uniforms.highlandCenters={value:origin};
   shader.vertexShader='uniform vec4 highlandCenters;\n'+shader.vertexShader.replace('#include <color_vertex>',`
     #include <color_vertex>
     #ifdef USE_COLOR
       vec2 offset=position.xz-highlandCenters.xy;
       if(abs(offset.x)<175. && abs(offset.y)<175.){
         float r=length(offset);
         float band=(173.6-r)/27.776;
         float meadow=clamp(normal.y,0.,1.)*smoothstep(0.,.42,band);
         float level=floor(band+.13);
         vec3 grass=vColor.rgb;
         if(level==0.) grass*=vec3(.81,1.,1.31);
         if(level==1.) grass=grass*vec3(1.81,1.11,.91)+vec3(.079,.017,.0);
         if(level==2.) grass*=vec3(.68,.95,1.48);
         if(level==3.) grass=grass*vec3(1.25,1.11,.83)+vec3(.019,.01,0.);
         if(level==4.) grass*=vec3(.86,1.01,.94);
         float hoof=1.-smoothstep(.038,.197,abs(fract(band)-.48));
         float worn=hoof*meadow*(1.-smoothstep(4.53,4.92,band));
         vColor.rgb=mix(vColor.rgb,grass,meadow);
         vColor.rgb=mix(vColor.rgb,vec3(.28,.172,.084),worn*(level==1.?.34:.115));
       }
       vec2 drop=position.xz-highlandCenters.zw;
       if(abs(drop.x)<130. && abs(drop.y+22.)<82.){
         float width=1.-smoothstep(79.,127.,abs(drop.x));
         float wall=width*(1.-smoothstep(.5,.94,normal.y));
         float edge=smoothstep(26.,59.,position.y)*(1.-smoothstep(72.,82.,abs(drop.y+22.)));
         vColor.rgb=mix(vColor.rgb,vec3(.50,.533,.49),wall*edge*.77);
       }
     #endif
   `);
 };
}
