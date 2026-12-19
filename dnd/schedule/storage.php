<?php
declare(strict_types=1);

require_once __DIR__ . '/../character_sheet/AtomicJsonFile.php';

const SCHEDULE_DAYS = ['monday', 'tuesday', 'thursday', 'friday', 'saturday', 'sunday'];
const SCHEDULE_BLOCKS = ['block1', 'block2', 'block3', 'block4'];
const SCHEDULE_LABELS = ['block1' => 'Morning', 'block2' => 'Afternoon', 'block3' => 'Evening', 'block4' => 'Night'];

function scheduleRead(string $file = __DIR__ . '/data/schedules.json'): array
{
    if (!is_file($file)) return [];
    $raw = file_get_contents($file);
    if ($raw === false) throw new RuntimeException('Could not read the schedule.');
    $data = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    if (!is_array($data)) throw new RuntimeException('Invalid schedule data.');
    return $data;
}

function scheduleCell(array $data, string $hero, int $week, string $day, string $block): string
{
    $text = (string)($data[$hero][$week][$day][$block] ?? '');
    // Old saves ran htmlspecialchars once per blur. Decode one layer for
    // display only. Newly saved literal entity text must stay literal.
    if (!empty($data['_plain_text'][$hero][$week][$day][$block])) return $text;
    return htmlspecialchars_decode($text, ENT_QUOTES);
}

function scheduleWeek(array $data, string $hero, int $week, ?array &$suggestions = null): array
{
    $result = [];
    foreach (SCHEDULE_DAYS as $day) {
        foreach (SCHEDULE_BLOCKS as $block) {
            $result[$day][$block] = scheduleCell($data, $hero, $week, $day, $block);
            // Extra layers may also be intentional literal text. Offer a
            // comparison without changing the stored or displayed value.
            if ($suggestions === null || !empty($data['_plain_text'][$hero][$week][$day][$block])) continue;
            $proposed = $result[$day][$block];
            for ($i = 0; $i < 20; $i++) {
                $decoded = htmlspecialchars_decode($proposed, ENT_QUOTES);
                if ($decoded === $proposed) break;
                $proposed = $decoded;
            }
            if ($proposed !== $result[$day][$block]) $suggestions[$hero][$day][$block] = $proposed;
        }
    }
    return $result;
}

function scheduleEnsureDirectory(string $dir): void
{
    if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) throw new RuntimeException('Missing schedule folder.');
    if (!file_exists($dir . '/.htaccess') && file_put_contents($dir . '/.htaccess', "Deny from all\n", LOCK_EX) === false) {
        throw new RuntimeException('Could not initialize schedule folder.');
    }
}

function scheduleChange(callable $change, bool $backup = false, string $dir = __DIR__ . '/data'): array
{
    return scheduleTransaction('schedules', $change, $dir, $backup);
}

// Keep the Table clock and its transient requests independent of plans and browsing preferences.
function scheduleTransaction(string $name, callable $change, string $dir, bool $backup = false): array
{
    if (!in_array($name, ['schedules', 'party'], true)) throw new InvalidArgumentException('Unknown schedule file.');
    scheduleEnsureDirectory($dir);
    $file = $dir . '/' . $name . '.json';
    $lock = fopen($dir . '/' . $name . '.lock', 'c');
    if (!$lock) throw new RuntimeException('Could not open schedule lock.');
    try {
        if (!flock($lock, LOCK_EX)) throw new RuntimeException('The schedule is busy.');
        $data = scheduleRead($file);
        $result = $change($data);
        if (empty($result['success']) || !empty($result['unchanged'])) return $result;
        AtomicJsonFile::write($file, $data);
        if ($backup && $name === 'schedules') {
            $folder = $dir . '/backups';
            if (!is_dir($folder)) mkdir($folder, 0755, true);
            $name = $folder . '/schedules_backup_' . date('Y-m-d_H-i-s') . '_' . uniqid() . '.json';
            if (!copy($file, $name)) error_log('Could not back up the saved schedule.');
            $files = glob($folder . '/schedules_backup_*.json') ?: [];
            usort($files, static fn($a, $b) => (filemtime($b) <=> filemtime($a)) ?: strcmp($b, $a));
            foreach (array_slice($files, 50) as $old) unlink($old);
        }
        return $result;
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

function scheduleSetCell(array &$data, string $user, string $hero, int $week, string $day, string $block, string $value, ?string $original): array
{
    $current = scheduleCell($data, $hero, $week, $day, $block);
    if ($current === $value) return ['success' => true, 'unchanged' => true];
    if ($original !== null && $original !== $current) {
        return ['success' => false, 'conflict' => true, 'current' => $current,
            'error' => 'This block changed on another screen. Your draft is still here.'];
    }
    $data[$hero][$week][$day][$block] = $value;
    $data['_plain_text'][$hero][$week][$day][$block] = true;
    $data['_last_updated'] = ['timestamp' => time(), 'user' => $user, 'character' => $hero,
        'week' => $week, 'day' => $day, 'block' => $block];
    // Only explicit navigation changes the user's current week.
    return ['success' => true];
}
