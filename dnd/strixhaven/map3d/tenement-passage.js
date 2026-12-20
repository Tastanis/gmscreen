// Street-level masonry and instruments, in metres relative to the Whispertube
// model. Keep the existing roofs and baked pipe positions in both mesh tiers.
import * as T from 'three';
import {rng} from './civic-plan.js';
import {tau,pools,nearby} from './campus-craft.js';

const ochre=0xcb9259,soot=0x241d28,travertine=0x665359;
const {PI,cos,sin}=Math;

// The lathed lining continues all the way into a dark bore. The profile
// runs from the throat to the rolled lip and back over the old bright cone.
function mouths(parent,points,small=false){
 const profile=[
  [13.64,.001,0x130f12],[13.66,.49,0x160e12],[13.16,.557,0x37202a],
  [12.01,.846,0x563227],[11.41,1.215,0x87513b],[10.847,1.642,0x976144],
  [10.633,1.78,0x643622],[10.588,1.797,0xf5c988],[10.541,1.883,0xffda94],
  [10.556,2.006,0x9c5c31],[10.643,2.058,0x744226],[10.68,2.13,0x492735],
  [10.59,2.192,0xd99757],[10.647,2.291,0xf6c383],[10.783,2.339,0xeebb7a],
  [10.936,2.322,0x98644a],[11.26,2.213,0x955329],[12.755,1.079,0x785038],
  [12.821,1.103,0xd29a6b],[12.985,1.004,0xd3ab7b],[13.096,.968,0x5b392b],
  [14.89,.75,0x73442d],[15.07,.84,0xf0b979],[15.224,.811,0x62432c],
  [15.269,1.091,0x6e3722],[15.458,1.108,0xbe895a],[15.617,1.304,0xf0bb84],
  [16.22,1.294,0x624333]
 ];
 if(small)for(const n of [25,24,22,20,18,16,14,12,10,9,7,4,2])profile.splice(n,1);
 const sides=small?8:18;
 const g=new T.LatheGeometry(profile.map(([x,r])=>new T.Vector2(r,x-16.22)),sides);
 const values=[],c=new T.Color(),v=new T.Color(0x3f7f6a);
 for(let i=0;i<=sides;i++)for(let j=0;j<profile.length;j++){
    const a=tau*i/sides,k=.71+.27*(.5+.5*cos(a*4))+.385*Math.pow(.5+sin(a*3+.53)*.5,14);
    c.set(profile[j][2]).multiplyScalar(k);
    const verdigris=Math.max(0,cos(5*a+j*.29)+.33*sin(8*a-j*.17)-.82);
    if(j>3)c.lerp(v,verdigris*.77);
    values.push(c.r,c.g,c.b);
 }
 g.setAttribute('color',new T.Float32BufferAttribute(values,3));
 const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.41,metalness:.27});
 const mesh=new T.InstancedMesh(g,mat,points.length),pose=new T.Object3D();
 mesh.name='Speaking trumpets • fluted brass';
 for(const [i,[sign,y,z,size,tint,dx=0]] of points.entries()){
    pose.position.set((16.22+dx)*sign,y,z);
    pose.rotation.set(0,0,-sign*PI/2);
    pose.scale.setScalar(size);pose.updateMatrix();
    mesh.setMatrixAt(i,pose.matrix);mesh.setColorAt(i,new T.Color(tint));
 }
 mesh.receiveShadow=true;mesh.raycast=()=>{};
 parent.add(mesh);
}

function letters(parent,spots){
 // Six variants share a single atlas. Deckled paper, manuscript, folds,
 // and a seal remain part of each individual page when seen at arm's length.
 const c=document.createElement('canvas');c.width=576;c.height=512;
 const g=c.getContext('2d'),rnd=rng(913);
 for(let i=0;i<6;i++){
    g.save();g.translate(i%3*192,(i>2?256:0));
    const paper=g.createLinearGradient(0,0,26,256);
    const shade=i%2?'#f0d19f':'#e4c79a';
    for(const [p,s] of [[0,'#aa8461'],[.048,shade],[.48,'#e6c999'],[.51,'#c8a477'],[.534,shade],[1,'#c49d72']])paper.addColorStop(p,s);
    g.fillStyle=paper;g.fillRect(0,0,192,256);
    g.fillStyle='#805143';g.textAlign='center';g.font='italic 24px Georgia';
    g.fillText(['✴','II','§','VII','✧','IV'][i],96,36);
    g.fillRect(32,44,128,1.4);
    for(let j=0;j<13;j++)for(let x=23,n=j%4===3?86+rnd()*54:154;x<n;x+=8+rnd()*18){
      g.fillStyle='#603e30';g.fillRect(x,65+j*11+rnd(),4+rnd()*14,1.26+rnd());
    }
    g.fillStyle='#75282a';g.beginPath();g.arc(135,222,17,0,tau);g.fill();
    g.fillStyle='#cd5d3d';g.beginPath();g.arc(133,219,13,0,tau);g.fill();
    g.fillStyle='#90372a';g.font='16px Georgia';g.fillText('S',133,224);
    g.restore();
 }
 const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
 const vs=[],uv=[],ix=[];
 for(const [i,[d,y,z,k,twist,dx=0]] of spots.entries()){
   const a=vs.length/3;
   for(let j=0;j<=4;j++)for(let t=0;t<=1;t++){
     const u=(t-.5)*1.79*k,v=(j*.25-.5)*2.37*k;
     vs.push(d*(15.654+dx-(y<4.65?.47:0)-.38*Math.max(0,1-j*.5)**2-.08*cos(i+t*3+j)),
        y+v*cos(twist)+u*sin(twist),z+u*cos(twist)-v*sin(twist));
     uv.push((i%3+.013+.974*(d>0?t:1-t))/3,((i%6<3?1:0)+.015+.97*j*.25)/2);
     const n=a+j*2;
     if(!t&&j<4)ix.push(n,n+1,n+2,n+1,n+3,n+2);
   }
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(vs,3));
 geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 geometry.setIndex(ix);geometry.computeVertexNormals();
 const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({map:texture,side:T.DoubleSide,roughness:.84}));
 mesh.name='Posted notes';mesh.raycast=()=>{};parent.add(mesh);
}

// Wedge stones sit just below the model's two real bridge decks.
// The two lanes along the balustrades remain clear for pedestrians.
function crossing({g,w,f,lamps},z0,under,depth){
 const x=12.27,h=7.78,y0=under-h-1.05;
 const face=(a,r)=>[(x+r)*cos(a),y0+(h+r)*sin(a)];
 const n=19;
 for(let j=0;j<n;j++){
    const a=(j+.013)*PI/n,b=(j+.987)*PI/n;
    const outline=[face(a,0),face(b,0),face(b,1.21),face(a,1.21)];
    const geom=new T.ExtrudeGeometry(new T.Shape(outline.map(p=>new T.Vector2(...p))),
       {depth:1,steps:1,bevelEnabled:false});
    w.emit(geom,[0x66575a,0x574a54,0x594e53,0x635354][j%4],[0,0,z0-depth*.5],[1,1,depth],0);
    const [x0,y]=face(a,1.07),[x1]=face(b,1.07);
    const height=under+.64-y;
    if(height>.2)w.box(0x4d4248,(x0+x1)/2,y+height*.5,z0,Math.abs(x1-x0)+.12,height,depth-.134);
    for(const s of [-1,1]){
       const z=z0+s*(depth*.5+.03);
       const [l,lY]=face(a,.24),[r,rY]=face(b,.24);
       w.bar(ochre,[l,lY,z],[r,rY,z],.083,.083,5,'metal');
       const u=(a+b)*.5,[xx,yy]=face(u,.73);
       f.box(0xb98a58,xx,yy,z,.29,.29,.16,[0,0,u+PI*.25],'metal');
    }
 }
 for(const d of [-1,1]){
    const cx=12.87*d;
    w.box(soot,14.68*d,under*.5+.912,z0,2.86,under-1.8,depth-.06);
    w.box(travertine,cx,(y0+1.83)/2,z0,1.51,y0-1.81,depth);
    for(const t of [2.42,y0-.42]){
       w.box(0x877164,cx,t,z0,2.08,1.04,depth+.28);
       w.box(ochre,cx,t+.42,z0,2.23,.141,depth+.44,0,'metal');
    }
    const z=z0+d*5.86;
    w.box(0x483844,0,under+.82,z,25.66,1.87,.55);
    for(const k of [.18,1.63,4.08])w.box(ochre,0,under+k,z,25.53,.145,.537,0,'metal');
    for(let j=-10;j<=10;j++){
      const dx=j*1.145;
      w.bar(0x433743,[dx,under+1.79,z],[dx,under+4.15,z],.128,.084);
      f.bead(ochre,dx,under+3.12,z,.17,.3,.17);
    }
    for(const s of [-1,1]){
       const x=s*10.38;
       w.cyl(0x664838,x,under+3.61,z,1.04,.57,3.94,6);
       w.cyl(0x724b31,x,under+5.61,z,1.07,.93,.39,6,0,'metal');
       w.cyl(0xffdb8e,x,under+6.71,z,.64,.835,2.15,6,0,'lamp');
       w.cyl(0x5c4840,x,under+8.25,z,1.14,.085,1.07,6);
       for(let j=0;j<6;j++)f.bar(0x533424,[x+sin(j*PI/3)*.64,under+5.65,z+cos(j*PI/3)*.64],[x+sin(j*PI/3)*.875,under+7.86,z+cos(j*PI/3)*.875],.051,.061,4);
       lamps.push([x,under+6.65,z,9,0xffbd67,1.19]);
    }
 }
}

export function speakingCourt(ctx){
 const {g,w,f,dark,lamps}=ctx,rnd=rng(72643);
 const pipes=[],notes=[],spill=[];
 // The authoring origins of opposite walls differ by 0.76 metre.
 for(const d of [-1,1]){
   const edges=d>0?[-44.6,21.78]:[-43.84,22.54];
   // The middle block is set 2.84 m further back than the end blocks.
   // Bore centres are sampled from its original castings at both mesh tiers.
   const middle=d>0?-11.412:-10.649;
   for(let j=0;j<4;j++)for(let row=0;row<3;row++){
      const z=middle+j*6.987,y=7.041+7.426*row;
      pipes.push([d,y,z,1,0xeed0a9,2.84]);
      if(j<3){
        pipes.push([d,y+2.75,z+3.495,.596,0xd6b994,2.84]);
        notes.push([d,y-.188,z+3.49,1.09,rnd()*.68-.34,2.84]);
      }
   }
   // Masonry between the old floor band and eaves.
   for(const [offset,run,x] of [[edges[0]+10.485,29.65,16.038],[middle+10.485,29.36,18.89],[edges[1]+10.485,29.65,16.038]]){
       const geo=new T.PlaneGeometry(run,27.36);
       const p=geo.attributes.position,uv=geo.attributes.uv;
       for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)*1.53,p.getY(i)*1.83);
       const fill=new T.Mesh(geo,dark);fill.receiveShadow=true;
       fill.name='Dark masonry';fill.position.set(x*d,17.12,offset);fill.rotation.y=-d*PI*.5;
       g.add(fill);
   }
   for(const z0 of edges){
      for(let row=0;row<3;row++){
         const y=7.04+7.43*row;
         for(let j=0;j<4;j++){
            const z=z0+6.99*j;
            pipes.push([d,y,z,1,[0xfff3df,0xe4b896,0xffeac5,0xdfc196][(row+j)%4]]);
            if(j!==0&&j!==3||row===0){
              pipes.push([d,y+3.64,z+.63*(rnd()-.5),.264+.215*rnd(),0xbfa580]);
            }
            const post=(rise,offset)=>{
              const size=.73+.405*rnd(),r=.47*(rnd()-.5);
              notes.push([d,y+rise,z+offset,size,r]);
              f.bead(ochre,d*(y+rise<4.65?15.05:15.52),y+rise+size,z+offset-r,.143,.106,.104,0,'metal');
            };
            if(j<3){
              const gap=z+3.495;
              const wide=.502+.163*rnd();
              pipes.push([d,y+3.177,gap,wide,0xe1c1a0]);
              if((j+row)%3===1){
                 pipes.push([d,y-.14,gap,.377,0xe5cfac]);
                 post(-2.36,3.123);
              }else post(-.12,3.506);
            }
            if(row===0)post(-3.215,-.345);
            if(row<2&&j>0)post(2.36,-1.66);
         }
      }
      for(const i of [-.5,3.5]){
         const z=z0+6.99*i;
         w.cyl(0x885432,15.24*d,18.46,z,.334,.33,33.38,10,0,'metal');
         for(const y of [3.5,7,12,19.88,26.8,32.21])f.cyl(ochre,15.24*d,y,z,.496,.488,.524,10,0,'metal');
      }
      const mid=z0+10.485;
      // A line of pinned notices and signal tubes above the bridge roofs.
      for(let i=0;i<6;i++)pipes.push([d,28.4+Math.sin(i)*.67,z0+4.194*i,.37+.45*rnd(),0xdebd8e]);
      for(const j of [-1,1]){
        const v=mid+j*13.91;
        w.cyl(soot,d*10.92,3.125,v,1.16,.63,2.4,8);
        w.cyl(0x8c6248,d*10.92,4.54,v,.81,.81,.455,8,0,'metal');
        w.bead(0xffd796,d*10.92,5.49,v,.578,.912,.578,0,'lamp',1);
        w.cyl(0x67483b,d*10.92,6.39,v,.79,.09,.836,8);
        for(let i=0;i<4;i++)f.bar(0x765035,[10.92*d+.56*sin(i*PI/2),4.67,v+.56*cos(i*PI/2)],[10.92*d+.56*sin(i*PI/2),6.06,v+.56*cos(i*PI/2)],.052,.058,5);
        lamps.push([d*10.92,5.49,v,10,0xffc181,1.4]);
        spill.push([d*10.92,1.878,v,10,8,0xffb458,.41]);
      }
      for(let j=0;j<4;j++)w.box(ochre,d*7.423,1.883,z0+j*6.99,.722,.068,.722,PI/4,'metal');
      w.box(ochre,d*7.42,1.866,mid,.123,.056,21.17,0,'metal');
   }
   // The paired arches spring from the inner edges, clear of the communicating tubes.
   const z=d>0?16.54:-18.71;
   crossing(ctx,z,d>0?17.37:23.08,5.86);
 }
 const tile=new T.PlaneGeometry(32.31,101.18);tile.rotateX(-PI*.5);
 const p=tile.attributes.position,uv=tile.attributes.uv;
 for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)*1.78,p.getZ(i)*1.78);
 const floor=new T.Mesh(tile,dark);
 floor.name='Setts in the speaking court';floor.position.y=1.832;floor.receiveShadow=true;
 g.add(floor);
 for(let i=0;i<24;i++){
   const z=-48.6+i*4.19;
   w.box(i%2?0x625661:0x544a59,0,1.852,z,10.4,.065,4.13);
   for(const d of [-1,1])w.box(ochre,d*4.784,1.906,z,.145,.071,4.18,0,'metal');
 }
 const trim=new T.Group();g.add(trim);
 pools(g,spill,0);mouths(trim,pipes.filter(p=>p[3]===1));
 mouths(trim,pipes.filter(p=>p[3]<1),true);letters(trim,notes);
 nearby(trim,ctx.camera,ctx.anim,56,215);
}
