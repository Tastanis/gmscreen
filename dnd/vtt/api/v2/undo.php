<?php
declare(strict_types=1);

// Turn undo (Brandon, October 2026). POST { action, sceneId, operationId, payload }:
//   "step"   — undo your own newest action of the running turn (Ctrl+Z), with what it set off; anyone in the game;
//   "turn"   — undo every action of your own in the running turn (Ctrl+Shift+Z);
//   Sheet history is written with the authenticated counter change in character_sheet/handler.php.
//   "status" — check a lost acknowledgement without repeating a reversal.
//   "history" — every step kept for the scene (this round and the one before it), for the History window;
//   "back"   — undo a step of the history and everything after it, whatever turn it was in (the Director).
require_once __DIR__ . '/_common.php';
require_once __DIR__ . '/../../lib/SyncV2PusherTransport.php';

try {
    if (strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
        vttSyncV2Respond(405, ['success' => false, 'error' => 'POST required.']);
    }
    $auth = vttSyncV2RequireAuthenticated();
    $request = vttSyncV2ReadJson();
    $action = (string) ($request['action'] ?? '');
    $actor = (string) ($auth['user'] ?? '');
    $isGm = (bool) ($auth['isGM'] ?? false);
    $store = vttSyncV2Store();

    if ($action === 'count') {
        vttSyncV2Respond(200, ['success' => true, 'result' => $store->undoTurnCount($request, $actor)]);
    }
    if ($action === 'record') {
        vttSyncV2Respond(409, ['success' => false, 'error' => 'This VTT tab is obsolete. Reload before changing counters.']);
    }
    if ($action === 'history') {
        // Only the Director is sent just what is new: what a player may see of the list changes with what is hidden
        // from them, so a player's page is sent their whole list each time it has changed.
        if (!$isGm) unset($request['from']);
        $history = $store->undoHistory($request);
        // A player is shown nothing of a token hidden from them, nor of one that is gone.
        if (!$isGm && isset($history['steps'])) {
            $sceneId = trim((string) ($request['sceneId'] ?? ''));
            $state = $store->getSnapshot()['state'];
            $placements = $state['placements'][$sceneId] ?? [];
            $config = is_array($state['sceneConfig'][$sceneId] ?? null) ? $state['sceneConfig'][$sceneId] : [];
            $history['steps'] = array_values(array_filter($history['steps'], static function (array $step) use ($placements, $config): bool {
                if ($step['kind'] === 'token') return empty($step['unseen']);
                if ($step['kind'] !== 'placement') return true;
                $placement = $placements[$step['entityId']] ?? null;
                return is_array($placement) && !vttSyncV2PlacementHiddenForPlayer($placement, $config);
            }));
        }
        vttSyncV2Respond(200, ['success' => true, 'result' => $history]);
    }
    if ($action === 'status') {
        $recorded = $store->undoAccepted($request, $actor, ($request['original'] ?? '') !== 'step', isset($request['fromStep']) ? (int) $request['fromStep'] : null);
        vttSyncV2Respond(200, ['success' => true, 'recorded' => $recorded]);
    }
    if ($action !== 'step' && $action !== 'turn' && $action !== 'back') {
        vttSyncV2Respond(422, ['success' => false, 'error' => 'Unknown undo action.']);
    }
    $fromStep = null;
    if ($action === 'back') {
        // Going back past turns and rounds changes whose turn it is: the Director's to do.
        if (!$isGm) vttSyncV2Respond(403, ['success' => false, 'error' => 'Only the Director goes back in the history. Ctrl+Z undoes the last action of the running turn.']);
        $fromStep = filter_var($request['fromStep'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if ($fromStep === false) vttSyncV2Respond(422, ['success' => false, 'error' => 'Which step to go back to is missing.']);
    }

    // Older tabs would issue a second refund and mirror the restored HP again. Refuse them explicitly.
    if (($request['sheetSettlement'] ?? null) !== 'server' || empty($request['expectedStamp'])) {
        vttSyncV2Respond(409, ['success' => false, 'error' => 'Refresh the VTT before using Undo or History.']);
    }
    require_once __DIR__ . '/../../lib/TurnSheets.php';
    $result = TurnSheets::withStorage($actor, 'undo', static function ($write) use ($store, $actor, $request, $action, $fromStep) {
        $settle = static function (array $undo, array $before, array $after) use ($store, $actor, $write): void {
            $pools = TurnSheets::changedPools($store, $undo, $before, $after);
            if (!$pools && !in_array('sheet', array_column($undo['steps'], 'kind'), true)) return;
            $write(static fn($sheets) => TurnSheets::reverse($sheets, $undo, $pools, $actor));
        };
        return $store->undoTurnSteps($request, $actor, $action !== 'step', $fromStep, $settle);
    });
    if (($result['status'] ?? '') === 'conflict') {
        vttSyncV2Respond(409, ['success' => false, 'error' => 'History changed. Nothing undone. Review the latest actions first.']);
    }
    $socketId = isset($request['socketId']) && is_string($request['socketId']) && trim($request['socketId']) !== '' ? trim($request['socketId']) : null;
    $events = [];
    foreach ($result['events'] as $event) {
        if (!is_array($event)) continue;
        SyncV2PusherTransport::publishAudiences($event, vttSyncV2ProjectEventForUser($event, ['isGM' => false]), $socketId);
        $events[] = vttSyncV2ProjectEventForUser($event, $auth);
    }

    // A player is not told what a hidden token was or became.
    $undo = $result['undo'];
    foreach (['steps','skipped'] as $list) {
        foreach ($undo[$list] as $i => $row) {
            if ($row['kind'] === 'sheet') {
                $undo[$list][$i]['before'] = array_intersect_key($row['before'], array_flip(['name','character','counter']));
            }
        }
    }
    if (!$isGm) {
        $state = $store->getSnapshot()['state'];
        $placements = $state['placements'][$undo['sceneId']] ?? [];
        $config = $state['sceneConfig'][$undo['sceneId']] ?? [];
        $veil = static function (array $step) use ($placements, $config): array {
            if ($step['kind'] !== 'placement') return $step;
            $placement = $placements[$step['entityId']] ?? null;
            if (is_array($placement) && !vttSyncV2PlacementHiddenForPlayer($placement, $config)) return $step;
            return [...$step, 'hidden' => true, 'before' => [], 'after' => []];
        };
        $undo['steps'] = array_map($veil, $undo['steps']);
        $undo['skipped'] = array_map($veil, $undo['skipped']);
    }
    vttSyncV2Respond(200, ['success' => true, 'events' => $events, 'undo' => $undo]);
} catch (Throwable $error) {
    vttSyncV2HandleFailure($error);
}
