import * as T from 'three';
import {night} from './campus-craft.js';

const {cos,sin,max,min,sqrt,PI,floor,abs}=Math;
const tau=2*PI;

// A glassy, wind-bent ground cover in the shelter of the ridges. Colour,
// bend and glints are per-vertex. No independent timers or particle systems.
function grassFinish(time) {
  const m=new T.MeshStandardMaterial({vertexColors:true,roughness:.62,side:T.DoubleSide,flatShading:true});
  m.onBeforeCompile=s=>{
    s.uniforms.uSquall=time;s.uniforms.uEventide=night;
    s.vertexShader='attribute vec2 aCrest; varying float vTip; uniform float uSquall;\n'+s.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
        float wind=dot(position.xz,vec2(.878,.479));
        float lee=dot(position.xz,vec2(-.479,.878));
        float breeze=.41*sin(uSquall*1.28-wind*.053)+.24*sin(lee*.063-uSquall*2.32)+.32;
        transformed.xz+=vec2(.878,.479)*aCrest.x*breeze;
        transformed.y-=aCrest.x*.37*breeze;
        vTip=aCrest.y;`);
    s.fragmentShader='varying float vTip;uniform float uEventide;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      totalEmissiveRadiance+=vColor.rgb*vTip*(.10+.62*smoothstep(.47,1.,uEventide));`);
  };
  return m;
}
const dye=[0x926bd8,0xff95cf,0x9c9ffa,0x69c5e0,0xff9a68,0x958ddb].map(c=>new T.Color(c));
const glass=[0x86dffe,0xe2b0ff,0xba9afd,0xb9effc,0xffbc75].map(c=>new T.Color(c));

class Drift {
  constructor(){this.v=[];this.b=[];this.c=[];this.tri=[]}
  point(x,y,z,hue,power,bend,glow){
    this.v.push(x,y,z);
    this.c.push(hue.r*power,hue.g*power,hue.b*power);
    this.b.push(bend,glow);
  }
  sheaf(x,y,z,h,d,rng) {
    const fan=rng()*tau;
    for(let k=0;k<7;k++){
      const a=k*2.4+fan,c=cos(a),s=sin(a),L=h*(.52+.61*rng()),w=L*(.102+rng()*.108);
      const u=x+.24*h*c,v=z+.24*h*s,dx=(c*.6+.70)*L,dz=(s*.61+.31)*L;
      const l=this.v.length/3,top=.67+.57*rng();
      for(const side of [-1,1])this.point(u+s*w*side,y-1.11,v-c*w*side,d,.108,0,0);
      for(const side of [-1,1])this.point(u+dx*.35+s*w*.61*side,y+L*.59,v+dz*.35-c*w*.61*side,d,.45,L*.085,.082);
      this.point(u+dx,y+L,v+dz,d,top,L*.32,.243);
      this.tri.push(l,l+1,l+2,l+2,l+1,l+3,l+2,l+3,l+4);
    }
  }
  shard(x,y,z,h,angle,r,d,rng) {
    const shift=(.15+rng()*.49)*h,dx=cos(angle)*shift,dz=sin(angle)*shift,n=5,start=this.v.length/3;
    for(let j=0;j<3;j++)for(let k=0;k<n;k++){
      const a=angle+tau*k/n,scale=j===0?.78:j===1?1:.81,f=[0,.32,.78][j];
      const radius=scale*r*(.91+.1*cos(3*a));
      this.point(x+dx*f+radius*cos(a),y+(j?h*f+r*(rng()-.5)*.6:-r-1.5),z+dz*f+radius*sin(a),d,
        [.11,.29,.81][j]*(.87+.32*rng()),0,[0,.13,.47][j]);
      if(j<2){
        const l=start+j*n+k,m=start+j*n+(k+1)%n;
        this.tri.push(l,l+n,m,m,l+n,m+n);
      }
    }
    const tip=start+n*3;
    this.point(x+dx,y+h,z+dz,d,1.33,0,.86);
    for(let k=0;k<n;k++)this.tri.push(start+2*n+k,tip,start+2*n+(k+1)%n);
  }
  finish(parent,mat){
    if(!this.v.length)return;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.v,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.c,3));
    g.setAttribute('aCrest',new T.Float32BufferAttribute(this.b,2));
    g.setIndex(this.tri);g.computeBoundingSphere();g.boundingSphere.radius+=6;
    const mesh=new T.Mesh(g,mat);mesh.receiveShadow=true;
    mesh.raycast=()=>{};mesh.name='Folded glass and wind grass';parent.add(mesh);
  }
}

export function seedVeins(root,{random,heightAt,heatAt,clearance,time,low},shelves){
  const finish=grassFinish(time);
  const patches=new Map();
  function drift(x,z){
    const key=floor((x+1900)/700)+3*floor((z-220)/805);
    if(!patches.has(key))patches.set(key,new Drift());
    return patches.get(key);
  }
  function geode(x,z,H,paint,rng) {
    if(clearance(x,z)<H*.82)return;
    const q=drift(x,z);
    for(let j=0;j<8;j++){
      const a=j*2.4,b=H*sqrt(j/8)*.44;
      const u=x+cos(a)*b,v=z+sin(a)*b,y=heightAt(u,v);
      const h=H*(1-.083*j)*(.79+.45*rng());
      if(clearance(u,v)<h*.84)continue;
      q.shard(u,y,v,h,a,h*(.085+.092*rng()),glass[rng()<.22?3:paint],rng);
    }
  }
  function bank(x,z,len,w,ang,tone,n,rng) {
    const c=cos(ang),s=sin(ang),phase=tau*rng();
    const h=4.82+5.28*rng();
    for(let j=0;j<n;j++){
      const t=rng()-.5,frac=(rng()+rng()-1),u=len*t;
      const v=w*(frac*(1-2.4*t*t)+.56*sin(t*5.27+phase));
      const X=x+u*c-v*s,Z=z+u*s+v*c;
      const H=h*(1-.56*abs(frac))*(.51+.72*rng()),y=heightAt(X,Z);
      if(clearance(X,Z)<H*1.58||abs(y-heightAt(X+2,Z+1))>2.1)continue;
      drift(X,Z).sheaf(X,y,Z,H,dye[rng()<.78?tone:5],rng);
    }
  }
  // Protected inland faces. Keep the open ash and the main lava mouths bare.
  shelves.forEach(([x,z,a,h,r,w],i)=>{
    const g=random(32074+i*91),side=i%2?-1:1;
    const u=x-sin(a)*side*w*1.16,v=z+cos(a)*side*w*1.16;
    const hot=heatAt(u,v)>.12;
    if(i%3!==1)geode(u,v,min(19,h*.23+5),hot?4:i%4,g);
    if(hot)return;
    bank(u,v,r*3.9,w*1.39,a,i%4,low?16:31,g);
    bank(x+sin(a)*side*w*1.1,z-cos(a)*side*w*1.1,r*2.85,w,a,(i+2)%4,low?11:27,g);
  });
  const current=[
    [-1784,1058,103,22,1.14,1],[-1556,1159,83,30,.47,2],
    [-1721,825,97,24,.49,3],[-1586,897,133,26,.58,2],
    [-1326,1240,155,19,.15,1],[-978,1058,98,28,.41,3],
    [-879,1118,104,16,.13,2],[-1401,823,86,24,.71,1],
    [-579,962,116,19,-.68,1],[-493,758,169,28,1.23,1],[-541,818,193,21,.41,3],
    [-577,1201,221,26,-.54,3],[-574,1304,258,43,-.61,2],[-710,1453,146,33,.84,1],
    [-658,1607,185,43,.42,1],[-969,1652,126,32,.76,0],[-879,1796,168,26,1.28,2],
    [-1096,1588,198,51,.29,1],[-1149,1694,170,26,-.68,2],[-1238,1805,95,25,-.77,2],
    [-1377,1692,140,26,.89,3],[-1462,1552,215,31,.11,3]
  ];
  current.forEach(([x,z,l,w,a,k],i)=>{
    const rng=random(27825+i*311);
    bank(x,z,l,w,a,k,low?25:69,rng);
    if(!(i%3))geode(x,z,8+rng()*9,k,rng);
  });
  for(const p of patches.values())p.finish(root,finish);
}
