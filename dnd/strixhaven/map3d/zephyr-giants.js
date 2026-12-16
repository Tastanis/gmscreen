import * as T from 'three';
import { Relief } from './relief.js';

const pi=Math.PI,tau=pi*2,sin=Math.sin,cos=Math.cos,clamp=T.MathUtils.clamp;
const signs=[-1,1],skin=0x90b2c2,hair=0xece9d8,blue=0xbad1de,ink=0x1b1c2a;
const gold=0xe0ad4e,bronze=0xa26b34,leather=0x522e23,sole=0x2f2222,sand=0xb79d72;
const round=new T.SphereGeometry(1,9,7),soft=new T.IcosahedronGeometry(1,1);
const boot=new T.CylinderGeometry(.89,1,1,10),trunk=new T.CylinderGeometry(1,.78,1,14);
const wrap=new T.CylinderGeometry(.78,1,1,16);
const angle=(a,b)=>Math.acos(clamp(a/b,-1,1));

// One bound draw per giant. Each limb has a distinct pivot. The gait uses
// the actual path length, so slower giants take longer to complete a step.
export function cloudGiant(group,route,height,variant,offset,anim) {
  const root=new T.Group();root.name='Zephyr • '+(variant?'wine':'turquoise')+' mantle';
  const coat=variant?0x7e2a38:0x233552, shawl=variant?0xba6c39:0x19898b;
  const trim=variant?0x371d39:0x103142;
  const m=new Relief(root,'Silver-haired island giant','',{roughness:.72,emissive:0x374054,emissiveIntensity:.12},false);
  const bones=[],skinIds=[],weights=[];
  function joint(parent,name,x,y,z){
    const b=new T.Bone();b.name=name;b.position.set(x,y,z);
    if(parent)parent.add(b);bones.push(b);return b;
  }
  function bind(b){
    const idx=bones.indexOf(b);
    for(let j=skinIds.length/4;j<m.positions.length/3;j++){
      skinIds.push(idx,0,0,0);
      weights.push(1,0,0,0);
    }
  }
  function ball(c,x,y,z,w,h=w,d=w,rx=0,ry=0,rz=0){
    m.put(round,c,x,y,z,w,h,d,rx,ry,rz);
  }
  const hips=joint(null,'hips',0,5,0),back=joint(hips,'chest',0,.73,0),neck=joint(back,'neck',0,2.81,.02);
  const legs=[],arms=[];
  const strap=(c,a,b,w,d)=>{
    const dir=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]),len=dir.length();
    const quat=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize());
    m.block(c,(a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5,w,len+.058,d,quat);
  };
  const braid=(a,b,c,thickness,color)=>{
    const arc=new T.QuadraticBezierCurve3(new T.Vector3(...a),new T.Vector3(...b),new T.Vector3(...c));
    const path=new T.TubeGeometry(arc,5,thickness,5);
    const position=path.attributes.position,pt=new T.Vector3();
    for(let j=1;j<=5;j++){
      const axis=arc.getPointAt(j/5);
      for(let i=0;i<=5;i++) {
        const ix=j*6+i;
        pt.fromBufferAttribute(position,ix).lerp(axis,(j/5)**1.8);
        position.setXYZ(ix,pt.x,pt.y,pt.z);
      }
    }
    m.put(path,color,0,0,0);
  };
  // A short belted tunic, brass buckle and trim, over loose trousers.
  m.put(wrap,coat,0,5.02,0,1.44,1.4,1.16);
  m.put(wrap,gold,0,4.38,0,1.463,.087,1.179);
  m.put(wrap,trim,0,4.51,0,1.437,.104,1.157);
  for(let j=-4;j<=4;j++){
    const a=j*.31;
    m.gem(gold,sin(a)*1.426,4.59,cos(a)*1.15,.058,.107,.069);
  }
  const skirtEnd=m.positions.length/3;
  m.put(wrap,leather,0,5.63,0,1.292,.424,.979);
  m.block(gold,0,5.665,.98,.68,.442,.144);
  m.block(sole,0,5.665,1.067,.46,.234,.081);
  for(const d of signs) {
    m.block(variant?0x81472c:0x794528,d*.79,5.32,.67,.47,.63,.46,0,d*.32,.12*d);
    m.gem(gold,d*.82,5.38,.911,.091,.103,.072);
  }
  bind(hips);
  m.put(trunk,coat,0,6.87,0,1.411,2.32,.906);
  ball(coat,0,7.77,0,1.56,.61,.963);
  for(let i=0;i<2;i++){
    const d=i?1:-1;
    const shade=i&&variant?0x8e542c:bronze;
    const curve=(v,depth)=>
      [d*(.93-v*2.069),5.76+2.23*v,depth*(.695+.327*sin(pi*v)+.064*v+.089*i)];
    for(const side of signs)for(let j=0;j<6;j++){
      const a=curve(j/6,side),b=curve((j+1)/6,side);
      strap(shade,a,b,.25,.122);
      if(side>0&&j%3===1)m.gem(gold,a[0],a[1],a[2]+.096,.073,.066,.06);
    }
  }
  m.block(gold,-.17,6.91,1.175,.48,.457,.106,0,0,.737);
  m.block(leather,-.17,6.91,1.241,.32,.31,.091,0,0,.737);
  m.drum(variant?trim:shawl,0,8.329,0,.824,.324,13);
  m.drum(gold,0,8.464,0,.837,.088,13);
  ball(shawl,-.58,8.04,.18,1.45,.49,1.03,0,0,-.22);
  for(let i=0;i<4;i++){
    braid([-1.44,8.33-i*.12,.364],[ -1.83,8.02-i*.21,.65],[-.59,7.91-i*.07,1.17],.137,i===3?gold:shawl);
  }
  ball(shawl,-.91,7.79,-.37,1.1,.795,.953,.18,0,.44);
  ball(shawl,-1.05,7.32,-.79,.71,1.24,.41,.29,0,-.36);
  for(let i=0;i<6;i++){
    const t=i/5;
    braid([-.96+t*.841,7.88,-.796],[-.86+t,6.8,-1.62],[-.29+t*.69,5.31+t*.46,-1.47],.178,i===0||i===5?gold:shawl);
  }
  ball(shawl,-.73,6.63,-.95,.68,1.04,.39,.21,0,-.38);
  ball(gold,-.64,7.91,1.14,.322,.32,.119);
  ball(0x227475,-.64,7.94,1.245,.187,.187,.065);
  m.drum(skin,0,8.51,0,.53,.73,9);
  bind(back);
  // Broad cheekbones, brows and a swept mane visible in silhouette.
  ball(skin,0,9.255,.105,.858,1.013,.806);
  ball(skin,0,8.953,.48,.668,.633,.514);
  ball(skin,0,9.137,.932,.182,.221,.206);
  for(const d of signs){
    ball(skin,d*.799,9.12,.07,.192,.306,.211);
    ball(gold,d*.844,8.876,.118,.112,.154,.105);
    ball(ink,d*.337,9.324,.862,.127,.055,.075);
    ball(0xffdb7f,d*.328,9.335,.923,.041,.042,.024);
    ball(hair,d*.339,9.423,.868,.276,.071,.096,0,d*.27,.142*d);
    ball(hair,d*.241,8.901,.965,.344,.135,.133,.272,.22*d,-.352*d);
  }
  ball(blue,0,9.476,-.43,1.021,1.067,.824);
  ball(hair,0,9.929,-.07,.908,.559,.831);
  // Individual silver locks sweep back in the wind. A shorter beard and
  // longer hair distinguish the giant on the temple terrace.
  for(let i=-4;i<=4;i++){
    const f=i/4,d=Math.abs(f);
    const color=i%3===0?0xfdf4df:i%2?hair:blue;
    braid([f*.733,9.78-.223*d,.532],[f*.94-.32,10.882-.58*d,.677],
      [f*.89-.63,10.348-.69*d,-1.84],.235,color);
    braid([f*.932,9.97-.411*d,.044],[f*1.27+.23,10.343-.95*d,-1.515],
      [f*1.34+.62,9.48-.42*d+.31*sin(i),-2.52+.31*cos(i)],.239,color);
    braid([f*.572,8.83,.958-.18*d],[f*.713,8.34,.989-.24*d],
      [f*.574,variant?8.023+d*.55:7.696+d*.52,1.08-d*.36],.156,color);
  }
  for(let i=-4;i<=4;i++){
    const f=i*.25,spread=Math.abs(f);
    m.put(soft,i%3?hair:blue,f*.578,8.6+.147*spread,.738-.316*spread,
        .282,(variant?.51:.763)-.19*spread,.367,.19,f*.17,f*.31);
    m.put(soft,i%2?hair:blue,.813*f,9.99-.77*spread,-.71+.29*spread,.371,.4,1.143-spread*.2,
        .06-.36*spread,-.24*f,.078*f);
    m.put(soft,i%2?blue:hair,.909*f,9.39-.71*spread,-1.05+.24*spread,.338,.432,1.138-spread*.31,
        -.267,-.38*f,.23*f);
  }
  bind(neck);
  for(const d of signs){
    const hip=joint(hips,'thigh'+d,d*.601,0,0);
    const knee=joint(hip,'knee'+d,0,-2.29,0),ankle=joint(knee,'ankle'+d,0,-2.17,0);
    const x=d*.601;
    ball(variant?0x623f35:sand,x,3.62,0,.514,1.19,.527);
    ball(variant?0x6b4537:0xc8ac7e,x,3.08,0,.511,.632,.535);
    bind(hip);
    ball(leather,x,2.692,0,.497,.507,.515);
    m.put(trunk,leather,x,1.65,0,.529,2.18,.554);
    m.drum(sole,x,2.467,0,.551,.315,10);
    for(const y of [.71,1.954,2.43])m.drum(y===1.954?0x996546:bronze,x,y,0,.487+y*.039,.113,10);
    m.block(gold,x,2.116,.519,.302,.261,.087);
    bind(knee);
    ball(leather,x,.438,.28,.496,.428,.856);
    ball(sole,x,.161,.28,.51,.154,.934);
    bind(ankle);legs.push({hip,knee,ankle});
    const upper=joint(back,'upperArm'+d,1.452*d,2.04,0);
    const lower=joint(upper,'forearm'+d,.078*d,-1.53,.07);
    const shoulder=d*1.452,elbow=d*1.53;
    ball(coat,shoulder,7.582,.01,.606,.69,.652);
    ball(coat,elbow,6.966,.018,.552,.927,.572);
    m.put(boot,coat,elbow,6.573,.046,.56,.795,.603);
    m.drum(gold,elbow,6.31,.058,.582,.143,10);
    m.drum(0xecdab3,elbow,6.148,.066,.537,.264,10);
    bind(upper);
    ball(skin,elbow,5.55,.077,.396,.945,.413);
    m.drum(0x543324,elbow,5.097,.096,.419,.599,10);
    for(const y of [4.84,5.347])m.drum(gold,elbow,y,.095,.436,.12,10);
    ball(skin,elbow,4.549,.112,.329,.567,.395);
    ball(skin,elbow-d*.262,4.535,.316,.166,.316,.168,.11);
    for(let i=0;i<3;i++)ball(skin,elbow+.044*d,4.23,.29-.184*i,.201,.253,.123);
    m.gem(gold,elbow+.416*d,5.068,.124,.085,.17,.163);
    bind(lower);arms.push({upper,lower});
  }
  // Blend the lower edge toward the adjacent thigh. The belt stays with the
  // pelvis, while the front of the tunic lifts during a forward step.
  for(let i=0;i<skirtEnd;i++){
    const x=m.positions[i*3],y=m.positions[i*3+1];
    const w=clamp((5.63-y)/1.22,0,1)*.84;
    const side=clamp(.5+x*1.6,0,1);
    skinIds[i*4+1]=bones.indexOf(legs[0].hip);skinIds[i*4+2]=bones.indexOf(legs[1].hip);
    weights[i*4]=1-w;weights[i*4+1]=w*(1-side);weights[i*4+2]=w*side;
  }
  const base=m.mount(),geo=base.geometry;
  geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(skinIds,4));
  geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
  root.remove(base);
  const giant=new T.SkinnedMesh(geo,base.material);
  giant.name='Zephyr • walking cloud giant';
  giant.userData.noShadow=true;giant.add(hips);giant.updateMatrixWorld(true);
  giant.bind(new T.Skeleton(bones));
  giant.boundingSphere=new T.Sphere(new T.Vector3(0,5.16,0),7.72);
  root.add(giant);
  const ground=new T.Mesh(new T.CircleGeometry(1,17),new T.MeshBasicMaterial({
    color:0x341d1a,transparent:true,opacity:.32,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
  }));
  ground.userData.noShadow=true;ground.rotation.x=-Math.PI/2;
  ground.scale.set(1.61,1.18,1);ground.position.set(.13,.023,-.07);
  ground.raycast=()=>{};root.add(ground);
  const scale=height/10.58;
  root.scale.setScalar(scale);group.add(root);
  const curve=new T.CatmullRomCurve3(route.map(([x,z])=>new T.Vector3(x,.185,z)),true,'centripetal');
  const length=curve.getLength(),steps=Math.max(6,Math.round(length/scale/5.36)),stride=length/steps/scale,period=variant?2.24:2.39;
  const direction=new T.Vector3(),point=new T.Vector3(),foot=new T.Vector3();
  const update=t=>{
    const cycles=t/period+offset;
    const u=(cycles/steps%1+1)%1;
    curve.getPointAt(u,point);curve.getTangentAt(u,direction);
    const heading=Math.atan2(direction.x,direction.z),s=sin(heading),c=cos(heading);
    root.position.copy(point);root.rotation.y=heading;
    const phase=tau*cycles;
    const bob=.075*cos(phase*2-pi),bottom=4.688+bob;
    hips.position.y=bottom;hips.position.x=.074*sin(phase);
    back.rotation.y=-.097*cos(phase);back.rotation.z=.033*sin(phase);
    neck.rotation.y=.23*sin(t*.64+offset)+.087*cos(phase);neck.rotation.x=.026*sin(2*phase)-.058;
    for(let i=0;i<2;i++){
      const {hip,knee,ankle}=legs[i],{upper,lower}=arms[i];
      const f=(cycles+i*.5)%1;
      // During stance the target foot stays on its world-space contact spot.
      // A cubic swing then advances that foot to the next contact.
      const swing=clamp((f-.552)/.448,0,1),blend=swing*swing*(3-2*swing);
      const delta=(.276+blend-f)*stride;
      curve.getPointAt(((u+delta*scale/length)%1+1)%1,foot);
      const dx=(foot.x-point.x)/scale,dz=(foot.z-point.z)/scale;
      const forward=dx*s+dz*c;
      const lift=.686*sin(swing*pi),dh=bottom-.544-lift;
      const a=2.29,b=2.17,l=clamp(Math.hypot(forward,dh),.26,a+b-.02);
      const thigh=-Math.atan2(forward,dh)-angle(a*a+l*l-b*b,2*a*l);
      const bend=pi-angle(a*a+b*b-l*l,2*a*b);
      hip.rotation.x=thigh;knee.rotation.x=bend;
      hip.rotation.z=clamp((dx*c-dz*s-hips.position.x)/(dh+.001),-.148,.148);
      ankle.rotation.x=-thigh-bend+.35*sin(swing*tau);ankle.rotation.z=-hip.rotation.z;
      const armSwing=cos(tau*(f-.041));
      upper.rotation.x=.385*armSwing-.016;
      upper.rotation.z=signs[i]*(.174+.052*cos(phase*2+.36));
      lower.rotation.x=-.336+.136*armSwing;
    }
  };
  update(0);anim.push(update);
  return root;
}
