<?php
session_start();
require_once __DIR__ . '/../includes/players.php'; players_gate(); // a player turned off is logged out

// Check if user is logged in
if (!isset($_SESSION['logged_in']) || $_SESSION['logged_in'] !== true) {
    echo json_encode(array('success' => false, 'error' => 'Not authenticated'));
    exit;
}

$user = $_SESSION['user'];
$is_gm = ($user === 'GM');
session_write_close();

// Validate action
if (!in_array($_POST['action'] ?? '', ['load', 'blocks'], true)) {
    echo json_encode(array('success' => false, 'error' => 'Invalid action'));
    exit;
}

// Get week parameter (default to 1 if not provided)
$week = isset($_POST['week']) ? intval($_POST['week']) : 1;
if ($week < 1) {
    $week = 1;
}

// Load schedules from file
require_once __DIR__ . '/project-rolls.php';
header('Cache-Control: no-store');
header('Content-Type: application/json; charset=utf-8');
$heroes = players_ids(true);
if (!$is_gm && !in_array($user, $heroes, true)) {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'Invalid player.']);
    exit;
}
try {
    $rolls = visibleProjectRolls($week, $heroes);
} catch (Throwable $error) {
    // Plan editing remains available if chat history cannot be read.
    $rolls = null;
}
if ($_POST['action'] === 'blocks') {
    echo json_encode(['success' => true, 'week' => $week, 'rolls' => $rolls]);
    exit;
}
try {
    $data = scheduleRead();
    $clean = $suggestions = [];
    foreach (array_merge(['_party'], $heroes) as $hero) {
        $clean[$hero] = $is_gm || $hero === $user ? scheduleWeek($data, $hero, $week, $suggestions)
            : scheduleWeek($data, $hero, $week);
    }
    $response_data = ['success' => true, 'schedules' => $clean, 'rolls' => $rolls, 'user_type' => $is_gm ? 'gm' : 'player',
        'week' => $week, 'current_week' => $data['_current_week'][$user] ?? 1, 'timestamp' => time()];
    $response_data['stamp'] = hash('sha256', json_encode([$clean, $suggestions, $rolls], JSON_THROW_ON_ERROR));
    if (($_POST['stamp'] ?? null) === $response_data['stamp']) {
        unset($response_data['schedules'], $response_data['rolls']);
        $response_data['unchanged'] = true;
        $suggestions = [];
    }
    if ($suggestions) $response_data['suggestions'] = $suggestions;
    if (!$is_gm) $response_data['character'] = $user;
    if ($is_gm && isset($data['_last_updated'])) $response_data['last_updated'] = $data['_last_updated'];
} catch (Throwable $error) {
    http_response_code(500);
    $response_data = ['success' => false, 'error' => 'Could not read the saved schedule.'];
}

// A background check for edits is part of the same visit.
if (!isset($_POST['stamp'])) {
    $log_entry = date('Y-m-d H:i:s') . " - Load request: User: $user, Type: " . ($is_gm ? 'GM' : 'Player') . ", Week: $week\n";
    require_once __DIR__ . '/log-line.php';
    scheduleLogLine('data/access_log.txt', $log_entry);
}

// Return the data
echo json_encode($response_data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
