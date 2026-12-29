<?php
declare(strict_types=1);
// Every Monster Creator monster is a token in the token library (Brandon, October 27, 2026; lib/MonsterTokens.php):
// in a folder for its tab, with its picture, footprint, stamina and the enemy side; what the Director sets on such a
// token (size, side, stamina, picture) wins and is kept per monster; a monster with no stamina or picture still works.
function testCheck(bool $ok, string $message): void { if (!$ok) throw new RuntimeException($message); }

require_once __DIR__ . '/../../../lib/MonsterTokens.php';
require_once __DIR__ . '/../../../lib/MonsterAutomationCatalog.php';

$known = ['name' => 'A test strike', 'automation' => ['cards' => [
    ['type' => 'target', 'count' => 2], ['type' => 'powerRoll', 'attribute' => 'Reason'],
]]];
$before = ['id' => 'one', 'name' => 'Original', 'abilities' => ['action' => [$known], 'maneuver' => [$known]]];
$roll = ['revision' => MonsterAutomationCatalog::revision($known), 'targetTiers' => true];
$recipes = ['one' => ['action' => [$known['name'] => $roll]]];
$after = MonsterAutomationCatalog::forLibrary($before, $recipes);
testCheck($after['abilities']['action'][0]['automation']['cards'][1]['targetTiers'] === true,
    'An exact revision can opt into per-target tiers.');
testCheck($after['abilities']['maneuver'][0] === $known && $before['abilities']['action'][0] === $known,
    'The original, other categories, and saved snapshots stay intact.');
$passiveRecipe = ['cards' => [], 'passives' => [['kind' => 'movement', 'stopAdjacentShifts' => true]]];
$passiveOnly = ['one' => ['action' => [$known['name'] => ['revision' => $roll['revision'], 'automation' => $passiveRecipe]]]];
testCheck(MonsterAutomationCatalog::forLibrary($before, $passiveOnly)['abilities']['action'][0]['automation'] === $passiveRecipe,
    'A passive can replace a reminder even when it has no active steps.');
testCheck($roll['revision'] === MonsterAutomationCatalog::revision(array_reverse($known, true)),
    'A serialized object can have different key order.');
$changed = $before;
$changed['abilities']['action'][0]['automation']['cards'][1]['attribute'] = 'Agility';
testCheck(MonsterAutomationCatalog::forLibrary($changed, $recipes) === $changed,
    'Changing one value in a custom automation protects the whole card.');
$changed['abilities']['action'][0] = $known;
$changed['abilities']['action'][0]['effect'] = 'House rule';
testCheck(MonsterAutomationCatalog::forLibrary($changed, $recipes) === $changed, 'A GM text edit wins too.');
$changed['abilities']['action'][0] = $known;
$changed['abilities']['action'][0]['automation']['cards'] = array_reverse($known['automation']['cards']);
testCheck(MonsterAutomationCatalog::forLibrary($changed, $recipes) === $changed, 'List order is significant.');
$new = ['cards' => [['type' => 'effect', 'effects' => [['kind' => 'heal', 'amount' => 2]]]]];
$recipes['one']['action'][$known['name']]['automation'] = $new;
$upgraded = MonsterAutomationCatalog::forLibrary($before, $recipes);
testCheck($upgraded['abilities']['action'][0]['automation'] === $new, 'An exact match can receive a replacement recipe.');
testCheck(MonsterAutomationCatalog::forLibrary($upgraded, $recipes) === $upgraded, 'Reapplying is safe.');
$instructions = $before;
$instructions['abilities']['action'][0]['effect'] = 'Roll once. Apply by hand. Choose the destination.';
$entry = ['revision' => MonsterAutomationCatalog::revision($instructions['abilities']['action'][0]),
    'automation' => $new, 'guidance' => ['replace' => 'Apply by hand.', 'with' => 'Confirm the result.']];
$guide = ['one' => ['action' => [$known['name'] => $entry]]];
$updated = MonsterAutomationCatalog::forLibrary($instructions, $guide);
testCheck($updated['abilities']['action'][0]['effect'] === 'Roll once. Confirm the result. Choose the destination.',
    'A repaired card no longer tells the GM to do the effect twice.');
$instructions['abilities']['action'][0]['effect'] .= ' House rule.';
testCheck(MonsterAutomationCatalog::forLibrary($instructions, $guide) === $instructions, 'Preserve GM wording and automation together.');
$template = ['id' => 't', 'name' => 'My token', 'monsterId' => 'one', 'monster' => $before,
    'imageUrl' => '/mine.png', 'size' => '2x2', 'hp' => 22, 'team' => 'ally'];
$templates = ['items' => [$template, ['type' => 'pc'] + $template, ['type' => 'hero'] + $template,
    ['type' => 'player'] + $template, ['monsterId' => 'other'] + $template, ['monsterId' => ''] + $template]];
$out = MonsterTokens::merge($templates, [], ['one' => $upgraded]);
testCheck($out['items'][0] === array_replace($template, ['monster' => $upgraded]) && $templates['items'][0] === $template,
    'Only the outbound template stat block changes. Storage, art, size, side and HP remain intact.');
foreach (array_slice($templates['items'], 1, null, true) as $index => $untouched) {
    testCheck($out['items'][$index] === $untouched, 'Never relink a PC, an unlinked token or a mismatched snapshot.');
}

$catalog = [
    'm1' => ['id' => 'm1', 'name' => 'Orchard Tender', 'footprint' => '2x2', 'stamina' => 40, 'imageUrl' => '/img/tender.png', 'sourceFolderParts' => ['Gravity Orchard', 'Foes']],
    'm2' => ['id' => 'm2', 'name' => 'Ash wisp', 'size' => '1S', 'stamina' => 0, 'imageUrl' => null, 'sourceFolderParts' => []],
];
$own = ['folders' => [['id' => 'tfd_pc', 'name' => "PC's"]], 'items' => [['id' => 'tok_cal', 'name' => 'Cal', 'folderId' => 'tfd_pc']]];

$merged = MonsterTokens::merge($own, [], $catalog);
testCheck($merged['items'][0]['id'] === 'tok_cal' && $merged['folders'][0]['id'] === 'tfd_pc', 'The Director\'s own folders and tokens come first, unchanged');
$byId = array_column($merged['items'], null, 'id');
$tender = $byId['mon_m1'];
testCheck($tender['monsterId'] === 'm1' && $tender['source'] === 'monster-creator', 'A monster\'s token is linked to it');
testCheck($tender['size'] === '2x2' && $tender['hp'] === 40 && $tender['team'] === 'enemy' && $tender['imageUrl'] === '/img/tender.png', 'Its footprint, stamina, the enemy side and its picture');
$folders = array_column($merged['folders'], 'name', 'id');
testCheck(($folders[$tender['folderId']] ?? '') === 'Monster Creator · Gravity Orchard / Foes', 'In a folder named after its tab and sub-tab');
$wisp = $byId['mon_m2'];
testCheck(!array_key_exists('hp', $wisp), 'No stamina set: blank, not 0');
testCheck(strncmp($wisp['imageUrl'], 'data:image/svg+xml;base64,', 26) === 0, 'No picture: a round badge with its initials');
testCheck(($folders[$wisp['folderId']] ?? '') === 'Monster Creator · Other monsters', 'Not on a tab: under Other monsters');
testCheck($wisp['size'] === '1x1', 'Size 1S is one square');

$edited = array_column(MonsterTokens::merge($own, ['m1' => ['size' => '3x3', 'team' => 'ally', 'hp' => 55, 'imageUrl' => '/tok/framed.png']], $catalog)['items'], null, 'id')['mon_m1'];
testCheck($edited['size'] === '3x3' && $edited['team'] === 'ally' && $edited['hp'] === 55, 'The Director\'s size, side and stamina win');
testCheck($edited['imageUrl'] === '/tok/framed.png' && $edited['sourceImageUrl'] === '/img/tender.png', 'His framed picture is used; the monster\'s own is kept to go back to');
testCheck(MonsterTokens::isMonsterToken('mon_m1') && !MonsterTokens::isMonsterToken('tok_cal') && MonsterTokens::monsterIdOf('mon_m1') === 'm1', 'Monster token ids');

echo "PASS monster tokens: linked, sized, foldered, blank stamina, initials badge, the Director's changes win\n";
