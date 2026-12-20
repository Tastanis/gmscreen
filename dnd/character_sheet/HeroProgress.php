<?php
declare(strict_types=1);

/** XP earns the level immediately. Choices are applied once per level, in order. */
final class HeroProgress
{
    public static function earned($xp): int
    {
        return 1 + intdiv(min(144, max(0, (int)$xp)), 16);
    }

    public static function project(array $sheet): array
    {
        if (!isset($sheet['hero']) || !is_array($sheet['hero'])) return $sheet;
        $hero = &$sheet['hero'];
        $existing = max(1, (int)($hero['level'] ?? 1));
        $earned = self::earned($hero['xp'] ?? 0);
        $done = max(1, min($existing, (int)($hero['advancedThrough'] ?? $existing)));
        // These two sheets had already taken level 4 at the table. Use the
        // specific saved action IDs so a new hero with the same name still gets choices.
        if (!isset($hero['advancedThrough']) && $existing < 4 && $earned >= 4) {
            foreach (['freeStrikes','maneuvers'] as $group) {
                foreach (($sheet['actions'][$group] ?? []) as $action) {
                    if (in_array($action['id'] ?? '', ['action_1766542874896_ee16c3314e7388','action_1793853404012_6b6ea92a343c3'], true)) $done = 4;
                }
            }
        }
        // Correcting a typo in XP can withdraw a pending choice. Never take
        // away levels, equipment or abilities that have already been applied.
        $level = max($done, $earned);
        if ($level !== $existing) {
            $hero['level'] = $level;
            $hero['advancedThrough'] = $done;
        }
        return $sheet;
    }

    /** Project approved old inline cards without rewriting unrelated custom rows. */
    public static function reactions(array $sheet): array
    {
        if (!is_array($sheet['actions']['triggers'] ?? null)) return $sheet;
        $triggers = &$sheet['actions']['triggers'];
        $upgrade = $confusion = null;
        foreach ($triggers as $i => $row) {
            $id = $row['id'] ?? '';
            $ref = $row['catalogId'] ?? '';
            if ($id === 'action_1782869402520_6bacdeeae047e8' || $ref === 'shadow-too-slow') $upgrade = $i;
            if ($id === 'action_1782850859377_0660f2b69ce438' || $ref === 'shadow-in-all-this-confusion') $confusion = $i;
            if ($id === 'action_1780274930123_b34653314140c'
                && ($row['automation']['cards'][0]['match']['event'] ?? '') === 'move') {
                $filter = &$triggers[$i]['automation']['cards'][0]['match']['filter'];
                unset($filter['leavesAdjacency']);
                $filter['verb'] = 'shift';
                unset($filter);
            }
            if ($id === 'action_1779504610833_235d3bc58cbe48' && $ref === 'censor-1-6') {
                $triggers[$i]['description'] = str_replace('equal to 34.', 'equal to your Recovery value. Blessing of Life adds 3 for another ally within 10 squares.', $row['description'] ?? '');
            }
        }
        if ($upgrade === null || $confusion === null || !is_array($triggers[$confusion]['automation']['cards'] ?? null)) return $sheet;
        $cards = &$triggers[$confusion]['automation']['cards'];
        if (($cards[2]['effects'][0]['effects'][0]['key'] ?? '') === '') return $sheet;
        $effects = &$cards[2]['effects'][0]['effects'];
        if (($effects[0]['key'] ?? '') === 'too-slow' && ($effects[2]['kind'] ?? '') === 'freeStrike'
            && ($cards[6]['effects'][0]['key'] ?? '') === 'too-slow') {
            $effects[0]['key'] = $cards[6]['effects'][0]['key'] = 'use:too-slow';
            $effects[2] = ['kind'=>'ifPrompt','question'=>'Make a free strike against the creature that damaged you before teleporting?',
                'yesLabel'=>'Free strike','noLabel'=>'Skip strike','then'=>[$effects[2]],'else'=>[]];
        }
        if (($effects[0]['key'] ?? '') === 'use:too-slow') {
            if (($cards[6]['effects'][0]['key'] ?? '') === 'use:too-slow') $cards[6]['effects'][0]['afterTeleport'] = true;
            // Keep the learned option as a reference on the sheet, with no
            // separate cost, predicate or second runnable reaction.
            $triggers[$upgrade]['actionLabel'] = 'Upgrade · In All This Confusion';
            $triggers[$upgrade]['cost'] = '';
            $triggers[$upgrade]['attachedUpgrade'] = true;
            $triggers[$upgrade]['automation'] = null;
        }
        return $sheet;
    }

    public static function recoveryBonus(array $sheet): int
    {
        foreach (($sheet['features'] ?? []) as $feature) {
            if (($feature['id'] ?? '') === 'feature_1779505358013_f259416c0eb728'
                && strcasecmp(trim((string)($feature['title'] ?? '')), 'Mushroomborn') === 0
                && preg_match('/recovery value by (?:\+)?3\b/i', strip_tags((string)($feature['text'] ?? '')))) return 3;
        }
        return 0;
    }
}
