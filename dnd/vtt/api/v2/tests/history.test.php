<?php
declare(strict_types=1);
// History (Brandon, December 2, 2026): "shows every single thing that has been done along with its calculation ...
// lay it out according to turns and rounds ... clicking on something from the history ... can revert the game to
// that point in time. It will store the current round and the entire previous round. It will delete anything older
// than that. Whatever system or save thing you use it has to make sure it can't pile up infinitely".
require_once __DIR__ . '/../../../lib/SyncV2Store.php';
function historyCheck(bool $ok, string $message): void { if (!$ok) throw new RuntimeException($message); }

$database = sys_get_temp_dir() . '/vtt-history-' . bin2hex(random_bytes(6)) . '.sqlite';
$store = new SyncV2Store($database);
try {
    $hero = ['id' => 'cal', 'name' => 'Cal', 'profileId' => 'cal', 'combatTeam' => 'ally', 'team' => 'ally', 'column' => 1, 'row' => 1, 'width' => 1, 'height' => 1, 'levelId' => 'level-0', 'hp' => ['current' => '30', 'max' => '30'], 'conditions' => []];
    $goblin = ['id' => 'gob', 'name' => 'Goblin', 'combatTeam' => 'enemy', 'team' => 'enemy', 'column' => 5, 'row' => 1, 'width' => 1, 'height' => 1, 'levelId' => 'level-0', 'hp' => ['current' => '10', 'max' => '10'], 'conditions' => []];
    $store->migrateLegacyPlacements(['placements' => ['scene' => [$hero, $goblin]]]);
    $n = 0;
    $combat = static function (string $type, array $payload = [], string $actor = 'GM') use ($store, &$n) {
        return $store->acceptCombatCommand(['operationId' => 'hist-combat-' . (++$n), 'type' => $type, 'baseRevision' => $store->getSnapshot()['revision'], 'sceneId' => 'scene', 'payload' => $payload], $actor, strtoupper($actor) === 'GM');
    };
    $patch = static function (string $id, array $fields, string $actor = 'GM', array $extra = []) use ($store, &$n) {
        $s = $store->getSnapshot();
        return $store->acceptPlacementBatch(['type' => 'placement.batch', 'operationId' => 'hist-patch-' . (++$n), 'baseRevision' => $s['revision'],
            'payload' => ['actions' => [['kind' => 'patch', 'sceneId' => 'scene', 'placementId' => $id, 'entityRevision' => $s['state']['placements']['scene'][$id]['_entityRevision'], 'patch' => $fields]], ...$extra]], $actor, true);
    };
    $token = static fn (string $id) => $store->getSnapshot()['state']['placements']['scene'][$id];
    $fight = static fn () => $store->getSnapshot()['state']['combat']['scene'];
    $history = static fn (string $have = '') => $store->undoHistory(['sceneId' => 'scene', 'have' => $have]);
    $refused = static function (callable $try): ?string { try { $try(); return null; } catch (InvalidArgumentException $error) { return $error->getMessage(); } };

    // Out of a fight nothing is kept.
    $patch('gob', ['hp' => ['current' => '9', 'max' => '10']]);
    historyCheck($history()['steps'] === [], 'Out of a fight: no history');
    $patch('gob', ['hp' => ['current' => '10', 'max' => '10']]);

    $combat('combat.start', ['startingTeam' => 'ally', 'encounterId' => 'enc-hist', 'combat' => ['active' => true, 'malice' => 0, 'groups' => [], 'lastEffects' => []]]);
    $combat('turn.start', ['combatantId' => 'cal', 'holderName' => 'Cal']);
    // Ctrl+Z takes back what was done in a turn, never the turn beginning.
    historyCheck(str_contains((string) $refused(fn () => $store->undoTurnSteps(['sceneId' => 'scene', 'operationId' => 'hist-undo-' . (++$n)], 'GM', false)), 'Nothing left'), 'A turn that has only begun has nothing for Ctrl+Z');
    historyCheck($store->undoTurnCount(['sceneId' => 'scene'])['actions'] === 0, 'The turn beginning is not counted as an action');

    // Cal's Strike: the roll and the sum behind the damage are kept with it.
    $patch('gob', ['hp' => ['current' => '2', 'max' => '10']], 'cal', ['undoGroup' => 'ug-strike', 'undoLabel' => 'Strike', 'undoRoll' => '2d10 4+7 +2 Might = 13 · Tier 2', 'undoNote' => '5 fire +3 weakness = 8']);
    $patch('gob', ['conditions' => [['name' => 'Prone', 'payload' => ['long' => str_repeat('x', 400)]]]], 'cal', ['undoGroup' => 'ug-strike', 'undoLabel' => 'Strike', 'undoRoll' => '2d10 4+7 +2 Might = 13 · Tier 2']);
    $combat('turn.complete', ['combatantId' => 'cal']);
    // One save for two tokens: each change has its own sum.
    $s = $store->getSnapshot();
    $store->acceptPlacementBatch(['type' => 'placement.batch', 'operationId' => 'hist-patch-' . (++$n), 'baseRevision' => $s['revision'], 'payload' => ['undoNotes' => ['cal' => '3 cold', 'gob' => '1 fire'], 'undoGroup' => 'ug-blast', 'undoLabel' => 'Blast', 'actions' => [
        ['kind' => 'patch', 'sceneId' => 'scene', 'placementId' => 'cal', 'entityRevision' => $s['state']['placements']['scene']['cal']['_entityRevision'], 'patch' => ['hp' => ['current' => '27', 'max' => '30']]],
        ['kind' => 'patch', 'sceneId' => 'scene', 'placementId' => 'gob', 'entityRevision' => $s['state']['placements']['scene']['gob']['_entityRevision'], 'patch' => ['hp' => ['current' => '1', 'max' => '10']]],
    ]]], 'GM', true);
    $blast = array_column(array_values(array_filter($history()['steps'], static fn (array $step): bool => $step['label'] === 'Blast')), 'note', 'entityId');
    historyCheck($blast === ['cal' => '3 cold', 'gob' => '1 fire'], 'Each token\'s change keeps its own sum: ' . json_encode($blast));
    // Taken back from the history (the Blast and nothing else: it is the newest thing).
    $blastFrom = min(array_column(array_values(array_filter($history()['steps'], static fn (array $step): bool => $step['label'] === 'Blast')), 'id'));
    $store->undoTurnSteps(['sceneId' => 'scene', 'operationId' => 'hist-back-' . (++$n)], 'GM', true, $blastFrom);
    historyCheck($token('cal')['hp']['current'] === '30' && $token('gob')['hp']['current'] === '2', 'The Blast is taken back');
    // Between turns is kept too.
    $patch('cal', ['hp' => ['current' => '28', 'max' => '30']], 'GM', ['undoNote' => 'by hand: 2']);
    $combat('turn.start', ['combatantId' => 'gob', 'holderName' => 'GM']);
    $patch('cal', ['hp' => ['current' => '20', 'max' => '30']], 'GM', ['undoGroup' => 'ug-bite', 'undoLabel' => 'Bite']);
    // A page that says which step it has up to is sent only the newer ones, with the oldest kept and which are undone.
    $whole = $history();
    $ids = array_column($whole['steps'], 'id');
    $part = $store->undoHistory(['sceneId' => 'scene', 'have' => 'an older stamp', 'from' => $ids[2]]);
    historyCheck(($part['part'] ?? false) === true && array_column($part['steps'], 'id') === array_slice($ids, 3), 'Asked from a step: only the newer steps are sent');
    historyCheck($part['oldest'] === $ids[0] && $part['stamp'] === $whole['stamp'], 'With the oldest step kept and the same stamp');
    historyCheck($part['undone'] === array_values(array_column(array_filter($whole['steps'], static fn (array $step): bool => $step['undone']), 'id')) && $part['undone'] !== [], 'And which steps are undone: ' . json_encode($part['undone']));
    historyCheck(($store->undoHistory(['sceneId' => 'scene', 'have' => $whole['stamp'], 'from' => $ids[2]])['same'] ?? false) === true, 'Nothing new: nothing is sent');
    $combat('turn.complete', ['combatantId' => 'gob']);
    $maliceBeforeRound = (int) $fight()['malice'];
    $combat('round.advance', ['expectedRound' => 1]);
    historyCheck((int) $fight()['round'] === 2 && (int) $fight()['malice'] > $maliceBeforeRound, 'Round 2 has begun and brought Malice');
    $combat('turn.start', ['combatantId' => 'cal', 'holderName' => 'Cal']);
    $patch('gob', ['hp' => ['current' => '1', 'max' => '10']], 'cal', ['undoGroup' => 'ug-jab', 'undoLabel' => 'Jab']);

    $read = $history();
    $steps = array_values(array_filter($read['steps'], static fn (array $step): bool => !$step['undone']));
    $by = static fn (string $label) => array_values(array_filter($steps, static fn (array $step): bool => $step['label'] === $label));
    $kinds = array_count_values(array_column($steps, 'kind'));
    historyCheck(($kinds['combat'] ?? 0) === 6 && ($kinds['placement'] ?? 0) === 5, 'Turn and round changes are steps beside the tokens\' changes: ' . json_encode($kinds));
    $strike = $by('Strike');
    historyCheck(count($strike) === 2 && $strike[0]['roll'] === '2d10 4+7 +2 Might = 13 · Tier 2' && $strike[0]['note'] === '5 fire +3 weakness = 8', 'The roll and the sum are kept: ' . json_encode($strike[0]));
    historyCheck($strike[0]['round'] === 1 && $strike[0]['combatantId'] === 'cal' && $by('Jab')[0]['round'] === 2 && $by('Bite')[0]['combatantId'] === 'gob', 'Each step says its round and whose turn');
    historyCheck($strike[1]['after']['conditions'] === ['Prone'], 'A condition is sent by name, not whole: ' . json_encode($strike[1]['after']));
    $between = array_values(array_filter($steps, static fn (array $step): bool => $step['note'] === 'by hand: 2'));
    historyCheck(count($between) === 1 && $between[0]['combatantId'] === '' && $between[0]['round'] === 1, 'Between turns is kept, under no one\'s turn');
    $advance = array_values(array_filter($steps, static fn (array $step): bool => ($step['after']['type'] ?? '') === 'round.advance'))[0];
    historyCheck($advance['round'] === 2 && $advance['after']['maliceGain'] === (int) $fight()['malice'] - $maliceBeforeRound && $advance['after']['heroes'] === 1, 'The round beginning says the Malice it brought: ' . json_encode($advance['after']));
    historyCheck($read['now']['round'] === 2 && $read['now']['combatant'] === 'cal' && $read['now']['turnKey'] === $by('Jab')[0]['turnKey'], 'What is running now is said, so the window knows what to open');
    // Nothing new: nothing is sent again.
    $again = $history($read['stamp']);
    historyCheck($again['same'] === true && !isset($again['steps']), 'An unchanged history is not sent twice');

    // A page may not send the restore itself.
    historyCheck($refused(fn () => $combat('combat.restore', ['fields' => ['round' => 1], 'undoReplay' => true])) !== null, 'combat.restore is an undo\'s, never a page\'s');

    // Back to before the goblin's turn: its Bite, the round that followed, Cal's second turn and the Jab all go.
    $gobTurn = array_values(array_filter($steps, static fn (array $step): bool => ($step['after']['type'] ?? '') === 'turn.start' && ($step['after']['combatantId'] ?? '') === 'gob'))[0];
    $back = $store->undoTurnSteps(['sceneId' => 'scene', 'operationId' => 'hist-back-' . (++$n)], 'GM', true, $gobTurn['id']);
    historyCheck($back['status'] === 'accepted', 'Going back is accepted');
    $now = $fight();
    historyCheck((int) $now['round'] === 1 && $now['activeCombatantId'] === null && $now['completedCombatantIds'] === ['cal'], 'Round 1 again, no turn running, Cal has acted: ' . json_encode([$now['round'], $now['activeCombatantId'], $now['completedCombatantIds']]));
    historyCheck((int) $now['malice'] === $maliceBeforeRound, 'The Malice the round brought went with it: ' . $now['malice'] . ' / ' . $maliceBeforeRound);
    historyCheck($token('cal')['hp']['current'] === '28' && $token('gob')['hp']['current'] === '2', 'The Bite and the Jab are undone; the Strike and the fix between turns stand: ' . json_encode([$token('cal')['hp'], $token('gob')['hp']]));
    $left = array_values(array_filter($history()['steps'], static fn (array $step): bool => !$step['undone']));
    historyCheck(max(array_column($left, 'id')) < $gobTurn['id'], 'Nothing from that point on still stands');
    // The fight goes on from there, and its turn is the same turn for Ctrl+Z.
    $combat('turn.start', ['combatantId' => 'gob', 'holderName' => 'GM']);
    $patch('cal', ['hp' => ['current' => '25', 'max' => '30']], 'GM', ['undoGroup' => 'ug-bite-2', 'undoLabel' => 'Bite']);
    $store->undoTurnSteps(['sceneId' => 'scene', 'operationId' => 'hist-undo-' . (++$n)], 'GM', false);
    historyCheck($token('cal')['hp']['current'] === '28', 'Ctrl+Z still undoes the running turn\'s newest action');
    $combat('turn.complete', ['combatantId' => 'gob']);
    // A change made in a turn, saved just after that turn ended, is filed in that turn (the page shows a change at
    // once and saves it behind); one naming a turn that never was is filed where the fight stands.
    $patch('cal', ['hp' => ['current' => '27', 'max' => '30']], 'GM', ['undoLabel' => 'Late bite', 'undoGroup' => 'ug-late', 'undoTurn' => ['round' => 1, 'combatantId' => 'gob']]);
    $patch('cal', ['hp' => ['current' => '26', 'max' => '30']], 'GM', ['undoLabel' => 'No such turn', 'undoGroup' => 'ug-none', 'undoTurn' => ['round' => 1, 'combatantId' => 'nobody']]);
    $patch('gob', ['tempStamina' => 4], 'GM', ['undoGroup'=>'ug-late', 'undoLabel'=>'Late follow-up']);
    $filed = array_column(array_filter($history()['steps'], static fn (array $step): bool => !$step['undone']), null, 'label');
    $gobEnd = array_values(array_filter($history()['steps'], static fn (array $step): bool => !$step['undone'] && ($step['after']['type'] ?? '') === 'turn.complete' && $step['combatantId'] === 'gob'));
    historyCheck(($filed['Late bite']['combatantId'] ?? null) === 'gob' && $filed['Late bite']['turnKey'] === end($gobEnd)['turnKey'], 'A change made in a turn and saved just after it ended is filed in that turn');
    historyCheck(($filed['No such turn']['combatantId'] ?? null) === '', 'A change naming a turn that never was is filed where the fight stands');
    historyCheck($filed['Late follow-up']['turnKey'] === $filed['Late bite']['turnKey'], 'A later effect in the same group remains on that turn');
    $patch('cal', ['hp' => ['current' => '28', 'max' => '30']], 'GM');

    // Only this round and the one before it are kept.
    $combat('round.advance', ['expectedRound' => 1]);
    $patch('gob', ['hp' => ['current' => '3', 'max' => '10']], 'GM', ['undoLabel' => 'In round 2']);
    historyCheck(in_array(1, array_column($history()['steps'], 'round'), true), 'In round 2, round 1 is still kept');
    $combat('round.advance', ['expectedRound' => 2]);
    $rounds = array_values(array_unique(array_column($history()['steps'], 'round')));
    sort($rounds);
    historyCheck($rounds === [2, 3], 'In round 3, round 1 is gone: ' . json_encode($rounds));
    // A new fight keeps nothing of the last.
    $combat('combat.end', []);
    $combat('combat.start', ['startingTeam' => 'ally', 'encounterId' => 'enc-next', 'combat' => ['active' => true, 'malice' => 0, 'groups' => [], 'lastEffects' => []]]);
    historyCheck($history()['steps'] === [], 'A new fight starts with an empty history');

    // A token taken off the map during a fight (a dropped minion, a body cleared away) comes back whole when the
    // fight goes back past it, and one put on the map goes (Brandon, December 3, 2026: "did you test groups of like
    // minions ... to make sure they all pop back correctly when you go back in the history?").
    $batch = static function (array $actions) use ($store, &$n) {
        $s = $store->getSnapshot();
        return $store->acceptPlacementBatch(['type' => 'placement.batch', 'operationId' => 'hist-token-' . (++$n), 'baseRevision' => $s['revision'], 'payload' => ['actions' => $actions]], 'GM', true);
    };
    $combat('turn.start', ['combatantId' => 'cal', 'holderName' => 'Cal']);
    $gobWas = $token('gob');
    $patch('gob', ['hp' => ['current' => '0', 'max' => '10']], 'cal', ['undoGroup' => 'ug-kill', 'undoLabel' => 'Killing blow']);
    $batch([['kind' => 'remove', 'sceneId' => 'scene', 'placementId' => 'gob', 'entityRevision' => $token('gob')['_entityRevision']]]);
    historyCheck(!isset($store->getSnapshot()['state']['placements']['scene']['gob']), 'The goblin is off the map');
    $batch([['kind' => 'add', 'sceneId' => 'scene', 'placementId' => 'imp', 'placement' => [...$goblin, 'id' => 'imp', 'name' => 'Imp', 'hidden' => true]]]);
    $patch('imp', ['hp' => ['current' => '4', 'max' => '10']], 'GM');
    $tokenSteps = array_values(array_filter($history()['steps'], static fn (array $step): bool => $step['kind'] === 'token'));
    historyCheck(array_map(static fn (array $step): array => [$step['after']['name'], $step['after']['change'], $step['unseen'] ?? false], $tokenSteps) === [['Goblin', 'removed', false], ['Imp', 'added', true]],
        'Taking a token off and putting one on are steps, by name, and a hidden one is marked: ' . json_encode($tokenSteps));
    historyCheck(!array_key_exists('placement', $tokenSteps[0]['before']) || $tokenSteps[0]['before']['placement'] === null, 'The whole token is not sent with the list');
    // Ctrl+Z takes the newest action back (the Imp's hit), then the Imp itself.
    $store->undoTurnSteps(['sceneId' => 'scene', 'operationId' => 'hist-undo-' . (++$n)], 'GM', false);
    $store->undoTurnSteps(['sceneId' => 'scene', 'operationId' => 'hist-undo-' . (++$n)], 'GM', false);
    historyCheck(!isset($store->getSnapshot()['state']['placements']['scene']['imp']), 'Ctrl+Z on a token put on the map takes it off');
    $batch([['kind' => 'add', 'sceneId' => 'scene', 'placementId' => 'imp', 'placement' => [...$goblin, 'id' => 'imp', 'name' => 'Imp']]]);
    $patch('imp', ['hp' => ['current' => '4', 'max' => '10']], 'GM');
    // Back to before the killing blow: the goblin is back as it was, the Imp and what was done to it are gone.
    $blow = array_values(array_filter($history()['steps'], static fn (array $step): bool => $step['label'] === 'Killing blow'))[0];
    $back = $store->undoTurnSteps(['sceneId' => 'scene', 'operationId' => 'hist-back-' . (++$n)], 'GM', true, $blow['id']);
    historyCheck($back['status'] === 'accepted' && $back['undo']['skipped'] === [], 'Going back past both is accepted, nothing skipped: ' . json_encode(array_column($back['undo']['skipped'], 'reason')));
    $gobNow = $store->getSnapshot()['state']['placements']['scene']['gob'] ?? null;
    historyCheck(is_array($gobNow) && $gobNow['hp'] === $gobWas['hp'] && $gobNow['column'] === $gobWas['column'] && $gobNow['name'] === 'Goblin', 'The goblin is back, with the Stamina it had before the blow: ' . json_encode($gobNow['hp'] ?? null));
    historyCheck($gobNow['_entityRevision'] > $gobWas['_entityRevision'] + 1, 'and newer than it left, so no page takes it for an old copy');
    historyCheck(!isset($store->getSnapshot()['state']['placements']['scene']['imp']), 'The Imp is gone');
    historyCheck(!array_key_exists('placement', $back['undo']['steps'][0]['before'] ?? []) && !array_filter($back['undo']['steps'], static fn (array $step): bool => isset($step['before']['placement'])), 'The answer to an undo does not carry a whole token');

    // However long a round is made to run, a scene never holds more than MOST steps.
    $pdo = new PDO('sqlite:' . $database);
    $journal = new UndoJournal($pdo, 'cap-world');
    $pdo->exec('BEGIN');
    for ($i = 0; $i < UndoJournal::MOST + 400; $i++) $journal->record('scene', 'e|1|x|1', 'g' . $i, '', 'op' . $i, 'GM', $i, 'placement', 'gob', ['hp' => 1], ['hp' => 2], 1, ['encounter' => 'e', 'round' => 1, 'combatant' => 'x']);
    $pdo->exec('COMMIT');
    $journal->cap('scene');
    $kept = (int) $pdo->query("SELECT COUNT(*) FROM vtt_undo_steps WHERE world_id = 'cap-world'")->fetchColumn();
    historyCheck($kept === UndoJournal::MOST, 'Never more than MOST steps in a scene: ' . $kept);
    $journal->record('scene', 'e|1|x|1', 'g400', '', 'tail', 'GM', 3500, 'placement', 'gob', ['hp'=>2], ['hp'=>3], 1);
    historyCheck(!$journal->actionFacts('scene', 'g400'), 'Never retain a detached suffix of an evicted action');
    foreach (['live','closed','removed'] as $scene) $journal->record($scene, 'e|1|x|1', 'long-pause', '', 'paused', 'GM', 1, 'placement', 'gob', ['hp'=>2], ['hp'=>3], 1);
    $journal->prune(7 * 86400000, ['live'=>['active'=>true], 'closed'=>['active'=>false], 'removed'=>['active'=>true]]);
    $journal->retireScene('removed');
    historyCheck(count($journal->history('live')) === 1 && !$journal->history('closed') && !$journal->history('removed'), 'A week between games must not erase live undo');
    unset($journal, $pdo);

    echo "History: kept by round and turn with its sums, between turns too; back to a point puts turns, rounds and Malice back; two rounds kept, never more than " . UndoJournal::MOST . " steps passed.\n";
} finally {
    unset($store);
    gc_collect_cycles();
    foreach ([$database, $database . '-wal', $database . '-shm'] as $file) if (is_file($file)) @unlink($file);
}
