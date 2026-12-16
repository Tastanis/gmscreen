import * as T from 'three';
import { Relief } from './relief.js';
const tau=2*Math.PI, pi=Math.PI, signs=[-1,1];
const gold=0xc49949, brass=0x896039, pale=0xebe6d5, steel=0x315d64, navy=0x18384a, jade=0x318884;
const glow=[0x57fbe2,0xffcb64,0x89dbff,0x86f6d2,0x9cc9f5,0xf7d478,0x47d8d4];
const rooms=[
  [-26,14,-6,26,.2],[22,12,-16,24,.6],[4,15,28,28,-.3],
  [-10,40,6,22,.9],[16,38,10,20,.4],[2,62,-4,18,1.2],[-30,44,-22,16,.1]
];
const roomShell=new T.BoxGeometry(1,1,1);
const shift=new T.Object3D(), tile=new T.BoxGeometry(1,1,1);

export function tesseractRooms(group) {
  const glass=new T.MeshStandardMaterial({
    name:'Sea glass',color:0x459e9e,roughness:.43,envMapIntensity:.36,opacity:.235,
    transparent:true,depthWrite:false
  });
  const frames=new Relief(group,'Celadon frames and brass joints','',{metalness:.39,roughness:.34});
  const floor=new Relief(group,'Inlaid floors','marble',{roughness:.47});
  const portals=new Relief(group,'Folding doorways','',{roughness:.22,metalness:.32},false);
  const light=new Relief(group,'Transfer seams','',{emissive:0x8ce4d2,emissiveIntensity:.94},false);
  const centers=[];
  const q=new T.Quaternion(),p=new T.Vector3();
  // Use the original, differently canted cubes. Every rail, seat and step
  // is built in the corresponding room's local frame, then batched together.
  rooms.forEach(([x,y,z,size,turn],i)=>{
    const s=size/24,c=glow[i];
    shift.position.set(x,y,z);shift.rotation.set(turn*.25,turn,0);shift.updateMatrix();
    centers.push([x,y,z]);
    const pane=new T.Mesh(roomShell,glass);pane.scale.setScalar(size-.4);
    pane.position.copy(shift.position);pane.rotation.copy(shift.rotation);
    pane.userData.noShadow=true;pane.userData.keepSep=true;
    group.add(pane);
    const shape=(batch,geo,tint,px,py,pz,w,h,b,rx=0,ry=0,rz=0)=>{
      p.set(px*s,py*s,pz*s).applyMatrix4(shift.matrix);
      q.setFromEuler(new T.Euler(rx,ry,rz)).premultiply(shift.quaternion);
      batch.put(geo,tint,p.x,p.y,p.z,w*s,h*s,b*s,q);
    };
    const box=(batch,tint,...a)=>shape(batch,tile,tint,...a);
    box(floor,navy,0,-11.6,0,23.7,.96,23.7);
    box(floor,steel,0,-10.99,0,20.2,.4,20.2);
    box(floor,pale,0,-10.74,0,17.9,.2,17.9);
    box(floor,i%2?jade:0x5c8595,0,-10.53,0,11,.28,11,0,pi/4);
    for(const a of signs)for(const b of signs){
      box(frames,steel,a*12,0,b*12,1.08,24,1.08);
      box(frames,pale,0,a*12,b*12,24,1.08,1.08);
      box(frames,pale,a*12,b*12,0,1.08,1.08,24);
      box(frames,gold,0,a*12,b*12.59,21,.35,.18);
      box(frames,gold,a*12.59,b*12,0,.18,.35,21);
      box(frames,gold,a*12.58,0,b*12,.16,21,.28);
      for(const e of signs) {
        box(frames,brass,a*12,b*12,e*12,2.32,2.32,2.32);
        box(frames,gold,a*12,b*12,e*12,2.02,2.67,2.02);
        box(light,c,a*12.93,b*12,e*12.93,1,.93,1,0,pi/4);
        box(frames,steel,a*10.37,b*12,e*10.37,4.42,.65,.69,0,a*e*pi/4);
      }
    }
    for(const [width,y,col] of [[8.1,11.94,steel],[4.95,12.02,gold]]){
      for(const side of signs){
        box(frames,col,side*width*.5,y,0,.31,.35,width+.27);
        box(frames,col,0,y,side*width*.5,width,.35,.31);
      }
    }
    box(light,c,0,12,0,1.75,.45,1.75,0,pi/4);
    // A single cut-through portal and five treads leading onto its landing.
    const entry=i%2===0?0:pi/2;
    const door=(batch,col,X,Y,Z,w,h,b,a=0)=>{
      const px=Math.cos(entry)*X+Math.sin(entry)*Z,pz=-Math.sin(entry)*X+Math.cos(entry)*Z;
      p.set(px*s,Y*s,pz*s).applyMatrix4(shift.matrix);
      q.setFromEuler(new T.Euler(0,entry,a,'YXZ')).premultiply(shift.quaternion);
      batch.put(tile,col,p.x,p.y,p.z,w*s,h*s,b*s,q);
    };
    for(const a of signs) {
      door(portals,navy,a*4.85,-.59,0,1.36,13.22,1.6);
      door(portals,gold,a*4.85,-.68,0,1.63,11.57,.89);
      door(light,c,a*3.97,-.5,0,.34,12,.69);
      door(portals,steel,a*3.3,-.5,0,.43,10.87,.52);
      door(portals,gold,a*2.98,-.5,0,.13,10.15,.29);
      for(const e of signs)door(portals,steel,a*4.85,e*5.38-.5,0,2.22,1.32,2.11);
    }
    door(portals,steel,0,5.95,0,11.3,1.59,1.7);
    door(light,c,0,5.01,0,8.34,.39,.69);
    door(portals,gold,0,6.14,0,3.28,3.28,1.93,pi/4);
    door(light,c,0,6.14,0,1.92,1.92,2.06,pi/4);
    door(floor,navy,0,-8.4,0,12.86,4,4.18);
    door(floor,pale,0,-6.49,0,12.56,.72,4.39);
    for(const a of signs){
      for(let j=0;j<5;j++){
        const h=3.81-j*.78;
        door(floor,j%2?pale:0xc7ddd0,0,-10.4+h*.5,a*(2.92+j*1.37),8.45,h,1.39);
        door(frames,gold,0,-10.45+h,a*(3.49+j*1.37),8.62,.17,.3);
      }
      // Repeated niches suggest meeting places visible through the panes.
      door(floor,steel,a*8.82,-9.71,0,1.65,2.03,10.91);
      door(floor,pale,a*8.75,-8.49,0,2.79,.55,11.71);
      door(frames,jade,a*9.88,-7.93,0,.45,1.34,11.37);
    }
  });
  floor.mount();frames.mount();portals.mount();light.mount();
  return centers;
}


// Folded glass leaves grow on two successively smaller copies of each fork.
// Each fruit is a golden polyhedron on a short suspended stem.
function glassTree(variety){
  const holder=new T.Group();
  const limbs=new Relief(holder,'Silver branches','',{roughness:.46,metalness:.21});
  const foliage=new Relief(holder,'Cut glass leaves','',{
    roughness:.145,metalness:.09,envMapIntensity:1.09,flatShading:true,
    emissive:0x0b6d62,emissiveIntensity:.19,transparent:true,opacity:.82
  });
  const fruit=new Relief(holder,'Equation seeds','',{roughness:.23,metalness:.29,emissive:0xfa8b17,emissiveIntensity:.55},false);
  const cone=new T.CylinderGeometry(.6,1,1,6),up=new T.Vector3(0,1,0),v=new T.Vector3(),q=new T.Quaternion();
  const dir=(a,l,h)=>[Math.cos(a)*l,h,Math.sin(a)*l];
  const plus=(p,d)=>p.map((v,i)=>v+d[i]);
  const branch=(a,b,w,c)=>{
    const d=v.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]),len=d.length();
    q.setFromUnitVectors(up,d.normalize());
    limbs.put(cone,c,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,w,len,w,q);
  };
  const p0=[0,-.32,0],p1=[.45,6.86,-.39],p2=[-.38,13.41,.17],p3=[.12,19.45,0];
  branch(p0,p1,1.52,0x82989a);branch(p1,p2,1.04,0xb8cecb);branch(p2,p3,.82,0xc2dbda);
  for(let j=0;j<6;j++){
    const a=j*tau/6,k=dir(a,1.48,1.27),b=dir(a,3.67,-.12);
    branch([.05,3.8,-.04],k,.73,0x8caba3);branch(k,b,.48,0x69968c);
  }
  const tones=[0x309988,0x68c5b6,0x6cafcd,0x8bdaba,0xa6ebd4,0x47b4aa,0x74c6c7,0x356d84];
  const facet=new T.OctahedronGeometry(1);
  function leaf(a,p,size,tilt,j){
    const dx=Math.sin(a),dz=Math.cos(a);
    const d=size*1.51,dy=Math.sin(tilt)*d,b=Math.cos(tilt)*d;
    q.setFromEuler(new T.Euler(-tilt,a,0,'YXZ'));
    foliage.put(facet,tones[(j+3*variety)%tones.length],p[0]+dx*b,p[1]+dy,p[2]+dz*b,size,.28*size,d,q);
  }
  for(let j=0;j<6;j++){
    const angle=j*2.39996+.17*variety;
    const start=j<3?p2:p3,mid=plus(start,dir(angle,j<3?4.81:3.09,j<3?4.15:2.96));
    branch(start,mid,j<3?.63:.45,j<3?0x8ab5b1:0xb3d3cd);
    for(let side=-1;side<=1;side++){
      const t=angle+.88*side,sum=j*3+side+1+variety;
      const tip=plus(mid,dir(t,side?2.38:3.15,side?3.13:4.19));
      branch(mid,tip,.35,0xc5e5de);
      for(const end of signs){
        const aa=t+end*.74;
        const twig=plus(tip,dir(aa,1.8,1.54+.48*Math.cos(sum)));
        branch(tip,twig,.18,0x9dc8c5);
        leaf(pi/2-aa,twig,1.36+.25*Math.sin(sum),.6+.13*end,j*7+side+3+end);
        leaf(pi/2-aa+end*1.05,twig,1.23,.04+.14*end,sum*3+end+3);
      }
      leaf(pi/2-t,tip,1.72,1.23,j*4+side+1);
      if(!side&&j<4) {
        const b=plus(tip,[.17,-2.34,-.12]);
        limbs.rod(0x917139,tip,b,.081,4);
        fruit.gem(0xffcc51,b[0],b[1]-.94,b[2],.87,1.41,.87,angle);
        limbs.drum(0x866833,b[0],b[1]-.96,b[2],.974,.15,6,0,angle);
      }
    }
  }
  limbs.mount();foliage.mount();fruit.mount();return holder;
}

export function plantGlassleaf(group,trees){
  const pose=new T.Object3D();
  for(let variety=0;variety<3;variety++){
    const list=trees.filter((_,i)=>i%3===variety);
    for(const part of glassTree(variety).children){
      const batch=new T.InstancedMesh(part.geometry,part.material,list.length);
      batch.name=part.name;batch.userData.noShadow=part.userData.noShadow;
      list.forEach(([x,y,z,k],i)=>{
        pose.position.set(x,y,z);pose.rotation.y=i*2.4+variety;
        pose.scale.set(k*.94,k,k*.94);pose.updateMatrix();
        batch.setMatrixAt(i,pose.matrix);
      });
      batch.computeBoundingSphere();group.add(batch);
    }
  }
}


// Seven differently inscribed standing stones. The crystal tips, cables and
// synchronized containment event are still driven by the map's clock.
export function axiomStones(group, sites, height){
  const mineral=new Relief(group,'Greenstone cores','rock',{roughness:.41});
  const sockets=new Relief(group,'Containment sockets','',{roughness:.37,metalness:.39});
  const traces=new Relief(group,'Suppression channels','',{emissive:0x18aa9f,emissiveIntensity:.8},false);
  for(const [i,[x,y,z,h,a]] of sites){
    const slab=new T.CylinderGeometry(1.28,5.37,h,4);
    mineral.put(slab,i%2?0x214759:0x1d6264,x,y+h/2,z,1,1,1,0,a);
    for(const [col,w,dy,th] of [[navy,8.95,.24,1.13],[pale,8,1.42,1.26],[gold,7.58,2.25,.46],[steel,6.96,3.23,1.68],[gold,6.59,4.16,.41],[steel,4.1,h-2.65,2.36],[gold,4.3,h-1.54,.65],[navy,3.48,h-.8,.95]]){
      sockets.drum(col,x,y+dy,z,w*.85,th,8,0,a+pi/8);
    }
    for(let side=0;side<4;side++){
      const t=a+pi/4+side*pi/2,sn=Math.sin(t),cs=Math.cos(t);
      const v=(f,lateral=0)=>[x+sn*(3.92-2.9*f)+cs*lateral,y+h*f,z+cs*(3.92-2.9*f)-sn*lateral];
      sockets.rod(gold,v(.1),v(.956),.21);
      traces.rod(0xabffe3,v(.159),v(.883),.28);
      const corners=[v(.236,-1.82),v(.31),v(.236,1.82),v(.162)];
      for(let j=0;j<4;j++)sockets.rod(gold,corners[j],corners[(j+1)%4],.24);
      // Each profile has a distinct count of inlaid marks.
      for(let n=0;n<=i;n++)sockets.rod(pale,v(.38+n*.057,-.88),v(.38+n*.057,.88),.183,5);
      const top=[x+sn*2.66,y+h+1.49,z+cs*2.66];
      sockets.rod(brass,[x+sn*3,y+h-2,z+cs*3],top,.41);
      sockets.gem(gold,...top,.48,.81,.48);
    }
    const a0=Math.atan2(x,z),len=Math.hypot(x,z);
    let last;
    for(let j=0;j<=8;j++){
      const r=6+(len-12)*j/8,px=r*Math.sin(a0),pz=r*Math.cos(a0),y0=height(px,pz);
      const p=[px,y0+.09,pz];
      if(last) {
        sockets.rod(0x243b38,last,p,.54,5);
        traces.rod(0x70b2ac,[last[0],last[1]+.47,last[2]],[px,y0+.56,pz],.115,4);
      }
      last=p;
    }
  }
  sockets.drum(navy,0,.47,0,7.52,1.88,14);
  for(const r of [6.44,5.6,3.25])sockets.ring(gold,0,1.5,0,r,.22,'y',28);
  for(let a=0;a<7;a++){
    const t=tau*a/7;
    sockets.block(pale,Math.cos(t)*4.16,1.53,Math.sin(t)*4.16,.47,.38,2.27,0,pi/2-t);
  }
  traces.gem(0x6afae1,0,2.51,0,2.09,2.68,2.09);
  mineral.mount();sockets.mount();traces.mount();
}


export function cloisterWing(g) {
  const trim=new Relief(g,'Cloister arcade filigree','',{roughness:.42,metalness:.3});
  const sky=new Relief(g,'Cloister blue glass','',{roughness:.32,emissive:0x318a91,emissiveIntensity:.32},false);
  for(const z of [-9.1,9.1]) {
    for(const [y,h,c] of [[.55,.84,steel],[1.44,.25,gold],[21.89,.72,steel],[22.84,.26,gold]])
      trim.block(c,0,y,z,44.13,h,.52);
  }
  for(let i=0;i<6;i++){
    const x=-20+i*8;
    for(const y of [3.42,15.89])trim.drum(gold,x,y,7,1.33,.36,8);
    trim.drum(steel,x,3.99,7,1.18,.59,8);
    if(i<5){
      for(const d of signs){
        const z=d<0?-9.19:-6.62;
        sky.block(i%2?jade:steel,x+4,11,z,3.11,5.98,.23);
        trim.block(gold,x+4,11.74,z+d*.14,.23,7.74,.16);
        trim.block(gold,x+4,12.56,z+d*.14,3.3,.18,.16);
        trim.block(steel,x+4,7.8,z,4.68,.54,.57);
        trim.ring(gold,x+4,14,z,1.72,.21,'z',9,pi);
      }
      trim.ring(steel,x+4,16.5,7.63,4.11,.31,'z',11,pi);
      trim.block(gold,x+4,20.47,7.74,1.31,1.31,.49,0,0,pi/4);
      trim.block(steel,x+4,24.54,0,4.39,.15,4.39,0,pi/4);
      trim.block(gold,x+4,24.65,0,2.7,.15,2.7,0,pi/4);
    }
  }
  // Warm stair nosings and continuous side stringers remain aligned when
  // this entire wing is turned onto its side or hangs from the ceiling.
  for(let i=0;i<9;i++){
    const x=23.2+i*2.4, y=1.6+i*2.4;
    trim.block(steel,x,y+.42,3,2.54,.55,7.51);
    trim.block(gold,x-1.04,y+.75,3,.4,.16,7.6);
    trim.block(pale,x+1.08,y+1.2,3,.35,2.19,7);
  }
  for(const d of signs){
    trim.block(steel,33,10.19,3+d*3.2,31.6,.97,.79,0,0,pi/4);
    trim.block(gold,33,14.8,3+d*3.2,31.6,.46,.45,0,0,pi/4);
    if(d<0)for(let i=0;i<9;i++)trim.block(steel,23.2+i*2.4,4.4+i*2.4,-.2,.4,3.6,.39);
  }
  for(const y of [1.8,12.05,27.17,29.1]){
    trim.block(y===27.17?gold:steel,-26,y,-3,10.8,.68,10.8);
  }
  for(let i=0;i<4;i++){
    const angle=i*pi/2,dx=Math.sin(angle),dz=Math.cos(angle);
    sky.block(jade,-26+dx*5.38,22,-3+dz*5.38,2.6,5,.32,0,angle);
    trim.block(gold,-26+dx*5.65,22,-3+dz*5.65,.21,5.15,.28,0,angle);
  }
  trim.mount();sky.mount();
}

export function cloisterGate(g){
  const tile=new Relief(g,'Cloister stone inlays','',{roughness:.47,metalness:.22});
  for(const y of [4.66,9.32,15,45.8])tile.block(y<10?gold:steel,0,y,0,y<10?47-y*1.15:36,.58,y<10?47-y*1.15:36);
  for(let i=0;i<4;i++){
    const a=i*pi/2,sn=Math.sin(a),cs=Math.cos(a);
    const face=(c,x,y,z,w,h,d,angle=0)=>tile.block(c,x*cs+z*sn,y,z*cs-x*sn,w,h,d,0,a,angle);
    // Set the coloured stones directly into the great arches on each face.
    for(let j=0;j<13;j++){
      const b=(j-6)*pi/13, x=7.1*Math.sin(b),y=31+7.1*Math.cos(b);
      face(j===6?gold:j%2?steel:jade,x,y,17.56,1.63,j===6?2.82:1.93,1.08,-b);
    }
    for(const d of signs) {
      face(gold,d*7.4,31.4,17.64,3.03,.7,2.03);
      face(steel,d*10.21,30,17.38,.66,28,.88);
      face(steel,d*7.4,17.1,17.39,3.12,1.73,2.52);
      face(gold,d*5.91,23.95,17.75,.29,14.19,.42);
      face(steel,d*15.21,30,17.31,1.67,31,.96);
      for(let j=0;j<5;j++)face(j%2?gold:jade,d*12.6,20.3+4.8*j,17.32,1.46,1.46,.74);
    }
    face(steel,0,42.54,17.51,28,3.48,.89);
    for(let j=-4;j<=4;j++)face(j%2?gold:pale,j*3,42.54,18.11,1.19,1.34,.41);
    for(let j=0;j<3;j++)face(j%2?pale:steel,0,15.12-j*1.11,19.03+j*1.21,12.93+j*1.42,1.07,2.87);
  }
  tile.mount();
}
