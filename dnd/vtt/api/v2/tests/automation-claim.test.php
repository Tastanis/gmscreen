<?php
declare(strict_types=1);

require_once __DIR__ . '/../../../lib/SyncV2Store.php';

function checkClaim(bool $ok, string $message): void
{
    if (!$ok) throw new RuntimeException($message);
}

foreach (['single' => 'vtt_world_state', 'split' => 'vtt_state_main'] as $layout => $table) {
    $path = sys_get_temp_dir() . '/vtt-turn-claim-' . bin2hex(random_bytes(8)) . '.sqlite';
    try {
        // Revision four must take a full snapshot even though it is only a claim.
        $owner = new SyncV2Store($path, 'default', 100, 4);
        $owner->changeStorageLayout($layout, true);
        checkClaim($owner->storageStatus()['layout'] === $layout, 'Wrong fixture layout.');
        $board = [
            'activeSceneId' => 'sample', 'playerActiveSceneId' => 'sample',
            'sceneState' => ['sample' => []],
            'placements' => ['sample' => [[
                'id' => 'hero', 'name' => 'Hero', 'team' => 'ally', 'levelId' => 'level-0',
                'column' => 8, 'row' => 4, 'width' => 1, 'height' => 1,
            ]]],
        ];
        $owner->migrateLegacyPlacements($board);
        $owner->migrateLegacyBoardDomains($board);
        $owner->acceptCombatCommand([
            'operationId' => 'open-combat', 'type' => 'combat.start', 'sceneId' => 'sample',
            'baseRevision' => 0, 'payload' => ['startingTeam' => 'ally'],
        ], 'GM', true);
        $owner->acceptCombatCommand([
            'operationId' => 'open-turn', 'type' => 'turn.start', 'sceneId' => 'sample',
            'baseRevision' => 1, 'payload' => ['combatantId' => 'hero'],
        ], 'GM', true);
        $claim = [
            'operationId' => 'combat-automation:turn-start:open-turn',
            'type' => 'combat.automation.claim', 'sceneId' => 'sample',
            'baseRevision' => $owner->getSnapshot()['revision'],
            'payload' => ['transitionOperationId' => 'open-turn', 'boundary' => 'turn-start'],
        ];
        $other = new SyncV2Store($path, 'default', 100, 4);
        // A second browser changes a map part while the first still has its earlier snapshot.
        $heights = [0, 1, 2, 3];
        $other->acceptBoardDomainCommand([
            'operationId' => 'edit-ground', 'type' => 'environment.set', 'sceneId' => 'sample',
            'baseRevision' => 2, 'entityRevision' => 0,
            'payload' => ['field' => 'terrain', 'expectedRevision' => 0,
                'value' => ['n' => 2, 'm' => 2, 'h' => $heights]],
        ], 'GM', true);
        $latest = $other->getSnapshot();
        $terrain = $latest['state']['sceneConfig']['sample']['environment']['terrain']['value'] ?? [];
        checkClaim($latest['revision'] === 3 && ($terrain['h'] ?? null) === $heights, 'Missing intervening edit.');
        $sql = new PDO('sqlite:' . $path, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $sql->exec("CREATE TRIGGER no_rewrite BEFORE UPDATE OF state_json ON {$table}
            BEGIN SELECT RAISE(ABORT, 'Unexpected board rewrite'); END");
        $sql->exec("CREATE TRIGGER no_part_rewrite BEFORE UPDATE ON vtt_state_parts
            BEGIN SELECT RAISE(ABORT, 'Unexpected map part rewrite'); END");
        // Force failure after the event, receipt, revision and snapshot cache were written.
        $sql->exec("CREATE TRIGGER fail_snapshot BEFORE INSERT ON vtt_snapshots
            BEGIN SELECT RAISE(ABORT, 'Test snapshot failure'); END");
        try {
            $owner->acceptCombatCommand($claim, 'GM', true);
            throw new RuntimeException('The failed snapshot should abort the claim.');
        } catch (PDOException $e) {
            if (!str_contains($e->getMessage(), 'Test snapshot failure')) throw $e;
        }
        checkClaim($owner->getSnapshot() === $latest, 'Rollback left stale data in the cache.');
        checkClaim((int) $sql->query('SELECT max(revision) FROM vtt_events')->fetchColumn() === 3, 'Rollback left an event.');
        $sql->exec('DROP TRIGGER fail_snapshot');
        $ahead = $owner->acceptCombatCommand(['baseRevision' => 4] + $claim, 'GM', true);
        checkClaim($ahead['status'] === 'conflict' && $ahead['snapshot'] === $latest, 'A future revision needs a full recovery snapshot.');
        $result = $owner->acceptCombatCommand($claim, 'GM', true);
        checkClaim($result['idempotent'] === false && $result['event']['revision'] === 4, 'The retry should win exactly once.');
        $duplicate = $other->acceptCombatCommand($claim, 'GM', true);
        checkClaim($duplicate['idempotent'] && $duplicate['event'] === $result['event'], 'Second browser must receive the original receipt.');
        $after = $other->getSnapshot();
        checkClaim($after['revision'] === 4 && $after['serverTime'] === $result['event']['serverTime'], 'Revision and time must match the event.');
        checkClaim($after['state'] === $latest['state'], 'A claim must preserve the latest committed world.');
        $saved = $sql->query('SELECT state_json FROM vtt_snapshots WHERE revision = 4')->fetchColumn();
        checkClaim(json_decode($saved, true, 512, JSON_THROW_ON_ERROR) === $latest['state'], 'The interval snapshot must be complete.');
    } finally {
        unset($owner, $other, $sql);
        foreach (['', '-shm', '-wal'] as $suffix) {
            if (is_file($path . $suffix)) unlink($path . $suffix);
        }
    }
}
