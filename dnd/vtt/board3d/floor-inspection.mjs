// Opt-in scene art metadata. Does not create floor supports, alter movement costs,
// grant vision, or change the elevation recorded for a miniature.
export function exteriorCut(rules,levels,z,cut){
 const band=rules?.exterior;
 if(!band||cut<0||!Number.isFinite(z)||z<band.height-.125||z>=band.cover)return cut;
 const index=levels?.findIndex(l=>Math.abs(l.height-band.cover)<.01)??-1;
 return Math.max(index,cut);
}
export function exteriorMinimum(rules,actor,standing){
 const b=rules?.exterior,r=b?.bounds;
 if(!actor||!r||!Number.isFinite(standing)||standing<b.height-.125||standing>=b.cover)return null;
 const x=actor.column+(actor.width||1)/2,y=actor.row+(actor.height||1)/2;
 return x>=r[0]&&y>=r[1]&&x<r[2]&&y<r[3]?b.height:null;
}
function inside(q,loop){
 let yes=false;
 for(let i=0,j=loop.length-1;i<loop.length;j=i++){
  const a=loop[i],b=loop[j];
  if((a.y>q.y)!==(b.y>q.y)&&q.x<(b.x-a.x)*(q.y-a.y)/(b.y-a.y)+a.x)yes=!yes;
 }
 return yes;
}
// Cache once per scene revision. Only project rays at heights with actual
// openings. Broken cells are already converted to holes by withBrokenHoles.
const cache=new WeakMap();
function apertures(plates){
 let byZ=cache.get(plates);
 if(byZ)return byZ;
 byZ=new Map();
 for(const r of plates){
  if(r.kind!=='floor'||r.boxTop||!r.holes?.length)continue;
  if(!byZ.has(r.height))byZ.set(r.height,new Map());
  const cells=byZ.get(r.height);
  for(const loop of r.holes){
   if(!Array.isArray(loop)||loop.length<3)continue;
   let loX=Infinity,loY=Infinity,hiX=-Infinity,hiY=-Infinity;
   for(const {x,y} of loop){loX=Math.min(x,loX);loY=Math.min(y,loY);hiX=Math.max(x,hiX);hiY=Math.max(y,hiY);}
   if(!Number.isFinite(loX+loY+hiX+hiY))continue;
   const add=k=>{if(!cells.has(k))cells.set(k,[]);cells.get(k).push(loop)};
   if((hiX-loX+1)*(hiY-loY+1)>256){add('*');continue;}
   for(let x=Math.floor(loX);x<hiX;x++)for(let y=Math.floor(loY);y<hiY;y++)add(x+','+y);
  }
 }
 cache.set(plates,byZ);return byZ;
}
export function throughOpening(rules,plates,hit,ceiling,project){
 if(!rules?.guardOpenings||!plates||!Number.isFinite(ceiling)||!Number.isFinite(hit?.z)||hit.rampId||hit.aimed)return false;
 for(const [z,cells] of apertures(plates)){
  if(z>ceiling+.125||z<=hit.z+.125)continue;
  const q=project(z);if(!q)continue;
  const loops=cells.get(Math.floor(q.x)+','+Math.floor(q.y));
  if(loops?.some(loop=>inside(q,loop))||cells.get('*')?.some(loop=>inside(q,loop)))return true;
 }
 return false;
}
