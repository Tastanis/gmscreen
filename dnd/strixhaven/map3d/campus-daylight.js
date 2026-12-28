import * as T from 'three';
import {night,twilight} from './campus-craft.js';
import {local,inset} from './civic-plan.js';

// The bundled r160 does not read Scene.environmentIntensity. Scale only the
// indirect diffuse and specular sky terms, never fires, windows or spell FX.
// A typed uniform shares storage across cloned Standard/Physical programs,
// including models loaded after a time change. No per-frame scene traversal.
const skyGain=new Float32Array([1,1,1]);
function indirectLighting(scene) {
  if ('environmentIntensity' in scene) return (gain,blue)=>{scene.environmentIntensity=gain};
  for(const id of ['standard','physical'])T.ShaderLib[id].uniforms.uSxSkyGain={value:skyGain};
  const chunks=T.ShaderChunk,key='envmap_physical_pars_fragment';
  if(!chunks[key].includes('uSxSkyGain')){
    chunks[key]='uniform vec3 uSxSkyGain;\n'+chunks[key].replaceAll('envMapColor.rgb * envMapIntensity','envMapColor.rgb * envMapIntensity * uSxSkyGain');
  }
  return (gain,blue)=>{
    skyGain[0]=gain*(1-.31*blue);
    skyGain[1]=gain*(1-.14*blue);
    skyGain[2]=gain*(1+.23*blue);
  };
}

// These are display settings. Selecting a view never advances campaign time.
const views={
 morning: {name:'Morning',sun:0xffd6a2,sky:0xffe6ca,ground:0x927783,fog:0xf6d8c8,high:0x789ecb,key:2.54,fill:.61,reflection:.88,dark:.14,warm:.42},
 midday:  {name:'Midday',sun:0xfff0d8,sky:0xcfe0ff,ground:0x6b5a48,fog:0xb9c7d6,high:0x709dd8,key:3.10,fill:.37,reflection:1,dark:0,warm:0},
 evening: {name:'Evening',sun:0xffaa79,sky:0xc9c4ff,ground:0x8f7589,fog:0xe8a387,high:0x49416c,key:1.84,fill:.78,reflection:.62,dark:.61,warm:1},
 night:   {name:'Night',sun:0x9dbdff,sky:0x8eb3ff,ground:0x7c70a2,fog:0x182342,high:0x030716,key:.32,fill:.24,reflection:.188,dark:1,warm:0},
};
const blocks={block1:'morning',block2:'midday',block3:'evening',block4:'night'};
const valid=v=>Object.hasOwn(views,v);
const tintKeys=['sun','sky','ground','fog','high'];
const targets=Object.fromEntries(Object.entries(views).map(([key,o])=>[key,{...o,...Object.fromEntries(tintKeys.map(k=>[k,new T.Color(o[k])]))}]));
const blend=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);
const saturate=t=>Math.min(1,Math.max(t,0));

// Lighting is graded in world coordinates. Keep the subdivision, material mask
// (alpha) and the fixed campus shadow projection intact across time changes.
function prepareGrades(tex,weights,w,h){
 const {width,height,data}=tex.image,original=data.slice(),evening=data.slice(),late=data.slice(),dawn=data.slice();
 const factors=[
  [1.04,1.02,1.04], [1.09,1.52,1.63], [1.22,1.13,1.3], [1,1,1.13],
  [1.07,1.24,1.33], [1.09,1.30,1.28], [1.18,1.16,1.35], [1.26,1.08,1.15], [1.15,1.04,1.04]
 ];
 for(let j=0;j<height;j++)for(let i=0;i<width;i++){
   const x=((i+.5)/width-.5)*w,z=((j+.5)/height-.5)*h,[u,v]=local(x,z);
   const at=(j*width+i)*4,wt=weights(x,z);
   const inCity=smooth(saturate((inset(u,v)+90)/100)),ray=smooth(saturate((u+96)/192));
   for(let c=0;c<3;c++){
     let k=0; for(let b=0;b<9;b++)k+=wt[b]*factors[b][c];
     const city=blend([.81,.66,1.06][c],[1.05,.96,1.05][c],ray);
     const lateK=blend(original[at+c]*k,city*127.5,inCity);
     // The marshes stay legible and Quandrix keeps its otherworldly green.
     late[at+c]=Math.min(223,lateK*(1+.16*wt[1]+.10*wt[4]+.16*wt[5]));
     dawn[at+c]=Math.min(231,original[at+c]*[1.04,1.01,1.03][c]);
     evening[at+c]=Math.min(225,blend(original[at+c],lateK,.48)*[1.08,.98,1.05][c]);
   }
 }
 return {morning:dawn,midday:original,evening,night:late};
}
function skyColors(mat) {
 // PMREM already captured the neutral sky. The visible sky gets its own
 // gradient, a lower evening disc, stars and a cool lunar rim.
 const tint={uCloud:{value:new T.Color()},uZenith:{value:new T.Color()},uNocturne:night,uSunset:twilight};
 mat.uniforms={...mat.uniforms,...tint};
 mat.fragmentShader=`varying vec3 vDir;
 uniform vec3 sunDir,uCloud,uZenith;uniform float uSunset,uNocturne,disc;
 void main(){
   vec3 d=normalize(vDir);
   float h=max(d.y,0.);
   vec3 c=mix(uCloud,uZenith,pow(h,.52));
   float dusk=uSunset;
   float dark=smoothstep(.46,1.,uNocturne);
   vec3 dir=normalize(mix(sunDir,vec3(-.66,.12,-.62),dusk));
   float s=max(dot(d,dir),0.);
   c+=mix(vec3(1.,.75,.5),vec3(.39,.52,1.),dark)*(.19+.24*dusk-.16*dark)*pow(s,11.);
   c+=mix(vec3(1.,.93,.79),vec3(.66,.87,1.),dark)*disc*(5.1*pow(s,810.)+1.6*smoothstep(.9982,.9988,s));
   vec2 tile=d.xz*210./(d.y+.989);
   float star=fract(sin(dot(floor(tile),vec2(31.47,21.86)))*16537.42);
   float r=length(fract(tile)-.5);
   c+=dark*smoothstep(0.,.24,h)*step(.981,star)*(1.-smoothstep(.012,.19,r))*vec3(.85,.91,1.);
   if(d.y<0.)c=mix(uCloud,vec3(.18,.15,.18)*(1.-.83*dark),min(-d.y*4.,1.));
   gl_FragColor=vec4(c,1.);
 }`;
 mat.needsUpdate=true;
 return tint;
}
const glyphs={
 morning:'<path d="M2 17h20M5 21h14M6 17a6 6 0 0 1 12 0M2 11l2 1m18-1-2 1M12 2v6m-3-3 3-3 3 3"/>',
 midday:'<circle cx="12" cy="12" r="5"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
 evening:'<path d="M2 16h20M5 20h14M6 16a6 6 0 0 1 12 0M2 10l2 1m18-1-2 1M12 1v6M9 4l3 3 3-3"/>',
 night:'<path d="M10 2a10 10 0 1 0 12 13A10 10 0 0 1 10 2ZM18 3v6m-3-3h6"/>'
};
function menu(el,select,canFollow){
 const button=document.createElement('button'),panel=document.createElement('div');
 button.type='button';button.className='sx-hour';button.setAttribute('aria-controls','sx-hours');button.setAttribute('aria-expanded','false');
 panel.id='sx-hours';panel.hidden=true;panel.setAttribute('role','group');panel.setAttribute('aria-label','Campus lighting');
 const icon=h=>'<svg aria-hidden="true" viewBox="0 0 24 24">'+glyphs[h]+'</svg>';
 const close=()=>{panel.hidden=true;button.setAttribute('aria-expanded','false')};
 const controls=[];
 for(const key of [...Object.keys(views),...canFollow?['table']:[]]){
   const row=document.createElement('button');row.type='button';row.dataset.hour=key;
   row.innerHTML=views[key]?icon(key)+views[key].name:'Follow Table';
   row.onclick=()=>{select(key);close();button.focus({preventScroll:true})};
   controls.push(row);panel.append(row);
 }
 button.onclick=()=>{panel.hidden=!panel.hidden;button.setAttribute('aria-expanded',String(!panel.hidden))};
 el.append(button,panel);
 document.addEventListener('pointerdown',e=>{if(!el.contains(e.target))close()});
 el.addEventListener('keydown',e=>{if(e.key==='Escape'){close();button.focus();e.stopPropagation()}});
 for(const name of ['pointerdown','click','wheel'])el.addEventListener(name,e=>e.stopPropagation());
 return (key,auto,waiting)=>{
   button.innerHTML=icon(key)+'<span>'+views[key].name+'</span>'+(auto?'<i>Table</i>':'');
   button.title=auto?(waiting?'Waiting for Table time':'Following Table time'):'Preview campus lighting';
   button.setAttribute('aria-label','Campus lighting, '+views[key].name+(auto?', following Table':''));
   controls.forEach(c=>c.setAttribute('aria-pressed',String(c.dataset.hour===(auto?'table':key))));
 };
}

// Only GM Screen connects to its same-origin clock. Do not expose or change
// the day, week, players, or schedule through the public atlas.
export function installDaylight({scene,sun,hemi,sky,tex,weights,width,height,subscribe}){
 const grades=prepareGrades(tex,weights,width,height),pixels=tex.image.data,tint=skyColors(sky);
 const el=document.getElementById('sx-sundial');
 const initial=new URLSearchParams(location.search).get('light');
 // Following the Table, the campus opens at the hour the Table last had, so it is not seen to change while the clock is being asked.
 let last=null;try{last=localStorage.getItem('map3d-hour')}catch{ /* no storage */ }
 let phase=valid(initial)?initial:subscribe&&valid(last)?last:'midday',auto=!!subscribe&&!valid(initial),clock=null,progress=1;
 const start={...targets[phase]},current={...targets[phase]},fromPixels=pixels.slice();
 for(const k of tintKeys){start[k]=start[k].clone();current[k]=current[k].clone()}
 // One pointer per face on the residence tower. Each quarter is a
 // Table block, independent of the user's wall clock.
 const hand=k=>(Object.keys(views).indexOf(k)-1)*Math.PI/2;
 const dial={value:hand(phase)};
 let handStart=dial.value,handEnd=dial.value;
 let target=targets[phase];
 const indirect=indirectLighting(scene);
 let indoors=false;
 function applyLighting(settings){
   sun.color.copy(settings.sun);hemi.color.copy(settings.sky);
   hemi.groundColor.copy(settings.ground);
   const blue=smooth(saturate((settings.dark-.62)/.38));
   indirect(blend(1,views.night.reflection,blue),blue);
 }
 function interior(on){
   indoors=on;
   // The underground areas supply their own torches, fog and light probes.
   // Restore even if the Table clock changed while we were below ground.
   applyLighting(indoors?targets.midday:current);
   if(!indoors){sun.intensity=current.key;hemi.intensity=current.fill;scene.fog.color.copy(current.fog)}
 }
 function paint(t){
   for(const k of tintKeys)current[k].lerpColors(start[k],target[k],t);
   for(const k of ['key','fill','reflection','dark','warm'])current[k]=blend(start[k],target[k],t);
   dial.value=blend(handStart,handEnd,t);
   night.value=current.dark;twilight.value=current.warm;
   if(!indoors){applyLighting(current);scene.fog.color.copy(current.fog)}
   tint.uCloud.value.copy(current.fog);tint.uZenith.value.copy(current.high);
   if(t===1)pixels.set(grades[phase]);
   else {const b=grades[phase];for(let i=0;i<pixels.length;i++)pixels[i]=Math.round(blend(fromPixels[i],b[i],t))}
   tex.needsUpdate=true;
 }
 function set(key,instant=false){
   if(key!=='table'&&!valid(key))return;
   auto=key==='table'&&!!subscribe;
   const next=auto?(clock||phase):key;
   if(!valid(next))return;
   if(next!==phase||instant){
     for(const k of tintKeys)start[k].copy(current[k]);
     for(const k of ['key','fill','reflection','dark','warm'])start[k]=current[k];
     handStart=dial.value;
     const turn=hand(next)-handStart;
     handEnd=handStart+Math.atan2(Math.sin(turn),Math.cos(turn));
     fromPixels.set(pixels);phase=next;target=targets[phase];progress=instant?1:0;
     if(instant)paint(1);
   }
   refresh(phase,auto,!clock);
 }
 const refresh=menu(el,set,!!subscribe);
 paint(1);refresh(phase,auto,!clock);
 let first=true;
 const unsubscribe=subscribe?.(block=>{
    if(!blocks[block])return;
    clock=blocks[block];try{localStorage.setItem('map3d-hour',clock)}catch{ /* no storage */ }
    if(auto)set('table',first);first=false;
 });
 return {set, interior, dial, get phase(){return phase},get following(){return auto},
   step(dt,shade,under){
     // Below ground the hour goes on too: the sky up the Pillardrop shows it.
     if(progress<1){progress=Math.min(1,progress+Math.min(.12,Math.max(0,dt))/1.35);paint(smooth(progress))}
     if(under)return;
     sun.intensity=current.key*(1-.45*shade);
     hemi.intensity=current.fill*(1-.45*shade);
   },dispose(){unsubscribe?.()}};
}
