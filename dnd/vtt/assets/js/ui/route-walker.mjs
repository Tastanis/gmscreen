// Heights along a previewed walk. The ruler used to ask "how high is the ground at this square?"
// one square at a time, which cannot know that a walker who steps onto a bridge stays on it: the
// preview dropped to the canal bed under the bridge and climbed out at the far bank. This walks a
// ghost of the token along the route and steps onto decks, bridges and cubes by the same contact
// rule the move itself uses (floor-support.js, paired with FloorSupport.php).
//
// The same went for ramps. A walker who comes down a ramp between two upper floors arrives on the
// floor at its foot; asked square by square, the ruler thought that last step went to the ground
// far below and priced it as a long drop. So the ghost also uses stairs and ramps by the rule the
// move uses (stair-walk.mjs, paired with FloorGeometry.php): it is carried along a ramp and is on
// the other floor once it walks off the far end.
import { walkFloorContact, cubeStepDown, createFloorContactWalker, floorSupported, intersectsFloor, terrainFloorContact, PLATE_REACH } from './floor-support.js';
import { stairStep, nearStair, stairCrossing, stairLane, stairPerimeter } from './stair-walk.mjs';
import {floorElevations} from '../state/normalize/floor-elevation.js';
import { MOVEMENT_RULES } from './movement-rules.mjs';
import {terrainContact} from './terrain-contact.js';

/**
 * The ground's height just beyond one end of a stair: the middle of its edges of that colour ('red' foot of an up
 * stair, 'green' its head), half a square outside the stair; null when it has none. Paired with
 * FloorGeometry::stairEndHeight.
 */
export function stairEndHeight(stair, colour, terrain) {
  const edges = stairPerimeter(stair?.corners);
  if (!edges.length) return null;
  let sx = 0, sy = 0, n = 0, cx = 0, cy = 0;
  for (const corner of stair.corners) { cx += Number(corner.column) / 4; cy += Number(corner.row) / 4; }
  for (const edge of edges) {
    if ((stair.edgeColors?.[edge.id] ?? 'barrier') !== colour) continue;
    sx += (edge.from.x + edge.to.x) / 2; sy += (edge.from.y + edge.to.y) / 2; n++;
  }
  if (!n) return null;
  let x = sx / n, y = sy / n; const dx = x - cx, dy = y - cy, length = Math.hypot(dx, dy);
  if (length > 1e-9) { x += dx / length * .5; y += dy / length * .5; }
  const height = Number(terrain({ column: x - .5, row: y - .5, width: 1, height: 1 }));
  return Number.isFinite(height) ? height : null;
}

/** True when the scene has any stair or ramp to follow. */
export const hasStairs = (mapLevels) => !!(mapLevels?.baseStairs?.length || mapLevels?.levels?.some((level) => level?.stairs?.length));

/**
 * One step of the ghost onto the next square. Returns the ghost as it stands there and the height
 * it stands at: a plate's height when the contact rule puts it on one, the plain height otherwise.
 *
 * `standing` is (placement) => the height a token stands at, given its floor and its progress on
 * a stair. When it is given, the ghost follows stairs and ramps too; `_viaStair` then marks a
 * ghost whose floor or footing has come from a stair, so its height is asked of `standing`.
 */
export function stepGhost({ ghost, column, row, actor, surfaces = [], mapLevels = null, terrain = () => 0, plainHeight = () => 0, standing = null }) {
  if (standing && (ghost._floorTraversal || nearStair(ghost, { column, row }, mapLevels))) {
    const stair = stairStep(ghost, { column, row }, mapLevels);
    if (stair?.fired) {
      // Off the far end: on the other floor now.
      // `_stairEnd`: walked off the stair's own end, not its side (a step down a vine's last square is still climbing down).
      const landed = { ...ghost, column, row, levelId: stair.levelId, _floorTraversal: null, _supportSurfaceId: null, _viaStair: true, _stairEnd: true };
      return { ghost: landed, height: standing(landed) };
    }
    if (stair) {
      const on = { ...ghost, column, row, _floorTraversal: stair.traversal, _viaStair: true };
      return { ghost: on, height: standing(on) };
    }
    if (ghost._floorTraversal) {
      // Stepped off the side of a stair: no plate is acquired on such a step, as in the move itself.
      const off = { ...ghost, column, row, _floorTraversal: null, _supportSurfaceId: null, _viaStair: true };
      return { ghost: off, height: standing(off) };
    }
  }
  const to = { ...ghost, column, row };
  const surface = walkFloorContact(ghost, to, [], surfaces, mapLevels, terrain) || cubeStepDown(ghost, to, surfaces, mapLevels);
  if (surface) return { ghost: { ...to, levelId: surface.levelId, _supportSurfaceId: surface.id }, height: surface.height };
  const off = { ...to, _supportSurfaceId: null };
  const was = ghost._supportSurfaceId ? surfaces.find((s) => s.id === ghost._supportSurfaceId) : null;
  const caught = was ? surfaceBelow({ ...off, levelId: 'level-0' }, surfaces, mapLevels, was.height, terrain({ ...off, levelId: 'level-0' }), was.id) : null;
  if (caught) return { ghost: { ...to, levelId: caught.levelId || 'level-0', _supportSurfaceId: caught.id }, height: caught.height };
  return { ghost: off, height: standing && ghost._viaStair ? standing(off) : plainHeight(column, row, { ...actor, _supportSurfaceId: null }) };
}

/**
 * Whether the preview should walk this token: a grounded token on a scene that has floor plates,
 * or (`stairs`) one whose stairs and ramps the preview follows. A token part-way along a stair is
 * walked only in the second case.
 */
export const walksPlates = (actor, surfaces, stairs = false) => !!actor && (!actor.movementMode || actor.movementMode === 'ground')
  && (stairs || (!actor._floorTraversal && (surfaces?.length ?? 0) > 0));

/**
 * @param actor       the token being moved (null for a plain measurement)
 * @param surfaces    the scene's floor plates, with points resolved
 * @param mapLevels   the scene's floors
 * @param terrain     (placement) => ground height under the placement's centre
 * @param plainHeight (column, row, actor) => the height the ruler used before: ground, ramps, or a
 *                    plate the actor is already standing on
 * @param carried     the ghost left by the previous leg of the same route, when this leg starts
 *                    where that one ended
 * @param standing    (placement) => the height a token stands at, given its floor and stair
 *                    progress. Pass it on scenes with ramps, so the walk follows them.
 * Call `height(column, row)` for each square of the leg in order, starting with its first square.
 */
export function createRouteWalker({ actor = null, surfaces = [], mapLevels = null, terrain = () => 0, plainHeight = () => 0, carried = null, standing = null } = {}) {
  const follow = standing && hasStairs(mapLevels) ? standing : null;
  const walks = walksPlates(actor, surfaces, !!follow);
  const heightOf = (id) => surfaces.find((surface) => surface.id === id)?.height;
  let ghost = null;
  return {
    height(column, row) {
      if (!walks) return plainHeight(column, row, actor);
      if (!ghost) {
        // First square of the leg: where the token stands, or where the last leg left its ghost.
        ghost = carried && carried.column === column && carried.row === row ? carried : { ...actor, column, row };
        if (follow && ghost === carried && ghost._viaStair) return follow(ghost);
        const held = ghost === carried && ghost._supportSurfaceId ? heightOf(ghost._supportSurfaceId) : undefined;
        return Number.isFinite(held) ? held : plainHeight(column, row, ghost === carried ? { ...actor, _supportSurfaceId: ghost._supportSurfaceId ?? null } : actor);
      }
      const stepped = stepGhost({ ghost, column, row, actor, surfaces, mapLevels, terrain, plainHeight, standing: follow });
      ghost = stepped.ghost;
      return stepped.height;
    },
    /** Where the ghost stands now; hand it to the next leg as `carried`. */
    get ghost() { return ghost; },
  };
}

/** A single submitted straight leg, sampled in its real direction. This opt-in
 * sandbox trajectory shares native contact/stair rules; sample points never
 * become separate moves that can reacquire an old floor after a drop. */
// Imported plate arrays are immutable within one design revision. Keep their
// spatial index reusable for every step beyond a stair exit.
const stairPlateCache=new WeakMap();
function stairPlates(surfaces){
 if(!stairPlateCache.has(surfaces))stairPlateCache.set(surfaces,surfaces.filter(s=>!s.boxTop&&!s.templateCube));
 return stairPlateCache.get(surfaces);
}
export function traceSurfaceLeg({actor,end,surfaces=[],mapLevels=null,terrain=()=>0,standing=()=>0}={}){
 const start={column:actor.column,row:actor.row},dx=end.column-start.column,dy=end.row-start.row;
 const distance=Math.max(Math.abs(dx),Math.abs(dy)),steps=Math.max(1,Math.min(8192,Math.ceil(distance*8)));
 // This private flag is carried only by preview ghosts between waypoints.
 // Accepted placement data never receives it; the next command starts fresh.
 // FloorGeometry gives a whole-command stair transition priority over ordinary
 // box/cube contact, including later legs across the destination island.
 let ghost={...actor},changedFloor=actor._trajectoryStairTransition===true,firedThisLeg=false,landingStairId=null;
 // Stepped off the floor plate it started on onto ground level with it: the ground's stairs are its own from there
 // (paired with FloorGeometry::move; Medpilis's hall floor over the chapel beside the hall's stairs).
 const startPlate=actor._supportSurfaceId?surfaces.find(s=>s.id===actor._supportSurfaceId&&s.kind==='floor'):null;let steppedOffLevel=false;
 const contactSurfaces=()=>changedFloor?stairPlates(surfaces):surfaces;
 const contactFor=p=>createFloorContactWalker(p,contactSurfaces(),mapLevels,terrain);
 let contact=contactFor(ghost);
 const cuts=id=>(mapLevels?.levels||[]).find(l=>l.id===id)?.cutouts||[],heights=floorElevations(mapLevels);
 const plateAt=p=>surfaces.find(s=>s.kind==='floor'&&s.levelId===(p.levelId||'level-0')&&Math.abs(s.height-(heights.get(s.levelId)||0))<=.125+1e-6&&!(mapLevels?.levels||[]).find(l=>l.id===s.levelId)?.hidden&&intersectsFloor(p,s,cuts(s.levelId)));
 let height=standing(ghost),samples=[{...start,height,placement:{...ghost}}];
 if(distance<1e-9)return {samples,placement:ghost,height,stairExit:false};
 for(let i=1;i<=steps;i++){
  const point={column:start.column+dx*i/steps,row:start.row+dy*i/steps},before=ghost;
  const onOwnFloor=(ghost.levelId||'level-0')===(actor.levelId||'level-0')||(steppedOffLevel&&(ghost.levelId||'level-0')==='level-0');
  const stair=!changedFloor&&onOwnFloor&&(ghost._floorTraversal||nearStair(ghost,point,mapLevels))?stairStep(ghost,point,mapLevels):null;
  let missingExit=null;
  if(stair){
   ghost={...ghost,...point,_floorTraversal:stair.fired?null:stair.traversal,_viaStair:true,...(stair.fired?{levelId:stair.levelId,_supportSurfaceId:null}:{})};
   if(stair.fired){
    changedFloor=true;firedThisLeg=true;ghost._trajectoryStairTransition=true;
    // Only the landing adjacent to the far edge gets continuity with the
    // last tread. A route that continues across the room has left the stair.
    const beyond=Math.max(Math.abs(end.column-point.column),Math.abs(end.row-point.row));
    if(beyond<=Math.max(actor.width||1,actor.height||1)/2+.126)landingStairId=stair.stairId;
    const plate=plateAt(ghost);
    if(plate)ghost._supportSurfaceId=plate.id;
    else if(stair.levelId!=='level-0'&&floorSupported(ghost,contactSurfaces(),cuts(stair.levelId))!==null){
     // A destroyed far landing is a drop from the last tread. Never snap
     // through a hole to the next intact square beyond it.
     const lip=heights.get(stair.levelId)??0,base={...ghost,levelId:'level-0'};
     const ground=terrain(base);
     const below=surfaceBelow(base,surfaces,mapLevels,lip,ground);
     if(lip-(below?.height??ground)>MOVEMENT_RULES.stepUp+1e-6){
      missingExit={...point,height:lip,placement:{...ghost,_supportSurfaceId:'@stair:'+stair.stairId}};
      ghost={...base,levelId:below?.levelId??'level-0',_supportSurfaceId:below?.id??null};
      height=below?.height??ground;
      landingStairId=null;
     }
    }
    contact=contactFor(ghost);
   }else contact=null;
   if(!missingExit)height=standing(ghost);
  }else{
   if(before._floorTraversal){
    // Reversing through an entry may land on its original plate. A side exit
    // does not gain a disconnected floor merely from its old level identity.
    ghost={...before,...point,_floorTraversal:null,_supportSurfaceId:null};
    const oldStair=(before.levelId==='level-0'?mapLevels?.baseStairs:(mapLevels?.levels||[]).find(l=>l.id===before.levelId)?.stairs)?.find(s=>s.id===before._floorTraversal.stairId);
    const validEntry=oldStair&&before._floorTraversal.entry===(oldStair.direction==='down'?'green':'red');
    const candidate=validEntry?plateAt(ghost):null;
    const plate=candidate&&Math.abs(candidate.height-standing(before))<=PLATE_REACH+1e-6?candidate:null;
    if(plate)ghost._supportSurfaceId=plate.id;
    else ghost.levelId='level-0';
    contact=contactFor(ghost);
   }else ghost={...before,...point};
   const surface=contact?.step(ghost)||(!changedFloor&&cubeStepDown(before,ghost,surfaces,mapLevels));
   if(surface){ghost={...ghost,levelId:surface.levelId,_supportSurfaceId:surface.id};height=surface.height;}
   else{
    // The trajectory is physically unsupported. Its former floor is not a
    // license to stand on an overhead plate encountered later in this leg.
    // Off an edge (over a gallery rail, off a balcony) he falls to the first floor below that holds him, as the
    // move itself lands him (fallLanding, the endpoint fall of commandSurfaceEnding / FloorGeometry::move): onto
    // the hall floor over the chapel, not through it to the chapel (Medpilis, October 25, 2026).
    // Physical height, rather than floor-list order, chooses the first catch
    // on stacked bridges and on several decks sharing the same display level.
    const lower={...ghost,levelId:'level-0',_supportSurfaceId:null,_floorTraversal:null};
    const landing=before._supportSurfaceId
     ?surfaceBelow(lower,surfaces,mapLevels,height,terrain(lower),before._supportSurfaceId)
     :fallLanding({...ghost,_supportSurfaceId:null,_floorTraversal:null},surfaces,mapLevels,terrain,height);
    if(landing){ghost={...ghost,levelId:landing.levelId,_supportSurfaceId:landing.id,_floorTraversal:null};height=landing.height;contact=contactFor(ghost);}
    else{
     ghost={...ghost,levelId:'level-0',_supportSurfaceId:null,_floorTraversal:null};
     height=terrain(ghost);
     if(startPlate&&!changedFloor&&Math.abs(height-startPlate.height)<=.55)steppedOffLevel=true;
    }
   }
  }
  if(before._supportSurfaceId && before._supportSurfaceId!==ghost._supportSurfaceId &&
     samples.at(-1).height-height>MOVEMENT_RULES.stepUp+1e-6){
    const rim=surfaces.find(s=>s.id===before._supportSurfaceId&&s.boxTop);
    if(rim&&rim.height-rim.base<1-1e-6&&rim.base-height>MOVEMENT_RULES.stepUp+1e-6)
      samples.at(-1).rimBase=rim.base;
  }
  samples.push({...point,height,placement:{...ghost},...(missingExit?{missingExit}:{})});
 }
 // FallOutcome::plan may count a short, abrupt drop onto open ground
 // below the height that offers the separate climb-down action. Use
 // actual terrain contacts and the exit from the old plate, never a
 // sub-tile peak or a change of display level as a proxy for a cliff.
 const down=samples[0].height-height;
 let lowFall=false;
 if(down>=1-1e-6 && down<=MOVEMENT_RULES.stepUp+1e-6 && !ghost._supportSurfaceId &&
    !actor._floorTraversal&&!ghost._floorTraversal&&!changedFloor&&!ghost._viaStair){
   if(startPlate){
     const exit=samples.find(s=>!intersectsFloor(s.placement,startPlate,cuts(startPlate.levelId)));
     lowFall=!!exit&&startPlate.height-terrain(exit.placement)>=1-1e-6;
   }else if(distance<=1+1e-6){
     const field=(x,y)=>terrain({...actor,column:x-(actor.width||1)/2,row:y-(actor.height||1)/2});
     lowFall=terrainContact(actor,ghost,field,standing,-1)!==null ||
       (down>=1.5-1e-6&&terrainContact(ghost,actor,field,standing)!==null);
   }
 }
 return {samples,placement:ghost,height,stairExit:firedThisLeg,landingStairId,...(lowFall?{lowFall}: {})};
}

/** First ledge within half a square, measured down to where the route ends.
 * Consume the same samples and carry the same placement between legs as the
 * ruler. Rechecking the landing on the starting floor invents a drop at the
 * top of a stair. A real ledge later in the route still needs a question. */
export function routeLedgeDrop(actor, points, traceLeg, noClimb, events=null, stairStep=null) {
  if (!actor || ['fly', 'hover'].includes(actor.movementMode)) return null;
  let ghost = actor, top = null, bottom, origin;
  const recent = [];
  for (let legIndex=1;legIndex<points.length;legIndex++) {
    const end=points[legIndex];
    if (end.column === ghost.column && end.row === ghost.row) continue;
    const leg = traceLeg(ghost, end);
    ghost = leg.placement;
    bottom = leg.height;
    if (top !== null) continue;
    // A tessellated bank can rise and return to the same height between
    // two neighboring tile centers. A grounded actor never stood on
    // that intermediate peak. Authored panels and actual gaps are
    // still sampled at every substep.
    const start=leg.samples[0];
    origin??=start.height;
    if(events&&leg.lowFall && (actor._supportSurfaceId ||
       !noClimb?.(Math.floor(start.placement.column+(actor.width||1)/2+1e-9),
                  Math.floor(start.placement.row+(actor.height||1)/2+1e-9),start.placement.levelId||'level-0'))){
      events.lowFall={top:start.height,bottom,squares:Math.round(start.height-bottom+1e-6)};
    }
    if(points.length===2 && start && Math.max(Math.abs(points[0].column-end.column),
       Math.abs(points[0].row-end.row))<=1+1e-6 && start.height-bottom<=MOVEMENT_RULES.stepUp+1e-6 &&
       leg.samples.every(s=>!s.placement?._supportSurfaceId&&!s.placement?._floorTraversal&&!s.missingExit))return null;
    // Adjacent legs share a sample at the waypoint.
    for (let i = recent.length ? 1 : 0; i < leg.samples.length; i++) {
      const actual = leg.samples[i];
      // Same rim rule as FloorSupport::walkContact. Do not alter the
      // support of the actor or charge for a different path.
      const sample=Number.isFinite(actual.rimBase)&&actor._supportSurfaceId&&
        actor._supportSurfaceId!==actual.placement._supportSurfaceId&&Math.abs(origin-actual.rimBase)<=.125
        ?{...actual,height:actual.rimBase}:actual;
      // Start a fresh height comparison on a stair or its exit. Keep tracing
      // the same samples so a real drop beyond the landing is still detected.
      const prior = recent.at(-1)?.placement;
      if (sample.placement?._floorTraversal ||
          (sample.placement?._trajectoryStairTransition && !prior?._trajectoryStairTransition)) {
        recent.length = 0;
      }
      if(sample.missingExit)recent.push(sample.missingExit);
      recent.push(sample);
      if (recent.length > 5) recent.shift();
      const highest = recent.reduce((a, b) => b.height > a.height ? b : a);
      const drop = highest.height - sample.height;
      if (drop <= MOVEMENT_RULES.stepUp + 1e-6) continue;
      const p = highest.placement;
      if(stairStep?.(p,sample.placement,drop))continue;
      if (!p._supportSurfaceId && drop < MOVEMENT_RULES.climbGrade - 1e-6 && noClimb?.(
        Math.floor(p.column + (p.width || 1) / 2 + 1e-9),
        Math.floor(p.row + (p.height || 1) / 2 + 1e-9), p.levelId || 'level-0'
      ) === true) continue;
      if(events){
        events.leftSupport=true;
        events.edge={column:p.column,row:p.row,height:highest.height};
        events.below={column:sample.column,row:sample.row,height:sample.height};
        // Preserve the first unsupported whole footprint, even when the
        // pointer ends over a second gap or back on the original height.
        const previous=recent.at(-2),source=previous?.placement;
        const leavesPlate=source?._supportSurfaceId && !source._floorTraversal &&
           source._supportSurfaceId!==sample.placement?._supportSurfaceId &&
           previous.height-sample.height>MOVEMENT_RULES.stepUp+1e-6;
        const groundFace=source&&!source._supportSurfaceId&&!source._floorTraversal&&
           !sample.placement?._supportSurfaceId&&!sample.placement?._floorTraversal&&!p._supportSurfaceId;
        if(leavesPlate||groundFace){
          const grid=q=>({column:q.column,row:q.row});
          const before=points[legIndex-1],dx=end.column-before.column,dy=end.row-before.row;
          const d=Math.max(Math.abs(dx),Math.abs(dy));
          const at=Math.min(d,Math.ceil(d*i/(leg.samples.length-1)-1e-6));
          const round=(x,v)=>Number.isInteger(x)?x+Math.sign(v)*Math.floor(Math.abs(v)*at/d+.5):x+v*at/d;
          const to={column:round(before.column,dx),row:round(before.row,dy)};
          const target=sample.placement;
          const squares=Math.round(previous.height-sample.height+1e-6);
          const prefix=[...points.slice(0,legIndex).map(grid),to];
          if(leavesPlate)events.first={points:prefix,from:source,landing:target,
            top:previous.height,bottom:sample.height,squares,point:grid(sample),legIndex};
          // Terrain cliffs use ordinary moves, never a plate-edge claim.
          // Keep the first whole square available to the drag preview.
          else events.groundImpact={points:prefix,legIndex,top:highest.height};
        }
      }
      // Ground faces use the departure cell's center on both sides of
      // the wire. A peak between two neighboring centers is not a new
      // starting height. For a plate use the physical point of loss.
      const directGround=points.length===2 && !p._supportSurfaceId &&
        Math.max(Math.abs(points[0].column-end.column),Math.abs(points[0].row-end.row))<=1+1e-6 &&
        leg.samples.every(s=>!s.placement?._supportSurfaceId&&!s.placement?._floorTraversal&&!s.missingExit);
      top = events?.first?.top??(directGround?start.height:highest.height);
      break;
    }
  }
  if (top === null || !(top - bottom > MOVEMENT_RULES.stepUp + 1e-6)) return null;
  return { top, bottom, squares: Math.round(top - bottom + 1e-6) };
}

/** The floors in the order the move falls through them: the ground, then each raised floor by zIndex (as
 * commandSurfaceEnding and FloorGeometry::orderedLevels). */
function orderedLevels(mapLevels){
 return [{id:'level-0',cutouts:[]},...(mapLevels?.levels||[]).filter(l=>l.id!=='level-0').map((l,i)=>({...l,_index:i})).sort((a,b)=>(a.zIndex??a._index)-(b.zIndex??b._index)||a._index-b._index)];
}
/**
 * Where a walker that has stepped off its footing comes down: the first raised floor below his own (in floor order)
 * whose plate holds his square, the same floor the move's endpoint fall picks (commandSurfaceEnding below,
 * FloorGeometry::fallingDestination). Null when he comes down on the ground (level-0), or the plate found is above
 * where he was (`altitude`) or under the ground there. Returns the plate ({id, levelId, height}).
 */
export function fallLanding(ghost,surfaces,mapLevels,terrain,altitude=Infinity){
 const levels=orderedLevels(mapLevels);
 let index=levels.findIndex(l=>l.id===(ghost.levelId||'level-0'));
 if(index<=0)return null;
 for(;index>0;index--){
  const level=levels[index];if(level.hidden)continue;
  const plates=surfaces.filter(s=>s.kind==='floor'&&!s.boxTop&&!s.templateCube&&(s.levelId||'level-0')===level.id&&intersectsFloor(ghost,s,level.cutouts||[]));
  if(!plates.length)continue;
  const plate=plates.sort((a,b)=>b.height-a.height)[0],ground=Number(terrain({...ghost,levelId:'level-0'}));
  if(plate.height>altitude+PLATE_REACH+1e-6||(Number.isFinite(ground)&&plate.height<ground-.1-1e-6))return null;
  return plate;
 }
 return null;
}

/**
 * Off the top of a thing he stood on (a labelled object's top, a deck) with no raised floor to catch him: he comes
 * down on the highest surface under him that is not above where he was, as the server lands him
 * (FallOutcome::surfaceBelow, FloorSupport::landing). Not the one he left, nothing under the ground there. Null when
 * the ground is what he lands on. Thornbriar, November 10, 2026: off the arch crown onto the great crossing below.
 */
export function surfaceBelow(ghost,surfaces,mapLevels,altitude,ground,left=null){
 const levels=new Map([['level-0',{cutouts:[]}],...(mapLevels?.levels||[]).map(l=>[l.id,l])]);
 let best=null;
 for(const s of surfaces){
  if(!s?.id||s.id===left||!(s.kind==='floor'||s.templateCube))continue;
  const level=levels.get(s.levelId||'level-0');
  if(!level||level.hidden||!(s.height<=altitude+1e-6)||(Number.isFinite(ground)&&s.height<ground-1e-6)||(best&&s.height<=best.height))continue;
  if(intersectsFloor({...ghost,levelId:s.levelId||'level-0'},s,level.cutouts||[]))best=s;
 }
 return best;
}

/** Read-only endpoint compatibility check for the imported-floor sandbox.
 * Mirrors FloorGeometry::move ordering: source-floor stairs over the WHOLE
 * command first, whole-path native contact second, endpoint falling last.
 * Unknown implicit legacy-floor support fails closed, never grants a move. */
export function commandSurfaceEnding({actor,points,surfaces=[],mapLevels,terrain,standing,kind}){
 const levels=[{id:'level-0',cutouts:[]},...(mapLevels?.levels||[]).filter(l=>l.id!=='level-0').map((l,i)=>({...l,_index:i})).sort((a,b)=>(a.zIndex??a._index)-(b.zIndex??b._index)||a._index-b._index)];
 const byId=new Map(levels.map(l=>[l.id,l])),heights=floorElevations(mapLevels),source=actor.levelId||'level-0',end=points.at(-1);
 const width=actor.width||1,height=actor.height||1,path=points.map(p=>({x:p.column+width/2,y:p.row+height/2}));
 let ghost={...actor,...end,levelId:source,_floorTraversal:null,_supportSurfaceId:null},changed=false,carried=false,fell=false,fired=null;
 const stairs=source==='level-0'?mapLevels?.baseStairs:byId.get(source)?.stairs;
 if(!byId.get(source)?.hidden)for(const stair of stairs||[]){
  if(!byId.has(stair.linkedLevelId)||stair.linkedLevelId===source||byId.get(stair.linkedLevelId)?.hidden)continue;
  const crossing=stairCrossing(stairLane(path,stair,width,height),stair,actor._floorTraversal?.stairId===stair.id?actor._floorTraversal.entry:null);
  if(crossing.fired){ghost.levelId=stair.linkedLevelId;changed=true;fired=stair;break;}
  if(crossing.endsInside){ghost._floorTraversal={stairId:stair.id,entry:crossing.entry};carried=crossing.entry===(stair.direction==='down'?'green':'red');break;}
 }
 // On a floor plate level with the ground at a ground stair's foot: that stair is taken in the same move (paired with
 // FloorGeometry::move).
 if(!changed&&!ghost._floorTraversal&&source!=='level-0'&&terrain&&['walk','shift',undefined].includes(kind)){
  const plate=actor._supportSurfaceId?surfaces.find(s=>s.id===actor._supportSurfaceId&&s.kind==='floor'&&intersectsFloor(actor,s,byId.get(s.levelId)?.cutouts||[])):null;
  if(plate)for(const stair of mapLevels?.baseStairs||[]){
   if(!byId.has(stair.linkedLevelId)||stair.linkedLevelId==='level-0'||byId.get(stair.linkedLevelId)?.hidden)continue;
   const foot=stairEndHeight(stair,stair.direction==='down'?'green':'red',terrain);
   if(foot===null||Math.abs(foot-plate.height)>.55)continue;
   const crossing=stairCrossing(stairLane(path,stair,width,height),stair,null);
   if(crossing.fired){ghost.levelId=stair.linkedLevelId;changed=true;fired=stair;break;}
   if(crossing.endsInside){ghost.levelId='level-0';ghost._floorTraversal={stairId:stair.id,entry:crossing.entry};carried=crossing.entry===(stair.direction==='down'?'green':'red');break;}
  }
 }
 const contactResult=surface=>({known:true,placement:{...ghost,levelId:surface.levelId,_supportSurfaceId:surface.id,_floorTraversal:null},height:surface.height});
 const returning=!ghost._floorTraversal&&actor._floorTraversal&&['walk','shift',undefined].includes(kind)
  &&(stairs||[]).some(s=>s.id===actor._floorTraversal.stairId&&actor._floorTraversal.entry===(s.direction==='down'?'green':'red'));
 if(changed||returning){
  const landing=surfaces.filter(s=>s.kind==='floor'&&s.levelId===ghost.levelId&&!byId.get(s.levelId)?.hidden&&Math.abs(s.height-(heights.get(s.levelId)||0))<=.125+1e-6&&intersectsFloor(ghost,s,byId.get(s.levelId)?.cutouts||[])).sort((a,b)=>b.height-a.height)[0];
  if(landing)return contactResult(landing);
  // Down a stair to the ground and on: a floor plate level with the stair's foot is stood on (FloorGeometry::move).
  if(ghost.levelId==='level-0'&&fired&&terrain){
   const exit=stairEndHeight(fired,fired.direction==='down'?'red':'green',terrain);
   const plate=exit===null?null:surfaces.filter(s=>s.kind==='floor'&&!s.boxTop&&!s.templateCube&&byId.has(s.levelId)&&!byId.get(s.levelId)?.hidden&&Math.abs(s.height-exit)<=.55&&intersectsFloor(ghost,s,byId.get(s.levelId)?.cutouts||[])).sort((a,b)=>Math.abs(a.height-exit)-Math.abs(b.height-exit))[0];
   if(plate)return contactResult(plate);
  }
 }
 if(!changed&&!carried&&!ghost._floorTraversal){
  const contact=walkFloorContact(actor,{...actor,...end},points.slice(1,-1),surfaces,mapLevels,terrain,true,kind==null||kind==='walk'||kind==='shift')||cubeStepDown(actor,{...actor,...end},surfaces,mapLevels);
  if(contact)return contactResult(contact);
 }
 if(!carried){
  let index=levels.findIndex(l=>l.id===ghost.levelId);
  if(index<0)return {known:false};
  const original=index;
  while(index>0){
   const level=levels[index],supported=floorSupported({...ghost,levelId:level.id},surfaces,level.cutouts||[]);
   if(supported===null)return {known:false};
   if(!level.hidden&&supported)break;
   index--;
  }
  if(index!==original){ghost.levelId=levels[index].id;ghost._floorTraversal=null;fell=true;}
 }
 if(ghost.levelId==='level-0'&&(!changed||fell)&&!carried&&!ghost._floorTraversal){
  const contact=terrainFloorContact({...actor,...end},surfaces,mapLevels,terrain({...actor,...end}));
  if(contact)return contactResult(contact);
  const was=!changed&&actor._supportSurfaceId?surfaces.find(s=>s.id===actor._supportSurfaceId):null;
  const caught=was&&terrain?surfaceBelow({...actor,...end,levelId:'level-0'},surfaces,mapLevels,was.height,terrain({...actor,...end,levelId:'level-0'}),was.id):null;
  if(caught)return contactResult(caught);
 }
 return {known:true,placement:ghost,height:standing(ghost)};
}
