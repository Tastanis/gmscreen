<?php
declare(strict_types=1);

/**
 * Turn undo journal (Brandon, October 2026). While a combatant's turn is running, every saved change to a token,
 * every Malice change, and every hero sheet counter change a page reports, is kept with what it was before, who
 * made it, and the action it belongs to (`group`: one ability use, one move, one damage entry). Ctrl+Z takes back the
 * turn's newest action, Ctrl+Shift+Z all of them; anyone in the game may.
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

    /** The fields of a move, restored together. */
    /** The most steps one scene may hold, whatever the round: the oldest go first. */
    public const MOST = 3000;
    /** How long after a turn ends a change made in it may still arrive and be filed in it. */
    public const LATE_MS = 30000;

    /** What a turn or a round changing changes of the fight, put back by an undo that goes back past it. */
    public const COMBAT = ['round', 'activeCombatantId', 'completedCombatantIds', 'roundTurnCount', 'turnPhase', 'turnLock', 'currentTeam', 'lastTeam'];

    public const POSITION = ['column', 'row', 'levelId', 'flightHeight', 'movementMode', '_supportSurfaceId', '_floorTraversal'];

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
        // A move is put back whole: where it stood, its floor, its height.
        if (array_intersect(array_keys($old), ['column', 'row'])) {
            foreach (self::POSITION as $key) {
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
        $statement = $this->pdo->prepare('INSERT INTO vtt_undo_steps
            (world_id, scene_id, turn_key, group_id, label, operation_id, actor_id, revision, kind, entity_id, before_json, after_json, created_at,
             encounter_id, round, combatant_id, note, roll, owner_id, cause_group)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $statement->execute([$this->world, $scene, $turn, $group, $label, $operation, $actor, $revision, $kind, $entity,
            json_encode($before, JSON_THROW_ON_ERROR), json_encode($after, JSON_THROW_ON_ERROR), $now,
            (string) ($moment['encounter'] ?? ''), (int) ($moment['round'] ?? 0), (string) ($moment['combatant'] ?? ''), $note, $roll,
            $owner !== '' ? $owner : $actor, $cause === $group ? '' : $cause]);
        if (random_int(1, 50) === 1) $this->prune($now);
        if (random_int(1, 25) === 1) $this->cap($scene);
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

    /** A scene never holds more than MOST steps, however long a round is made to run. */
    public function cap(string $scene): void
    {
        $statement = $this->pdo->prepare('DELETE FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? AND id <= COALESCE(
            (SELECT id FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? ORDER BY id DESC LIMIT 1 OFFSET ' . self::MOST . '), 0)');
        $statement->execute([$this->world, $scene, $this->world, $scene]);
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
        $statement = $this->pdo->prepare('SELECT actor_id, owner_id, cause_group FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? AND group_id = ? ORDER BY id ASC LIMIT 1');
        $statement->execute([$this->world, $scene, $group]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return $row ? ['owner' => (string) ($row['owner_id'] !== '' ? $row['owner_id'] : $row['actor_id']), 'cause' => (string) $row['cause_group']] : null;
    }

    /** The newest action of a turn still standing that is not this one: what a triggered action is taken to answer. */
    public function newestOtherAction(string $scene, string $turn, string $group): string
    {
        $statement = $this->pdo->prepare('SELECT group_id FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? AND turn_key = ? AND undone_at IS NULL AND kind != \'combat\' AND group_id != ? ORDER BY id DESC LIMIT 1');
        $statement->execute([$this->world, $scene, $turn, $group]);
        return (string) ($statement->fetchColumn() ?: '');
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
        $statement = $this->pdo->prepare('SELECT * FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? AND turn_key = ? AND undone_at IS NULL AND kind != \'combat\' ORDER BY id DESC LIMIT 500');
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
        $statement = $this->pdo->prepare('SELECT group_id, actor_id, owner_id FROM vtt_undo_steps WHERE world_id = ? AND scene_id = ? AND turn_key = ? AND undone_at IS NULL AND kind != \'combat\' ORDER BY id DESC LIMIT 500');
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
        $marks = implode(',', array_fill(0, count($ids), '?'));
        $statement = $this->pdo->prepare("UPDATE vtt_undo_steps SET undone_at = ?, undone_by = ? WHERE world_id = ? AND id IN ($marks)");
        $statement->execute([$now, $actor, $this->world, ...$ids]);
    }

    /** Old turns are not kept: a few days is plenty for a fight. */
    public function prune(int $now): void
    {
        $statement = $this->pdo->prepare('DELETE FROM vtt_undo_steps WHERE world_id = ? AND created_at < ?');
        $statement->execute([$this->world, $now - 3 * 24 * 3600 * 1000]);
    }
}
