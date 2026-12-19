<?php
declare(strict_types=1);
// Turn undo (Brandon, October 2026): during a running turn every change by anyone is kept with what it was before;
// Ctrl+Z takes back your own newest action and what it set off, Ctrl+Shift+Z all of your own (December 3, 2026;
// before that, anyone's). What changed again since is not overwritten. Outside a turn nothing is kept.
require_once __DIR__ . '/../../../lib/SyncV2Store.php';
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
    undoCheck(str_contains((string) $refused(fn () => $undo('cal')), 'Nothing of yours'), 'Cal has nothing left');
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
    // A triggered action that cannot say what it answers is taken to answer the newest action of the turn.
    $patch('cal', ['hp' => ['current' => '25', 'max' => '30']], 'GM', ['undoGroup' => 'ug-back2', 'undoLabel' => 'Retaliate', 'undoTriggered' => true]);
    $alone = $undo('GM');
    undoCheck($token('cal')['hp']['current'] === '30' && $token('gob')['hp']['current'] === '6' && $alone['undo']['touched'] === [], 'Only the answer is taken back');
    $patch('cal', ['hp' => ['current' => '25', 'max' => '30']], 'GM', ['undoGroup' => 'ug-back3', 'undoLabel' => 'Retaliate', 'undoTriggered' => true]);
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

    // The turn ends: what follows is not kept.
    $combat('turn.complete', ['combatantId' => 'cal'], 'GM');
    $patch('gob', ['hp' => ['current' => '1', 'max' => '10']]);
    undoCheck(str_contains((string) $refused(fn () => $undo('GM')), 'No turn'), 'After the turn: nothing kept');
    echo "Turn undo journal: your own step and whole turn, what it set off, changed-since, Malice, sheet, outside a turn passed.\n";
} finally {
    unset($combat, $patch, $move, $token, $undo, $store);
    gc_collect_cycles();
    foreach ([$database, $database . '-wal', $database . '-shm'] as $file) if (is_file($file)) unlink($file);
}
