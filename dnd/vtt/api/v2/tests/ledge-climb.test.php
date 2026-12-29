<?php
declare(strict_types=1);
require_once __DIR__.'/../../../lib/SyncV2Store.php';

function checkClimb(bool $ok,string $message):void {
    if (!$ok) throw new RuntimeException($message);
}
function refusedClimb(callable $fn,string $message):void {
    try { $fn(); } catch (InvalidArgumentException $e) { return; }
    throw new RuntimeException('Accepted '.$message);
}
$hero=['id'=>'pc','name'=>'Cal','characterProfileId'=>'cal','visionOwners'=>['cal'],'team'=>'ally',
    'width'=>1,'height'=>1,'column'=>3,'row'=>4,'levelId'=>'level-0'];
$goal=['column'=>3,'row'=>2];
$lip=['column'=>3,'row'=>3];
$plate=['id'=>'deck','kind'=>'floor','levelId'=>'balcony','height'=>3,
    'climbEdges'=>[['kind'=>'ladder','side'=>'south','column'=>3,'row'=>2,'base'=>0]],'points'=>[
    ['x'=>0,'y'=>0],['x'=>7,'y'=>0],['x'=>7,'y'=>3],['x'=>0,'y'=>3]]];
$rail=['id'=>'rail','a'=>'a','b'=>'b','baseMode'=>'fixed','base'=>3,'height'=>1,'movement'=>'block','interaction'=>'none'];
$model=['version'=>1,'nodes'=>[['id'=>'a','x'=>0,'y'=>3],['id'=>'b','x'=>7,'y'=>3]],'segments'=>[$rail],'roofs'=>[$plate]];
$config=['mapLevels'=>['levels'=>[['id'=>'balcony','zIndex'=>0,'elevationSquares'=>3]]],
    'environment'=>['walls'=>['value'=>$model]]];
$choice=['surfaceId'=>'deck','levelId'=>'balcony','height'=>3,'crest'=>4,'approach'=>$lip];
$move=[...$goal,'movementKind'=>'walk','path'=>[['column'=>3,'row'=>4],$lip,$goal],'ledgeClimb'=>$choice];
$resolve=static fn($c,$m,$p=null)=>LedgeClimb::resolve($p??$hero,[...($p??$hero),...$goal],$c,$m);
checkClimb($resolve($config,$move)['supportSurfaceId']==='deck','A ladder reaching the exposed plate should be climbable.');
checkClimb($resolve($config,[...$move,'movementKind'=>'shift'])['climb']['crest']==4,'Shift validates the same top.');
foreach (['forced','teleport'] as $kind) refusedClimb(fn()=>$resolve($config,[...$move,'movementKind'=>$kind]),$kind);
foreach (['moveAnyway','climbLow','climbDown','forcedDestination','teleportChoice','undoRevision'] as $key) {
    refusedClimb(fn()=>$resolve($config,[...$move,$key=>true]),$key);
}
foreach (['surfaceId'=>'missing','height'=>99,'levelId'=>'level-0','crest'=>3,'approach'=>['column'=>1,'row'=>2]] as $key=>$value) {
    refusedClimb(fn()=>$resolve($config,[...$move,'ledgeClimb'=>[...$choice,$key=>$value]]),'forged '.$key);
}
refusedClimb(fn()=>$resolve($config,[...$move,'path'=>[$lip,$goal]]),'mismatched path');
refusedClimb(fn()=>$resolve($config,$move,[...$hero,'movementMode'=>'fly']),'airborne climb');
foreach ([['base'=>0,'height'=>4],['interaction'=>'door'],['height'=>2],['base'=>3.5],['id'=>'template-cube:solid']] as $change) {
    $blocked=$config;
    $blocked['environment']['walls']['value']['segments']=[[...$rail,...$change]];
    refusedClimb(fn()=>$resolve($blocked,$move),'blocked edge');
}
$blocked=$config;
$blocked['environment']['walls']['value']['segments'][]=[...$rail,'id'=>'lintel','base'=>4.2];
refusedClimb(fn()=>$resolve($blocked,$move),'lintel above a low rail');
$blocked=$config;
$blocked['environment']['walls']['value']['roofs'][]=[...$plate,'id'=>'roof','kind'=>'roof','height'=>4.5];
refusedClimb(fn()=>$resolve($blocked,$move),'solid ceiling');
$blocked=$config;
$blocked['mapLevels']['levels'][0]['cutouts']=[[...$goal,'width'=>1,'height'=>1]];
refusedClimb(fn()=>$resolve($blocked,$move),'cutout');
$blocked=$config;
$blocked['mapLevels']['levels'][0]['hidden']=true;
refusedClimb(fn()=>$resolve($blocked,$move),'hidden landing');

$db=sys_get_temp_dir().'/vtt-ledge-'.bin2hex(random_bytes(8)).'.sqlite';
try {
    $store=new SyncV2Store($db);
    $board=['placements'=>['scene'=>[$hero]],'sceneState'=>['scene'=>$config]];
    $store->migrateLegacyPlacements($board);
    $store->migrateLegacyBoardDomains($board);
    $snap=$store->getSnapshot();
    $store->acceptBoardDomainCommand(['type'=>'environment.set','operationId'=>'ledge-env','sceneId'=>'scene',
        'baseRevision'=>$snap['revision'],'entityRevision'=>$snap['state']['sceneConfig']['scene']['_revision'],
        'payload'=>['field'=>'walls','expectedRevision'=>0,'value'=>$model]],'GM',true);
    $snap=$store->getSnapshot();
    $command=['type'=>'token.move','sceneId'=>'scene','entityId'=>'pc','baseRevision'=>$snap['revision'],
        'operationId'=>'ledge-walk','entityRevision'=>$snap['state']['placements']['scene']['pc']['_entityRevision']??0,'payload'=>$move];
    foreach ([true,false] as $gm) {
        $bad=[...$command,'payload'=>[...$goal,'movementKind'=>'walk','walkTarget'=>['height'=>3,'levelId'=>'balcony','surfaceId'=>'deck']]];
        refusedClimb(fn()=>$store->acceptTokenMove($bad,'cal',$gm),'stale target');
        checkClimb($store->getSnapshot()['revision']===$snap['revision'],'A rejected walk must roll back.');
    }
    $result=$store->acceptTokenMove($command,'cal',false);
    checkClimb($result['event']['payload']['movementKind']==='walk','Climbing must remain a walk.');
    checkClimb($result['event']['type']==='placement.batchApplied','Change floor and linked viewer atomically.');
    $receipt=$result['event']['payload']['mutations'][0]['placement']['_movementUndo'];
    checkClimb($receipt['history'][0]['ledgeClimb']['crest']==4,'Broadcast the validated top.');
    checkClimb($store->acceptTokenMove($command,'cal',false)['idempotent'],'No double move on replay.');
    unset($store);
    $store=new SyncV2Store($db);
    $snap=$store->getSnapshot();
    $after=$snap['state']['placements']['scene']['pc'];
    checkClimb($after['levelId']==='balcony' && $after['_supportSurfaceId']==='deck','Destination survives a reload.');
    checkClimb($after['_movementUndo']['history'][0]['ledgeClimb']['crest']==4,'Other viewers receive the vertical path.');
    $undo=[...$command,'baseRevision'=>$snap['revision'],'entityRevision'=>$after['_entityRevision'],'operationId'=>'ledge-undo',
        'payload'=>['column'=>3,'row'=>4,'undoRevision'=>$after['_movementUndo']['revision']]];
    $store->acceptTokenMove($undo,'cal',false);
    $back=$store->getSnapshot()['state']['placements']['scene']['pc'];
    checkClimb($back['row']==4 && $back['levelId']==='level-0' && empty($back['_supportSurfaceId']),'Undo restores the original floor.');
    $nextCommand=static function (string $id,array $payload) use ($store,$command) {
        $snap=$store->getSnapshot();
        $token=$snap['state']['placements']['scene']['pc'];
        return [...$command,'baseRevision'=>$snap['revision'],'entityRevision'=>$token['_entityRevision'],
            'operationId'=>$id,'payload'=>$payload];
    };
    $up=$nextCommand('ledge-return',$move);
    $store->acceptTokenMove($up,'cal',false);
    $down=['movementKind'=>'walk','column'=>3,'row'=>3,'climbDown'=>true,
        'path'=>[$goal,$lip],'ledgeDescent'=>['squares'=>1,'top'=>3,'bottom'=>0]];
    foreach ([['squares'=>0],['squares'=>4],['top'=>9],['bottom'=>2],['squares'=>1.5]] as $bad) {
        $invalid=$nextCommand('ledge-bad-down',[...$down,'ledgeDescent'=>[...$down['ledgeDescent'],...$bad]]);
        refusedClimb(fn()=>$store->acceptTokenMove($invalid,'cal',false),'stale or forged descent');
    }
    foreach (['climbDown'=>false,'movementKind'=>'teleport','ledgeClimb'=>$choice] as $key=>$bad) {
        $invalid=$nextCommand('ledge-bad-mode',[...$down,$key=>$bad]);
        refusedClimb(fn()=>$store->acceptTokenMove($invalid,'cal',false),'mixed descent mode');
    }
    $skip=$nextCommand('ledge-skip',[...$down,'row'=>4,'path'=>[$goal,['column'=>3,'row'=>4]]]);
    refusedClimb(fn()=>$store->acceptTokenMove($skip,'cal',false),'walking beyond the first landing');
    $part=$nextCommand('ledge-partial',$down);
    $event=$store->acceptTokenMove($part,'cal',false)['event'];
    checkClimb(!isset($event['payload']['fallDistance']),'A descent cannot create a fall.');
    checkClimb($store->acceptTokenMove($part,'cal',false)['idempotent'],'A descent cannot apply twice.');
    $onWall=$store->getSnapshot()['state']['placements']['scene']['pc'];
    checkClimb(($onWall['clinging']??false) && $onWall['movementMode']==='hover'
        && $onWall['levelId']==='level-0' && $onWall['flightHeight']==2,'Partial descent must be one square down.');
    $store->acceptTokenMove($nextCommand('ledge-back-up',[...$goal,'undoRevision'=>$onWall['_movementUndo']['revision']]),'cal',false);
    $upstairs=$store->getSnapshot()['state']['placements']['scene']['pc'];
    checkClimb(empty($upstairs['clinging']) && $upstairs['movementMode']==='ground' && $upstairs['levelId']==='balcony'
        && !isset($upstairs['flightHeight']) && $upstairs['_supportSurfaceId']==='deck','Undo must restore footing, not hover.');
    $down['ledgeDescent']['squares']=3;
    $store->acceptTokenMove($nextCommand('ledge-all',$down),'cal',false);
    $lower=$store->getSnapshot()['state']['placements']['scene']['pc'];
    checkClimb($lower['row']==3 && $lower['levelId']==='level-0' && empty($lower['clinging']),'Full descent should reach the ground.');
    $pdo=new PDO('sqlite:'.$db);
    checkClimb(!(new CollisionEffects($pdo,'default'))->list('GM',true),'Climbing and undo must not create falls.');
    echo "PASS ledge geometry, authority, stale walks, retry, receipt, reload, partial and full descent, undo\n";
} finally {
    unset($store,$pdo,$nextCommand);
    foreach (['','-wal','-shm'] as $suffix) if (is_file($db.$suffix)) unlink($db.$suffix);
}
