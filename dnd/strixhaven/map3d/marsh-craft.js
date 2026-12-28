import * as T from 'three';
import { Carving, group, seed, TAU, pi, sin, cos, halos } from './deep-relief.js';
export {T, group, seed, TAU, pi, sin, cos, halos};
export const lerp=(a,b,t)=>a+(b-a)*t;
export const between=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
export const fen={
 dark:0x30221e,oak:0x78513a,cedar:0xa67249,bark:0x4c3128,iron:0x293834,
 copper:0xae7041,gold:0xe2b373,bronze:0x875832,verdigris:0x40756b,
 slate:0x354649,stone:0x736f61,chalk:0xc5b79b,bone:0xe8ddbc,grout:0x332e28,
 leaf:0x38674b,teal:0x267671,moss:0x75833b,lichen:0xabb05b,reed:0x909b4c,
 butter:0xffc064,willow:0xb1ef93,seaglass:0x69d7ba,flame:0xffde86
};
const pigment=new T.Color(),second=new T.Color();
export const shade=(a,b,t)=>pigment.set(a).lerp(second.set(b),t).getHex();

// A shared, repeating stain. Its five scales wrap seamlessly. Keep the grain
// in local space so it follows the carved piece when the camera turns.
let stain;
function patina(){
 if(stain)return stain;
 const size=128,n=size*size,data=new Uint8Array(n),rng=seed(824);
 const value=new Float32Array(n);
 for(const [freq,w] of [[4,.35],[8,.27],[16,.18],[32,.12],[128,.08]]){
   const lattice=Float32Array.from({length:freq*freq},rng),f=freq/size;
   const pick=(u,v)=>lattice[(u%freq)+(v%freq)*freq];
   for(let y=0;y<size;y++)for(let x=0;x<size;x++){
     const i=Math.floor(x*f),j=Math.floor(y*f),u=x*f-i,v=y*f-j;
     value[x+size*y]+=w*lerp(lerp(pick(i,j),pick(i+1,j),u),lerp(pick(i,j+1),pick(i+1,j+1),u),v);
   }
 }
 for(let i=0;i<n;i++)data[i]=Math.min(255,Math.max(0,128+390*(value[i]-.5)));
 stain=new T.DataTexture(data,size,size,T.RedFormat);
 stain.wrapS=stain.wrapT=T.RepeatWrapping;stain.minFilter=T.LinearMipmapLinearFilter;
 stain.magFilter=T.LinearFilter;stain.generateMipmaps=true;stain.needsUpdate=true;
 return stain;
}
export function age(mat,grain=0){
 mat.onBeforeCompile=s=>{
  s.uniforms.uEtch={value:patina()};s.uniforms.uGrain={value:grain};
  s.vertexShader='varying vec3 vEtch;\n'+s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vEtch=position;');
  s.fragmentShader='varying vec3 vEtch; uniform sampler2D uEtch;uniform float uGrain;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    vec2 uvStone=vEtch.xz+vec2(.37,.82)*vEtch.y;
    float stain=texture2D(uEtch,uvStone*.055).r;
    vec2 uvWood=vec2(vEtch.x-.58*vEtch.z,vEtch.y+.13*vEtch.x);
    float dry=texture2D(uEtch,mix(uvStone*.29,uvWood*vec2(.59,.039),uGrain)).r;
    diffuseColor.rgb*=.72+.3*stain+.28*dry;
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.58,.83,.57),.76*smoothstep(.64,.93,stain));
  `);
 };
 mat.customProgramCacheKey=()=>'local-patina-v1';
 return mat;
}

export function placeMesh(parent,geometry,material,name,pick=true){
 const m=new T.Mesh(geometry,material);m.name=name;
 Object.assign(m.userData,{keepSep:true,noShadow:true,localFinish:true});
 if(!pick)m.raycast=()=>{};
 parent.add(m);return m;
}

// Use indexed sheets for leaves, petals, shingled vaults and shaped gutters.
// One buffer per finish and distance band, independent of the number of parts.
const distanceSets=new WeakMap();
const bud=new T.IcosahedronGeometry(1,0),round=new T.IcosahedronGeometry(1,1);
const masks=new WeakMap();
// These solids have no UV seams. The centre of a cylinder cap can be
// referenced by all its wedges instead of storing a copy for each one.
// Prepare each unit template once. The source may be in use elsewhere.
function singleHub(geo){
 if(masks.has(geo))return masks.get(geo);
 const a=geo.attributes,remap=[],ids=[],p=[],norm=[],key=new Map();
 const coord=new T.Vector3(),normal=new T.Vector3();
 for(let i=0;i<a.position.count;i++){
   coord.fromBufferAttribute(a.position,i);
   normal.fromBufferAttribute(a.normal,i);
   const centre=coord.x===0&&coord.z===0&&Math.abs(normal.y)===1;
   if(centre&&key.has(coord.y)){remap[i]=key.get(coord.y);continue}
   const j=p.length/3;
   remap[i]=j;if(centre)key.set(coord.y,j);
   p.push(coord.x,coord.y,coord.z);norm.push(normal.x,normal.y,normal.z);
 }
 for(const i of geo.index.array)ids.push(remap[i]);
 const t=new T.BufferGeometry();
 t.setAttribute('position',new T.Float32BufferAttribute(p,3));
 t.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
 t.setIndex(ids);masks.set(geo,t);
 return t;
}
// A single subdivision adds midpoints to all 20 faces of the icosahedron.
// Reuse its exact corners when a round prop is only a few pixels across.
const budCorners=[],cornerProbe=new T.Vector3();
for(let i=0;i<bud.attributes.position.count;i++){
 const p=new T.Vector3().fromBufferAttribute(bud.attributes.position,i);
 let best=0,delta=Infinity;
 for(let j=0;j<round.attributes.position.count;j++){
    const q=cornerProbe.fromBufferAttribute(round.attributes.position,j);
    const d=p.distanceToSquared(q);if(d<delta){delta=d;best=j}
 }
 budCorners.push(best);
}
// Local decoration uses no UVs and all palettes use sRGB swatches.
// Transform each template straight into the working batch and keep one
// swatch per vertex until upload. Use the same three.js colour conversion
// for all 256 possible values of a channel.
const channel=new Uint8Array(256),vtx=new T.Vector3(),size3=new T.Vector3();
const turn=new T.Quaternion(),angles=new T.Euler(),frame=new T.Matrix4(),normalFrame=new T.Matrix3();
for(let i=0;i<256;i++)channel[i]=Math.round(255*Math.sqrt(pigment.setHex(i*0x010101).r));
const swatch=c=>typeof c==='number'?c:pigment.set(c).getHex();
function emit(target,model,base,c,x,y,z,w,h,d,rx,ry,rz){
 const rot=rx&&rx.isQuaternion?rx:turn.setFromEuler(angles.set(rx,ry,rz));
 frame.compose(vtx.set(x,y,z),rot,size3.set(w,h,d));
 const a=model.attributes,tri=model.index?.array,col=swatch(c),lit=target.material.isMeshBasicMaterial;
 const verts=a.position.array,ns=a.normal.array;
 if(!lit)normalFrame.getNormalMatrix(frame);
 // The same sums as Vector3.applyMatrix4 and applyNormalMatrix, on plain numbers.
 const e=frame.elements,m=normalFrame.elements,{positions,normals,colors}=target;
 for(let k=0;k<verts.length;k+=3){
   const px=verts[k],py=verts[k+1],pz=verts[k+2],s=1/(e[3]*px+e[7]*py+e[11]*pz+e[15]);
   positions.push((e[0]*px+e[4]*py+e[8]*pz+e[12])*s,(e[1]*px+e[5]*py+e[9]*pz+e[13])*s,(e[2]*px+e[6]*py+e[10]*pz+e[14])*s);
   if(lit)normals.push(0,0,0);
   else{
      const nx=ns[k],ny=ns[k+1],nz=ns[k+2],tx=m[0]*nx+m[3]*ny+m[6]*nz,ty=m[1]*nx+m[4]*ny+m[7]*nz,tz=m[2]*nx+m[5]*ny+m[8]*nz,q=1/(Math.sqrt(tx*tx+ty*ty+tz*tz)||1);
      normals.push(tx*q,ty*q,tz*q);
   }
   colors.push(col);
 }
 if(tri)for(let i=0;i<tri.length;i++)target.idx.push(base+tri[i]);
 else for(let i=0;i<a.position.count;i++)target.idx.push(base+i);
}
export class Garden extends Carving{
 constructor(root,name,style='stone',shadow=false){
  super(root,name,style==='light'?'lit':'',shadow);
  // Rotating wheels and other child groups share their landmark's
  // distance test. The close-only detail subtree needs no second index.
  for(let node=root;node;node=node.parent){
     if(distanceSets.has(node)){this.bands=distanceSets.get(node);break}
  }
  this.far=this.bands?[]:null;
  if(style==='light')this.material.color.setScalar(1.56);
  else if(style==='stone'||style==='wood')age(this.material,style==='wood'?1:0);
  this.material.side=T.DoubleSide;this.open=false;
 }
 // Keep the same vertices, normals and colours in the overview. Only a
 // second, smaller index list is needed to sample a curve less frequently.
 coarseGrid(base,w,h,dx,dy,reverse=false){
   const dst=this.far;
   for(let y=0;y<h;y+=dy)for(let x=0;x<w;x+=dx){
     const i=base+y*(w+1)+x,j=i+Math.min(w-x,dx),k=i+(w+1)*Math.min(h-y,dy);
     if(reverse)dst.push(i,k,j,j,k,k+j-i);else dst.push(i,j,k,j,k+j-i,k);
   }
 }
 put(geo,c,x,y,z,w=1,h=1,d=1,rx=0,ry=0,rz=0){
   const head=this.idx.length,base=this.positions.length/3;
   const cylinder=geo.type==='CylinderGeometry';
   emit(this,cylinder?singleHub(geo):geo,base,c,x,y,z,w,h,d,rx,ry,rz);
   if(!this.far)return;
   const size=Math.max(w*h,w*d,h*d),lit=this.material.isMeshBasicMaterial;
   if(size<(lit?.35:1.82))return;
   const p=geo.parameters;
   if(geo===round){
     for(const i of budCorners)this.far.push(base+i);
     return;
   }
   if(geo.type==='BoxGeometry'&&geo.index.count===36&&!lit){
      // The two opposing faces of a thin board project to nearly the same
      // pixel. Keep its broad face, plus a second plane for a narrow rail.
      const thin=Math.min(w,h,d);
      if(thin<.94){
        const sheet=axis=>{
           const i=head+axis*12;
           for(let j=i;j<i+6;j++)this.far.push(this.idx[j]);
        };
        if(thin===w){sheet(0);if(Math.min(h,d)<1.31)sheet(h<=d?1:2)}
        else if(thin===h){sheet(1);if(Math.min(w,d)<1.31)sheet(w<=d?0:2)}
        else{sheet(2);if(Math.min(w,h)<1.31)sheet(w<=h?0:1)}
        return;
      }
   }
   if(geo.type==='TorusGeometry'){
      if(p.tube*w>=.19||lit)this.coarseGrid(base,p.tubularSegments,p.radialSegments,p.tubularSegments>=33?3:p.tubularSegments>=12?2:1,2);
      return;
   }
   if(cylinder&&p.heightSegments===1){
      if(w<.23&&!lit)return;
      const n=p.radialSegments,min=w<1.49?3:w<3?5:8,step=Math.max(1,Math.floor(n/min));
      // Cylinders have the reverse winding to the patches above. Preserve
      // the caps on drums and flared roofs so the view from above is solid.
      this.coarseGrid(base,n,1,step,1,true);
      if(w<1.06&&h>2.6*w&&!lit)return;
      for(const group of geo.groups){
        if(group.materialIndex===0)continue;
        const j=head+group.start,top=group.materialIndex===1,hub=this.idx[j+2];
        for(let i=0;i<n;i+=step){
           const end=Math.min(n,i+step);
           const a=this.idx[j+3*i+(top?0:1)],b=this.idx[j+3*(end-1)+(top?1:0)];
           if(top)this.far.push(a,b,hub);else this.far.push(b,a,hub);
        }
      }
      return;
   }
   for(let j=head;j<this.idx.length;j++)this.far.push(this.idx[j]);
 }
 oval(c,x,y,z,w,h=w,d=w,angle=0,smooth=false){
   this.put(smooth?round:bud,c,x,y,z,w,h,d,0,angle);
 }
 point(x,y,z,c){
  this.positions.push(x,y,z);this.colors.push(swatch(c));this.normals.push(0,0,0);
 }
 patch(cols,rows,fn,reverse=false){
  this.open=true;
  const base=this.positions.length/3;
  if(this.far)this.coarseGrid(base,cols,rows,cols>=6?2:1,rows>3?2:1,reverse);
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const u=i/cols,v=j/rows,[x,y,z,c]=fn(u,v,i,j);
    this.point(x,y,z,c,u,v);
    if(!j||!i)continue;
    const d=base+j*(cols+1)+i,b=d-cols-1,a=b-1,k=d-1;
    if(reverse)this.idx.push(a,k,b,b,k,d);else this.idx.push(a,b,k,b,d,k);
  }
 }
 // The path follows the centreline. The interpolated rings narrow towards
 // the tips of roots and vines; fixed tube sections would leave blunt ends.
 cane(col,points,r,tip=r,steps=points.length*2,sides=5){
  const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
  if(this.far&&Math.max(r,tip)>=.33){
    const start=this.positions.length/3;
    const stride=steps>=7?3:2,sideStep=sides>=6||(sides===5&&Math.max(r,tip)<1.12)?2:1;
    for(let j=0;j<steps;j+=stride)for(let i=0;i<sides;){
      const end=Math.min(i+sideStep,sides),u=start+j*sides+i,v=u-i+end%sides,delta=Math.min(steps-j,stride)*sides;
      this.far.push(u,v,u+delta,u+delta,v,v+delta);i=end;
    }
  }
  const rings=curve.getPoints(steps),tangent=new T.Vector3(),n=new T.Vector3(),b=new T.Vector3();
  const sign=typeof col==='number';
  for(let j=0;j<=steps;j++){
    const v=j/steps,rad=lerp(r,tip,v),p=rings[j],start=this.positions.length/3;
    // Carry the normal along the sampled centreline. Avoid building the
    // default 200-step arc-length table for every short branch.
    tangent.subVectors(rings[Math.min(steps,j+1)],rings[Math.max(0,j-1)]).normalize();
    if(!j||Math.abs(tangent.dot(n))>.999){
      if(Math.abs(tangent.y)<.8)n.set(0,1,0);else n.set(1,0,0);
    }
    b.crossVectors(tangent,n).normalize();n.crossVectors(b,tangent);
    for(let i=0;i<sides;i++){
      const a=TAU*i/sides,dx=rad*cos(a),dz=rad*sin(a);
      this.point(p.x+dx*n.x+dz*b.x,p.y+dx*n.y+dz*b.y,p.z+dx*n.z+dz*b.z,
        sign?col:col(v,i),i/sides,v);
      if(j){const u=start+i,q=start+(i+1)%sides;this.idx.push(u-sides,q-sides,u,u,q-sides,q)}
    }
  }
  this.open=true;
 }
 blade(base,angle,length,rise,width,arch,dark,light,bend=0,steps=4){
   const x=sin(angle),z=cos(angle);
   this.patch(2,steps,(u,v)=>{
    const edge=u*2-1,l=length*v,side=edge*width*(.025+Math.pow(sin(pi*v),.71))+bend*v*v;
    return [base[0]+x*l+z*side,base[1]+rise*v+sin(pi*v)*(arch-.36*width*Math.abs(edge)),base[2]+z*l-x*side,shade(dark,light,v*(edge===0?1:.68))];
   },true);
 }
 fern(pos,r,rng,n=7,a=0){
   for(let i=0;i<n;i++){
    const q=i*2.39996+a,h=r*(.44+.58*rng()),l=r*(.42+.67*rng());
    this.blade(pos,q,l,h*(.55+.6*cos(q)),h*.18,h*.45,0x204433,i%3===0?0xbbba62:0x70984b,.19*h,3);
   }
 }
 blossom(x,y,z,r,c=0xfecea0,heart=0xf9c145){
   this.gem(heart,x,y+.19*r,z,.36*r,.37*r,.36*r);
   for(let i=0;i<5;i++){
     const a=TAU*i/5;
     this.blade([x,y,z],a,r,r*.29,r*.31,-.07*r,shade(c,0x84285f,.31),c,0,2);
   }
 }
 mount(){
   if(!this.positions.length)return;
   // The relief shader works in local space. Avoid unused UVs on these
   // meshes. Keep positions at full precision for picking shared edges.
   const g=new T.BufferGeometry(),o=new T.Mesh(g,this.material);
   g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
   g.setIndex(this.idx);
   // Store sqrt(linear) to give the deep greens and dark lacquer enough
   // precision. Decode before any flicker and before interpolation so the
   // other shaders still operate on linear colour, including instanced props.
   const color=new Uint8Array(this.positions.length);
   for(let i=0,j=0;i<this.colors.length;i++){
     const hex=this.colors[i];
     color[j++]=channel[(hex>>>16)&255];color[j++]=channel[(hex>>>8)&255];color[j++]=channel[hex&255];
   }
   g.setAttribute('color',new T.BufferAttribute(color,3,true));
   const mat=this.material;
   const prior=mat.onBeforeCompile,key=mat.customProgramCacheKey();
   mat.onBeforeCompile=function(s,renderer){
     prior.call(this,s,renderer);
     s.vertexShader=s.vertexShader.replace('#include <color_vertex>',
        '#include <color_vertex>\n#ifdef USE_COLOR\n vColor.rgb *= color.rgb;\n#endif\n');
   };
   mat.customProgramCacheKey=()=>key+'-root8';
   // Unlit gems and the cores of lamps never read a surface normal.
   if(!mat.isMeshBasicMaterial||mat.envMap){
     if(this.open)g.computeVertexNormals();
     const src=this.open?g.getAttribute('normal').array:this.normals,normal=new Int8Array(src.length);
     for(let i=0;i<src.length;i++)normal[i]=Math.round(127*Math.min(1,Math.max(-1,src[i])));
     g.setAttribute('normal',new T.BufferAttribute(normal,3,true));
   }
   o.name=this.name;
   Object.assign(o.userData,{keepSep:true,noShadow:!this.shadow});
   this.group.add(o);
   const bands=this.bands;
   if(this.far&&bands&&this.idx.length>1050&&this.far.length>0&&this.far.length<this.idx.length*.83){
     const geo=o.geometry,full=geo.index.array,idx=new full.constructor(full.length+this.far.length);
     idx.set(full);idx.set(this.far,full.length);geo.setIndex(new T.BufferAttribute(idx,1));
     geo.setDrawRange(0,full.length);
     bands.push([geo,full.length,this.far.length]);
   }
   o.userData.localFinish=true;
   this.positions.length=this.colors.length=this.normals.length=this.idx.length=this.uv.length=0;
   this.far=null;
   return o;
 }
}

// Only fine inlays, leaf veins, ripples and other small, non-pickable details
// go into this group. Primary geometry remains visible when zooming out.
export function closeWork(g,ctx,range){
 const detail=group(g,'Near detail');
 const {camera,anim,active}=ctx,at=ctx.origin||g.position,r=range*range;
 const bands=[];distanceSets.set(g,bands);distanceSets.set(detail,null);
 let far=false;const outer=Math.max(885,range*1.96)**2;
 anim.push(()=>{
   if(!active())return;
   const d=camera.position.distanceToSquared(at);
   detail.visible=d<r*(detail.visible?1.13:1);
   const next=d>outer*(far?1:1.13);
   if(next!==far){
     far=next;
     for(const [geo,full,reduced] of bands)geo.setDrawRange(far?full:0,far?reduced:full);
   }
 });
 detail.userData.nonPicking=true;
 return detail;
}
export function finish(detail,...sets){
 for(const k of sets)k.mount();
 detail?.traverse(m=>{if(m.isMesh||m.isPoints)m.raycast=()=>{}});
}

export function lamp(m,fire,spots,x,y,z,s,c,peak=true){
 m.drum(fen.iron,x,y-.73*s,z,.61*s,.2*s,6);
 m.drum(fen.gold,x,y+.73*s,z,.60*s,.16*s,6);
 m.cone(fen.bronze,x,y+.97*s,z,.79*s,s*.5,6,.22);
 if(peak)m.gem(fen.gold,x,y+1.31*s,z,.14*s,.27*s,.14*s);
 fire.drum(c,x,y,z,.455*s,1.4*s,6);
 for(let a=0;a<4;a++)m.drum(fen.dark,x+sin(a*pi/2)*.5*s,y,z+cos(a*pi/2)*.5*s,.052*s,1.42*s,4);
 spots.push([x,y,z,7.7*s,c,.54]);
}
