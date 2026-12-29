import legacyLinks from './legacy-surface-links.mjs';

// The same immutable data as SurfaceLinks::legacy. No title matching, writes
// to the scene or partial upgrades after a builder changes a sheet.
const migrated=new WeakMap();
export function linkedSurfaces(plates) {
  if(!plates.length)return plates;
  if(migrated.has(plates))return migrated.get(plates);
  for(const {match,plates:rows} of legacyLinks) {
    if(plates.length<Object.keys(rows).length)continue;
    const lookup=new Map(plates.map(p=>[p.id,p]));
    if(!match.every(id=>lookup.has(id)))continue;
    if(!Object.entries(rows).every(([id,[height]])=>{
      const p=lookup.get(id);
      return p&&Math.abs(p.height-height)<=.00001&&p.walkGroup==null&&p.climbEdges==null;
    }))continue;
    const result=plates.map(p=>{
      const m=Object.hasOwn(rows,p.id)&&rows[p.id];
      return m?{...p,...(m[1]?{walkGroup:m[1]}:{}),...(m[2]?{climbEdges:m[2]}:{})}:p;
    });
    migrated.set(plates,result);
    return result;
  }
  return plates;
}

// Authored movement metadata accompanies plate geometry. The regular half-square
// pickup range stays unchanged for a walker below another deck. Match SurfaceLinks.php.
const EPS = 1e-6;
const sides = {north:[0,-1],south:[0,1],east:[1,0],west:[-1,0]};
const inCell=(p,x,y)=>x>=p.column-EPS && x+1<=p.column+(p.width||1)+EPS &&
  y>=p.row-EPS && y+1<=p.row+(p.height||1)+EPS;
const byAxis=(p,x)=>x?p.column:p.row;
const size=(p,x)=>x?p.width||1:p.height||1;

// A group is permission to follow the *same sheet* over a grid seam. A
// corner, a hole, parallel overlapping decks and a nearby edge do not join.
// Check just the strip swept by the trailing edge of the current footprint.
export function joinedSheet(a,b,previous,p,overlap) {
  if (!a?.walkGroup || a.walkGroup!==b.walkGroup || a.id===b.id || a.levelId!==b.levelId ||
      a.boxTop || b.boxTop || a.kind!=='floor' || b.kind!=='floor') return false;
  for (const x of [true,false]) {
    const dir=Math.sign(byAxis(p,x)-byAxis(previous,x));
    if (!dir) continue;
    const edge=q=>byAxis(q,x)+(dir<0?size(q,x):0);
    const seam=Math.round(edge(p));
    if ((edge(previous)-seam)*dir>EPS || (edge(p)-seam)*dir< -EPS) continue;
    const lo=Math.min(byAxis(previous,!x),byAxis(p,!x)),hi=Math.max(byAxis(previous,!x),byAxis(p,!x))+size(p,!x);
    // Require an actual boundary on each side. A group never turns an
    // overlaid plate into a stair through its neighbour.
    const borders=s=>{
      const out=[],ring=s.points||[],axis=x?'x':'y',other=x?'y':'x';
      for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
        const u=ring[i],v=ring[j];
        if(Math.abs(u[axis]-seam)>EPS||Math.abs(v[axis]-seam)>EPS)continue;
        const l=Math.max(lo,Math.min(u[other],v[other])),h=Math.min(hi,Math.max(u[other],v[other]));
        if(h-l>EPS)out.push([l,h]);
      }
      return out;
    };
    const aa=borders(a);
    if(!aa.length)continue;
    for(const [left,right] of borders(b))for(const [l,h] of aa) {
      const low=Math.max(l,left),high=Math.min(h,right);
      if(high-low<=EPS)continue;
      for(let k=Math.floor(low);k<high;k++){
        const t=Math.max(k,low),span=Math.min(k+1,high)-t;
        if(span<=EPS)continue;
        const strip=sign=>{
          const base=seam-(sign<0?.0001:0);
          return x?{column:base,row:t,width:.0001,height:span}:{column:t,row:base,width:span,height:.0001};
        };
        if(overlap(strip(-dir),a)&&overlap(strip(dir),b))return true;
      }
    }
  }
  return false;
}

// At the last eighth of a diagonal step both trailing edges can leave
// the starting panel together. Prove two real seams through a side
// panel still under the moving footprint. A lone corner cannot join.
// The caller has also checked the full rise from a to b. Wall checks
// still run against the actual movement line. See SurfaceLinks::diagonal.
export function diagonalSheet(a,b,previous,p,overlap,near,limit) {
  if(previous.column===p.column||previous.row===p.row||a.levelId!==b.levelId||
     !a.walkGroup||a.walkGroup!==b.walkGroup||a.id===b.id)return false;
  for(const side of near(previous)){
    if(side.walkGroup!==a.walkGroup||side.id===a.id||side.id===b.id||
       side.levelId!==a.levelId||side.kind!=='floor'||side.boxTop||side.templateCube||
       Math.abs(side.height-a.height)>limit+EPS||Math.abs(side.height-b.height)>limit+EPS||
       !overlap(previous,side))continue;
    for(const axis of ['column','row']){
      const turn={...previous,[axis]:p[axis]};
      if(overlap(turn,side)&&joinedSheet(a,side,previous,turn,overlap)&&
         joinedSheet(side,b,turn,p,overlap))return true;
    }
  }
  return false;
}

export function edgeMatches(edge,at,landing,feet) {
  const d=sides[edge?.side];
  if(!d||edge.disabled||!Number.isFinite(edge.base)||Math.abs(edge.base-feet)>.125+EPS ||
      (edge.from && edge.from!==(at._supportSurfaceId||'@terrain')))return false;
  const {column:x,row:y}=edge;
  return inCell(landing,x,y)&&inCell(at,x+d[0],y+d[1]);
}

// A linked wall may sit along the back of a narrow eave. It has to reach
// the marked cell, be solid on this approach and still exist after damage.
export function anchorUsable(edge,model,plate,at) {
  if(!edge.anchor)return edge.kind!=='wall';
  const wall=model?.segments?.find(s=>s.id===edge.anchor);
  if(!wall||wall.broken||wall.open||(wall.interaction||'none')!=='none'||wall.movement==='pass')return false;
  const a=model.nodes?.find(n=>n.id===wall.a),b=model.nodes?.find(n=>n.id===wall.b);
  if(!a||!b)return false;
  const [dx,dy]=sides[edge.side],x=edge.column,y=edge.row;
  const axis=dx?'x':'y',other=dx?'y':'x',pos=dx?x:y,t=dx?y:x;
  if(Math.abs(a[axis]-b[axis])>EPS || a[axis]<pos-EPS || a[axis]>pos+1+EPS ||
      Math.min(a[other],b[other])>t+.5+EPS || Math.max(a[other],b[other])<t+.5-EPS)return false;
  const side=(b.x-a.x)*(at.row+(at.height||1)/2-a.y)-(b.y-a.y)*(at.column+(at.width||1)/2-a.x);
  if((wall.baseMode||'terrain')!=='fixed'||!Number.isFinite(wall.base)||!Number.isFinite(wall.height)||
     wall.base>plate.height+EPS||wall.base+wall.height<plate.height-EPS)return false;
  if(edge.kind==='wall' && (wall.climbable===false || wall.base>edge.base+EPS ||
      (wall.climbSide&&wall.climbSide!==(side>0?'left':'right'))))return false;
  return true;
}

export function climbAccess(plate,at,landing,feet,met,model,source,overlap) {
  const links=plate.climbEdges||[];
  // An authored stop disables this approach, including a coincident face.
  const link=links.find(e=>edgeMatches({...e,disabled:false},at,landing,feet));
  if(link)return !link.disabled&&anchorUsable(link,model,plate,at)?link:null;
  if(source&&joinedSheet(source,plate,at,landing,overlap))return {kind:'slope'};
  const face=met.find(m=>m.kind==='climb'&&m.base<=feet+EPS&&m.top>=plate.height-EPS&&
    m.edge.climbable===true&&(m.edge.interaction||'none')==='none'&&!m.edge.broken);
  return face?{kind:'wall',anchor:face.edge.id}:null;
}
