import * as T from 'three';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {workshop} from './campus-craft.js';

// Weld the split paint seams on Horse.glb before one subdivision pass.
// Pose each leg from the airborne frames of the original gallop.
export function courser(holder,source){
 let horse;source.traverse(o=>{if(o.isMesh&&!horse)horse=o});
 const original=horse.geometry,p=original.attributes.position,poses=original.morphAttributes.position;
 const raw=new T.BufferGeometry(),verts=[],rgb=[];
 // Replace the baked rigid tail tuft with the streaming locks below.
 const kept=[],idx=original.index.array;
 for(let i=0;i<idx.length;i+=3){
   const face=[idx[i],idx[i+1],idx[i+2]];
   if(!face.some(k=>p.getZ(k)<-100&&p.getY(k)>123))kept.push(...face);
 }
 raw.setIndex(kept);
 const clamp=x=>Math.min(1,Math.max(0,x));
 for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
   const t=clamp((94-y)/38),rear=z<0,m=poses[rear?3:7];
   const a=(rear?.98:.91)*t;
   verts.push((z+m.getZ(i)*a)*.079,(y-103+m.getY(i)*a)*.079,-(x+m.getX(i)*a)*.079);
   const color=new T.Color(y<14?0x433c51:y<20?0xbe944e:z< -115&&y>45?0xaab5d0:0xf6f2e8);
   rgb.push(color.r,color.g,color.b);
 }
 raw.setAttribute('position',new T.Float32BufferAttribute(verts,3));
 raw.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
 const g=mergeVertices(raw,.001);
 const xyz=g.attributes.position,c=g.attributes.color,faces=g.index.array;
 const points=[],colors=[],edges=new Map(),adj=[],weights=[],indices=[];
 for(let i=0;i<xyz.count;i++){
   points.push(new T.Vector3().fromBufferAttribute(xyz,i));
   colors.push(new T.Color().fromBufferAttribute(c,i));adj.push(new Set());
 }
 function split(i,j,k){
   const key=Math.min(i,j)*xyz.count+Math.max(i,j);
   adj[i].add(j);adj[j].add(i);
   if(!edges.has(key)){
     edges.set(key,points.length);
     points.push(points[i].clone().add(points[j]).multiplyScalar(.375));
     weights[points.length-1]=.75;
     colors.push(colors[i].clone().lerp(colors[j],.5));
   }
   const id=edges.get(key);weights[id]+=.125;points[id].addScaledVector(points[k],.125);return id;
 }
 for(let i=0;i<faces.length;i+=3){
   const a=faces[i],b=faces[i+1],d=faces[i+2],u=split(a,b,d),v=split(b,d,a),w=split(d,a,b);
   indices.push(a,u,w,u,b,v,w,v,d,u,v,w);
 }
 const base=points.map((q,i)=>{
   if(i>=xyz.count)return q.divideScalar(weights[i]);
   if(!adj[i].size)return q;
   const v=q.clone().multiplyScalar(.76);
   for(const j of adj[i])v.addScaledVector(points[j],.24/adj[i].size);
   return v;
 });
 const coat=new T.BufferGeometry().setFromPoints(base);
 coat.setAttribute('color',new T.Float32BufferAttribute(colors.flatMap(c=>c.toArray()),3));
 coat.setIndex(indices);coat.computeVertexNormals();
 const animal=new T.Mesh(coat,new T.MeshStandardMaterial({vertexColors:true,roughness:.66,side:T.DoubleSide}));
 animal.castShadow=true;holder.add(animal);
 const tack=workshop(holder,'Moonstone bridle and windblown mane');
 const gold=0xd4a450,ink=0x27243c,pearl=0xfff9ed;
 for(const side of [-1,1]){
   const eye=[8.38,4.51,side*.88];
   tack.bead(ink,...eye,.225,.176,.094,0,'metal',2);
   tack.bead(0xffe6b4,8.46,4.58,side*.96,.056,.056,.04,0,'lamp',1);
   tack.bead(ink,9.89,1.91,side*.53,.183,.095,.055,[0,0,-.84],'matte',1);
   const chain=[[6.65,5.48,.57],[7.71,4.2,1.01],[9.25,2.18,.78],[9.99,2.52,.16]];
   for(let j=1;j<chain.length;j++){
     const at=([x,y,z])=>[x,y,side*z];
     tack.bar(gold,at(chain[j-1]),at(chain[j]),.074,.074,7,'metal');
   }
   tack.bead(gold,7.71,4.2,side*1.01,.26,.26,.11,0,'metal',2);
   tack.bead(0x70bccc,7.71,4.2,side*1.12,.14,.14,.06,0,'lamp',1);
   // Paired shoulder guards beneath the leading edge of each wing.
   for(let j=0;j<3;j++){
     const x=2.74-j*.62,y=1.08-j*.18;
     tack.bead(gold,x,y,side*1.63,.83,.96,.49,[0,0,-.52],'metal',2);
     tack.bead(j===0?0x514265:0xc5c5df,x-.04,y+.05,side*1.74,.71,.85,.44,[0,0,-.52],'metal',2);
   }
   tack.bead(gold,2.81,1.12,side*2.18,.28,.32,.13,0,'metal',2);
   tack.bead(0x85dafe,2.81,1.12,side*2.29,.16,.19,.09,0,'lamp',2);
 }
 tack.finish();
 // Curved tapered locks share one dynamic mesh and trail the stride.
 const strands=[],tint=[],tri=[];
 for(const tail of [false,true])for(let j=0;j<(tail?15:20);j++){
   const start=strands.length,side=j%2?1:-1,f=tail?j/14:j/19;
   const color=new T.Color([pearl,0xb8c5e0,0xe1dbed,0x9dabc5][j%4]);
   for(let k=0;k<=12;k++)for(let l=0;l<5;l++){
     const u=k/12,a=l*Math.PI*.4;
     const r=(tail?.58:.36)*(1-u**2.1);
     const x=tail?-6.65-u*(8+2.7*Math.sin(j*4)):6.64-6.55*f-u*(3.28+1.57*Math.cos(j*7));
     const y=tail?2.02+u*(f-.6)*2.65+.84*Math.sin(4.8*u+f)-.91*u:
         5.37-3.04*f+.54*Math.sin(u*Math.PI)+.15*Math.sin(6*u+j)-u*.9;
     const z=side*(tail?.72*f+.37*u:.3+.44*f+u*.58);
     strands.push([x,y+r*Math.cos(a),z+r*Math.sin(a),u,tail,j]);
     const c=color.clone().multiplyScalar(.69+u*.38);tint.push(c.r,c.g,c.b);
     const b=start+5*k+l,e=start+5*k+(l+1)%5;
     if(k)tri.push(b-5,b,e,e,e-5,b-5);
   }
 }
 const hair=new T.BufferGeometry(),locks=new T.BufferAttribute(new Float32Array(strands.length*3),3).setUsage(T.DynamicDrawUsage);
 hair.setAttribute('position',locks);hair.setAttribute('color',new T.Float32BufferAttribute(tint,3));hair.setIndex(tri);
 const mane=new T.Mesh(hair,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.49}));
 holder.add(mane);
 const attr=coat.attributes.position;
 attr.setUsage(T.DynamicDrawUsage);
 return (t,beat)=>{
   for(let i=0;i<base.length;i++){
     const {x,y,z}=base[i],flex=clamp((-y-.86)/3.8),tail=clamp((-x-8)/6)*clamp((y+3)/3);
     const q=Math.sin(beat+z*.41+(x<0?1.4:0));
     attr.setXYZ(i,x+.53*flex*q,y+.29*flex*q+.73*tail*Math.sin(2.4*t+x*.56),z+.79*tail*Math.cos(2*t+x*.38));
   }
   for(let i=0;i<strands.length;i++){
     const [x,y,z,u,tail,j]=strands[i],phase=t*2.63+x*.56+j*.17;
     locks.setXYZ(i,x,y+(tail?.77:.24)*u*Math.sin(phase),z+u*(tail?.77:.19)*Math.cos(phase*.78));
   }
   locks.needsUpdate=true;hair.computeVertexNormals();
   attr.needsUpdate=true;
 };
}
