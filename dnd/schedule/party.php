<?php
declare(strict_types=1);
require_once __DIR__ . '/storage.php';

// The server accepts only a window name. Each Table resolves that name through
// the player's normal launcher. No URL, hero ID, scene or window content travels.
const PARTY_WINDOWS = [
    'map', 'sheet', 'chat', 'dice', 'Schedule', 'Campus map',
    'Students', 'Staff', 'Projects', 'Relationships',
    'Conditions', 'Tests & Studying', 'Project rules', 'Skills', 'Falling & Jumping',
    'Breakthrough', 'Respites', 'Negotiation', 'Universal Actions',
];
const PARTY_WINDOW_TTL = 45;
const PARTY_START = ['week' => 1, 'day' => 'monday', 'block' => 'block1', 'revision' => 0];
// Shared by the Table rail, the calendar and the Projects block picker.
const PARTY_ICONS = [
    'block1' => '<path d="M2 17h20M5 20h14M6 17a6 6 0 1 1 12 0M12 3v5M9.5 5.5 12 3l2.5 2.5M3 10l2 2M21 10l-2 2"/>',
    'block2' => '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
    'block3' => '<path d="M2 17h20M5 20h14M7 17A8 8 0 0 1 12 3a7 7 0 0 0 7 10 8 8 0 0 1-3 4M17 4v4m-2-2h4"/>',
    'block4' => '<path d="m12 2 3 6.5 7 .9-5.2 5 1.4 7.1-6.2-3.6-6.2 3.6 1.4-7.1-5.2-5 7-.9Z"/>',
];

function partyValidTime(array $value): bool
{
    return is_int($value['week'] ?? null) && $value['week'] >= 1 && $value['week'] <= 9007199254740991
        && in_array($value['day'] ?? null, SCHEDULE_DAYS, true)
        && in_array($value['block'] ?? null, SCHEDULE_BLOCKS, true);
}

function partyClock(array $state): array
{
    if (!array_key_exists('clock', $state)) return PARTY_START;
    $clock = $state['clock'];
    if (!is_array($clock) || !partyValidTime($clock) || !is_int($clock['revision'] ?? null) || $clock['revision'] < 0) {
        throw new RuntimeException('Invalid saved party time.');
    }
    return array_intersect_key($clock, PARTY_START);
}

function partyStep(array $clock, int $direction): array
{
    $day = array_search($clock['day'], SCHEDULE_DAYS, true);
    $block = array_search($clock['block'], SCHEDULE_BLOCKS, true) + $direction;
    if ($block >= count(SCHEDULE_BLOCKS)) { $block = 0; $day++; }
    if ($block < 0) { $block = count(SCHEDULE_BLOCKS) - 1; $day--; }
    if ($day >= count(SCHEDULE_DAYS)) { $day = 0; $clock['week']++; }
    if ($day < 0) { $day = count(SCHEDULE_DAYS) - 1; $clock['week']--; }
    $clock['day'] = SCHEDULE_DAYS[$day];
    $clock['block'] = SCHEDULE_BLOCKS[$block];
    return $clock;
}

function partySnapshot(array $state, ?int $since = null): array
{
    $sequence = $state['sequence'] ?? 0;
    if (!is_int($sequence) || $sequence < 0) throw new RuntimeException('Invalid Table sequence.');
    $windows = [];
    // New tabs start at the current cursor. Only an already-open player Table
    // asks for events, including any missed during a short network interruption.
    if ($since !== null && $since < $sequence) {
        $cutoff = time() - PARTY_WINDOW_TTL;
        foreach ($state['windows'] ?? [] as $event) {
            if ($event['sequence'] > $since && $event['time'] >= $cutoff && in_array($event['target'], PARTY_WINDOWS, true)) {
                $windows[] = ['sequence' => $event['sequence'], 'target' => $event['target']];
            }
        }
    }
    return ['clock' => partyClock($state), 'sequence' => $sequence, 'windows' => $windows];
}

function partyInitial(string $user): array
{
    try {
        $snapshot = partySnapshot(scheduleRead(__DIR__ . '/data/party.json'));
    } catch (Throwable $error) {
        // The rest of the Table still works if the clock cannot be read.
        $snapshot = null;
    }
    return ['user' => $user, 'days' => SCHEDULE_DAYS, 'labels' => SCHEDULE_LABELS,
        'icons' => PARTY_ICONS, 'targets' => PARTY_WINDOWS, 'snapshot' => $snapshot];
}

function partyApply(array &$state, array $request): array
{
    $action = $request['action'] ?? '';
    $before = partySnapshot($state);
    if ($action === 'open') {
        $target = $request['target'] ?? null;
        if (!in_array($target, PARTY_WINDOWS, true)) return ['success' => false, 'error' => 'That window cannot be opened for players.'];
        $now = time();
        $queue = array_filter($state['windows'] ?? [], static fn ($event) => $event['time'] >= $now - PARTY_WINDOW_TTL);
        $state['sequence'] = $before['sequence'] + 1;
        $queue[] = ['sequence' => $state['sequence'], 'target' => $target, 'time' => $now];
        $state['windows'] = array_slice($queue, -32);
    } elseif (in_array($action, ['previous', 'next', 'nextDay', 'set'], true)) {
        $clock = $before['clock'];
        if (($request['revision'] ?? null) !== $clock['revision']) {
            return ['success' => false, 'conflict' => true, 'snapshot' => $before,
                'error' => 'Another screen changed the time. Check the new block and try again.'];
        }
        // Skip the remaining blocks, using the same six-day rollover as Next block.
        if ($action === 'nextDay') {
            $updated = partyStep(array_replace($clock, ['block' => 'block4']), 1);
        } else {
            $updated = $action === 'set' ? array_intersect_key($request, PARTY_START)
                : partyStep($clock, $action === 'next' ? 1 : -1);
        }
        if (!partyValidTime($updated)) return ['success' => false, 'error' => 'Choose a valid week, day and block.'];
        if ($updated == $clock) return ['success' => true, 'unchanged' => true, 'snapshot' => $before];
        $updated['revision'] = $clock['revision'] + 1;
        $state['clock'] = $updated;
    } else {
        return ['success' => false, 'error' => 'Unknown Table action.'];
    }
    return ['success' => true, 'snapshot' => partySnapshot($state)];
}
