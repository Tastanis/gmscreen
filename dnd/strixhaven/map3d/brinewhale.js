import {T, Relief, V, PI, TAU, cos,sin,polar,rand,group,detail,mount,glass,spike,tube,beam,unitRock,rock2,cloth,glowTexture} from './prismari-craft.js';
import {arch,pediment,chain,smoke,flecks,lathe} from './prismari-masonry.js';

// Four timber lodges on the two existing hexes. Each front faces down
// the slope. The buried ends disappear into the cliff behind the village.
function lodge(b,x,z,w,d,h){
  const {wood,ice,post,stone,light,bone,fine,height,glow,chimneys}=b;
  const floor=Math.max(height(x,z-d*.28),height(x-w*.45,z),height(x+w*.45,z))+2;
  const base=Math.min(height(x,z+1),height(x-w*.45,z+2),height(x+w*.45,z+2),floor-3)-5;
  const eave=floor+h,peak=eave+h*.79,mid=z-d/2;
  stone.block(0x353746,x,(floor+base)*.5,mid,w+2.86,floor-base,d+.8);
  for(let i=0;i<6;i++){
    const u=x+(i-2.5)*w/6;
    stone.block(i%2?0x404252:0x505465,u,base+(floor-base)*.41,z+.41,w/6-.1,.85*(floor-base),2.87);
  }
  wood.block(0x54332b,x,floor+h*.5,mid,w,h,d);
  pediment(wood,0x553633,x,eave,mid,w,peak-eave,d);
  for(let i=0;i<9;i++)wood.block(i%2?0x5b3730:0x6b4130,x,floor+h*(i+.5)/9,z,w-.09,h/9-.16,.73);
  const ridge=peak+1.13;
  for(const s of [-1,1]){
    const u=x+s*(w*.5-.91);
    post.drum(0x412729,u,floor+h*.48,z+1.22,1.11,h+1.64,7);
    for(let j=0;j<3;j++)fine.drum(0xb07b45,u,floor+h*(.12+j*.38),z+1.22,1.25,.63,8);
    const a=[x,ridge,mid],v=[x+s*(w/2+3.17),eave-1.42,mid];
    beam(wood,0x392733,a,v,2.51,d+6);
    beam(ice,0xcee5fb,[x,ridge+1.04,mid],[v[0],v[1]+1.62,mid],1.87,d+5.16);
    beam(post,0x774235,[x-2*s,ridge+1.77,z+3.08],[v[0],v[1]-.14,z+3.08],1.39,1.32);
    beam(post,0x94654a,[x,eave+.41,z+1.33],[u,eave-1,z+1.33],1.16,1.89);
    post.block(0x684236,u+s*1.72,eave-1.21,mid,2.39,1.86,d+6.84);
    for(let j=0;j<13;j++){
      const q=(j+.8)/13;
      const H=.94+2.9*(.5+.5*sin(q*70+x));
      const Z=z+3-q*(d+6);
      spike(ice,0xa3d4ee,[v[0],eave-.21,Z],[v[0],eave-H-1,Z],.33+H*.14,4);
    }
    const X=x+s*w*.312;
    arch(post,0x381c20,X,floor+2.28,z+.53,3.59,h*.59,.93);
    arch(light,0xffb84b,X,floor+2.75,z+1.09,2.38,h*.51,.38);
    fine.block(0x3b2326,X,floor+h*.42,z+1.32,.26,h*.53,.29);
    fine.block(0x402326,X,floor+h*.47,z+1.32,2.69,.29,.29);
    for(let j=1;j<4;j++)arch(light,0xe59f50,u+1.02*s,floor+3.42,z-j*d/4,2.74,h*.42,.46,0,s*PI/2);
    spike(bone,0xffedd6,[x+s*w*.18,floor+.32,z+2.6],[x+s*w*.132,eave-1.36,z+2.74],.96);
  }
  post.block(0x744837,x,ridge+1.01,mid,2.76,1.56,d+8.42);
  post.block(0x472421,x,floor+5.23,z+.82,6.76,10.81,1.88);
  arch(light,0xf39444,x,floor+.15,z+1.83,4.83,9.33,.35);
  for(let i of [-1,1])fine.block(0x863622,x+i*1.3,floor+3.58,z+2,1.81,7.34,.63);
  post.ring(0x9f693c,x,eave+3.06,z+1.96,2.94,.63,'z',12);
  light.gem(0xffbc5e,x,eave+3.06,z+1.96,2.05,2.34,1.21);
  for(let i=0;i<4;i++)wood.block(i%2?0x5a3835:0x755245,x,floor-.39-i*.91,z+2.1+i*1.5,12.14+i*.57,1.26,2.44);
  b.paths.push([x,floor-2.81,z+6.47]);
  glow(x,floor+5.42,z+2.73,7.71);
  const C=x+w*.23;
  stone.drum(0x484859,C,peak-2,mid,1.87,14,7);
  post.drum(0x7a5342,C,peak+5.18,mid,2.36,1.32,7);
  chimneys.push([C,peak+5.91,mid,24,7.5,0xaaa7ae,0x9693a3]);
}
function mainDoor(b,floor,Z){
  const {stone,ice,post,blue,bone,fine,Vio,height,light,glow}=b;
  const r=rand(343),Y=floor;
  // Cold in the entry, fluke motif on both doors, ice hanging from the
  // stone lintel. The oathpool itself stays inside the mountain.
  stone.block(0x232637,0,Y+20,Z-10,51,68,18);
  arch(stone,0x344053,0,Y-2,Z-3,45.81,60,7.86);
  arch(blue,0x1c3350,0,Y,Z+.97,31,48,.98);
  arch(post,0x7d6962,0,Y,Z+1.14,36,51,3.47,1.99);
  arch(ice,0x79b4d4,0,Y,Z+1.14,39.87,54.43,4.21,1.78);
  arch(Vio,0x7ae6fe,0,Y,Z+1.73,30.31,47.56,.97,.64);
  blue.block(0x84ddf6,0,Y+20,Z+1.98,.87,40.54,.81);
  for(let sd of [-1,1]){
    const x=sd*20.61;
    stone.block(0x3e404e,x,Y+21,Z+1.72,10.12,60,11.84);
    for(let h of [2,12,45,49]){
      post.block(0x776058,x,Y+h,Z+1.65,11.27,1.97,12.61);
    }
    for(let i=0;i<5;i++){
      const yy=Y+16.48+5.86*i;
      const q=[x,yy,Z+8.1];
      post.gem(0x706058,...q,3.1,4.16,1.05);
      Vio.gem(0x83deff,q[0],q[1],q[2]+.85,1.34,2.29,.63);
    }
    for(let i=0;i<8;i++){
      const xx=x+sd*(3+r()*13);
      const z=Z-9+r()*13,ground=height(xx,z);
      stone.put(unitRock,i%2?0x32384a:0x3d3e50,xx,ground+6,z,6+r()*6.6,9.15+r()*28,6+r()*5,.12,r(),sd*.17);
    }
    // Two whalebone arcs follow the taper of the entrance.
    const ivory=[[15,0],[15.64,14],[13.62,27],[8.1,39],[1.27,49]];
    const path=ivory.map(([dx,y])=>[dx*sd,Y+y,Z+6.41]);
    for(let i=0;i<3;i++)bone.rod(0xddd4c0,path[i],path[i+1],2.22-.33*i,8);
    spike(bone,0xffebd2,path[3],path[4],1.47);
    post.drum(0x7b5b48,x,Y+55.47,Z+2.32,4.8,12.16,8);
    spike(ice,0xbdecff,[x,Y+58,Z+2],[x+1.1*sd,Y+74.14,Z-.31],5.21,4);
    arch(blue,0x365475,sd*7,Y+2.7,Z+1.81,10.9,29.5,1.07,1.02);
    chain(fine,0x77818b,[x,Y+46,Z+8],[sd*2,Y+44,Z+5],4.84,16,.91);
  }
  stone.block(0x444b65,0,Y+54,Z+2.2,55.65,10.73,10.5);
  ice.block(0xd1eafa,0,Y+59.65,Z+2.56,57.23,1.76,11.54);
  for(let i=-12;i<=12;i++){
    const len=3.4+r()*7;
    spike(ice,0x7bb9db,[i*2.09,Y+49,Z+6.96],[i*2.1,Y+49-len,Z+7.92],.72+r()*.88,5);
  }
  post.ring(0x78655a,0,Y+25,Z+3,9.8,.83,'z',24);
  Vio.ring(0x80e6fe,0,Y+25,Z+3,8.6,.29,'z',28);
  fluke(b,0,Y+22,Z+3.13,.77);
  for(let j=0;j<7;j++){
    const a=j*TAU/7;
    Vio.gem(0x93cfff,sin(a)*9.8,Y+25+cos(a)*9.8,Z+4,.71,1.21,.61);
  }
}
function fluke(b,x,y,z,s){
  const shape=new T.Shape();
  shape.moveTo(0,4);shape.quadraticCurveTo(-3,9,-11,9);
  shape.quadraticCurveTo(-8,3,-5.2,2);shape.quadraticCurveTo(-1.5,1,-1.42,-3.94);
  shape.lineTo(1.42,-3.94);shape.quadraticCurveTo(1.5,1,5.2,2);shape.quadraticCurveTo(8,3,11,9);
  shape.quadraticCurveTo(3,9,0,4);shape.closePath();
  const crest=new T.ExtrudeGeometry(shape,{curveSegments:5,depth:1.82,bevelSegments:1,bevelThickness:.5,bevelSize:.34});
  b.bone.put(crest,0xc8c6b8,x,y,z,s,s,s);
}


export function brineVillage(g,ctx,sl){
  const root=group(g,'Settlement above the oathpool',0,0,0,sl.ry-PI/2);
  const far=detail(root,ctx,'Carving and roof frost',744,37);
  const mats={
    stone:new Relief(root,'Grey mountain foundations','striated'),
    wood:new Relief(root,'Hewn cedar','rock'),
    post:new Relief(root,'Iron-sheathed cedar','rock',{metalness:.16}),
    ice:new Relief(root,'Snow and the ice paling','glacial',{roughness:.34,metalness:.09}),
    bone:new Relief(root,'Whalebone inlay','rock',{roughness:.41}),
    blue:new Relief(root,'Old door • glacial blue','glacial',{metalness:.29,roughness:.33,emissive:0x10304c,emissiveIntensity:.63}),
    Vio:glass(root,'Rime and wards',.61,0x46bfff),
    light:glass(root,'Hearth glow',.68,0xff6c1c),
    fine:new Relief(far,'Cauldron hoops and shutter leads','',{metalness:.34,roughness:.53},false)
  };
  const {stone,wood,post,ice,bone,blue,Vio,light,fine}=mats;
  const height=(x,z)=>sl.gh(-z,x);
  const glow=(x,y,z,size)=>sl.lamp(-z,x,y,{c:[2.5,1.33,.35],size,drift:.16,speed:1});
  const chimneys=[],b={...mats,height,glow,chimneys,paths:[]};
  const r=rand(2897);
  const Z=-44,Y=Math.max(height(-13,Z+2),height(0,Z+2),height(13,Z+2))+3.2;
  mainDoor(b,Y,Z);
  for(const row of [[-30,-10,24.3,29,17.5],[28,-6,21.6,31,15.3],[-29,31,21.2,27,13.8],[29,38,20.3,26.5,13.27]])lodge(b,...row);
  const stepY=[];
  for(let j=0;j<38;j++){
    const z=Z+2.36+j*2.69,d=j/37;
    const end=height(0,56)+1.78;
    const fall=end+(Y-end)*Math.pow(1-d,1.87);
    const h=Math.min(Y,Math.max(fall,height(0,z)+.8));
    stepY.push(h);
  }
  for(let j=36;j>=0;j--)stepY[j]=Math.max(stepY[j+1]+.12,stepY[j]);
  // Laddered side landings follow the real stair height. The two rails
  // break at the four entrances instead of running through the junctions.
  const breaks=new Set();
  for(const [x,top,z] of b.paths){
    const s=Math.sign(x),j=Math.round((z-Z-2.36)/2.69);
    const count=Math.ceil((Math.abs(x)-7)/2.08);
    for(let n=j-1;n<=j+1;n++)breaks.add(n*s);
    for(let n=0;n<count;n++){
      const u=n/(count-1),dx=(Math.abs(x)-7.12)/(count-1);
      const X=x-s*n*dx,y=top+(stepY[j]-top)*u;
      const Y=Math.min(y-2.47,height(X,z-3),height(X,z+3))-2.7;
      stone.block(n%2?0x424453:0x50546b,X,(y+Y)*.5,z,dx+.12,y-Y,7.48);
      if(n===0||n===count-1||n===Math.floor(count*.5)){
        for(let k of [-1,1])post.drum(0x75513b,X,y-1.71,z+3.38*k,.61,6.87,6);
      }
      if(n%3===0)ice.block(0xc4d4ed,X,y+.109,z+2.43,dx-.04,.26,2.22);
    }
  }
  for(let j=0;j<stepY.length;j++){
    const z=Z+2.36+j*2.69,y=stepY[j];
    const lo=Math.min(y-11,height(0,z)-2,height(7,z)-1,height(-7,z)-1);
    stone.block(j%2?0x51546b:0x424557,0,(y+lo)/2,z,14.74,y-lo,2.75);
    if(r()>.5)ice.block(0xbad1e7,-4+7*r(),y+.112,z,3.32+4.26*r(),.23,2.29);
    for(let s of [-1,1]){
      if(breaks.has(j*s))continue;
      stone.block(0x46495b,s*7.86,y-.51,z,2.39,4,2.76);
      ice.block(0xcadbf0,s*7.86,y+1.63,z,2.39,.66,2.68);
      if(j>4&&j%6===1){
        const u=s*8.37;
        post.drum(0x705140,u,y+3,z,.92,6.04,6);
        light.gem(0xffbf6d,u,y+6,z,1.01,1.86,1.02);
        glow(u,y+6,z,5.42);
      }
    }
  }
  // A landing with a firepit and pots filled with nearly black brine.
  const H=stepY[17],pitZ=Z+2.36+17*2.69;
  stone.drum(0x3a3c4f,0,H-5,pitZ,13.44,11.16,14);
  stone.drum(0x181929,0,H+1.8,pitZ,5.23,2.9,12);
  for(let i=0;i<12;i++){
    const a=TAU*i/12;
    stone.put(unitRock,0x55596a,...polar(a,4.66,H+2.74,0,pitZ),1.73,1.64,1.75,.51,a,.26);
    light.gem(i%2?0xff831d:0xfeb744,...polar(a,r()*3.1,H+4,0,pitZ),1.29,2.2+4.72*r(),1.41);
  }
  glow(0,H+4.6,pitZ,14);
  for(let j=0;j<3;j++){
    const x=-12.46,z=Z+14+7*j,base=Math.max(height(x,z)+.47,stepY[Math.round((z-Z-2.36)/2.69)]+.47);
    const bottom=Math.min(height(x-3,z),height(x+3,z),height(x,z-3),height(x,z+3))-4;
    stone.drum(0x353747,x,(bottom+base)*.5,z,3.64,base-bottom,8);
    stone.drum(0x625d64,x,base-.31,z,3.95,.84,8);
    lathe(post,0x2a2932,x,base,z,[[0,0],[2.28,.16],[3.12,3.1],[3.38,5.1],[0,4.7]],10);
    fine.ring(0xaa7644,x,base+5.21,z,3.34,.26,'y',15);
    blue.drum(0x0b0e1d,x,base+4.89,z,2.91,.28,12);
  }
  // A pair of carved gate tusks at the foot of the ice palisade.
  for(let k of [-1,1]){
    for(let i=0;i<13;i++){
      const x=k*(15+i*3.28),z=54.63+cos(i*.46+k)*2.79,y=height(x,z);
      const tall=10.44+r()*12.81;
      spike(ice,[0x6da5c6,0xb3d9ec,0x7096ba][i%3],[x,y-3,z],[x+.94*k,y+tall,z-1.6*r()],3.74);
      ice.put(unitRock,0xd3e1f2,x,y+1,z,3.71,1.9+r(),3.36,.3,r(),.17);
    }
    const x=k*12.18,Y=height(x,55.4);
    stone.drum(0x475463,x,Y+1.54,55.4,4.41,6.81,8);
    tube(bone,0xe8dbc4,[[x,Y+2.14,55.4],[x+k*1.32,Y+12.33,55.4],[k*10.6,Y+22.46,54.1]],1.91,8,7);
    spike(bone,0xe7d8c4,[k*10.6,Y+21.42,54.1],[k*4.14,Y+32.42,52],1.94);
    for(let j=0;j<3;j++)fine.drum(0x845f3d,x+k,Y+6.31+j*1.83,55.4,2.21,.55,8);
    const y=height(k*19,49);
    wood.drum(0x624232,k*19,y+10,49,1.66,25.73,7);
    fluke(b,k*19,y+20.36,49,.78);
  }
  sl.lamp(-Z-5,0,Y+25,{c:[.37,1.36,2.67],size:20,drift:.13,speed:.25});
  flecks(far,ctx,[[0,H+4,pitZ,14.2,4]],0xff7028,47,.74);
  smoke(root,ctx,chimneys,.91,-.21,true);
  mount(...Object.values(mats));
}
