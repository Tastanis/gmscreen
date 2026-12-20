<?php
declare(strict_types=1);
require_once __DIR__ . '/HeroProgress.php';

/**
 * The ability catalog (Brandon, November 29, 2026: "instead of attaching the JSON to the character sheet, we attach it
 * to the ability list in the background, and they just have the abilities listed on their character sheet").
 *
 * A recipe (ability-automation/v3) belongs to an ability of the game, by the id that ability has in the builder's
 * rules.json. A sheet's ability says which one it is ("catalogId") and carries no recipe of its own; the recipe is
 * filled in here whenever the sheet is read, so the map, the sheet page and everything else see an ordinary ability
 * with its "automation", as they always have. A kit is the same: the sheet names it (catalog.kit) and its bonuses
 * arrive as a feature whose rules the ability runner already applies to that hero's matching abilities.
 *
 * Two places hold recipes, and the second wins:
 *   builder/ability-catalog.json   shipped with the site's code (written by builder/ability-catalog.mjs)
 *   data/ability_catalog.json      beside the sheets: recipes moved off sheets on this site, or changed here
 *
 * What stays on a sheet: an ability made up on it (no catalogId), and a catalog ability whose recipe was changed for
 * that one hero (catalogId and its own "automation": the sheet's own wins). A monster's abilities are not sheets and
 * are not touched by any of this.
 */
final class AbilityCatalog
{
    public const FORMAT = 'ability-catalog/v1';
    private const LISTS = ['mains', 'maneuvers', 'triggers', 'freeStrikes'];
    private const KIT_FEATURE = 'catalog-kit:';

    /** @var array<string, array> one read of the catalog for each data folder in a request */
    private static array $loaded = [];

    public static function shippedFile(): string
    {
        return __DIR__ . '/builder/ability-catalog.json';
    }

    public static function siteFile(string $dataDir): string
    {
        return rtrim($dataDir, '/\\') . '/ability_catalog.json';
    }

    /** ['abilities' => [id => ['name', 'automation']], 'kits' => [id => ...]]: the shipped ones with the site's over them. */
    public static function load(string $dataDir, bool $fresh = false): array
    {
        if (!$fresh && isset(self::$loaded[$dataDir])) return self::$loaded[$dataDir];
        $catalog = ['abilities' => [], 'kits' => []];
        foreach ([self::shippedFile(), self::siteFile($dataDir)] as $file) {
            $part = self::readFile($file);
            foreach (['abilities', 'kits'] as $kind) {
                foreach ($part[$kind] as $id => $entry) $catalog[$kind][$id] = $entry;
            }
        }
        return self::$loaded[$dataDir] = $catalog;
    }

    // ---------------------------------------------------------------------------- only what one sheet points at
    //
    // Brandon, December 1, 2026: "mine like shows reconnecting and the vtt stops responding". Since every ability in
    // the game has a recipe, the catalog is 1.6 MB, and load() read and decoded all of it for every reading of every
    // sheet: the side panel of every open page asks for a sheet every few seconds. A sheet points at fifteen or so
    // abilities and one kit. So the catalog is also kept cut up, one recipe to a stretch of one file, with a small
    // list of where each begins (data/catalog_cache), and a sheet's reading fetches just its own. The cut-up copy is
    // made again whenever either catalog file changes. Anything wrong with it and the whole catalog is read, as
    // before: the answer is the same either way.
    private const CACHE_DIR = 'catalog_cache';
    private const CACHE_VERSION = 1;

    /** The ability and kit ids a sheet points at. */
    public static function idsOnSheet(array $sheet): array
    {
        $abilities = [];
        if (isset($sheet['actions']) && is_array($sheet['actions'])) {
            foreach (self::LISTS as $list) {
                foreach (is_array($sheet['actions'][$list] ?? null) ? $sheet['actions'][$list] : [] as $action) {
                    $id = is_array($action) ? (string) ($action['catalogId'] ?? '') : '';
                    if ($id !== '') $abilities[$id] = true;
                }
            }
        }
        $kit = is_array($sheet['catalog'] ?? null) ? (string) ($sheet['catalog']['kit'] ?? '') : '';
        return ['abilities' => array_keys($abilities), 'kits' => $kit !== '' ? [$kit] : []];
    }

    /**
     * The catalog as one sheet needs it: only the abilities and the kit that sheet points at. What resolveSheet and
     * stripResolved are given. The same entries load() would give for those ids.
     */
    public static function forSheet(string $dataDir, array $sheet): array
    {
        $want = self::idsOnSheet($sheet);
        if (!$want['abilities'] && !$want['kits']) return ['abilities' => [], 'kits' => []];
        if (!isset(self::$loaded[$dataDir])) {
            $picked = self::fromCache($dataDir, $want);
            if ($picked !== null) return $picked;
        }
        $all = self::load($dataDir);
        $picked = ['abilities' => [], 'kits' => []];
        foreach (['abilities', 'kits'] as $kind) {
            foreach ($want[$kind] as $id) if (isset($all[$kind][$id])) $picked[$kind][$id] = $all[$kind][$id];
        }
        return $picked;
    }

    /** What says the catalog files are the ones the cut-up copy was made from. */
    private static function cacheStamp(string $dataDir): string
    {
        $parts = [self::CACHE_VERSION];
        foreach ([self::shippedFile(), self::siteFile($dataDir)] as $file) {
            clearstatcache(true, $file);
            $parts[] = is_file($file) ? filemtime($file) . ':' . filesize($file) : 'none';
        }
        return md5(implode('|', $parts));
    }

    /** The wanted entries from the cut-up copy, making it first if the catalog changed. Null: read the whole catalog. */
    private static function fromCache(string $dataDir, array $want): ?array
    {
        try {
            $dir = rtrim($dataDir, '/\\') . '/' . self::CACHE_DIR;
            $stamp = self::cacheStamp($dataDir);
            $index = self::readCacheIndex($dir, $stamp);
            if ($index === null) {
                if (!self::writeCache($dataDir, $dir, $stamp)) return null;
                $index = self::readCacheIndex($dir, $stamp);
                if ($index === null) return null;
            }
            $handle = @fopen($dir . '/' . $stamp . '.dat', 'rb');
            if (!$handle) return null;
            $picked = ['abilities' => [], 'kits' => []];
            try {
                foreach (['abilities', 'kits'] as $kind) {
                    foreach ($want[$kind] as $id) {
                        $at = $index[$kind][$id] ?? null;
                        if ($at === null) continue;   // the catalog has no recipe for it
                        if (!is_array($at) || count($at) !== 2 || fseek($handle, (int) $at[0]) !== 0) return null;
                        $raw = (int) $at[1] > 0 ? fread($handle, (int) $at[1]) : '';
                        $entry = is_string($raw) && strlen($raw) === (int) $at[1] ? json_decode($raw, true) : null;
                        if (!is_array($entry) || !is_array($entry['automation'] ?? null)) return null;
                        $picked[$kind][$id] = ['name' => (string) ($entry['name'] ?? ''), 'automation' => $entry['automation']];
                    }
                }
            } finally {
                fclose($handle);
            }
            return $picked;
        } catch (Throwable $error) {
            return null;
        }
    }

    private static function readCacheIndex(string $dir, string $stamp): ?array
    {
        $file = $dir . '/index.json';
        if (!is_file($file) || !is_file($dir . '/' . $stamp . '.dat')) return null;
        $index = json_decode((string) @file_get_contents($file), true);
        if (!is_array($index) || ($index['stamp'] ?? '') !== $stamp || !is_array($index['abilities'] ?? null) || !is_array($index['kits'] ?? null)) return null;
        return $index;
    }

    /** Cuts the whole catalog up. One page makes it; another that arrives meanwhile reads the whole catalog this once. */
    private static function writeCache(string $dataDir, string $dir, string $stamp): bool
    {
        if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) return false;
        $lock = @fopen($dir . '/build.lock', 'c');
        if (!$lock) return false;
        if (!flock($lock, LOCK_EX | LOCK_NB)) { fclose($lock); return false; }
        try {
            $all = self::load($dataDir, true);
            $index = ['stamp' => $stamp, 'abilities' => [], 'kits' => []];
            $data = '';
            foreach (['abilities', 'kits'] as $kind) {
                foreach ($all[$kind] as $id => $entry) {
                    $raw = json_encode($entry, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
                    if (!is_string($raw)) return false;
                    $index[$kind][(string) $id] = [strlen($data), strlen($raw)];
                    $data .= $raw . "\n";
                }
            }
            $token = bin2hex(random_bytes(4));
            $dataFile = $dir . '/' . $stamp . '.dat';
            $indexFile = $dir . '/index.json';
            if (@file_put_contents($dataFile . '.' . $token, $data) !== strlen($data) || !@rename($dataFile . '.' . $token, $dataFile)) { @unlink($dataFile . '.' . $token); return false; }
            $indexRaw = (string) json_encode($index, JSON_UNESCAPED_SLASHES);
            if (@file_put_contents($indexFile . '.' . $token, $indexRaw) !== strlen($indexRaw) || !@rename($indexFile . '.' . $token, $indexFile)) { @unlink($indexFile . '.' . $token); return false; }
            // The copies made from earlier catalogs are no longer read.
            foreach (glob($dir . '/*.dat') ?: [] as $old) if ($old !== $dataFile && basename($old) !== $stamp . '.dat') @unlink($old);
            return true;
        } catch (Throwable $error) {
            return false;
        } finally {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }

    /** One catalog file as ['abilities' => [...], 'kits' => [...]]; a missing or unreadable one is empty. */
    public static function readFile(string $file): array
    {
        $empty = ['abilities' => [], 'kits' => []];
        if (!is_file($file)) return $empty;
        $data = json_decode((string) @file_get_contents($file), true);
        if (!is_array($data)) return $empty;
        foreach (['abilities', 'kits'] as $kind) {
            foreach (is_array($data[$kind] ?? null) ? $data[$kind] : [] as $id => $entry) {
                if (is_string($id) && $id !== '' && is_array($entry) && self::hasRecipe($entry['automation'] ?? null)) {
                    $empty[$kind][$id] = ['name' => (string) ($entry['name'] ?? ''), 'automation' => $entry['automation']];
                }
            }
        }
        return $empty;
    }

    /** Writes the site's own part of the catalog (beside the sheets). */
    public static function writeSite(string $dataDir, array $site): bool
    {
        $out = ['format' => self::FORMAT, 'abilities' => $site['abilities'] ?? [], 'kits' => $site['kits'] ?? []];
        ksort($out['abilities']);
        ksort($out['kits']);
        unset(self::$loaded[$dataDir]);
        return AtomicJsonFile::write(self::siteFile($dataDir), $out);
    }

    /** A recipe that does something: any card, modifier or passive. */
    public static function hasRecipe($automation): bool
    {
        if (!is_array($automation)) return false;
        foreach (['cards', 'modifiers', 'passives'] as $part) {
            if (!empty($automation[$part]) && is_array($automation[$part])) return true;
        }
        return false;
    }

    /** The same recipe, whatever order its keys were written in. */
    public static function same($a, $b): bool
    {
        return self::canonical($a) === self::canonical($b);
    }

    private static function canonical($value): string
    {
        $sort = static function ($node) use (&$sort) {
            if (!is_array($node)) return $node;
            $isList = array_keys($node) === range(0, count($node) - 1);
            $node = array_map($sort, $node);
            if (!$isList) ksort($node);
            return $node;
        };
        return (string) json_encode($sort($value), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }

    /**
     * The sheet as it is read: each ability that points at the catalog and has no recipe of its own is given the
     * catalog's ("_fromCatalog" says so), and the hero's kit arrives as a feature carrying the kit's rules.
     */
    public static function resolveSheet(array $sheet, array $catalog): array
    {
        $sheet = HeroProgress::project($sheet);
        if (isset($sheet['hero']['vitals'])) {
            unset($sheet['hero']['vitals']['featureRecoveryBonus']);
            $bonus = HeroProgress::recoveryBonus($sheet);
            if ($bonus) $sheet['hero']['vitals']['featureRecoveryBonus'] = $bonus;
        }
        if (isset($sheet['actions']) && is_array($sheet['actions'])) {
            foreach (self::LISTS as $list) {
                if (!isset($sheet['actions'][$list]) || !is_array($sheet['actions'][$list])) continue;
                foreach ($sheet['actions'][$list] as $index => $action) {
                    $id = is_array($action) ? (string) ($action['catalogId'] ?? '') : '';
                    if ($id === '' || self::hasRecipe($action['automation'] ?? null) || !isset($catalog['abilities'][$id])) continue;
                    $sheet['actions'][$list][$index]['automation'] = $catalog['abilities'][$id]['automation'];
                    $sheet['actions'][$list][$index]['_fromCatalog'] = true;
                }
            }
        }
        $kitId = (string) ($sheet['catalog']['kit'] ?? '');
        if ($kitId !== '' && isset($catalog['kits'][$kitId])) {
            $features = isset($sheet['features']) && is_array($sheet['features']) ? array_values($sheet['features']) : [];
            $featureId = self::KIT_FEATURE . $kitId;
            $features = array_values(array_filter($features, static fn ($f) => !(is_array($f) && (string) ($f['id'] ?? '') === $featureId)));
            $kit = $catalog['kits'][$kitId];
            $features[] = [
                'id' => $featureId,
                'title' => 'Kit: ' . ($kit['name'] !== '' ? $kit['name'] : $kitId),
                'text' => implode("\n", array_map(static fn ($m) => (string) ($m['label'] ?? ''), $kit['automation']['modifiers'] ?? [])),
                'tags' => ['Kit'],
                'automation' => $kit['automation'],
                '_fromCatalog' => true,
            ];
            $sheet['features'] = $features;
        }
        return HeroProgress::reactions($sheet);
    }

    /**
     * The sheet as it is kept: what resolveSheet added is taken off again, so a page that sends back what it was
     * given never writes a catalog recipe onto the sheet. A recipe that differs from the catalog's is the hero's own
     * (it was changed on the sheet) and stays.
     */
    public static function stripResolved(array $sheet, array $catalog): array
    {
        unset($sheet['hero']['vitals']['featureRecoveryBonus']);
        if (isset($sheet['actions']) && is_array($sheet['actions'])) {
            foreach (self::LISTS as $list) {
                if (!isset($sheet['actions'][$list]) || !is_array($sheet['actions'][$list])) continue;
                foreach ($sheet['actions'][$list] as $index => $action) {
                    if (!is_array($action)) continue;
                    $id = (string) ($action['catalogId'] ?? '');
                    if ($id !== '' && isset($catalog['abilities'][$id]) && array_key_exists('automation', $action)
                        && self::same($action['automation'], $catalog['abilities'][$id]['automation'])) {
                        unset($sheet['actions'][$list][$index]['automation']);
                    }
                    unset($sheet['actions'][$list][$index]['_fromCatalog']);
                }
            }
        }
        if (isset($sheet['features']) && is_array($sheet['features'])) {
            $sheet['features'] = array_values(array_filter($sheet['features'], static fn ($f) => !(is_array($f)
                && (!empty($f['_fromCatalog']) || strpos((string) ($f['id'] ?? ''), self::KIT_FEATURE) === 0))));
        }
        return $sheet;
    }

    // ------------------------------------------------------------------------------------------------ the rules

    /** Every ability of the builder's rules: [['id', 'name', 'owner']] (see builder/ability-catalog.mjs abilityIndex). */
    public static function rulesAbilities(?array $rules = null): array
    {
        $rules = $rules ?? self::readRules();
        $found = [];
        $walk = static function ($node, string $owner) use (&$walk, &$found) {
            if (!is_array($node)) return;
            $isList = $node === [] || array_keys($node) === range(0, count($node) - 1);
            if (!$isList) {
                $kind = $node['kind'] ?? null;
                $isAbility = $kind === 'Ability' || ($kind === null && isset($node['type']) && is_array($node['type']) && isset($node['sections']) && is_array($node['sections']));
                if ($isAbility && is_string($node['id'] ?? null) && $node['id'] !== '' && is_string($node['name'] ?? null) && !isset($found[$node['id']])) {
                    $found[$node['id']] = ['id' => $node['id'], 'name' => $node['name'], 'owner' => $owner];
                }
            }
            foreach ($node as $value) $walk($value, $owner);
        };
        foreach ($rules as $key => $value) {
            if ($key === 'kits' && is_array($value)) {
                foreach ($value as $kit) if (is_array($kit)) $walk($kit, 'kit:' . (string) ($kit['id'] ?? ''));
            } else {
                $walk($value, (string) $key);
            }
        }
        return array_values($found);
    }

    public static function rulesKits(?array $rules = null): array
    {
        $rules = $rules ?? self::readRules();
        $kits = [];
        foreach (is_array($rules['kits'] ?? null) ? $rules['kits'] : [] as $kit) {
            if (is_array($kit) && !empty($kit['id']) && !empty($kit['name'])) $kits[] = ['id' => (string) $kit['id'], 'name' => (string) $kit['name']];
        }
        return $kits;
    }

    private static function readRules(): array
    {
        $data = json_decode((string) @file_get_contents(__DIR__ . '/builder/rules.json'), true);
        return is_array($data) ? $data : [];
    }

    public static function words(string $name): string
    {
        return trim((string) preg_replace('/[^a-z0-9]+/', ' ', strtolower($name)));
    }

    // --------------------------------------------------------------------------------------------- the transfer

    /**
     * Moves the recipes that sit on sheets into the catalog and leaves pointers behind. Nothing is written here:
     * the answer is the sheets as they would be, the site's part of the catalog as it would be, and what was done
     * to each ability, for the caller to show (a dry run) or to save.
     *
     * An ability is known by its name: first among the abilities of the hero's own class, then, when exactly one
     * ability in the whole game has that name, that one. One that is not found is the hero's own invention and is
     * left exactly as it is. A found ability gets its catalogId. If it carried a recipe:
     *   the catalog has none for it      the recipe moves to the catalog, and every hero with that ability has it
     *   the catalog has the same one     the sheet's copy is dropped
     *   the catalog has a different one  the sheet keeps its own (for that hero alone) and it is reported; with
     *                                    $useCatalog the sheet's copy is dropped instead and the catalog's is used
     *                                    (Brandon, November 30, 2026: "i want them to use the new recepies"). The
     *                                    same goes for an entry that already points at the catalog and still
     *                                    carries a recipe of its own.
     * The kit is only named in the report unless $linkKits is true: a sheet written by hand usually has its kit's
     * numbers in it already, and linking would add them twice.
     *
     * $links says which ability a sheet's entry is when its name does not (Brandon, November 29, 2026: "we just tweak
     * names or give them the id numbers or something so that they all point to the right thing"):
     *   [ "<hero>" => [ "<the entry's name or its id on the sheet>" => "<catalog id>" ] ]
     * The catalog id is an ability's id in the rules, or that id with "#part" after it when the sheet splits one
     * ability into several entries (Judgment and its triggers): each part has a recipe of its own. "custom" as the
     * id says the entry is the hero's own, whatever its name looks like.
     */
    public static function planTransfer(array $sheets, array $shipped, array $site, array $abilities, array $kits, bool $linkKits = false, array $links = [], bool $useCatalog = false): array
    {
        $known = [];
        foreach ($abilities as $ability) $known[$ability['id']] = $ability;
        $byOwner = [];
        $byName = [];
        foreach ($abilities as $ability) {
            $key = self::words($ability['name']);
            $byOwner[$ability['owner']][$key] = $ability;
            $byName[$key][] = $ability;
        }
        $kitByName = [];
        foreach ($kits as $kit) $kitByName[self::words($kit['name'])] = $kit;
        $report = [];
        $counts = ['pointed' => 0, 'moved' => 0, 'dropped' => 0, 'kept' => 0, 'custom' => 0, 'already' => 0];
        if ($useCatalog) $counts['replaced'] = 0;
        foreach ($sheets as $who => $sheet) {
            if (!is_array($sheet) || !isset($sheet['actions']) || !is_array($sheet['actions'])) continue;
            $class = self::words((string) ($sheet['hero']['class'] ?? ''));
            foreach (self::LISTS as $list) {
                foreach (is_array($sheet['actions'][$list] ?? null) ? $sheet['actions'][$list] : [] as $index => $action) {
                    if (!is_array($action)) continue;
                    $name = trim((string) ($action['name'] ?? ''));
                    $key = self::words($name);
                    $found = null;
                    if (!empty($action['catalogId'])) {
                        $counts['already']++;
                        $pointsAt = (string) $action['catalogId'];
                        $catalogs = $site['abilities'][$pointsAt]['automation'] ?? ($shipped['abilities'][$pointsAt]['automation'] ?? null);
                        if ($useCatalog && self::hasRecipe($action['automation'] ?? null) && $catalogs !== null && !self::same($action['automation'], $catalogs)) {
                            unset($sheets[$who]['actions'][$list][$index]['automation']);
                            $counts['replaced']++;
                            $report[] = ['hero' => (string) $who, 'ability' => $name, 'did' => 'replaced', 'id' => $pointsAt, 'note' => 'the hero\'s own recipe was taken off: the catalog\'s is used'];
                        }
                        continue;
                    }
                    $heroLinks = is_array($links[$who] ?? null) ? $links[$who] : [];
                    $said = null;
                    foreach ($heroLinks as $entry => $target) {
                        if ((string) $entry === (string) ($action['id'] ?? '') || self::words((string) $entry) === $key) { $said = trim((string) $target); break; }
                    }
                    if ($said !== null && $said !== '' && strtolower($said) !== 'custom') {
                        $base = explode('#', $said, 2)[0];
                        if (!isset($known[$base])) {
                            $counts['custom']++;
                            $report[] = ['hero' => (string) $who, 'ability' => $name, 'did' => 'custom', 'note' => 'linked to "' . $said . '", which is not an ability of the game: left as it is'];
                            continue;
                        }
                        $found = ['id' => $said, 'name' => $known[$base]['name'] . (strpos($said, '#') !== false ? ' (' . explode('#', $said, 2)[1] . ')' : ''), 'owner' => $known[$base]['owner']];
                    } elseif ($said !== null && strtolower($said) === 'custom') {
                        $counts['custom']++;
                        $report[] = ['hero' => (string) $who, 'ability' => $name, 'did' => 'custom', 'note' => 'said to be the hero\'s own: left as it is'];
                        continue;
                    } elseif ($key !== '') {
                        $found = $byOwner[$class][$key] ?? ((isset($byName[$key]) && count($byName[$key]) === 1) ? $byName[$key][0] : null);
                    }
                    if ($found === null) {
                        $counts['custom']++;
                        $report[] = ['hero' => (string) $who, 'ability' => $name, 'did' => 'custom', 'note' => isset($byName[$key]) ? 'more than one ability has this name, none of this class: left as it is' : 'not an ability of the game: left as it is'];
                        continue;
                    }
                    $id = $found['id'];
                    $sheets[$who]['actions'][$list][$index]['catalogId'] = $id;
                    $counts['pointed']++;
                    $own = $action['automation'] ?? null;
                    if (!self::hasRecipe($own)) {
                        $report[] = ['hero' => (string) $who, 'ability' => $name, 'did' => 'pointed', 'id' => $id, 'note' => isset($site['abilities'][$id]) || isset($shipped['abilities'][$id]) ? 'the catalog has its recipe' : 'no recipe yet'];
                        unset($sheets[$who]['actions'][$list][$index]['automation']);
                        continue;
                    }
                    $current = $site['abilities'][$id]['automation'] ?? ($shipped['abilities'][$id]['automation'] ?? null);
                    if ($current === null) {
                        $site['abilities'][$id] = ['name' => $found['name'], 'automation' => $own, 'from' => (string) $who];
                        unset($sheets[$who]['actions'][$list][$index]['automation']);
                        $counts['moved']++;
                        $report[] = ['hero' => (string) $who, 'ability' => $name, 'did' => 'moved', 'id' => $id, 'note' => 'its recipe is now the catalog\'s'];
                    } elseif (self::same($own, $current)) {
                        unset($sheets[$who]['actions'][$list][$index]['automation']);
                        $counts['dropped']++;
                        $report[] = ['hero' => (string) $who, 'ability' => $name, 'did' => 'dropped', 'id' => $id, 'note' => 'the same recipe was already in the catalog'];
                    } elseif ($useCatalog) {
                        unset($sheets[$who]['actions'][$list][$index]['automation']);
                        $counts['replaced']++;
                        $report[] = ['hero' => (string) $who, 'ability' => $name, 'did' => 'replaced', 'id' => $id, 'note' => 'differed from the catalog\'s recipe: the catalog\'s is used'];
                    } else {
                        $counts['kept']++;
                        $report[] = ['hero' => (string) $who, 'ability' => $name, 'did' => 'kept', 'id' => $id, 'note' => 'differs from the catalog\'s recipe: this hero keeps their own'];
                    }
                }
            }
            $kitName = self::words((string) ($sheet['hero']['kit']['name'] ?? ''));
            if ($kitName !== '' && isset($kitByName[$kitName])) {
                $kit = $kitByName[$kitName];
                if ($linkKits) $sheets[$who]['catalog']['kit'] = $kit['id'];
                $report[] = ['hero' => (string) $who, 'ability' => 'Kit: ' . $kit['name'], 'did' => $linkKits ? 'linked' : 'named', 'id' => $kit['id'],
                    'note' => $linkKits ? 'the kit\'s bonuses now come from the catalog' : 'not linked: this sheet may already hold the kit\'s numbers'];
            }
        }
        return ['sheets' => $sheets, 'site' => $site, 'report' => $report, 'counts' => $counts];
    }
}
