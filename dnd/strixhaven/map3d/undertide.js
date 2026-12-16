import * as T from 'three';
import {Carving, lamps, halos, group, seed, pi, TAU, cos, sin} from './deep-relief.js';

const obsidian=0x211f2a,slate=0x393740,lead=0x555263,iron=0x322b31,marl=0x7d766c,ash=0xaaa18a,
      ivory=0xdad0ad,brass=0xb88951,bronze=0x936440,verdigris=0x376963,claret=0x661b29,
      rim=0xc5a068,wick=0x69e9a4,ruby=0xf34a3e;
const pair=[-1,1];

// The massing and lottery of plots come from the city generator. Cut all
// exterior trim in those same local building axes, including on the bends.
export function necropolis(g,scale){
  const root=group(g,'Drowned city');
  const k=new Carving(root,'Ossuary masonry'),f=new Carving(root,'Liveries and copperwork'),
    light=lamps(root,'Wellspring glass',1.7),spots=[];
  const gate=(x,z,ry,width)=>{
    const s=k.at(x,0,z,ry),m=f.at(x,0,z,ry),h=light.at(x,0,z,ry);
    for(const e of pair){
      const px=e*(width*.5+3);
      for(const hy of [7.6,18.42,26.12,30.42]){
        s.block(hy===18.42?lead:marl,px,hy,0,7.42,1.47,7.42);
        m.block(bronze,px,hy-.93,0,7.68,.51,7.66);
      }
      for(const a of pair){
        s.block(slate,px,13.05,a*3.36,3.43,8.43,.72);
        h.block(0x9ecfb6,px,13.05,a*3.84,.86,6.07,.25);
        m.block(brass,px,12.96,a*4.03,3.12,.48,.36);
        m.wheel(bronze,px,24.74,a*3.68,3.02,.53,14);
        for(let j=0;j<3;j++)m.block(brass,px,24.74,a*3.95,5.87,.38,.47,j*pi/3);
        m.block(brass,px,24.74,a*4.36,1.33,1.33,.72,pi/4);
      }
      s.cap(lead,px,34.47,0,4.3,7.63,4,.25);
      m.post(brass,px,38.65,0,.39,4.56);
      h.gem(ruby,px,41,0,.89,1.78,.89);
      spots.push([...s.p(px,41,0),11,0xdf4434,.58]);
      m.block(brass,0,27.95,e*2.22,width+.47,.75,.69);
      s.block(lead,0,25.81,e*2.41,6.86,6.4,1.08,pi/4);
      m.wheel(bronze,0,25.79,e*3.22,2.92,.51,12);
      h.gem(ruby,0,25.71,e*3.56,1.19,2.23,.54);
      for(let j=-1;j<=1;j++)m.block(iron,0,9.14+j*2.9,e*.43,25.7,.55,.47);
    }
  };
  function crypt(site,face,w,d,h,rh,kind,along){
    const p=k.at(site.x,0,site.z,face),m=f.at(site.x,0,site.z,face),
          a=light.at(site.x,0,site.z,face),front=d*.5,high=h+5.4;
    if(kind==='crypt'||kind==='mauso'){
      const mause=kind==='mauso',dy=front-(mause?6:0);
      for(const side of pair){
        p.block(lead,side*(w*.5-.96),h*.49+4.11,dy,.96,h+.05,1.52);
        p.block(ash,side*(w*.5-.96),high-2.1,dy,1.57,1.28,1.84);
        m.block(bronze,side*(w*.5-.96),6.66,dy,1.6,.71,1.86);
        if(!mause){
          p.block(lead,side*w*.162,7.14,dy+.27,w*.26,5.9,.57);
          m.block(iron,side*w*.12,6.9,dy+.57,.61,4.6,.39);
        }
      }
      if(!mause)m.gem(0xdfa661,0,8.2,dy+.92,.6,1.03,.35);
      if(along){
        const y=mause?h+5.8:high,z=front+(mause?-.18:.67);
        for(const side of pair)
          m.beam(ash,[side*(w*.5+.62),y,z],[0,y+rh,z],.65);
        m.wheel(bronze,0,y+rh*.395,z+.26,rh*.245,.41,10);
        a.gem(wick,0,y+rh*.395,z+.32,rh*.106,rh*.185,.42);
      }
    }else if(kind==='tower'){
      for(const e of pair)for(const v of pair){
        p.block(lead,e*(w*.5-.61),h*.5+4.32,v*(d*.5-.61),1.27,h,1.3);
        p.cap(iron,e*(w*.5-.61),high+3,v*(d*.5-.61),1.78,7.6,4,.01);
        m.beam(verdigris,[e*w*.51,high+.29,v*w*.51],[0,high+w*1.4+.31,0],.62);
      }
      m.block(bronze,0,high+.15,0,w+1.36,.46,d+1.44);
      for(let j=0;j<3;j++){
        const y=8+h*(.19+j*.24);
        a.block(wick,j%2?-w*.25:0,y,front,.89,2.47,.42);
      }
      p.block(iron,0,high+w*1.4,0,2.16,2.42,2.16);
      m.post(brass,0,high+w*1.4+2.1,0,.25,6.41,6);
    }else if(kind==='chapel'){
      for(const e of pair){
        m.beam(ash,[e*(w*.5+.79),4.2+h,front-.42],[0,4.23+h+rh,front-.42],.79);
        for(let j=0;j<3;j++)m.beam(marl,[e*(w*.5+.79),4.3+h,-d*.5+1.4+j*d*.3],[0,4.3+h+rh,-d*.5+1.4+j*d*.3],.56);
      }
      m.block(bronze,0,4.5+h+rh,-1,1.28,.87,d+2.65);
    }
  }
  function dam(e){
    const {x,z,face,r}=e,p=k.at(x,0,z,face),m=f.at(x,0,z,face),a=light.at(x,0,z,face);
    const w=-.62*r,front=w+7,pr=r*.55;
    // Radiating buttresses cut to the skull, and a corroded copper aureole.
    p.arch(lead,0,21.84,front,20.41,6.85,3.34,21,ash);
    m.wheel(bronze,0,22,front+2.43,17.7,.7,29,pi);
    m.wheel(brass,0,22,front+2.24,23.38,.52,32,pi);
    for(let j=1;j<14;j++){
      const ang=j*pi/14,sz=j%2===0?6.73:3.93;
      m.beam(j%2===0?ash:bronze,[22*cos(ang),22+22*sin(ang),front+2.3],
        [(22+sz)*cos(ang),22+(22+sz)*sin(ang),front+2.54],1.32);
      a.gem(j%2?0xff7446:0xffad63,20.74*cos(ang),22+20.74*sin(ang),front+2.74,.7,.83,.47);
    }
    for(const e of pair){
      const tx=e*(r*.75-6);
      p.block(slate,e*20.29,11.2,front,6.28,22.77,6.77);
      p.block(marl,e*20.29,21.28,front+1,8.58,2.34,7.44);
      m.block(bronze,e*20.29,12.1,front+3.44,2.44,16.83,1.07);
      m.gem(brass,e*20.29,14.52,front+4.22,1.73,3.48,.64);
      for(const y of [9,28,47,51,60]){
        p.block(lead,tx,y,w+2,16.24,1.66,16.28);
        m.block(ash,tx,y+.78,w+2,16.88,.71,16.77);
      }
      for(const sign of pair){
        m.block(slate,tx+sign*5.46,30,w+9.5,2.43,58,2.72);
        m.beam(verdigris,[tx+sign*7.91,60.53,w+9.84],[tx,78,w+2],.91);
        p.cap(lead,tx+sign*6,64.38,w+8,2.27,10.45,4);
      }
      m.wheel(bronze,tx,55,w+10,3.9,.72,18);
      a.gem(wick,tx,55,w+10.48,1.41,3.14,.81);
      spots.push([...p.p(tx,55,w+12),26,wick,.72]);
      // Recessed, barred lateral sluices on either side of the head.
      for(let i=28;i<Math.abs(tx)-10;i+=11){
        p.block(iron,i*e,8,front,8.41,14.76,1.1);
        p.arch(marl,i*e,15.2,front+.51,4.42,1.38,1.27,9,rim);
        for(let q=-2;q<=2;q++)m.block(verdigris,i*e+q*1.32,8,front+1.21,.47,14.68,.66);
      }
    }
    for(let j=0;j<48;j++){
      const th=j*TAU/48;
      if(cos(th)>.95||cos(th)<-.87)continue;
      const dx=sin(th)*(pr+2),dz=cos(th)*(pr+2);
      const slot=k.at(...p.p(dx,0,dz),face+th);
      slot.block(j%2?slate:lead,0,2.76,0,pr*TAU/48+.14,2.36,5.43);
      slot.block(j%3?marl:ash,0,4.13,0,pr*TAU/48+.13,.62,5.64);
      if(!(j%4)){
        m.post(bronze,dx,5.52,dz,.88,3.66);
        m.cap(iron,dx,6.9,dz,1.9,2,6,.62);
        a.gem(ruby,dx,8.97,dz,1.22,2.11,1.22);
        spots.push([...p.p(dx,9,dz),15,ruby,.94]);
      }
    }
  }


  function hungry(e){
    const {x,z,r,face}=e,p=k.at(x,0,z,face),m=f.at(x,0,z,face);
    const rr=r*.86;
    for(let j=0;j<28;j++){
      const a=j*TAU/28,px=sin(a)*rr,pz=cos(a)*rr;
      if(cos(a)>.93)continue;
      const pier=k.at(...p.p(px,0,pz),face+a);
      pier.block(slate,0,8.6,0,3.93,16.6,4.63);
      pier.block(marl,0,17,0,4.31,1.76,4.81);
      pier.block(bronze,0,18.63,0,4.54,1.32,5.32);
      if(j%3===0){
        pier.cap(obsidian,0,22.41,0,3,8.76,5,.22);
        light.gem(wick,...pier.p(0,27.95,0),.92,1.92,.92);
        spots.push([...pier.p(0,27.98,0),12.8,wick,.84]);
      }
      if(cos(a+TAU/28)<.93)m.beam(iron,[px,17.91,pz],[sin(a+TAU/28)*rr,17.91,cos(a+TAU/28)*rr],.69);
    }
    for(const e of pair){
      const px=e*rr*.855;
      m.wheel(iron,px,41,1.72,5.47,.65,16);
      for(let j=0;j<4;j++)m.block(bronze,px,41,1.72,10.8,.63,.58,j*pi*.25);
      for(const band of [-1,1])m.beam(lead,[px,41,1.72],[px+band*4.9,16.3,.3],1.31);
    }
    for(let j=0;j<5;j++)f.hoop(j%2?bronze:iron,x,16.23-j*3.4,z,rr*(1-j*.16)-1.33,.48,0,pi/2,48);
  }
  function monument(st){
    const {x,z,face,kind}=st,p=k.at(x,1.2,z,face),m=f.at(x,1.2,z,face),a=light.at(x,1.2,z,face);
    if(kind==='cathedral'){
      p.arch(marl,0,9,17,6.04,1.62,2.72,13,rim);
      for(const j of pair){
        p.block(lead,j*6,4.9,17,1.82,9.61,2.43);
        for(const y of [6,29,35,38])p.block(marl,j*15,y,14,9.3,1.33,9.24);
        for(const q of [-2.16,0,2.16]){
          m.block(obsidian,j*15+q,23,18.24,1.76,8.24,.74);
          a.block(wick,j*15+q,23,18.67,.91,7.11,.35);
        }
        m.beam(bronze,[j*13.2,28.55,17.38],[0,44.51,17.38],.83);
      }
      for(let j=0;j<7;j++)m.block(bronze,0,22,16.69,7.74,.31,.25,j*pi/7);
      m.wheel(ash,0,22,16.83,7.61,.77,20);
      m.wheel(iron,0,22,16.87,4.4,.5,20);
    }else if(kind==='palace'){
      for(const j of pair){
        for(const y of [14,28,39,48])p.block(lead,j*15,y,-16,9.5,1.64,9.45);
        for(let l=0;l<3;l++)a.block(wick,j*15,15+9.1*l,-11.94,2.14,4.92,.46);
      }
      for(let j=0;j<12;j++){
        const a=j*TAU/12,R=10.58;
        const rib=t=>[R*cos(t)*cos(a),37.4+R*sin(t),-6+R*cos(t)*sin(a)];
        for(let i=0;i<6;i++)m.beam(brass,rib(i*pi/12),rib((i+1)*pi/12),.36);
        m.post(bronze,10*cos(a),33.9,-6+10*sin(a),.49,7.6,6);
      }
      for(const h of [30.7,37.4])f.hoop(ash,...p.p(0,h,-6),10.58,.67,face,pi/2,32);
      m.wheel(brass,0,25,12.33,2.09,.36,14);
      a.gem(wick,0,25,12.58,.82,1.48,.43);
    }
  }
  function finish(ends,sites){
    if(ends[0])dam(ends[0]);
    if(ends[1])hungry(ends[1]);
    sites.forEach(monument);
    k.mount();f.mount();light.mount();halos(root,'Salt flame',spots,scale,.84);
  }
  return {gate,crypt,finish};
}

// Each pair of wakes stays horizontal while the timber hull pitches, so it
// never cuts through the skiff at the crest of the rocking cycle.
export function wakes(g,time,level,scale){
  const geom=new T.BufferGeometry(),verts=[],uv=[],index=[];
  for(const s of pair) for(let q=0;q<2;q++){
    for(let i=0;i<=20;i++){
      const t=i/20,u=verts.length/3;
      const x=1.13+3.41*Math.sqrt(t)+q*.57,z=4.95-20*t-2*q;
      for(const dy of [-1,1]){
        verts.push(s*(x+dy*(.32+.48*t)),.08,z);
        uv.push((dy+1)*.5,t);
      }
      if(i)index.push(u-2,u,u-1,u-1,u,u+1);
    }
  }
  geom.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geom.setIndex(index);
  const mat=new T.ShaderMaterial({
    uniforms:{tm:time},transparent:true,side:T.DoubleSide,depthWrite:false,
    vertexShader:`varying vec2 coord;
    void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec2 coord;uniform float tm;
    void main(){
      float u=coord.x-.5, t=coord.y;
      float v=sin(t*36.-tm*5.5+sin(18.*t-tm*2.1));
      float a=1.-smoothstep(.015,.38,abs(u+.128*v));
      a*=smoothstep(.01,.22,t)*(1.-smoothstep(.31,.99,t))*(.58+.2*v);
      gl_FragColor=vec4(1.,.31,.22,a);
      #include <colorspace_fragment>
    }`
  });
  mat.forceSinglePass=true;
  return boat=>{
    const glow=halos(boat,'Bowsprit lantern',[[0,3.15,5.91,8.4,0xffa044,1.48]],scale);
    if(glow)glow.layers.set(3);
    const m=new T.Mesh(geom,mat);m.scale.setScalar(boat.scale.x);m.layers.set(3);m.raycast=()=>{};m.name='Stern ripples';
    m.position.y=level;g.add(m);
    return (x,z,angle)=>{m.position.x=x;m.position.z=z;m.rotation.y=angle};
  };
}
