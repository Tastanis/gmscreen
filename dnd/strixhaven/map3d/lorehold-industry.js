import {T,group,Garden,seed,pi,TAU,sin,cos,lerp,shade,between,closeWork,finish,halos} from './marsh-craft.js';
import {rock as l,atR,repeatCarving} from './lorehold-bronze.js';

const coal=0x2c2627, tile=0x493637, soot=0x322928, iron=0x44383b,
 verdigris=0x46746a, copper=0xb76e3e,brick=0xa05d3f,bone=0xe3c59a,black=0x1b1616;

// Staggered mortar and darker, worn brick edges. Use the same stain and
// local coordinates as the masonry so every patch follows the building.
function fired(k){
 const mat=k.material,prior=mat.onBeforeCompile;
 mat.onBeforeCompile=s=>{
    prior(s);
    s.fragmentShader=s.fragmentShader.replace('vec2 uvStone=',`
       float side=vEtch.x+vEtch.z;
       vec2 bond=vec2(side/4.12,vEtch.y/1.71);
       bond.x+=.5*mod(floor(bond.y),2.);
       vec2 sq=abs(fract(bond)-.5);
       float grain=texture2D(uEtch,(floor(bond)+.5)*.036).r;
       float shape=max(sq.x,sq.y);
       float width=max(.015,fwidth(shape));
       float grout=1.-smoothstep(.456-width,.456+width,shape);
       float nearby=1.-smoothstep(.28,1.2,max(fwidth(vEtch.y*.6),fwidth(side*.26)));
       diffuseColor.rgb*=mix(1.,(.52+.23*grain)+grout*(.15+.61*grain),nearby);
       vec2 uvStone=`);
 };
 mat.customProgramCacheKey=()=>'lorehold-fired-clay-v1';
 return k;
}

function gable(m,roof,details,x,y,z,len,d,rise,colour,warm=false){
 // Extruded gables, oversailing tile planes, rolled ridge and ridge straps.
 for(const side of [-1,1]){
   m.patch(2,1,(u,v)=>[x+side*len*.5,y+rise*v,z+(2*u-1)*(1-v)*d*.5,colour]);
   roof.patch(1,1,(u,v)=>[x+(u-.5)*(len+3.6),y+rise+.65-v*(rise+1.13),z+v*(d*.5+1.78)*side,warm?0x704434:tile]);
   const levels=Math.ceil(d/2.97);
   for(let j=1;j<=levels;j++){
     const v=(j-.3)/levels;
     details.block(j%4?0x604b42:0x715242,x,y+rise+.67-v*(rise+1.13),z+v*(d*.5+1.78)*side,len+3.46,.19,.34);
   }
   const rafters=Math.ceil(len/8);
   for(let i=0;i<=rafters;i++){
     const xx=x+(i/rafters-.5)*(len+2.4);
     roof.beam(i===0||i===rafters?copper:iron,[xx,y+rise+.87,z],[xx,y-.39,z+side*(d*.5+1.82)],.81,.79);
   }
   roof.block(coal,x,y-.46,z+side*(d*.5+1.47),len+4,1.04,1.16);
   details.block(copper,x,y-.38,z+side*(d*.5+2.02),len+4,.42,.44);
 }
 roof.rod(copper,[x-len*.5-2,y+rise+.84,z],[x+len*.5+2,y+rise+.84,z],.81,7);
}

function archWindow(m,frame,glass,x,y,z,a,r,h,colour,bars=3){
 const b=m.at(x,y,z,a),f=frame.at(x,y,z,a),lume=glass.at(x,y,z,a);
 b.block(black,0,h*.5,.01,r*2+.58,h+.36,.62);
 lume.block(colour,0,h*.5,.37,r*1.88,h,.263);
 glass.patch(9,1,(u,v)=>[...lume.p(cos(u*pi)*v*r,h+sin(u*pi)*v*r,.48),colour]);
 b.arch(l.sand,0,h,.48,r+.24,Math.max(.56,r*.247),1.16,9,l.marble);
 for(const s of [-1,1])b.block(l.earth,s*(r+.31),h*.5,.5,.73,h,1.01);
 b.block(l.sand,0,.02,.49,2*r+1.68,.71,1.52);
 f.block(iron,0,h,.66,r*2.05,.39,.43);
 f.block(iron,0,h*.53,.66,r*2,.23,.41);
 for(let i=1;i<bars;i++){
   const d=r*(2*i/bars-1),H=h+Math.sqrt(r*r-d*d);
   f.block(iron,d,H*.5,.69,.19,H,.28);
 }
}

function gear(m,x,y,z,r,a=0,c=l.gold,n=14){
 const f=m.at(x,y,z,a);
 f.wheel(c,0,0,0,r*.83,r*.17,n*2);
 m.rod(iron,f.p(0,0,-.24*r),f.p(0,0,.22*r),.29*r,9);
 for(let i=0;i<n;i++){
   const t=i*TAU/n;
   f.block(c,r*cos(t),r*sin(t),0,r*.318,r*2.61/n,r*.276,t);
   if(i%2===0)f.beam(c,[0,0,0],[r*.86*cos(t),r*.86*sin(t),0],r*.135);
 }
}

function cask(m,trim,x,y,z){
 m.drum(l.oak,x,y+2.21,z,1.97,4.36,10);
 m.drum(0xca8a4b,x,y+4.37,z,1.83,.21,10);
 for(const h of [.63,3.83])trim.drum(iron,x,y+h,z,2.04,.36,10);
 trim.drum(l.gold,x+.73,y+4.52,z-.21,.29,.17,6);
}

// Breach-Knuckle. Local -Z faces the open shelf. The cliff starts just
// behind the roof, and the western hex holds the magazines and test range.
const brass=0xd99746, redCloth=0x942b29, flagstone=0xc19064, throat=0x251719;
const castingZ=-15.7;
function stack(m,metal,trim,fire,x,z,h,r){
 const y=h-13;
 m.cone(0xa55135,x,(y+23)/2,z,r,y-23,16,.885);
 m.cone(0xa44c32,x,y+2.6,z,r*.89,5.9,16,.77);
 m.cone(0x93442d,x,h-5.96,z,r*.72,7.49,16,.91);
 for(const [v,radius,color,depth] of [[y,r*.946,iron,2.64],[y-1.1,r*.964,copper,.67],
      [y+1.31,r*.957,coal,.41],[h-6.49,r*.757,brass,1.59],[h-1.33,r*.717,coal,1.36]]){
    metal.drum(color,x,v,z,radius,depth,16);
 }
 for(const s of [-1,1]){
    trim.drum(0xf1b562,x,h-6.48+s*.82,z,r*.778,.24,16);
    trim.hoop(copper,x,h-1.34+s*.67,z,r*.708,.112,0,pi/2,16);
 }
 for(let j=0;j<16;j++){
    const a=j*TAU/16,b=(j+1)*TAU/16;
    const p=atR(a,r*.769,h-6.95,x,z),q=atR(b,r*.769,h-6.95,x,z),t=atR((a+b)*.5,r*.769,h-5.87,x,z);
    trim.beam(0x855027,p,t,.153);trim.beam(0xffcf76,t,q,.165);
    if(j%2===0){
       metal.block(0x52403a,...atR(a,r*.946,y,x,z),1.08,3.48,.38,0,a);
       for(const dy of [-1.05,1.05])trim.gem(brass,...atR(a,r*.993,y+dy,x,z),.235);
    }
 }
 // Recess the throat below the rim. Keep the plume at the actual mouth.
 metal.patch(16,2,(u,v,i,j)=>[...atR(TAU*u,r*[.716,.565,.549][j],h-[.61,.61,1.68][j],x,z),[0x97705a,coal,black][j]]);
 metal.drum(black,x,h-1.65,z,r*.59,.19,16);
 fire.drum(0xa23316,x,h-1.49,z,r*.437,.13,16);
}

// Tiled wings, coping and the saw-tooth bands on the stacks stay legible
// at district scale. Louvres, flashing and individual tiles drop out first.
function foundryRoof(m,roof,d,fire,chimneys,g){
 for(const side of [-1,1]){
    m.patch(2,1,(u,v)=>[side*41,22+v*13.54,12+18.41*(1-v)*(2*u-1),brick]);
    const p=(x,t,dy=0)=>[x,35.62-t*13.81+dy,12+18.62*t*side];
    for(let row=0;row<3;row++){
       const start=[0,.234,.625][row],end=[.241,.635,1][row],clay=row===1;
       roof.patch(20,2,(u,v,i,j)=>[...p(85*(u-.5),lerp(start,end,v),.25*v),shade(clay?0x924530:0x373033,clay?0xbf6944:0x615053,.5+.39*sin(13*i+j*3))]);
       roof.block(clay?0x763621:coal,...p(0,end,.03),85,.45,.38);
       for(let j=1;j<=3;j++){
          const t=lerp(start,end,j/4);
          d.block(clay?0x8e472e:0x584446,...p(0,t,.18+j*.05),84.94,.147,.16);
       }
    }
    for(let j=-10;j<=10;j++){
       const x=j*4.22;
       const last=Math.abs(j)===10;
       if(last)roof.beam(0x6e4129,p(x,0,-.42),p(x,1.01,-.42),1.94,.93);
       (last?roof:d).beam(last?0xb58047:0x574138,p(x,0,.24),p(x,1.006,.25),last?.84:.135,last?.74:.21);
    }
    roof.block(0x372726,0,21.52,12+18.4*side,85.3,1.19,1.4);
    roof.block(0xb57e46,0,21.91,12+18.99*side,85.65,.52,.85);
    d.block(verdigris,0,21.53,12+19*side,85.29,.22,.27);
    for(let j=-10;j<=10;j++)d.block(l.gold,j*4.12,21.82,12+19.1*side,.28,.89,.91);
    for(const x of [-35,-23,23,35]){
       const z=12+side*14.46,h=27.03;
       roof.block(iron,x,h-.53,z-side*2.28,4.62,2.91,4.64);
       for(const s of [-1,1]){
          roof.block(0x715045,x+s*1.33,h+1.12,z-side*2.08,3.17,.51,5.63,0,0,-.34*s);
          d.beam(brass,[x,h+1.71,z+.73*side],[x+2.79*s,h+.77,z+.73*side],.236);
          d.block(copper,x+2.13*s,h-.5,z+.18*side,.29,2.51,.54);
       }
       for(let i=0;i<4;i++)d.block(i%2?0x8e6246:0x725548,x,h-1.49+i*.57,z+.087*side,4.04,.22,.38);
    }
 }
 roof.rod(copper,[-43,35.78,12],[43,35.78,12],.81,8);
 for(const [x,z,h,r] of [[-26,7,50,5.45],[0,16,59,6.28],[26,7,52,5.55]]){
    stack(m,roof,d,fire,x,z,h,r);
    chimneys.push([g.position.x+x,g.position.y+h+.46,g.position.z+z,0x847368,-32,11.2,.73]);
 }
}

// Recessed iron lights with a hotter base and a darker fan at the arch.
function castingWindow(stone,metal,d,fire,x,z,a,bottom=6.37,h=8.66,r=2.33){
 const frame=stone.at(x,bottom,z,a),bar=metal.at(x,bottom,z,a),sash=d.at(x,bottom,z,a);
 frame.block(throat,0,h*.5,.12,2*r+.65,h+.47,.72);
 fire.patch(2,3,(u,v,i,j)=>[...frame.p((2*u-1)*r,v*h,.521),[0xffb64c,0xf27d24,0xb04f19,0x9c421d][j]]);
 fire.patch(10,1,(u,v)=>[...frame.p(cos(u*pi)*v*r,h+sin(u*pi)*v*r,.521),v?0x7c2d14:0xa9471c]);
 frame.arch(0xc08a54,0,h,.35,r+.28,.71,1.31,9,l.sand);
 for(const s of [-1,1]){
   frame.block(0x764332,s*(r+.21),h*.5,.27,.47,h,1.04);
   sash.block(l.ochre,s*(r+.28),h,.49,.92,.72,1.26);
   bar.block(coal,r*.37*s,h*.5,.66,.187,h,.32);
   sash.beam(iron,[0,h,.66],[.74*r*s,h+.68*r,.66],.171);
 }
 frame.block(0xb57c4b,0,.05,.58,2*r+1.43,.72,1.45);
 for(let j=1;j<=4;j++)(j%2?sash:bar).block(iron,0,j*h*.25,.69,r*2,.218,.32);
 sash.block(iron,0,h+r*.5,.69,.191,r,.29);
}

function foundryHall(m,stone,metal,d,fire){
 m.block(0xa75035,0,11.59,12,82,21.04,34);
 stone.block(0x89573a,0,3.41,12,83.16,4.74,35.54);
 stone.block(0xb7834c,0,5.58,12,83.89,.71,35.91);
 metal.block(0x583e2f,0,20.7,12,83.51,1.3,35.67);
 for(let j=-6;j<=6;j++){
    const x=j*1.46;
    metal.block(j%2?0x66381e:0x794928,x,9.43,29.87,1.49,15.85,2.24);
    d.block(iron,x-.7,9.27,31,.132,15.32,.17);
 }
 for(const h of [3.23,9.22,15.33])metal.block(iron,0,h,31.08,19.4,.8,.37);
 metal.block(0x51382a,0,17.39,30.82,21.43,1.09,2.85);
 for(const s of [-1,1]){
    stone.block(l.ochre,10.49*s,9.66,30.37,2.12,16.68,2.46);
    d.hoop(brass,1.46*s,8.26,31.49,.62,.173,0,0,8);
    d.beam(copper,[.71*s,3.61,31.37],[9.08*s,14.92,31.37],.42);
    for(const i of [0,1])cask(metal,d,s*(14.65+i*4.32),1.575,32.9);
 }
 for(const s of [-1,1]){
    const a=s*pi/2;
    for(const z of [-.58,7.82,16.18,24.58])castingWindow(stone,metal,d,fire,41*s,z,a,6.48,7.62,2.16);
    metal.block(iron,41.45*s,18.77,12,1.64,1.23,34.72);
    gear(metal,42*s,24.17,12,6.25,a,brass,20);
    d.hoop(0xffc769,42.72*s,24.17,12,5.45,.163,a,0,24);
    d.drum(brass,43.41*s,24.17,12,1.27,.79,10,0,0,pi/2);
    for(const side of [-1,1]){
       const z=12+17*side;
       const pier=stone.at(0,0,z,side===1?0:pi),bronze=metal.at(0,0,z,side===1?0:pi);
       for(let i=0;i<3;i++)castingWindow(stone,metal,d,fire,s*(20.7+i*8.02),z,side===1?0:pi);
       for(const x of [16.63,24.66,32.69,40.69]){
          const u=s*x;
          pier.block(0xc08b5b,u,4.19,2.25,2.59,5.43,4.78);
          pier.block(0xba8052,u,12.89,1.42,1.91,14.33,2.93,0,-.162);
          pier.block(0xe1b27a,u,6.6,2.1,2.7,.69,4.89);
          bronze.block(0x715541,u,16.2,1.16,2.17,.9,3.16);
          bronze.block(brass,u,19.83,.85,2.24,.86,2.96);
          bronze.block(verdigris,u,4.17,2.47,2.72,.72,4.72);
       }
    }
    for(const dz of [-1,1]){
       const z=12+17*dz;
       stone.block(l.ochre,41.16*s,10.54,z,2.14,19.83,2.43);
       for(let i=0;i<5;i++)d.block(flagstone,41.36*s,4.58+3.56*i,z,2.38,.79,2.61);
       metal.rod(0x825338,[s*42.66,2,z],[s*42.66,21.83,z],.32,6);
    }
 }
}

// An actual barrel vault. The soffit curves all the way back to the
// workshop, leaving room for the suspension beam and the hanging pot.
function castingPorch(stone,metal,d,fire){
 const radius=11.75,spring=20.35,front=-22.1,back=-4.54;
 const vault=(u,z,r=radius)=>[r*cos(u*pi),spring+r*sin(u*pi),z];
 const eave=x=>41.64-.727*Math.abs(x);
 stone.patch(24,2,(u,v)=>[...vault(u,lerp(front,back,v)),v===.5?0x7f4628:0x9d5b35]);
 for(const z of [front,back]){
    stone.patch(24,2,(u,v)=>{
       const [x,y]=vault(u,z);return [x,lerp(y,eave(x),v),z,0xb97d49];
    });
 }
 for(const s of [-1,1]){
    const x=s*14.04;
    stone.block(0xb27547,x,15.13,-13.34,4.59,28.98,17.66);
    stone.patch(1,1,(u,v)=>[16.32*s,lerp(29.52,eave(16.32),v),lerp(front,back,u),0xa16a45]);
    for(const z of [front,back])stone.patch(1,1,(u,v)=>{
       const dx=s*lerp(radius,16.32,u);return [dx,lerp(27.47,eave(dx),v),z,0xb97d49];
    });
    // Inner piers, stepped shoes and flanking pilasters.
    for(const z of [-21.33,-5.83]){
       stone.block(0xd19c67,s*13.05,11.13,z,3.05,18.68,3.24);
       for(const y of [4.96,18.93,20.13])stone.block(l.sand,s*13.33,y,z,4.21,1.07,3.86);
    }
    stone.block(0x9c623d,s*15.34,5.07,-22.18,5.63,7.31,6.02);
    stone.block(l.sand,s*15.34,8.47,-22.16,5.81,.89,6.24);
    stone.block(0xc28d53,s*15.48,15.62,-21.93,4.6,13.71,4.82);
    stone.block(flagstone,s*15.54,25.32,-21.47,3.7,6.55,3.75,.151);
    for(let j=0;j<3;j++)d.block(j%2?0xb68045:0xc99659,x+s*1.46,3.04+j*2.01,-25.18,5.37,1.96,.33);
    for(const y of [9.56,21.92,28.6,29.28])stone.block(y===21.92?0xdba368:l.sand,s*15.48,y,-21.93,y>22?4.12:5.05,.65,y>22?4.03:5.14);
    for(let j=0;j<5;j++)d.block(0xa96c42,s*16.4,5.75+j*4.83,-13.49,.29,.22,13.56);
    // Copper-clad gable roof and weathered verge.
    for(let j=0;j<3;j++){
       const z0=[-22.99,-14.67,-5.97][j],z1=[-14.64,-5.92,10.21][j];
       const x1=j===2?16.84:17.32;
       metal.patch(2,6,(u,v,i,k)=>[u*s*x1,eave(u*x1)+.6,lerp(z0,z1,v),shade(0x703924,0xa55335,(k%3)*.33)]);
    }
    for(const z of [-23.11,-16.11,-9.11,-2.11,4.89,10]){
       metal.beam(z<-23?brass:0x77452f,[0,42.32,z],[17.4*s,29.65,z],z<-23?1.01:.53,z<-23?1.34:.54);
    }
    metal.block(0x6a6d4d,16.91*s,29.45,-6.52,1.12,1.36,33.57);
    metal.block(copper,17.16*s,29.82,-6.52,1.23,.57,33.57);
    for(let j=0;j<7;j++)d.block(brass,17.14*s,29.57,-22.53+5.33*j,1.47,1.32,.29);
    stone.beam(l.sand,[0,41.21,-22.51],[16.81*s,29,-22.51],1.28,1.07);
    // A pair of grated vents and the return pipes down the flanks.
    const vent=metal.at(16.35*s,11.12,-13.59,s*pi/2);
    vent.block(0x3f2820,0,0,.07,6.7,8.31,.36);
    for(const v of [-1,1]){
       vent.block(0xac7c48,0,v*4.21,.34,7.61,.72,.96);
       vent.block(l.bronze,3.41*v,0,.34,.58,8.09,.66);
       metal.rod(0x765038,[17.08*s,1.59,-13.6+v*5.35],[17.08*s,29.4,-13.6+v*5.35],.39,8);
       for(let j=0;j<5;j++)d.drum(brass,17.08*s,4.96+5.64*j,-13.6+v*5.35,.58,.54,7);
    }
    for(let j=-3;j<=3;j++)vent.block(0x8e6146,0,j*1.079,.54,6.48,.28,.58,0,.16);
    vent.wheel(0x895738,0,10.76,.39,3.46,.48,16);
    for(let j=0;j<4;j++){
       const t=j*pi/4;
       vent.beam(copper,[-3.24*cos(t),10.76-3.24*sin(t),.37],[3.24*cos(t),10.76+3.24*sin(t),.37],.35);
    }
    vent.gem(brass,0,10.76,.54,1.44,1.44,.63);
    // A pair of split oxblood standards, held clear of the arch.
    const pole=s*15.53;
    metal.rod(coal,[pole-2.52,20.68,-24.89],[pole+2.52,20.68,-24.89],.212,7);
    for(const dx of [-1.79,1.79]){
       d.rod(iron,[pole+dx,20.68,-24.94],[pole+dx,20.68,-24.07],.26,6);
       d.gem(brass,pole+dx,20.68,-25.09,.32);
    }
    const banner=(u,t)=>[pole+3.33*(u-.5),lerp(20.59,11.48+1.82*(1-Math.abs(2*u-1)),t),-24.88-.26*sin(pi*t)-.1*cos(TAU*u*2+t)];
    metal.patch(8,4,(u,t)=>[...banner(u,t),shade(0x761822,0xc8462b,.44+.22*sin(11*u+t))]);
    for(const dx of [0,1]){
       const edge=(u,v)=>{const [x,y,z]=banner(u,v);return [x,y,z-.09]};
       d.beam(brass,edge(dx,1),edge(.5,1),.11);
       for(let j=0;j<4;j++)d.beam(0xe2a05a,edge(dx,j/4),edge(dx,(j+1)/4),.092);
    }
    d.gem(0xe5ad58,pole,17.81,-25.31,.75,1.46,.126);
    d.gem(redCloth,pole,17.85,-25.42,.43,.89,.092);
 }
 metal.rod(0xc38c44,[0,42.42,-23.44],[0,42.42,10.46],.585,7);
 stone.block(l.sand,0,41.63,-22.63,2.82,2.69,2.43);
 metal.block(brass,0,43.01,-22.61,3.46,.69,3.08);
 // Wedge-shaped voussoirs, with space for the dark mortar at each joint.
 for(let j=0;j<19;j++){
    const a=(j+.027)/19,b=(j+.973)/19,c=[0xd1935f,0xdba365,0xc4854c,0xe3b273][j%4];
    const lo=j===9?10.98:11.26,hi=j===9?15.24:13.53;
    const pt=(u,v,z)=>[...vault(lerp(a,b,u),z,lerp(lo,hi,v)),c];
    stone.patch(2,1,(u,v)=>pt(u,v,-23.34));
    stone.patch(2,1,(u,v)=>pt(u,0,lerp(-23.34,-20.25,v)));
    stone.patch(2,1,(u,v)=>pt(u,1,lerp(-23.34,front,v)));
    for(const edge of [0,1])stone.patch(1,1,(u,v)=>pt(edge,u,lerp(-23.34,front,v)));
 }
 for(const z of [-19.94,-12.61,-6.55]){
    metal.hoop(0x673927,0,spring,z,11.57,.43,0,0,20,pi);
    for(const s of [-1,1])metal.block(0x58321e,11.5*s,11.26,z,.67,18.47,.71);
 }
 metal.gem(0x996030,0,33.21,-23.77,2.32,4.48,1.19);
 metal.gem(0xf8b045,0,33.18,-24.14,1.87,3.93,1.12);
 d.gem(0x994a1d,0,33.67,-24.96,1.03,1.87,.62);
 // The back wall and gantry are well behind the opening.
 metal.block(0x311c18,0,16.09,-5.95,23.44,29.18,1.76);
 for(const dx of [-9,-4.5,0,4.5,9]){
    metal.beam(0x61412b,[dx,22.09,-7.15],[0,30.94,-7.15],.59,.67);
    metal.block(copper,dx,23.21,-7.26,.31,2.6,.41);
 }
 metal.block(iron,0,22.62,-7.11,22.79,1.07,1.64);
 for(let i=-2;i<=2;i++){
    for(const y of [5.71,15.48])castingWindow(stone,metal,d,fire,4.48*i,-6.89,pi,y,4.23,1.43);
    metal.block(iron,4.48*i+2.25,12.82,-7.33,.43,21.87,.77);
 }
 metal.block(0x422621,0,13.19,-7.11,23.12,.89,2.65);
 metal.block(iron,0,28.07,castingZ,18.89,1.28,1.33);
 for(const s of [-1,1]){
    metal.beam(iron,[10.83*s,23.68,castingZ],[6.44*s,28.17,castingZ],.92,.95);
    d.beam(copper,[0,31.78,-12.58],[10.63*s,23.96,-12.58],.37);
 }
}

// The iron hoop is carried by two trunnions. Each link passes through
// its neighbour, from the lugs at the rim to the underside of the beam.
function crucible(stone,metal,d,fire,spots){
 const z=castingZ;
 const profile=[[2.61,12.31],[3.48,12.8],[4.79,14.04],[5.83,15.96],[6.28,18.15],[6.49,21.22]];
 const shell=(a,j,dr=0)=>atR(a,profile[j][0]+dr,profile[j][1],0,z);
 metal.patch(32,5,(u,v,i,j)=>[...shell(TAU*u,j),shade(0x4c3025,0xb67639,(i%2?.13:.36)+.12*cos(6*u)+.46*(1-v))]);
 for(let i=0;i<16;i++){
    const a=TAU*i/16;
    for(let j=0;j<4;j++)d.beam(0x593821,shell(a,j,.063),shell(a,j+1,.063),.23,.21);
    for(const y of [18.84,20.81])d.gem(0xe1a352,...atR(a,6.86,y,0,z),.22);
 }
 for(const [r,y,h,c] of [[2.47,12,.8,coal],[3.25,12.46,.49,brass],[6.77,19.59,3.11,0x3a302f],[6.92,18.11,.43,copper],[6.92,21.03,.53,brass]]){
    metal.drum(c,0,y,z,r,h,24);
 }
 metal.hoop(coal,0,21.38,z,6.56,.39,0,pi/2,24);
 fire.drum(0xf96c20,0,21.34,z,6.2,.21,24);
 fire.drum(0xffae33,0,11.55,z,2.22,.24,16);
 for(const s of [-1,1]){
    const x=6.58*s;
    metal.block(0x483128,x,20.99,z,1.45,3.2,2.76);
    metal.drum(0x251c1c,x,20.28,z,1.22,2.61,12,pi/2);
    d.drum(brass,x,20.28,z-1.38,.75,.46,10,pi/2);
    d.gem(iron,x,20.28,z-1.62,.43,.41,.24);
    metal.rod(0x251d1c,[x,22.04,z],[x,28.56,z],.237,6);
    for(let j=0;j<6;j++){
       const ry=j%2?.99:-.31;
       metal.hoop(j%2?0x50403b:0x382b26,x,22.31+1.111*j,z,.713,.233,ry,0,9);
    }
    metal.block(copper,x,28.23,z,1.41,1.75,1.69);
 }
 // White-hot stream with a flared lip, a narrow middle and a splash foot.
 fire.patch(16,14,(u,v,i,j)=>{
    const r=.437+Math.pow(1-v,7)*1.18+Math.pow(v,9)*.923;
    return [...atR(TAU*u,r,lerp(6.92,11.74,v),0,z),i%4===1?0xffac22:0xffed8a];
 });
 for(let j=0;j<5;j++)stone.block(j%2?0xc28953:0xb28053,0,1.87+.38*j,-29.3+1.17*j,25.24-.63*j,.54,1.62);
 stone.block(0xb7814a,0,2.54,-16.47,26.36,2.37,17.11);
 for(const [r,y,h,c] of [[10.3,4.09,1.14,0x67412f],[9.71,4.81,.56,flagstone],[8.87,5.68,1.35,0x874926],[8.92,6.49,.48,0x4b2a1c]]){
    stone.drum(c,0,y,z,r,h,24);
 }
 for(let j=0;j<20;j++){
    const a=j*TAU/20;
    d.block(0xa87040,...atR(a,8.83,5.67,0,z),.56,1.32,.56,0,a);
 }
 metal.hoop(0x9e5922,0,6.88,z,8.44,.62,0,pi/2,24);
 fire.patch(32,10,(u,v)=>[...atR(TAU*u,8.09*v,6.89+.58*(1-v)**6,0,z),shade(0xffdb41,0xf45209,v)]);
 for(let i=0;i<15;i++){
    const t=TAU*i/15,r=1.48+.32*cos(i*9);
    fire.gem(i%2?0xffd330:0xff9122,...atR(t,r,7.38+.16*sin(i),0,z),.18,.42+.27*cos(i*4),.18);
 }
 // Three radial bands give the droplets different flight times.
 for(let i=0;i<18;i++){
    const angle=i*TAU/18,r=3.31+.69*(i%3);
    fire.gem(0xff9b22,...atR(angle,r,8.5+i%2,0,z),.092,.161,.092);
 }
 spots.push([0,8.2,z-1.7,23.5,0xff6512,.54],[0,11.51,z-1.29,11.3,0xffb633,.49],[0,21.91,z-1.1,18,0xff6817,.26]);
}

function forgeHeat(m,ctx){
 // Warm the inner stone, the floor and the fluting without a shadow-casting
 // point light. Reuse the patina coordinates and the map's existing clock.
 const mat=m.material,prior=mat.onBeforeCompile,key=mat.customProgramCacheKey();
 mat.onBeforeCompile=function(s,renderer){
   prior.call(this,s,renderer);s.uniforms.uPour=ctx.time;
   s.fragmentShader='uniform float uPour;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`
     #include <emissivemap_fragment>
     vec3 distToPour=(vEtch-vec3(0.,9.65,-15.7))*vec3(.89,.85,1.);
     float heat=1.-smoothstep(1.9,15.2,length(distToPour));
     float bounce=1.-smoothstep(2.6,16.8,length(vEtch-vec3(0.,16.,-15.7)));
     float portal=1.-smoothstep(0.,2.,length((vEtch.xz-vec2(0.,-14.))/vec2(11.,9.)));
     totalEmissiveRadiance+=vec3(.069,.013,.001)*portal*smoothstep(10.,21.,vEtch.y)*(1.-smoothstep(25.,30.,vEtch.y));
     float flutter=.938+.059*sin(5.3*uPour)+.041*sin(11.7*uPour+vEtch.z);
     totalEmissiveRadiance+=vec3(1.,.246,.018)*flutter*(heat*heat*.94+bounce*.055)*(.29+1.84*diffuseColor.r);
   `);
 };
 mat.customProgramCacheKey=()=>key+'-pour-v1';
}

function movingMetal(fire,ctx){
 const mat=fire.material;
 mat.onBeforeCompile=s=>{
   s.uniforms.uPour=ctx.time;
   s.vertexShader='uniform float uPour; varying vec3 vPour;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 p=position-vec3(0.,0.,-15.7);
      float r=length(p.xz);
      if(r>3. && r<5. && p.y>8. && p.y<10.){
         float group=floor((r-3.)/.69);
         float phase=mod(floor(atan(p.x,p.z)*2.864789+.5)+18.,18.);
         float age=fract(uPour*(1.27-.13*group)+.31*phase+.27*floor(p.y));
         transformed.xz+=p.xz*(age*.91-.51);
         transformed.y+=6.46-floor(p.y)+(2.65+.87*group)*4.*age*(1.-age);
      }else if(r<2.5 && p.y>7. && p.y<11.96){
         float phase=p.y*2.3+uPour*11.;
         transformed.xz+=p.xz*(.054*sin(phase)+.032*sin(phase*1.7));
         transformed.x+=.064*sin(uPour*5.+p.y*1.9);
      }
      vPour=p;
   `);
   s.fragmentShader='uniform float uPour; varying vec3 vPour;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 p=vPour;
      float r=length(p.xz);
      if(r<8.35 && p.y>6.77 && p.y<11.97){
         float wave=sin(4.3*r-6.*uPour+.27*sin(2.7*p.z+uPour));
         float run=sin(3.*p.y+13.*uPour+4.*p.x);
         diffuseColor.rgb+=vec3(.61,.41,.097)*(.24+.19*wave+.16*run+.83*(1.-smoothstep(.6,2.4,r)));
      }else if(r<6.4 && p.y>21.1 && p.y<21.6){
         float swirl=sin(r*3.03-3.7*uPour+.41*sin(p.z*3.+uPour*.7)+sin(p.x*2.5-uPour*.4));
         diffuseColor.rgb*=.73+.27*swirl+.21*(1.-smoothstep(2.6,6.4,r));
         diffuseColor.rgb+=vec3(.34,.204,.029)*(1.-smoothstep(1.,6.11,r));
      }else if(p.x< -104. && p.y>4.){
         float dt=mod(uPour+3.,13.);
         diffuseColor.rgb+=vec3(.58,.87,.93)*((1.-smoothstep(0.,.73,dt))+smoothstep(11.47,13.,dt));
      }else if(p.x>-47. && p.z>-17.){
         diffuseColor.rgb*=.942+.084*sin(uPour*3.7+p.x*.54)+.053*sin(uPour*5.49+p.y);
      }
   `);
 };
 mat.customProgramCacheKey=()=>'molten-bronze-v1';
}

export function breach(g,ctx,gy,chimneys){
 const near=closeWork(g,ctx,498),spots=[];
 const masonry=fired(new Garden(g,'Firebrick and stepped stacks','stone',true));
 const stone=new Garden(g,'Sandstone casting vault','stone',true);
 const metal=new Garden(g,'Bronze crucible and tiled roofs','wood',true);
 const fire=new Garden(g,'Liquid bronze and lit windows','light');
 const detail=new Garden(near,'Brass inlays, chains and furnace tools','wood');
 metal.material.roughness=.57;metal.material.metalness=.23;
 detail.material.roughness=.63;detail.material.metalness=.21;
 for(const batch of [metal,stone,detail])forgeHeat(batch,ctx);
 movingMetal(fire,ctx);
 roofTiles(metal);
 ashlar(stone);
 worksYard(stone,metal,detail,fire,gy,spots);
 provingGround(g,ctx,gy,chimneys,stone,metal,detail,fire);
 foundryHall(masonry,stone,metal,detail,fire);
 foundryRoof(masonry,metal,detail,fire,chimneys,g);
 castingPorch(stone,metal,detail,fire);
 crucible(stone,metal,detail,fire,spots);
 finish(near,masonry,stone,metal,detail,fire);
 halos(g,'Heat above the pour',spots,ctx.scale,.88);
}

// Staggered large blocks on the stone shell, flagstones on the apron.
// Sample local coordinates so the joints stay put as the camera turns.
function ashlar(k){
 const mat=k.material,prior=mat.onBeforeCompile,key=mat.customProgramCacheKey();
 mat.onBeforeCompile=function(s,renderer){
   prior.call(this,s,renderer);
   s.fragmentShader=s.fragmentShader.replace('vec2 uvStone=',`
     vec3 plane=cross(dFdx(vEtch),dFdy(vEtch));
     bool paving=abs(plane.y)>max(abs(plane.z),abs(plane.x));
     vec2 blocks=paving?vEtch.xz/vec2(5.4,3.35):vec2((vEtch.x+vEtch.z)/3.96,vEtch.y/2.07);
     blocks.x+=mod(floor(blocks.y),2.)*.5;
     vec2 edge=abs(fract(blocks)-.5);
     float seam=max(edge.x,edge.y);
     float px=max(.007,fwidth(seam));
     float coverage=smoothstep(.483-px,.483+px,seam);
     float flake=texture2D(uEtch,floor(blocks)*.032).r;
     float crisp=1.-smoothstep(.28,1.,max(fwidth(blocks.x),fwidth(blocks.y)));
     diffuseColor.rgb*=mix(1.,.59+.68*flake-.31*coverage,crisp);
     if(vEtch.y<1.63 && abs(vEtch.x)<44.6){
        vec2 yard=vEtch.xz;
        vec2 side=vec2(abs(yard.x),yard.y);
        float shadeAt=smoothstep(-14.,-6.,yard.y);
        shadeAt=max(shadeAt,1.-smoothstep(0.,1.,length((side-vec2(29.4,-17.4))/vec2(8.8,5.8))));
        shadeAt=max(shadeAt,1.-smoothstep(.62,1.,length((side-vec2(40.,-15.4))/vec2(3.5,6.1))));
        shadeAt=max(shadeAt,1.-smoothstep(.24,1.,length((yard+vec2(21.89,33.84))/vec2(6.61,4.53))));
        shadeAt=max(shadeAt,1.-smoothstep(.37,1.,length((yard-vec2(26.,-34.))/vec2(9.61,5.53))));
        shadeAt=max(shadeAt,1.-smoothstep(.32,1.,length((side-vec2(36.52,-28.48))/vec2(4.13,6.42))));
        shadeAt=max(shadeAt,1.-smoothstep(.61,1.,length((yard+vec2(0.,16.))/vec2(23.,14.))));
        diffuseColor.rgb*=1.-.5*shadeAt;
     }
     vec2 uvStone=`);
 };
 mat.customProgramCacheKey=()=>key+'-ashlar-v1';
}

// Pillardrop seals have a cold inlay. An interrupted outer ring and
// mismatched halves on the test stone show where the seal has given way.
function trialStone(stone,metal,d,fire,x,y,z,angle,worn=false){
 const b=stone.at(x,y,z,angle),f=metal.at(x,y,z,angle),r=fire.at(x,y,z,angle);
 const lit=worn?0x45949e:0x64deee;
 b.block(0x694337,0,.42,0,12.3,1.41,5.54);
 for(const s of [-1,1]){
    const height=worn&&s===1?8.37:10.71;
    b.block(worn?0x4c3d39:0x746159,s*2.45,height*.5,0,4.85,height,2.76,worn?s*.056:0);
    b.block(flagstone,s*5.82,3.84,-.04,1.92,6.84,4.29,-.12*s);
    f.block(brass,s*5.53,6.95,-.02,2.41,1.18,4.52);
    for(const dx of [-.62,.62])d.gem(0x704331,...b.p(s*5.55+dx,6.95,2.31),.17);
    b.block(l.ochre,s*6.17,1.29,0,2.54,1.39,4.95);
 }
 const line=(a,b,t=.094)=>r.beam(lit,[a[0],a[1],1.546],[b[0],b[1],1.546],t,.09);
 r.wheel(lit,0,5.48,1.53,3.26,.091,20);
 r.wheel(lit,0,5.48,1.53,2.52,.056,16);
 for(let j=0;j<8;j++){
    const a=j*pi/4,h=(j+1)*pi/4;
    const q=(r,t)=>[r*cos(t),5.48+r*sin(t)];
    line(q(4.19,a),q(2.97,a),.11);
    line(q(1.89,a),q(.61,(a+h)*.5));
    line(q(.61,(a+h)*.5),q(1.89,h));
    if(j%2===0)line(q(4.19,a),q(2.52,a+.34),.085);
 }
 for(const s of [-1,1]){
    const cut=[[s*4.68,10],[s*2.61,8.56],[s*3.23,7.81],[s*1.98,6.95],[s*2.27,6.61]];
    for(let j=0;j<cut.length-1;j++)f.beam(throat,[...cut[j],1.46],[...cut[j+1],1.46],.181,.125);
 }
}

// Oxblood canopies bow between their tie points. The potters' staves,
// tools and little brass globes share the close-detail buffer.
function workbench(m,d,fire,x,z){
 const y=1.575;
 for(const s of [-1,1]){
    for(const t of [-1,1]){
       m.block(0x613720,x+s*5.48,y+3.39,z+t*3.42,.37,6.97,.37);
       d.gem(brass,x+s*5.48,y+6.91,z+t*3.42,.26,.42,.26);
       m.block(l.oak,x+s*3.76,y+.97,z+t*1.04,.47,2.16,.46);
    }
    m.beam(iron,[x+s*5.48,y+6.86,z-3.42],[x+s*5.48,y+6.86,z+3.42],.23);
    d.beam(l.oak,[x+s*3.76,y+.67,z-1.11],[x+s*3.76,y+1.54,z+1.11],.27);
 }
 m.patch(10,6,(u,v)=>[x+(u-.5)*11.21,y+6.97+1.81*sin(v*pi)-1.01*sin(pi*u)+.17*cos(u*TAU*4.01),z+(v-.5)*7.23,shade(redCloth,0xdd774b,.32+.21*cos(u*TAU*4))]);
 m.block(0x8a4828,x,y+2.11,z,8.71,.44,2.73);
 d.block(brass,x,y+2.18,z-1.42,8.71,.19,.13);
 for(let i=0;i<4;i++){
    const px=x-3.21+1.88*i,h=.47+.38*cos(i*.92);
    d.drum(i%2?l.ash:0x8d5027,px,y+2.36+h,z,.64,2*h,8);
    d.drum(l.gold,px,y+2.42+2*h,z,.682,.21,8);
    if(i===2)fire.gem(0x57ceed,px,y+2.98+2*h,z,.33,.57,.33);
 }
 for(let j=0;j<3;j++)d.rod(iron,[x+3.74,y+.079,z-2.08-j*.4],[x+4.73,y+4.21+j*.57,z-1.68-j*.37],.133,5);
}

function breachCart(m,d,x,z){
 const cart=m.at(x,1.575,z,-.48),f=d.at(x,1.575,z,-.48);
 cart.block(l.oak,0,1.65,0,8.06,.82,4.42);
 for(const s of [-1,1]){
    cart.block(0x894928,0,2.35,2.2*s,8.35,1.39,.36);
    cart.block(l.oak,4.01*s,2.35,0,.361,1.39,4.25);
    f.block(brass,0,3.08,2.2*s,8.47,.19,.41);
    for(const v of [-1,1]){
       const u=v*2.72,w=s*2.71;
       cart.wheel(iron,u,1.44,w,1.27,.211,12);
       f.rod(brass,[u,1.44,w-.43],[u,1.44,w+.43],.34,7);
       for(let i=0;i<4;i++){
          const dx=1.18*cos(i*pi/4),dy=1.18*sin(i*pi/4);
          f.beam(0xb78047,[u-dx,1.44-dy,w],[u+dx,1.44+dy,w],.147);
       }
       f.block(iron,3.71*v,2.37,s*2.43,.433,1.53,.17);
    }
    cart.beam(l.oak,[-3.38,1.35,s*1.31],[-9.02,.52,s*1.29],.38);
    const u=s*1.87;
    cart.post(0xae6a31,u,3.22,0,1.65,1.98,12);
    cart.cap(0xd09440,u,4.56,0,1.65,.89,12,.43);
    f.post(iron,u,4.26,0,1.69,.29,12);
    cart.post(l.gold,u,5.15,0,.81,.41,10);
    f.wheel(brass,u,5.61,0,.439,.124,9);
    for(let i=0;i<8;i++)f.gem(l.gold,u+1.66*cos(i*pi/4),3.87,1.66*sin(i*pi/4),.138);
 }
}

function shaman(d,x,y,z,angle,work=false){
 const f=d.at(x,y,z,angle);
 f.cap(0x721c20,0,1.56,0,1.06,2.84,8,.55);
 for(let i=0;i<5;i++){
    const t=i*TAU/5;
    f.beam(i%2?0x9e2824:0x542225,[sin(t)*1.01,.39,cos(t)*1.01],[sin(t)*.62,2.54,cos(t)*.62],.124);
 }
 f.block(0xd49248,0,2.98,.685,.23,.83,.19);
 f.cap(redCloth,0,3.06,0,.61,.87,8,1.23);
 f.post(0x462420,0,2.64,0,.72,.238,8);
 f.post(0xc98c43,0,.342,0,1.045,.193,8);
 f.post(0xd99c50,0,3.41,0,.834,.147,8);
 f.cap(0x802326,0,4.02,0,.698,1.25,8,.44);
 f.cap(0x511927,0,4.82,0,.334,.43,7,.062);
 f.block(0x42201c,0,4.02,.467,.85,.782,.391);
 for(const s of [-1,1]){
    const wrist=[s*.522,work?3.74:2.33,work?1.65:.82];
    f.beam(redCloth,[s*.581,3.26,0],[s*.93,2.69,.51],.63);
    f.beam(0x8b2925,[s*.93,2.69,.51],wrist,.587);
    f.gem(l.gold,...wrist,.31);
 }
 if(work)f.rod(brass,[.53,3.42,1.41],[.53,4.61,2.31],.118,6);
}

function worksYard(stone,metal,d,fire,gy,spots){
 const rng=seed(734),y=1.575;
 stone.block(0xab7951,0,-1.16,-3,89,5.47,77);
 for(let j=-7;j<=7;j++){
    const x=5.67*j;
    stone.block(j%2?0xb88961:0xd2a477,x,.31,-41.64,5.63,2.83,1.83);
    if(Math.abs(j)<3){
       stone.block(0xbb916b,x,-.02,-43.58,5.62,2.12,2.45);
       stone.block(0xad845e,x,-.34,-45.88,5.62,1.71,2.26);
    }
 }
 // Broken stones and slag along the exposed margins, leaving the lane open.
 for(let i=0;i<55;i++){
    let x=rng()*86-43,z=-42.88-rng()*2.29;
    if(Math.abs(x)<17.1)continue;
    if(i%2){z=32-rng()*63;x=(i%4===1?1:-1)*(44.52+rng()*3.26)}
    const r=.41+1.23*rng(),h=gy(x,z);
    if(h<2)d.oval(shade(0x6e5041,flagstone,rng()),x,h-.33,z,1.32*r,.84*r,r,i);
 }
 workbench(metal,d,fire,28.6,-17.41);
 workbench(metal,d,fire,-30.21,-17.23);
 trialStone(stone,metal,d,fire,26,y,-34,pi+.45);
 spots.push([24.87,7.08,-36.32,10.16,0x2cd6ff,.41]);
 shaman(d,21.74,y,-36.43,.46,true);
 fire.gem(0x80eafb,23.24,y+4.59,-34.59,.273,.39,.24);
 spots.push([23.24,y+4.59,-34.62,3.7,0x34e8ff,.69]);
 shaman(d,10.24,y,-31.08,2.45);
 shaman(d,-23.53,y,-22.27,-.96,true);
 shaman(d,-9.48,3.73,-23.97,-1.22);
 shaman(d,33.74,y,-22.7,2.23);
 breachCart(metal,d,-21.86,-33.85);
 for(const s of [-1,1]){
    for(let j=0;j<3;j++)cask(metal,d,s*(39.86-(j===2?.23:0)),j===2?6:y,-13.23-4.46*(j===2?.5:j));
    for(let j=0;j<2;j++){
       const x=36.52*s,z=-26.61-j*3.73;
       metal.block(l.oak,x,2.95,z,4.21,2.79,3.67);
       for(const dir of [-1,1])d.block(0x9c6642,x+1.59*dir,3.07,z,.33,3.02,3.86);
       d.beam(l.cedar,[x-1.63,1.94,z-1.93],[x+1.63,4.32,z-1.93],.33);
    }
 }
}

// The old proving-ground clock remains thirteen seconds. A charge lights
// the fractured inlay and a low, broken wave rolls out across the scorched
// pad. All of the sparks and both rings use one draw, only while visible.
function sealPulse(g,ctx,x,y,z){
 const plume=new Garden(g,'Proving ground discharge','light');
 const rnd=seed(5761);
 for(const r of [1.8,2.22]){
    plume.patch(40,2,(u,v,i,j)=>[...atR(u*TAU,r+v*.31,.064+v*.04),j===1?(i%3?0xd48838:0xffcd73):0x000000]);
 }
 for(let j=0;j<27;j++){
    const a=j*2.4,r=.56+rnd()*1.26,h=.57+rnd()*1.42;
    const c=j%4?0xffb344:0xffebaa;
    plume.beam(c,atR(a,r*.71,h*.71),atR(a,r,h),.027+rnd()*.046);
 }
 const {material}=plume;
 material.transparent=true;material.blending=T.AdditiveBlending;material.depthWrite=false;
 const mesh=plume.mount();mesh.visible=false;mesh.raycast=()=>{};
 mesh.position.set(x,y,z);
 ctx.anim.push(t=>{
    const dt=(t+3)%13;
    mesh.visible=dt<1.06&&ctx.active();
    if(!mesh.visible)return;
    const phase=dt/1.06,radius=1+7.18*Math.sqrt(phase);
    mesh.scale.set(radius,.26+5.24*sin(pi*phase),radius);
    material.opacity=(1-phase)**2*1.57;
 });
}

function provingGround(g,ctx,gy,chimneys,stone,metal,d,fire){
 const rnd=seed(6534);
 // Sink the magazine backs into earth and buttress their iron doors.
 for(let i=0;i<3;i++){
    const x=-77-23.8*i,z=-74+i*6.26,y=gy(x,z),a=2.28;
    metal.oval(0x9e6946,x,y-5.02,z,12.77,15.12,12.21,0,true);
    const b=stone.at(x,y,z,a),f=metal.at(x,y,z,a),trim=d.at(x,y,z,a);
    b.block(l.earth,0,.56,8.23,12.13,12.1,4.94);
    b.block(l.ochre,0,4.16,9.54,11.72,6.01,3.31);
    stone.patch(14,1,(u,v)=>[...b.p(4.92*cos(u*pi)*v,5.67+4.92*sin(u*pi)*v,11.38),0x775338]);
    b.arch(0xb97c46,0,5.67,10.11,4.23,2.15,3.19,11,l.sand);
    f.block(iron,0,2.36,11.27,6.52,6.89,.48);
    f.rod(0x4f3430,[0,5.56,10.29],[0,5.56,11.6],3.28,14);
    for(let j=-3;j<=3;j++){
       const h=5.61+Math.sqrt(3.26**2-(.911*j)**2);
       trim.block(j%2?0x5b3d32:0x664735,j*.911,h*.5,11.65,.883,h,.163);
    }
    f.block(coal,0,5.64,11.81,6.68,.44,.48);
    f.block(brass,0,6.72,11.89,1.13,.37,.43);
    for(const s of [-1,1]){
       b.block(0xc99459,s*4.91,1.04,11.17,2.87,10.23,3.19);
       b.block(l.sand,s*4.91,5.77,11.14,3.41,.88,3.52);
       f.block(copper,0,3.59+s*2.08,11.79,6.6,.39,.54);
       trim.block(iron,1.31*s,3.59,11.91,.43,5.27,.43);
       for(const dx of [-2.45,-.74,.74,2.45])trim.gem(brass,dx,3.59+s*2.08,12.14,.17);
    }
    f.gem(brass,0,3.7,12,1.04,1.67,.21);
    f.gem(0x802d1e,0,3.7,12.14,.67,1.08,.16);
    b.block(l.ash,0,-.64,12.45,12.94,1.85,3.37);
    for(let j=0;j<14;j++){
       const p=atR(rnd()*TAU,8.54+rnd()*3.32,0,x,z);
       if((p[0]-x)*sin(a)+(p[2]-z)*cos(a)>5.21)continue;
       const u=.91+rnd()*2.47;
       d.oval(shade(l.earth,l.ochre,rnd()),p[0],gy(p[0],p[2])+.27,p[2],u,u*1.07,u*.95,j);
    }
 }
 // Low counterforts on the ridge and a flagstone path under their lee.
 const a=.152,by=gy(-68,-27),wall=stone.at(-68,by,-27,a),cap=metal.at(-68,by,-27,a);
 wall.block(0x89512d,0,-3.2,0,39,21.36,3.87);
 wall.block(0xb8895e,0,7.56,0,39.81,.87,4.64);
 for(let i=-2;i<=2;i++){
    const x=i*9.35;
    wall.block(flagstone,x,-1.39,-.51,3.27,19.71,5.88);
    wall.block(l.ochre,x,1.51,-3.37,2.69,12.69,2.28,-.247);
    cap.block(iron,x,8.68,-.51,3.83,.74,6.42);
    cap.block(brass,x,8.19,-.51,3.31,.31,6.04);
    cap.block(0xac7c47,x,9.14,-.51,2.97,.37,5.41);
    if(i<2){
       const mid=x+4.68;
       wall.block(0x69412e,mid,2.62,-1.98,4.61,6.89,.44);
       cap.block(i%2?0x802e1e:0x783024,mid,3.42,-2.26,3.46,5.11,.21);
       cap.gem(brass,mid,3.42,-2.48,1.11,1.94,.24);
       cap.gem(0x67291a,mid,3.42,-2.59,.64,1.31,.26);
       wall.block(flagstone,mid,6.16,-2.28,5.28,.57,1.16);
    }
 }
 const x=-120,z=-20,y=gy(x,z)+1.24;
 // Follow the actual shelf rather than bridging the ridge with flat slabs.
 // The two buried skirts meet both the apron and the round testing dais.
 const lane=(t,v)=>{
    const px=-43.92-71.86*t,pz=-34.9-8.41*sin(t*pi)+3.24*t+v;
    const surface=gy(px,pz);
    let h=Math.max(surface,gy(px-1,pz),gy(px+1,pz),gy(px,pz+1.3),gy(px,pz-1.3))+.71;
    h=lerp(h,1.52,Math.max(0,1-t*11));
    h=lerp(h,y-.07,Math.max(0,1-(1-t)*16));
    return [px,h,pz];
 };
 stone.patch(42,6,(u,v,i,j)=>{
    const [px,h,pz]=lane(u,(v-.5)*10.32),edge=Math.abs(j-3);
    return [px,h-(edge===3?2.76:0),pz,edge===3?0x784934:edge===2?0x966342:0xb18660];
 });
 for(let i=1;i<24;i++){
    const t=i/24,v=i%2?4.81:-4.91;
    const [px,h,pz]=lane(t,v);
    d.oval(shade(0x774332,flagstone,rnd()),px,h-1.31,pz,1+rnd(),1.37,.91,i);
 }
 stone.drum(0x6b4637,x,y-2.87,z,14.41,5.68,24);
 stone.drum(0x49342a,x,y-.23,z,11.62,.48,24);
 metal.hoop(0xb4733f,x,y+.03,z,9.87,.22,0,pi/2,24);
 for(let i=0;i<16;i++){
    const a=TAU*i/16;
    d.block(l.ochre,...atR(a,12.91,y+.15,x,z),.65,.48,2.14,0,a);
 }
 trialStone(stone,metal,d,fire,x,y,z,2.83,true);
 chimneys.push([g.position.x+x,g.position.y+y+3.27,g.position.z+z,0x5a5048,-20,6,.31]);
 sealPulse(g,ctx,x+.72,y+.31,z-2.62);
}

function roofTiles(batch){
 const mat=batch.material,prior=mat.onBeforeCompile,key=mat.customProgramCacheKey();
 mat.onBeforeCompile=function(s,renderer){
   prior.call(this,s,renderer);
   s.fragmentShader=s.fragmentShader.replace('vec2 uvStone=',`
     vec3 pTile=vEtch;
     float roofFace=35.75-.742*abs(pTile.z-12.);
     float gableFace=42.24-.727*abs(pTile.x);
     float onGable=step(abs(pTile.y-gableFace),.38)*step(pTile.z,10.31)*step(-23.04,pTile.z);
     float onWing=step(abs(pTile.y-roofFace),.32);
     vec2 course=mix(vec2(pTile.x,abs(pTile.z-12.)),vec2(pTile.z,abs(pTile.x)),onGable)/vec2(1.11,.83);
     course.x+=mod(floor(course.y),2.)*.5;
     float weather=texture2D(uEtch,floor(course)*.049).r;
     float edge=max(abs(fract(course.x)-.5),abs(fract(course.y)-.5));
     float fs=max(fwidth(edge),.016);
     float grout=smoothstep(.468-fs,.468+fs,edge);
     float alpha=max(onGable,onWing)*(1.-smoothstep(.45,1.28,length(fwidth(course))));
     diffuseColor.rgb*=mix(1.,.65+.76*weather-.34*grout,alpha);
     vec2 uvStone=`);
 };
 mat.customProgramCacheKey=()=>key+'-tile-v1';
}

// Static towers are seated on four independent foundations. Only the jib
// and its slung load pivot. The original two sweeps and fixed derrick stay.
function derrick(g,ctx,root,ironwork,inlay,lamp,glints,index,x,z,ground){
 const stand=ground(x,z),a=Math.atan2(z,-x);
 const floor=root.at(x,stand,z,0);
 let deck=stand+4;
 const feet=[];
 for(const s of [-1,1])for(const t of [-1,1]){
   const X=x+s*3.44,Z=z+t*3.44,y=ground(X,Z);
   deck=Math.max(deck,y+2.2);
   feet.push([X,y,Z]);
 }
 const pivot=Math.max(stand+38,deck+26),h=pivot-deck;
 root.block(l.earth,x,deck-11.59,z,9.41,22.76,9.41);
 for(let k=0;k<4;k++)root.block(l.ochre,x,deck-2.15-4.41*k,z,9.46,.79,9.46);
 ironwork.drum(l.iron,x,deck+1.27,z,3.73,.72,8);
 for(const [u,y,w]of feet){
   const low=Math.min(deck-2,y-8);
   root.block(l.earth,u,(deck+low)/2,w,3.63,deck-low+1.17,3.63);
   root.block(l.ochre,u,deck-1.1,w,4.11,1.31,4.11);
   const p=[x+.551*(u-x),pivot-1,z+.551*(w-z)];
   ironwork.beam(l.oak,[u,deck,w],p,1.12);
   inlay.rod(copper,[u,deck+.1,w],[u,deck+1.26,w],1.04,7);
 }
 floor.block(l.iron,0,deck-stand,.15,10.11,1.82,10.23);
 for(let i=1;i<4;i++){
   const y=deck+i*h*.254,r=3.66-.424*i;
   for(const s of [-1,1]){
     ironwork.block(l.iron,x+r*s,y,z,.84,1.05,r*2.22);
     ironwork.block(l.iron,x,y,z+r*s,r*2.22,1.05,.84);
     ironwork.beam(l.cedar,[x-r*s,y,z+r*s],[x+r*s,y-h*.249,z+(r+.29)*s],.71);
     ironwork.beam(l.cedar,[x+r*s,y,z+r*s],[x+(r+.26)*s,y-h*.249,z-(r+.23)*s],.71);
   }
 }
 ironwork.drum(iron,x,pivot-.87,z,4.58,1.32,12);
 ironwork.drum(l.gold,x,pivot-.19,z,4.1,.61,12);
 const arm=group(g,'Salvage crane '+(index+1)),w=new Garden(arm,'Travelling jib','wood',true);
 arm.position.set(x,pivot,z);
 for(const s of [-1,1]){
    w.beam(l.cedar,[-7.66,2.06,s*1.02],[38.93,9.79,s*1.02],1.11);
    w.beam(l.oak,[-7.51,4.53,s],[38.87,12.22,s],.83);
    w.beam(l.oak,[0,0,1.61*s],[0,18.61,s*.41],1.21);
    w.beam(l.iron,[0,17.67,s*.62],[37.84,12.36,s],.39);
    w.beam(iron,[0,17.67,s*.62],[-7.21,4.92,s],.34);
    for(let i=0;i<11;i++){
      const u=-6.36+3.95*i,y=2.22+i*.65;
      const d=i%2?-1:1;
      w.beam(i%3?copper:l.sand,[u,y+(d>0?0:2.55),s],[u+3.95,y+.658+(d<0?0:2.55),s],.46);
    }
    w.block(iron,-5.81,2.46,1.44*s,5,5.72,.48);
    w.rod(iron,[37.26,11.51,s*.56],[37.26,-13.68,s*.56],.193,5);
    w.beam(copper,[37.26,-13.68,s*.56],[37.26,-18.41,3.13*s],.364);
    w.block(iron,37.26,-19.33,s*3.23,1.1,3.54,.47);
 }
 w.block(l.earth,-5.81,2.46,0,4.91,5.71,3.19);
 w.block(iron,0,.88,0,4.88,1.41,4.67);
 for(const x of [0,37.26]){
    const y=x===0?18.08:11.47;
    w.drum(l.iron,x,y,0,1.71,2.57,10,pi*.5);
    for(const s of [-1,1])w.drum(l.gold,x,y,s*1.43,1.17,.49,9,pi*.5);
 }
 w.block(l.oak,37.26,-21.05,0,8.29,.94,7.04);
 if(index===2)w.block(l.sand,37.26,-18.63,0,6.21,4.26,5.67);
 else{
   w.block(l.iron,37.26,-19.82,0,7.62,1.72,6.21);
   for(let k=0;k<3;k++)w.drum(index?l.bronze:l.cedar,37.26,-18.13,-1.88+k*1.86,.83,6.98,7,0,0,pi*.5);
 }
 w.mount();arm.rotation.y=a;
 if(index!==1)ctx.anim.push(t=>{if(ctx.active())arm.rotation.y=a+.5*sin(t*.25+index*2)});
 for(const s of [-1,1]){
   lamp.gem(l.light,x+3.51*s,deck+1.61,z+3.51*s,.89,1.44,.89);
   glints.push([x+3.51*s,deck+1.61,z+3.51*s,10.42,l.light,.66]);
 }
}


export function heapworks(g,ctx,fl){
 const ground=(x,z)=>ctx.heightAt(g.position.x+x,g.position.z+z);
 const rng=seed(834),near=closeWork(g,ctx,518);
 const mound=new Garden(g,'Slag and freestone','stone',true),
   metal=new Garden(g,'Discarded engines','wood',true),
   inlay=new Garden(near,'Scrap and shavings','stone'),
   lamps=new Garden(g,'Salvage lamps','light'),spots=[];
 const gears=[[],[],[]];
 const crest=r=>fl+21.26*Math.sqrt(Math.max(0,1-r*r/(44*44)));
 mound.patch(32,10,(u,v,i,j)=>{
   const r=44*v,a=u*TAU;
   return [r*cos(a),crest(r)-1.5-5*v+.76*sin(a*9)*v,.82*r*sin(a),shade(l.earth,coal,.24+.48*rng())];
 });
 for(let i=0;i<128;i++){
   const a=2.39996*i,r=46*Math.sqrt((i+.6)/128);
   const x=cos(a)*r,z=sin(a)*r*.82,h=ground(x,z);
   const y=Math.max(crest(r)-2.16-4*r/44,h);
   if(i%5===2&&r>26)mound.oval(0x634531,x,y-4.13,z,4.45,4.72,3.39,a);
   const col=shade(0x58362b,0xb27346,rng());
   if(i%5===0){
      const size=(i%10?4.52:8.37)+rng()*3.72;
      // Bury a portion of each tilted wheel in the slag.
      gears[(i/5)%3].push([x,y+.39,z,a,size*.1,-pi/2+1.02*sin(1.36*i),i*.72]);
   }else if(i%5===2){
     const w=rng()*6.87+3.57;
     mound.block(i%3===0?bone:0x987452,x,y-.71,z,w,4.28,w*.72,.42*rng(),a,.53*rng());
   }else if(i%4===0){
     const tip=[x+sin(a)*9,y+2.61,z+cos(a)*9];
     metal.rod(i%8?iron:copper,[x,y-2,z],tip,1.39,8);
     inlay.rod(black,between([x,y-2,z],tip,.947),between([x,y-2,z],tip,1.011),1.19,8);
   }else {
     mound.oval(col,x,y-1.49,z,3.01+3.46*rng(),3.71,4.17,i);
     if(i%3)metal.block(i%2?l.iron:0x784533,x,y+1.18,z,11,1.14,1.13,0,a,.68*sin(a));
   }
   for(let k=0;k<3;k++){
     const u=x+3.04*(rng()-.5),v=z+2.61*(rng()-.5),yy=Math.max(ground(u,v),crest(Math.hypot(u,v/.82))-2.05-5*r/44);
     inlay.gem(k===0?copper:k===1?l.ash:0x423735,u,yy+.63,v,.83,.94,1.39,a);
   }
 }
 for(let j=0;j<gears.length;j++){
   const teeth=new Garden(g,'Scrapped flywheels '+j,'stone',true);
   teeth.material.metalness=.32;
   const c=[0x835035,0x9e6e33,0x3b5354][j];
   gear(teeth,0,0,0,10,0,c,12+j*2);
   teeth.hoop(l.iron,0,0,0,5.91,.6,0,0,16);
   teeth.drum(j===0?copper:0xe6c07d,0,0,2.14,1.61,1.18,7,pi/2);
   repeatCarving(teeth,gears[j]);
 }
 for(const [i,a] of [.6,2.7,4.6].entries()){
   derrick(g,ctx,mound,metal,inlay,lamps,spots,i,70*cos(a),56*sin(a),ground);
 }
 finish(near,mound,metal,inlay,lamps);halos(g,'Hoist light',spots,ctx.scale,.73);
}


const soul=0x82e5fb;
function bell(b,h,x,y,z,s){
 const profile=[[0,.12],[-.16,.32],[-.29,.37],[-.82,.45],[-1.1,.64],[-1.16,.73],[-1.28,.71],[-1.28,.61],[-.37,.21]];
 b.patch(12,8,(u,v,i,j)=>{
   const [dy,r]=profile[j];
   return [...atR(u*TAU,r*s,y+s*dy,x,z),j>6?0x674126:j===5||j===2?l.light:j===3?l.gold:l.bronze];
 });
 b.drum(l.iron,x,y-.83*s,z,.061*s,1.24*s,5);
 b.oval(l.bronze,x,y-1.39*s,z,.146*s,.17*s,.16*s);
 b.hoop(l.iron,x,y+.19*s,z,.233*s,.058*s,0,0,8);
 h.drum(l.gold,x,y-.93*s,z,.508*s,.057*s,12);
}

function spiritWheel(g,ctx){
 const wheel=group(g,'Spirit mill wheel');
 wheel.position.set(4,20.64,19.33);
 const mill=new Garden(wheel,'Wheel, paddles and iron tyres','wood',true),strip=new Garden(wheel,'Spirit scoops','light');
 for(const s of [-1,1]){
   const z=s*2.74;
   mill.hoop(l.oak,0,0,z,17.75,1.11,0,0,32);
   mill.hoop(copper,0,0,z*1.22,17.95,.347,0,0,32);
   mill.hoop(iron,0,0,z,13.52,.677,0,0,32);
   for(let j=0;j<12;j++){
      const a=TAU*j/12,p=r=>[r*cos(a),r*sin(a),z];
      mill.beam(j%2?l.cedar:l.oak,p(2.72),p(17.47),1.02,.93);
      mill.beam(copper,p(3.11),[13.61*cos(a+.52),13.61*sin(a+.52),z],.42);
      mill.drum(l.gold,...p(13.65),.669,1.65,7,pi/2);
   }
   mill.drum(iron,0,0,z,4.37,1.66,12,pi/2);
   mill.drum(l.bronze,0,0,1.36*z,3.42,.86,12,pi/2);
 }
 for(let i=0;i<24;i++){
    const t=i*TAU/24;
    mill.block(i%3?0x995f3a:verdigris,18.56*cos(t),18.56*sin(t),0,2.52,.56,6.42,0,0,t-.21);
    strip.block(soul,19.75*cos(t),19.75*sin(t),0,.347,.62,5.91,0,0,t-.21);
    mill.drum(iron,17.49*cos(t),17.49*sin(t),0,.37,7.59,7,pi/2);
 }
 gear(mill,0,0,4.66,4.36,0,l.gold,12);
 strip.gem(soul,0,0,5.81,1.04,1.48,.634);
 mill.drum(l.iron,0,0,-1.26,1.67,12.52,9,pi/2);
 finish(null,mill,strip);
 // The submerged edge travels downstream along local +X.
 ctx.anim.push(t=>{if(ctx.active())wheel.rotation.z=t*.5});
}

export function boneMill(g,ctx){
 const near=closeWork(g,ctx,493),spots=[];
 const mill=fired(new Garden(g,'Ossuary mill','stone',true)),
   wood=new Garden(g,'Clerestory and belfry','wood',true),
   lights=new Garden(g,'Windows of the mill','light'),
   fine=new Garden(near,'Belfry chains and louvres','wood');
 const ox=g.position,cy=cos(g.rotation.y),sy=sin(g.rotation.y);
 const floor=(x,z)=>ctx.heightAt(ox.x+cy*x+sy*z,ox.z+cy*z-sy*x)-ox.y;
 mill.block(0xb28862,0,11.61,0,36,28.79,26);
 gable(mill,wood,fine,0,26,0,36,26,12,l.earth);
 for(const s of [-1,1]){
   const x=s*18;
   mill.block(l.earth,x,2.3,0,2.14,6.66,27.83);
   wood.block(verdigris,x,22.44,0,1.21,1.81,26.76);
   for(let i=-1;i<=1;i++)archWindow(mill,fine,lights,x,7.37,8.21*i,s*pi/2,2.22,8.32,soul,3);
   gear(wood,x,s===1?28.4:28.15,0,4.54,s*pi/2,copper,12);
   for(const t of [-1,1]){
      mill.block(l.earth,x,12.5,12.53*t,2.07,26.81,2.71);
      for(let i=1;i<5;i++)fine.block(l.sand,x,i*5.52,12.53*t,2.45,1.18,2.82);
   }
 }
 for(let i=-1;i<=1;i++){
    archWindow(mill,fine,lights,9.53*i+3.59,7.15,13,0,2.78,8.32,soul,3);
    archWindow(mill,fine,lights,8.92*i+4.28,8,-13,pi,2.43,8.83,0xffbd57,3);
 }
 wood.block(iron,0,20.19,13.33,35.39,3.46,.97);
 wood.block(l.bronze,0,22.14,13.57,35.42,.51,1.19);
 for(const x of [-16.88,16.88]){
    wood.block(l.oak,x,10.52,13.73,1.43,21.14,1.13);
    wood.beam(l.cedar,[x,11.57,13.67],[x*.61,20.3,13.79],1.32);
 }
 spiritWheel(g,ctx);


 const bx=-12,bz=-14;
 mill.block(l.earth,bx,21.21,bz,12.24,48.82,12.41);
 for(const y of [11.6,22.45,35.61,42.27,45.79])mill.block(l.sand,bx,y,bz,13.35,1.39,13.71);
 for(const s of [-1,1]){
    archWindow(mill,fine,lights,bx+s*6.12,36.72,bz,s*pi/2,1.39,3.25,soul,2);
    archWindow(mill,fine,lights,bx+s*2.61,28.97,bz-6.21,pi,1.31,4.25,soul,2);
    for(const t of [-1,1]){
       const x=bx+s*5.87,z=bz+t*5.87;
       wood.block(l.oak,x,51.27,z,1.41,11.19,1.41);
       wood.block(l.gold,x,46.53,z,1.72,.91,1.72);
       fine.beam(copper,[x,50.82,z],[x-s*4.56,55.33,z],.637);
       fine.beam(copper,[x,50.82,z],[x,55.33,z-t*4.56],.637);
    }
 }
 wood.block(l.iron,bx,56.15,bz,15.46,1.77,15.46);
 wood.block(l.oak,bx,55.02,bz,12.51,1.54,1.02);
 mill.cone(verdigris,bx,61.58,bz,10.82,10.31,4,.21,pi/4);
 for(const s of [-1,1])for(const t of [-1,1])wood.beam(l.gold,[bx+s*7.66,56.52,bz+t*7.66],[bx,69,bz],.51);
 wood.drum(l.gold,bx,67.37,bz,1.68,1.39,8);
 lights.gem(soul,bx,69.45,bz,1.19,2.36,1.22);
 spots.push([bx,69.31,bz,11.56,soul,.57]);
 for(let i=-1;i<=1;i++){
    const pin=group(g,'Bell '+(i+2));
    pin.position.set(bx+i*3.44,54.06,bz);
    const cast=new Garden(pin,'Bronze sorting bell','stone',true);
    cast.material.metalness=.36;cast.material.roughness=.44;
    bell(cast,cast,0,-.24,0,i===0?2.77:1.61);cast.mount();
    ctx.anim.push(t=>{
       if(!ctx.active())return;
       const dt=(t+6+i*1.88)%9.18;
       pin.rotation.x=.81*sin(dt*6.33)*Math.exp(-1.14*dt);
    });
 }
 // Recesses follow the hillside, with arches cast around each opening.
 // Leave a clear slot under the waterwheel for the current.
 for(let i=0;i<11;i++){
    const z=-33+i*6.6,x=-29.13;
    const h=floor(x,z);
    const a=mill.at(x,h-.91,z,pi/2),w=fine.at(x,h-.91,z,pi/2),b=lights.at(x,h-.91,z,pi/2);
    if(Math.abs(z-19)<4){
       a.block(l.earth,0,16.51,0,6.91,9.76,5.38);
       a.arch(l.sand,0,9.43,2.87,3.46,.91,1.33,9,l.marble);
    }else a.block(l.earth,0,8.21,0,6.69,25.44,5.36);
    a.block(l.sand,0,20.85,0,6.79,1.13,6.17);
    for(let j=0;j<3;j++){
      if(j<2&&Math.abs(z-19)<4)continue;
      const y=4.16+j*6.12;
      a.block(black,0,y,2.72,4.63,3.73,.34);
      a.arch(l.ochre,0,y+1.26,2.96,2.14,.861,.81,6,l.sand);
      a.block(l.ash,0,y-1.78,3.18,5.46,.68,1.69);
      w.block(l.marble,0,y-.88,3.28,2.99,.91,.93);
      b.gem((i+j)%3?soul:l.light,0,y,3.39,.61,.79,.38);
    }
 }
 finish(near,mill,wood,lights,fine);
 halos(g,'Belfry glimmer',spots,ctx.scale,.91);

}


// One continuous flow coordinate up to the fork and down both branches.
// The middle of the current hugs the terrain independently of the edges.
export function spiritStream(scene,ctx,start,E,H1,H2){
 const pos=[],uv=[],idx=[],edges=[];
 const ribbon=(p,q,r,phase,root)=>{
   const dx=q[0]-p[0],dz=q[1]-p[1],len=Math.hypot(dx,dz);
   const nx=-dz/len,nz=dx/len,rows=Math.ceil(len/1.34),cols=8;
   for(let i=0;i<=rows;i++){
     const t=i/rows,d=t*len;
     const meander=root?.39:3.1;
     const curl=meander*sin(t*pi)*(sin(t*7.8+phase)+.38*sin(t*15.34));
     for(let j=0;j<=cols;j++){
       const u=j/cols*2-1,spread=r*(1.19+.132*sin(d*.148))*(root?1:1+.44*Math.exp(-t*9));
       const x=p[0]+dx*t+nx*(u*spread+curl),z=p[1]+dz*t+nz*(u*spread+curl);
       const y=ctx.heightAt(x,z)+1.14+.39*(1-u*u);
       const k=pos.length/3;
       pos.push(x,y,z);uv.push(u,phase+d);
       edges.push(root?Math.min(1,d/13,(len-d)/6):Math.min(1,(d+5)/12,(len-d)/8));
       if(i&&j)idx.push(k-cols-2,k-1,k,k-cols-2,k,k-cols-1);
     }
   }
   return len;
 };
 const len=ribbon(start,E,3.58,0,true);
 ribbon(E,H1,2.98,len,false);ribbon(E,H2,3.08,len,false);
 // The two pools share the stream material and draw call. Negative rim
 // marks the disks. Their UVs measure distance from each bell, not the fork.
 for(const [x,z] of [H1,H2]){
   const y=ctx.heightAt(x,z)+3.27,o=pos.length/3;
   pos.push(x,y,z);uv.push(0,0);edges.push(-1);
   for(let i=0;i<24;i++){
      const u=cos(i*TAU/24),v=sin(i*TAU/24);
      pos.push(x+10.08*u,y,z+10.08*v);uv.push(u,v);edges.push(-1);
      idx.push(o,o+1+(i+1)%24,o+i+1);
   }
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 geo.setAttribute('rim',new T.Float32BufferAttribute(edges,1));geo.setIndex(idx);
 const mat=new T.ShaderMaterial({
   side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
   uniforms:{clock:ctx.time},
   vertexShader:`
     attribute float rim;varying vec3 st;
     void main(){
       st=vec3(uv,rim);
       gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
     }`,
   fragmentShader:`
     uniform float clock; varying vec3 st;
     void main(){
       if(st.z<0.){
         vec2 v=st.xy;
         float r=length(v),q=length(v-vec2(.35*sin(clock*.97),.38*cos(clock*1.2)));
         float wave=sin(23.*r-clock*3.7+sin(4.2*v.x+clock*.5))*.5+.5;
         float flicker=.5+.5*cos(q*16.-clock*4.);
         float rim=1.-smoothstep(.86,.995,r);
         float spark=pow(wave,6.)*(.32+.46*flicker)+.24*pow(flicker,5.);
         vec3 c=mix(vec3(.065,.26,.315),vec3(.24,.67,.74),rim*(.31+.49*(1.-r)));
         gl_FragColor=vec4(c+rim*spark*vec3(.37,.48,.51),.94);
         return;
       }
       float a=st.y*.165-clock*1.72;
       float u=st.x+.107*sin(a+sin(st.y*.12))+.053*sin(.583*a+st.x*7.);
       float edge=1.-smoothstep(.41,.998,abs(u));
       float centre=exp(-4.52*u*u);
       float smoke=sin(3.45*a+u*13.+cos(st.y*.371))*.42+.51;
       float mote=fract(st.y/17.-clock*.91+.17);
       float echo=.41*cos(.101*st.y+clock)+.08*sin(st.y*.36-clock*4.);
       float tail=exp(-18.*(u-echo)*(u-echo))*smoothstep(.0,.81,mote)*(1.-smoothstep(.78,.965,mote));
       float ripple=.5+.5*sin(21.*length(vec2(u,.26*sin(a)))-5.*clock);
       float braid=.5+.5*cos(24.*u+1.7*sin(.74*a+u*3.));
       float strength=clamp(.19*centre+.72*tail+.21*smoke+.12*ripple+.16*braid,0.,1.);
       float alpha=edge*(.31+.41*strength+.29*centre)*st.z;
       vec3 tint=mix(vec3(.09,.46,.71),vec3(1.18,1.28,1.36),strength);
       gl_FragColor=vec4(tint,alpha);
     }`});
 const flow=new T.Mesh(geo,mat);flow.name='Forked spirit current';flow.raycast=()=>{};
 flow.renderOrder=1;scene.add(flow);
}

export function sortingBells(g,x,y,z){
 const b=new Garden(g,'Receiving bells','stone'),c=new Garden(g,'Cantilevered frames','wood');
 const side=c.at(x,y,z);
 side.block(coal,0,20.68,0,17.61,1.21,2.61);
 side.block(copper,0,21.49,0,18.21,.46,3.26);
 for(const s of [-1,1]){
   for(const t of [-1,1]){
     side.beam(l.cedar,[s*8,14,t*8],[s*3.26,19.87,t*8],.86);
     side.post(l.gold,s*8,19.04,t*8,1.01,.83,8);
   }
   side.block(l.oak,8*s,20,0,1.66,1.61,17.67);
 }
 for(let i=-1;i<=1;i++)bell(b,b,x+4.87*i,y+19.19,z,i===0?3.14:2.33);
 b.hoop(l.ochre,x,y+3.16,z,10.42,.56,0,pi/2,24);
 finish(null,c,b);
}


export function receivingYard(g,o,y,hAt,side){
 const rng=seed(615+side),m=new Garden(g,'Sorting bays','stone',true),
       wood=new Garden(g,'Overhead carriers','wood'),rim=new Garden(g,'Signs of the ossuary','light');
 sortingBells(g,o[0],y,o[1]);
 // All five carriers start at the head of the bell frame. Their outer
 // supports straddle the sorting bins because the ground is steep here.
 wood.drum(iron,o[0],y+21.83,o[1],7.41,1.74,12);
 wood.cone(verdigris,o[0],y+23.63,o[1],7.82,3.1,12,.23);
 rim.gem(soul,o[0],y+26.88,o[1],1.67,3.11,1.67);
 for(let i=0;i<5;i++){
   const a=i*1.2566+.6*side,co=cos(a),si=sin(a),height=(r,s=0)=>hAt(r*co-s*si,r*si+s*co);
   const base=height(36);
   const p=(r,h,s)=>[o[0]+r*co-s*si,h,o[1]+r*si+s*co];
   const b=m.at(...p(36,base,0),-a);
   const top=base+8.34;
   // The old walls started at a single centre height, leaving an open
   // underside on the downhill corners. Embed each stone into the bank.
   for(const s of [-1,1]){
     for(let q=0;q<4;q++){
       const r=28.5+5*q,low=Math.min(base-1,height(r,s*10.6)-4.1);
       b.block(q%2?l.ochre:l.earth,r-36,(low+top)*.5-base,s*10.6,5.07,top-low,1.81);
       b.block(l.sand,r-36,8.41,s*10.6,5.01,.93,2.41);
     }
   }
   for(let k=0;k<4;k++){
     const s=(k-1.5)*5.6,lo=Math.min(base-1,height(46,s)-4.5);
     b.block(l.earth,10,(lo+top)*.5-base,s,2.38,top-lo,5.74);
     b.block(l.sand,10,8.42,s,2.91,.96,5.78);
   }
   const floor=Math.min(base-4,height(27,-9)-3,height(27,9)-3,height(44,9)-3,height(44,-9)-3);
   b.block(0x726052,0,(floor-base)*.5,0,18.96,base-floor,19.6);
   for(let j=0;j<12;j++){
      const t=j*pi/6;
      m.oval(j%2?0xb7a082:0x9c8264,...p(36+5.66*cos(t),base+1.13,5.81*sin(t)),3.21,2.61,3.86,a);
   }
   m.oval(0xcdbb99,...p(36,base+1.63,0),6.63,3.33,6.38,-a,true);
   const head=Math.max(top+5.51,height(26)+16,height(23)+15,y+14.77);
   const mid=Math.max(y+21.89,height(18)+15,(head+y+22)*.5);
   for(const s of [-1,1]){
     const z=4.59*s,lo=Math.min(height(30,z)-1.46,base-3.71);
     wood.beam(l.oak,p(30,lo,z),p(30,head,z),1.04);
     wood.beam(l.cedar,p(30,head-5.71,z),p(30,head,.38*s),.77);
     wood.beam(iron,p(30,head-6.2,z),p(21,lerp(mid,head,.26),1.31*s),.48);
     for(const [d0,d1,h0,h1] of [[4,18,y+22,mid],[18,30,mid,head]]){
       const A=p(d0,h0,1.39*s),C=p(d1,h1,1.39*s);
       wood.rod(copper,A,C,.36,6);
       wood.rod(l.oak,p(d0,h0-.81,1.39*s),p(d1,h1-.81,1.39*s),.39,5);
       if(s<0)for(let n=0;n<6;n++){
          const t=(n+.5)/6;
          wood.block(n%3===2?verdigris:l.cedar,...p(lerp(d0,d1,t),lerp(h0,h1,t)-.42,0),1.83,.65,3.18,0,-a);
       }
     }
   }
   wood.beam(iron,p(30,head,-5.61),p(30,head,5.61),1.32);
   wood.beam(l.earth,p(30,head-.57,0),p(33,base+6.83,0),2.21,2.06);
   rim.gem(i%3===0?soul:l.light,...p(30,head+1.32,0),.9,1.41,.9);
 }
 for(let k=0;k<7;k++){
   const a=k*TAU/7+.49+side,d=54+8*rng();
   const scale=3+2.87*rng();
   for(let j=0;j<9;j++){
     const u=cos(a)*d+cos(j*2.3999)*scale*rng(),v=sin(a)*d+sin(j*2.3999)*scale*rng();
     const h=hAt(u,v),x=o[0]+u,z=o[1]+v;
     m.oval(j%3?0xad967b:bone,x,h-.31,z,2.41,1.84,2.24,-a);
     wood.block(l.marble,x,h+1.15,z,3.42,.62,.71,0,j*.98,.38);
   }
 }
 finish(null,m,wood,rim);
}
