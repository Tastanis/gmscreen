import { T, Relief, PI, TAU, V, sin, cos, polar, clamp, rand, group, mesh, detail, glass, unitRock, rock2, spike, beam, tube, cloth, particles, glowTexture, mount } from './prismari-craft.js';
import { arch, chain, lathe, smoke, flecks, pediment } from './prismari-masonry.js';

// The same fire material is used in the mouth of a furnace, a gutter or
// a cascading fall. Local arc length gives each sluice a continuous current.
function molten(parent,ctx,courses){
  const p=[],attr=[],f=[];
  for(const [points,r,seed=1] of courses){
    const path=new T.CatmullRomCurve3(points.map(q=>V(...q)),false,'centripetal');
    const L=path.getLength(),N=Math.max(19,Math.floor(L/1.68)),W=8;
    for(let i=0;i<=N;i++){
      const t=i/N,a=path.getPointAt(t),dir=path.getTangentAt(t);
      let left=V(dir.z,0,-dir.x);
      if(left.lengthSq()<.09)left.set(1,0,0);
      left.normalize();if(left.x<0)left.negate();
      const n=V().crossVectors(dir,left).normalize();if(n.y<-.19)n.negate();
      for(let j=0;j<=W;j++){
        const u=j*2/W-1;
        const b=a.clone().addScaledVector(left,u*r*(.97+.09*cos(L*t*.49+seed))).addScaledVector(n,(1-u*u)*r*.15);
        p.push(...b.toArray());attr.push(u,t*L,t,seed);
        if(i&&j){const k=p.length/3-1;f.push(k-W-2,k-1,k,k,k-W-1,k-W-2)}
      }
    }
  }
  const m=cloth(parent,'Traces of running metal',ctx,{position:[p,3],q:[attr,4]},f,`
    uniform float uTime; attribute vec4 q;varying vec4 v;
    void main(){v=q;vec3 p=position;
      p.x+=.23*sin(q.y*.51-uTime*2.7+q.w)*(1.-abs(q.x));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}
  `,`uniform float uTime;uniform sampler2D uGrain;varying vec4 v;
    void main(){
      vec3 n=texture2D(uGrain,vec2(v.x*.19+v.w,v.y*.008-uTime*.111)).rgb;
      vec3 f=texture2D(uGrain,vec2(v.x*.51+n.r*.11,v.y*.022-uTime*.35)).rgb;
      float heat=clamp(n.r*.71+n.g*.31+f.g*.21-.19*abs(v.x),0.,1.);
      float line=1.-smoothstep(.01,.061,abs(n.r+.21*f.g-.58));
      vec3 colour=mix(vec3(.41,.012,.001),vec3(2.54,.37,.009),heat);
      colour+=vec3(1.4,.79,.069)*(smoothstep(.42,.91,heat)+.41*line);
      gl_FragColor=vec4(colour,1.-smoothstep(.61+.27*n.g,1.,abs(v.x)));
    }`,glowTexture());
  m.renderOrder=2;
}
// Flame tongues retain a hot root at each lip, flaring on a slower cycle
// at the portal than they do over the kiln stacks.
function fire(parent,ctx,vents,portal=false){
  const p=[],attr=[],ix=[],r=rand(1328),sides=5,N=portal?6:10;
  for(const [x,y,z,H,R] of vents){
    const seed=r()*88;
    for(let i=0;i<=N;i++)for(let j=0;j<=sides;j++){
      const t=i/N,a=j*TAU/sides,rr=R*Math.pow(1-t,.77);
      p.push(x+rr*sin(a)+.24*H*t*t,y+t*H,z+rr*cos(a));attr.push(t,j/sides,H,seed);
      if(i&&j){const k=p.length/3-1;ix.push(k-sides-2,k-1,k,k,k-sides-1,k-sides-2)}
    }
  }
  return cloth(parent,'Fire gathered by the wind',ctx,{position:[p,3],flame:[attr,4]},ix,`
    uniform float uTime; attribute vec4 flame;varying vec4 v;
    void main(){
      v=flame;
      float u=flame.x,y=u*6.+flame.w,t=uTime*3.44;
      vec3 p=position;
      p+=vec3(sin(y-t)*.12,.23*cos(flame.w*10.+t*.81)+.1*sin(t*1.35+y),.13*cos(y*1.13-t*.7))*u*v.z;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,`
    uniform float uTime;uniform sampler2D uGrain;varying vec4 v;
    void main(){
      vec3 n=texture2D(uGrain,vec2(v.y*.64+v.w,v.x*.41-.39*uTime)).rgb;
      float h=clamp(.87+.85*n.r+.34*n.g-v.x*.89-.49,0.,1.);
      vec3 c=mix(vec3(1.21,.031,.0),vec3(2.13,.39,.019),h*h);
      c+=vec3(.13,.67,.15)*smoothstep(.61,.94,h);
      float alpha=smoothstep(.0,.7,h)*(1.-smoothstep(.48,1.,v.x));
      gl_FragColor=vec4(c,alpha);
    }`,glowTexture());
}


export function cinder(g,ctx,H,R,basin,hitRadius){
  const ring=group(g,'Threshold to the plane of fire',0,H,0);
  // A continuous liquid torus. Its fragments of crust are sampled in a
  // rotating frame, with a heat wave that expands across the threshold.
  const core=new T.TorusGeometry(R,5.26,10,128).rotateX(PI*.5);
  const body=cloth(ring,'Molten heart and cooling crust',ctx,
    {position:[core.attributes.position.array,3],uv:[core.attributes.uv.array,2]},core.index.array,`
    uniform float uTime;varying vec2 v;
    void main(){
      v=uv;float a=uv.x*6.283185;
      vec3 p=position;float h=.56*sin(13.*a-uTime*.75)+.84*cos(23.*a+uTime*1.03)+.38*cos(41.*a+uTime*.36);
      p.y+=h;p.xz*=1.+.009*h;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,`
    uniform sampler2D uGrain;uniform float uTime;varying vec2 v;
    void main(){
      vec2 p=vec2(v.x*9.-.146*uTime,v.y+.107*uTime);
      vec3 n=texture2D(uGrain,p).rgb,f=texture2D(uGrain,2.*p+.117*n.rg).rgb;
      float heat=1.-smoothstep(.39,.74,n.r*.62+f.g*.26+.22*f.r);
      float edge=smoothstep(.25,.73,heat);
      vec3 c=mix(vec3(.071,.009,.004),vec3(1.29,.11,.002),edge);
      c+=vec3(1.34,.64,.028)*pow(heat,2.8);
      gl_FragColor=vec4(c,1.);
    }`,glowTexture(),{transparent:false,depthWrite:true,side:T.FrontSide});
  body.raycast=T.Mesh.prototype.raycast;
  const stone=new Relief(ring,'Fractured cinders','striated',{roughness:.76},false);
  const tongues=[],sparks=[],r=rand(1456);
  for(let i=0;i<108;i++){
    const a=TAU*i/108;
    tongues.push([...polar(a,R+r()*5-2,1.66),4+12*r()+12*Math.pow(r(),4),4.1+2.12*r()]);
    if(!(i%3))sparks.push([...polar(a,R,1),22+r()*33,6]);
    const q=polar(a,R-2+r()*4,-.78);
    const width=1.85+Math.pow(r(),1.6)*4.4;
    stone.put(unitRock,i%2?0x280f0b:0x3c1711,...q,width,3.16+2.55*r(),4+.97*r(),.09*i,a,.19);
  }
  const crust=stone.mount();
  fire(ring,ctx,tongues,true);
  flecks(ring,ctx,sparks,0xff8122,10,1.61);
  const iris=new T.CircleGeometry(R+29,96).rotateX(-PI/2);
  const flare=cloth(ring,'Occasional flare across the hollow',ctx,{position:[iris.attributes.position.array,3]},iris.index.array,`
    uniform float uRadius;varying vec2 v;
    void main(){v=position.xz/uRadius;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,`uniform float uTime;uniform sampler2D uGrain;varying vec2 v;
    void main(){
      float r=length(v),a=atan(v.y,v.x),t=mod(uTime,8.5)/1.75;
      vec3 n=texture2D(uGrain,v*.55-.19*uTime).rgb;
      float front=1.-smoothstep(.04,.26,abs(1.-t*1.31-r+.076*n.r));
      float burst=(1.-smoothstep(.72,1.,t))*smoothstep(.0,.18,t)*(front+.48*(1.-smoothstep(.87,1.,r)))*n.r;
      float shimmer=(1.-smoothstep(.012,.16,abs(r-1.)))*(.22+.65*n.g);
      gl_FragColor=vec4(vec3(2.21,.36,.019),.93*burst+shimmer);
    }`,{...glowTexture(),uRadius:{value:R}},{blending:T.AdditiveBlending});
  flare.renderOrder=2;
  const click=mesh(g,new T.CylinderGeometry(hitRadius,hitRadius,6,21),
    new T.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}),'Crater');
  click.position.y=basin;click.userData.noShadow=true;
  ctx.anim.push(t=>{ring.rotation.y=-.063*t;crust.rotation.y=.036*t;ring.position.y=H+1.51*sin(.79*t)});
}

function factory(g,ctx,sl,label){
  const root=group(g,label,0,0,0,sl.ry-PI/2);
  const fine=detail(root,ctx,'Close stonework • '+label,590,42);
  const b={
    stone:new Relief(root,'Cut lava stone','striated',{roughness:.73}),
    trim:new Relief(root,'Battered bronze and iron','rock',{roughness:.54,metalness:.38}),
    light:glass(root,'Cast furnace glow',.72,0xff4e08),
    small:new Relief(fine,'Chains, keystones and glowing vents','',{roughness:.44,metalness:.34},false)
  };
  const flows=[],flames=[],embers=[],fumes=[];
  const finish=()=>{
    mount(...Object.values(b));
    if(flames.length)fire(root,ctx,flames);
    if(embers.length)flecks(fine,ctx,embers,0xff6507,32,.72);
    if(flows.length)molten(root,ctx,flows);
    if(fumes.length)smoke(root,ctx,fumes,.91,-.23,true);
  };
  return {root,fine,...b,flows,flames,embers,fumes,finish,ground:(x,z)=>sl.gh(-z,x),
    lamp:(x,y,z,size)=>sl.lamp(-z,x,y,{c:[2.83,.74,.14],size,drift:.65,speed:1.33})};
}
function foundation(b,x,front,y,width,depth){
  const {stone,trim,ground,small}=b;
  const n=Math.ceil(width/7.2),w=width/n;
  for(let i=0;i<n;i++){
    const q=x-width/2+w*(i+.5);
    const low=Math.min(ground(q,front),ground(q-w*.51,front+1),ground(q+w*.51,front+1),y-6)-9;
    const high=y-1;
    stone.block(i%2?0x382736:0x37222a,q,(low+high)*.5,front-depth*.5,w+.12,high-low,depth);
    for(let j=0;j<3;j++){
      const h=Math.min(high-low-1,9+j*6);
      stone.put(unitRock,[0x312230,0x403039,0x221b27][j],q+sin(i*2+j)*1.1,low+h*.47,front-1.1,4.3,h*.79,4.52,.16,i,.13*j);
    }
    if(!(i%2)){
      const h=Math.min(high-low-1,31);
      stone.block(0x44303d,q,y-h*.5-2,front,2.2,h,2.76);
      trim.block(0x94614a,q,y-3.79,front+.3,2.77,.97,2.99);
    }
  }
  stone.block(0x432e36,x,y-1.55,front-depth*.5,width+.78,2.83,depth+1.4);
  trim.block(0x885540,x,y-2.35,front+.6,width+1.32,.56,1.13);
  for(let i=0;i<n;i++)small.block(0x644342,x-width/2+(i+.5)*w,y-.31,front-.73,w-.06,.51,2.68);
}
function bowl(b,x,y,z,r,h){
  const {stone,trim,light,flames,embers}=b;
  lathe(stone,0x39212b,x,y,z,[[0,-r*.66],[.64*r,-r*.6],[r,.05],[.89*r,.73],[0,.35]],12);
  trim.ring(0xab6737,x,y,z,r,.45,'y',14);
  light.drum(0xfb6e16,x,y+.21,z,r*.82,.74,16);
  flames.push([x,y,z,h,r*.75]);
  for(let i=0;i<7;i++){
    const a=TAU*i/7;
    spike(trim,0x74432e,polar(a,r*.72,y-.43*r,x,z),polar(a+.35,r*1.05,y+.81*r,x,z),.19*r);
    flames.push([...polar(a,r*.55,y+.23,x,z),h*(.45+.19*cos(7.4*i)),r*.39]);
  }
  embers.push([x,y,z,h*1.54,r]);b.lamp(x,y+2.1,z,r*2.21);
}
function furnaceDoor(b,x,y,z,w,h,grate=true){
  const {stone,trim,small,light}=b;
  arch(stone,0x2a1c27,x,y,z,w+6.8,h+5.6,5.32);
  arch(stone,0x513439,x,y,z+2.35,w+4.72,h+3.53,2.68,2.15);
  arch(trim,0xb36c3c,x,y,z+3.65,w+.58,h+.46,1.14,.78);
  arch(light,0xff7826,x,y,z+2.71,w,h,.67);
  if(grate)for(let j=-3;j<=3;j++){
    const u=j*w/8.6,H=h-1.14*Math.abs(u)-.13*w;
    trim.block(0x431d18,x+u,y+.5*H,z+3.28,w*.047,H,.85);
    spike(trim,0x30212a,[x+u,y+H,z+3.28],[x+u,y+H+1.9,z+3.28],w*.052,4);
  }
  for(const sd of [-1,1])for(let j=0;j<6;j++){
    const v=(h-.59*w)/6;
    small.block(j%2?0x704941:0x614040,x+sd*(.5*w+1.18),y+(j+.51)*v,z+3.71,1.62,v-.08,.76);
  }
  trim.gem(0xc9874a,x,y+h+1.64,z+4,1.7,2.68,1.35);
}


// The great hall of trade. Towers are pinned to the sanctuary terrace,
// while the stair and the two furnace gutters descend to the fall line.
export function kilnCathedral(g,ctx,sl){
  const b=factory(g,ctx,sl,'Kiln-Cathedral'),{root,fine,stone,trim,light,small,ground}=b;
  const plinth=12;
  foundation(b,0,15,plinth,63,50);
  stone.block(0x2b1c25,0,43.5,-11,44,64,42);
  pediment(stone,0x382332,0,74.82,-11,46,28,43.79);
  for(let sd of [-1,1]){
    const x=sd*22;
    beam(stone,0x231720,[sd*23,74,-11],[0,104,-11],2.74,45.5);
    for(let i=0;i<9;i++){
      const z=11-5.51*i;
      beam(trim,0x764434,[sd*24,74.6,z],[0,106.27,z],.81,.9);
    }
    // A pair of lantern belfries with a seven-sided crown.
    stone.drum(0x30202b,x,48,9,10.21,88,8);
    for(const [y,r,h] of [[14,12,5],[21,11.2,2.4],[62,11,3.7],[70,11.86,3.5],[90,11.2,2.76]]){
      stone.drum(0x513643,x,y,9,r,h,8);
      trim.drum(0x956043,x,y+h*.49,9,r+.22,.63,8);
    }
    for(let i=0;i<8;i++){
      const a=(i+.5)*PI/4;
      for(const [y,w,h] of [[73,3.5,13.8],[30,2.24,24]]){
        const pp=polar(a,9.58,y,x,9);
        arch(trim,0x18111c,...pp,w+1.82,h+1.68,.86,0,a);
        arch(light,0xe88e41,...polar(a,10.09,y+.53,x,9),w,h,.44,0,a);
        small.block(0x351722,...polar(a,10.47,y+h*.47,x,9),.42,h*.98,.54,0,a);
      }
      const point=polar(PI*i/4,10.4,0,x,9);
      stone.drum(0x402430,point[0],46,point[2],1.29,53,6);
      spike(stone,0x211722,polar(a,9.96,90,x,9),polar(a,8.63,103,x,9),2.04,4);
    }
    lathe(stone,0x34212d,x,92,9,[[0,-1],[10.7,0],[7.22,5],[4.65,15],[0,17]],8);
    bowl(b,x,108,9,6.63,19.84);
    for(let j=0;j<3;j++){
      let z=-6-j*12.28;
      stone.block(0x372634,sd*22.8,44,z,5.4,63,4.43);
      spike(stone,0x211725,[sd*22.8,74,z],[sd*22.8,93+j*3.47,z],3.47,4);
      beam(stone,0x432d3a,[sd*29.76,13,z],[sd*23.43,67,z],6.79,5.36);
      for(let k=0;k<2;k++)trim.block(0x975938,sd*23,64+k*8,z,6.1,1.03,5.31);
    }
    for(const z of [2,-11,-23.1])arch(light,0xff5725,sd*22.24,29,z,5,26,.84,0,sd*PI/2);
    chain(small,0x6f5253,[x,89,18],[sd*42,28,20],13,29,1.18);
    const entry=sd*42;
    const y=ground(entry,20);
    stone.drum(0x372731,entry,(y+28)/2,20,3.64,29-y,7);
    trim.drum(0x75412d,entry,28,20,4.13,2,9);
    spike(stone,0x25161d,[entry,28,20],[sd*46,35,20],3.72);
    for(let j=0;j<5;j++){
      const a=j/4;
      trim.block(0x95603b,sd*16.21,26+a*47,11.9,7.6,1.51,6);
    }
  }
  stone.drum(0x3e2533,0,99,-9,8.41,34,10);
  for(let k=0;k<10;k++){
    const a=k*TAU/10;
    stone.drum(0x201322,...polar(a,8.22,107,0,-9),1.28,21,6);
    light.block(0xe68238,...polar(a+.31,8.25,107,0,-9),1.61,11.81,.57,0,a+.31);
  }
  lathe(stone,0x301929,0,115,-9,[[0,-2],[9.26,-1],[9,2],[6,14],[0,16]],10);
  bowl(b,0,129,-9,8.21,26.28);
  for(const sd of [-1,1])chain(small,0x866755,[sd*24,103,14],[sd*3,121,-3],13.2,18,1.15);

  furnaceDoor(b,0,12.05,11,21.6,36.44,false);
  arch(stone,0x200e12,0,12.14,14.33,19.41,34.74,.56,3.17);
  for(let i of [-2,-1,1,2]){
    const x=i*3.61,h=33.2-3.4*Math.abs(i);
    small.block(0x4d2a20,x,12+h*.5,14.97,2.83,h,.66);
    for(let j=0;j<6;j++)small.gem(0xc38537,x,15.6+j*4.03,15.47,.64,1.4,.51);
  }
  for(let sd of [-1,1]){
    for(let j=0;j<3;j++)trim.block(0x764127,sd*6.44,18+j*8.4,15.58,7.51,1.24,.66);
  }
  b.flames.push([0,12.64,15.88,12.68,1.59]);b.embers.push([0,12.64,15.88,16.8,2.72]);
  // A wheel of fire behind black tracery set in the gable.
  const Y=65.5,Z=12.55;
  stone.drum(0x1f1017,0,Y,Z-1.6,14.1,3.8,32,PI/2);
  light.drum(0xff601b,0,Y,Z+.5,11.55,.74,36,PI/2);
  for(const [u,w,c] of [[13.2,1.02,0x6a423a],[11.71,.9,0x8e5041],[4.11,.65,0x271823],[2.71,.39,0xb77c48]])trim.ring(c,0,Y,Z+1.05,u,w,'z',36);
  for(let j=0;j<12;j++){
    const a=j*PI/6;
    small.ring(0x2c1720,8.66*sin(a),Y+8.66*cos(a),Z+1,2.31,.39,'z',12);
    small.rod(0x2a161f,[3.61*sin(a),Y+3.61*cos(a),Z+1],[6.67*sin(a),Y+6.67*cos(a),Z+1],.46,5);
    trim.gem(0xbb6936,13.37*sin(a),Y+13.37*cos(a),Z+1.62,1.01,1.25,.97);
  }
  b.lamp(0,Y,Z+2,16);
  for(const sd of [-1,1]){
    beam(trim,0x99603e,[0,101,11.79],[sd*16.48,78,11.8],1.12,1.32);
    arch(light,0xff6619,sd*3.05,81.5,11.14,2.27,8.53,.68);
  }
  const drops=[],N=25;
  let prev=plinth;
  for(let i=0;i<N;i++){
    const z=15.5+i*2.16;
    const y=Math.min(prev,Math.max(ground(0,z)+2,plinth-3.32*i));
    const low=Math.min(y-12,ground(13,z)-6,ground(-13,z)-6);
    for(let sd of [-1,1]){
      stone.block(i%2?0x492d30:0x533335,sd*9.28,(y+low)*.5,z,12.21,y-low,2.31);
      small.block(0x97533b,sd*9.28,y-.28,z+1,12.33,.58,.5);
      stone.block(0x341d23,sd*15.12,y-.29,z,1.83,5.89,2.4);
      if(i%6===0){
        stone.drum(0x34232a,sd*15.1,y+3.49,z,2.13,6.32,7);
        bowl(b,sd*15.1,y+6.84,z,2.54,7.6);
      }
    }
    stone.block(0x4b1c15,0,y-4.18,z,7.69,6.11,2.32);
    if(i%3===0||i===N-1)drops.push([0,y+.4,z]);
    prev=y;
  }
  b.flows.push([drops,3.27,1.5]);
  b.finish();
}



// Four open furnaces on successive terraces. Each tap turns over the lip
// and lands in the channel on the next terrace down.
export function oathiron(g,ctx,sl){
  const b=factory(g,ctx,sl,'Oathiron Foundry'),{root,stone,trim,small,light,ground}=b;
  const works=[[-13,-24,77],[10,-1,45],[-9,21,14],[5,42,-9]],r=rand(1684);
  const anvilY=Math.max(-37,ground(4,57)+5);
  works.forEach(([x,z,y],i)=>{
    const sd=x<0?-1:1,front=z+9,other=-sd*17,chim=x+8.7*sd;
    foundation(b,0,front,y,61.7,22.5);
    stone.block(i%2?0x38242f:0x342432,x+sd*1.8,y+10.88,z-6.7,26.31,23.24,18.51);
    // Casting stone, arch and iron bands around the feeder shaft.
    furnaceDoor(b,x,y+.42,z+2.31,12.86,15.6,false);
    for(let j=0;j<3;j++){
      trim.block(j===1?0x945336:0x5c3630,x+sd*1.77,y+21+j*1.07,z-5.71,29-j*.9,1.12,21-j*.47);
    }
    for(const d of [-1,1]){
      const u=x+10.54*d;
      stone.drum(0x442730,u,y+11,z+4,2.26,23.4,8);
      for(let off of [2,16,20])trim.drum(0x966040,u,y+off,z+4,2.83,.9,8);
      for(let off of [3.35,8.27])small.block(0x2a1722,u,y+off,z+6.41,2.19,1.34,.47);
      let from=[x+d*7.2,y+20,z+7.13],to=[x+d*7.23,y+11.6,z+7.13];
      trim.rod(0x422c27,[u,y+20,z+4],from,.63);
      chain(small,0x996450,from,to,.04,7,.57);
      light.gem(0xffb356,...to,.76,2.21,.76);
    }
    lathe(stone,0x32242b,chim,y+21,z-6,[[0,0],[6.4,0],[6.3,7],[3.81,24],[4.88,26],[4.71,28],[3.81,28],[3.81,25],[0,25]],10);
    for(let j=0;j<5;j++)trim.drum(0x84513b,chim,y+25+5*j,z-6,6.48-.49*j,.83,10);
    b.fumes.push([chim,y+49,z-6,51+7*r(),14,0x9c553a,0x342f36]);
    b.flames.push([chim,y+48.84,z-6,8.13,3.42]);
    b.embers.push([chim,y+47,z-6,17.42,3.7]);
    bowl(b,x-4.1*sd,y+24.9,z-1.21,5.58,14.81);
    // A stone barrel vault and pulley tower support the return side.
    stone.block(0x37222b,other,y+8.11,z-4.8,22.83,17,13.7);
    stone.block(0x624046,other,y+16.63,z-4.82,24.4,2.66,15.27);
    arch(stone,0x19141b,other,y,z+2.52,13.2,14.11,1.31);
    arch(trim,0x955439,other,y,z+3.52,13.89,14.32,.84,1.1);
    for(let j=-2;j<=2;j++)light.block(0xd83a0b,other+j*1.91,y+5.59,z+3.27,.57,7.1-1.1*Math.abs(j),.74);
    for(let j=-4;j<=4;j++){
      const p=other+2.59*j;
      small.block(0x653632,p,y+18.41,z+2.44,1.22,2.76,1.52);
      if(j%2===0)small.gem(0xb6754a,p,y+16.8,z+3.03,.39,.44,.58);
    }
    const X=other-7*sd;
    stone.block(0x412936,X,y+25,z+1,3.55,16.39,3.89);
    trim.block(0x82513d,X,y+32,z+2.41,4.4,2.44,8.81);
    trim.ring(0xb2713e,X,y+29.4,z+6,2.67,.66,'z',16);
    small.rod(0x975a3c,[X,y+29.42,z+6.1],[X,y+31.52,z+6.1],.41,6);
    chain(small,0x8f665b,[X,y+31,z+6.07],[x-sd*10.6,y+19.8,z+5.7],2.05,13,.62);
    // Groove the lava outlet and anchor both lips to the wall.
    for(const d of [-1,1])trim.block(0x572924,x+d*4.27,y+.85,z+7.47,1.46,2.27,9.41);
    const next=works[i+1],Y=next?next[2]+17.98:anvilY+9.58;
    const output=i===3?3.7:x;
    b.flows.push([[[x,y+2,z+4.16],[x,y+1.47,z+8.34],[x,y+.76,z+11.77],
      [x,y-1.98,z+13.76],[output,Y+2.54,z+16.34],[output,Y+.73,z+17.61],[output,Y+.25,z+19.85]],3.95,i*.41]);
    for(let u=0;u<3;u++)b.flames.push([output+u*2.48-2.61,Y+.74,z+17.93,5.87+6.26*r(),2.37]);
    b.embers.push([output,Y+.42,z+18,16.63,3.91]);
    b.lamp(x,y+3.55,z+7,13.44);
  });
  // The giants' anvil, at the lowest outfall.
  foundation(b,3.7,67,anvilY,34,15.71);
  stone.block(0x241922,3.7,anvilY+4.53,59.78,14.61,9.43,10.17);
  trim.block(0x5d4141,3.7,anvilY+8.74,59.78,22.42,2.82,11.38);
  trim.put(new T.ConeGeometry(4.72,10.21,6),0x674342,19.38,anvilY+8,59.8,1,1,1,0,0,-PI/2);
  light.block(0xff7617,3.7,anvilY+10.17,59.78,10.76,.54,6.22);
  b.finish();
}


// The drop, stamp, sparks and ejected coin use the same clock. No live
// rigid-body system is needed for a single repeated stroke of the press.
function castingCycle(b,ctx){
  const {root,fine,stone,trim,light,small}=b;
  const platform=19,x=0,z=25.44;
  for(let i=0;i<3;i++){
    stone.drum(0x422733,x,platform+1.77*i,z,13.6-1.5*i,2.61,10);
    trim.drum(0x9a6345,x,platform+1.69*i+1.29,z,13.8-1.42*i,.64,10);
  }
  trim.drum(0x4e2d28,x,24.86,z,7.64,2.09,18);
  light.ring(0xff972a,x,25.93,z,5.96,.31,'y',22);
  for(let i=0;i<16;i++)small.block(0xdba24e,...polar(i*TAU/16,8.73,24.04,x,z),.83,.33,1.97,0,i*TAU/16);
  // Paired guide pillars, overhead lintel and a bronze minting die.
  for(const sd of [-1,1]){
    const u=sd*15.6;
    stone.drum(0x473443,u,42.2,z,3.63,48.74,8);
    for(let j=0;j<4;j++)trim.drum(0x956047,u,21.44+13.91*j,z,4.45,2.16,8);
    trim.drum(0xd38847,u,45.84,z+3.55,.81,40.62,8);
    trim.rod(0x684239,[u,64.8,z],[u,49.69,9.6],1.64);
  }
  stone.block(0x2b1925,x,68.14,z,39.62,7.87,9.21);
  trim.block(0x9b664a,x,71.76,z,41.24,1.62,10.28);
  // Pointed feeder projecting from the wall. Drops fall down the arc
  // into the die, independently of the ram’s vertical path.
  trim.block(0x974834,0,40.66,13.38,7.69,3.61,13.45,.09);
  b.flows.push([[[0,43.38,6],[0,42.85,12],[0,41.51,19.71]],2.45,8]);
  const pin=new Relief(root,'Counterweighted ram','rock',{roughness:.46,metalness:.45});
  pin.drum(0x594143,0,21,z,2.83,38,10);
  pin.block(0x3c2930,0,6.14,z,19.33,8.12,10.18);
  pin.block(0x986039,0,6.71,z,25.41,4.6,3.6);
  for(let sd of [-1,1])pin.block(0xc38241,sd*11.27,6.55,z,3.41,6.88,7.21);
  pin.drum(0xd78c36,0,1.29,z,6.69,2.6,16);
  pin.ring(0xae7141,0,6.41,z+5.31,3.21,.63,'z',16);
  pin.gem(0xf5bd63,0,6.41,z+5.87,1.68,2.4,1.14);
  const ram=pin.mount();
  const c=new Relief(root,'Freshly struck coin','',{metalness:.5,roughness:.51,emissive:0xc24e14,emissiveIntensity:.32},false);
  c.drum(0xe9a340,0,.36,0,4.57,.89,22);c.ring(0xffdc75,0,.89,0,4,.24,'y',22);
  c.gem(0xffc36a,0,.87,0,1.72,.51,2.9);
  const money=c.mount();
  const dropBatch=glass(root,'Molten blank',1.4,0xff620b);
  dropBatch.put(rock2,0xffb32b,0,0,0,2.42,3.75,2.42);
  const drop=dropBatch.mount();
  const dust=new Relief(fine,'Sparks at each stroke','',{emissive:0xff630c,emissiveIntensity:1.7},false);
  const rnd=rand(987);
  for(let i=0;i<29;i++){
    const p=polar(i*TAU/29,6+7*rnd(),2+rnd()*8,0,0);
    dust.gem(0xff9933,...p,.28,.73,.34);
  }
  const shower=dust.mount(),p=root.localToWorld(V(0,38,z));
  let asleep=false;
  ctx.anim.push(t=>{
    if(ctx.camera.position.distanceToSquared(p)>1080*1080){
      if(!asleep){ram.position.y=43;shower.visible=money.visible=drop.visible=false;asleep=true}
      return;
    }
    asleep=false;
    const u=t%4.35,d=clamp(u/1.09),fall=clamp((u-1.21)/.52),rise=clamp((u-1.84)/1.39);
    drop.visible=u<1.73;
    drop.position.set(0,40.9-13.42*d*d-.976*fall*fall,19.12+6.31*d);
    drop.scale.set(1+.47*fall,1-.63*d*d-.248*fall*fall,1+.47*fall);
    ram.position.y=45.64-18.46*fall*fall+18.46*rise*rise*(3-2*rise);
    const sparks=clamp((u-1.73)/.52);
    shower.visible=sparks>0&&sparks<1;
    shower.position.set(0,26-8.5*sparks*sparks,z);
    shower.scale.set(.65+sparks,sin(sparks*PI),.65+sparks);
    const coin=clamp((u-2.69)/1.18);
    money.visible=u>=1.73&&coin<1;
    money.position.set(coin*14.36,26+4.14*sin(coin*PI)-6.03*coin*coin,z+10.78*coin);
    money.rotation.x=coin*PI*2;
    money.scale.setScalar(1.-clamp((coin-.92)/.08));
  });
}
export function mint(g,ctx,sl){
  const b=factory(g,ctx,sl,'Emberstamp Mint'),{root,fine,stone,trim,light,small}=b;
  foundation(b,0,39,19,56.5,47.2);
  stone.block(0x352332,0,44,-8,63,89,24);
  furnaceDoor(b,0,20,4,32.61,57.41,true);
  for(let j=0;j<3;j++){
    stone.block(0x4c3436,0,83.56+j*2.73,-4,62+j*2.5,3.48,20+j*2.29);
    trim.block(0x976145,0,84.72+j*2.73,-4,63+j*2.57,.78,21+j*2.21);
  }
  for(let sd of [-1,1]){
    const x=sd*26.28;
    stone.block(0x372531,x,54.56,3.38,14.61,91.3,16.27);
    for(let j=0;j<6;j++){
      const y=23.51+12.28*j;
      stone.block(0x62404a,x,y,3.21,16.54,2.32,18.9);
      trim.block(0x975837,x,y+.97,3.21,16.66,.73,19.54);
      for(let q=-1;q<=1;q++)arch(light,0xf47820,x+3.03*q,y+2.18,11.61,1.52,7.38,.59);
    }
    for(let lane=0;lane<2;lane++){
      const p=x+(lane?1:-1)*5.68;
      trim.drum(0x845849,p,60.83,12.26,.87,78.61,6);
      spike(stone,0x2d1827,[p,98,11.47],[p+sd*1.53,114.4,11],2.48,4);
    }
    bowl(b,x,101.48,3.31,7.72,15.64);
    b.fumes.push([x,102,3.31,49,13.21,0x954521,0x423945]);
    chain(small,0x80574b,[x,91,11.61],[sd*15.81,71,27],4.1,13,.87);
  }
  // The coin stamp set high into the gatehouse.
  const y=87.15,z=11.73;
  stone.drum(0x31202c,0,y,z-2.6,13.6,4.24,24,PI/2);
  trim.drum(0xbe7741,0,y,z,11.6,1.42,32,PI/2);
  trim.ring(0xffc35e,0,y,z+1,10.33,.73,'z',32);
  for(let i=0;i<18;i++){
    const a=i*TAU/18;
    small.block(0x825032,8.41*sin(a),y+8.41*cos(a),z+.92,.78,1.13,.5,0,0,-a);
  }
  trim.gem(0x6a3420,0,y,z+1,5.64,7.6,1.62);
  light.gem(0xffbb36,0,y,z+2.1,3.19,5.33,1.16);
  b.lamp(0,37.22,8,16.46);
  castingCycle(b,ctx);b.finish();
}
