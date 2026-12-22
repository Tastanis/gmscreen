// Survey stations relative to the centre of Torus Hall. Local heights
// describe the desired flight, the clearance envelope takes precedence.
const stations=[[0,133,269],[207,149,318],[426,168,226],[536,165,63],
 [426,144,-111],[242,191,-255],[26,240,-310],[-242,189,-317],
 [-410,145,-199],[-453,148,13],[-333,124,215],[-163,154,278]];
export const duration=108;
export function patrol(torus,things,heightAt){
 const steps=540,route=[],obstacles=things.filter(o=>o.campus==='Quandrix'&&o!==torus)
 .map(o=>[o.x-torus.x,o.z-torus.z,o.labelY+38,o.name==='Great Refractory'?159:128]);
 const read=(list,i)=>list[(i+list.length)%list.length];
 function sample(list,k,j){
   const i=Math.floor(k),f=k-i;
   const a=read(list,i-1)[j],b=read(list,i)[j],c=read(list,i+1)[j],d=read(list,i+2)[j];
   return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)));
 }
 for(let i=0;i<steps;i++){
   const u=i*stations.length/steps;
   const x=sample(stations,u,0),z=sample(stations,u,2);
   let h=Math.max(sample(stations,u,1),heightAt(x+torus.x,z+torus.z)+64);
   for(const [a,b,y,r] of obstacles)if((x-a)**2+(z-b)**2<r*r)h=Math.max(h,y);
   route.push([x,h,z]);
 }
 // Anticipate each climb from both directions, then round the transitions.
 for(const sign of [-1,1])for(let j=0;j<steps*2;j++){
   const i=sign*(j%steps),p=read(route,i),q=read(route,i-sign);
   p[1]=Math.max(p[1],q[1]-.38*Math.hypot(p[0]-q[0],p[2]-q[2]));
 }
 const heights=route.map((_,i)=>{
   let h=0;for(let k=-9;k<=9;k++)h+=(10-Math.abs(k))*read(route,i+k)[1];
   return h/100+5;
 });
 route.forEach((p,i)=>p[1]=heights[i]);
 return (t,out)=>{
   const u=t/duration*Math.PI*2;
   const s=(u-.157*Math.sin(3*u)-.056*Math.sin(5*u))/(Math.PI*2);
   const k=(s-Math.floor(s))*steps;
   return out.set(sample(route,k,0),sample(route,k,1)+2.1*Math.sin(u*13),sample(route,k,2));
 };
}
