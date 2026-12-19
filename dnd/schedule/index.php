<?php
if (session_status() == PHP_SESSION_NONE) {
    session_start();
}
require_once __DIR__ . '/../includes/players.php'; players_gate(); // a player turned off is logged out

// Check if user is logged in
if (!isset($_SESSION['logged_in']) || $_SESSION['logged_in'] !== true) {
    header('Location: ../index.php');
    exit;
}

$user = $_SESSION['user'];
$is_gm = ($user === 'GM');

// Define character names for display (from the site's player list, on and off)
$character_names = [];
foreach (players_names() as $player_id => $player_name) {
    $character_names[$player_id] = strtoupper($player_name);
}
$character_names['GM'] = 'GAME MASTER';

// Define time blocks
$time_blocks = [
    'block1' => '1st Full Block (Morning)',
    'block2' => '2nd Full Block (Afternoon)', 
    'block3' => '3rd Half Block (Evening)',
    'block4' => '4th Full Block (Sleeping/Cramming)'
];

// Define days (no Wednesday)
require_once __DIR__ . '/storage.php';
$days = SCHEDULE_DAYS;
$day_labels = [
    'monday' => 'Mon',
    'tuesday' => 'Tue', 
    'thursday' => 'Thu',
    'friday' => 'Fri',
    'saturday' => 'Sat',
    'sunday' => 'Sun'
];

try {
    scheduleEnsureDirectory(__DIR__ . '/data');
    $schedules = scheduleRead();
    $current_week = max(1, (int)($schedules['_current_week'][$user] ?? 1));
} catch (Throwable $error) {
    $current_week = 1; // The load endpoint reports the error and keeps editing disabled.
}

// Include navigation bar
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Strixhaven Schedule System</title>
    <link rel="stylesheet" href="schedule.css?v=<?php echo filemtime(__DIR__ . '/schedule.css'); ?>">
    <?php echo players_script(); ?>
</head>
<body>
    <div class="container">
        <header>
            <h1><?php echo $is_gm ? 'Game Master Schedule' : htmlspecialchars($character_names[$user] ?? strtoupper($user)) . ' Schedule'; ?></h1>
            <div class="user-info">
                <a href="/dnd/table/" class="back-btn">← Back to Main</a>
            </div>
        </header>

        <!-- Week Navigation -->
        <div class="week-navigation">
            <button id="prevWeekBtn" class="week-nav-btn">
                <span class="nav-arrow">←</span>
                <span class="nav-text">Previous Week</span>
            </button>
            
            <div class="current-week-display">
                <span class="week-label">Academic Week</span>
                <span id="currentWeekNumber" class="week-number"><?php echo $current_week; ?></span>
            </div>
            
            <button id="nextWeekBtn" class="week-nav-btn">
                <span class="nav-text">Next Week</span>
                <span class="nav-arrow">→</span>
            </button>
        </div>

        <div class="schedule-container">
            <?php if ($is_gm): ?>
                <!-- GM VIEW: All characters stacked -->
                <div class="gm-view">
                    <div class="view-info">
                        <span class="view-label">All Characters</span>
                        <button type="button" class="save-status" id="saveStatus" aria-live="polite" title="Retry unsaved edits">Ready</button>
                    </div>
                    
                    <?php // Only players who are on get a section; an off player's saved schedule is left as it is ?>
                    <?php foreach (players_active() as $player): $character = $player['id']; ?>
                        <div class="character-section" style="--player-color: <?php echo htmlspecialchars($player['color']); ?>">
                            <h2 class="character-name"><?php echo htmlspecialchars($character_names[$character]); ?></h2>
                            <div class="table-wrapper">
                                <table class="schedule-table gm-table">
                                <thead>
                                    <tr>
                                        <th class="time-header">Time Block</th>
                                        <?php foreach ($days as $day): ?>
                                            <th class="day-header"><?php echo $day_labels[$day]; ?></th>
                                        <?php endforeach; ?>
                                    </tr>
                                </thead>
                                <tbody>
                                    <?php foreach ($time_blocks as $block_key => $block_label): ?>
                                        <tr>
                                            <td class="time-label"><?php echo $block_label; ?></td>
                                            <?php foreach ($days as $day): ?>
                                                <td class="schedule-cell">
                                                    <textarea 
                                                           class="schedule-input gm-input" 
                                                           data-character="<?php echo $character; ?>" 
                                                           data-day="<?php echo $day; ?>" 
                                                           data-block="<?php echo $block_key; ?>"
                                                           placeholder="Enter activity..."
                                                           maxlength="500"
                                                           rows="4"></textarea>
                                                </td>
                                            <?php endforeach; ?>
                                        </tr>
                                    <?php endforeach; ?>
                                </tbody>
                            </table>
                            </div>
                        </div>
                    <?php endforeach; ?>
                </div>

            <?php else: ?>
                <!-- PLAYER VIEW: Individual character only -->
                <div class="player-view">
                    <div class="view-info">
                        <span class="view-label">Weekly Schedule</span>
                        <button type="button" class="save-status" id="saveStatus" aria-live="polite" title="Retry unsaved edits">Ready</button>
                    </div>
                    
                    <div class="character-section">
                        <div class="table-wrapper">
                            <table class="schedule-table player-table">
                            <thead>
                                <tr>
                                    <th class="time-header">Time Block</th>
                                    <?php foreach ($days as $day): ?>
                                        <th class="day-header"><?php echo $day_labels[$day]; ?></th>
                                    <?php endforeach; ?>
                                </tr>
                            </thead>
                            <tbody>
                                <?php foreach ($time_blocks as $block_key => $block_label): ?>
                                    <tr>
                                        <td class="time-label"><?php echo $block_label; ?></td>
                                        <?php foreach ($days as $day): ?>
                                            <td class="schedule-cell">
                                                <textarea 
                                                       class="schedule-input" 
                                                       data-character="<?php echo $user; ?>" 
                                                       data-day="<?php echo $day; ?>" 
                                                       data-block="<?php echo $block_key; ?>"
                                                       placeholder="Enter activity..."
                                                       maxlength="500"
                                                       rows="4"></textarea>
                                            </td>
                                        <?php endforeach; ?>
                                    </tr>
                                <?php endforeach; ?>
                            </tbody>
                        </table>
                    </div>
                </div>
            <?php endif; ?>
        </div>

        <footer>
            <p>Strixhaven University Academic Scheduling System | Week View (No Wednesday Classes)</p>
        </footer>
    </div>

    <script>
        // Pass PHP variables to JavaScript
        const isGM = <?php echo $is_gm ? 'true' : 'false'; ?>;
        const currentUser = '<?php echo $user; ?>';
        const initialWeek = <?php echo $current_week; ?>; // Pass the current week from PHP
    </script>
    <script src="schedule.js?v=<?php echo filemtime(__DIR__ . '/schedule.js'); ?>"></script>
</body>
</html>
