// Small flowering trees for the two book markets and the lane behind the
// west wall. The same asymmetric scaffold and leaf masses carry across scale.
// Per-tree bounds let Three drop a canopy hidden behind the street camera.
import * as T from 'three';
import {rng} from './civic-plan.js';
import {nearby,tau} from './campus-craft.js';
const {sin,cos}=Math;
const library=new Map();
const foliage=new T.MeshStandardMaterial({vertexColors:true,roughness:.9,side:T.DoubleSide});
const mask=new T.MeshStandardMaterial({vertexColors:true,roughness:.94});

function grow(theme,street=false){
 const key=street?'road-'+theme:theme;
 if(library.has(key))return library.get(key);
 const flower=theme==='blossom',dark=theme==='dusk',silver=theme==='silver';
 const rnd=rng(4371+(flower?1:0)+(street?(dark?72:silver?83:32):0));
 const bark=dark?0x412c43:0x614033;
 const lower=silver?0x274039:flower?0x553742:dark?0x302437:0x173830;
 const upper=silver?0x749d83:flower?0xc1808f:dark?0x714565:0x448169;
 const edge=silver?0xb5d8bb:flower?0xf3c8c4:dark?0x986887:0x75a979;
 const core=[],leaf=[],q=new T.Color();
 const point=(list,p,col,k=1)=>{q.set(col).multiplyScalar(k);list.push(...p,q.r,q.g,q.b)};
 const tri=(list,a,b,c,k,color)=>{
   point(list,a,color,k);point(list,b,color,k);point(list,c,color,k);
 };
 const vec=(p,d,h,a)=>[p[0]+d*cos(a),p[1]+h,p[2]+d*sin(a)];
 const twig=(a,b,r,t)=>{
    const n=street?(r>.48?6:4):r>.48?7:5;
    for(let j=0;j<n;j++){
       const ang=j*tau/n,next=(j+1)*tau/n;
       const p=vec(a,r,0,ang),s=vec(a,r,0,next),u=vec(b,t,.129,ang),v=vec(b,t,.129,next);
       const k=.65+rnd()*.47;
       tri(core,p,u,s,k,bark);tri(core,s,u,v,k,bark);
    }
 };
 // Scalloped masses close the silhouette at distance. Each clump picks
 // up warmer light on its ridges and a cooler shade on the underside.
 function bough(origin,rad,h,shade){
    const n=7,angle=rnd()*tau,polys=[];
    for(let i=0;i<n;i++){
       const a=angle+tau*i/n;
       polys.push(vec(origin,rad*(.78+rnd()*.37),h*(rnd()-.56)*.59,a));
    }
    for(let j=0;j<n;j++){
       const a=polys[j],b=polys[(j+1)%n];
       const hi=vec(origin,.26,h*.94,angle),lo=vec(origin,.22,-h*.79,angle);
       if(street){
          const crown=p=>[origin[0]+(p[0]-origin[0])*.74,p[1]+h*.56,origin[2]+(p[2]-origin[2])*.74];
          const u=crown(a),v=crown(b);
          tri(core,b,a,u,shade*(.65+.43*rnd()),upper);
          tri(core,b,u,v,shade*(.71+.38*rnd()),upper);
          tri(core,v,u,hi,shade*(.78+.36*rnd()),rnd()<.16?edge:upper);
       }else tri(core,b,a,hi,shade*(.66+.57*rnd()),upper);
       tri(core,a,b,lo,shade*(.76+.4*rnd()),lower);
    }
    for(let j=0;j<(street?15:26);j++){
       const a=angle+2.39996*j;
       const y=1.85*rnd()-.8,fluff=.69+rnd()*.51;
       const center=vec(origin,fluff*rad*Math.sqrt(Math.max(0.,1-y*y)),fluff*h*y,a);
       const tilt=a+1.58+rnd()*1.66;
       const k=(.756+.316*y)*shade;
       const color=(flower?rnd()>.256:rnd()>.76)?edge:upper;
       const width=(flower?.54:.62)*(.7+rnd()*.62);
       // A three-facet spray bends out of the branch at its base.
       const A=vec(center,width*.92,-width*.48,tilt),B=vec(center,width*.86,width*.27,tilt+2.51);
       const C=vec(center,width*.97,width*.63,tilt+4.18),D=vec(center,width*.14,width*.78,tilt+3.3);
       tri(leaf,A,B,D,k,color);tri(leaf,B,C,D,k*1.09,color);tri(leaf,C,A,D,k*.83,color);
       if(flower&&j%3===0){
          const ring=[vec(C,.3,-.272,tilt),vec(C,.341,.194,tilt+1.5),vec(C,.381,.288,tilt+3),vec(C,.342,-.20,tilt+4.5)];
          tri(leaf,ring[0],ring[1],ring[2],1.06,0xffe8d0);
          tri(leaf,ring[2],ring[3],ring[0],.92,0xffc1bc);
       }
    }
 }
 // The street version includes the bed in the same instance. The skirt
 // extends below grade to seat the masonry on a sloping verge. Gold lip,
 // exposed earth, and low foliage give a planted base even at medium zoom.
 if(street){
   const pale=dark?0xb2a3b8:0xdecca8,side=dark?0x64566e:0xa3947f;
   const profile=[[5.82,-4.1],[5.82,-.77],[6.12,-.53],[6.12,-.27],[6.01,.32],[5.82,.52],[5.11,.52],[4.96,.32],[4.96,0],[0,0]];
   const paint=[side,pale,0xb58139,side,0xe2b450,pale,0xca9244,0x493634,0x493729];
   const n=14;
   for(let i=0;i<n;i++){
     const a=tau*i/n,b=tau*(i+1)/n;
     const at=(j,t)=>vec([0,0,0],profile[j][0],profile[j][1],t);
     for(let j=0;j<paint.length;j++){
       const p=at(j,a),q=at(j,b),u=at(j+1,a),v=at(j+1,b);
       const k=.86+.19*rnd();
       tri(core,p,u,q,k,paint[j]);
       if(j!==paint.length-1)tri(core,q,u,v,k,paint[j]);
     }
   }
   for(let j=0;j<8;j++){
     const a=j*2.39996,center=vec([0,0,0],3.46+.36*rnd(),.06,a);
     const tip=vec(center,.47,.64+rnd()*.54,a),col=dark?0x6f5765:0x4f7957;
     for(let k=0;k<5;k++){
       const l=vec(center,.91,0,k*tau/5),r=vec(center,.91,0,(k+1)*tau/5);
       tri(core,l,tip,r,.67+rnd()*.59,col);
       const top=vec(tip,.33,.15,a);
       tri(leaf,l,vec(center,.81,.61,k*tau/5),top,.78+rnd()*.46,col);
       if(j%3===1)tri(leaf,vec(top,.28,.02,k*tau/5),vec(top,.28,.02,(k+1)*tau/5),vec(top,.1,.38,a),1,flower?0xffcdb9:0xffe3a2);
     }
   }
 }
 const root=[0,-.11,0],bend=[.54,3.72,.26],heart=[-.29,7.26,-.06],head=[-.45,10.44,.73];
 twig(root,bend,.949,.541);twig(bend,heart,.64,.47);twig(heart,head,.49,.312);
 for(let j=0;j<5;j++)twig(vec(root,1.86,.01,j*tau/5),[.189,1.54,.05],.145,.557);
 for(let i=0;i<(street?8:10);i++){
   const top=i>=(street?5:6),anchor=top?head:heart;
   const a=i*2.39996,outer=(top?2.77:4.86)*(silver?.84:1)+rnd()*1.03;
   const b=vec(anchor,outer*.508,1.51+rnd()*.57,a-.33);
   const c=vec(b,outer*.427,1.01+1.13*rnd(),a+.34);
   twig(anchor,b,top?.26:.357,.209);twig(b,c,.246,.125);
   for(let j=0;j<(street?2:3);j++){
      const crown=vec(c,(j===1?.76:1.424)*(.87+rnd()*.356),1.287+rnd()*1.57+(j===1?1.17:0.),a+(j-1)*1.345);
      twig(c,crown,.131,.066);
      const brightness=(top?1:.75)*(.895+rnd()*.232);
      bough(crown,(street?2.26:1.919)+rnd()*.781,(street?2:1.597)+rnd()*.75,brightness);
   }
 }
 const top=vec(head,1.95,5.12,2.18);
 twig(head,top,.306,.122);bough(top,2.63,2.44,1.12);
 function geo(list){
    const g=new T.BufferGeometry(),p=[],h=[];
    for(let i=0;i<list.length;i+=6){
       p.push(list[i],list[i+1],list[i+2]);h.push(list[i+3],list[i+4],list[i+5]);
    }
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setAttribute('color',new T.Float32BufferAttribute(h,3));
    g.computeVertexNormals();g.computeBoundingSphere();return g;
 }
 const forms=[geo(core),geo(leaf)];
 library.set(key,forms);return forms;
}

export function ornamental(group,camera,anim,x,y,z,r,h,a,theme){
 const tree=new T.Group();
 tree.position.set(x,y,z);tree.rotation.y=a;
 tree.scale.set(r/9.12,h/18.84,r/9.12);group.add(tree);
 const [frame,crown]=grow(theme),base=new T.Mesh(frame,mask),sprigs=new T.Mesh(crown,foliage);
 base.name='Flowering trees • branches';sprigs.name='Flowering trees • sprays';
 base.raycast=sprigs.raycast=()=>{};
 base.receiveShadow=sprigs.receiveShadow=true;base.castShadow=true;
 tree.add(base,sprigs);
 nearby(sprigs,camera,anim,h,288);
 nearby(base,camera,anim,h,1687);
}


// Keep the more numerous street trees batched by neighbourhood and cultivar.
// The leafy sprays are the only part that drops out as the camera pulls away.
export function avenueTrees(scene,camera,anim,plants){
 const batches=new Map(),pose=new T.Object3D(),color=new T.Color();
 for(const p of plants){
   const key=Math.floor((p.x-385)/695)+'/'+Math.floor((-p.z-258)/660)+'/'+p.theme;
   if(!batches.has(key))batches.set(key,[]);
   batches.get(key).push(p);
 }
 for(const trees of batches.values()){
   const {theme}=trees[0],forms=grow(theme,true);
   const center=new T.Vector3();
   for(const {x,y,z} of trees){center.x+=x;center.y+=y;center.z+=z}
   center.multiplyScalar(1/trees.length);
   let radius=0;
   for(const {x,z} of trees)radius=Math.max(radius,Math.hypot(x-center.x,z-center.z)+23);
   forms.forEach((form,j)=>{
     const batch=new T.InstancedMesh(form,j?foliage:mask,trees.length);
     batch.name=(j?'Avenue • sprays ':'Avenue • trees ')+theme;
     batch.position.copy(center);batch.raycast=()=>{};batch.receiveShadow=true;batch.castShadow=!j;
     trees.forEach(({x,y,z,r,h,angle,tint},i)=>{
       pose.position.set(x-center.x,y-center.y,z-center.z);pose.rotation.y=angle;
       pose.scale.set(r/9.12,h/18.84,r/9.12);pose.updateMatrix();
       batch.setMatrixAt(i,pose.matrix);batch.setColorAt(i,color.set(tint));
     });
     batch.computeBoundingSphere();scene.add(batch);nearby(batch,camera,anim,radius,j?270:1780);
   });
 }
}
