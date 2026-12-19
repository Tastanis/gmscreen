<?php
declare(strict_types=1);
require_once __DIR__ . '/../schedule/party.php';

function checkParty(bool $ok, string $message): void
{
    if (!$ok) throw new RuntimeException($message);
}

$state = [];
checkParty(partySnapshot($state)['clock'] === PARTY_START && !$state, 'No saved time starts at Monday morning without writing.');
checkParty(!partyApply($state, ['action' => 'previous', 'revision' => 0])['success'] && !$state, 'Cannot step before week one.');
foreach (['wednesday', 'not a day', null] as $day) {
    checkParty(!partyApply($state, ['action' => 'set', 'revision' => 0, 'day' => $day, 'week' => 1, 'block' => 'block1'])['success'], 'Invalid day accepted.');
}
foreach (['block5', 3, null] as $block) {
    checkParty(!partyApply($state, ['action' => 'set', 'revision' => 0, 'day' => 'thursday', 'week' => 2, 'block' => $block])['success'], 'Invalid block accepted.');
}
$sequence = [];
foreach (['monday', 'tuesday', 'thursday', 'friday', 'saturday', 'sunday'] as $day) {
    foreach (['block1', 'block2', 'block3', 'block4'] as $block) {
        $sequence[] = [1, $day, $block];
    }
}
$sequence[] = [2, 'monday', 'block1'];
foreach ([['tuesday', 'thursday', 4], ['sunday', 'monday', 5]] as [$from, $to, $expectedWeek]) {
    foreach (SCHEDULE_BLOCKS as $block) {
        $trial = ['clock' => ['week' => 4, 'day' => $from, 'block' => $block, 'revision' => 8]];
        $result = partyApply($trial, ['action' => 'nextDay', 'revision' => 8]);
        checkParty($result['success'] && $trial['clock'] === [
            'week' => $expectedWeek, 'day' => $to, 'block' => 'block1', 'revision' => 9,
        ], 'Next day must move to the next school morning from any block.');
        checkParty(partyApply($trial, ['action' => 'nextDay', 'revision' => 8])['conflict'], 'Repeated day advance not rejected.');
    }
}
checkParty(array_keys(PARTY_ICONS) === SCHEDULE_BLOCKS && count(array_unique(PARTY_ICONS)) === 4, 'Each phase has a distinct icon.');
foreach (['next' => $sequence, 'previous' => array_reverse($sequence)] as $action => $times) {
    foreach ($times as $index => [$week, $day, $block]) {
        $clock = partyClock($state);
        checkParty([$clock['week'], $clock['day'], $clock['block']] === [$week, $day, $block], 'Incorrect six-day rollover.');
        if ($index === count($times) - 1) break;
        $command = ['action' => $action, 'revision' => $clock['revision']];
        checkParty(partyApply($state, $command)['success'], 'Cannot move time.');
        checkParty(partyApply($state, $command)['conflict'], 'A second GM screen can move the same block twice.');
    }
}

$set = ['action' => 'set', 'revision' => 48, 'week' => 21, 'day' => 'tuesday', 'block' => 'block3'];
checkParty(partyApply($state, $set)['success'] && $state['clock']['revision'] === 49, 'Explicit jump did not set the evening half block.');
$set['revision']++;
checkParty(partyApply($state, $set)['unchanged'], 'Repeated jump writes again.');
$before = $state;
foreach (['Players', 'Monster Creator', 'Other NPCs', 'Submitted PCs', 'Arcane Construction', 'scene-tools', 'sheet-cal', 'https://example.invalid', ['map']] as $target) {
    checkParty(!partyApply($state, ['action' => 'open', 'target' => $target])['success'] && $state === $before, 'Unexpected window accepted.');
}
foreach (['map', 'Schedule', 'sheet', 'Schedule'] as $target) {
    checkParty(partyApply($state, ['action' => 'open', 'target' => $target, 'hero' => 'cal', 'url' => 'ignore'])['success'], 'Could not open a public window.');
}
checkParty($state['clock'] === $before['clock'], 'Opening a window changes the clock.');
checkParty(!partySnapshot($state)['windows'], 'Opening a new Table replays a prior request.');
checkParty(partySnapshot($state, 2)['windows'] === [
    ['sequence' => 3, 'target' => 'sheet'], ['sequence' => 4, 'target' => 'Schedule'],
], 'Each player must receive only the window names after their cursor.');
checkParty(!partySnapshot($state, 4)['windows'], 'A delivered window was replayed.');
$state['windows'][3]['time'] = time() - PARTY_WINDOW_TTL - 1;
checkParty(!partySnapshot($state, 3)['windows'], 'Old window requests must expire.');
for ($i = 0; $i < 40; $i++) partyApply($state, ['action' => 'open', 'target' => 'dice']);
checkParty(count($state['windows']) === 32 && $state['sequence'] === 44, 'The request queue must stay bounded.');

$dir = sys_get_temp_dir() . '/party-time-' . bin2hex(random_bytes(8));
try {
    scheduleEnsureDirectory($dir);
    $file = $dir . '/schedules.json';
    $plans = ['cal' => [2 => ['monday' => ['block3' => 'Text']]], '_current_week' => ['GM' => 2]];
    AtomicJsonFile::write($file, $plans);
    $move = static function (&$data) { return partyApply($data, ['action' => 'next', 'revision' => 0]); };
    checkParty(scheduleTransaction('party', $move, $dir)['success'], 'Clock write failed.');
    checkParty(scheduleTransaction('party', $move, $dir)['conflict'], 'Stale clock change accepted.');
    checkParty(partyClock(scheduleRead($dir . '/party.json'))['block'] === 'block2', 'Clock did not persist.');
    checkParty(scheduleRead($file) === $plans, 'Saved plans or browsing preferences changed.');
    file_put_contents($dir . '/party.json', '{"clock":{"day":"bad"}}');
    try {
        scheduleTransaction('party', $move, $dir);
        throw new LogicException('Invalid clock was overwritten.');
    } catch (RuntimeException $expected) {
        checkParty(scheduleRead($dir . '/party.json')['clock']['day'] === 'bad', 'Unreadable clock must be preserved.');
    }
} finally {
    foreach (['party.lock', 'party.json', 'schedules.json', '.htaccess'] as $file) {
        if (is_file($dir . '/' . $file)) unlink($dir . '/' . $file);
    }
    if (is_dir($dir)) rmdir($dir);
}
echo "Party clock, concurrent revisions, shared plans and window requests passed.\n";
