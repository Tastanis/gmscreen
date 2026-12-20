import {night as dusk} from './campus-craft.js';
import {T, Relief, PI, TAU, V, cos, sin, polar, rand, group, detail, cloth, particles, glowTexture, mount, spike, glass, beam, tube, rock2, unitRock} from './prismari-craft.js';

// Each lower funnel has its own fixed foothold, drifting waist, rotation
// and condensed upper lip. Dust, ice, embers and the visible sheath sample
// this same curve in the vertex shader, so debris stays in the updraft.
const vortex=`
  uniform float uTime;
  vec3 gale(vec3 base, float k, float h, float a, float extra){
    float t=uTime*(k<.5?.89:k<1.5?1.17:.79);
    float H=k<.5?249.:k<1.5?213.:185.;
    float envelope=h*(1.-h)*3.45;
    vec2 bend=vec2(sin(h*6.+t*.57+k*3.),cos(h*5.-t*.61+k))*vec2(12.,15.)*envelope;
    bend+=vec2(27.+11.*sin(k*6.+t*.41),12.*cos(k*5.+t*.53))*h;
    float twist=a-5.8*h+mod(t,6.2831853);
    float R=4.4+12.*h+26.*h*h+42.*pow(h,8.)+6.*exp(-h*31.);
    R*=1.+.108*sin(twist*3.)+.053*sin(twist*5.+h*26.);
    R*=k<.5?1.:k<1.5?.92:.8;
    vec2 radial=vec2(cos(a),sin(a))*R*extra;
    return base+vec3(bend.x+radial.x,H*h,bend.y+radial.y);
  }`;
function whirlwinds(root,ctx,origins){
  const p=[],param=[],idx=[],R=27,N=45;
  const dust=[],wind=[],grain=[],r=rand(523);
  origins.forEach((origin,k)=>{
    for(let layer=0;layer<2;layer++){
      const start=p.length/3;
      for(let i=0;i<=N;i++)for(let j=0;j<=R;j++){
        p.push(...origin);
        param.push(i/N,j/R,k,layer);
        if(i&&j){let a=start+i*(R+1)+j;idx.push(a-R-2,a-1,a,a-R-2,a,a-R-1)}
      }
    }
    for(let i=0;i<185;i++){
      dust.push(...origin);wind.push(r(),r()*TAU,k,.63+r()*.86);grain.push(r(),r());
    }
  });
  const veil=cloth(root,'Furygale · wind, cinders and rime',ctx,{position:[p,3],aGale:[param,4]},idx,vortex+`
    attribute vec4 aGale;
    varying vec4 v;
    varying float side,clearance;
    void main(){
      float h=aGale.x,a=aGale.y*6.2831853,k=aGale.z,s=aGale.w;
      vec3 wind=gale(position,k,h,a,.65+s*.56);
      vec4 mv=modelViewMatrix*vec4(wind,1.);
      vec3 n=normalize(mat3(modelViewMatrix)*vec3(cos(a),-.18,sin(a)));
      side=abs(dot(n,normalize(mv.xyz)));
      // The archive is just beyond the fire funnel. When orbiting that
      // entrance the camera can be inside the lower flanks of the gale.
      clearance=smoothstep(34.,98.,-mv.z);
      v=aGale;gl_Position=projectionMatrix*mv;
    }`,
    `uniform sampler2D uGrain;
    uniform float uTime;
    varying vec4 v;varying float side,clearance;uniform float stormNight;
    void main(){
      float h=v.x,k=v.z,s=v.w;
      float t=uTime*(k<.5?.89:k<1.5?1.17:.79);
      float a=v.y-h*.91+t*.158+s*.21;
      vec2 uv=vec2(a,h*1.73-t*.191);
      vec3 n=texture2D(uGrain,uv).rgb;
      vec3 n2=texture2D(uGrain,vec2(a*2.,a*3.+h*2.8-t*.19)+.06*n.gb).rgb;
      float body=n.r*.47+n.g*.21+n2.r*.23+n.b*.09;
      float wisp=sin(6.2831853*(a*3.+n.r*.38+h*1.6-.16*t));
      float heat=smoothstep(.32,.83,body*.82+n2.g*.23+wisp*.18);
      float cord=smoothstep(.53,.92,n2.r*.64+n2.g*.27+n.b*.2);
      float feather=mix(.28,1.,smoothstep(.03,.47,side));
      float fade=(1.-smoothstep(.77,.998,h))*(.53+.47*smoothstep(.0,.08,h));
      float mass=mix(.73+.22*body,smoothstep(.25,.72,body+.118*wisp),s);
      vec3 col;
      if(k<.5) {
        col=mix(vec3(.021,.032,.114),vec3(.44,.78,1.16),heat);
        col+=vec3(.36,.81,1.35)*cord;
      } else if(k<1.5){
        col=mix(vec3(.081,.022,.016),vec3(1.93,.32,.027),heat);
        col+=vec3(2.,.72,.094)*cord;
      }else{
        col=mix(vec3(.04,.029,.084),vec3(.43,.32,.66),heat);
        col+=vec3(.67,.55,.96)*cord;
      }
      col=mix(col,vec3(.044,.055,.094),.84*smoothstep(.6,1.,h));
      float flare=smoothstep(.79,1.,cos(1.12*uTime-1.9*k-3.1*h));
      vec3 flareColor=k<.5?vec3(.16,.59,1.):k<1.5?vec3(1.,.36,.07):vec3(.53,.29,1.);
      col+=stormNight*(.11+.68*flare)*flareColor*(heat*.38+cord+.31*wisp);
      gl_FragColor=vec4(col,clearance*feather*fade*mass*mix(.91,.72,s));
    }`,glowTexture());
  veil.material.uniforms.stormNight=dusk;
  veil.geometry.boundingSphere=new T.Sphere(V(0,135,0),351);
  const embers=particles(root,'Snow and rising sparks',ctx,{position:[dust,3],aWind:[wind,4],aGrain:[grain,2]},vortex+`
    uniform float uScale;
    attribute vec4 aWind;attribute vec2 aGrain;
    varying vec4 v;
    void main(){
      float k=aWind.z, t=uTime*(k<.5?.89:k<1.5?1.17:.79);
      float h=fract(aWind.x+t*(.124+aGrain.x*.11));
      float a=aWind.y+6.6*h-t*(1.6+aGrain.y*1.18);
      vec4 p=modelViewMatrix*vec4(gale(position,k,h,a,aWind.w+sin(h*27.)*.165),1.);
      gl_Position=projectionMatrix*p;
      float sz=(.45+aGrain.y*1.54)*uScale/max(-p.z,1.);
      gl_PointSize=clamp(sz,1.35,14.);
      vec3 c=k<.5?vec3(.55,1.23,2.18):k<1.5?vec3(3.,1.14,.21):vec3(.88,.76,1.83);
      v=vec4(c,sin(h*3.14159)*min(1.,sz*.54)*smoothstep(24.,89.,-p.z));
    }`,`varying vec4 v;void main(){vec2 uv=gl_PointCoord-.5;
      float a=1.-smoothstep(.08,.46,length(uv));gl_FragColor=vec4(v.rgb,a*v.a);}`,[0,135,0],354,{blending:T.AdditiveBlending});
  embers.renderOrder=3;
}
// Billboards sit at different altitudes on a slow shear. Noise in the
// individual lobes breaks up the edges without covering the valley floor.
function cloudBank(root,ctx,y,radius,seed,precip){
  const r=rand(seed),pos=[],corners=[],lobes=[],idx=[];
  const n=precip?29:48;
  for(let j=0;j<n;j++){
    const a=j*2.39996,d=radius*(.19+.83*Math.sqrt(r()));
    const w=radius*(.42+r()*.71),h=w*(.21+r()*.23);
    const alt=y+d*.12+(r()-.5)*radius*.27;
    const x=cos(a)*d,z=sin(a)*d*.82,sh=r(),tone=r();
    for(let i=0;i<4;i++){pos.push(x,alt,z);corners.push(i%2-.5,Math.floor(i/2)-.5);lobes.push(w,h,sh,tone)}
    const start=j*4;idx.push(start,start+1,start+2,start+1,start+3,start+2);
  }
  const cloud=cloth(root,'Banked storm clouds',ctx,{position:[pos,3],corner:[corners,2],lobe:[lobes,4]},idx,
  `uniform float uTime;attribute vec2 corner;attribute vec4 lobe;
    varying vec4 v;varying float alpha;
    void main(){
      vec3 mid=position;
      mid.x+=sin(lobe.z*6.283+uTime*.17)*10.;
      mid.z+=cos(lobe.z*12.+uTime*.151)*9.;
      vec4 mv=modelViewMatrix*vec4(mid,1.);
      vec3 toEye=cameraPosition-(modelMatrix*vec4(mid,1.)).xyz;
      alpha=(1.-smoothstep(.25,.76,normalize(toEye).y)*.84)*smoothstep(22.,159.,-mv.z);
      mv.xy+=corner*lobe.xy;
      gl_Position=projectionMatrix*mv;v=vec4(corner,lobe.zw);
    }`,
  `uniform sampler2D uGrain;uniform float uTime;uniform float storm;uniform float stormNight;
    varying vec4 v;varying float alpha;
    void main(){
      vec2 uv=v.xy*vec2(.61,.42)+v.zw+vec2(uTime*.009,-uTime*.005);
      vec3 roll=texture2D(uGrain,uv).rgb;
      float billow=roll.r*.6+roll.g*.24+roll.b*.16;
      float edge=length(v.xy)*2.+(billow-.5)*.59;
      float cover=1.-smoothstep(.24,1.,edge);
      float rimLight=smoothstep(.21,.93,v.y+billow*.86);
      vec3 night=mix(vec3(.015,.017,.034),vec3(.062,.076,.12),v.w);
      vec3 cloud=mix(night,vec3(.21,.24,.32),rimLight*.87);
      float flash=pow(max(0.,cos(uTime*1.496+1.047)),124.);
      cloud+=vec3(.31,.42,.71)*storm*flash*billow*billow;
      float charge=.16+.71*pow(max(0.,cos(uTime*.593+v.w*1.9)),6.);
      vec3 heat=mix(vec3(.22,.31,.84),vec3(.93,.26,.07),smoothstep(.42,.86,v.z));
      cloud+=stormNight*heat*charge*(1.-rimLight)*.45*(1.-storm*.76);
      gl_FragColor=vec4(cloud,alpha*cover*(.52+.48*billow));
    }`,{...glowTexture(),storm:{value:precip?1:0},stormNight:dusk});
  cloud.geometry.boundingSphere=new T.Sphere(V(0,y,0),radius*1.7);
}
export const vortexOffsets=[[-56,42],[98,-84],[77,105]];
export function furygale(scene,ctx,center){
  const [x,z]=center,y=ctx.heightAt(x,z),root=group(scene,'Furygale',x,y,z);
  const origins=vortexOffsets.map(([dx,dz])=>[dx,ctx.heightAt(x+dx,z+dz)-y-1,dz]);
  stormFootprints(root,ctx,origins);
  whirlwinds(root,ctx,origins);cloudBank(root,ctx,196,193,8631,false);
  for(const [i,p] of origins.entries()){
    const dust=ctx.mist({seed:584+i,n:63,r0:9,r1:43,y0:1,y1:28,size:20,alpha:.16,spin:-1.4,rise:.39,twist:2,col:i===1?[.56,.18,.036]:[.32,.29,.51]});
    dust.position.set(...p);root.add(dust);
  }
}


// Follow each twisted seven-sided profile instead of drawing flat rings
// through the taper. The crown, flash rod and weather vanes meet the stone.
export function spireGallery(g,ctx,x,y,z,h,r,i){
  const root=group(g,'Weather tower '+(i+1),x,y,z,i*1.3);
  const stone=new Relief(root,'Seven-sided slate arcade','rock',{roughness:.55});
  const metal=new Relief(root,'Hammered storm conductors','',{roughness:.39,metalness:.48});
  const blue=glass(root,'Glass insulators',.89,0x59bfff);
  const copper=0xc39156,rim=0x738491,stoneC=0x293247;
  const tier=h*.59,rad=r*.68;
  for(const [rise,scale,mat] of [[-2.2,1.13,stoneC],[0,1.24,0x586070],[h*.045,1.05,stoneC]]){
    stone.drum(mat,0,tier+rise,0,rad*scale,2.45,7,0,.43);
    metal.drum(copper,0,tier+rise+1.35,0,rad*(scale+.02),.55,7,0,.43);
  }
  const tipY=h*.83;
  for(let j=0;j<7;j++){
    const a=j/7*TAU+.43,s=sin(a),c=cos(a);
    const foot=polar(a,1.16*rad,tier+1),upper=polar(a,rad*1.03,tier+.043*h);
    stone.rod(0x48536c,foot,upper,rad*.078,5);
    metal.rod(copper,polar(a,r*.92,h*.34),foot,.45,5);
    metal.rod(0xb79f78,upper,polar(a-.11,r*.32,tipY+2),.42,5);
    const mid=polar(a+.44,rad*.875,tier+.022*h);
    blue.block(0x9bddff,...mid,rad*.28,h*.025,.49,0,a+.44);
    metal.drum(rim,s*rad*1.23,tier+1,c*rad*1.23,.77,4.7,5);
    spike(metal,0xbfae81,polar(a,r*.28,tipY),polar(a,r*.46,h*.93),.97,4);
    const lo=polar(a+.15,r*1.16,.153*h),hi=polar(a,r*.9,h*.342);
    stone.rod(stoneC,lo,hi,1.33,6);
    blue.rod(0x669dcb,hi,polar(a,r*1.12,h*.18),.24,4);
    metal.rod(0x5a7380,polar(a,r*.26,tipY+1),polar(a,r*.24,tipY+3),.72,6);
  }
  metal.drum(rim,0,tipY,0,r*.36,2.5,7);
  blue.drum(0x99dfff,0,tipY+1.7,0,r*.32,1,7);
  blue.gem(0xaeebff,0,h*.955,0,1.92,h*.061,1.92);
  spike(metal,0xc5b293,[0,h*.965,0],[0,h*1.05,0],1.13);
  mount(stone,metal,blue);
}
export function rainStorm(scene,ctx,center,y){
  const root=group(scene,'Rainspires · stationary storm',center[0],y,center[1]);
  cloudBank(root,ctx,288,133,219,true);
  const rain=[],params=[],r=rand(615);
  for(let i=0;i<875;i++){
    const a=r()*TAU,d=118*Math.sqrt(r());
    const x=cos(a)*d,z=sin(a)*d,end=ctx.heightAt(x+center[0],z+center[1])-y;
    const f=r(),speed=r(),len=r();
    rain.push(x,end,z,x,end,z);params.push(f,0,speed,len,f,1,speed,len);
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(rain,3));geo.setAttribute('motion',new T.Float32BufferAttribute(params,4));geo.boundingSphere=new T.Sphere(V(0,114,0),289);
  const lines=new T.LineSegments(geo,new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{uTime:ctx.time},
    vertexShader:`uniform float uTime;attribute vec4 motion;varying float a;
      void main(){float f=fract(motion.x-uTime*(.55+.32*motion.z));
        vec3 p=position; p.y=mix(position.y,282.,f)+motion.y*(3.+8.*motion.w);p.x-=10.*f+motion.y*.51;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        a=(.27-.23*motion.y)*sin(3.14159*f)*(1.-smoothstep(550.,1100.,-mv.z));
        gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`varying float a;void main(){gl_FragColor=vec4(.38,.58,.8,a);}`}));
  lines.name='Windblown rain';lines.raycast=()=>{};root.add(lines);
  ctx.anim.push(()=>{lines.visible=root.position.distanceToSquared(ctx.camera.position)<1350*1350});
}


// Residual arcs travel from the chosen lightning rod to two adjacent
// galleries. A short tail makes the transfer visible after the main flash.
export function spireRelay(parent,ctx,tips){
  const pos=[],attr=[],idx=[];
  const loop=[1,3,4,2];
  for(const [from,to] of [...loop.map(i=>[0,i]),...loop.map((i,j)=>[i,loop[(j+1)%4]])]){
    const p=V(...tips[from]),q=V(...tips[to]);
    for(let i=0;i<=30;i++){
      const t=i/30;
      for(let j=0;j<2;j++){
        const v=p.clone().lerp(q,t);
        v.y+=sin(t*PI)*(from===0?17:24);
        pos.push(...v.toArray());attr.push(t,j*2-1,from,to);
        if(i&&j){const s=pos.length/3-1;idx.push(s-3,s-1,s,s-3,s,s-2)}
      }
    }
  }
  const arc=cloth(parent,'Lightning passed between the weather vanes',ctx,{position:[pos,3],spur:[attr,4]},idx,`
    uniform float uTime;uniform float struck;
    attribute vec4 spur;varying vec2 v;
    void main(){
      float t=spur.x,a=t*3.14159,s=sin(a),q=floor(uTime*17.)*.73+spur.z;
      vec3 p=position;
      p.y+=s*(3.*sin(t*32.+q)+1.43*cos(t*79.+q));
      p.xz+=s*vec2(sin(43.*t-q)+2.3*cos(q+23.*t),2.*cos(39.*t+q)-1.6*cos(68.*t));
      vec4 mv=modelViewMatrix*vec4(p,1.);mv.x+=spur.y*1.72;
      v=vec2(spur.y,max(float(abs(spur.z-struck)<.1),float(abs(spur.w-struck)<.1)));
      gl_Position=projectionMatrix*mv;
    }`,`uniform float surge;varying vec2 v;void main(){
      gl_FragColor=vec4(vec3(.41,1.14,2.72),v.y*surge*(1.-smoothstep(.0,.94,abs(v.x))));
    }`,{struck:{value:0},surge:{value:0}},{blending:T.AdditiveBlending});
  arc.geometry.computeBoundingSphere();arc.geometry.boundingSphere.radius+=10;
  ctx.anim.push(t=>{
    const k=(t+.7)/4.2,n=Math.floor(k),f=(k-n)*4.2;
    arc.visible=f<.74;
    if(!arc.visible)return;
    const h=Math.sin(n*12.9898+.7)*43758.5453;
    arc.material.uniforms.struck.value=Math.floor((h-Math.floor(h))*tips.length);
    arc.material.uniforms.surge.value=Math.min(1,(.74-f)*1.91)*(.65+.34*sin(f*35));
  });
}


// The three drainage lines already exist in the heightfield. Sample the
// centre and banks separately so a lip on one side cannot lift a whole
// sheet away from the cliff. Texture coordinates measure travel time.
export function rainspouts(scene,ctx,paths,S){
  const g=group(scene,'Rainspires • snowmelt gullies');
  const surface=[],param=[],faces=[],spray=[],lifetime=[],fan=[],waves=[],ripple=[];
  const r=rand(5794),ht=ctx.heightAt;
  const roots=new Relief(g,'Water-worn basalt','striated',{roughness:.51});
  for(const path of paths){
    const route=path.pts;
    let prev=null,prevV=0,count=0,clock=0,stop;
    const N=8,start=surface.length/3;
    const emit=(x,z,tx,tz,f)=>{
      const y=ht(x,z),l0=Math.hypot(tx,tz)||1,dx=tx/l0,dz=tz/l0;
      const slope=prev?(prev[1]-y)/Math.max(.01,Math.hypot(x-prev[0],z-prev[2])):.4;
      const steep=Math.min(1,Math.max(0,.5*slope));
      if(prev)clock+=Math.hypot(prev[0]-x,prev[1]-y,prev[2]-z)/(47+55*steep+22*prevV);
      const width=(3.3+f*6.4+1.01*sin(f*47))*(1-.15*steep);
      for(let j=0;j<=N;j++){
        const u=2*j/N-1,Q=u*width,X=x-Q*dz,Z=z+Q*dx;
        const crest=ht(X,Z)+.62+steep*.83;
        surface.push(X,Math.max(crest,y+1.18-.52*u*u+steep*.88),Z);
        param.push(u,clock,steep,Math.min(1,f*16));
        if(j>0&&count>0){
          const k=start+count*(N+1)+j;
          faces.push(k-N-2,k-1,k,k-N-2,k,k-N-1);
        }
      }
      if(count%3===1&&f>.071&&y>3){
        const side=(r()<.5?-1:1)*(width+1.17+r()*1.84),X=x-side*dz,Z=z+side*dx,Y=ht(X,Z);
        const size=1.21+r()*2.95;
        if(Math.abs(y-Y)<9)
          roots.put(unitRock,r()<.34?0x4a435a:0x312e42,X,Y-.52,Z,size,size*(.95+.62*steep),size*.82,r(),r(),r());
      }
      if(y<-.6||f>.99995)stop=[x,z,dx,dz];
      prev=[x,y,z];prevV=steep;count++;
    };
    for(let i=0;i<route.length-2&&!stop;i+=2){
      const x=route[i]*S,z=route[i+1]*S,dx=route[i+2]*S-x,dz=route[i+3]*S-z;
      const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/1.74));
      for(let j=0;j<n&&!stop;j++)emit(x+dx*j/n,z+dz*j/n,dx,dz,(i+2*j/n)/(route.length-2));
    }
    if(!stop)emit(route.at(-2)*S,route.at(-1)*S,(route.at(-2)-route.at(-4))*S,(route.at(-1)-route.at(-3))*S,1);
    const [x,z,dx,dz]=stop;
    for(let i=0;i<125;i++){
      const d=r()*11-5.5,k=r()*8;
      spray.push(x+dx*k-dz*d,.24,z+dz*k+dx*d);
      lifetime.push(r(),r(),r(),r());
    }
    const B=fan.length/3;
    for(let i=0;i<4;i++){
      const u=i%2-.5,v=(i>>1)-.5;
      fan.push(x+dx*(8+v*47)-dz*u*46,.36,z+dz*(8+v*47)+dx*u*46);
      waves.push(u,v);
    }
    ripple.push(B,B+1,B+3,B,B+3,B+2);
  }
  roots.mount();
  const sheet=cloth(g,'Fast water • rain gullies',ctx,{position:[surface,3],drop:[param,4]},faces,
  `attribute vec4 drop;varying vec4 v;void main(){v=drop;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  `uniform sampler2D uGrain;uniform float uTime;varying vec4 v;
    void main(){
      vec2 st=vec2(v.x*.63,v.y*.71-uTime*.71);
      vec3 roll=texture2D(uGrain,st*vec2(.54,1.18)).rgb;
      st.x+=.067*(roll.r-.5)+.13*sin(4.9*v.y+.2*uTime);
      vec3 fine=texture2D(uGrain,st*vec2(2.,.62)+.045*roll.rb).rgb;
      float foam=smoothstep(.39,.87,.46*roll.g+.32*fine.r+.15*fine.b+.3*roll.r-.16+v.z*.1);
      float shimmer=smoothstep(.69,.96,fine.r*.7+fine.g*.27+.18*roll.b);
      float edge=1.-smoothstep(.56,1.,abs(v.x)+.26*(roll.g-.42));
      vec3 col=mix(vec3(.033,.165,.32),vec3(.48,.82,1.09),foam);
      col+=vec3(.49,.68,.79)*shimmer;
      gl_FragColor=vec4(col,edge*(.66+foam*.32)*v.w);
    }`,glowTexture());
  sheet.renderOrder=1;
  const foam=cloth(g,'Rainspires • broken whitewater',ctx,{position:[fan,3],r:[waves,2]},ripple,
  `attribute vec2 r;varying vec2 v;void main(){v=r;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  `uniform float uTime;uniform sampler2D uGrain;varying vec2 v;void main(){
     float d=length(v);vec3 p=texture2D(uGrain,v*1.54-uTime*.067).rgb;
     float roll=.5+.5*sin(56.*d-7.1*uTime+p.r*3.7);
     float w=1.-smoothstep(.07,.49,d+p.g*.044);
     float foam=smoothstep(.46,.85,p.g*.42+.21*roll+p.b*.27+.31*w);
     gl_FragColor=vec4(.51,.84,.99,w*(.17+.78*foam));}`,glowTexture());
  foam.renderOrder=2;
  const centre=new T.Box3().setFromBufferAttribute(foam.geometry.attributes.position).getCenter(V());
  foam.geometry.computeBoundingSphere();
  const drops=particles(g,'Meltwater spray',ctx,{position:[spray,3],seed:[lifetime,4]},
  `uniform float uScale,uTime;attribute vec4 seed;varying vec2 mist;void main(){
     float h=fract(seed.x+uTime*(.34+.36*seed.w));vec3 p=position;
     p.y+=h*(8.+26.*seed.y);p.xz+=h*(seed.zw-.35)*19.;
     vec4 view=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*view;
     float pixel=(.85+14.*seed.z*seed.z)*uScale/max(-view.z,1.);
     gl_PointSize=clamp(pixel,1.,78.);mist=vec2(1.-h,seed.z);
   }`,`varying vec2 mist;void main(){
     float d=2.*length(gl_PointCoord-.5);
     gl_FragColor=vec4(.53,.81,.95,(1.-smoothstep(.03,.96,d))*mist.x*mix(.6,.12,mist.y));}`,
     centre.toArray(),foam.geometry.boundingSphere.radius+54);
  drops.renderOrder=3;
}


// Wind flattens the dust against the ground before it peels up into the
// column. Use the same root and spin as the sheath, including over slopes.
function stormFootprints(root,ctx,origins){
  const r=rand(817),p=[],a=[],ix=[],chips=[],motion=[],facets=[];
  const N=38,M=6;
  origins.forEach(([x,y,z],k)=>{
    const b=p.length/3;
    for(let i=0;i<=N;i++)for(let j=0;j<=M;j++){
      const az=i/N*TAU,u=j/M,rad=2+51*u+u*3*sin(5*az+k);
      const X=x+cos(az)*rad,Z=z+sin(az)*rad;
      const h=ctx.heightAt(root.position.x+X,root.position.z+Z)-root.position.y;
      p.push(X,h+.54+(1-u)*(1-u)*4,Z);a.push(u,i/N,k);
      if(j&&i){const v=b+i*(M+1)+j;ix.push(v-M-2,v-1,v,v-M-2,v,v-M-1)}
    }
    // Sharp silhouettes in the lower quarter. One buffer for all fragments.
    for(let i=0;i<23;i++){
      const phase=r(),angle=r()*TAU,R=1.45+r()*2.88,scale=.62+r()**2*2.3;
      const geo=unitRock.attributes.position;
      for(let j=0;j<geo.count;j++){
        chips.push(x,y,z);
        motion.push(phase,angle,R,k);
        facets.push(geo.getX(j)*scale,geo.getY(j)*scale*.59,geo.getZ(j)*scale*.86);
      }
    }
  });
  const foot=cloth(root,'Wind-swept circles',ctx,{position:[p,3],state:[a,3]},ix,
   `attribute vec3 state;varying vec3 v;void main(){v=state;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   `uniform float uTime;uniform sampler2D uGrain;varying vec3 v;void main(){
      float r=v.x,k=v.z;float f=uTime*(k<.5?.92:k<1.5?1.17:.79);
      float a=v.y-r*.77+f*.21;
      vec3 n=texture2D(uGrain,vec2(a,.61*r+.21*f)).rgb;
      vec3 n2=texture2D(uGrain,vec2(2.*a,2.1*r+.24*f)+.051*n.rg).rgb;
      float dust=smoothstep(.31,.87,.51*n.r+.21*n.g+.17*n2.g+.25*n2.r);
      float ring=(1.-smoothstep(.12,1.,r))*smoothstep(0.,.18,r);
      vec3 colour=k<.5?vec3(.156,.42,.79):k<1.5?vec3(.96,.19,.028):vec3(.29,.18,.54);
      vec3 base=vec3(.019,.012,.028);
      gl_FragColor=vec4(mix(base,colour,dust*dust*(1.-.55*r)),ring*(.26+.69*dust));
   }`,glowTexture());
  foot.geometry.computeBoundingSphere();
  const fragments=cloth(root,'Furygale • angular shale in the updraft',ctx,{position:[chips,3],flow:[motion,4],facet:[facets,3]},null,
    vortex+`attribute vec4 flow;attribute vec3 facet;varying vec3 col;
      void main(){
        float k=flow.w,t=uTime*(k<.5?.89:k<1.5?1.17:.79);
        float u=fract(flow.x+t*.26),a=flow.y+2.*u-2.6*t;
        vec3 centre=gale(position,k,u*.33+.014,a,flow.z*(1.-.48*u));
        vec3 corner=facet*min(1.,sin(3.141593*u)*3.)*smoothstep(18.,74.,-(modelViewMatrix*vec4(centre,1.)).z);
        corner.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*corner.xy;
        corner.xz=mat2(cos(2.*a),sin(2.*a),-sin(2.*a),cos(2.*a))*corner.xz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(centre+corner,1.);
        col=vec3(.026,.021,.052)+(k<.5?vec3(.16,.31,.47):k<1.5?vec3(.61,.14,.013):vec3(.18,.11,.29))*smoothstep(-.22,.85,corner.y);
      }`,`varying vec3 col;void main(){gl_FragColor=vec4(col,1.);}`,{},{transparent:false,depthWrite:true,side:T.FrontSide});
  fragments.geometry.boundingSphere=new T.Sphere(V(0,44,0),231);
}
