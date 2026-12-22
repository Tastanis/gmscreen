import {pigments} from './pigment-serpents.js';
import {pentachrome} from './prismari-show.js';
import {Garden,shade,lerp} from './marsh-craft.js';
import {T, Relief, PI, TAU, V, cos, sin, rand, clamp, group, detail, cloth, particles, glowTexture, mount, spike} from './prismari-craft.js';

// Points are in a frame fixed to the cliff, +Z looking out toward the lower river.
// Rise out of the actual riverbed, bend over the rock ribs, crest the lip and
// disappear beneath the upper river. The curves drive the spray as well.
function courses(H){
  // Several streams well up together from the spring below, flow over
  // separate shelves, then turn back into the high river. Values are
  // distances along the actual cliff, not camera-facing sprite positions.
  const data=[
    [26,.23,[[-21,-5,57],[-24,3,46],[-33,19,42],[-56,37,45],[-65,56,38],[-64,77,33],[-61,106,30],[-48,125,24],[-35,133,17],[-15,H-2,7],[-9,H+3,-3],[-9,H-1,-24]]],
    [19,.17,[[-16,-4,62],[-19,5,44],[-21,22,35],[-31,40,26],[-36,71,24],[-42,90,22],[-36,114,19],[-33,126,17],[-23,140,11],[-10,H+3,-4],[-6,H-2,-25]]],
    [36,.54,[[-12,-5,68],[-12,2,51],[-11,11,41],[-9,32,36],[-13,65,32],[-9,98,27],[-10,116,20],[-8,137,13],[-3,H+4,-4],[-2,H+2,-13],[1,H-4,-34]]],
    [23,.36,[[-6,-4,61],[-4,6,48],[3,29,38],[14,45,33],[18,68,31],[14,93,25],[21,107,17],[21,123,16],[16,140,9],[7,H+4,-1],[3,H-1,-22]]],
    [27,.71,[[-1,-6,62],[2,4,53],[11,21,42],[43,42,41],[52,62,36],[54,77,32],[51,91,29],[47,114,24],[39,126,19],[22,138,16],[10,H+2,2],[7,H-3,-24]]]
  ];
  return data.map(([width,speed,pts],k)=>({width,speed,k,curve:new T.CatmullRomCurve3(pts.map(p=>V(...p)))}));
}
const waterVS=`
  uniform float uTime;
  attribute vec4 course;
  varying vec4 v;
  varying vec3 pos;
  varying float gust;
  void main(){
    v=course;
    float x=v.x,y=v.y,k=v.z,t=uTime*v.w;
    float f=sin(42.*y-t*8.+6.*x)+.41*sin(89.*y-t*15.-11.*x+k);
    float w=sin(y*3.14159);
    vec3 p=position;
    p.z+=w*f*(k<1.5?.52:1.31);
    p.x+=w*(.59*f+.86*sin(21.*y-3.5*t+k));
    gust=f;
    vec4 mv=modelViewMatrix*vec4(p,1.);
    pos=mv.xyz;
    gl_Position=projectionMatrix*mv;
  }`;

const waterFS=`
  uniform float uDusk;
  uniform sampler2D uGrain;
  uniform float uTime;
  varying vec3 pos;
  varying vec4 v;
  varying float gust;
  void main(){
    float x=v.x,y=v.y,k=v.z,t=uTime*v.w;
    float rim=abs(x),crest=smoothstep(.69,.93,y);
    float foot=1.-smoothstep(.062,.23,y);
    vec2 q=vec2(.84*x+.071*sin(y*16.+k)+k*1.31, y*2.74-t*.51);
    vec3 curl=texture2D(uGrain,q*vec2(.43,.82)).rgb;
    vec3 wave=texture2D(uGrain,q*vec2(.71,1.25)+.062*curl.gr).rgb;
    vec2 adv=vec2(.89*x+.079*curl.g+.09*wave.r+k,y*.84-.154*t+.042*curl.r);
    vec3 fiber=texture2D(uGrain,adv).rgb;
    vec3 grit=texture2D(uGrain,q*vec2(1.81,2.3)+.1*wave.gr).rgb;
    float bed=dot(fiber,vec3(.48,.34,.18));
    float flow=dot(wave,vec3(.5,.32,.18));
    float grain=dot(grit,vec3(.48,.34,.18));
    float cap=clamp(crest+foot,0.,1.);
    float veil=1.-smoothstep(.46+.29*wave.g,1.,rim+.14*(grit.r-.5));
    float roll=sin(.5*gust+.64*curl.r+bed*2.);
    float white=smoothstep(.6,.85,grain*.29+flow*.39+bed*.36+.14*cap+.095*gust);
    float rush=smoothstep(.52,.81,bed*.59+curl.r*.18+fiber.g*.25);
    vec3 normal=normalize(cross(dFdx(pos),dFdy(pos)));
    float rimLight=pow(clamp(1.-abs(dot(normal,normalize(pos))),0.,1.),2.);
    float light=smoothstep(.63,.89,grit.r*.57+wave.b*.18+bed*.27);
    vec3 low=vec3(.002,.04,.097),mid=vec3(.004,.106,.229),tint=vec3(.058,.378,.74);
    vec3 froth=vec3(.81,1.,1.15);
    float alpha=.966;
    if(k<.5){
       // Ocher, sienna and clay: heavy eddies with a copper sheen.
       low=vec3(.065,.012,.01);mid=vec3(.32,.079,.024);
       tint=vec3(.81,.348,.084);froth=vec3(1.,.715,.368);
       bed=.58*curl.r+.42*wave.r;
       rush=smoothstep(.49,.91,bed+.1*sin(16.*x+10.*curl.r+y*31.-t*6.));
       white*=.39;light*=.58;
    }else if(k<1.5){
       // Glacial facets, dark blue hollows and milky fracture lines.
       low=vec3(.04,.184,.34);mid=vec3(.21,.54,.78);
       tint=vec3(.51,.91,1.);froth=vec3(.91,1.17,1.32);
       float fracture=abs(fract(17.*y-3.23*t+2.82*x+.33*curl.r)-.5);
       white+=.35*smoothstep(.45,.5,fracture);bed=floor(bed*6.)/6.;
    }else if(k>2.5){
       float billow=clamp(.55*curl.r+.34*flow+.18*wave.g,0.,1.);
       veil*=1.-smoothstep(.61,.96,rim+.23*(1.-billow));
       low=vec3(.11,.175,.246);mid=vec3(.477,.56,.68);
       tint=vec3(.89,.864,.826);froth=vec3(1.1,1.08,.95);
       bed=billow;alpha=.25+.64*billow;
       white=.53*smoothstep(.51,.83,billow);
       if(k>3.5){
         low=vec3(.059,.016,.154);mid=vec3(.219,.118,.45);
         tint=vec3(.51,.37,.797);froth=vec3(.894,.793,1.31);
         alpha*=.98;
       }
    }
    vec3 color=mix(low,mid,smoothstep(.14,.715,bed));
    color=mix(color,tint,.73*rush+.11*flow+.083*rimLight);
    color=mix(color,froth,clamp(.92*white+.45*light+.52*cap*(.35+grain),0.,.97));
    color+=.111*rimLight*froth*roll;
    if(k>3.5){
      // Fine forked discharges within the atomised current.
      float tick=floor(uTime*4.);
      float ripple=.18*sin(31.*y+tick)+.079*sin(99.*y-tick)+.033*sin(y*284.+tick*2.);
      float spark=abs(x-ripple);
      float fork=abs(x-ripple*.64+.23*cos(20.*y)-.27);
      float flash=.12+.88*pow(.5+.5*cos(3.27*uTime+.85*sin(8.2*uTime)),4.);
      color+=vec3(.68,.51,1.28)*flash*(.75*exp(-spark*14.)+.84*exp(-spark*78.)+.61*exp(-fork*57.));
    }
    float ends=smoothstep(.005,.083,y)*(1.-smoothstep(.902,.999,y));
    color=mix(color,color*vec3(.65,.69,.84)+tint*(.11+.346*flow+.158*white),uDusk);
    gl_FragColor=vec4(color,veil*alpha*ends);
  }`;
function risingSheets(base,ctx,falls){
  const xyz=[],q=[],idx=[];
  for(const {curve,width,speed,k} of falls){
    const rows=84,cols=18,start=xyz.length/3;
    for(let i=0;i<=rows;i++){
      const t=i/rows,p=curve.getPointAt(t),tangent=curve.getTangentAt(t);
      const n=V(0,-tangent.z,tangent.y).normalize();
      const side=V().crossVectors(tangent,n).normalize();
      const r=width*(.514+.046*sin(t*PI)+.062*cos(t*22+k)+.026*sin(t*46-k))*(1-.39*t**6);
      for(let j=0;j<=cols;j++){
        const u=j/cols*2-1;
        const relief=r*(.25*(1-u*u)+.053*sin(j*1.67+t*9+k)+.077*cos(j*1.2+t*7));
        const v=p.clone().addScaledVector(n,relief).addScaledVector(side,r*u);
        xyz.push(v.x,v.y,v.z); q.push(u,t,k,speed);
        if(i&&j){const a=start+i*(cols+1)+j;idx.push(a-cols-2,a-cols-1,a,a-cols-2,a,a-1)}
      }
    }
  }
  const sheet=cloth(base,'Five ascending currents',ctx,{position:[xyz,3],course:[q,4]},idx,waterVS,waterFS,glowTexture());
  sheet.renderOrder=2;pentachrome(base,ctx,falls,sheet);
  // Narrow, separated jets curl back into the main body at the crest.
  // The detached spray can be seen in profile when orbiting the cliff.
  const points=[],uv=[],tri=[],rnd=rand(87282);
  for(const {curve,width,k,speed} of falls){
    for(let j=0;j<(k===2?14:7);j++){
      const start=points.length/3,left=j%2?1:-1;
      const span=(k===2?.16:.22)+rnd()*.54,t0=.108+rnd()*(.85-span);
      const drift=left*width*(.19+rnd()*.47),high=rnd()*10+2,sw=rnd()*1.83+.52;
      for(let l=0;l<=32;l++){
        const f=l/32,t=t0+span*f,w=sin(PI*f);
        const p=curve.getPointAt(t),v=curve.getTangentAt(t);
        const n=V(0,-v.z,v.y).normalize(),a=V().crossVectors(v,n).normalize();
        p.addScaledVector(n,(3+high*w)*sin(PI*t)).addScaledVector(a,drift*w+.78*sin(f*9+j));
        for(let i=0;i<3;i++){
          const x=i-1,d=p.clone().addScaledVector(a,x*sw*w).addScaledVector(n,(1-Math.abs(x))*.27*sw);
          points.push(...d.toArray());uv.push(x,f,j+17*k,speed);
          if(l&&i){const z=start+l*3+i;tri.push(z-4,z-3,z,z-4,z,z-1)}
        }
      }
    }
  }
  const fine=detail(base,ctx,'Fine spray',945,72);
  const tendrils=cloth(fine,'Lifting braids of foam',ctx,{position:[points,3],jet:[uv,4]},tri,`
    attribute vec4 jet; varying vec4 v; uniform float uTime;
    void main(){
      v=jet;
      vec3 p=position;
      p.x+=sin(jet.y*3.14159)*sin(16.*jet.y-3.5*uTime*jet.w+jet.z);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,`
    varying vec4 v;uniform sampler2D uGrain;uniform float uTime,uDusk;
    void main(){
      vec3 noise=texture2D(uGrain,vec2(.339*v.z+.049*v.x,v.y-.39*uTime*v.w)).rgb;
      float f=smoothstep(.39,.79,noise.r*.56+noise.g*.33+noise.b*.22);
      float a=sin(v.y*3.14159)*(1.-abs(v.x))*f;
      vec3 light=v.z<16.?vec3(.88,.4,.175):v.z>65.?vec3(.69,.56,1.):vec3(.76,.949,1.);
      gl_FragColor=vec4(light,(.46-.16*uDusk)*a);
    }`,{...glowTexture(),uDusk:sheet.material.uniforms.uDusk});
  tendrils.renderOrder=3;tendrils.raycast=()=>{};
}
function liftSpray(base,ctx,falls,rng){
  const xyz=[],start=[],end=[],tint=[],motion=[];
  const color=[[.95,.55,.22],[.79,1.26,1.51],[.55,1.08,1.35],[.98,1.05,1.12],[.91,.8,1.45]];
  for(const {curve,width,speed,k} of falls){
    // Consume the same seven seed values per droplet as the campus scatter.
    // Replacing these falls must not move another feature further down the map.
    for(let j=0;j<110;j++){
      const t=.056+.78*rng(),span=.062+rng()*.081,p=curve.getPointAt(t),b=curve.getPointAt(t+span);
      const mist=j%5===0||k===3&&j%2===1,offset=(rng()-.5)*width*1.58;
      const phase=rng(),rate=rng(),size=rng(),arc=rng();
      p.x+=offset;b.x+=offset*.86;p.z+=2.8;b.z+=2;
      xyz.push(...p.toArray());end.push(...b.toArray());
      tint.push(...color[k]);motion.push(phase,(.66+rate*.75)*(.8+speed),mist?11+size*17:.44+size*1.55,mist?.137:.74);
      start.push(1.5+arc*5,mist?1:0);
    }
  }
  const spray=particles(base,'Lifted drops, ice and vapor',ctx,{position:[xyz,3],aEnd:[end,3],aColor:[tint,3],aMotion:[motion,4],aArc:[start,2]},`
    uniform float uTime,uScale;
    attribute vec3 aEnd,aColor;attribute vec4 aMotion;attribute vec2 aArc;varying vec4 c;
    void main(){
     float f=fract(aMotion.x+uTime*aMotion.y*(1.-aArc.y*.58));
     float u=sin(f*3.14159);
     vec3 p=mix(position,aEnd,f);p.z+=u*aArc.x;
     p.x+=u*aArc.x*.62*sin(aMotion.x*184.+f*2.);
     vec4 mv=modelViewMatrix*vec4(p,1.);float sz=aMotion.z*uScale/max(1.,-mv.z);
     gl_Position=projectionMatrix*mv;
     gl_PointSize=clamp(sz,1.1,108.);
     c=vec4(aColor,aMotion.w*u*min(1.,sz*.54));
    }`,`varying vec4 c;void main(){
      float d=clamp(1.-length(gl_PointCoord-.5)*2.,0.,1.);
      gl_FragColor=vec4(c.rgb,d*d*c.a);
    }`,[-10,79,18],132,{blending:T.AdditiveBlending});
  spray.renderOrder=4;
}


function ledges(base,ctx){
  const close=detail(base,ctx,'Pigment strata and ice spears',836,66);
  const rock=new Garden(base,'Wet, undercut basalt','stone',true);
  const stairs=new Garden(close,'Exposed mineral strata','stone');
  const moss=new Garden(close,'Trailing mountain moss','flora');
  const mineral=new Relief(base,'Exposed crystals','glacial',{roughness:.17,metalness:.16,emissive:0x0d213b,emissiveIntensity:.38});
  const r=rand(42098),stone=[0x282642,0x37354d,0x494257,0x39324b,0x202336,0x444357];
  const field=([x,y,z])=>{const p=base.localToWorld(V(x,y,z));return ctx.heightAt(p.x,p.z)};
  // The flat back of every shelf sits inside the actual mountain. Build
  // broken strata around the channels, without freestanding spikes.
  for(const s of [-1,1]){
    for(let i=0;i<12;i++){
      const size=12+10*r(),x=-8+s*(46+32*r()+i*1.62),z=6+8*r();
      const bottom=Math.max(3,field([x,0,z+size]) - 7);
      const top=Math.min(148,51+i*5.8+21*r()+(s<0?4:-17)+10*sin(i*.87+s)),height=top-bottom;
      if(height<8)continue;
      const w=(.44+r()*.75)*size,tilt=s*(.09+r()*.25);
      const layers=3+Math.round(height*.042);
      const at=(u,v,dr=0)=>{
        const a=u*PI,fold=sin(a);
        const d=.99+.18*sin(a*6+i)+.09*cos(a*4+v*5)+.14*cos(v*16+a)+dr;
        return [x+w*cos(a)*d+tilt*v*height,
          bottom+v*height+cos(6*a+i)*1.78+sin(11*v+i)*2.83+7.45*cos(a+i),
          -7+fold*(z+size)*d*(1-.18*v)-9*v*v];
      };
      const gray=shade(stone[i%6],0x594765,.26);
      for(let j=0;j<layers;j++){
        const color=shade(gray,stone[(i+3)%6],r()*.7);
        rock.patch(14,3,(u,v,k,n)=>{
          const depth=[-.045,.03,.054,-.045][n];
          return [...at(u,(j+v)/layers,depth),
             shade(color,n===3?0x9e94aa:0x080a17,[.41,.08,.04,.16][n])];
        });
      }
      rock.patch(14,3,(u,v)=>{
        const [xx,yy,zz]=at(u,1,-.045);
        return [xx,yy+5.6*v,lerp(zz,-15,v),shade(0x37304b,top>134?0xcecce4:0x626179,v*.93)];
      });
      for(let j=0;j<15;j++){
        // Anchor each moss bed to a vertex on the seam between layers.
        const u=Math.round(14*(.25+.53*r()))/14,p=at(u,Math.max(1,Math.round(layers*r()))/layers,-.045);
        const b=shade(gray,0x504555,r()*.46);
        stairs.oval(b,...p,2+r()*5,.71+1.44*r(),1.64+r(),u);
        if(j%3||p[2]<8)continue;
        const hue=r()>.5?0x475762:0x29484a;
        for(let l=0;l<4;l++){
          const X=p[0]+(r()-.5)*6,Z=p[2]+r(),L=2.02+r()*6.71;
          moss.oval(hue,X,p[1]+.94,Z,2.13,1.42,1.06);
          moss.cane(hue,[[X,p[1]+1,Z],[X+.46,p[1],Z+1.88],[X-.55,p[1]-L,Z+2.7]],.56,.06,4,4);
        }
      }
      if(i%3!==2){
        const [x,y,z]=at(.46,.95);
        const color=s<0?[0xb26134,0xef9352,0x7c393c]:[0x4865bb,0x725baf,0xa096f6];
        for(let j=0;j<6;j++){
          const xx=x+(r()-.5)*10,h=4+r()*11;
          spike(mineral,color[j%3],[xx,y-2,z-3],[xx+(xx-x)*.91,y+h,z+2.14*r()],.91+r()*1.92);
        }
      }
    }
    for(let i=0;i<68;i++){
      const x=-9+s*(28+r()*66),z=22+r()*46,h=field([x,0,z]);
      if(h<2)continue;
      const size=2.24+5.11*r();
      rock.oval(shade(stone[i%6],0x724f79,r()*.36),x,h-.86,z,size,size*(.47+r()*.44),size*.95,r()*TAU,true);
      if(i%5===0){
         const c=s<0?0x5796bd:0x7361ae;
         for(let j=0;j<4;j++){
            const xx=x+(r()-.5)*7;
            spike(mineral,c,[xx,h-2,z],[xx+(j-2)*1.3,h+size*1.55*r()+1.95,z+1],.86+r());
         }
      }
    }
  }
  for(let j=0;j<60;j++){
    const y=37+r()*86,x=-32-10*sin(y*.022)+(r()-.5)*24,z=13+r()*8;
    const len=2+r()*11;
    spike(mineral,[0x40739c,0x70b5d7,0xbbecf6,0x437e94][j%4],[x,y-8,z-8],[x+r()*4-2,y+len,z+2+3*r()],.58+r()*1.47);
  }
  rock.mount();stairs.mount();moss.mount();mount(mineral);
}
function trough(base,ctx){
  const xyz=[],uv=[],idx=[];
  for(const [x,z,h,r] of [[-13,53,.69,51],[-12,36,.57,25],[-5,-17,147.42,22]]){
    const n=60,off=xyz.length/3;
    for(let j=0;j<=n;j++)for(let k=0;k<2;k++){
      const a=j/n*TAU,length=k*r;
      xyz.push(x+cos(a)*length,h,z+sin(a)*length*.86);
      uv.push(cos(a)*k,sin(a)*k);
      if(k&&j){const v=off+j*2;idx.push(v-2,v-1,v,v,v-1,v+1)}
    }
  }
  const foam=cloth(base,'Curling whitewater',ctx,{position:[xyz,3],uv:[uv,2]},idx,`varying vec2 v;
    void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  `varying vec2 v;uniform float uTime;uniform sampler2D uGrain;
    void main(){float d=length(v),t=uTime*.16;
      vec3 n=texture2D(uGrain,v*.65+vec2(t*.34,t*.14)).rgb;
      float surge=1.-smoothstep(.0,.117,abs(fract(3.87*d+t*1.89+n.r*.53)-.46));
      float a=smoothstep(.22,.82,n.b*.44+n.g*.46+n.r*.13+surge*.31);
      gl_FragColor=vec4(mix(vec3(.048,.31,.36),vec3(.87,1.15,1.26),a),(.64+.31*a)*(1.-smoothstep(.41,.95,d)));}`,glowTexture());
  foam.renderOrder=1;
}
function bow(base,ctx){
  const p=[],uv=[],idx=[];
  for(let i=0;i<=72;i++){
    const u=i/72,a=PI*(.11+u*.78);
    for(let k=0;k<=1;k++){
      const r=87+k*8;p.push(-5+r*cos(a),27+.96*r*sin(a),39+8*sin(a));uv.push(u,k);
      if(k&&i){const a=i*2;idx.push(a-2,a-1,a,a,a-1,a+1)}
    }
  }
  const m=cloth(base,'Prismatic light above the mist',ctx,{position:[p,3],uv:[uv,2]},idx,`varying vec2 v;varying float visibility;
    void main(){v=uv;
      vec3 dir=normalize(cameraPosition-(modelMatrix*vec4(position,1.)).xyz);
      visibility=smoothstep(.54,.96,dot(dir,mat3(modelMatrix)*vec3(0,0,1.)));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  `varying vec2 v;uniform float uTime;varying float visibility;
    void main(){
      vec3 c=.5+.5*cos(6.283*(v.y+vec3(.11,.44,.74)));
      float a=sin(3.14159*v.y)*sin(3.14159*v.x)*(.078+.032*sin(uTime*.92+v.x*5.));
      gl_FragColor=vec4(c,visibility*a);
    }`,{}, {blending:T.AdditiveBlending});
  m.renderOrder=5;
}
export function pentaFalls(g,ctx,origin,face,H,rng){
  const base=group(g,'Penta Falls · rising river',origin[0]-g.position.x,0,origin[1]-g.position.z,Math.atan2(face[0],face[1]));
  const falls=courses(H);
  iceChips(base,ctx,falls[1].curve);
  ledges(base,ctx);trough(base,ctx);risingSheets(base,ctx,falls);liftSpray(base,ctx,falls,rng);bow(base,ctx);pigments(base,ctx);
  for(const [x,y,z,r,n] of [[-14,0,52,31,106],[-47,39,22,15,53],[22,49,26,19,72],[-3,H-4,-7,17,48]]){
    // Fewer overlapping translucent sprites, with the same seed and optical density.
    const density=.64;
    const mist=ctx.mist({n:Math.round(n*density),seed:128+n,r0:r*.28,r1:r,y0:0,y1:r*1.75,rise:.28,spin:.23,size:r*1.11,alpha:.093/density,col:[.58,.74,.86]});
    mist.position.set(x,y,z);base.add(mist);
  }
}


// Slow, hard reflections distinguish the icy branch while the water next
// to it rises faster. Each floe follows the same spline as the sheet.
function iceChips(base,ctx,curve){
  const root=detail(base,ctx,'Chipped ice at the water gate',634,69);
  const n=39,r=rand(3763);
  const shards=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshStandardMaterial({
    roughness:.22,metalness:.12,emissive:0x4a91c9,emissiveIntensity:.52,flatShading:true
  }),n);
  const matrix=new T.Object3D(),p=V();
  const path=Array.from({length:n},(_,i)=>{
    shards.setColorAt(i,new T.Color([0xccefff,0x67bdd7,0x72afe5,0xf0faff][i%4]));
    return [r(),r()*15-7.5,r(),1.09+r()*1.91,r()*TAU];
  });
  shards.name='Frost carried up the fall';shards.boundingSphere=new T.Sphere(V(-16,75,23),118);
  shards.userData.keepSep=shards.userData.noShadow=true;shards.raycast=()=>{};
  shards.instanceMatrix.setUsage(T.DynamicDrawUsage);root.add(shards);
  const update=t=>{
    if(!root.visible)return;
    for(let i=0;i<n;i++){
      const [s,x,flow,size,angle]=path[i],u=(s+t*(.049+flow*.019))%1;
      const r=size*clamp(Math.min(u,1-u)*9);
      curve.getPointAt(.116+u*.76,p);
      p.x+=x+1.39*sin(u*18+t);p.z+=5.15+.6*cos(u*32+i);
      matrix.position.copy(p);matrix.scale.set(.42*r,1.46*r,.42*r);
      matrix.rotation.set(.33*cos(8*u+angle),angle+1.76*t,.37*sin(t+u*21+angle));
      matrix.updateMatrix();shards.setMatrixAt(i,matrix.matrix);
    }
    shards.instanceMatrix.needsUpdate=true;
  };
  update(0);ctx.anim.push(update);
}
