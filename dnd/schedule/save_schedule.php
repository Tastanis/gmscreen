<?php
if (session_status() == PHP_SESSION_NONE) {
    session_start();
}
require_once __DIR__ . '/../includes/players.php'; players_gate(); // a player turned off is logged out

// Check if user is logged in
if (!isset($_SESSION['logged_in']) || $_SESSION['logged_in'] !== true) {
    echo json_encode(array('success' => false, 'error' => 'Not authenticated'));
    exit;
}

$user = $_SESSION['user'];
$is_gm = ($user === 'GM');

// Validate action
if (!isset($_POST['action']) || $_POST['action'] !== 'save') {
    echo json_encode(array('success' => false, 'error' => 'Invalid action'));
    exit;
}

// Validate required fields
$required_fields = ['character', 'day', 'block', 'value', 'week'];
foreach ($required_fields as $field) {
    if (!isset($_POST[$field])) {
        echo json_encode(array('success' => false, 'error' => "Missing field: $field"));
        exit;
    }
}

$character = $_POST['character'];
$day = $_POST['day'];
$block = $_POST['block'];
$value = $_POST['value'];
$week = intval($_POST['week']);

// GM can edit any character, players can only edit their own.
if (!$is_gm && $character !== $user) {
    echo json_encode(array('success' => false, 'error' => 'Cannot edit another character\'s schedule'));
    exit;
}

// Validate week
if ($week < 1) {
    echo json_encode(array('success' => false, 'error' => 'Invalid week number'));
    exit;
}

// Validate character name (any player on the site's list, on or off)
$valid_characters = players_ids();
if ($is_gm) $valid_characters[] = '_party';
if (!in_array($character, $valid_characters, true)) {
    echo json_encode(array('success' => false, 'error' => 'Invalid character'));
    exit;
}

require_once __DIR__ . '/storage.php';
if (!in_array($day, SCHEDULE_DAYS, true)) {
    echo json_encode(array('success' => false, 'error' => 'Invalid day'));
    exit;
}

if (!in_array($block, SCHEDULE_BLOCKS, true)) {
    echo json_encode(array('success' => false, 'error' => 'Invalid block'));
    exit;
}

header('Content-Type: application/json');
if (!is_string($value) || !preg_match('/^.{0,500}$/usD', $value)) {
    echo json_encode(['success' => false, 'error' => 'Use up to 500 characters.']);
    exit;
}
$original = is_string($_POST['original'] ?? null) ? $_POST['original'] : null;
try {
    $result = scheduleChange(static function (&$data) use ($user, $character, $week, $day, $block, $value, $original) {
        return scheduleSetCell($data, $user, $character, $week, $day, $block, $value, $original);
    }, true);
    if (!$result['success']) {
        http_response_code(409);
        echo json_encode($result);
        exit;
    }
} catch (Throwable $error) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Failed to save schedule']);
    exit;
}

// Log the save action
$log_entry = date('Y-m-d H:i:s') . " - User: $user, Character: $character, Week: $week, Day: $day, Block: $block, Length: " . strlen($value) . " chars\n";
require_once __DIR__ . '/log-line.php';
scheduleLogLine('data/save_log.txt', $log_entry);

// Return success
echo json_encode(array(
    'success' => true,
    'message' => 'Schedule saved successfully',
    'timestamp' => time(),
    'character' => $character,
    'week' => $week,
    'day' => $day,
    'block' => $block
));
