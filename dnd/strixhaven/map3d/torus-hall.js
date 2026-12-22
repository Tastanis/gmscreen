// Torus Hall, built in map units. The datum is the floor of the old basin.
// The south walk and the north Refractory connect on the same gallery.
import {T,Garden,TAU,sin,cos,pi,lerp,shade,group,seed,closeWork,finish,placeMesh} from './marsh-craft.js';
import {polar as P,palette as q,phi} from './quandrix-garden.js';
import {lights,night} from './campus-craft.js';
import {jadePaving} from './campus-paths.js';
import {texture} from './prismari-craft.js';

export const hallDeck=70.6;
const count=24,step=TAU/count,mid=102,span=25;
const ivory=0xf8edd1,chalk=0xdfdbc6,slate=0x70928e,sea=0x185361,teal=0x268382,
      navy=0x122c41,onyx=0x0b1e2e,brass=0xd4a75a,gilt=0xffda8c,mint=0x77fbed;

// A pane's frame is evaluated on the same surface as the pane itself.
// Use a filtered, two-scale grid so fine mullions don't sparkle on zoom.
function vault(parent){
 const xyz=[],normals=[],uv=[],index=[];
 const cols=12,rows=26;
 for(let k=0;k<count;k++){
   if(k%12===0)continue; // passages across the ring at both bridges
   const start=xyz.length/3;
   for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
      const a=step*(k+j/cols-.5),b=pi*(i-3)/(rows-6);
      const t=Math.min(pi,Math.max(0,b)),r=mid+span*cos(t);
      const h=57+33*sin(t)-Math.abs(t-b)*32;
      xyz.push(...P(a,r,h));
      normals.push(sin(a)*cos(t),span/33*sin(t),cos(a)*cos(t));
      uv.push(k+j/cols,i/rows);
      const o=start+i*(cols+1)+j;
      if(i&&j)index.push(o-cols-2,o-cols-1,o,o-cols-2,o,o-1);
   }
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
 geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 geo.setIndex(index);
 const material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
  uniforms:{night:{value:0},grain:{value:texture()}},
  vertexShader:`
    varying vec3 p,n; varying vec2 st;
    void main(){
      vec4 w=modelMatrix*vec4(position,1.);
      p=w.xyz;n=normalize(mat3(modelMatrix)*normal);st=uv;
      gl_Position=projectionMatrix*viewMatrix*w;
    }`,
  fragmentShader:`
    varying vec3 p,n; varying vec2 st;uniform float night;uniform sampler2D grain;
    float bar(vec2 v,float width){
      vec2 d=abs(fract(v+.5)-.5),a=fwidth(v)+.0001;
      vec2 mask=(1.-smoothstep(vec2(width)-a*.5,vec2(width)+a*.5,d))*(1.-smoothstep(.39,1.05,a));
      return max(mask.x,mask.y);
    }
    void main(){
      vec3 eye=normalize(cameraPosition-p);
      vec2 pane=st*vec2(6.,18.);
      float seam=bar(pane,.027),sash=bar(pane/vec2(3.,3.),.014);
      vec2 cell=floor(pane);
      vec2 light=texture2D(grain,cell*vec2(.127,.311)).rg;
      vec3 N=normalize(n+vec3(light.x-.5,light.y-.5,.25-light.x*.5)*.047);
      vec3 R=reflect(-eye,N);
      float view=clamp(1.-abs(dot(N,eye)),0.,1.);
      float sky=smoothstep(-.16,.68,R.y);
      float haze=texture2D(grain,R.xz*.41+R.y*.05).r;
      float gleam=pow(max(0.,dot(R,normalize(vec3(-.66,.71,.24)))),28.);
      vec3 glass=mix(vec3(.039,.189,.22),vec3(.101,.331,.469),sky);
      glass+=.251*smoothstep(.53,.85,haze)*sky;
      glass+=vec3(.049,.074,.078)*light.x+vec3(.095,.079,.052)*light.y;
      glass=mix(glass,vec3(.045,.184,.264)+vec3(.038,.37,.36)*light.x,night);
      glass+=vec3(1.21,1.18,.8)*(gleam+.27*view)*(.51-.44*night);
      glass=mix(glass,mix(vec3(.041,.169,.203),vec3(.642,.56,.317),sash),max(seam,sash));
      float alpha=clamp(.29+.27*sky+.29*view+.061*light.y+.11*gleam,.26,.81);
      gl_FragColor=vec4(glass,mix(alpha,1.,max(seam,sash)));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
 material.uniforms.night=night;
 const m=placeMesh(parent,geo,material,'Blue-green barrel glass');
 m.renderOrder=1;
}

// Vertical profiles are kept as indexed strips so every terrace and
// cornice is round, and a view from above cannot see through the floor.
function course(builder,profile,segments=120,start=0,arc=TAU){
 builder.patch(segments,profile.length-1,(u,v,i,k)=>{
   const [r,h,col]=profile[k];
   return [...P(start+u*arc,r,h),col];
 });
}
function arch(kit,c,x,y,z,r,h,d,w){
 const steps=10;
 for(let j=0;j<steps;j++){
   const a=pi*j/steps,b=pi*(j+1)/steps;
   kit.beam(c,[x+r*cos(a),y+h*sin(a),z],[x+r*cos(b),y+h*sin(b),z],w,d);
 }
}
function tracery(kit,x,y,z,r,h,tone){
 const low=y-r*.41,high=y+h;
 for(const s of [-1,1]){
   kit.beam(tone,[x,low,z],[x+s*r,y+.35*h,z],.44);
   kit.beam(tone,[x+s*r,y+.35*h,z],[x,high,z],.44);
 }
 kit.gem(mint,x,y+.34*h,z,.76,1.66,.53);
}

function galleries(a){
 const {stone,ribs,leaf,light,detail,spots,metal,root}=a;
 // A cloister under the high conservatory. The outer colonnade and the
 // interior walk have the same spring line despite their different spans.
 course(stone,[[0,0,slate],[134,0,slate],[134,9,slate],[136,10,ivory],[136,12,ivory],[0,12,chalk]]);
 course(stone,[[75,35,slate],[128,35,slate],[128,38,ivory],[126,39,chalk],[126,43,chalk],[77,43,chalk],[75,41,ivory],[75,35,slate]]);
 course(ribs,[[128.3,38,sea],[128.3,39.3,teal],[126.4,40,brass],[126.4,41,brass],[127.55,41.5,sea],[127.55,45,teal],[125,45,teal]]);
 course(ribs,[[74.7,36,sea],[74.7,39,teal],[76.5,39,brass],[76.5,43,brass],[75.8,43,sea],[75.8,45,teal],[78,45,teal]]);
 for(const r of [79,124]){
   const outward=r>100?1:-1;
   course(metal,[[r,56,brass],[r+3.52*outward,56.25,gilt],[r+3.52*outward,57.11,brass],[r,57.21,brass]]);
   for(let k=0;k<count;k++){
      const angle=(k+.5)*step,bay=stone.at(...P(angle,r,12),angle);
      const W=r*sin(step*.5),X=r*cos(step*.5);
      bay.block(slate,0,1.6,0,5.27,3.3,5.1);
      bay.post(ivory,0,11.5,0,1.65,18.4,8);
      bay.post(brass,0,3.44,0,2.25,.73,8);
      bay.post(chalk,0,16.61,0,2.11,1.63,8);
      const arc=stone.at(...P(k*step,X,12),k*step);
      arch(arc,chalk,0,16.71,0,W,6.78,3.42,2.6);
      const bands=detail.at(...P(k*step,X,12),k*step);
      arch(bands,brass,0,16.73,1.79*outward,W,6.71,.49,.62);
      const gem=light.at(...P(k*step,X,12),k*step);
      gem.gem(mint,0,22.04,outward*1.96,1.07,2.01,.84);
      // Delicate under-gallery lanterns, visible through the arcade.
      const pt=P(k*step,r-outward*4,29);
      if(k%2===1)spots.push([...pt,14,0xffdb83,1.19]);
      metal.gem(gilt,...pt,1.15,2.75,1.15);
   }
 }
 for(let k=0;k<count;k++){
   const angle=step*(k+.5);
   // The structural hoops are separate from the thin mullions on the glass.
   const ring=(axis,h,w)=>P(angle+w/(mid+(span+h)*cos(axis)),mid+(span+h)*cos(axis),57+(33+h)*sin(axis));
   ribs.patch(32,6,(u,v,i,j)=>{
     const [d,w,color]=[[-1.1,-1.9,ivory],[.62,-1.82,ivory],[1.08,-1.37,sea],[1.4,0,teal],[1.08,1.37,sea],[.62,1.82,ivory],[-1.1,1.9,ivory]][j];
     return [...ring(pi*u,d,w),color];
   });
   for(const s of [-1,1]){
      const R=mid+span*s;
      const support=stone.at(...P(angle,R,43),angle),inlay=metal.at(...P(angle,R,43),angle);
      support.block(chalk,0,7.1,0,3.6,14.5,2.82);
      inlay.block(sea,0,7.1,s*1.47,2.41,14.5,.73);
      inlay.block(gilt,0,7.1,s*1.85,.44,14.5,.22);
      support.block(ivory,0,2.26,0,4.93,3.31,3.3);
      support.block(brass,0,13.86,0,4.33,1.22,3.22);
   }
   if(k%12===0)continue;
   // Two storeys, with real trees and lamps behind the vault.
   const arc=k*step;
   const kit=stone.at(...P(arc,mid,43),arc),b=detail.at(...P(arc,mid,43),arc);
   const glow=light.at(...P(arc,mid,43),arc);
   for(const s of [-1,1]){
     kit.block(ivory,0,12,s*11.72,26.85,1.19,5.83);
     for(const x of [-7,7]){
       kit.post(slate,x,6,s*11,.73,12,6);
       b.post(brass,x,15,s*14,.27,5.45,6);
       glow.gem(k%3===0?mint:0xffd880,x,18,s*14,1.06,2.05,.98);
     }
     b.block(brass,0,16,s*14,24.88,.38,.38);
   }
   for(let j=-1;j<=1;j+=2){
     const pos=P(arc+j*.048,mid+8*sin(k*12.24),43);
     tree(a,...pos,10+4*cos(k*1.21+j),.81);
   }
   const hue=k%4===2?0xffbf5e:0x46fff0;
   spots.push([...P(arc,mid,58),39,hue,.74]);
 }
 vault(root);
}

function paving(a,W,C,D,side){
 // The hall and the ground use the same world-space tile projection.
 const geom=new T.PlaneGeometry(2*W,D);geom.rotateX(-pi*.5);
 const m=new T.MeshStandardMaterial({roughness:.61});
 m.onBeforeCompile=s=>{
   s.uniforms.path={value:a.walk};
   s.vertexShader='varying vec2 hallXZ;\n'+s.vertexShader.replace('#include <begin_vertex>',
     '#include <begin_vertex>\nhallXZ=(modelMatrix*vec4(position,1.)).xz;');
   s.fragmentShader='uniform vec4 path; varying vec2 hallXZ;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 d=normalize(path.zw-path.xy),offset=hallXZ-path.xy;
      float x=dot(offset,vec2(-d.y,d.x)), y=dot(offset,d);
      float inset=${W.toFixed(2)}-abs(x);
      float aa=clamp(max(length(dFdx(hallXZ)),length(dFdy(hallXZ)))*.58,.055,4.);
      float fine=1.-smoothstep(.26,1.12,aa);
      float band=1.-smoothstep(.29,.39+aa,abs(inset-.96));
      float trim=1.-smoothstep(.08,.21+aa,abs(inset-1.82));
      vec3 gold=vec3(.88,.56,.18),glow=vec3(0.),pave,rim;
      ${jadePaving}
      diffuseColor.rgb=pave;
   `);
 };
 m.customProgramCacheKey=()=>'observatory-walk-'+W;
 const floor=placeMesh(a.root,geom,m,'Jade promenade');
 floor.position.set(0,hallDeck+.046,C*side);
}
function bridge(a,side){
 const {stone,metal,detail,ribs,light,spots}=a;
 const turn=side===1?0:pi,local=m=>m.at(0,0,0,turn);
 const slab=local(stone),trim=local(metal),lines=local(detail),lights=local(light);
 const y=hallDeck,outer=side>0?189:107,W=side>0?10.68:6.28;
 const D=outer-24,C=(outer+24)/2;
 slab.block(chalk,0,y-2.3,C,2*W+4.4,4.47,D);
 slab.block(ivory,0,y-4.49,C,2*W+5.68,1.11,D-.5);
 slab.block(sea,0,y-.14,C,2*W,.31,D+.12);
 paving(a,W,C,D,side);
 if(side>0){
   // Set the end into the road, with a low, flush stone threshold.
   for(const s of [-1,1]){
     slab.block(slate,s*(W+1),y-.78,outer+.13,2.21,1.81,1.98);
     slab.post(ivory,s*(W+1),y+1.2,outer-.22,1.64,4.23,8);
     trim.cap(brass,s*(W+1),y+3.83,outer-.22,1.71,1.87,8,.24);
   }
   slab.block(0x49716d,0,y-.52,outer+1,2*W,.42,2.27,0,.28);
   trim.block(brass,0,y+.09,outer-.18,2*W,.184,.44);
 }
 for(const s of [-1,1]){
   const x=(W+1.37)*s;
   trim.block(brass,(W-1.25)*s,y+.082,C,.58,.17,D);
   trim.block(brass,x,y+3.5,C,.53,.63,D);
   lines.block(gilt,x,y+1.27,C,.33,.33,D);
   const n=Math.ceil(D/9);
   for(let i=0;i<=n;i++){
     const z=25+(D-1.51)*i/n;
     slab.post(ivory,x,y+1.59,z,.77,4.39);
     trim.cap(brass,x,y+4.18,z,.91,1.06,6,.21);
     if(i%3===0||i===n){
       lights.gem(mint,x,y+5.46,z,.61,1.33,.61);
       spots.push([...slab.p(x,y+5.46,z),8,mint,.68]);
     }
   }
   const bays=side>0?[[25,74],[132,178]]:[[25,74]];
   for(const [lo,hi] of bays){
     const rise=side>0&&lo>100?24:27;
     const points=Array.from({length:21},(_,j)=>{
       const t=pi*j/20;
       return slab.p(x,y-5.61-rise*(1-sin(t)),lo+.5*(hi-lo)*(1-cos(t)));
     });
     stone.cane(chalk,points,1.51,1.51,22,6);
     for(const p of points)p[0]+=s*side*1.27;
     detail.cane(brass,points,.34,.34,22,4);
     for(const z of [lo,hi]){
       const h0=z>150?40:9;
       slab.post(slate,x,(y+h0)/2,z,1.8,y-h0,8);
       slab.post(ivory,x,y-5,z,2.41,4.1);
     }
     for(let i=1;i<8;i++){
       const h=rise*(1-sin(pi*i/8))+.82,z=lo+.5*(hi-lo)*(1-cos(pi*i/8));
       lines.block(slate,x,y-5.02-h*.5,z,.73,h,.76);
     }
   }
 }
 // The portals replace one glazed bay, with a barrel vault at right
 // angles to its neighbours. The north landing accepts the mirror ramp.
 for(const z of [76,129]){
   const w=W+2.7;
   arch(slab,ivory,0,y+9.22,z,w,13.61,4.6,3.76);
   arch(trim,brass,0,y+9.23,z+2.44,w,13.61,.74,.83);
   for(const s of [-1,1]){
      slab.post(ivory,s*w,y-5.48,z,1.98,30);
      trim.post(brass,s*w,y+9.17,z,2.47,1.57);
      slab.post(slate,s*w,y-2.01,z,2.64,5.81);
      slab.block(chalk,s*w,y+2.81,z,4.6,3.76,4.6);
      trim.cap(sea,s*w,y+16.9,z,2.23,16,7);
      lights.gem(mint,s*w,y+25.3,z,.81,2.1,.81);
   }
   const front=z===76?-1:1;
   trim.wheel(brass,0,y+22.24,z+2.7*front,3.81,.77,20);
   lights.gem(mint,0,y+22.2,z+2.87*front,1.88,3.82,1.69);
   spots.push([...slab.p(0,y+22.24,z+3.2*front),22,0x7afffd,.84]);
 }
 for(let j=0;j<7;j++){
   const z=75.2+9.08*j;
   const c=j%3===0?gilt:teal;
   const bow=Array.from({length:17},(_,i)=>slab.p((W+3.04)*cos(i*pi/16),y+9.21+14.47*sin(pi*i/16),z));
   metal.cane(c,bow,.58,.58,16,5);
   if(j%3===0)lights.gem(mint,0,y+24.23,z,.82,1.88,.84);
 }
 ribs.patch(24,5,(u,v,i,j)=>{
   const p=slab.p((W+2.73)*cos(pi*u),y+9.1+14*sin(pi*u),74.76+55.42*v);
   return [...p,(i%4)===0?0x2a7e85:j%2?0x0b364e:0x185461];
 });
}

// The existing depression is a stepped slope, about seventy units deep.
// Cut-stone weirs hug its lip. Each stream curls inward to the shallow
// channel at the foot of the gallery, with broken rock visible between.
function ravine(a,ctx){
 const {root,rnd,stone,metal,ribs,leaf,detail,light,spots}=a;
 const gorge=new Garden(root,'Shale and ivy beneath the rim','stone');
 const water=new Garden(root,'Ring of water','enamel');
 water.material.roughness=.18;water.material.metalness=.19;
 course(water,[[134,12.06,sea],[136,12.15,0x359286],[140,12.15,0x2a6c70],[149,12.15,0x174c53]],168);
 course(metal,[[133.6,12.14,teal],[134.8,12.24,gilt],[135.9,12.24,teal]],120);
 const jets=new Garden(root,'Weir cascades','water');
 const uv=[];
 const columns=44,tau=TAU/columns;
 for(let i=0;i<columns;i++){
   const b=tau*i;
   if(i%22===0)continue;
   const loc=(builder,r,y=0)=>builder.at(...P(b,r,y),b);
   const fall=[3,10,15,19,25,31,37,41].includes(i);
   const color=shade(0x43484a,0xa99c80,rnd()*.62);
   const start=137.6+rnd()*3.1,slip=3.7*rnd();
   for(let j=0;j<5;j++){
      const theta=b+(.5-j/4)*tau,w=2.4+2*rnd();
      const r=start+5.4*rnd(),toe=8+3*rnd();
      const h=[0,9,14,33,36,43,53,58,58,57];
      const d=[-1,-1,2.2,9.6,12,15,21,23.71,30,44];
      gorge.patch(5,9,(u,v,k,l)=>{
        const edge=sin(pi*u)*(1+cos(39*b+v*12)*.4)*w;
        const radius=r+d[l]+.94*sin(l*79+i)+slip-edge+2.4*cos(13*theta+31*v);
        const moss=l>=8;
        const col=moss?shade(0x254832,0x78933f,rnd()*.66):shade(color,0x28433e,.46*rnd()+.21*(l%3===1));
        return [...P(theta+tau*(u-.5)*.32,radius,toe+h[l]+2.1*sin(k*3+i+j+v*7)),col];
      });
   }
   const edge=loc(stone,180,68.72);
   edge.block(slate,0,-1.1,0,26.39,3,8.53);
   edge.block(shade(slate,chalk,rnd()*.39),0,.94,0,26.51,1.71,9.13);
   edge.block(0xad9e70,0,1.86,3.64,26.45,.14,.32);
   if(!fall){
     const wood=loc(metal,178,70);
     for(let k=-1;k<=1;k++)wood.post(teal,8.3*k,2.18,0,.62,4.5,6);
     wood.block(brass,0,4.36,0,25.83,.55,.51);
     // Low planted beds sit just inside the rail. Only some spill over
     // the drop. Anchor each cluster to the same curve as its stem.
     const r=174.87;
     if((i%2||i%3===0)&&i!==21){
       tree(a,...P(b+.008,r,70),12+rnd()*13,.89);
       if(rnd()>.46)tree(a,...P(b-.028,r,70),6+rnd()*10,.71);
     }
     for(let k=-1;k<2;k++){
       const at=b+.039*k,spread=3.6+rnd()*2.2;
       const base=shade(0x153331,0x799b54,rnd()*.48);
       leaf.oval(base,...P(at,174,68.59+rnd()),spread,2.72,2.51,at);
       if(rnd()>.54)continue;
       const H=10+rnd()*29;
       const vine=[];
       for(let m=0;m<8;m++){
          const u=m/7,drop=H*u,aa=at+.012*sin(6*u+i);
          const v=P(aa,174-4.6*Math.sin(pi*u)-drop*.64,69.45-drop);
          vine.push(v);
          const w=spread*(.24+.44*(1-u));
          leaf.oval(shade(base,0x80b044,rnd()*.41),...v,w,w*1.29,w*.91,aa);
          if(m%2===0)for(const s of [-1,1]){
             const p=P(aa+s*w*.0062,Math.hypot(v[0],v[2])-1,v[1]);
             detail.oval(shade(base,0x89a04d,rnd()*.61),...p,.93*w,w,.61*w,aa);
          }
       }
       leaf.cane(0x203e32,vine,.54,.13,8,4);
     }
     continue;
   }
   const p=loc(metal,177,69);
   p.block(sea,0,1.93,0,15,.47,8);
   for(const s of [-1,1]){
     p.block(ivory,8*s,1.91,0,2,3.01,11);
     p.cap(brass,8*s,6.05,-3,1.44,7,6,.44);
     light.gem(mint,...p.p(8*s,11,-3),1,2.1,1);
     spots.push([...p.p(8*s,11,-3),17,mint,.71]);
   }
   jets.patch(10,29,(u,v)=>{
     const w=2*u-1,h=v*60;
     const r=179-44*v-7.34*sin(v*pi)+.54*sin(u*32+v*5);
     uv.push(u,v,i);
     return [...P(b+w*(.031+.012*v)+.005*sin(4*v+i),r,71.58-h),mint];
   });
   for(let t=0;t<8;t++)water.oval(0xa6e8dc,...P(b+(rnd()-.5)*.089,136+rnd()*3.4,12.14),2.76,.86,1.67,b);
 }
 gorge.mount();water.mount();
 const falls=jets.mount();
 falls.geometry.setAttribute('sheet',new T.Float32BufferAttribute(uv,3));
 falls.material=new T.ShaderMaterial({uniforms:{noise:{value:texture()},time:ctx.time,dusk:night},
   side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
   vertexShader:`attribute vec3 sheet;varying vec3 v;void main(){v=sheet;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec3 v;uniform sampler2D noise;uniform float time,dusk;
    void main(){
       vec3 f=texture2D(noise,vec2(v.x*.4+v.z*.217,v.y*.58-time*.32)).rgb;
       float lift=dot(f,vec3(.49,.36,.15));
       float a=sin(v.x*3.14159);
       vec3 col=mix(vec3(.14,.47,.47),vec3(.76,.974,1.),smoothstep(.31,.74,lift+v.y*.19));
       gl_FragColor=vec4(col*(1.-dusk*.49),a*(.28+lift*.71));
    }`});
 falls.renderOrder=2;
}

function tree(a,x,y,z,h,w=1){
 const {leaf,ribs,rnd}=a;
 const color=shade(0x124a40,0x79aa46,rnd()*.54);
 ribs.cone(0x634530,x,y+h*.22,z,.67*w,h*.46,5,.69);
 for(let i=0;i<4;i++){
   const v=i/4,r=Math.min(3.71,h*.24)*w*(1-.83*v);
   leaf.oval(shade(color,0xb1cb59,.04+.36*v),x+.56*w*sin(i*phi),y+h*(.39+.62*v),z+.41*w*cos(i*phi),
     r,h*.279,r,phi*i,true);
 }
}
function gardens(a){
 const {leaf,stone,metal,light,ribs,detail,spots,rnd}=a;
 course(ribs,[[31,12.2,brass],[32.2,12.2,gilt],[33.2,12.2,sea],[39,12.2,teal],[40,12.2,brass]]);
 for(let i=0;i<12;i++){
   const b=(i+.5)*TAU/12;
   const angle=b-.192;
   course(stone,[[49,11.9,slate],[49,14.18,ivory],[69,14.18,ivory],[69,11.9,slate]],12,angle,.384);
   course(leaf,[[50,14.31,0x39755a],[68.13,14.31,0x97b35a]],12,angle+.013,.358);
   for(let k=0;k<5;k++){
     const t=b+(k-2)*.061;
     tree(a,...P(t,k%2?56:63,14),7+rnd()*11);
     for(let j=0;j<3;j++)leaf.oval(j%2?0x3a8058:0xa0b65a,...P(t,51+j*4.35,15.19),2.71,1.84,2.58,t);
   }
   const pavilion=metal.at(...P(b,46,13),b);
   pavilion.post(q.ink,0,2,0,.88,5);
   pavilion.wheel(gilt,0,6,0,2.34,.34);
   light.gem(mint,...P(b,46,19),1.27,2.4,1.28,b);
   spots.push([...P(b,46,19),21,mint,.78]);
   // Turquoise garden balconies face the basin. Leave both approaches open.
   if(i%6===0||i%6===5)continue;
   const pier=stone.at(...P(b,132,0),b),rail=detail.at(...P(b,132,0),b);
   pier.cap(slate,0,27,0,11.22,-16,12,.44);
   pier.post(ivory,0,35,0,12.28,3.74,16);
   pier.post(brass,0,37.15,0,12.56,.66,16);
   pier.post(q.moss,0,37.69,0,11.76,.61,16);
   for(let j=0;j<3;j++){
     tree(a,...pier.p((j-1)*5.44,38,3.31+1.86*cos(j*3)),13+rnd()*12);
   }
   for(let j=0;j<10;j++){
     const aa=j*pi/9,x=11.85*cos(aa),z=11.85*sin(aa);
     rail.post(chalk,x,39,z,.47,4);
     if(j>0)rail.beam(brass,[x,41,z],[11.85*cos(aa-pi/9),41,11.85*sin(aa-pi/9)],.5);
   }
 }
}

// A tapered, fluted spire rather than a stack of cones. The gold
// diagonals meet at the collars instead of drifting off the surface.
function needle(a){
 const {stone,metal,ribs,spots,light,detail,root}=a;
 const face=new Garden(root,'Deep blue fluted needle','enamel',true);
 face.material.roughness=.26;face.material.metalness=.38;
 const flutes=16,arc=TAU/flutes;
 const shape=[[12,32],[27,31],[44,27.5],[70,26],[103,23.51],[157,20],[223,14.61],[288,9.45],[345,4.57],[388,.13]];
 const radius=y=>{
   const i=shape.findIndex(v=>v[0]>=y);
   if(i<=0)return shape[0][1];
   const [a,r]=shape[i-1],[b,s]=shape[i];return lerp(r,s,(y-a)/(b-a));
 };
 const point=(b,y,k=0)=>P(b,radius(y)+k,y);
 for(let i=0;i<flutes;i++){
   const a=i*arc;
   face.patch(6,shape.length-1,(u,v,k,j)=>{
     const [h,r]=shape[j],b=a+(u-.5)*arc;
     const c=[0x6b9a9c,0x194255,0x0b273d,0x1e485b,0x142d42,0x153143,0x52707d][k];
     const reflect=.06+.11*Math.max(0,sin(b*3)+v*.2)*Math.abs(k-1)/5;
     return [...P(b,r*(1-.039*sin(pi*u)),h),shade(c,0x468393,reflect)];
   });
   const edge=a+arc*.5;
   for(const [h0,h1,w,color] of [[13,98,1.85,ivory],[98,223,.91,brass],[223,387,.63,gilt]]){
     const points=shape.filter(([h])=>h>h0&&h<h1).map(([h])=>point(edge,h));
     metal.cane(color,[point(edge,h0),...points,point(edge,h1)],w,h1>300?.077:w*.51,8);
   }
   for(const [low,high] of [[86,155],[155,221],[221,286],[286,345]]){
     for(const s of [-1,1]){
       const seam=[point(a,low,-.31),point(a+s*.44*arc,low+(high-low)*.37,.28),
          point(a+s*.48*arc,low+(high-low)*.61,.29),point(a,high,-.27)];
       detail.cane(i%4===0?gilt:brass,seam,.29,.22,8,4);
     }
     if(i%2===0)light.gem(0x7bfff4,...point(a,low,.02),.86,4.52,.85,a);
   }
   const buttress=stone.at(...P(edge,28.14,0),edge);
   const mount=metal.at(...P(edge,28.14,0),edge);
   buttress.block(chalk,0,35,0,3.66,44,6.85,-.02,-.078);
   buttress.beam(ivory,[0,49,1.82],[0,105,-4.9],2.27,3.13);
   mount.beam(brass,[0,18,4.7],[0,80,.91],.98,1.62);
   mount.cap(brass,0,42,4,1.55,29,6);
   if(i%4!==0){
      const window=light.at(...P(a,28.53,0),a);
      window.block(i%2?0x51bdbc:0xffd87d,0,49.71,0,2.23,22,1.1,0,-.11);
      window.gem(mint,0,61,-1.35,1.25,4,1.13);
   }
 }
 face.mount();
 for(const [h,t] of [[14,2.97],[24,1.36],[67,1.72],[84,1.11],[156,.73],[220,.57],[286,.52],[344,.48]]){
   const r=radius(h);
   course(metal,[[r-1.42,h-t,navy],[r+1.16,h-t,brass],[r+1.49,h,gilt],[r+.99,h+t,brass],[r-1.35,h+t,sea]],64);
 }
 for(const [y,r] of [[113,31],[168,26],[242,21],[301,15]]){
   light.hoop(mint,0,y,0,r,1.23,0,pi/2,64);
   metal.hoop(brass,0,y-1.41,0,r-.36,.44,0,pi/2,64);
   for(let i=0;i<4;i++)spots.push([...P(i*pi/2,r,y),19,mint,.68]);
 }
 for(const angle of [0,pi]){
   const door=ribs.at(...P(angle,25.71,hallDeck),angle);
   const mold=metal.at(...P(angle,25.71,hallDeck),angle);
   const glass=light.at(...P(angle,25.71,hallDeck),angle);
   door.block(onyx,0,7.85,0,16.5,17.9,3.12);
   door.block(sea,0,14.68,0,12.49,12,2.63,pi/4);
   arch(mold,gilt,0,13,1.67,7.66,9,1.08,1.28);
   for(const s of [-1,1]){
     mold.post(ivory,s*7.72,6.53,1.65,1.05,13.3);
     mold.block(teal,s*3.59,6,1.86,6.87,12,.97);
     mold.block(brass,s*3.59,6,2.33,5.74,10.47,.22);
     mold.block(sea,s*3.59,6,2.55,5.15,9.93,.25);
     tracery(mold,s*3.59,3.44,2.81,2,6.67,gilt);
   }
   mold.wheel(gilt,0,16.21,2,3.44,.54,16);
   glass.gem(mint,0,16.21,2.18,1.91,3.42,1.3);
   spots.push([...door.p(0,16.21,3.8),20,mint,.93]);
 }
 light.gem(0xe2ffff,0,388,0,1.5,4.81,1.5);
 spots.push([0,389,0,30,0xc5ffff,1.33]);
}

// Three differently inclined bands revolve around a common vertical axis.
// The lowest point of the innermost orbit stays above the highest portal.
function armillary(root,ctx){
 const orbits=[];
 for(const [i,[r,h,slope,rate]] of [[109,207,.848,.116],[96,197,-.59,-.174],[82,176,.085,.081]].entries()){
   const ring=group(root,'Celestial band '+(i+1),0,h,0);
   const band=group(ring,'Ecliptic');band.rotation.x=slope;
   const rim=new Garden(band,'Polished armillary','metal'),fire=new Garden(band,'Silvered orbit','light');
   const profile=[[r-2.21,-.76,ivory],[r+2.21,-.76,sea],[r+2.21,.7,teal],[r-2.21,.7,ivory],[r-2.21,-.76,brass]];
   course(rim,profile,128);
   rim.material.metalness=.34;rim.material.roughness=.18;
   fire.hoop(i===1?0xadfff2:0x65dfee,0,.42,0,r+2.35,.59,0,pi/2,100);
   for(let j=0;j<36;j++){
     const b=j*TAU/36;
     const q=rim.at(...P(b,r,0),b);
     q.block(gilt,0,.94,0,.72,.52,j%3?4.3:7.62);
     if(j%9===0)fire.gem(mint,...P(b,r,0),1.65,2.67,4.36,b);
   }
   rim.mount();fire.mount();
   orbits.push({ring,rate,i});
 }
 const chart=group(root,'Platonic crystals');
 const glass=new T.MeshStandardMaterial({color:0x6fdae5,roughness:.17,metalness:.31,flatShading:true,
    emissive:0x218aa4,emissiveIntensity:.59,transparent:true,opacity:.63,depthWrite:false});
 const line=new T.LineBasicMaterial({color:0xa3fffc});
 const shapes=[new T.IcosahedronGeometry(1),new T.OctahedronGeometry(1),new T.DodecahedronGeometry(1)];
 const edges=shapes.map(s=>new T.EdgesGeometry(s));
 const gems=[[0,135,167,14,.178],[1,136,216,10,.178],[2,118,256,12,-.12],
   [0,127,119,7,-.17],[1,156,197,11,-.12],[0,106,288,9,.11]].map(([n,r,h,size,rate],i)=>{
   const m=placeMesh(chart,shapes[n],glass,'Floating crystal');
   m.scale.setScalar(size);
   const edge=new T.LineSegments(edges[n],line);edge.raycast=()=>{};m.add(edge);
   return {m,r,h,i,rate};
 });
 ctx.anim.push(t=>{
   if(!ctx.active())return;
   for(const {ring,i,rate} of orbits)ring.rotation.y=rate*t+i*1.73;
   chart.visible=ctx.camera.position.distanceToSquared(root.position)<2410**2;
   if(!chart.visible)return;
   for(const {m,r,h,i,rate} of gems){
     const a=t*rate+i*phi;
     m.position.set(r*sin(a),h+sin(.68*t+i)*6,r*cos(a));
     m.rotation.set(.23*t+i,a,.47*t-i);
   }
 });
}

export function torusHall(root,ctx){
 const near=closeWork(root,ctx,1215);
 const a={root,walk:ctx.walk,rnd:seed(9107),spots:[],
    stone:new Garden(root,'Ivory limestone','stone',true),
    ribs:new Garden(root,'Verdigris ribs','metal',true),
    metal:new Garden(root,'Chased brass','metal'),
    light:new Garden(root,'Aqua tracery','light'),
    leaf:new Garden(root,'Orangery and cypresses','flora'),
    detail:new Garden(near,'Gilt inlay and balustrades','metal')};
 a.metal.material.metalness=.39;a.metal.material.roughness=.37;
 a.ribs.material.roughness=.41;a.ribs.material.metalness=.13;
 galleries(a);gardens(a);ravine(a,ctx);bridge(a,1);bridge(a,-1);needle(a);armillary(root,ctx);
 finish(near,a.stone,a.ribs,a.metal,a.light,a.leaf,a.detail);
 lights(root,a.spots,ctx.time,.21,2140,.031);
}
