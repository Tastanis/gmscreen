import * as T from 'three';
import {Carving, lamps, halos, seed, TAU, sin, cos} from './deep-relief.js';

import {scarSurface} from './riverbed.js';

// Borrow the rendered terrain while the CPU copy is still available. Both
// sides of the overhang ease into the actual bank. Preserve the underlying
// normal, colour and material at the seam, including the edge of the salt.
function bankAt(parent,bank){
  const {tiles,nx,dx,dz,heightAt}=bank;
  const geom=tiles.children[0].geometry,attrs=geom.attributes;
  const p=parent.position;
  const y=scarSurface(tiles,[{x:p.x-59,z:p.z-59},{x:p.x+59,z:p.z+59}],nx,dx,dz,heightAt);
  const x0=attrs.position.array[0],z0=attrs.position.array[2];
  return {
    at:(x,z)=>y(p.x+x,p.z+z)-p.y,
    sample(x,z,attribute,k){
      const u=(p.x+x-x0)/dx,v=(p.z+z-z0)/dz;
      const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
      const {array:arr,itemSize:n}=attrs[attribute],s=n*(i+j*nx)+k,r=s+n*nx;
      return (1-b)*((1-a)*arr[s]+a*arr[s+n])+b*((1-a)*arr[r]+a*arr[r+n]);
    },
  };
}
const {min,max,abs,sqrt,hypot}=Math;
const mix=(a,b,t)=>a+(b-a)*t;
function ease(a,b,t){const k=max(0,min(1,(t-a)/(b-a)));return k*k*(3-2*k)}

function canopy(parent,bank){
  const {tiles,fbm,palette,worldScale}=bank;
  const {at,sample}=bankAt(parent,bank);
  const positions=[],colors=[],material=[],indices=[],weights=[];
  const X=parent.position.x,Y=parent.position.y,Z=parent.position.z;
  const count=78;
  // Use the very same coloured mineral beds and world-space texture as
  // Lorehold. The deep face is in shade, without a separate rock texture.
  function vertex(x,y,z,f,shade){
    const wx=(x+X)/worldScale,wz=(z+Z)/worldScale,h=(y+Y)/worldScale;
    positions.push(x+X,y+Y,z+Z);
    const band=.5+.5*sin(h*.21+2.2*fbm(wx/260,wz/260,2));
    const line=.7*ease(.75,.95,sin(h*.83+wx*.004));
    const grain=shade*(.97+.11*fbm(wx/15,wz/15,2));
    for(let i=0;i<3;i++){
      const field=mix(palette.loreA[i],palette.loreB[i],band);
      const stone=grain*mix(mix(field,palette.loreLine[i],line),palette.loreA[i],.12);
      colors.push(mix(sample(x,z,'color',i),stone,f));
    }
    for(let i=0;i<4;i++)material.push(mix(sample(x,z,'aMat',i),i===2?.97:0,f));
    weights.push(f);
  }

  // The highest ground is behind the left shoulder and on the right
  // bank. Run a broken ridge out of it, with a lower spur on the west.
  // Last courses turn back into the cavern to close the underside.
  const ribs=[[0,0],[.034,0],[.062,0],[.09,0],[.12,.5],[.151,.9],[.18,1.3],[.212,1.7],
    [.246,1.5],[.277,2.8],[.313,3.2],[.347,3.5],[.384,3.8],[.415,4.4],[.45,4.5],
    [.486,4.9],[.523,5.1],[.558,5.4],[.59,5.9],[.627,5.3],[.66,5.6],[.695,5.7],
    [.73,5.2],[.766,4.6],[.8,4.3],[.835,4.2],[.868,4.1],[.896,3],[.926,2.4],
    [.949,2.1],[.973,1.3],[.991,.2],[1,-1],[.997,-2.6],[.983,-3.3],[.981,-4.7],
    [.99,-5.3],[.986,-7.8],[.94,-8.7],[.92,-10],[.83,-12],[.69,-15],[.54,-21],[.28,-32],[0,-48]];
  const rings=ribs.length;
  for(let j=0;j<=count;j++){
    const u=j/count*2-1;
    const x=84*u;
    const back=-84+27*u*u+21*u**6+3.3*fbm(u*6.1,3,2);
    const front=5.8+20*u*u+2.7*sin(u*9)+3.9*fbm(4.8*u,6,2)-2.6*cos(3*u+1);
    for(let i=0;i<rings;i++){
      const [v,layer]=ribs[i];
      const wave=fbm(u*2.7+v*.62,v*1.75,2);
      const px=x+1.06*wave+.41*fbm(u*5,v*4,1);
      // Where the arch springs from the banks, turn its lower courses
      // almost straight down. Anchor both shoulders below the broken rim.
      const shoulder=ease(31,54,abs(px)+3*wave);
      const reach=mix(v,.986,shoulder*ease(32,39,i)*.9);
      const z=mix(back,front,reach)+1.26*fbm(u*4,v*2.6,2);
      const radial=hypot(px,z);
      const rim=ease(81.4+wave*3,61.5,radial);
      const seat=min(rim,ease(0,.186,v),ease(1,.73,abs(u)));
      const climb=ease(-74,-28,px);
      const fold=fbm((px+.24*z)/50,z/58,2);
      const detail=4.3*fold+2.5*wave+1.03*fbm(px/16,z/17,2);
      const crest=31.8+1.33*sin(.11*px+.049*z)+1.87*cos(.066*px-.07*z)
        +3.36*ease(21,-65,z)-14.1*(1-climb)+.038*px;
      const cut=i>32?ease(32,42,i):0;
      // Leave a roof over the sockets, with the tower anchors buried inside.
      const support=ease(48,30,abs(px))*ease(14,-6,z)*ease(-55,-37,z);
      const raw=crest+layer+detail-shoulder*(6.2*ease(23,34,i)+27*ease(33,42,i));
      const level=i<=31?mix(raw,max(33,raw),support*ease(31,26,i))
        :mix(raw,min(23,raw),support*ease(34,38,i));
      const floor=at(px,z);
      const y=mix(floor-1.42+min(0,layer)*.71,level,seat);
      const tint=seat*(.64+.36*ease(.1,.98,seat));
      vertex(px,y,z,tint,(1-.52*cut)*(.95-.11*ease(26,34,i)));
      if(i&&j){
        const p=j*rings+i;
        indices.push(p-rings-1,p,p-1,p-rings-1,p-rings,p);
      }
    }
  }
  // Exposed strata turn down behind the circular galleries. The edge
  // starts below the real surface and meets it before the first ledge.
  const start=positions.length/3,segments=84,rows=40,random=seed(12492);
  for(let j=0;j<segments;j++){
    const a=TAU*j/segments,dx=sin(a),dz=cos(a);
    const surface=at(63*dx,63*dz);
    const groove=sin(23*a)+.59*sin(14*a);
    for(let i=0;i<=rows;i++){
      const radius=i===0?68:i===1?61:i===2?56.5:i===3?50.3:i===4?45.7:42.7+.81*groove+random()*.86+.6*cos(i*1.45);
      const px=dx*radius,pz=dz*radius;
      const y=i===0?at(px,pz)-1.5:i===1?at(px,pz)-.29:i===2?surface+.49:i===3?surface-.54:
        i===4?surface-2.29:Math.min(surface-6,-10)-(i-5)*11+random()*1.37;
      const shade=i<=2?.94:i===3?.86:i===4?.72:i===5?.51:.36+.12*cos(i*1.45)+.06*groove;
      vertex(px,y,pz,ease(1,4,i),shade);
      if(i){
        const p=start+j*(rows+1)+i,q=start+(j+1)%segments*(rows+1)+i;
        indices.push(p-1,q-1,p,q-1,q,p);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('aMat',new T.Float32BufferAttribute(material,4));
  geo.setIndex(indices);geo.computeVertexNormals();
  const normals=geo.attributes.normal,n=new T.Vector3();
  for(let i=0;i<weights.length;i++){
    const x=positions[i*3]-X,z=positions[i*3+2]-Z,f=weights[i];
    n.fromBufferAttribute(normals,i);
    const cliff=1-.19*f*ease(.85,.38,n.y);
    for(let k=0;k<3;k++){
      colors[3*i+k]*=cliff;
      n.setComponent(k,mix(sample(x,z,'normal',k),n.getComponent(k),f));
    }
    n.normalize();normals.setXYZ(i,n.x,n.y,n.z);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  // Copy the material so the ordinary landmark hover cannot tint all
  // of Lorehold. The terrain shader samples in absolute map coordinates.
  const original=tiles.children[0].material,m=original.clone();
  m.onBeforeCompile=original.onBeforeCompile;
  m.customProgramCacheKey=original.customProgramCacheKey;
  const rock=new T.Mesh(geo,m);
  rock.position.copy(parent.position).multiplyScalar(-1);
  rock.name='492 • weathered vault';rock.castShadow=rock.receiveShadow=true;
  rock.userData.localFinish=rock.userData.keepSep=true;
  parent.add(rock);
}

export function vault492(parent,scale,bank) {
  canopy(parent,bank);
  const random=seed(49213),stone=new Carving(parent,'492 • suspended galleries','masonry',true),
        iron=new Carving(parent,'492 • copper and iron','plain3',true),
        warm=lamps(parent,'492 • occupied chambers',1.75),lights=[];
  // Concentric collars seat the towers directly in the underside. Their
  // silhouettes taper between storeys, leaving a clear view down the middle.
  const ring=(x,y,z,r,t,c)=>iron.drum(c,x,y,z,r,t,16);
  function tower(x,z,r,len,phase) {
    const y=10,tiers=4,step=.161*len;
    stone.cone(0x4c382d,x,y+9,z,r*1.09,21,16,1.19);
    ring(x,y+5,z,r*1.18,1.46,0x785238);
    for(let j=0;j<tiers;j++){
      const yy=y-j*step,R=r*(1-.161*j),h=step*j*.03;
      stone.cone(j%2?0x433a34:0x554336,x,yy-step*.5,z,R*.85,step+.4,16,1.18);
      ring(x,yy,z,1.11*R,1.5,0x2b2422);
      ring(x,yy-1,z,1.08*R,.66,0xc28a4d);
      ring(x,yy-3,z,1.01*R,1.3,0x705541);
      ring(x,yy-step*.74,z,R*.98,.93,0x987452);
      const n=12-j*2;
      for(let q=0;q<n;q++){
        const a=q*TAU/n+phase, w=R*.245,za=R*.947;
        const p=stone.at(x,yy,z,a),bar=iron.at(x,yy,z,a);
        const cy=-step*.48+h;
        p.block(0x151319,0,cy,za,w*1.35,step*.35,.54);
        for(const s of [-1,1])p.block(0x977356,s*w*.67,cy,za+.24,.26,step*.39,.33);
        p.arch(0x936e49,0,cy+step*.17,za+.19,w*.65,.37,.65,5,0xc79452);
        if(random()>.38){
          warm.at(x,yy,z,a).block(q%3?0xffad48:0xffda89,0,cy,za+.29,w*.83,step*.33,.15);
          bar.block(0x33231b,0,cy,za+.43,.16,step*.35,.16);
          if(q%3===0)lights.push([...p.p(0,cy,za+.71),7,0xffac41,.57]);
        }
        bar.beam(0x8b673d,[R*.24,-2,R*.986],[R*.21,-step,R*.856],.35,.32);
      }
    }
    const bottom=y-step*tiers,tip=len-step*tiers;
    stone.cone(0x463633,x,bottom-tip/2,z,r*.4,-tip,12,0);
    for(const u of [0,.13,.37,.62])ring(x,bottom-tip*u,z,r*.48*(1-u),1.05,0xab8250);
    warm.gem(0x8edae3,x,bottom-tip,z,.44,1.75,.44);
  }
  tower(-3,-23,7.1,153,.02);tower(23,-15,5.8,96,.19);tower(-23,-12,6.3,122,.1);
  for(let i=0;i<48;i++){
    const x=76*random()-38,z=-6-29*random();
    const len=5+20*random()**2;
    stone.cone(i%2?0x655045:0x574638,x,20-len*.5,z,1+random()*2,-len-10,6,.037);
  }
  stone.mount();iron.mount();warm.mount();halos(parent,'492 • braziers',lights,scale,.63);
}
