import * as T from 'three';
import {Carving,lamps,halos,seed,cos,sin,pi,TAU} from './deep-relief.js';

// A single small tile for turbulent dust plumes. Thin edges break up at
// different heights so there is no bright horizon across the whole cavern.
function dustSprite(rnd) {
  const n=128, rgba=new Uint8Array(n*n*4);
  const noise=Float32Array.from({length:n*n},rnd);
  const at=(x,y)=>noise[(x&127)+(y&127)*n];
  const mix=(a,b,f)=>a+(b-a)*f*f*(3-2*f);
  function cloud(x,y) {
    const i=Math.floor(x),j=Math.floor(y);
    return mix(mix(at(i,j),at(i+1,j),x-i),mix(at(i,j+1),at(i+1,j+1),x-i),y-j);
  }
  for(let v=0;v<n;v++)for(let u=0;u<n;u++){
    const i=(u+v*n)*4;
    let f=0;for(let a=1;a<=32;a*=2)f+=cloud((u+7)*a*.038,(v+2)*a*.035)/a**.68;
    const s=Math.max(0,1-((u-64)**2+(v-64)**2)/4096);
    rgba[i]=rgba[i+1]=rgba[i+2]=255;
    rgba[i+3]=255*s*s*Math.min(1,Math.max(0,(f-.64)*.95));
  }
  const t=new T.DataTexture(rgba,n,n);
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
  t.generateMipmaps=true;t.needsUpdate=true;return t;
}

// Hold 149. The cave and the monument share the same coordinates before the
// world is lowered past the ledge. No part of a cornice is a separate draw.
export function suspendedTemple(root,{x,z,y,tiers,rise,scale,time,rock}) {
  const rnd=seed(149),lightMap=dustSprite(seed(779));
  const relief=new Carving(root,'149 • sacrificial stone courses');
  const fire=lamps(root,'149 • bronze fire baskets',3.1),spots=[];
  const dark=0x24201e, stone=0x514437, rim=0x796049, bronze=0x97633d;
  for(let i=0;i<tiers;i++){
    const a=280*(1-i/tiers)+15, h=y-(i+1)*rise;
    const width=a*2;
    relief.block(dark,x,h+10,z,width+4,6,width+4);
    relief.block(rim,x,h+7.2,z,width+12,2.5,width+12);
    relief.block(stone,x,h+rise-6,z,width+7,10,width+7);
    relief.block(dark,x,h+rise-14,z,width+3,4,width+3);
    for(let j=0;j<4;j++){
      const ang=j*pi*.5,X=x+sin(ang)*a,Z=z+cos(ang)*a;
      const f=relief.at(X,h,Z,ang),g=fire.at(X,h,Z,ang);
      // Alternately recessed dentils and individual end stones, darker below
      // each projecting block. Keep the underside free for the bat roosts.
      const n=Math.max(3,Math.round(a/16)), step=(width-18)/n;
      for(let k=0;k<n;k++){
        const u=(k-(n-1)/2)*step;
        f.block(rnd()<.45?stone:0x473b34,u,2,.3,step-.6,6+rnd()*2,14+rnd()*2);
        f.block(rnd()<.45?0x6e5944:0x594639,u,53,1,step*.49,10,6);
      }
      const count=1+2*Math.floor((a-12)/102);
      for(let k=0;k<count;k++){
        const u=(k-(count-1)/2)*(width-26)/count;
        f.block(0x2c231d,u,31,1,23,37,4);
        f.block(0x5e4939,u,32,3.1,17.6,29,1.6);
        f.block(dark,u,33,4,12,12,1.9,pi/4);
        f.gem(bronze,u,33,5,5,9,2);
        for(const s of [-1,1]){
          f.block(rim,u+11.5*s,32,3,2.6,35,5);
          f.block(bronze,u+s*5,20,4,6,1.5,2);
        }
        if(k===(count-1)/2&&i%3===1)g.gem(0xffae4b,u,33,7,1.6,4,.7);
      }
      f.block(0x675443,a-5,32,2,14,43,9);
      f.block(0x342925,a-5,47,3,16,7,11);
      f.block(0x75573b,-a+4,32,2,12,42,7);
      if(i===1||i===4||i===7){
        const r=a+9;
        f.beam(dark,[a-14,16,-5],[r,-5,9],8,7);
        f.post(0x3e2b23,r,-4.5,9,10,4,10);
        f.cap(0x533c2a,r,.5,9,13,-8,10,.58);
        f.post(bronze,r,4.5,9,14,2,10);
        g.post(0xff9241,r,6,9,11,2,10);
        for(let b=0;b<6;b++){
          const q=b*TAU/6,xx=r+cos(q)*12,zz=9+sin(q)*12;
          f.cap(0xc08046,xx,9,zz,1.6,10,4);
        }
        spots.push([...f.p(r,14,9),114,0xff7527,1.05]);
      }
    }
  }
  const tip=y-tiers*rise;
  for(const [d,w,col] of [[-4,62,rim],[-9,50,stone],[-14,43,bronze]]){
    relief.block(col,x,tip+d,z,w,5,w);
  }
  fire.gem(0xffb95c,x,tip-65,z,5,13,5);
  spots.push([x,tip-73,z,87,0xff9947,1.1]);
  relief.mount();fire.mount();

  // Each buttress of rock grows from the ceiling or from a submerged shelf.
  // Rings have a common fracture direction, but different erosion at every
  // level. One mesh carries the whole escarpment, including the small teeth.
  const pos=[],uv=[],rgb=[],idx=[];
  function crag(X,Y,Z,R,H,drift,shade){
    const base=pos.length/3, n=8, tilt=rnd()*TAU;
    const turn=rnd()*.35-.175,ex=.59+rnd()*.57,chip=Array.from({length:n},()=>.71+.46*rnd());
    const color=new T.Color(),crown=H<0;
    for(let k=0;k<=5;k++){
      const u=[0,.29,.54,.71,.88,1][k],r=R*(crown?[1.15,1,.78,.55,.29,.019]:[1.22,1,.93,.69,.49,.17])[k];
      for(let b=0;b<n;b++){
        const a=tilt+TAU*b/n+turn*u;
        const v=r*chip[b]*(.80+rnd()*.38), m=u+(.5-rnd())*(k===5?.025:.115);
        const px=X+cos(a)*v+drift[0]*m,py=Y+H*m,pz=Z+sin(a)*v*ex+drift[1]*m;

        pos.push(px,py,pz);
        uv.push((px+.58*pz)/170,py/172);
        color.set(shade).multiplyScalar((.7+rnd()*.46)*(crown?.87+.39*u:.65+.55*u));
        rgb.push(color.r,color.g,color.b);
        if(!k) continue;
        const i=base+k*n+b,l=base+k*n+(b+1)%n;
        if(crown)idx.push(i-n,l-n,i,i,l-n,l);else idx.push(i-n,i,l-n,i,l,l-n);
      }
    }
    const last=base+5*n;
    for(let j=1;j<n-1;j++)if(crown)idx.push(last,last+j,last+j+1);else idx.push(last,last+j+1,last+j);
  }
  for(let i=0;i<104;i++){
    const a=TAU*(i+rnd()*.55)/104,d=560+rnd()*510;
    const X=x+cos(a)*d,Z=z+sin(a)*d;
    const R=111+rnd()*141,H=117+d*.096+rnd()*169;
    crag(X,y+150,Z,R,-H,[cos(a)*60,sin(a)*65],0x948376);
    for(let j=0;j<3;j++){
      const b=a+(rnd()-.5)*1.6;
      crag(X-cos(b)*R*.67,y+86,Z-sin(b)*R*.66,32+rnd()*69,-H*(.48+.61*rnd()),[cos(a)*48,sin(a)*56],0x79665c);
    }
  }
  for(let i=0;i<85;i++){
    const a=TAU*(i+rnd()*.45)/85,d=738+rnd()*580;
    const X=x+cos(a)*d,Z=z+sin(a)*d;
    const r=140+145*rnd(),ht=667+456*rnd();
    // Recess the approach to the viewing ledge.
    const allow=Math.min(1,Math.abs(X)/770+Math.max(0,650-Z+z)/610);
    crag(X,-640,Z,r,ht*(.49+.51*allow),[-cos(a)*87,-sin(a)*87],0x6f7781);
    for(let j=0;j<2;j++)crag(X+cos(a+2*j)*170,-610,Z+sin(a+2*j)*170,r*.54,ht*(.43+.51*allow),[-cos(a)*54,-sin(a)*54],0x666b79);
    crag(x+cos(a)*2460,-520,z+sin(a)*2460,300+rnd()*180,1810,[cos(a)*180,sin(a)*180],0x777686);
  }
  const geo=new T.BufferGeometry();
  for(const [key,v,dim] of [['position',pos,3],['color',rgb,3],['uv',uv,2]])geo.setAttribute(key,new T.Float32BufferAttribute(v,dim));
  geo.setIndex(idx);geo.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({map:rock,vertexColors:true,roughness:1,flatShading:true});
  // Backscatter from the gorge and the fires is a function of height in the
  // cave, so the shadows stay in place when viewed through the portal.
  mat.onBeforeCompile=s=>{
    s.vertexShader='varying vec3 hollow;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nhollow=position;');
    s.fragmentShader='varying vec3 hollow;\n'+s.fragmentShader.replace('#include <opaque_fragment>',String.raw`
      vec3 room=hollow-vec3(0.,0.,-760.);
      float nearRim=1.-smoothstep(610.,1450.,length(room.xz));
      float cracks=smoothstep(640.,1130.,room.y)*nearRim;
      float grade=dot(diffuseColor.rgb,vec3(.9,1.9,.8));
      outgoingLight+=vec3(1.,.295,.068)*cracks*(.011+grade*1.96)*(.57+.43*sin(room.x*.011+room.z*.007));
      float cool=1.-smoothstep(-50.,520.,room.y);
      outgoingLight+=vec3(.13,.31,.49)*cool*nearRim*(.018+grade*.68);
      #include <opaque_fragment>
    `);
  };
  const cliff=new T.Mesh(geo,mat);
  cliff.name='149 • cleft of basalt';root.add(cliff);
  // Warm mouths in the overhang. Orange dust near the fires and cold haze
  // behind the hanging point leave the outline legible in every direction.
  for(let i=0;i<14;i++){
    const a=TAU*i/14+.07,d=494+rnd()*116;
    const X=x+cos(a)*d,Z=z+sin(a)*d,H=y-107-rnd()*84;
    for(let j=0;j<4;j++)spots.push([X+(rnd()-.5)*86,H+(rnd()-.5)*57,Z+(rnd()-.5)*77,39+rnd()*76,0xff832a,.68]);
    for(const [sz,k,dy] of [[418,.49,0],[705,.21,-64]]){
      const cloud=new T.Sprite(new T.SpriteMaterial({map:lightMap,color:0xff7b2f,opacity:k,transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false}));
      cloud.material.rotation=rnd()*TAU;cloud.position.set(X,H+dy,Z);cloud.scale.set(sz,sz*.7,1);root.add(cloud);
    }
  }
  halos(root,'149 • coals and torchlight',spots,scale);
  for(let j=0;j<8;j++){
    const a=j*TAU/8+.19;
    const gas=new T.Sprite(new T.SpriteMaterial({map:lightMap,color:0x7caacf,opacity:.146,transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false}));
    gas.material.rotation=rnd()*TAU;gas.position.set(x+cos(a)*637,129+rnd()*205,z+sin(a)*637);gas.scale.set(981,881,1);root.add(gas);
  }
  const flecks=[];
  for(let i=0;i<920;i++){
    const a=rnd()*TAU,r=310+rnd()*355;
    flecks.push(x+r*sin(a),y-95-rnd()*380,z+r*cos(a));
  }
  const points=new T.BufferGeometry();points.setAttribute('position',new T.Float32BufferAttribute(flecks,3));
  const ash=new T.Points(points,new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{clock:time,pixels:scale},
    vertexShader:'uniform float clock,pixels;varying float glow;void main(){vec3 p=position;float f=fract(clock*.094+p.y*.013);p.y-=f*190.;p.x+=13.*sin(clock*.84+p.z);vec4 q=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*q;gl_PointSize=clamp(2.65*pixels/max(1.,-q.z),1.,5.);glow=sin(f*3.14159)*smoothstep(20.,240.,-q.z);}',
    fragmentShader:'varying float glow;void main(){gl_FragColor=vec4(1.,.42,.1,glow*.68*(1.-smoothstep(.13,.5,length(gl_PointCoord-.5))));}'}));
  ash.name='149 • falling embers';ash.raycast=()=>{};root.add(ash);
  return lightMap;
}
