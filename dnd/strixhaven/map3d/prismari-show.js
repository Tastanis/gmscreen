import * as T from 'three';
import {layer,nearby,workshop,night,twilight,lights,pools,tau,point} from './campus-craft.js';
import {mist} from './flow-craft.js';
import {rng} from './civic-plan.js';

const pi=Math.PI,{sin,cos}=Math;
const hot=0xff702d,ice=0x71cfff;
const sat=x=>Math.min(1,Math.max(x,0));
const pulse=x=>(x=sat(x),x*x*(3-2*x));
function dance(g,time,d){
 const cuts=56,strands=3,vertices=[],attr=[],ix=[];
 for(let k=0;k<strands;k++){
   for(let i=0;i<=cuts;i++)for(let s=0;s<=1;s++){
     const j=vertices.length/3;vertices.push(0,0,0);attr.push(i/cuts,k,s*2-1);
     if(i&&s)ix.push(j-3,j-2,j,j-3,j,j-1);
   }
 }
 const geom=new T.BufferGeometry();
 geom.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 geom.setAttribute('edge',new T.Float32BufferAttribute(attr,3));geom.setIndex(ix);
 const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
   uniforms:{time,side:{value:d},night,paint:{value:new T.Color(d>0?ice:hot)}},
   vertexShader:`uniform float time,side,night;attribute vec3 edge;varying vec3 w;varying float envelope;
    void main(){
      float k=edge.y,f=edge.x,h=edge.z,t=mod(time,16.);
      // Gather at the dancers' palms, open into a double helix, split
      // and descend to the opposite inlay before withdrawing.
      float bridge=smoothstep(5.,7.8,t)*(1.-smoothstep(10.2,13.6,t));
      float reach=.25+.75*smoothstep(.84,4.6,t)*(1.-smoothstep(12.,15.36,t));
      float a=f*(6.2+6.3*bridge)-time*1.14+k*.153*side;
      float r=4.93*sin(f*3.14159)*(1.+.45*bridge);
      vec2 start=vec2(side*8.34,.0);
      float y=2.96+f*reach*(15.3+4.9*bridge)+4.61*reach*sin(3.14159*f);
      float width=sin(f*3.14159)*(.83+.14*sin(32.*f-8.*time))*(k<.5?1.:.36);
      vec2 q=mix(start,vec2(side*(4.3-4.3*bridge),0.),f)+side*vec2(cos(a),sin(a))*r;
      q+=vec2(-sin(a),cos(a))*width*(h+1.51*k);
      y+=width*(h+k)*.76;
      envelope=(.65+.35*night)*(.35+.65*reach);
      w=edge;gl_Position=projectionMatrix*modelViewMatrix*vec4(q.x,y,q.y,1.);
    }`,
   fragmentShader:`uniform float time,side;uniform vec3 paint;varying vec3 w;varying float envelope;
     void main(){float u=w.x,v=w.z;
       float flick=.7+.26*sin(44.*u-7.7*time+v);
       vec3 iceFire=mix(paint,vec3(1.,.98,.83),pow(flick,3.)*.85);
       float alpha=(1.-abs(v)*.87)*smoothstep(.0,.052,u)*(1.-smoothstep(.83,1.,u));
       gl_FragColor=vec4(iceFire*1.32,envelope*alpha);
     }`});
 mat.forceSinglePass=true;
 const mesh=new T.Mesh(geom,mat);mesh.frustumCulled=false;mesh.raycast=()=>{};g.add(mesh);
}

export function duet({things,camera,anim,time,heightAt,person,perform,watch}){
 const hall=things.find(t=>t.name==='Conjurot Hall');
 if(!hall)return;
 const x=sin(.48)*111,z=cos(.48)*111;
 const base=heightAt(hall.x+x,hall.z+z)+1.225;
 const stage=layer(hall.group,'Prismari • The wind court',[x,base-hall.group.position.y,z],.48);
 const paving=workshop(stage,'Enamel footlights'),shine=[],foot=[];
 for(const sign of [-1,1]){
    person(stage,sign*9.16,.18,0,-sign*pi/2,perform,1,1.85,
      {coat:sign>0?0x214882:0xbb3927,trim:sign>0?0x9de4ff:0xffbd6c,style:sign>0?2:1,phase:sign>0?1.4:0});
    dance(stage,time,sign);
    const col=sign<0?hot:ice;
    for(let i=0;i<12;i++){
      const a=(i+.5)*pi/12,x=sin(a)*sign,z=cos(a)*sign;
      paving.bead(col,19.47*x,.37,19.47*z,.381,.47,.381,0,'lamp',1);
      shine.push([19.47*x,.73,19.47*z,4.71,col,1.48]);
    }
    foot.push([sign*8.67,.51,0,20,20,col,.34]);
    shine.push([sign*8.54,3.37,0,8,col,2.37]);
    for(let j=0;j<5;j++){
      const a=.35+j*.215+sign*.053;
      person(stage,sign*16.71*sin(a),.04,16.71*cos(a),-sign*(pi-a),watch,j%3===0?4:1,1.67);
    }
 }
 paving.finish();lights(stage,shine,time,.29,840);pools(stage,foot,.64);
 const halo=new T.Mesh(new T.TorusGeometry(1,.037,5,41),new T.MeshBasicMaterial({color:0xffdb97,toneMapped:false,blending:T.AdditiveBlending,transparent:true,depthWrite:false}));
 stage.add(halo);halo.raycast=()=>{};halo.rotation.x=pi/2;
 const sparks=layer(stage,'Crossing',[0,22.9,0]);
 const jet=workshop(sparks,'Water and flame');
 for(let i=0;i<30;i++){
    const a=i*2.39996;
    jet.bead(i%3?i%2?0xffde72:0x86c7ff:0xfff0c7,cos(a)*(.7+.32*sin(i)),.58*cos(i*6.63),sin(a)*(.8+.26*cos(i)),.034,.119,.03,[0,-a,.84],'lamp');
 }
 jet.finish();
 nearby(stage,camera,anim,42,644,t=>{
    const u=(t%16-7.83)/2.92,show=u>0&&u<1;
    sparks.visible=halo.visible=show;
    if(show){
       const k=1-(1-u)**2;
       halo.position.y=22.96+u*3;halo.scale.setScalar(.52+11*k);halo.material.opacity=1-u;
       sparks.scale.setScalar(k*(1-pulse((u-.6)/.4))*12);sparks.rotation.y=.63*t;
       sparks.position.y=22.94+9*u-15*u*u;
    }
 });
 hall.nearView=32;hall.view=512;
 hall.vantage={offset:[6,122,9],angle:.56,tilt:.332};
 const details=layer(hall.group,'Cinderlight',[0,0,0]);
 const embers=[],bowl=hall.group.getObjectByName('Braziers · three living flames');
 const heat=[],r=rng(28);
 if(bowl){
   const pos=bowl.geometry.attributes.position;
   for(let j=0;j<3;j++){
     const id=j*4*16*14,k=[1,.5,.46][j],X=pos.getX(id)-13.6*k,Y=pos.getY(id),Z=pos.getZ(id);
     heat.push([X,Y+7*k,Z,75*k,0xff7a36,2.43]);
     for(let i=0;i<23;i++)embers.push([X+(r()-.5)*22*k,Y+(8+r()*20)*k,Z+(r()-.5)*22*k,0xffae5c,k]);
   }
 }
 lights(details,heat,time,.32,1450,.13);
 mist(details,embers,time,{height:44,spread:6,drift:6,size:1.73,lit:1,opacity:.58,nightGain:.51,speed:.38});
 nearby(details,camera,anim,216,1520);
}

// Luminous bubbles attached to the same five splines as the rising sheets.
// Each current has its own speed and hue; glints gather into foam at the lip.
export function pentachrome(base,ctx,courses,sheet){
 const {time,camera,anim}=ctx;
 sheet.material.uniforms.uDusk=night;
 const hues=[0xff9252,0xc1faff,0x38c9ff,0xc3e2ff,0xba8aff],rnd=rng(9031);
 const g=layer(base,'Penta • lamplight in spray',[0,0,0]);
 const tray=[],lift=[],fog=[];
 for(const {curve,width,speed,k} of courses){
    for(let j=0;j<8;j++){
      const p=curve.getPointAt(.113+.101*j);p.z+=4;
      tray.push([p.x,p.y,p.z,width*2.14,hues[k],.457]);
      if(j>5)fog.push([p.x,p.y,p.z,hues[k],.75]);
    }
    for(let m=0;m<24;m++){
       const offset=rnd(),wake=(rnd()-.5)*width;
       lift.push({curve,offset,speed,wake,k});
    }
 }
 lights(g,tray,time,.071,1190,.062);
 const pts=lights(g,lift.map(({k},i)=>[0,0,0,i%3?2.7:4.3,hues[k],1.95]),time,.29,902,.11);
 pts.frustumCulled=false;const v=point(),positions=pts.geometry.attributes.position;
 mist(g,fog,time,{height:18,spread:7,size:12,opacity:.036,nightGain:.139,lit:1,drift:-9,speed:.16});
 const center=point();base.getWorldPosition(center);
 anim.push(t=>{
   const dist=center.distanceToSquared(camera.position);
   g.visible=dist<1480**2;pts.visible=dist<940**2;
   if(!pts.visible)return;
   lift.forEach(({curve,offset,speed,wake,k},i)=>{
     const f=(offset+.177*speed*t)%1;
     curve.getPointAt(.08+.831*f,v);
     positions.setXYZ(i,v.x+wake*sin(f*pi),v.y+.9,v.z+3.67+sin(f*31+i)*1.264);
   });
   positions.needsUpdate=true;
 });
}
