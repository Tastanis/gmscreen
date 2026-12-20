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

function grow(theme){
 if(library.has(theme))return library.get(theme);
 const rnd=rng(4371+(theme==='blossom'?1:0));
 const flower=theme==='blossom',dark=theme==='dusk';
 const bark=dark?0x412c43:0x614033;
 const lower=flower?0x553742:dark?0x302437:0x173830;
 const upper=flower?0xc1808f:dark?0x714565:0x448169;
 const edge=flower?0xf3c8c4:dark?0x986887:0x75a979;
 const core=[],leaf=[],q=new T.Color();
 const point=(list,p,col,k=1)=>{q.set(col).multiplyScalar(k);list.push(...p,q.r,q.g,q.b)};
 const tri=(list,a,b,c,k,color)=>{
   point(list,a,color,k);point(list,b,color,k);point(list,c,color,k);
 };
 const vec=(p,d,h,a)=>[p[0]+d*cos(a),p[1]+h,p[2]+d*sin(a)];
 const twig=(a,b,r,t)=>{
    const n=r>.48?7:5;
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
       tri(core,b,a,hi,shade*(.66+.57*rnd()),upper);
       tri(core,a,b,lo,shade*(.76+.4*rnd()),lower);
    }
    for(let j=0;j<26;j++){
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
 const root=[0,-.11,0],bend=[.54,3.72,.26],heart=[-.29,7.26,-.06],head=[-.45,10.44,.73];
 twig(root,bend,.949,.541);twig(bend,heart,.64,.47);twig(heart,head,.49,.312);
 for(let j=0;j<5;j++)twig(vec(root,1.86,.01,j*tau/5),[.189,1.54,.05],.145,.557);
 for(let i=0;i<10;i++){
   const top=i>=6,anchor=top?head:heart;
   const a=i*2.39996,outer=(top?2.77:4.86)+rnd()*1.03;
   const b=vec(anchor,outer*.508,1.51+rnd()*.57,a-.33);
   const c=vec(b,outer*.427,1.01+1.13*rnd(),a+.34);
   twig(anchor,b,top?.26:.357,.209);twig(b,c,.246,.125);
   for(let j=0;j<3;j++){
      const crown=vec(c,(j===1?.76:1.424)*(.87+rnd()*.356),1.287+rnd()*1.57+(j===1?1.17:0.),a+(j-1)*1.345);
      twig(c,crown,.131,.066);
      const brightness=(top?1:.75)*(.895+rnd()*.232);
      bough(crown,1.919+rnd()*.781,1.597+rnd()*.75,brightness);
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
 library.set(theme,forms);return forms;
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
