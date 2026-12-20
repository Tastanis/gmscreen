<?php
declare(strict_types=1);

require_once __DIR__ . '/../../../lib/SyncV2Store.php';

// Compare selective Undo with a fresh playthrough of the surviving attacks.
// In particular, reaching zero clears tempStamina to null. Hits after that
// point have no tempStamina field but can hit the pool again after a rewind.
function replayTestHits(array $hits, int $startingTemp): array
{
    $hp = 150;
    $temp = $startingTemp;
    $offers = [];
    foreach ($hits as $id => [, $amount]) {
        $used = min($amount, $temp);
        $temp -= $used;
        $hp -= $amount - $used;
        $pools = ['placementId' => 'cal', 'regular' => $amount - $used, 'temporary' => $used];
        if ($used > 0) {
            $pools += ['after' => $hp, 'tempAfter' => $temp];
        }
        $offers[] = [
            'offerId' => $id, 'undoGroup' => $id, 'popup' => true,
            'payload' => ['damagePools' => $pools, 'amount' => $amount],
        ];
    }
    $latest = array_pop($offers);
    if ($offers) {
        $latest['earlierOffers'] = $offers;
    }
    return [$hp, $temp, $latest];
}

function mixedUndoTrial(int $trial): void
{
    $store = new SyncV2Store(':memory:');
    $initial = mt_rand(0, 35);
    $hero = [
        'id' => 'cal', 'name' => 'Cal', 'profileId' => 'cal', 'combatTeam' => 'ally', 'team' => 'ally',
        'column' => 1, 'row' => 1, 'width' => 1, 'height' => 1, 'levelId' => 'level-0',
        'hp' => ['current' => '150', 'max' => '150'], 'tempStamina' => $initial,
    ];
    $store->migrateLegacyPlacements(['placements' => ['scene' => [$hero]]]);
    $token = static fn () => $store->getSnapshot()['state']['placements']['scene']['cal'];
    $n = 0;
    $command = static function (string $type, array $payload) use ($store, &$n): array {
        return [
            'operationId' => 'mixed-undo-' . (++$n), 'sceneId' => 'scene', 'type' => $type,
            'baseRevision' => $store->getSnapshot()['revision'], 'payload' => $payload,
        ];
    };
    $store->acceptCombatCommand($command('combat.start', [
        'startingTeam' => 'ally', 'encounterId' => 'enc-undo',
        'combat' => ['active' => true, 'malice' => 0, 'groups' => [], 'lastEffects' => []],
    ]), 'GM', true);
    $store->acceptCombatCommand($command('turn.start', ['combatantId' => 'cal', 'holderName' => 'Cal']), 'GM', true);

    $hits = [];
    $count = mt_rand(4, 12);
    for ($i = 0; $i < $count; $i++) {
        $id = "action-$trial-$i";
        $actor = mt_rand(0, 1) ? 'GM' : 'cal';
        $hits[$id] = [$actor, mt_rand(1, 14)];
        [$hp, $temp, $latest] = replayTestHits($hits, $initial);
        $damage = ['hp' => ['current' => (string) $hp, 'max' => '150']];
        if ($temp !== (int) ($token()['tempStamina'] ?? 0)) {
            $damage['tempStamina'] = $temp ?: null;
        }
        $ready = [
            'readyTriggerPayloads' => ['guard' => $latest], 'hasReadyTrigger' => true,
            'readyTriggerAbilities' => ['guard'], 'readyTriggerSources' => ['guard' => 'gob'],
            'triggerMarkRound' => 1, 'triggerMarkCombatantId' => 'cal',
        ];
        foreach ([$damage, $ready] as $fields) {
            $op = $command('placement.batch', ['undoGroup' => $id, 'actions' => [[
                'kind' => 'patch', 'sceneId' => 'scene', 'placementId' => 'cal',
                'entityRevision' => $token()['_entityRevision'], 'patch' => $fields,
            ]]]);
            if ($store->acceptPlacementBatch($op, $actor, $actor === 'GM')['status'] !== 'accepted') {
                throw new RuntimeException("Trial $trial failed to set up hit $id");
            }
        }
    }
    while ($hits) {
        $actor = $hits[array_rand($hits)][0];
        $all = mt_rand(0, 3) === 0;
        foreach (array_reverse($hits, true) as $id => [$owner]) {
            if ($owner !== $actor) {
                continue;
            }
            unset($hits[$id]);
            if (!$all) {
                break;
            }
        }
        $reply = $store->undoTurnSteps(['sceneId' => 'scene', 'operationId' => 'undo-op-' . (++$n)], $actor, $all);
        $current = $token();
        $actual = [
            (int) $current['hp']['current'], (int) ($current['tempStamina'] ?? 0),
            $current['readyTriggerPayloads']['guard'] ?? null,
        ];
        if ($reply['status'] !== 'accepted' || $reply['undo']['skipped'] || $actual !== replayTestHits($hits, $initial)) {
            throw new RuntimeException("Trial $trial after operation $n failed to replay the surviving hits for $actor");
        }
    }
}

mt_srand(617974);
for ($trial = 1; $trial <= 60; $trial++) {
    mixedUndoTrial($trial);
}
echo "Mixed damage, reaction offers and selective Undo passed.\n";
