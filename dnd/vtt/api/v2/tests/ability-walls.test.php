<?php
declare(strict_types=1);
require_once __DIR__ . '/../../../lib/SyncV2Store.php';

function wallRuleTest(bool $ok, string $message): void {
    if (!$ok) throw new RuntimeException($message);
}
$rule = ['casterId'=>'caster', 'team'=>'ally', 'abilityName'=>'Test wall', 'passAllies'=>true,
    'untilDying'=>true, 'untilEncounterEnd'=>true,
    'onAdjacent'=>['attribute'=>'Might', 'level'=>'average', 'condition'=>'slowed', 'duration'=>'saveEnds']];
$wall = ['id'=>'gate', 'type'=>'wall', 'persistent'=>true, 'wallColor'=>'ice', 'wallType'=>'stone', 'levelId'=>'level-0',
    'wallRule'=>$rule, 'squares'=>[['column'=>3,'row'=>2],['column'=>3,'row'=>2,'elevation'=>1]]];
$base = ['column'=>1,'row'=>2,'width'=>1,'height'=>1,'levelId'=>'level-0','team'=>'ally','hp'=>['current'=>'20','max'=>'20']];
$actor = [...$base, 'id'=>'caster','profileId'=>'cal','row'=>8];
$friend = [...$base, 'id'=>'friend','profileId'=>'ann'];
$foe = [...$base, 'id'=>'foe','team'=>'enemy'];
WallCubes::validate($wall);
wallRuleTest(WallCubes::stamina($wall)===6 && WallCubes::rubble($wall)==='stone','Ice appearance with stone damage.');
$player = WallCubes::forPlayer($wall);
wallRuleTest($player['wallRule']===$rule && !isset($player['wallType']),'Passage and effects visible, wall hardness hidden.');
foreach ([$actor,$friend,$foe,[...$friend,'combatTeam'=>'enemy']] as $body) {
    $shouldBlock = WallCubes::team($body)==='enemy';
    $config = WallCubes::withTemplates([],[$wall],$body);
    $start = [...$body,'row'=>2];
    $stops = ForcedMovement::resolve($start,[...$start,'column'=>5],[],$config);
    wallRuleTest($stops['wall']===$shouldBlock, 'Wrong forced collision for '.$body['id']);
    wallRuleTest(count($config['environment']['walls']['value']['roofs'])===($shouldBlock?2:0),'Walls underneath the wrong mover.');
}
wallRuleTest(count(WallCubes::withTemplates([],[$wall])['environment']['walls']['value']['segments'])===8,'Sight still has all edges.');
try {
    WallCubes::validate([...$wall, 'wallRule'=>[...$rule,'onAdjacent'=>['kind'=>'damage','amount'=>30]]]);
    throw new RuntimeException('Unexpected effect accepted.');
} catch (InvalidArgumentException $expected) {}
foreach (['dying','encounter'] as $end) {
    $store = new SyncV2Store(':memory:');
    $store->migrateLegacyPlacements(['placements'=>['scene'=>[$actor,$friend]]]);
    $send = static fn(string $type, array $payload) => $store->acceptCombatCommand(['operationId'=>'test-'.$type, 'type'=>$type,
        'baseRevision'=>$store->getSnapshot()['revision'],'sceneId'=>'scene','payload'=>$payload], 'gm', true);
    $send('combat.start',['startingTeam'=>'ally','encounterId'=>'enc-wall','combat'=>['active'=>true,'malice'=>0,'groups'=>[],'lastEffects'=>[]]]);
    $plain = $wall;
    unset($plain['wallRule']);
    $plain['squares'] = [['column'=>9,'row'=>1]];
    foreach (['gate'=>$wall, 'keep'=>$plain] as $id => $template) {
        $store->acceptBoardDomainCommand(['type'=>'template.upsert','operationId'=>'make-'.$id,
            'sceneId'=>'scene','entityId'=>$id,'baseRevision'=>$store->getSnapshot()['revision'],'entityRevision'=>0,
            'payload'=>['template'=>[...$template,'id'=>$id]]],'cal',false);
    }
    $before = $store->getSnapshot();
    $store->acceptTokenMove(['type'=>'token.move','operationId'=>'through-the-wall','sceneId'=>'scene','entityId'=>'friend',
        'baseRevision'=>$before['revision'],'entityRevision'=>$before['state']['placements']['scene']['friend']['_entityRevision']??0,
        'payload'=>['column'=>5,'row'=>2,'movementKind'=>'walk']],'ann',false);
    $snap = $store->getSnapshot();
    wallRuleTest($snap['state']['placements']['scene']['friend']['column']==5,'Passage on a player move.');
    $batch = static fn(string $id, array $patch) => $store->acceptPlacementBatch(['type'=>'placement.batch','operationId'=>'patch-'.$id,
        'baseRevision'=>$store->getSnapshot()['revision'],'payload'=>['actions'=>[['kind'=>'patch','sceneId'=>'scene','placementId'=>$id,
        'entityRevision'=>$store->getSnapshot()['state']['placements']['scene'][$id]['_entityRevision']??0,'movementKind'=>'shift','patch'=>$patch]]]],
        'ann',false);
    $batch('friend',['column'=>1,'row'=>2]);
    $snap = $store->getSnapshot();
    wallRuleTest($snap['state']['placements']['scene']['friend']['column']==1,'Passage on a batch move.');
    wallRuleTest(isset($snap['state']['templates']['scene']['gate']),'The wall disappeared early.');
    if ($end==='dying') $batch('caster',['hp'=>['current'=>'0','max'=>'20']]);
    else $send('combat.end',['encounterId'=>'enc-wall']);
    $now=$store->getSnapshot();
    wallRuleTest(!isset($now['state']['templates']['scene']['gate']) && isset($now['state']['templates']['scene']['keep']),'Cleanup at '.$end.' must leave permanent walls.');
    $replay=$store->replayAfter($snap['revision']);
    $events=$replay['events']??$replay;
    wallRuleTest(($events[0]['type']??'')==='template.removed' && $events[0]['entityId']==='gate'
      && $events[1]['revision']===$now['revision'],'Other clients get the same removal before the triggering event.');
}
echo "Ability walls passed.\n";
