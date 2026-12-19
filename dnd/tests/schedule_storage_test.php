<?php
declare(strict_types=1);
require_once __DIR__ . '/../schedule/storage.php';

function scheduleCheck(bool $ok, string $message): void
{
    if (!$ok) throw new RuntimeException($message);
}

// A few separate PHP workers editing different parts of one schedule. Hold
// each edit open long enough to expose a lock covering only the final write.
if (($argv[1] ?? '') === '--worker') {
    $dir = $argv[2];
    if (dirname($dir) !== sys_get_temp_dir() || !preg_match('/^schedule-test-[a-f0-9]{16}$/D', basename($dir))) exit(2);
    $n = (int)$argv[3];
    scheduleChange(static function (&$data) use ($n) {
        usleep(30000);
        if ($n === 0) {
            $data['_current_week']['cal'] = 3;
            return ['success' => true];
        }
        $hero = $n % 2 ? 'cal' : 'sharon';
        return scheduleSetCell($data, $hero, $hero, $n, 'monday', 'block1', 'Edit ' . $n, '');
    }, false, $dir);
    exit;
}

$dir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'schedule-test-' . bin2hex(random_bytes(8));
$file = $dir . '/schedules.json';
$workers = [];
try {
    scheduleCheck(scheduleRead($file) === [] && !is_file($file), 'Opening an empty week creates no data.');
    scheduleEnsureDirectory($dir);
    $legacy = "Mage&#039;s Guild &amp; Co.";
    AtomicJsonFile::write($file, ['cal' => [1 => ['friday' => ['block2' => $legacy, 'block3' => htmlspecialchars($legacy, ENT_QUOTES)]]]]);
    $suggestions = [];
    $week = scheduleWeek(scheduleRead($file), 'cal', 1, $suggestions);
    scheduleCheck($week['friday']['block3'] === $legacy && $suggestions === ['cal' => ['friday' => ['block3' => "Mage's Guild & Co."]]], 'Additional decoding requires a review.');
    scheduleCheck($week['friday']['block2'] === "Mage's Guild & Co.", 'Display one decoded layer of old text.');
    scheduleCheck(!isset($week['wednesday']) && count($week) === 6, 'The six-day timetable is deliberate.');
    scheduleCheck(scheduleRead($file)['cal'][1]['friday']['block2'] === $legacy, 'Reading never rewrites old data.');
    $set = static function ($value, $original) use ($dir) {
        return scheduleChange(static function (&$data) use ($value, $original) {
            return scheduleSetCell($data, 'cal', 'cal', 1, 'tuesday', 'block4', $value, $original);
        }, true, $dir);
    };
    $text = "Mage's Guild & Co. <tower>\n&amp; &#039; \"Map\"";
    scheduleCheck($set($text, '')['success'], 'First edit accepted.');
    $suggestions = [];
    scheduleWeek(scheduleRead($file), 'cal', 1, $suggestions);
    scheduleCheck(!isset($suggestions['cal']['tuesday']), 'Plain text is never offered for cleanup.');
    for ($i = 0; $i < 3; $i++) {
        scheduleCheck(scheduleCell(scheduleRead($file), 'cal', 1, 'tuesday', 'block4') === $text, 'Literal text survives each read.');
        scheduleCheck($set($text, '')['unchanged'], 'Replayed edit is a no-op.');
    }
    $conflict = $set('stale', '');
    scheduleCheck(!$conflict['success'] && $conflict['conflict'] && $conflict['current'] === $text, 'A stale edit cannot overwrite a newer one.');
    scheduleCheck(count(glob($dir . '/backups/*.json')) === 1, 'No backup churn on reads, conflicts or duplicate saves.');
    for ($n = 0; $n <= 5; $n++) {
        $worker = proc_open([PHP_BINARY, __FILE__, '--worker', $dir, (string)$n], [], $pipes);
        scheduleCheck(is_resource($worker), 'Unable to start schedule worker.');
        $workers[] = $worker;
    }
    foreach ($workers as $worker) scheduleCheck(proc_close($worker) === 0, 'Schedule worker failed.');
    $data = scheduleRead($file);
    for ($n = 1; $n <= 5; $n++) {
        scheduleCheck($data[$n % 2 ? 'cal' : 'sharon'][$n]['monday']['block1'] === 'Edit ' . $n, 'Every account kept each edit.');
    }
    scheduleCheck($data['_current_week']['cal'] === 3, 'Background writes never select the displayed week.');
    scheduleCheck($set('', $text)['success'], 'A user can explicitly clear the original text.');
    file_put_contents($file, '{');
    try {
        $set('lost', '');
        throw new RuntimeException('An unreadable schedule was overwritten.');
    } catch (JsonException $expected) {
        scheduleCheck(file_get_contents($file) === '{', 'Invalid input preserved for recovery.');
    }
    echo "Schedule weeks, locked workers, text and conflicts passed.\n";
} finally {
    foreach ($workers as $worker) if (is_resource($worker)) proc_close($worker);
    foreach (glob($dir . '/backups/*.json') ?: [] as $backup) unlink($backup);
    foreach (['schedules.json', 'schedules.lock', '.htaccess'] as $name) if (is_file($dir . '/' . $name)) unlink($dir . '/' . $name);
    if (is_dir($dir . '/backups')) rmdir($dir . '/backups');
    if (is_dir($dir)) rmdir($dir);
}
