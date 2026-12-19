<?php
declare(strict_types=1);
require_once __DIR__ . '/../chat_handler.php';
require_once __DIR__ . '/../schedule/project-rolls.php';

function calendarCheck(bool $ok, string $what): void
{
    if (!$ok) throw new RuntimeException($what);
}

$slot = ['actor' => 'cal', 'week' => 6, 'day' => 'tuesday', 'block' => 'block3',
    'requestId' => str_repeat('a', 32), 'followerId' => str_repeat('c', 24)];
$next = array_replace($slot, ['requestId' => str_repeat('b', 32)]);
$payload = ['characterId' => 'sharon', 'projectName' => 'Compass', 'status' => 'pending',
    'total' => 13, 'slot' => $slot];
$message = ['type' => 'project_roll', 'user' => 'cal', 'id' => 'm1', 'payload' => $payload];
calendarCheck(sanitizeRollPayload('project_roll', $payload)['slot'] === $slot, 'Dated roll lost during chat decision.');
calendarCheck(!isset(sanitizeRollPayload('project_roll', ['total' => 4])['slot']), 'Old roll must stay undated.');
foreach (['day' => 'wednesday', 'block' => 'block1', 'week' => 0, 'actor' => 'GM', 'requestId' => [], 'followerId' => 'bad'] as $key => $value) {
    calendarCheck(!projectRollSlot(array_replace($slot, [$key => $value])), 'Invalid slot accepted: ' . $key);
}
$folder = sys_get_temp_dir() . '/project-calendar-' . bin2hex(random_bytes(8));
mkdir($folder, 0700, true);
$chat = $folder . '/chat_messages.json';
$file = projectRollFile($chat, 6);
try {
    $history = [$message, ['id' => 'm2', 'type' => 'whisper', 'message' => 'private']];
    $check = static fn (array $at, string $user = 'cal', ?string $ack = null) =>
        checkProjectSlot($chat, $history, $at, $user, 'sharon', $ack);
    calendarCheck(isset($check($slot, 'sharon')['error']), 'Cannot claim another hero as the contributor.');
    calendarCheck($check($slot)['message'] === $message, 'A transport retry should recover the original roll.');
    calendarCheck($check($next)['duplicate'] === 'm1', 'An unconfirmed second roll must be warned.');
    calendarCheck(!$check($next, 'GM', 'm1'), 'A confirmed extra roll should work.');
    calendarCheck(!$check(array_replace($next, ['followerId' => ''])), 'Hero and follower must have separate rolls.');
    calendarCheck(!$check(array_replace($next, ['followerId' => str_repeat('d', 24)])), 'Each follower has its own roll.');
    calendarCheck(!$check(array_replace($next, ['week' => 7])), 'A new week must have fresh rolls.');
    calendarCheck(!$check(array_replace($next, ['day' => 'thursday'])), 'A new day must have fresh rolls.');

    $denied = $message;
    $denied['payload']['status'] = 'denied';
    calendarCheck(!checkProjectSlot($chat, [$denied], $next, 'cal', 'sharon', null), 'A denial frees the block.');
    calendarCheck(saveChatMessages($chat, $history), 'History seed failed.');
    calendarCheck(projectRollWeek($chat, 6)['m1']['status'] === 'pending', 'Live roll not found.');
    calendarCheck(!projectRollWeek($chat, 5), 'Wrong week included.');
    // If chat replacement fails after the archive write, the live decision still wins.
    archiveProjectRolls($chat, $history, []);
    calendarCheck(projectRollWeek($chat, 6)['m1']['status'] === 'pending', 'Archive must never mask live chat.');
    $accepted = $message;
    $accepted['payload']['status'] = 'accepted';
    $history[0] = $accepted;
    calendarCheck(saveChatMessages($chat, $history), 'Acceptance not saved.');
    calendarCheck(saveChatMessages($chat, [], $history), 'Clearing chat failed.');
    $rolls = projectRollWeek($chat, 6);
    calendarCheck(count($rolls) === 1 && $rolls['m1']['status'] === 'accepted', 'Clearing chat lost the roll or its decision.');
    calendarCheck(!str_contains(file_get_contents($file), 'private'), 'A whisper appeared in the calendar.');
    calendarCheck(checkProjectSlot($chat, [], $next, 'cal', 'sharon', null)['duplicate'] === 'm1', 'Archived roll did not count.');
    calendarCheck(saveChatMessages($chat, [$message]), 'History reseed failed.');
    file_put_contents($file, '{broken');
    calendarCheck(!saveChatMessages($chat, [], [$message]) && loadChatMessages($chat) === [$message],
        'A broken archive must not erase the original roll.');
} finally {
    foreach ([$file, $chat, $chat . '.pending'] as $path) if (is_file($path)) unlink($path);
    rmdir($folder);
}
echo "Project slot, duplicate, approval, history and retry tests passed.\n";
