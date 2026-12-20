import {pentachrome} from './prismari-show.js';
import {T, Relief, PI, TAU, V, cos, sin, rand, clamp, unitRock, rock2, group, detail, cloth, particles, glowTexture, mount, spike} from './prismari-craft.js';

// Points are in a frame fixed to the cliff, +Z looking out toward the lower river.
// Rise out of the actual riverbed, bend over the rock ribs, crest the lip and
// disappear beneath the upper river. The curves drive the spray as well.
function courses(H){
  const data=[
    [-26,-48,-59,-48,-8,18,.24], // suspended clay
    [-19,-27,-36,-30,-4,15,.21], // ice
    [-12, -6, -6,-11,-2,27,.60], // water
    [ -6, 12, 16, 14, 0,21,.47], // steam
    [  0, 26, 43, 36, 5,18,.85], // charged spray
  ];
  return data.map(([start,low,wide,head,end,width,speed],k)=>{
    const shift=sin(1.8*k)*5.5,side=Math.abs(k-2);
    const controls=[
      [start-2,-3,65+shift],[start,1,50+shift],[start,6,40+shift],
      [low*.67+start*.33,17+shift*.3,32+side*3],[low,37+shift,24+side*3+(k===0?6:0)],
      [wide-(k===4?-6:0),65+shift,20+shift*.5+(k===0?12:0)],[wide*.91+sin(k*2.1)*4.1,93+shift,18+shift*.4+(k===0?8:0)],
      [head,115+shift,14+shift*.7],[end*1.45+.21*head,H-4,5+side*2],
      [end,H+3,-4+side*.5],[end-2,H+1,-15],[end-1,H-4,-32]
    ];
    const curve=new T.CatmullRomCurve3(controls.map(p=>V(...p)));
    return {curve,width,speed,k};
  });
}
const waterVS=`
  uniform float uTime;
  attribute vec4 course;
  varying vec4 v;
  varying float edge;
  void main(){
    v=course;
    float x=course.x,y=course.y,t=uTime*course.w;
    float wave=sin(y*38.-t*7.+x*6.)*.44+sin(y*68.-t*11.-x*11.+course.z)*.23;
    vec3 p=position;
    float air=sin(y*3.14159);
    p.z+=wave*air;
    p.x+=air*(wave*.51+sin(t*3.+y*19.+course.z)*.69);
    edge=abs(x);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`;

const waterFS=`
  uniform float uDusk;
  uniform sampler2D uGrain;
  uniform float uTime;
  varying vec4 v;
  varying float edge;
  void main(){
    float x=v.x,y=v.y,k=v.z,t=uTime*v.w;
    vec2 q=vec2(x*.55+k+.09*sin(12.*y+k),y*2.7-t*.62);
    vec3 wash=texture2D(uGrain,vec2(q.x*.52,q.y*.64)).rgb;
    vec3 swirl=texture2D(uGrain,q*vec2(1.04,.89)+.045*wash.rg).rgb;
    vec3 fiber=texture2D(uGrain,vec2(x*.73+.048*swirl.r+.03*wash.g+k,y*.82-t*.196)).rgb;
    float flow=dot(fiber,vec3(.48,.33,.19));float noise=dot(wash,vec3(.6,.25,.15));
    float outer=1.-smoothstep(.16+.52*swirl.r,1.,edge);
    float foam=smoothstep(.56,.85,flow*.62+noise*.26+swirl.g*.29);
    float jet=1.-smoothstep(.18,.54,abs(y-.54));
    float plume=smoothstep(.55,.88,noise+swirl.g*.19);
    float shoal=.79*smoothstep(.72,.98,y)+.85*(1.-smoothstep(.02,.25,y));
    float glint=smoothstep(.68,.92,fiber.g*.37+fiber.b*.27+fiber.r*.36);
    vec3 dark=vec3(.007,.05,.194),light=vec3(.106,.58,1.05),frost=vec3(.67,1.16,1.41);
    float alpha=.899;
    if(k<.5){
      dark=vec3(.079,.034,.019);light=vec3(.39,.159,.059);frost=vec3(.92,.64,.33);
    }else if(k<1.5){
      dark=vec3(.066,.23,.33);light=vec3(.52,.84,.93);frost=vec3(1.07,1.23,1.49);
      float facet=abs(fract(y*25.-t*6.2+x*1.43+.14*wash.r)-.5);
      flow=floor(flow*7.)/7.;foam=mix(foam,.22+.78*smoothstep(.31,.49,facet),.44);
    }else if(k>2.5&&k<3.5){
      dark=vec3(.18,.26,.33);light=vec3(.7,.84,.91);frost=vec3(1.17,1.09,1.02);
      flow=noise;alpha=.12+.51*noise;
    }else if(k>3.5){
      dark=vec3(.061,.036,.18);light=vec3(.32,.22,.66);frost=vec3(.84,.74,1.27);
      alpha=.37+.29*noise;
    }
    if(k<.5||k>3.5)alpha*=.54+.57*smoothstep(.26,.69,noise+swirl.r*.12);
    float grain=smoothstep(.17,.82,flow+.08*swirl.b);
    vec3 color=mix(dark,light,grain*.79);
    color=mix(color,frost,min(1.,foam*.482+glint*.665+shoal*(plume*.55+.28)));
    if(k>3.5){
      float tt=floor(uTime*6.);
      float discharge=smoothstep(.21,.96,sin(uTime*3.4+sin(uTime*7.)));
      float offset=.15*sin(y*38.+tt)+.1*sin(y*102.+tt*8.)+.04*sin(y*321.+tt*3.);
      float stroke=abs(x-offset);
      color+=vec3(.9,.69,1.5)*(.23+discharge*1.43)*(.38*exp(-stroke*6.)+.9*exp(-stroke*56.));
    }
    float ends=smoothstep(.005,.097,y)*(1.-smoothstep(.915,.999,y));
    vec3 duskHue=k<.5?vec3(.86,.23,.042):k<1.5?vec3(.38,.67,1.):k<2.5?vec3(.061,.62,1.):k<3.5?vec3(.48,.74,1.):vec3(.67,.26,1.);
    float bowLight=smoothstep(.45,.83,noise+.22*grain-.14*sin(y*28.-t*7.));
    color=mix(color,color*vec3(.62,.72,.87)+duskHue*(.083+.33*bowLight+.12*foam),uDusk);
    gl_FragColor=vec4(color,outer*alpha*ends);
  }`;
function risingSheets(base,ctx,falls){
  const xyz=[],q=[],idx=[];
  for(const {curve,width,speed,k} of falls){
    const rows=72,cols=10,start=xyz.length/3;
    for(let i=0;i<=rows;i++){
      const t=i/rows,p=curve.getPointAt(t),tangent=curve.getTangentAt(t);
      const n=V(0,-tangent.z,tangent.y).normalize();
      const side=V().crossVectors(tangent,n).normalize();
      const r=width*(.46+.223*sin(PI*t)+.094*cos(t*22+k)+.036*sin(t*46-k))*(1-.41*t*t);
      for(let j=0;j<=cols;j++){
        const u=j/cols*2-1;
        const relief=r*(.22*(1-u*u)+.056*sin(j*2.29+t*9+k)+.095*cos(j*1.2+t*7));
        const v=p.clone().addScaledVector(n,relief).addScaledVector(side,r*u);
        xyz.push(v.x,v.y,v.z); q.push(u,t,k,speed);
        if(i&&j){const a=start+i*(cols+1)+j;idx.push(a-cols-2,a-cols-1,a,a-cols-2,a,a-1)}
      }
    }
  }
  const sheet=cloth(base,'Five ascending currents',ctx,{position:[xyz,3],course:[q,4]},idx,waterVS,waterFS,glowTexture());
  sheet.renderOrder=2;pentachrome(base,ctx,falls,sheet);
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
      tint.push(...color[k]);motion.push(phase,(.66+rate*.75)*(.8+speed),mist?11+size*17:.44+size*1.55,mist?.173:.81);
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
  const rock=new Relief(base,'Basalt ribs under the falls','striated',{roughness:.71});
  const close=detail(base,ctx,'Pigment strata and ice spears',720,66);
  const strata=new Relief(close,'Polished shale and malachite','rock',{roughness:.58});
  const glass=new Relief(close,'Clear blue ice','glacial',{roughness:.13,metalness:.14,emissive:0x154c67,emissiveIntensity:.44});
  const r=rand(42098),stone=[0x333346,0x343445,0x454359,0x494555,0x222938,0x444754];
  const rib=new T.CylinderGeometry(.88,1.07,1,7,1).toNonIndexed();rib.computeVertexNormals();
  for(const side of [-1,1]){
    for(let i=0;i<5;i++){
      const x=side*(14+13.85*i)-6,d=6-r()*7,top=39+i*20+r()*24+side*5.8;
      for(let j=0;j<4;j++){
        const y=top*(1-.155*j)+r()*4,xx=x+side*(j-1)*4,z=d+4.51*j-(i>2?3:0);
        const radius=7+r()*6,h=y+8;rock.put(rib,stone[(j+i)%6],xx,y-h*.5,z,radius,h,radius,.024,r()*.53,(r()-.5)*.14);
        for(let l=0;l<3;l++)strata.put(unitRock,stone[(j+i+l)%6],xx+r()*4-2,y+r()*2-1,z+radius*.08,radius*(.42+r()*.67),1+r()*2,radius*.76,.06,r()*4,.085);
        if(j>0&&i>0)for(let m=0;m<6;m++){
          const a=r()*PI,ht=1.4+r()*3.9;
          strata.put(unitRock,[0x386064,0x57705e,0x435651,0x677553][m%4],xx+cos(a)*radius*.66,y+1+r()*2,z+sin(a)*radius*.6,ht,ht*.65,ht*.91,0,a);
        }
      }
    }
    for(let i=0;i<21;i++){
      const x=side*(34+r()*54)-7,h=33+(Math.abs(x)*1.16)+r()*21,z=8+r()*7;
      rock.put(rock2,stone[i%6],x,h*.397,z-9,9+r()*7,h*.56,9+r()*7,.07,1.4*r(),side*-.17);
      rock.put(unitRock,stone[(i+2)%6],x,h*.53,z+3,8,.24*h,7,-.16,r()*2,0);
      const k=sin(i*422.3+side);
      for(let j=0;j<4;j++){
        const level=15+(j+.15)*h*.169+k*8,xx=x+j*3*k;
        strata.put(unitRock,stone[(i+j)%6],xx,level,z+6,4+2*k,7+3*sin(i+j),4.72,.031*j,k,.3*k);
        if(k>.36)strata.put(unitRock,j%2?0x426767:0x52756e,xx,level+3,z+9,2+2*k,2,3,.53*j,k,.6*k);
      }
    }
    for(let i=0;i<33;i++){
      const x=side*(19+r()*55)-12,z=19+r()*38;
      const v=V(x,0,z);base.localToWorld(v);
      const h=ctx.heightAt(v.x,v.z),rr=2.3+r()*6;
      rock.put(unitRock,stone[i%6],x,h-.15,z,rr,rr*(.58+r()*.76),rr,.1,r()*6,.23);
    }
  }
  for(let j=0;j<38;j++){
    const y=33+r()*76,x=-22-13*sin(y*.029)-r()*8,z=22+r()*6;
    const len=3+r()*12;
    spike(glass,[0x4588a2,0x77bed4,0x98d2e4,0x437e94][j%4],[x,y-10,z-15],[x+r()*5-2,y+len*.69,z-2+r()*5],.74+r()*1.82);
  }
  mount(rock,strata,glass);
}
function trough(base,ctx){
  const xyz=[],uv=[],idx=[];
  for(const [x,z,h,r] of [[-13,58,.69,47],[-12,35,.57,25],[-5,-17,147.42,22]]){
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
function pigments(base,ctx,falls){
  const close=detail(base,ctx,'Pigment serpents',520,72);
  const count=16,geo=new T.SphereGeometry(1,8,5),tint=new T.Color();
  const m=new T.InstancedMesh(geo,new T.MeshStandardMaterial({roughness:.23,metalness:.24,emissive:0x271928,emissiveIntensity:.49}),count*2);
  m.name='Two serpents swimming against the rise';m.userData.noShadow=m.userData.keepSep=true;
  m.boundingSphere=new T.Sphere(V(-5,76,19),112);close.add(m);
  const o=new T.Object3D(),a=V(),b=V(),axis=V(0,0,1);
  for(let k=0;k<2;k++)for(let j=0;j<count;j++){
    tint.setHex((k?[0xc16642,0xef9c38,0x8f302b,0xffca70]:[0x08628c,0x20dee3,0x174999,0xd5ffef])[j%4]);
    m.setColorAt(k*count+j,tint);
  }
  const step=t=>{
    if(!close.visible)return;
    for(const k of [0,1]){
      const f=(t*.072+k*.56)%1,curve=falls[k?0:2].curve;
      for(let j=0;j<count;j++){
        const u=clamp(.13+f*.76-j*.0055);
        curve.getPointAt(u,a);
        a.x+=sin(u*37-t*4.4)*2.7;a.z+=6.5+cos(u*28-t*2)*1.2;
        o.position.copy(a);
        if(j)o.quaternion.setFromUnitVectors(axis,b.sub(a).normalize());
        else o.quaternion.setFromUnitVectors(axis,curve.getTangentAt(u,b));
        const r=(j===0?1.15:.76-j*.029)*clamp(Math.min(f,1-f)*9);
        o.scale.set(r,r*.86,1.85*clamp(r*3));o.updateMatrix();
        m.setMatrixAt(k*count+j,o.matrix);b.copy(a);
      }
    }
    m.instanceMatrix.needsUpdate=true;
  };
  step(0);ctx.anim.push(step);
}
export function pentaFalls(g,ctx,origin,face,H,rng){
  const base=group(g,'Penta Falls · rising river',origin[0]-g.position.x,0,origin[1]-g.position.z,Math.atan2(face[0],face[1]));
  const falls=courses(H);
  iceChips(base,ctx,falls[1].curve);
  ledges(base,ctx);trough(base,ctx);risingSheets(base,ctx,falls);liftSpray(base,ctx,falls,rng);bow(base,ctx);pigments(base,ctx,falls);
  for(const [x,y,z,r,n] of [[-14,0,52,31,106],[-40,46,29,21,57],[23,62,27,21,62],[-3,H-4,-7,17,48]]){
    // Fewer overlapping translucent sprites, with the same seed and optical density.
    const density=.64;
    const mist=ctx.mist({n:Math.round(n*density),seed:128+n,r0:r*.28,r1:r,y0:0,y1:r*1.75,rise:.28,spin:.23,size:r*1.213,alpha:.127/density,col:[.58,.74,.86]});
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
      p.x+=x+1.39*sin(u*18+t);p.z+=4.26+.6*cos(u*32+i);
      matrix.position.copy(p);matrix.scale.set(.42*r,1.46*r,.42*r);
      matrix.rotation.set(.33*cos(8*u+angle),angle+1.76*t,.37*sin(t+u*21+angle));
      matrix.updateMatrix();shards.setMatrixAt(i,matrix.matrix);
    }
    shards.instanceMatrix.needsUpdate=true;
  };
  update(0);ctx.anim.push(update);
}
