// Silverquill is drawn in its own coordinate system. +v points at the
// public gate. Streets, parcels, the wall and the highlights share this survey.
export const GRADE = 22.4, YAW = -Math.PI/4;
const sine = Math.SQRT1_2;
const center = [1230,-935];
export const world = (u,v) => [center[0]+(u-v)*sine,center[1]+(u+v)*sine];
export const local = (x,z) => [(x-center[0]+z-center[1])*sine, (z-center[1]-x+center[0])*sine];
export const boundary = [[-346,-330],[346,-330],[510,-166],[510,166],[328,348],[-328,348],[-510,166],[-510,-166]];
export function inset(u,v){
  return Math.min(510-Math.abs(u),348-v,330+v,(676-Math.abs(u)-Math.abs(v))*sine);
}
export function inWard(x,z,buffer=0){ return inset(...local(x,z))>=-buffer; }
export function rng(seed){
  return ()=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296; };
}
// u, v, clockwise facade bearing from the gate axis, uniform size
export const parcels = {
 'Grandloft Hall': [0,0,0,1],
 'Vellum Gargoyle Gate': [0,348,0,1],
 'Annex of Addenda': [-406,0,90,.804],
 'Inkfall Streets': [-234,-83,0,1],
 'Hecklebox Balcony': [-384,139,180,.96],
 'Whispertube Tenements': [-235,113,180,1],
 'Umbral Blade Loom': [-228,-222,0,.88],
 'Illumination Hall': [412,0,-90,.994],
 'Vainglory': [229,-222,0,.96],
 'Spotlight Lance Plaza': [232,-83,0,1.05],
 'Clause Net Driftways': [231,117,0,1],
 'Duskwalk': [-241,0,0,1],
 'Ray Promenade': [246,0,0,1],
};
export function plot(name) {
 const p=parcels[name];
 if(!p)return;
 // The street GLBs include a deep bed of stone; meet the sidewalk at
 // the *walking surface*, measured with a downward ray through each alley.
 const walk=walks.find(w=>w.name===name);
 const offset=walk?0:
     name==='Inkfall Streets'?6.854839*.36:name==='Whispertube Tenements'?5.459057*.33:0;
 return {at:world(p[0],p[1]),yaw:walk?0:YAW+p[2]*Math.PI/180,y:GRADE+((offset||walk) ? .39-offset : .12)};
}
export const walks=[
 {name:'Duskwalk',slug:'duskwalk',a:-154,b:-329,width:25,hexes:[[28,15],[28,16],[28,17]],icon:'🌑'},
 {name:'Ray Promenade',slug:'ray-promenade',a:154,b:339,width:27,hexes:[[32,15],[31,16],[30,17],[29,18]],icon:'✨'}
];
// Center lines. Inner and outer circuits meet at cross-streets. Side streets
// finish on the boulevards; the ends of the spines are courtyards with doors.
export const routes=[];
function via(type,width,...points){
 for(let i=1;i<points.length;i++)routes.push({type,width,a:points[i-1],b:points[i]});
}
via('ring',18,[-154,-155],[154,-155],[154,190],[-154,190],[-154,-155]);
via('approach',42,[0,164],[0,349]);
via('crown',20,[0,-155],[0,-292]);
via('crescent',15,[-315,-292],[315,-292]);
via('crescent',15,[-295,304],[295,304]);
for (const d of [-1,1]){
 const viaSide=(type,w,...pts)=>via(type,w,...pts.map(([x,y])=>[x*d,y]));
 viaSide('crescent',15,[315,-292],[469,-138],[469,-91],[317,-91]);
 viaSide('crescent',15,[317,92],[469,92],[469,130],[295,304]);
 viaSide('cross',16,[317,-290],[317,282]);
 viaSide('cross',15,[154,-155],[452,-155]);
 viaSide('cross',15,[154,190],[409,190]);
 viaSide('cross',14,[154,-155],[154,-292]);
 viaSide('lane',12,[0,-228],[154,-228]);
 viaSide('lane',11,[79,-155],[79,-292]);
 viaSide('lane',13,[154,190],[154,304]);
 viaSide('lane',13,[71,190],[71,304]);
 viaSide('lane',12,[71,248],[317,248]);
 viaSide('lane',12,[237,190],[237,304]);
 viaSide('lane',11,[317,-225],[382,-225]);
 viaSide('lane',11,[394,-155],[394,-91]);
 viaSide('lane',12,[154,51],[317,51]);
 if(d===1){
   viaSide('lane',12,[154,117],[317,117]);
   viaSide('lane',12,[231,51],[231,190]);
   viaSide('lane',11,[394,92],[394,190]);
 }else viaSide('lane',11,[317,139],[346,139]);
}
for(const walk of walks){
 via('spine',walk.width+10,[walk.a,0],[walk.b,0]);
 via('door',walk.width,[walk.b,0],[walk.b<0?-340:350,0]);
}
via('door',23,[-234,-155],[-234,0]);
via('door',22,[-235,0],[-235,190]);
via('door',23,[-228,-222],[-228,-155]);
via('door',20,[-384,139],[-384,92]);
via('door',24,[229,-222],[229,-155]);
via('door',24,[232,-83],[232,0]);
export const plazas = [
 [0,228,49], [0,-225,28],[-317,0,28],[317,0,32],[232,-83,50],[-384,139,43],
 [231,117,17],[-154,0,24],[154,0,24],
];
export function dist2(x,z,{a,b}){
 const dx=b[0]-a[0],dz=b[1]-a[1];
 const t=Math.min(1,Math.max(0,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));
 return (x-a[0]-dx*t)**2+(z-a[1]-dz*t)**2;
}

function rect(name,site) {
 const [u,v,deg]=parcels[name], [x0,z0,x1,z1]=site.bounds;
 const a=deg*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
 const x=u+(x0+x1)*c/2+(z0+z1)*s/2, z=v+(z0+z1)*c/2-(x0+x1)*s/2;
 return {name,x,z,w:(Math.abs(c)*(x1-x0)+Math.abs(s)*(z1-z0))/2,h:(Math.abs(c)*(z1-z0)+Math.abs(s)*(x1-x0))/2};
}
export function buildLots(sites){
 const rnd=rng(157133);
 const reserved=Object.keys(parcels).filter(k=>sites[k]).map(k=>rect(k,sites[k]));
 const houses=[];
 function fits(x,z,r){
   if(inset(x,z)<22+r*1.415)return false;
   if(reserved.some(p=>Math.abs(x-p.x)<p.w+r+5&&Math.abs(z-p.z)<p.h+r+5))return false;
   if(plazas.some(([u,v,R])=>Math.hypot(x-u,z-v)<R+r+2))return false;
   if(houses.some(l=>Math.abs(x-l.u)<l.r+r+1.8&&Math.abs(z-l.v)<l.r+r+1.8))return false;
   for(const route of routes){
     const {a,b,width}=route;
     const margin=r+width/2+1.1;
     if(a[0]===b[0]||a[1]===b[1]){
       if(x>Math.min(a[0],b[0])-margin&&x<Math.max(a[0],b[0])+margin&&
          z>Math.min(a[1],b[1])-margin&&z<Math.max(a[1],b[1])+margin)return false;
     }else if(dist2(x,z,route)<(margin+.415*r)**2)return false;
   }
   return true;
 }
 // Lots have a frontage, a depth, and an address. No houses sprinkled into
 // leftover ground; each one has its door aligned with a line in the plan.
 for (const type of ['spine','ring','cross','lane','crown','crescent']){
   for(const route of routes.filter(t=>t.type===type)){
     const {a,b,width}=route,len=Math.hypot(b[0]-a[0],b[1]-a[1]);
     if(a[0]!==b[0]&&a[1]!==b[1])continue;
     const ux=(b[0]-a[0])/len,uz=(b[1]-a[1])/len;
     for(const d of [-1,1]){
       let along=0;
       while(along<len-8){
         let next=along+3;
         const tall=rnd()<.45, factor=.93+rnd()*.16, street=type==='spine';
         for(const [tower,size] of [[tall,(tall?22:27)*factor],[true,20],[false,18.4]]){
           const r=size*.5, proj=along+r;
           if(proj>len)continue;
           const du=-uz*d,dv=ux*d, side=width*.5+2.45+r;
           const u=a[0]+ux*proj+du*side,v=a[1]+uz*proj+dv*side;
           if(!fits(u,v,r))continue;
           const [x,z]=world(u,v);
           houses.push({x,z,u,v,r,street,tall:tower,dark:u<0,face:YAW+Math.atan2(-du,-dv),
             k:size/((tower?21:27.5)*(street?1.15:1))});
           next=along+size+2.8+rnd()*1.7;break;
         }
         along=next;
       }
     }
   }
 }
 return {houses,reserved};
}

// A visitor should be able to walk all the way around the perimeter.
// These outlying plots include their foundations and entrance bearings.
// They also anchor animated details such as the fountains and the Pegasus.
export const outskirts={
  'Sealwright Foundry':{at:[1348,-317],yaw:Math.PI,y:22.4,r:62},
  'Meterworks Stage':{at:[1739,-452],yaw:-Math.PI/2,y:19.6,r:96},
  'Strixhaven Star':{at:[677,-817],yaw:.8,y:21,r:48},
  'Dramatorium':{at:[570,-664],yaw:1.3,y:21,r:69},
  "Clarentine's House":{at:[566,-1220],yaw:.6,y:21,r:36},
  'Ewfall Guardens':{at:[596,-1064],yaw:0,y:21,r:85},
  'Inkwell Lake':{at:[1009,-1697],yaw:0,y:22.4,half:[122,139]},
  'Damatha Inkfountains':{at:[1355,-1720],yaw:0,y:22.4,r:161},
  'Inkling Hatchery Vats':{at:[1446,-1965],yaw:0,y:22.4,r:54},
};
export const outer=[];
function road(width,...ps){
  for(let i=1;i<ps.length;i++){
    const a=ps[i-1],b=ps[i];
    const procession=ps[0]===gate?-1:(a===publicFork&&b===elbow)||(a===elbow&&b===square)?1:0;
    outer.push({width,a,b,procession});
  }
}
export const guardPost=world(-116,467);
const gate=world(0,348),elbow=[821,-585],square=[946,-558],west=[705,-702];
export const publicFork=[737,-567];
// Bell court and theatre district. The north spur stops before the sentry.
road(22,gate,world(0,413),[919,-596],square);
road(15,west,[695,-618],publicFork,elbow,square,[1040,-518],[1150,-440],[1236,-392],[1348,-392],[1485,-393],[1587,-452],[1664,-553],[1762,-653],[1776,-768],[1777,-880]);
road(13,[1348,-392],[1348,-364]);
road(14,[1587,-452],[1659,-452]);
road(14,[1040,-518],[1085,-442],[1085,-372.7]);
road(13,west,[723,-773],[701,-794]);
road(14,west,[642.26,-643.94],[626.85,-648.22]);
road(15,[821,-585],[822,-546],[861.22,-506.99]);
road(13,publicFork,[740,-492],[756,-407]);
road(12,west,[601,-759],[537,-852],[486,-933],[485,-1064],[496,-1167],[550,-1317],[688,-1380],[804,-1397],[929,-1467],[1009,-1492],[1009,-1578]);
// White gravel cross walk, cottage lane and western entrance to the gardens.
road(13,[486,-933],[596,-923],[596,-985]);
road(12,[485,-1064],[517,-1064]);
road(12,[496,-1167],[587,-1188]);
road(12,[587,-1188],[596,-1184],[596,-1143]);
// Continue the circuit around the brighter end of the wall. At the north
// end the road forks, leaving the water plaza and the bathhouse separate.
road(14,[1009,-1492],[1175,-1526],[1355,-1524],[1355,-1568.65]);
road(12,[1777,-880],[1787,-1026],[1731,-1153],[1644,-1246],[1520,-1350],[1395,-1446],[1355,-1524]);
road(13,[1175,-1526],[1175,-1697],[1175,-1888],[1294,-1920],[1446,-1909],[1534,-1894],[1661,-1937],[1749,-1982]);
road(13,[1446,-1909],[1446,-1926]);
road(14,[1126,-1697],[1175,-1697],[1201.95,-1712]);
road(12,[1009,-1834],[1009,-1888],[1175,-1888]);
road(11,[1446,-1909],[1424,-1859]);
export function joinApproach(segments){
  // Shorten only the Silverquill end of the painted walk. Its first
  // straight section stays radial to the Biblioplex and crosses no roofs.
  const a=segments[1],b=segments[2],distance=(510-a.x)/(a.z-a.x);
  a.w=a.y+(a.w-a.y)*distance; a.z=510;
  b.set(a.z,a.w,...publicFork);
}
const buildings=Object.values(outskirts);
export function outsideLot(x,z,padding=0) {
 if(Math.hypot(x-guardPost[0],z-guardPost[1])<66+padding)return true;
 return buildings.some(({at:[px,pz],half,r})=>half?
   Math.abs(x-px)<half[0]+padding&&Math.abs(z-pz)<half[1]+padding:
   (x-px)**2+(z-pz)**2<(r+padding)**2);
}
export const nearRoad=(x,z,extra=0)=>outer.some(l=>dist2(x,z,l)<(l.width/2+extra)**2);

// Sculpt only the developed plots after decoding the original terrain pack.
// Do this before adaptive triangulation so picking, normals, and shadows agree.
export function gradeDistrict({H,pos,nor,mat,nx,nz,dx,dz}){
 const smooth=t=>t<0?0:t>=1?1:t*t*(3-2*t);
 const west=Math.max(3,Math.floor((426-pos[0])/dx)), east=Math.min(nx-3,Math.ceil((1890-pos[0])/dx));
 const north=Math.max(3,Math.floor((-2096-pos[2])/dz)), south=Math.min(nz-3,Math.ceil((-180-pos[2])/dz));
 const sites=Object.values(outskirts);
 const [bathX,bathZ]=outskirts['Inkwell Lake'].at;
 const [inkX,inkZ]=outskirts['Damatha Inkfountains'].at;

 for(let j=north;j<=south;j++)for(let i=west;i<=east;i++){
   const n=j*nx+i,x=pos[n*3],z=pos[n*3+2],m=n*4+1;
   const [u,v]=local(x,z),inside=inset(u,v);
   let h=H[n];
   if(inside>-46)h+=(GRADE-h)*smooth((inside+46)/26);
   else for(const {at:[px,pz],r,y,half} of sites){
     const ax=Math.abs(x-px),az=Math.abs(z-pz);
     if(ax>(r??half[0])+26||az>(r??half[1])+26)continue;
     const gap=half?Math.max(ax-half[0],az-half[1]):Math.hypot(ax,az)-r;
     if(gap<26)h+=(y-h)*smooth(1-gap/26);
   }
   if(inside>=-5)mat[m]=u<0?2.08:2.82;
   else if(mat[m]>1.5 && z>-1480 && x>740 && x<1780)mat[m]=0;
   if(x>842&&z<=-1480&&x<1693){
     const bath=Math.max(Math.abs(x-bathX)-123,Math.abs(z-bathZ)-132);
     const ink=Math.hypot(x-inkX,z-inkZ);
     if(ink<146)mat[m]=2.94;
     else if(ink<148||bath<-6)mat[m]=2.03;
     else if(mat[m]>1.5)mat[m]=0;
   }
   const watch=Math.hypot(x-guardPost[0],z-guardPost[1]);
   if(watch<79)h+=(21-h)*smooth((79-watch)/21);
   H[n]=pos[n*3+1]=h;
 }
 for(let j=north-1;j<=south+1;j++)for(let i=west-1;i<=east+1;i++){
   const n=j*nx+i,xx=(H[n-1]-H[n+1])/(2*dx),zz=(H[n-nx]-H[n+nx])/(2*dz);
   const s=1/Math.hypot(xx,1,zz);nor[n*3]=s*xx;nor[n*3+1]=s;nor[n*3+2]=s*zz;
 }
}

// Use the rotated ground footprint, including shared cells, not the old
// name-to-grid table, while keeping the original campaign record addresses.
export function coverage(t,site,hexAt,worldToHex){
 const walk=walks.find(w=>w.name===t.name);
 const web=t.name==='Clause Net Driftways', guard=t.name==='Vellum Gargoyle';
 const radius=t.name==='Ewfall Guardens'?94*t.group.scale.x:
    t.name==='Damatha Inkfountains'?152:t.name==='Rose Stage'?102.5:
    t.name==='Cold Anchor Stones'?37:t.name==='Hecklebox Balcony'?34:0;
 if(!site&&!walk&&!web&&!guard&&!radius)return null;
 const [x0,z0,x1,z1]=radius?[-radius,-radius,radius,radius]:site?.bounds||
     (walk?[-Math.abs(walk.b-walk.a)/2,-18,Math.abs(walk.b-walk.a)/2,18]:
       web?[-70,-54,70,54]:[-49,-44,49,44]);
 const center=walk?world((walk.a+walk.b)/2,0):[t.x,t.z];
 const angle=(walk||web)?YAW:t.group.rotation.y, c=Math.cos(angle),s=Math.sin(angle);
 const bins=new Map(),inc=3;
 for(let u=x0+inc/2;u<x1;u+=inc)for(let v=z0+inc/2;v<z1;v+=inc){
   if(radius&&Math.hypot(u,v)>radius)continue;
   if(t.name==='Grandloft Hall'&&Math.hypot(u,v)>141&&Math.abs(u)>55)continue;
   const x=center[0]+c*u+s*v,z=center[1]+c*v-s*u;
   const h=worldToHex(x,z),key=h.q*100+h.r;
   if(!bins.has(key))bins.set(key,{h:hexAt(h.q,h.r),area:0});
   bins.get(key).area+=inc*inc;
 }
 const list=[...bins.values()].sort((a,b)=>b.area-a.area);
 const threshold=Math.min(760,(z1-z0)*(x1-x0)*.076);
 return list.filter((b,i)=>!i||b.area>=threshold);
}

// Fit stalls and planting on unoccupied frontages. No objects on the carriageway,
// in door courts, on the custom-model plinths or in front of a house.
export function frontages({houses,reserved},points=[]){
 const occupied=points.map(([x,,z])=>[x,z,2.1]);
 const rnd=rng(29455),yards=[],candidates=[];
 function available(u,v,r){
   if(inset(u,v)<22+r*1.415||Math.abs(u)<108)return false;
   if(Math.abs(u)<334&&Math.abs(v)<26)return false;
   if(reserved.some(p=>Math.abs(u-p.x)<p.w+r+5&&Math.abs(v-p.z)<p.h+r+5))return false;
   if(houses.some(l=>Math.abs(u-l.u)<l.r+r+2.4&&Math.abs(v-l.v)<l.r+r+2.4))return false;
   if(plazas.some(([x,z,R])=>Math.hypot(u-x,v-z)<R+r+.75))return false;
   if(occupied.some(([x,z,size])=>Math.hypot(x-u,z-v)<r+size+1))return false;
   if(routes.some(route=>dist2(u,v,route)<(r+route.width*.5+1)**2))return false;
   return true;
 }
 for(const {a,b,type,width} of routes){
   if(!['ring','cross','crescent','lane'].includes(type))continue;
   const x=b[0]-a[0],z=b[1]-a[1],d=Math.hypot(x,z);
   for(const side of [-1,1])for(let j=11;j<d-8;j+=6.5){
     const nx=-side*z/d,nz=side*x/d;
     candidates.push({x:a[0]+j*x/d,z:a[1]+j*z/d,nx,nz,width,type,weight:rnd()+(type==='lane' ? .2 : 0)});
   }
 }
 candidates.sort((a,b)=>a.weight-b.weight);
 for(const [kind,r,max,gap] of [['stall',10,5,115],['tree',5.4,20,31],['bench',5.7,11,47]]){
   for(const side of [-1,1]){
     let count=0;
     for(const {x,z,nx,nz,width} of candidates){
       const u=x+nx*(width/2+r+1.7),v=z+nz*(width/2+r+1.7);
       if(u*side<0||!available(u,v,r))continue;
       if(yards.some(o=>o.kind===kind&&Math.hypot(o.u-u,o.v-v)<gap))continue;
       yards.push({kind,u,v,side,yaw:Math.atan2(-nx,-nz),r});
       occupied.push([u,v,r]);
       if(++count===max)break;
     }
   }
 }
 // The hall is circular within its square plot. Its recessed corners
 // have room for a pair of stationers looking out on each side of the ring.
 for(const side of [-1,1])for(const v of [-94,98]){
   if(side>0&&v>0)continue; // A ground strand of the Driftways lands here.
   yards.push({kind:'stall',u:side*135,v,side,yaw:side*Math.PI/2,r:9});
 }
 return yards;
}
