<?php
declare(strict_types=1);

require_once __DIR__ . '/../../../../character_sheet/AbilityCatalog.php';
require_once __DIR__ . '/../../../../character_sheet/SheetChanges.php';

function progressCheck(bool $ok, string $why): void
{
    if (!$ok) throw new RuntimeException($why);
}

for ($level = 1; $level <= 10; ++$level) {
    $threshold = 16 * ($level - 1);
    progressCheck(HeroProgress::earned($threshold) === $level, 'Earn level ' . $level);
    progressCheck(HeroProgress::earned($threshold + 15) === $level, 'Finish level ' . $level);
}
progressCheck(HeroProgress::earned(-1) === 1 && HeroProgress::earned(999) === 10, 'Stay on the standard progression');
$base = ['hero' => ['name'=>'Hero', 'level'=>4, 'xp'=>63, 'victories'=>1,
    'vitals'=>['staminaMax'=>78, 'currentStamina'=>20, 'currentRecoveries'=>2, 'recoveryValue'=>31]]];
$rest = HeroProgress::project(SheetChanges::respite($base)['sheet']);
progressCheck($rest['hero']['xp'] === 64 && $rest['hero']['level'] === 5
    && $rest['hero']['advancedThrough'] === 4, 'Earn the level at respite but keep its choices pending');
progressCheck(HeroProgress::project($rest) === $rest, 'Another load cannot take or repeat a level');
$correction = $rest;
$correction['hero']['xp'] = 35;
progressCheck(HeroProgress::project($correction)['hero']['level'] === 4, 'Correcting XP withdraws only unfinished levels');
$correction['hero']['advancedThrough'] = 5;
progressCheck(HeroProgress::project($correction)['hero']['level'] === 5, 'A correction cannot erase earned upgrades');
$rest['hero']['xp'] = 96;
progressCheck(HeroProgress::project($rest)['hero']['advancedThrough'] === 4, 'Banked levels remain in order');
$hero = ['hero'=>['level'=>3,'xp'=>54,'name'=>'Zepha']];
progressCheck(HeroProgress::project($hero)['hero']['advancedThrough'] === 3, 'A shared name must not skip choices');
$hero['actions']['maneuvers'][] = ['id'=>'action_1766542874896_ee16c3314e7388'];
progressCheck(HeroProgress::project($hero)['hero']['advancedThrough'] === 4, 'The table already took level four');

$catalog = AbilityCatalog::readFile(AbilityCatalog::shippedFile());
$base['features'][] = ['id'=>'feature_1779505358013_f259416c0eb728','title'=>'Mushroomborn','text'=>'Increase your recovery value by 3.'];
$display = AbilityCatalog::resolveSheet($base,$catalog);
$twice = AbilityCatalog::resolveSheet($display,$catalog);
$heal = SheetChanges::useRecovery($twice);
progressCheck($heal['recoveryValue'] === 29 && $heal['currentStamina'] === 49 && $heal['currentRecoveries'] === 1,
    'One third of 78 plus one feature bonus, regardless of the saved number or repeated reads');
$raw = AbilityCatalog::stripResolved($twice,$catalog);
progressCheck(!isset($raw['hero']['vitals']['featureRecoveryBonus']), 'The computed bonus is never stored as a second source');
$raw['features'] = [];
progressCheck(SheetChanges::useRecovery($raw)['recoveryValue'] === 26, 'Removing the feature removes the bonus');
echo "Hero progression and recovery checks passed.\n";
