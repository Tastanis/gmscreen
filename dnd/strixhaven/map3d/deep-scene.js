import * as T from 'three';
import {night,twilight} from './campus-craft.js';

// Only the mouth of the shaft can be seen from the main map below campus.
// Cull against its opening, not the two-mile bounding sphere behind the rock.
const clip=new T.Frustum(),pv=new T.Matrix4(),person=new T.Sphere(new T.Vector3(),7);
export function areaBounds(area,points,margin,floor,top){
  const box=new T.Box3(),p=new T.Vector3();
  for(const [x,z] of points) box.expandByPoint(p.set(x,0,z));
  box.min.y=floor;box.max.y=top;
  box.min.x-=margin;box.min.z-=margin;box.max.x+=margin;box.max.z+=margin;
  area.bounds=box;
}
export function visibleDepths(under,camera){
  clip.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const inside=!!under.shaft;
  for(const area of under.areas){
    let visible=inside?area.shaft:clip.intersectsBox(area.bounds);
    if(visible&&area.shaft&&!inside){
      const v=camera.position;
      // The first gallery lies 30 below the opening. A shallow sight line
      // cannot reach it through the rim from a different district.
      const span=area.bounds.max.distanceTo(area.bounds.min);
      const horizontal=Math.hypot(v.x-area.x,v.z-area.z);
      if(v.y<=0||horizontal>span*(.65+v.y/29))visible=false;
    }
    if(area.marker)area.marker.visible=visible;
    if(area.open)area.root.visible=visible;
  }
  if(under.shaftCrew)under.shaftCrew.visible=inside;
  // A digging camp is visible through the shaft's lower galleries only.
  if(under.pitCamp)under.pitCamp.visible=inside&&camera.position.y<-2100;
}
export function present(camera,x,y,z){
  person.center.set(x,y+1.75,z);
  return person.center.distanceToSquared(camera.position)<520*520 && clip.intersectsSphere(person);
}

// Keep indexed masonry indexed. The old path expanded every cylinder, carved
// skull and paving block into separate triangles before merging the copies.
export function mergeUnder(group,mat,list){for(const _ of mergeSteps(group,mat,list));}
// The same, stopping now and then so a long list never holds up a frame.
export function* mergeSteps(group,mat,list){
  // Long galleries can extend far behind a close camera. Avoid a single
  // campus-sized draw for their most expensive opaque materials.
  if(!mat.transparent && list.length>=120){
    let count=0,lo=Infinity,hi=-Infinity;
    for(const geo of list){
      const pos=geo.attributes.position;
      if(!pos.count)continue;
      count+=geo.index?.count??pos.count;
      const x=pos.getX(0);lo=Math.min(x,lo);hi=Math.max(x,hi);
    }
    if(count>128000&&hi-lo>440){
      const cells=Array.from({length:Math.min(6,Math.ceil((hi-lo)/260))},()=>[]);
      for(const geo of list){
        const pos=geo.attributes.position;
        if(pos.count)cells[Math.min(cells.length-1,Math.floor(cells.length*(pos.getX(0)-lo)/(hi-lo)))].push(geo);
      }
      for(const cell of cells)if(cell.length)yield* mergeRun(group,mat,cell);
      return;
    }
  }
  yield* mergeRun(group,mat,list);
}
function* mergeRun(group,mat,list){
  const fields=['position','normal','uv'];
  for(let start=0;start<list.length;start+=4000){
    const end=Math.min(start+4000,list.length);
    let vertices=0,count=0;
    for(let i=start;i<end;i++){
      const src=list[i];vertices+=src.attributes.position.count;
      count+=src.index?.count??src.attributes.position.count;
    }
    if(!count) continue;
    const out=new T.BufferGeometry();
    for(const field of fields){
      const dim=field==='uv'?2:3,buffer=new Float32Array(vertices*dim);
      let at=0;
      for(let i=start;i<end;i++){
        if(i%600===599)yield;
        const src=list[i],attr=src.attributes[field];
        if(attr){
          if(attr.itemSize===dim && attr.array instanceof Float32Array && !attr.isInterleavedBufferAttribute)
            buffer.set(attr.array,at);
          else for(let j=0;j<attr.count;j++){
            buffer[at+j*dim]=attr.getX(j);buffer[at+j*dim+1]=attr.getY(j);
            if(dim===3)buffer[at+j*dim+2]=attr.getZ(j);
          }
        }
        at+=src.attributes.position.count*dim;
      }
      out.setAttribute(field,new T.BufferAttribute(buffer,dim));
      yield;
    }
    const ix=vertices<65535?new Uint16Array(count):new Uint32Array(count);
    let n=0,base=0;
    for(let i=start;i<end;i++){
      const src=list[i],ind=src.index,sz=src.attributes.position.count;
      if(ind)for(let j=0;j<ind.count;j++)ix[n++]=ind.array[j]+base;
      else for(let j=0;j<sz;j++)ix[n++]=j+base;
      base+=sz;
    }
    out.setIndex(new T.BufferAttribute(ix,1));
    const m=new T.Mesh(out,mat);m.raycast=()=>{};group.add(m);
    yield;
  }
}

// A soft column with feathered edges and a vanishing upper end. No hard
// cylindrical cap across the city, and nothing to intercept a hex click.
export function skylight(color,x,y,z){
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{tint:{value:new T.Color(color)}},
    vertexShader:`varying vec3 norm,eye;varying float h;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);eye=-p.xyz;
      norm=normalMatrix*normal;h=uv.y;gl_Position=projectionMatrix*p;
    }`,
    fragmentShader:`varying vec3 norm,eye;varying float h;uniform vec3 tint;
    void main(){
      float f=max(0.,dot(normalize(eye),normalize(norm)));
      float fade=(1.-smoothstep(.06,1.,h))*smoothstep(.0,.035,h);
      float k=f*f;float edge=k*k;
      gl_FragColor=vec4(tint,fade*(.045*k+.097*edge+.076*edge*edge*edge)*smoothstep(28.,135.,length(eye)));
    }`
  });
  const m=new T.Mesh(new T.CylinderGeometry(33,14,195,24,1,true),mat);
  m.position.set(x,y+97.5,z);m.raycast=()=>{};m.name='Light from the surface';return m;
}

// Most of the small ossuary skulls are smaller than a few pixels. Keep the
// source sculpt close up, reuse one mesh per neighbourhood, and use the same
// ivory silhouette with its inset jaw for a distant wall instead of spheres.
let distantSkull;
export function skullCarvings(root,source){
  const batches=new Map(),o=new T.Object3D();
  function add(scale,mat,x,y,z,ry){
    const cx=Math.round(x/152)*152,cz=Math.round(z/152)*152;
    const key=[cx,cz,mat.id,scale>2].join('/');
    if(!batches.has(key))batches.set(key,{cx,cz,mat,scale,matrix:[]});
    const part=batches.get(key);
    o.position.set(x-cx,y,z-cz);o.rotation.set(0,ry,0);o.scale.setScalar(scale);o.updateMatrix();
    part.matrix.push(o.matrix.clone());
  }
  function finish(){
    if(!batches.size)return;
    if(!distantSkull){
      distantSkull=new T.IcosahedronGeometry(.56,0);
      const p=distantSkull.attributes.position;
      for(let j=0;j<p.count;j++){
        const f=p.getY(j)<-.13?.63:.9;
        p.setXYZ(j,p.getX(j)*.99,.51+p.getY(j),p.getZ(j)*f);
      }
      distantSkull.computeVertexNormals();
    }
    for(const part of batches.values()){
      const lod=new T.LOD();lod.name='Ossuary relief';lod.raycast=()=>{};
      lod.position.set(part.cx,20,part.cz);root.add(lod);
      function mesh(geo){
        const m=new T.InstancedMesh(geo,part.mat,part.matrix.length);
        part.matrix.forEach((matrix,i)=>m.setMatrixAt(i,matrix));
        m.position.y=-20;m.raycast=()=>{};m.computeBoundingSphere();return m;
      }
      lod.addLevel(mesh(source.geo),0);
      lod.addLevel(mesh(distantSkull),part.scale*88+77,.12);
    }
    batches.clear();
  }
  return {add,finish};
}

// The sky seen up the shaft, at the same hour as the campus above: blue at midday, rose and violet at morning and evening, stars and a moon at night, with clouds that drift.
// It is looked up by direction, so it stays far away however the shaft's mouth moves across it.
export function openSky(time){
  return new T.ShaderMaterial({side:T.DoubleSide,depthWrite:false,fog:false,uniforms:{uTime:time,uDark:night,uWarm:twilight},
    vertexShader:'varying vec3 vAt; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vAt=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader:`varying vec3 vAt; uniform float uTime,uDark,uWarm;
      float h(vec2 p){ vec3 q=fract(p.xyx*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.0-15.0)+10.0); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float puff(vec2 p){ float s=0.0,a=.5; for(int i=0;i<5;i++){ s+=a*n(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s; }
      void main(){
        vec3 d=normalize(vAt-cameraPosition); vec2 p=d.xz/max(d.y,.12)*1.7+vec2(uTime*.006,uTime*.0025);
        float cover=puff(p*1.35+puff(p*.8)*.7), cloud=smoothstep(.47,.74,cover), thick=smoothstep(.55,.95,cover);
        float low=max(uWarm,smoothstep(.2,.6,uDark)),dark=smoothstep(.62,1.0,uDark),up=smoothstep(.25,1.0,d.y);
        vec3 sun=normalize(mix(vec3(.34,.86,.38),vec3(.88,.30,.12),low*(1.0-dark))); float s=max(dot(d,sun),0.0);
        vec3 c=mix(mix(vec3(.66,.80,.95),vec3(.17,.39,.76),up),mix(vec3(1.0,.60,.42),vec3(.33,.27,.55),up),low);
        c=mix(c,mix(vec3(.050,.082,.170),vec3(.012,.022,.066),up),dark);
        vec3 shine=mix(mix(vec3(1.0,.86,.62),vec3(1.0,.52,.26),low),vec3(.30,.42,.72),dark);
        c+=shine*(pow(s,12.0)*mix(.34,.20,dark)+pow(s,220.0)*mix(1.3,.55,dark));
        vec2 cell=d.xz/max(d.y,.12)*34.0,spot=floor(cell); float pick=h(spot+3.7),near=length(fract(cell)-.5-.3*(vec2(h(spot+9.1),h(spot+17.3))-.5));
        c+=dark*step(.80,pick)*(1.0-smoothstep(.02,.05+.09*h(spot+5.3),near))*(.7+.3*sin(uTime*(.8+pick)+pick*90.0))*vec3(.86,.92,1.0);
        c=mix(c,vec3(.93,.96,1.0)*(.80+.20*n(d.xz*60.0)),dark*smoothstep(.9988,.9991,s));
        vec3 white=mix(vec3(1.04,1.02,.98),vec3(.62,.68,.78),thick*.75);
        white=mix(white,mix(vec3(1.05,.66,.50),vec3(.42,.32,.48),thick*.85),low);
        white=mix(white,mix(vec3(.105,.135,.220),vec3(.040,.054,.100),thick*.8),dark);
        white+=shine*pow(s,8.0)*(1.0-thick)*mix(.5,.62,dark);
        gl_FragColor=vec4(mix(c,white,cloud*mix(.93,.86,dark)),1.0);
      }`});
}

// What the sky sends down the shaft at this hour, against midday: warm and weaker at evening, faint and blue at night.
const shine=new T.Color(),noon=new T.Color(1,1,1),dusk=new T.Color(.80,.55,.56),moon=new T.Color(.10,.145,.27);
export function skyShine(){
  const step=(a,b,x)=>{x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x)};
  return shine.copy(noon).lerp(dusk,Math.max(twilight.value,step(.2,.6,night.value))).lerp(moon,step(.62,1,night.value));
}

// The dark that fills a pit until the place in it is ready. Once it is, the dark thins and is gone in a second or two, so a place that finishes
// while its pit is being looked at comes up out of the black instead of appearing. spots: [x, y, z, how wide]
export function hood(spots){
  const geo=new T.InstancedBufferGeometry(),flat=new T.PlaneGeometry(2,2);
  geo.index=flat.index;geo.setAttribute('position',flat.attributes.position);
  geo.setAttribute('aAt',new T.InstancedBufferAttribute(new Float32Array(spots.flat()),4));geo.instanceCount=spots.length;
  const k={value:1},m=new T.Mesh(geo,new T.ShaderMaterial({transparent:true,depthWrite:false,fog:false,uniforms:{k},
    vertexShader:'attribute vec4 aAt; varying vec2 vP; void main(){ vP=position.xy; vec4 mv=viewMatrix*vec4(aAt.xyz,1.0); mv.xy+=position.xy*aAt.w; gl_Position=projectionMatrix*mv; }',
    fragmentShader:'varying vec2 vP; uniform float k; void main(){ float d=length(vP); if(d>1.0)discard; gl_FragColor=vec4(.004,.003,.004,k*(1.0-smoothstep(.45,1.0,d))); }'}));
  m.name='Pit dark';m.frustumCulled=false;m.renderOrder=4;m.raycast=()=>{};m.layers.set(3);
  // off(dt): thins it; true when nothing is left
  m.userData.off=dt=>{k.value=Math.max(0,k.value-dt/1.6);if(k.value>0)return false;m.removeFromParent();geo.dispose();m.material.dispose();return true};
  return m;
}
