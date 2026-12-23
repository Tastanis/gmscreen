<?php
// Character Sheet Inventory API
// Standalone handler for the character sheet Inventory tab.
// Data lives in dnd/data/character_inventory.json.
require_once __DIR__ . '/AtomicJsonFile.php';
require_once __DIR__ . '/InventoryEffectTable.php';

if (session_status() === PHP_SESSION_NONE) {
    session_start();
}
require_once __DIR__ . '/../includes/players.php'; players_gate(); // a player turned off is logged out

header('Content-Type: application/json');

if (!isset($_SESSION['logged_in']) || $_SESSION['logged_in'] !== true || !isset($_SESSION['user'])) {
    echo json_encode(array('success' => false, 'error' => 'Not authenticated'));
    exit;
}

$ciUser = strtolower((string) $_SESSION['user']);
$ciIsGm = strcasecmp((string) $_SESSION['user'], 'GM') === 0;

define('CI_DATA_FILE', __DIR__ . '/../data/character_inventory.json');
define('CI_IMAGES_DIR', __DIR__ . '/../images');
define('CI_IMAGES_WEB_PATH', '/dnd/images');

// Every player on the site's list, on or off (includes/players.php): a new one gets a tab, an off one keeps theirs.
$CI_TABS = array_merge(players_ids(), array('shared', 'gm'));
$CI_CHARACTER_TABS = players_ids();

function ciLoadData()
{
    global $CI_TABS;

    $data = array();
    if (is_file(CI_DATA_FILE)) {
        $contents = file_get_contents(CI_DATA_FILE);
        $decoded = json_decode((string) $contents, true);
        if ($contents === false || !is_array($decoded)) ciFail('Inventory data could not be read. No changes were saved.');
        $data = $decoded;
    }

    foreach ($CI_TABS as $tab) {
        if (!isset($data[$tab]) || !is_array($data[$tab])) {
            $data[$tab] = array('items' => array());
        }
        if (!isset($data[$tab]['items']) || !is_array($data[$tab]['items'])) {
            $data[$tab]['items'] = array();
        }
    }

    return $data;
}

function ciSaveData($data)
{
    $dir = dirname(CI_DATA_FILE);
    if (!is_dir($dir)) {
        mkdir($dir, 0755, true);
    }

    try {
        return AtomicJsonFile::write(CI_DATA_FILE, $data);
    } catch (Throwable $error) {
        error_log('Inventory save failed: ' . $error->getMessage());
        return false;
    }
}

function ciGenerateId($prefix = 'item')
{
    return $prefix . '_' . time() . '_' . substr(str_shuffle('abcdefghijklmnopqrstuvwxyz0123456789'), 0, 9);
}

function ciCanEditTab($tab, $user, $isGm)
{
    if ($isGm) {
        return true;
    }
    if ($tab === $user) {
        return true;
    }
    if ($tab === 'shared') {
        return true;
    }
    return false;
}

function ciCanUpdateCharges($data, $tab, $index, $user, $isGm)
{
    global $CI_CHARACTER_TABS;

    if ($isGm) {
        return true;
    }
    if ($tab === 'shared' || $tab === 'gm' || $tab === $user) {
        $item = isset($data[$tab]['items'][$index]) && is_array($data[$tab]['items'][$index])
            ? $data[$tab]['items'][$index]
            : array();
        return !array_key_exists('visible', $item) || $item['visible'] !== false;
    }
    return in_array($tab, $CI_CHARACTER_TABS, true) && $tab === $user;
}

function ciNormalizeEffectSections($value, $legacyEffect = '', $preserveEmpty = false, $previous = array())
{
    $sections = array();

    if (is_string($value)) {
        $decoded = json_decode($value, true);
        $value = is_array($decoded) ? $decoded : array();
    }

    if (is_array($value)) {
        foreach ($value as $section) {
            if (!is_array($section)) {
                continue;
            }

            $id = isset($section['id']) ? trim((string) $section['id']) : '';
            $title = isset($section['title']) ? trim((string) $section['title']) : '';
            $cost = isset($section['cost']) ? trim((string) $section['cost']) : '';
            $text = isset($section['text']) ? (string) $section['text'] : '';
            $hasCharges = !empty($section['hasCharges']);
            $charges = $section['charges'] ?? 0;
            if (isset($section['hasCharges']) && !is_bool($section['hasCharges'])) ciFail('Effect hasCharges must be true or false.');
            if (!is_int($charges) || $charges < 0 || $charges > 999) ciFail('Effect charges must be a whole number from 0 to 999.');
            $table = null;
            $tableSupplied = array_key_exists('table', $section);
            if ($tableSupplied) {
                try { $table = InventoryEffectTable::normalize($section['table']); }
                catch (InvalidArgumentException $error) { ciFail($error->getMessage()); }
            } else {
                foreach ($previous as $oldSection) {
                    if (is_array($oldSection) && ($oldSection['id'] ?? '') === $id) {
                        $table = $oldSection['table'] ?? null;
                        break;
                    }
                }
            }

            if (!$preserveEmpty && $title === '' && $cost === '' && trim($text) === '' && $table === null && !$hasCharges) {
                continue;
            }

            if ($id === '') {
                $id = ciGenerateId('effect');
            }

            $sections[] = array(
                'id' => substr($id, 0, 80),
                'title' => substr($title, 0, 120),
                'cost' => substr($cost, 0, 80),
                'text' => substr($text, 0, 4000)
            );
            if ($table !== null) $sections[count($sections) - 1]['table'] = $table;
            if (array_key_exists('hasCharges', $section) || array_key_exists('charges', $section)) {
                $sections[count($sections) - 1]['hasCharges'] = $hasCharges;
                $sections[count($sections) - 1]['charges'] = $charges;
            } else {
                foreach ($previous as $oldSection) {
                    if (($oldSection['id'] ?? '') === $id && array_key_exists('hasCharges', $oldSection)) {
                        $sections[count($sections) - 1]['hasCharges'] = $oldSection['hasCharges'];
                        $sections[count($sections) - 1]['charges'] = $oldSection['charges'] ?? 0;
                        break;
                    }
                }
            }

            if (count($sections) >= 20) {
                break;
            }
        }
    }

    $legacyEffect = trim((string) $legacyEffect);
    if (count($sections) === 0 && $legacyEffect !== '') {
        $sections[] = array(
            'id' => ciGenerateId('effect'),
            'title' => 'Effect',
            'cost' => '',
            'text' => substr($legacyEffect, 0, 4000)
        );
    }

    return $sections;
}

function ciBuildLegacyEffect($sections, $fallback = '')
{
    if (!is_array($sections) || count($sections) === 0) {
        return (string) $fallback;
    }

    $parts = array();
    foreach ($sections as $section) {
        if (!is_array($section)) {
            continue;
        }
        $title = isset($section['title']) ? trim((string) $section['title']) : '';
        $cost = isset($section['cost']) ? trim((string) $section['cost']) : '';
        $text = isset($section['text']) ? trim((string) $section['text']) : '';
        $heading = trim(implode(' - ', array_filter(array($title, $cost))));
        $parts[] = trim(($heading !== '' ? $heading . "\n" : '') . $text);
    }

    return implode("\n\n", array_filter($parts));
}

// Items use the same declarative V3 cards as actions. Never execute uploaded code.
function ciItemAutomation($value)
{
    if ($value === null) return null;
    $cards = is_array($value) ? ($value['cards'] ?? null) : null;
    if (!is_array($cards) || !array_is_list($cards) || !$cards || count($cards) > 100 ||
        ($value['schema'] ?? '') !== 'ability-automation/v3' || strlen(json_encode($value, JSON_THROW_ON_ERROR)) > 250000) {
        ciFail('Use ability-automation/v3 JSON with 1 to 100 cards, up to 250 KB.');
    }
    foreach ($cards as $card) {
        if (!is_array($card) || !in_array($card['type'] ?? '', array('target', 'powerRoll', 'requestedTest', 'effect', 'trigger', 'persistent', 'branch', 'choice'), true)) {
            ciFail('Unknown item automation card.');
        }
    }
    return $value;
}

function ciCleanItem($raw, $previous = array())
{
    $item = is_array($raw) ? $raw : array();

    $clean = array(
        'id' => isset($item['id']) && trim((string) $item['id']) !== '' ? substr(trim((string) $item['id']), 0, 80) : ciGenerateId(),
        'name' => isset($item['name']) ? substr((string) $item['name'], 0, 200) : '',
        'description' => isset($item['description']) ? substr((string) $item['description'], 0, 8000) : '',
        'keywords' => isset($item['keywords']) ? substr((string) $item['keywords'], 0, 500) : '',
        'image' => isset($item['image']) ? substr((string) $item['image'], 0, 500) : '',
        'visible' => isset($item['visible']) ? (bool) $item['visible'] : true,
        'hasCharges' => isset($item['hasCharges']) ? (bool) $item['hasCharges'] : false,
        'charges' => isset($item['charges']) ? max(0, min(999, (int) $item['charges'])) : 0
    );

    $clean['automation'] = ciItemAutomation(array_key_exists('automation', $item)
        ? $item['automation'] : ($previous['automation'] ?? null));
    $clean['effectSections'] = ciNormalizeEffectSections(
        isset($item['effectSections']) ? $item['effectSections'] : array(),
        isset($item['effect']) ? $item['effect'] : '',
        true,
        $previous['effectSections'] ?? array()
    );
    $clean['effect'] = ciBuildLegacyEffect($clean['effectSections'], isset($item['effect']) ? $item['effect'] : '');

    return $clean;
}

// Find an item by id inside a tab. Returns the index or -1.
function ciFindItemIndex($data, $tab, $itemId)
{
    if (!isset($data[$tab]['items']) || !is_array($data[$tab]['items'])) {
        return -1;
    }
    foreach ($data[$tab]['items'] as $index => $item) {
        if (is_array($item) && isset($item['id']) && (string) $item['id'] === (string) $itemId) {
            return $index;
        }
    }
    return -1;
}

// Items imported from the old dashboard inventory may reference images by
// either a relative ("images/foo.jpg") or absolute ("/dnd/images/foo.jpg")
// path, so usage checks match both forms.
function ciImagePathVariants($path)
{
    $path = (string) $path;
    if ($path === '') {
        return array();
    }
    $variants = array($path);
    if (strpos($path, CI_IMAGES_WEB_PATH . '/') === 0) {
        $variants[] = substr($path, strlen('/dnd/'));
    } elseif (strpos($path, 'images/') === 0) {
        $variants[] = '/dnd/' . $path;
    }
    return $variants;
}

function ciIsImageUsed($imagePath)
{
    $targets = ciImagePathVariants($imagePath);
    if (!count($targets)) {
        return true;
    }

    if (!is_readable(CI_DATA_FILE)) {
        return false;
    }
    $decoded = json_decode((string) file_get_contents(CI_DATA_FILE), true);
    if (!is_array($decoded)) {
        return false;
    }
    foreach ($decoded as $tab) {
        if (!isset($tab['items']) || !is_array($tab['items'])) {
            continue;
        }
        foreach ($tab['items'] as $item) {
            if (is_array($item) && !empty($item['image']) && in_array((string) $item['image'], $targets, true)) {
                return true;
            }
        }
    }

    return false;
}

function ciDeleteImageIfUnused($imagePath)
{
    if (empty($imagePath) || ciIsImageUsed($imagePath)) {
        return;
    }

    $relative = $imagePath;
    if (strpos($relative, CI_IMAGES_WEB_PATH . '/') === 0) {
        $relative = substr($relative, strlen(CI_IMAGES_WEB_PATH . '/'));
    } elseif (strpos($relative, 'images/') === 0) {
        $relative = substr($relative, strlen('images/'));
    } else {
        return;
    }

    // Only a picture an inventory stored ("<item>_<24 hex digits>.<ending>", or the older "item_..._<time>.<ending>"):
    // this folder holds the site's own pictures too, and an item's picture field can be set to anything by the
    // request that then deletes the item.
    $name = basename($relative);
    if (preg_match('/^(?:[A-Za-z0-9_-]*_[0-9a-f]{24}|item_[A-Za-z0-9_]+_\d{9,11})\.(?:jpe?g|png|gif|webp|bmp)$/iD', $name) !== 1 || ciIsImageNameUsed($name)) {
        return;
    }
    $file = CI_IMAGES_DIR . '/' . $name;
    if (is_file($file)) {
        unlink($file);
    }
}

/** Whether any item still shows the stored picture of that file name, however its path is spelt. */
function ciIsImageNameUsed($name)
{
    if (!is_readable(CI_DATA_FILE)) {
        return false;
    }
    $decoded = json_decode((string) file_get_contents(CI_DATA_FILE), true);
    foreach (is_array($decoded) ? $decoded : array() as $tab) {
        foreach ((isset($tab['items']) && is_array($tab['items'])) ? $tab['items'] : array() as $item) {
            if (is_array($item) && !empty($item['image']) && basename(str_replace('\\', '/', (string) $item['image'])) === $name) {
                return true;
            }
        }
    }
    return false;
}

function ciRevisionFields($field)
{
    if (in_array($field, array('charges', 'hasCharges'), true)) return array('charges', 'hasCharges');
    if (in_array($field, array('effect', 'effectSections'), true)) return array('effect', 'effectSections');
    return array($field);
}

function ciFieldRevisions($item, $fields = null)
{
    $fields = $fields ?? array('name', 'description', 'keywords', 'automation', 'effect', 'effectSections', 'visible', 'image', 'hasCharges', 'charges');
    $result = array();
    foreach ($fields as $field) {
        $values = array();
        foreach (ciRevisionFields($field) as $related) $values[$related] = $item[$related] ?? null;
        $result[$field] = hash('sha256', json_encode($values, JSON_THROW_ON_ERROR));
    }
    return $result;
}

function ciRespond($payload)
{
    // Response-only metadata: never write these derived revisions into inventory.
    if (isset($payload['item']) && is_array($payload['item'])) $payload['item']['_fieldRevisions'] = ciFieldRevisions($payload['item']);
    if (isset($payload['data']) && is_array($payload['data'])) {
        foreach ($payload['data'] as &$tab) {
            if (!isset($tab['items']) || !is_array($tab['items'])) continue;
            foreach ($tab['items'] as &$item) if (is_array($item)) $item['_fieldRevisions'] = ciFieldRevisions($item);
            unset($item);
        }
        unset($tab);
    }
    echo json_encode($payload);
    exit;
}

function ciCheckReviewedItem($item)
{
    if (!isset($_POST['expected_item_fields'])) return;
    $expected = json_decode((string) $_POST['expected_item_fields'], true);
    $current = ciFieldRevisions($item);
    if (!is_array($expected) || count($expected) !== count($current)) ciFail('Reload this item before changing it.');
    foreach ($current as $field => $revision) {
        if (!isset($expected[$field]) || !is_string($expected[$field]) || !hash_equals($revision, $expected[$field])) {
            ciFail('This item changed in another window. Reload it before changing it.');
        }
    }
}

function ciFail($message)
{
    ciRespond(array('success' => false, 'error' => $message));
}

$action = isset($_POST['action']) ? (string) $_POST['action'] : (isset($_GET['action']) ? (string) $_GET['action'] : '');

// Reading the inventory (the open tab repeats it) only reads the session, so it lets go of it here and the same
// player's other requests are not queued behind it. Every change keeps the session to its end, as before.
if ($action === 'load' && session_status() === PHP_SESSION_ACTIVE) {
    session_write_close();
}

// Lock a stable sibling file: the JSON destination is atomically replaced.
// Hold through the whole request so independent edits read the latest inventory.
$ciDirectory = dirname(CI_DATA_FILE);
if (!is_dir($ciDirectory) && !mkdir($ciDirectory, 0755, true) && !is_dir($ciDirectory)) {
    ciFail('Inventory storage is unavailable.');
}
$ciLock = fopen(CI_DATA_FILE . '.lock', 'c');
if ($ciLock === false || !flock($ciLock, $action === 'load' ? LOCK_SH : LOCK_EX)) {
    if (is_resource($ciLock)) fclose($ciLock);
    ciFail('Inventory storage is busy. Try again.');
}
register_shutdown_function(function () use ($ciLock) {
    flock($ciLock, LOCK_UN);
    fclose($ciLock);
});

switch ($action) {
    case 'load':
        $data = ciLoadData();

        // Hide invisible items from players entirely.
        if (!$ciIsGm) {
            foreach ($data as $tab => $tabData) {
                $data[$tab]['items'] = array_values(array_filter($tabData['items'], function ($item) {
                    return !is_array($item) || !array_key_exists('visible', $item) || $item['visible'] !== false;
                }));
            }
        }

        $lastModified = is_file(CI_DATA_FILE) ? filemtime(CI_DATA_FILE) : null;
        $contentRevision = hash('sha256', json_encode($data, JSON_THROW_ON_ERROR));
        ciRespond(array('success' => true, 'data' => $data, 'last_modified' => $lastModified, 'content_revision' => $contentRevision));
        break;

    case 'import_item':
    case 'add_item':
        $tab = isset($_POST['tab']) ? strtolower((string) $_POST['tab']) : '';
        if (!in_array($tab, $CI_TABS, true)) {
            ciFail('Invalid tab');
        }
        if (!ciCanEditTab($tab, $ciUser, $ciIsGm)) {
            ciFail('Permission denied');
        }

        $newItem = ciCleanItem(array(
            'id' => ciGenerateId(),
            'name' => 'New Item',
            'visible' => true,
            'effectSections' => array(array('id' => ciGenerateId('effect'), 'title' => '', 'cost' => '', 'text' => ''))
        ));

        if ($action === 'import_item') {
            $json = $_POST['item_data'] ?? '';
            if (!is_string($json) || strlen($json) > 1000000) ciFail('Use an item JSON file smaller than 1 MB.');
            $import = json_decode($json, true);
            if (!is_array($import) || !isset($import['name']) || !is_string($import['name']) || trim($import['name']) === '') ciFail('Item JSON needs a name.');
            $allowed = array('id', 'name', 'description', 'keywords', 'automation', 'effect', 'effectSections', 'image', 'visible', 'hasCharges', 'charges');
            foreach (array_keys($import) as $key) if (!in_array($key, $allowed, true)) ciFail('Unsupported item field: ' . $key);
            foreach (array('name'=>200, 'description'=>8000, 'keywords'=>500, 'effect'=>4000, 'image'=>500) as $key=>$limit) {
                if (isset($import[$key]) && (!is_string($import[$key]) || strlen($import[$key]) > $limit)) ciFail('Invalid or too long item ' . $key . '.');
            }
            foreach (array('visible', 'hasCharges') as $key) if (isset($import[$key]) && !is_bool($import[$key])) ciFail($key . ' must be true or false.');
            if (isset($import['charges']) && (!is_int($import['charges']) || $import['charges'] < 0 || $import['charges'] > 999)) ciFail('Charges must be a whole number from 0 to 999.');
            if (isset($import['effectSections'])) {
                if (!is_array($import['effectSections']) || !array_is_list($import['effectSections']) || count($import['effectSections']) > 20) ciFail('Use a list of up to 20 effects.');
                foreach ($import['effectSections'] as &$effect) {
                    if (!is_array($effect)) ciFail('Each effect must be an object.');
                    foreach (array_keys($effect) as $key) if (!in_array($key, array('id','title','cost','text','table','hasCharges','charges'), true)) ciFail('Unsupported effect field: ' . $key);
                    foreach (array('title'=>120,'cost'=>80,'text'=>4000) as $key=>$limit) if (isset($effect[$key]) && (!is_string($effect[$key]) || strlen($effect[$key]) > $limit)) ciFail('Invalid effect ' . $key . '.');
                    $effect['id'] = ciGenerateId('effect');
                }
                unset($effect);
            }
            $import['id'] = ciGenerateId();
            $newItem = ciCleanItem($import);
            if (isset($_FILES['image'])) {
                require_once __DIR__ . '/../includes/picture-store.php';
                try {
                    $importFile = PictureStore::store($_FILES['image'], CI_IMAGES_DIR, $newItem['id'] . '_' . bin2hex(random_bytes(12)));
                    $newItem['image'] = CI_IMAGES_WEB_PATH . '/' . $importFile;
                } catch (InvalidArgumentException $refused) {
                    ciFail($refused->getMessage());
                } catch (Throwable $failed) {
                    ciFail('Failed to save item image.');
                }
            }
        }

        $data = ciLoadData();
        $data[$tab]['items'][] = $newItem;

        if (ciSaveData($data)) {
            ciRespond(array('success' => true, 'item' => $newItem, 'tab' => $tab));
        }
        if (isset($importFile)) PictureStore::remove(CI_IMAGES_DIR, $importFile);
        ciFail('Failed to save data');
        break;

    case 'save_item':
        $tab = isset($_POST['tab']) ? strtolower((string) $_POST['tab']) : '';
        $itemData = isset($_POST['item_data']) ? json_decode((string) $_POST['item_data'], true) : null;

        if (!in_array($tab, $CI_TABS, true)) {
            ciFail('Invalid tab');
        }
        if (!ciCanEditTab($tab, $ciUser, $ciIsGm)) {
            ciFail('Permission denied');
        }
        if (!is_array($itemData) || empty($itemData['id'])) {
            ciFail('Invalid item data');
        }

        $data = ciLoadData();
        $index = ciFindItemIndex($data, $tab, substr(trim((string) $itemData['id']), 0, 80));
        if ($index >= 0) ciCheckReviewedItem($data[$tab]['items'][$index]);
        elseif (isset($_POST['expected_item_fields'])) ciFail('Item no longer exists.');
        $clean = ciCleanItem($itemData, $index >= 0 ? $data[$tab]['items'][$index] : array());

        if ($index >= 0) {
            $data[$tab]['items'][$index] = $clean;
        } else {
            $data[$tab]['items'][] = $clean;
        }

        if (ciSaveData($data)) {
            ciRespond(array('success' => true, 'item' => $clean));
        }
        ciFail('Failed to save data');
        break;

    case 'update_item_field':
        $tab = isset($_POST['tab']) ? strtolower((string) $_POST['tab']) : '';
        $itemId = isset($_POST['item_id']) ? (string) $_POST['item_id'] : '';
        $field = isset($_POST['field']) ? (string) $_POST['field'] : '';
        $value = isset($_POST['value']) ? $_POST['value'] : '';

        if (!in_array($tab, $CI_TABS, true)) {
            ciFail('Invalid tab');
        }
        $chargeFields = array('hasCharges', 'charges');
        $allowedFields = array('name', 'description', 'keywords', 'automation', 'effect', 'effectSections', 'visible', 'image', 'hasCharges', 'charges');
        if ($itemId === '' || !in_array($field, $allowedFields, true)) {
            ciFail('Invalid parameters');
        }

        $data = ciLoadData();
        $index = ciFindItemIndex($data, $tab, $itemId);
        if ($index < 0) {
            ciFail('Item not found');
        }

        if (!ciCanEditTab($tab, $ciUser, $ciIsGm)) {
            if (!in_array($field, $chargeFields, true) || !ciCanUpdateCharges($data, $tab, $index, $ciUser, $ciIsGm)) {
                ciFail('Permission denied');
            }
        }

        if (isset($_POST['expected_revision'])) {
            $expected = $_POST['expected_revision'];
            $revision = ciFieldRevisions($data[$tab]['items'][$index], array($field))[$field];
            if (!is_string($expected) || !hash_equals($revision, $expected)) {
                ciFail('This field changed in another window. Your edit was not saved; keep a copy of it before reloading.');
            }
        }

        if ($field === 'visible') {
            if (!$ciIsGm) {
                ciFail('Only the GM can change visibility');
            }
            $value = ($value === 'true' || $value === '1' || $value === 1 || $value === true);
        }

        if ($field === 'hasCharges') {
            $value = ($value === 'true' || $value === '1' || $value === 1 || $value === true);
        } elseif ($field === 'charges') {
            $value = max(0, min(999, (int) $value));
            $data[$tab]['items'][$index]['hasCharges'] = true;
        } elseif ($field === 'automation') {
            if (!is_string($value)) ciFail('Expected automation JSON.');
            $value = json_decode($value, true);
            if (json_last_error() !== JSON_ERROR_NONE) ciFail('Invalid automation JSON.');
            $value = ciItemAutomation($value);
        } elseif ($field === 'effectSections') {
            $value = ciNormalizeEffectSections(
                $value,
                isset($data[$tab]['items'][$index]['effect']) ? $data[$tab]['items'][$index]['effect'] : '',
                true,
                $data[$tab]['items'][$index]['effectSections'] ?? array()
            );
            $data[$tab]['items'][$index]['effect'] = ciBuildLegacyEffect(
                $value,
                isset($data[$tab]['items'][$index]['effect']) ? $data[$tab]['items'][$index]['effect'] : ''
            );
        } elseif ($field === 'effect' && empty($data[$tab]['items'][$index]['effectSections'])) {
            $data[$tab]['items'][$index]['effectSections'] = ciNormalizeEffectSections(array(), $value);
        }

        $data[$tab]['items'][$index][$field] = $value;

        if (ciSaveData($data)) {
            ciRespond(array('success' => true, 'field_revisions' => ciFieldRevisions($data[$tab]['items'][$index], ciRevisionFields($field))));
        }
        ciFail('Failed to save data');
        break;

    case 'delete_item':
        $tab = isset($_POST['tab']) ? strtolower((string) $_POST['tab']) : '';
        $itemId = isset($_POST['item_id']) ? (string) $_POST['item_id'] : '';

        if (!in_array($tab, $CI_TABS, true)) {
            ciFail('Invalid tab');
        }
        if (!ciCanEditTab($tab, $ciUser, $ciIsGm)) {
            ciFail('Permission denied');
        }

        $data = ciLoadData();
        $index = ciFindItemIndex($data, $tab, $itemId);
        if ($index < 0) {
            ciFail('Item not found');
        }

        ciCheckReviewedItem($data[$tab]['items'][$index]);
        $removed = $data[$tab]['items'][$index];
        array_splice($data[$tab]['items'], $index, 1);

        if (ciSaveData($data)) {
            ciDeleteImageIfUnused(isset($removed['image']) ? $removed['image'] : '');
            ciRespond(array('success' => true));
        }
        ciFail('Failed to save data');
        break;

    case 'duplicate_item':
        if (!$ciIsGm) {
            ciFail('Only the GM can duplicate items');
        }

        $tab = isset($_POST['tab']) ? strtolower((string) $_POST['tab']) : '';
        $itemId = isset($_POST['item_id']) ? (string) $_POST['item_id'] : '';

        if (!in_array($tab, $CI_TABS, true)) {
            ciFail('Invalid tab');
        }

        $data = ciLoadData();
        $index = ciFindItemIndex($data, $tab, $itemId);
        if ($index < 0) {
            ciFail('Item not found');
        }

        ciCheckReviewedItem($data[$tab]['items'][$index]);
        $copy = ciCleanItem($data[$tab]['items'][$index]);
        $copy['id'] = ciGenerateId();
        foreach ($copy['effectSections'] as $i => $section) {
            $copy['effectSections'][$i]['id'] = ciGenerateId('effect');
        }
        $data[$tab]['items'][] = $copy;

        if (ciSaveData($data)) {
            ciRespond(array('success' => true, 'item' => $copy, 'tab' => $tab));
        }
        ciFail('Failed to save data');
        break;

    case 'share_item':
        $fromTab = isset($_POST['from_tab']) ? strtolower((string) $_POST['from_tab']) : '';
        $toTab = isset($_POST['to_tab']) ? strtolower((string) $_POST['to_tab']) : 'shared';
        $itemId = isset($_POST['item_id']) ? (string) $_POST['item_id'] : '';

        if (!in_array($fromTab, $CI_TABS, true) || !in_array($toTab, array('shared', 'gm'), true)) {
            ciFail('Invalid tab');
        }
        if ($fromTab === $toTab) {
            ciFail('Item is already there');
        }
        if (!$ciIsGm && ($fromTab !== $ciUser || $toTab !== 'shared')) {
            ciFail('You can only send items from your own inventory to the shared folder');
        }

        $data = ciLoadData();
        $index = ciFindItemIndex($data, $fromTab, $itemId);
        if ($index < 0) {
            ciFail('Item not found');
        }

        ciCheckReviewedItem($data[$fromTab]['items'][$index]);
        $moved = ciCleanItem($data[$fromTab]['items'][$index]);
        $moved['id'] = ciGenerateId();
        array_splice($data[$fromTab]['items'], $index, 1);
        $data[$toTab]['items'][] = $moved;

        if (ciSaveData($data)) {
            ciRespond(array('success' => true, 'item' => $moved, 'to_tab' => $toTab));
        }
        ciFail('Failed to save data');
        break;

    case 'take_item':
        if ($ciIsGm) {
            ciFail('GMs cannot take items');
        }

        $fromTab = isset($_POST['from_tab']) ? strtolower((string) $_POST['from_tab']) : '';
        $itemId = isset($_POST['item_id']) ? (string) $_POST['item_id'] : '';
        $toTab = $ciUser;

        if (!in_array($fromTab, array('gm', 'shared'), true)) {
            ciFail('Can only take items from the GM or shared sections');
        }
        if (!in_array($toTab, $CI_CHARACTER_TABS, true)) {
            ciFail('Invalid target tab');
        }

        $data = ciLoadData();
        $index = ciFindItemIndex($data, $fromTab, $itemId);
        if ($index < 0) {
            ciFail('Item not found');
        }

        $moved = ciCleanItem($data[$fromTab]['items'][$index]);
        if ($moved['visible'] === false) {
            ciFail('Item not found');
        }
        ciCheckReviewedItem($data[$fromTab]['items'][$index]);
        $moved['id'] = ciGenerateId();
        array_splice($data[$fromTab]['items'], $index, 1);
        $data[$toTab]['items'][] = $moved;

        if (ciSaveData($data)) {
            ciRespond(array('success' => true, 'item' => $moved, 'to_tab' => $toTab));
        }
        ciFail('Failed to save data');
        break;

    case 'upload_image':
        $itemId = isset($_POST['item_id']) ? (string) $_POST['item_id'] : '';
        if ($itemId === '') {
            ciFail('No item ID provided');
        }

        if (!isset($_FILES['image']) || $_FILES['image']['error'] !== UPLOAD_ERR_OK) {
            $code = isset($_FILES['image']['error']) ? ' (Error code: ' . $_FILES['image']['error'] . ')' : '';
            ciFail('No file uploaded or upload error' . $code);
        }

        $uploadedFile = $_FILES['image'];
        require_once __DIR__ . '/../includes/picture-store.php';

        $data = ciLoadData();
        $foundTab = null;
        $foundIndex = -1;
        foreach ($CI_TABS as $tab) {
            $index = ciFindItemIndex($data, $tab, $itemId);
            if ($index >= 0) {
                $foundTab = $tab;
                $foundIndex = $index;
                break;
            }
        }

        if ($foundTab === null) {
            ciFail('Item not found');
        }
        if (!ciCanEditTab($foundTab, $ciUser, $ciIsGm)) {
            ciFail('Permission denied');
        }

        if (isset($_POST['expected_revision'])) {
            $expected = $_POST['expected_revision'];
            $revision = ciFieldRevisions($data[$foundTab]['items'][$foundIndex], array('image'))['image'];
            if (!is_string($expected) || !hash_equals($revision, $expected)) ciFail('This image changed in another window. Reload before replacing it.');
        }
        // Judged by its content, named by the site, stored in a folder that runs nothing. The file used to keep
        // the ending of the uploader's own file name and to pass on the browser's word that it was a picture.
        try {
            $fileName = PictureStore::store($uploadedFile, CI_IMAGES_DIR, preg_replace('/[^a-z0-9_\-]/i', '', $itemId) . '_' . bin2hex(random_bytes(12)));
        } catch (InvalidArgumentException $refused) {
            ciFail($refused->getMessage());
        } catch (Throwable $failed) {
            ciFail('Failed to save uploaded file to server');
        }

        $oldImage = isset($data[$foundTab]['items'][$foundIndex]['image']) ? $data[$foundTab]['items'][$foundIndex]['image'] : '';
        $webPath = CI_IMAGES_WEB_PATH . '/' . $fileName;
        $data[$foundTab]['items'][$foundIndex]['image'] = $webPath;

        if (ciSaveData($data)) {
            ciDeleteImageIfUnused($oldImage);
            ciRespond(array(
                'success' => true,
                'image_path' => $webPath,
                'item_id' => $itemId,
                'tab' => $foundTab,
                'field_revisions' => ciFieldRevisions($data[$foundTab]['items'][$foundIndex], array('image'))
            ));
        }

        unlink($filePath);
        ciFail('Failed to save image data to inventory');
        break;

    default:
        ciFail('Invalid inventory action');
        break;
}
