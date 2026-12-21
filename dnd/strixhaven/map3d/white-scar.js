import * as T from 'three';
import {seed,TAU} from './deep-relief.js';
import {burrows,trails,crowd} from './scar-runs.js?v=2';
import {bindRig,strideData,pawAt} from './scar-gait.js';

export function saltHollows(parent,path,c,heightAt){
  const random=seed(3307),mouths=burrows(path,random,heightAt);
  const pos=[],tint=[],idx=[],n=20;
  const chips=[];
  // The floor of each mouth follows the actual tilted riverbed, even on
  // coarse terrain. A broken raised lip occludes the bodies climbing out.
  for(const {x,z,r,gx,gz} of mouths){
    const start=pos.length/3,scale=Math.sqrt(1+gx*gx+gz*gz);
    const profile=[[0,.42,0x0a080b],[.23,.43,0x0b090c],[.44,.45,0x100d11],[.62,.47,0x110e11],[.76,.52,0x191613],[.82,.56,0x231e1a],[.91,.76,0x533f31],[.99,.99,0x8b7058],[1.12,1.04,0xb7a286],[1.24,.57,0xded2b4],[1.62,-.56,0xf1ebdc]];
    const width=profile.length;
    for(let i=0;i<n;i++){
      const a=TAU*i/n,s=Math.cos(a),t=Math.sin(a);
      const compression=(s*gx+t*gz)/(scale*(scale+1));
      const dx=s-gx*compression,dz=t-gz*compression;
      const q=r*(.92+random()*.16),lift=random()*.22;
      for(let j=0;j<width;j++){
        const [d,h,col]=profile[j],px=x+dx*q*d,pz=z+dz*q*d;
        pos.push(px-c[0],heightAt(px,pz)+h+lift*d,pz-c[1]);
        const t=new T.Color(col).multiplyScalar(.78+random()*.34);
        tint.push(t.r,t.g,t.b);
        if(j){
          const u=start+i*width+j,v=start+((i+1)%n)*width+j;
          idx.push(u-1,v,u);if(j>1)idx.push(u-1,v-1,v);
        }
      }
      if(i%2===0){
        const px=x+dx*q*1.33,pz=z+dz*q*1.33;
        chips.push([px-c[0],heightAt(px,pz)+.49,pz-c[1],.32+random()*.55,.26+random()*.55,a]);
      }
    }
  }
  // The broken salt uses six shared vertices per fragment in the same
  // draw as the hollows, with no unused UV buffers or per-chip materials.
  for(const [x,y,z,r,h,a] of chips){
    const p=pos.length/3;
    pos.push(x,y+h,z,x,y-h,z);
    tint.push(.93,.86,.75,.32,.22,.16);
    for(let i=0;i<4;i++){
      const v=a+i*TAU/4;
      pos.push(x+Math.cos(v)*r,y,z+Math.sin(v)*r);
      tint.push(.61,.52,.41);
      const u=p+2+i,q=p+2+(i+1)%4;
      idx.push(p,q,u,p+1,u,q);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Uint8BufferAttribute(tint.map(x=>Math.min(255,Math.round(x*255))),3,true));
  geo.setIndex(idx);geo.computeVertexNormals();
  geo.setAttribute('normal',new T.Int8BufferAttribute(geo.attributes.normal.array.map(n=>Math.round(127*n)),3,true));
  const holes=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:1,side:T.DoubleSide}));
  holes.name='White Scar • burrows';holes.userData.keepSep=true;
  parent.add(holes);
  return mouths;
}

// Expand only the two quantized vector attributes. The 4,000-face campaign
// sculpt keeps its painted vertex colours and needs no texture maps.
function body(gltf){
  const scene=gltf.scene;scene.updateMatrixWorld(true);
  const mesh=scene.getObjectByProperty('isMesh',true),geo=mesh.geometry;
  const src=geo.attributes,base=new T.BufferGeometry();
  for(const name of ['position','normal']){
    const a=src[name],b=new T.BufferAttribute(new Float32Array(a.count*3),3);
    for(let i=0;i<a.count;i++)b.setXYZ(i,a.getX(i),a.getY(i),a.getZ(i));
    base.setAttribute(name,b);
  }
  base.setAttribute('color',src.color);base.setIndex(geo.index);
  base.applyMatrix4(mesh.matrixWorld);base.rotateY(Math.PI/2);base.computeBoundingBox();
  const {min,max}=base.boundingBox,k=3/(max.x-min.x);
  base.translate(-(min.x+max.x)/2,-min.y,-(min.z+max.z)/2);base.scale(k,k,k);
  const pts=Array.from({length:base.attributes.position.count},(_,i)=>new T.Vector3().fromBufferAttribute(base.attributes.position,i).toArray());
  const binding=bindRig(pts,base.index.array);
  base.setAttribute('links',new T.Uint8BufferAttribute(binding.flat(),4));
  return base;
}

// The 14 bones and three grades of one stride occupy about 33 KB. All
// creatures use the same small pose texture at different times and slopes.
function strideMap(){
  const {data,width,height}=strideData();
  const packed=Uint16Array.from(data,n=>T.DataUtils.toHalfFloat(n));
  const tex=new T.DataTexture(packed,width,height,T.RGBAFormat,T.HalfFloatType);
  tex.minFilter=tex.magFilter=T.LinearFilter;
  tex.generateMipmaps=false;tex.needsUpdate=true;
  return tex;
}

function crawlerMaterial(){
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:0,envMapIntensity:.86});
  const strip=strideMap();
  mat.onBeforeCompile=s=>{
    s.uniforms.strideMap={value:strip};
    s.vertexShader=`
      uniform sampler2D strideMap;
      attribute vec4 where,stepDir,uphill,contact,links;
      varying float distanceFade;
      vec4 jointLine(float row,vec2 at){
        return texture2D(strideMap,vec2(at.x,(at.y+row)/126.));
      }
      mat4 limbPose(float bone,vec2 at){
        float row=bone*9.;
        return transpose(mat4(jointLine(row,at),jointLine(row+3.,at),jointLine(row+6.,at),vec4(0.,0.,0.,1.)));
      }
    `+s.vertexShader;
    s.vertexShader=s.vertexShader.replace('#include <beginnormal_vertex>',`
        #include <beginnormal_vertex>
        vec2 frame=vec2((fract(stepDir.w)*32.+.5)/33.,1.5+uphill.w);
        vec2 lo=mod(links.xy,16.),hi=floor(links.xy/16.),w=links.zw/255.;
        mat4 joint=limbPose(lo.x,frame)*(1.-w.x-w.y);
        if(links.z>0.) joint+=limbPose(hi.x,frame)*w.x;
        if(links.w>0.) joint+=limbPose(lo.y,frame)*w.y;
        mat3 facing=mat3(stepDir.xyz,uphill.xyz,cross(stepDir.xyz,uphill.xyz));
        objectNormal=facing*mat3(joint)*objectNormal;
      `).replace('#include <begin_vertex>',`
        vec3 p=(joint*vec4(position,1.)).xyz;
        int leg=int(hi.y);
        if(leg>0) p.y+=contact[leg-1]*(1.-smoothstep(.19,leg<=2?1.51:1.09,position.y));
        vec3 transformed=where.xyz+(facing*p)*where.w;
        distanceFade=smoothstep(68.,274.,distance(cameraPosition,where.xyz));
      `).replace('#include <color_vertex>',`
        #include <color_vertex>
        float shade=floor(stepDir.w)/32.;
        vec3 clay=mix(vec3(.77,.69,.66),vec3(1.52,1.44,1.3),shade);
        vColor.rgb*=clay*mix(.73,1.13,smoothstep(.13,2.26,position.y));
        vColor.rgb=mix(vColor.rgb,vec3(.158,.089,.048)*(.66+.54*shade),distanceFade*.57);
      `);
    // No lit points or emissive eyes. Suppress tiny bright specular
    // samples while keeping the dark moving contour in the distance.
    s.fragmentShader='varying float distanceFade;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight=mix(outgoingLight,min(outgoingLight,vec3(.128,.079,.046)),distanceFade);
      #include <opaque_fragment>
    `);
  };
  return mat;
}

// A close contact mark only. This never substitutes for a creature.
function groundShade(){
  return new T.ShaderMaterial({transparent:true,depthWrite:false,
    vertexShader:`attribute vec4 where,stepDir,uphill;
      varying vec2 v; varying float a;
      void main(){
        v=position.xy*2.;
        vec3 P=where.xyz+where.w*(stepDir.xyz*(1.71*v.x-.17)-cross(stepDir.xyz,uphill.xyz)*1.14*v.y);
        a=uphill.w;
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
    fragmentShader:`varying vec2 v; varying float a;
      void main(){
        gl_FragColor=vec4(0.,0.,0.,a*(1.-smoothstep(.016,1.,dot(v,v))));
      }`});
}

function batch(root,base,material,capacity,name,bounds){
  const geo=new T.InstancedBufferGeometry();
  geo.setIndex(base.index);
  for(const key of ['position','normal','color','links'])if(base.attributes[key])geo.setAttribute(key,base.attributes[key]);
  const field=key=>{
    const attr=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
    geo.setAttribute(key,attr);
    return attr;
  };
  const where=field('where'),forward=field('stepDir'),up=field('uphill');
  const feet=base.attributes.links?field('contact'):null;
  const fields=feet?[where,forward,up,feet]:[where,forward,up];
  geo.boundingSphere=bounds;geo.instanceCount=0;
  const mesh=new T.Mesh(geo,material);mesh.raycast=()=>{};mesh.name='White Scar • '+name;root.add(mesh);
  return {geo,capacity,where,forward,up,feet,
    send(){
      mesh.visible=geo.instanceCount>0;
      if(!mesh.visible)return;
      for(const a of fields){
        a.clearUpdateRanges();a.addUpdateRange(0,geo.instanceCount*4);a.needsUpdate=true;
      }
    }};
}
const {sqrt,min,max,cos,sin,floor}=Math;
function smooth(a,b,v){const t=min(1,max(0,(v-a)/(b-a)));return t*t*(3-2*t)}

// Evaluate a four-point footprint on the exact triangles. Normal and
// tangent both change, even if a creature runs across the face sideways.
const paw={};
function run(group,shade,p,track,d,H){
  const {x,z,hx,hz,lift,pitch,stride,rise}=p;
  // Keep the recognisable form to the edge of the useful map zoom, then
  // shrink it gradually once the entire animal is only a couple of pixels.
  const size=track.size*(1+.36*smooth(124,475,d)+.23*smooth(560,970,d))*(1-smooth(1080,1560,d));
  const r=track.size*1.04;
  const dx=(H(x+r,z)-H(x-r,z))/(2*r),dz=(H(x,z+r)-H(x,z-r))/(2*r);
  const n=1/sqrt(1+dx*dx+dz*dz),nx=-dx*n,nz=-dz*n;
  const h=dx*hx+dz*hz,l=1/sqrt(1+h*h);
  const fx=hx*l,fy=h*l,fz=hz*l;
  const slope=min(1,max(-1,fy*1.36+pitch));
  const ground=p.y+.062+rise*1.03;
  if(d<155&&shade.geo.instanceCount<shade.capacity){
    const j=shade.geo.instanceCount++;
    shade.where.setXYZW(j,x+nx*.137,ground+n*.137,z+nz*.137,size);
    shade.forward.setXYZW(j,fx,fy,fz,0);
    shade.up.setXYZW(j,nx,n,nz,lift*.71*(1-smooth(77,155,d)));
  }
  const phase=stride-floor(stride);
  const a=cos(pitch),b=sin(pitch),sink=(1-lift)*size*3.91;
  const j=group.geo.instanceCount++;
  group.where.setXYZW(j,x-sink*nx,ground-sink*n,z-sink*nz,size);
  group.forward.setXYZW(j,fx*a+nx*b,fy*a+n*b,fz*a+nz*b,phase+floor(32*track.tint));
  group.up.setXYZW(j,nx*a-fx*b,n*a-fy*b,nz*a-fz*b,slope);
  if(d<136&&lift>.91){
    // The toe planted on the far side of a crest may be lower than
    // the other three. Let that limb reach the ground independently.
    const sx=fy*nz-fz*n,sy=fz*nx-fx*nz,sz=fx*n-fy*nx;
    for(let k=0;k<4;k++){
      pawAt(k,phase,slope,paw);
      const offset=paw.x*size,width=paw.z*size;
      const px=x+fx*offset+sx*width,pz=z+fz*offset+sz*width;
      const contact=H(px,pz)+rise*.82-(ground+fy*offset+sy*width);
      group.feet.array[4*j+k]=min(.31,max(-.27,contact*n/max(.5,size)))*(1-smooth(97,136,d))*smooth(.91,1,lift);
    }
  }else group.feet.setXYZW(j,0,0,0,0);
}

export function marchScar({scene,anim,camera,loader,heightAt,path,mouths,obstacles=[]}){
  const box=new T.Box3().setFromPoints(path).expandByScalar(54);
  const sphere=box.getBoundingSphere(new T.Sphere()),cell=new T.Sphere(new T.Vector3(),5.18);
  const root=new T.Group(),frustum=new T.Frustum(),proj=new T.Matrix4();
  root.name='White Scar • salt run';scene.add(root);
  let tracks,motion,shade,mat;
  const models=[null,null],requested=[false,false];
  function request(i){
    if(requested[i])return;
    requested[i]=true;
    loader.load(i?'models/crawler.glb':'models/crawler-far.glb',gltf=>{
      models[i]=batch(root,body(gltf),mat,i?74:tracks.length,i?'climbers':'crawlers',sphere);
    },undefined,()=>{requested[i]=false});
  }
  anim.push(time=>{
    const eye=camera.position,distance=box.distanceToPoint(eye);
    root.visible=distance<1560&&camera.layers.isEnabled(0)&&frustum.setFromProjectionMatrix(
      proj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)).intersectsBox(box);
    if(!root.visible)return;
    if(!tracks){
      tracks=trails(path,mouths,seed(6031),heightAt,obstacles);
      motion=crowd(tracks,heightAt);mat=crawlerMaterial();
      shade=batch(root,new T.PlaneGeometry(),groundShade(),170,'contact shadows',sphere);
    }
    request(0);
    if(distance<170)request(1);
    const [far,near]=models;
    if(!far)return;
    shade.geo.instanceCount=far.geo.instanceCount=0;
    if(near)near.geo.instanceCount=0;
    const bodies=motion(time);
    for(let i=0;i<tracks.length;i++){
      const t=tracks[i],p=bodies[i];
      if(p.lift<.018)continue;
      cell.center.set(p.x,p.y+1,p.z);
      if(!frustum.intersectsSphere(cell))continue;
      const d=eye.distanceTo(cell.center);
      if(d>=1560)continue;
      const high=near&&d<96*t.size&&near.geo.instanceCount<near.capacity;
      run(high?near:far,shade,p,t,d,heightAt);
    }
    shade.send();far.send();near?.send();
  });
}
