<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/players.php';
require_once __DIR__ . '/../schedule/party.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, no-store');

function partyReply(int $status, array $answer): void
{
    http_response_code($status);
    echo json_encode($answer, JSON_UNESCAPED_UNICODE);
    exit;
}

session_start();
players_gate();
$user = (string) ($_SESSION['user'] ?? '');
$authenticated = ($_SESSION['logged_in'] ?? false) === true && $user !== '';
session_write_close();
if (!$authenticated || $user !== ($_SERVER['HTTP_X_TABLE_USER'] ?? '')) {
    partyReply(401, ['success' => false, 'error' => 'Your session changed. Reload the Table.']);
}

$method = $_SERVER['REQUEST_METHOD'] ?? '';
$gm = $user === 'GM';
$dir = __DIR__ . '/../schedule/data';
try {
    if ($method === 'GET') {
        $cursor = $_GET['since'] ?? null;
        $since = !$gm && is_string($cursor) && preg_match('/^\d{1,16}$/D', $cursor) ? (int) $cursor : null;
        $state = scheduleRead($dir . '/party.json');
        partyReply(200, ['success' => true, 'snapshot' => partySnapshot($state, $since)]);
    }
    if ($method !== 'POST') partyReply(405, ['success' => false, 'error' => 'Unsupported method.']);
    if (!$gm) partyReply(403, ['success' => false, 'error' => 'Only the GM can change time or open player windows.']);
    if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json'
        || ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin') === 'cross-site') {
        partyReply(403, ['success' => false, 'error' => 'Use the Table controls.']);
    }
    $request = json_decode((string) file_get_contents('php://input', false, null, 0, 2048), true, 8);
    if (!is_array($request)) partyReply(400, ['success' => false, 'error' => 'Invalid Table request.']);
    $result = scheduleTransaction('party', static function (&$state) use ($request) {
        return partyApply($state, $request);
    }, $dir);
    partyReply($result['success'] ? 200 : (!empty($result['conflict']) ? 409 : 400), $result);
} catch (Throwable $error) {
    partyReply(503, ['success' => false, 'error' => 'Party time is unavailable. Please retry.']);
}
