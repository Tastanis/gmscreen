<?php
declare(strict_types=1);
require_once __DIR__ . '/TurnReplay.php';

/**
 * The server records confirmed changes, including the actual change to each sheet counter.
 * Ctrl+Z undoes the actor's newest action and its identified responses. Ctrl+Shift+Z does
 * the same for the actor's entire turn. Only the Director can rewind through turns.
 *
 * History (Brandon, December 2, 2026: "a history button ... shows every single thing that has been done along with
 * its calculation ... lay it out according to turns and rounds ... It will store the current round and the entire
 * previous round. It will delete anything older than that ... it can't pile up infinitely"). The same record is the
 * history: through a fight it is kept between turns as well, each step says which round and whose turn it was made
 * in and carries the sum behind it (`note`, and the action's roll in `roll`), a turn beginning or ending and a round
 * beginning are steps of their own (kind "combat"), and when a round begins everything older than the round before
 * it is deleted. A scene never holds more than MOST steps. Out of a fight nothing is kept here (the movement
 * receipts in MovementUndo still undo a user's own last move).
 */
final class UndoJournal
{
    /** Never restored: worked out by the server, or page bookkeeping that is not part of the game. */
    public const SKIP = ['id', '_entityRevision', '_movementUndo', '_lastModified', 'flags', 'metadata', 'authorIsGm', 'authorRole', 'authorId', 'gmAuthored'];

    /** The most steps one scene may hold, whatever the round: the oldest go first. */
    public const MOST = 3000;
    /** How long after a turn ends a change made in it may still arrive and be filed in it. */
    public const LATE_MS = 30000;

    /** What a turn or a round changing changes of the fight, put back by an undo that goes back past it. */
    public const COMBAT = ['round', 'activeCombatantId', 'completedCombatantIds', 'roundTurnCount', 'turnPhase', 'turnLock', 'currentTeam', 'lastTeam'];

    public const POSITION = ['column', 'row', 'levelId', 'flightHeight', 'movementMode', 'clinging', '_supportSurfaceId', '_floorTraversal'];

    /** The occupied cells and their price belong to a compact move.
     * A regular move need not take a later independent size edit back. */
    public static function positionKeys(array $before, array $after): array
    {
        return !empty($before['_squeeze']) || !empty($after['_squeeze'])
            ? [...self::POSITION, 'width', 'height', '_squeeze'] : self::POSITION;
    }

    public function __construct(private PDO $pdo, private string $world)
    {
        $pdo->exec('CREATE TABLE IF NOT EXISTS vtt_undo_steps (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            world_id TEXT NOT NULL,
            scene_id TEXT NOT NULL,
            turn_key TEXT NOT NULL,
            group_id TEXT NOT NULL,
            label TEXT NOT NULL DEFAULT \'\',
            operation_id TEXT NOT NULL DEFAULT \'\',
            actor_id TEXT NOT NULL,
            revision INTEGER NOT NULL DEFAULT 0,
            kind TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            before_json TEXT NOT NULL,
            after_json TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            undone_at INTEGER,
            undone_by TEXT
        )');
        $pdo->exec('CREATE INDEX IF NOT EXISTS idx_vtt_undo_turn ON vtt_undo_steps (world_id, scene_id, turn_key, id)');
        // History: columns a table made before December 2026 does not have.
        $have = array_column($pdo->query('PRAGMA table_info(vtt_undo_steps)')->fetchAll(PDO::FETCH_ASSOC), 'name');
        foreach (['encounter_id' => "TEXT NOT NULL DEFAULT ''", 'round' => 'INTEGER NOT NULL DEFAULT 0', 'combatant_id' => "TEXT NOT NULL DEFAULT ''",
            'note' => "TEXT NOT NULL DEFAULT ''", 'roll' => "TEXT NOT NULL DEFAULT ''",
            // Whose action a step belongs to, and the action that set it off (a triggered action): see standing().
            'owner_id' => "TEXT NOT NULL DEFAULT ''", 'cause_group' => "TEXT NOT NULL DEFAULT ''"] as $column => $type) {
            if (!in_array($column, $have, true)) $pdo->exec("ALTER TABLE vtt_undo_steps ADD COLUMN $column $type");
        }
        $pdo->exec('CREATE INDEX IF NOT EXISTS idx_vtt_undo_scene ON vtt_undo_steps (world_id, scene_id, id)');
        $pdo->exec('CREATE INDEX IF NOT EXISTS idx_vtt_undo_operation ON vtt_undo_steps (world_id, operation_id) WHERE kind = \'sheet\'');
        // No second copies of tokens, sheets or event payloads. A replay is an acknowledgement, never a new selection.
        $pdo->exec('CREATE TABLE IF NOT EXISTS vtt_undo_receipts (
            world_id TEXT NOT NULL, operation_id TEXT NOT NULL, request_key TEXT NOT NULL,
            created_at INTEGER NOT NULL, PRIMARY KEY (world_id, operation_id)
        )');
        $pdo->exec('CREATE INDEX IF NOT EXISTS idx_vtt_undo_receipts_age ON vtt_undo_receipts (world_id, created_at)');
    }

    /**
     * Where in a fight a change falls: its turn key, encounter, round and whose turn (none between turns). Null out
     * of a fight.
     */
    public static function moment(mixed $combat): ?array
    {
        if (!is_array($combat) || empty($combat['active'])) return null;
        $encounter = (string) ($combat['encounterId'] ?? '');
        $round = (int) ($combat['round'] ?? 0);
        $active = $combat['activeCombatantId'] ?? null;
        $active = is_string($active) && trim($active) !== '' ? $active : '';
        return ['key' => self::turnKey($combat) ?? implode('|', [$encounter, (string) $round, '', '']), 'encounter' => $encounter, 'round' => $round, 'combatant' => $active];
    }

    /** The fields of the fight a turn or round change is undone by. */
    public static function combatFields(array $combat): array
    {
        $kept = [];
        foreach (self::COMBAT as $field) $kept[$field] = $combat[$field] ?? null;
        return $kept;
    }

    /** The sum behind a change, as the page worded it: one short line. */
    public static function cleanNote(mixed $value): string
    {
        $text = trim(preg_replace('/\s+/', ' ', (string) (is_scalar($value) ? $value : '')) ?? '');
        return preg_match('/^.{0,240}/us', $text, $match) === 1 ? $match[0] : substr($text, 0, 240);
    }

    /** The running turn of a scene's combat (encounter, round, combatant, when it began); null when none runs. */
    public static function turnKey(mixed $combat): ?string
    {
        if (!is_array($combat)) return null;
        $active = $combat['activeCombatantId'] ?? null;
        if (!is_string($active) || trim($active) === '') return null;
        return implode('|', [
            (string) ($combat['encounterId'] ?? ''),
            (string) (int) ($combat['round'] ?? 0),
            $active,
            (string) ($combat['turnLock']['acquiredAt'] ?? ''),
        ]);
    }

    /** What changed in these fields between two versions of a token: [before, after], or null when nothing did. */
    public static function diff(array $before, array $after, array $keys): ?array
    {
        $old = [];
        $new = [];
        foreach (array_unique($keys) as $key) {
            $key = (string) $key;
            if (in_array($key, self::SKIP, true)) continue;
            $was = $before[$key] ?? null;
            $is = $after[$key] ?? null;
            if (json_encode($was) === json_encode($is)) continue;
            $old[$key] = $was;
            $new[$key] = $is;
        }
        if ($old === []) return null;
        // Keep the queue, sources and expiry together so successive offers can be reversed by ID.
        if (array_key_exists('readyTriggerPayloads', $old)) {
            foreach (TurnReplay::READY as $field) {
                $old[$field] = $before[$field] ?? null;
                $new[$field] = $after[$field] ?? null;
            }
        }
        // Damage can cross both pools. Even a fully absorbed hit needs the ordinary total for a later undo.
        if ((int) ($old['tempStamina'] ?? 0) > (int) ($new['tempStamina'] ?? 0) && isset($before['hp']['current'], $after['hp']['current'])) {
            $old['hp'] = $before['hp'];
            $new['hp'] = $after['hp'];
        }
        // The displayed number is derived from hp. Avoid treating it as an independent edit to the overlay settings.
        if (isset($old['hp'], $old['overlays']['hitPoints']['value'], $new['overlays']['hitPoints']['value'])) {
            $prior = $old['overlays'];
            $prior['hitPoints']['value'] = $new['overlays']['hitPoints']['value'];
            if ($prior === $new['overlays']) unset($old['overlays'], $new['overlays']);
        }
        // A move is put back whole: where it stood, its floor, its height.
        if (array_intersect(array_keys($old), ['column', 'row', '_squeeze'])) {
            foreach (self::positionKeys($before, $after) as $key) {
                if (array_key_exists($key, $old)) continue;
                if (!array_key_exists($key, $before) && !array_key_exists($key, $after)) continue;
                $old[$key] = $before[$key] ?? null;
                $new[$key] = $after[$key] ?? null;
            }
        }
        return [$old, $new];
    }

    public static function cleanId(mixed $value, int $max = 128): string
    {
        $text = trim((string) (is_scalar($value) ? $value : ''));
        return preg_match('/^[A-Za-z0-9._:|-]{1,' . $max . '}$/', $text) === 1 ? $text : '';
    }

    public static function cleanLabel(mixed $value): string
    {
        $text = trim(preg_replace('/\s+/', ' ', (string) (is_scalar($value) ? $value : '')) ?? '');
        return preg_match('/^.{0,80}/us', $text, $match) === 1 ? $match[0] : substr($text, 0, 80);
    }

    public function record(string $scene, string $turn, string $group, string $label, string $operation, string $actor,
        int $revision, string $kind, string $entity, array $before, array $after, int $now, array $moment = [], string $note = '', string $roll = '',
        string $owner = '', string $cause = ''): void
    {
        if ($kind === 'sheet') {
            $check = $this->pdo->prepare("SELECT * FROM vtt_undo_steps WHERE world_id = ? AND operation_id = ? AND kind = 'sheet' LIMIT 1");
            $check->execute([$this->world, $operation]);
            if ($previous = $check->fetch(PDO::FETCH_ASSOC)) {
                $kept = self::read($previous);
                if ($kept['scene_id'] !== $scene || $kept['actor_id'] !== $actor || $kept['entity_id'] !== $entity
                    || $kept['after']['delta'] !== $after['delta'] || $kept['after']['counter'] !== $after['counter']) {
                    throw new InvalidArgumentException('That sheet operation was already recorded for a different change.');
                }
                return;
            }
        }
        $statement = $this->pdo->prepare('INSERT INTO vtt_undo_steps
            (world_id, scene_id, turn_key, group_id, label, operation_id, actor_id, revision, kind, entity_id, before_json, after_json, created_at,
             encounter_id, round, combatant_id, note, roll, owner_id, cause_group)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $statement->execute([$this->world, $scene, $turn, $group, $label, $operation, $actor, $revision, $kind, $entity,
            json_encode($before, JSON_THROW_ON_ERROR), json_encode($after, JSON_THROW_ON_ERROR), $now,
            (string) ($moment['encounter'] ?? ''), (int) ($moment['round'] ?? 0), (string) ($moment['combatant'] ?? ''), $note, $roll,
            $owner !== '' ? $owner : $actor, $cause === $group ? '' : $cause]);
        $this->cap($scene);
    }

    private static function read(array $row): array
    {
        $row['id'] = (int) $row['id'];
        $row['before'] = json_decode((string) $row['before_json'], true) ?: [];
        $row['after'] = json_decode((string) $row['after_json'], true) ?: [];
        unset($row['before_json'], $row['after_json']);
        return $row;
    }

    /** History: a round has begun (or a fight has). Only that round and the one before it are kept. */
    public function keepRounds(string $scene, string $encounter, int $round): void
    {
        $statement = $this->pdo->prepare('DELETE FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? AND (encounter_id != ? OR round < ?)');
        $statement->execute([$this->world, $scene, $encounter, $round - 1]);
        $this->cap($scene);
    }

    public function wasAccepted(string $operation, string $requestKey): bool
    {
        $check = $this->pdo->prepare('SELECT request_key FROM vtt_undo_receipts WHERE world_id = ? AND operation_id = ?');
        $check->execute([$this->world, $operation]);
        $prior = $check->fetchColumn();
        if ($prior === false) return false;
        if ($prior !== $requestKey) throw new InvalidArgumentException('That undo ID was already used for a different request.');
        return true;
    }

    public function remember(string $operation, string $requestKey, int $now): void
    {
        $statement = $this->pdo->prepare('INSERT INTO vtt_undo_receipts VALUES (?, ?, ?, ?)');
        $statement->execute([$this->world, $operation, $requestKey, $now]);
        $statement = $this->pdo->prepare('DELETE FROM vtt_undo_receipts WHERE world_id = ? AND (created_at < ? OR rowid <= COALESCE(
            (SELECT rowid FROM vtt_undo_receipts WHERE world_id = ? ORDER BY rowid DESC LIMIT 1 OFFSET 5000), 0))');
        $statement->execute([$this->world, $now - 3 * 24 * 3600 * 1000, $this->world]);
    }

    /** The sheet forgets retry receipts sooner than a long fight forgets its payments. */
    public function hasPayment(string $operation): bool
    {
        $check = $this->pdo->prepare("SELECT 1 FROM vtt_undo_steps WHERE world_id = ? AND operation_id = ? AND kind = 'sheet' LIMIT 1");
        $check->execute([$this->world, $operation]);
        return (bool) $check->fetchColumn();
    }

    /**
     * A manual reset, respite or unrecorded payment breaks the chain. Verify the balance the sheet
     * must still have and adjust later retained payments to start at the correct balance. Changes to
     * this private bookkeeping commit only if the sheet and every other part of the action agree.
     */
    public function verifyPayments(array $rows): array
    {
        $chains = [];
        $selected = [];
        $first = PHP_INT_MAX;
        foreach ($rows as $pos => $row) {
            if ($row['kind'] !== 'sheet' || !isset($row['before']['balance']) || $row['after']['counter'] === 'stamina') continue;
            $key = $row['entity_id'] . '|' . $row['after']['counter'];
            $selected[$row['id']] = true;
            $first = min($first, $row['id']);
            if (!isset($chains[$key]) || $row['id'] < $chains[$key]['id']) {
                $chains[$key] = ['pos' => $pos, 'id' => $row['id'], 'balance' => $row['before']['balance'], 'offset' => 0];
            }
        }
        if (!$chains) return $rows;
        $read = $this->pdo->prepare("SELECT * FROM vtt_undo_steps WHERE world_id = ? AND kind = 'sheet' AND id >= ? AND undone_at IS NULL ORDER BY id");
        $read->execute([$this->world, $first]);
        $update = $this->pdo->prepare("UPDATE vtt_undo_steps SET before_json = ? WHERE world_id = ? AND id = ? AND undone_at IS NULL");
        foreach ($read->fetchAll(PDO::FETCH_ASSOC) as $raw) {
            $step = self::read($raw);
            $key = $step['entity_id'] . '|' . ($step['after']['counter'] ?? '');
            if (!isset($chains[$key]) || $step['id'] < $chains[$key]['id']) continue;
            $chain = &$chains[$key];
            if (($step['before']['balance'] ?? null) !== $chain['balance']) {
                throw new InvalidArgumentException('This counter was reset after the payment. Check the sheet before undoing.');
            }
            $delta = $step['after']['delta'];
            $chain['balance'] += $delta;
            if (isset($selected[$step['id']])) $chain['offset'] -= $delta;
            elseif ($chain['offset'] !== 0) {
                $step['before']['balance'] += $chain['offset'];
                $chain['least'] = min($chain['least'] ?? PHP_INT_MAX, $chain['balance'] + $chain['offset']);
                $update->execute([json_encode($step['before'], JSON_THROW_ON_ERROR), $this->world, $step['id']]);
            }
            unset($chain);
        }
        foreach ($chains as $check) {
            $rows[$check['pos']]['before']['expected'] = $check['balance'];
            if (isset($check['least'])) $rows[$check['pos']]['before']['least'] = $check['least'];
        }
        return $rows;
    }

    /** An earlier part of a group cannot be left behind by a rewind. The GM must see and confirm the wider range. */
    public function assertBoundary(string $scene, string $encounter, int $from): void
    {
        $stmt = $this->pdo->prepare('SELECT encounter_id FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? AND id = ? AND undone_at IS NULL');
        $stmt->execute([$this->world, $scene, $from]);
        if ($stmt->fetchColumn() !== $encounter) throw new InvalidArgumentException('That step is no longer available. Refresh History and choose again.');
        $stmt = $this->pdo->prepare('SELECT 1 FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? AND undone_at IS NULL
            GROUP BY group_id HAVING MIN(id) < CAST(? AS INTEGER) AND MAX(id) >= CAST(? AS INTEGER) LIMIT 1');
        $stmt->execute([$this->world, $scene, $from, $from]);
        if ($stmt->fetchColumn()) throw new InvalidArgumentException('An action crosses this point. Choose its first step in History.');
    }

    /** A scene never holds more than MOST steps, however long a round is made to run. */
    public function cap(string $scene): void
    {
        $statement = $this->pdo->prepare('SELECT id FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? ORDER BY id DESC LIMIT 1 OFFSET ' . self::MOST);
        $statement->execute([$this->world, $scene]);
        $through = (int) $statement->fetchColumn();
        if (!$through) return;
        // If the edge cuts an action in half, retain only the suffix beginning after that whole action.
        $edge = $this->pdo->prepare('SELECT MAX(last) FROM (SELECT MIN(id) AS first, MAX(id) AS last FROM vtt_undo_steps
            WHERE world_id = ? AND scene_id = ? GROUP BY group_id) WHERE first <= CAST(? AS INTEGER) AND last > CAST(? AS INTEGER)');
        do {
            $edge->execute([$this->world, $scene, $through, $through]);
            $next = (int) $edge->fetchColumn();
            if ($next > $through) $through = $next;
        } while ($next);
        $this->pdo->prepare('DELETE FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? AND id <= ?')
            ->execute([$this->world, $scene, $through]);
    }

    /** History: every step kept for a scene, oldest first. */
    public function history(string $scene): array
    {
        $statement = $this->pdo->prepare('SELECT * FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? ORDER BY id ASC LIMIT ' . self::MOST);
        $statement->execute([$this->world, $scene]);
        return array_map([self::class, 'read'], $statement->fetchAll(PDO::FETCH_ASSOC));
    }

    /** History: what a page holds is still all there is when this has not changed (newest step, how many, how many undone). */
    public function stamp(string $scene): string
    {
        $statement = $this->pdo->prepare('SELECT COALESCE(MAX(id), 0), COUNT(*), COALESCE(SUM(undone_at IS NOT NULL), 0) FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ?');
        $statement->execute([$this->world, $scene]);
        return implode(':', array_map('intval', $statement->fetch(PDO::FETCH_NUM) ?: [0, 0, 0]));
    }

    /**
     * History: the turn of this creature in this round, if it ended (or was last changed) no longer ago than `since`
     * and has not been undone: where a change made in it, whose save arrived just after it ended, is filed.
     */
    public function turnJustEnded(string $scene, string $encounter, int $round, string $combatant, int $since): ?array
    {
        $statement = $this->pdo->prepare('SELECT turn_key, created_at FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? AND encounter_id = ? AND round = ? AND combatant_id = ?'
            . ' AND kind = \'combat\' AND undone_at IS NULL ORDER BY id DESC LIMIT 1');
        $statement->execute([$this->world, $scene, $encounter, $round, $combatant]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        if (!$row || (int) $row['created_at'] < $since) return null;
        return ['key' => (string) $row['turn_key'], 'encounter' => $encounter, 'round' => $round, 'combatant' => $combatant];
    }

    /** Move the selected changes past other players' later changes, preserving both sides of each retained step. */
    public function prepareReplay(array &$rows): TurnReplay
    {
        $replay = new TurnReplay();
        $first = PHP_INT_MAX;
        foreach ($rows as $row) {
            if ($row['kind'] === 'placement' && array_intersect(array_keys($row['after']), ['hp','tempStamina','conditions','condition','readyTriggerPayloads'])) {
                $first = min($first, $row['id']);
            }
        }
        if ($first === PHP_INT_MAX) return $replay;
        $selected = array_fill_keys(array_column($rows, 'id'), true);
        $retained = [];
        foreach ($this->after($rows[0]['scene_id'], $first) as $step) {
            if (isset($selected[$step['id']]) || $step['undone_at'] !== null || !in_array($step['kind'], ['placement','token'], true)) continue;
            $retained[$step['entity_id']][$step['id']] = $step;
        }
        if (!$retained) return $replay;
        $original = $retained;
        foreach ($rows as &$take) {
            if ($take['kind'] !== 'placement' || !isset($retained[$take['entity_id']])) continue;
            foreach ($retained[$take['entity_id']] as &$keep) {
                if ($keep['id'] > $take['id']) $replay->exchange($take, $keep);
            }
            unset($keep);
        }
        unset($take);
        $update = $this->pdo->prepare('UPDATE vtt_undo_steps SET before_json = ?, after_json = ? WHERE world_id = ? AND id = ? AND undone_at IS NULL');
        foreach ($retained as $entity => $list) {
            foreach ($list as $id => $kept) {
                $replay->refreshDamage($kept['before']);
                $replay->refreshDamage($kept['after']);
                if ($kept === $original[$entity][$id]) continue;
                $update->execute([json_encode($kept['before'], JSON_THROW_ON_ERROR), json_encode($kept['after'], JSON_THROW_ON_ERROR), $this->world, $id]);
            }
        }
        return $replay;
    }

    /** History: only the steps newer than the one a page already holds, oldest first. */
    public function after(string $scene, int $from): array
    {
        $statement = $this->pdo->prepare('SELECT * FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? AND id > ? ORDER BY id ASC LIMIT ' . self::MOST);
        $statement->execute([$this->world, $scene, $from]);
        return array_map([self::class, 'read'], $statement->fetchAll(PDO::FETCH_ASSOC));
    }

    /** History: the oldest step still kept (what a page holds from before it has been cleared away). */
    public function oldest(string $scene): int
    {
        $statement = $this->pdo->prepare('SELECT COALESCE(MIN(id), 0) FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ?');
        $statement->execute([$this->world, $scene]);
        return (int) $statement->fetchColumn();
    }

    /** History: the steps that have been undone. */
    public function undoneIds(string $scene): array
    {
        $statement = $this->pdo->prepare('SELECT id FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? AND undone_at IS NOT NULL ORDER BY id ASC LIMIT ' . self::MOST);
        $statement->execute([$this->world, $scene]);
        return array_map('intval', $statement->fetchAll(PDO::FETCH_COLUMN));
    }

    /** History: the steps from this one on that still stand, newest first (going back to a point undoes them all). */
    public function since(string $scene, int $from): array
    {
        $statement = $this->pdo->prepare('SELECT * FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? AND id >= ? AND undone_at IS NULL ORDER BY id DESC LIMIT ' . self::MOST);
        $statement->execute([$this->world, $scene, $from]);
        return array_map([self::class, 'read'], $statement->fetchAll(PDO::FETCH_ASSOC));
    }

    /** Whose action a step belongs to: who began it (a table made before December 2026 says only who made the step). */
    public static function ownerOf(array $row): string
    {
        return strtolower(trim((string) (($row['owner_id'] ?? '') !== '' ? $row['owner_id'] : ($row['actor_id'] ?? ''))));
    }

    /** What is already kept of an action: who began it and what set it off. Null for one not seen before. */
    public function actionFacts(string $scene, string $group): ?array
    {
        $statement = $this->pdo->prepare('SELECT actor_id, owner_id, cause_group, undone_at, turn_key, encounter_id, round, combatant_id FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? AND group_id = ? ORDER BY id ASC LIMIT 1');
        $statement->execute([$this->world, $scene, $group]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        if ($row && $row['undone_at'] !== null) {
            throw new InvalidArgumentException('That action has already been undone. Refresh History before resolving its remaining effects.');
        }
        if (!$row) return null;
        return [
            'owner' => (string) ($row['owner_id'] !== '' ? $row['owner_id'] : $row['actor_id']),
            'cause' => (string) $row['cause_group'],
            'moment' => ['key' => (string) $row['turn_key'], 'encounter' => (string) $row['encounter_id'],
                'round' => (int) $row['round'], 'combatant' => (string) $row['combatant_id']],
        ];
    }


    /**
     * The turn's steps not yet undone, newest first. The turn beginning is not one of them (Ctrl+Z takes back what
     * was done in a turn, never the turn itself).
     *
     * With `$owner` (Brandon, December 3, 2026: "a player is taking a turn, and while they're taking a turn, I move a
     * bad guy or I add some hit points ... and the player hits undo, it will undo my move ... if they undo their
     * action, it should undo the triggered action"): only that person's own actions, the newest or all of them, each
     * with every action it set off (a triggered action that answered it, and what answered that), whoever ran those.
     * Without, as it was: the newest action of anyone's, or everything.
     */
    public function standing(string $scene, string $turn, bool $whole, ?string $owner = null): array
    {
        $statement = $this->pdo->prepare('SELECT * FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? AND turn_key = ? AND undone_at IS NULL AND kind != \'combat\' ORDER BY id DESC');
        $statement->execute([$this->world, $scene, $turn]);
        $rows = array_map([self::class, 'read'], $statement->fetchAll(PDO::FETCH_ASSOC));
        if ($rows === []) return $rows;
        if ($owner === null) {
            if ($whole) return $rows;
            $group = $rows[0]['group_id'];
            return array_values(array_filter($rows, static fn(array $row): bool => $row['group_id'] === $group));
        }
        $owner = strtolower(trim($owner));
        // An action is its owner's by its oldest step (the rows are newest first, so the last one read decides).
        $owners = [];
        $causes = [];
        foreach ($rows as $row) {
            $owners[$row['group_id']] = self::ownerOf($row);
            if (($row['cause_group'] ?? '') !== '') $causes[$row['group_id']] = (string) $row['cause_group'];
        }
        $taken = [];
        foreach ($rows as $row) {
            if ($owners[$row['group_id']] !== $owner) continue;
            $taken[$row['group_id']] = true;
            if (!$whole) break;
        }
        if ($taken === []) return [];
        do {
            $grew = false;
            foreach ($causes as $group => $cause) {
                if (isset($taken[$cause]) && !isset($taken[$group])) { $taken[$group] = true; $grew = true; }
            }
        } while ($grew);
        return array_values(array_filter($rows, static fn(array $row): bool => isset($taken[$row['group_id']])));
    }

    /** How many actions the running turn still has to undo: anyone's, or this person's own. */
    public function actionCount(string $scene, string $turn, ?string $owner = null): int
    {
        $statement = $this->pdo->prepare('SELECT group_id, actor_id, owner_id FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? AND turn_key = ? AND undone_at IS NULL AND kind != \'combat\' ORDER BY id DESC');
        $statement->execute([$this->world, $scene, $turn]);
        $owners = [];
        foreach ($statement->fetchAll(PDO::FETCH_ASSOC) as $row) $owners[(string) $row['group_id']] = self::ownerOf($row);
        if ($owner === null) return count($owners);
        $owner = strtolower(trim($owner));
        return count(array_filter($owners, static fn(string $who): bool => $who === $owner));
    }

    public function markUndone(array $ids, string $actor, int $now): void
    {
        $ids = array_values(array_filter(array_map('intval', $ids)));
        if ($ids === []) return;
        foreach (array_chunk(array_unique($ids), 800) as $part) {
            $marks = implode(',', array_fill(0, count($part), '?'));
            $statement = $this->pdo->prepare("UPDATE vtt_undo_steps SET undone_at = ?, undone_by = ? WHERE world_id = ? AND id IN ($marks) AND undone_at IS NULL");
            $statement->execute([$now, $actor, $this->world, ...$part]);
            if ($statement->rowCount() !== count($part)) throw new RuntimeException('History changed while undoing.');
        }
    }

    /** A weekly campaign may pause mid-turn. Age out closed fights only. Live fights have round and size caps. */
    public function prune(int $now, array $combats): void
    {
        $active = array_keys(array_filter($combats, static fn ($fight) => !empty($fight['active'])));
        $sql = 'DELETE FROM vtt_undo_steps WHERE world_id = ? AND created_at < ?';
        if ($active) $sql .= ' AND scene_id NOT IN (' . implode(',', array_fill(0, count($active), '?')) . ')';
        $this->pdo->prepare($sql)->execute([$this->world, $now - 3 * 24 * 3600 * 1000, ...$active]);
    }

    public function retireScene(string $scene): void
    {
        $this->pdo->prepare('DELETE FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ?')->execute([$this->world, $scene]);
    }
}
