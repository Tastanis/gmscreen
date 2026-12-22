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
$heroes = array_merge([['id' => '_party', 'name' => 'Whole party', 'color' => '#e2bc77']], players_active());
$party = partyInitial($user);
$now = $party['snapshot']['clock'] ?? PARTY_START;
$escape = static fn ($text) => htmlspecialchars($text, ENT_QUOTES, 'UTF-8');
$config = ['isGM' => $isGm, 'party' => $party];
$icons = PARTY_ICONS + [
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
    <link rel="stylesheet" href="../css/project-roll-marker.css?v=<?= filemtime(__DIR__ . '/../css/project-roll-marker.css') ?>">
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
<main class="planner">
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
            <button id="nextDay" title="Skip to the next morning" disabled>Next day</button>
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
        <div class="sync">
            <button type="button" class="save-status" id="saveStatus" aria-live="polite" title="Save pending edits or retry">Loading…</button>
            <button type="button" id="useSaved" hidden>Keep saved version</button>
        </div>
        <button id="toggleCalendar" aria-expanded="true" aria-controls="calendar" aria-label="Party calendar"><span>Party</span> Calendar <?= $icon('left') ?></button>
    </nav>
    <p id="rollStatus" class="notice" role="status" hidden></p>
    <div id="compact" hidden></div>
    <div class="plans" id="calendar" aria-label="Party calendar" role="region">
        <div class="plan-head">
            <span>Block</span>
            <?php foreach (SCHEDULE_DAYS as $day): ?>
                <span data-day="<?= $day ?>" title="<?= ucfirst($day) ?>"><?= ucfirst(substr($day, 0, 3)) ?><span class="day-ending"><?= substr($day, 3) ?></span></span>
            <?php endforeach; ?>
        </div>
        <?php foreach (SCHEDULE_BLOCKS as $block): ?>
        <section class="plan-row" data-block="<?= $block ?>">
            <h3 title="<?= $blockName($block) ?>"><?= $icon($block) ?><?= $blockName($block) ?></h3>
            <?php foreach (SCHEDULE_DAYS as $day): ?>
            <button class="cell" data-day="<?= $day ?>" aria-expanded="false" aria-controls="editor"
                data-label="<?= ucfirst($day) ?> · <?= $blockName($block) ?>">
                <span class="summary"></span>
            </button>
            <?php endforeach; ?>
        </section>
        <?php endforeach; ?>
        <section id="editor" hidden aria-labelledby="editTitle">
            <div class="edit-head">
                <h3 id="editTitle"></h3>
                <?php if ($isGm): ?><button id="setHere" title="Set the party clock to this block">Set party time here</button><?php endif; ?>
                <a id="openProjects" href="../campaign/?view=projects" target="_blank" rel="noopener">Projects →</a>
                <button id="closeEditor" class="gold">Done</button>
            </div>
            <div class="entries">
            <?php foreach ($heroes as $hero): ?>
                <?php foreach (SCHEDULE_DAYS as $day): ?>
                    <?php foreach (SCHEDULE_BLOCKS as $block): ?>
                    <div class="entry" hidden style="--hero: <?= $escape($hero['color']) ?>">
                        <label for="<?= $escape($hero['id']) ?>-<?= $day ?>-<?= $block ?>"><?= $escape($hero['name']) ?></label>
                        <textarea class="schedule-input" id="<?= $escape($hero['id']) ?>-<?= $day ?>-<?= $block ?>"
                            rows="1" maxlength="500" disabled <?= !$isGm && $hero['id'] !== $user ? 'readonly' : '' ?>
                            data-character="<?= $escape($hero['id']) ?>" data-day="<?= $day ?>" data-block="<?= $block ?>"
                            aria-label="<?= $escape($hero['name']) ?>, <?= ucfirst($day) ?>, <?= $blockName($block) ?>"
                            placeholder="<?= $hero['id'] === '_party' ? 'Add event…' : 'Add a plan…' ?>"></textarea>
                    </div>
                    <?php endforeach; ?>
                <?php endforeach; ?>
            <?php endforeach; ?>
            </div>
            <div id="rollList"></div>
        </section>
    </div>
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
