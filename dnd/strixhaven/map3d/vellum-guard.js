import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const smooth=T.MathUtils.smoothstep, tau=Math.PI*2;
const flightTime=39, watchTime=98;
const up=new T.Vector3(0,1,0);
const leapTime=.72;

// Offsets from the gate watchpost, in campus axes. The long arc passes outside
// the western wall, the ink quarter, the east towers, and the southern approach.
function guardRoute(heading){
  const forward=new T.Vector3(Math.sin(heading),0,Math.cos(heading));
  const keys=[
    [leapTime,0,0,0], [1.55,forward.x*268-5,201,forward.z*268-12],
    [2.7,-337,239,134], [4.05,-399,253,43], [6.15,-402,267,-222], [9.3,-246,283,-640],
    [12.3,-38,293,-916], [15.9,389,289,-960], [19.1,744,270,-766],
    [22.4,953,257,-426], [25.6,957,240,-57], [28.3,769,226,183],
    [30.9,490,213,275], [33,241,169,209], [34.65,84,117,99], [35.55,52,95,61],
    [36.55,40,74,21], [37.5,28,50,1], [38.2,15,29,-4], [flightTime,0,0,0]
  ].map(([time,x,y,z])=>({time,p:new T.Vector3(x,y,z),v:new T.Vector3()}));
  function leap(t,p,v){
    p.copy(forward).multiplyScalar(222*t-24*t*t);p.y=281*t-103*t*t;
    v.copy(forward).multiplyScalar(222-48*t);v.y=281-206*t;
  }
  leap(leapTime,keys[0].p,keys[0].v);
  for(let i=1;i<keys.length-1;i++){
    const a=keys[i-1],b=keys[i+1];
    keys[i].v.subVectors(b.p,a.p).divideScalar(b.time-a.time);
  }
  keys.at(-1).v.copy(forward).multiplyScalar(35);
  keys.at(-1).v.y=-32;
  // Use one continuous horizontal arc for the launch turn and another for
  // the landing flare. The intervening height keys only shape the climb.
  function fairTurn(first,last,startVelocity,endVelocity){
    const a=keys[first],b=keys[last],duration=b.time-a.time;
    for(const axis of ['x','z']){
      const p0=a.p[axis],p1=b.p[axis],v0=startVelocity[axis],v1=endVelocity[axis];
      for(let k=first;k<=last;k++){
        const key=keys[k],t=(key.time-a.time)/duration,t2=t*t,t3=t2*t;
        key.p[axis]=(2*t3-3*t2+1)*p0+(t3-2*t2+t)*duration*v0+(-2*t3+3*t2)*p1+(t3-t2)*duration*v1;
        key.v[axis]=(6*t2-6*t)*(p0-p1)/duration+(3*t2-4*t+1)*v0+(3*t2-2*t)*v1;
      }
    }
  }
  const departureEnd=keys.findIndex(k=>k.time===6.15);
  const approachStart=keys.findIndex(k=>k.time===33);
  fairTurn(0,departureEnd,keys[0].v,keys[departureEnd].v);
  fairTurn(approachStart,keys.length-1,new T.Vector3(-100,0,-55),keys.at(-1).v);
  // Time Hermite interpolation preserves the velocity at the handoff from
  // the ballistic leap to the first powered stroke.
  return (time,p,v)=>{
    if(time<=leapTime){leap(Math.max(time,0),p,v);return;}
    let i=1;while(i<keys.length-1&&keys[i].time<time)i++;
    const a=keys[i-1],b=keys[i],dt=b.time-a.time,t=Math.min(1,(time-a.time)/dt);
    const t2=t*t,t3=t2*t;
    p.copy(a.p).multiplyScalar(2*t3-3*t2+1).addScaledVector(a.v,dt*(t3-2*t2+t))
      .addScaledVector(b.p,-2*t3+3*t2).addScaledVector(b.v,dt*(t3-t2));
    v.copy(a.p).multiplyScalar((6*t2-6*t)/dt).addScaledVector(a.v,3*t2-4*t+1)
      .addScaledVector(b.p,(6*t-6*t2)/dt).addScaledVector(b.v,3*t2-2*t);
  };
}

// Solve contact in the stationary watchpost's frame. Once a paw leaves
// the stone, release from the LAST planted pose; never chase a point on
// the ground from the airborne skeleton. All poses can be sampled by time.
const mix=T.MathUtils.lerp;
const charge=.32;
function makeLeg(upper,bend,claw,digits,hind,side,anchor){
  const thigh= bend.position.clone(),shin=claw.position.clone();
  const a=thigh.length(),b=shin.length();
  const u0=thigh.clone().normalize(),l0=shin.clone().normalize();
  const axis=new T.Vector3(),knee=new T.Vector3(),pole=new T.Vector3(),ankle=new T.Vector3();
  const u=new T.Vector3(),l=new T.Vector3();
  const inv=new T.Quaternion(),wrist=new T.Quaternion(),level=new T.Quaternion(),carry=new T.Quaternion();
  const e=new T.Euler();
  return (s,stroke,lag,body,rest,levelToChest)=>{
    const t=s+side*(hind?.024:.039),launch=smooth(s,hind?0:-.21,hind?.34:.27);
    const approach=smooth(s,flightTime-1.9,flightTime);
    const release=launch*(1-approach);
    if(release<1){
      // The two link solve is only required during contact and release.
      if(s>0 && s<flightTime){
        const leaving=s<2;
        level.setFromAxisAngle(xAxis,leaving?.087:0);
        axis.copy(anchor).sub(rest);
        if(leaving){axis.y-=.086;axis.z-=.098}
      }else{
        level.copy(body.quaternion).invert();
        axis.copy(anchor).sub(body.position);
      }
      axis.applyQuaternion(level).sub(upper.position);
      // Ease out of the two-link singularity near full extension.
      const nearStraight=a+b-.068,excess=Math.max(0,axis.length()-nearStraight);
      const len=T.MathUtils.clamp(axis.length(),Math.abs(a-b)+.001,nearStraight)
        +.065*(1-Math.exp(-excess/.065));
      axis.normalize();
      pole.copy(thigh).addScaledVector(axis,-thigh.dot(axis)).normalize();
      const along=(a*a-b*b+len*len)/(2*len);
      knee.copy(axis).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
      ankle.copy(axis).multiplyScalar(len).sub(knee).normalize();
      knee.normalize();
    }
    if(release>0){
      const flare=smooth(s,35.95,38.34);
      const fold=smooth(t,.37,1.58);
      const gather=smooth(t,.45,1.69);
      let hip,hock,abduct,splay,rx,ry,rz;
      if(hind){
        // Extend first. Sweep the knee inward, fold the shin back and
        // turn the outward-facing hind digits into the slipstream.
        hip=mix(-.63,.19+.21*stroke,gather);
        hock=mix(-1.05,-1.42+.24*lag,gather);
        abduct=mix(.25,-.26+.055*lag,gather);
        splay=.04+.09*lag;
        rx=mix(.12,-.075+.17*lag,gather);
        ry=mix(.38,1.73+.095*stroke,smooth(t,.26,1.36));
        rz=mix(-.45,-.12+.18*lag,gather);
      }else{
        // Let the shoulders drive past the planted hands. Elbows sweep
        // behind the ribs first, then the wrists follow into the patrol pose.
        const sweep=smooth(t,-.12,.32);
        const follow=smooth(t,.04,.59);
        hip=mix(.08-.51*sweep,.16,fold)+.12*stroke;
        hock=mix(.47+.47*follow,1.86,fold)+.17*lag;
        abduct=mix(.65+.15*sweep,.70+.10*stroke,fold);
        splay=mix(.03,-.16,fold);
        rx=mix(.12-.31*follow,-.45,fold)+.10*lag;
        ry=mix(.19,.12,fold);rz=mix(-.10,-.19,fold);
      }
      hip=mix(hip,hind?.47:.54,flare);hock=mix(hock,hind?-.49:.49,flare);
      rx=mix(rx,-.04,flare);
      carry.identity().slerp(levelToChest,.15+.56*flare);
      u.set(side*abduct,-Math.cos(hip),Math.sin(hip)).normalize().applyQuaternion(carry);
      l.set(side*splay,-Math.cos(hock),Math.sin(hock)).normalize().applyQuaternion(carry);
      wrist.setFromEuler(e.set(rx,side*ry*(1-flare),side*rz*(1-flare),'YXZ')).premultiply(carry);
      if(release<1){
        u.lerp(knee,1-release).normalize();
        l.lerp(ankle,1-release).normalize();
        wrist.slerp(level,1-release);
      }
      const curl=(1-flare)*release;
      if(hind)digits.rotation.z=-side*curl*(.32+.23*lag);
      else digits.rotation.x=curl*(.33+.33*fold+.15*lag);
    }else{
      u.copy(knee);l.copy(ankle);wrist.copy(level);digits.quaternion.identity();
    }
    upper.quaternion.setFromUnitVectors(u0,u);
    inv.copy(upper.quaternion).invert();
    bend.quaternion.setFromUnitVectors(l0,l.applyQuaternion(inv));
    claw.quaternion.copy(upper.quaternion).multiply(bend.quaternion).invert().multiply(wrist);
  };
}
const xAxis=new T.Vector3(1,0,0);
function bindGuard(model,thing,ground,yaw,scale,restY){
  const bone=n=>model.getObjectByName(n),chest=bone('Chest'),head=bone('Head');
  const rest=chest.position.clone(),offset=new T.Vector3(),wings=[],legs=[];
  const levelToChest=new T.Quaternion(),heading=new T.Quaternion();
  for(const [side,sign] of [['L',-1],['R',1]]){
    wings.push({sign,upper:bone('Wing_'+side),fan:bone('WingFan_'+side),tip:bone('Quill_'+side)});
    for(const name of ['Arm','Haunch']){
      const hind=name==='Haunch',upper=bone(name+'_'+side),bend=bone(name+'Bend_'+side),claw=bone(name+'Claw_'+side);
      const anchor=rest.clone().add(upper.position).add(bend.position).add(claw.position);
      const toeX=sign*(hind?39:14),toeZ=hind?-29:37;
      const wx=thing.x+toeX*Math.cos(yaw)+toeZ*Math.sin(yaw),wz=thing.z-toeX*Math.sin(yaw)+toeZ*Math.cos(yaw);
      anchor.y+=(ground(wx,wz)-restY+(hind?-.67:.45))/scale;
      legs.push({hind,pose:makeLeg(upper,bend,claw,bone((hind?'Talon_':'Finger_')+side),hind,sign,anchor)});
    }
  }
  return (t,s,open,beat,tipBeat,bank,flap,drive,actorYaw)=>{
    const flying=smooth(s,.10,1.30)*(1-smooth(s,36.77,38.94));
    // The last quarter second accelerates through toe-off. Absorb the
    // landing in the knees before returning to the normal breathing cycle.
    const loading=smooth(s,-1.08,-charge)*(1-smooth(s,0,.31));
    const thrust=Math.pow(T.MathUtils.clamp(1+s/charge,0,1),2.65)*(1-smooth(s,0,.37));
    const settle=smooth(s,flightTime,flightTime+.29)*(1-smooth(s,flightTime+.29,flightTime+1.31));
    const idle=1-smooth(s,-1.22,-.38)*(1-smooth(s,39.03,40.31));
    const w=Math.sin(t*.65)+.32*Math.sin(t*1.14);
    const lift=-Math.cos(flap-.68)*drive*flying;
    offset.set(.011*w*idle,-.191*loading+.277*thrust-.172*settle+.007*Math.sin(t*1.64)*idle+.048*lift,
      -.036*loading+.134*thrust+.075*settle+.008*w*idle);
    chest.position.copy(rest).add(offset);
    chest.rotation.set(.113*loading-.20*thrust+.405*flying+.108*settle-.046*lift,.016*w*idle,.022*w*idle);
    head.rotation.set(-.13*loading-.29*flying+.031*lift-.08*settle,.106*Math.sin(t*.39)*idle,-.035*w*idle);
    chest.getWorldQuaternion(levelToChest).invert().multiply(heading.setFromAxisAngle(up,actorYaw));
    const shrug=smooth(Math.sin(t*.47),.73,1)*idle;
    for(const {sign,upper,fan,tip} of wings){
      const localShrug=shrug*(sign<0?.80:1), inside=-sign*bank;
      const shoulder=-.85+.53*beat-.12*inside,outer=.88+.56*tipBeat-.19*inside;
      const drag=.5*(beat-tipBeat);
      upper.rotation.set(-.077*open,sign*((.11+.28*drag)*open+.032*bank),sign*(shoulder*open-.095*localShrug),'YXZ');
      fan.rotation.set((.066-.31*drag)*open,sign*(-.19+.24*drag)*open,sign*((outer-shoulder)*open+.14*localShrug),'YXZ');
      tip.rotation.set(.09*drag*open,sign*.12*drag*open,sign*(-.40*drag-.07*tipBeat)*open,'YXZ');
    }
    const active=flying*(.32+.68*drive),legBeat=active*Math.sin(flap-.80),footBeat=active*Math.sin(flap-1.61);
    const hands=-active*Math.cos(flap-.46),fingers=-active*Math.cos(flap-1.05);
    for(const {hind,pose} of legs)pose(s,hind?legBeat:hands,hind?footBeat:fingers,chest,rest,levelToChest);
  };
}

// Folded vellum at the shoulder sockets. Both LODs use one small atlas,
// one draw for the two mantles, and the same bind-space decoration.
let heraldry;
function guardMantle(){
  if(heraldry)return heraldry;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
  const p=canvas.getContext('2d');
  let seed=713;function rand(){seed=seed*16807%2147483647;return seed/2147483647}
  const ink='#332423';
  p.fillStyle='#d2b98f';p.fillRect(0,0,512,512);
  for(let i=0;i<3;i++){
    const x=i*124;
    const fade=p.createLinearGradient(x,0,x+124,0);
    for(const [u,c] of [[0,'#473024'],[.06,'#a68860'],[.15,'#ebd9b1'],[.60,i===1?'#b49a74':'#d5bc95'],[.88,'#ceb48c'],[1,'#74583f']])fade.addColorStop(u,c);
    p.fillStyle=fade;p.fillRect(x,0,124,512);
    p.fillStyle=i===1?'#744433':ink;p.fillRect(x+13,0,2,512);p.fillRect(x+110,0,2,512);
    for(let y=22;y<494;y+=21){
      p.lineWidth=2.4;p.strokeStyle=rand()<.13?'#862d23':ink;p.beginPath();
      for(let k=20;k<102;k+=11){
        if(rand()<.12)continue;
        const a=x+k+rand()*2,b=y+rand()*2;
        p.moveTo(a+1,b-12);p.lineTo(a,b);p.lineTo(a+7,b-3);
        p.moveTo(a,b-6);p.lineTo(a+7,b-10);p.lineTo(a+4,b-12);
        if(rand()<.55){p.moveTo(a+7,b-11);p.lineTo(a+7,b+1)}
        if(rand()<.45){p.moveTo(a+1,b-4);p.lineTo(a+7,b-1)}
      }
      p.stroke();
    }
  }
  for(let i=0;i<12000;i++){p.fillStyle=rand()>.5?'#43271826':'#ffffed38';p.fillRect(rand()*372,rand()*512,rand()*2,rand()*4)}
  p.fillStyle='#591c21';p.fillRect(376,0,136,512);
  p.save();p.translate(444,76);
  p.fillStyle='#53171c';p.beginPath();p.arc(0,0,63,0,tau);p.fill();
  for(const [rad,c,w] of [[57,'#340f17',7],[51,'#b95442',6],[46,'#e1af64',2],[31,'#b96042',2]]){
    p.strokeStyle=c;p.lineWidth=w;p.beginPath();p.arc(0,0,rad,0,tau);p.stroke()
  }
  p.strokeStyle='#f5d79e';p.lineWidth=3;
  for(let i=0;i<4;i++){p.rotate(Math.PI/2);p.beginPath();p.moveTo(0,-38);p.lineTo(-7,-11);p.lineTo(0,0);p.lineTo(7,-11);p.closePath();p.stroke()}
  p.restore();
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
  const pos=[],uv=[],idx=[];
  for(const sign of [-1,1]){
    for(let row=0;row<2;row++)for(let i=-2;i<=2;i++){
      const start=pos.length/3,style=(i+row+5)%3;
      for(let j=0;j<=8;j++)for(let k=0;k<=4;k++){
        const u=k/4,t=j/8,f=u-.5;
        const edge=j===8?.082*(1-Math.abs(f)*1.7)+.022*rand():0;
        const x=.242+i*(.043+.024*t)+f*(.091-.021*t);
        const y=.189+.013*i-.012*i*i+.012*f*i-(.343-.115*row-.025*Math.abs(i))*t-edge;
        const z=.323-.59*Math.pow(x-.27,2)+.009*i+.017*row+.022*Math.cos(f*4)+.009*Math.sin(t*8+i)-Math.max(0,.08-y)*.57;
        pos.push(sign*x,y+.074,z+.103);
        uv.push((style*124+4+u*116)/512,1-(t*.78+row*.13));
        if(j&&k){const a=start+j*5+k;idx.push(a-6,a-5,a,a-6,a,a-1)}
      }
    }
    const n=36,center=pos.length/3;
    for(const [r,z] of [[0,.411],[.048,.412],[.055,.422],[.062,.408],[.064,.370]]){
      for(let i=0;i<n;i++){
        const a=i*tau/n,x=r*Math.cos(a),y=r*Math.sin(a);
        pos.push(sign*(.246+.83*x),.222+.83*y,.103+z-.024+.061*x-.21*y);
        uv.push((444+930*x)/512,1-(76-930*y)/512);
      }
    }
    for(let j=0;j<4;j++)for(let i=0;i<n;i++){
      const a=center+j*n+i,b=center+j*n+(i+1)%n;
      idx.push(a,a+n,b+n,a,b+n,b);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);geo.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({map:tex,side:T.DoubleSide,roughness:.81});
  return heraldry={geo,mat};
}
function finishVellum(model,mesh){
  const {geo,mat}=guardMantle();
  const tabs=new T.Mesh(geo,mat);tabs.name='Embossed manuscript mantles';tabs.raycast=()=>{};
  model.getObjectByName('Chest').add(tabs);
  const m=mesh.material;
  if(m.normalMap)m.normalScale.setScalar(1.24);
  // Ink follows the original parchment through skinning; the tiny script
  // breaks up blank replacement surfaces inside the elbow and hip cuts.
  m.customProgramCacheKey=()=> 'vellum-leaves-2';
  m.onBeforeCompile=program=>{
    program.uniforms.pages={value:mat.map};
    program.vertexShader='varying vec3 vBind;\n'+program.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vBind=position;');
    program.fragmentShader='uniform sampler2D pages; varying vec3 vBind;\n'+program.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec3 q=abs(vBind);
      vec2 paper=vec2(vBind.x*5.3+vBind.z*2.6,vBind.y*1.19+.17*vBind.z+.045*sin(vBind.x*17.));
      vec3 script=textureGrad(pages,vec2(.02+fract(paper.x)*.218,fract(paper.y)),dFdx(paper)*vec2(.218,1.),dFdy(paper)*vec2(.218,1.)).rgb;
      float msk=1.-smoothstep(.32,.55,vBind.y);
      vec3 c=diffuseColor.rgb;
      float lum=dot(c,vec3(.30,.57,.13));
      c=mix(c,vec3(lum),.36);
      c*=mix(vec3(.64,.56,.60),vec3(1.19,1.18,1.20),smoothstep(.04,.46,lum));
      c*=mix(.93,1.10,smoothstep(.2,.8,q.x));
      c*=mix(1.,clamp(.52+script.r*.88,.43,1.13),.62*msk+.15);
      diffuseColor.rgb=c;
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      // The inset eyes sit behind the brow. Limit the light to the sockets.
      vec3 lens=vec3(abs(vBind.x),vBind.y,vBind.z)-vec3(.066,.412,.548);
      lens.y-=lens.x*.42;
      lens.z+=lens.x*.64;
      float slit=length(lens/vec3(.019,.0075,.021));
      totalEmissiveRadiance+=vec3(1.98,2.15,2.39)*(1.-smoothstep(.4,1.15,slit));
      totalEmissiveRadiance+=diffuseColor.rgb*vec3(.079,.061,.039);
    `);
  };
}

export function installVellumGuard(thing,gate,ground,camera,renderer,anim,sun,requestShadow,swap={ready:()=>true}){
  const root=thing.group,home=root.position.clone(),yaw=Math.atan2(home.x-gate[0],home.z-gate[1]);
  const actor=new T.Group();actor.name='Vellum guard patrol';root.add(actor);thing.focusObject=actor;
  const route=guardRoute(yaw);
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const tiers={},pending=new Set(),retry={},world=new T.Vector3();
  const before=new T.Vector3(),after=new T.Vector3(),scratch=new T.Vector3(),velocity=new T.Vector3();
  const view=new T.Frustum(),viewMatrix=new T.Matrix4(),shadowRegion=new T.Sphere();
  const lightDirection=new T.Vector3();
  let initialOffset=32,active=null,start=null,trackingShadow=false;

  // Include the ground down-sun of the flyer: its silhouette can still be
  // visible after its wings have passed out of the camera frame.
  function shadowInView(){
    if(!sun.castShadow || !renderer.shadowMap.enabled || !camera.layers.test(actor.layers))return false;
    lightDirection.subVectors(sun.position,sun.target.position).normalize();
    shadowRegion.center.copy(world);shadowRegion.center.y+=55;
    const drop=Math.max(0,shadowRegion.center.y-ground(world.x,world.z));
    const rayLength=drop/Math.max(.1,lightDirection.y);
    shadowRegion.center.addScaledVector(lightDirection,-.5*rayLength);
    shadowRegion.radius=200+.5*rayLength;
    view.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    return view.intersectsSphere(shadowRegion);
  }
  async function modelFor(tier) {
    if(tier==='far')return loader.loadAsync('models/halls/vellum-patrol-lo.glb?patrol=4');
    const base=tiers.far?.mesh.material.map;
    if(base)try{
      // The detailed model's normals and albedo have the same UV transform.
      // Its low-detail sibling has the identical albedo pixels, with a
      // different quantized UV range. Share only the decoded image source.
      const gltf=await loader.loadAsync('models/halls/vellum-patrol-detail.glb?patrol=5');
      const material=gltf.scene.getObjectByName('Vellum').material,uv=material.normalMap;
      const color=base.clone();
      color.offset.copy(uv.offset);color.repeat.copy(uv.repeat);
      color.rotation=uv.rotation;color.center.copy(uv.center);
      color.channel=uv.channel;color.updateMatrix();material.map=color;
      return gltf;
    }catch(error){console.warn('Using the self-contained Vellum model',error);}
    return loader.loadAsync('models/halls/vellum-patrol.glb?patrol=4');
  }
  function load(tier){
    if(tiers[tier]||pending.has(tier)||performance.now()<(retry[tier]||0))return;
    pending.add(tier);
    modelFor(tier).then(({scene:model})=>{
      const mesh=model.getObjectByName('Vellum');
      finishVellum(model,mesh);
      mesh.geometry.computeBoundingBox();const b=mesh.geometry.boundingBox,sz=b.getSize(new T.Vector3());
      const center=b.getCenter(new T.Vector3()),scale=130/Math.max(sz.x,sz.z);
      model.scale.setScalar(scale);model.position.set(-center.x*scale,-b.min.y*scale,-center.z*scale);
      mesh.castShadow=mesh.receiveShadow=true;mesh.material.metalness=0;mesh.material.envMapIntensity=.8;
      for(const tex of [mesh.material.map,mesh.material.normalMap]){
        if(tex){tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());tex.needsUpdate=true;}
      }
      mesh.material.userData.e0=mesh.material.emissive.clone();thing.mats.push(mesh.material);
      // Include unfolded wing tips in culling and picking at both LODs.
      mesh.boundingSphere=new T.Sphere(new T.Vector3(0,.24,0),2.5);
      mesh.boundingBox=new T.Box3(new T.Vector3(-2.5,-1.2,-1.6),new T.Vector3(2.5,2.2,1.6));
      tiers[tier]={model,mesh,pose:bindGuard(model,thing,ground,yaw,scale,home.y)};
      model.visible=false;actor.add(model);
    }).catch(e=>{retry[tier]=performance.now()+10000;console.warn('Vellum guard '+tier,e);}).finally(()=>pending.delete(tier));
  }
  load('far');
  anim.push(t=>{
    if(!tiers.far)load('far');
    if(!tiers.far&&!tiers.close){if(!pending.has('far'))load('close');return;}
    if(start===null){start=t;initialOffset=watchTime-(['#vellum-gargoyle','#silverquill-patrol'].includes(location.hash)?7:29);}
    const phase=(t-start+initialOffset)%(watchTime+flightTime);
    // Continue the landing pose across the clock wrap before returning to idle.
    const s=phase<2?flightTime+phase:phase-watchTime;
    const air=s>0&&s<flightTime;
    const open=smooth(s,-.82,-.016)*(1-smooth(s,flightTime-.05,flightTime+1.24));
    const cruise=smooth(s,1.6,3.8)*(1-smooth(s,flightTime-4,flightTime-2));
    const drive=1-.87*cruise*smooth(Math.sin(s*.72-.7),-.48,.71);
    // The legs supply the impulse; the wings catch it on the next downstroke.
    const flap=tau*(.80*s+.16*(1-Math.exp(-2*Math.max(0,s)))+.052*Math.sin(1.24*s));
    const stroking=smooth(s,.008,.23)*(1-smooth(s,flightTime-1.4,flightTime-.45));
    const beat=T.MathUtils.lerp(1,Math.cos(flap)*drive,stroking);
    const tipBeat=T.MathUtils.lerp(1,Math.cos(flap-.77)*drive,stroking);
    let bank=0;actor.position.set(0,0,0);actor.rotation.set(0,yaw,0,'YXZ');
    if(air){
      route(s,actor.position,velocity);
      route(s-.78,scratch,before);route(s+.78,scratch,after);
      const speed=Math.hypot(velocity.x,velocity.z),heading=Math.atan2(velocity.x,velocity.z);
      const yawRate=Math.atan2(before.z*after.x-before.x*after.z,before.x*after.x+before.z*after.z)/1.56;
      const inFlight=smooth(s,.24,1.04)*(1-smooth(s,flightTime-1.20,flightTime));
      // +Z is the nose. Positive yaw turns right, so the right wing goes down
      // (negative local Z roll). Lift consequently points into the turn.
      bank=-T.MathUtils.clamp(Math.atan2(speed*yawRate,235),-.60,.60)*inFlight;
      const approach=smooth(s,flightTime-1.14,flightTime);
      actor.rotation.y=heading;
      actor.rotation.z=bank;
      const climb=Math.atan2(before.y+after.y,Math.hypot(before.x+after.x,before.z+after.z));
      actor.rotation.x=-T.MathUtils.clamp(climb,-.29,.50)*smooth(s,0,.54)*(1-approach)
        -.24*smooth(s,flightTime-2.0,flightTime-.76)*(1-approach);
    }
    const d=camera.position.distanceTo(world.copy(home).add(actor.position));
    if(d<2450&&!tiers.close)load('close');
    const choice=tiers.close&&(!tiers.far||d<(active===tiers.close?2300:1960))&&swap.ready(tiers.close.model,tiers.far?.model)?tiers.close:tiers.far;
    if(choice!==active){
      if(active)active.model.visible=false;
      active=choice;active.model.visible=true;renderer.shadowMap.needsUpdate=true;
    }
    active.pose(t,s,open,beat,tipBeat,bank,flap,drive,actor.rotation.y);
    if(!sun)return;
    const visible=shadowInView();
    const moving=(s>=-1.12 && s<=flightTime+1.4) || Math.sin(t*.47)>.73;
    const track=visible && moving;
    // The campus caches its sunlight depth map. Recast the current skinned
    // pose before this frame is drawn, including one last refresh on exit.
    if(active.mesh.castShadow!==visible)renderer.shadowMap.needsUpdate=true;
    else if(track || trackingShadow)requestShadow(active.mesh);
    active.mesh.castShadow=visible;
    trackingShadow=track;
  });
}
