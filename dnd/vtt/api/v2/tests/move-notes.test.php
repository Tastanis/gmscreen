<?php
declare(strict_types=1);
// How a move was made is noted on the token's own receipt of it, so every page can show the token going there
// (board3d/token-motion.mjs). Brandon, December 3, 2026: a walk follows "whatever the movement path is"; "if something
// is force moved, pushed, or pulled" it is flung, and "if it hits a wall, it should hit the wall, shake the token";
// a teleport makes the token "disappear and reappear".
require_once __DIR__ . '/../../../lib/SyncV2Store.php';
function checkNote(bool $ok, string $message): void { if (!$ok) throw new RuntimeException($message); }

$database = sys_get_temp_dir() . '/vtt-move-notes-' . bin2hex(random_bytes(6)) . '.sqlite';
$store = new SyncV2Store($database);
try {
    $store->migrateLegacyPlacements(['placements' => ['scene' => [
        ['id' => 'cal', 'name' => 'Cal', 'profileId' => 'cal', 'team' => 'ally', 'column' => 0, 'row' => 0, 'width' => 1, 'height' => 1, 'levelId' => 'level-0'],
        ['id' => 'gob', 'name' => 'Goblin', 'team' => 'enemy', 'column' => 10, 'row' => 0, 'width' => 1, 'height' => 1, 'levelId' => 'level-0'],
        ['id' => 'orc', 'name' => 'Orc', 'team' => 'enemy', 'column' => 14, 'row' => 0, 'width' => 1, 'height' => 1, 'levelId' => 'level-0'],
    ]]]);
    $n = 0;
    $token = static fn (string $id) => $store->getSnapshot()['state']['placements']['scene'][$id];
    $last = static function (string $id) use ($token) { $history = $token($id)['_movementUndo']['history']; return $history[array_key_last($history)]; };
    $move = static function (string $id, array $payload) use ($store, $token, &$n) {
        $s = $store->getSnapshot();
        return $store->acceptTokenMove(['type' => 'token.move', 'operationId' => 'note-move-' . (++$n), 'sceneId' => 'scene', 'entityId' => $id,
            'baseRevision' => $s['revision'], 'entityRevision' => $token($id)['_entityRevision'] ?? 0, 'payload' => $payload], 'GM', true);
    };
    $patch = static function (string $id, array $action) use ($store, $token, &$n) {
        $s = $store->getSnapshot();
        return $store->acceptPlacementBatch(['type' => 'placement.batch', 'operationId' => 'note-patch-' . (++$n), 'baseRevision' => $s['revision'],
            'payload' => ['actions' => [['kind' => 'patch', 'sceneId' => 'scene', 'placementId' => $id, 'entityRevision' => $token($id)['_entityRevision'] ?? 0, ...$action]]]], 'GM', true);
    };

    // A walk: its kind and the corners it went round.
    $move('cal', ['column' => 3, 'row' => 2, 'movementKind' => 'walk', 'path' => [['column' => 0, 'row' => 0], ['column' => 3, 'row' => 0], ['column' => 3, 'row' => 2]]]);
    $walk = $last('cal');
    checkNote(($walk['kind'] ?? null) === 'walk' && count($walk['path'] ?? []) === 3 && $walk['path'][1] == ['column' => 3.0, 'row' => 0.0] && empty($walk['hit']), 'A walk is noted with its corners: ' . json_encode($walk));
    // The next move: only the newest entry keeps corners.
    $move('cal', ['column' => 4, 'row' => 2, 'movementKind' => 'shift', 'path' => []]);
    $history = $token('cal')['_movementUndo']['history'];
    checkNote(($last('cal')['kind'] ?? null) === 'shift' && !isset($history[0]['path']) && !isset($history[0]['kind']), 'Only the newest move keeps its kind and corners, so an undone move is not shown again: ' . json_encode($history));

    // An ability's push (the verb is in the record it writes with the move) that runs into a creature.
    $patch('gob', ['movementKind' => 'forced', 'forcedDestination' => ['column' => 16, 'row' => 0], 'patch' => ['column' => 16, 'row' => 0, 'lastForcedMove' => ['verb' => 'push']]]);
    $push = $last('gob');
    checkNote(($push['kind'] ?? null) === 'push' && ($push['hit'] ?? false) === true && (float) $token('gob')['column'] < 14, 'A push stopped by a creature is a push that hit: ' . json_encode([$push['kind'] ?? null, $push['hit'] ?? null, $token('gob')['column']]));
    // A pull with nothing in the way; a forced move with no verb is a slide.
    $patch('gob', ['movementKind' => 'forced', 'forcedDestination' => ['column' => 8, 'row' => 0], 'patch' => ['column' => 8, 'row' => 0, 'lastForcedMove' => ['verb' => 'pull']]]);
    checkNote(($last('gob')['kind'] ?? null) === 'pull' && empty($last('gob')['hit']), 'A pull with nothing in the way: ' . json_encode($last('gob')['kind'] ?? null));
    $patch('gob', ['movementKind' => 'forced', 'forcedDestination' => ['column' => 8, 'row' => 3], 'patch' => ['column' => 8, 'row' => 3]]);
    checkNote(($last('gob')['kind'] ?? null) === 'slide', 'A forced move that is neither is a slide: ' . json_encode($last('gob')['kind'] ?? null));
    // A teleport.
    $move('orc', ['column' => 14, 'row' => 6, 'movementKind' => 'teleport', 'path' => []]);
    checkNote(($last('orc')['kind'] ?? null) === 'teleport', 'A teleport: ' . json_encode($last('orc')['kind'] ?? null));
    // A token set down by a plain change of its square (no kind said) is shown sliding there.
    $patch('orc', ['patch' => ['column' => 15, 'row' => 6]]);
    checkNote(($last('orc')['kind'] ?? null) === 'walk', 'A plain change of square: ' . json_encode($last('orc')['kind'] ?? null));

    // The words themselves.
    checkNote(MovementUndo::kindOf('forced', ['by' => ['id' => 'x', 'verb' => 'pull']]) === 'pull' && MovementUndo::kindOf('forced', null, false, ['verb' => 'verticalPush']) === 'push'
        && MovementUndo::kindOf('walk', null, true) === 'teleport' && MovementUndo::kindOf('shift', null) === 'shift', 'kindOf');
    $many = MovementUndo::note(['history' => [['from' => [], 'to' => []]]], 'nonsense', array_map(fn($i)=>['column'=>$i,'row'=>$i%2], range(0,299)), false);
    checkNote($many['history'][0]['kind'] === 'walk' && count($many['history'][0]['path']) === 256
        && $many['history'][0]['path'][255] === ['column'=>255.0,'row'=>1.0],
        'An unknown kind is a walk and the complete path up to the command limit is retained');

    echo "Move notes: a walk with its corners, a push that hit, a pull, a slide and a teleport are each noted on the token's receipt.\n";
} finally {
    unset($store);
    gc_collect_cycles();
    foreach ([$database, $database . '-wal', $database . '-shm'] as $file) if (is_file($file)) @unlink($file);
}
