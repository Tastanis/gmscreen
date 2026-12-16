import {T,Relief,PI,TAU,V,sin,cos,polar,rand,unitRock,group,mount,beam,spike,glass,tube,detail,cloth,glowTexture} from './prismari-craft.js';

// All rings are on one surface batch. Strikes feed the same two clocks as
// the existing lightning, causing a short ripple at the correct tuning fork.
function echo(g,ctx,pools,charges){
  const p=[],attrib=[],ix=[];
  for(const [x,z,r,seed] of pools){
    for(let j=0;j<=18;j++)for(let k=0;k<2;k++){
      const a=j*TAU/18;const u=k*cos(a),v=k*sin(a);
      p.push(x+r*u,.39+.013*seed,z+r*v);attrib.push(u,v,seed);
      if(k&&j){const i=p.length/3-1;ix.push(i-3,i-2,i-1,i-1,i-2,i)}
    }
  }
  const glow=cloth(g,'Ripples and reflected discharges',ctx,{position:[p,3],q:[attrib,3]},ix,`
    attribute vec3 q;varying vec3 v;varying vec2 w;
    void main(){v=q;vec4 p=modelMatrix*vec4(position,1.);w=p.xz;gl_Position=projectionMatrix*viewMatrix*p;}
  `,`uniform sampler2D uGrain;uniform float uTime;uniform vec3 uArcA,uArcB;
    varying vec3 v;varying vec2 w;
    float spark(vec3 arc){
      float d=distance(arc.xy,w);
      return exp(-.3*abs(d-arc.z*19.))*(1.-smoothstep(.0,1.3,arc.z));
    }
    void main(){
      vec3 n=texture2D(uGrain,v.xy*.54-uTime*.016).rgb;
      float r=length(v.xy),swirl=sin(35.*r-uTime*3.87+v.z+n.g*1.56);
      float pull=smoothstep(.77,1.,swirl)*(.072+.42*n.r);
      float f=1.-smoothstep(.42,1.,r);
      float e=spark(uArcA)+spark(uArcB);
      vec3 c=vec3(.11,.55,.72)*(.19+n.g*.53+pull)+vec3(.64,.88,1.6)*e;
      gl_FragColor=vec4(c,(pull+.21+e)*f);
    }`,{...glowTexture(),uArcA:{value:charges[0]},uArcB:{value:charges[1]}},{blending:T.AdditiveBlending});
  const first=glow.onBeforeRender;
  glow.onBeforeRender=()=>{
    first();glow.material.uniforms.uArcA.value=charges[0];glow.material.uniforms.uArcB.value=charges[1];
  };
  glow.renderOrder=3;
}
function filaments(g,ctx,pairs){
  const pos=[],q=[],idx=[];
  for(const [l,r,k] of pairs){
    for(let i=0;i<=24;i++)for(let j=0;j<2;j++){
      const t=i/24;
      pos.push(l[0]*(1-t)+r[0]*t,l[1]*(1-t)+r[1]*t,l[2]*(1-t)+r[2]*t);
      q.push(t,2*j-1,k);
      if(i&&j){const n=pos.length/3-1;idx.push(n-3,n-2,n,n-3,n,n-1)}
    }
  }
  const m=cloth(g,'Charge between paired tips',ctx,{position:[pos,3],q:[q,3]},idx,`
    uniform float uTime;attribute vec3 q;varying vec3 v;
    void main(){
      v=q;float f=floor(uTime*5.)*.19+q.z;
      float w=sin(q.x*3.14159);
      vec3 p=position;p.y+=q.y*.57+w*(1.35+.53*sin(q.x*18.+f)+1.03*sin(q.x*57.+f*28.));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,`
    uniform float uTime;varying vec3 v;
    void main(){
      float charge=smoothstep(.7,.995,cos(1.45*uTime+v.z*2.44));
      float edge=1.-smoothstep(.14,.92,abs(v.y));
      gl_FragColor=vec4(vec3(.41,1.17,2.66),edge*charge*.93);
    }`,{}, {blending:T.AdditiveBlending});
  m.renderOrder=3;
}
export function copperReef(g,ctx,at,tips,charges){
  const fine=detail(g,ctx,'Coral fans and charged tips',803);
  const coral=new Relief(g,'Black tuning coral','striated',{roughness:.46}),
    copper=new Relief(g,'Beaten copper collars','',{roughness:.36,metalness:.46}),
    light=glass(g,'Charged coral filaments',.67,0x42c7ff),
    fans=new Relief(fine,'Gorgonian fans','',{roughness:.63},false);
  const rings=[],pairs=[],r=rand(899);
  for(let i=0;i<13;i++){
    const a=i*2.39996,e=Math.sqrt((i+.6)/13),x=cos(a)*e*48+14,z=sin(a)*e*96+6;
    const bed=ctx.heightAt(x+at[0],z+at[1]);if(bed>-3)continue;
    const turn=.46+.8*sin(i*4.2),w=4.4+1.53*(i%3);
    const h=11+r()*8+(i%3===0?6.5:0);
    const p=(u,y,v=0)=>[x+u*cos(turn)+v*sin(turn),y,z+v*cos(turn)-u*sin(turn)];
    const root=0x171725;
    coral.rod(root,p(0,bed-2),p(0,4.8),3.41,8);
    for(let j=0;j<5;j++){
      const aa=j*TAU/5,q=polar(aa,4,1.28,x,z);
      coral.put(unitRock,j%2?0x211c2c:0x252637,q[0],.67,q[2],2.2+r(),1.94+r()*2,2.26+r(),.21,aa,.32);
    }
    for(let j=0;j<3;j++)copper.ring(j===2?0xe29447:0xb96841,x,1.71+j*.94,z,3.34,.56,'y',12);
    const conductors=[];
    for(let side of [-1,1]){
      const f=side*w;
      const top=h+r()*3.26;
      const prism=p(f,top,0);
      tube(coral,root,[p(0,3),p(f*.71,5.5),p(f,8.66),p(f,top)],1.79,12,6);
      const cap=p(f,top-1.59);
      copper.drum(0xc06836,...cap,1.94,3.27,8);
      for(let j=0;j<3;j++)copper.ring(j%2?0x864525:0xedaa6b,...p(f,top-3.09+j*1.47),1.94,.26,'y',10);
      spike(copper,0xffb562,p(f,top-.29),p(f,top+2.81),1.37,6);
      light.gem(0x9ce9ff,...p(f,top+2.88),.72,1.41,.72);
      if(i%2===0){
        const path=[];for(let j=0;j<=26;j++){
          const b=j*.61;
          path.push(p(f+cos(b)*1.86,7.1+(top-10)*j/26,sin(b)*1.86));
        }
        tube(copper,0xda8952,path,.31,26,4);
      }
      for(let k=0;k<4;k++){
        const end=f+side*(3.5+2.57*k),rise=6.1+r()*7.75,V0=r()*9-4;
        const color=k===0?0x382534:0x1d1c2e;
        const joint=p(f+side*3.11,5.44,V0*.72);
        fans.rod(color,p(.6*f,4),joint,.86,5);
        fans.rod(color,joint,p(end,rise,V0),.7,5);
        const branch=p(end,rise,V0);
        const t=p(end+side*(1+r()*3),rise+1+r()*2,V0+2.8);
        fans.rod(0x241826,branch,t,.48,4);
        spike(fans,0x4c2940,t,[t[0]+.31,t[1]+2.84,t[2]+.5],.51,4);
        for(let j=0;j<4;j++){
          const v=p((2+r()*9)*side,1+r()*2.5,r()*8-4);
          fans.put(unitRock,j%2?0x201728:0x412b3a,...v,1.11,1.7+r()*1.48,1.1,.23,r(),.48);
        }
        spike(fans,0x282438,p(end,rise-.24,V0),p(end-.52,rise+3.1,V0+.8),.67);
        spike(fans,0xa75640,p(end,rise-.48,V0),p(end+side*1.91,rise+1.83,V0-.62),.39);
      }
      const [u,v,wz]=p(f,top+2.92);
      tips.push([u+at[0],v,wz+at[1]]);conductors.push([u,v,wz]);
    }
    pairs.push([...conductors,i]);rings.push([x,z,12.6+r()*3.8,i]);
  }
  mount(coral,copper,light,fans);
  echo(g,ctx,rings,charges);filaments(fine,ctx,pairs);
}
export function obsidianBridge(g,ctx,half,y,deckY){
  const fine=detail(g,ctx,'Copper seam and balusters',866,y);
  const stone=new Relief(g,'Ribbed obsidian abutments','striated',{roughness:.43}),
    brass=new Relief(g,'Gilt-bronze wind rails','',{roughness:.36,metalness:.46}),
    small=new Relief(fine,'Fluted copperwork','',{roughness:.44,metalness:.33},false),
    light=glass(g,'Violet bridge lamps',.54,0xb374ff);
  const curve=x=>y-7-33*(x/(half-24))**2;
  for(let side of [-1,1]){
    for(let j=0;j<32;j++){
      const a=(2*j/32-1)*(half-24),z=(2*(j+1)/32-1)*(half-24);
      const tilt=Math.atan2(curve(z)-curve(a),z-a);
      const w=Math.hypot(z-a,curve(z)-curve(a)),h=(curve(z)+curve(a))*.5;
      const x=(a+z)*.5;
      stone.block(j%2?0x383045:0x43364c,x,h+2.21,side*11.21,w-.12,5.56,1.72,0,0,tilt);
      brass.block(0xaa6745,x,h+4.91,side*12.08,w+.25,.74,.84,0,0,tilt);
      if(!(j%4))small.gem(0xd08d56,x,h+2.06,side*12.41,1.21,1.63,.62);
    }
    for(let j=0;j<=24;j++){
      const x=half*(j/12-1),h=deckY(x);
      if(j<24){
        const z=x+half/12;
        beam(brass,0x995735,[x,h+3.54,10*side],[z,deckY(z)+3.54,10*side],.73,1.27);
        beam(small,0xb57c49,[x,h+.82,side*5.81],[z,deckY(z)+.82,side*5.81],.36,.45);
      }
      if(!(j%2)){
        stone.block(0x3c2946,x,h+2.49,10*side,2.67,5.71,3.78);
        brass.drum(0xc18f52,x,h+5.26,10*side,1.8,.84,6);
        light.gem(0xecd7fa,x,h+6.73,10*side,.91,1.74,.91);
      }
    }
    for(let x of [-75,75]){
      const h=deckY(x);
      for(let j=0;j<3;j++)brass.drum(0xa76842,x,h+2.7+j*4.13,side*14,3.31-j*.35,.97,6);
      for(let t of [-1,1]){
        const p=[x+t*3.74,h+9.42,14*side];
        small.rod(0xb17944,[x,h+4.17,14*side],p,.47);
        small.rod(0xb17944,p,[x,h+17,14*side],.36);
      }
      spike(brass,0xd88843,[x,h+19,side*14],[x,h+24.41,side*14],1.14);
    }
    for(let x of [-52,0,52]){
      const h=deckY(x);
      stone.block(0x3b2c40,x,h-3.11,side*11.7,4.62,9.84,2.66);
      brass.gem(0x9c7042,x,h-3.38,side*13,2.4,4.4,.94);
      light.gem(0xc994ff,x,h-3.38,side*13.86,1.01,2.68,.71);
    }
  }
  mount(stone,brass,small,light);
}
