<?php
declare(strict_types=1);

/** Reorder independent, confirmed changes when taking only one player's action back. */
final class TurnReplay
{
    public const READY = ['readyTriggerPayloads', 'readyTriggerAbilities', 'readyTriggerSources',
        'hasReadyTrigger', 'triggerMarkRound', 'triggerMarkCombatantId'];

    /** When a later hit moves to a different pool its pending reductions must use that same split. */
    private array $hits = [];

    private static function conflict(): never
    {
        throw new InvalidArgumentException('These changes overlap. Undo the later change first or rewind both in History.');
    }

    /** Exchange two consecutive changes A→B→C for A→D→C. Removing the second now leaves D. */
    public function exchange(array &$take, array &$keep): void
    {
        if ($keep['kind'] === 'token') self::conflict();
        $a = $take['before'];
        $b = $take['after'];
        $c = $keep['after'];
        $prior = $keep['before'];
        if ((array_key_exists('hp', $b) && array_key_exists('hp', $c)) ||
            (array_key_exists('tempStamina', $b) && array_key_exists('tempStamina', $c))) {
            $this->stamina($take, $keep);
        }
        if (array_key_exists('readyTriggerPayloads', $b) && array_key_exists('readyTriggerPayloads', $c)) {
            self::offers($take, $keep);
        }
        foreach (['condition', 'conditions'] as $key) {
            if (!array_key_exists($key, $b) || !array_key_exists($key, $c)) continue;
            $old = $a[$key] ?? [];
            $mid = $b[$key] ?? [];
            $new = $c[$key] ?? [];
            if ($mid !== ($prior[$key] ?? []) || !is_array($old) || !is_array($mid) || !is_array($new)) self::conflict();
            $keys = static function (array $list): array {
                if (!array_is_list($list)) self::conflict();
                $out = array_combine(array_map('json_encode', $list), $list);
                if (count($out) !== count($list)) self::conflict();
                return $out;
            };
            $before = $keys($old);
            $between = $keys($mid);
            $after = $keys($new);
            $added = array_diff_key($after, $between);
            $removed = array_diff_key($between, $after);
            if (array_intersect_key($before, $added) || array_diff_key($removed, $before)) self::conflict();
            $keep['before'][$key] = $a[$key];
            $take['before'][$key] = $keep['after'][$key] = array_values(array_diff_key($before, $removed) + $added);
            $take['after'][$key] = $c[$key];
        }
    }

    private function stamina(array &$take, array &$keep): void
    {
        $a = $take['before'];
        $b = $take['after'];
        $prior = $keep['before'];
        $c = $keep['after'];
        foreach ([$a, $b, $prior, $c] as $fields) {
            if (!preg_match('/^-?\d+$/D', (string) ($fields['hp']['current'] ?? ''))
                || ($fields['hp']['max'] ?? null) !== ($a['hp']['max'] ?? null)) self::conflict();
        }
        if ($prior['hp'] !== $b['hp']) self::conflict();
        $hpA = (int) $a['hp']['current'];
        $hpB = (int) $b['hp']['current'];
        $hpC = (int) $c['hp']['current'];
        $blueB = (int) ($prior['tempStamina'] ?? 0);
        $blueC = (int) ($c['tempStamina'] ?? 0);
        $blueD = $blueC;
        $hpD = $hpA + $hpC - $hpB;
        if (array_key_exists('tempStamina', $b)) {
            // A later ordinary-only hit has no temporary field because zero was unchanged.
            $blueA = (int) ($a['tempStamina'] ?? 0);
            if ($blueB !== (int) ($b['tempStamina'] ?? 0) || $blueB >= $blueA || $hpB > $hpA || ($hpB < $hpA && $blueB)
                || $hpC > $hpB || $blueC > $blueB || ($hpC < $hpB && $blueC)) self::conflict();
            $amount = $hpB - $hpC + $blueB - $blueC;
            $blueD = max(0, $blueA - $amount);
            $hpD = $hpA - max(0, $amount - $blueA);
            $keep['before']['tempStamina'] = $blueA;
            $take['before']['tempStamina'] = $keep['after']['tempStamina'] = $blueD;
            $take['after']['tempStamina'] = array_key_exists('tempStamina', $c) ? $c['tempStamina'] : $b['tempStamina'];
            // Once later hits use up all the restored temporary points, the remaining
            // difference is regular Stamina only. Additional hits can still be replayed.
            if ($blueD === 0 && $blueC === 0) {
                unset($take['before']['tempStamina'], $take['after']['tempStamina']);
            }
        } else {
            $blueA = $blueB;
            // Undo must not invent how much a capped heal would have restored.
            $max = (int) ($a['hp']['max'] ?? 0);
            if ($max > 0 && $hpC > $hpB && ($hpD > $max || $hpC >= $max)) self::conflict();
        }
        $restored = $a['hp'];
        $restored['current'] = is_string($restored['current']) ? (string) $hpD : $hpD;
        $keep['before']['hp'] = $a['hp'];
        $keep['after']['hp'] = $take['before']['hp'] = $restored;
        $take['after']['hp'] = $c['hp'];
        if ($blueA <= $blueD && $blueB <= $blueC) return;
        $receipt = static fn(int $from, int $to, int $blue, int $left) =>
            ['regular' => $from - $to, 'temporary' => $blue - $left] + ($blue > $left ? ['after' => $to, 'tempAfter' => $left] : []);
        $id = $keep['id'];
        $this->hits[$id] = [
            'group' => $keep['group_id'], 'entity' => $keep['entity_id'],
            'from' => $this->hits[$id]['from'] ?? $receipt($hpB, $hpC, $blueB, $blueC),
            'to' => $receipt($hpA, $hpD, $blueA, $blueD),
        ];
    }

    public function refreshDamage(array &$fields): void
    {
        if (!$this->hits || empty($fields['readyTriggerPayloads'])) return;
        $adjust = function (array &$offer): void {
            $paid = $offer['payload']['damagePools'] ?? null;
            if (!is_array($paid)) return;
            $group = $offer['undoGroup'] ?? $offer['payload']['undoGroup'] ?? null;
            $replacement = null;
            foreach ($this->hits as $hit) {
                if ($hit['group'] !== $group || $hit['entity'] !== ($paid['placementId'] ?? null)
                    || $hit['from'] != array_diff_key($paid, ['placementId' => true])) continue;
                if ($replacement !== null && $replacement !== $hit['to']) self::conflict();
                $replacement = $hit['to'];
            }
            if ($replacement !== null) $offer['payload']['damagePools'] = ['placementId' => $paid['placementId']] + $replacement;
        };
        foreach ($fields['readyTriggerPayloads'] as &$item) {
            if (!is_array($item)) continue;
            $adjust($item);
            foreach (array_keys($item['earlierOffers'] ?? []) as $i) $adjust($item['earlierOffers'][$i]);
        }
    }

    public function changedDamage(): bool { return (bool) $this->hits; }

    /** Two offers may be waiting for the same ability. Only withdraw the exact offers added by this step. */
    private static function offers(array &$take, array &$keep): void
    {
        $a = $take['before'];
        $b = $take['after'];
        $c = $keep['after'];
        $prior = $keep['before'];
        foreach ([$a, $b, $prior, $c] as $fields) {
            if (array_diff(self::READY, array_keys($fields))) self::conflict();
        }
        if ($b['triggerMarkRound'] !== $c['triggerMarkRound'] || $b['triggerMarkCombatantId'] !== $c['triggerMarkCombatantId']
            || !self::matchPopups($b['readyTriggerPayloads'], $prior['readyTriggerPayloads'])) self::conflict();
        $flatten = static function (array $fields): array {
            $offers = [];
            foreach ($fields['readyTriggerPayloads'] ?? [] as $ability => $head) {
                foreach ([...($head['earlierOffers'] ?? []), $head] as $offer) {
                    $id = $offer['offerId'] ?? '';
                    if (!$id || isset($offers[$id])) self::conflict();
                    unset($offer['earlierOffers'], $offer['popup']);
                    $offers[$id] = [$ability, $offer];
                }
            }
            return $offers;
        };
        $old = $flatten($a);
        $mid = $flatten($b);
        $new = $flatten($c);
        foreach ($old as $key => $value) if (($mid[$key] ?? null) !== $value) self::conflict();
        foreach ($mid as $key => $value) if (($new[$key] ?? null) !== $value) self::conflict();
        $withdraw = array_diff_key($mid, $old);
        if (!$withdraw || !array_diff_key($new, $mid)) self::conflict();
        $d = $c;
        foreach ($c['readyTriggerPayloads'] as $ability => $head) {
            $queue = [...($head['earlierOffers'] ?? []), $head];
            $queue = array_values(array_filter($queue, static fn($item) => !isset($withdraw[$item['offerId']])));
            if (!$queue) {
                unset($d['readyTriggerPayloads'][$ability], $d['readyTriggerSources'][$ability]);
                $d['readyTriggerAbilities'] = array_values(array_diff($d['readyTriggerAbilities'], [$ability]));
                continue;
            }
            $latest = array_pop($queue);
            unset($latest['earlierOffers']);
            if ($queue) $latest['earlierOffers'] = $queue;
            $d['readyTriggerPayloads'][$ability] = $latest;
            if ($latest['offerId'] !== $head['offerId']) {
                if (isset($a['readyTriggerSources'][$ability])) $d['readyTriggerSources'][$ability] = $a['readyTriggerSources'][$ability];
                else unset($d['readyTriggerSources'][$ability]);
            }
        }
        foreach (self::READY as $field) {
            $keep['before'][$field] = $a[$field];
            $keep['after'][$field] = $take['before'][$field] = $d[$field];
            $take['after'][$field] = $c[$field];
        }
    }

    /** Closing a reminder leaves the offer in the tray and does not change its identity. */
    public static function matchPopups(mixed $record, mixed $actual, ?array &$before = null): bool
    {
        if ($record === $actual) return true;
        if (!is_array($record) || !is_array($actual)) return false;
        $closed = [];
        $visit = static function (array &$offers, bool $collect = false) use (&$closed): void {
            foreach ($offers as &$item) {
                if (!is_array($item)) continue;
                $one = static function (array &$offer) use (&$closed, $collect): void {
                    if (empty($offer['offerId'])) return;
                    if ($collect && ($offer['popup'] ?? null) === false) $closed[$offer['offerId']] = true;
                    if (!$collect && isset($closed[$offer['offerId']])) $offer['popup'] = false;
                };
                $one($item);
                foreach (array_keys($item['earlierOffers'] ?? []) as $i) $one($item['earlierOffers'][$i]);
            }
        };
        $visit($actual, true);
        $visit($record);
        // A page may serialize the popup flag first or last. Keep scalar types and list order strict.
        $ordered = static function (array $data) use (&$ordered): array {
            if (!array_is_list($data)) ksort($data);
            foreach ($data as $key => $value) if (is_array($value)) $data[$key] = $ordered($value);
            return $data;
        };
        if ($ordered($record) !== $ordered($actual)) return false;
        if ($before !== null) $visit($before);
        return true;
    }
}
