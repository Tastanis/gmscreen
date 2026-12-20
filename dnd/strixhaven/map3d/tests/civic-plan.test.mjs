import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
import {outer,outskirts,guardPost,parcels,walks,routes,inset,world,local,buildLots,frontages,dist2,gradeDistrict,GRADE,plot} from '../civic-plan.js';
const source=fs.readFileSync(new URL('../silverquill.js',import.meta.url),'utf8');
const code=source.slice(source.indexOf('export const sites'),source.indexOf('// Local Z')).replace('export const sites','const sites');
const sites=vm.runInNewContext(code+'\nsites',{parcels});
const plan=buildLots(sites);
test('layout and inverse match, every entrance has a route',()=>{
 const lots=plan.reserved;
 const touches=(x,z)=>routes.some(r=>dist2(x,z,r)<1e-6);
 for(const [key,[u,v]] of Object.entries(parcels)){
   const [x,z]=plot(key).at,[lu,lv]=local(x,z);
   assert.ok(Math.hypot(lu-u,lv-v)<1e-3);
   if(key==='Grandloft Hall')continue;
   if(['Annex of Addenda','Illumination Hall'].includes(key)){
     let lot=lots.find(t=>t.name===key);
     assert.ok(routes.some(r=>dist2(lot.x,lot.z,r)<(lot.w+4)**2),key);
   }else assert.ok(touches(u,v),key);
 }
 assert.ok(walks[0].a<0&&walks[0].b<walks[0].a&&walks[1].a>0&&walks[1].b>walks[1].a);
});
test('no crossing of reserved plots, houses or carriageways',()=>{
 const {houses,reserved}=plan;
 assert.ok(houses.length>110);
 for(let i=0;i<houses.length;i++){
    const h=houses[i];
    assert.ok(inset(h.u,h.v)>h.r+22);
    for(const p of reserved)assert.ok(Math.abs(h.u-p.x)>=p.w+h.r+4.99||Math.abs(h.v-p.z)>=p.h+h.r+4.99,p.name);
    for(const g of houses.slice(0,i))assert.ok(Math.abs(h.u-g.u)>=h.r+g.r+1.79||Math.abs(h.v-g.v)>=h.r+g.r+1.79);
    for(const route of routes)assert.ok(dist2(h.u,h.v,route)>=(h.r+route.width/2+1.09)**2);
 }
 for(let i=0;i<reserved.length;i++){
   const a=reserved[i];
   if(a.name!=='Vellum Gargoyle Gate')for(const x of [-1,1])for(const z of [-1,1])assert.ok(inset(a.x+x*a.w,a.z+z*a.h)>9,a.name);
   for(const b of reserved.slice(0,i))assert.ok(Math.abs(a.x-b.x)>a.w+b.w+2||Math.abs(a.z-b.z)>a.h+b.h+2,a.name+' vs '+b.name);
 }
 for(const f of frontages(plan)){
   if(f.kind==='stall'&&Math.abs(f.u)===135)assert.ok(Math.hypot(f.u,f.v)>153);
   for(const l of houses)assert.ok(Math.abs(f.u-l.u)>=f.r+l.r||Math.abs(f.v-l.v)>=f.r+l.r);
   for(const r of routes)assert.ok(dist2(f.u,f.v,r)>=(r.width/2+f.r-1.1)**2);
 }
});
test('every section of the paved network connects to Grandloft via the inner ring',()=>{
 const seen=new Set([routes[0]]);
 const link=(a,b)=>[a.a,a.b].some(([x,z])=>dist2(x,z,b)<((a.width+b.width)/2)**2);
 for(let i=0;i<routes.length;i++)for(const r of routes)if(!seen.has(r)&&[...seen].some(s=>link(r,s)||link(s,r)))seen.add(r);
 assert.deepEqual(routes.filter(r=>!seen.has(r)),[]);
});
test('side streets meet both avenues and through alleys at pavement height',()=>{
 for(const [name,offset] of [...walks.map(w=>[w.name,0]),['Inkfall Streets',sites['Inkfall Streets'].scale*.36],['Whispertube Tenements',sites['Whispertube Tenements'].scale*.33]])
   assert.ok(Math.abs(plot(name).y+offset-GRADE-.39)<.013,name);
});
test('post-bake reshaping levels the city and keeps ground buffers finite',()=>{
 const nx=360,nz=422,dx=5,dz=6,n=nx*nz,H=new Float32Array(n),pos=new Float32Array(n*3),nor=new Float32Array(n*3),mat=new Float32Array(n*4);
 for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
   const id=j*nx+i;pos.set([510+i*dx,48,-2180+j*dz],id*3);H[id]=48;
 }
 gradeDistrict({H,pos,nor,mat,nx,nz,dx,dz});
 for(const [u,v] of Object.values(parcels)){
    const [x,z]=world(u,v);const id=Math.round((z+2180)/dz)*nx+Math.round((x-510)/dx);assert.ok(Math.abs(H[id]-GRADE)<.01);
 }
 assert.equal(H[0],48);assert.ok(nor.every(Number.isFinite)&&H.every(Number.isFinite));
});
test('the outer circuit reaches every outlying venue and joins the gate',()=>{
 const start=world(0,348),seen=new Set(outer.filter(l=>dist2(...start,l)<.001));
 assert.ok(seen.size);
 for(let i=0;i<outer.length;i++)for(const r of outer)
   if(!seen.has(r)&&[...seen].some(t=>[t.a,t.b].some(a=>dist2(...a,r)<1e-4)||[r.a,r.b].some(a=>dist2(...a,t)<1e-4)))seen.add(r);
 assert.deepEqual(outer.filter(r=>!seen.has(r)),[]);
 for(const [key,{at,half,r}] of Object.entries(outskirts)){
   const d=Math.min(...outer.map(t=>Math.sqrt(dist2(...at,t))));
   assert.ok(d<=(r??Math.max(...half))+4,key);
   assert.ok(d>=(r??Math.min(...half))-17,key);
 }
});
test('outer plots respect the city wall, Cold Anchor Stones and the guard clearing',()=>{
 const plots=Object.entries(outskirts);
 const gap=(x,z,p)=>p.half?Math.hypot(Math.max(0,Math.abs(x-p.at[0])-p.half[0]),Math.max(0,Math.abs(z-p.at[1])-p.half[1])):Math.hypot(x-p.at[0],z-p.at[1])-p.r;
 for(const [name,p] of plots){
   const [x,z]=p.at;
   assert.ok(-inset(...local(x,z))>(p.r??Math.hypot(...p.half))+52,name+' to ramparts');
   assert.ok(gap(1785,-2001,p)>235,name+' to stones');
   assert.ok(gap(...guardPost,p)>64,name+' to post');
   if(!p.r)continue;
   for(const [k,q] of plots)if(k!==name)assert.ok(gap(x,z,q)-p.r>9,name+' to '+k);
 }
 assert.ok(outer.every(r=>Math.sqrt(dist2(...guardPost,r))-r.width/2>66));
});
