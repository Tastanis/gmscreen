import * as T from 'three';
import { Relief } from './relief.js';
const pi=Math.PI, tau=2*pi, signs=[-1,1];
const ivory=0xe9dabc, limestone=0xc9b497, slate=0x273f52, brass=0xbf883f, gild=0xe7b65c;
const dark=0x321f1b, wood=0x633826, red=0x8d3429, celadon=0x40605b, black=0x1d242a;
const halfDisc=new T.CircleGeometry(1,12,0,pi),sphere=new T.SphereGeometry(1,9,6);
const roofCache=new Map();
function mapFrom(canvas){
  const texture=new T.CanvasTexture(canvas);
  texture.anisotropy=4;texture.colorSpace=T.SRGBColorSpace;return texture;
}

// Broken courses of hand-laid slate, with a lit lip and a shadow under each
// overlap. The dormitory gables and octagonal roofs use the same tile size.
export function shingles(family,u=1,v=1) {
  if(!roofCache.has(family)){
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
    const c=canvas.getContext('2d'),blue=family==='college';
    const cols=blue?['#1e374d','#234464','#244a6b','#294d69','#203b59','#2c4d67']:['#463237','#54332e','#473135','#3e3034','#553733','#513732'];
    c.fillStyle='#17191f';c.fillRect(0,0,512,256);
    let seed=7541;
    const rand=()=>{seed=seed*16807%2147483647;return seed/2147483647;};
    for(let j=-1;j<9;j++)for(let i=-1;i<16;i++){
      const x=i*32+((j+2)%2)*16,y=j*32;
      c.fillStyle=cols[Math.floor(rand()*6)];
      c.fillRect(x+1,y,30.7,30);
      c.fillStyle='#0003';c.fillRect(x+1,y,31,5);
      c.fillStyle='#ffedce3b';c.fillRect(x+1,y+28,30,1.8);
      for(let i=0;i<6;i++){c.fillStyle=i%2?'#ffede011':'#0001';c.fillRect(x+rand()*28,y+4+rand()*21,1+rand()*3,1+rand()*7);}
    }
    roofCache.set(family,mapFrom(canvas));
  }
  const map=roofCache.get(family).clone();map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(u,v);
  return new T.MeshStandardMaterial({name:'Hand-laid slate',map,roughness:.72});
}

function facade(group){
  const stone=new Relief(group,'Carved sandstone','masonry',{roughness:.79});
  const timber=new Relief(group,'Joinery and carved panels','',{roughness:.69});
  const metal=new Relief(group,'Patinated fittings','',{roughness:.37,metalness:.42});
  const lit=new Relief(group,'Lit panes','',{roughness:.3,emissive:0xf49237,emissiveIntensity:.77},false);
  function mount(){stone.mount();timber.mount();metal.mount();lit.mount();}
  return {stone,timber,metal,lit,mount};
}
// Coordinates are local to one wall. The recess, glass and tracery share
// the same origin, even for angled faces and tapered octagonal walls.
function wallAt(f,x,y,z,angle){
  const sn=Math.sin(angle),cs=Math.cos(angle);
  const pt=(dx,dy,dz)=>[x+dx*cs+dz*sn,y+dy,z+dz*cs-dx*sn];
  const block=(b,c,u,v,w,l,h,d,tilt=0)=>b.block(c,...pt(u,v,w),l,h,d,0,angle,tilt);
  const head=(b,c,hh,r,dz,dy=1)=>{
    const q=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),angle);
    b.put(halfDisc,c,...pt(0,hh,dz),r,r*dy,1,q);
  };
  return {pt,block,head};
}
function arched(f,x,y,z,angle,w,h,lit=false,entry=false){
  const {stone,timber,metal}=f;
  const {pt,head,block}=wallAt(f,x,y,z,angle);
  const line=h-w*.48;
  const panes=lit||entry?f.lit:timber,tint=lit?0xf7b858:0x294657;
  block(timber,dark,0,line/2,.05,w+.36,line,.23);
  head(timber,dark,line,w*.5+.18,.18);
  head(panes,entry?0xefbd78:tint,line,w*.445,.22);
  block(entry?timber:panes,entry?wood:tint,0,line/2,.2,w*.86,line,.16);
  for(const d of signs) {
    block(timber,wood,d*w*.488,line/2,.29,w*.097,line+.14,.27);
    if(entry)for(const v of [.21,.68]){
      block(timber,dark,d*w*.208,line*v,.32,w*.326,line*.32,.16);
      block(timber,0x794427,d*w*.208,line*v,.435,w*.263,line*.24,.11);
    }
    metal.rod(brass,pt(0,line,.33),pt(d*w*.32,line+w*.289,.33),.06);
  }
  for(let i=-4;i<=4;i++){
    const a=i*pi/9;
    block(timber,i===0?brass:wood,w*.501*Math.sin(a),line+w*.501*Math.cos(a),.28,w*.17,w*(i===0?.157:.099),.25,-a);
  }
  block(timber,dark,0,line,.31,w,.15,.28);
  block(metal,brass,0,h/2,.4,.101,h*.941,.11);
  block(stone,limestone,0,.07,.34,w+.64,.29,.57);
  if(entry)for(const d of signs)metal.put(sphere,gild,...pt(d*.31,line*.44,.62),.135,.135,.14);
  else block(metal,brass,0,line*.5,.39,w*.93,.102,.12);
}
function signboard(g,word,x,y,z,w,h,tone='#1c353e'){
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;
  const c=canvas.getContext('2d');
  c.fillStyle=tone;c.fillRect(0,0,512,128);
  c.lineWidth=4;c.strokeStyle='#d4ab64';c.strokeRect(5,5,502,118);
  c.lineWidth=1.3;c.strokeRect(11,11,490,106);
  c.fillStyle='#f9dea2';c.font='bold 66px Georgia';c.textAlign='center';c.textBaseline='middle';
  c.fillText(word,256,69,447);
  const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshStandardMaterial({
    name:word,map:mapFrom(canvas),roughness:.58,emissive:0x6a4521,emissiveIntensity:.24
  }));
  m.position.set(x,y,z);m.userData.noShadow=true;g.add(m);
}
function cornerLamp(f,x,y,z){
  const {lit,metal}=f;
  metal.drum(dark,x,y,z,.54,1.92,6);
  lit.drum(0xffcf6a,x,y,z,.57,1.45,6);
  for(const d of signs)metal.drum(brass,x,y+d*.81,z,.73,.24,6);
  metal.gem(gild,x,y+1.11,z,.31,.35,.31);
}


export function tavern(group,starGeo){
  const f=facade(group),{stone,timber,metal,lit}=f;
  const edge=(r,y,segments,batch,c,thickness)=>{
    for(let i=0;i<segments;i++){
      const a=i*tau/segments,b=(i+1)*tau/segments;
      batch.rod(c,[r*Math.cos(a),y,r*Math.sin(a)],[r*Math.cos(b),y,r*Math.sin(b)],thickness);
    }
  };
  for(const [r,y,c,d] of [[29,.48,0x716357,.59],[27.18,2,limestone,.51],[26.39,3,dark,.55],[25.2,11.67,dark,.51],[33,12.84,dark,.66],[33.22,13.24,brass,.23],[6.95,23.87,brass,.37],[8.98,27.09,dark,.39]])
    edge(r,y,8,timber,c,d);
  for(let i=0;i<8;i++){
    const t=i*pi/4,a=t+pi/8,sn=Math.sin(a),cs=Math.cos(a),rot=pi/2-a;
    // Long hip caps and tails follow the two existing octagons.
    const at=(r,y)=>[Math.cos(t)*r,y,Math.sin(t)*r];
    metal.rod(0xa46e43,i===2?at(25,16.35):at(33,13.17),at(6.1,23.86),.28,7);
    metal.rod(brass,at(8.94,27.18),[0,33.61,0],.18);
    timber.rod(dark,at(26.35,2.11),at(25.2,12.13),.62);
    timber.rod(wood,at(25.5,8.97),at(30.2,12.72),.53);
    const side=wallAt(f,24.1*cs,0,24.1*sn,rot);
    for(const d of signs){
      side.block(timber,dark,d*7.56,7.23,-.08,.68,9.92,1.02);
      side.block(timber,0x775238,d*6.03,7.19,-.02,.43,9.22,.68);
    }
    // Alternate carved star panels and firelit windows with leaded panes.
    if(i%2===0){
      arched(f,24.14*cs,4.48,24.14*sn,rot,5.48,6.21,true);
      for(const d of signs){
        side.block(timber,0x432722,d*4.05,7.04,.44,1.56,4.91,.3);
        for(let q=0;q<3;q++)side.block(metal,brass,d*4.05,5.2+q*1.81,.65,1.54,.21,.16);
      }
    }else {
      side.block(timber,0x49281b,0,7.67,-.11,11.61,7.66,.45);
      for(const d of signs){
        const p=side.pt(d*4.63,10.03,.35);
        metal.gem(gild,...p,.57,.74,.57);
      }
    }
    const lantern=wallAt(f,6.08*cs,0,6.08*sn,rot);
    lantern.block(lit,0xffcb64,0,25.48,.036,3.32,1.97,.22);
    for(const dx of [-1.58,0,1.58])lantern.block(timber,dark,dx,25.48,.23,.23,2.42,.27);
  }
  metal.drum(brass,0,33.4,0,.88,1.49,8);metal.gem(gild,0,34.86,0,.8,1.36,.8);
  // Staggered stone chimney courses and a recessed dark flue.
  for(let j=0;j<8;j++)stone.block(j%2?0x796452:0x92765f,13,19.11+j*1.41,-9,4.89,1.31,4.89);
  stone.block(limestone,13,30.05,-9,5.73,1.03,5.74);
  timber.block(black,13,30.61,-9,3.68,.2,3.64);
  for(const d of signs){
    timber.block(dark,5.83*d,6.4,29.78,.83,9.65,.92);
    timber.block(wood,4.13*d,6.47,29.71,.66,9.02,.74);
    timber.rod(wood,[d*7.61,10.98,34.06],[0,16.15,34.06],.44);
    timber.rod(wood,[d*5.78,7.74,29.82],[d*5.78,11.07,33.84],.37);
    metal.rod(brass,[d*4.25,11.39,34.19],[d*2.45,13.88,34.19],.15);
    cornerLamp(f,d*4.42,7.42,30.85);
  }
  timber.block(wood,0,11.27,34.07,14.94,.72,.71);
  arched(f,0,1.3,29.57,0,5.42,8.13,false,true);
  metal.put(starGeo(1.58,.67,.21),gild,0,13.15,34.23);
  for(let j=0;j<3;j++)stone.block(j%2?0xb9a188:0xb19a7b,0,.35+j*.48,32.25-j*1.17,10-j*.57,.56,1.44);
  for(const [x,z] of [[9,27],[11.5,25],[-10,27]]) {
    for(const y of [2.36,3.59,5.01])metal.drum(black,x,y,z,1.81,.24,10);
    timber.drum(0x95724d,x,5.48,z,1.62,.18,10);
  }
  stone.block(0x847263,0,.68,26.16,28,1.93,6.7);
  stone.block(0x998673,0,1.79,26.16,28.2,.42,6.95);
  stone.block(0x94816b,-15,.84,26,2.08,2.36,2.22);
  metal.rod(brass,[-15,13.02,26],[-10.3,13.02,26],.21);
  timber.block(dark,-15,11.42,26.23,8.6,3.32,.65);
  metal.put(starGeo(1.51,.65,.22),gild,-15,14.51,26.15);
  signboard(group,'BOW’S END',-15,11.42,26.61,8.22,2.75,'#49291d');
  f.mount();
}


// Firejolt keeps the red-and-cream canopy and the two rooftop emblems.
// A slender bench, parapet and café tables make the terrace read at street scale.
// Keep the picture, the steam and the seated hand on the same side of the table.
export function coffeeSeat(i,d){
  const bearing=-d*pi/2-.22, x=i*6.62+2.105*d,z=16.43+(Math.abs(i)%2)*.95+d*.52;
  const occupied=!(i===0&&d===-1||i===2&&d===1), reading=i===0||i===2;
  const drinking=occupied&&!reading&&d===(i===-1?1:-1);
  const sin=Math.sin(bearing),cos=Math.cos(bearing);
  const side=reading?-.39:.19,forward=drinking?.541:reading?.675:.712;
  const cx=x+2.05*(side*cos+forward*sin),cz=z+2.05*(forward*cos-side*sin);
  return {occupied,reading,drinking,bearing,x,z,cx,cz};
}
export function coffeeHouse(group){
  const f=facade(group),{stone,timber,metal,lit}=f;
  stone.block(ivory,0,7,-5,30,14,20);
  stone.block(0xdac49f,0,14.21,-5,31.25,.87,21.27);
  timber.block(dark,0,14.86,-5,32,.63,22);
  metal.block(brass,0,15.24,-5,32.05,.17,22.05);
  stone.block(0x997458,0,15.44,-5,31,.35,21);
  for(const d of signs) {
    stone.block(0xd6b993,0,15.84,-5+10.38*d,31.5,1,.62);
    metal.block(0x8c5637,0,16.39,-5+10.38*d,31.77,.19,.83);
    stone.block(0xd6b993,15.49*d,15.84,-5,.62,1,20.3);
    metal.block(0x8c5637,15.49*d,16.39,-5,.83,.19,20.9);
    for(let i=0;i<3;i++){
      const z=-11.3+i*6.3;
      arched(f,d*15,1.6,z,d*pi/2,4.05,7.4,i===1);
      const s=wallAt(f,d*15,0,z,d*pi/2);
      s.block(timber,celadon,0,11.7,.13,3.92,1.51,.29);
      for(const dx of [-1.54,0,1.54])s.block(metal,gild,dx,11.7,.32,.12,1.53,.13);
    }
    for(const z of [-14.57,4.52]){
      stone.block(limestone,d*14.55,7,z,1.58,14,1.59);
      for(const y of [1.32,9.84,13.52])stone.block(0xb09165,d*14.55,y,z,1.98,.46,1.92);
    }
    arched(f,d*8.78,1.18,5,0,6.3,7.25,true);
    timber.drum(wood,d*14.25,3.99,12.23,.25,7.45,8);
    for(const y of [1.12,6.49,7.48])metal.drum(brass,d*14.25,y,12.23,.39,.41,8);
    cornerLamp(f,d*4.35,5.36,5.68);
    timber.block(celadon,d*10.3,11.93,5.09,6.25,1.54,.38);
    for(const dx of [-1.95,0,1.95]) metal.gem(gild,d*10.3+dx,11.97,5.37,.59,.51,.12);
  }
  for(let i=0;i<5;i++)arched(f,-11.4+i*5.7,1.57,-15,pi,3.9,7.52,i%3===0);
  for(const z of [-15.17,5.17])timber.block(celadon,0,10.1,z,30.1,.38,.51);
  arched(f,0,.69,5,0,5.3,8.24,false,true);
  timber.block(wood,0,11.97,5.41,13.29,3.28,.69);
  signboard(group,'FIREJOLT',0,11.97,5.8,12.92,2.94);
  // One scallop per stripe. Affix at the projecting edge of the fabric.
  for(let j=0;j<16;j++){
    const x=-14.0625+j*1.875,c=j%2?0xe6dfd0:0x8f4a3e;
    timber.block(c,x,7.24,12.32,1.88,.76,.26);
    timber.put(halfDisc,c,x,6.91,12.461,.938,.62,1,0,0,pi);
    timber.put(halfDisc,c,x,6.91,12.23,.938,.62,1,0,pi,pi);
  }
  // Running boards, furniture, cast-iron chairs, five two-tone parasols.
  timber.block(wood,0,.29,13,36,.73,16);
  for(let i=0;i<15;i++)timber.block(i%3===0?0x986844:0xa67751,0,.67,5.57+i*1.063,35.9,.17,1);
  const parasol=new T.ConeGeometry(1,1,1,1,false,0,pi/8);
  const shade=[0x983e30,0x355f73,0xbb8735,0x3f7066,0x8d574c];
  for(let i=-2;i<=2;i++){
    const x=i*6.62,z=16.43+(Math.abs(i)%2)*.95;
    metal.drum(dark,x,3.83,z,.13,6.37,7);
    metal.drum(black,x,1,z,.91,.36,10);
    timber.drum(ivory,x,2.43,z,1.64,.29,14);
    metal.drum(brass,x,2.26,z,1.69,.12,14);
    for(const d of signs) {
      const cx=x+2.15*d,cz=z+d*.52;
      timber.drum(wood,cx,1.59,cz,.78,.32,8);
      for(const v of signs) metal.rod(black,[cx-.41*d,.79,cz+v*.47],[cx+.58*d,2.84,cz+v*.47],.108,5);
      timber.block(celadon,cx+.56*d,2.54,cz,.25,.63,1.33);
      const seat=coffeeSeat(i,d),{cx:ux,cz:uz}=seat;
      stone.drum(ivory,ux,2.59,uz,.346,.044,10);
      metal.ring(brass,ux,2.617,uz,.312,.014,'y',10);
      if(!seat.drinking){
        stone.drum(ivory,ux,2.827,uz,.222,.428,9);
        timber.drum(wood,ux,3.041,uz,.181,.022,9);
        metal.ring(gild,ux,3.042,uz,.208,.019,'y',10);
        stone.ring(ivory,ux+d*.245,2.837,uz,.11,.032,'z',8);
      }
    }
    for(let j=0;j<16;j++){
      const a=j*pi/8;
      timber.put(parasol,j%4===1?0xefe2ba:shade[i+2],x,6.96,z,3.14,1.81,3.14,0,a);
      if(j%2===0)metal.rod(gild,[x,7.89,z],[x+3.14*Math.sin(a),6.03,z+3.14*Math.cos(a)],.044,4);
    }
    metal.gem(gild,x,7.99,z,.24,.4,.24);
  }
  // Gilt-rimmed porcelain, coffee with a pale rosette and an enamel medallion.
  stone.drum(0xe9dcbf,-7,15.79,-5,5.36,.42,30);
  metal.ring(brass,-7,16.02,-5,5.29,.12,'y',30);
  metal.ring(brass,-7,21.57,-5,3.95,.165,'y',32);
  metal.ring(brass,-7,16.71,-5,3.28,.135,'y',32);
  for(let i=0;i<5;i++)for(const d of signs)
    stone.put(sphere,0xf4d5a0,-7+d*(.8-.11*i),21.68,-6.38+.59*i,1.21-.19*i,.044,.28,0,d*.48);
  metal.drum(celadon,6.05,21,-5.85,6.42,.58,28,pi/2);
  for(const d of signs)metal.ring(gild,6.05,21,-5.85+d*.32,6.34,.19,'z',32);
  for(let i=0;i<16;i++){
    const a=tau*i/16;
    metal.gem(gild,6.05+5.56*Math.sin(a),21+5.56*Math.cos(a),-5.48,.14,.17,.12);
  }
  for(const d of signs)metal.block(0x725135,6+d*3,16.82,-5.85,.46,2.83,1);
  f.mount();
}

// Recesses and fine glazing are painted in one repeating bay. The sill
// courses, stone buttresses, roof planes and tower details remain 3D.
function residenceBays(){
  const sheet=document.createElement('canvas');sheet.width=512;sheet.height=512;
  const c=sheet.getContext('2d');
  const arch=(x,y,w,h,fill)=>{
    c.fillStyle=fill;c.beginPath();c.moveTo(x-w,y);
    c.arc(x,y-h+w,w,pi,2*pi);c.lineTo(x+w,y);c.closePath();c.fill();
  };
  c.fillStyle='#e8e0c8';c.fillRect(0,0,512,512);
  c.fillStyle='#b8a07836';
  for(let j=0;j<32;j++)for(let i=-1;i<10;i++){
    const x=i*64+j%2*32;
    c.fillRect(x,j*16,64,1);c.fillRect(x,j*16,1,16);
  }
  for(let row=0;row<4;row++)for(let i=0;i<4;i++){
    const x=i*128+64,y=row*128+102;
    arch(x,y+6,44,97,'#bdaa89');arch(x,y,43,95,'#f6edce');arch(x,y,34,88,'#665b4f');
    arch(x,y,29,82,(i+row*5)%6===1?'#ecb665':'#243e53');
    c.fillStyle='#ffe6a02e';c.fillRect(x-26,y-43,22,39);
    c.fillStyle='#ad8858';c.fillRect(x-2,y-82,4,83);c.fillRect(x-32,y-52,64,4);c.fillRect(x-32,y-27,64,3);
    c.fillStyle='#928374';c.fillRect(x-48,y+5,96,8);
    c.fillStyle='#fbf2db';c.fillRect(x-48,y,96,7);
  }
  const map=mapFrom(sheet);map.wrapS=map.wrapT=T.RepeatWrapping;
  return new T.MeshStandardMaterial({map,name:'Arched residence bays',roughness:.76});
}
export function residence(group,glass){
  const f=facade(group),{stone,timber,metal,lit}=f;
  const bays=residenceBays(),windows=new Relief(group,'Hall windows'),tiles=new Relief(group,'Blue slate');
  if(glass)glass(bays);
  windows.material=bays;tiles.material=shingles('college');
  function plane(batch,x,y,z,w,h,rx,ry,repeat,v=1){
    const quad=new T.PlaneGeometry(w,h);
    const uv=quad.attributes.uv;
    for(let i=0;i<4;i++)uv.setXY(i,uv.getX(i)*repeat,uv.getY(i)*v);
    const rot=new T.Quaternion().setFromEuler(new T.Euler(rx,ry,0,'YXZ'));
    batch.put(quad,0xffffff,x,y,z,1,1,1,rot);
  }
  const wall=(x,z,w,yaw,cols)=>{
    plane(windows,x,12,z,w,24,0,yaw,cols/4);
    const {block}=wallAt(f,x,0,z,yaw);
    for(const y of [1,6.32,12.29,18.23,23.22]){
      block(stone,y===1?0xb9a686:0xdacfb6,0,y,.1,w+.08,y===1?1.59:.46,.62);
      if(y!==1)block(timber,0x6f6f68,0,y-.25,.12,w,.16,.56);
    }
    for(let i=0;i<=cols;i+=3) {
      const dx=w*(i/cols-.5);
      block(stone,0xf3e6c6,dx,12,.14,.63,22.6,.78);
      block(stone,limestone,dx,1.11,.42,.97,2.21,1);
      block(stone,limestone,dx,22.24,.42,1.13,1,.91);
    }
  };
  function roof(x,z,length,ry){
    const {pt,block}=wallAt(f,x,24,z,ry);
    const w=8.51,h=7,side=Math.hypot(w,h);
    block(metal,0x9c733c,0,h,0,length,.6,.71);
    for(const d of signs){
      plane(tiles,...pt(0,h*.5,d*w*.5),length,side,-Math.atan2(w,h),ry+(d===1?0:pi),length/30,.88);
      block(timber,slate,0,0,d*w,length,.77,.75);
      block(metal,brass,0,.24,d*(w+.13),length,.18,.75);
      for(const end of signs)metal.rod(brass,pt(length*.5*end,h,0),pt(length*.5*end,0,w*d),.28);
    }
    const gable=new T.Shape();gable.moveTo(-w,0);gable.lineTo(w,0);gable.lineTo(0,h);gable.closePath();
    const ge=new T.ShapeGeometry(gable);
    for(const d of signs)stone.put(ge,ivory,...pt(length*.5*d,0,0),1,1,1,0,ry+d*pi/2);
  }
  stone.block(ivory,0,12,-24,76,24,15);
  wall(0,-31.54,76,pi,15);wall(0,-16.46,46,0,9);
  roof(0,-24,78,0);
  for(const d of signs) {
    const cx=d*30.5;
    stone.block(ivory,cx,12,3,15,24,46);
    wall(d*38.04,1,50,d*pi/2,10);wall(d*22.95,4.75,42.5,-d*pi/2,9);wall(cx,26.04,15,0,3);
    roof(cx,3,48,pi/2);
    metal.ring(brass,cx,26.8,27.15,1.89,.2,'z',16);
    timber.drum(slate,cx,26.8,27.05,1.8,.25,18,pi/2);
    metal.gem(gild,cx,26.8,27.33,1.17,1.44,.21);
    for(const z of [27,-31]) {
      const x=d*38;
      for(const y of [1.33,6.42,12.34,18.34,23.73,29.78,35.72]){
        stone.drum(y===1.33?0xb09976:0xdacbad,x,y,z,6.19-y*.01,y===1.33?2.46:.78,10);
        if(y>23)metal.drum(brass,x,y+.47,z,6.35,.23,10);
      }
      for(let j=0;j<10;j++){
        const a=(j+.5)*pi/5;
        const side=wallAt(f,x,0,z,a);
        side.block(timber,slate,0,32.98,5.32,1.42,3.22,.19);
        side.head(timber,slate,34.57,.71,5.44);
        side.block(metal,brass,0,33.27,5.45,.117,3.97,.17);
        if(j%2)metal.rod(0x947648,[x+Math.sin(a-pi/10)*7,36,z+Math.cos(a-pi/10)*7],[x,49,z],.112,5);
        for(const y of [4.41,9.55,15.62,21.22]) {
          side.block(timber,slate,0,y,5.78-y*.014,.91,2.34,.23);
          side.block(stone,limestone,0,y-1.26,5.83-y*.014,1.45,.28,.4);
        }
      }
      metal.drum(brass,x,49.68,z,.22,3.86,7);
      metal.gem(gild,x,51.54,z,.55,.98,.55);
    }
    // Thin planted courts keep the walk from the gate to the fountain open.
    for(const z of [-6,14]) {
      stone.drum(limestone,d*13,.41,z,5.58,.81,12);
      timber.drum(0x475e2c,d*13,.9,z,5.13,.32,12);
      for(let n=0;n<7;n++) {
        const a=n*tau/7;
        timber.put(sphere,n%2?0x516f33:0x617c3b,d*13+3.95*Math.sin(a),1.41,z+3.95*Math.cos(a),1.63,1.42,1.61);
      }
    }
    stone.block(limestone,d*4.19,4.14,-15.91,1.42,8.28,1.18);
    cornerLamp(f,d*4.24,5.39,-14.92);
    for(let n=0;n<5;n++) {
      const px=d*(19.7-n*4.82);
      stone.block(0xe3d6b5,px,17.14,22,.65,3.67,6.29);
      for(const p of signs) {
        timber.block(slate,px,16.25,22+p*2.67,4.68,1.81,.48);
        metal.gem(gild,px,16.34,22+p*2.99,1.19,.76,.18);
      }
    }
    // Corbels and bronze rails for the bridge between the two wings.
    stone.rod(limestone,[d*22.96,9,22],[d*14.81,14.84,22],.98,8);
    metal.block(brass,0,19.64,22+d*2.68,46,.28,.28);
    for(let n=-10;n<=10;n++)metal.drum(brass,n*2.16,18.99,22+d*2.68,.095,1.43,5);
  }
  timber.block(slate,0,14.39,22,46,.59,5.67);
  stone.block(ivory,0,9.43,-15.66,11,1.75,2.56);
  arched(f,0,.15,-16.07,0,6.3,8.36,false,true);
  // Clock on every side, with inlaid quarter marks and separate hands.
  for(const y of [31.21,44.38,45.55]){
    stone.block(ivory,0,y,-24,12.55,.88,12.55);
    metal.block(brass,0,y+.47,-24,12.78,.16,12.78);
  }
  for(let i=0;i<4;i++) {
    const a=i*pi/2,{pt,block}=wallAt(f,0,38,-24,a);
    const rot=new T.Quaternion().setFromEuler(new T.Euler(pi/2,a,0,'YXZ'));
    metal.drum(0x303536,...pt(0,0,5.64),4.85,.61,32,rot);
    metal.drum(gild,...pt(0,0,6.04),4.47,.29,32,rot);
    lit.drum(0xffedbc,...pt(0,0,6.26),4.13,.24,32,rot);
    for(let j=0;j<12;j++)block(timber,black,3.45*Math.sin(j*pi/6),3.45*Math.cos(j*pi/6),6.48,.21,j%3===0?1.1:.55,.24,-j*pi/6);
    if(!glass)for(const [dx,dy] of [[-1.86,1.36],[1.13,3.22]])metal.rod(black,pt(0,0,6.58),pt(dx,dy,6.58),.24);
    metal.gem(brass,...pt(0,0,6.61),.47,.44,.54);
    for(const d of signs)block(stone,limestone,d*5.12,0,5.41,.65,12.47,.64);
  }
  metal.drum(brass,0,61.45,-24,.31,5.7,8);
  metal.gem(gild,0,64.45,-24,.72,1.37,.72);
  stone.drum(ivory,0,.14,4,9.1,.35,24);
  stone.block(0xd2c0a1,0,.11,4,5.89,.28,42);
  stone.block(0xd2c0a1,0,.12,4,46,.26,5.45);
  metal.ring(brass,0,1.69,4,5.7,.27,'y',20);
  metal.drum(brass,0,5.94,4,2.23,.53,14);
  metal.gem(0x68c5bd,0,7.41,4,.85,1.46,.85);
  tiles.mount();windows.mount();f.mount();
}

// Decorations stay in the Dawnbow's rotating local frame. For each tapered
// slab, two satin bronze bands and an inset diamond on each broad face.
export function dialWork(group) {
  const brasswork=new Relief(group,'Dawnbow • bronze inlays','',{metalness:.43,roughness:.42});
  return {
    add(length,w,th,x,y,z,turn){
      const sn=Math.sin(turn),cs=Math.cos(turn),edge=f=>w*(.42+.2*f)*Math.SQRT1_2;
      const p=(u,f,d)=>[x+cs*u-sn*(f-.5)*length,y+sn*u+cs*(f-.5)*length,z+d];
      for(const [f,h] of [[.105,.9],[.157,.34],[.885,1.37],[.927,.41]]){
        if(length<55&&h<.6)continue;
        const r=edge(f);
        brasswork.block(h<.6?0xd9ad68:0xa17a48,...p(0,f,0),2*r+.55,h,r*2*th+.58,0,0,turn);
      }
      if(length<44)return;
      for(const d of signs){
        const v=(u,f)=>p(edge(f)*u,f,d*(edge(f)*th+.09));
        for(const s of signs){
          brasswork.rod(0xb89862,v(0,.56),v(.44*s,.68),.26,5);
          brasswork.rod(0xb89862,v(0,.8),v(.44*s,.68),.26,5);
          brasswork.rod(0xb89862,v(.77*s,.2),v(.77*s,.836),.19,4);
        }
        brasswork.gem(0x659693,...v(0,.68),1.17,1.67,.42);
        brasswork.rod(0xb89862,v(0,.22),v(0,.49),.26,5);
      }
    },
    mount(){const mesh=brasswork.mount();mesh.raycast=()=>{};mesh.receiveShadow=true;mesh.castShadow=true;}
  };
}
