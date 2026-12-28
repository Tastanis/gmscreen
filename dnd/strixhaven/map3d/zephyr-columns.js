import * as T from 'three';
import { Relief } from './relief.js';
import { IslandStone } from './prismari-stone.js';
import { cloudGiant } from './zephyr-giants.js';

const pi=Math.PI, tau=pi*2, sin=Math.sin,cos=Math.cos, signs=[-1,1];
const stone=0xd7be91, sun=0xecd7ae, ash=0xa38d6d, ochre=0xc59666;
const shadow=0x2a2c37, walnut=0x663f2b, oak=0x926142, bronze=0xb08045, gold=0xe6bb62;
const red=0xb84828, cinnabar=0x81322a, teal=0x177575, copper=0x28686c, midnight=0x1b4149;
const leaves=[0x2c532a,0x456c27,0x678931,0x80a447,0x9aac42];
const sprayLeaves=new T.IcosahedronGeometry(1,1), bush=new T.IcosahedronGeometry(1,0), boulder=new T.DodecahedronGeometry(1,0);
const roofCone=new T.ConeGeometry(1,1,10);
const tmp=new T.Color(),q=new T.Quaternion(),e=new T.Euler(),normal=new T.Vector3(),delta=new T.Vector3();
function random(seed){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);}
function orient(ry=0,rx=0,rz=0){return q.setFromEuler(e.set(rx,ry,rz,'YXZ'));}
const shade=(c,k)=>tmp.setHex(c).multiplyScalar(k).getHex();

// Flat-shaded triangular faces are useful for a cut rock face, hipped roofs,
// and the tiny painted sails. All parts sharing a finish are one draw call.
function face(m,c,a,b,d){
  const k=m.positions.length/3;
  normal.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).cross(delta.set(d[0]-a[0],d[1]-a[1],d[2]-a[2])).normalize();
  tmp.setHex(c);
  for(const p of [a,b,d]){
    m.positions.push(p[0],p[1],p[2]);m.colors.push(tmp.r,tmp.g,tmp.b);
    m.normals.push(normal.x,normal.y,normal.z);m.uv.push(0,0);
  }
  m.idx.push(k,k+1,k+2);
}
function quad(m,c,a,b,d,f){face(m,c,a,b,d);face(m,c,a,d,f);}

// A baked ground layer for each miniature: the violet ground of the valley
// below (Brandon, December 28, 2026: "it should be that purple stuff"), cracked
// and veined like it, with grass only in patches. This also allows small
// flagstones and soft eave shadows without individual tiles or
// another shadow atlas. The two occupied terraces each need one texture.
function terrace(g,r,minor) {
  const canvas=document.createElement('canvas'),sz=minor?224:768,s=sz/(2*r);
  const noise=random(1164+Math.floor(r*73));
  canvas.width=canvas.height=sz;
  const c=canvas.getContext('2d');
  c.translate(sz*.5,sz*.5);c.scale(s,s);
  c.fillStyle='#694a68';c.fillRect(-r,-r,2*r,2*r);
  for(let j=0;j<(minor?250:1150);j++){
    c.fillStyle=['#3a263c42','#8f6b8a40','#7a5674','#2e203534','#a585a02c'][j%5]+(j%5===2?'3c':'');
    const x=r*(noise()*2-1),z=r*(noise()*2-1),u=.46+noise()*2.06;
    c.beginPath();c.ellipse(x,z,u*1.53,u,.41*noise(),0,tau);c.fill();
  }
  groundwork(c,r,minor,random(411+Math.floor(r*31)));
  const shadows=[],walks=[];
  function path(x,z,dx,dz,w){
    walks.push([x,z,dx,dz,w]);
  }
  function contact(x,z,w,d,opacity=.53){
    shadows.push([x,z,w,d,opacity]);
  }
  function pave(){
    for(const [x,z,dx,dz,w] of walks){
      c.save();c.translate(x,z);c.rotate(-Math.atan2(dx,dz));
      const l=Math.hypot(dx,dz);
      c.fillStyle='#806852';c.fillRect(-w/2,0,w,l);
      const n=Math.max(3,Math.round(w/1.47)),h=l/Math.ceil(l/1.06);
      for(let j=0;j<l/h;j++)for(let i=0;i<n;i++){
        const t=w/n;
        c.fillStyle=['#d3c399','#c9b48f','#c1ad8f','#c8b598','#c6b292'][Math.floor(noise()*5)];
        c.fillRect(-w/2+t*i+.033,j*h+.04,t-.057,h-.055);
      }
      c.restore();
    }
    for(const [x,z,w,d,a] of shadows){
      c.save();c.translate(x,z);c.scale(w,d);
      const fill=c.createRadialGradient(0,0,.11,0,0,1);
      fill.addColorStop(0,'rgba(40,32,15,'+a+')');fill.addColorStop(.57,'rgba(33,28,20,'+(a*.72)+')');fill.addColorStop(1,'rgba(33,29,24,0)');
      c.fillStyle=fill;c.fillRect(-1,-1,2,2);c.restore();
    }
    const image=new T.CanvasTexture(canvas);image.colorSpace=T.SRGBColorSpace;image.anisotropy=4;
    const mesh=new T.Mesh(new T.CircleGeometry(r*.998,minor?18:32),
      new T.MeshStandardMaterial({map:image,roughness:.89,name:'Turf and flagstones'}));
    mesh.rotation.x=-pi/2;mesh.position.y=.139;mesh.userData.noShadow=true;g.add(mesh);
  }
  return {contact,path,pave};
}

// Cracks with a pale lip, thin veins of violet glass, and the grass.
function groundwork(c,r,minor,wild){
  const spot=()=>{const a=tau*wild(),d=r*Math.sqrt(wild())*.97;return [d*sin(a),d*cos(a)];};
  const run=(x,z,a,steps,l,bend)=>{const p=[[x,z]];for(let i=0;i<steps;i++){a+=(wild()-.5)*bend;p.push([x+=sin(a)*l,z+=cos(a)*l]);}return p;};
  const draw=(p,style,w,ox=0,oz=0)=>{c.strokeStyle=style;c.lineWidth=w;c.beginPath();p.forEach(([x,z],i)=>i?c.lineTo(x+ox,z+oz):c.moveTo(x+ox,z+oz));c.stroke();};
  c.lineCap=c.lineJoin='round';
  // the bands the wind has left, as in the valley: thin, wavering, all one way
  for(let i=0;i<(minor?150:620);i++){
    const [x,z]=spot(),l=r*(.02+.035*wild()),p=[];
    for(let j=0;j<7;j++){const u=(j-3)*l;p.push([x+.88*u-.48*(u*.02+1.3*sin(u*.35+z*.21)),z+.48*u+.88*1.3*sin(u*.35+x*.17)]);}
    draw(p,['#c2a3bc4a','#2417295c','#9a759555','#2d1d3350','#d6bccb30'][i%5],.10+.30*wild());
  }
  for(let i=0;i<(minor?9:30);i++){
    const [x,z]=spot(),a=tau*wild(),p=run(x,z,a,5+Math.floor(6*wild()),r*.055,1.25),w=minor?.34:.27;
    draw(p,'#a88fbd66',w*.8,.17,.17);draw(p,'#1d1629d0',w);
    if(wild()<.7){const [u,v]=p[2+Math.floor(wild()*2)];draw(run(u,v,a+1.1*(wild()<.5?-1:1),4,r*.04,1),'#1d1629b0',w*.7);}
  }
  for(let i=0;i<(minor?4:12);i++){const [x,z]=spot();draw(run(x,z,tau*wild(),7,r*.06,.8),'#c79be66e',minor?.2:.15);}
  for(let i=0;i<(minor?6:24);i++){
    const [x,z]=spot(),size=r*(.07+.10*wild());
    for(let j=0;j<(minor?80:150);j++){
      const a=tau*wild(),d=size*Math.pow(wild(),.7)*(1+.35*sin(a*3+i)),u=x+d*sin(a)*1.35,v=z+d*cos(a),s=(.35+.75*wild())*(1.15-.6*d/size);
      c.fillStyle=['#5e7a35','#77943f','#4b6a30','#8fa84e','#587040'][j%5]+'b4';
      c.beginPath();c.ellipse(u,v,s*1.2,s*.8,a,0,tau);c.fill();
    }
  }
}

function kit(g,r,minor,stuff){
  const {contact,path,pave}=terrace(g,r,minor);
  const rock=new Relief(g,'Zephyr • loose stone','rock',{roughness:.89});
  const crag=new IslandStone(stuff.noise,stuff.time,random(903+Math.floor(r*47)));
  const mass=new Relief(g,'Zephyr • porticoes and tile','plain2',{roughness:.73,side:T.DoubleSide});
  const fine=new Relief(g,'Zephyr • joinery and gilding','',{roughness:.64,side:T.DoubleSide},false);
  const plants=new Relief(g,'Zephyr • wind-bent foliage','',{roughness:.97});
  const lights=new Relief(g,'Zephyr • gallery lamps','',{roughness:.57,emissive:0xffac50,emissiveIntensity:1.08},false);
  const mount=()=>{
    pave();crag.mount(g,'Zephyr • hanging porphyry');rock.mount();mass.mount();plants.mount();lights.mount();
    const little=fine.mount();
    if(little)little.userData.zephyrDetail=true;
  };
  return {rock,crag,mass,fine,plants,lights,mount,contact,path};
}
function frame(x,y,z,angle=0){
  const co=cos(angle),sn=sin(angle);
  const p=(u,v,w)=>[x+u*co+w*sn,y+v,z+w*co-u*sn];
  const box=(m,c,u,v,w,a,b,d,rx=0,rz=0)=>m.block(c,...p(u,v,w),a,b,d,orient(angle,rx,rz));
  const beam=(m,c,a,b,r,n=5)=>m.rod(c,p(...a),p(...b),r,n);
  return {p,box,beam};
}
function cliff(k,r,rnd,minor){
  const {crag,plants}=k, n=minor?17:32, rings=[];
  // The irregular vertical ribs line up from the turf to the pointed base.
  const seed=Array.from({length:n},()=>rnd());
  for(const [row,[yr,rr]] of [[0,.997,.96],[-.1,1,.88],[-.28,.96,.89],
    [-.58,.88,.77],[-.74,.73,.69],[-1,.65,.75],[-1.16,.48,.57],[-1.43,.31,.52],[-1.67,.13,.45],[-1.84,.008,.34]].entries()){
    const rim=[];
    for(let i=0;i<n;i++){
      const a=tau*(i+(rnd()-.5)*.26)/n, u=seed[i]-.42;
      const width=r*rr*(1+u*(row===0?.045:.19)+(rnd()-.5)*.07);
      rim.push([width*sin(a)+r*yr*.067,r*(yr+(row?(rnd()-.5)*.15:0)),width*cos(a)+r*yr*.054]);
    }
    if(row)for(let i=0;i<n;i++)rnd();   // the houses and trees after this go on by the same numbers
    if(!row)for(const [l,h] of [[.93,.10],[.996,.07]])rings.push(rim.map((_,i)=>[r*l*sin(tau*i/n),h,r*l*cos(tau*i/n)]));
    rings.push(rim);
  }
  crag.body(rings,minor?34:72,minor?15:22);
  // Buttresses and tooth-like spurs below the lip.
  for(let i=0;i<n*2;i++){
    const a=(i+rnd())*pi/n,h=rnd(),rad=r*(.94-.38*h),l=r*(.065+.094*rnd());
    const long=l*(1.21+1.43*rnd()),tip=rnd()*.45,roll=rnd()*.41-.205;
    crag.fang(rad*sin(a)-h*.09*r,-(.16+h)*r,rad*cos(a)-h*.07*r,l*.86,long,[-long*(tip*sin(a)+roll*cos(a)),-long*(tip*cos(a)-roll*sin(a))],.72+.42*(1-h));
  }
  for(let j=0;j<Math.round(n*.58);j++){
    const a=(j+rnd())*2.4,l=r*(.064+.13*rnd());
    const y=-r*(1.29+.19*rnd());
    crag.fang(sin(a)*r*.29-r*.09,y,cos(a)*r*.35-r*.08,l,l*(1.7+rnd()*1.65),[0,0],.66);
  }
  // Seams of ground cover follow the edge, in clumps with bare stone between.
  const phase=r*2.7,green=a=>sin(a*3+phase)+.7*sin(a*7-phase)>.12;
  for(let i=0;i<n*2;i++){
    const a=tau*(i+rnd()*.41)/(n*2),sn=sin(a),cs=cos(a);
    if(!minor&&Math.abs(sn)<.17&&cs>.7)continue;
    const s=r*(.037+.05*rnd());
    const grown=green(a);
    if(grown)plants.put(bush,leaves[1+i%4],sn*r*.947,.11,cs*r*.947,s*.88,s*(.27+.27*rnd()),s*.67,0,a);
    // Trailing sprays and sparse white flowers break up the edge of each rock.
    if(!minor)for(let j=0;j<3;j++){
      const h=a+(j-1)*.046,dx=sin(h)*r*.963,dz=cos(h)*r*.963;
      const size=s*(.224+rnd()*.29),leaf=leaves[2+Math.floor(rnd()*3)];
      if(!grown)continue;
      k.fine.put(bush,leaf,dx,.34+size*.49,dz,size*1.31,size*.81,size*1.06,.56,j);
      if((i+j)%3===1)k.fine.gem(i%2?0xffdc6d:0xfff7d2,dx,.43+size*1.21,dz,.18,.26,.18);
    }
    if(i%2)continue;
    const L=r*(.11+.46*rnd());
    for(let j=0;j<6;j++){
      const t=j/6,rad=r*(1.012-.05*t),ang=a+.023*sin(t*7+a);
      const w=(.68+.55*rnd())*(1-t*.73)*s*.39;
      if(!grown||i%4)continue;
      plants.put(bush,leaves[(i+j)%4],sin(ang)*rad,-L*t-.33,cos(ang)*rad,w,L*.153,w*.92,0,ang,.12);
      if(!minor){
        const edge=rad+.55;
        const v=ang+.028*sin(i+j);
        k.fine.put(bush,leaves[(i+j+1)%5],sin(v)*edge,-L*t-.86,cos(v)*edge,w*.8,w*.83,w*.89,0,j);
      }
    }
  }
}
function windTree(k,x,y,z,s,rnd){
  const {mass,plants}=k;
  k.contact(x-.54*s,z,s*2.9,s*2.23,.53);
  const point=(a,b,c)=>[x+a*s,y+b*s,z+c*s];
  const root=point(0,0,0),elbow=point(-.45,1.03,.04),crown=point(.62,2.39,0);
  mass.rod(walnut,root,elbow,.31*s,7);
  mass.rod(walnut,elbow,crown,.218*s,6);
  for(let j=0;j<5;j++){
    const a=j*2.4,dx=.82+sin(a)*1.22,dz=cos(a)*1.095,h=2.81+.79*rnd();
    const tip=point(dx,h,dz);
    mass.rod(walnut,j===0?elbow:crown,tip,.122*s);
    for(let q=0;q<3;q++){
      const w=s*(1.03+rnd()*.86)*(1-.13*q);
      plants.put(sprayLeaves,leaves[1+(j+q)%4],...point(dx+.49*q,h+.125*q,dz+.42*(rnd()-.5)),w*1.17,w*(.42+.13*rnd()),w*.82,0,rnd(),.17);
    }
  }
}
function cypress(k,x,y,z,h){
  k.mass.drum(walnut,x,y+h*.28,z,h*.045,h*.57,5);
  k.plants.put(bush,0x25482e,x,y+h*.59,z,h*.16,h*.52,h*.16);
  k.plants.put(bush,0x486336,x,y+h*.84,z,h*.113,h*.4,h*.107);
}
function flag(k,x,y,z,dx=3,dy=.81,col=red){
  const {mass,fine}=k;
  mass.drum(bronze,x,y-dy*1.8,z,dy*.079,dy*4.21,6);
  fine.gem(gold,x,y+dy*.43,z,dy*.17,dy*.32,dy*.17);
  let a=[x,y,z],b=[x,y-dy,z];
  for(let i=1;i<=5;i++){
    const t=i/5,u=[x+t*dx,y+dy*(.19*sin(7*t)+.19*t),z+.43*sin(t*5.88)*dy];
    const v=[u[0],u[1]-dy*(1-t*.69),u[2]-.04];
    quad(mass,col,a,b,v,u);a=u;b=v;
  }
}
function arch(k,x,y,z,angle,width,height,depth,lit=false){
  const {p,box}=frame(x,y,z,angle),{mass,fine,lights}=k;
  const r=width*.5,base=height-r;
  box(mass,shadow,0,base/2,0,width,base,.13);
  for(let i=0;i<10;i++){
    const a=pi*i/10,b=pi*(i+1)/10;
    face(mass,shadow,p(0,base,.07),p(r*cos(a),base+r*sin(a),.07),p(r*cos(b),base+r*sin(b),.07));
    box(mass,i%3?stone:sun,cos((a+b)*.5)*r*1.11,base+sin((a+b)*.5)*r*1.11,.16,r*.383,.266*r,depth,0,(a+b)/2-pi/2);
  }
  for(const d of signs){
    box(mass,stone,d*r*1.11,base*.5,.17,.32*r,base+.1,depth);
    box(fine,ash,d*r*1.11,base,.21,.5*r,.18*r,depth+.18);
    box(fine,bronze,d*r*.41,base*.52,.105,.078,base,.12);
    if(lit)box(lights,0xe39949,d*r*.67,base*.69,.144,.12*r,base*.58,.21);
  }
}
function column(k,x,y,z,r,h,broken=false){
  const {mass,fine}=k;
  k.contact(x,z,3.78*r,2.97*r,.64);
  mass.block(stone,x,y+.29*r,z,r*3.12,.63*r,r*3.12);
  mass.drum(ash,x,y+.71*r,z,r*1.38,r*.33,12);
  mass.drum(sun,x,y+.94*r,z,r*1.17,r*.24,14);
  const height=h-r*1.67;
  mass.put(new T.CylinderGeometry(.86,1,1,12),stone,x,y+r+height*.5,z,r,height,r);
  for(let i=0;i<10;i++){
    const a=i*pi/5;
    fine.rod(i%2?sun:0xf1dcae,[x+r*.967*sin(a),y+r,z+r*.967*cos(a)],
      [x+r*.823*sin(a),y+h-.69*r,z+r*.823*cos(a)],.168*r,5);
  }
  if(broken){
    mass.put(boulder,0xc3ad91,x,y+h-.64*r,z,.86*r,.69*r,.85*r,.17,.5,.36);
    return;
  }
  for(const [u,w] of [[-.63,.93],[-.42,1.17],[-.15,1.35]])mass.drum(u===-.42?bronze:sun,x,y+h+u*r,z,w*r,.26*r,14);
  mass.block(stone,x,y+h+.16*r,z,r*2.67,.36*r,r*2.67);
}
function street(k,x,z,dx,dz,w,y=.11){
  const d=Math.hypot(dx,dz),a=Math.atan2(dx,dz);
  const {box}=frame(x+dx*.5,y,z+dz*.5,a);
  k.path(x,z,dx,dz,w);
  for(const s of signs)box(k.fine,sun,s*w*.48,.093,0,.16,.136,d);
}

function house(k,x,z,w,h,d,angle,i,y=.056){
  const {mass,fine,lights}=k, {p,box,beam}=frame(x,y,z,angle);
  k.contact(x-.61,z+.44,w*.94,d*.98,.74);
  const pigment=[teal,0xb9542c,0x284f62,0x378181,0x88412b][i%5];
  // Plaster, a timber floor band, painted shutters, terracotta and copper hips.
  box(mass,i%3?stone:0xe1c298,0,h*.5,0,w,h,d);
  box(mass,ash,0,.36,0,w+.34,.64,d+.33);
  for(const b of [.48,.965])box(mass,walnut,0,b*h,0,w+.28,.24,d+.26);
  for(const s of signs){
    for(const t of signs)box(fine,walnut,w*.49*s,h*.52,t*d*.499,.21,h*.957,.21);
    for(let j=-1;j<=1;j++){
      const px=j*w*.308,bz=s*(d*.5+.049);
      for(const row of [0,1]){
        const entry=row===0&&!j;
        const mid=entry?h*.22:(row?.735:.28)*h;
        box(mass,entry?walnut:midnight,px,mid,bz,entry?.215*w:.152*w,h*(entry?.44:.24),.15);
        if(entry)box(fine,oak,px,mid,bz+s*.085,w*.173,h*.387,.09);
        if(row) {
          box(fine,walnut,px,h*.6,bz,w*.222,.12,.57);
          if((i+j)%3===0)box(lights,0xfabf72,px,mid,bz+s*.083,w*.112,h*.18,.12);
          else box(fine,ochre,px,mid,bz+s*.083,.084,h*.23,.083);
        }
      }
    }
    for(const u of [-.23,.23])box(mass,midnight,s*(w*.5+.042),.735*h,u*d,.144,h*.24,.19*d);
  }
  const a=w*.59,b=d*.606,t=Math.max(.19,(a-b)*.82),rise=h+.31*w;
  for(const s of signs){
    const A=p(-a,h,s*b),B=p(a,h,s*b),C=p(t,rise,0),D=p(-t,rise,0);
    quad(mass,pigment,A,B,C,D);
    face(mass,shade(pigment,.84),p(s*a,h,-b),p(s*a,h,b),p(s*t,rise,0));
    beam(fine,bronze,[s*a,h,-b],[s*t,rise,0],.087);
    beam(fine,bronze,[s*a,h,b],[s*t,rise,0],.087);
    box(mass,walnut,0,h-.095,s*b,2*a,.26,.34);
    box(mass,walnut,s*a,h-.095,0,.28,.26,2*b);
    for(let j=1;j<=4;j++){
      const f=j/5;
      const lx=a*(1-f)+t*f;
      beam(fine,shade(pigment,.65),[-lx,h+(rise-h)*f+.022,s*b*(1-f)],[lx,h+(rise-h)*f+.022,s*b*(1-f)],.052,4);
    }
  }
  beam(fine,bronze,[-t-.16,rise,0],[t+.16,rise,0],.12);
  if(i%4!==3) {
    const cl=i%2?teal:red;
    box(mass,cl,0,h*.47,d*.5+.57,w*.57,.192,1.31,.263);
    for(const s of signs)box(fine,bronze,s*w*.247,h*.226,d*.5+1.04,.1,h*.443,.1);
  }
  for(const dx of [-w*.308,w*.308]){
    box(fine,copper,dx,h*.628,d*.5+.41,w*.21,.196,.352);
    for(const v of [-.366,.23])k.fine.put(bush,v<0?leaves[2]:0xeeb97a,...p(dx+v,h*.655+.1,d*.5+.42),.31,.233,.214);
  }
  if(i%3===0){box(mass,stone,w*.21,rise-.26,-d*.227,.73,1.91,.83);box(fine,walnut,w*.21,rise+.79,-d*.227,.95,.24,.95);}
}
function rotunda(k,x,z,s,i=0){
  const {mass,fine,lights}=k;
  k.contact(x,z,5.5*s,4.74*s,.61);
  const tiers=i%3===2?1:2;
  for(let j=0;j<tiers;j++){
    const y=j*4.7*s;
    mass.drum(walnut,x,y+.24*s,z,3.6*s,.5*s,14);
    mass.drum(stone,x,y+2.12*s,z,2.55*s,3.5*s,14);
    const r=(j===tiers-1?3.65:3.52)*s;
    mass.drum(gold,x,y+3.87*s,z,r,.18*s,14);
    mass.put(roofCone,j===tiers-1?teal:copper,x,y+4.62*s,z,r,1.54*s,r);
    for(let t=0;t<14;t++){
      const a=(t+.5)*tau/14;
      const {p,box}=frame(x,y,z,a);
      box(mass,midnight,0,2.22*s,2.53*s,.58*s,1.82*s,.12*s);
      if((t+i+j)%4===0)box(lights,0xffc274,0,2.22*s,2.605*s,.4*s,1.24*s,.07*s);
      box(fine,walnut,.56*s,2.19*s,2.75*s,.146*s,3.35*s,.176*s);
      box(fine,bronze,0,1.13*s,3.43*s,.096*s,1.46*s,.13*s);
      fine.rod(gold,p(0,1.75*s,3.43*s),[x+sin(a+tau/14)*3.43*s,y+1.75*s,z+cos(a+tau/14)*3.43*s],.079*s);
      if(t%2===0)fine.rod(bronze,p(0,3.95*s,r),p(0,5.41*s,0),.075*s);
    }
  }
  flag(k,x,(tiers*4.7+3.61)*s,z,4.66*s,.89*s,red);
}
function shrine(k,x,z,w,h,d,count=5){
  k.contact(x-1,z,w*.89,d*.947,.58);
  const {mass,fine}=k,r=w/(count*4.67),rise=h+w*.156;
  for(let i=0;i<3;i++)mass.block(i%2?ash:stone,x,.266+i*.421,z,w+3.16-i*.84,.52,d+3.69-i*.82);
  mass.block(stone,x,h*.438+1.25,z-d*.18,w*.78,h*.84,d*.6);
  for(const i of signs)mass.block(midnight,x+i*.22*w,h*.439+1.42,z+d*.136,w*.171,h*.7,.36);
  for(let j=0;j<count;j++)column(k,x+(j/(count-1)-.5)*w*.915,1.29,z+d*.415,r,h);
  for(const side of signs)for(let j=0;j<3;j++)column(k,x+side*w*.4575,1.29,z+d*(.12-j*.29),r,h);
  mass.block(sun,x,h+1.62,z,w*1.11,.98,d*1.12);
  fine.block(ochre,x,h+2.03,z,w*1.14,.31,d*1.15);
  const roof=frame(x,h+2.2,z);
  for(const side of signs){
    const a=w*.584*side,b=d*.628;
    roof.box(mass,teal,a*.5,(rise-h)*.5,0,Math.hypot(a,rise-h),.53,2*b,0,-side*Math.atan2(rise-h,Math.abs(a)));
    roof.box(fine,bronze,a,.05,0,.46,.42,2*b);
    face(mass,stone,roof.p(-Math.abs(a),0,b*.9*side),roof.p(Math.abs(a),0,b*.9*side),roof.p(0,rise-h,b*.9*side));
    roof.box(fine,gold,0,(rise-h)*.33,side*b*.928,1.12,1.12,.19,0,.7854);
    for(let j=0;j<4;j++)roof.beam(fine,copper,[0,rise-h+.306,b*(.95-.62*j)],[a,.306,b*(.95-.62*j)],.077);
  }
  roof.box(fine,gold,0,rise-h+.29,0,.39,.38,d*1.29);
}
function tent(k,x,z,r,tone){
  k.contact(x-.34,z,r*1.34,r*1.14,.64);
  const {mass,fine}=k;
  for(let j=0;j<10;j++){
    const a=tau*j/10,b=a+tau/10;
    const A=[x+r*sin(a),r*.96,z+r*cos(a)],B=[x+r*sin(b),r*.96,z+r*cos(b)],C=[x,r*1.58,z];
    face(mass,j%2?tone:shade(tone,1.25),A,B,C);
    fine.rod(gold,A,B,.074);fine.rod(ochre,A,C,.047);
    if(j%2)fine.rod(walnut,A,[A[0],0,A[2]],.067);
  }
  mass.drum(oak,x,.52,z,r*.63,1.2,10);
  fine.gem(gold,x,1.58*r+.21,z,.22,.46,.22);
}
// Stone arch bridges across the reservoir. A slim rail leaves the river visible.
function footbridge(k,x,z,w,d){
  const {mass,fine}=k;
  k.contact(x,z,w*.84,d*1.14,.5);
  for(let i=0;i<11;i++){
    const t=i/10-.5,y=2.63-8.42*t*t;
    mass.block(stone,x+t*w,y,z,w*.107,.71,d,0,0,Math.atan2(-16.84*t,w));
    for(const s of signs){
      const edge=z+s*d*.486;
      fine.block(ash,x+t*w,y-.33,edge,w*.106,.32,.46,0,0,Math.atan2(-16.84*t,w));
      if(!(i%2))fine.drum(ochre,x+t*w,y+1.02,edge,.136,1.68,6);
      if(i<10)fine.rod(stone,[x+t*w,y+1.84,edge],[x+(t+.1)*w,4.47-8.42*(t+.1)*(t+.1),edge],.112);
    }
  }
}
function feastBridge(k,x0,x1,z){
  const {mass,fine,lights}=k, span=x1-x0,x=(x0+x1)*.5;
  mass.block(oak,x,-.22,z,span,.98,7.42);
  const n=Math.round(span/1.37);
  for(let i=0;i<n;i++)fine.block(i%2?0x9c6f46:0xb38b5d,x0+(i+.5)*span/n,.29,z,span/n-.05,.11,7.5);
  for(const s of signs){
    const edge=z+s*3.56;
    mass.block(walnut,x,-.97,edge,span,.93,.59);
    fine.block(ochre,x,1.58,edge,span,.19,.22);
    for(let j=0;j<=n;j++){
      const px=x0+j*span/n,y=-1.3-sin(j*pi/n)*3.63;
      fine.block(walnut,px,.88,edge,.17,1.63,.23);
      if(j<n){
        const to=x0+(j+1)*span/n,y2=-1.3-sin((j+1)*pi/n)*3.63;
        if(j%2===0)fine.rod(oak,[px,y,edge],[px,-.92,edge],.173);
        mass.rod(walnut,[px,y,edge],[to,y2,edge],.308);
        fine.rod(oak,[px,j%2?-1.18:y,edge],[to,j%2?y2:-1.18,edge],.141);
      }
      if(j%4===0){
        mass.block(walnut,px,3.15,edge,.24,6.08,.24);
        lights.drum(0xffcc69,px,2.12,edge,.32,.59,6);
        flag(k,px,6.1,edge,3.14,.83,j%8?cinnabar:teal);
      }
    }
    for(const side of signs)mass.rod(walnut,[x+side*span*.54,-11,edge],[x+side*span*.218,-4.11,edge],.45);
    mass.block(walnut,x,.87,z+s*1.5,span*.9,.33,.61);
    for(let j=0;j<n-2;j++){
      const px=x0+(j+1.5)*span/n;
      fine.drum(j%3?teal:gold,px,1.53,z+s*.61,.244,.091,7);
      if(j%2)fine.block(walnut,px,.57,z+s*1.5,.27,.76,.59);
    }
  }
  mass.block(sun,x,1.27,z,span*.89,.38,1.89);
  mass.block(red,x,1.486,z,span*.894,.067,.69);
  for(let j=-4;j<=4;j++){
    fine.block(walnut,x+j*span*.102,.73,z,.23,.94,1.43);
    fine.put(bush,j%3?gold:leaves[3],x+j*span*.102,1.656,z,.4,.28,.46);
  }
}

function spillway(k,g,r,width,drop,anim,angle=0){
  const {mass,fine}=k,{p,box}=frame(0,0,0,angle);
  const path=[[-.64*r,.179,.34],[-.58*r,.18,1.78],[-.43*r,.18,2.05],[-.315*r,.18,1.84],
    [-.214*r,.18,1.2],[-.15*r,.18,1],[r*.98,.18,1],[r+.73,.14,1.03],[r+1.67,-.17,1.07],
    [r+2.47,-.78,1.075],[r+3.1,-1.91,1.03],[r+3.6,-3.59,.983]];
  for(let i=1;i<=24;i++){
    const f=i/24;
    path.push([r+3.6+drop*.105*Math.sqrt(f),-3.59-(drop-3.59)*f,1-.35*f+.67*f*f]);
  }
  // On the high island, end the headwater in front of the colonnade.
  if(r<25)for(let i=0;i<6;i++)path[i][0]=path[i][0]*.35+1.3;
  const v=[],uv=[],ix=[];
  for(let i=0;i<path.length;i++){
    const [z,y,w]=path[i],u=Math.max(0,-y/drop);
    for(let j=0;j<=9;j++){
      const x=j/9-.5;
      v.push(...p(x*w*width+u*u*drop*.11,y,z+sin(j*1.74)*(.31*u+.05)));
      uv.push(j/9,((z-r)-y)*.083);
      if(i&&j){const a=i*10+j;ix.push(a-11,a-1,a,a-11,a,a-10);}
    }
  }
  const mesh=new T.BufferGeometry();
  mesh.setAttribute('position',new T.Float32BufferAttribute(v,3));
  mesh.setAttribute('uv',new T.Float32BufferAttribute(uv,2));mesh.setIndex(ix);
  const mat=new T.ShaderMaterial({
    uniforms:{t:{value:0},tail:{value:(drop*1.105+3.6)*.083}},
    side:T.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 v; uniform float t,tail;
      void main(){
        v=uv;
        vec3 p=position;
        float f=max(0.,v.y/tail);
        p.x+=f*f*3.7*sin(t*1.52-3.8*f)+.16*f*cos(v.x*12.+v.y*3.-t*3.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 v; uniform float t,tail;
      float hash(vec2 p){ vec3 v3=fract(vec3(p.xyx)*vec3(.121,.107,.13)); v3+=dot(v3,v3.yzx+31.71); return fract((v3.x+v3.y)*v3.z); }
      float n(vec2 p){
        vec2 a=floor(p),b=fract(p); b=b*b*(3.-2.*b);
        return mix(mix(hash(a),hash(a+vec2(1.,0.)),b.x),mix(hash(a+vec2(0.,1.)),hash(a+1.),b.x),b.y);
      }
      void main(){
        float edge=abs(v.x*2.-1.);
        float f=smoothstep(-.15,.25,v.y);
        float d=max(0.,v.y/tail);
        float u=v.y<0. ? v.y : 2.4*(sqrt(1.+1.55*v.y)-1.);
        float adv=u-t*.65;
        float x=v.x+.031*n(vec2(v.x*13.,adv*1.6));
        float a=n(vec2(x*mix(10.,26.,f),adv*mix(9.,2.,f)));
        float b=n(vec2(x*39.+a*.53,adv*mix(29.,3.4,f)));
        float foam=smoothstep(.72,.925,a*.61+b*.46+pow(edge,9.)*.18);
        float lip=1.-smoothstep(.02,.21,abs(v.y-.094));
        vec3 lake=mix(vec3(.017,.17,.23),vec3(.107,.566,.62),.22+.57*a+.2*b);
        vec3 mist=mix(vec3(.086,.37,.48),vec3(.62,.898,.938),.21+.61*a+.23*b);
        vec3 water=mix(lake,mist,f);
        water=mix(water,vec3(.96,1.07,1.1),clamp(.23*lip+.77*foam*(.76+.24*f),0.,1.));
        float dissolve=1.-smoothstep(.33,1.,d+.22*(b-.4));
        float fadeEdge=1.-smoothstep(.61,1.,edge)*(.27+.7*d);
        gl_FragColor=vec4(water,(.99-f*.129)*dissolve*fadeEdge);
      }`
  });
  mat.forceSinglePass=true;
  const river=new T.Mesh(mesh,mat);
  river.name='Reservoir and windblown spillway';river.userData.keepSep=true;river.userData.noShadow=true;
  g.add(river);anim.push(t=>{river.material.uniforms.t.value=t;});
  for(const d of signs){
    box(mass,stone,d*(width/2+.21),.36,(path[5][0]+r)*.5,.69,.56,r-path[5][0]+.24);
    box(mass,ash,d*(width/2+.44),-.91,r-.21,1.62,3.44,2.14);
    box(fine,sun,d*(width/2+.44),.92,r-.22,1.78,.39,2.26);
    for(let j=0;j<5;j++){
      const a=width*.5+.33,b=r*(.284+j*.175);
      box(mass,sun,d*a,.75,b,.86,1.35,.91);
      box(fine,bronze,d*a,1.37,b,1.03,.19,1.03);
      fine.gem(gold,...p(d*a,1.88,b),.42,.63,.42);
    }
    for(let j=0;j<5;j++){
      const [u,h,v]=path[j],[u1,h1,v1]=path[j+1];
      const a=p(d*(.5*width*v+.2),h+.19,u),b=p(d*(.5*width*v1+.2),h1+.19,u1);
      mass.rod(stone,a,b,.46,6);
    }
  }
  mass.rod(stone,p(-width*.22,.3,path[0][0]),p(width*.22,.3,path[0][0]),.48);
}

function gallery(k,r,a,y,bays){
  const {mass,fine,lights}=k;
  const z=r*(y<-17?.922:.977);
  const {p,box,beam}=frame(z*sin(a),y,z*cos(a),a);
  const w=bays*5.36;
  box(mass,ash,0,3.88,-2.9,w+.99,7.9,8.4);
  box(mass,stone,0,7.95,-1.37,w+2,.45,6.1);
  box(mass,walnut,0,-.365,2.64,w+2,.87,9.7);
  box(mass,walnut,0,-.94,6.92,w+2,.73,.85);
  for(let i=0;i<=bays;i++){
    const u=(i-bays*.5)*5.36;
    if(i<bays){
      const b=p(u+2.68,0,1.59);
      arch(k,b[0],b[1],b[2],a,4.04,6.44,.867,true);
      for(const j of signs)box(fine,walnut,u+2.68+j*.77,2.4,1.76,.145,4.6,.26);
    }
    box(mass,stone,u,3.78,1.72,.9,7.5,.84);
    box(fine,sun,u,5.01,1.9,1.18,.67,.99);
    box(lights,gold,u,3.86,2.35,.371,.88,.41);
    box(fine,bronze,u,4.46,2.35,.5,.38,.53);
    beam(mass,walnut,[u,-.76,6.82],[u,-13.82,-14.86],.34);
    beam(mass,walnut,[u,-.71,3.88],[u,-13.82,-14.86],.286);
    box(mass,walnut,u,-.73,2.59,.59,.67,10.62);
  }
  for(let j=0;j<14;j++)box(fine,shade(oak,.86+.07*(j%4)),0,.145,1.37+j*.446,w+1.9,.17,.42);
  for(let j=0;j<=bays*5;j++){
    const px=(j/(bays*5)-.5)*(w+1.71);
    if(Math.abs(px)<2.17)continue;
    box(fine,bronze,px,.943,7.24,.16,1.62,.16);
    if(j<bays*5)box(fine,gold,px+.55,1.68,7.24,1.15,.136,.15);
  }
  for(const d of signs){
    const x=d*(w*.5-.73);
    box(mass,walnut,x,3.67,6.56,.45,7.24,.54);
    beam(mass,walnut,[x,6.8,6.5],[x+d*.63,8.61,11.62],.21);
    beam(fine,bronze,[x,3.32,6.62],[x+d*.56,8,10.58],.14);
    const len=d>0?5.64:8.68;
    beam(fine,walnut,[x+d*.63,8.74,11.62],[x+d*.63,8.74-len,11.62],.074);
    box(mass,oak,x+d*.63,8.46-len,11.62,1.58,1.43,1.69);
    for(const side of signs)box(fine,bronze,x+d*.63+side*.49,8.46-len,11.62,.152,1.57,1.78);
    box(mass,d===1?teal:red,x-d*1.77,5.18,3.65,4.32,.2,3.88,.27);
    for(let j=0;j<4;j++){
      box(mass,oak,x-d*(j%2*1.36+.44),.86+Math.floor(j/2)*1.26,4.48,1.31,1.24,1.31);
      box(fine,bronze,x-d*(j%2*1.36+.44),.86+Math.floor(j/2)*1.26,4.48,.29,1.37,1.47);
    }
  }
}
// Curved planked hull, billowing canvas, gold gunwales and a wind sigil.
function skyship(parent,x,y,z,length,heading,phase,anim){
  const g=new T.Group();parent.add(g);g.name='Zephyr • wind cutter';
  g.scale.setScalar(length/17);
  const h=new Relief(g,'Cedar hull and sailcloth','',{side:T.DoubleSide,roughness:.65},false);
  const hull=(f,d,v)=>[f*8.5,1.56*f*f-2.68*v,d*(.14+2.1*(1-f*f))*(1-v*.88)];
  for(let i=0;i<16;i++){
    const a=i/8-1,b=(i+1)/8-1;
    quad(h,oak,hull(a,-1,0),hull(a,1,0),hull(b,1,0),hull(b,-1,0));
    for(const d of signs){
      for(const [u,v,c] of [[0,.31,walnut],[.31,.52,0x493026],[.52,1,0x332726]])
        quad(h,c,hull(a,d,u),hull(b,d,u),hull(b,d,v),hull(a,d,v));
      for(const v of [0,.51])h.rod(v===0?gold:bronze,hull(a,d,v),hull(b,d,v),v===0?.113:.073);
      if(i%2===0){
        h.rod(walnut,hull(a,d,0),hull(a,d,1),.084);
        const u=hull(a,d,0);h.drum(bronze,u[0],u[1]+.43,u[2],.077,.99,5);
        h.gem(gold,u[0],u[1]-.38,u[2],.155,.171,.155);
      }
    }
  }
  h.block(walnut,6.27,1.56,0,3.36,1.44,3.02);
  h.block(teal,6.28,2.39,0,3.89,.31,3.38,0,0,.067);
  for(const d of signs)for(let j=0;j<3;j++)h.block(gold,5.37+j*.96,1.74,d*1.53,.57,.62,.093);
  h.rod(oak,[-11.45,2.69,0],[-4,.27,0],.16);
  h.rod(walnut,[-2,.06,0],[-1.05,12.34,0],.163);
  h.rod(walnut,[3.37,.09,0],[3.81,9.2,0],.132);
  for(const [a,b] of [[[-11.45,2.69,0],[-1.14,11.8,0]],[[-1.12,11.8,0],[3.8,9.18,0]],[[3.8,9.18,0],[7.75,1.74,0]]])h.rod(oak,a,b,.05,4);
  for(const d of signs)for(const u of [-3.3,.52])h.rod(walnut,hull(u/8.5,d,0),[-1.39,9.4,0],.046,4);
  for(const [x0,w,y0,y1,lean] of [[-1.75,6.28,1.46,10.88,1.03],[3.38,3.58,2.1,8.21,.61],[-9.63,6.7,2.23,9.92,7.03]]){
    const sail=(u,v)=>[x0+w*u*(1-v*.91)+lean*v,y0+(y1-y0)*v+.77*u,.21+sin(u*pi)*(.46+sin(v*pi)*.68)];
    for(let j=0;j<7;j++)for(let i=0;i<5;i++){
      quad(h,j===0?red:(i+j)%2?0xffedc4:0xf9deb3,sail(i/5,j/7),sail((i+1)/5,j/7),sail((i+1)/5,(j+1)/7),sail(i/5,(j+1)/7));
    }
    h.rod(walnut,sail(0,0),sail(1,0),.106);
    h.rod(bronze,sail(0,0),sail(0,1),.053,4);
    if(w>5){
      for(let i=0;i<18;i++){
        const q=n=>{const a=n*.464,b=n/18;const a0=sail(.44+cos(a)*.286*b,.424+sin(a)*.174*b);a0[2]+=.158;return a0;};
        h.rod(teal,q(i),q(i+1),.09,5);
      }
    }
  }
  quad(h,red,[-1.05,12.34,0],[1.43,12.72,-.28],[2.97,12.31,-.19],[-1.04,11.4,0]);
  h.mount();g.position.set(x,y,z);
  anim.push(t=>{
    const a=t*.42+phase;
    g.position.set(x+2.44*sin(a*.43),y+.76*sin(a),z+1.31*cos(a*.61));
    g.rotation.set(.026*sin(.68*a),heading+.063*sin(a*.57),.041*cos(a),'YXZ');
  });
}


// Stone stair on timber outriggers, curving up and away from the jetty.
// Every tread shares one support line with the next.
function cliffStair(k,r,a,y,bays,d) {
  const {fine,mass}=k,w=bays*5.36,steps=Math.round(-y/.584);
  const start=a+d*Math.asin((w*.5+.83)/(r+3.9));
  const point=(u,b=0,h=0)=>{
    const ay=start+d*u*1.13*(-y)/r;
    const rad=r+(1-u)*4.55-u*.86+b;
    return [rad*sin(ay),y*(1-u)+h,rad*cos(ay)];
  };
  for(let j=0;j<steps;j++){
    const u=(j+.5)/steps,angle=start+d*u*1.13*(-y)/r;
    mass.block(j%3?stone:ash,...point(u,0,-.14),-y*1.52/steps,.78,3.89,0,angle);
    if(j%3===0){
      mass.rod(walnut,point(u,1.68,-.45),point(u,-5.93,-5.84),.213);
      fine.rod(bronze,point(u,1.59),point(u,1.59,1.34),.092);
      fine.rod(gold,point(u,1.59,1.34),point(Math.min(1,u+3/steps),1.59,1.34),.088,5);
    }
  }
}
function ornamentalArcade(k){
  const {mass,fine}=k;
  for(let j=0;j<4;j++)column(k,(j-1.5)*6.34,0,-8.88,1.54,18.39,j===3);
  mass.block(stone,-3.17,19.56,-8.88,17.42,1.55,4.28);
  fine.block(ochre,-3.17,20.35,-8.88,17.78,.293,4.52);
  fine.block(bronze,-3.17,18.94,-6.69,17.6,.21,.24);
  for(let j=0;j<9;j++)fine.block(sun,-10.91+j*1.932,19.74,-6.68,.61,.92,.39);
  for(const d of signs) {
    column(k,11.1*d,0,-.63,1.26,d===1?9.5:6.46,true);
    column(k,9.29*d,0,7.9,1.33,d===1?5.84:11.77,true);
    for(let i=0;i<3;i++){
      k.contact(11*d,-1+3*i,2.4,2,.5);
      k.rock.put(boulder,i%2?ash:ochre,12.2*d,.57,4*i-5,1.64,1.13,1.64,.42,i);
    }
    cypress(k,d*14.71,.01,-6.21,d===1?6.57:5.71);
  }
  mass.drum(ash,-5.89,1.25,4.41,1.165,5.59,12,0,0,1.57);
  for(const x of [-8.24,-3.34])fine.drum(stone,x,1.25,4.41,1.215,.39,12,0,0,1.57);
}

export function zephyrTown(group,anim,mist,camera,renderer,stuff){
  const view=new T.Group();view.name='The Zephyr Columns';view.rotation.y=-1.54;group.add(view);
  const updates=[],rand=random(50315);
  function island(name,x,y,z,r,minor=false,ph=0){
    const g=new T.Group();g.name=name;view.add(g);
    g.position.set(x,y,z);
    const forms=kit(g,r,minor,stuff);
    cliff(forms,r,rand,minor);
    // The bridge and its two abutments all ride the same air current.
    updates.push(t=>{g.position.y=y+sin(t*.34+ph)*(minor?3.56:1.47);});
    return {g,k:forms};
  }
  // The round end of the reservoir sits between the houses, leaving a
  // broad quay on the right. Its open space is sized for a giant's stride.
  {
    const {g,k}=island('Spillway • market town',-37,266,3,40);
    spillway(k,g,40,7.75,104,updates);
    footbridge(k,0,-2.6,13.66,3.71);footbridge(k,0,17.5,13.66,3.04);
    street(k,-32,-2.6,25.6,0,3.82);street(k,-28,17.56,21.43,0,3.41);
    street(k,-19.11,-27.99,0,55,3.26);
    street(k,6.75,-2.63,33.52,0,6.84);street(k,6.73,17.56,12.18,0,3.54);
    street(k,20.97,-22.45,0,43.7,11.45);
    for(const [i,[x,z,angle,w,h]] of [
      [-26.9,-10.65,.16,8,6.83],[-12.91,-11.58,.12,7,7.36],[-12.58,5.38,pi,7.16,6.64],
      [-12.37,12,pi,6.76,5.84],[-26.8,7.8,1.21,7.38,7.73],[-25.87,14.37,1.19,5,5.8],
      [-19,24.34,.15,7.29,7.44],[-10.11,25.62,-.36,6.13,5.4],[-10.7,-27.99,.12,7.75,7.41],
      [.56,-30.26,-.06,8.61,6.32],[11.1,-26.75,-.26,7.92,7.36],[32.52,-10.12,-1.21,6.24,6.4],
      [33.04,6.16,-1.1,6.73,7.1],[20.11,25.71,pi,7.76,6.17]
    ].entries())house(k,x,z,w,h,w*.764,angle,i);
    for(const [i,z] of [-16,-9,5,11,24].entries())tent(k,9.85,z,2.76,i%2?red:teal);
    for(const [i,a] of [-1.52,-1.23,-.93,-.35,.356,.856,2.18].entries()) {
      if(i===2)continue;
      rotunda(k,36.3*sin(a),36.3*cos(a),.85+i%2*.17,i);
    }
    for(let j=0;j<4;j++)column(k,-29+j*4.16,0,-21.57,1.16,14.24);
    k.mass.block(stone,-22.76,14.96,-21.57,16.21,1.21,3.24);
    k.fine.block(ochre,-22.76,15.66,-21.57,16.6,.29,3.56);
    for(const [x,z,s] of [[-21.6,-14.47,1.32],[-31.4,2.24,1.5],[-22.43,19.67,1.16],[-9.9,32.62,1.33],
      [-7.86,-21.61,.85],[6.7,28.1,1.49],[27.1,20.12,1.08],[27.38,-19.69,1.23],[33.12,-6.5,1.28],[-31.41,-17.86,1.38]])
      windTree(k,x,0,z,s,rand);
    for(const x of [-6,3,6])cypress(k,x,0,-35.8,6.31+2.19*rand());
    gallery(k,40,-.627,-14.07,4);gallery(k,40,.71,-19.66,5);
    cliffStair(k,40,-.627,-14.07,4,-1);
    cliffStair(k,40,.71,-19.66,5,1);
    feastBridge(k,37.84,65.17,-3);
    skyship(g,38.75,-21.5,46.98,22,.52,1.64,updates);
    cloudGiant(g,[[17.66,-13.88],[20.87,-18.62],[23.84,-13.62],[23.82,12.42],[20.94,17.53],[17.81,12.83]],16.81,0,1.45,updates);
    k.mount();
  }
  {
    const {g,k}=island('Long Table • temple terrace',55,266,-2,29);
    street(k,-29,4.39,53.8,0,11.83);
    shrine(k,1,-12.49,23.94,10.66,13.03,6);
    for(let j=0;j<4;j++)column(k,-7.4+j*5.06,0,19.12,1.196,11.68);
    k.mass.block(stone,.19,12.44,19.12,18.83,1.12,3.59);
    k.fine.block(ochre,.19,13.06,19.12,19.17,.22,3.81);
    for(const d of signs){
      rotunda(k,d*16.8,14.97,.96,d===1?1:0);
      house(k,d*18.6,-10,6.02,5.53,5.6,-.47*d,d===1?3:1);
      cypress(k,d*14.14,0,-18.7,8.57);
      cypress(k,d*7.2,0,22.3,5.7);
      windTree(k,d*22.66,0,10.63,1.28,rand);
      windTree(k,d*9.33,0,-22.65,1.26,rand);
    }
    gallery(k,29,.06,-12.4,3);
    cliffStair(k,29,.06,-12.4,3,1);
    cloudGiant(g,[[-17,1.13],[14.8,1.13],[20,4.21],[14.8,7.72],[-16.2,7.72],[-20.1,4.3]],17.77,1,3.68,updates);
    k.mount();
  }
  {
    const {g,k}=island('Crown • colonnade',-6,299,-55,18.6,true,1.85);
    ornamentalArcade(k);
    windTree(k,-5.21,0,11.12,1.33,rand);
    windTree(k,13.72,0,2.48,1.54,rand);
    spillway(k,g,18.6,3.36,68,updates,0);
    k.mount();
  }
  {
    const {g,k}=island('Upper village',-62,295,-55,17.6,true,3.16);
    for(let j=-1;j<=1;j++)house(k,j*7.91,-4,6.38,6.5+(j+1)%2*2,5.35,-j*.21,j+1);
    street(k,-12,2.5,23,0,2.8);
    for(let i=0;i<2;i++)house(k,i*6.1-3.24,-11.86,5.12,6.33,4.55,.14,3+i);
    house(k,3.57,8.89,6.18,6.24,5.1,.05,4);
    cypress(k,11.71,0,2,5.5);
    cypress(k,-11.63,0,5.76,6.61);
    rotunda(k,-6.5,9.3,.91,0);windTree(k,11.42,0,7.49,1.11,rand);
    k.mount();
  }
  {
    const {g,k}=island('Wind garden',14,207,44,14.38,true,4.65);
    column(k,-4.9,0,-5,1.14,13.23);column(k,1.59,0,-5,1.14,11.33,true);
    house(k,4.04,3.51,6.89,6.8,5.76,.36,3);
    windTree(k,-5.81,0,4.31,1.21,rand);
    k.mount();
  }
  {
    const {g,k}=island('Outpost',-67,218,44,10.51,true,5.27);
    rotunda(k,1,-3,.91,0);windTree(k,-4.21,0,2.07,.93,rand);cypress(k,4,0,4,4.23);
    k.mount();
  }
  skyship(view,72,294,17,13.4,-.39,3.5,updates);
  // Low clinging cloud banks keep the action visible on the terraces.
  const clouds=mist({n:168,seed:133,arms:4,r0:44,r1:94,y0:158,y1:237,spin:.067,rise:.019,twist:3.6,size:32,alpha:.156,col:[.75,.85,.98]});
  const spray=mist({n:46,seed:77,r0:2,r1:15,y0:222,y1:151,spin:.22,rise:.15,size:17,alpha:.23,col:[.73,.89,.96]});
  spray.position.set(-34,0,50);
  const motes=mist({n:69,seed:51,arms:4,r0:52,r1:94,y0:197,y1:316,spin:.36,rise:.074,twist:3,size:1.94,alpha:.39,col:[.95,.97,1]});
  view.add(clouds,spray,motes);
  const detail=[];view.traverse(o=>{if(o.userData.zephyrDetail)detail.push(o);});
  const center=new T.Vector3(group.position.x,group.position.y+261,group.position.z);
  let close=null;
  anim.push(t=>{
    const distance=camera.position.distanceTo(center);
    const unit=renderer.domElement.height*camera.projectionMatrix.elements[5]*.5;
    const show=distance<(close?1.49:1.32)*unit;
    if(close!==show){for(const o of detail)o.visible=show;close=show;}
    for(const f of updates)f(t);
  });
}
