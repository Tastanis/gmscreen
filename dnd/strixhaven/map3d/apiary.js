import * as T from 'three';
import { Relief } from './relief.js';

const tau=Math.PI*2, signs=[-1,1];
const honeyColors=[0x652b12,0x8d400c,0xbe5e11,0xd7790f,0xe08c18,0xffb62c];
const waxColors=[0xeda037,0xdf8922,0xd9781d,0xf7b643,0xf5bc5d];

// The lip and throat are separate rings. Shared corners follow the wax
// mantle, so there are no UV seams where a row wraps around the obelisk.
function buildCells(towers,group,stone,amber){
  const pos=[],colors=[],idx=[],tint=new T.Color(),columns=16;
  function vertex(p,c,f=1){
    pos.push(...p);tint.set(c).multiplyScalar(f);colors.push(tint.r,tint.g,tint.b);return pos.length/3-1;
  }
  function ring(a,b){
    for(let i=0;i<6;i++){
      const j=(i+1)%6;
      idx.push(a[i],a[j],b[i],b[i],a[j],b[j]);
    }
  }
  for(const [x,z,h] of towers) {
    const rows=Math.round(.85*h/4.3),step=.85*h/rows;
    const seed=(x+z)*.027;
    const radius=(a,f)=> (15-8*f)*(1+.145*Math.sin(14*f+seed)+.11*Math.sin(3*a+6*f+seed)+.094*Math.cos(5*a-9*f));
    const field=(i,j)=>{
      const a=tau*i/columns, f=j/rows;
      return .53*Math.cos(3*a-4.2*f+seed)+.27*Math.cos(5*a+14*f)+.20*Math.sin(2*a+8*f+seed);
    };
    const point=(u,v,push=0)=>{
      const f=v/rows,a=tau*u/columns+.29*f, r=radius(a,f)+push;
      return [x+Math.sin(a)*r,2.35+step*v,z+Math.cos(a)*r];
    };
    // A dark wax backing links the ragged edges of the comb to the stone.
    const mantle=[];
    for(let j=0;j<=rows;j++){
      const row=[];
      for(let i=0;i<columns;i++){
        const f=j/rows,p=point(i,j,-2.65), taper=T.MathUtils.smoothstep(f,.70,.97);
        p[0]=x+(p[0]-x)*(1-taper*.66);
        p[2]=z+(p[2]-z)*(1-taper*.66);
        row.push(vertex(p,f<.61?0x754520:0x49554d,.61+.18*field(i,j)));
      }
      if(j)for(let i=0;i<columns;i++){
        const n=(i+1)%columns,b=mantle[j-1];
        idx.push(b[i],b[n],row[i],b[n],row[n],row[i]);
      }
      mantle.push(row);
    }
    for(let j=0;j<=rows;j++)for(let i=0;i<columns;i++){
      const u=i+.5*(j%2),v=j,noise=field(u,j),f=j/rows;
      const value=(i*67+j*31+i*j*7+rows)%71;
      // Expose the core near the tip and leave a few hollows for the bees.
      if(f>.761+.105*(noise+1.17) || (noise<-.65 && j>1))continue;
      const edge=[],ledge=[],floor=[],lit=value%11===0||noise>.68;
      const color=lit?0xffb129:honeyColors[value%6],wax=waxColors[(value+j)%5];
      const depth=lit?.11:.48+.44*(value%4);
      for(let q=0;q<6;q++){
        const a=(q+.5)*tau/6, du=.57735*Math.cos(a),dv=.666667*Math.sin(a);
        edge.push(vertex(point(u+du,v+dv),wax,.88));
        ledge.push(vertex(point(u+.77*du,v+.77*dv,.18),wax,1.23));
        floor.push(vertex(point(u+.7*du,v+.7*dv,-depth),color,lit?2.45:.5));
      }
      ring(edge,ledge);ring(ledge,floor);
      const mid=vertex(point(u,v,-depth+.11),color,lit?3.2:.84);
      for(let q=0;q<6;q++)idx.push(floor[q],floor[(q+1)%6],mid);
      // Drips emerge from the bottom lip and end in an attached meniscus.
      if(value%23===0 && j>2 && value!==0) {
        const p=point(u,v-.57,.11),d=2.43+value%7;
        amber.rod(0xf8a722,p,[p[0],p[1]-d,p[2]],.33);
        amber.put(drop,0xffbf42,p[0],p[1]-d,p[2],.51,.91,.51);
      }
    }
    // Old exposed stone, a carved pointed cap and worn metal collars.
    const cap=h*.77;
    stone.put(new T.CylinderGeometry(3.2,9.9,h+1.5,4),0x42504b,x,h/2-.6,z,1,1,1,0,.785);
    stone.put(new T.ConeGeometry(3.65,9,4),0x53615c,x,h+4.4,z,1,1,1,0,.785);
    for(const y of [cap,h*.92,h]) {
      const w=4.73+(h-y)*.105;
      stone.block(0x263735,x,y,z,w+.54,1.4,w+.54);
      amber.block(0xe4ae47,x,y+.64,z,w+.51,.35,w+.51);
    }
    for(const sg of signs) {
      amber.block(0xf8ae31,x+sg*2.81,h*.952,z,.5,h*.04,.66);
      amber.block(0xf8ae31,x,h*.952,z+sg*2.81,.66,h*.04,.5);
    }
    // Irregular overlapping menisci collect between stones at the foot.
    for(let i=0;i<10;i++) {
      const a=i*tau/10,r=13+.9*Math.sin(7*i+.5*x);
      const px=x+Math.cos(a)*r,pz=z+Math.sin(a)*r;
      amber.put(drop,0xb3630c,px,.07,pz,5.7+1.42*Math.sin(i),1.62,5.42,-.026,a);
      if(i%3)stone.gem(i%2?0x515b44:0x304435,px+Math.cos(a)*3,1,pz+Math.sin(a)*3,2.12,1.54,2.5,a);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(idx);geo.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({name:'Wild amber comb',vertexColors:true,roughness:.4,metalness:.075,emissive:0x491900,emissiveIntensity:.33});
  const mesh=new T.Mesh(geo,mat);
  mesh.name='Recessed honeycomb';mesh.userData.keepSep=true;group.add(mesh);
}
const drop=new T.SphereGeometry(1,9,6);


function bees(group,towers,camera,anim){
  const kit=new T.Group(),stripe=new Relief(kit,'Amber wild bees','',{roughness:.48});
  const ink=0x241910, gold=0xe8a136;
  stripe.put(drop,ink,-.86,0,0,1.96,1.23,1.1);
  for(const x of [-1.72,-.59]){
    const r=Math.sqrt(1-((x+.86)/1.96)**2);
    stripe.put(drop,gold,x,0,0,.56,r*1.3,r*1.19);
  }
  stripe.put(drop,0x95602a,.71,.2,0,1.08,1.2,1.15);
  stripe.put(drop,ink,1.93,.11,0,.88,.94,.97);
  stripe.put(new T.ConeGeometry(.29,1.24,5),ink,-3.21,-.05,0,1,1,1,0,0,Math.PI/2);
  for(const d of signs){
    stripe.put(drop,0x100e0a,2.39,.3,d*.57,.4,.53,.44);
    stripe.rod(ink,[2.19,.65,d*.23],[2.66,1.27,d*.46],.084,4);
    stripe.rod(ink,[2.66,1.27,d*.46],[3.15,1.48,d*.59],.06,4);
    for(let i=0;i<3;i++){
      const a=[1.19-i*.85,-.43,d*.68],b=[1.21-i*.97,-1.09,d*1.43],c=[.97-i*1.28,-1.61,d*1.14];
      stripe.rod(ink,a,b,.117,4);stripe.rod(ink,b,c,i===2?.16:.089,4);
    }
  }
  const template=stripe.mount();
  const wingKit=new Relief(kit,'Leaf-veined wings','',{transparent:true,opacity:.47,side:T.DoubleSide,depthWrite:false,roughness:.28});
  wingKit.put(new T.CircleGeometry(1,14),0xe0f3de,-.37,1.89,0,1.02,2.19,1,0,0,.29);
  wingKit.put(new T.CircleGeometry(1,12),0xc3dfc4,-1.28,1.04,.05,.68,1.56,1,0,0,.88);
  wingKit.rod(0xa8a974,[0,.14,0],[-.66,3.83,0],.078,4);
  wingKit.rod(0x90a28c,[-.26,1.54,.02],[-1.55,2.77,.02],.061,4);
  const foil=wingKit.mount();
  const swarm=(source,n)=>{
    const mesh=new T.InstancedMesh(source.geometry,source.material,n);
    mesh.userData.noShadow=true;mesh.raycast=()=>{};
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.boundingSphere=new T.Sphere(new T.Vector3(0,53,0),178);
    mesh.name=source.name;group.add(mesh);return mesh;
  };
  const body=swarm(template,13),wings=swarm(foil,26),pose=new T.Object3D(),wing=new T.Object3D(),composite=new T.Matrix4();
  const center=new T.Vector3(),view=new T.Frustum(),area=new T.Sphere();
  anim.push(t=>{
    center.copy(group.position);center.y+=53;
    area.set(center,178);
    view.setFromProjectionMatrix(composite.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    if(!camera.layers.test(group.layers)||!view.intersectsSphere(area))return;
    for(let i=0;i<13;i++){
      const [x,z,hh]=towers[i%3],ph=i*1.7,sp=(i%2?-1:1)*(.5+.1*(i%4)),a=t*sp+ph;
      const rr=(22+(i*7)%26)*(1+.25*Math.sin(t*.31+ph)), yy=hh*(.25+.6*((i*37)%10)/10);
      pose.position.set(x+Math.cos(a)*rr,yy+9*Math.sin(t*.7+ph*2),z+Math.sin(a)*rr*.8);
      pose.rotation.set(.08*Math.sin(t*1.2+ph),-a-Math.sign(sp)*Math.PI/2,.15*Math.sin(t*1.3+ph));
      pose.scale.setScalar(1.5+(i%3)*.35);pose.updateMatrix();
      body.setMatrixAt(i,pose.matrix);
      const f=1.09+.82*Math.sin(t*34+ph);
      for(const d of signs){
        wing.position.set(.66,.91,d*.58);wing.rotation.set(d*f,0,0);wing.updateMatrix();
        wings.setMatrixAt(2*i+(d>0?1:0),composite.multiplyMatrices(pose.matrix,wing.matrix));
      }
    }
    body.instanceMatrix.needsUpdate=wings.instanceMatrix.needsUpdate=true;
  });
}

export function apiary(group,towers,camera,anim){
  const stone=new Relief(group,'Weathered hive stones','rock',{roughness:.78});
  const amber=new Relief(group,'Resin and honey','',{roughness:.17,emissive:0x7c420a,emissiveIntensity:.36},false);
  buildCells(towers,group,stone,amber);
  stone.mount();amber.mount();bees(group,towers,camera,anim);
}
