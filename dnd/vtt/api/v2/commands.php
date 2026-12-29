<?php
declare(strict_types=1);

$commandStartedAt = hrtime(true);
require_once __DIR__ . '/_common.php';
require_once __DIR__ . '/../../lib/SyncV2PusherTransport.php';

try {
    if (strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
        vttSyncV2Respond(405, [
            'success' => false,
            'error' => 'Method not allowed.',
        ]);
    }

    $command = vttSyncV2ReadJson();
    $type = (string) ($command['type'] ?? '');
    $combatTypes = [
        'combat.start', 'turn.start', 'turn.complete', 'turn.cancel',
        'combat.uncomplete', 'round.advance', 'combat.end', 'combat.patch',
        'combat.automation.claim',
    ];
    $requestedTestTypes = [
        'requestedTest.create', 'requestedTest.reassign',
        'requestedTest.resolve', 'requestedTest.claim', 'requestedTest.cancel',
        'requestedTest.complete',
    ];
    $boardDomainFlags = [
        'template.upsert' => 'templates',
        'template.remove' => 'templates',
        'drawing.upsert' => 'drawings',
        'drawing.remove' => 'drawings',
        'ping.add' => 'pings',
        'fog.set' => 'fog',
        'levels.set' => 'levels',
        'level.delete' => 'levels',
        'level.user.set' => 'levels',
        'level.activate' => 'levels',
        'grid.set' => 'grid',
        'environment.set' => 'levels',
        'environment.portal.set' => 'levels',
        'environment.terrain.patch' => 'levels',
        'scene.activate' => 'scenes',
        'routing.set' => 'routing',
    ];
    $isBoardDomainCommand = isset($boardDomainFlags[$type])
        && vttSyncV2DomainEnabled($boardDomainFlags[$type]);
    if (in_array($type, ['checkpoint.restorePositions','checkpoint.restoreLayout'], true) && vttSyncV2DomainEnabled('placements')) {
        $auth = vttSyncV2RequireGm('Checkpoint restore is GM-only.');
        $result = $type === 'checkpoint.restoreLayout'
            ? vttSyncV2Store()->restoreCheckpointLayout($command, (string) ($auth['user'] ?? ''), true)
            : vttSyncV2Store()->restoreCheckpointPositions($command, (string) ($auth['user'] ?? ''), true);
    } elseif (in_array($type, $requestedTestTypes, true) && vttSyncV2DomainEnabled('requested_tests')) {
        $auth = vttSyncV2RequireAuthenticated();
        $result = vttSyncV2Store()->acceptRequestedTestCommand(
            $command,
            (string) ($auth['user'] ?? ''),
            (bool) ($auth['isGM'] ?? false)
        );
    } elseif ($isBoardDomainCommand) {
        $auth = vttSyncV2RequireAuthenticated();
        $result = vttSyncV2Store()->acceptBoardDomainCommand(
            $command,
            (string) ($auth['user'] ?? ''),
            (bool) ($auth['isGM'] ?? false)
        );
    } elseif (in_array($type, $combatTypes, true) && vttSyncV2DomainEnabled('combat')) {
        $auth = vttSyncV2RequireAuthenticated();
        $result = vttSyncV2Store()->acceptCombatCommand(
            $command,
            (string) ($auth['user'] ?? ''),
            (bool) ($auth['isGM'] ?? false)
        );
    } elseif ($type === 'movement.undoGroup' && vttSyncV2DomainEnabled('placements') && vttSyncV2DomainEnabled('token_movement')) {
        $auth = vttSyncV2RequireAuthenticated();
        $result = vttSyncV2Store()->undoMovementGroup($command,(string)($auth['user'] ?? ''),(bool)($auth['isGM'] ?? false));
    } elseif ($type === 'placement.batch' && vttSyncV2DomainEnabled('placements')) {
        $auth = vttSyncV2RequireAuthenticated();
        $store = vttSyncV2Store();
        $actor = (string) ($auth['user'] ?? '');
        $isGm = (bool) ($auth['isGM'] ?? false);
        $hero = $command['payload']['staminaHero'] ?? null;
        if ($hero === null) {
            $result = $store->acceptPlacementBatch($command, $actor, $isGm);
        } else {
            // Opt in only for the linked hero's hit, heal, grant or typed edit. Older clients still post a delta.
            if (!is_string($hero) || $hero === '') throw new InvalidArgumentException('Missing linked hero.');
            require_once __DIR__ . '/../../lib/TurnSheets.php';
            $result = TurnSheets::withStorage($actor, 'sync-stamina', static function ($write) use ($store, $actor, $isGm, $command, $hero) {
                $settle = static function ($action, $before, $after, $operation) use ($store, $hero, $write, $actor): void {
                    $write(static fn($sheets) => TurnSheets::fromBoard($store, $sheets, $hero, $action, $before, $after, $actor, $operation));
                };
                return $store->acceptPlacementBatch($command, $actor, $isGm, settleStamina: $settle);
            });
        }
    } elseif ($type === 'token.move' && vttSyncV2DomainEnabled('token_movement')) {
        $auth = vttSyncV2RequireAuthenticated();
        $sceneId = trim((string) ($command['sceneId'] ?? ''));
        $placementId = trim((string) ($command['entityId'] ?? $command['payload']['placementId'] ?? ''));
        $placement = vttSyncV2FindPlacement($sceneId, $placementId);
        if ($placement === null) {
            vttSyncV2Respond(404, ['success' => false, 'error' => 'Placement not found.']);
        }
        if (!vttSyncV2CanMovePlacement($auth, $sceneId, $placementId, $placement, is_array($command['payload'] ?? null) ? $command['payload'] : [])) {
            vttSyncV2Respond(403, ['success' => false, 'error' => 'You cannot move this token.']);
        }
        $result = vttSyncV2Store()->acceptTokenMove($command, (string) ($auth['user'] ?? ''), (bool) ($auth['isGM'] ?? false));
    } else {
        $auth = vttSyncV2RequireShadowGm();
        $result = vttSyncV2Store()->acceptShadowCommand(
            $command,
            (string) ($auth['user'] ?? 'GM')
        );
    }

    $isLiveCommand = $isBoardDomainCommand
        || in_array($type, $requestedTestTypes, true)
        || in_array($type, ['token.move', 'movement.undoGroup', 'placement.batch', 'checkpoint.restorePositions', 'checkpoint.restoreLayout'], true)
        || in_array($type, $combatTypes, true);
    if ($result['status'] === 'conflict') {
        $conflictSnapshot = $result['snapshot'] ?? null;
        if ($isLiveCommand && is_array($conflictSnapshot)) {
            // The snapshot that comes back with a refused command: one scene's design for a page that asks so.
            $conflictSnapshot = vttSyncV2ScopeDesigns(vttSyncV2ProjectSnapshotForUser($conflictSnapshot, $auth), vttSyncV2DesignsAsked());
        }
        vttSyncV2ReleaseChangeTurn((string) ($auth['user'] ?? ''));
        $finished = hrtime(true);
        vttSyncV2NoteCommandTime($type, $commandStartedAt, $finished, $finished, 409);
        vttSyncV2Respond(409, [
            'success' => false,
            'error' => $result['error'] ?? 'revision_conflict',
            'snapshot' => $conflictSnapshot,
        ]);
    }

    $event = $result['event'] ?? null;
    $publish = is_array($event) && empty($result['idempotent']);
    // Capture both authorized views while we still own the write turn.
    // The next command need not queue behind the network call. Delivery
    // can race other publishers as usual; clients apply in revision order.
    $responseEvent = is_array($event) ? vttSyncV2ProjectEventForUser($event, $auth) : $event;
    $playerEvent = $publish && $isLiveCommand ? vttSyncV2ProjectEventForUser($event, ['isGM' => false]) : null;
    vttSyncV2ReleaseChangeTurn((string) ($auth['user'] ?? ''));
    $commandStoredAt = hrtime(true);
    if ($publish) {
        $socketId = isset($command['socketId']) && is_string($command['socketId'])
            ? trim($command['socketId'])
            : null;
        $socketId = $socketId === '' ? null : $socketId;
        if ($isLiveCommand) {
            SyncV2PusherTransport::publishAudiences($event, $playerEvent, $socketId);
        } else {
            SyncV2PusherTransport::publish($event, $socketId);
        }
    }

    $commandPublishedAt = hrtime(true);

    vttSyncV2NoteCommandTime($type, $commandStartedAt, $commandStoredAt, $commandPublishedAt);
    vttSyncV2Respond(200, [
        'success' => true,
        'mode' => $isLiveCommand ? 'live' : 'shadow',
        'idempotent' => (bool) ($result['idempotent'] ?? false),
        'event' => $responseEvent,
    ]);
} catch (Throwable $error) {
    // Do not log arbitrary, unvalidated command names or exception text.
    if (isset($auth)) {
        $finished = hrtime(true);
        vttSyncV2NoteCommandTime('failed', $commandStartedAt, $commandStoredAt ?? $finished, $finished,
            $error instanceof InvalidArgumentException ? 422 : (str_contains($error->getMessage(), 'PDO SQLite') ? 503 : 500));
    }
    vttSyncV2HandleFailure($error);
}
