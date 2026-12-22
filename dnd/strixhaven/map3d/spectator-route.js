// Survey stations relative to the centre of Torus Hall. Local heights
// describe the desired flight, the clearance envelope takes precedence.
// He rounds the Hall, slips north of the Beastward, circles the Great Snarl
// one and a half times and comes home along the south of the paddocks.
export const duration=180;
export const snarlName='Ebenhollow - The Great Snarl';
export const orbit={radius:150,height:112};
// Every map open at the table keeps the same patrol, so everybody sees him,
// the Snarl, the ward and its eagle do the same thing at the same moment.
export const tableTime=()=>(window.__clock?window.__clock():Date.now()/1000)+(window.__eagleOff||0);
// The Snarl's own hexes, for a caller without the list of places.
const usual={x:-1085,z:60.6,y:42};
const outbound=[[0,133,269],[207,149,318],[426,168,226],[536,165,63],
 [426,144,-111],[242,191,-226],[26,240,-250],[-200,205,-246],
 [-400,170,-224],[-590,165,-196]];
const home=[[-600,150,236],[-440,140,238],[-300,130,245],[-150,146,266]];

export function patrol(torus,things,heightAt){
 const steps=1440,route=[],obstacles=things.filter(o=>o.campus==='Quandrix'&&o!==torus&&o.name!==snarlName)
 .map(o=>[o.x-torus.x,o.z-torus.z,o.labelY+38,o.name==='Great Refractory'?159:128]);
 const knot=things.find(o=>o.name===snarlName);
 const hub=knot?{x:knot.x-torus.x,z:knot.z-torus.z,y:knot.group.position.y}:usual;
 const read=(list,i)=>list[(i+list.length)%list.length];
 function sample(list,k,j){
   const i=Math.floor(k),f=k-i;
   const a=read(list,i-1)[j],b=read(list,i)[j],c=read(list,i+1)[j],d=read(list,i+2)[j];
   return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)));
 }
 // Arrive over the north side heading west; leave from the south heading east.
 const turns=18,ring=Array.from({length:turns+1},(_,i)=>{
   const a=-Math.PI/2-i*Math.PI/6;
   return [hub.x+orbit.radius*Math.cos(a),hub.y+orbit.height+9*Math.sin(2*a),hub.z+orbit.radius*Math.sin(a)];
 });
 const lead=[[hub.x+319,hub.y+124,hub.z-222],[hub.x+155,hub.y+118,hub.z-172]];
 const leave=[[hub.x+160,hub.y+112,hub.z+158],[hub.x+318,hub.y+110,hub.z+176]];
 const stations=[...outbound,...lead,...ring,...leave,...home];
 // Walk the curve at an even pace. The stations are close together round
 // the Snarl, so their own spacing would slow him to a crawl there.
 const fine=stations.length*48,walk=[0];
 const spot=i=>[sample(stations,i/48,0),sample(stations,i/48,1),sample(stations,i/48,2)];
 for(let i=1,p=spot(0);i<=fine;i++){
   const q=spot(i);walk.push(walk[i-1]+Math.hypot(q[0]-p[0],q[2]-p[2]));p=q;
 }
 const length=walk[fine];
 for(let i=0,j=0;i<steps;i++){
   const s=i*length/steps;
   while(walk[j+1]<s)j++;
   const [x,want,z]=spot(j+(s-walk[j])/(walk[j+1]-walk[j]));
   let h=Math.max(want,heightAt(x+torus.x,z+torus.z)+64);
   for(const [a,b,y,r] of obstacles)if((x-a)**2+(z-b)**2<r*r)h=Math.max(h,y);
   route.push([x,h,z]);
 }
 // Anticipate each climb from both directions, then round the transitions.
 for(const sign of [-1,1])for(let j=0;j<steps*2;j++){
   const i=sign*(j%steps),p=read(route,i),q=read(route,i-sign);
   p[1]=Math.max(p[1],q[1]-.38*Math.hypot(p[0]-q[0],p[2]-q[2]));
 }
 const heights=route.map((_,i)=>{
   let h=0;for(let k=-14;k<=14;k++)h+=(15-Math.abs(k))*read(route,i+k)[1];
   return h/225+5;
 });
 route.forEach((p,i)=>p[1]=heights[i]);
 const fly=(t,out)=>{
   const u=t/duration,k=(u-Math.floor(u))*steps;
   return out.set(sample(route,k,0),sample(route,k,1)+2.1*Math.sin(u*Math.PI*46),sample(route,k,2));
 };
 // When, on each patrol, he joins and leaves the circle; and its middle.
 const join=outbound.length+lead.length;
 fly.circle={enter:walk[join*48]/length*duration,leave:walk[(join+turns)*48]/length*duration,
   lap:walk[(join+12)*48]/length*duration-walk[join*48]/length*duration};
 fly.hub=hub;
 return fly;
}
