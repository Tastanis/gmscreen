<?php
declare(strict_types=1);
require_once __DIR__.'/../../../tools/map-movement-check.php';

set_error_handler(static function(int $code,string $message): never { throw new RuntimeException($message); });
$root=__DIR__.'/../../../tools/fixtures/stacked-crossing';
$fixture=json_decode(file_get_contents($root.'.vttmap'),true,512,JSON_THROW_ON_ERROR);
$expected=json_decode(file_get_contents($root.'.counts.json'),true,32,JSON_THROW_ON_ERROR);
$source=$fixture['package'];
$report=checkMovementCounts(reportMovement($source),$expected);
if (!$report['ok']) throw new RuntimeException(json_encode($report));
if ($source!==$fixture['package']) throw new RuntimeException('The audit mutated the package.');
if (checkMovementCounts($report,['up'=>30])['ok']) throw new RuntimeException('Missing climb count.');
if (checkMovementCounts($report,['climbs'=>0])['ok']) throw new RuntimeException('Misspelled count accepted.');

// A second scene can reuse the exact same plates with different connections.
$authored=$source['domains']['sceneConfig']['environment']['walls']['value']['roofs'];
$plain=$authored;
foreach ($plain as &$plate) unset($plate['climbEdges'],$plate['walkGroup']);
unset($plate);
foreach ([$authored,$plain,$authored] as $input) {
    if (FloorSupport::surfaces(['roofs'=>$input])!==$input) {
        throw new RuntimeException('Server inferred movement links outside the scene.');
    }
}

// Four individual squares of an incline. Each diagonal has two ways
// around its corner, but is one undirected join in the builder report.
$squares=$source;
$tiles=$squares['domains']['sceneConfig']['environment']['walls']['value']['roofs'];
foreach ([3,4] as $i) {
    $south=$tiles[$i];
    $south['id'].='-south';
    unset($south['climbEdges']);
    foreach ([0,1] as $point)$south['points'][$point]['y']=7;
    foreach ([2,3] as $point)$tiles[$i]['points'][$point]['y']=7;
    $tiles[]=$south;
}
$squares['domains']['sceneConfig']['environment']['walls']['value']['roofs']=$tiles;
$four=reportMovement($squares);
if (!$four['ok']||$four['checks']['diagonalJoins']!==2) throw new RuntimeException('Diagonal checker '.json_encode($four));
if (checkMovementCounts($report,['diagonalJoins'=>2])['ok']) throw new RuntimeException('Missing diagonals should fail.');
$old=$source;
unset($old['domains']['sceneConfig']['mapLevels']['baseName'],$old['domains']['sceneConfig']['mapLevels']['levels'][0]['captionPrefixes']);
if (!checkMovementCounts(reportMovement($old),$expected)['ok']) throw new RuntimeException('Unnamed maps must remain supported.');
$cases=[
 'blank base name'=>static function (&$m,&$c) { $c['mapLevels']['baseName']='  '; },
 'blank view name'=>static function (&$m,&$c) { $c['mapLevels']['levels'][0]['name']=''; },
 'overlong name'=>static function (&$m,&$c) { $c['mapLevels']['baseName']=str_repeat("\u{1F309}",41); },
 'control in title'=>static function (&$m,&$c) { $c['mapLevels']['levels'][0]['name']="Ridge\nName"; },
 'caption with naming disabled'=>static function (&$m,&$c) { unset($c['mapLevels']['baseName']); },
 'malformed caption prefix'=>static function (&$m,&$c) { $c['mapLevels']['levels'][0]['captionPrefixes']=['']; },
 'too many prefixes'=>static function (&$m,&$c) { $c['mapLevels']['levels'][0]['captionPrefixes']=array_fill(0,25,'ridge-'); },
 'unknown plate prefix'=>static function (&$m,&$c) { $c['mapLevels']['levels'][1]['captionPrefixes']=['does-not-exist-']; },
 'competing captions'=>static function (&$m,&$c) { $c['mapLevels']['levels'][1]['captionPrefixes']=['ridge-step']; },
 'discarded sixth stored level'=>static function (&$m,&$c) {
    foreach ([4,5,6] as $n) $c['mapLevels']['levels'][]=['id'=>"extra-$n",'name'=>"Spire $n",'zIndex'=>$n,'elevationSquares'=>4*$n];
 },
 'ambiguous origin'=>static function (&$m) {
    $m['roofs'][0]['climbEdges'][]=[...$m['roofs'][0]['climbEdges'][0],'base'=>.2];
 },
 'wrong approach'=>static function (&$m) { $m['roofs'][0]['climbEdges'][0]['side']='west'; },
 'misplaced handhold'=>static function (&$m) { $m['roofs'][0]['climbEdges'][0]['row']=14; },
 'missing origin'=>static function (&$m) { $m['roofs'][1]['climbEdges'][0]['from']='bad-id'; },
 'wrong origin height'=>static function (&$m) { $m['roofs'][1]['climbEdges'][0]['base']=2; },
 'edge off board'=>static function (&$m) { $m['roofs'][0]['climbEdges'][0]['column']=20; },
 'broken anchor'=>static function (&$m) { $m['segments'][0]['broken']=true; },
 'missing anchor'=>static function (&$m) { $m['segments']=[]; },
 'missing climb metadata'=>static function (&$m) { unset($m['roofs'][0]['climbEdges']); },
 'invisible role'=>static function (&$m,&$c) { $c['mapLevels']['levels'][0]['hidden']=true; },
 'bad wall side'=>static function (&$m) { $m['segments'][0]['climbSide']='right'; },
 'blocked shaft'=>static function (&$m) {
    $m['roofs'][]=['id'=>'lid','kind'=>'floor','levelId'=>'bridge-low','height'=>2,
       'points'=>[['x'=>9,'y'=>7],['x'=>10,'y'=>7],['x'=>10,'y'=>8],['x'=>9,'y'=>8]]];
 },
 'floating neighbor'=>static function (&$m) { foreach ($m['roofs'][5]['points'] as &$p)$p['x']+=.01; },
 'disconnected panels'=>static function (&$m) { unset($m['roofs'][4]['walkGroup']); },
 'wrong kind'=>static function (&$m) { $m['roofs'][5]['kind']='roof'; },
 'dangling stair'=>static function (&$m) { $m['ramps'][0]['toLevel']='missing'; },
 'missing stair side'=>static function (&$m) { unset($m['ramps'][0]['direction']); },
 'flipped stair'=>static function (&$m) { $m['ramps'][0]['direction']='west'; },
 'fractional tread bounds'=>static function (&$m) { $m['ramps'][0]['right']=4.9; },
 'strip across a landing'=>static function (&$m) { foreach([0,3] as $i)$m['roofs'][0]['points'][$i]['x']+=.02; },
 'landing cut out'=>static function (&$m,&$c) { $c['mapLevels']['levels'][0]['cutouts'][]=['column'=>5,'row'=>9,'width'=>1,'height'=>1]; },
 'repeated ramp'=>static function (&$m) { $m['ramps'][]=$m['ramps'][0]; },
 'stairs at wrong height'=>static function (&$m) { $m['ramps'][0]['height']=8; },
 'broken at start'=>static function (&$m) { $m['roofs'][1]['broken']=['6,6']; },
 'door initially open'=>static function (&$m) { $m['segments'][0]['interaction']='door';$m['segments'][0]['open']=true; },
 'missing level heights'=>static function (&$m,&$c) { unset($c['mapLevels']['levels'][2]['elevationSquares']); },
 'ambiguous display order'=>static function (&$m,&$c) { $c['mapLevels']['levels'][2]['zIndex']=2; },
];
foreach ($cases as $name=>$damage) {
    $copy=$source;
    $cfg=$copy['domains']['sceneConfig'];
    $damage($cfg['environment']['walls']['value'],$cfg);
    $copy['domains']['sceneConfig']=$cfg;
    try { $result=checkMovementCounts(reportMovement($copy),$expected); }
    catch (InvalidArgumentException $expectedFailure) { continue; }
    if ($result['ok']||!$result['issues']) throw new RuntimeException("Accepted $name");
}
echo 'PASS valid reference package, expected counts and '.count($cases)." damaged variants\n";
