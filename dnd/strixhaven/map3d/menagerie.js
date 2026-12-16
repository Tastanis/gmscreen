import * as T from 'three';
import { Relief } from './relief.js';

const pi=Math.PI,tau=2*pi,cos=Math.cos,sin=Math.sin;
const bone=0xece1cb,pearl=0xfff0ce,cream=0xc3b798,brass=0xc18c49,gold=0xebb85a;
const spine=0x3d655e, dark=0x142f3d, teal=0x237469, pale=0x88c4b9;
const sphere=new T.SphereGeometry(1,9,6),leaf=new T.OctahedronGeometry(1,0);
const radial=(a,r,y)=>[sin(a)*r,y,cos(a)*r];
const arcRadius=h=>Math.sqrt(40**2-(h-3)**2);
const leafColors=[0x31715b,0x419882,0x248064,0x76aa6c,0x307e6d];

export function menagerie(group,anim) {
  const chalk=new Relief(group,'Polished bone ribs','marble',{roughness:.47});
  const trim=new Relief(group,'Patinated bronze fillets','',{roughness:.39,metalness:.39});
  const inside=new Relief(group,'Pools, perches and nesting islands','',{roughness:.69});
  const jewels=new Relief(group,'Borrowed forms','',{emissive:0x11866e,emissiveIntensity:.58},false);
  // The foundation reaches below the low points of the original terrace,
  // leaving a stepped approach in front of the two glass doors.
  for(const [r,y,h,c] of [[43.2,-.57,2.7,spine],[42.4,1.32,1.18,cream],[41.84,2.36,1.09,bone],[41.42,3.06,.44,brass],[40.7,3.4,.56,teal]])
    chalk.drum(c,0,y,0,r,h,48);
  chalk.drum(0x9ab3a1,0,3.58,0,37.8,.29,48);
  for(const [r,c] of [[32.43,spine],[34.54,gold],[36.81,spine],[10.97,gold],[8.53,spine]])inside.ring(c,0,3.82,0,r,.35,'y',48);
  for(let j=0;j<3;j++)chalk.block(cream,0,2.95-j*.86,42.57+j*1.8,16+2*j,1.04,2.17);
  for(const h of [4.42,6.48,19.24,32.48,40.97]){
    const r=arcRadius(h);
    trim.ring(h===6.48?gold:spine,0,h,0,r+.3,.57,'y',60);
    if(h>12)chalk.ring(bone,0,h+.79,0,arcRadius(h+.79)+.32,.36,'y',60);
  }
  // Narrow the ribs towards the cap to leave the aviary visible from
  // above. The separate radial bearings follow the exact glass curvature.
  for(let i=0;i<20;i++){
    const a=i*tau/20;
    const major=i%2===0;
    const geo=new T.TorusGeometry(40.28,major?.69:.397,6,16,pi*.5-(i===0?.41:0));
    const rot=new T.Quaternion().setFromEuler(new T.Euler(0,a-pi/2,i===0?.41:0,'YXZ'));
    chalk.put(geo,major?bone:pearl,0,3,0,1,1,1,rot);
    if(i===0)continue;
    const x=sin(a)*39.82,z=cos(a)*39.82;
    chalk.block(bone,x,6,z,major?2.67:2,6.23,2.77,0,a);
    trim.block(brass,x,8.96,z,major?3.13:2.39,.86,2.82,0,a);
    if(major) {
      trim.block(spine,...radial(a,40.9,6.17),1.35,3.96,.87,0,a);
      trim.gem(gold,...radial(a,41.48,6.44),.78,1.38,.71,a);
      chalk.rod(cream,radial(a,41.54,3.46),radial(a,38.9,15.26),.91,7);
    }
    for(const y of [19.49,32.68]){
      const r=arcRadius(y);
      trim.put(sphere,brass,...radial(a,r+.22,y),1.18,1.16,1.2);
      if(major)jewels.gem(0x65edd7,...radial(a,r+1.21,y),.71,1.23,.64,a);
    }
    if(major)for (const d of [-1,1]) {
      trim.rod(brass,radial(a,arcRadius(21.43),21.43),radial(a+d*.127,arcRadius(29.1),29.1),.24,5);
      trim.rod(brass,radial(a,arcRadius(16.57),16.57),radial(a+d*.126,arcRadius(10.36),10.36),.26,5);
    }
  }
  // A ridged cap and a small glass lantern on top.
  for(const [r,y,h,c] of [[11.97,41.64,1.32,spine],[11.56,42.54,.65,gold],[9.64,43.12,.83,bone],[7.72,43.91,.88,teal],[6.64,44.52,.56,gold]]){
    trim.drum(c,0,y,0,r,h,20);
  }
  jewels.put(sphere,0x58a999,0,46.31,0,5.93,4.52,5.93);
  for(let i=0;i<8;i++){
    const a=i*tau/8;
    trim.rod(gold,radial(a,6.27,44.77),radial(a,5.36,49.36),.35);
    trim.rod(brass,radial(a,5.36,49.36),[0,51.24,0],.34);
    trim.put(leaf,teal,...radial(a,9.81,43.62),1.43,.85,2.81,0,a);
  }
  trim.drum(gold,0,51.28,0,2.11,.69,10);
  jewels.gem(0x91fff4,0,53.75,0,1.65,3.24,1.65);
  // Recessed double doors and a fanlight with a leaf crest.
  for(const d of [-1,1]){
    chalk.block(bone,6.28*d,9,40,2.33,12.76,4.38);
    trim.block(brass,6.28*d,14.35,40.17,2.96,.92,4.68);
    trim.block(teal,6.28*d,4.29,40.23,3,1.54,4.83);
    trim.block(dark,2.53*d,8.6,40.42,5.11,10.21,1.75);
    trim.block(0x39736d,2.55*d,9.53,41.31,4.21,7.45,.31);
    for(const y of [5.55,9.27,13.26])trim.block(gold,d*2.56,y,41.62,4.27,.28,.38);
    trim.block(cream,d*2.56,9.3,41.6,.32,7.56,.27);
    trim.ring(gold,d*.83,7.66,41.93,.47,.14,'z',10);
    trim.rod(brass,[6.29*d,11.21,41.63],[6.29*d,11.21,43.5],.23);
    jewels.gem(0x9effeb,d*6.29,10.65,43.57,.75,1.24,.78);
  }
  trim.put(new T.CylinderGeometry(5.95,5.95,1.53,24,1,false,0,pi),spine,0,14.02,40.46,1,1,1,pi/2,0,-pi/2);
  for(const [r,z,c,w] of [[6.28,41.36,bone,1.22],[7.31,41.47,gold,.44],[5.04,41.63,brass,.39]]){
    chalk.ring(c,0,14.47,z,r,w,'z',24,pi);
  }
  for(let j=0;j<=8;j++)trim.rod(gold,[0,14.49,41.59],[5.14*cos(j*pi/8),14.49+5.14*sin(j*pi/8),41.59],.16);
  trim.block(brass,0,14.17,41.4,12.38,.62,.93);
  trim.drum(dark,0,15.32,42,2.48,.77,14,pi/2);
  jewels.gem(0x58d8cd,0,15.71,42.52,1.18,2.08,.79);


  for(const [x,z,r] of [[-14,8,8.65],[16,-6,7.3],[2,18,6.23]]){
    inside.drum(spine,x,4.1,z,r+1.11,.91,24);
    inside.ring(bone,x,4.75,z,r+.43,.58,'y',24);
    inside.drum(0x218398,x,4.53,z,r,.64,24);
    inside.ring(0x79d9cc,x,4.9,z,r*.68,.136,'y',20);
    for(let j=0;j<4;j++){
      const a=pi*j*.56;
      inside.drum(j%2?0x4a905e:0x4aa58b,x+cos(a)*r*.65,4.94,z+sin(a)*r*.65,1.113,.12,9);
    }
  }
  // Five bone perches rise from islands between the display pools. Leave
  // both flight lanes and the animals' track around the rim open.
  for(let i=0;i<5;i++){
    const a=i*tau/5+.63,x=sin(a)*17.3,z=cos(a)*17.3,h=13.4+(i%3)*2.4;
    inside.drum(spine,x,4.29,z,3.46,1.17,12);
    inside.drum(teal,x,4.97,z,3.12,.61,12);
    for(let j=0;j<10;j++){
      const b=j*tau/10,dir=new T.Vector3(sin(b),.85+.63*cos(j*4.1),cos(b)).normalize();
      const rot=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),dir);
      inside.put(leaf,leafColors[(j+i)%5],x+dir.x*3.41,5.09+dir.y*3.41,z+dir.z*3.41,.78,3.64,1.05,rot);
    }
    inside.rod(cream,[x,4.6,z],[x*.93,h-2,z*.93],.73,8);
    for(const dir of [-1,1]){
      const tip=[x*.86+dir*2.74*cos(a),h+dir*1.64,z*.86-dir*2.74*sin(a)];
      inside.rod(bone,[x*.93,h-2,z*.93],tip,.47);
      inside.rod(brass,tip,[tip[0]+cos(a)*dir*1.91,tip[1],tip[2]-sin(a)*dir*1.91],.37);
      inside.put(leaf,leafColors[(i+1)%5],tip[0],tip[1]+.53,tip[2],.85,1.43,.64,.34,a);
    }
  }
  // A small flock of crystalline birds follows the motion of the two
  // original animated birds. One instanced body and one set of wings.
  const body=new T.InstancedMesh(leaf,new T.MeshStandardMaterial({name:'Opal birds',emissive:0x065266,emissiveIntensity:.68}),7);
  const wings=new T.InstancedMesh(leaf,body.material,14);
  const temp=new T.Object3D(),pal=[0xfe845c,0x68e6da,0xffce63,0x538ce7,0xed84ad,0x8ded98,0x4df7ec];
  function fly(t){
    for(let j=0;j<7;j++){
      const r=8.35+j*1.75,a=j*2.4+t*(.384+.04*cos(j)),h=21+5.7*sin(j*4.73+t*.71);
      const x=r*sin(a),z=r*cos(a);
      temp.position.set(x,h,z);temp.rotation.set(0,a,0);temp.scale.set(1.98,.78,.716);temp.updateMatrix();
      body.setMatrixAt(j,temp.matrix);
      for(let side=0;side<2;side++){
        const d=side?1:-1,flap=.12+.67*sin(t*4.52+j);
        temp.position.set(x+.99*d*sin(a)*cos(flap),h+sin(flap),z+.99*d*cos(a)*cos(flap));
        temp.rotation.set(-d*flap,a,0,'YXZ');temp.scale.set(1.29,.23,1.67);temp.updateMatrix();
        wings.setMatrixAt(2*j+side,temp.matrix);
      }
    }
    body.instanceMatrix.needsUpdate=wings.instanceMatrix.needsUpdate=true;
  }
  for(let i=0;i<7;i++){
    const color=new T.Color(pal[i]);
    body.setColorAt(i,color);
    wings.setColorAt(i*2,color);wings.setColorAt(i*2+1,color);
  }
  for(const o of [body,wings]){
    o.name='Borrowed flock';o.userData.noShadow=true;group.add(o);
    o.boundingSphere=new T.Sphere(new T.Vector3(0,22,0),27);
  }
  fly(0);anim.push(fly);
  const shell=new T.Mesh(new T.SphereGeometry(40,60,18,0,tau,0,pi*.5),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec3 N,E;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        E=-p.xyz;N=normalMatrix*normal;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 N,E;
      void main(){
        vec3 n=normalize(N),e=normalize(E);
        float f=pow(1.-max(dot(n,e),0.),2.2);
        vec3 r=reflect(-e,n);
        float sun=pow(max(0.,dot(r,normalize(vec3(-.68,.57,.52)))),65.);
        float band=pow(.5+.5*cos(12.*r.y+1.7*r.x),12.)*smoothstep(.1,1.,r.y);
        vec3 tint=mix(vec3(.077,.33,.362),vec3(.68,.87,.95),smoothstep(-.51,.97,r.y));
        gl_FragColor=vec4(tint+vec3(sun*.47+.37*band),min(.77,.123+f*.59+sun*.42+band*.158));
      }`
  }));
  shell.name='Bone glass';shell.position.y=3;shell.renderOrder=3;shell.userData.noShadow=true;group.add(shell);
  chalk.mount();trim.mount();inside.mount();jewels.mount();
}
