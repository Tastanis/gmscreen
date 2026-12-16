import * as T from 'three';
import { Relief } from './relief.js';

const pi=Math.PI,sin=Math.sin,cos=Math.cos,signs=[-1,1];
const brass=0xc4812e,gold=0xeeb75c,iron=0x344043,ink=0x112934;
const oak=0x8a4e2e,wood=0x533223,rope=0xb79b62,patina=0x39605e;
const sand=0xc08a58,amber=0xf6bf7a;
const riverRock=new T.DodecahedronGeometry(1,0);
// The water is behind the glass plane. A separate top surface gives it
// depth from above. The lower sections darken around the fallen stones.
function waterPane(g,anim,x,y,z,w,h,top=false){
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{time:{value:0},top:{value:top?1:0}},
    vertexShader:`
      varying vec2 p;
      void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      varying vec2 p;
      uniform float time,top;
      // Interference refracts bands of daylight over the submerged arcades.
      void main(){
        float t=time*.74,h=mix(p.y,1.,top);
        vec2 q=p*vec2(28.,mix(14.,7.,top));
        float k=sin(q.y*1.3+cos(q.x*.65+t*.37)*1.6-t);
        float r=sin(q.x*1.23+sin(.96*q.y+.5*t)+k*.79+t*.29);
        float caustic=pow(1.-abs(.58*k+.42*r),19.);
        float sun=pow(.5+.5*sin(q.x+.61*q.y+sin(q.x*.3-t*.46)),5.);
        float crest=smoothstep(.936,1.,h+.012*r+.026*k)*(1.-top);
        vec3 hue=mix(vec3(.009,.071,.119),vec3(.049,.41,.49),h);
        hue+=h*(.076*sun+(.083+top*.146)*caustic)+crest*.276;
        float a=.375-.181*h+.197*top+.089*sun+.195*crest;
        gl_FragColor=vec4(hue,a);
      }`
  });
  mat.forceSinglePass=true;
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),mat);
  mesh.name=top?'River surface':'Tidal glass';
  mesh.position.set(x,y,z);if(top)mesh.rotation.x=-pi*.5;
  mesh.userData.noShadow=true;mesh.userData.keepSep=true;
  g.add(mesh);
  anim.push(t=>{mesh.material.uniforms.time.value=t;});
}
function submerged(k){
  const {metal,ruins,glimmer}=k;
  const rock=0x50756c,moss=0x47756a;
  ruins.block(0x073746,-25,23,-31.48,92,46,2.7);
  ruins.block(0x2d5050,-25,3.91,-21.34,91,1,19.16);
  // Half-buried aqueduct and a broken arch. Several drums have fallen
  // against the base of the glass. No two columns end at the same level.
  for(let j=0;j<7;j++) {
    const x=-63.6+j*12.96,y=[20,20,14.5,12,21.6,21.6,9.67][j];
    ruins.block(rock,x,5.23,-22.82,6.16,2.34,5.64);
    ruins.drum(moss,x,6.65,-22.82,2.54,1.1,12);
    ruins.put(new T.CylinderGeometry(1.48,1.88,y-7,12),0x86a89a,x,(y+7)/2,-22.82);
    for(let i=0;i<8;i++){
      const a=pi*i/4;
      ruins.rod(0x6a9089,[x+sin(a)*1.82,7,-22.82+cos(a)*1.82],
        [x+sin(a)*1.46,y,-22.82+cos(a)*1.46],.19,5);
    }
    ruins.drum(rock,x,y,-22.82,2.25,1.02);
    ruins.block(0xa0b5a0,x,y+.81,-22.82,4.81,1,4.8,0,.08,j===3?.2:0);
    if(j===0||j===4||j===1||j===5){
      const r=6.43;
      for(let i=0;i<(j%2===0?13:4);i++){
        const a=pi*(i+.5)/13;
        ruins.block(i%3===0?0x81afa4:0x6c9485,x+6.48-r*cos(a),y+1.31+r*sin(a),-22.76,1.46,2.02,3.99,0,0,a-pi/2);
      }
      if(j===0||j===4)ruins.block(0x6a897c,x+6.48,y+9.26,-22.52,16.71,1.83,4.41);
    }
    const dx=x+1.61;
    ruins.block(0x0e414c,dx,13.1,-29.65,7.5,17,1);
    for(let i=0;i<2;i++)ruins.block(0x1e5260,x+2.18,24.17+i*6.52,-29.7,8.1,1,1.51);
    if(j%2===1)glimmer.gem(0x77f3ed,x+2.25,18,-27.88,.38,1.16,.34);
    for(let q=0;q<5;q++){
      ruins.put(riverRock,[rock,moss,0x507b77][q%3],x-4+q*2.31,4.94+(q*j%3),-15.16-(q%3)*2.3,
        1.53+q*.33,1.38+q*.21,1.66,.81*j,q,j*.35);
    }
  }
  for(const [x,y,z,r] of [[-38,7.61,-15,.08],[-15,7.03,-16,.36],[11.73,8.2,-20,-.19]])
    ruins.drum(0x659490,x,y,z,1.96,8.06,11,.15,.225,pi/2+r);
  for(let j=0;j<19;j++){
    const x=-69.5+(j*5.24)%89.03;
    glimmer.put(riverRock,0xa4e8dd,x,7+(j*12.13)%35,-13.3-(j%4)*.83,.111,.22,.111);
  }
  for(const d of signs)metal.block(patina,-25+46*d,23,-22.4,1.83,46,21.44);
}
function divingBell(group,anim){
  const bell=new T.Group();bell.name='Brass diving bell';group.add(bell);
  const b=new Relief(bell,'Hammered bell','',{metalness:.5,roughness:.34});
  const steel=0x23323a;
  b.put(new T.SphereGeometry(1,22,9,0,pi*2,0,pi/2),brass,0,.43,0,4.71,4.77,4.71);
  b.put(new T.CylinderGeometry(4.71,5.17,5.16,22),0xaa5d24,0,-2.14,0);
  for(const [r,y,h,col] of [[5.14,-4.9,.6,steel],[5.32,-4.54,.38,gold],[5.1,-3.96,.34,iron],[4.81,.55,.57,gold],[4.82,.92,.341,steel],[1.71,5.08,.7,steel],[1.39,5.64,.67,gold]])
    b.drum(col,0,y,0,r,h,22);
  b.ring(gold,0,6.72,0,1.21,.32,'z',14);
  const windowGeo=new T.SphereGeometry(1,10,7);
  for(let i=0;i<8;i++){
    const a=i*pi/4,x=sin(a),z=cos(a);
    if(i%2===0){
      const q=new T.Quaternion().setFromEuler(new T.Euler(pi/2,a,0,'YXZ'));
      b.drum(gold,x*4.98,-1.56,z*4.98,1.48,.59,18,q);
      b.drum(steel,x*5.31,-1.56,z*5.31,1.19,.31,18,q);
      b.put(windowGeo,0x246569,x*5.46,-1.56,z*5.46,1.01,1.02,.39,0,a);
      b.put(windowGeo,0xb6efea,x*5.78-.24*z,-1.14,z*5.78+.24*x,.267,.172,.142,0,a);
      for(let j=0;j<8;j++) {
        const ang=pi*j/4;
        b.gem(0xffd687,x*5.29+z*cos(ang)*1.34,-1.56+sin(ang)*1.34,z*5.29-x*cos(ang)*1.34,.116,.115,.121);
      }
    }else {
      b.rod(gold,[x*5.2,-4.42,z*5.2],[x*4.68,1.11,z*4.68],.172);
      for(let j=0;j<6;j++){
        const p=t=>[x*4.77*cos(t),.43+4.81*sin(t),z*4.77*cos(t)];
        b.rod(gold,p(j*pi/12),p((j+1)*pi/12),.174);
      }
    }
  }
  b.mount();
  const cable=new T.Mesh(new T.CylinderGeometry(.22,.22,1,8),new T.MeshStandardMaterial({color:iron,name:'Braided cable'}));
  group.add(cable);cable.userData.keepSep=true;
  const wheel=new T.Group();wheel.name='Hand winch';wheel.position.set(-50,18.96,4.14);group.add(wheel);
  const gears=new Relief(wheel,'Cofferdam • hand crank','',{metalness:.43,roughness:.44});
  for(const [r,t,c] of [[6.6,.38,iron],[6.04,.171,brass],[1.49,.29,gold]])gears.ring(c,0,0,0,r,t,'z',24);
  for(let i=0;i<8;i++){
    const a=i*pi/4;
    gears.rod(iron,[0,0,0],[6.79*sin(a),6.79*cos(a),0],.29);
    gears.gem(brass,6.52*sin(a),6.52*cos(a),0,.417,.417,.474);
  }
  gears.drum(brass,0,0,0,1.3,1.7,12,pi/2);
  gears.rod(brass,[0,0,.86],[0,4.52,1.44],.364);
  gears.drum(wood,0,4.52,2.82,.539,3.03,9,pi/2);
  gears.drum(gold,0,4.52,4.42,.58,.428,9,pi/2);gears.mount();
  // The cable and spool take up the same length. Pause at both stops.
  const update=t=>{
    const p=(t*.053)%1,u=T.MathUtils.smoothstep(p,.075,.417)-T.MathUtils.smoothstep(p,.56,.937);
    const y=34.8-u*21.63;
    bell.position.set(-27.21,y,-3.72);
    const low=y+7.75,high=51;
    cable.position.set(-27.21,(high+low)/2,-3.72);cable.scale.y=high-low;
    wheel.rotation.z=-u*21.63/2.48;
  };
  update(0);anim.push(update);
}

export function cofferdam(group,anim) {
  const metal=new Relief(group,'Cofferdam • brass','',{roughness:.46,metalness:.43});
  const timber=new Relief(group,'Cofferdam • scaffold','plain2',{roughness:.8});
  const wall=new Relief(group,'Backfill and coping','masonry',{roughness:.82});
  const rocks=new Relief(group,'Canyon shoulder','rock',{roughness:.97});
  const ruins=new Relief(group,'Arcade under water','rock',{roughness:.84,emissive:0x166368,emissiveIntensity:.236});
  const glimmer=new Relief(group,'Sunken glints','',{emissive:0x62c6da,emissiveIntensity:.54},false);
  submerged({metal,ruins,glimmer});
  waterPane(group,anim,-25,23.55,-11.86,92,44.8);
  waterPane(group,anim,-25,45.58,-21.33,92,19.58,true);
  // The reverse face, visible from Bow's End, buttresses the upper basin.
  for(let j=0;j<7;j++){
    const x=-71+92*j/6;
    wall.block(sand,x,24.43,-33.84,3.68,47.21,6.27);
    for(const h of [10,29,46.7]){
      wall.block(0xd69d67,x,h,-33.84,5.17,1.36,7.73);
      metal.drum(iron,x,h-2.41,-37.24,1.73,.63,10,pi/2);
      metal.drum(brass,x,h-2.41,-37.68,1.06,.37,10,pi/2);
    }
    if(j<6)for(let row=0;row<8;row++){
      const bx=x+7.67;
      wall.block((row+j)%2?sand:0xac7142,bx,4.68+row*5.47,-33.85,15.42,5.36,3.97);
      if(row===7)wall.block(0xdaaa73,bx,46.6,-33.75,14.37,2.12,5.67);
    }
    const h=23.36;
    metal.block(iron,x,h,-11,1.56,46,1.49);
    metal.block(brass,x,h,-10.15,.73,46,.33);
    for(const y of [4.83,24.53,46.06]){
      metal.block(patina,x,y,-10.61,2.52,2.73,1.61);
      metal.drum(gold,x,y,-9.68,.778,.47,8,pi/2);
    }
    if(j%2===0){
      metal.block(iron,x,49.01,-11,.48,5.2,.53);
      metal.drum(brass,x,51.52,-11,.57,.227,7);
    }
  }
  for(const y of [4.83,24.53,46.06]){
    metal.block(iron,-25,y,-11.45,93.17,1.21,1.29);
    metal.block(gold,-25,y,-10.86,93.2,.44,.54);
  }
  wall.block(0xd3a778,-25,3.23,-11,94.24,3.96,3.31);
  wall.block(0xe2b580,-25,46.93,-12.7,94.24,1.5,3.35);
  metal.block(brass,-25,51.06,-11,92.23,.28,.29);
  for(const d of signs){
    const x=-25+47*d;
    wall.block(0x9d633c,x,23.5,-21.5,3,46.5,24);
    for(let j=0;j<10;j++){
      const a=x+d*(3.65+2.1*sin(j*32.7)),z=-14-(j*11.73)%19.94;
      rocks.put(riverRock,j%2?0xa67448:0xbe8c5c,a,8+j*4.46,z,5.13+j*.27,7.37,8.41,.4*j,j,.12*j);
    }
    for(let j=0;j<5;j++){
      const x0=x-5.8*d*j;
      rocks.put(riverRock,j%2?0x925935:0xc48e59,x0,46.85+1.98*cos(j),-27.5-2.6*cos(j*7.17),5.91,3.55,6.29,0,j,.26);
    }
  }
  // A timber stage at the bottom of the cut, with iron shoes, rails and
  // banded crates. Layered boards end at the edge of the lowering well.
  const deck=3.55;
  timber.block(wood,-26,1.77,11.12,83.51,3.52,17.67);
  for(let i=0;i<35;i++)timber.block(i%3===2?0x855235:0x966343,-66.36+2.37*i,deck,11.12,2.29,.49,17.66);
  for(const x of [-60,-38.2,-16.2,8.51])for(const z of [5,18.56]){
    metal.drum(iron,x,4.49,z,.56,1.34,8);
    metal.drum(brass,x,5.28,z,.72,.29,8);
  }
  for(let j=0;j<12;j++){
    const x=-61.6+j*6.56;
    if(j===4||j===6)continue;
    timber.block(wood,x,5.08,19.44,.48,3.15,.49);
    if(j!==3&&j!==5&&j<11)metal.rod(rope,[x,6.23,19.43],[x+6.56,6.23,19.43],.136);
  }
  for(let j=0;j<6;j++){
    const x=2+(j%3)*5.46,y=6.09+Math.floor(j/3)*4.67,z=8.57+(j%2)*.84;
    timber.block(oak,x,y,z,4.92,4.46,4.87);
    for(const a of signs)metal.block(iron,x+a*1.563,y,z,.39,4.58,4.95);
    timber.rod(wood,[x-2.26,y-2,z+2.49],[x+2.26,y+2,z+2.49],.203);
  }
  for(const d of signs){
    const x=-27.21+d*9.6;
    timber.block(wood,x,27,3.94,2.22,49.35,2.22);
    timber.block(oak,x,27,5.07,1.47,49.35,.46);
    timber.rod(wood,[x,4,15.66],[x,27.41,4.04],.88);
    timber.rod(wood,[x,38.15,3.71],[x,50.46,-6.56],.85);
    timber.block(oak,x,50.64,-.91,2.56,2.37,14.81);
    metal.block(iron,x,5.15,4,3.06,3.81,3.49);
    for(const y of [6.52,16.21,27.32,38.66,48.05]){
      metal.block(iron,x,y,4.16,2.51,1.36,2.6);
      metal.drum(gold,x,y,5.47,.435,.4,8,pi/2);
    }
    // The crank is on a raised timber landing with a stair up to the wheel.
    timber.block(wood,-50+d*3.4,11,-1.5,1.43,18.4,6.81);
    metal.block(iron,-50+d*3.4,16.4,-1.5,1.52,.853,7.02);
    metal.drum(iron,x,50.77,-7.12,.66,2.84,8,pi/2);
  }
  timber.block(wood,-50,11.19,4.33,18.56,1.17,16.35);
  for(let i=0;i<13;i++){
    timber.block(i%2?oak:0x926347,-58.13+i*1.36,11.927,4.34,1.31,.37,16.27);
    timber.block(0x966742,-59.6-i*.746,11.55-i*.626,8.31,.855,.717,5.24);
  }
  for(const x of [-57.64,-42.81]) {
    timber.block(wood,x,7.18,10.4,1.04,7.31,1.05);
    timber.rod(wood,[x,7.05,10.41],[x,10.88,6.51],.35);
    metal.drum(iron,x,13.47,11.88,.21,3.32,7);
  }
  metal.rod(brass,[-57.64,14.94,11.88],[-42.81,14.94,11.88],.166);
  timber.block(wood,-27.21,51.11,-4.7,24.31,2.53,2.19);
  metal.block(brass,-27.21,52.46,-4.7,24.57,.28,2.54);
  metal.drum(iron,-27.21,50.6,-4.17,2.2,1.23,15,pi/2);
  metal.drum(brass,-27.21,50.6,-3.42,1.13,.55,12,pi/2);
  for(const z of [-3.36,-.11,2.72])metal.drum(z===-.11?rope:iron,-50,18.96,z,z===-.11?2.48:3.36,z===-.11?5.59:.91,14,pi/2);
  metal.rod(iron,[-50,18.96,-.11],[-50,18.96,4.14],.56);
  metal.rod(iron,[-52.2,19.71,-.11],[-36.84,51.58,-4.08],.196);
  metal.rod(iron,[-36.86,51.82,-4.03],[-27.13,52.41,-3.83],.186);
  for(const [x,z] of [[-62,6],[-9,6],[11,17]]){
    metal.drum(iron,x,8.18,z,.32,10.41,7);
    metal.drum(brass,x,5.08,z,.79,3.11,8);
    metal.drum(iron,x,13.06,z,1.08,.48,7);
    glimmer.drum(0xffda81,x,14,z,.649,1.51,7);
    metal.drum(brass,x,15,z,1.04,.399,7);
    metal.gem(iron,x,15.5,z,.856,.8,.85);
  }
  wall.mount();rocks.mount();timber.mount();metal.mount();ruins.mount();glimmer.mount();
  divingBell(group,anim);
}
