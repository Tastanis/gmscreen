import {T, Relief, PI, TAU, V, cos, sin, polar, group, rand, detail, mount, spike, tube, beam, unitRock, rock2, glass, glowTexture, cloth} from './prismari-craft.js';
import {arch,chain,lathe,flecks} from './prismari-masonry.js';

// Eight joined inscriptions repeat three times around the ice. A single
// mipmapped mask keeps each incised stroke attached as the camera recedes.
function inscription(){
  const c=document.createElement('canvas');c.width=1536;c.height=128;
  const f=c.getContext('2d');
  f.fillStyle='#000';f.fillRect(0,0,c.width,c.height);
  f.lineCap='round';f.lineJoin='round';f.strokeStyle='white';
  const line=(...a)=>{f.beginPath();f.moveTo(a[0],a[1]);for(let i=2;i<a.length;i+=2)f.lineTo(a[i],a[i+1]);f.stroke()};
  const loop=(x,y,r,start=0,end=TAU)=>{f.beginPath();f.arc(x,y,r,start,end);f.stroke()};
  for(let i=0;i<24;i++){
    f.save();f.translate(64*i+32,64);f.scale(1,1.21);
    f.lineWidth=5.6;
    switch(i%8){
      case 0:loop(0,1,17);line(-12,-25,0,-34,0,31,10,22);line(-22,1,22,1);break;
      case 1:line(-18,-31,12,-13,-12,10,17,32);line(18,-31,0,-17,-21,-1);loop(-9,26,5);break;
      case 2:loop(0,-7,20,.13,PI*1.58);line(-2,-29,-2,31,15,18);loop(0,-9,6);break;
      case 3:line(0,-34,-17,-7,0,8,17,-7,0,-34,0,35);line(-12,17,0,24,12,17);break;
      case 4:line(-18,-26,-18,-4,0,15,19,-4,19,-26);line(0,-24,0,34);loop(0,-26,6);break;
      case 5:line(0,34,-17,10,14,-21,0,-33,-19,-14,0,0,17,14,0,34);break;
      case 6:loop(0,4,16,-2.1,3.4);line(-18,-22,0,-32,0,31);line(-10,32,10,32);break;
      case 7:line(-21,-14,0,-33,21,-14);line(-17,21,0,33,17,21);loop(0,-3,10);line(0,6,0,32);
    }
    f.lineWidth=2.8;
    line(30,-5,33,0,30,5,27,0,30,-5);
    f.restore();
  }
  f.lineWidth=2.7;for(const y of [5,12,116,123])line(0,y,c.width,y);
  const t=new T.CanvasTexture(c);t.wrapS=T.RepeatWrapping;t.anisotropy=4;return t;
}
function glacier(g,ctx){
  const pos=[],attr=[],indices=[],N=144;
  // Shared outside, upper lip, sloping face, inscription and inner pool wall.
  const cross=[[53,-6,1],[52.8,1,.92],[50,6,.8],[47.9,8,.31],[46.7,8.5,.07],
    [32.7,8.52,.07],[31.5,8.1,.21],[29.8,6,.42],[29.5,2,.32],[28.7,-2,.52]];
  for(let j=0;j<cross.length;j++){
    const [r,y,deform]=cross[j];
    for(let i=0;i<=N;i++){
      let t=i/N,a=t*TAU;
      const drift=sin(13*a)+.67*cos(7*a)+.8*sin(21*a+.6)+.55*sin(49*a)+.92*cos(4*a);
      const R=r+deform*(drift+(j%2)*.48*cos(a*59));
      pos.push(...polar(a,R,y+deform*(.87*sin(a*19)+.42*sin(a*69)+.43*sin(a*7))));
      attr.push(t,(r-32.7)/14,r,deform);
      if(j&&i){const f=j*(N+1)+i;indices.push(f-N-2,f-1,f,f-N-2,f,f-N-1)}
    }
  }
  cloth(g,'Ice rim and incised spiral script',ctx,{position:[pos,3],frost:[attr,4]},indices,`
    attribute vec4 frost;varying vec4 v;varying vec3 p;
    void main(){v=frost;p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}
  `,`
    uniform float uTime;uniform sampler2D uRunes,uGrain;
    varying vec4 v;varying vec3 p;
    void main(){
      vec2 uv=vec2(v.x,clamp(v.y,.001,.999));
      vec3 n=texture2D(uGrain,p.xz*.016+p.y*.009).rgb;
      vec3 d=texture2D(uGrain,p.xz*.077+vec2(n.r*.22,p.y*.014)).rgb;
      float vein=1.-smoothstep(.005,.031,abs(n.g+.17*d.r-.59));
      float split=smoothstep(.68,.96,n.r+.14*d.g);
      vec3 c=mix(vec3(.052,.185,.34),vec3(.41,.696,.91),n.r*.43+.4*d.g+.18);
      float snow=smoothstep(.28,.83,n.g*.46+d.g*.33+.22*n.b+.15*v.w);
      c=mix(c,vec3(.88,.93,1.),snow*.61);
      c*=.775+.29*d.g-.21*split;
      c+=vec3(.11,.24,.26)*vein;
      c=mix(vec3(.019,.081,.145)+vec3(.048,.27,.44)*n.g,c,smoothstep(.6,8.8,p.y));
      float rune=texture2D(uRunes,uv).r;
      float incise=texture2D(uRunes,uv+vec2(.00078,.017)).r;
      float arc=pow(max(0.,cos(6.2832*v.x-uTime*.41)),14.);
      c+=max(incise-rune,0.)*vec3(.22,.42,.56);
      c=mix(c,vec3(.011,.022,.059)+vec3(.069,.43,.81)*(.072+arc*.93),rune);
      gl_FragColor=vec4(c,1.);
    }`,{...glowTexture(),uRunes:{value:inscription()}},{transparent:false,depthWrite:true});
  const disk=new T.CircleGeometry(30.22,72).rotateX(-PI/2).translate(0,2.33,0);
  cloth(g,'Ink-dark meltwater drawing inward',ctx,{position:[disk.attributes.position.array,3]},disk.index.array,`
    varying vec2 v;void main(){v=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,`uniform float uTime;uniform sampler2D uGrain;varying vec2 v;
    void main(){
      float r=length(v),a=atan(v.y,v.x),turn=.088*r+.35*uTime;
      vec2 p=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*v;
      vec3 n=texture2D(uGrain,p*.023+uTime*.005).rgb;
      float wave=pow(1.-abs(sin(a*2.+.56*r+uTime*1.44+n.r*2.5)),3.);
      vec3 col=mix(vec3(.004,.012,.029),vec3(.015,.06,.12),n.r);
      col+=vec3(.024,.084,.149)*(wave*(.22+n.g)+smoothstep(21.,30.,r)*n.b);
      col+=vec3(.12,.72,1.28)*(.37+.5*n.r)*(.93*exp(-r*.33)+1.-smoothstep(.7,2.4,r));
      gl_FragColor=vec4(col,1.);
    }`,glowTexture(),{transparent:false,depthWrite:true,side:T.FrontSide});
}


export function draftcoil(g,ctx){
  glacier(g,ctx);
  const r=rand(160);
  const relief=detail(g,ctx,'Ice fissures and broken lintels',639,9);
  const stone=new Relief(g,'Obsidian ruins','striated',{roughness:.57}),
    ice=new Relief(g,'Rime and pale runestones','glacial',{roughness:.36,emissive:0x396589,emissiveIntensity:.23}),
    frost=new Relief(relief,'Blue fissures','',{roughness:.41},false),
    blue=glass(relief,'Power caught in ice',.66,0x52c7ff);
  const ground=(x,z)=>ctx.heightAt(g.position.x+x,g.position.z+z)-g.position.y;
  for(let i=0;i<98;i++){
    const a=i*TAU/98,w=1.5+r()*3.4;
    const p=polar(a,50.17+3.63*r(),.56);
    const tint=[0x90bcdd,0x417699,0x709ccc,0xb6d9ed,0x518eb6][i%5];
    ice.put(unitRock,tint,...p,w*.68,w*(.48+r()),w*.64,.23*r(),a,.45*r());
    if(i%3===0)spike(frost,0xa3c7e8,polar(a,50.2,4.82),polar(a+.012,54.8,1.24),.83+sin(i)*.46);
    if(i%4===0){
      let s=polar(a,49+r()*1.1,4),t=polar(a+.028*r(),49.4+r()*2,7+r()*4);
      spike(frost,tint,s,t,w*.57,4);
      const z=polar(a,30.67,7.07);
      spike(frost,0x99d4f9,z,polar(a,29.6,2.86),.51+r()*.9);
    }
  }
  for(let j=0;j<10;j++){
    let a=j*TAU/10+.23;
    const [x,,z]=polar(a,48.2,0);
    const h=3.84+r()*3.55;
    ice.put(unitRock,0x8cb7d2,x,6,z,2.57,h,2.29,.072,a,-.16);
    const q=polar(a,45.92,8.21);
    if(h>4.96)blue.gem(0x8cf4ff,q[0],9.04,q[2],.31,.93,.52,a);
  }
  for(const [i,len,paired] of [[-.75,18,0],[-1.78,27,1],[-2.63,36,0],[2.87,31,1],[1.96,27,0],[1.28,17,0],[.079,5,0]]){
    const D=59+3*r();
    for(let j=0;j<=paired;j++){
      const a=i+j*.225,[x,,z]=polar(a,D,0),h=len-(paired?j*.95:0);
      const y=ground(x,z),w=5.52+r();
      for(let u=0;u<4;u++)stone.block([0x28253a,0x484255,0x333044,0x433848][u],x,y+1.61*u,z,w*1.76-u*.9,2.2,w*1.76-u*.9,0,a);
      if(len>=12){
        const N=Math.ceil((h-4)/5.2),H=(h-4)/N;
        for(let u=0;u<N;u++)stone.block([0x302c41,0x3e394d,0x423f54][u%3],x,y+4+H*(u+.5),z,w-.056*u,H-.055,w-.07*u,0,a);
        const q=polar(a,D-w/2,y+h*.63);
        frost.gem(0x92adbe,...q,1.19,h*.203,.41,a);
        blue.gem(0x98e5ff,...q,.52,h*.122,.49,a);
      }
      stone.block(0x494258,x,y+h-.75,z,7.28,1.31,7.31,0,a);
      ice.put(unitRock,0xb9d9ef,x,y+h,z,4.58,1.75,4.22,r()*.34,a,-.082);
      for(let k=0;k<6;k++){
        const v=a+(r()-.5)*.23;
        const [dx,,dz]=polar(v,D+7*r()-3,0);
        stone.put(unitRock,0x494558,dx,ground(dx,dz),dz,1.4+r()*3,1+r()*4,1.4+r()*2.9,r(),a,.2);
      }
    }
    if(paired){
      const a=i+.1125,q=polar(a,D,0),y=ground(q[0],q[2])+len-3;
      stone.block(0x352f44,q[0],y,q[2],21,3.4,5.8,0,a,.054);
      ice.block(0xa3c1d4,q[0],y+1.7,q[2],19.5,.56,5.6,0,a,.053);
    }
  }
  // A glimmer and the occasional spiral of ice drawing towards the centre.
  blue.gem(0x88dffb,0,4,0,1.24,2.52,1.24);
  mount(stone,ice,frost,blue);
  flecks(relief,ctx,[[0,3,0,16,5]],0x7edbff,47,.67);
  const fog=ctx.mist({n:104,seed:77,r0:16,r1:56,y0:2,y1:14,spin:.19,rise:.05,size:18,alpha:.11,col:[.69,.88,1]});
  relief.add(fog);
}


export function archive(g,ctx,sl){
  const root=group(g,'Entrance to the Archive',0,0,0,sl.ry-PI/2);
  const fine=detail(root,ctx,'Archive wards • ironwork and silver',581,25),
    stone=new Relief(root,'Glacial basalt','striated',{roughness:.67}),
    blue=new Relief(root,'Midnight inlaid doors','',{roughness:.43,metalness:.4}),
    steel=new Relief(root,'Blue-black steel ribs','',{roughness:.44,metalness:.56}),
    metal=new Relief(fine,'Hand-forged links and carved tracery','',{metalness:.44,roughness:.49},false),
    moon=glass(root,'Cold light of the seal',.76,0x307eff),
    violet=glass(root,'Lanterns beside the door',.96,0x9940f8);
  const r=rand(317),rock=[0x201c33,0x1e2036,0x34324d,0x27243f,0x3f364c];
  const Y=10;
  const ground=(x,z)=>sl.gh(-z,x);
  // Buttressed by uncut rock, including a lintel over the centre so the
  // arch is never just a flat sign planted in front of the slope.
  for(let i=-6;i<=6;i++)for(let row=0;row<2;row++){
    const x=i*5.53+r()*2,z=-24+row*6.5-Math.abs(i)*.74;
    const h=(1-Math.pow(Math.abs(i)/8,.83))*39+33+r()*12;
    const w=7+r()*5;
    stone.put(unitRock,rock[(i+7+row)%5],x,h*.51,z,w,h*.57,9+r()*3,.08*r(),.27*i,.05*r());
    spike(stone,rock[(i+8)%5],[x,h*.5,z],[x+3.1,h+7+r()*6,z-3],w*.93);
  }
  for(let i=0;i<10;i++){
    const z=-8+i*3.55,y=Y-i*.83;
    stone.block(i%2?0x424361:0x383755,0,y-2.22,z,28.4+i*.91,4.38,3.72);
    for(let j=-2;j<=2;j++)metal.block(i%2?0x494965:0x3f405c,j*(5.6+i*.18),y,z,5.55+i*.18,.26,3.44);
    for(let sd of [-1,1]){
      stone.block(0x353148,sd*(14+i*.45),y-1.58,z,1.72,5.62,3.84);
      metal.block(0x827591,sd*(14+i*.45),y+1.31,z,1.92,.39,3.78);
    }
  }
  arch(stone,0x272537,0,Y-6,-15,47,57.4,10.8);
  arch(blue,0x15172c,0,Y,-9.48,30.7,42,1.93);
  arch(stone,0x3f4054,0,Y,-9.36,45,53.7,6.36,4.08);
  arch(steel,0x62607e,0,Y,-7.9,38.4,48.8,4.73,1.28);
  arch(stone,0x2d2f48,0,Y,-8.52,36.3,47,3.74,2.72);
  arch(metal,0x898da7,0,Y,-6.56,35.1,46.34,.83,.41);
  arch(steel,0x54546c,0,Y,-7.32,31.7,43.48,2.78,1.21);
  arch(moon,0x5583c8,0,Y,-8.24,29.6,41.8,.75,.31);
  steel.block(0x7a8290,0,Y+20.5,-8.2,.54,41,.5);
  for(let sd of [-1,1]){
    // Thin paired lancets and fanwork on the sealed leaves.
    const x=sd*7.15;
    arch(steel,0x455173,x,Y+1.72,-8.08,11.68,30.9,.45,.66);
    arch(metal,0x53608c,x,Y+2.65,-7.98,8.71,26.77,.48,.31);
    for(let lane=0;lane<2;lane++){
      const p=x+sd*(lane?2.18:-2.18);
      arch(metal,0x384267,p,Y+2.67,-7.86,4.27,22.15,.43,.35);
    }
    for(let y of [3.7,32.45]){
      chain(metal,0x9591ab,[14.77*sd,Y+y,-6.98],[0,Y+18,-5.21],1.21,16,.69);
      steel.drum(0x7b7d99,14.77*sd,Y+y,-6.73,1.17,1.22,10,PI/2);
    }
    for(let j=0;j<12;j++){
      const h=Y+j*2.06+1;
      metal.block(0x3d3d53,sd*20.5,h,-6.1,4-.13*r(),1.98,1.04);
    }
    // Ribbed piers beside the portal.
    const u=sd*23.1;
    stone.block(0x363447,u,22,-9.91,7.4,52,11);
    for(let i=-1;i<=1;i++)steel.drum(0x505174,u+i*2.36,28,-4.54,.91,36,7);
    for(const [y,w] of [[10,9.66],[14,8.59],[43,8.78],[46,9.41],[47.6,8.5]]){
      stone.block(0x48455a,u,y,-9,w,1.66,11.8);
      metal.block(0x8581a0,u,y+.87,-9,w+.28,.32,11.98);
    }
    spike(stone,0x353249,[u,48.1,-8.4],[u-sd*.72,64.6,-8.4],5.08,4);
    for(let i=0;i<21;i++){
      const [x,z]=[sd*(25.7+10*r()),-13+24*r()],base=ground(x,z);
      stone.put(unitRock,rock[i%5],x,base+2,z,2.8+r()*4.71,3.45+r()*10,3.41+r()*5,.18*r(),r(),sd*r()*.53);
    }
  }
  // The lock binds all four chains. Two concentric rings of teeth turn
  // a thin blue line into a legible sigil from the opposite side of the vale.
  const y=Y+18;
  blue.drum(0x1d263f,0,y,-5.33,7.36,1.14,32,PI/2);
  for(const [d,w] of [[7.12,.51],[5.27,.29],[3.77,.43]])steel.ring(0xa0a6b9,0,y,-4.76,d,w,'z',32);
  moon.ring(0x94dcff,0,y,-4.59,4.59,.24,'z',36);
  for(let i=0;i<16;i++){
    const a=i*TAU/16;
    metal.block(i%2?0x939ab0:0x777994,6.2*sin(a),y+6.2*cos(a),-4.53,i%2?.29:.79,i%2?1:1.56,.64,0,0,-a);
  }
  moon.gem(0x9de2ff,0,y,-4.73,2.17,4.27,2.46);
  for(let k of [-1,1]){
    moon.block(0x78bfff,0,y+10.62*k,-7.77,.39,8.5,.27);
    steel.gem(0x767891,0,y+k*14.64,-7.24,1.82,3.75,.81);
  }
  for(let sd of [-1,1])for(const [x,z,scale,top] of [[23.1,-.83,1.21,39],[16.66,-3,.81,20],[22,21,.93,14],[14.2,37,.72,10.4]]){
    const u=sd*x,H=z<0?top:ground(u,z)+top;
    if(z<0){
      steel.rod(0x7b6b87,[u,H+6,-6.6],[u,H+6,z],.48);
      metal.rod(0xbab4df,[u,H+6,z],[u,H+3*scale,z],.21);
    }else{
      const base=ground(u,z);
      stone.drum(0x343049,u,base+2,z,1.91,5.5,8);
      steel.drum(0x434061,u,base+top*.49,z,.75,top-2.04,8);
    }
    for(let i=0;i<4;i++){
      const a=TAU*i/4+.79;
      metal.rod(0x535273,polar(a,1.7*scale,H-1.85*scale,u,z),polar(a,1.7*scale,H+1.85*scale,u,z),.182);
    }
    for(let e of [-1,1])steel.drum(0x777493,u,H+e*2.05*scale,z,1.92*scale,.57,6);
    spike(steel,0x535273,[u,H+2.14*scale,z],[u,H+3.82*scale,z],2.22*scale);
    (z===-3?moon:violet).gem(0x967cff,u,H,z,1.44*scale,2.32*scale,1.44*scale);
    sl.lamp(-z,u,H,{c:z===-3?[.4,1.05,2.8]:[1.1,.55,2.5],size:scale*8.24,drift:.1,speed:.68});
  }
  sl.lamp(2.55,0,y,{c:[.42,1.38,2.8],size:10.71,drift:.13,speed:.46});
  mount(stone,blue,steel,metal,moon,violet);
  flecks(fine,ctx,[[0,9,-1,32,8]],0x88beff,63,.47);
  const mist=ctx.mist({n:57,seed:995,r0:5,r1:25,y0:1,y1:11,spin:.1,rise:.059,size:13,alpha:.093,col:[.28,.44,.83]});
  mist.position.z=10;fine.add(mist);
}
