// Public approach roads. Work from the same centre lines as the lots and
// lamps. The grid sets the grade, the final (possibly simplified) terrain
// triangles determine the actual pavement. Both passes run once at startup.
import {outer,outskirts,guardPost,local,inset,GRADE} from './civic-plan.js';

const junctions=new Map();
function node(p,dx,dz,width){
  const key=p.join(',');
  if(!junctions.has(key))junctions.set(key,{x:p[0],z:p[1],w:0,arms:[]});
  const hub=junctions.get(key);
  hub.w=Math.max(width,hub.w);hub.arms.push([dx,dz]);
  return hub;
}
const lanes=outer.map(({a,b,width,procession})=>{
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
  return {procession,a:node(a,dx,dz,width),b:node(b,-dx,-dz,width),dx,dz,len,width};
});
export const squares=[...junctions.values()].filter(q=>q.arms.length>=3);
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
const radius=q=>q.arms.length>2?q.w*.97:q.w*.5;
const sites=Object.values(outskirts);
function level(x,z,heightAt){
  if(inset(...local(x,z))>=-28)return GRADE;
  if(Math.hypot(x-guardPost[0],z-guardPost[1])<74)return 21;
  for(const {at:[u,v],y,r,half} of sites){
    if(half?Math.max(Math.abs(x-u)-half[0],Math.abs(z-v)-half[1])<12:Math.hypot(x-u,z-v)<r+12)return y;
  }
  // Ease steep rock outcrops and hollows. Keep the long rises and dips.
  return Math.max(16.6,Math.min(GRADE,heightAt(x,z)));
}

export function gradeApproaches({H,pos,nor,nx,nz,dx,dz},heightAt){
  const heights=new Map(),rows=new Map();
  for(const q of junctions.values())heights.set(q,level(q.x,q.z,heightAt));
  const pad=Math.max(dx,dz)*1.12,shoulder=18;
  // Restrict changes to the street and its sloping shoulders. In a fork,
  // the closest road edge wins. No accumulation where two shoulders meet.
  function stamp(a,b,width,ux,uz,len){
    const start=heights.get(a),end=heights.get(b),r=width/2;
    const lo=Math.min(len*.36,radius(a)),hi=Math.min(len*.36,radius(b));
    const reach=r+shoulder+pad;
    const west=Math.max(2,Math.floor((Math.min(a.x,b.x)-reach-pos[0])/dx));
    const east=Math.min(nx-3,Math.ceil((Math.max(a.x,b.x)+reach-pos[0])/dx));
    const north=Math.max(2,Math.floor((Math.min(a.z,b.z)-reach-pos[2])/dz));
    const south=Math.min(nz-3,Math.ceil((Math.max(a.z,b.z)+reach-pos[2])/dz));
    for(let j=north;j<=south;j++)for(let i=west;i<=east;i++){
      const k=j*nx+i,x=pos[k*3]-a.x,z=pos[k*3+2]-a.z;
      const d=Math.max(0,Math.min(len,x*ux+z*uz));
      const gap=Math.hypot(x-d*ux,z-d*uz)-r;
      if(gap>=pad+shoulder)continue;
      const row=rows.get(k);
      if(row&&row.gap<=gap)continue;
      const y=len?start+(end-start)*smooth((d-lo)/(len-lo-hi)):start;
      rows.set(k,{gap,y});
    }
  }
  for(const q of squares)stamp(q,q,radius(q)*2,0,0,0);
  for(const r of lanes)stamp(r.a,r.b,r.width,r.dx,r.dz,r.len);
  for(const [k,{gap,y}] of rows){
    const x=pos[3*k],z=pos[3*k+2];
    if(inset(...local(x,z))>-18)continue;
    if(sites.some(({at:[u,v],r,half})=>half?Math.abs(x-u)<=half[0]&&Math.abs(z-v)<=half[1]:(x-u)**2+(z-v)**2<=r*r))continue;
    H[k]=pos[3*k+1]=H[k]+(y-H[k])*smooth(1-(gap-pad)/shoulder);
  }
  // Include the one-vertex fringe that uses the changed heights.
  function normal(k){
    const x=(H[k-1]-H[k+1])/(2*dx),z=(H[k-nx]-H[k+nx])/(2*dz),s=1/Math.sqrt(1+x*x+z*z);
    nor[k*3]=x*s;nor[k*3+1]=s;nor[k*3+2]=z*s;
  }
  for(const k of rows.keys()){normal(k);normal(k+1);normal(k-1);normal(k+nx);normal(k-nx)}
}

// The lamp positions are also a planting exclusion, including at junctions.
export const lamps=[];
for(const {a,dx,dz,len,width} of lanes){
  const count=Math.floor(len/53);
  for(let j=0;j<count;j++){
    const side=(j%2?1:-1)*(width*.5+3),d=(j+.5)*len/count;
    const x=a.x+d*dx+dz*side,z=a.z+d*dz-dx*side;
    if(inset(...local(x,z))>-25||squares.some(q=>Math.hypot(q.x-x,q.z-z)<radius(q)+2))continue;
    if(lanes.some(l=>{
      const px=x-l.a.x,pz=z-l.a.z,t=Math.max(0,Math.min(l.len,px*l.dx+pz*l.dz));
      return (px-l.dx*t)**2+(pz-l.dz*t)**2<(l.width*.5+1.9)**2;
    })||lamps.some(([u,v])=>(u-x)**2+(v-z)**2<13*13))continue;
    lamps.push([x,z]);
  }
}

// Convex clipping in plan view. Interpolate the ORIGINAL height and normal
// along every cut so even a road that crosses a long terrain diagonal sits
// flush. Each strip owns its sector at a fork. No stacked strips on bends.
function clip(poly,[a,b,c]){
  const out=[];
  let p=poly[poly.length-1],d=p[0]*a+p[2]*b+c;
  for(const q of poly){
    const e=q[0]*a+q[2]*b+c;
    if((d<0)!==(e<0)){
      const s=d/(d-e);
      out.push([p[0]+s*(q[0]-p[0]),p[1]+s*(q[1]-p[1]),p[2]+s*(q[2]-p[2]),
        p[3]+s*(q[3]-p[3]),p[4]+s*(q[4]-p[4]),p[5]+s*(q[5]-p[5])]);
    }
    if(e>=0)out.push(q);
    p=q;d=e;
  }
  return out;
}

export function streetMesh(pos,nor,idx,spans,plants=[]){
  const stone={procession:[],P:[],N:[],UV:[],I:[]},light={P:[],UV:[],I:[],source:[]},bins=new Map();
  const cell=x=>Math.floor(x/64);
  function register(x0,z0,x1,z1,planes,uv,lift,source=null){
    const tile={x0,z0,x1,z1,planes,uv,lift,source,last:-1};
    for(let j=cell(z0);j<=cell(z1);j++)for(let i=cell(x0);i<=cell(x1);i++){
      const k=j*128+i;
      if(!bins.has(k))bins.set(k,[]);
      bins.get(k).push(tile);
    }
  }
  for(const {a,b,dx,dz,width:w,len,procession} of lanes){
    const c=dz*a.x-dx*a.z;
    const planes=[[-dz,dx,c+w/2],[dz,-dx,-c+w/2]];
    for(const [q,sign] of [[a,1],[b,-1]]){
      const u=dx*sign,v=dz*sign;
      if(q.arms.length!==2)planes.push([u,v,-q.x*u-q.z*v+(q.arms.length===1?w*.19:-q.w*.38)]);
      for(const [x,z] of q.arms){
        if(u===x&&v===z)continue;
        planes.push([u-x,v-z,-q.x*(u-x)-q.z*(v-z)]);
      }
    }
    const repeat=Math.max(1,Math.round(len/28))/len;
    register(Math.min(a.x,b.x)-w,Math.min(a.z,b.z)-w,Math.max(a.x,b.x)+w,Math.max(a.z,b.z)+w,
      planes,(x,z)=>{stone.procession.push(procession);stone.UV.push(.25+.4375*(c-dz*x+dx*z)/w,repeat*((x-a.x)*dx+(z-a.z)*dz))},.105);
  }
  for(const q of squares){
    const r=radius(q),planes=[];
    for(let j=0;j<40;j++){
      const a=j*Math.PI/20,u=Math.cos(a),v=Math.sin(a);
      planes.push([u,v,r-q.x*u-q.z*v]);
    }
    register(q.x-r,q.z-r,q.x+r,q.z+r,planes,(x,z)=>{stone.procession.push(0);stone.UV.push(.75+.21875*(x-q.x)/r,.5+.4375*(z-q.z)/r)},.21);
  }
  // One translucent pass for the contact shadows and the lamps. The same
  // clipping seats them on the slope rather than floating discs in the air.
  function pool(x,z,r,source){
    const planes=[[1,0,r-x],[-1,0,r+x],[0,1,r-z],[0,-1,r+z]];
    register(x-r,z-r,x+r,z+r,planes,(u,v)=>light.UV.push((u-x)/r,(v-z)/r),source?.245:.055,source);
  }
  for(const {x,z,r} of plants)pool(x,z,1.33*r,0);
  for(const [x,z] of lamps)pool(x,z,16,1);
  const vertex=i=>[pos[i],pos[i+1],pos[i+2],nor[i],nor[i+1],nor[i+2]];
  for(const {start,count,box} of spans){
    if(box.max.x<430||box.min.x>1840||box.max.z<-2030||box.min.z>-300)continue;
    for(let t=start;t<start+count;t+=3){
      const a=idx[t]*3,b=idx[t+1]*3,c=idx[t+2]*3;
      const x0=Math.min(pos[a],pos[b],pos[c]),z0=Math.min(pos[a+2],pos[b+2],pos[c+2]);
      const x1=Math.max(pos[a],pos[b],pos[c]),z1=Math.max(pos[a+2],pos[b+2],pos[c+2]);
      let face;
      for(let j=cell(z0);j<=cell(z1);j++)for(let i=cell(x0);i<=cell(x1);i++){
        const list=bins.get(j*128+i);if(!list)continue;
        for(const tile of list){
          if(tile.last===t||tile.x0>x1||tile.z0>z1||tile.x1<x0||tile.z1<z0)continue;
          tile.last=t;
          if(!face)face=[vertex(a),vertex(b),vertex(c)];
          let poly=face;
          for(const plane of tile.planes){poly=clip(poly,plane);if(poly.length<3)break}
          if(poly.length<3)continue;
          const {P,N,I}=tile.source==null?stone:light;
          const base=P.length/3;
          for(const [x,y,z,nx,ny,nz] of poly){
            P.push(x,y+tile.lift,z);tile.uv(x,z);
            if(N)N.push(nx,ny,nz);else light.source.push(tile.source);
          }
          for(let k=2;k<poly.length;k++)I.push(base,base+k-1,base+k);
        }
      }
    }
  }
  return {stone,light};
}
