import {T,Garden,seed,TAU,pi,sin,cos,lerp,between,shade,closeWork,finish,halos,placeMesh} from './marsh-craft.js';
import {polar,palette as q,quartz,phi} from './quandrix-garden.js';

const ivory=0xfff4cf,parchment=0xe3cd9d,mint=0x80c4b9,jade=0x267872,gold=0xce9542;
const pearl=0xfff8e6,fold=0xc8decd,ink=0x1e5163;
const patterns=[ivory,pearl,fold,0xffefce];
function sheet(kit){
 const face=(a,b,c,color)=>{
   const k=kit.positions.length/3;
   kit.point(...a,color);kit.point(...b,color);kit.point(...c,color);
   kit.idx.push(k,k+1,k+2);if(kit.far)kit.far.push(k,k+1,k+2);
   kit.open=true;
 };
 const quad=(a,b,c,d,col,other=col)=>{face(a,b,c,col);face(c,d,a,other)};
 const line=(a,b,c=gold,r=.19)=>kit.beam(c,a,b,r,r);
 return {face,quad,line};
}

// A single folded bird. The neck and tail share the central valley of the
// same sheet and every wing fold returns to one of its two ridges.
function crane(form,o,sign,size){
 const P=(x,y,z)=>o.p(x*size,y*size,z*sign*size);
 const {face,quad}=form,A=P(0,0,0),C=P(0,2.61,-.38),F=P(0,1,1.69),T=P(0,4.57,-5.43),
       N=P(0,5.7,3.18),beak=P(0,4.63,5.21);
 for(const s of [-1,1]){
   const H=P(1.17*s,.75,-.17),K=P(.38*s,4.91,2.84),M=P(s*2.58,2.48,-.89),end=P(s*7.37,4.77,-1.9);
   face(A,H,F,s>0?pearl:parchment);face(H,F,C,s>0?fold:pearl);
   face(H,C,T,s>0?ivory:pearl);face(A,H,T,parchment);
   face(C,M,end,mint);face(H,M,C,ivory);
   face(M,H,end,pearl);face(H,P(s*3.27,1.23,.03),end,fold);
   quad(A,F,K,C,parchment,ivory);face(F,K,N,ivory);face(N,K,beak,jade);
 }
}
export function origami(g,ctx,angle){
 const near=closeWork(g,ctx,631),paper=new Garden(g,'Pleated paper span','flora',true),
       band=new Garden(g,'Fold stiffeners','stone'),print=new Garden(near,'Fine gold crease marks','flora'),
       lamp=new Garden(g,'Paper lanterns','light'),spots=[];
 const draw=sheet(paper),reference=paper.at(0,0,0,angle);
 const at=(x,v,u)=>reference.p(x,v,u),floor=([x,,z])=>ctx.heightAt(g.position.x+x,g.position.z+z);
 const lip=u=>Math.max(...[-12,-6,0,6,12].map(x=>floor(at(x,0,u))))+.97;
 const n=16,L=65,start=lip(-L),end=lip(L);
 const ramp=(u)=>lerp(start,end,.5+u/(2*L))+16.47*(1-(u/L)**2);
 const ridges=Array.from({length:n+1},(_,i)=>{
   const v=lerp(-L,L,i/n),height=ramp(v)+(i%2?.73:0);
   return (x,h=0)=>at(x,height+h+.31*(1-Math.abs(x)/10),v);
 });
 for(let i=0;i<n;i++){
   const a=ridges[i],b=ridges[i+1];
   for(const side of [-1,1]){
     const S=x=>side*x,A=a(0),B=b(0),L=a(S(8.89)),R=b(S(8.89)),L1=a(S(10.26),1.18),R1=b(S(10.26),1.18);
     draw.quad(A,B,R,L,patterns[i%2],patterns[2+i%2]);
     draw.quad(L,R,R1,L1,jade,mint);
     const M=between(L1,R1,.5);
     M[0]+=side*1.62*cos(angle);M[2]-=side*1.62*sin(angle);M[1]+=i%2?2.92:5.14;
     const low=between(L,R,.5);low[1]-=6.1;
     draw.face(L1,R1,M,i%2?parchment:ivory);
     draw.face(L1,M,low,i%2?mint:fold);
     draw.face(M,R1,low,i%2?ivory:pearl);
     draw.face(L,R,low,ink);
     draw.line(L1,M,gold,.32);draw.line(M,R1,gold,.32);
     draw.line(L,R,ink,.59);
     draw.line(a(S(8.69),-.38),a(S(8.72),4.73),jade,.51);
     draw.line(a(S(8.72),4.69),b(S(8.72),4.69),gold,.48);
     const lowerA=a(S(7.91),-3.38),lowerB=b(S(7.91),-3.38);
     draw.quad(L,R,lowerB,lowerA,fold,parchment);
     draw.line(lowerA,lowerB,jade,.81);
     print.beam(ink,a(S(6.33),.11),b(S(6.33),.11),.27);
     print.beam(gold,a(.07,.12),b(S(6.16),.13),.192);
     // An inlaid kite at alternate fold joints.
     if(i%2)band.gem(gold,...a(S(8.77),5.19),.66,1.13,.61,angle);
   }
   draw.line(a(-8.25,-2.86),a(8.25,-2.86),ink,.86);
   draw.quad(a(-8,-2.84),a(8,-2.84),b(8,-2.84),b(-8,-2.84),parchment,ivory);
 }
 for(const side of [-1,1]){
   const u=L*side,h=side>0?end:start;
   const k=band.at(...at(0,h,u),angle+(side>0?0:pi));
   k.block(q.stone,0,-2.92,0,24.88,5.63,11.28);
   k.block(ink,0,-.55,0,24,.54,11.64);
   k.block(q.paper,0,-.13,0,23.02,.71,10.79);
   for(let j=0;j<5;j++){
     k.block(j%2?mint:fold,0,-2.44-.49*j,5.39+1.41*j,22.9+j,4.83,1.78);
   }
   for(const d of [-1,1]){
     const x=d*10.57;
     k.post(jade,x,3.16,0,1.47,7.59,4);
     for(const y of [.53,6.26])k.post(gold,x,y,0,1.86,.49,4);
     k.cap(ink,x,7.11,0,1.78,1.76,4,.14);
     lamp.gem(0xffdf86,...k.p(x,8.42,0),1.12,1.63,1.08,angle);
     spots.push([...k.p(x,8.31,0),7.57,0xffc864,.39]);
     const tip=k.p(x,12.71,0);k.post(gold,x,10.87,0,.17,3.93,5);
     // Short fan pennants attach to the spine of the lantern.
     const U=k.p(x,9.93,0),V=k.p(x+d*3.8,10.77,.09);
     draw.face(tip,U,V,jade);
     draw.face(tip,V,k.p(x+d*2.76,12.01,-.74),ivory);
     const bird=ridges[side>0?12:4](d*9.06,4.96);
     crane(draw,paper.at(...bird,angle+.12*d),side,.806);
     const base=ridges[side>0?12:4](d*8.78,.07);
     draw.line(base,bird,ink,.85);
     const foot=at(d*8.29,0,u*.871),depth=floor(foot);
     draw.line([foot[0],depth-2.1,foot[2]],at(d*8.29,ramp(u*.871)-1,u*.871),jade,1.31);
   }
 }
 finish(near,paper,band,print,lamp);
 halos(g,'Folded light',spots,ctx.scale,1);
}


function airborne(boat){
 const root=new T.Group(),paper=new Garden(root,boat?'Paper boats':'Folded gliders','flora');
 const {face,quad}=sheet(paper);
 for(const s of [-1,1])if(boat){
   const L=[-5.36,2.01,0],R=[5.36,2.01,0],b=[-3.27,-.42,s*1.31],c=[3.27,-.42,s*1.31],
         a=[-2.35,1.09,s*2.03],d=[2.35,1.09,s*2.03];
   face(L,a,b,ivory);quad(a,b,c,d,pearl,fold);face(R,d,c,ivory);
   face(L,a,[0,.13,0],parchment);face(R,d,[0,.13,0],parchment);
   face(a,d,[0,.13,0],fold);
   const i=[-2.68,.61,0],j=[2.68,.61,0],tip=[.44,4.91,0];
   face(tip,i,[0,.48,s*1.61],s>0?ivory:fold);
   face(tip,[0,.48,s*1.61],j,pearl);
   face([0,.8,s*2.02],a,d,jade);
   face(tip,[.01,4.37,0],[1.51,4.33,.38*s],gold);
 }else{
   const tip=[6,0,0],end=[-5,.41,.38*s],elbow=[-1,.97,3.03*s],wing=[-5.71,.61,5.24*s];
   face(tip,end,elbow,pearl);face(elbow,end,wing,ivory);
   face(elbow,wing,[-4.83,1.76,4.94*s],mint);
   face(tip,end,[-4,.02,0],parchment);
   face(tip,end,[-5,-1.92,0],s>0?ink:jade);
   face(tip,[-3,.79,2.27*s],[-1,.99,3.04*s],fold);
   face([-4.72,.52,1.76*s],[-4.86,.63,4.82*s],[-4.06,.74,3.18*s],gold);
 }
 const m=paper.mount();m.material.forceSinglePass=true;
 return m;
}

// The winding route and counts are unchanged. Evaluate along-track and
// cross-track speed together so gliders bank through the turn at each end.
export function riverTraffic(scene,ctx,path,center){
 const temp=new T.Object3D();
 // The warped river does not always sit under its mathematical centreline.
 // Sample the deep part once. Stay surrounded by water on the tight bends.
 const bed=[];
 for(let j=0;j<=96;j++){
   const [x,z,tx,tz]=path(.25+j/192);
   let left=null,right=null;
   for(let step=-31;step<=31;step++){
     if(ctx.heightAt(x-tz*step,z+tx*step)<-3){
       if(left===null)left=step;right=step;
     }
   }
   bed.push(left===null?{mid:0,span:.6}:{mid:(left+right)*.5,span:Math.max(.54,Math.min(1,(right-left-13)/22))});
 }
 const route=bed.map((_,j)=>{
   const slice=bed.slice(Math.max(0,j-3),j+4);
   return [slice.reduce((s,v)=>s+v.mid,0)/slice.length,Math.min(...slice.map(v=>v.span))];
 });
 for(const boat of [false,true]){
   const {geometry,material,name}=airborne(boat),n=boat?4:12;
   const fleet=new T.InstancedMesh(geometry,material,n);fleet.name=name;
   fleet.instanceMatrix.setUsage(T.DynamicDrawUsage);fleet.raycast=()=>{};
   const box=new T.Box3();
   for(let j=0;j<=24;j++){
     const [x,z]=path(j/24);box.expandByPoint(new T.Vector3(x,28,z));
   }
   fleet.boundingSphere=box.getBoundingSphere(new T.Sphere());
   fleet.boundingSphere.radius+=60;scene.add(fleet);
   const sample=(t,i)=>{
     const speed=boat?.03:.05+.012*(i%4),a=t*speed+i*(boat?1.6:1.3);
     const u=.5+(boat?.215:.409)*sin(a),[x,z,tx,tz]=path(u);
     let dx=8.32*cos(a)+1.91*sin(t*.53+1.48*i);
     if(boat){
       const f=(u-.25)*192,j=Math.floor(f),v=f-j;
       dx=lerp(route[j][0],route[j+1][0],v)+lerp(route[j][1],route[j+1][1],v)*((i-1.5)*4.26+2.46*cos(a));
     }
     const X=x-tz*dx,Z=z+tx*dx;
     if(boat)return [X,.51+.17*sin(t*1.43+i),Z];
     // The furthest tips of the river taper into the grass. Bring the
     // flight up on those banks, keeping the arch over the river clear.
     const height=19.64+3.61*(i%6)+2.02*sin(t*.56+i);
     const end=Math.max(0,Math.abs(sin(a))-.67)*3.03;
     const under=1-Math.min(1,Math.abs((X-center[0])*.984-(Z-center[1])*.179)/39);
     return [X,lerp(height,51+2.31*(i%5),end*end)-8.33*under,Z];
   };
   ctx.anim.push(function driftPaper(t){
     if(!ctx.active())return;
     for(let i=0;i<n;i++){
       const p=sample(t,i),a=sample(t-.32,i),b=sample(t+.32,i),dx=b[0]-a[0],dz=b[2]-a[2],run=Math.hypot(dx,dz);
       const yaw=Math.atan2(-dz,dx),pitch=Math.atan2(b[1]-a[1],Math.max(run,2));
       const turn=dx*(a[2]-2*p[2]+b[2])-dz*(a[0]-2*p[0]+b[0]);
       const bank=boat?.06*sin(t*2+i):.73*Math.tanh(turn*2.8/(run+.01));
       temp.position.set(...p);temp.rotation.set(bank,yaw,pitch,'YZX');
       temp.scale.setScalar(boat?1.12:1.24+.21*(i%3));temp.updateMatrix();fleet.setMatrixAt(i,temp.matrix);
     }
     fleet.instanceMatrix.needsUpdate=true;
   });
 }
}
