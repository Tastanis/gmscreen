import {ornamental} from './silver-arbor.js';
import {recital,passageDoor,press} from './silver-venues.js';
import {speakingCourt} from './tenement-passage.js';
import * as T from 'three';
import {rng,outer,local,inset,dist2,outsideLot} from './civic-plan.js';
import {workshop,lights,nearby,tau} from './campus-craft.js';

const {sin,cos,PI}=Math;
const gilt=0xc1995a,stone=0xc5b6a0,pearl=0xf2e7cf,bronze=0x886644,iron=0x30293f,slate=0x484255;
const radial=(r,h,a)=>[r*sin(a),h,r*cos(a)];
const stroke=(w,x1,z1,x2,z2,r,color)=>w.bar(color,[x1,.327,z1],[x2,.327,z2],r,r,5,'metal');

// Reuse two small tiling maps on the public courts, with the texture
// coordinates measured in metres to keep the mortar lines consistent.
function floorFinish(dark,renderer){
 const c=document.createElement('canvas');c.width=c.height=512;
 const g=c.getContext('2d'),rnd=rng(5878);
 g.fillStyle=dark?'#1d1e29':'#8e8171';g.fillRect(0,0,512,512);
 for(let i=0;i<16;i++)for(let j=-1;j<8;j++){
   const x=j*64+(i%2)*32,y=i*32;
   const grad=g.createLinearGradient(x,y,x+55,y+32);
   const colors=dark?['#45404d','#463944','#453e4a','#363241','#554756']:['#cdbda9','#d4c7b5','#cbb9a3','#b7aa9b','#decfba'];
   grad.addColorStop(0,colors[Math.floor(rnd()*5)]);grad.addColorStop(1,colors[Math.floor(rnd()*5)]);
   g.fillStyle=grad;g.fillRect(x+1,y+1,62.5,30.5);
   g.fillStyle='rgba(255,235,213,.16)';g.fillRect(x+1,y+1,62,1.4);
 }
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(1/41,1/41);
 tex.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),6);
 return new T.MeshStandardMaterial({map:tex,roughness:.79});
}
function court(g,map,x,z,halfW,halfD,cut){
 const w=halfW,h=halfD,c=Math.min(cut,h,w);
 const corners=[[-w,-h+c],[-w+c,-h],[w-c,-h],[w,-h+c],[w,h-c],[w-c,h],[-w+c,h],[-w,h-c]];
 const floor=new T.Shape(corners.map(([u,v])=>new T.Vector2(u,-v)));
 const geo=new T.ExtrudeGeometry(floor,{depth:.58,bevelEnabled:false,steps:1});
 geo.rotateX(-PI/2);
 const m=new T.Mesh(geo,map);m.receiveShadow=true;m.position.set(x,-.34,z);
 m.name='Paved forecourt';g.add(m);
 const wks=workshop(g,'Forecourt edge');
 for(let i=0;i<8;i++){
   const [a,b]=corners[i],[u,v]=corners[(i+1)%8];
   stroke(wks,x+a*.976,z+b*.976,x+u*.976,z+v*.976,.165,gilt);
 }
 wks.finish();
}
function steps(w,z0,z1,width,h,n,az=0,c=stone){
 // Seat the top tread under the lip of the old foundation. The last
 // tread lands on the path even if the model has a wide roof overhang.
 const dx=sin(az),dz=cos(az),d=(z1-z0)/n;
 for(let i=0;i<n;i++){
   const y=h-(h-.46)*i/(n-1),z=z0+d*(i+.5);
   w.box(i%2?c:stone,dx*z,(y-.14)/2,dz*z,width,y+.14,d+.055,az);
   w.box(gilt,dx*(z+d*.42),y+.018,dz*(z+d*.42),width,.061,.12,az,'metal');
 }
 for(const v of [-1,1]){
   const side=width*.5+.56;
   const pt=(z,y)=>[dx*z+v*dz*side,y,dz*z-v*dx*side];
   w.bar(slate,pt(z0,h+.32),pt(z1,.94),.69,.69,6);
   w.bar(gilt,pt(z0,h+.92),pt(z1,1.56),.154,.154,5,'metal');
   for(let j=0;j<2;j++){
      const p=pt(j===0?z0:z1,j===0?h:.48);
      w.box(slate,p[0],p[1]+.53,p[2],1.31,1.87,1.31,az);
      w.cyl(gilt,p[0],p[1]+1.52,p[2],.92,.92,.23,8,0,'metal');
      w.bead(0xffe6b9,p[0],p[1]+2.16,p[2],.48,.77,.48,0,'lamp',1);
   }
 }
}

function cypress(w,x,y,z,k,seed,atDusk){
 const palette=atDusk?[0x20413a,0x284743,0x345148,0x496456]:[0x234332,0x305641,0x48694e,0x698356];
 w.cyl(0x4a3735,x,y+2.6*k,z,.61*k,.36*k,5.2*k,7);
 for(let h=0;h<5;h++){
    const a=h*2.41+seed,r=(3.13-.449*h)*k;
    w.bead(palette[Math.min(3,h)],x+.41*k*sin(a),y+(6.5+h*2.88)*k,z+.41*k*cos(a),r,(4.84-.26*h)*k,r*.947,[.067,a,.046],'matte',1);
    if(h<4)w.bead(palette[h],x+1.43*k*sin(a+1),y+(6.3+2.81*h)*k,z+1.43*k*cos(a+1),r*.61,3.36*k,r*.69,[.14,a,.032],'matte');
 }
}
function planter(w,x,z,k,day=false,y=.26){
 const c=day?stone:slate;
 w.cyl(c,x,y+1.16*k,z,2.43*k,3.046*k,2.34*k,10);
 w.cyl(gilt,x,y+2.44*k,z,3.15*k,3.15*k,.37*k,10,0,'metal');
 w.cyl(0x43382e,x,y+2.66*k,z,2.91*k,2.91*k,.13*k,10);
 cypress(w,x,y+2.68*k,z,.77*k,x*.61,!day);
}

function cottage(ctx){
 passageDoor(ctx);
 const {g,w,f,lamps}=ctx;
 const rnd=rng(396);
 const white=0xeadeca,rose=[0xf7b4b9,0xf6e6d3,0xad72aa,0xd394c7];
 const pt=(r,a,y)=>radial(r,y,a);
 // The front gate faces the cross walk. Leave a clear gap for its apron.
 for(let i=0;i<36;i++){
   const a=i/36*tau;
   if(i<2||i>34)continue;
   const [x,,z]=radial(31,0,a);
   w.box(white,x,1.86,z,.59,3.74,.59,a);
   w.box(white,x,3.8,z,.84,.21,.84,a);
   w.cyl(gilt,x,4.12,z,.51,.04,.531,6);
   const b=(i+1)/36*tau;
   if(i!==34){
     for(const h of [.85,2.64])w.bar(white,pt(31,a,h),pt(31,b,h),.176);
     for(let j=1;j<=4;j++){
       const q=a+(b-a)*j/5;
       f.box(white,...pt(31,q,1.62),.45,2.94,.204,q);
       f.cyl(white,...pt(31,q,3.22),.29,.01,.342,5);
     }
   }
   for(let j=0;j<3;j++){
     const q=a+(rnd()-.5)*.135;
     const [u,,v]=radial(26+2.24*rnd(),0,q);
     w.bead(j>0?0x426449:0x658254,u,1.2,v,2.24,1.15+rnd()*.96,1.97,q,'matte',1);
     for(let k=0;k<4;k++)f.bead(rose[(i+j+k)%4],u+rnd()*2.67-1.33,2.31+.54*rnd(),v+rnd()*2.4-1.2,.456,.492,.457,q,'matte');
   }
 }
 for(let d of [-1,1]){
   w.cyl(white,d*7.46,2.5,30,1.09,.77,5.12,8);
   w.cyl(gilt,d*7.46,5.16,30,1.14,1.166,.36,8,0,'metal');
   w.bead(0xffe1b5,d*7.46,6.19,30,.751,1.013,.751,0,'lamp',1);
   lamps.push([d*7.46,6.19,30,12,0xffca88,1.13]);
   for(const [u,v] of [[20,-7],[15,-19]])cypress(w,d*u,.13,v,.94,v,false);
 }
 for(const d of [-1,1])ornamental(g,ctx.camera,ctx.anim,21.39*d,.095,10.306,8.2,d>0?17.54:19.03,d*1.066,'blossom');
 steps(w,17.95,24,8,2.03,5);
 for(let i=0;i<8;i++){
   w.box(i%2?pearl:stone,0,.153,24.59+i*1.74,9.86,.611,1.65);
   for(let d of [-1,1])w.box(gilt,d*4.44,.46,24.59+i*1.74,.156,.064,1.63,0,'metal');
 }
}

// Two industrial buildings use folded roofs with different pitches. All
// flashing, glazing and glazing bars sit parallel to the individual folds.
function works({g,w,f,lamps,dark,bright},hatch){
 const [ridges,pitch,run,top,width]=hatch?[6,.4305,70/6,22.91,21.92]:[4,.452,20,38.58,30.68];
 const theta=Math.atan(pitch),scale=Math.hypot(1,pitch);
 const verdigris=hatch?0x8d7d89:0x9b6450,glass=hatch?0x8366a8:0xda9360;
 const skew=[theta,0,0];
 for(let i=0;i<ridges;i++){
    const a=run*(i-ridges/2);
    w.box(verdigris,0,top+.14,a,2*width+.72,.35,.62,0,'metal');
    w.box(iron,0,top-run*pitch+.11,a+run-.18,2*width,.38,.47,0,'metal');
    for(const sign of [-1,1]){
       for(const x of [width-.25,width*.5,2.68]){
         f.box(verdigris,sign*x,top-run*pitch/2+.14,a+run/2,.23,.31,run*scale,skew,'metal');
       }
       // Keep the existing brass roof vents and the two original flues.
       if(!hatch&&(i===1||i===2))continue;
       const x=sign*(hatch?10.02:12.74),ww=hatch?12.32:17.26;
       const mid=.40*run,depth=.414*run,span=depth*scale;
       const y=top-mid*pitch,z=a+mid;
       w.box(iron,x,y+.32,z,ww+.69,.71,span+.6,skew,'metal');
       w.box(glass,x,y+.694,z,ww,.186,span,skew,'lamp');
       for(let j=0;j<=5;j++)w.box(gilt,x+ww*(j/5-.5),y+.865,z,.21,.232,span+.23,skew,'metal');
       for(let j=-1;j<=1;j++){
          w.box(gilt,x,y+.886-pitch*depth*j*.5,z+depth*j*.5,ww+.46,.27,.232,skew,'metal');
          f.box(iron,x,y+.84-pitch*depth*j*.5,z+depth*j*.5,ww+.51,.224,.386,skew);
       }
    }
 }
 const front=hatch?36.68:42.926, half=hatch?5.61:8.67, height=hatch?6.66:10.42;
 // Paired iron hinges and a bright, split locking plate sit on the
 // wooden leaf below the pointed head. Leave the original wax seal clear.
 for(const d of [-1,1]){
    for(const k of [.24,.74]){
       f.box(iron,d*half*.62,k*height+1.2,front,half*.78,.453,.35,0,'metal');
       for(let j=0;j<4;j++)f.bead(bronze,d*half*(.35+j*.192),k*height+1.2,front+.26,.124,.124,.101,0,'metal');
    }
    f.box(bronze,d*.68,height*.51+1.47,front,.66,1.69,.27,0,'metal');
    f.band(gilt,d*.69,height*.51+1.31,front+.234,.38,.098,[0,0,0],'metal',14);
    const x=d*half*1.44,light=hatch?0xdfbeff:0xffcf78;
    w.box(iron,x,height+1.29,front-1.14,.69,.65,2.54,0,'metal');
    w.cyl(bronze,x,height+.81,front,1,.62,.58,8,0,'metal');
    w.cyl(light,x,height-.38,front,.53,.73,1.95,6,0,'lamp');
    w.cyl(iron,x,height-1.61,front,.19,.82,.63,8);
    lamps.push([x,height-.38,front+.23,11,light,1.27]);
 }
 if(hatch){
    court(g,dark,0,0,31.4,40.6,5.8);
    steps(w,37.1,41.26,13.3,.98,3);
    for(const d of [-1,1]){
       planter(w,d*20.94,37.84,.577);
       // A liquid-filled indicator and a protective bronze hoop on the end
       // wall distinguish the hatchery from the red wax works.
       const x=d*12.95;
       w.cyl(iron,x,6.3,35.71,1.11,1.11,9.56,10,0,'metal');
       w.cyl(0x9e74c7,x,5.3,36.01,.943,.943,6.88,10,0,'lamp');
       for(let i=0;i<4;i++)w.band(bronze,x,2.1+i*2.91,35.8,1.24,.22,undefined,'metal');
    }
 }else{
    court(g,bright,0,0,38.84,47.4,6);
    steps(w,44,49.23,20.5,1.77,5);
    for(const d of [-1,1])planter(w,d*27,44.49,.763,true);
 }
}

function spectacle({g,w,f,lamps,dark,bright},large){
 const lip=large?71.03:50.47,h=large?3.32:2.38,toe=large?83.4:62.4;
 const span=large?23.15:19.86;
 court(g,dark,0,0,large?51.7:36.33,large?81.46:59.98,large?11.3:7.3);
 steps(w,lip,toe,span,h,large?8:6);
 // Two filigree standards announce each house. The lamps remain outside
 // the aisles and below the front arch.
 for(const sign of [-1,1]){
   const x=sign*(span*.5+6.15),z=lip+4.56;
   const color=large?0xe4c3ff:0xffd4a1;
   planter(w,sign*(large?36:27),z-.16,large?1.02:.77);
   w.cyl(slate,x,1.54,z,2,1.56,2.78,8);
   w.cyl(gilt,x,3.06,z,1.71,1.71,.43,8,0,'metal');
   w.cyl(iron,x,9.18,z,.735,.44,11.95,8,0,'metal');
   w.bead(color,x,14.49,z,.997,2.21,.997,0,'lamp',1);
   for(let j=0;j<4;j++){
      const a=j*PI/2,pt=(k,y)=>[x+cos(a)*k,y,z+sin(a)*k];
      f.bar(gilt,pt(.47,11.24),pt(1.51,15.57),.246,.132,6,'metal');
      f.bar(gilt,pt(1.51,15.57),pt(.12,17.48),.132,.063,6,'metal');
   }
   for(const y of [3.78,10.82,11.59])w.cyl(gilt,x,y,z,1.02,1.02,.28,10,0,'metal');
   lamps.push([x,14.61,z,16.8,color,1.7]);
   // Ticket holders set on the stair side of the landing.
   f.box(0x653e32,sign*span*.386,h+1.62,lip-.91,.53,3.33,.53);
   f.box(bronze,sign*span*.386,h+3.54,lip-.90,2.93,.34,1.98,[.24,0,0],'metal');
   f.box(pearl,sign*span*.386,h+3.76,lip-.84,2.64,.08,1.73,[.24,0,0]);
 }
}

function fountain({g,w,lamps}){
 // Keep the five animated sources and the original walkable disk. Add
 // seating, a concentric rim and fired-enamel compass points between paths.
 for(const r of [148.43,150.58])w.band(r<150?gilt:stone,0,.55,0,r,r<150?.35:.64,undefined,'metal',160);
 for(let j=0;j<16;j++){
   const a=(j+.5)*tau/16;
   if(j===6||j===7)continue;
   const [x,,z]=radial(140.34,0,a);
   w.box(slate,x,1.21,z,14.22,1.47,3.87,a);
   w.box(stone,x,2.06,z,14.92,.58,4.16,a);
   w.box(gilt,x,2.43,z,14.15,.13,1.14,a,'metal');
   for(const side of [-1,1]){
      const [u,,v]=radial(141.27,0,a+side*.081);
      if(j%2){
        planter(w,u,v,.82);
      }else{
        w.cyl(iron,u,3.82,v,1.73,.91,7.44,7);
        w.cyl(gilt,u,7.56,v,1.92,1.77,.46,8,0,'metal');
        w.bead(0xffecd6,u,9.28,v,1.09,1.59,1.09,0,'lamp',1);
        lamps.push([u,9.32,v,16,0xffc58e,1.57]);
      }
   }
 }
}

// Each roadside tree is one continuous mesh. A row is culled independently
// from the streets behind the camera, including in the light's frustum.
function roadsideTrees(root,rows){
 const pos=[],rgb=[],idx=[],green=new T.Color();
 function spindle(profile,n,seed){
    const first=pos.length/3;
    for(let j=0;j<profile.length;j++){
       const [r,y,c,grain]=profile[j];
       for(let k=0;k<n;k++){
          const a=tau*k/n+j*.15+seed,rib=sin(k*13.1+j*2.4+seed);
          const rr=r*(1+grain*rib*.116);
          pos.push(sin(a)*rr+grain*.37*sin(j*.511),y+grain*rib*.463,cos(a)*rr+grain*.29*cos(j*.85));
          green.set(c).multiplyScalar(1.01+.124*rib);rgb.push(green.r,green.g,green.b);
          const v=first+j*n+k,b=first+j*n+(k+1)%n;
          if(j){
             if(r>.01)idx.push(v-n,b-n,v);
             if(profile[j-1][0]>.01)idx.push(v,b-n,b);
          }
       }
    }
 }
 spindle([[.58,-.92,0x382634,0],[.43,5.88,0x614435,0]],5,0);
 spindle([[.93,2.02,0x213328,.48],[2.91,3.29,0x233c31,1],[3.42,6.39,0x244b35,1],
    [3.09,8.6,0x2b563c,1],[2.61,11.64,0x295637,1],[2.31,14.62,0x3c603d,1],
    [1.68,16.63,0x436845,1],[1.06,19.07,0x4f744f,1],[.017,21.95,0x59825c,0]],7,.28);
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));geo.setIndex(idx);geo.computeVertexNormals();
 const material=new T.MeshStandardMaterial({roughness:.92,flatShading:true,vertexColors:true});
 const pose=new T.Object3D();
 for(const trees of rows.values()){
   const batch=new T.InstancedMesh(geo,material,trees.length);
   batch.name='Cypress row';batch.raycast=()=>{};batch.receiveShadow=batch.castShadow=true;
   trees.forEach(([x,y,z,k,a,dyed],i)=>{
     pose.position.set(x,y,z);pose.scale.set(k*(1+.08*sin(a)),k,k*(1+.081*cos(a)));
     pose.rotation.y=a;pose.updateMatrix();batch.setMatrixAt(i,pose.matrix);
     batch.setColorAt(i,green.set(dyed?0xd9e0fc:0xfff0df));
   });
   batch.computeBoundingSphere();root.add(batch);
 }
}

function allees({scene,anim,things,camera,heightAt}){
 const rand=rng(745),root=new T.Group(),used=[];
 const rows=new Map();root.name='Silverquill • cypress walks';
 root.position.set(1120,0,-1020);scene.add(root);
 const keep=things.filter(t=>!t.campus||t.campus!=='Silverquill');
 function clear(x,z){
   if(inset(...local(x,z))>-39||outsideLot(x,z,6))return false;
   if(Math.hypot(x-1785,z+2001)<251||Math.hypot(x-735,z+303)<129||
     Math.hypot(x-1085,z+303)<96||Math.hypot(x-908,z+461)<91)return false;
   if(outer.some(l=>dist2(x,z,l)<(l.width/2+10)**2))return false;
   if(used.some(([u,v])=>(u-x)**2+(v-z)**2<12*12))return false;
   return !keep.some(t=>Math.hypot(x-t.x,z-t.z)<Math.min(194,Math.max(67,t.top||0)));
 }
 for(const line of outer){
    const {a:[x,z],b:[u,v],width}=line,dx=u-x,dz=v-z;
    const len=Math.hypot(dx,dz),n=Math.floor((len-20)/22);
    if(n<2||z<-1880)continue;
    for(const sign of [-1,1]){
       const r=sign*(.5*width+14.36);
       for(let j=0;j<n;j++){
          const t=.133+.737*(j+.43)/n;
          const a=x+dx*t+dz*r/len,b=z+dz*t-dx*r/len;
          if(!clear(a,b))continue;
          const y=heightAt(a,b);
          if(y<16.3||Math.abs(heightAt(a+4,b+3)-y)>1.7)continue;
          used.push([a,b]);
          const k=.64+rand()*.284,ax=a-1120,bz=b+1020;
          const cell=Math.floor(a/495)+'|'+Math.floor(-b/475);
          if(!rows.has(cell))rows.set(cell,[]);
          rows.get(cell).push([ax,y-.27,bz,k,j*1.37+.018*b,b>-1299]);
       }
    }
 }
 roadsideTrees(root,rows);nearby(root,camera,anim,908,1250);
}

export function installOutskirts(options){
 const {things,renderer,camera,anim,time}=options;
 const dark=floorFinish(true,renderer),bright=floorFinish(false,renderer);
 const builds={
   'Arbitration Steps':contracts,'Hecklebox Balcony':gallery,
   "Clarentine's House":cottage,
   'Inkling Hatchery Vats':ctx=>works(ctx,true),
   'Sealwright Foundry':ctx=>works(ctx,false),
   'Dramatorium':ctx=>spectacle(ctx,false),
   'Meterworks Stage':ctx=>{spectacle(ctx,true);recital(ctx)},
   'Strixhaven Star':ctx=>{
      const {g,w}=ctx;press(ctx);
      court(g,dark,0,1.8,35.4,33.65,6.2);
      steps(w,30.65,37,15.45,.82,4);
      for(const d of [-1,1])planter(w,d*19,31.89,.785);
   },
   'Inkfall Streets':({t,time})=>{t.group.userData.inkTime=time;},
   'Whispertube Tenements':speakingCourt,
   'Inkwell Lake':lakeHall,
   'Damatha Inkfountains':fountain,
   'Rose Stage':({g,w,t})=>{
      const az=Math.atan2(756-t.x,-407-t.z)-t.group.rotation.y;
      steps(w,101.17,109.56,19.73,3.47,7,az);
   },
 };
 for(const t of things){
   if(t.campus!=='Silverquill'||!Object.hasOwn(builds,t.name))continue;
   const g=new T.Group(),lamps=[];
   g.name=t.name+' • entrance';
   g.scale.setScalar(1/t.group.scale.x);t.group.add(g);
   const w=workshop(g,'Public works'),f=workshop(g,'Fine fittings');
   builds[t.name]({g,w,f,t,lamps,dark,bright,time,camera,anim,sites:options.sites});
   w.finish();
   const close=f.finish();
   if(close.children.length)nearby(close,camera,anim,62,391);
   if(lamps.length)lights(g,lamps,time,.48,1210);
   nearby(g,camera,anim,108,1510);
 }
 allees(options);
}

// The model contains five flights of twelve black-marble treads, separated
// by desks. Its Z scale is set by the actual distance between the two hexes.
// Keep the bronze nosing on each tread when the landing orientation changes.
function contracts({g,w,f,lamps,sites}){
 const site=sites['Arbitration Steps'],depth=(site.depthScale||site.scale)/6.2;
 const rise=43.15/60,run=1.736,initial=83.08,interval=28.52;
 for(let tier=0;tier<5;tier++){
    const enter=initial-tier*interval;
    for(let i=0;i<12;i++){
       const h=(tier*12+i+1)*rise,z=(enter-(i+.5)*run)*depth;
       const cream=i%3===2?0xe0d2b6:0xecdcc3;
       w.box(cream,0,h+.051,z,9.89,.093,(run-.088)*depth);
       w.box(bronze,0,h+.079,z+.719*depth,10.74,.09,.169*depth,0,'metal');
       w.box(0x967045,0,h+.037,z+.74*depth,35.84,.067,.163*depth,0,'metal');
       for(const d of [-1,1]){
          f.box(gilt,d*5.42,h+.104,z,.4,.134,1.57*depth,0,'metal');
          if(i%3===2)f.box(0xd8d2de,d*14.4,h+.112,z,.9,.112,.9,PI/4);
       }
    }
    const y=(tier+1)*rise*12,mid=enter-12*run-3.84;
    // Inlaid compass between each pair of signing desks.
    if(tier<4){
       w.box(0x49394e,0,y+.072,mid*depth,10.7,.129,7.58*depth);
       w.band(gilt,0,y+.201,mid*depth,2.67,.153,undefined,'metal');
       for(let i=0;i<4;i++)f.box(i%2?gilt:pearl,0,y+.296+i*.016,mid*depth,.3,.12,i%2?3.95:5.76,i*PI/4,'metal');
    }
    for(const side of [-1,1]){
       for(const delta of [-2.43,2.43])lamps.push([side*18.4,y+2.91,(mid+delta)*depth,7.4,0xffbe70,1.21]);
       w.box(gilt,side*13.38,y+.096,mid*depth,.49,.14,6.54*depth,0,'metal');
    }
 }
}

// A wash of light crosses the gallery following the strikes in the
// original four-second animation. The central dais stays unoccupied.
function gallery({g,w,f,lamps,time}){
 voices(g,time);
 steps(w,32.37,37.69,13.41,1.99,5);
 const accent=0xf1d396;
 for(let j=0;j<=10;j++){
    const angle=PI*j/10,[x,,z]=[31.53*cos(angle),22,-31.53*sin(angle)];
    lamps.push([x,22.13,z,10,0xffecdf,1.02]);
    w.band(accent,x,22.06,z,1.1,.091,[0,angle+PI/2,0,'YXZ'],'metal',20);
    const p=k=>[x+cos(angle)*k*.4,22.12+k*1.47,z-sin(angle)*k*.4];
    w.bar(gilt,p(.37),p(1.39),.224,.051,6,'metal');
 }
 for(let j=0;j<8;j++){
    const a=j*PI/4;
    const [x,,z]=radial(5.38,0,a);
    w.box(accent,x,3.216,z,.225,.117,1.69,a,'metal');
    f.box(pearl,x,3.285,z,.518,.094,.518,a+PI/4);
 }
 const mesh=new T.Mesh(new T.PlaneGeometry(22.5,22.5),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{clock:time},vertexShader:`
      varying vec2 at;
      void main(){at=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,fragmentShader:`
      varying vec2 at;uniform float clock;
      void main(){
        float a=mod(clock,4.)-.384;
        float b=mod(a,.915),r=length(at);
        float activeTime=step(0.,a)*(1.-smoothstep(2.36,2.89,a));
        float flash=activeTime*smoothstep(.0,.155,b)*(1.-smoothstep(.50,.89,b));
        float ring=exp(-abs(r-.029-b*.456)*72.)*.68;
        float pulse=exp(-r*r*37.)+ring;
        float glow=.127*exp(-r*r*18.);
        gl_FragColor=vec4(.86,.76,1.,(glow+pulse*flash)*(1.-smoothstep(.397,.493,r)));
      }
    `
 }));
 mesh.position.set(0,3.493,0);mesh.rotation.x=-PI/2;mesh.name='Hecklebox • reply';mesh.raycast=()=>{};
 g.add(mesh);
}

// Connect each glass globe to the centre with one ribbon and forks.
// The geometry lives in theatre space. Only the ribbon width faces the
// camera, so neither endpoint can slip when the view rotates.
function voices(g,time){
 const pos=[],axis=[],args=[],ends=[],idx=[];
 const rnd=rng(749),P=(...v)=>new T.Vector3(...v);
 function arc(points,delay,width,boost,start=0){
   const base=pos.length/3;
   for(let i=0;i<points.length;i++){
     const u=i/(points.length-1);
     const tangent=points[Math.min(points.length-1,i+1)].clone().sub(points[Math.max(0,i-1)]).normalize();
     for(const side of [-1,1]){
       pos.push(...points[i].toArray());axis.push(...tangent.toArray());
       args.push(side,delay,width,boost);ends.push(u,start+(1-start)*u);
     }
     const q=base+2*i;if(i>0)idx.push(q-2,q-1,q,q,q-1,q+1);
   }
 }
 for(let j=0;j<=10;j++){
   const angle=PI*j/10,origin=P(31.53*cos(angle),22.07,-31.53*sin(angle));
   const end=P(0,3.52,0),q=P(-sin(angle),0,-cos(angle));
   const delay=.297+Math.floor(j/4)*.917+(j%4)*.077;
   const path=[];
   for(let i=0;i<=24;i++){
     const u=i/24,y=sin(PI*u);
     const p=origin.clone().lerp(end,u);
     p.y+=y*(2.03+(rnd()-.5)*.511);
     p.addScaledVector(q,y*(.75*sin(u*4+j)+(rnd()-.5)*.731));
     path.push(p);
   }
   arc(path,delay,1.08,1);
   for(let k=0;k<2;k++){
     const i=6+k*8,branch=[];
     for(let f=0;f<=8;f++){
       const u=f/8,p=path[i+f].clone();
       p.addScaledVector(q,(k===0?-1:1)*sin(PI*u)*(.75+rnd()));
       p.y+=sin(u*PI)*(.92+rnd()*.83);
       branch.push(p);
     }
     arc(branch,delay,.426,.635,i/24);
   }
 }
 const geo=new T.BufferGeometry();
 for(const [nm,data,d] of [['position',pos,3],['tangentDir',axis,3],['strike',args,4],['edge',ends,2]])
    geo.setAttribute(nm,new T.Float32BufferAttribute(data,d));
 geo.setIndex(idx);
 const mat=new T.ShaderMaterial({uniforms:{clock:time},transparent:true,blending:T.AdditiveBlending,side:T.DoubleSide,depthWrite:false,
   vertexShader:`
    uniform float clock;attribute vec4 strike;attribute vec3 tangentDir;attribute vec2 edge;
    varying float strength,across,along;
    void main(){
      float d=mod(clock,4.)-strike.y;
      float open=smoothstep(0.,.111,d-.08*edge.y)*(1.-smoothstep(.242,.605,d));
      across=strike.x;along=edge.y;
      strength=open*strike.w*(.93+.07*sin(54.*clock-edge.y*13.));
      vec4 p=modelViewMatrix*vec4(position,1.);
      vec3 v=normalize(mat3(modelViewMatrix)*tangentDir);
      vec3 side=cross(v,normalize(-p.xyz));
      side/=max(.0001,length(side));
      p.xyz+=side*(across*strike.z*(.68+.32*open))+
        v*0.09*sin(30.*clock+edge.x*18.)*sin(3.14159*edge.x);
      gl_Position=projectionMatrix*p;
    }
   `,fragmentShader:`
    varying float strength,across,along;
    void main(){
      float v=abs(across),w=1.-smoothstep(.021,.199,v);
      vec3 dye=mix(vec3(.54,.29,.93),vec3(.99,.948,1.),w);
      float glow=.42*exp(-v*v*4.);
      gl_FragColor=vec4(dye,(w+glow)*strength*(1.-v*v));
    }
   `});
 mat.forceSinglePass=true;
 const ray=new T.Mesh(geo,mat);
 ray.name='Hecklebox • dissonance';ray.raycast=()=>{};ray.renderOrder=2;
 g.add(ray);
}

// Read the old surfaces in world metres, independently of the authoring
// scale of the GLB. Keep their normal maps and reflections. Only the wet
// material receives these moving highlights.
export function scriptInk(root,t){
 if(!['Inkfall Streets','Inkwell Lake'].includes(t.name))return;
 const lake=t.name==='Inkwell Lake';
 const clock=t.group.userData.inkTime;
 if(!clock)return;
 const origin=new T.Vector2(t.x,t.z),angle=t.group.rotation.y;
 const heading=new T.Vector2(cos(angle),sin(angle));
 const seen=new Set();
 root.traverse(o=>{
   const m=o.material;
   if(!m||seen.has(m)||m.name!==(lake?'Lake ink':'sludge'))return;
   seen.add(m);
   const apply=m.onBeforeCompile;
   m.onBeforeCompile=function(s,r){
     apply.call(this,s,r);
     Object.assign(s.uniforms,{inkTime:clock,inkOrigin:{value:origin},heading:{value:heading}});
     s.vertexShader='varying vec2 inkCoord;uniform vec2 inkOrigin,heading;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
       vec2 uvWorld=(modelMatrix*vec4(position,1.)).xz-inkOrigin;
       inkCoord=mat2(heading.x,heading.y,-heading.y,heading.x)*uvWorld;
     `);
     s.fragmentShader='varying vec2 inkCoord;uniform float inkTime;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
       vec2 p=inkCoord;
       float t0=inkTime*.76;
       vec2 q=p*vec2(.62,.47)+.58*vec2(cos(p.y*.53-t0),sin(p.x*.48+t0));
       float ribbon=sin(q.x*.58+.51*sin(q.y*.92-t0)+cos(q.x*.68+q.y*.53-t0));
       float surf=smoothstep(.56,.996,cos((q.x+ribbon+cos(q.y*.61-t0))*.84+sin(q.y*.65-t0)*.77));
       float draw=.56+.44*sin(q.y*.39-t0*1.1+q.x*.33+ribbon);
       ${lake?`
         // Soft, overlapping circular wakes from the two banks. Both are
         // evaluated on the same surface, without any intersecting planes.
         vec2 d=vec2(abs(p.x)-24.,mod(p.y-19.+17.,34.)-17.);
         float r=length(d);
         float k=mod(t0*1.94+floor((p.y-2.)/34.)*3.4+step(0.,p.x)*2.,11.);
         float wave=r-k+.11*sin(2.*q.y+.6*t0)+.08*sin(q.x-2.5*t0);
         float ripple=(1.-smoothstep(.0,10.85,k))*(.86*exp(-abs(wave)*3.3)+
            .37*exp(-abs(wave+1.25)*2.95)+.155*exp(-abs(wave+2.46)*2.35));
         float bank=1.-smoothstep(.1,3.,27.2-abs(p.x));
         float inkBasin=1.-smoothstep(.0,.5,max(abs(p.x)-27.2,abs(p.y-18.7)-51.));
         totalEmissiveRadiance+=inkBasin*(vec3(.066,.019,.14)*(.21+surf*draw*(.52+.41*ribbon))+
              vec3(.24,.128,.48)*(ripple+bank*.23));
       `:`
         float hem=smoothstep(1.,7.,abs(p.x));
         float edge=pow(clamp(surf,0.,1.),5.)*draw;
         totalEmissiveRadiance+=vec3(.14,.029,.37)*(.118+.35*hem+edge*1.34);
       `}
     `);
   };
   m.customProgramCacheKey=()=>lake?'basin-ripples':'inkfall-crests';
   m.needsUpdate=true;
 });
}

function lakeHall({g,w,f,lamps,dark,time,t}){
 t.group.userData.inkTime=time;
 court(g,dark,0,-7.63,121.36,130,7.6);
 steps(w,109.9,121.8,19.9,1.51,4);
 // The original indoor pool is 54.4 by 102 and offset inside the roof.
 for(const d of [-1,1]){
   for(const x of [28,69,98])planter(w,d*x,119.62,.908);
   w.box(iron,d*28,1.31,18.7,1.76,1.1,105.6);
   w.box(bronze,d*27.34,1.95,18.7,.39,.31,102,0,'metal');
   w.box(iron,0,1.31,18.7+d*51.86,54.23,1.1,1.79);
   w.box(bronze,0,1.95,18.7+d*51.24,54.57,.31,.39,0,'metal');
   for(const z of [-37.4,74.8]){
      for(const y of [2.21,3.37,15.45])w.band(gilt,32.3*d,y,z,y>4?.64:1.62,.215,undefined,'metal');
      lamps.push([32.3*d,22.64,z,20.25,0xffc682,1.86]);
   }
   for(let i=0;i<12;i++){
      const z=-28.07+i*8.5;
      w.box(i%2?0xc4b3a4:0xdaccab,d*28.09,1.86,z,1.08,.168,8.33);
      f.box(gilt,d*28.09,1.98,z,.84,.091,.84,PI/4,'metal');
   }
   // Open folios, seals and quills along each rim. The colonnade and the
   // approach from the main doorway retain a clear walking lane.
   for(let i=0;i<6;i++){
     const x=32.61*d,z=-23.8+i*17;
     for(const a of [-1,1]){
       w.box(iron,x,2.013,z+2.46*a,3.14,2.5,.722);
       w.box(bronze,x,1.07,z+2.46*a,3.86,.61,1.33,0,'metal');
     }
     w.box(0x482f2e,x,3.57,z,4.62,.66,7.28);
     w.box(gilt,x-2.19*d,3.87,z,.21,.283,7.26,0,'metal');
     for(const a of [-1,1]){
       const yaw=.147*a;
       w.box(0x713532,x,4.006,z+.885*a,2.45,.179,1.8,[-yaw,0,0]);
       w.box(pearl,x,4.25,z+.87*a,2.34,.34,1.72,[-yaw,0,0]);
       for(let k=-2;k<3;k++)f.box(0x644039,x+k*.387,4.421,z+.842*a,.068,.047,1.14,[-yaw,0,0]);
     }
     w.cyl(iron,x,4.31,z-2.485,.68,.526,.971,9);
     w.band(gilt,x,4.84,z-2.485,.512,.084,undefined,'metal');
     f.bar(bronze,[x,4.83,z-2.485],[x+d*1.93,8.02,z-2.86],.078,.033,5,'metal');
     w.bead(i%2?0xddcee7:pearl,x+1.35*d,7.098,z-2.72,.443,1.38,.21,[0,0,-.536*d],'matte',1);
     w.cyl(bronze,x,4.46,z+2.624,.412,.262,1.15,8);
     w.bead(0xffdb9d,x,5.46,z+2.624,.339,.721,.33,0,'lamp',1);
     lamps.push([x,5.67,z+2.64,11,0xffbd67,1.28]);
   }
   for(const z of [-15,19,53]){
      const x=27*d;
      w.bar(0x675166,[x,1.91,z],[x,4.47,z],.68,.47,8);
      w.bar(gilt,[x,4.33,z],[24*d,4.33,z],.574,.283,8,'metal');
      w.bar(0x633180,[24*d,4.33,z],[24*d,1.29,z],.224,.209,8);
   }
 }
}
