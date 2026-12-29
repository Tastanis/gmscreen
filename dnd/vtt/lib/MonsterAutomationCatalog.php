<?php
declare(strict_types=1);

/**
 * Read-time upgrades for known revisions of Monster Creator cards.
 * The source file belongs to the GM. Never run this over a scene or change
 * an ability the GM has edited, even if its title is still the same.
 */
final class MonsterAutomationCatalog
{
    public static function revision(array $ability): string
    {
        // Object key order is immaterial. Order within a list of steps matters.
        $canonical = static function ($value) use (&$canonical) {
            if (!is_array($value)) return $value;
            if (!array_is_list($value)) ksort($value);
            return array_map($canonical, $value);
        };
        return hash('sha256', json_encode($canonical($ability), JSON_THROW_ON_ERROR));
    }

    public static function forLibrary(array $monster, ?array $recipes = null): array
    {
        static $shipped = null;
        if ($recipes === null) {
            if ($shipped === null) {
                $path = __DIR__ . '/../../character_sheet/ability-automation/monster-library.json';
                $shipped = is_file($path) ? json_decode((string)file_get_contents($path), true) : [];
                if (!is_array($shipped)) $shipped = [];
            }
            $recipes = $shipped;
        }
        $patches = $recipes[$monster['id'] ?? ''] ?? [];
        if (!$patches) return $monster;
        foreach ($monster['abilities'] ?? [] as $group => $abilities) {
            if (!isset($patches[$group])) continue;
            foreach ($abilities as $index => $ability) {
                $card = $patches[$group][$ability['name'] ?? ''] ?? null;
                if (!is_array($card) || ($card['revision'] ?? '') !== self::revision($ability)) continue;
                // A few source descriptions also instructed the GM to apply
                // the effect by hand. Retire only that exact, obsolete text.
                $guidance = $card['guidance'] ?? null;
                if (is_string($ability['effect'] ?? null) && is_string($guidance['replace'] ?? null)
                    && $guidance['replace'] !== '' && is_string($guidance['with'] ?? null)) {
                    $monster['abilities'][$group][$index]['effect'] = trim(str_replace(
                        $guidance['replace'], $guidance['with'], $ability['effect']
                    ));
                }
                if (!empty($card['automation']['cards']) || !empty($card['automation']['passives'])) {
                    $monster['abilities'][$group][$index]['automation'] = $card['automation'];
                } elseif (($card['targetTiers'] ?? false) === true) {
                    foreach ($ability['automation']['cards'] ?? [] as $i => $step) {
                        if (($step['type'] ?? '') !== 'powerRoll') continue;
                        $monster['abilities'][$group][$index]['automation']['cards'][$i]['targetTiers'] = true;
                    }
                }
            }
        }
        return $monster;
    }
}
