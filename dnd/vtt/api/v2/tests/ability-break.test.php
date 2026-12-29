<?php
declare(strict_types=1);
// An ability breaks pieces of the map picked on the board (November 26, 2026: Return to Formlessness, the opening
// Motivate Earth makes, Instantaneous Excavation). It breaks what a push through a wall or a fall already breaks:
// standing breakable walls, squares of breakable floor plates, cubes of summoned walls. A player may, as with any
// ability; whatever is named that is not standing and breakable is left alone.
require_once __DIR__ . '/../../../lib/SyncV2Store.php';
function abilityBreakCheck(bool $ok, string $message): void { if (!$ok) throw new RuntimeException($message); }

$map = ['version'=>1,
    'nodes'=>[['id'=>'n0','x'=>3,'y'=>0],['id'=>'n1','x'=>3,'y'=>1],['id'=>'n2','x'=>3,'y'=>2]],
    'segments'=>[
        ['id'=>'stone-wall','a'=>'n0','b'=>'n1','baseMode'=>'fixed','base'=>0,'height'=>2,'material'=>'stone'],
        ['id'=>'plain-wall','a'=>'n1','b'=>'n2','baseMode'=>'fixed','base'=>0,'height'=>2],
    ],
    'roofs'=>[['id'=>'deck','kind'=>'floor','levelId'=>'level-0','height'=>4.0,'material'=>'wood','points'=>[['x'=>5,'y'=>1],['x'=>9,'y'=>1],['x'=>9,'y'=>2],['x'=>5,'y'=>2]]]],
];
$database = sys_get_temp_dir() . '/vtt-ability-break-' . bin2hex(random_bytes(8)) . '.sqlite';
try {
    $store = new SyncV2Store($database);
    $board = ['placements'=>['scene'=>[['id'=>'zepha','name'=>'Zepha','profileId'=>'zepha','team'=>'ally','column'=>1,'row'=>1,'width'=>1,'height'=>1,'levelId'=>'level-0']]],'sceneState'=>['scene'=>['mapLevels'=>['levels'=>[]]]]];
    $falling = ['id'=>'over-hole', 'column'=>6,'row'=>1,'width'=>1,'height'=>1,'levelId'=>'level-0','_supportSurfaceId'=>'deck'];
    $board['placements']['scene'][] = $falling;
    $store->migrateLegacyPlacements($board); $store->migrateLegacyBoardDomains($board);
    $s = $store->getSnapshot();
    $store->acceptBoardDomainCommand(['type'=>'environment.set','sceneId'=>'scene','operationId'=>'ability-break-env','baseRevision'=>$s['revision'],'entityRevision'=>$s['state']['sceneConfig']['scene']['_revision'],'payload'=>['field'=>'walls','expectedRevision'=>0,'value'=>$map]],'GM',true);
    $s = $store->getSnapshot();
    $wall = ['id'=>'summoned','type'=>'wall','levelId'=>'level-0','wallType'=>'stone','wallColor'=>'stone','authorId'=>'zepha','squares'=>[['column'=>10,'row'=>5],['column'=>10,'row'=>6]]];
    abilityBreakCheck($store->acceptBoardDomainCommand(['type'=>'template.upsert','operationId'=>'ability-break-summon','sceneId'=>'scene','entityId'=>'summoned','baseRevision'=>$s['revision'],'entityRevision'=>0,'payload'=>['template'=>$wall]],'zepha',false)['status'] === 'accepted', 'The wall is made');

    $walls = fn () => $store->getSnapshot()['state']['sceneConfig']['scene']['environment']['walls']['value'];
    $segment = fn (string $id) => array_values(array_filter($walls()['segments'], fn ($e) => $e['id'] === $id))[0];
    $cubes = fn () => $store->getSnapshot()['state']['templates']['scene']['summoned']['squares'];

    // What the picker is shown near Zepha (1,1): outlines, never what a piece is made of.
    $offer = fn (int $within, string $what = 'any', bool $gm = false, array $at = ['column'=>1,'row'=>1,'width'=>1,'height'=>1]) => $store->abilityBreakOffer('scene', $at, $within, $what, $gm)['things'];
    $keys = fn (array $things) => array_column($things, 'key');
    abilityBreakCheck($keys($offer(2)) === ['wall:stone-wall'], 'Within 2: the stone wall, and not the wall with no material: ' . json_encode($keys($offer(2))));
    abilityBreakCheck($keys($offer(3)) === ['wall:stone-wall','square:deck@5,1'], 'Within 3: the nearest square of the deck too (squares between, not centres): ' . json_encode($keys($offer(3))));
    $all = $offer(20);
    abilityBreakCheck(count($all) === 7, 'Within 20: the wall, the four deck squares, both cubes: ' . json_encode($keys($all)));
    abilityBreakCheck(!array_filter($all, fn ($t) => isset($t['material']) || isset($t['stamina'])), 'What a piece is made of is not told');
    $cube = array_values(array_filter($all, fn ($t) => $t['kind'] === 'cube'))[0];
    abilityBreakCheck(count($cube['ids']) === 4 && count($cube['lines']) === 4 && $cube['box'] == [10, 5, 11, 6] && $cube['baseMode'] === 'fixed' && $cube['height'] == 1, 'A cube is one thing of four sides: ' . json_encode($cube));
    $deckSquare = array_values(array_filter($all, fn ($t) => $t['key'] === 'square:deck@6,1'))[0];
    abilityBreakCheck($deckSquare['ids'] === ['deck@6,1'] && $deckSquare['base'] == 4 && $deckSquare['kind'] === 'floor', 'A floor square at the height of its plate: ' . json_encode($deckSquare));
    abilityBreakCheck(count($offer(20, 'floor')) === 4 && count($offer(20, 'wall')) === 3, 'Floors only; walls only');
    echo "PASS the picker is offered the standing breakable pieces in reach, as outlines\n";

    // A player's ability: one wall of the map, two squares of the deck, one cube of the summoned wall, and three
    // things that are not there or cannot break.
    $before = $store->getSnapshot()['revision'];
    $result = $store->abilityBreak('scene', ['stone-wall','plain-wall','deck@6,1','deck@7,1','deck@40,40','template-cube:summoned:10,5,0:edge:0','no-such-wall'], 'zepha', 'excavate-0001', ['over-hole','zepha','missing']);
    $config = $store->getSnapshot()['state']['sceneConfig']['scene'];
    abilityBreakCheck(($config['environment']['walls']['unreducedFalls'] ?? []) === [['id'=>'over-hole','square'=>'deck@6,1']], 'Only a creature still over a newly opened hole drops the full height');
    $landed = array_diff_key($falling, ['_supportSurfaceId'=>1]);
    $from = $landed + ['movementMode'=>'hover','flightHeight'=>4];
    $full = FallOutcome::plan($from+['fullHeightDrop'=>true], $landed, $config, 'forced');
    $next = FallOutcome::plan($from, $landed, $config, 'forced');
    abilityBreakCheck(!empty($full['unreduced']) && $full['squares']===4 && empty($next['unreduced']), 'The tier restriction lasts one fall');
    abilityBreakCheck($result === ['broke'=>true], 'It broke something: ' . json_encode($result));
    abilityBreakCheck(($segment('stone-wall')['broken'] ?? false) === true, 'The stone wall is broken');
    abilityBreakCheck(!isset($segment('plain-wall')['broken']), 'A wall with no material is not breakable: left standing');
    abilityBreakCheck(($walls()['roofs'][0]['broken'] ?? []) === ['6,1','7,1'], 'Two squares of the deck, and not the one that is not the deck\'s: ' . json_encode($walls()['roofs'][0]['broken'] ?? null));
    abilityBreakCheck(($cubes()[0]['broken'] ?? false) === true && ($cubes()[0]['rubble'] ?? null) === 'stone' && !isset($cubes()[1]['broken']), 'One cube of the summoned wall, with its rubble; the other stands');
    $events = $store->replayAfter($before)['events'] ?? [];
    abilityBreakCheck(count(array_filter($events, fn ($e) => $e['type'] === 'environment.changed' && ($e['payload']['cause'] ?? '') === 'ability' && $e['actorId'] === 'zepha')) === 1, 'Every browser is told the walls changed, by whom and why');
    abilityBreakCheck(count(array_filter($events, fn ($e) => $e['type'] === 'template.updated' && ($e['payload']['cause'] ?? '') === 'ability')) === 1, 'and the summoned wall');

    // The same operation again (a retry): nothing more.
    $revision = $store->getSnapshot()['revision'];
    abilityBreakCheck($store->abilityBreak('scene', ['deck@8,1'], 'zepha', 'excavate-0001') === ['broke'=>false] && $store->getSnapshot()['revision'] === $revision, 'An operation is applied once');
    // Nothing standing among what is named: no event.
    abilityBreakCheck($store->abilityBreak('scene', ['stone-wall','deck@6,1','plain-wall'], 'zepha', 'excavate-0002') === ['broke'=>false] && $store->getSnapshot()['revision'] === $revision, 'What is already broken or cannot break changes nothing');
    echo "PASS an ability breaks standing breakable walls, floor squares and cubes, once, and nothing else\n";
    abilityBreakCheck($keys($offer(20, 'floor')) === ['square:deck@5,1','square:deck@8,1'] && count($offer(20, 'wall')) === 1, 'What is broken is no longer offered: ' . json_encode($keys($offer(20))));

    foreach ([['', ['deck@8,1'], 'bad-request-1'], ['scene', [], 'bad-request-2'], ['scene', 'deck@8,1', 'bad-request-3'], ['scene', [5], 'bad-request-4'], ['scene', ['deck@8,1'], 'short'], ['scene', ['deck@8,1'], 'bad request 5'], ['nowhere', ['deck@8,1'], 'bad-request-6'], ['scene', array_fill(0, 257, 'a'), 'bad-request-7'], ['scene', ['a'=>'deck@8,1'], 'bad-request-8']] as [$scene, $ids, $operation]) {
        try { $store->abilityBreak($scene, $ids, 'zepha', $operation); }
        catch (InvalidArgumentException) { continue; }
        throw new RuntimeException('A bad request was accepted: ' . json_encode([$scene, $ids, $operation]));
    }
    abilityBreakCheck(($walls()['roofs'][0]['broken'] ?? []) === ['6,1','7,1'], 'A refused request breaks nothing');
    echo "PASS a request that names nothing, too much or no scene is refused\n";
} finally {
    unset($store);
    foreach ([$database, $database . '-wal', $database . '-shm'] as $file) if (is_file($file)) @unlink($file);
}
