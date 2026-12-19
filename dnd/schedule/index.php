<?php
declare(strict_types=1);

session_start();
require_once __DIR__ . '/../includes/players.php';
require_once __DIR__ . '/party.php';
players_gate();
$user = (string) ($_SESSION['user'] ?? '');
if (($_SESSION['logged_in'] ?? false) !== true || $user === '') {
    header('Location: ../index.php');
    exit;
}
session_write_close();
header('Cache-Control: private, no-store');
$isGm = $user === 'GM';
$heroes = array_filter(players_active(), static fn ($hero) => $isGm || $hero['id'] === $user);
$party = partyInitial($user);
$now = $party['snapshot']['clock'] ?? PARTY_START;
$escape = static fn ($text) => htmlspecialchars($text, ENT_QUOTES, 'UTF-8');
$config = ['isGM' => $isGm, 'party' => $party];
$icons = [
    'block1' => '<path d="M2 17h20M5 20h14M6 17a6 6 0 1 1 12 0M12 3v5M9.5 5.5 12 3l2.5 2.5M3 10l2 2M21 10l-2 2"/>',
    'block2' => '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
    'block3' => '<path d="M2 16h20M5 19h14M9 22h6M6 16a6 6 0 0 1 12 0M12 2v5M9.5 4.5 12 7l2.5-2.5M3 9l2 2m16-2-2 2"/>',
    'block4' => '<path d="M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11ZM17 3v6m-3-3h6"/>',
    'left' => '<path d="m15 6-6 6 6 6"/>', 'right' => '<path d="m9 6 6 6-6 6"/>',
    'next' => '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    'clock' => '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    'now' => '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
];
$icon = static fn ($key) => '<svg aria-hidden="true" viewBox="0 0 24 24">' . $icons[$key] . '</svg>';
$blockName = static fn ($block) => SCHEDULE_LABELS[$block] . ($block === 'block3' ? ' ½' : '');
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Schedule · Strixhaven</title>
    <link rel="stylesheet" href="schedule.css?v=<?= filemtime(__DIR__ . '/schedule.css') ?>">
    <script>
        window.SCHEDULE_CONFIG = <?= json_encode($config, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>;
        const isGM = SCHEDULE_CONFIG.isGM;
        const currentUser = SCHEDULE_CONFIG.party.user;
        const initialWeek = SCHEDULE_CONFIG.party.snapshot?.clock.week || 1;
        if (parent !== window) document.documentElement.classList.add('embedded');
        try {
            if (localStorage.getItem('sheet-theme') === 'parchment') document.documentElement.classList.add('parchment');
        } catch (_) {}
    </script>
    <script defer src="../table/party.js?v=<?= filemtime(__DIR__ . '/../table/party.js') ?>"></script>
    <script defer src="schedule.js?v=<?= filemtime(__DIR__ . '/schedule.js') ?>"></script>
    <script defer src="planner.js?v=<?= filemtime(__DIR__ . '/planner.js') ?>"></script>
</head>
<body>
<main class="planner" data-view="<?= $isGm ? 'day' : 'week' ?>">
    <header class="mast"><h1>Strixhaven Schedule</h1><a class="back-btn" href="/dnd/table/">Back to Table</a></header>
    <section class="banner" aria-label="Party time" data-block="<?= $now['block'] ?>">
        <div class="dial" aria-hidden="true">
            <?php foreach (SCHEDULE_BLOCKS as $block): ?>
                <span data-phase="<?= $block ?>"><?= $icon($block) ?></span>
            <?php endforeach; ?>
        </div>
        <div class="current" aria-live="polite" aria-atomic="true">
            <div class="eyebrow">Party time <span aria-hidden="true">◆</span> <span id="nowWeek"></span></div>
            <h2 id="nowTime">Connecting…</h2>
        </div>
        <?php if ($isGm): ?>
        <div class="clock-actions">
            <button id="setTimeBtn" aria-haspopup="dialog" disabled><?= $icon('clock') ?>Set time</button>
            <button id="previousBlock" aria-label="Previous block" title="Previous block" disabled><?= $icon('left') ?></button>
            <button id="nextBlock" class="gold" disabled>Next block <?= $icon('next') ?></button>
        </div>
        <?php endif; ?>
    </section>
    <p id="clockStatus" class="notice" role="status" hidden></p>
    <p id="clockError" class="notice" role="alert" hidden></p>

    <nav class="browse" aria-label="Browse plans">
        <div class="week-picker">
            <button id="prevWeekBtn" aria-label="Previous week" title="Previous week"><?= $icon('left') ?></button>
            <strong>Week <span id="currentWeekNumber"><?= $now['week'] ?></span></strong>
            <button id="nextWeekBtn" aria-label="Next week" title="Next week"><?= $icon('right') ?></button>
        </div>
        <button id="goNow" title="Return to the current block"><?= $icon('now') ?>Now</button>
        <?php if ($isGm): ?>
            <div class="views" role="group" aria-label="Schedule view">
                <button id="dayView" aria-pressed="true">Party day</button>
                <button id="weekView" aria-pressed="false">Hero week</button>
            </div>
            <select id="hero" aria-label="Hero to view" hidden>
                <?php foreach ($heroes as $hero): ?>
                    <option value="<?= $escape($hero['id']) ?>"><?= $escape($hero['name']) ?></option>
                <?php endforeach; ?>
            </select>
        <?php else: ?>
            <?php foreach ($heroes as $hero): ?>
                <strong class="player-name"><?= $escape($hero['name']) ?> <span>· My week</span></strong>
            <?php endforeach; ?>
        <?php endif; ?>
    </nav>
    <?php if ($isGm): ?>
    <nav class="days" aria-label="Day to view">
        <?php foreach (SCHEDULE_DAYS as $day): ?>
            <button data-day="<?= $day ?>" aria-label="<?= ucfirst($day) ?>" aria-pressed="false"><?= ucfirst(substr($day, 0, 3)) ?><span><?= substr($day, 3) ?></span></button>
        <?php endforeach; ?>
    </nav>
    <?php endif; ?>

    <div class="plans" aria-label="Plans" role="region">
        <div class="plan-head">
            <span id="rowHeading"><?= $isGm ? 'Hero' : 'Day' ?></span>
            <?php foreach (SCHEDULE_BLOCKS as $block): ?>
                <span data-block="<?= $block ?>"><?= $icon($block) ?><?= $blockName($block) ?></span>
            <?php endforeach; ?>
        </div>
        <?php foreach ($heroes as $hero): ?>
            <?php foreach (SCHEDULE_DAYS as $day): ?>
            <section class="plan-row" data-day="<?= $day ?>" data-character="<?= $escape($hero['id']) ?>"
                style="--hero: <?= $escape($hero['color']) ?>" <?= $isGm && $day !== $now['day'] ? 'hidden' : '' ?>>
                <h3>
                    <?php if ($isGm): ?>
                        <button class="hero-name" title="Open this hero’s week"><?= $escape($hero['name']) ?></button>
                    <?php endif; ?>
                    <span class="weekday"><?= ucfirst($day) ?></span>
                </h3>
                <?php foreach (SCHEDULE_BLOCKS as $block): ?>
                <div class="cell" data-block="<?= $block ?>">
                    <span class="small-label" aria-hidden="true"><?= $icon($block) ?><?= $blockName($block) ?></span>
                    <textarea class="schedule-input" rows="2" maxlength="500" disabled
                        data-character="<?= $escape($hero['id']) ?>" data-day="<?= $day ?>" data-block="<?= $block ?>"
                        aria-label="<?= $escape($hero['name']) ?>, <?= ucfirst($day) ?>, <?= $blockName($block) ?>"
                        placeholder="Add plan"></textarea>
                </div>
                <?php endforeach; ?>
            </section>
            <?php endforeach; ?>
        <?php endforeach; ?>
        <?php if (!$heroes): ?><p class="empty">No active heroes.</p><?php endif; ?>
    </div>
    <footer>
        <span id="hint">Click a block to add a plan. Changes save automatically.</span>
        <button type="button" class="save-status" id="saveStatus" aria-live="polite" title="Save pending edits or retry">Loading…</button>
        <button type="button" id="useSaved" hidden>Keep saved version</button>
    </footer>
</main>
<?php if ($isGm): ?>
<dialog id="timeDialog" aria-labelledby="setHeading">
    <form id="timeForm">
        <h2 id="setHeading">Set party time</h2>
        <p>This changes the current block for everyone.</p>
        <div class="fields">
            <label>Week<input id="timeWeek" type="number" inputmode="numeric" min="1" max="9007199254740991" step="1" required></label>
            <label>Day<select id="timeDay">
                <?php foreach (SCHEDULE_DAYS as $day): ?>
                    <option value="<?= $day ?>"><?= ucfirst($day) ?></option>
                <?php endforeach; ?>
            </select></label>
        </div>
        <fieldset>
            <legend>Block</legend>
            <?php foreach (SCHEDULE_BLOCKS as $block): ?>
                <label><input type="radio" name="block" value="<?= $block ?>" required>
                    <span><?= $icon($block) ?><?= $blockName($block) ?></span></label>
            <?php endforeach; ?>
        </fieldset>
        <p id="setError" class="notice" role="alert" hidden></p>
        <div class="dialog-actions">
            <button type="button" id="cancelTime">Cancel</button>
            <button type="submit" class="gold" id="applyTime">Set for everyone</button>
        </div>
    </form>
</dialog>
<?php endif; ?>
</body>
</html>
