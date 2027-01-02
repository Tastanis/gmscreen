<?php
declare(strict_types=1);

require_once __DIR__ . '/../../character_sheet/SheetChanges.php';
require_once __DIR__ . '/../../includes/players.php';
require_once __DIR__ . '/../../character_sheet/CharacterWriteReceipts.php';

/** Only called under character_sheets.lock, acquired BEFORE the board write transaction. */
final class TurnSheets
{
    private const COUNTERS = [
        'surges' => 'hero.surges', 'resource' => 'hero.resource.value',
        'recoveries' => 'hero.vitals.currentRecoveries', 'victories' => 'hero.victories',
    ];

    /** Use the character file's normal lock, backup and live notice. Lock order is always sheet then SQLite. */
    public static function withStorage(string $actor, string $action, callable $work): array
    {
        if (!defined('SHEET_STORAGE_ONLY')) define('SHEET_STORAGE_ONLY', true);
        require_once __DIR__ . '/../../character_sheet/handler.php';
        $dir = __DIR__ . '/../../character_sheet/data';
        $file = $dir . '/character_sheets.json';
        $lock = acquireCharacterSheetWriteLock($dir);
        try {
            $write = static function (callable $apply) use ($actor, $action, $dir, $file): void {
                $content = file_get_contents($file);
                if ($content === false) throw new RuntimeException('Cannot read the character sheets.');
                $sheets = json_decode($content, true, 512, JSON_THROW_ON_ERROR);
                $updated = $apply($sheets);
                if ($sheets !== $updated && !saveCharacterSheetData($dir, $file, $updated, audit: [$actor, $action])) {
                    throw new RuntimeException('Could not save the linked sheet.');
                }
            };
            return $work($write);
        } finally {
            fclose($lock);
        }
    }

    /** Only an accepted change to the same routed PC moves a sheet. Never copy a stale token total or its maximum. */
    public static function fromBoard(SyncV2Store $store, array $sheets, string $hero, array $action, array $before, array $after,
        string $actor, string $operation): array
    {
        $old = self::selected($store, $before, $hero);
        $new = self::selected($store, $after, $hero);
        foreach ([$old, $new] as $link) {
            if (!$link || $link['sceneId'] !== $action['sceneId'] || $link['placementId'] !== $action['placementId']) {
                throw new InvalidArgumentException('The linked hero or map changed. Refresh the board before changing Stamina.');
            }
        }
        if (!isset($sheets[$hero]['hero'])) throw new InvalidArgumentException('Cannot find the linked character sheet.');
        [$was, , $temp] = $old['board'];
        [$now, , $nextTemp] = $new['board'];
        if ($was === $now && $temp === $nextTemp) return $sheets;
        // A request can stop between replacing the sheet file and committing SQLite.
        // Retry only the matching board half, and only if the sheet still reflects that write.
        $key = 'board-' . hash('sha256', $operation);
        $change = ['scene' => $old['sceneId'], 'token' => $old['placementId'], 'from' => $old['board'], 'to' => $new['board']];
        $receipt = CharacterWriteReceipts::lookup($sheets, $key, $actor, $hero, 'board-stamina', $change);
        if ($receipt) {
            if ($receipt['pool'] !== self::sheetPool($sheets[$hero])) {
                throw new InvalidArgumentException('The sheet changed after this hit. Review Stamina before retrying.');
            }
            return $sheets;
        }
        $sheet = SheetChanges::migrateTemp($sheets[$hero]);
        if ($was !== $now) {
            if ($was === null || $now === null || abs($now - $was) > 1000000) {
                throw new InvalidArgumentException('Check the token and sheet Stamina before editing this hero.');
            }
            $sheet = SheetChanges::move($sheet, 'hero.vitals.currentStamina', $now - $was);
        }
        if ($nextTemp > $temp) $sheet = SheetChanges::gainTemp($sheet, $nextTemp);
        if ($nextTemp < $temp) $sheet['hero']['vitals']['tempStamina'] = max(0, SheetChanges::temp($sheet) - ($temp - $nextTemp));
        $sheets[$hero] = $sheet;
        CharacterWriteReceipts::record($sheets, $key, $actor, $hero, 'board-stamina', $change,
            ['success' => true, 'pool' => self::sheetPool($sheet)]);
        return $sheets;
    }

    /** The page names the action. The sheet receipt and the actual before/after values identify the change. */
    public static function payment(array $before, array $after, string $operation, string $context): ?array
    {
        $receipt = $after['_vttOperations'][$operation] ?? null;
        if (!$receipt || isset($before['_vttOperations'][$operation]) || empty($receipt['response']['success'])) return null;
        $counter = match ($receipt['action']) {
            'sync-resource' => 'resource', 'sync-surges' => 'surges',
            'sync-vitals' => 'recoveries', 'sync-victories' => 'victories',
            default => null,
        };
        if (!$counter) return null;
        $id = $receipt['character'];
        $path = self::COUNTERS[$counter];
        $was = SheetChanges::counter($before[$id] ?? [], $path);
        $now = SheetChanges::counter($after[$id], $path);
        // A VTT panel can spend a Recovery even if its hero is off the map. Record both pools as a
        // pair, so reversing the spend never leaves free healing behind. A token mirror supersedes
        // this pair when the placement is available.
        $vitals = [];
        if ($receipt['action'] === 'sync-vitals') {
            $pool = static fn(array $s) => [SheetChanges::counter($s, 'hero.vitals.currentStamina'), SheetChanges::temp($s)];
            $from = $pool($before[$id] ?? []);
            $to = $pool($after[$id]);
            if ($from !== $to) {
                $vitals = ['vitals' => [$from, $to]];
                if ($was === $now) {
                    $counter = 'stamina';
                    $was = array_sum($from);
                    $now = array_sum($to);
                }
            }
        }
        if ($was === $now) return null;
        $tag = self::turnTag($context);
        $detail = $tag['payload'];
        return [
            'operationId' => $operation, 'sceneId' => $tag['sceneId'],
            'payload' => $detail + $vitals + ['characterId' => $id, 'counter' => $counter, 'delta' => $now - $was,
                'balance' => $was, 'characterName' => player_display_name($id, (string) ($after[$id]['hero']['name'] ?? ''))],
        ];
    }

    /** Check just the balances involved. Unrelated edits to a sheet do not block recovery. */
    private static function refundState(array $data, array $payments, array $pools): string
    {
        $balances = [];
        foreach ($payments as $step) {
            $id = $step['entityId'];
            $path = self::COUNTERS[$step['after']['counter'] ?? ''] ?? null;
            if ($path) $balances[$id][$path] = isset($data[$id]['hero']) ? SheetChanges::counter($data[$id], $path) : null;
        }
        foreach ($pools as $id => $pair) {
            $balances[$id]['stamina'] = self::sheetPool($data[$id] ?? []);
        }
        return hash('sha256', json_encode($balances, JSON_THROW_ON_ERROR));
    }

    /** Work on a copy. A failure aborts the entire reversal including all other heroes. */
    public static function reverse(array $data, array $undo, array $pools, string $actor): array
    {
        $payments = array_filter($undo['steps'], static fn(array $step) => $step['kind'] === 'sheet');
        if (!$payments && !$pools) return $data;
        $selection = ['scene' => $undo['sceneId'], 'items' => array_column($undo['steps'], 'id')];
        $key = 'reverse-' . hash('sha256', json_encode($selection, JSON_THROW_ON_ERROR));
        // Also protect the small window between replacing the JSON file and committing SQLite.
        $selection['pools'] = $pools;
        $receipt = CharacterWriteReceipts::lookup($data, $key, $actor, '_turn', 'undo', $selection);
        if ($receipt) {
            if (($receipt['balances'] ?? null) !== self::refundState($data, $payments, $pools)) {
                throw new InvalidArgumentException('The sheet changed after this refund. Check History and the sheet before retrying.');
            }
            return $data;
        }
        $changes = [];
        foreach ($payments as $step) {
            $id = $step['entityId'];
            if (($step['after']['counter'] ?? '') === 'stamina') {
                if (!isset($pools[$id])) throw new InvalidArgumentException('Cannot verify Stamina for this change.');
                continue;
            }
            $path = self::COUNTERS[$step['after']['counter'] ?? ''] ?? null;
            if (!$path || !isset($data[$id]['hero']) || !isset($step['before']['balance'])) {
                throw new InvalidArgumentException('This payment predates verified History. Review it on the sheet before going back.');
            }
            if (isset($step['before']['expected']) && SheetChanges::counter($data[$id], $path) !== $step['before']['expected']) {
                throw new InvalidArgumentException(player_display_name($id) . ' has a different balance. Check the sheet before undoing.');
            }
            $floor = SheetChanges::floorOf($data[$id], $path);
            if ($floor !== null && isset($step['before']['least']) && $step['before']['least'] < $floor) {
                throw new InvalidArgumentException('A later spend used these points. Undo that spend first.');
            }
            $changes[$id][$path] = ($changes[$id][$path] ?? 0) - $step['after']['delta'];
        }
        foreach ($changes as $id => $fields) {
            foreach ($fields as $path => $delta) {
                $expected = SheetChanges::counter($data[$id], $path) + $delta;
                $data[$id] = SheetChanges::move($data[$id], $path, $delta);
                if (SheetChanges::counter($data[$id], $path) !== $expected) {
                    throw new InvalidArgumentException('A later spend used these points. Undo that spend first.');
                }
            }
        }
        foreach ($pools as $id => [$before, $after]) {
            if (!isset($data[$id]['hero'])) throw new InvalidArgumentException('Cannot verify the hero sheet. Review Stamina before undoing.');
            $sheet = SheetChanges::migrateTemp($data[$id]);
            $vitals = $sheet['hero']['vitals'] ?? [];
            $held = [SheetChanges::whole($vitals['currentStamina'] ?? null), SheetChanges::temp($sheet)];
            if ($held !== $before) throw new InvalidArgumentException(player_display_name($id) . ' has different Stamina on the sheet and board. Let pending changes finish or review Stamina before undoing.');
            $sheet['hero']['vitals']['currentStamina'] = $after[0];
            $sheet['hero']['vitals']['tempStamina'] = $after[1];
            $data[$id] = $sheet;
        }
        CharacterWriteReceipts::record($data, $key, $actor, '_turn', 'undo', $selection,
            ['success' => true, 'balances' => self::refundState($data, $payments, $pools)]);
        return $data;
    }

    public static function turnTag(string $context): array
    {
        if (strlen($context) > 4096) throw new InvalidArgumentException('Invalid undo context.');
        $tag = json_decode($context, true);
        if (!is_array($tag) || !is_string($tag['sceneId'] ?? null)) throw new InvalidArgumentException('Missing action scene.');
        return ['sceneId' => $tag['sceneId'], 'payload' => array_intersect_key($tag,
            array_flip(['undoTurn','undoGroup','undoLabel','undoRoll','undoCause','encounterId']))];
    }

    public static function sheetPool(array $sheet): ?array
    {
        $vitals = $sheet['hero']['vitals'] ?? [];
        $max = SheetChanges::whole($vitals['staminaMax'] ?? null);
        if ($max === null || $max < 1) return null;
        return [SheetChanges::whole($vitals['currentStamina'] ?? null) ?? 0, $max, SheetChanges::temp($sheet)];
    }

    private static function tokenPool(array $token): array
    {
        return [SheetChanges::whole($token['hp']['current'] ?? null), SheetChanges::whole($token['hp']['max'] ?? null),
            max(0, (int) ($token['tempStamina'] ?? 0))];
    }

    // As in heroProfileOf: a name alone can be an NPC. Old PC-folder tokens may have no explicit profile.
    private static function markedHero(array $token): bool
    {
        foreach ([$token, $token['metadata'] ?? $token['meta'] ?? []] as $source) {
            if (!is_array($source)) continue;
            foreach (['profileId', 'profile', 'playerId', 'player', 'owner', 'controller'] as $key) {
                if (is_string($source[$key] ?? null) && trim($source[$key]) !== '') return true;
            }
            foreach (['playerOwned', 'playerCharacter', 'isPlayerCharacter', 'isPc', 'pc', 'player', 'controlledByPlayer', 'isPlayerControlled'] as $flag) {
                if (filter_var($source[$flag] ?? false, FILTER_VALIDATE_BOOLEAN)) return true;
            }
            foreach (['ownerType', 'ownerRole', 'controllerType'] as $role) {
                if (is_string($source[$role] ?? null) && strtolower(trim($source[$role])) === 'player') return true;
            }
            foreach ([$source['folder']['name'] ?? null, $source['sourceFolderName'] ?? null, $source['folderName'] ?? null, $source['sourceFolderId'] ?? null] as $folder) {
                if (is_string($folder) && strtolower(preg_replace('/[^a-z0-9]/i', '', $folder)) === 'pcs') return true;
            }
        }
        return false;
    }

    /** The same route order and single visible primary for a sheet edit, a review or an undo. */
    public static function selected(SyncV2Store $store, array $state, string $hero): ?array
    {
        $routing = $state['routing'] ?? [];
        $player = empty($routing['playerMapDisabled']) ? ($routing['playerActiveSceneId'] ?? '') : '';
        foreach (array_unique(array_filter([$player, $routing['activeSceneId'] ?? ''])) as $scene) {
            $placements = $state['placements'][$scene] ?? [];
            $id = $store->resolvePcPlacementIdForUser($placements, $hero);
            if ($id === null) continue;
            $token = $placements[$id];
            if (!self::markedHero($token)) continue;
            return ['sceneId' => $scene, 'placementId' => $id, 'board' => self::tokenPool($token), 'token' => $token];
        }
        return null;
    }

    /** Revalidate inside both locks. Ordinary saves may update only a token that still has the old sheet values. */
    public static function mirror(SyncV2Store $store, array $snapshot, string $hero, array $from, array $to, string $actor,
        ?array $payment = null, ?array $review = null, ?array $turn = null): ?array
    {
        $selected = self::selected($store, $snapshot['state'], $hero);
        if ($review !== null) {
            if ($actor !== 'GM' || !$selected || ($review['sceneId'] ?? null) !== $selected['sceneId']
                || ($review['placementId'] ?? null) !== $selected['placementId'] || ($review['board'] ?? null) !== $selected['board']
                || ($review['sheet'] ?? null) !== $from) {
                throw new InvalidArgumentException('The token or sheet changed. Review the latest values.');
            }
            if (($review['use'] ?? '') === 'token') {
                if ($to !== [$selected['board'][0], $from[1], $selected['board'][2]] || $to[0] === null || $to[0] > $from[1]) {
                    throw new InvalidArgumentException('Check the current Stamina and maximum on the sheet.');
                }
            } elseif (($review['use'] ?? '') !== 'sheet' || $to !== $from) {
                throw new InvalidArgumentException('Select a Stamina source.');
            }
        } elseif (!$selected || $selected['board'] !== $from) {
            // An on-map Recovery cannot record half an undo. A sheet-only edit can still be saved for review.
            if ($payment && $selected) throw new InvalidArgumentException('Review the token and sheet Stamina before spending a Recovery.');
            return null;
        }
        $scene = $selected['sceneId'];
        $tag = $payment ?? $turn;
        if ($tag && ($tag['sceneId'] !== $scene || (!empty($tag['payload']['encounterId'])
            && $tag['payload']['encounterId'] !== ($snapshot['state']['combat'][$scene]['encounterId'] ?? null)))) {
            throw new InvalidArgumentException('The linked map or fight changed. Refresh before changing Stamina.');
        }
        if ($selected['board'] === $to) return null;
        $token = $selected['token'];
        $hp = ['current' => (string) $to[0], 'max' => (string) $to[1]];
        $patch = ['hp' => $hp];
        if ($to[2] !== $selected['board'][2]) $patch['tempStamina'] = $to[2];
        if (is_array($token['overlays']['hitPoints'] ?? null)) {
            $patch['overlays'] = $token['overlays'];
            $patch['overlays']['hitPoints']['value'] = $hp;
        }
        $action = ['kind' => 'patch', 'sceneId' => $scene, 'placementId' => $selected['placementId'],
            'entityRevision' => (int) ($token['_entityRevision'] ?? 0), 'patch' => $patch];
        $detail = $tag ? array_intersect_key($tag['payload'], array_flip(['undoGroup','undoLabel','undoTurn','undoCause','undoRoll'])) : ['undoReplay' => true];
        if ($payment && empty($detail['undoGroup'])) $detail['undoGroup'] = $payment['operationId'];
        $command = ['operationId' => 'sheet-hp-' . bin2hex(random_bytes(12)), 'type' => 'placement.batch',
            'baseRevision' => $snapshot['revision'], 'payload' => ['actions' => [$action]] + $detail];
        if (!$review && $from[0] !== $to[0]) $command['sheetStaminaBefore'] = $from[0];
        $result = $store->acceptPlacementBatch($command, $actor, $actor === 'GM', $snapshot['revision']);
        if ($result['status'] !== 'accepted' || !empty($result['idempotent'])) throw new RuntimeException('Token update was not confirmed.');
        return $result['event'];
    }

    public static function changedPools(SyncV2Store $store, array $undo, array $before, array $after): array
    {
        $pools = [];
        $scene = $undo['sceneId'];

        $pack = static fn(array $token) => [SheetChanges::whole($token['hp']['current'] ?? null), max(0, (int) ($token['tempStamina'] ?? 0))];
        foreach ($undo['steps'] as $step) {
            if ($step['kind'] !== 'placement' || (!array_key_exists('hp', $step['before']) && !array_key_exists('tempStamina', $step['before']))) continue;
            $token = $step['entityId'];
            $old = $before['placements'][$scene][$token] ?? null;
            $new = $after['placements'][$scene][$token] ?? null;
            if (!$old || !$new || !empty($new['metadata']['testDummy'])) continue;
            $id = $store->linkedPlayerProfileForPlacement($new);
            $selected = $id ? self::selected($store, $after, $id) : null;
            if (!$selected || $selected['sceneId'] !== $scene || $selected['placementId'] !== $token) continue;
            if ($store->linkedPlayerProfileForPlacement($old) !== $id) throw new InvalidArgumentException('The linked character changed. Review Stamina before undoing.');
            $from = $pack($old);
            $to = $pack($new);
            if ($from !== $to && $from[0] !== null && $to[0] !== null) $pools[$id] = [$from, $to];
        }
        foreach ($undo['steps'] as $step) {
            if ($step['kind'] !== 'sheet') continue;
            $id = $step['entityId'];
            if (!empty($step['before']['pairedToken'])) {
                $selected = self::selected($store, $after, $id);
                if (!$selected || $selected['sceneId'] !== $scene || $selected['placementId'] !== $step['before']['pairedToken']) {
                    throw new InvalidArgumentException('The token that received this Recovery is no longer linked. Review Stamina before undoing.');
                }
            }
            if (!isset($step['before']['vitals'])) continue;
            if (self::selected($store, $before, $id) || self::selected($store, $after, $id)) {
                throw new InvalidArgumentException('This change was made off the map. Check the new token before reversing it.');
            }
            // The journal arrives newest first. A break in this chain means a different edit intervened.
            [$was, $now] = $step['before']['vitals'];
            if (isset($pools[$id]) && $pools[$id][1] !== $now) {
                throw new InvalidArgumentException('Later changes affect this hero. Undo them before undoing this Recovery.');
            }
            $pools[$id] = [$pools[$id][0] ?? $now, $was];
        }
        return $pools;
    }
}
