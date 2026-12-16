import {T, Relief, V, TAU, PI, sin, cos, polar, rand, unitRock, rock2, spike, tube, beam, mount, group, detail, glass, cloth, bindClock, glowTexture} from './prismari-craft.js';

// Curved trajectories spiral down the sides of the actual shaft. Secondary
// ribbons split off the longest waterfalls, right to the underground pool.
function runnel(g,ctx,floor,sources){
  const idx=[],points=[],uv=[];
  for(let i=0;i<sources.length;i++){
    const [a,h,w]=sources[i],n=34;
    for(let j=0;j<=n;j++){
      const t=j/n,k=t*.21+sin(t*11.+a)*.012;
      const radius=63-28*(1-Math.pow(1-t,3.7));
      for(let u=0;u<=4;u++){
        const x=u*.5-1;
        const q=polar(a+k+x*(w+3.22*t*t)/radius,radius+.57*x*x+cos(x*6+t*14)*.62,h-(h-floor)*Math.pow(t,1.53));
        points.push(...q);uv.push(x,t,i);
        if(j&&u){let v=points.length/3-1;idx.push(v-6,v-5,v,v-6,v,v-1)}
      }
    }
  }
  const falls=cloth(g,'Mineral springs',ctx,{position:[points,3],q:[uv,3]},idx,`
    varying vec3 v;attribute vec3 q;
    void main(){v=q;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,`uniform float uTime;varying vec3 v;uniform sampler2D uGrain;
    void main(){
      vec3 n=texture2D(uGrain,vec2(v.x*.43+v.z,v.y*1.43-.57*uTime)).rgb;
      float f=.64*n.r+.36*n.g;
      float a=(1.-smoothstep(.21+.41*n.g,1.,abs(v.x)))*.71;
      gl_FragColor=vec4(mix(vec3(.041,.32,.34),vec3(.75,1.17,1.23),f),a*(.34+f));
    }`,glowTexture());
  falls.renderOrder=2;
}
function gate(g,ctx,y){
  const p=[],uv=[],idx=[],n=88;
  for(let i=0;i<=n;i++)for(let j=0;j<=12;j++){
    const t=j/12,a=i*TAU/n;
    p.push(...polar(a,t*66,-29+28*t*t));
    uv.push(sin(a)*t,cos(a)*t);
    if(i&&j){const d=i*13+j;idx.push(d-14,d-1,d,d-14,d,d-13)}
  }
  // A translucent funnel of light catches the suspended boulders at the
  // mouth. A second, much smaller reflection marks the water at depth.
  const gate=cloth(g,'The earth gate',ctx,{position:[p,3],uv:[uv,2]},idx,`
    varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,`uniform sampler2D uGrain;uniform float uTime;varying vec2 v;
    void main(){
      float r=length(v),a=atan(v.y,v.x),t=-r*4.+uTime*.45;
      vec2 d=mat2(cos(t),sin(t),-sin(t),cos(t))*v;
      vec3 n=texture2D(uGrain,d*.48+uTime*.046).rgb;
      vec3 f=texture2D(uGrain,d*.86-.06*n.rg).rgb;
      float crest=pow(1.-abs(sin(24.*r+a*3.-uTime*.91+.56*n.r)),4.);
      float fall=1.-smoothstep(.6,1.,r);
      float g=.51*n.r+.26*f.g+.11*n.b+.12*f.r;
      float eddy=crest*(.34+.66*g)+.59*pow(g,3.);
      float ring=exp(-121.*abs(.21-r+.016*(n.r-.5)));
      float glow=exp(-5.8*r)+ring*.63+.58*pow(max(0.,1.-r),4.)*eddy;
      vec3 c=vec3(.006,.044,.04)+vec3(.051,.39,.31)*(eddy*.68+pow(g,2.)+.27);
      c+=vec3(.46,1.43,.88)*glow;
      gl_FragColor=vec4(c,fall*clamp(.38+g*.54+glow,.0,.95));
    }`,glowTexture());
  gate.renderOrder=1;
  const pool=gate.clone();pool.position.y=y+19;pool.scale.set(.71,.54,.71);pool.raycast=()=>{};bindClock(pool,ctx);
  g.add(pool);
}
function stoneFruit(b,x,y,z,s,i,r){
  const rock=[0x554840,0x564a3e,0x423a42,0x624e40,0x46433b],
    moss=[0x46612b,0x53682b,0x345a36,0x617436,0x668442,0x71833d];
  b.put(unitRock,rock[i%5],x,y,z,s*.89,s*1.02,s*.82,.32+r()*.21,r()*TAU,.24);
  for(let j=0;j<7;j++){
    const a=TAU*j/7;
    const q=polar(a,s*(.48+r()*.14),y+.17*s,x,z);
    b.put(unitRock,rock[j%5],...q,s*.36,s*(.36+.32*r()),s*.39,.1,a,.16);
  }
  const h=y+s*.67;
  b.put(rock2,moss[i%6],x,h,z,s*.95,.38*s,.92*s,0,1.4*i,.09);
  for(let j=0;j<13;j++){
    const a=TAU*j/13,q=polar(a,s*(.64+r()*.27),h+(r()*.41-.12)*s,x,z),R=s*(.13+r()*.18);
    b.put(unitRock,moss[(j+i)%6],...q,R,R*.73,R,.3,a,.31);
    if(j%3!==0)continue;
    const end=polar(a,.99*s,q[1]-(.72+r()*.64)*s,x,z);
    b.rod(0x354826,q,end,s*.028);
    const v=polar(a+.07,.997*s,end[1]+s*.36,x,z);
    b.put(unitRock,moss[j%6],...v,s*.075,s*.48,s*.09,.13,a,.09);
  }
  for(let i=0;i<3;i++)spike(b,rock[i%5],[x+s*(r()-.5),y,z+s*(r()-.5)],
    [x+s*(r()-.5),y-s*(1.1+.74*r()),z+s*(r()-.5)],s*.39);
  if(s>9.8){
    // Tiny crooked rowans on the largest stones give the shaft a sense of scale.
    const p=[x,h,z],k=[x+.17*s,h+.51*s,z-.074*s],tip=[x-.13*s,h+1.15*s,z];
    b.rod(0x4a3422,p,k,s*.087);b.rod(0x4a3422,k,tip,s*.058);
    for(let j=0;j<7;j++){
      const pt=polar(j*2.42,s*(.2+.33*r()),h+s*(.92+r()*.46),x,z);
      b.rod(0x463322,k,pt,s*.032,5);
      b.put(unitRock,moss[j%6],...pt,.33*s,s*.23,s*.29,.24,r(),.12);
    }
  }
}
export function orchard(g,ctx,floor){
  const edge=new Relief(g,'Weathered crater wall','striated'),
    inset=detail(g,ctx,'Moss and selenite',811),
    green=new Relief(inset,'Moss, roots and leaves','rock',{roughness:.88},false),
    marker=glass(g,'Carved lodestones',.59,0x2edfad);
  const r=rand(9341),springs=[];
  const base=(x,z)=>ctx.heightAt(g.position.x+x,g.position.z+z)-g.position.y;
  const stone=[0x3f383a,0x4d4341,0x5a4844,0x4b4445,0x454042],moss=[0x3f5336,0x486038,0x465835,0x54723a];
  for(let j=0;j<56;j++){
    const a=TAU*j/56,D=64+r()*7;
    const [x,,z]=polar(a,D,0);
    const top=Math.min(base(x,z),22),radius=6+r()*5;
    const y=Math.min(14,top+2+r()*7);
    edge.put(unitRock,stone[j%5],x,y-15,z,radius,17.1,radius,.08,r()*3,.06);
    if(j%7===4){
      springs.push([a,y+1.74,3+r()*2.4]);
      edge.put(unitRock,0x37454b,x,y-.86,z,7,2.63,7,.2,2,.21);
    }
    for(let q=0;q<4;q++){
      const [u,,v]=polar(a+r()*.16,66+27*r(),0),h=base(u,v),w=1+r()*4.8;
      edge.put(unitRock,stone[q%5],u,h-.38,v,w,1.4+w*.61,w,.12,a,.03);
      if(q%2===0)green.put(unitRock,moss[j%4],u,h+.29+w*.58,v,w,.46*w,.88*w,.14,a,.19);
    }
    for(let k=0;k<4;k++){
      const [u,,v]=polar(a+.036*k,D+2*r()-4,y);
      green.put(unitRock,moss[(k+j)%4],u,y+.73,v,2+r()*3,1+r()*3,4.1,.2,a,.09);
    }
    if(j%11===0&&j<55){
      const [u,,v]=polar(a,82,0),Y=base(u,v);
      edge.put(unitRock,0x344049,u,Y+1,v,7.56,6.07,7.36,.07,a,.14);
      edge.drum(0x424952,u,Y+8,v,4.25,17,6);
      spike(edge,0x384444,[u,Y+16,v],[u+.4,Y+23.12,v],4.1);
      for(const b of [0,PI]){
        const x=u+3.76*sin(b+.51),z=v+3.76*cos(b+.51);
        marker.gem(0x7ae89d,x,Y+11,z,1.29,4.26,1.23,b+.51);
      }
    }
  }
  runnel(g,ctx,floor+4,springs);
  gate(g,ctx,floor);
  for(let i=0;i<3;i++){
    const raft=group(g,'Drifting ledges '+i);
    const b=new Relief(raft,'Hanging orchard • '+i,'striated',{roughness:.86},false);
    for(let j=0;j<4;j++){
      const a=2.39996*(i+3*j)+.43,d=j?27+r()*21:44;
      const s=j===0?12.1+i*1.21:3.84+r()*4.08;
      const point=polar(a,d,j===0?34+i*14:4.25+16*i+19*j);
      stoneFruit(b,...point,s,i*4+j,r);
    }
    // The stones below the lip form three descending chains.
    for(let j=0;j<11;j++){
      const [x,,z]=polar(i*TAU/3+.82+j*.12,24+cos(j*.61)*6,0);
      b.put(unitRock,stone[j%5],x,2+(floor+27)*j/11,z,4.17,3.6+r()*3,4.7,.34,i+j,.36);
    }
    b.mount();
    ctx.anim.push(t=>{raft.position.y=sin(t*.46+i*3.22)*4.6;raft.rotation.y=.048*sin(t*.34+i*2.67)});
  }
  mount(edge,green,marker);
  inset.add(ctx.mist({n:96,seed:41,arms:4,jit:1.8,r0:15,r1:53,y0:-20,y1:29,spin:.18,rise:.056,twist:1.93,pow:1.2,size:13,alpha:.11,col:[.31,.77,.62]}));
}
