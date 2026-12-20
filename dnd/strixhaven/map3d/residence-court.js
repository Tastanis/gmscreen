import * as T from 'three';
import {tau,night,lights,pools,workshop,layer,nearby} from './campus-craft.js';
import {streams,mist} from './flow-craft.js';

const gilt=0xd4a75e,copper=0x9e6638,ink=0x241f3a,shell=0xe8d5a3;
// The source cloth is a repeating four-bay texture. Recover the arched
// openings in its UVs and leave the frames, masonry and lead bars dark.
export function residenceGlass(material,time){
 material.onBeforeCompile=s=>{
   s.uniforms.resNight=night;s.uniforms.resTime=time;
   s.fragmentShader='uniform float resNight,resTime;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
     vec2 bay=vMapUv*4.;
     vec2 uv=vec2(fract(bay.x)-.5,fract(bay.y));
     vec2 px=128.*uv;
     float distanceToGlass=length(vec2(px.x,max(px.y-79.,0.)));
     float mask=(1.-smoothstep(27.,29.,distanceToGlass))*smoothstep(26.,28.,px.y);
     mask*=smoothstep(1.,2.,abs(px.x))*smoothstep(1.,2.1,min(abs(px.y-78.),abs(px.y-52.)));
     float seed=fract(dot(floor(bay),vec2(.3217,.7304))+.97);
     float resident=smoothstep(.18,.24,seed+.048*sin(seed*17.+resTime*.12));
     vec3 lit=mix(vec3(1.,.353,.083),vec3(1.,.672,.281),seed);
     totalEmissiveRadiance+=mask*resNight*(.38+uv.y)*mix(vec3(.023,.04,.108),lit*1.63,resident);`);
 };
 material.customProgramCacheKey=()=> 'dorm-bays';
}

export function residenceCourt(site,time,anim,camera,dial){
 const g=site.group;
 site.view=216;site.vantage={angle:-.3,tilt:.49,offset:[0,33,0]};site.nearView=29;
 const building=layer(g,'First year • tower quarters',[0,0,0]),clock=workshop(building),hands=[];
 const per=layer(g,'First year • common court',[0,0,0]),work=workshop(per),paths=[],warm=[],shine=[];
 for(let j=0;j<4;j++){
   const a=tau*j/4,b=Math.sin(a),c=Math.cos(a);
   const pos=(x,y,z)=>[c*x+b*z,38+y,-24+c*z-b*x];
   const pivot=layer(building,'Four hours',pos(0,0,6.667),a);
   const arrow=layer(pivot,'Pointer',[0,0,0]),w=workshop(arrow);
   w.box(ink,0,1.07,0,.32,3.84,.123);
   w.box(gilt,0,1.26,.074,.084,3,.035,0,'metal');
   w.bead(ink,0,2.59,0,.538,1.13,.136);
   w.bead(copper,0,2.57,.1,.219,.55,.08,0,'metal');
   w.bead(ink,0,-1.12,.05,.395,.41,.093);
   w.finish();hands.push(arrow);
   clock.bead(gilt,...pos(0,0,6.89),.46,.46,.26,a,'metal',1);
   // A sun at the crown, a crescent at the south quarter.
   clock.bead(copper,...pos(0,2.11,6.43),.457,.445,.108,a,'metal',1);
   for(let k=0;k<8;k++){
     const t=k*tau/8,s=Math.sin(t),r=Math.cos(t);
     clock.bar(ink,pos(s*.56,2.11+r*.56,6.452),pos(s*.79,2.11+r*.79,6.45),.064,.034);
   }
   for(let k=0;k<11;k++){
     const tx=t=>[.69*Math.sin(t),-2.06+.69*Math.cos(t),6.462];
     clock.bar(ink,pos(...tx(.66+k*.445)),pos(...tx(.66+(k+1)*.445)),.06+.085*Math.sin(k*.27),.094);
   }
   for(const d of [-1,1])clock.bead(ink,...pos(d*2.12,0,6.428),.49,.29,.046,a);
   shine.push([...pos(0,0,7.2),14,0xffcb72,.73]);
 }
 clock.finish();lights(building,shine,time,.036,1580,.008);
 nearby(building,camera,anim,72,1230,()=>{for(const hand of hands)hand.rotation.z=-dial.value});
 for(let k=0;k<10;k++){
   const sn=Math.sin(tau*k/10),cs=Math.cos(tau*k/10);
   const pt=(r,y)=>[sn*r,y,4+cs*r];
   work.bead(gilt,...pt(2.16,5.92),.19,.21,.19);
   paths.push(t=>pt(2.14+2.4*t,5.94+1.22*t-5.337*t*t));
   work.band(0x9fc8ce,...pt(4.55,1.896),.387,.031,undefined,'lamp',10);
 }
 streams(per,paths,time,{r:.085,n:15,speed:2.16,colour:0x78bed8});
 warm.push([0,7.82,4,16,0x76dce9,1.83],[0,2.3,4,14,0x8fecff,1.42]);
 const foot=[];
 for(const s of [-1,1]){
    // Raised lanterns and low benches behind the fountain, off the footpaths.
    for(const z of [-10,18]){
      const x=s*7.1;
      work.cyl(ink,x,2,z,.22,.16,4,6);
      work.cyl(copper,x,.63,z,.5,.37,1.24,6);
      work.bead(0xffdd90,x,4.25,z,.411,.79,.411,0,'lamp',1);
      work.cyl(ink,x,5.15,z,.62,.07,.87,6);
      work.cyl(gilt,x,3.81,z,.57,.42,.33,6);
      warm.push([x,4.26,z,9.4,0xffb463,1.93]);foot.push([x,.3,z,13,14,0xffad66,.37]);
    }
    for(const k of [-1,1]){
      const x=s*12.6,z=4+k*3.73;
      work.box(0x704831,x,.94,z,6.52,.31,1.49);
      for(const dx of [-2.42,2.42])work.box(shell,x+dx,.44,z,.47,.87,1.4);
      work.box(gilt,x,.946,z-k*.77,6.5,.115,.09,0,'metal');
    }
    for(const z of [-6,14]){
      const x=s*13;
      for(let i=0;i<9;i++){
        const a=tau*i/9;
        work.bead(i%3===0?0x92a35e:0x446341,x+2.16*Math.cos(a),6.98+.83*Math.cos(3*a),z+2.14*Math.sin(a),1.804,2.61,1.68,[.12,a,-.21],'matte',1);
        for(const r of [1,2]){
          const px=x+Math.cos(a+r*.23)*(3+r),pz=z+Math.sin(a+r*.23)*(3+r);
          work.bead([0xcb6a50,0xf5dc97,0xe3a0ad][(i+r)%3],px,2.33+(r%2)*.37,pz,.36,.45,.36,a,'matte');
        }
      }
      work.bead(0x65894e,x,9.62,z,2.34,2.214,2.34,0,'matte',1);
    }
 }
 // Five pennants between the struts on the face of the skybridge.
 for(const [i,x] of [-16.88,-7.23,0,7.23,16.88].entries()){
   const c=[0x6e2541,0x274ea3,0x253447,0x296054,0x2a463b][i];
   work.bar(gilt,[x-1.89,18.32,25.39],[x+1.89,18.32,25.39],.097,.097,7);
   work.box(c,x,16.1,25.34,2.71,4.44,.133);
   work.box(c,x,13.89,25.34,1.88,1.88,.12,[0,0,.7854]);
   work.box(gilt,x,16.3,25.43,1,1,.094,[0,0,.7854],'metal');
   work.box(gilt,x,15.39,25.44,.11,3,.098,0,'metal');
   for(const d of [-1,1])work.box(gilt,x+1.21*d,16.22,25.43,.078,4,.06);
 }
 work.finish();lights(per,warm,time,.12,728,.046);pools(per,foot,.07);
 nearby(per,camera,anim,46,611);
}

export function apothecary(site,time,camera,anim){
 const g=layer(site.group,'Verdant Elixirs • simmering cauldron',[0,0,0]);
 const spray=[];
 for(let j=0;j<50;j++){
   const a=j*2.4,d=.44+.02*j;
   spray.push([-6+Math.sin(a)*d,3.55,15+Math.cos(a)*d,j%3?0xbcffcb:0x9aec6f]);
 }
 mist(g,spray,time,{height:5.81,spread:.56,drift:1.12,opacity:.32,size:.94,speed:.38,lit:1,nightGain:.45});
 lights(g,[[-6,3.78,15,8,0x76ff73,1.49],[-9,8.8,12.58,5.6,0x79fdce,1.04],[10,5.82,16,8,0xdfe581,.84]],time,.29,544,.12);
 pools(g,[[-6,.28,15,10,12,0xf59639,.52],[9,.25,18,14,10,0xc8f793,.38]],.08);
 nearby(g,camera,anim,28,471);
 site.nearView=23;
}
