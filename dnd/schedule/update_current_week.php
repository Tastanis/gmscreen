<?php
session_start();
require_once __DIR__ . '/../includes/players.php'; players_gate(); // a player turned off is logged out

// Check if user is logged in
if (!isset($_SESSION['logged_in']) || $_SESSION['logged_in'] !== true) {
    echo json_encode(array('success' => false, 'error' => 'Not authenticated'));
    exit;
}

$user = $_SESSION['user'];

// Validate action
if (!isset($_POST['action']) || $_POST['action'] !== 'update_week') {
    echo json_encode(array('success' => false, 'error' => 'Invalid action'));
    exit;
}

// Validate week parameter
if (!isset($_POST['week'])) {
    echo json_encode(array('success' => false, 'error' => 'Missing week parameter'));
    exit;
}

$week = intval($_POST['week']);
if ($week < 1) {
    echo json_encode(array('success' => false, 'error' => 'Invalid week number'));
    exit;
}

require_once __DIR__ . '/storage.php';
try {
    scheduleChange(static function (&$data) use ($user, $week) {
        if (($data['_current_week'][$user] ?? 1) === $week) return ['success' => true, 'unchanged' => true];
        $data['_current_week'][$user] = $week;
        return ['success' => true];
    });
} catch (Throwable $error) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Failed to save current week']);
    exit;
}

// Log the week update
$log_entry = date('Y-m-d H:i:s') . " - Week update: User: $user, Week: $week\n";
require_once __DIR__ . '/log-line.php';
scheduleLogLine('data/week_log.txt', $log_entry);

// Return success
echo json_encode(array(
    'success' => true,
    'message' => 'Current week updated successfully',
    'user' => $user,
    'week' => $week,
    'timestamp' => time()
));
