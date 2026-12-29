<?php
declare(strict_types=1);
require_once __DIR__.'/../../../lib/SyncV2Store.php';
function ok32(bool $b,string $why):void{if(!$b)throw new RuntimeException($why);}
function scene32(int $space,bool $door=false,bool $narrows=false):SyncV2Store{
 $store=new SyncV2Store(':memory:');
 $p=['id'=>'giant','name'=>'Giant','width'=>3,'height'=>3,'column'=>0,'row'=>2,'team'=>'ally','levelId'=>'level-0'];
 $board=['placements'=>['scene'=>[$p]],'sceneState'=>['scene'=>['mapLevels'=>['levels'=>[]]]]];
 $store->migrateLegacyPlacements($board);$store->migrateLegacyBoardDomains($board);
 $s=$store->getSnapshot();$m=['version'=>1,'segments'=>[],'nodes'=>[],'roofs'=>[]];
 $segments=$narrows
  ? [[4,3,15,3],[4,5,9,5],[9,4,15,4],[9,4,9,5]]
  : [[4,3,12,3],[4,3+$space,12,3+$space]];
 if($door)$segments[]=[5,3,5,3+$space];
 foreach($segments as $i=>[$x,$y,$X,$Y]){
  $m['nodes'][]=['id'=>'a'.$i,'x'=>$x,'y'=>$y];$m['nodes'][]=['id'=>'b'.$i,'x'=>$X,'y'=>$Y];
  $m['segments'][]=['id'=>'s'.$i,'a'=>'a'.$i,'b'=>'b'.$i,'baseMode'=>'fixed','base'=>0,'height'=>3,'movement'=>'block','interaction'=>($door&&$i===2)?'door':'none'];
 }
 $store->acceptBoardDomainCommand(['type'=>'environment.set','operationId'=>'squeeze-env','sceneId'=>'scene','baseRevision'=>$s['revision'],'entityRevision'=>$s['state']['sceneConfig']['scene']['_revision']??0,'payload'=>['field'=>'walls','expectedRevision'=>0,'value'=>$m]],'GM',true);
 return $store;
}
function token32($store){return $store->getSnapshot()['state']['placements']['scene']['giant'];}
function move32($store,int $x,int $y,?int $size=null,bool $undo=false,int $dy=1,int $rate=1){
 $s=$store->getSnapshot();$p=token32($store);
 $dx=$size===1?1:0;
 $body=['column'=>$x,'row'=>$y,'movementKind'=>'walk'];
 if($undo)$body['undoRevision']=$p['_movementUndo']['revision'];
 else{
  $body['walkTarget']=['levelId'=>'level-0','height'=>0];
  if($size!==null)$body['walkTarget']['squeeze']=['size'=>$size,'dx'=>$dx,'dy'=>$dy,'costMultiplier'=>$rate];
  $body['path']=[['column'=>$p['column']+$dx,'row'=>$p['row']+($size===null?0:$dy)],['column'=>$x,'row'=>$y]];
 }
 return $store->acceptTokenMove(['type'=>'token.move','operationId'=>'motion-fixture-'.bin2hex(random_bytes(8)),'sceneId'=>'scene','entityId'=>'giant','entityRevision'=>$p['_entityRevision'],'baseRevision'=>$s['revision'],'payload'=>$body],'GM',true);
}
foreach([1,2] as $width){
 $s=scene32($width);
 $res=move32($s,7,3,$width);$p=token32($s);
 ok32($p['width']==$width&&$p['height']==$width&&$p['row']==3&&$p['_squeeze']['width']==3,'tight shape held');
 ok32($res['event']['type']==='placement.batchApplied','shape and position must arrive together');
 move32($s,9,3);ok32(token32($s)['width']==$width,'continue squeezed');
 move32($s,15,3);$p=token32($s);ok32($p['width']==3&&empty($p['_squeeze']),'reopen in large room');
 move32($s,9,3,null,true);$p=token32($s);ok32($p['width']==$width&&$p['column']==9&&$p['_squeeze']['width']==3,'undo exit');
 move32($s,7,3,null,true);move32($s,0,2,null,true);
 $p=token32($s);ok32($p['width']==3&&empty($p['_squeeze'])&&$p['column']==0&&$p['row']==2,'undo squeeze');
}
// The same passage narrows twice. Preserve the first price and the original
// three-square footprint even after the two-square body has to shrink again.
foreach ([1,2] as $rate) {
 $s=scene32(2,false,true);
 move32($s,6,3,2,false,1,$rate);$a=token32($s);
 ok32($a['width']==2&&$a['height']==2&&$a['_squeeze']['costMultiplier']==$rate,'entry');
 try{move32($s,12,3,1,false,0,3-$rate);throw new RuntimeException('changed the rate halfway');}
 catch(InvalidArgumentException $e){}
 ok32($a===token32($s),'a rejected second price should not mutate the token');
 move32($s,12,3,1,false,0,$rate);$b=token32($s);
 ok32($b['width']==1&&$b['height']==1&&$b['_squeeze']['width']==3&&$b['_squeeze']['costMultiplier']==$rate,'second pinch');
 move32($s,18,3);$c=token32($s);
 ok32($c['width']==3&&$c['height']==3&&$c['column']==17&&$c['row']==2&&empty($c['_squeeze']),'exit');
 foreach([$b,$a] as $old){
   move32($s,$old['column'],$old['row'],null,true);$after=token32($s);
   ok32(Squeeze::shape($old)===Squeeze::shape($after)&&$after['column']==$old['column']&&$after['row']==$old['row'],'undo in lane');
 }
 move32($s,0,2,null,true);
 $done=token32($s);
 ok32($done['column']==0&&$done['row']==2&&$done['width']==3&&empty($done['_squeeze']),'exit undo');
}
foreach([0,3,-1,99] as $rate){
 $s=scene32(1);$start=token32($s);
 try{move32($s,7,3,1,false,1,$rate);throw new RuntimeException('invalid squeeze price accepted');}
 catch(InvalidArgumentException $e){}
 ok32(token32($s)===$start,'invalid rate changed token');
}
$s=scene32(2);
move32($s,7,3,2,false,1,2);
ok32(token32($s)['_squeeze']['costMultiplier']===2,'double cost chosen');
move32($s,9,3);ok32(token32($s)['_squeeze']['costMultiplier']===2,'double cost retained');
move32($s,15,3);ok32(empty(token32($s)['_squeeze']),'no squeeze cost in open space');
move32($s,9,3,null,true);ok32(token32($s)['_squeeze']['costMultiplier']===2,'undo restored price');
foreach([[true,1,1],[false,3,1],[false,1,2],[false,2,1]] as [$door,$size,$dy]){
 $s=scene32(1,$door);$before=$s->getSnapshot()['revision'];
 try{move32($s,7,3,$size,false,$dy);throw new RuntimeException('Accepted a blocked, displaced or malformed squeeze');}catch(InvalidArgumentException $e){}
 ok32($s->getSnapshot()['revision']===$before&&token32($s)['width']==3,'invalid change must be atomic');
}
// The shape used for distance and trigger hooks must survive the server
// acknowledgement. A one-step exit has no ruler from which to infer it.
$s=scene32(2);move32($s,7,3,2);$p=token32($s);
$first=end($p['_movementUndo']['history']);
ok32($first['travelBody']['width']===2&&$first['travelBody']['row']==3,'receipt measures the occupied lane');
$out=move32($s,15,3);$p=token32($s);
ok32($p['row']==2&&$p['column']==15,'return to the original centred anchor when both are open');
ok32(!isset($p['_movementUndo']['history'][0]['travelBody']),'older receipts do not retain lane data');
$s=scene32(1);
$before=$s->getSnapshot();$walker=token32($s);
foreach([['height'=>9],['levelId'=>'gone'],['rampId'=>'other-flight'],['surfaceId'=>'broken']] as $changed){
 $target=[...['height'=>0,'levelId'=>'level-0'],...$changed];
 $body=['column'=>1,'row'=>2,'movementKind'=>'walk','walkTarget'=>$target];
 try{
  $s->acceptTokenMove(['type'=>'token.move','operationId'=>'stale-'.bin2hex(random_bytes(6)),'sceneId'=>'scene','entityId'=>'giant',
    'entityRevision'=>$walker['_entityRevision'],'baseRevision'=>$before['revision'],'payload'=>$body],'GM',true);
  throw new RuntimeException('A stale surface was accepted');
 }catch(InvalidArgumentException $e){}
 ok32($before['revision']===$s->getSnapshot()['revision']&&$walker===token32($s),'stale landing rejected without mutation');
}
$after=[...$walker,'width'=>1,'height'=>1,'column'=>5,'row'=>5,'_squeeze'=>['width'=>3,'height'=>3,'dx'=>1,'dy'=>1]];
$other=['id'=>'friend','column'=>4,'row'=>5,'levelId'=>'level-0','width'=>1,'height'=>1];
ok32(Squeeze::relax($after,[],[$other])['width']===1,'wait for another token to clear');
ok32(Squeeze::relax($after,[],[])['width']===3,'open footprint restored');
ok32(Squeeze::relax([...$after,'_floorTraversal'=>['stairId'=>'first']],[],[])['width']===1,'stay narrow on a flight');
$step=['id'=>'real-flight'];$base=['baseStairs'=>[$step]];
$sign=static fn(int $w)=>hash('sha256',json_encode(['level-0',$w,$w,$step]));
$old=[...$walker,'_floorTraversal'=>['entry'=>'red','stairId'=>'real-flight','signature'=>$sign(3)]];
$updated=FloorGeometry::resizedStair($old,$after,$base);
ok32($updated['entry']==='red'&&$updated['signature']===$sign(1),'retain verified history when narrowing midflight');
try{FloorGeometry::resizedStair($old,$after,['baseStairs'=>[[...$step,'direction'=>'down']]]);throw new RuntimeException('stale stair signature retained');}
catch(InvalidArgumentException $e){}
// Combat Undo reads the turn journal. It must restore the footprint and
// rate even when the previous/next anchors have different parity.
foreach ([1,2] as $price) {
 $s=scene32(2);
 $combat=static function(string $kind,array $payload)use($s) {
    $s->acceptCombatCommand(['type'=>$kind,'sceneId'=>'scene','operationId'=>'combat-squeeze-'.$kind,
      'baseRevision'=>$s->getSnapshot()['revision'],'payload'=>$payload],'GM',true);
 };
 $combat('combat.start',['startingTeam'=>'ally','combat'=>['active'=>true,'malice'=>0,'groups'=>[]]]);
 $combat('turn.start',['combatantId'=>'giant','holderName'=>'GM']);
 move32($s,7,3,2,false,1,$price);
 $narrow=token32($s);
 move32($s,15,3);
 ok32(token32($s)['width']===3,'turn squeeze released');
 $s->undoTurnSteps(['sceneId'=>'scene','operationId'=>'turn-reverse-exit'],'GM',false);
 $back=token32($s);
 ok32($back['column']==7&&$back['row']==3&&Squeeze::shape($back)===Squeeze::shape($narrow),'combat undo must restore both size and rate');
 $s->undoTurnSteps(['sceneId'=>'scene','operationId'=>'turn-reverse-entry'],'GM',false);
 ok32(token32($s)['column']==0&&token32($s)['width']===3&&empty(token32($s)['_squeeze']),'undo compact entry');
 move32($s,7,3,2,false,1,$price);move32($s,9,3);move32($s,15,3);
 $s->undoTurnSteps(['sceneId'=>'scene','operationId'=>'turn-reverse-all'],'GM',true);
 ok32(token32($s)['column']==0&&token32($s)['width']===3&&empty(token32($s)['_squeeze']),'whole turn expands at the original location');
}
echo "Squeeze geometry, door, sync, undo, stale landing, stair resize and occupancy passed.\n";
