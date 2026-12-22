import * as T from 'three';
import {night,lights} from './campus-craft.js';

// One small projected irradiance map, built once. The phase is shared with
// the existing clock so changing the hour never rebuilds any geometry.
export const afterDark = {uLampField:{value:null},uDusk:night};
export function bakeLamplight({width,depth,lamps,things,heightAt,low,heatAt,scene,walks,scale,posts,time,bridge}) {
  const w=low?512:896,h=Math.round(w*depth/width),sx=w/width,sz=h/depth;
  const data=new Uint8Array(w*h*4);
  function cast(x,z,r,c,amount) {
    const X=x*sx+w*.5-.5,Y=z*sz+h*.5-.5,rx=r*sx,ry=r*sz;
    for(let j=Math.max(0,Math.ceil(Y-ry));j<=Math.min(h-1,Y+ry);j++){
      const dy=(j-Y)/ry;
      for(let i=Math.max(0,Math.ceil(X-rx));i<=Math.min(w-1,X+rx);i++){
        const dx=(i-X)/rx,q=1-dy*dy-dx*dx;
        if(q<=0)continue;
        const idx=4*(j*w+i),k=255*amount*q*q*q;
        for(let a=0;a<3;a++)data[idx+a]=Math.min(255,Math.round(data[idx+a]+c[a]*k));
      }
    }
  }
  // Ground light follows the installed lights, including the bridge and
  // multi-level walks. Skip distant sky particles and cap dense groups.
  for(const [x,y,z,style={}] of lamps){
    const rise=y-Math.max(0,heightAt(x,z));
    if(rise>75||rise< -4)continue;
    const color=style.c||[2.6,1.45,.45],scale=Math.max(1,...color);
    const size=style.size||11;
    cast(x,z,Math.min(65,11+.83*size+.65*Math.max(0,rise)),color.map(v=>v/scale),
      Math.min(.74,.045*size)/(1+.0011*rise*rise));
  }
  // Soft spill from the largest illuminated facades. These are anchored to
  // the location, not hex IDs. Inserted lights never affect grid picking.
  const amber=[1,.47,.12],aqua=[.085,.66,1],lilac=[.48,.22,1],mint=[.17,1,.79];
  const spill=new Map([
    ['Biblioplex',[219,amber,.28]],['First Year Dorms',[147,amber,.20]],
    ["Bow's End Tavern",[88,amber,.44]],['Firejolt Cafe',[86,amber,.34]],
    ['Strixhaven Stadium',[155,aqua,.20]],['Torus Hall',[231,mint,.24]],
    ['Arithmodrome',[105,aqua,.19]],['Grandloft Hall',[183,lilac,.20]],
    ['Illumination Hall',[113,[.7,.8,1],.35]],['Spotlight Lance Plaza',[209,[1,.77,.51],.45]],
    ['Wiltroot Hall',[119,amber,.29]],['Widdershins Hall',[158,mint,.23]],
    ['Kollema Hall',[211,[.09,.39,1],.26]],['The Pillardrop',[114,amber,.21]],
    ['Conjurot Hall',[172,[1,.29,.06],.30]],['Archive of Unfinished Spells',[79,lilac,.34]],
    ["Theo's Workshop",[81,amber,.49]],['Draftfire House',[92,amber,.35]],
    ['Ring of the DraftCoil',[82,aqua,.35]],['Rainspires',[145,aqua,.16]],
  ]);
  for(const t of things){const l=spill.get(t.name);if(l)cast(t.x,t.z,...l)}
  // Pack thermal spill from the actual lava coast in the spare channel.
  for(let j=h>>1;j<h;j++)for(let i=0;i<w*.45;i++){
    data[4*(j*w+i)+3]=roundHeat((i+.5)/sx-width*.5,(j+.5)/sz-depth*.5);
  }
  function roundHeat(x,z){return Math.round(255*heatAt(x,z))}
  // Small guide lights crown existing pool balusters. Farther out they
  // follow the verges. One point batch, no extra shadow passes. Clear
  // courts, approaches, lava, bridge spans and large changes in level.
  const list=[],standards=[];
  function kindle(x,y,z,paint,r,gain,spread) {
    const c=new T.Color(paint);
    cast(x,z,spread,c.toArray(),gain);
    list.push([x,y,z,r,paint,1.27]);
  }
  for(const [x,y,z] of posts)kindle(x,y,z,0xffd18b,9,.28,22);
  const hues=[0x7beeff,0xd5a2ff,0x8bfad2,0xff9254,0xffb66d];
  for(let i=0;i<walks.length;i++){
    const [x,z,X,Z]=Array.from(walks[i].pts.slice(0,4),k=>k*scale);
    const L=Math.hypot(X-x,Z-z),dx=(X-x)/L,dz=(Z-z)/L;
    for(let d=204,j=0;d<L-121;d+=78,j++){
      if(d>309&&d<444)continue;
      const approach=walks[i].approach;
      const side=(j%2?1:-1)*(approach?approach.width(L-d)+3.3:walks[i].halfWidth+3.3),px=x+d*dx-dz*side,pz=z+d*dz+dx*side;
      const floor=heightAt(px,pz);
      if(floor<6||Math.abs(floor-heightAt(px+dz*side,pz-dx*side))>4.2||
         Math.hypot(px-bridge[0],pz-bridge[1])<124||heatAt(px,pz)>.2||
         things.some(t=>(px-t.x)**2+(pz-t.z)**2<77**2))continue;
      const hue=d<485?0xffcf86:hues[i];
      standards.push([px,floor,pz,hue]);
      kindle(px,floor+6.1,pz,hue,12,.33,33);
    }
  }
  lampposts(scene,standards);
  const guides=lights(scene,list,time,0,5100,.052);
  if(guides)guides.name='Evening guide lights';
  const tex=new T.DataTexture(data,w,h,T.RGBAFormat);
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.needsUpdate=true;
  afterDark.uLampField.value=tex;
}
// A single instanced brass fitting. The glowing pane and the point halo
// have the same centre, even on an incline.
function lampposts(scene,places) {
  if(!places.length)return;
  const profile=[[.82,-1.6],[.82,.22],[.63,.3],[.52,1.04],[.32,1.22],
    [.22,4.40],[.42,4.58],[.4,4.83],[.9,5.08],[.72,5.18],[.92,7.02],
    [1.18,7.16],[.45,7.74],[.16,8.21],[.0,8.32]];
  const g=new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),6);
  const m=new T.MeshStandardMaterial({color:0x493747,roughness:.41,metalness:.35,flatShading:true});
  const o=new T.InstancedMesh(g,m,places.length),hues=[];
  places.forEach(([x,y,z,c],i)=>{
    o.setMatrixAt(i,new T.Matrix4().makeTranslation(x,y,z));
    hues.push(...new T.Color(c).toArray());
  });
  g.setAttribute('aLight',new T.InstancedBufferAttribute(new Float32Array(hues),3));
  m.onBeforeCompile=s=>{
    s.uniforms.uLampNight=night;
    s.vertexShader='attribute vec3 aLight; varying vec3 vLight; varying float vHeight;\n'+s.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvLight=aLight;vHeight=position.y;');
    s.fragmentShader='varying vec3 vLight;varying float vHeight;uniform float uLampNight;\n'+s.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        if(vHeight<.34||abs(vHeight-4.67)<.22||abs(vHeight-7.28)<.29)diffuseColor.rgb=vec3(.51,.28,.08);
        if(abs(vHeight-6.1)<.92)diffuseColor.rgb=vLight*.58;
      `)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        if(abs(vHeight-6.1)<.92)totalEmissiveRadiance+=vLight*(.29+3.4*uLampNight);
      `);
  };
  o.name='The five approaches · lamp standards';o.raycast=()=>{};scene.add(o);
}

export const lampHeader='uniform sampler2D uLampField; uniform float uDusk;';
export const lampFloor=`
  float moon=smoothstep(.62,1.,uDusk);
  if(moon>0.){
    vec3 beam=texture2D(uLampField,wp/uExtent+.5).rgb;
    sxLava+=moon*beam*(.047+1.44*diffuseColor.rgb)*(.43+.57*max(0.,vWN.y));
  }
`;
export function shadeWater(sh,extent){
  Object.assign(sh.uniforms,afterDark,{uLampExtent:extent});
  sh.fragmentShader=sh.fragmentShader
    .replace('#include <common>','#include <common>\n'+lampHeader+' uniform vec2 uLampExtent;')
    .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      float moon=smoothstep(.62,1.,uDusk);
      roughnessFactor+=.145*moon;
      diffuseColor.rgb*=mix(vec3(1.),vec3(.42,.55,.74),moon);
    `)
    .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      if(moon>0.){
        vec2 at=(vSxW.xz+normal.xy*10.)/uLampExtent+.5;
        totalEmissiveRadiance+=texture2D(uLampField,at).rgb*moon*.085;
      }
    `);
}
