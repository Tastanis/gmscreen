<?php
declare(strict_types=1);
require_once __DIR__ . '/party.php';
require_once __DIR__ . '/../includes/players.php';

// An entry belongs to the contributor and their chosen block. The project
// owner is independent: several heroes can help with the same project.
function projectRollSlot($value): ?array
{
    if (!is_array($value) || !partyValidTime($value)) return null;
    $actor = $value['actor'] ?? null;
    $id = $value['followerId'] ?? '';
    $request = $value['requestId'] ?? null;
    if (!is_string($actor) || !preg_match(PLAYERS_ID_PATTERN . 'D', $actor)
        || !is_string($request) || !preg_match('/^[a-z0-9-]{16,64}$/iD', $request)
        || !is_string($id) || ($id !== '' && ($value['block'] !== 'block3' || !preg_match('/^[a-f0-9]{24}$/D', $id)))) return null;
    $slot = array_intersect_key($value, array_flip(['week', 'day', 'block', 'actor', 'requestId']));
    $slot['followerId'] = $id;
    if ($id !== '' && is_string($value['followerName'] ?? null)) $slot['followerName'] = $value['followerName'];
    return $slot;
}

function projectRollRecord(array $message): ?array
{
    if (($message['type'] ?? '') !== 'project_roll' || empty($message['id'])) return null;
    $payload = $message['payload'] ?? [];
    $slot = projectRollSlot($payload['slot'] ?? null);
    if (!$slot) return null;
    return $slot + [
        'id' => $message['id'], 'owner' => $payload['characterId'], 'project' => $payload['projectName'],
        'status' => $payload['status'] ?? 'pending',
    ];
}

function projectRollFile(string $chatFile, int $week): string
{
    return dirname($chatFile) . '/project-rolls-' . $week . '.json';
}

// The chat is capped. Before removing any dated roll, retain only its calendar
// fields. All callers already hold the same chat writer lock. Repeating a failed
// prune is safe because the message ID is stable and live chat takes precedence.
function archiveProjectRolls(string $chatFile, array $previous, array $messages): void
{
    $kept = array_fill_keys(array_column($messages, 'id'), true);
    $weeks = [];
    foreach ($previous as $message) {
        if (isset($kept[$message['id'] ?? ''])) continue;
        $row = projectRollRecord($message);
        if (!$row) continue;
        if ($row['status'] === 'pending') $row['status'] = 'recorded';
        $weeks[$row['week']][$row['id']] = $row;
    }
    foreach ($weeks as $week => $rows) {
        $file = projectRollFile($chatFile, $week);
        AtomicJsonFile::write($file, array_replace(scheduleRead($file), $rows));
    }
}

function projectRollWeek(string $chatFile, int $week, ?array $messages = null): array
{
    // Read the current chat first, so a simultaneous prune cannot hide a roll.
    $messages = $messages ?? scheduleRead($chatFile);
    $rows = scheduleRead(projectRollFile($chatFile, $week));
    foreach ($messages as $message) {
        $row = projectRollRecord($message);
        if ($row && $row['week'] === $week) $rows[$row['id']] = $row;
    }
    return $rows;
}

function visibleProjectRolls(int $week, array $players): array
{
    $rows = projectRollWeek(__DIR__ . '/../data/chat_messages.json', $week);
    $visible = [];
    foreach ($rows as $row) {
        if ($row['status'] === 'denied' || !in_array($row['actor'], $players, true)
            || !in_array($row['owner'], $players, true)) continue;
        unset($row['requestId']);
        $visible[] = $row;
    }
    return $visible;
}

// Called under the chat lock. Only a deliberate confirmation of the exact
// existing roll may post an extra. A lost acknowledgement can be retried
// with the same request ID without adding another message or award.
function checkProjectSlot(string $chatFile, array $messages, array $slot, string $user, string $owner, $extraAfter): array
{
    $players = players_ids(true);
    if (($user !== 'GM' && $user !== $slot['actor']) || !in_array($slot['actor'], $players, true)
        || !in_array($owner, $players, true)) return ['error' => 'Choose an active hero you control.'];
    $used = null;
    foreach (projectRollWeek($chatFile, $slot['week'], $messages) as $row) {
        if ($row['actor'] !== $slot['actor']) continue;
        if ($row['requestId'] === $slot['requestId']) {
            foreach ($messages as $message) {
                if ($message['id'] === $row['id']) return ['message' => $message];
            }
            return ['error' => 'This roll is already in the calendar.'];
        }
        if ($row['status'] !== 'denied' && $row['day'] === $slot['day'] && $row['block'] === $slot['block']
            && $row['followerId'] === $slot['followerId']) $used = $row['id'];
    }
    if ($used !== null && $extraAfter !== $used) {
        return ['error' => 'Already rolled for this block. Check the roll and confirm to add another.', 'duplicate' => $used];
    }
    return [];
}
