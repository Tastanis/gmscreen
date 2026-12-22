// Habitats are planted on the inside shoulder of each paddock. The runs
// outside them remain continuous for the galloping animals.
import {Garden,seed,TAU,sin,cos,lerp,shade,finish,halos,between} from './marsh-craft.js';
import {polar,palette as q,phi} from './quandrix-garden.js';

const colors=[
 // limestone, foliage, sunny face, flower, enamel
 [0x687c71,0x16433d,0x6eaa68,0xf28ca4,0x237873],
 [0x967358,0x954e28,0xf5bc4e,0xffdd79,0xbc562f],
 [0x557080,0x0f414e,0x84b8b6,0xabfaff,0x1a4961],
 [0x889784,0x3a6542,0xc7d867,0xfff3b3,0x3d8664],
 [0x4b635c,0x1d5951,0x70b182,0x90fff1,0x146a69]
];

export function habitats(g,near,ctx,BK,S,lvl){
 const rock=new Garden(g,'Weathered sandstone beds','stone'),
    plant=new Garden(g,'Five botanical collections','flora'),
    timber=new Garden(g,'Shelter timbers','wood'),
    trim=new Garden(near,'Bronze eaves and window frames','metal'),
    detail=new Garden(near,'Rushes, foxgloves and great ivy','flora'),
    lamp=new Garden(g,'Lanterns under the eaves','light');
 const rand=seed(7508),spots=[];
 const sample=(lo=0,hi=1)=>lerp(lo,hi,rand());
 const deep=0x15353b,wood=0x533325;
 // A shallow, open observation gallery straddles the change in elevation.
 // A folded roof shelters each set of field benches. Its broad side faces
 // the paddock so it does not project into the animals' path.
 function shelter(angle,R,y,j){
   const [limestone,,,,enamel]=colors[j];
   const main=rock.at(...polar(angle,R,y),angle),frame=timber.at(...polar(angle,R,y),angle);
   const bronze=trim.at(...polar(angle,R,y),angle),lit=lamp.at(...polar(angle,R,y),angle);
   const W=j<3?10.4:7.8,Z=3.86;
   main.block(limestone,0,.3,0,2*W+2,2.16,7.8);
   main.block(q.paper,0,1.6,0,2*W+2.6,.51,8.3);
   main.block(deep,0,7.62,.12,2*W,12.3,1.51);
   for(const x of [-W,0,W]){
     main.block(q.stone,x,3,2.66,2.4,2.69,2.42);
     frame.post(wood,x,8.38,2.66,.84,9.6,8);
     for(const h of [4.39,11.48,12.84])bronze.post(q.gold,x,h,2.66,1.04,.61);
     frame.block(wood,x,13.01,.27,1.48,1.46,8.51);
     for(const s of [-1,1])frame.beam(q.gold,[x,9.3,2.66],[x+s*3.14,13,2.66],.65);
   }
   for(const s of [-1,1]){
     const x=s*.5*W;
     main.block(0x112b34,x,7.48,1.12,W-.9,10.58,.52);
     main.arch(limestone,x,8.65,1.67,W*.357,.89,1,9,q.gold);
     lit.block(j===2?q.aqua:0xffc26d,x,8.75,1.54,W*.44,3.28,.32);
     for(let h=-1;h<=1;h++)bronze.block(q.gold,x+h*1.21,8.72,1.91,.23,4.16,.28);
     frame.block(0x8e6441,x,4.65,1.88,W-2,.75,2);
     bronze.block(q.paper,x-.65,5.08,2.31,2.38,.23,1.52,.08);
   }
   frame.block(q.ink,0,13.46,2.94,2*W+4,1.19,1.74);
   const roof=(x,z)=>frame.p(x*(W+2.44),14.08+2.21*x*x+6.72*(1-Math.abs(z))**2,z*(Z+1.83));
   for(const s of [-1,1]){
     plant.patch(18,5,(u,v,i)=>[...roof(u*2-1,v*s),shade(deep,enamel,(i%2?.76:1)-.28*v)],s<0);
     for(let i=0;i<=8;i++){
       const x=i/4-1;
       const points=Array.from({length:6},(_,j)=>roof(x,j*.2*s));
       trim.cane(i%8===0?q.light:q.jade,points,i%8===0?.41:.19,.27,6);
     }
     const eave=Array.from({length:9},(_,i)=>roof(i/4-1,s));
     timber.cane(q.gold,eave,.5,.5,10);
     frame.gem(q.gold,s*(W+2.3),22.51,0,1.23,2.19,1.15);
   }
   timber.cane(wood,Array.from({length:9},(_,i)=>roof(i/4-1,0)),.76,.76,10);
   frame.wheel(q.gold,0,17.71,4.18,2.8,.46,16);
   lit.gem(j===1?q.light:0x7cfbe3,0,17.72,4.21,1.38,2.15,.97);
   spots.push([...frame.p(0,17.69,4.92),10,j===1?q.light:q.aqua,.65]);
 }
 function tree(a,r,y,h,j){
   const [,leaf,light]=colors[j],root=polar(a,r,y-1.41);
   const wind=sample(-.22,.21)+(j===3?.34:0);
   const point=(u,x=0,d=0)=>polar(a+(x+u*u*wind)*h/r,r+h*(d-u*.06),root[1]+h*u);
   timber.cane(wood,[root,point(.3,-.051),point(.65,.01),point(.95)],h*.082,.22,6,6);
   if(j===2){
     for(let i=0;i<6;i++){
       const w=h*(.25-i*.027);
       plant.cone(shade(leaf,light,(i+2)/12),...point(.44+i*.102),w,.39*h,8,.06,i*phi);
       plant.cone(0xafdbd9,...point(.498+i*.102),.66*w,.305*h,7,.03,i*phi);
     }
   }else{
     for(let i=0;i<6;i++){
       const b=i*phi,rr=sample(.17,.31);
       const u=.61+i*.079,tip=point(u,rr*sin(b),rr*.5*cos(b));
       timber.beam(wood,point(u-.26),tip,h*.061);
       for(let k=0;k<3;k++){
         const size=h*sample(.112,.19);
         const p=[tip[0]+sample(-.06,.06)*h,tip[1]+sample(-.044,.089)*h,tip[2]+sample(-.073,.076)*h];
         plant.oval(shade(leaf,light,sample(.03,.4)+i*.083),...p,size*1.26,size*(j===3?1.29:.81),size,b);
         if(k===1)for(let l=0;l<5;l++)detail.oval(shade(leaf,light,sample(.14,.6)+i*.064),p[0]+size*cos(l*phi),p[1]+size*(.22+.47*sin(l*phi*2)),p[2]+size*sin(l*phi),size*.67,size*.52,size*.59,b);
       }
       if(!j)for(let k=0;k<3;k++){
         const A=tip.slice();A[2]+=sample(-2,2);A[0]+=sample(-2,2);
         const B=A.slice();B[1]-=h*sample(.24,.52);B[0]-=1.2;
         const M=between(A,B,.52);M[0]+=1.2;
         plant.cane(shade(leaf,light,sample(.11,.44)),[A,M,B],1.23,.18,4,4);
       }
     }
   }
 }

 for(let j=0;j<5;j++){
   const y=lvl(j),R=(80-12.8*(j+1))*BK*S;
   const [stone,leaf,light,flower]=colors[j];
   const rooms=[[.33,2.94,5.11],[1.32,3.82],[2.37,5.58],[.1,3.52],[]][j];
   for(const a of rooms)shelter(a,R+6.88,y,j);
   const free=a=>rooms.every(b=>Math.abs(Math.atan2(sin(a-b),cos(a-b)))*R>15);
   // Weathered, broken courses continue down to the soil beneath the rails.
   const count=Math.round(R*TAU/12.26);
   for(let row=0;row<3;row++)for(let i=0;i<count;i++){
     const a=(i+.5*row)*TAU/count,bottom=row?4.17*row-.25:-1.88;
     const hue=shade(0x222633,stone,.43+row*.123+sample(-.082,.14));
     const radius=R+8.2-row*1.58+sample(0,.41);
     // Recessed joints and capstones follow the arc all the way to
     // the ground, even where the coarse ground mesh cuts a corner.
     const profile=[[bottom,-1.45],[bottom+.15,0],[4.17*row+3.74,-.45],
                    [4.17*row+4.12,-1.19],[4.17*row+4.13,-3.76]];
     rock.patch(5,4,(u,v,k,h)=>{
       const [dy,d]=profile[h],edge=k===0||k===5;
       const p=polar(a+(u-.5)*TAU/count,radius+d-(edge?.53:0),y+dy);
       return [...p,edge||h===0?shade(hue,deep,.38):h===3?shade(hue,q.stone,.12):hue];
     });
     if(i%4===0){
       const cx=rock.at(...polar(a,R+5.82,y),a);
       cx.block(shade(hue,q.stone,.16),0,6.12,-.5,2.89,14.65,4.9,0,-.31);
     }
   }
   for(let i=0;i<count*2;i++){
     const a=TAU*(i+rand())/(count*2);
     if(!free(a))continue;
     const A=polar(a,R+7.78,y+.54),w=sample(1.52,4);
     rock.oval(shade(stone,deep,sample(.21,.77)),...A,w*1.54,w*.86,w*.76,a);
     const lush=cos(a*7.9+j)+sin(a*13.6)>.26;
     if(lush){
       for(let k=0;k<3;k++){
         const s=sample(.94,2.91),r=R+sample(7.14,8.43);
         plant.oval(shade(leaf,light,sample(.15,.59)),...polar(a+(k-1)*.018,r,y+1.9),
                  s*1.4,s*sample(.68,1.25),s,a);
       }
       const seed=polar(a,R+9.31,y+.34);
       detail.fern(seed,sample(1.44,3.27),rand,6,a);
       if(i%3===0){
         const end=polar(a+.01,R+9.24,y+sample(3.21,6.42));
         detail.beam(leaf,seed,end,.24);
         detail.blossom(...end,sample(.55,1.19),flower);
       }
     }
     if(i%8===2||i%19===7){
       // Ivy enlarged by Quandrix magic, its heart-shaped leaves big
       // enough to bridge several courses of the retaining wall.
       const wind=sample(-4.4,4.4),top=polar(a,R+1.36,y+21.52);
       const vine=[top,polar(a+wind/R,R+4.26,y+14.72),
            polar(a-.038,R+7.62,y+8),polar(a+wind/R,R+9.17,y+.23)];
       plant.cane(shade(leaf,0x1d311e,.54),vine,.48,.11,11);
       for(let h=0;h<12;h++){
         const f=h*.239,p=between(vine[Math.floor(f)],vine[Math.ceil(f)],f%1);
         const dir=a+1.11*(h%2?1:-1);
         const w=sample(1.42,2.21);
         plant.blade(p,dir,w*1.35,-w*1.12,w*.81,w*.33,shade(leaf,deep,.35),shade(light,leaf,sample(.12,.58)),0,4);
         detail.blade(p,dir,w*1.29,-w,w*.08,w*.39,leaf,light,0,3);
       }
     }
   }
   const trees=[21,14,14,7,0][j];
   for(let i=0;i<trees;i++){
      const a=TAU*(i+sample(.13,.78))/trees;
      if(!free(a)||cos(5*a+j*9)>.83)continue;
      tree(a,R+7.83,y,sample(16,28)*(j===3?.86:1),j);
   }
 }
 // The wettest paddock has runnels along the foot of the willow bank.
 // Keep the water on the inside of the path the herds travel.
 const water=new Garden(g,'Spring seeps','water');
 water.material.roughness=.19;water.material.metalness=.27;
 for(const a of [1.18,2.25,3.58,4.23,5.76]){
   const R=67.2*BK*S;
   water.patch(34,5,(u,v)=>{
     const b=a+(u-.5)*.54,w=(v-.5)*(4.36+sin(15*u+a))*Math.sqrt(sin(Math.PI*u));
     return [...polar(b,R+9.95+w,lvl(0)+.37+.091*sin(24*u)*v),
          shade(0x145052,0x92e6cd,.29+.21*cos(v*27+u*5))];
   });
   for(let j=0;j<9;j++){
      const b=a+sample(-.22,.22),p=polar(b,R+8.56,lvl(0)+.46);
      for(let k=0;k<5;k++)detail.blade(p,b+phi*k,sample(.81,1.7),sample(1.63,4.62),.28,.37,0x294a34,0xadc568);
   }
 }
 finish(near,rock,plant,timber,trim,detail,lamp,water);
 halos(g,'Pavilion lights',spots,ctx.scale,.79);
}
