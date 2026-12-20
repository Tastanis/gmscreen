<?php
declare(strict_types=1);

require_once __DIR__ . '/../../../lib/SyncV2Store.php';
require_once __DIR__ . '/../../../lib/TurnSheets.php';
function staminaCheck(bool $ok, string $message): void { if (!$ok) throw new RuntimeException($message); }

$database = sys_get_temp_dir() . '/vtt-stamina-' . bin2hex(random_bytes(6)) . '.sqlite';
$store = new SyncV2Store($database);
try {
    $token = static fn (string $id) => ['id' => $id, 'name' => 'Cal', 'metadata' => ['sourceFolderName' => "PC's"],
        'column' => 1, 'row' => 1, 'width' => 1, 'height' => 1, 'levelId' => 'level-0', 'hp' => ['current' => '17', 'max' => '30'],
        'tempStamina' => 5, 'overlays' => ['hitPoints' => ['isVisible' => true, 'value' => ['current' => '17', 'max' => '30']]]];
    $store->migrateLegacyPlacements(['placements' => ['player' => [$token('other'), $token('primary') + ['primaryPc' => true]],
        'gm' => [$token('director')], 'old' => [$token('old')]]]);
    $store->migrateLegacyBoardDomains(['activeSceneId' => 'gm', 'playerActiveSceneId' => 'player']);
    $state = $store->getSnapshot()['state'];
    $selected = static fn ($state) => TurnSheets::selected($store, $state, 'cal')['placementId'] ?? null;
    staminaCheck($selected($state) === 'primary', 'The player route wins, with a single primary');
    $alt = $state;
    $alt['routing']['playerMapDisabled'] = true;
    staminaCheck($selected($alt) === 'director', 'Disabled player routing cannot select a dormant token');
    $alt = $state;
    $alt['placements']['player']['primary']['hidden'] = true;
    staminaCheck($selected($alt) === 'director', 'A hidden primary cannot promote the visible duplicate');
    unset($alt['placements']['gm']);
    staminaCheck($selected($alt) === null, 'An unrelated map cannot supply Stamina');
    $alt['placements']['player']['primary'] = $token('primary');
    staminaCheck($selected($alt) === null, 'Two copies need a primary');
    $alt['placements']['player'] = ['primary' => ['metadata' => []] + $token('primary')];
    staminaCheck($selected($alt) === null, 'Display text alone is not a sheet link');
    $alt['placements']['player']['primary']['profileId'] = 'cal';
    staminaCheck($selected($alt) === 'primary', 'An explicit sheet link works without a folder');
    $alt['placements']['player']['primary']['metadata']['testDummy'] = ['player' => 'cal'];
    staminaCheck($selected($alt) === null, 'No dummy can touch a real sheet');

    $write = static function ($from, $to, $ok = true, $review = null, $actor = 'cal') use ($store) {
        $event = null;
        $store->saveWithSheetStep(null, $actor, static fn () => $ok, static function ($snap) use ($store, $from, $to, $actor, $review, &$event) {
            $event = TurnSheets::mirror($store, $snap, 'cal', $from, $to, $actor, null, $review);
        });
        return $event;
    };
    $before = $store->getSnapshot();
    try {
        $write([17,30,5], [27,30,5], false);
        throw new LogicException('Expected a failed sheet save');
    } catch (RuntimeException $error) {
        staminaCheck(str_contains($error->getMessage(), 'Sheet save failed'), 'rollback failure surfaced');
    }
    staminaCheck($before === $store->getSnapshot(), 'An aborted recovery cannot heal a token');
    $event = $write([17,30,5], [27,30,5]);
    $after = $store->getSnapshot()['state']['placements'];
    staminaCheck($after['player']['primary']['hp']['current'] === '27' && $event['payload']['sheetStaminaBefore'] === 17, 'Accepted sheet save mirrors once');
    staminaCheck($after['player']['primary']['overlays']['hitPoints'] === ['isVisible' => true, 'value' => ['current' => '27','max' => '30']], 'Overlay and settings agree');
    foreach (['player'=>'other','gm'=>'director','old'=>'old'] as $scene => $id) {
        staminaCheck($after[$scene][$id] === $state['placements'][$scene][$id], 'A different copy was changed');
    }
    staminaCheck($write([17,30,5], [30,30,0]) === null, 'A delayed sheet notification cannot overwrite a later change');
    $before = $store->getSnapshot();
    $review = ['sceneId'=>'player', 'placementId'=>'primary', 'board'=>[27,30,5], 'sheet'=>[30,30,0], 'use'=>'sheet'];
    foreach ([['sceneId'=>'gm'], ['placementId'=>'other'], ['board'=>[26,30,5]], ['sheet'=>[19,30,0]], ['use'=>'token'], ['actor'=>'cal']] as $wrong) {
        try {
            $write([30,30,0], [30,30,0], true, $wrong + $review, $wrong['actor'] ?? 'GM');
            throw new LogicException('Stale or unauthorized review was accepted');
        } catch (InvalidArgumentException $error) {
            staminaCheck($store->getSnapshot() === $before, 'Refusing review cannot mutate state');
        }
    }
    $write([30,30,0], [30,30,0], true, $review, 'GM');
    $current = $store->getSnapshot()['state'];
    staminaCheck(TurnSheets::selected($store, $current, 'cal')['board'] === [30,30,0], 'Confirmed review can clear temporary Stamina');
    $write([30,30,0], [29,35,8]);
    $new = $store->getSnapshot()['state'];
    staminaCheck(TurnSheets::selected($store, $new, 'cal')['board'] === [29,35,8], 'Sheet maximum and a temporary grant');
    $step = ['sceneId'=>'player','steps'=>[['kind'=>'placement','entityId'=>'primary','before'=>['hp'=>[]]]]];
    staminaCheck(TurnSheets::changedPools($store, $step, $current, $new) === ['cal'=>[[30,0],[29,8]]], 'Undo sees the same primary');
    $new['routing']['playerMapDisabled'] = true;
    staminaCheck(TurnSheets::changedPools($store, $step, $current, $new) === [], 'A dormant token cannot reverse sheet health');
    // A VTT hit saves the linked sheet as part of the same request. The server checks the
    // identity again after waiting for the lock, even when the client asks about a different copy.
    $store->acceptCombatCommand(['operationId'=>'paired-fight-start', 'sceneId'=>'player', 'type'=>'combat.start',
        'baseRevision'=>$store->getSnapshot()['revision'], 'payload'=>['startingTeam'=>'ally','encounterId'=>'test-encounter',
            'combat'=>['active'=>true,'malice'=>0,'groups'=>[],'lastEffects'=>[]]]], 'GM', true);
    $base = $store->getSnapshot();
    $who = 'cal';
    $sheets = ['cal'=>['hero'=>['vitals'=>['currentStamina'=>29,'staminaMax'=>35,'tempStamina'=>8]]]];
    $command = ['operationId'=>'hit-close-tab-1','type'=>'placement.batch','baseRevision'=>$base['revision'],
        'payload'=>['actions'=>[['kind'=>'patch','sceneId'=>'player','placementId'=>'primary',
            'entityRevision'=>$base['state']['placements']['player']['primary']['_entityRevision'],
            'patch'=>['hp'=>['current'=>'26','max'=>'35'], 'tempStamina'=>null]]]]];
    $calls = 0;
    $save = static function ($action, $before, $after, $operation) use ($store, &$sheets, &$calls, &$who): void {
        $sheets = TurnSheets::fromBoard($store, $sheets, $who, $action, $before, $after, 'GM', $operation);
        $calls++;
    };
    foreach (['missing', 'other', 'stale'] as $attempt) {
        $broken = $command;
        if ($attempt === 'other') $broken['payload']['actions'][0]['placementId'] = 'other';
        if ($attempt === 'stale') $who = 'sharon';
        $fault = $attempt === 'missing' ? static fn() => throw new RuntimeException('write failed') : $save;
        try {
            $rejected = $store->acceptPlacementBatch($broken, 'GM', true, settleStamina: $fault);
            staminaCheck($rejected['status'] === 'conflict' && $attempt === 'other', 'No wrong hero, sheet or copy');
        } catch (Throwable $faultError) {
            staminaCheck($faultError->getMessage() === 'write failed' || $faultError instanceof InvalidArgumentException, 'Expected a rejected save');
        }
        staminaCheck($store->getSnapshot() === $base && $calls === 0, 'No token or sheet committed on failure');
        $who = 'cal';
    }
    // Lose SQLite's commit after replacing the sheet file. The same operation must
    // be able to finish the missing board save without charging the hero twice.
    $interrupted = static function (...$args) use ($save): void {
        $save(...$args);
        throw new RuntimeException('commit interrupted');
    };
    try {
        $store->acceptPlacementBatch($command, 'GM', true, settleStamina: $interrupted);
        throw new RuntimeException('The interruption should roll back only the board');
    } catch (RuntimeException $error) {
        staminaCheck($error->getMessage() === 'commit interrupted', 'Expected the simulated failure');
    }
    $writtenOnce = $sheets;
    staminaCheck($store->getSnapshot() === $base && TurnSheets::sheetPool($sheets['cal']) === [26,35,0], 'Only the sheet was saved');
    $sheets['cal']['hero']['vitals']['currentStamina'] = 31;
    try {
        $store->acceptPlacementBatch($command, 'GM', true, settleStamina: $save);
        throw new RuntimeException('Resuming with a changed sheet should require review');
    } catch (InvalidArgumentException $error) {
        staminaCheck(str_contains($error->getMessage(), 'Review Stamina') && $store->getSnapshot() === $base, 'No stale retry after another sheet edit');
    }
    $sheets = $writtenOnce;
    $different = $command;
    $different['payload']['actions'][0]['patch']['hp']['current'] = '25';
    try {
        $store->acceptPlacementBatch($different, 'GM', true, settleStamina: $save);
        throw new RuntimeException('Cannot reuse a pending receipt for a different amount');
    } catch (InvalidArgumentException $error) {
        staminaCheck($store->getSnapshot() === $base && $sheets === $writtenOnce, 'The receipt belongs to the exact hit');
    }
    $saveOnce = $store->acceptPlacementBatch($command, 'GM', true, settleStamina: $save);
    staminaCheck($sheets === $writtenOnce, 'A missing board commit cannot charge the hero twice');
    $retry = $store->acceptPlacementBatch($command, 'GM', true, settleStamina: $save);
    staminaCheck($saveOnce['event']['payload']['sheetSettled'] && $retry['idempotent'] && $calls === 2, 'Lost acknowledgement cannot deal a second hit');
    staminaCheck(TurnSheets::sheetPool($sheets['cal']) === [26,35,0], 'The authoritative split used eight temporary and three regular Stamina');
    $sheets['cal']['hero']['vitals']['currentStamina'] = 31;
    $sheets['cal']['hero']['vitals']['tempStamina'] = 8;
    $sheets['cal']['hero']['vitals']['staminaMax'] = 38;
    $stale = TurnSheets::fromBoard($store, $sheets, 'cal', $command['payload']['actions'][0], $base['state'], $store->getSnapshot()['state'], 'GM', 'separate-mismatched-change');
    staminaCheck(TurnSheets::sheetPool($stale['cal']) === [28,38,0], 'A pre-existing difference is preserved for review, including the sheet maximum');
    $history = $store->undoHistory(['sceneId'=>'player']);
    $last = end($history['steps']);
    staminaCheck($last['kind'] === 'placement' && !array_key_exists('_settledHero', $last['before']), 'Do not project the internal pairing');
    $hide = static function (bool $hidden) use ($store) {
        $now = $store->getSnapshot();
        $cmd = ['operationId'=>'paired-change-'.(int)$hidden,'baseRevision'=>$now['revision'],'type'=>'placement.batch',
            'payload'=>['undoReplay'=>true,'actions'=>[['sceneId'=>'player','placementId'=>'primary','kind'=>'patch',
                'patch'=>['hidden'=>$hidden], 'entityRevision'=>$now['state']['placements']['player']['primary']['_entityRevision']]]]];
        staminaCheck($store->acceptPlacementBatch($cmd,'GM',true)['status'] === 'accepted', 'Switch active copy');
    };
    $hide(true);
    $snap = $store->getSnapshot();
    $request = ['sceneId'=>'player','operationId'=>'paired-rewind-guard'];
    try {
        $store->undoTurnSteps($request, 'GM', true, $last['id']);
        throw new RuntimeException('A paired change cannot become a token-only refund');
    } catch (InvalidArgumentException $error) {
        staminaCheck(str_contains($error->getMessage(), 'primary token') && $store->getSnapshot() === $snap, 'No changes while another token is active');
    }
    $hide(false);
    $restore = $store->undoTurnSteps($request, 'GM', true, $last['id']);
    staminaCheck($restore['status'] === 'accepted' && $store->getSnapshot()['state']['placements']['player']['primary']['hp']['current'] === '29', 'Can undo after returning to that token');
    echo "Stamina: PC routes, saved hits, failure, replay, stale review and GM choice passed.\n";
} finally {
    unset($hide, $error, $selected, $write, $save, $interrupted, $fault, $faultError, $store);
    gc_collect_cycles();
    foreach ([$database, $database . '-wal', $database . '-shm'] as $file) if (is_file($file)) unlink($file);
}
