import * as T from 'three';
import {Carving,group,lamps,halos,seed,pi,TAU,sin,cos} from './deep-relief.js';

const S=6.36, shift=new T.Vector3(-24*S,-5.36*S,-71*S);
const night=0x28304c,honey=0xffbe72,frost=0x7fc9ff;
const sites={
  estate: {name:'Estate',aim:[28,6.6,29],range:84,bearing:.32,elevation:.66,level:2},
  hall: {name:'Great Hall',aim:[24,5.1,13.2],range:18.6,bearing:.15,elevation:.33,level:1},
  dance: {name:'Ballroom',aim:[41.55,3.46,17.5],range:8.14,bearing:-.43,elevation:.216,level:1},
  chapel: {name:'Root Chapel',aim:[24,1.52,17.46],range:11.55,bearing:.035,elevation:.56,level:0}
};

// Bake transforms only for repeated meshes within one floor, leaving the
// three cutaways independent. Normals and UVs come from the board miniature.
function batch(level){
  level.updateWorldMatrix(true,true);
  const inv=new T.Matrix4().copy(level.matrixWorld).invert(),groups=new Map(),tmp=new T.Matrix4();
  level.traverse(o=>{
    if(!o.isMesh||o.isInstancedMesh||o.material?.transparent||Array.isArray(o.material))return;
    const key=o.geometry.uuid+'-'+o.material.uuid;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(o);
  });
  for(const list of groups.values()){
    if(list.length<2)continue;
    const ref=list[0],mesh=new T.InstancedMesh(ref.geometry,ref.material,list.length);
    mesh.name=ref.material.name;
    list.forEach((o,i)=>{mesh.setMatrixAt(i,tmp.multiplyMatrices(inv,o.matrixWorld));o.removeFromParent()});
    mesh.computeBoundingSphere();level.add(mesh);
  }
}

// A sky at the end of the portal matters even when looking straight ahead.
// All distances below are local to this scene, well inside the shaft far plane.
function dusk(root){
  const sky=new T.Mesh(new T.SphereGeometry(3030,44,23),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 dir;void main(){
      dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,fragmentShader:`varying vec3 dir;
      float h(vec2 p){
        vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1077,.0973));
        p3+=dot(p3,p3.yzx+33.33);
        return fract((p3.x+p3.y)*p3.z);
      }
      float noise(vec2 p){
        vec2 a=floor(p),u=fract(p);u=u*u*(3.-2.*u);
        return mix(mix(h(a),h(a+vec2(1.,0.)),u.x),mix(h(a+vec2(0.,1.)),h(a+1.),u.x),u.y);
      }
      void main(){
        vec3 d=normalize(dir),sun=normalize(vec3(.65,.164,-.97));
        float halo=clamp(dot(sun,d),0.,1.);
        float horizon=smoothstep(-.02,.48,d.y);
        vec3 c=mix(vec3(.45,.214,.108),vec3(.047,.038,.094),horizon);
        vec2 p=d.xz*5./max(.22,d.y+.28);
        float cl=.59*noise(p)+.24*noise(p*2.2)+.17*noise(p*4.);
        c=mix(c,c*vec3(.41,.43,.69),smoothstep(.21,.78,cl));
        c+=vec3(1.,.49,.14)*(.51*pow(halo,8.)+.9*pow(halo,49.)+.8*pow(halo,316.));
        c+=vec3(1.,.9,.56)*smoothstep(.99953,.99965,halo);
        c=mix(vec3(.097,.065,.058),c,smoothstep(-.18,.04,d.y));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  sky.name='Autumn dusk';sky.renderOrder=-10;root.add(sky);
  const hemi=new T.HemisphereLight(0xffecd7,0x6d5043,1.95);root.add(hemi);
  const sun=new T.DirectionalLight(0xffd68f,3.27);
  const target=group(root,'Sunset axis',0,0,-275);
  sun.target=target;sun.position.set(432,516,-786);root.add(sun);
  sun.castShadow=true;
  sun.shadow.mapSize.set(1536,1536);sun.shadow.bias=-.00019;sun.shadow.normalBias=.22;
  Object.assign(sun.shadow.camera,{left:-307,right:307,top:298,bottom:-298,near:170,far:1400});
  sun.shadow.camera.layers.set(4);sun.shadow.camera.updateProjectionMatrix();
  const moon=new T.DirectionalLight(0xabbcf9,.68);moon.target=target;moon.position.set(-288,314,319);
  root.add(moon);
}


function lampsOfTheHouse(parent,scale){
  const flame=lamps(parent,'Candle glass',2.45),haloes=[],sources=[];
  // Positions follow the organ, gallery posts, ballroom pit and the old gate.
  for(const [x,y,z,power,colour] of [[24,6.22,10,1.12,0xffaa52],[42,5.01,18,.86,honey],
      [24.4,5.64,27,.67,0xffb44f],[24,5.68,44,1.2,0xff8f39]]){
    const l=new T.PointLight(colour,power*280,55,1.55);l.position.set(x,y,z);parent.add(l);
    sources.push([l,l.intensity]);
  }
  for(const [x,y,z] of [[21.52,5.8,45.97],[26.47,5.8,45.97],[20.06,6,26.12],[27.92,6,26.12],
      [20.11,5.41,9.31],[27.91,5.41,9.31],[36.42,5.32,8.53],[47.54,5.32,8.53],
      [36.42,5.59,23.61],[47.55,5.64,23.61]]){
    flame.gem(honey,x,y,z,.095,.23,.095);haloes.push([x,y,z,4.57*S,honey,.86]);
  }
  flame.mount();halos(parent,'Lanterns at dusk',haloes,scale);
  return t=>sources.forEach(([l,q],j)=>l.intensity=q*(1+.069*sin(3.3*t+4*j)*cos(7.3*t+j)));
}

function embers(parent,scale,time){
  const dust=new T.BufferGeometry(),rng=seed(147),points=[],tone=[];
  for(let i=0;i<600;i++){
    const gold=i%3===0;
    points.push(2+rng()*56,1.9+12*rng(),3+rng()*52);
    tone.push(...(gold?[1,.61,.18]:[.62,.78,1]));
  }
  dust.setAttribute('position',new T.Float32BufferAttribute(points,3));
  dust.setAttribute('color',new T.Float32BufferAttribute(tone,3));
  const mat=new T.ShaderMaterial({vertexColors:true,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{clock:time,unit:scale},vertexShader:`varying vec4 glow;uniform float clock,unit;
    void main(){
      vec3 p=position;
      float a=p.x*4.2+p.z*2.1;
      p.x+=sin(clock*.27+a)*.51;p.z+=sin(clock*.48-a)*.32;
      float u=fract((p.y-.3)/12.+.032*clock*(.78+.18*sin(a)));
      p.y=1.84+12.*u;
      vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
      float size=unit*.63/max(-mv.z,1.);
      gl_PointSize=clamp(size,.4,5.);
      glow=vec4(color,(.35+.27*cos(a+clock*1.83))*sin(u*3.14)*min(size,1.));
    }`,fragmentShader:`varying vec4 glow;void main(){
      gl_FragColor=vec4(glow.rgb,glow.a*(1.-smoothstep(.01,.5,length(gl_PointCoord-.5))));
    }`});
  const m=new T.Points(dust,mat);m.raycast=()=>{};parent.add(m);
}

// Low-poly translucent figures with a moving hem, shaped shoulders and a
// directional profile. Two poses, neither needs a skeleton or a sprite sheet.
function spirit(parent,ctx,role,x,y,z,colour,phase){
  const lady=role==='waltz',lord=role==='watch',height=lord?1.27:lady?1.12:.96;
  const drift=group(parent,'House Sakalas',x,y,z),figure=group(drift,'Apparition');
  figure.scale.setScalar(height);
  const velour=new T.ShaderMaterial({
    uniforms:{t:ctx.time,ink:{value:new T.Color(colour)},phase:{value:phase}},
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    vertexShader:`uniform float t,phase;
    varying vec3 n,eye,local;varying float h;
    void main(){
      vec3 p=position;h=p.y;local=p;
      float w=(1.-smoothstep(.12,1.24,h));
      p.z+=w*(.18+.13*sin(6.*p.x+t*2.1+phase));p.x+=w*.12*sin(p.y*5.+t*1.6+phase);
      vec4 view=modelViewMatrix*vec4(p,1.);eye=-view.xyz;
      n=normalMatrix*normal;
      gl_Position=projectionMatrix*view;
    }`,
    fragmentShader:`uniform float t,phase;uniform vec3 ink;
      varying vec3 n,eye,local;varying float h;
      void main(){
        float rim=pow(1.-abs(dot(normalize(n),normalize(eye))),1.6);
        float strand=.5+.5*sin(39.*local.x+18.*local.z+sin(h*8.+t*1.44)*2.+phase);
        float fade=smoothstep(-.12,.56,h);
        float lit=.124+.39*rim+.074*strand;
        gl_FragColor=vec4(mix(ink,vec3(1.,.96,.85),rim*.36),lit*fade*(.83+.15*sin(t*1.63+phase)));
      }`
  });
  velour.forceSinglePass=true;
  function shape(geo,parent=figure,mat=velour){
    const m=new T.Mesh(geo,mat);m.raycast=()=>{};parent.add(m);return m;
  }
  const pts=(lady?[[.06,-.04],[.69,.05],[.84,.21],[.62,.38],[.45,.61],[.25,.91],
    [.135,1.22],[.207,1.42],[.23,1.55],[.12,1.61],[.074,1.66]]:
    [[.04,0],[.36,.12],[.45,.37],[.34,.94],[.209,1.23],[.31,1.5],[.355,1.57],[.245,1.67],[.102,1.7]])
    .map(v=>new T.Vector2(...v));
  const cloth=new T.LatheGeometry(pts,24),pos=cloth.attributes.position;
  for(let k=0;k<pos.count;k++){
    const h=pos.getY(k),u=pos.getX(k),v=pos.getZ(k),theta=Math.atan2(v,u);
    const swell=1+(.086+.063*cos(5*h))*cos(9*theta+h*3+phase);
    pos.setXYZ(k,u*swell,h+.07*(1-Math.min(1,h))*sin(theta*3),v*.74*swell-.106*(1-h/1.63));
  }
  cloth.computeVertexNormals();shape(cloth);
  const headY=lady?1.805:1.886;
  const face=new T.SphereGeometry(.153,16,12).scale(.88,1.28,1.01);
  const fp=face.attributes.position;
  for(let j=0;j<fp.count;j++){
    const u=fp.getX(j),v=fp.getY(j);
    if(v<-.02)fp.setX(j,u*(1+1.48*v));
    if(fp.getZ(j)>.02){
      const nose=.038*Math.exp(-u*u*1860-(v+.017)**2*440);
      const brow=.025*Math.exp(-((Math.abs(u)-.063)**2)*772-(v-.022)**2*1086);
      fp.setZ(j,fp.getZ(j)+nose-brow);
    }
  }
  face.computeVertexNormals();shape(face.translate(0,headY,.062));
  shape(new T.SphereGeometry(.153,14,10).scale(1.055,1.13,.91).translate(0,headY+.054,-.007));
  const detail=lamps(figure,'Embroidered light');
  detail.material.transparent=true;detail.material.opacity=.57;detail.material.depthWrite=false;
  detail.material.blending=T.AdditiveBlending;
  const warm=lady?0xffcb77:0x8ed5ff;
  for(const side of [-1,1]){
    detail.gem(0xfff6da,side*.063,headY+.014,.18,.023,.011,.012);
    detail.rod(warm,[side*.13,headY+.05,-.052],[side*.18,1.595,-.071],.041);
    detail.rod(warm,[side*.18,1.595,-.071],[side*.125,1.43,-.12],.031);
    detail.beam(warm,[side*.21,1.56,.083],[0,1.37,.2],.021);
    detail.gem(warm,side*.135,headY-.06,.034,.018,.054,.018);
    if(!lady){
      detail.gem(warm,side*.23,1.605,.108,.079,.077,.043);
      detail.beam(warm,[side*.23,1.605,.108],[side*.094,1.71,.095],.036);
      detail.gem(warm,side*.36,1.565,.025,.132,.052,.161);
    }
  }
  detail.gem(0xfff5de,0,1.37,.201,.038,.081,.029);
  if(lady){
    for(let i=0;i<17;i++){
      const t=i*TAU/17;
      for(let j=0;j<6;j++){
        const p=v=>{
          const r=.25+.49*(1-v)**.72;
          return [r*sin(t+.45*v),.16+.73*v+.046*cos(t*4),.72*r*cos(t+.45*v)-.15];
        };
        detail.rod(warm,p(j/6),p((j+1)/6),.009,4);
      }
    }
    detail.hoop(warm,0,headY+.115,.028,.147,.018,0,pi/2,24);
  }else{
    for(let i=0;i<10;i++)detail.gem(warm,.137*sin(i*TAU/10),headY+.13,.13*cos(i*TAU/10)+.028,.026,.045,.026);
    detail.hoop(warm,0,headY+.103,.028,.151,.017,0,pi/2,16);
    const robe=new T.PlaneGeometry(1,1,10,14),pts=robe.attributes.position;
    for(let i=0;i<pts.count;i++){
      const u=pts.getX(i),t=pts.getY(i)+.5;
      pts.setXYZ(i,u*(.57+.43*(1-t)),.13+1.42*t+.04*sin(12*u),
        -.13-.37*(1-t)+.058*cos(u*32)-.06*sin(4.*t));
    }
    robe.computeVertexNormals();shape(robe);
  }
  detail.mount();
  if(lady){
    shape(new T.SphereGeometry(.107,9,6).translate(0,headY+.105,-.159));
    shape(new T.TorusGeometry(.191,.014,4,20).rotateX(pi/2).translate(0,1.18,0));
  } else {
    for(const side of [-1,1])shape(new T.SphereGeometry(.143,10,7).scale(1.14,.64,1.24).translate(side*.276,1.556,.01));
  }
  const parts=[];
  for(const side of [-1,1]){
    const pivot=new T.Vector3(side*(lady?.178:.294),1.51,0);
    const elbow=new T.Vector3(side*(lady?.49:.43),lady?(side>0?1.57:1.46):1.28,.078);
    const hand=new T.Vector3(side*(lady?.704:.245),lady?(side>0?1.86:1.32):1.12,lady?.29:.28);
    const arm=group(figure,'Sleeve',...pivot.toArray());
    function limb(a,b,r){
      const d=new T.Vector3().subVectors(b,a),c=a.clone().lerp(b,.5);
      const geo=new T.CylinderGeometry(r*.71,r,d.length()+.053,8).applyQuaternion(
        new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize())).translate(c.x,c.y,c.z);
      const m=shape(geo,arm);m.position.copy(pivot).negate();
    }
    limb(pivot,elbow,lady?.087:.118);limb(elbow,hand,lady?.054:.076);
    const palm=shape(new T.SphereGeometry(.057,7,5).scale(.74,1.33,.76).translate(hand.x,hand.y,hand.z),arm);
    palm.position.copy(pivot).negate();parts.push(arm);
  }
  const wisps=Array.from({length:36},(_,i)=>{
    const t=i*2.4;
    return [sin(t)*(.15+.68*cos(i)),.1+(i*.331)%1.86,cos(t)*.58,(.34+sin(t)*.18)*S,colour,.63];
  });
  halos(figure,'Shimmer',[[0,1.06,0,3.45*S,colour,.41],[0,1.77,0,1.98*S,colour,.23],...wisps],ctx.scale);
  const light=new T.PointLight(colour,lady?106:95,28,1.45);light.position.y=1.25;drift.add(light);
  return t=>{
    const k=phase+t*(lady?.766:.41);
    figure.position.y=.13+.104*sin(t*1.62+phase);
    figure.rotation.z=(lady?.074:.029)*sin(2*k);
    if(lady){
      drift.position.x=x+1.49*sin(k);drift.position.z=z+1.27*cos(k);
      figure.rotation.y=k+1.99*sin(k*.67)+.74;figure.rotation.x=.096*cos(2*k);
    }else{
      drift.position.x=x+.43*sin(k);drift.position.z=z+.39*cos(k);
      figure.rotation.y=phase+.41*sin(.7*k);
    }
    parts[0].rotation.z=.13*sin(k*1.55);parts[1].rotation.z=-.18*cos(k*2.1);
    light.intensity=81+16*sin(3*k);
  };
}

function wings(w,ctx,levels,updates){
  const {camera,controls,travel,canvas,keys}=ctx;
  let hud,current='estate',orbit=false,oldButtons;
  const dir=new T.Vector3(),up=new T.Vector3(0,1,0),move=new T.Vector3();
  const reset=()=>{orbit=false;hud?.querySelector('[data-action="orbit"]').setAttribute('aria-pressed','false')};
  function select(key,immediate=false){
    if(!sites[key]||!hud)return;
    reset();current=key;
    const st=sites[key];w.floor(st.level);
    const at=w.toLocal(...st.aim).add(w.grp.position);
    const d=st.range*S*Math.max(1,1.32/camera.aspect),a=st.bearing,e=st.elevation;
    const eye=at.clone().addScaledVector(new T.Vector3(sin(a)*cos(e),sin(e),cos(a)*cos(e)),d);
    travel(eye,at,immediate?0:1.54);
    hud.querySelectorAll('[data-room]').forEach(o=>o.setAttribute('aria-pressed',String(o.dataset.room===key)));
  }
  w.enter=()=>{
    if(hud)return;
    const element=document.createElement('nav');element.id='estate-flight';element.setAttribute('aria-label','Explore Medpilis');
    element.innerHTML=`<style>
      #estate-flight {position:fixed;z-index:15;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);width:max-content;max-width:calc(100vw - 20px);
        color:#f1e1bd;font:14px Georgia,serif;background:linear-gradient(125deg,#1d1d21f5,#171418f7);border:1px solid #91744f;border-radius:8px;
        box-shadow:0 5px 24px #0008;padding:8px 10px;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:3px}
      #estate-flight strong {font:small-caps 17px Georgia,serif;letter-spacing:1px;color:#e8bf7e;padding:0 9px 0 6px;white-space:nowrap}
      #estate-flight button {cursor:pointer;color:inherit;font:inherit;background:transparent;padding:7px 10px;border:1px solid transparent;border-radius:4px}
      #estate-flight button[aria-pressed=true] {background:#483829;border-color:#886942;color:#ffdf9a}
      #estate-flight button:is(:hover,:focus-visible){background:#394343;color:#fff5d7;border-color:#c3a979}
      #estate-flight button[data-action="back"] {color:#cab9a1;padding-left:13px;border-left-color:#63503f;border-radius:0}
      #estate-flight small {width:100%;margin:2px 0;text-align:center;color:#c0b5a9;font:11px system-ui,sans-serif}
      @media (max-width:730px){#estate-flight {font-size:12px;padding:5px 6px;gap:1px}#estate-flight button{padding:6px}#estate-flight small{display:none}#estate-flight strong{font-size:13px}}
    </style><strong>214 &nbsp;·&nbsp; Medpilis</strong>`+
      Object.entries(sites).map(([key,s])=>'<button type="button" data-room="'+key+'" aria-pressed="'+(key==='estate')+'">'+s.name+'</button>').join('')+
      `<button type="button" data-action="orbit" aria-pressed="false">Circle</button>
      <button type="button" data-action="back">↩ Pillardrop</button>
      <small>Drag to orbit &nbsp; · &nbsp; Wheel to zoom &nbsp; · &nbsp; W A S D to fly &nbsp; · &nbsp; R / F to rise or descend &nbsp; · &nbsp; Esc to return</small>`;
    element.addEventListener('click',e=>{
      const btn=e.target.closest('button');
      if(!btn||!ctx.inside())return;
      btn.blur();
      if(btn.dataset.room)select(btn.dataset.room);
      else if(btn.dataset.action==='orbit'){
        orbit=!orbit;btn.setAttribute('aria-pressed',String(orbit));
      }else {reset();ctx.back()}
    });
    hud=element;document.body.appendChild(element);
    oldButtons=controls.mouseButtons;controls.mouseButtons={LEFT:T.MOUSE.ROTATE,MIDDLE:T.MOUSE.ROTATE,RIGHT:T.MOUSE.PAN};
    canvas.addEventListener('pointerdown',reset);canvas.addEventListener('wheel',reset);
  };
  w.leave=()=>{
    if(!hud)return;
    reset();hud.remove();hud=null;current='estate';
    w.floor(2);controls.mouseButtons=oldButtons;
    canvas.removeEventListener('pointerdown',reset);canvas.removeEventListener('wheel',reset);
  };
  w.tick=(t,dt)=>{
    for(const update of updates)update(t);
    if(!hud||!ctx.inside()||ctx.flying())return;
    const f=Number(keys.has('w')||keys.has('arrowup'))-Number(keys.has('s')||keys.has('arrowdown'));
    const h=Number(keys.has('r'))-Number(keys.has('f'));
    const s=Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft'));
    if(f||s||h||keys.has('q')||keys.has('e'))reset();
    if(orbit){
      dir.subVectors(camera.position,controls.target).applyAxisAngle(up,Math.min(.1,dt)*.145);
      camera.position.copy(controls.target).add(dir);camera.lookAt(controls.target);
    }
    if(f||s||h){
      camera.getWorldDirection(dir);
      dir.y=0;dir.normalize();
      move.set(f*dir.x-s*dir.z,h,f*dir.z+s*dir.x).normalize();
      move.multiplyScalar(Math.min(.085,dt)*Math.max(13,Math.min(105,camera.position.distanceTo(controls.target)*.43)));
      const home=w.grp.position;
      const pad=(now,axis,a,b)=>Math.max(a-now,Math.min(b-now,axis));
      move.x=pad(controls.target.x-home.x,move.x,-262,301);
      move.y=pad(controls.target.y-home.y,move.y,-62,327);
      move.z=pad(controls.target.z-home.z,move.z,-567,-35);
      camera.position.add(move);controls.target.add(move);
    }
  };
  w.goto=select;
}

export function install(w,asset,ctx){
  const root=w.grp;
  dusk(root);root.add(asset);
  w.toLocal=(x,y,z)=>new T.Vector3(x,y,z).multiplyScalar(S).add(shift);
  const levels=['level-0','level-3','level-6','scenery'].map(n=>asset.getObjectByName(n));
  if(!levels.every(Boolean))throw Error('Missing Medpilis floor');
  asset.updateMatrixWorld(true);levels.forEach(batch);
  for(const [i,level] of levels.entries())level.traverse(m=>{
    if(!m.isMesh)return;
    m.castShadow=i!==3&&!m.material.transparent;
    m.receiveShadow=i!==3;
  });
  asset.position.copy(shift);asset.scale.setScalar(S);
  const [crypt,ground,upper,land]=levels;
  let source;
  for(const node of ground.children)if(node.material?.name==='castle'&&node.material.map){source=node;break;}
  for(const o of land.children)if(o.material?.name==='rock')o.visible=false;
  gatehouse(upper,source,ctx.scale);
  landscape(land);verge(asset,ground,land,levels[0]);
  const above=group(asset,'At the surface'),below=group(asset,'Roots of the house');
  interiors(below,above,ctx.scale,source);
  const updates=[
    lampsOfTheHouse(above,ctx.scale),
    spirit(above,ctx,'waltz',41.49,2.08,17.38,honey,.82),
    spirit(above,ctx,'echo',23.86,3.06,15.8,0xa8cfff,2.74),
    spirit(above,ctx,'echo',12.8,3,14.25,0x9cbdf9,.21),
    spirit(below,ctx,'watch',23.82,.052,18.06,frost,.39)
  ];
  const bronze=new T.PointLight(0xff9a48,242,55,1.46);
  bronze.position.set(25.4,3.46,13.34);below.add(bronze);
  embers(above,ctx.scale,ctx.time);
  w.floor=level=>{
    if(w.level!==level)ctx.repaint();
    w.level=level;
    crypt.visible=true;ground.visible=level>=1;levels[2].visible=level===2;
    below.visible=level===0;above.visible=level!==0;
  };
  w.floor(2);w.board=asset;
  w.fog.near=445;w.fog.far=1365;
  wings(w,ctx,levels,updates);
  root.traverse(o=>{if(o.isMesh||o.isPoints)o.raycast=()=>{}});
  w.tick(0,0);
}


const old=0x978370,limestone=0xc0ac92,damp=0x695e55,dark=0x32282b,oak=0x583125,
    brass=0xb88445,gilt=0xe2b966,burgundy=0x75272e,bronze=0x835334,blackiron=0x29242a;
const sides=[-1,1];
function stonework(parent,name,source){
  const part=new Carving(parent,name);
  const mat=source?.material,tex=mat?.map;
  if(tex){
    part.material.map=tex;
    part.material.onBeforeCompile=s=>{
      s.vertexShader='varying vec3 localStone;\n'+s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nlocalStone=position;');
      s.fragmentShader='varying vec3 localStone;\n'+s.fragmentShader.replace('#include <map_fragment>',`
        vec3 a=abs(normalize(cross(dFdx(localStone),dFdy(localStone))));
        vec2 flatStone=a.y>.7?localStone.xz:vec2(a.x>.7?localStone.z:localStone.x,-localStone.y);
        vec3 grain=texture2D(map,flatStone*vec2(.51,.46)).rgb;
        diffuseColor.rgb*=.31+grain*1.54;
      `);
    };
  }
  return part;
}

function gatehouse(parent,source,scale){
  const tower=stonework(parent,'Keep of House Sakalas',source),gold=new Carving(parent,'Stone tracery and old gilding'),
      light=lamps(parent,'The last hearths',1.95),lights=[],roll=seed(92);
  function lancet(b,m,l,x,y,z,w,h,lit){
    const r=w*.5;
    b.block(dark,x,y+h*.47,z,w,h*.94,.093);
    for(const e of sides){
      b.block(limestone,x+e*(r+.05),y+h*.48,z+.023,.153,h*.99,.205);
      b.beam(old,[x+e*(r+.06),y+h*.93,z+.06],[x,y+h+r*.89,z+.06],.17,.216);
      m.beam(dark,[x+e*r*.5,y+h*.84,z],[x,y+h+r*.57,z],r,.089);
      if(lit)l.block(honey,x+e*r*.43,y+h*.49,z+.053,r*.39,h*.85,.027);
    }
    m.block(bronze,x,y+h*.45,z+.092,.061,h*.97,.08);
    b.block(limestone,x,y,z+.06,w+.32,.17,.25);
    m.block(brass,x,y+h*.67,z+.096,w,.068,.079);
  }
  function towerAt(x,z,floor,r,h,broken=false){
    const cap=floor+h;
    tower.block(old,x,floor+h*.5,z,r*2,h,r*2);
    for(const u of [0,.26,.76,1]){
      const y=floor+u*h;
      tower.block(u===1?limestone:damp,x,y,z,2*r+.38,.36,2*r+.38);
      tower.block(old,x,y+.21,z,2*r+.57,.18,2*r+.57);
      if(u===.76||u===1)gold.block(brass,x,y+.37,z,2*r+.36,.115,2*r+.36);
    }
    for(let j=0;j<4;j++){
      const a=pi*.5*j,s=tower.at(x,floor,z,a),m=gold.at(x,floor,z,a),l=light.at(x,floor,z,a);
      const row=r>2.5?[-1.34,0,1.34]:[-.64,.64];
      for(const u of row)lancet(s,m,l,u,h*.34,r+.048,r>2.5?.69:.46,h*.292,roll()>.48);
      for(let i=-2;i<=2;i++){
        const pad=broken&&((i+3*j)%3===0);
        s.block(limestone,i*.37*r,h*.925,r+.08,.42,.66,.36);
        s.block(damp,i*.37*r,h*.882,r+.01,.3,.41,.32);
        if(!pad)s.block(old,i*.37*r,h+.63,r-.02,r*.255,.85,.48);
      }
      s.block(damp,r-.09,h*.49,r-.1,.7,h*1.09,.71);
      s.block(limestone,r-.09,h*.51,r+.24,.27,h*.95,.18);
      for(const y of [.32,h*.28,h*.785,h+.7])s.block(limestone,r-.1,y,r-.1,.83,.27,.84);
      s.cap(damp,r-.1,h+1.51,r-.1,.53,1.3,4,.22);
      m.cap(brass,r-.1,h+2.21,r-.1,.18,.52,5);
    }
    tower.block(dark,x,cap+.28,z,2*r-.31,.16,2*r-.31);
    const banner=gold.at(x,cap,z);
    banner.post(blackiron,0,1.1,0,.053,2.62,6);
    banner.gem(gilt,0,2.5,0,.14,.25,.14);
    for(let i=0;i<6;i++){
      const t=i/6,H=1.07-.32*t;
      banner.block(burgundy,.17+t*2.22,1.74+.18*sin(5*t),.14*sin(4*t),.39,H,.07);
      banner.block(brass,.17+t*2.22,2.2+.1*sin(5*t),.14*sin(4*t),.41,.051,.087);
    }
  }
  // New masonry is attached to the existing gate towers and the rear keep,
  // leaving both ends of the broken wall-walk and pit crossing intact.
  towerAt(19,43.41,7.41,1.91,5.19,true);
  towerAt(29,43.41,7.41,1.91,5.98);
  towerAt(24,5.83,7.09,3.62,14.28,true);
  const q=tower.at(24,3,46.18),m=gold.at(24,3,46.18),l=light.at(24,3,46.18);
  for(const e of sides){
    q.block(damp,e*2.72,2.67,0,.78,5.7,.97);
    q.block(limestone,e*2.72,2.67,.49,.49,5.41,.26);
    for(const y of [.28,1.21,4.63,5.86])q.block(old,e*2.72,y,0,1.17,.39,1.42);
    q.cap(damp,e*2.72,6.83,0,.73,1.74,4);
    m.beam(brass,[e*2.46,4.6,.18],[0,6.3,.18],.17,.24);
    m.beam(damp,[e*2.57,4.86,0],[0,6.61,0],.42);
    m.post(blackiron,e*2.56,2.19,.68,.105,.91);
    m.cap(brass,e*2.56,2.68,.72,.33,-.43,6,.46);
    l.gem(honey,e*2.56,3.15,.72,.176,.438,.176);
    lights.push([24+e*2.56,6.18,47.06,4.54*S,honey,1]);
    for(let i=0;i<8;i++){
      const px=e*(.148+.226*i),top=3.51-i*.128;
      m.block(i%2?0x452520:0x542d20,px,top*.5,-.094,.219,top,.1);
    }
    for(const y of [.6,2.22]){
      m.block(blackiron,e*.97,y,.054,1.78,.159,.13);
      for(let i=0;i<5;i++)m.gem(brass,e*(.29+.331*i),y,.146,.051,.051,.047);
    }
    m.wheel(brass,e*.326,1.45,.129,.151,.042,12);
  }
  q.block(damp,0,5.28,-.05,3.28,1.33,.42);
  m.block(oak,0,5.53,.2,1.51,1.51,.18,pi/4);
  m.wheel(gilt,0,5.54,.36,.66,.062,24);
  m.wheel(gilt,-.11,5.53,.36,.39,.093,18,1.44*pi);
  const mass=tower.mount();mass.castShadow=mass.receiveShadow=true;
  const raised=gold.mount();raised.castShadow=raised.receiveShadow=true;
  light.mount();halos(parent,'Beacon lamps',lights,scale);
}


// Low hills beyond the cutaway. Borrow the same palette as the sunset so the
// edge of the scenery blends into the haze viewed from the door.
function landscape(land){
  const d=new Carving(land,'Distant pines'),rng=seed(82671),seg=144;
  for(let j=0;j<4;j++){
    const pos=[],col=[],index=[],r=83+j*26;
    const base=new T.Color([0x403533,0x49353b,0x564245,0x655047][j]);
    for(let i=0;i<=seg;i++){
      const t=TAU*i/seg,rx=r+3*sin(14*t+j)+4*sin(5*t+j);
      const y=4.3+j*4.3+7*cos(4*t+j)+7*sin(7*t+3*j)+4.5*cos(12*t+j)+rng()*2;
      for(let k=0;k<3;k++){
        const radius=rx-11*k;
        pos.push(29+sin(t)*radius,y-k*(k===2?26:10),27+cos(t)*radius);
        const c=base.clone().multiplyScalar(1.12-.34*k);col.push(c.r,c.g,c.b);
        if(i>0&&k>0){
          const n=3*i+k;index.push(n-4,n-3,n,n,n-1,n-4);
        }
      }
      if(j<2&&i%3){
        const x=29+sin(t)*(rx-.5),z=27+cos(t)*(rx-.5),ht=rng()*5+2;
        d.cone(0x352e2b,x,y+ht*.28,z,ht*.25,ht*1.35,6);
        d.cone(0x384135,x,y+ht*.68,z,ht*.169,ht*.83,6);
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(col,3));
    geo.setIndex(index);
    land.add(new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})));
  }
  d.mount();
}

// The house stands on a square of ground and the hills begin a step beyond it. This strip closes that step: it leaves
// the square at its own height and colour and runs out over the first of the hills, taking on theirs.
function verge(asset,ground,land,crypt){
  const inv=asset.matrixWorld.clone().invert(),W=63,D=60,v=new T.Vector3(),m=new T.Matrix4();
  const spots=(from,names,want)=>{const out=[];from.traverse(o=>{
    if(!o.isMesh||!names.includes(o.material.name))return;
    m.multiplyMatrices(inv,o.matrixWorld);const a=o.geometry.attributes.position;
    for(let i=0;i<a.count;i++){v.fromBufferAttribute(a,i).applyMatrix4(m);if(want(v.x,v.y,v.z))out.push([v.x,v.y,v.z])}
  });return out};
  const out=(x,z)=>Math.hypot(Math.max(-x,x-W,0),Math.max(-z,z-D,0));
  const rim=(x,y,z)=>y>-2&&out(x,z)<.3&&Math.min(x,W-x,z,D-z)<1.6;
  const near=[...spots(crypt,['ground','grass'],rim),...spots(ground,['slabs','dirt'],rim)],
        hills=spots(land,['land'],(x,y,z)=>out(x,z)<24&&y>-3.4-out(x,z)*.36);
  let soil,earth;
  land.traverse(o=>{if(o.isMesh&&o.material.name==='land')earth=o});
  crypt.traverse(o=>{if(o.isMesh&&o.material.name==='ground')soil=o});
  if(!near.length||!hills.length||!earth||!soil)return;
  const level=(list,x,z,n)=>{const best=[];
    for(const p of list){const d=(p[0]-x)**2+(p[2]-z)**2;
      if(best.length<n||d<best[best.length-1][0]){best.push([d,p[1]]);best.sort((a,b)=>a[0]-b[0]);if(best.length>n)best.pop()}}
    let s=0,w=0;for(const [d,y] of best){const k=1/(d+.15);s+=y*k;w+=k}return s/w};
  const roll=seed(5519),pos=[],col=[],uv=[],index=[],rows=[-.7,.4,3,6.5,11,16],
        inner=soil.material.color,outer=earth.material.color;
  const path=[];const go=(x0,z0,x1,z1,a0,a1,n)=>{for(let i=0;i<n;i++){const t=i/n;path.push([x0+(x1-x0)*t,z0+(z1-z0)*t,a0+(a1-a0)*t])}};
  go(0,0,W,0,-Math.PI/2,-Math.PI/2,42);go(W,0,W,0,-Math.PI/2,0,7);go(W,0,W,D,0,0,40);go(W,D,W,D,0,Math.PI/2,7);
  go(W,D,0,D,Math.PI/2,Math.PI/2,42);go(0,D,0,D,Math.PI/2,Math.PI,7);go(0,D,0,0,Math.PI,Math.PI,40);go(0,0,0,0,Math.PI,Math.PI*1.5,7);
  const R=rows.length,n=path.length;
  path.forEach(([x,z,a],i)=>{const wob=roll(),wob2=roll(),h0=level(near,x,z,3);
    rows.forEach((r,k)=>{const reach=k<2?r:r+(k-1)*(wob-.5)*1.3,px=x+cos(a)*reach,pz=z+sin(a)*reach,
        h1=level(hills,px,pz,3),t=k<2?0:Math.min(1,(k-1)/2);
      pos.push(px,(h0*(1-t)+h1*t)+(k===0?-.12:k===R-1?-.05:.16),pz);
      const s=k<2?1:Math.max(0,1-(k-1+(wob2-.5)*.9)/(R-2));
      col.push(s,s,s);uv.push(px/2.9,pz/2.9);
      if(k){const p=i*R+k,q=((i+1)%n)*R+k;index.push(p-1,q-1,p,p,q-1,q)}});
  });
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('color',new T.Float32BufferAttribute(col,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(index);geo.computeVertexNormals();
  const mat=earth.material.clone();mat.name='verge';mat.vertexColors=true;mat.side=T.DoubleSide;
  if(mat.map){mat.map=mat.map.clone();mat.map.repeat.set(1,1);mat.map.offset.set(0,0);mat.map.wrapS=mat.map.wrapT=T.RepeatWrapping}
  // s in the vertices says how much of the house's own soil is left; it goes in patches, the lighter grains first
  const home={value:soil.material.map||mat.map};
  mat.onBeforeCompile=sh=>{
    sh.uniforms.uSoil=home;sh.uniforms.uSoilTint={value:new T.Vector3(inner.r/outer.r,inner.g/outer.g,inner.b/outer.b)};
    sh.fragmentShader='uniform sampler2D uSoil;uniform vec3 uSoilTint;\n'+sh.fragmentShader.replace('#include <map_fragment>',`
      vec4 far=texture2D(map,vMapUv);vec3 near=texture2D(uSoil,vMapUv).rgb*uSoilTint;
      float grain=(far.r+far.g+far.b)*.9-.45,left_=smoothstep(.22,.78,vColor.r+(vColor.r*(1.-vColor.r))*grain*2.2);
      diffuseColor.rgb*=mix(far.rgb,near,left_);`).replace('#include <color_fragment>','');
  };
  mat.customProgramCacheKey=()=>'verge';
  for(const k of ['normalMap','roughnessMap','aoMap','metalnessMap'])mat[k]=null;
  const strip=new T.Mesh(geo,mat);strip.name='Verge';
  // the soil lay in a shadow of its own from edge to edge, which the hills (they take none) did not share
  soil.receiveShadow=false;
  // drawn in the measure of the house itself, so it is hung from the asset and not from the hills
  asset.add(strip);
}

// Ribs from the actual column positions carry the four candle rings. The
// cutaway remains open to a bird's-eye view from the south side of the bier.
function interiors(below,above,scale,source){
  const a=stonework(below,'Chapel vault',source),
        m=new Carving(below,'Sanctuary fittings'),f=lamps(below,'Chapel candles',2.3),spots=[];
  const base=24.5;
  for(const z of [13.5,16,18.5,21]){
    for(const s of sides){
      const x=base+s*4;
      a.drum(damp,x,3.12,z,.31,1.18,8);
      m.drum(brass,x,3.53,z,.4,.177,8);
      a.at(base,0,z).beam(old,[s*4,3.34,0],[s*2.6,4.85,0],.27);
      a.at(base,0,z).beam(old,[s*2.6,4.85,0],[0,5.67,0],.28);
      m.beam(brass,[x,3.42,z+.12],[base+s*2.6,4.87,z+.12],.079);
      m.beam(brass,[base+s*2.6,4.87,z+.12],[base,5.68,z+.12],.079);
    }
    m.gem(brass,base,5.59,z,.28,.24,.27);
  }
  for(const x of [22.9,26.1]){
    m.beam(dark,[x,5.19,13.47],[x,5.19,21.04],.116);
    for(const z of [15,19.9]){
      m.rod(bronze,[x,5.19,z],[x,3.14,z],.032,5);
      m.drum(brass,x,3.24,z,.13,.14,6);
      for(let j=0;j<8;j++){
        const t=j*TAU/8,x1=x+.525*cos(t),z1=z+.525*sin(t);
        if(!(j%2))m.rod(blackiron,[x1,2.18,z1],[x,3.16,z],.024,5);
        f.gem(honey,x1,2.48,z1,.034,.092,.042);
      }
      spots.push([x,2.51,z,3.03*S,honey,.83]);
    }
  }
  for(const [x,z] of [[22.2,14.2],[22.72,14.32],[23.24,14.2],[24.28,14.2],[24.8,14.32],
      [25.32,14.2],[26.36,14.2],[26.88,14.32],[22.3,15.5],[22.3,17.5],[26.7,17.5],
      [19.4,12.9],[19.4,20.6],[29.6,14],[29.6,16.4],[21.6,11.5]]){
    f.gem(honey,x,.51,z,.05,.15,.05);
    spots.push([x,.53,z,1.94*S,honey,.76]);
  }
  const v=a.at(base,0,11.48),t=m.at(base,0,11.48);
  v.block(damp,0,2.37,0,5.18,4.96,.31);
  v.arch(old,0,2.28,.154,1.82,.32,.32,13,limestone);
  t.wheel(brass,0,2.28,.32,1.61,.093,24);
  t.wheel(gilt,0,2.49,.32,1.08,.082,24);
  t.wheel(brass,0,2.48,.32,.81,.078,17,1.44*pi);
  for(let j=0;j<16;j++){
    const p=j*TAU/16;t.block(brass,1.39*cos(p),2.28+1.39*sin(p),.39,.22,.065,.054,p);
  }
  for(const e of sides){
    v.post(old,e*1.81,1.21,.16,.19,2.42,8);
    v.cap(damp,e*2.28,3.61,.12,.32,.98,6);
  }
  a.mount().receiveShadow=true;m.mount();f.mount();halos(below,'Vigil',spots,scale);

  const n=stonework(above,'Gallery vaults',source),rail=new Carving(above,'Screens and ribs'),
        glaze=lamps(above,'Ballroom gold',1.53),lit=[];
  // Surviving bays on the east wall let the sunset into the dance pit.
  for(let j=0;j<5;j++){
    const z=10.6+j*3.14,w=n.at(47.66,3,z,-pi*.5),u=rail.at(47.66,3,z,-pi*.5),b=glaze.at(47.66,3,z,-pi*.5);
    const ht=j===3?3.6:4.29;
    for(const side of sides){
      w.post(old,1.47*side,ht*.5,0,.176,ht,6);
      w.post(limestone,1.47*side,ht,0,.215,.27,6);
      u.beam(brass,[1.34*side,2,.1],[1.34*side,ht,.1],.082);
    }
    w.arch(limestone,0,ht,0,1.39,.22,.3,11,old);
    u.wheel(bronze,0,ht,.091,1.21,.058,21,pi);
    u.wheel(brass,0,ht-.11,.125,.59,.055,18);
    for(let k=-2;k<=2;k++){
      const h=ht-.31+Math.sqrt(1.2**2-(k*.451)**2);
      b.block(k%2===0?0xc58443:0x9b4935,k*.46,(2.72+h)/2,0,.442,h-2.72,.079);
      u.block(bronze,k*.46,(2.72+h)/2,.114,.059,h-2.72,.11);
    }
    w.block(old,0,2.72,0,2.96,.22,.47);
    lit.push([...w.p(0,ht,.41),4.33*S,honey,.46]);
  }
  // Brass galleries and carved crest on the face of the board's existing organ.
  for(const e of sides){
    const x=24+2.21*e;
    rail.block(oak,x,6.28,8.27,.43,5.28,.79);
    for(const h of [4.12,5.37,8.68])rail.block(brass,x,h,8.27,.55,.167,.97);
    rail.cone(bronze,x,9.46,8.27,.47,1.54,5);
    rail.beam(brass,[x,8.71,8.61],[24,9.77,8.61],.15);
    for(let k=0;k<3;k++)rail.drum(brass,24+e*(2.42+k*.17),5.68,8.32,.081,3-k*.37,6);
    for(const z of [9.4,13.47,17.46,21.42]){
      const x=24+e*5.89;
      n.drum(old,x,5,z,.39,4,8);n.drum(limestone,x,7,z,.53,.34,8);
      rail.drum(brass,x,4.17,z,.48,.187,8);rail.drum(brass,x,6.48,z,.49,.15,8);
      rail.beam(bronze,[x,6.33,z],[x-e*.91,6.33,z],.11);
      glaze.gem(honey,x-e*.91,6.58,z,.101,.276,.102);
      lit.push([x-e*.91,6.63,z,2.71*S,honey,.72]);
    }
    for(let i=0;i<3;i++)n.at(24+e*5.9,3,11.43+i*4,pi*.5).arch(old,0,4.1,0,1.98,.27,.39,13,brass);
  }
  rail.hoop(gilt,24,9.03,8.62,.54,.059,0,0,24);
  for(let j=0;j<18;j++)rail.block(0xe4d6b4,22.9+.123*j,4.97,8.92,.095,.084,.39);
  n.mount().receiveShadow=true;rail.mount();glaze.mount();halos(above,'Aisle lights',lit,scale);
}
