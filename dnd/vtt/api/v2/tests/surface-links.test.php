<?php
declare(strict_types=1);
require_once __DIR__.'/../../../lib/SyncV2Store.php';
require_once __DIR__.'/../../../lib/ScenePackage.php';
function need(bool $ok,string $s): void {if(!$ok)throw new RuntimeException($s);}
function reject(callable $call,string $s): void {
    try {$call();} catch(InvalidArgumentException $e){return;}
    throw new RuntimeException("Accepted $s");
}
function maker($single=false) {
 $levels=[];$roofs=[];
 foreach([['lower',4,2,4,10,6],['upper',8,4,2,6,9],['island',12,5,4,9,8]] as $i=>[$id,$z,$x,$y,$a,$b]){
  $level=$single?'level-0':$id;
  if(!$single)$levels[]=['id'=>$level,'elevationSquares'=>$z,'zIndex'=>$i+1,'cutouts'=>[],'stairs'=>[]];
  $roofs[]=['id'=>$id,'kind'=>'floor','levelId'=>$level,'height'=>$z,'points'=>[['x'=>$x,'y'=>$y],['x'=>$a,'y'=>$y],['x'=>$a,'y'=>$b],['x'=>$x,'y'=>$b]],'holes'=>[]];
 }
 return ['mapLevels'=>['levels'=>$levels],'environment'=>['walls'=>['value'=>['version'=>1,'nodes'=>[],'ramps'=>[],'segments'=>[],'roofs'=>$roofs]]]];
}



function walker($x,$y,$l='level-0',$id=null,$size=1) {
    return ['id'=>'pc','name'=>'Cal','characterProfileId'=>'cal','visionOwners'=>['cal'],'team'=>'ally',
        'column'=>$x,'row'=>$y,'width'=>$size,'height'=>$size,'movementMode'=>'ground','levelId'=>$l,'_supportSurfaceId'=>$id];
}
function review($from,$to,$c,$kind='walk',$path=[],$move=[]) {
    $m=$c['mapLevels']; $s=FloorSupport::surfaces($c['environment']['walls']['value']);
    $edge=in_array($kind,['walk','shift'],true)?[]:null;
    $g=static fn($p)=>0.;
    $f=FloorGeometry::move($from,$to,$m,$kind,$path,$s,$g,$edge);
    $move=['movementKind'=>$kind,...$move];
    if($edge||isset($move['walkTarget']['edge']))$f=LedgeClimb::walkLanding($from,$to,$c,$move,$edge,$f);
    $next=[...$to,'levelId'=>$f['levelId'],'_floorTraversal'=>$f['traversal'],'_supportSurfaceId'=>$f['supportSurfaceId']??null];
    $fall=FallOutcome::plan($from,$next,$c,$kind,$path,$f['cause'],!empty($move['climbDown']),$f['edgeTop']??null);
    return [$f,$fall];
}
foreach([false,true] as $one){
    $c=maker($one);
    $p=walker(5,5,$one?'level-0':'island','island');
    foreach(['walk','shift'] as $kind){
        $to=[...$p,'column'=>4];
        [$f,$fall]=review($p,$to,$c,$kind);
        need($fall['squares']===4 && $fall['landingHeight']==8 && $fall['landsOn']['id']==='upper','upper bridge');
        need($fall['edgeResolved']===true,'no retrospective climb when the choice was already made');
        reject(fn()=>review($p,[...$p,'column'=>2],$c,$kind),'walking beyond first bridge');
        reject(fn()=>review($p,[...$p,'column'=>5],$c,$kind,[$to]),'walk over a gap and back');
        reject(fn()=>review($p,$to,$c,$kind,[],['climbDown'=>true]),'descent through air');
        $b=$c; $b['environment']['walls']['value']['roofs'][1]['broken']=['4,5'];
        need(review($p,$to,$b,$kind)[1]['landingHeight']==4,'upper hole lands on lower');
        $b['environment']['walls']['value']['roofs'][0]['broken']=['4,5'];
        need(review($p,$to,$b,$kind)[1]['landingHeight']==0,'both holes reach ground');
        $large=[...$p,'width'=>2,'height'=>2];
        need(!review($large,[...$large,'column'=>4],$c,$kind)[1],'large partially supported');
        need(review($large,[...$large,'column'=>3],$c,$kind)[1]['landingHeight']==8,'large clear of edge');
        $b=$c; $b['environment']['walls']['value']['roofs'][1]['material']='wood';
        $fall=review($p,$to,$b,$kind)[1];
        need($fall['landingHeight']==4&&$fall['breaks'][0]['id']==='upper@4,5','impact through weak decking');
    }
    $f=review($p,[...$p,'column'=>2],$c,'forced')[1];
    need($f['landingHeight']==4,'a push keeps its momentum above the bridge');
    need(!review($p,[...$p,'column'=>2],$c,'teleport')[1],'teleport skips travel');
}
$rope=['side'=>'east','column'=>8,'row'=>7,'kind'=>'rope','base'=>0,'from'=>'@terrain'];
$c=maker();$w=$c['environment']['walls']['value'];$p=walker(9,7);
$at=['column'=>9,'row'=>7];$goal=['column'=>8,'row'=>7];
$choice=['movementKind'=>'walk','path'=>[$at,$goal],'ledgeClimb'=>['approach'=>$at,'height'=>12,'crest'=>12,'levelId'=>'island','surfaceId'=>'island']];
$up=static function($links,$change=[])use($c,$p,$goal,$choice){
    $c['environment']['walls']['value']['roofs'][2]['climbEdges']=$links;
    return LedgeClimb::resolve($p,[...$p,...$goal],$c,[...$choice,...$change]);
};
reject(fn()=>$up([]),'ladderless floating island');
foreach([['disabled'=>true],['base'=>4],['row'=>6],['side'=>'west'],['anchor'=>'cut'],['from'=>'upper']] as $r)
    reject(fn()=>$up([[...$rope,...$r]]),'a detached or unreachable rope');
need($up([$rope])['supportSurfaceId']==='island','rope reachable');
$w['roofs'][2]['climbEdges']=[$rope];$w['roofs'][2]['walkGroup']='top';
SceneEnvironment::validate('walls',$w);
foreach([['side'=>'sideways'],['kind'=>'magic'],['row'=>1.2],['base'=>12],['anchor'=>true],['draw'=>true],['x'=>2]] as $bad){
    $v=$w; $v['roofs'][2]['climbEdges']=[[...$rope,...$bad]];
    reject(fn()=>SceneEnvironment::validate('walls',$v),'bad link '.json_encode($bad));
}
$v=$w;$v['roofs'][2]['climbEdges'][]=$rope;
reject(fn()=>SceneEnvironment::validate('walls',$v),'two conflicting routes');
$c['environment']['walls']['value']=$w;
$p=walker(5,5,'island','island');$drop=['movementKind'=>'walk','column'=>4,'row'=>5,
    'walkTarget'=>['surfaceId'=>'upper','height'=>8,'levelId'=>'upper','edge'=>['source'=>'island','top'=>12]]];
// Exercise the command transaction through a disposable store for both roles.
foreach([true,false] as $gm){
    $store=new SyncV2Store(':memory:');
    $board=['placements'=>['scene'=>[$p]],'sceneState'=>['scene'=>$c]];
    $store->migrateLegacyPlacements($board);$store->migrateLegacyBoardDomains($board);
    $snap=$store->getSnapshot();
    $store->acceptBoardDomainCommand(['type'=>'environment.set','operationId'=>'edge-env','sceneId'=>'scene',
        'baseRevision'=>$snap['revision'],'entityRevision'=>$snap['state']['sceneConfig']['scene']['_revision'],
        'payload'=>['field'=>'walls','expectedRevision'=>0,'value'=>$w]],'GM',true);
    $snap=$store->getSnapshot();
    $pc=$snap['state']['placements']['scene']['pc'];
    need($pc['_supportSurfaceId']==='island','starting support preserved');
    $call=static function($payload) use ($store,$gm,$snap,$pc) {
        return $store->acceptTokenMove(['type'=>'token.move','sceneId'=>'scene','entityId'=>'pc','baseRevision'=>$snap['revision'],
            'operationId'=>'step-test','entityRevision'=>$pc['_entityRevision']??0,'payload'=>$payload],'cal',$gm);
    };
    reject(fn()=>$call([...$drop,'column'=>2]),'skip to lower bridge');
    reject(fn()=>$call([...$drop,'walkTarget'=>[...$drop['walkTarget'],'height'=>4]]),'stale height');
    reject(fn()=>$call([...$drop,'walkTarget'=>[...$drop['walkTarget'],'edge'=>['source'=>'island','top'=>11]]]),'forged lip');
    reject(fn()=>$call([...$drop,'climbDown'=>true,'ledgeDescent'=>['squares'=>4,'top'=>12,'bottom'=>8]]),'imaginary handholds');
    need($store->getSnapshot()['revision']===$snap['revision'],'rejection is atomic');
    $result=$call($drop);
    $saved=$store->getSnapshot()['state']['placements']['scene']['pc'];
    need($saved['column']==4 && $saved['levelId']==='upper' && $saved['_supportSurfaceId']==='upper','exact landing saved');
    need($call($drop)['idempotent'],'retry once');
    unset($store,$call);
}

/** Use the same stair and two overlapping panels in each export order. */
$e=maker(false);$e['environment']['walls']['value']['roofs'][1]['levelId']='lower';
foreach([true,false] as $reverse) {
    $panels=FloorSupport::surfaces($e['environment']['walls']['value']);
    if ($reverse) $panels=array_reverse($panels);
    $here=walker(4,4,'lower');
    $under=FloorSupport::walkContact($here,walker(5,4),[],$panels,$e['mapLevels'],fn($p)=>0.);
    need($under['id']==='lower','missing plate ID follows level height in either order');
}
$below=maker(false);
$half=$below['environment']['walls']['value']['roofs'][0];
$half['id']='tied';
$surfaces=FloorSupport::surfaces(['roofs'=>[$half,...$below['environment']['walls']['value']['roofs']]]);
$tied=FloorSupport::landing(walker(3,5),$surfaces,$below['mapLevels'],6,0.);
need($tied['id']==='tied','use first eligible support at an exact height tie');
$skip=maker();
$w=&$skip['environment']['walls']['value'];
$w['roofs'][0]['holes']=[[['x'=>6,'y'=>4],['x'=>7,'y'=>4],['x'=>7,'y'=>6],['x'=>6,'y'=>6]]];
$w['roofs'][1]['climbEdges']=[['column'=>5,'row'=>5,'side'=>'east','kind'=>'rope','base'=>4,'from'=>'lower']];
$from=walker(9,5,'lower','lower');$at=walker(6,5);$to=walker(5,5);
$go=['movementKind'=>'walk','path'=>[$from,$at,$to],'ledgeClimb'=>['surfaceId'=>'upper','levelId'=>'upper','height'=>8,'crest'=>8,'approach'=>$at]];
// The lower plate has a hole at the approach. Then move it one cell back so
// an apparently valid approach still requires crossing a missing square.
reject(fn()=>LedgeClimb::resolve($from,$to,$skip,$go),'empty lower end');
foreach($w['roofs'][0]['holes'][0] as &$v)$v['x']+=1;unset($v);
reject(fn()=>LedgeClimb::resolve($from,$to,$skip,$go),'walk through air to a legal rope');
$w['roofs'][0]['holes']=[];
need(LedgeClimb::resolve($from,$to,$skip,$go)['supportSurfaceId']==='upper','whole route to rope');
unset($w);
function flight693(): array {
    $c=maker(false);
    $c['mapLevels']['levels']=[$c['mapLevels']['levels'][0]];
    $w=&$c['environment']['walls']['value'];$w['labels']=1;
    $w['roofs']=[$w['roofs'][0]];
    $w['ramps']=[['id'=>'rise','left'=>2,'right'=>5,'top'=>6,'bottom'=>9,
        'direction'=>'north','base'=>0,'height'=>4,'fromLevel'=>'level-0','toLevel'=>'lower']];
    return MapLabels::apply($c);
}
$stairs=flight693();
$bottom=walker(3,9);$head=walker(3,5,'lower','lower');
[$f,$fall]=review($bottom,$head,$stairs);
need(!$fall&&$f['cause']==='stairs'&&$f['supportSurfaceId']==='lower','treads arrive flush');
[$f,$fall]=review($head,$bottom,$stairs);
need(!$fall&&$f['cause']==='stairs','treads go down without any fall');
[$f,$fall]=review($bottom,walker(3,3),$stairs,'walk',[],['walkTarget'=>[
 'surfaceId'=>null,'height'=>0,'levelId'=>'level-0','edge'=>['top'=>4,'source'=>'lower']]]);
need($f['levelId']==='level-0'&&$fall['squares']===4&&$fall['edgeResolved'],'past intact landing the real drop begins at the deck');
reject(fn()=>review($bottom,walker(3,2),$stairs),'skip the first square beyond the landing');
$hole=$stairs;
$hole['environment']['walls']['value']['roofs'][0]['material']='stone';
$hole['environment']['walls']['value']['roofs'][0]['broken']=['3,5'];
reject(fn()=>review(walker(3,4,'lower','lower'),$bottom,$hole),'walk over broken square into stair');
reject(fn()=>review($bottom,walker(3,4,'lower','lower'),$hole),'walk over broken stair exit to intact floor');
[$f,$fall]=review($bottom,walker(3,5),$hole,'walk',[],['walkTarget'=>[
 'surfaceId'=>null,'height'=>0,'levelId'=>'level-0','edge'=>['top'=>4,'source'=>'@stair:rise']]]);
need($f['levelId']==='level-0'&&$fall['squares']===4,'fall from final tread at a broken stair head');

// A real tile can be offset from its display level. Dropping one normal
// step diagonally must never start a fall measured from the level plane.
$roofConfig=maker(true);
$roofConfig['mapLevels']['levels']=[['id'=>'roofs','elevationSquares'=>15,'zIndex'=>1,'cutouts'=>[],'stairs'=>[]]];
$tile=static function($id,$x,$z){
 return ['id'=>$id,'kind'=>'floor','levelId'=>'roofs','height'=>$z,'holes'=>[],'points'=>[
    ['x'=>$x,'y'=>$x],['x'=>$x+1,'y'=>$x],['x'=>$x+1,'y'=>$x+1],['x'=>$x,'y'=>$x+1]]];
};
$roofConfig['environment']['walls']['value']['roofs']=[$tile('a',1,16.56),$tile('b',2,15.52)];
foreach(['walk','shift'] as $kind){
 [$f,$fall]=review(walker(1,1,'roofs','a'),walker(2,2,'roofs'),$roofConfig,$kind);
 need($f['supportSurfaceId']==='b'&&!$fall,'short diagonal descent kept physical support');
 [$back]=review(walker(2,2,'roofs','b'),walker(1,1,'roofs'),$roofConfig,$kind);
 need(($back['supportSurfaceId']??null)!=='a','reverse step did not manufacture a climb');
}
// A diagonal between grid-aligned tiles of one incline is a real walk
// if at least one intermediate tile still supplies both shared edges.
$slab=static fn($id,$x,$y,$z)=>['id'=>$id,'kind'=>'floor','levelId'=>'roofs','height'=>$z,'walkGroup'=>'incline',
 'holes'=>[],'points'=>[['x'=>$x,'y'=>$y],['x'=>$x+1,'y'=>$y],['x'=>$x+1,'y'=>$y+1],['x'=>$x,'y'=>$y+1]]];
foreach ([-1,1] as $dx) foreach ([-1,1] as $dy) {
 $cfg=$roofConfig;
 $aa=$slab('aa',3,3,9); $bb=$slab('bb',3+$dx,3+$dy,10);
 $left=$slab('west',3,3+$dy,10);$right=$slab('east',3+$dx,3,9);
 $cut=static fn($s)=>[...$s,'broken'=>[$s['points'][0]['x'].','.$s['points'][0]['y']]];
 $a=walker(3,3,'roofs','aa');$b=walker(3+$dx,3+$dy,'roofs','bb');
 foreach ([[$left,$right],[$cut($left),$right],[$left,$cut($right)]] as $via) {
  $cfg['environment']['walls']['value']['roofs']=[$aa,...$via,$bb];
  foreach (['walk','shift'] as $kind) {
   [$f,$fall]=review($a,$b,$cfg,$kind);
   need(($f['supportSurfaceId']??'')==='bb'&&!$fall,'up the connected diagonal');
   [$f,$fall]=review($b,$a,$cfg,$kind);
   need(($f['supportSurfaceId']??'')==='aa'&&!$fall,'back down the connected diagonal');
  }
 }
 foreach ([[],[$cut($left),$cut($right)],[[...$left,'height'=>12]],[[...$right,'walkGroup'=>'other']]] as $via) {
  $roofs=FloorSupport::surfaces(['roofs'=>[$aa,...$via,$bb]]);
  $s=FloorSupport::walkContact($a,$b,[],$roofs,$cfg['mapLevels'],static fn($p)=>0.);
  need(($s['id']??'')!=='bb','no join through a corner, broken panel, wrong group or steep gap');
 }
}
// A high standable sculpture is a real ledge, even if its top was derived at runtime.
$perchConfig=maker(true);
$perchConfig['environment']['walls']['value']['roofs']=[[...$tile('box-top:obj:guardian',1,4),'levelId'=>'level-0','boxTop'=>true,'base'=>0.]];
[$landing,$fall]=review(walker(1,1,'level-0','box-top:obj:guardian'),walker(2,1),$perchConfig,'walk',[],[
 'walkTarget'=>['surfaceId'=>null,'height'=>0,'levelId'=>'level-0','edge'=>['source'=>'box-top:obj:guardian','top'=>4]]]);
need((float)($landing['edgeTop']??0)===4.0&&$fall['squares']===4,'tall perch can descend to terrain');

// Walking off a free edge and losing flight both retain full drop rules.
$perchConfig['environment']['walls']['value']['roofs'][0]['height']=1.5;
$who=walker(1,1,'level-0','box-top:obj:guardian');
[$landing,$fall]=review($who,walker(2,1),$perchConfig);
need(($fall['squares']??0)===2,'a 1.5-square object above bare ground still has a free edge');
$flight=FallOutcome::plan([...$who,'movementMode'=>'hover','flightHeight'=>1.5],walker(2,1),$perchConfig,'forced');
need($flight['squares']===2,'ending flight still falls');
$marked=['level-0|1,1'=>true,'level-0|1,2'=>true];
$stairs=['environment'=>['zones'=>['value'=>['zones'=>[['kind'=>'no-climb','tag'=>'stair','squares'=>[[1,1],[1,2]]]]]]]];
$height=fn($p)=>$p['row']===1?5.:3.;
need(MapLabels::walkedBump(walker(1,1),walker(1,2),$height,$marked,$stairs),'connected legacy terrain treads');
need(!MapLabels::walkedBump(walker(1,1),walker(1,2),$height,$marked),'unmarked cliff');
need(!MapLabels::walkedBump(walker(1,1),walker(2,2),$height,$marked,$stairs),'no diagonal shortcut');
need(!MapLabels::walkedBump(walker(1,1,'level-0','upper'),walker(1,2),$height,$marked,$stairs),'no stair through a plate');
need(!MapLabels::walkedBump(walker(1,1),walker(1,2),fn($p)=>$p['row']===1?6.:3.,$marked,$stairs),'too tall to be a tread');
echo "PASS stacked first landings, clearance, broken supports, forced momentum, access, GM and player commands\n";

// A landing partway along a flight retains its progress in both directions.
$stairs=maker();
$ramp=['id'=>'steps','base'=>0,'height'=>4,'direction'=>'east','fromLevel'=>'level-0','toLevel'=>'lower',
       'left'=>2,'right'=>6,'top'=>4,'bottom'=>6];
$stairs['environment']['walls']['value']['ramps']=[$ramp];
$stairs['mapLevels']=MapLabels::stairs([$ramp],$stairs['mapLevels']);
foreach($stairs['environment']['walls']['value']['roofs'][0]['points'] as &$point)if($point['x']===2)$point['x']=6;
unset($point);
$above=walker(4,5,'upper','upper'); $into=[...$above,'column'=>3];
$choose=['walkTarget'=>['levelId'=>'level-0','rampId'=>'steps','surfaceId'=>null,'height'=>1.5,'edge'=>['top'=>8,'source'=>'upper']]];
[$f,$impact]=review($above,$into,$stairs,'walk',[],$choose);
need($f['traversal']['stairId']==='steps'&&$f['supportSurfaceId']===null&&$impact['landingHeight']==1.5&&$impact['squares']===7,'walk off a deck and catch the tread');
$at=[...walker(3,5),'_floorTraversal'=>$f['traversal']];
need(WallMovement::height($at,$stairs)==1.5,'foot height on the tread');
foreach([[1,0,'level-0'],[6,4,'lower']] as [$x,$z,$level]){
 [$m,$fall]=review($at,[...$at,'column'=>$x],$stairs);
 need($m['levelId']===$level&&!$m['traversal']&&!$fall,'walk from the tread to either end');
}
$stale=$choose;$stale['walkTarget']['rampId']=null;
reject(fn()=>review($above,$into,$stairs,'walk',[],$stale),'stale stair target');
$below=walker(3,5);
need(FallOutcome::surfaceBelow($below,1,$stairs)===null,'nothing pulls a token up from beneath the flight');
$hit=FallOutcome::surfaceBelow($below,8,$stairs);
need($hit['height']===1.5&&$hit['id']==='@stair:steps','an upper floor break catches the real stair');
$other=$stairs;
$other['mapLevels']['levels'][0]['hidden']=true;
need(!FloorSupport::rampCatch($below,$other,8,0),'inactive flight');
$other=$stairs;
$other['environment']['walls']['value']['ramps'][0]['height']=6.;
need(!FloorSupport::rampCatch($below,$other,8,0),'a ladder is not a tread');
need(!FloorSupport::rampCatch($below,$stairs,8,2),'a higher plate is hit first');
$other=$stairs;
$other['environment']['walls']['value']['roofs'][]=['id'=>'glass','kind'=>'floor','levelId'=>'lower','height'=>4,
 'points'=>[['x'=>3,'y'=>5],['x'=>4,'y'=>5],['x'=>4,'y'=>6],['x'=>3,'y'=>6]],'material'=>'glass','holes'=>[]];
$impact=FallOutcome::plan($above,$below,$other,'walk',[],'fall',false,8.);
need($impact['breakThrough'][0]['id']==='glass'&&$impact['landsOn']['traversal']['stairId']==='steps'&&
     $impact['landsOn']['id']===null&&$impact['landingHeight']===1.5,'a broken pane lands on a stair, not inside the floor beneath');
echo "PASS mid-flight catches support another step, an impact and both exits\n";
