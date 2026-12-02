<?php
require_once __DIR__ . '/../character_sheet/AtomicJsonFile.php';
require_once __DIR__ . '/../character_sheet/AbilityCatalog.php';

// Brandon, November 29, 2026: "instead of attaching the JSON to the character sheet, we attach it to the ability list
// in the background, and they just have the abilities listed on their character sheet ... it will need to be able to
// handle custom abilities ... if i select a kit for a character it needs to know to update all the other abilities
// selected that the kit connects to for that character only."

function check($condition, $label)
{
    if (!$condition) {
        fwrite(STDERR, "FAILED: " . $label . "\n");
        exit(1);
    }
}

$recipe = static fn ($amount) => ['schema' => 'ability-automation/v3', 'cards' => [['type' => 'effect', 'effects' => [['kind' => 'damage', 'amount' => $amount]]]]];
$kitRecipe = ['schema' => 'ability-automation/v3', 'cards' => [], 'modifiers' => [['label' => 'Shining Armor: melee weapon +2/+2/+2 damage', 'match' => ['keywordsAll' => ['Melee', 'Weapon'], 'reach' => 'melee'], 'apply' => ['damageBonusByTier' => [2, 2, 2]]]]];
$catalog = ['abilities' => ['fury-ability-1' => ['name' => 'Brutal Slam', 'automation' => $recipe(3)]], 'kits' => ['kit-shining-armor' => ['name' => 'Shining Armor', 'automation' => $kitRecipe]]];

// ---- reading a sheet: the pointer is filled in, an ability of the hero's own is left alone ----
$sheet = ['hero' => ['class' => 'Fury'], 'features' => [['id' => 'f1', 'title' => 'Growing Ferocity']], 'catalog' => ['kit' => 'kit-shining-armor'], 'actions' => ['mains' => [
    ['id' => 'a1', 'name' => 'Brutal Slam', 'catalogId' => 'fury-ability-1'],
    ['id' => 'a2', 'name' => 'My Own Trick', 'automation' => $recipe(9)],
    ['id' => 'a3', 'name' => 'Brutal Slam (mine)', 'catalogId' => 'fury-ability-1', 'automation' => $recipe(5)],
    ['id' => 'a4', 'name' => 'No Recipe Yet', 'catalogId' => 'fury-ability-77'],
]]];
$read = AbilityCatalog::resolveSheet($sheet, $catalog);
check($read['actions']['mains'][0]['automation'] === $recipe(3) && $read['actions']['mains'][0]['_fromCatalog'] === true, 'a pointer is given the catalog\'s recipe');
check($read['actions']['mains'][1]['automation'] === $recipe(9) && !isset($read['actions']['mains'][1]['_fromCatalog']), 'a custom ability keeps its own');
check($read['actions']['mains'][2]['automation'] === $recipe(5), 'a hero\'s own version of a catalog ability wins for that hero');
check(!isset($read['actions']['mains'][3]['automation']), 'no recipe in the catalog: nothing is made up');
$kitFeature = end($read['features']);
check($kitFeature['id'] === 'catalog-kit:kit-shining-armor' && $kitFeature['title'] === 'Kit: Shining Armor' && $kitFeature['automation'] === $kitRecipe, 'the kit arrives as a feature carrying its rules');
check(count($read['features']) === 2 && count(AbilityCatalog::resolveSheet($read, $catalog)['features']) === 2, 'and only once, however often the sheet is read');
check(!isset($sheet['actions']['mains'][0]['automation']), 'the stored sheet is not changed by reading it');

// ---- keeping a sheet: what was filled in is taken off again; a changed recipe stays as the hero's own ----
$edited = $read;
$edited['actions']['mains'][0]['description'] = 'edited text';
$kept = AbilityCatalog::stripResolved($edited, $catalog);
check(!isset($kept['actions']['mains'][0]['automation']) && !isset($kept['actions']['mains'][0]['_fromCatalog']) && $kept['actions']['mains'][0]['description'] === 'edited text', 'the catalog\'s recipe is not written onto the sheet');
check($kept['actions']['mains'][1]['automation'] === $recipe(9) && $kept['actions']['mains'][2]['automation'] === $recipe(5), 'custom and own recipes are kept');
check(count($kept['features']) === 1 && $kept['features'][0]['id'] === 'f1' && $kept['catalog']['kit'] === 'kit-shining-armor', 'the kit\'s feature is not kept, the pointer to the kit is');
$changed = $read;
$changed['actions']['mains'][0]['automation'] = $recipe(4);
check(AbilityCatalog::stripResolved($changed, $catalog)['actions']['mains'][0]['automation'] === $recipe(4), 'a recipe changed on the sheet stays, for that hero');
$reordered = $read;
$reordered['actions']['mains'][0]['automation'] = ['cards' => $recipe(3)['cards'], 'schema' => 'ability-automation/v3'];
check(!isset(AbilityCatalog::stripResolved($reordered, $catalog)['actions']['mains'][0]['automation']), 'the same recipe with its keys in another order is still the catalog\'s');

// ---- the transfer ----
$abilities = [
    ['id' => 'fury-ability-1', 'name' => 'Brutal Slam', 'owner' => 'fury'],
    ['id' => 'fury-ability-2', 'name' => 'Hit and Run', 'owner' => 'fury'],
    ['id' => 'censor-ability-9', 'name' => 'Grave Speech', 'owner' => 'censor'],
    ['id' => 'conduit-ability-9', 'name' => 'Grave Speech', 'owner' => 'conduit'],
    ['id' => 'shadow-ability-3', 'name' => 'Teamwork Has Its Place', 'owner' => 'shadow'],
];
$kits = [['id' => 'kit-shining-armor', 'name' => 'Shining Armor']];
$sheets = [
    'frunk' => ['hero' => ['class' => 'Fury', 'kit' => ['name' => 'Shining Armor']], 'actions' => ['mains' => [
        ['id' => 'x1', 'name' => 'Brutal Slam ', 'automation' => $recipe(3)],          // the catalog has the same
        ['id' => 'x2', 'name' => 'Hit and Run', 'automation' => $recipe(7)],           // the catalog has none: it moves
        ['id' => 'x3', 'name' => 'Frunk\'s Special', 'automation' => $recipe(1)],      // his own invention
        ['id' => 'x4', 'name' => 'Grave Speech', 'automation' => $recipe(2)],          // two classes have it, not his
        ['id' => 'x5', 'name' => 'Teamwork Has Its Place'],                            // another class's, the only one of that name
    ]]],
    'second' => ['hero' => ['class' => 'fury'], 'actions' => ['mains' => [
        ['id' => 'y1', 'name' => 'Hit and Run', 'automation' => $recipe(8)],           // differs from what just moved
        ['id' => 'y2', 'name' => 'Brutal Slam', 'catalogId' => 'fury-ability-1'],      // already a pointer
    ]]],
    '_vttOperations' => ['not' => 'a sheet'],
];
$plan = AbilityCatalog::planTransfer($sheets, ['abilities' => ['fury-ability-1' => ['name' => 'Brutal Slam', 'automation' => $recipe(3)]], 'kits' => []], ['abilities' => [], 'kits' => []], $abilities, $kits);
$frunk = $plan['sheets']['frunk']['actions']['mains'];
check($frunk[0]['catalogId'] === 'fury-ability-1' && !isset($frunk[0]['automation']), 'the same recipe: the sheet\'s copy is dropped');
check($frunk[1]['catalogId'] === 'fury-ability-2' && !isset($frunk[1]['automation']) && $plan['site']['abilities']['fury-ability-2']['automation'] === $recipe(7), 'a recipe the catalog lacks moves there');
check(!isset($frunk[2]['catalogId']) && $frunk[2]['automation'] === $recipe(1), 'an invention stays as it is');
check(!isset($frunk[3]['catalogId']) && $frunk[3]['automation'] === $recipe(2), 'a name two other classes share is not guessed at');
check($frunk[4]['catalogId'] === 'shadow-ability-3', 'another class\'s ability is found when it is the only one of that name');
$second = $plan['sheets']['second']['actions']['mains'];
check($second[0]['catalogId'] === 'fury-ability-2' && $second[0]['automation'] === $recipe(8), 'a recipe that differs from the catalog\'s stays with that hero');
check($plan['counts'] === ['pointed' => 4, 'moved' => 1, 'dropped' => 1, 'kept' => 1, 'custom' => 2, 'already' => 1], 'the count: ' . json_encode($plan['counts']));
check(!isset($plan['sheets']['frunk']['catalog']) && $plan['sheets']['_vttOperations'] === ['not' => 'a sheet'], 'the kit is only named unless asked; what is not a sheet is untouched');
$linked = AbilityCatalog::planTransfer($sheets, ['abilities' => [], 'kits' => []], ['abilities' => [], 'kits' => []], $abilities, $kits, true);
check($linked['sheets']['frunk']['catalog']['kit'] === 'kit-shining-armor', 'asked for, the kit is linked');
$again = AbilityCatalog::planTransfer($plan['sheets'], ['abilities' => ['fury-ability-1' => ['name' => 'Brutal Slam', 'automation' => $recipe(3)]], 'kits' => []], $plan['site'], $abilities, $kits);
check($again['counts']['moved'] === 0 && $again['counts']['pointed'] === 0 && $again['sheets'] === $plan['sheets'], 'done twice, the second time changes nothing');

// ---- useCatalog: a recipe that differs from the catalog's gives way to it ----
$use = AbilityCatalog::planTransfer($sheets, ['abilities' => ['fury-ability-1' => ['name' => 'Brutal Slam', 'automation' => $recipe(3)]], 'kits' => []], ['abilities' => [], 'kits' => []], $abilities, $kits, false, [], true);
$useSecond = $use['sheets']['second']['actions']['mains'];
check($useSecond[0]['catalogId'] === 'fury-ability-2' && !isset($useSecond[0]['automation']), 'asked to, a differing recipe is taken off and the catalog\'s is used');
check($use['counts']['replaced'] === 1 && $use['counts']['kept'] === 0, 'the count says so: ' . json_encode($use['counts']));
check($use['sheets']['frunk']['actions']['mains'][2]['automation'] === $recipe(1), 'an invention is still left as it is');
$overridden = ['third' => ['hero' => ['class' => 'Fury'], 'actions' => ['mains' => [
    ['id' => 'z1', 'name' => 'Brutal Slam', 'catalogId' => 'fury-ability-1', 'automation' => $recipe(9)],
]]]];
$catalogOnly = ['abilities' => ['fury-ability-1' => ['name' => 'Brutal Slam', 'automation' => $recipe(3)]], 'kits' => []];
$leftAlone = AbilityCatalog::planTransfer($overridden, $catalogOnly, ['abilities' => [], 'kits' => []], $abilities, $kits);
check($leftAlone['sheets']['third']['actions']['mains'][0]['automation'] === $recipe(9), 'without it, a pointer that carries its own recipe keeps it');
$takenOff = AbilityCatalog::planTransfer($overridden, $catalogOnly, ['abilities' => [], 'kits' => []], $abilities, $kits, false, [], true);
check(!isset($takenOff['sheets']['third']['actions']['mains'][0]['automation']) && $takenOff['counts']['replaced'] === 1, 'with it, that recipe is taken off too');

// ---- links: an entry whose name does not say which ability it is ----
$named = ['cal' => ['hero' => ['class' => 'Censor'], 'actions' => ['mains' => [
    ['id' => 'c1', 'name' => 'Morelia Punish and Defend', 'automation' => $recipe(6)],
], 'triggers' => [
    ['id' => 'c2', 'name' => 'Grave Speech - Part Two', 'automation' => $recipe(2)],
    ['id' => 'c3', 'name' => 'Brutal Slam', 'automation' => $recipe(1)],
    ['id' => 'c4', 'name' => 'Something Else', 'automation' => $recipe(4)],
]]]];
$links = ['cal' => ['Morelia Punish and Defend' => 'censor-ability-9', 'c2' => 'censor-ability-9#part-two', 'brutal slam' => 'custom', 'Something Else' => 'no-such-ability']];
$told = AbilityCatalog::planTransfer($named, ['abilities' => [], 'kits' => []], ['abilities' => [], 'kits' => []], $abilities, $kits, false, $links);
check($told['sheets']['cal']['actions']['mains'][0]['name'] === 'Morelia Punish and Defend', 'a linked entry keeps the name the player gave it');
check($told['sheets']['cal']['actions']['mains'][0]['catalogId'] === 'censor-ability-9' && $told['site']['abilities']['censor-ability-9']['automation'] === $recipe(6), 'a link by the entry\'s name points it and moves its recipe');
check($told['sheets']['cal']['actions']['triggers'][0]['catalogId'] === 'censor-ability-9#part-two' && $told['site']['abilities']['censor-ability-9#part-two']['automation'] === $recipe(2), 'a part of an ability has a recipe of its own');
check(!isset($told['sheets']['cal']['actions']['triggers'][1]['catalogId']), '"custom" keeps an entry the hero\'s own, whatever it is called');
check(!isset($told['sheets']['cal']['actions']['triggers'][2]['catalogId']) && $told['sheets']['cal']['actions']['triggers'][2]['automation'] === $recipe(4), 'a link to nothing changes nothing');
$partRead = AbilityCatalog::resolveSheet($told['sheets']['cal'], $told['site']);
check($partRead['actions']['triggers'][0]['automation'] === $recipe(2) && $partRead['actions']['mains'][0]['automation'] === $recipe(6), 'and each is given its own recipe when the sheet is read');

// ---- one sheet's part of the catalog, read without decoding all of it ----
$cacheDir = sys_get_temp_dir() . '/ability-catalog-cache-' . bin2hex(random_bytes(4));
mkdir($cacheDir);
$whole = AbilityCatalog::load($cacheDir, true);
$someIds = array_slice(array_keys($whole['abilities']), 40, 12);
$someKit = array_keys($whole['kits'])[3];
$pointing = ['actions' => ['mains' => array_map(static fn ($id) => ['name' => 'x', 'catalogId' => $id], $someIds), 'triggers' => [['name' => 'own', 'automation' => $recipe(1)], ['name' => 'gone', 'catalogId' => 'no-such-ability']]], 'catalog' => ['kit' => $someKit]];
check(AbilityCatalog::idsOnSheet($pointing) === ['abilities' => [...$someIds, 'no-such-ability'], 'kits' => [$someKit]], 'the ids a sheet points at');
$reset = static function () { $loaded = new ReflectionProperty(AbilityCatalog::class, 'loaded'); $loaded->setAccessible(true); $loaded->setValue(null, []); };
$reset();
$part = AbilityCatalog::forSheet($cacheDir, $pointing);
check(is_file($cacheDir . '/catalog_cache/index.json') && count(glob($cacheDir . '/catalog_cache/*.dat')) === 1, 'the catalog is cut up beside the sheets the first time it is asked for');
check(array_keys($part['abilities']) === $someIds && array_keys($part['kits']) === [$someKit], 'one sheet is given only what it points at');
foreach ($someIds as $id) check($part['abilities'][$id] === $whole['abilities'][$id], 'and each recipe is the catalog\'s own: ' . $id);
check($part['kits'][$someKit] === $whole['kits'][$someKit], 'the kit too');
check(AbilityCatalog::resolveSheet($pointing, $part) === AbilityCatalog::resolveSheet($pointing, $whole), 'a sheet reads the same from its part as from the whole catalog');
check(AbilityCatalog::stripResolved(AbilityCatalog::resolveSheet($pointing, $part), $part) === AbilityCatalog::stripResolved(AbilityCatalog::resolveSheet($pointing, $whole), $whole), 'and is kept the same');
$reset();
$loadedBefore = (new ReflectionProperty(AbilityCatalog::class, 'loaded'));
$loadedBefore->setAccessible(true);
AbilityCatalog::forSheet($cacheDir, $pointing);
check($loadedBefore->getValue() === [], 'the second reading does not decode the whole catalog');
check(AbilityCatalog::forSheet($cacheDir, ['actions' => ['mains' => [['name' => 'own']]]]) === ['abilities' => [], 'kits' => []], 'a sheet that points at nothing reads nothing');
// The site's own catalog changes: the cut-up copy is made again and the new recipe is read.
AbilityCatalog::writeSite($cacheDir, ['abilities' => [$someIds[0] => ['name' => 'Changed here', 'automation' => $recipe(42)]], 'kits' => []]);
$reset();
$after = AbilityCatalog::forSheet($cacheDir, $pointing);
check($after['abilities'][$someIds[0]]['automation'] === $recipe(42), 'a recipe changed on the site is the one read afterwards');
check(count(glob($cacheDir . '/catalog_cache/*.dat')) === 1, 'and the earlier copy is cleared away');
// A broken copy: the whole catalog is read instead, with the same answer.
file_put_contents(glob($cacheDir . '/catalog_cache/*.dat')[0], 'not the catalog');
$reset();
check(AbilityCatalog::forSheet($cacheDir, $pointing) === $after, 'a damaged copy falls back to the whole catalog');
array_map('unlink', array_merge(glob($cacheDir . '/catalog_cache/*') ?: [], glob($cacheDir . '/*.json') ?: []));
@rmdir($cacheDir . '/catalog_cache'); @rmdir($cacheDir);
$reset();

// ---- the real files: every ability and kit of the rules has an id, and the shipped catalog only names those ----
$real = AbilityCatalog::rulesAbilities();
$ids = array_column($real, 'id');
check(count($real) > 500 && count($ids) === count(array_unique($ids)), 'the rules hold ' . count($real) . ' abilities, each with its own id');
$shipped = AbilityCatalog::readFile(AbilityCatalog::shippedFile());
check(count($shipped['kits']) === count(AbilityCatalog::rulesKits()), 'every kit has its rules in the shipped catalog');
// The two free strikes every builder-made hero has are not abilities of the rules (ability-catalog.mjs BASIC_ABILITIES).
foreach (array_keys($shipped['abilities']) as $id) check(in_array($id, $ids, true) || in_array($id, ['basic-strike-melee', 'basic-strike-ranged'], true), 'the catalog names an ability the rules do not have: ' . $id);

// ---- the site's part is kept beside the sheets and wins ----
$dir = sys_get_temp_dir() . '/ability-catalog-test-' . bin2hex(random_bytes(4));
mkdir($dir);
$firstId = array_key_first($shipped['abilities']);
AbilityCatalog::writeSite($dir, ['abilities' => [$firstId => ['name' => 'Changed here', 'automation' => $recipe(42)]], 'kits' => []]);
$merged = AbilityCatalog::load($dir, true);
check($merged['abilities'][$firstId]['automation'] === $recipe(42) && count($merged['abilities']) === count($shipped['abilities']), 'a recipe kept on the site wins over the shipped one');
@unlink(AbilityCatalog::siteFile($dir));
@rmdir($dir);

echo "ability catalog test passed\n";
