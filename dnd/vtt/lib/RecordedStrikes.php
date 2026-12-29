<?php
declare(strict_types=1);

/**
 * Replay only visible, recorded strikes, with a known public recipe. Derive
 * candidates from the current scene. No sheet, monster, or recipe is accepted
 * from the requester or saved in a token's six-entry log.
 */
final class RecordedStrikes
{
    public static function activeScene(array $state, bool $isGM): ?string
    {
        $routing = $state['routing'] ?? [];
        if (!$isGM && !empty($routing['playerMapDisabled'])) return null;
        $scene = !$isGM && is_string($routing['playerActiveSceneId'] ?? null)
            ? $routing['playerActiveSceneId'] : ($routing['activeSceneId'] ?? null);
        return is_string($scene) && $scene !== '' ? $scene : null;
    }

    /** Only the remaining effects of an already copied strike. A round can
     * have ended while its watcher is still waiting for the next turn. */
    public static function followUp(array $state, string $scene, string $id, callable $visible, callable $lookup): array
    {
        $combat = $state['combat'][$scene] ?? [];
        if (empty($combat['active']) || empty($combat['encounterId'])) return [];
        foreach ($state['placements'][$scene] ?? [] as $token) {
            if (!is_array($token) || !$visible($token)) continue;
            $watched = false;
            foreach ((array)($token['runtimeTriggers'] ?? []) as $watch) {
                if (($watch['copyCatalogId'] ?? '') === $id) $watched = true;
            }
            foreach (array_slice((array)($token['abilityLog'] ?? []), -6) as $log) {
                if (($log['copyCatalogId'] ?? '') === $id && ($log['encounterId'] ?? '') === $combat['encounterId']) $watched = true;
            }
            if (!$watched) continue;
            $ability = $lookup([$id])[$id] ?? [];
            $auto = $ability['automation'] ?? [];
            if (!is_array($auto['cards'] ?? null) || self::copiesAnotherStrike($auto['cards'])) continue;
            $keywords = array_filter((array)($auto['keywords'] ?? []), 'is_string');
            if (!in_array('strike', array_map('strtolower', $keywords), true)) continue;
            foreach ($auto['cards'] as $index => $card) {
                if (($card['type'] ?? '') !== 'trigger') continue;
                if (!$index) break;
                return [['name'=>$ability['name'], 'catalogId'=>$id, 'cost'=>0, 'automation'=>[
                    'schema'=>'ability-automation/v3', 'keywords'=>$keywords, 'cards'=>array_slice($auto['cards'], $index),
                ]]];
            }
        }
        return [];
    }

    public static function forScene(array $state, string $sceneId, callable $visible, callable $heroLookup, callable $monsterLookup): array
    {
        $combat = $state['combat'][$sceneId] ?? [];
        $encounter = $combat['encounterId'] ?? null;
        $round = (int)($combat['round'] ?? 0);
        if (empty($combat['active']) || !$encounter || $round < 1) return [];
        $seen = $catalogIds = [];
        foreach ($state['placements'][$sceneId] ?? [] as $placement) {
            if (!is_array($placement) || !is_array($placement['abilityLog'] ?? null) || !$visible($placement)) continue;
            foreach (array_slice($placement['abilityLog'], -6) as $log) {
                if (!is_array($log) || ($log['encounterId'] ?? '') !== $encounter || ($log['round'] ?? null) !== $round
                    || !in_array('strike', (array)($log['keywords'] ?? []), true) || !is_string($log['name'] ?? null)
                    || !$log['name'] || !isset($log['cost'])) continue;
                $price = self::price($log['cost']);
                if ($price === null) continue;
                $malice = false;
                foreach ((array)($log['spent'] ?? []) as $spend) {
                    if (is_array($spend) && stripos((string)($spend['resource'] ?? ''), 'malice') !== false && ($spend['amount'] ?? 0) > 0) $malice = true;
                }
                if ($malice) continue;
                $id = is_string($log['catalogId'] ?? null) ? $log['catalogId'] : '';
                if ($id !== '') $catalogIds[$id] = true;
                $seen[] = [$placement, $log, $id, $price];
            }
        }
        $heroes = $catalogIds ? $heroLookup(array_keys($catalogIds)) : [];
        $results = [];
        foreach ($seen as [$token, $log, $id, $cost]) {
            if ($id !== '') {
                $ability = $heroes[$id] ?? [];
                if (($ability['name'] ?? null) !== $log['name']) continue;
            } else {
                $monster = $token['monster'] ?? $token['metadata']['monster'] ?? null;
                if (!is_array($monster) || !is_string($monster['id'] ?? null)) continue;
                $master = $monsterLookup($monster['id']);
                if (!$master) continue;
                // A matching title alone cannot turn a custom card into the
                // original. Match category, name and the actual stored recipe.
                $ability = null;
                foreach (['action', 'maneuver', 'triggered_action', 'villain_action'] as $group) {
                    $expected = ($token['id'] ?? '') . ':' . $group . ':' . $log['name'];
                    if (($log['actionId'] ?? '') !== $expected) continue;
                    foreach ($master['abilities'][$group] ?? [] as $entry) {
                        if (($entry['name'] ?? '') !== $log['name'] || self::price($entry['resource_cost'] ?? '') !== $cost) continue;
                        foreach ($monster['abilities'][$group] ?? [] as $actual) {
                            if (($actual['name'] ?? '') !== $log['name'] || self::price($actual['resource_cost'] ?? '') !== $cost) continue;
                            if (($entry['automation'] ?? null) == ($actual['automation'] ?? null)) $ability = $entry;
                        }
                    }
                }
            }
            $auto = $ability['automation'] ?? null;
            if (!is_array($auto) || empty($auto['cards']) || !is_array($auto['cards'])) continue;
            $keywords = !empty($auto['keywords']) ? $auto['keywords'] : ($ability['keywords'] ?? []);
            if (is_string($keywords)) $keywords = preg_split('/[,;\s]+/', $keywords);
            if (!in_array('strike', array_map('strtolower', array_filter((array)$keywords, 'is_string')), true)) continue;
            if (self::copiesAnotherStrike($auto['cards'])) continue;
            // Only the mechanics of the observed action leave this request.
            $key = ($token['id'] ?? '') . '/' . $log['name'];
            $results[$key] = ['name' => $log['name'], 'actor' => (string)($token['name'] ?? 'Creature'),
                'catalogId' => $id,
                'cost' => $cost, 'at' => (int)($log['at'] ?? 0), 'automation' => [
                    'schema' => 'ability-automation/v3', 'cards' => $auto['cards'], 'keywords' => $keywords,
                ]];
        }
        usort($results, static fn ($a, $b) => $b['at'] <=> $a['at']);
        return $results;
    }

    private static function price($cost): ?int
    {
        if (!is_scalar($cost)) return null;
        $words = trim((string)$cost);
        if ($words === '' || preg_match('/^(free(?: \(one of three\))?|none|signature)!?$/i', $words)) return 0;
        if (stripos($words, 'malice') !== false || !preg_match('/^(\d+)(?:\s+[\pL ]+)?$/u', $words, $m)) return null;
        return (int)$m[1];
    }

    private static function copiesAnotherStrike(array $node): bool
    {
        if (($node['kind'] ?? '') === 'copyStrike') return true;
        foreach ($node as $value) if (is_array($value) && self::copiesAnotherStrike($value)) return true;
        return false;
    }
}
