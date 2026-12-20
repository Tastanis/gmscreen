<?php
declare(strict_types=1);
// Turn undo (Brandon, October 2026): during a running turn every change by anyone is kept with what it was before;
// Ctrl+Z takes back your own newest action and what it set off, Ctrl+Shift+Z all of your own (December 3, 2026;
// before that, anyone's). What changed again since is not overwritten. Outside a turn nothing is kept.
require_once __DIR__ . '/../../../lib/SyncV2Store.php';
require_once __DIR__ . '/../../../lib/TurnSheets.php';
function undoCheck(bool $ok, string $message): void { if (!$ok) throw new RuntimeException($message); }

$database = sys_get_temp_dir() . '/vtt-undo-' . bin2hex(random_bytes(6)) . '.sqlite';
$store = new SyncV2Store($database);
try {
    $hero = ['id' => 'cal', 'name' => 'Cal', 'profileId' => 'cal', 'combatTeam' => 'ally', 'team' => 'ally', 'column' => 1, 'row' => 1, 'width' => 1, 'height' => 1, 'levelId' => 'level-0', 'hp' => ['current' => '30', 'max' => '30']];
    $goblin = ['id' => 'gob', 'name' => 'Goblin', 'combatTeam' => 'enemy', 'team' => 'enemy', 'column' => 5, 'row' => 1, 'width' => 1, 'height' => 1, 'levelId' => 'level-0', 'hp' => ['current' => '10', 'max' => '10'], 'conditions' => []];
    $store->migrateLegacyPlacements(['placements' => ['scene' => [$hero, $goblin]]]);
    $n = 0;
    $combat = static function (string $type, array $payload, string $actor = 'GM') use ($store, &$n) {
        return $store->acceptCombatCommand(['operationId' => 'undo-combat-' . (++$n), 'type' => $type, 'baseRevision' => $store->getSnapshot()['revision'], 'sceneId' => 'scene', 'payload' => $payload], $actor, strtoupper($actor) === 'GM');
    };
    $patch = static function (string $id, array $fields, string $actor = 'GM', array $extra = []) use ($store, &$n) {
        $s = $store->getSnapshot();
        return $store->acceptPlacementBatch(['type' => 'placement.batch', 'operationId' => 'undo-patch-' . (++$n), 'baseRevision' => $s['revision'],
            'payload' => ['actions' => [['kind' => 'patch', 'sceneId' => 'scene', 'placementId' => $id, 'entityRevision' => $s['state']['placements']['scene'][$id]['_entityRevision'], 'patch' => $fields]], ...$extra]], $actor, strtoupper($actor) === 'GM');
    };
    $move = static function (string $id, int $column, string $actor) use ($store, &$n) {
        $s = $store->getSnapshot();
        return $store->acceptTokenMove(['type' => 'token.move', 'operationId' => 'undo-move-' . (++$n), 'sceneId' => 'scene', 'entityId' => $id, 'baseRevision' => $s['revision'],
            'entityRevision' => $s['state']['placements']['scene'][$id]['_entityRevision'], 'payload' => ['column' => $column, 'row' => 1, 'movementKind' => 'walk']], $actor, false);
    };
    $token = static fn (string $id) => $store->getSnapshot()['state']['placements']['scene'][$id];
    $undo = static function (string $actor, bool $whole = false) use ($store, &$n) { return $store->undoTurnSteps(['sceneId' => 'scene', 'operationId' => 'undo-op-' . (++$n)], $actor, $whole); };
    $refused = static function (callable $try): ?string { try { $try(); return null; } catch (InvalidArgumentException $error) { return $error->getMessage(); } };

    // Outside a turn nothing is kept.
    $patch('gob', ['hp' => ['current' => '9', 'max' => '10']]);
    undoCheck(str_contains((string) $refused(fn () => $undo('GM')), 'No turn'), 'No turn running: nothing to undo');

    $combat('combat.start', ['startingTeam' => 'ally', 'encounterId' => 'enc-undo', 'combat' => ['active' => true, 'malice' => 0, 'groups' => [], 'lastEffects' => []]]);
    $combat('turn.start', ['combatantId' => 'cal', 'holderName' => 'Cal'], 'GM');
    undoCheck(($store->getSnapshot()['state']['combat']['scene']['activeCombatantId'] ?? null) === 'cal', 'Cal\'s turn runs');

    // One ability use (one group): damage and a condition on the goblin. Then Cal walks (its own action).
    $patch('gob', ['hp' => ['current' => '4', 'max' => '10']], 'cal', ['undoGroup' => 'ug-strike', 'undoLabel' => 'Strike']);
    $patch('gob', ['conditions' => [['name' => 'Prone']]], 'cal', ['undoGroup' => 'ug-strike', 'undoLabel' => 'Strike']);
    $move('cal', 3, 'cal');
    undoCheck($token('cal')['column'] === 3 && $token('gob')['hp']['current'] === '4', 'The turn so far');
    undoCheck($store->undoTurnCount(['sceneId' => 'scene'])['actions'] === 2, 'Two actions to undo');

    // Undo takes back your own actions (Brandon, December 3, 2026: "a player is taking a turn, and while they're
    // taking a turn, I move a bad guy or I add some hit points ... and the player hits undo, it will undo my move").
    undoCheck(str_contains((string) $refused(fn () => $undo('zepha')), 'Nothing of yours'), 'Another player has nothing of their own to undo');
    undoCheck($store->undoTurnCount(['sceneId' => 'scene'], 'zepha')['actions'] === 0 && $store->undoTurnCount(['sceneId' => 'scene'], 'cal')['actions'] === 2, 'Each counts their own');
    // Meanwhile the Director changes the goblin by hand: a point of Stamina back, and Slowed.
    $patch('gob', ['hp' => ['current' => '5', 'max' => '10']]);
    $patch('gob', ['conditions' => [['name' => 'Prone'], ['name' => 'Slowed']]]);

    // Cal's Undo takes back Cal's newest action, the walk: not what the Director did after it.
    $first = $undo('cal');
    undoCheck($first['status'] === 'accepted' && $token('cal')['column'] === 1, 'Undo takes back the walk: ' . json_encode($token('cal')['column']));
    undoCheck(count($first['undo']['steps']) === 1 && $first['undo']['steps'][0]['actorId'] === 'cal' && $first['undo']['touched'] === [], 'Only the walk, and nobody else is touched');
    undoCheck($token('gob')['hp']['current'] === '5' && count($token('gob')['conditions']) === 2, 'The Director\'s changes stand');

    // Next the whole Strike. The goblin was changed again since, so nothing of that is overwritten: the 5 Stamina
    // the Strike took are given back on top of what it has now, and only the Prone it put on comes off.
    $second = $undo('cal');
    undoCheck($token('gob')['hp']['current'] === '10' && $token('gob')['conditions'] === [['name' => 'Slowed']], 'The Strike is undone under the Director\'s changes: ' . json_encode($token('gob')));
    undoCheck($second['undo']['steps'][0]['label'] === 'Strike' && count($second['undo']['steps']) === 2 && $second['undo']['skipped'] === [], 'One step per change, one label');
    $hp = array_values(array_filter($second['undo']['steps'], static fn (array $step): bool => isset($step['before']['hp'])))[0];
    undoCheck($hp['before']['hp']['current'] === '10' && $hp['after']['hp']['current'] === '5', 'Said as it happened: 5 given back');
    $afterStrike = $store->undoHistory(['sceneId' => 'scene']);
    $retained = array_values(array_filter($afterStrike['steps'], static fn($step) => !$step['undone'] && $step['entityId'] === 'gob'));
    undoCheck($retained[0]['before']['hp']['current'] === '9' && $retained[0]['after']['hp']['current'] === '10', 'The remaining point starts at 9, not 4');
    undoCheck(!$retained[1]['before']['conditions'] && $retained[1]['after']['conditions'] === ['Slowed'], 'No phantom Prone in retained History');
    undoCheck(str_contains((string) $refused(fn () => $undo('cal')), 'Nothing of yours'), 'Cal has nothing left');
    // A slow browser must not put an effect or a response back after Undo.
    $snapshot = $store->getSnapshot();
    foreach ([['undoGroup'=>'ug-strike'], ['undoGroup'=>'late-reply', 'undoCause'=>'ug-strike']] as $late) {
        undoCheck(str_contains((string)$refused(fn() => $patch('gob', ['tempStamina'=>7], 'GM', $late)), 'already been undone')
            && $store->getSnapshot() === $snapshot, 'No late resurrection of the Strike');
    }
    // The Director's Undo is the same rule: his own newest (Slowed), then the point of Stamina.
    $undo('GM');
    undoCheck($token('gob')['conditions'] === [] && $token('gob')['hp']['current'] === '10', 'The Director takes Slowed back off');
    $undo('GM');
    undoCheck($token('gob')['hp']['current'] === '9', 'and his point of Stamina: ' . json_encode($token('gob')['hp']));
    undoCheck(str_contains((string) $refused(fn () => $undo('GM')), 'Nothing left'), 'Nothing left to undo');

    // An action takes with it what it set off: "if they undo their action, it should undo the triggered action".
    $patch('gob', ['hp' => ['current' => '6', 'max' => '10']], 'cal', ['undoGroup' => 'ug-hit', 'undoLabel' => 'Hit']);
    $patch('cal', ['hp' => ['current' => '25', 'max' => '30']], 'GM', ['undoGroup' => 'ug-back', 'undoLabel' => 'Retaliate', 'undoCause' => 'ug-hit']);
    $patch('gob', ['tempStamina' => 4]);
    $third = $undo('cal');
    undoCheck($token('gob')['hp']['current'] === '9' && $token('cal')['hp']['current'] === '30' && (int) $token('gob')['tempStamina'] === 4, 'The hit and the answer to it go; the Director\'s own change stays');
    undoCheck($third['undo']['touched'] === ['gm' => ['Retaliate']], 'The Director is named as touched: ' . json_encode($third['undo']['touched']));
    $notice = array_values(array_filter(array_map(static fn (array $event) => $event['payload']['undoNotice'] ?? null, $third['events'])))[0] ?? null;
    undoCheck(($notice['by'] ?? '') === 'cal' && ($notice['what'] ?? '') === 'Hit' && ($notice['touched']['gm'] ?? null) === ['Retaliate'], 'and the change says so for his page: ' . json_encode($notice));
    $undo('GM');
    undoCheck(!isset($token('gob')['tempStamina']) || (int) $token('gob')['tempStamina'] === 0, 'The Director undoes his own');
    // The Director can take back the triggered action alone: the hit stands.
    $patch('gob', ['hp' => ['current' => '6', 'max' => '10']], 'cal', ['undoGroup' => 'ug-hit2', 'undoLabel' => 'Hit']);
    // A reaction without a cause is independent. Never guess that the latest change set it off.
    $patch('cal', ['hp' => ['current' => '25', 'max' => '30']], 'GM', ['undoGroup' => 'ug-back2', 'undoLabel' => 'Retaliate', 'undoTriggered' => true]);
    $alone = $undo('GM');
    undoCheck($token('cal')['hp']['current'] === '30' && $token('gob')['hp']['current'] === '6' && $alone['undo']['touched'] === [], 'Only the answer is taken back');
    $patch('cal', ['hp' => ['current' => '25', 'max' => '30']], 'GM', ['undoGroup' => 'ug-back3', 'undoLabel' => 'Retaliate', 'undoTriggered' => true, 'undoCause' => 'ug-hit2']);
    $undo('cal');
    undoCheck($token('cal')['hp']['current'] === '30' && $token('gob')['hp']['current'] === '9', 'It went with the hit it answered');

    // A move is not given back by halves: where the token was moved again since, it is left alone and said so.
    $move('cal', 3, 'cal');
    $patch('cal', ['column' => 7], 'GM', ['undoReplay' => true]);
    $at = $token('cal')['column'];
    $moved = $undo('cal');
    undoCheck($at !== 3 && $token('cal')['column'] === $at && count($moved['undo']['skipped']) === 1 && $moved['undo']['steps'] === [], 'A token moved again since is not put back');
    $patch('cal', ['column' => 1], 'GM', ['undoReplay' => true]);

    // Malice and a hero sheet change belong to the turn too; Ctrl+Shift+Z takes every action of your own.
    $combat('combat.patch', ['patch' => ['maliceDelta' => 3], 'undoGroup' => 'ug-malice']);
    $store->recordSheetUndoStep(['sceneId' => 'scene', 'operationId' => 'sheet-op-1', 'payload' => ['characterId' => 'cal', 'counter' => 'resource', 'delta' => -2, 'characterName' => 'Cal', 'undoGroup' => 'ug-spend', 'undoLabel' => 'Burst']], 'cal');
    $move('cal', 4, 'cal');
    $malice = (int) $store->getSnapshot()['state']['combat']['scene']['malice'];
    $whole = $undo('cal', true);
    $kinds = array_column($whole['undo']['steps'], 'kind');
    undoCheck(!in_array('malice', $kinds, true) && in_array('sheet', $kinds, true) && in_array('placement', $kinds, true), 'All of Cal\'s turn: ' . json_encode($kinds));
    undoCheck((int) $store->getSnapshot()['state']['combat']['scene']['malice'] === $malice && $token('cal')['column'] === 1, 'The walk is put back; the Director\'s Malice stands');
    $undo('GM', true);
    undoCheck((int) $store->getSnapshot()['state']['combat']['scene']['malice'] === $malice - 3, 'The Director\'s whole turn: his Malice');
    undoCheck($store->undoTurnCount(['sceneId' => 'scene'])['actions'] === 0, 'Nothing left in the turn');

    $patch('gob', ['tempStamina' => 5], 'cal', ['undoGroup' => 'manual']);
    $patch('cal', ['tempStamina' => 3], 'GM', ['undoGroup' => 'unknown', 'undoTriggered' => true]);
    $undo('cal');
    undoCheck((int) $token('cal')['tempStamina'] === 3, 'No unverified links to a different action');
    $undo('GM');

    // A replay cannot silently move on to the next action, even if there was no placement change.
    $paid = ['cal' => ['hero' => ['name' => 'Cal', 'surges' => 1, 'resource' => ['value' => 6]]]];
    $book = static function ($operation, $delta, $group, $who = 'cal') use ($store, &$paid) {
        $after = $paid;
        $after['cal']['hero']['surges'] = max(0, $after['cal']['hero']['surges'] + $delta);
        CharacterWriteReceipts::record($after, $operation, $who, 'cal', 'sync-surges', ['delta' => $delta], ['success' => true]);
        $payment = TurnSheets::payment($paid, $after, $operation, json_encode(['sceneId' => 'scene', 'undoGroup' => $group]));
        if ($payment) $store->saveWithSheetStep($payment, $who, static fn() => true);
        $paid = $after;
        return $payment;
    };
    $first = $book('receipt-first', -3, 'clamped');
    undoCheck($first['payload']['delta'] === -1, 'Only the last actual Surge was spent');
    $store->recordSheetUndoStep($first, 'cal');
    undoCheck(!$book('receipt-zero', -3, 'none'), 'Zero change made no undo entry');
    $before = $store->undoTurnCount(['sceneId' => 'scene'], 'cal');
    undoCheck($before['actions'] === 1, 'Only one payment');
    $book('receipt-second', 3, 'next');
    $patch('gob', ['tempStamina' => 6], 'cal', ['undoGroup' => 'next']);
    $request = ['sceneId' => 'scene', 'operationId' => 'undo-retry-01'];
    $stale = $store->undoTurnSteps($request + ['expectedStamp' => $before['stamp']], 'cal', true);
    undoCheck($stale['status'] === 'conflict', 'Revalidate the whole turn after the confirmation');
    $stamp = $store->undoHistory(['sceneId' => 'scene'])['stamp'];
    $request['expectedStamp'] = $stamp;
    $failed = $refused(fn () => $store->undoTurnSteps($request, 'cal', false, null, static function () {
        throw new InvalidArgumentException('fixture rejected refund');
    }));
    undoCheck($failed === 'fixture rejected refund' && $store->undoHistory(['sceneId' => 'scene'])['stamp'] === $stamp
        && (int) $token('gob')['tempStamina'] === 6, 'A rejected refund rolls back the token and journal');
    $settle = static function ($action) use (&$paid) { $paid = TurnSheets::reverse($paid, $action, [], 'cal'); };
    $interrupt = static function (array $action) use ($settle) {
        $settle($action);
        throw new InvalidArgumentException('after sheet write');
    };
    $failed = $refused(fn () => $store->undoTurnSteps($request, 'cal', false, null, $interrupt));
    undoCheck($failed === 'after sheet write' && $paid['cal']['hero']['surges'] === 0
        && $store->historyStamp('scene') === $stamp, 'The refund reached only the sheet');
    $paid['cal']['hero']['surges'] = 7;
    undoCheck($refused(fn () => $store->undoTurnSteps($request, 'cal', false, null, $settle)) !== null
        && $store->historyStamp('scene') === $stamp, 'Verify the written balance when resuming an interrupted undo');
    $paid['cal']['hero']['surges'] = 0;
    $got = $store->undoTurnSteps($request, 'cal', false, null, $settle);
    undoCheck($paid['cal']['hero']['surges'] === 0 && count($got['undo']['steps']) === 2, 'Refund and token changed together');
    $settle($got['undo']);
    $again = (new SyncV2Store($database))->undoTurnSteps($request, 'cal', false, null, $settle);
    undoCheck($again['undo']['replayed'] && !$again['events'] && $store->undoTurnCount(['sceneId' => 'scene'], 'cal')['actions'] === 1, 'Replay after reconnect leaves the earlier payment');
    undoCheck($refused(fn () => $store->undoTurnSteps($request, 'GM', true)) !== null, 'Operation receipt is scoped to the exact actor and request');
    $store->undoTurnSteps(['sceneId' => 'scene', 'operationId' => 'undo-retry-02'], 'cal', false, null, $settle);
    undoCheck($paid['cal']['hero']['surges'] === 1, 'Clamped payment returned one Surge, once');
    undoCheck($refused(fn () => $store->saveWithSheetStep($first, 'cal', static fn () => throw new LogicException('Called write twice'))) !== null,
        'A payment in History cannot run again if the short-lived sheet receipt is gone');
    $book('paid-by-hero', -1, 'own-surge');
    $book('added-by-gm', 2, 'gm-grant', 'GM');
    $paid['cal']['hero']['surges'] = 8; // An unrelated sheet reset is not a second windfall.
    $stamp = $store->historyStamp('scene');
    $undoCost = static fn ($id, $who, $all = false) => $store->undoTurnSteps(['sceneId'=>'scene','operationId'=>$id], $who, $all, null, $settle);
    undoCheck($refused(fn () => $undoCost('undo-refill', 'cal')) !== null && $store->historyStamp('scene') === $stamp
        && $paid['cal']['hero']['surges'] === 8, 'A changed balance refuses a stale refund and leaves the timeline intact');
    $paid['cal']['hero']['surges'] = 2;
    $undoCost('undo-under-gift', 'cal');
    undoCheck($paid['cal']['hero']['surges'] === 3, 'A later independent GM grant stays in place');
    $undoCost('undo-retained-gift', 'GM');
    undoCheck($paid['cal']['hero']['surges'] === 1, 'The rebased grant can still be undone exactly once');
    $book('point-grant', 4, 'hero-gift');
    $book('point-spend', -5, 'gm-spends', 'GM');
    $book('point-refill', 7, 'gm-refills', 'GM');
    undoCheck($refused(fn () => $undoCost('undo-used-up', 'cal')) !== null, 'An intermediate spend cannot go below the floor');
    $undoCost('undo-gm-spending', 'GM', true);
    $undoCost('undo-initial-grant', 'cal');
    undoCheck($paid['cal']['hero']['surges'] === 1, 'Undoing the dependent payments first restores the original balance');
    $wrong = $refused(fn () => $store->undoTurnSteps(['sceneId' => 'scene', 'operationId' => 'undo-obsolete'], 'GM', true, 9999999));
    undoCheck(str_contains((string) $wrong, 'no longer available'), 'Expired boundary rejected');
    for ($i = 0; $i < 501; $i++) $store->recordSheetUndoStep(['sceneId' => 'scene', 'operationId' => 'long-' . $i,
        'payload' => ['characterId' => 'cal', 'counter' => 'resource', 'delta' => 1]], 'cal');
    undoCheck(count($undo('cal', true)['undo']['steps']) === 501, 'No hidden 500-step truncation');

    // An unrecorded sheet correction cannot be mistaken for another reversible hit.
    $patch('cal', ['hp'=>['current'=>'19','max'=>'30']], 'cal', ['undoGroup'=>'prior-before-edit']);
    $patch('cal', ['hp'=>['current'=>'24','max'=>'30']], 'GM', ['undoReplay'=>true]);
    $stamp = $store->historyStamp('scene');
    undoCheck($refused(fn () => $undo('cal')) !== null && $store->historyStamp('scene') === $stamp && $token('cal')['hp']['current'] === '24', 'Cannot add an unverified refund to a manual total');
    $patch('cal', ['hp'=>['current'=>'19','max'=>'30']], 'GM', ['undoReplay'=>true]);
    $patch('cal', ['hp'=>['current'=>'30','max'=>'30']], 'GM', ['undoGroup'=>'capped-heal']);
    undoCheck($refused(fn () => $undo('cal')) !== null, 'A capped heal cannot be replayed reliably');
    $undo('GM');
    $undo('cal');

    // Older damage spent temporary points, then another player dealt 4. The 4 moves to the
    // temporary pool on Undo and remains independently reversible, including its History totals.
    $patch('cal', ['hp'=>['current'=>'20','max'=>'30'], 'tempStamina'=>8], 'GM', ['undoReplay'=>true]);
    $patch('cal', ['hp'=>['current'=>'17','max'=>'30'], 'tempStamina'=>0], 'cal', ['undoGroup'=>'hit-11']);
    $patch('cal', ['hp'=>['current'=>'13','max'=>'30']], 'GM', ['undoGroup'=>'hit-4']);
    $prior = $store->undoHistory(['sceneId'=>'scene']);
    $undo('cal');
    undoCheck($token('cal')['hp']['current'] === '20' && $token('cal')['tempStamina'] === 4, 'The later 4 should come from the original 8 temporary points');
    $fresh = $store->undoHistory(['sceneId'=>'scene','from'=>end($prior['steps'])['id'],'have'=>$prior['stamp']]);
    $last = end($fresh['steps']);
    undoCheck(empty($fresh['part']) && $last['after']['tempStamina'] === 4 && $last['before']['tempStamina'] === 8, 'History refreshes the surviving hit');
    $undo('GM');
    undoCheck($token('cal')['hp']['current'] === '20' && $token('cal')['tempStamina'] === 8, 'The remaining hit can itself be reversed');
    // Both hits also set off a reaction. The second offer now belongs to a hit that spent only temporary points.
    $offer = static fn($id, $amount, $pools) => ['offerId'=>$id, 'popup'=>true, 'undoGroup'=>$id,
        'payload'=>['amount'=>$amount,'damagePools'=>['placementId'=>'cal'] + $pools]];
    $one = $offer('group11', 11, ['regular'=>3, 'temporary'=>8, 'after'=>17, 'tempAfter'=>0]);
    $two = $offer('group4', 4, ['regular'=>4, 'temporary'=>0]);
    $patch('cal', ['hp'=>['current'=>'17','max'=>'30'], 'tempStamina'=>0], 'cal', ['undoGroup'=>'group11']);
    $patch('cal', ['hasReadyTrigger'=>true, 'triggerMarkRound'=>1, 'triggerMarkCombatantId'=>'cal',
        'readyTriggerAbilities'=>['guard'], 'readyTriggerSources'=>['guard'=>'gob'], 'readyTriggerPayloads'=>['guard'=>$one]], 'cal', ['undoGroup'=>'group11']);
    $patch('cal', ['hp'=>['current'=>'13','max'=>'30']], 'GM', ['undoGroup'=>'group4']);
    $patch('cal', ['readyTriggerPayloads'=>['guard'=>$two + ['earlierOffers'=>[$one]]]], 'GM', ['undoGroup'=>'group4']);
    $patch('cal', ['readyTriggerPayloads'=>['guard'=>['popup'=>false] + $two + ['earlierOffers'=>[$one]]]], 'GM', ['undoReplay'=>true]);
    $undo('cal');
    $offer = $token('cal')['readyTriggerPayloads']['guard'];
    undoCheck($offer['offerId'] === 'group4' && !isset($offer['earlierOffers']) && !$offer['popup'], 'Only the second, dismissed offer survives');
    undoCheck($offer['payload']['damagePools'] === ['placementId'=>'cal','regular'=>0,'temporary'=>4,'after'=>20,'tempAfter'=>4], 'The remaining reduction will restore the correct pool');
    $undo('GM');
    undoCheck(empty($token('cal')['hasReadyTrigger']) && empty($token('cal')['readyTriggerPayloads']) && $token('cal')['tempStamina'] === 8, 'The second undo removes the offer and restores the original pool');
    $patch('cal', ['tempStamina'=>2], 'cal', ['undoGroup'=>'absorbed']);
    $patch('cal', ['tempStamina'=>0, 'hp'=>['current'=>'17','max'=>'30']], 'GM', ['undoGroup'=>'overflow']);
    $undo('cal');
    undoCheck($token('cal')['hp']['current'] === '20' && $token('cal')['tempStamina'] === 3, 'Fully absorbed hit reversed under later spillover');
    $undo('GM');
    $patch('cal', ['tempStamina'=>2], 'cal', ['undoGroup'=>'again']);
    $patch('cal', ['tempStamina'=>12], 'GM', ['undoGroup'=>'replace-temp']);
    $stamp = $store->historyStamp('scene');
    undoCheck($refused(fn () => $undo('cal')) !== null && $store->historyStamp('scene') === $stamp && $token('cal')['tempStamina'] === 12, 'Never guess after a replacement grant');
    $undo('GM');
    $undo('cal');
    $patch('cal', ['tempStamina'=>1], 'cal', ['undoGroup'=>'missed']);
    $store->recordSheetUndoStep(['sceneId'=>'scene','operationId'=>'original-payment','payload'=>['characterId'=>'cal','counter'=>'resource','delta'=>-2,'balance'=>4,'undoGroup'=>'missed']], 'cal');
    $patch('cal', ['tempStamina'=>12], 'GM', ['undoReplay'=>true]);
    undoCheck($refused(fn () => $undo('cal')) !== null, 'A payment is never undone on its own after an ambiguous effect');

    // No token on either route. One spend and its healing travel together, even after a retry.
    $side = ['frunkle'=>['hero'=>['vitals'=>['currentStamina'=>17,'staminaMax'=>30,'tempStamina'=>5,
        'currentRecoveries'=>4,'recoveryValue'=>10]]]];
    $sheetChange = static function (string $operation, array $next) use ($store, &$side): void {
        $changed = ['frunkle'=>$next] + $side;
        CharacterWriteReceipts::record($changed, $operation, 'frunkle', 'frunkle', 'sync-vitals', [], ['success'=>true]);
        $tag = TurnSheets::payment($side, $changed, $operation, json_encode(['sceneId'=>'scene']));
        $store->saveWithSheetStep($tag, 'frunkle', static fn() => true);
        $side = $changed;
    };
    $refund = static function (array $steps, array $was, array $now) use ($store, &$side): void {
        $pools = TurnSheets::changedPools($store, $steps, $was, $now);
        $side = TurnSheets::reverse($side, $steps, $pools, 'frunkle');
    };
    $takeBack = static fn ($id, $all = false) => $store->undoTurnSteps(['sceneId'=>'scene','operationId'=>$id], 'frunkle', $all, null, $refund);
    $sideVitals = static function () use (&$side) {
        return [TurnSheets::sheetPool($side['frunkle']), $side['frunkle']['hero']['vitals']['currentRecoveries']];
    };
    $sheetChange('offboard-healing', SheetChanges::useRecovery($side['frunkle'])['sheet']);
    undoCheck($sideVitals() === [[27,30,5],3], 'Off-map healing and cost saved');
    $side['frunkle']['hero']['vitals']['currentStamina'] = 26;
    $stamp = $store->historyStamp('scene');
    undoCheck($refused(fn () => $takeBack('offboard-conflict')) !== null && $store->historyStamp('scene') === $stamp
        && $sideVitals() === [[26,30,5],3], 'An unrelated sheet edit prevents a free refund');
    $side['frunkle']['hero']['vitals']['currentStamina'] = 27;
    $sheetChange('offboard-damage', SheetChanges::damage($side['frunkle'], 11));
    undoCheck($sideVitals() === [[21,30,0],3], 'Off-map damage consumes temp first');
    $takeBack('offboard-undo', true);
    $takeBack('offboard-undo', true);
    undoCheck($sideVitals() === [[17,30,5],4], 'Entire off-board sequence reverses exactly once, restoring both pools');
    $sheetChange('offboard-grant', SheetChanges::gainTemp($side['frunkle'], 12));
    $takeBack('offboard-temp');
    undoCheck($sideVitals() === [[17,30,5],4], 'A sheet-only temp grant can also be undone');

    // The turn ends: what follows is not kept.
    $combat('turn.complete', ['combatantId' => 'cal'], 'GM');
    $patch('gob', ['hp' => ['current' => '1', 'max' => '10']]);
    undoCheck(str_contains((string) $refused(fn () => $undo('GM')), 'No turn'), 'After the turn: nothing kept');
    echo "Turn undo journal: your own step and whole turn, what it set off, changed-since, Malice, sheet, outside a turn passed.\n";
} finally {
    unset($combat, $patch, $move, $token, $undo, $book, $sheetChange, $takeBack, $refund, $undoCost, $store);
    gc_collect_cycles();
    foreach ([$database, $database . '-wal', $database . '-shm'] as $file) if (is_file($file)) unlink($file);
}
