<?php
declare(strict_types=1);
require_once __DIR__ . '/../../../lib/SyncV2Store.php';

function expectEffect(bool $condition, string $what): void {
    if (!$condition) throw new RuntimeException($what);
}

$db = sys_get_temp_dir() . '/vtt-effect-review-' . bin2hex(random_bytes(8)) . '.sqlite';
try {
    $store = new SyncV2Store($db);
    $store->migrateLegacyPlacements(['placements' => [
        'here' => [['id'=>'hero','team'=>'ally','column'=>1,'row'=>2]],
        'other' => [['id'=>'another','team'=>'ally','column'=>9,'row'=>9]],
    ]]);
    $pdo = new PDO('sqlite:' . $db);
    $zones = new ZoneEntryClaims($pdo, 'default');
    $impacts = new CollisionEffects($pdo, 'default');
    $record = static function ($id, $where) use ($zones, $impacts) {
        $receipt = ['sceneId'=>$where, 'placementId'=>'gone-token', 'boundary'=>'round-1'];
        $zones->reserve($receipt, ['id'=>'area-'.$id], $id, 'cal');
        $impacts->record($id, $where, 'cal', 'gone-token', ['damage'=>4,'collidedIds'=>[]]);
    };
    $pdo->beginTransaction();
    for ($i=0; $i<210; $i++) $record("a-$i", 'deleted-in-older-release');
    $pdo->commit();
    usleep(3000);
    $record('b-live', 'here');
    $record('c-away', 'other');
    $store->collisionEffects(['action'=>'start','operationId'=>'b-live','targetId'=>'gone-token'], 'cal', false, true);
    $impacts->recordFall('b-drop', 'here', 'cal', 'gone-token', ['squares'=>3]);
    $claims = $store->unresolvedZoneEntries('GM', true);
    expectEffect(count($claims) === 2 && $claims[0]['sceneId'] === 'here', '210 orphans must not hide current or away scenes.');
    $store->finishZoneEntry(['claimId'=>$claims[0]['claimId'],'status'=>'needs_review'], 'cal', false);
    expectEffect(count($store->collisionEffects([], 'cal', false)) === 3, 'Pending falls and executing collisions are both reviewable.');
    expectEffect($store->collisionEffects([], 'other', false) === [], 'Review still belongs to its actor.');
    expectEffect(count($impacts->list('GM', true)) === 200, 'A read must not dispose of historical evidence.');
    $store->deleteScene('here', 'GM');
    $store = new SyncV2Store($db);
    expectEffect(array_column($store->unresolvedZoneEntries('GM', true), 'sceneId') === ['other'], 'Other scene claims survive.');
    expectEffect(array_column($store->collisionEffects([], 'cal', false), 'sceneId') === ['other'], 'Other scene collisions survive.');
    expectEffect(count($impacts->list('GM', true, 'b-live')) === 1 && $impacts->list('GM', true, 'b-live')[0]['status'] === 'dismissed', 'Collision receipt is final.');
    expectEffect($impacts->list('GM', true, 'b-drop')[0]['status'] === 'dismissed', 'Fall receipt is final.');
    expectEffect($pdo->query("SELECT status FROM vtt_zone_entry_claims WHERE scene_id='here'")->fetchColumn() === 'dismissed', 'Area receipt is final.');
    echo "Scene reviews survive 210 earlier orphans per queue. Deletion retires just the deleted scene.\n";
} finally {
    unset($record, $zones, $impacts, $pdo, $store);
    foreach (['', '-wal', '-shm'] as $suffix) if (is_file($db.$suffix)) unlink($db.$suffix);
}
