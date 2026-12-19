<?php
declare(strict_types=1);
// V2 rejects an invalid move or a stale batch without resetting the scene.
require_once __DIR__ . '/../vtt/lib/SyncV2Store.php';

function checkRecovery(bool $ok, string $message): void
{
    if (!$ok) throw new RuntimeException($message);
}

$path = sys_get_temp_dir() . '/vtt-recovery-' . bin2hex(random_bytes(8)) . '.sqlite';
try {
    $store = new SyncV2Store($path);
    $token = ['id' => 'one', 'name' => 'Test ☃', 'column' => 0, 'row' => 0, 'width' => 1, 'height' => 1];
    $store->migrateLegacyPlacements(['placements' => ['scene' => [$token, ['id' => 'two', 'column' => 3] + $token]]]);
    $before = $store->getSnapshot();
    foreach ([[NAN, 1], [0, INF]] as [$column, $row]) {
        try {
            $store->acceptTokenMove([
                'type' => 'token.move', 'operationId' => 'invalid-coordinate',
                'baseRevision' => $before['revision'], 'entityRevision' => 0,
                'sceneId' => 'scene', 'entityId' => 'one', 'payload' => compact('column', 'row'),
            ], 'GM', true);
            throw new RuntimeException('A nonfinite coordinate was accepted.');
        } catch (InvalidArgumentException $e) {
            checkRecovery(str_contains($e->getMessage(), 'coordinates'), 'Rejected for the coordinate.');
        }
    }
    $patch = ['kind' => 'patch', 'sceneId' => 'scene', 'entityRevision' => 0, 'patch' => ['name' => 'Moved']];
    $command = [
        'type' => 'placement.batch', 'operationId' => 'save-pair', 'baseRevision' => $before['revision'],
        'payload' => ['actions' => [
            ['placementId' => 'one'] + $patch,
            ['placementId' => 'two', 'entityRevision' => 99] + $patch,
        ]],
    ];
    $failed = $store->acceptPlacementBatch($command, 'GM', true);
    checkRecovery($failed['status'] === 'conflict' && $failed['error'] === 'entity_revision_mismatch', 'One stale member refuses the batch.');
    unset($store);
    $store = new SyncV2Store($path);
    checkRecovery($store->getSnapshot() === $before, 'No partial edit or deletion survives a rejected batch.');
    $command['payload']['actions'][1]['entityRevision'] = 0;
    $accepted = $store->acceptPlacementBatch($command, 'GM', true);
    $retry = $store->acceptPlacementBatch($command, 'GM', true);
    $after = $store->getSnapshot();
    checkRecovery($accepted['status'] === 'accepted' && $retry['idempotent'], 'A fresh batch succeeds and duplicate delivery is safe.');
    checkRecovery($after['revision'] === $before['revision'] + 1 && array_column($after['state']['placements']['scene'], 'name') === ['Moved', 'Moved'], 'Exactly one complete update.');
    echo "Placement validation, rollback, reload and retry passed.\n";
} finally {
    unset($store);
    foreach (['', '-wal', '-shm'] as $suffix) if (is_file($path . $suffix)) unlink($path . $suffix);
}
