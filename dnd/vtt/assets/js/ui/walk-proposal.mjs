// A drag has one physical target and one primary route. The view and the
// command path use the same legs. Each leg still goes through normal server
// movement validation, including first impact, occupancy and breakage.
import {walkChoices,routeLine,landingLine} from './movement-options.mjs';
import {stepAnchor} from './walk-resolution.mjs';
import {MOVEMENT_RULES} from './movement-rules.mjs';
import {ledgeClimb} from './ledge-climb.mjs';

const cell=({column,row})=>({column,row});
const same=(a,b)=>a.column===b.column&&a.row===b.row;
const distance=(a,b)=>Math.max(Math.abs(a.column-b.column),Math.abs(a.row-b.row));
const limit=12;
const number=n=>Math.round(n*10)/10;
const manualChoice=a=>a.id==='open'||a.id==='squeeze'||a.doors?.length;
const allowed=a=>a&&!['place','anyway'].includes(a.id);
function defaults(input){
  return {terrain:globalThis.terrainPrototype,walls:globalThis.wallPrototype,zones:globalThis.terrainZones,
    planner:globalThis.vtt3dPlanner,renderer:globalThis.vtt3dRenderer,...input};
}
export function contactKey(p){
  return p&&JSON.stringify([stepAnchor(p),p._supportSurfaceId??null]);
}
export function targetKey(p){
  // Adjacent rays on the same plane can differ by a few quadrillionths.
  // Only normalize the comparison. Physics and the submitted target retain
  // their original precision. Ramp height is resolved from the snapped cell.
  const z=p.surfaceElevation;
  const height=Number.isFinite(z)?Math.round(z*1e7)/1e7:z;
  return JSON.stringify([p.column,p.row,p.levelId??null,p.surfaceId??null,p.rampId??null,p.rampId?null:height]);
}
const keyOf=a=>JSON.stringify([a.id,a.points.map(cell),a.cost,a.walkTarget,a.ledgeClimb,a.doors,a.squeeze]);
export function sameLeg(leg,actor,input){
  if(contactKey(actor)!==contactKey(leg.actor))return null;
  const s=walkChoices({...defaults(input),actor,target:leg.target,points:leg.action.points,review:null});
  const candidates=s.direct?[s.direct]:s.actions;
  const match=candidates.find(a=>keyOf(a)===keyOf(leg.action));
  return match?{...match,automatic:true}:null;
}
function endMatches(input,action){
  const stop=action.decision?.stop;
  if(!stop?.claim)return true;
  return same(stop.target,input.target)&&input.terrain.pickedSurfaceReached(stop.end,input.target);
}
function nextActor(actor,action){
  const landing=action.decision?.stop?.landing||action.decision?.end?.placement;
  if(!landing)return null;
  const next={...actor,...landing,...cell(action.points.at(-1)),_supportSurfaceId:landing._supportSurfaceId??null,
    _floorTraversal:landing._floorTraversal??null};
  delete next._trajectoryStairTransition;
  return next;
}
function afterImpact(input,stop,actor){
  const points=[cell(actor)];
  for(const p of input.points.slice(stop.legIndex)){
    if(!same(p,points.at(-1)))points.push(cell(p));
  }
  return {...input,actor,points,review:null};
}
function makePlan(legs){
  if(!legs.length)return null;
  return {legs,cost:legs.reduce((sum,l)=>sum+(l.action.cost||0),0),requiresChoice:legs.some(l=>manualChoice(l.action)),
    key:legs.map(l=>keyOf(l.action)).join('|')};
}
function bundle(input){
  const menu=walkChoices(input);
  const valid=menu.direct?[menu.direct]:menu.actions.filter(allowed);
  const normal=valid.filter(a=>a.id!=='squeeze'||a.squeeze?.costMultiplier===1);
  // Keep both prices in the explicit squeeze dialog, draw only one path.
  const options=normal.length?normal:valid.slice(0,1);
  return {menu,options};
}
// On a bare cliff there is no plate ID. End the descent on the first
// whole square with a confirmed drop rather than reporting damage at
// the far end of an otherwise level walk. Keep normal terrain rules.
function groundPrefix(input,action){
  const d=action?.decision,g=d?.end?.events?.groundImpact;
  if(!g||!d.drop||d.stop||input.actor._supportSurfaceId||input.actor._floorTraversal)return null;
  const to=g.points.at(-1);
  if(same(to,input.actor)||g.legIndex===input.points.length-1&&same(to,input.target))return null;
  const end=input.terrain.walkEnding(input.actor,g.points,true);
  const landing=end?.placement,drop=end?.events?.drop;
  if(!drop||!landing||end.canonicalCompatible===false||end.events.first||
     landing._supportSurfaceId||landing._floorTraversal||Math.abs(drop.top-g.top)>.126||
     Math.abs(drop.bottom-end.height)>.126||!Number.isFinite(end.height))return null;
  const target={...to,levelId:landing.levelId||'level-0',surfaceId:null,rampId:null,surfaceElevation:end.height};
  const prefix=bundle({...input,target,points:g.points,review:null});
  if(!prefix.options.length||!prefix.options.every(a=>['fall','down'].includes(a.id)))return null;
  return {options:prefix.options,target,legIndex:g.legIndex,shortened:true};
}
// Never quietly replace an unreachable target with an intermediate landing.
// A shortened leg is a prefix only if the rest of the route is also valid.
function straight(input){
  const legs=[],alternates=[],seen=new Set();
  let menu,reason=null;
  for(let n=0;n<limit;n++){
    if(seen.has(contactKey(input.actor)))break;
    seen.add(contactKey(input.actor));
    const whole=bundle(input);
    menu??=whole.menu;
    const ground=groundPrefix(input,whole.options[0]);
    const options=ground?.options??whole.options;
    const action=options[0];
    if(!action||n&&manualChoice(action)){reason=input;break;}
    const stop=ground??action.decision?.stop;
    if(!stop?.shortened&&!endMatches(input,action)){reason=input;break;}
    const target=ground||stop?.claim?stop.target:input.target;
    const leg={actor:input.actor,target,action};
    if(options.length>1&&!manualChoice(action)){
      for(const other of options.slice(1)){
        if(!manualChoice(other)&&other.id!==action.id)alternates.push({at:n,action:other});
      }
    }
    legs.push(leg);
    if(!stop?.shortened){
      const first=makePlan(legs);
      const plans=[first,...alternates.map(({at,action})=>makePlan(legs.map((l,i)=>i===at?{...l,action}:l)))];
      return {menu,plans};
    }
    const next=nextActor(input.actor,action);
    if(!next||manualChoice(action))break;
    input=afterImpact(input,stop,next);
    if(input.points.length<2)break;
  }
  return {menu,plans:[],reason,prefix:legs};
}
function fromSearch(input,route){
  const point=route.intermediate||input.target;
  const check={...input,target:point,points:route.points,review:null};
  const part=straight(check).plans[0];
  if(!part||part.requiresChoice||part.legs.some(l=>l.action.id!=='walk'))return null;
  part.legs[0].via=route.label;
  return part;
}
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
async function extended(input,cancelled,remaining=limit,initial=null){
  const total=[];
  for(let n=0;n<remaining&&!cancelled();n++){
    const walk=n===0&&initial?initial:straight(input);
    if(walk.plans[0]&&!walk.plans[0].requiresChoice){
      if(total.length+walk.plans[0].legs.length>remaining)return null;
      return makePlan([...total,...walk.plans[0].legs]);
    }
    if(!walk.menu?.search)return null;
    const route=await walk.menu.search(cancelled);
    if(cancelled()||!route||route.doors?.length)return null;
    const part=fromSearch(input,route);
    if(!part)return null;
    total.push(...part.legs);
    if(!route.intermediate)return makePlan(total);
    const next=nextActor(input.actor,part.legs.at(-1).action);
    if(!next||contactKey(next)===contactKey(input.actor))return null;
    input={...input,actor:next,points:[cell(next),cell(input.target)],review:null};
    await pause();
  }
  return null;
}

// An interior roof tile need not itself own a ladder. Reach a declared
// lip of its connected sheet, then validate the walk from that lip.
async function viaLip(input,cancelled){
  const {actor,target,terrain,kind}=input;
  if(!target.surfaceId||actor._floorTraversal||target.surfaceElevation<=terrain.groundFor(actor)+1.5)return null;
  const plate=terrain.supports?.find(s=>s.id===target.surfaceId);
  if(!plate)return null;
  const lips=[];
  for(const s of terrain.supports){
    if(s.levelId!==plate.levelId||s.id!==plate.id&&(!plate.walkGroup||s.walkGroup!==plate.walkGroup))continue;
    for(const edge of s.climbEdges||[]){
      const t={...cell(edge),levelId:s.levelId,surfaceId:s.id,surfaceElevation:s.height,rampId:null};
      if(same(t,target)||!Number.isFinite(t.column)||!Number.isFinite(t.row))continue;
      lips.push({t,score:distance(actor,t)+distance(t,target)});
    }
  }
  lips.sort((a,b)=>a.score-b.score);
  const seen=new Set();
  let slice=performance.now(),best=null;
  for(const {t} of lips.slice(0,40)){
    if(performance.now()-slice>6){await pause();slice=performance.now();}
    if(cancelled())return null;
    const key=targetKey(t);
    if(seen.has(key))continue;
    seen.add(key);
    const up=ledgeClimb(actor,t,kind,input);
    if(!up||best&&up.cost+distance(t,target)>=best.cost)continue;
    const landing={...up.landing,_floorTraversal:null};
    const tail=straight({...input,review:null,actor:landing,points:[cell(landing),cell(target)]}).plans[0];
    if(!tail||tail.requiresChoice||tail.legs.some(l=>l.action.id!=='walk'||l.action.walkTarget?.edge))continue;
    const action={id:'climb',label:'Climb up',points:up.points,cost:up.cost,ledgeClimb:up.choice};
    const route=makePlan([{actor,target:t,action},...tail.legs]);
    if(!best||route.cost<best.cost)best=route;
  }
  return best;
}

// Synchronous primary answer, with a cancellable longer search when
// needed. Never replace a line the user already chose with a late answer.
export function proposeWalk(raw){
  const input=defaults(raw);
  const initial=straight(input);
  const {plans,menu,reason,prefix}=initial;
  // If the short pathfinder chose nearby stairs, keep the straight ledge
  // route addressable too. User waypoints always take precedence.
  if(!input.manual&&input.points.length>2&&input.terrain.groundFor(input.actor)-input.target.surfaceElevation>1.5){
    const direct=straight({...input,points:[cell(input.actor),cell(input.target)],review:null});
    plans.push(...direct.plans.filter(p=>!p.requiresChoice&&p.legs.some(l=>['down','fall'].includes(l.action.id))));
  }
  const canSearch=!input.manual&&!input.group&&!!input.planner?.alternative;
  const deeper=!plans.length&&canSearch?async cancelled=>{
    const deadline=performance.now()+8000;
    const stale=()=>cancelled()||performance.now()>deadline;
    if(stale())return null;
    if(prefix?.length&&reason&&!prefix.some(l=>manualChoice(l.action))){
      const tail=await extended(reason,stale,limit-prefix.length);
      if(tail&&!stale())return makePlan([...prefix,...tail.legs]);
    }
    const via=await viaLip(input,stale);
    if(stale())return null;
    if(via)return via;
    return extended(input,stale,limit,initial);
  }:null;
  // Path search can still be warming while the straight drop is already
  // visible. Compare only a nearby, independently validated walk. Do not
  // spend a full detour search or open a door just to avoid a ledge.
  const direct=plans.filter(p=>!p.requiresChoice);
  const compare=canSearch&&direct.length&&direct.every(p=>p.legs.some(l=>
    ['down','fall','climb','over'].includes(l.action.id)));
  const nearby=compare?async (cancelled,risky=false)=>{
    const base=Math.min(...direct.map(p=>p.cost));
    if(!Number.isFinite(base))return null;
    const allowance=Math.max(MOVEMENT_RULES.detourLimit,risky?Math.ceil(base/2):0);
    const budget=Math.min(120,base+allowance);
    const deadline=performance.now()+1400;
    const stale=()=>cancelled()||performance.now()>deadline;
    if(stale())return null;
    const found=await input.planner.alternative(input.actor,input.target,input.kind,stale,budget);
    if(stale()||!found||found.doors?.length||found.cost>budget||!Array.isArray(found.corners))return null;
    const path=[cell(input.actor),...found.corners,cell(input.target)];
    const result=fromSearch(input,{points:path,label:found.stairs?'Walk via stairs':'Walk around'});
    return result&&result.cost<=budget&&!result.legs.some(l=>l.action.decision?.stop||l.action.decision?.drop)?result:null;
  }:null;
  return {plans,deeper,nearby,menu};
}

export function drawProposal(plan,other,terrain){
  const pieces=[],words=[];
  const push=(points,color)=>{if(points.length>1)pieces.push({points,color});};
  const name=leg=>{
    const a=leg.action;
    if(a.id==='walk')return leg.via||'Walk';
    if(a.id==='open')return 'Open and go';
    if(a.id==='squeeze')return 'Squeeze';
    return a.label;
  };
  for(const leg of plan.legs){
    const {actor,action:a,target}=leg;
    const drop=a.decision?.stop?.drop||a.decision?.drop||(!leg.via&&a.decision?.lowFall);
    const line=routeLine(a.travel||actor,a.points,terrain,a.ledgeClimb,a.id==='walk'&&!drop);
    const label=name(leg);
    const ground=a.decision?.end?.events?.groundImpact;
    const stopped=a.decision?.stop?.claim||(ground&&same(ground.points.at(-1),target));
    const land=a.squeezeTarget||target;
    const at={x:land.column+((a.travel||actor).width||1)/2,y:land.row+((a.travel||actor).height||1)/2,
      z:stopped?land.surfaceElevation:a.ledgeClimb?.height??a.decision?.end?.height??land.surfaceElevation};
    if(stopped&&drop){
      const path=landingLine(line,at,drop.top);
      push(path.slice(0,-1),'#56dfc4');
      push(path.slice(-2),a.id==='down'?'#f6cc68':'#ff9850');
      words.push((a.id==='down'?'Climb down ':'Fall ')+drop.squares);
    }else if(drop&&Number.isFinite(drop.top)){
      // A vertical segment at first contact, not a diagonal through the ground.
      let edge=line.findIndex((p,j)=>j&&line[j-1].z-p.z>.9);
      if(edge<0)edge=Math.max(1,line.length-1);
      const high={...(line[edge]||at),z:drop.top};
      const low={...high,z:drop.bottom};
      push([...line.slice(0,edge),high],'#56dfc4');
      push([high,low],a.id==='down'?'#f6cc68':'#ff9850');
      if(edge<line.length-1)push([low,...line.slice(edge+1)],'#56dfc4');
      words.push((a.id==='down'?'Climb down ':'Fall ')+drop.squares);
    }else{
      if(stopped)line[line.length-1]=at;
      const gold=a.id==='climb'||a.id==='over'||manualChoice(a);
      push(line,gold?'#f6cc68':'#56dfc4');
      words.push(label);
    }
  }
  const at=pieces.at(-1)?.points.at(-1);
  if(!at)return null;
  const cost=number(plan.cost);
  let note=words.join(' → ')+' · '+cost+' movement';
  if(plan.damage>0)note+='\n'+plan.damage+' expected damage · Stops if knocked prone';
  else if(plan.uncertain)note+='\nPossible damage · Stops if knocked prone';
  if(plan.legs.some(l=>l.action.id==='squeeze'))note='Squeeze · Choose normal or double movement';
  if(other){
    const change=other.legs.find((leg,i)=>leg.action.id!==plan.legs[i]?.action.id)||other.legs[0];
    note+='\nTab · '+name(change)+' ('+number(other.cost)+')'+(other.damage>0?' · '+other.damage+' damage':other.uncertain?' · Risk of damage':'');
  }
  return {note,route:{walkPlan:true,pieces,total:{text:String(cost),at:{...at,z:at.z+1.4}}}};
}

// A penalty changes route preference only. It is never charged to a token.
// Compare the whole trip. A known injury is worse than a controlled descent.
// Among safe routes a nearby staircase wins a close tie, while a much shorter
// harmless step off a ledge can win on actual movement spent.
export function rankProposals(routes,damageFor,remaining=null){
  const distinct=new Map();
  for(const p of routes)if(p&&!distinct.has(p.key))distinct.set(p.key,p);
  const scored=[...distinct.values()].map(plan=>{
    let penalty=0,damage=0,falls=0,climbs=0,uncertain=false;
    for(const {action:a} of plan.legs){
      if(a.id==='fall'){
        const drop=a.decision?.drop;
        const hit=damageFor(drop?.squares??0,a);
        damage+=hit?.damage??0;
        uncertain||=!!hit?.uncertain;
        falls++;
        penalty+=MOVEMENT_RULES.detourLimit+.5;
      }else if(['climb','over','down'].includes(a.id)){
        climbs++;
        penalty+=.5;
      }
    }
    const excess=Number.isFinite(remaining)&&remaining>0&&plan.cost>remaining;
    return {...plan,damage,uncertain,falls,climbs,
      score:plan.cost+penalty+(excess?MOVEMENT_RULES.detourLimit+1:0)};
  });
  return scored.sort((a,b)=>Number(a.requiresChoice)-Number(b.requiresChoice)||
    Number(a.damage>0||a.uncertain)-Number(b.damage>0||b.uncertain)||
    a.damage-b.damage||a.score-b.score||a.falls-b.falls||a.climbs-b.climbs||a.cost-b.cost);
}
