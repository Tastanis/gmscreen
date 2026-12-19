import {T,Garden,seed,TAU,pi,sin,cos,lerp,between,shade,closeWork,finish,placeMesh} from './marsh-craft.js';
import {rock as l} from './lorehold-bronze.js';

const ash=0x604b3b,oak=0x533226,scorched=0x362626,brass=0xad7443,iron=0x443b38,rust=0x854636;
const blades=[[-10,-160,0,.35,70],[70,-60,1.3,-.5,56],[-60,60,2.5,.25,84],[20,140,.7,-.3,60],[-80,-100,4,.6,50],[60,150,5,.45,66]];

function relics(g,ground,steel,m,f,fire){
 const pos=[],uv=[],idx=[];
 for(const [j,[x,z,yaw,lean,H]] of blades.entries()){
   const rot=new T.Quaternion().setFromEuler(new T.Euler(lean,yaw,0));
   const origin=new T.Vector3(x,ground(x,z),z);
   const p=(a,b,c)=>new T.Vector3(a,b,c).applyQuaternion(rot).add(origin).toArray();
   const h=H*.9;
   // Faceted bevels and a central fuller retain the map's existing
   // scratched metal and the rust rising from the point of each sword.
   const profile=[[0,0],[.104,.83],[.34,1.19],[.421,.93],[.5,.84],[.579,.93],[.66,1.19],[.896,.83],[1,0]];
   const sections=[[-.15,2.42],[.04,3.79],[.63,4.04],[.86,4.81],[.91,5.42],[1,4.81]];
   for(const s of [-1,1]){
     const n=profile.length;
     for(let k=0;k<sections.length;k++){
       const [t,w]=sections[k];
       for(let i=0;i<n;i++){
          const [u,d]=profile[i],b=pos.length/3;
          pos.push(...p(s*d,t*h,w*(2*u-1)));uv.push(u,Math.max(0,(t+.08)/1.08));
          if(!k||!i)continue;
          if(s>0)idx.push(b-n-1,b-n,b,b-n-1,b,b-1);
          else idx.push(b-n-1,b,b-n,b-n-1,b-1,b);
       }
     }
   }
   const bar=(a,b,c,d=2.36)=>m.beam(c,p(...a),p(...b),d);
   bar([0,h,-9.43],[0,h,9.43],iron,3.16);
   for(const s of [-1,1]){
     bar([0,h,8.51*s],[0,h-2.73,13*s],brass,2.51);
     bar([0,h-2.73,13*s],[0,h-1.84,14.41*s],iron,2.11);
     bar([0,h*.895,2*s],[0,h,9*s],rust,2.12);
     const face=s*1.57;
     m.oval(l.oxide,...p(face,h,0),2.41,2.71,2.61);
     fire.oval(j%2?0x54ae9f:0xffba53,...p(3.17*s,h,0),1.14,1.28,1.21);
     const stroke=(a,b)=>f.rod(brass,p(s*1.19,...a),p(s*1.19,...b),.157,4);
     stroke([h*.412,0],[h-4.12,0]);
     for(let k=0;k<3;k++)for(const sign of [-1,1])stroke([h-7-k*3.72,0],[h-5.31-k*3.72,sign*2.36]);
   }
   m.rod(oak,p(0,h,0),p(0,h+15.11,0),1.61,7);
   for(let k=0;k<7;k++){
      const b=h+2.21+k*1.97;
      f.rod(k%3===0?brass:scorched,p(0,b,0),p(0,b+.72,0),1.81,7);
   }
   m.oval(iron,...p(0,h+16.1,0),3.37,3.24,3.39);
   m.rod(brass,p(0,h+15.72,0),p(0,h+16.72,0),3.27,8);
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(idx);
 geometry.computeVertexNormals();
 const blade=placeMesh(g,geometry,steel,'Swords of the giants');
 blade.userData.noShadow=false;
}


function trebuchet(m,f,ground,x,z,a,lean,num){
 const y=ground(x,z),A=m.at(x,y,z,a),F=f.at(x,y,z,a);
 const foot=(u,v)=>{const [X,,Z]=A.p(u,0,v);return ground(X,Z)-y};
 const pin=[lean*9,30.5,0],bars=[];
 for(const s of [-1,1]){
    // Lower the wheels independently. One sheared axle rests in the sand.
    const z0=9*s,low=foot(-18,12.12*s)+3.74,high=foot(18,12.12*s)+3.78;
    const rail=u=>lerp(low,high,(u+18)/36);
    A.beam(oak,[-23,rail(-23),z0],[23,rail(23),z0],2.57);
    for(const t of [-1,1]){
       const u=t*17.86,b=rail(u);
       const crushed=(t*s<0&&num%2===0&&t===1);
       A.beam(iron,[u,b,z0],[u,b,12.56*s],1.42);
       if(!crushed){
         A.wheel(oak,u,b,12.12*s,5.39,1.02,12);
         F.wheel(rust,u,b,12.13*s,6.17,.39,12);
         A.rod(iron,[u,b,10.2*s],[u,b,13.82*s],1.27,7);
         for(let k=0;k<4;k++){
           const d=cos(.16+pi*k/4)*5.42,v=sin(.16+pi*k/4)*5.42;
           F.beam(ash,[u+d,b+v,12.13*s],[u-d,b-v,12.13*s],.71);
         }
       }else{
         A.beam(rust,[u-3.85,b-2.91,z0],[u+2.17,b+1.62,z0],1.3);
         const p=A.p(u,0,17*s);
         m.hoop(oak,p[0],ground(p[0],p[2])+.43,p[2],5.41,.92,a,pi/2,14,5.17);
       }
       const base=[t*13.84,rail(t*13.84),z0],cap=[pin[0],pin[1],z0];
       A.beam(t===1?ash:oak,base,cap,2.25);
       for(const h of [.15,.21,.812,.864])F.beam(iron,between(base,cap,h),between(base,cap,h+.036),2.53);
    }
    const top=pin[1];
    A.block(iron,pin[0],top,z0,5.51,4.1,2.64);
    A.beam(scorched,[-9,13,z0],[9,13,z0],1.29);

    F.rod(iron,[pin[0],top,8*s],[pin[0],top,12.59*s],1.49,9);
    F.rod(brass,[pin[0],top,12.57*s],[pin[0],top,13.26*s],1.24,9);
    bars.push(rail);
 }
 A.rod(iron,[pin[0],pin[1],-11.73],[pin[0],pin[1],11.73],1.31,9);
 for(const u of [-19,-12,-6,0,6,12,19]){
    A.beam(scorched,[u,bars[0](u),-9],[u,bars[1](u),9],1.31);
    if(u===-12||u===12)A.beam(oak,[u,bars[0](u),-9],[-u,bars[1](-u),9],1.29);
 }
 const tail=[-13,39.72,0],tip=[35,6.1,0];
 A.beam(ash,tail,pin,2.81);A.beam(ash,pin,tip,2.27);
 for(const s of [-1,1]){
   A.rod(iron,tail,[-13,29.18,3.35*s],.49,6);
   F.rod(iron,[pin[0],pin[1],s*2.22],between(pin,tip,.67),.239,4);
   F.beam(rust,[-13,25.42,s*3.38],[-13,30.87,s*3.38],1.18);
 }
 A.block(rust,-13,27.47,0,7.55,6.93,6.72,.28);
 A.block(iron,-13,24.69,0,8.46,1.22,7.23,.17);
 const way=num===1?1:-1,p=A.p(32,0,8*way);
 const end=[p[0],ground(p[0],p[2])+.22,p[2]];
 m.cane(scorched,[A.p(...tip),A.p(31.78,1,3.41*way),end],.37,.23,7,4);
 m.oval(0xa68c68,...end,3.77,3.91,3.61);
 // The winch bearings bridge the upright and the edge of the bed.
 for(const s of [-1,1]){
    A.beam(ash,[9.44,9.71,9*s],[15.11,9.71,9*s],1.72);
    A.beam(oak,[13,bars[(s+1)/2](13),9*s],[13,9.71,9*s],1.61);
    F.rod(iron,[13,9.71,9.37*s],[13,9.71,10.84*s],1.36,8);
 }
 F.beam(iron,[13,9.71,-10.83],[14.86,11.72,-10.83],.64);
 F.rod(brass,[14.86,11.72,-10.83],[14.86,11.72,-12.61],.43,5);
 A.rod(rust,[13,9.71,-9.68],[13,9.71,9.68],1.41,8);
 for(let k=0;k<13;k++){
    const P=[13,9.71,-6+k*.94];
    F.rod(k%2?brass:scorched,P,[13,9.71,P[2]+.43],1.64,8);
 }
}

function wreck(m,f,ground,x,z,a,sign){
 const floor=(u,v)=>{
   const X=x+cos(a)*u+sin(a)*v,Z=z+cos(a)*v-sin(a)*u;
   return ground(X,Z);
 };
 const A=m.at(x,0,z,a),F=f.at(x,0,z,a);
 const mast=(u,v)=>[u,lerp(floor(0,v)+7.65,floor(-53,v)+12.84,-u/53),v];
 for(const s of [-1,1]){
   for(const d of [-1,1]){
      const v=7*s,p=mast(0,v),q=mast(s===1&&d===1?-43:-55,v);
      p[1]+=6.72*d;q[1]+=6.72*d;
      A.beam(d===1?oak:scorched,p,q,1.72);
   }
   for(let i=0;i<4;i++){
     const u=-13.81*i,v=7*s,P=mast(u,v),Q=mast(u-13.81,v),k=P[1];
     A.block(ash,u,k,v,1.63,16.32,1.44);
     if(i!==2||s!==sign)A.beam(ash,[u,k-6,v],[Q[0],Q[1]+6.51,v],1.02);
     F.block(iron,u,k-5.81,v,2.17,1.79,2.03);
     if(!(i%2))A.beam(iron,[u,k-6,v],[u,mast(u,-v)[1]-6,-v],1.46);
   }
 }
 for(let j=0;j<17;j++){
   const u=-3.14*j,P=mast(u,0);
   if(j%6===1)continue;
   const broken=j%4===0;
   F.block(j%3?ash:scorched,u,P[1]-.47,broken?2.2:0,2.99,.76,broken?10.22:15.34,.08*cos(j*4),.04*sin(j));
 }
}


function breastworks(m,f,ground,rng){
 // Empty bays and collapsed ends leave the trenches open where the
 // ghost processions cross them. Peg each retaining board to two stakes.
 for(const [x,z,n,a,curve] of [[-4,-193,6,-.67,.115],[30,-80,7,1.12,.11],[-14,-29,5,-.66,-.18],[-31,67,6,-1.02,-.068],[8,169,6,-.27,.131],[81,98,5,.94,-.12],[-66,-131,5,-.13,-.24]]){
    let u=x,v=z,last=null;
    for(let i=0;i<=n;i++){
       const dir=a+curve*(i-n/2),y=ground(u,v);
       const rise=(i===0||i===n?1.22:4)+rng()*3.08;
       const lean=rng()-.5;
       const p=[u+lean,y+rise,v+.51];
       m.beam(scorched,[u,y-2.86,v],p,1.21);
       if(i===1||i===n-1)f.beam(ash,[u,y+rise*.86,v],[u-4.52*sin(dir),y-2,v+4.52*cos(dir)],1.13);
       if(last){
          const steps=i===2?1:3,bias=.24*rng();
          for(let j=0;j<steps;j++){
             const p0=[last[0],last[1]-.81-j*1.56,last[2]];
             const q=[p[0],p[1]-.81-j*1.56-bias,p[2]];
             if(j===0&&i===5)q[1]-=2.38;
             m.beam(j===2?0x553c2d:shade(ash,oak,rng()),p0,q,1.33);
          }
       }
       last=p;
       u+=cos(dir)*7.02;v+=sin(dir)*7.02;
    }
 }
}
function trophies(m,f,ground,rng){
 for(const [x,z,a,r] of [[-42,47,.48,6.4],[15,-143,-.72,6.83],[-76,-67,1.47,4.91],[24,161,1.46,5],[71,-42,.84,7.5],[-20,86,2.35,5.74]]){
    const y=ground(x,z),F=f.at(x,y,z,a),M=m.at(x,y,z,a);
    M.rod(0x653333,[0,1,-.5],[0,1,.52],r,12);
    M.wheel(brass,0,1,.39,r,.49,12,5.91);
    F.wheel(iron,0,1,.53,r*.79,.24,12);
    F.gem(brass,0,1,.74,1.69,1.69,1.13);
    for(let i=0;i<7;i++){
       const t=i*pi/6;
       F.rod(brass,[cos(t)*r*.25,1+sin(t)*r*.25,.57],[cos(t)*r*.66,1+sin(t)*r*.66,.57],.19,4);
    }
    for(let j=0;j<14;j++){
       const t=rng()*TAU,q=4.75+rng()*11.36;
       const u=x+cos(t)*q,v=z+sin(t)*q,b=ground(u,v);
       if(j%4===1){
          const end=[u+rng()*3,b+2.17+rng()*2.61,v-2.71];
          f.rod(scorched,[u,b-.52,v],end,.105,3);
          f.gem(0x993833,...end,.29,.61,.34);
       }else f.oval(j%3?0x84634b:iron,u,b+.07,v,.52+rng()*1.62,.37+rng()*.95,.71+rng(),t);
    }
 }
 for(const [x,z,a,h] of [[-38,38,-.37,16],[28,-88,-.91,11],[68,-28,1.82,13],[-47,158,.82,12]]){
   const y=ground(x,z),A=m.at(x,y,z,a);
   A.beam(oak,[0,-2,0],[2,h,0],.71);
   A.gem(brass,2.17,h+.39,0,.71,1.55,.71);
   // Narrow tongues of old fabric, ribbons torn to uneven lengths.
   for(let j=0;j<5;j++){
     const q=j===1?3.6:j===2?6.14:7.8+rng()*1.6;
     m.patch(5,1,(t,d)=>{
       const b=(j+d)*.93,r=q*t;
       return [...A.p(1.91-2*b/h+r,h-b-1.05-.21*r+.27*sin(r+b*.41),1.07*sin(r*.77)-t*b*.17),j===0?0xb57346:shade(0xa3382c,0x5a2528,t*.76)];
     });
   }
 }
}
export function battlefield(g,ctx,ground,steel,br){
 const near=closeWork(g,ctx,716);
 const m=new Garden(g,'Breakline • siege engines and shoring','wood',true);
 const f=new Garden(near,'Iron tyres, axe cuts and siege tackle','stone');
 const fire=new Garden(g,'Six votive stones','light');
 relics(g,ground,steel,m,f,fire);
 [[10,-250,.5],[-48,-81,2.4],[70,20,4.4],[-25,205,1.1]].forEach(([x,z,a],i)=>trebuchet(m,f,ground,x,z,a,(br()-.5)*.25,i));
 for(const [x,z,a] of [[-75,130,.3],[75,-180,2]])wreck(m,f,ground,x,z,a,x>0?1:-1);
 const rng=seed(43211);
 breastworks(m,f,ground,rng);trophies(m,f,ground,rng);
 finish(near,m,f,fire);
}
