<?php
declare(strict_types=1);
require_once __DIR__ . '/FloorGeometry.php';
require_once __DIR__ . '/SceneEnvironment.php';
require_once __DIR__ . '/FlightHeight.php';
require_once __DIR__ . '/WallMovement.php';
require_once __DIR__ . '/Squeeze.php';
require_once __DIR__ . '/LedgeClimb.php';
require_once __DIR__ . '/WallCubes.php';
require_once __DIR__ . '/ForcedMovement.php';
require_once __DIR__ . '/CollisionEffects.php';
require_once __DIR__ . '/FallOutcome.php';
require_once __DIR__ . '/TeleportLanding.php';
require_once __DIR__ . '/MovementUndo.php';
require_once __DIR__ . '/UndoJournal.php';
require_once __DIR__ . '/PlayerRoster.php';
require_once __DIR__ . '/SceneCheckpointArchive.php';
require_once __DIR__ . '/SceneCheckpointRestore.php';
require_once __DIR__ . '/ScenePackage.php';
require_once __DIR__ . '/SceneImportValidation.php';

/**
 * SQLite authority for Sync V2.
 *
 * Phase 1 only accepts shadow.observe commands. Nothing in this class reads
 * or writes the legacy board-state JSON, so no live VTT domain is dual-owned.
 */
require_once __DIR__ . '/ZoneEntryReceipt.php';
require_once __DIR__ . '/ZoneEntryClaims.php';
require_once __DIR__ . '/SyncV2Layout.php';

final class SyncV2Store
{
    /** How fresh a "seen here" mark must be for touchPresence to leave it as it is. Well inside the five seconds. */
    private const PRESENCE_REFRESH_MS = 1000;

    private array $playerCharacterUserIds;
    /** id => words a token's name may carry to be that player's (PlayerRoster::aliases). */
    private array $playerAliases;

    private PDO $pdo;
    private string $worldId;
    private ?UndoJournal $undoJournalInstance = null;
    /** True only while an undo is putting a turn or round back (combat.restore is never a page's to send). */
    private bool $restoringCombat = false;
    /** Placement and combat commands can join one outer transaction for a rewind or a sheet save. */
    private bool $joiningTurnTransaction = false;
    private int $eventRetention;
    private int $snapshotInterval;
    private int $snapshotRetention;
    /** How many of the newest accepted commands the ledger keeps (pruneOperations). */
    private int $operationRetention;
    /** The most ledger rows removed in one go: a first clean-up of years of rows is spread over many commands. */
    private const OPERATION_PRUNE_BATCH = 300;
    private ?array $snapshotCache = null;
    private ?int $snapshotDataVersion = null;
    /** Where the world is kept in the file, and how it is read and written (SyncV2Layout). */
    private SyncV2Layout $storage;
    /** True once this request has saved the world: a rollback after that must drop what is remembered. */
    private bool $savedInRequest = false;
    private float $writeWaitMs = 0.0;

    public function __construct(
        string $databasePath,
        string $worldId = 'default',
        int $eventRetention = 1000,
        int $snapshotInterval = 100,
        int $snapshotRetention = 20,
        int $operationRetention = 5000
    ) {
        $this->playerCharacterUserIds = PlayerRoster::playerIds();
        $this->playerAliases = PlayerRoster::aliases();
        if (!extension_loaded('pdo_sqlite')) {
            throw new RuntimeException('Sync V2 requires the PDO SQLite extension.');
        }

        $worldId = trim($worldId);
        if ($worldId === '') {
            throw new InvalidArgumentException('A Sync V2 world ID is required.');
        }

        $directory = dirname($databasePath);
        if (!is_dir($directory) && !mkdir($directory, 0775, true) && !is_dir($directory)) {
            throw new RuntimeException('Unable to prepare Sync V2 storage.');
        }

        $this->pdo = new PDO('sqlite:' . $databasePath, null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        $this->pdo->exec('PRAGMA journal_mode = WAL');
        $this->pdo->exec('PRAGMA synchronous = NORMAL');
        $this->pdo->exec('PRAGMA foreign_keys = ON');
        $this->pdo->exec('PRAGMA busy_timeout = 5000');

        $this->worldId = $worldId;
        $this->storage = new SyncV2Layout($this->pdo, $worldId, $databasePath);
        $this->eventRetention = max(1, $eventRetention);
        $this->snapshotInterval = max(1, $snapshotInterval);
        $this->snapshotRetention = max(2, min(200, $snapshotRetention));
        // Never fewer than the events kept: an event still on file names its command, and that command's row must
        // be there to answer a repeat of it (the events table refuses the same command twice).
        $this->operationRetention = max($this->eventRetention, $operationRetention);
        $this->initializeSchema();
    }

    public function writeWaitMs(): float
    {
        return $this->writeWaitMs;
    }

    private function beginWrite(): void
    {
        $start = hrtime(true);
        try {
            $this->pdo->exec('BEGIN IMMEDIATE');
        } finally {
            $this->writeWaitMs += (hrtime(true) - $start) / 1e6;
        }
    }

    public function getSnapshot(): array
    {
        $dataVersion=(int)$this->pdo->query('PRAGMA data_version')->fetchColumn();
        if ($this->snapshotCache !== null) {
            $metadata=$this->worldMetadata(false);
            if($dataVersion===$this->snapshotDataVersion&&$metadata['revision']===$this->snapshotCache['revision'])return $this->snapshotCache;
        }
        // The same array whichever way the world is kept in the file.
        $row = $this->storage->read();
        $state = $row['state'];
        // Token claims were removed in favor of the ally/enemy model. Ignore
        // any stale claim domain left by an older deployment; the next
        // canonical write permanently drops it.
        unset($state['claims']);
        $this->snapshotDataVersion=$dataVersion;
        return $this->snapshotCache = [
            'revision' => $row['revision'],
            'state' => $state,
            'serverTime' => $row['serverTime'],
        ];
    }

    public function touchPresence(string $actorId, bool $isGm, bool $duringRead = false): void
    {
        $actorId = strtolower(trim($actorId));
        if ($actorId === '') {
            return;
        }
        $now = $this->nowMilliseconds();
        // Whoever was seen in the last five seconds is here (resolvePromptRecipient). A mark made within the last
        // second already says so, and writing it again would take the database's one write lock, which every
        // command and every other page's sync also needs. So a fresh mark is only read: a page asking twice a
        // second, or two pages of the same player, write once a second between them. A mark is still never older
        // than the time between a page's requests plus that one second.
        $seen = $this->pdo->prepare(
            'SELECT is_gm, last_seen FROM vtt_presence
             WHERE world_id = :world_id AND user_id = :user_id'
        );
        $seen->execute(['world_id' => $this->worldId, 'user_id' => $actorId]);
        $row = $seen->fetch();
        $seen->closeCursor();
        if (is_array($row) && (int) $row['is_gm'] === ($isGm ? 1 : 0)) {
            $age = $now - (int) $row['last_seen'];
            if ($age >= 0 && $age < self::PRESENCE_REFRESH_MS) {
                return;
            }
        }
        $statement = $this->pdo->prepare(
            'INSERT INTO vtt_presence (world_id, user_id, is_gm, last_seen)
             VALUES (:world_id, :user_id, :is_gm, :last_seen)
             ON CONFLICT(world_id, user_id) DO UPDATE SET
               is_gm = excluded.is_gm,
               last_seen = excluded.last_seen'
        );
        // A long save need not prevent a WAL reader from seeing the last
        // commit. Only the incidental presence heartbeat may miss a poll.
        // Commands (including test delivery) still take the normal timeout.
        if ($duringRead) {
            $prior = (int) $this->pdo->query('PRAGMA busy_timeout')->fetchColumn();
            $this->pdo->exec('PRAGMA busy_timeout = 60');
        }
        try {
            $statement->execute([
                'world_id' => $this->worldId,
                'user_id' => $actorId,
                'is_gm' => $isGm ? 1 : 0,
                'last_seen' => $now,
            ]);
        } catch (PDOException $error) {
            // SQLITE_BUSY only. Surface invalid data, I/O and all other errors.
            if (!$duringRead || ((int) ($error->errorInfo[1] ?? 0) & 255) !== 5) {
                throw $error;
            }
        } finally {
            if ($duringRead) $this->pdo->exec('PRAGMA busy_timeout = ' . $prior);
        }
    }

    /**
     * Server-authoritative remote ability-test request lifecycle. Requests are
     * stored in canonical world state so reload/replay can resume them, while
     * audience projection exposes each request only to its initiator,
     * recipient, and the GM.
     */
    public function acceptRequestedTestCommand(
        array $command,
        string $actorId,
        bool $isGm
    ): array {
        $normalized = $this->normalizeRequestedTestCommand($command);
        $actorId = strtolower(trim($actorId));
        if ($actorId === '') {
            throw new InvalidArgumentException('An authenticated actor ID is required.');
        }
        $this->touchPresence($actorId, $isGm);

        $this->beginWrite();
        try {
            $existing = $this->findEventByOperationId($normalized['operationId']);
            if ($existing !== null) {
                $this->pdo->exec('COMMIT');
                return ['status' => 'accepted', 'event' => $existing, 'idempotent' => true];
            }
            $snapshot = $this->getSnapshot();
            if ($normalized['baseRevision'] > $snapshot['revision']) {
                return $this->rollbackConflict('base_revision_ahead', $snapshot);
            }
            $state = $snapshot['state'];
            $state['requestedTests'] = is_array($state['requestedTests'] ?? null)
                ? $state['requestedTests']
                : [];
            $type = $normalized['type'];
            $payload = $normalized['payload'];
            $requestId = $normalized['requestId'];
            $before = is_array($state['requestedTests'][$requestId] ?? null)
                ? $state['requestedTests'][$requestId]
                : null;
            $request = $before;
            $removed = false;
            $batchRequests = null;

            if ($type === 'requestedTest.create') {
                if ($before !== null) {
                    return $this->rollbackConflict('requested_test_exists', $snapshot);
                }
                $requestInput = is_array($payload['request'] ?? null) ? $payload['request'] : [];
                $wanted = strtolower(trim((string) ($requestInput['recipientId'] ?? '')));
                $recipient = $this->resolvePromptRecipient($wanted, $actorId);
                $request = $this->normalizeRequestedTestRecord([
                    ...$requestInput,
                    'id' => $requestId,
                    'sceneId' => $normalized['sceneId'],
                    'initiatorId' => $actorId,
                    'recipientId' => $recipient,
                    'originalRecipientId' => $recipient,
                    // The player it was meant for, when he was not on the VTT page and it went to someone else: the
                    // Director's waiting panel says so, so "0 of 2 accepted" is not a mystery.
                    'wantedRecipientId' => $wanted !== '' && $wanted !== '__gm__' && $wanted !== $recipient ? $wanted : '',
                    'status' => 'pending',
                    'createdAt' => $this->nowMilliseconds(),
                    'updatedAt' => $this->nowMilliseconds(),
                ]);
                $state['requestedTests'][$requestId] = $request;
            } else {
                if ($before === null) {
                    return $this->rollbackConflict('requested_test_not_found', $snapshot);
                }
                $initiatorId = strtolower((string) ($before['initiatorId'] ?? ''));
                $recipientId = strtolower((string) ($before['recipientId'] ?? ''));
                if ($type === 'requestedTest.reassign') {
                    if ($actorId !== $initiatorId) {
                        throw new InvalidArgumentException('Only the ability user may recall requested tests.');
                    }
                    if (($before['status'] ?? '') !== 'pending') {
                        return $this->rollbackConflict('requested_test_not_pending', $snapshot);
                    }
                    $request['recipientId'] = $actorId;
                    $request['updatedAt'] = $this->nowMilliseconds();
                    $state['requestedTests'][$requestId] = $request;
                } elseif ($type === 'requestedTest.resolve') {
                    if ($actorId !== $recipientId) {
                        throw new InvalidArgumentException('Only the assigned roller may submit this test.');
                    }
                    if (($before['status'] ?? '') !== 'pending') {
                        return $this->rollbackConflict('requested_test_already_finished', $snapshot);
                    }
                    $request['status'] = 'resolved';
                    $request['result'] = $this->normalizeRequestedTestResult($payload['result'] ?? null);
                    $request['resolvedBy'] = $actorId;
                    $request['updatedAt'] = $this->nowMilliseconds();
                    $state['requestedTests'][$requestId] = $request;
                } elseif ($type === 'requestedTest.claim') {
                    if ($actorId !== $initiatorId) {
                        throw new InvalidArgumentException('Only the ability user may claim requested-test effects.');
                    }
                    $batchId = trim((string) ($before['test']['batchId'] ?? $requestId));
                    $batchRequests = [];
                    foreach ($state['requestedTests'] as $candidateId => $candidate) {
                        if (!is_array($candidate)) continue;
                        $candidateBatchId = trim((string) ($candidate['test']['batchId'] ?? $candidateId));
                        if ($candidateBatchId !== $batchId || strtolower((string) ($candidate['initiatorId'] ?? '')) !== $actorId) continue;
                        if (($candidate['status'] ?? '') !== 'resolved') {
                            return $this->rollbackConflict('requested_test_batch_not_resolved', $snapshot);
                        }
                        $candidate['status'] = 'applying';
                        $candidate['claimedBy'] = $actorId;
                        $candidate['updatedAt'] = $this->nowMilliseconds();
                        $state['requestedTests'][$candidateId] = $candidate;
                        $batchRequests[$candidateId] = $candidate;
                    }
                    if ($batchRequests === []) {
                        return $this->rollbackConflict('requested_test_batch_not_found', $snapshot);
                    }
                    $request = $batchRequests[$requestId] ?? reset($batchRequests);
                } elseif ($type === 'requestedTest.cancel') {
                    if ($actorId !== $initiatorId && $actorId !== $recipientId && !$isGm) {
                        throw new InvalidArgumentException('Only a participant may cancel this requested test.');
                    }
                    if (($before['status'] ?? '') === 'completed') {
                        return $this->rollbackConflict('requested_test_already_finished', $snapshot);
                    }
                    $request['status'] = 'canceled';
                    $request['canceledBy'] = $actorId;
                    $request['updatedAt'] = $this->nowMilliseconds();
                    $state['requestedTests'][$requestId] = $request;
                } elseif ($type === 'requestedTest.complete') {
                    if ($actorId !== $initiatorId && !$isGm) {
                        throw new InvalidArgumentException('Only the ability user may complete this requested test.');
                    }
                    unset($state['requestedTests'][$requestId]);
                    $removed = true;
                }
            }

            $revision = $snapshot['revision'] + 1;
            $serverTime = $this->nowMilliseconds();
            $visibleTo = array_values(array_unique(array_filter([
                strtolower((string) ($before['initiatorId'] ?? '')),
                strtolower((string) ($before['recipientId'] ?? '')),
                strtolower((string) ($request['initiatorId'] ?? '')),
                strtolower((string) ($request['recipientId'] ?? '')),
            ])));
            if (is_array($batchRequests)) {
                foreach ($batchRequests as $batchRequest) {
                    $visibleTo[] = strtolower((string) ($batchRequest['initiatorId'] ?? ''));
                    $visibleTo[] = strtolower((string) ($batchRequest['recipientId'] ?? ''));
                }
                $visibleTo = array_values(array_unique(array_filter($visibleTo)));
            }
            $event = [
                'revision' => $revision,
                'operationId' => $normalized['operationId'],
                'type' => 'requestedTest.changed',
                'actorId' => $actorId,
                'sceneId' => $normalized['sceneId'],
                'entityId' => $requestId,
                'entityRevision' => null,
                'payload' => [
                    'requestId' => $requestId,
                    'request' => $removed ? null : $request,
                    'requests' => $batchRequests,
                    'removed' => $removed,
                    'visibleTo' => $visibleTo,
                ],
                'serverTime' => $serverTime,
            ];
            $this->insertEvent($event);
            $this->updateWorldState($revision, $state, $serverTime);
            if ($revision % $this->snapshotInterval === 0) {
                $this->insertSnapshot($revision, $state, $serverTime);
            }
            $this->pruneEvents($revision);
            $this->pdo->exec('COMMIT');
            return ['status' => 'accepted', 'event' => $event, 'idempotent' => false];
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();
            throw $error;
        }
    }

    /**
     * Atomically remove every canonical record owned by a deleted scene.
     *
     * @return array{status:string,event:array}
     */
    /** Import authority. The HTTP installer holds the catalog lock; validation and
     * fresh-ID preparation run here before writes. No catalog or asset files are written here. */
    public function installScenePackage(array $package, string $operationId, string $actorId, bool $isGm, ?string $folderId = null): array
    {
        if (!$isGm || trim($actorId) === '') throw new InvalidArgumentException('Scene import is GM-only.');
        if (!preg_match('/^[A-Za-z0-9._:-]{8,128}$/', $operationId)) throw new InvalidArgumentException('Invalid import operation ID.');
        $requestHash = hash('sha256', $this->encodeJson($package));
        $this->beginWrite();
        try {
            $query = $this->pdo->prepare('SELECT * FROM vtt_scene_imports WHERE world_id = ? AND operation_id = ?');
            $query->execute([$this->worldId, $operationId]);
            $receipt = $query->fetch();
            if ($receipt) {
                if ($receipt['actor_id'] !== $actorId || !hash_equals($receipt['request_hash'], $requestHash)) throw new InvalidArgumentException('Import operation ID already belongs to a different request.');
                $event = $this->findEventByOperationId($operationId);
                if ($event === null) throw new RuntimeException('Import receipt is missing its accepted event.');
                $this->pdo->exec('COMMIT');
                return ['status'=>'accepted','event'=>$event,'scene'=>json_decode($receipt['catalog_json'],true,128,JSON_THROW_ON_ERROR),'idempotent'=>true];
            }
            if ($this->findEventByOperationId($operationId) !== null) throw new InvalidArgumentException('Operation ID is already in use.');
            SceneImportValidation::validate($package);
            $sceneId = 'scn-' . substr(hash('sha256', $this->worldId . "\0" . $actorId . "\0" . $operationId), 0, 40);
            $prepared = ScenePackage::prepareForNewScene($package, $sceneId)['package'];
            $primaryProfiles = [];
            foreach ($prepared['domains']['placements'] as $placement) if (($placement['primaryPc'] ?? false) === true) {
                $profile = $this->linkedPlayerProfileForPlacement($placement);
                if ($profile === null || isset($primaryProfiles[$profile])) throw new InvalidArgumentException('Each imported primary token must have a distinct configured player profile.');
                $primaryProfiles[$profile] = true;
            }
            $snapshot = $this->getSnapshot(); $state = $snapshot['state'];
            foreach (['placements','sceneConfig','drawings','templates','combat'] as $domain) {
                if (array_key_exists($sceneId, $state[$domain] ?? [])) throw new InvalidArgumentException('The reserved scene already exists.');
            }
            $domains = $prepared['domains'];
            $domains['sceneConfig']['_revision'] = 1;
            foreach (['placements','drawings','templates'] as $domain) foreach ($domains[$domain] as &$entry) $entry['_entityRevision'] = 1;
            unset($entry);
            foreach ($domains as $domain=>$entries) $state[$domain][$sceneId] = $entries;
            $scene = array_intersect_key($prepared['scene'], array_flip(['id','name','mapUrl','thumbnailUrl','grid']));
            // The folder the GM picked (checked against the catalog by the caller), or Unsorted.
            $scene['folderId'] = $folderId;
            $scene['_importOperationId'] = $operationId;
            // Hidden from players until the Director uses Show Players (Brandon, October 2026: players never
            // browse a scene). An import never activates a scene for anyone.
            $scene['playerVisible'] = false;
            $scene['createdAt'] = gmdate('c');
            $revision = $snapshot['revision'] + 1; $serverTime = $this->nowMilliseconds();
            $event = ['revision'=>$revision,'operationId'=>$operationId,'type'=>'scene.installed','actorId'=>$actorId,
                'sceneId'=>$sceneId,'entityId'=>null,'entityRevision'=>1,'payload'=>['domains'=>$domains],'serverTime'=>$serverTime];
            $insert = $this->pdo->prepare('INSERT INTO vtt_scene_imports (world_id,operation_id,actor_id,scene_id,request_hash,catalog_json,pending_catalog) VALUES (?,?,?,?,?,?,1)');
            $insert->execute([$this->worldId,$operationId,$actorId,$sceneId,$requestHash,$this->encodeJson($scene)]);
            $this->insertEvent($event);
            $this->updateWorldState($revision,$state,$serverTime);
            if ($revision % $this->snapshotInterval === 0) $this->insertSnapshot($revision,$state,$serverTime);
            $this->pruneEvents($revision);
            $this->pdo->exec('COMMIT');
            return ['status'=>'accepted','event'=>$event,'scene'=>$scene,'idempotent'=>false];
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();
            throw $error;
        }
    }

    /**
     * Puts a newer version of a map into a scene that already exists, in place.
     *
     * The map itself is replaced by the package's: floors, grid, terrain, walls, plates, ramps
     * and zones. What has happened on the scene is kept: every token where it stands, drawings,
     * templates, the fight in progress, each player's fog memory, and which breakable walls are
     * broken (matched by wall id). Tokens, drawings and templates in the package are not added,
     * because the scene's own are the ones in use.
     *
     * A package's floors keep their ids from one version to the next (ScenePackage derives them
     * from the scene id and the package's own floor ids), so a token stays on its floor. A token
     * on a floor the new version no longer has is put on the ground floor.
     *
     * The same validation as a first import. Sent to every browser as the whole-scene event a
     * checkpoint restore uses, so nothing new has to be understood on the receiving side.
     *
     * @return array{status:string,event:array,events:list<array>,idempotent:bool,kept:array}
     */
    public function replaceSceneDesign(string $sceneId, array $package, string $operationId, string $actorId, bool $isGm): array
    {
        if (!$isGm || trim($actorId) === '') throw new InvalidArgumentException('Scene import is GM-only.');
        if (!preg_match('/^[A-Za-z0-9._:-]{8,128}$/', $operationId)) throw new InvalidArgumentException('Invalid import operation ID.');
        $this->beginWrite();
        try {
            $existing = $this->findEventByOperationId($operationId);
            if ($existing !== null) {
                if ($existing['actorId'] !== $actorId || $existing['type'] !== 'scene.layoutRestored' || $existing['sceneId'] !== $sceneId) throw new InvalidArgumentException('Operation ID is already in use.');
                $this->pdo->exec('COMMIT');
                return ['status'=>'accepted','event'=>$existing,'events'=>[$existing],'idempotent'=>true,'scene'=>[],'kept'=>[]];
            }
            SceneImportValidation::validate($package);
            $snapshot = $this->getSnapshot(); $state = $snapshot['state'];
            $old = $state['sceneConfig'][$sceneId] ?? null;
            if (!is_array($old)) throw new InvalidArgumentException('That scene no longer exists.');
            // A package exported from this very scene carries its id; the copy step needs them to differ.
            if (($package['scene']['id'] ?? null) === $sceneId) $package['scene']['id'] = 'scn-source-' . substr(hash('sha256', $sceneId), 0, 32);
            $prepared = ScenePackage::prepareForNewScene($package, $sceneId)['package'];
            $config = $prepared['domains']['sceneConfig'];
            $levelIds = ['level-0'=>true];
            foreach ($config['mapLevels']['levels'] ?? [] as $level) $levelIds[$level['id']] = true;

            // The map's own design, each part with a revision past the one browsers hold.
            $environment = [];
            foreach ($config['environment'] ?? [] as $field=>$entry) {
                $environment[$field] = ['revision'=>max(0, (int) ($old['environment'][$field]['revision'] ?? 0)) + 1, 'value'=>$entry['value']];
            }
            // Fog memory is reset only by its own switch, never by a new map.
            if (!isset($environment['exploration']) && isset($old['environment']['exploration'])) $environment['exploration'] = $old['environment']['exploration'];
            $stillBroken = 0; $wasBroken = [];
            foreach ($old['environment']['walls']['value']['segments'] ?? [] as $edge) if (($edge['broken'] ?? false) === true) $wasBroken[$edge['id']] = true;
            foreach ($environment['walls']['value']['segments'] ?? [] as $i=>$edge) {
                if (!isset($wasBroken[$edge['id']]) || !WallObjects::breakable($edge)) continue;
                $environment['walls']['value']['segments'][$i]['broken'] = true; $stillBroken++;
            }
            // ...and the broken squares of floor plates that are still there and still breakable.
            $oldRoofs = [];
            foreach ($old['environment']['walls']['value']['roofs'] ?? [] as $roof) if (is_string($roof['id'] ?? null) && !empty($roof['broken'])) $oldRoofs[$roof['id']] = $roof['broken'];
            if ($oldRoofs) foreach ($environment['walls']['value']['roofs'] ?? [] as $i=>$roof) {
                if (!isset($oldRoofs[$roof['id'] ?? '']) || !FloorSupport::breakablePlate($roof)) continue;
                $environment['walls']['value']['roofs'][$i]['broken'] = array_values(array_unique([...($roof['broken'] ?? []), ...$oldRoofs[$roof['id']]])); $stillBroken++;
            }
            $next = $config;
            $next['environment'] = $environment;
            $fog = $old['fogOfWar'] ?? ($config['fogOfWar'] ?? null);
            if (is_array($fog) && is_array($fog['byLevel'] ?? null)) $fog['byLevel'] = array_intersect_key($fog['byLevel'], $levelIds);
            if ($fog !== null) $next['fogOfWar'] = $fog; else unset($next['fogOfWar']);
            $next['userLevelState'] = array_filter($old['userLevelState'] ?? [], static fn($entry) => is_array($entry) && isset($levelIds[$entry['levelId'] ?? 'level-0']));
            $revision = $snapshot['revision'] + 1; $now = $this->nowMilliseconds();
            $next['_revision'] = max($revision, (int) ($old['_revision'] ?? 0) + 1);

            $domains = ['sceneConfig'=>$next]; $moved = 0;
            foreach (['placements','drawings','templates'] as $domain) {
                $domains[$domain] = [];
                foreach ($state[$domain][$sceneId] ?? [] as $id=>$entry) {
                    if (!isset($levelIds[$entry['levelId'] ?? 'level-0'])) {
                        $entry['levelId'] = 'level-0';
                        if ($domain === 'placements') { unset($entry['_floorTraversal'], $entry['_supportSurfaceId']); $moved++; }
                    }
                    $entry['_entityRevision'] = max($revision, (int) ($entry['_entityRevision'] ?? 0) + 1);
                    $domains[$domain][$id] = $entry;
                }
            }
            foreach ($domains as $domain=>$entries) $state[$domain][$sceneId] = $entries;
            $event = ['revision'=>$revision,'operationId'=>$operationId,'actorId'=>$actorId,'type'=>'scene.layoutRestored',
                'sceneId'=>$sceneId,'entityId'=>null,'entityRevision'=>$next['_revision'],
                'payload'=>['domains'=>$domains,'cause'=>'replace'],'serverTime'=>$now];
            $events = [$event];
            // If this scene is the one on the table, the table is told its new picture.
            $routing = is_array($state['routing'] ?? null) ? $state['routing'] : []; $before = $routing;
            if (($routing['activeSceneId'] ?? null) === $sceneId && array_key_exists('mapUrl', $routing)) $routing['mapUrl'] = $prepared['scene']['mapUrl'] ?? null;
            if (($routing['playerActiveSceneId'] ?? null) === $sceneId) {
                if (array_key_exists('playerMapUrl', $routing)) $routing['playerMapUrl'] = $prepared['scene']['mapUrl'] ?? null;
                if (array_key_exists('playerThumbnailUrl', $routing)) $routing['playerThumbnailUrl'] = $prepared['scene']['thumbnailUrl'] ?? null;
            }
            if ($routing !== $before) {
                $routing['_revision'] = max(0, (int) ($routing['_revision'] ?? 0)) + 1;
                $state['routing'] = $routing;
                $events[] = ['revision'=>++$revision,'operationId'=>$operationId . ':routing','actorId'=>$actorId,'type'=>'routing.changed',
                    'sceneId'=>null,'entityId'=>null,'entityRevision'=>$routing['_revision'],'payload'=>['routing'=>$routing],'serverTime'=>$now];
            }
            foreach ($events as $each) {
                $this->insertEvent($each);
                if ($each['revision'] % $this->snapshotInterval === 0) $this->insertSnapshot($each['revision'], $state, $now);
            }
            $this->updateWorldState($revision, $state, $now);
            $this->pruneEvents($revision);
            $this->pdo->exec('COMMIT');
            return ['status'=>'accepted','event'=>$event,'events'=>$events,'idempotent'=>false,
                'scene'=>array_intersect_key($prepared['scene'], array_flip(['mapUrl','thumbnailUrl','grid'])),
                'kept'=>['tokens'=>count($domains['placements']),'drawings'=>count($domains['drawings']),'templates'=>count($domains['templates']),'brokenWalls'=>$stillBroken,
                    'tokensMovedToGround'=>$moved,'packageTokensNotAdded'=>count($package['domains']['placements'] ?? []),
                    // A browser remembers explored ground against the ground's shape and the view's tilt.
                    'sameGround'=>($old['environment']['terrain']['value'] ?? null) == ($environment['terrain']['value'] ?? null)
                        && ($old['environment']['walls']['value']['view'] ?? null) == ($environment['walls']['value']['view'] ?? null)]];
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();
            throw $error;
        }
    }

    /** Durable catalog outbox. Only acknowledge after the locked atomic catalog save. */
    public function pendingSceneImports(): array
    {
        $query = $this->pdo->prepare('SELECT operation_id,catalog_json FROM vtt_scene_imports WHERE world_id = ? AND pending_catalog = 1 ORDER BY operation_id');
        $query->execute([$this->worldId]);
        return array_map(static fn($row)=>['operationId'=>$row['operation_id'],'scene'=>json_decode($row['catalog_json'],true,128,JSON_THROW_ON_ERROR)],$query->fetchAll());
    }

    public function acknowledgeSceneImportCatalog(string $operationId): void
    {
        $query = $this->pdo->prepare('UPDATE vtt_scene_imports SET pending_catalog = 0 WHERE world_id = ? AND operation_id = ?');
        $query->execute([$this->worldId,$operationId]);
    }

    public function deleteScene(string $sceneId, string $actorId): array
    {
        $sceneId = trim($sceneId);
        $actorId = trim($actorId);
        if ($sceneId === '' || $actorId === '') {
            throw new InvalidArgumentException('Scene deletion requires a scene ID and actor ID.');
        }

        $this->beginWrite();
        try {
            $snapshot = $this->getSnapshot();
            $state = $snapshot['state'];
            $cancelImport = $this->pdo->prepare('UPDATE vtt_scene_imports SET pending_catalog = 0 WHERE world_id = ? AND scene_id = ?');
            $cancelImport->execute([$this->worldId, $sceneId]);
            // Close unresolved effects in the same transaction. Keep final receipts to prevent
            // an old movement from becoming eligible again, even if a scene id is reused.
            (new ZoneEntryClaims($this->pdo, $this->worldId))->retireScene($sceneId);
            (new CollisionEffects($this->pdo, $this->worldId))->retireScene($sceneId);
            $this->undoJournal()->retireScene($sceneId);
            foreach (['placements', 'combat', 'templates', 'drawings', 'sceneConfig'] as $domain) {
                if (is_array($state[$domain] ?? null)) {
                    unset($state[$domain][$sceneId]);
                }
            }
            if (is_array($state['pings'] ?? null)) {
                foreach ($state['pings'] as $pingId => $ping) {
                    if (is_array($ping) && trim((string) ($ping['sceneId'] ?? '')) === $sceneId) {
                        unset($state['pings'][$pingId]);
                    }
                }
            }
            if (is_array($state['requestedTests'] ?? null)) {
                foreach ($state['requestedTests'] as $requestId => $request) {
                    if (is_array($request) && trim((string) ($request['sceneId'] ?? '')) === $sceneId) {
                        unset($state['requestedTests'][$requestId]);
                    }
                }
            }
            $state['routing'] = is_array($state['routing'] ?? null) ? $state['routing'] : [];
            if (($state['routing']['activeSceneId'] ?? null) === $sceneId) {
                $state['routing']['activeSceneId'] = null;
                $state['routing']['mapUrl'] = null;
            }
            if (($state['routing']['playerActiveSceneId'] ?? null) === $sceneId) {
                $state['routing']['playerActiveSceneId'] = null;
                $state['routing']['playerMapUrl'] = null;
                $state['routing']['playerThumbnailUrl'] = null;
            }
            $state['routing']['_revision'] = max(0, (int) ($state['routing']['_revision'] ?? 0)) + 1;

            $revision = $snapshot['revision'] + 1;
            $serverTime = $this->nowMilliseconds();
            $event = [
                'revision' => $revision,
                'operationId' => 'scene-delete:' . $sceneId . ':' . $revision,
                'type' => 'scene.deleted',
                'actorId' => $actorId,
                'sceneId' => $sceneId,
                'entityId' => null,
                'entityRevision' => $state['routing']['_revision'],
                'payload' => ['routing' => $state['routing']],
                'serverTime' => $serverTime,
            ];
            $this->insertEvent($event);
            $this->updateWorldState($revision, $state, $serverTime);
            if ($revision % $this->snapshotInterval === 0) {
                $this->insertSnapshot($revision, $state, $serverTime);
            }
            $this->pruneEvents($revision);
            $this->pdo->exec('COMMIT');
            return ['status' => 'accepted', 'event' => $event];
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();
            throw $error;
        }
    }

    /**
     * One-time Phase 4 import of legacy placements. Existing
     * Phase 3 movement coordinates and entity revisions win over legacy
     * values so enabling the broader placement domain cannot pop tokens back.
     */
    public function migrateLegacyPlacements(array $boardState): void
    {
        $this->beginWrite();
        try {
            $snapshot = $this->getSnapshot();
            $state = $snapshot['state'];
            if (($state['placementMigration']['version'] ?? 0) >= 1) {
                $this->pdo->exec('COMMIT');
                return;
            }

            $canonical = isset($state['placements']) && is_array($state['placements'])
                ? $state['placements']
                : [];
            foreach (($boardState['placements'] ?? []) as $sceneId => $placements) {
                if (!is_string($sceneId) || !is_array($placements)) {
                    continue;
                }
                $canonical[$sceneId] = is_array($canonical[$sceneId] ?? null)
                    ? $canonical[$sceneId]
                    : [];
                foreach ($placements as $placement) {
                    if (!is_array($placement)) {
                        continue;
                    }
                    $placementId = $this->normalizeOptionalId($placement['id'] ?? null);
                    if ($placementId === null) {
                        continue;
                    }
                    $existing = is_array($canonical[$sceneId][$placementId] ?? null)
                        ? $canonical[$sceneId][$placementId]
                        : [];
                    $canonical[$sceneId][$placementId] = [
                        ...$placement,
                        ...$existing,
                        'id' => $placementId,
                        '_entityRevision' => max(0, (int) ($existing['_entityRevision'] ?? 0)),
                    ];
                }
            }

            $state['placements'] = $canonical;
            unset($state['claims']);
            $state['placementMigration'] = [
                'version' => 1,
                'migratedAt' => $this->nowMilliseconds(),
            ];
            $this->updateWorldState(
                $snapshot['revision'],
                $state,
                $this->nowMilliseconds()
            );
            $this->pdo->exec('COMMIT');
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();
            throw $error;
        }
    }

    /**
     * One-time Phase 5 import of the legacy per-scene combat records.
     */
    public function migrateLegacyCombat(array $boardState): void
    {
        $this->beginWrite();
        try {
            $snapshot = $this->getSnapshot();
            $state = $snapshot['state'];
            if (($state['combatMigration']['version'] ?? 0) >= 1) {
                $this->pdo->exec('COMMIT');
                return;
            }
            $combatByScene = is_array($state['combat'] ?? null) ? $state['combat'] : [];
            foreach (($boardState['sceneState'] ?? []) as $sceneId => $sceneState) {
                if (!is_string($sceneId) || !is_array($sceneState) || !is_array($sceneState['combat'] ?? null)) {
                    continue;
                }
                $combatByScene[$sceneId] = $this->normalizeCombatState($sceneState['combat']);
            }
            $state['combat'] = $combatByScene;
            $state['combatMigration'] = [
                'version' => 1,
                'migratedAt' => $this->nowMilliseconds(),
            ];
            $this->updateWorldState($snapshot['revision'], $state, $this->nowMilliseconds());
            $this->pdo->exec('COMMIT');
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();
            throw $error;
        }
    }

    /**
     * One-time Phase 6 import of the remaining shared board domains.
     * Collections are converted to id-keyed canonical maps while scene
     * configuration and routing retain their established public shapes.
     */
    public function migrateLegacyBoardDomains(array $boardState): void
    {
        $this->beginWrite();
        try {
            $snapshot = $this->getSnapshot();
            $state = $snapshot['state'];
            if (($state['boardDomainMigration']['version'] ?? 0) >= 1) {
                $this->pdo->exec('COMMIT');
                return;
            }

            foreach (['templates', 'drawings'] as $domain) {
                $canonical = is_array($state[$domain] ?? null) ? $state[$domain] : [];
                foreach (($boardState[$domain] ?? []) as $sceneId => $entries) {
                    if (!is_string($sceneId) || !is_array($entries)) {
                        continue;
                    }
                    $canonical[$sceneId] = is_array($canonical[$sceneId] ?? null)
                        ? $canonical[$sceneId]
                        : [];
                    foreach ($entries as $entry) {
                        if (!is_array($entry)) {
                            continue;
                        }
                        $id = $this->normalizeOptionalId($entry['id'] ?? null);
                        if ($id === null) {
                            continue;
                        }
                        $existing = is_array($canonical[$sceneId][$id] ?? null)
                            ? $canonical[$sceneId][$id]
                            : [];
                        $canonical[$sceneId][$id] = [
                            ...$entry,
                            ...$existing,
                            'id' => $id,
                            '_entityRevision' => max(0, (int) ($existing['_entityRevision'] ?? 0)),
                        ];
                    }
                }
                $state[$domain] = $canonical;
            }

            $pings = is_array($state['pings'] ?? null) ? $state['pings'] : [];
            foreach (($boardState['pings'] ?? []) as $ping) {
                if (!is_array($ping)) {
                    continue;
                }
                $id = $this->normalizeOptionalId($ping['id'] ?? null);
                if ($id !== null) {
                    $pings[$id] = [...$ping, 'id' => $id];
                }
            }
            $state['pings'] = $pings;

            $sceneConfig = is_array($state['sceneConfig'] ?? null) ? $state['sceneConfig'] : [];
            foreach (($boardState['sceneState'] ?? []) as $sceneId => $entry) {
                if (!is_string($sceneId) || !is_array($entry)) {
                    continue;
                }
                $existing = is_array($sceneConfig[$sceneId] ?? null)
                    ? $sceneConfig[$sceneId]
                    : [];
                foreach (['grid', 'fogOfWar', 'mapLevels', 'userLevelState'] as $field) {
                    if (array_key_exists($field, $entry)) {
                        $existing[$field] = $entry[$field];
                    }
                }
                $existing['_revision'] = max(0, (int) ($existing['_revision'] ?? 0));
                $sceneConfig[$sceneId] = $existing;
            }
            $state['sceneConfig'] = $sceneConfig;

            $routing = is_array($state['routing'] ?? null) ? $state['routing'] : [];
            foreach ([
                'activeSceneId', 'mapUrl', 'playerMapDisabled',
                'playerActiveSceneId', 'playerMapUrl', 'playerThumbnailUrl',
            ] as $field) {
                if (array_key_exists($field, $boardState)) {
                    $routing[$field] = $boardState[$field];
                }
            }
            $routing['_revision'] = max(0, (int) ($routing['_revision'] ?? 0));
            $state['routing'] = $routing;
            $state['boardDomainMigration'] = [
                'version' => 1,
                'migratedAt' => $this->nowMilliseconds(),
            ];
            $this->updateWorldState($snapshot['revision'], $state, $this->nowMilliseconds());
            $this->pdo->exec('COMMIT');
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();
            throw $error;
        }
    }

    /**
     * Accept one explicit Phase 6 board-domain command. The public command
     * catalog deliberately has no generic whole-board replacement command.
     *
     * @return array{status:string,event?:array,snapshot?:array,idempotent?:bool,error?:string}
     */
    public function acceptBoardDomainCommand(
        array $command,
        string $actorId,
        bool $isGm
    ): array {
        $normalized = $this->normalizeBoardDomainCommand($command);
        // A door is the one piece of the map a player may work, and only an ordinary one his hero stands at (assertPlayerDoor).
        if (in_array($normalized['type'], ['environment.set','environment.terrain.patch'], true) && !$isGm) throw new InvalidArgumentException('Map design is GM-only.');
        $actorId = trim($actorId);
        if ($actorId === '') {
            throw new InvalidArgumentException('An authenticated actor ID is required.');
        }

        $this->beginWrite();
        try {
            $existing = $this->findEventByOperationId($normalized['operationId']);
            if ($existing !== null) {
                $this->pdo->exec('COMMIT');
                return ['status' => 'accepted', 'event' => $existing, 'idempotent' => true];
            }
            $snapshot = $this->getSnapshot();
            if ($normalized['baseRevision'] > $snapshot['revision']) {
                return $this->rollbackConflict('base_revision_ahead', $snapshot);
            }

            $type = $normalized['type'];
            $sceneId = $normalized['sceneId'];
            $entityId = $normalized['entityId'];
            $payload = $normalized['payload'];
            $this->assertBoardDomainPermission($type, $payload, $actorId, $isGm);
            $state = $snapshot['state'];
            $eventType = '';
            $eventPayload = [];
            $entityRevision = null;

            if (str_starts_with($type, 'template.') || str_starts_with($type, 'drawing.')) {
                $domain = str_starts_with($type, 'template.') ? 'templates' : 'drawings';
                $payloadKey = $domain === 'templates' ? 'template' : 'drawing';
                $state[$domain] = is_array($state[$domain] ?? null) ? $state[$domain] : [];
                $state[$domain][$sceneId] = is_array($state[$domain][$sceneId] ?? null)
                    ? $state[$domain][$sceneId]
                    : [];
                $current = is_array($state[$domain][$sceneId][$entityId] ?? null)
                    ? $state[$domain][$sceneId][$entityId]
                    : null;
                $currentRevision = max(0, (int) ($current['_entityRevision'] ?? 0));
                if ($normalized['entityRevision'] !== $currentRevision) {
                    return $this->rollbackConflict('entity_revision_mismatch', $snapshot);
                }
                if (!$isGm && $current !== null
                    && strtolower(trim((string) ($current['authorId'] ?? ''))) !== strtolower($actorId)) {
                    throw new InvalidArgumentException('You may only edit or remove your own ' . $domain . '.');
                }
                if ($domain === 'templates' && !$isGm && ($current['persistent'] ?? false) === true) {
                    throw new InvalidArgumentException('Only the GM may edit or remove persistent structures.');
                }
                $entityRevision = $currentRevision + 1;
                if (str_ends_with($type, '.remove')) {
                    if ($current === null) {
                        return $this->rollbackConflict('entity_missing', $snapshot);
                    }
                    unset($state[$domain][$sceneId][$entityId]);
                    $eventType = $domain === 'templates' ? 'template.removed' : 'drawing.removed';
                } else {
                    $entry = $payload[$payloadKey];
                    if ($domain === 'templates') { WallCubes::validate($entry); $entry = WallCubes::settle($entry, $current, $isGm); }
                    if ($domain === 'templates' && ($entry['type'] ?? '') === 'wall' && isset($entry['wallRule'])) {
                        $caster = $state['placements'][$sceneId][$entry['wallRule']['casterId']] ?? null;
                        if (!is_array($caster) || (!$isGm && $this->placementIsHidden($caster))) {
                            throw new InvalidArgumentException('The wall caster is no longer available.');
                        }
                        $entry['wallRule']['team'] = WallCubes::team($caster) ?: $entry['wallRule']['team'];
                    }
                    // Authenticated ownership cannot be supplied or reassigned by a player.
                    $entry['authorId'] = $current['authorId']
                        ?? ($isGm ? ($entry['authorId'] ?? strtolower($actorId)) : strtolower($actorId));
                    $entry['id'] = $entityId;
                    $entry['_entityRevision'] = $entityRevision;
                    $state[$domain][$sceneId][$entityId] = $entry;
                    $eventType = $domain === 'templates' ? 'template.updated' : 'drawing.updated';
                    $eventPayload = [$payloadKey => $entry];
                }
            } elseif ($type === 'ping.add' && $payload['ping']['type'] === 'miniEffect') {
                // A short visual cue uses the existing event stream only. Never add
                // it to map pings, undo, or a saved scene. No client coordinates.
                $ping = $payload['ping'];
                $source = $state['placements'][$sceneId][$ping['sourceId']] ?? null;
                if (!is_array($source) || $this->placementIsHidden($source)
                    || (!$isGm && !$this->playerMayMovePlacement($source))) {
                    throw new InvalidArgumentException('Effect source is unavailable.');
                }
                $eventType = 'ping.added';
                $eventPayload = ['ping' => $ping];
            } elseif ($type === 'ping.add') {
                $state['pings'] = is_array($state['pings'] ?? null) ? $state['pings'] : [];
                if (isset($state['pings'][$entityId])) {
                    return $this->rollbackConflict('ping_exists', $snapshot);
                }
                $ping = $payload['ping'];
                // Moving everyone's view is the Director's: a player's is an ordinary ping.
                if (!$isGm && ($ping['type'] ?? '') === 'focus') {
                    $ping['type'] = 'ping';
                    unset($ping['camera']);
                }
                $ping['id'] = $entityId;
                $ping['sceneId'] = $sceneId;
                $ping['authorId'] = $actorId;
                $ping['createdAt'] = $this->nowMilliseconds();
                $state['pings'][$entityId] = $ping;
                $cutoff = $this->nowMilliseconds() - 30000;
                foreach ($state['pings'] as $id => $entry) {
                    if (!is_array($entry) || (int) ($entry['createdAt'] ?? 0) < $cutoff) {
                        unset($state['pings'][$id]);
                    }
                }
                $eventType = 'ping.added';
                $eventPayload = ['ping' => $ping];
            } elseif (in_array($type, [
                'fog.set', 'levels.set', 'level.delete', 'level.user.set',
                'level.activate', 'grid.set', 'environment.set', 'environment.portal.set', 'environment.terrain.patch',
            ], true)) {
                $state['sceneConfig'] = is_array($state['sceneConfig'] ?? null)
                    ? $state['sceneConfig']
                    : [];
                $config = is_array($state['sceneConfig'][$sceneId] ?? null)
                    ? $state['sceneConfig'][$sceneId]
                    : [];
                $currentRevision = max(0, (int) ($config['_revision'] ?? 0));
                if ($type === 'level.user.set' || $type === 'level.activate') {
                    $targetLevelId = $type === 'level.user.set' ? $payload['entry']['levelId'] : $payload['levelId'];
                    if ($targetLevelId !== 'level-0') {
                        $targetLevel = null;
                        foreach (($config['mapLevels']['levels'] ?? []) as $level) {
                            if (is_array($level) && ($level['id'] ?? null) === $targetLevelId) { $targetLevel = $level; break; }
                        }
                        if ($targetLevel === null) throw new InvalidArgumentException('That floor no longer exists.');
                        $gmOwnView = $isGm && $type === 'level.user.set'
                            && strtolower($payload['userId']) === strtolower(trim($actorId));
                        if (($targetLevel['hidden'] ?? false) === true && !$gmOwnView) {
                            throw new InvalidArgumentException('Hidden floors cannot be shown to players.');
                        }
                    }
                }
                if ($normalized['entityRevision'] !== $currentRevision) {
                    return $this->rollbackConflict('entity_revision_mismatch', $snapshot);
                }
                $config['_revision'] = $currentRevision + 1;
                $entityRevision = $config['_revision'];
                if ($type === 'environment.set') {
                    $config['environment'] = SceneEnvironment::apply($config['environment'] ?? [], $payload, $config['mapLevels'] ?? []);
                    if (($payload['field'] ?? '') === 'zones') SceneEnvironment::assertZoneLevels($config['environment'], $config['mapLevels'] ?? []);
                    $eventType = 'environment.changed';
                    $eventPayload = ['field'=>$payload['field'], 'entry'=>$config['environment'][$payload['field']]];
                } elseif ($type === 'environment.portal.set') {
                    if (!$isGm) $this->assertPlayerDoor($state, $sceneId, $config, $payload);
                    $config['environment'] = SceneEnvironment::portal($config['environment'] ?? [], $payload, $isGm);
                    $eventType='environment.portalChanged';
                    $segments=$config['environment']['walls']['value']['segments'];
                    $edge=array_values(array_filter($segments,fn($e)=>$e['id']===$payload['segmentId']))[0];
                    $eventPayload=['segment'=>$edge,'wallsRevision'=>$config['environment']['walls']['revision']];
                } elseif ($type === 'environment.terrain.patch') {
                    $config['environment']=SceneEnvironment::terrainPatch($config['environment'] ?? [],$payload);
                    $eventType='environment.terrainPatched';
                    $eventPayload=['patch'=>$payload['patch'],'terrainRevision'=>$config['environment']['terrain']['revision']];
                } elseif ($type === 'fog.set') {
                    $config['fogOfWar'] = $payload['fogOfWar'];
                    $eventType = 'fog.replaced';
                    $eventPayload = ['fogOfWar' => $config['fogOfWar']];
                } elseif ($type === 'levels.set' || $type === 'level.delete') {
                    if ($type === 'level.delete') {
                        $payload['mapLevels'] = $config['mapLevels'] ?? [];
                        $oldLevels = $payload['mapLevels']['levels'] ?? [];
                        $payload['mapLevels']['levels'] = array_values(array_filter($oldLevels,
                            static fn($level) => ($level['id'] ?? null) !== $payload['levelId']));
                        if (count($oldLevels) === count($payload['mapLevels']['levels'])) throw new InvalidArgumentException('That floor no longer exists.');
                        if (($payload['mapLevels']['activeLevelId'] ?? null) === $payload['levelId']) $payload['mapLevels']['activeLevelId'] = null;
                    }
                    $removedContent = $this->cleanDeletedFloorContent($state, $sceneId, $config, $payload['mapLevels']);
                    $visibilityChanges = $this->floorVisibilityChanges($state, $sceneId, $config['mapLevels'] ?? [], $payload['mapLevels']);
                    $mutations = $this->relocateDeletedFloorPlacements($state, $sceneId, $config['mapLevels'] ?? [], $payload['mapLevels']);
                    $config['userLevelState'] = $this->reconcileFloorViews(
                        $config['userLevelState'] ?? [], $config['mapLevels'] ?? [], $payload['mapLevels']
                    );
                    $removedLevels=array_values(array_diff(array_column($config['mapLevels']['levels']??[], 'id'),array_column($payload['mapLevels']['levels']??[], 'id')));
                    $oldEnvironment=$config['environment']??[];
                    $config['environment']=SceneEnvironment::removeLevels($oldEnvironment,$removedLevels);
                    $config['mapLevels'] = $payload['mapLevels'];
                    foreach ($mutations as $mutation) {
                        if (!in_array('levelId', $mutation['changedFields'], true)) continue;
                        $userId = $this->uniqueLinkedPlayerForPlacement($state['placements'][$sceneId], $mutation['placementId']);
                        if ($userId !== null && ($config['userLevelState'][$userId]['followToken'] ?? true) !== false) $config['userLevelState'][$userId] = $this->preserveFloorFollowPreference(['levelId'=>$mutation['placement']['levelId'],
                            'source'=>'token', 'tokenId'=>$mutation['placementId'], 'updatedAt'=>$this->nowMilliseconds()], $config['userLevelState'][$userId] ?? []);
                    }
                    $eventType = 'levels.replaced';
                    $eventPayload = ['mapLevels' => $config['mapLevels'], 'userLevelState' => $config['userLevelState'], 'mutations'=>$mutations];
                    if($oldEnvironment!==$config['environment'])$eventPayload['environment']=$config['environment'];
                    if ($removedContent !== null) $eventPayload['removedContent'] = $removedContent;
                    if ($visibilityChanges !== []) $eventPayload['visibilityChanges'] = $visibilityChanges;
                    if ($removedContent !== null || $visibilityChanges !== []) {
                        $eventPayload['fogOfWar'] = $config['fogOfWar'] ?? [];
                    }
                } elseif ($type === 'grid.set') {
                    $config['grid'] = $payload['grid'];
                    $eventType = 'grid.changed';
                    $eventPayload = ['grid' => $config['grid']];
                } else {
                    $config['userLevelState'] = is_array($config['userLevelState'] ?? null)
                        ? $config['userLevelState']
                        : [];
                    if ($type === 'level.user.set') {
                        $userId = strtolower(trim((string) $payload['userId']));
                        $payload['entry'] = $this->preserveFloorFollowPreference($payload['entry'], $config['userLevelState'][$userId] ?? []);
                        $config['userLevelState'][$userId] = $payload['entry'];
                        $eventType = 'level.userChanged';
                        $eventPayload = ['userId' => $userId, 'entry' => $payload['entry']];
                    } else {
                        foreach ($payload['userIds'] as $userId) {
                            $config['userLevelState'][$userId] = $this->preserveFloorFollowPreference([
                                'levelId' => $payload['levelId'],
                                'source' => 'activate',
                                'updatedAt' => $this->nowMilliseconds(),
                            ], $config['userLevelState'][$userId] ?? []);
                        }
                        $eventType = 'level.activated';
                        $eventPayload = [
                            'levelId' => $payload['levelId'],
                            'userIds' => $payload['userIds'],
                            'userLevelState' => $config['userLevelState'],
                        ];
                    }
                }
                $state['sceneConfig'][$sceneId] = $config;
            } elseif ($type === 'scene.activate' || $type === 'routing.set') {
                $state['routing'] = is_array($state['routing'] ?? null) ? $state['routing'] : [];
                $currentRevision = max(0, (int) ($state['routing']['_revision'] ?? 0));
                if ($normalized['entityRevision'] !== $currentRevision) {
                    return $this->rollbackConflict('entity_revision_mismatch', $snapshot);
                }
                $state['routing']['_revision'] = $currentRevision + 1;
                $entityRevision = $state['routing']['_revision'];
                if ($type === 'scene.activate') {
                    $state['routing']['activeSceneId'] = $sceneId;
                    // The scene and its map picture change together, so no reader or later
                    // command can ever see the new scene with the previous scene's picture.
                    if (array_key_exists('mapUrl', $payload)) {
                        $state['routing']['mapUrl'] = $payload['mapUrl'];
                    }
                    $eventType = 'scene.activated';
                    $eventPayload = ['routing' => $state['routing']];
                } else {
                    foreach ($payload['routing'] as $field => $value) {
                        $state['routing'][$field] = $value;
                    }
                    $eventType = 'routing.changed';
                    $eventPayload = ['routing' => $state['routing']];
                }
            }

            $revision = $snapshot['revision'] + 1;
            $serverTime = $this->nowMilliseconds();
            $event = [
                'revision' => $revision,
                'operationId' => $normalized['operationId'],
                'type' => $eventType,
                'actorId' => $actorId,
                'sceneId' => $sceneId,
                'entityId' => $entityId,
                'entityRevision' => $entityRevision,
                'payload' => $eventPayload,
                'serverTime' => $serverTime,
            ];
            $this->insertEvent($event);
            $this->updateWorldState($revision, $state, $serverTime);
            if ($revision % $this->snapshotInterval === 0) {
                $this->insertSnapshot($revision, $state, $serverTime);
            }
            $this->pruneEvents($revision);
            $this->pdo->exec('COMMIT');
            return ['status' => 'accepted', 'event' => $event, 'idempotent' => false];
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();
            throw $error;
        }
    }

    /**
     * Decide one combat transition from canonical state under the same SQLite
     * write lock used to append its event. Advisory browser locks, timestamps,
     * and submitted full-board snapshots have no authority here.
     *
     * @return array{status:string,event?:array,snapshot?:array,idempotent?:bool,error?:string}
     */
    public function acceptCombatCommand(array $command, string $actorId, bool $isGm): array
    {
        $normalized = $this->normalizeCombatCommand($command);
        $actorId = trim($actorId);
        if ($actorId === '') {
            throw new InvalidArgumentException('An authenticated actor ID is required.');
        }

        if (!$this->joiningTurnTransaction) $this->beginWrite();
        try {
            $existing = $this->findEventByOperationId($normalized['operationId']);
            if ($existing !== null) {
                if (!$this->joiningTurnTransaction) $this->pdo->exec('COMMIT');
                return ['status' => 'accepted', 'event' => $existing, 'idempotent' => true];
            }
            $sceneId = $normalized['sceneId'];
            $type = $normalized['type'];
            $payload = $normalized['payload'];
            if ($type === 'combat.automation.claim') {
                // The claim records one winner in the operation log. Its owner is
                // on the original transition, and no placement or design changes.
                $current = $this->worldMetadata(false)['revision'];
                if ($normalized['baseRevision'] > $current) {
                    return $this->rollbackConflict('base_revision_ahead', $this->getSnapshot());
                }
                $transitionOperationId = trim((string) ($payload['transitionOperationId'] ?? ''));
                $boundary = trim((string) ($payload['boundary'] ?? 'transition'));
                $transitionEvent = $this->findEventByOperationId($transitionOperationId);
                if (
                    $transitionOperationId === ''
                    || !is_array($transitionEvent)
                    || ($transitionEvent['type'] ?? '') !== 'combat.transitioned'
                    || ($transitionEvent['sceneId'] ?? null) !== $sceneId
                ) {
                    throw new InvalidArgumentException('Combat automation claim references an unknown transition.');
                }
                $transitionPayload = is_array($transitionEvent['payload']['transition'] ?? null)
                    ? $transitionEvent['payload']['transition']
                    : [];
                $ownerId = null;
                if ($boundary === 'turn-start') {
                    $ownerId = $this->normalizeOptionalId($transitionPayload['interactionOwnerId'] ?? null);
                } elseif ($boundary === 'turn-end') {
                    $ownerId = $this->normalizeOptionalId(
                        $transitionPayload['turnEndInteractionOwnerId']
                            ?? $transitionPayload['interactionOwnerId']
                            ?? $transitionPayload['previousInteractionOwnerId']
                            ?? null
                    );
                } elseif ($boundary !== 'transition') {
                    throw new InvalidArgumentException('Unknown combat automation boundary.');
                }
                if (
                    !$isGm
                    && ($ownerId === null || strtolower($ownerId) !== strtolower($actorId))
                ) {
                    throw new InvalidArgumentException('Only the turn initiator may claim this automation boundary.');
                }
                $revision = $current + 1;
                $serverTime = $this->nowMilliseconds();
                $event = [
                    'revision' => $revision,
                    'operationId' => $normalized['operationId'],
                    'type' => 'combat.automationClaimed',
                    'actorId' => $actorId,
                    'sceneId' => $sceneId,
                    'entityId' => null,
                    'entityRevision' => null,
                    'payload' => [
                        'transitionOperationId' => $transitionOperationId,
                        'boundary' => $boundary,
                    ],
                    'serverTime' => $serverTime,
                ];
                $this->insertEvent($event);
                $this->storage->advanceRevision($revision, $serverTime);
                $this->snapshotCache = null;
                $this->savedInRequest = true;
                if ($revision % $this->snapshotInterval === 0) {
                    $this->insertSnapshot($revision, $this->getSnapshot()['state'], $serverTime);
                }
                $this->pruneEvents($revision);
                if (!$this->joiningTurnTransaction) $this->pdo->exec('COMMIT');
                return ['status' => 'accepted', 'event' => $event, 'idempotent' => false];
            }
            $snapshot = $this->getSnapshot();
            if ($normalized['baseRevision'] > $snapshot['revision']) {
                return $this->rollbackConflict('base_revision_ahead', $snapshot);
            }

            $state = $snapshot['state'];
            $state['combat'] = is_array($state['combat'] ?? null) ? $state['combat'] : [];
            $state['placements'] = is_array($state['placements'] ?? null) ? $state['placements'] : [];
            $combat = $this->normalizeCombatState($state['combat'][$sceneId] ?? []);
            $before = $combat;
            $transition = [
                'type' => $type,
                'combatantId' => null,
                'previousCombatantId' => $combat['activeCombatantId'],
                'previousRound' => $combat['round'],
                'interactionOwnerId' => null,
                'previousInteractionOwnerId' => $this->normalizeOptionalId(
                    $combat['turnLock']['holderId'] ?? null
                ),
                'turnEndInteractionOwnerId' => null,
            ];

            if ($type === 'combat.start') {
                if (!$isGm) {
                    throw new InvalidArgumentException('Only the GM may start combat.');
                }
                if ($combat['active']) {
                    return $this->rollbackConflict('combat_already_active', $snapshot);
                }
                $startingTeam = $this->normalizeCombatTeam($payload['startingTeam'] ?? null) ?? 'enemy';
                $combat = $this->normalizeCombatState($payload['combat'] ?? []);
                $combat['active'] = true;
                $combat['isActive'] = true;
                $combat['round'] = 1;
                $combat['malice'] += $this->combatHeroCount($state, $sceneId) + 1;
                $combat['activeCombatantId'] = null;
                $combat['completedCombatantIds'] = [];
                $combat['startingTeam'] = $startingTeam;
                $combat['currentTeam'] = $startingTeam;
                $combat['lastTeam'] = null;
                $combat['turnPhase'] = 'pick';
                $combat['roundTurnCount'] = 0;
                $combat['turnLock'] = null;
                $combat['encounterId'] = $this->normalizeOptionalId($payload['encounterId'] ?? null)
                    ?? ('enc-server-' . bin2hex(random_bytes(10)));
                foreach ($state['combat'] as $otherSceneId => $otherCombat) {
                    if ($otherSceneId === $sceneId || !is_array($otherCombat)) {
                        continue;
                    }
                    $other = $this->normalizeCombatState($otherCombat);
                    if ($other['active']) {
                        $state['combat'][$otherSceneId] = $this->endCombatState($other);
                    }
                }
            } elseif ($type === 'turn.start') {
                if (!$combat['active']) {
                    return $this->rollbackConflict('combat_not_active', $snapshot);
                }
                $requestedId = $this->normalizeOptionalId($payload['combatantId'] ?? null);
                $combatantId = $this->resolveCombatRepresentative($combat, $requestedId);
                if ($combatantId === null) {
                    return $this->rollbackConflict('combatant_not_found', $snapshot);
                }
                $placement = $state['placements'][$sceneId][$combatantId] ?? null;
                if (!is_array($placement)) {
                    return $this->rollbackConflict('combatant_not_found', $snapshot);
                }
                $team = $this->combatantTeam($placement);
                if (!$isGm && $team !== 'ally') {
                    throw new InvalidArgumentException('Players cannot control enemy turns.');
                }
                $override = !empty($payload['override'])
                    && ($isGm || $team === 'ally');
                if (in_array($combatantId, $combat['completedCombatantIds'], true) && !$override) {
                    return $this->rollbackConflict('combatant_already_completed', $snapshot);
                }
                $activeId = $combat['activeCombatantId'];
                if ($activeId === $combatantId) {
                    return $this->rollbackConflict('combatant_already_active', $snapshot);
                }
                if ($activeId !== null && !$override) {
                    return $this->rollbackConflict('turn_already_active', $snapshot);
                }
                if ($activeId === null && $team !== $combat['currentTeam'] && !$override) {
                    return $this->rollbackConflict('wrong_side_for_current_pick', $snapshot);
                }
                if ($activeId !== null) {
                    $previousId = $this->resolveCombatRepresentative($combat, $activeId);
                    if ($previousId !== null && !in_array($previousId, $combat['completedCombatantIds'], true)) {
                        $combat['completedCombatantIds'][] = $previousId;
                    }
                    $previousPlacement = $state['placements'][$sceneId][$previousId] ?? [];
                    $combat['lastTeam'] = $this->combatantTeam(is_array($previousPlacement) ? $previousPlacement : []);
                    $combat['roundTurnCount']++;
                }
                $combat['completedCombatantIds'] = array_values(array_filter(
                    $combat['completedCombatantIds'],
                    static fn ($id): bool => $id !== $combatantId
                ));
                $combat['activeCombatantId'] = $combatantId;
                $combat['turnPhase'] = 'active';
                $now = $this->nowMilliseconds();
                $combat['turnLock'] = [
                    'holderId' => $actorId,
                    'holderName' => trim((string) ($payload['holderName'] ?? '')) ?: ($isGm ? 'GM' : $actorId),
                    'combatantId' => $combatantId,
                    'acquiredAt' => $now,
                    'lockedAt' => $now,
                ];
                $transition['combatantId'] = $combatantId;
                $transition['interactionOwnerId'] = $actorId;
                // Only the boundary winner runs the rules. The hero's connected player gets the decision,
                // or whoever started the turn can answer at once when running that hero alone: the Director, or
                // another player taking the turn (Brandon, November 26, 2026: "I do want players to be able to
                // take other players turns sometimes").
                $profile = $this->linkedPlayerProfileForPlacement($placement);
                if ($profile !== null) {
                    $transition['turnStartResourceRecipientId'] = $profile === strtolower($actorId)
                        ? $profile
                        : $this->resolvePromptRecipient($profile, strtolower($actorId), !$isGm);
                }
                if ($activeId !== null) {
                    $transition['turnEndInteractionOwnerId'] = $actorId;
                }
            } elseif ($type === 'turn.complete' || $type === 'turn.cancel') {
                if (!$combat['active'] || $combat['activeCombatantId'] === null) {
                    return $this->rollbackConflict('no_active_turn', $snapshot);
                }
                $activeId = $this->resolveCombatRepresentative($combat, $combat['activeCombatantId']);
                $requestedId = $this->resolveCombatRepresentative(
                    $combat,
                    $this->normalizeOptionalId($payload['combatantId'] ?? null) ?? $activeId
                );
                if ($activeId === null || $requestedId !== $activeId) {
                    return $this->rollbackConflict('active_combatant_mismatch', $snapshot);
                }
                $activePlacement = $state['placements'][$sceneId][$activeId] ?? [];
                $finishedTeam = $this->combatantTeam(is_array($activePlacement) ? $activePlacement : []);
                if (!$isGm && $finishedTeam !== 'ally') {
                    throw new InvalidArgumentException('Players cannot control enemy turns.');
                }
                $transition['interactionOwnerId'] = $actorId;
                $transition['turnEndInteractionOwnerId'] = $actorId;
                if ($type === 'turn.complete') {
                    if (!in_array($activeId, $combat['completedCombatantIds'], true)) {
                        $combat['completedCombatantIds'][] = $activeId;
                    }
                    $combat['lastTeam'] = $finishedTeam;
                    $combat['currentTeam'] = $finishedTeam === 'ally' ? 'enemy' : 'ally';
                    $combat['roundTurnCount']++;
                } else {
                    $combat['currentTeam'] = $finishedTeam;
                }
                $combat['activeCombatantId'] = null;
                $combat['turnPhase'] = 'pick';
                $combat['turnLock'] = null;
                $transition['combatantId'] = $activeId;
            } elseif ($type === 'combat.uncomplete') {
                if (!$isGm) {
                    throw new InvalidArgumentException('Only the GM may reopen a completed combatant.');
                }
                $combatantId = $this->resolveCombatRepresentative(
                    $combat,
                    $this->normalizeOptionalId($payload['combatantId'] ?? null)
                );
                if ($combatantId === null) {
                    throw new InvalidArgumentException('combat.uncomplete requires combatantId.');
                }
                $combat['completedCombatantIds'] = array_values(array_filter(
                    $combat['completedCombatantIds'],
                    static fn ($id): bool => $id !== $combatantId
                ));
                if ($combat['activeCombatantId'] === $combatantId) {
                    $combat['activeCombatantId'] = null;
                    $combat['turnLock'] = null;
                    $combat['turnPhase'] = 'pick';
                }
                $transition['combatantId'] = $combatantId;
            } elseif ($type === 'round.advance') {
                if (!$isGm) {
                    throw new InvalidArgumentException('Only the GM may advance the round.');
                }
                if (!$combat['active']) {
                    return $this->rollbackConflict('combat_not_active', $snapshot);
                }
                // The page says which round it is ending. A second End Round for a round that has already ended (a
                // second Director page, a double click) is refused, so the round's Malice is gained once.
                if (array_key_exists('expectedRound', $payload) && (!is_int($payload['expectedRound']) || $payload['expectedRound'] !== (int) $combat['round'])) {
                    return $this->rollbackConflict('round_mismatch', $snapshot);
                }
                if ($combat['activeCombatantId'] !== null) {
                    $finishedId = $this->resolveCombatRepresentative($combat, $combat['activeCombatantId']);
                    if ($finishedId !== null && !in_array($finishedId, $combat['completedCombatantIds'], true)) {
                        $combat['completedCombatantIds'][] = $finishedId;
                    }
                    $transition['combatantId'] = $finishedId;
                }
                $combat['round'] = max(1, $combat['round'] + 1);
                $combat['malice'] += $this->combatHeroCount($state, $sceneId) + $combat['round'];
                $combat['activeCombatantId'] = null;
                $combat['completedCombatantIds'] = [];
                $combat['roundTurnCount'] = 0;
                $combat['turnPhase'] = 'pick';
                $combat['turnLock'] = null;
                $combat['currentTeam'] = $combat['startingTeam'] ?? $combat['currentTeam'] ?? 'ally';
            } elseif ($type === 'combat.end') {
                if (!$isGm) {
                    throw new InvalidArgumentException('Only the GM may end combat.');
                }
                if (!$combat['active']) {
                    return $this->rollbackConflict('combat_not_active', $snapshot);
                }
                $requestedEncounter = $this->normalizeOptionalId($payload['encounterId'] ?? null);
                if ($requestedEncounter !== null && $combat['encounterId'] !== null
                    && $requestedEncounter !== $combat['encounterId']) {
                    return $this->rollbackConflict('encounter_mismatch', $snapshot);
                }
                $combat = $this->endCombatState($combat);
            } elseif ($type === 'combat.restore') {
                // History going back past a turn or a round (undoTurnSteps): whose turn it was and which round are
                // put back as they were. Only an undo does this.
                if (!$this->restoringCombat) {
                    throw new InvalidArgumentException('Unsupported combat command.');
                }
                $fields = is_array($payload['fields'] ?? null) ? $payload['fields'] : [];
                foreach (UndoJournal::COMBAT as $field) {
                    if (array_key_exists($field, $fields)) $combat[$field] = $fields[$field];
                }
                $combat = $this->normalizeCombatState($combat);
                $transition['combatantId'] = $combat['activeCombatantId'];
            } else {
                $allowed = ['malice', 'maliceDelta', 'groups', 'lastEffect', 'lastEffects', 'intentHistory'];
                $patch = is_array($payload['patch'] ?? null) ? $payload['patch'] : [];
                if (!$isGm) {
                    $allowed = ['lastEffect', 'lastEffects'];
                }
                foreach ($patch as $field => $value) {
                    if (!in_array((string) $field, $allowed, true)) {
                        throw new InvalidArgumentException('Combat patch field is not permitted: ' . $field);
                    }
                    // Malice is changed by "add this much" or "take this much", worked out here against the stored
                    // number. A page that sent "set Malice to N" sent N as that page last knew it: an old page, a
                    // second Director page, or two changes arriving out of order put an old number back (Brandon,
                    // October 12, 2026: "Malice sometimes pops back"). Never below nought.
                    if ($field === 'maliceDelta') {
                        if (array_key_exists('expectedEncounterId', $payload)
                            && (empty($combat['active']) || $payload['expectedEncounterId'] !== ($combat['encounterId'] ?? null))) {
                            throw new InvalidArgumentException('Combat changed before the Malice payment.');
                        }
                        if (!is_int($value) || abs($value) > 1000) throw new InvalidArgumentException('A Malice change must be a whole number.');
                        $combat['malice'] = max(0, (int) ($combat['malice'] ?? 0) + $value);
                        continue;
                    }
                    $combat[$field] = $value;
                }
                $combat = $this->normalizeCombatState($combat);
            }

            $combat['sequence'] = $before['sequence'] + 1;
            $combat['updatedAt'] = $this->nowMilliseconds();
            $state['combat'][$sceneId] = $combat;
            $revision = $snapshot['revision'] + 1;
            $serverTime = $this->nowMilliseconds();
            if ($type === 'combat.end') {
                $this->expireAbilityWalls($state, $sceneId, null, $actorId, $normalized['operationId'], $revision, $serverTime);
            }
            $event = [
                'revision' => $revision,
                'operationId' => $normalized['operationId'],
                'type' => 'combat.transitioned',
                'actorId' => $actorId,
                'sceneId' => $sceneId,
                'entityId' => null,
                'entityRevision' => null,
                'payload' => [
                    'combat' => $combat,
                    'transition' => $transition,
                ],
                'serverTime' => $serverTime,
            ];
            $this->insertEvent($event);
            // Turn undo: a Malice change made during a running turn (not the Malice a new round brings).
            if ($type === 'combat.patch' && (int) ($before['malice'] ?? 0) !== (int) ($combat['malice'] ?? 0)) {
                $this->journalUndoSteps([...$state, 'combat' => [...$state['combat'], $sceneId => $before]],
                    [[$sceneId, $sceneId, ['malice' => (int) ($before['malice'] ?? 0)], ['malice' => (int) ($combat['malice'] ?? 0)]]],
                    $command, $actorId, $revision, $normalized['operationId'], 'malice');
            }
            // History: a turn beginning or ending and a round beginning are steps of their own, so the history can be
            // laid out by them and an undo can go back past them. A turn ending is filed in that turn; the rest in
            // what they lead to.
            if (in_array($type, ['turn.start', 'turn.complete', 'turn.cancel', 'round.advance', 'combat.uncomplete'], true)) {
                $filedIn = in_array($type, ['turn.complete', 'turn.cancel'], true) ? $before : $combat;
                $this->journalUndoSteps([...$state, 'combat' => [...$state['combat'], $sceneId => $filedIn]],
                    [[$sceneId, $sceneId, UndoJournal::combatFields($before), [...UndoJournal::combatFields($combat), 'type' => $type,
                        'combatantId' => $transition['combatantId'] ?? null,
                        'maliceGain' => $type === 'round.advance' ? (int) ($combat['malice'] ?? 0) - (int) ($before['malice'] ?? 0) : 0,
                        'heroes' => $type === 'round.advance' ? $this->combatHeroCount($state, $sceneId) : 0]]],
                    ['payload' => []], $actorId, $revision, $normalized['operationId'], 'combat');
            }
            // Only the round that has begun and the one before it are kept; a new fight keeps nothing of the last.
            if ($type === 'round.advance' || $type === 'combat.start') {
                $this->undoJournal()->keepRounds($sceneId, (string) ($combat['encounterId'] ?? ''), (int) ($combat['round'] ?? 0));
            }
            $this->updateWorldState($revision, $state, $serverTime);
            if ($revision % $this->snapshotInterval === 0) {
                $this->insertSnapshot($revision, $state, $serverTime);
            }
            $this->pruneEvents($revision);
            if (!$this->joiningTurnTransaction) $this->pdo->exec('COMMIT');
            return ['status' => 'accepted', 'event' => $event, 'idempotent' => false];
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();
            throw $error;
        }
    }

    /** Restore every member of the accepted move identified by an anchor receipt. */
    private function undoJournal(): UndoJournal
    {
        return $this->undoJournalInstance ??= new UndoJournal($this->pdo, $this->worldId);
    }

    /**
     * Keeps token changes for turn undo when a turn is running in their scene. `$changes`: [sceneId, placementId,
     * before, after]. The action they belong to is the command's `undoGroup` (one ability use), else the command.
     */
    private function journalUndoSteps(array $state, array $changes, array $command, string $actorId, int $revision, string $operationId, string $kind = 'placement', bool $pairedStamina = false): void
    {
        if ($changes === [] || ($command['payload']['undoReplay'] ?? false) === true) return;
        $group = UndoJournal::cleanId($command['payload']['undoGroup'] ?? '') ?: $operationId;
        $label = UndoJournal::cleanLabel($command['payload']['undoLabel'] ?? '');
        // The sum behind the change and the action's roll, as the page that made it worded them (history).
        $note = UndoJournal::cleanNote($command['payload']['undoNote'] ?? '');
        $roll = UndoJournal::cleanNote($command['payload']['undoRoll'] ?? '');
        // One save can carry several tokens' changes: each has its own sum (`undoNotes`, by token).
        $notes = is_array($command['payload']['undoNotes'] ?? null) ? $command['payload']['undoNotes'] : [];
        // An answer belongs to a named cause, never whichever unrelated change arrived most recently.
        $saidCause = UndoJournal::cleanId($command['payload']['undoCause'] ?? '');
        // Legacy unlabelled reactions can be undone on their own.
        $facts = [];
        $now = $this->nowMilliseconds();
        foreach ($changes as $change) {
            [$sceneId, $entityId, $before, $after] = $change;
            // A change may say its own kind (a token put on or taken off the map: 'token').
            $stepKind = is_string($change[4] ?? null) ? $change[4] : $kind;
            // Through a fight, between turns as well (history); Ctrl+Z still reads only the running turn's.
            $moment = UndoJournal::moment($state['combat'][$sceneId] ?? null);
            if ($moment === null) continue;
            // A change made in a turn that ended a moment before its save arrived is filed in that turn (the page
            // shows a change at once and saves it behind, so an End Turn pressed straight after can get here first).
            $claimed = $command['payload']['undoTurn'] ?? null;
            if (is_array($claimed)) {
                $round = filter_var($claimed['round'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
                $combatant = UndoJournal::cleanId($claimed['combatantId'] ?? '');
                if ($round !== false && $combatant !== '' && ($round !== $moment['round'] || $combatant !== $moment['combatant'])) {
                    $moment = $this->undoJournal()->turnJustEnded($sceneId, $moment['encounter'], $round, $combatant, $now - UndoJournal::LATE_MS) ?? $moment;
                }
            }
            if (!isset($facts[$sceneId])) {
                if ($saidCause !== '' && $saidCause !== $group) $this->undoJournal()->actionFacts($sceneId, $saidCause);
                $facts[$sceneId] = $this->undoJournal()->actionFacts($sceneId, $group)
                    ?? ['owner' => $actorId, 'cause' => $saidCause];
            }
            // A delayed part of a known action belongs to the same turn as the payment,
            // even after the general grace period. Never split its undo across rounds.
            $origin = $facts[$sceneId]['moment'] ?? null;
            if ($origin && $origin['encounter'] === $moment['encounter']) $moment = $origin;
            if ($pairedStamina && $stepKind === 'placement' && array_intersect(['hp', 'tempStamina'], array_keys($after))) {
                // Server-only journal metadata. A map switch must never turn a paired hit into a token-only refund.
                $before['_settledHero'] = $this->linkedPlayerProfileForPlacement($state['placements'][$sceneId][$entityId] ?? []);
            }
            $this->undoJournal()->record($sceneId, $moment['key'], $group, $label, $operationId, $actorId, $revision, $stepKind, $entityId, $before, $after, $now, $moment,
                UndoJournal::cleanNote($notes[$entityId] ?? '') ?: $note, $roll, $facts[$sceneId]['owner'], $facts[$sceneId]['cause']);
        }
        if ($facts && random_int(1, 50) === 1) $this->undoJournal()->prune($now, $state['combat'] ?? []);
    }

    /** Ctrl+Shift+Z asks first: how many actions the running turn has to undo. */
    public function undoTurnCount(array $command, ?string $actorId = null): array
    {
        $sceneId = trim((string) ($command['sceneId'] ?? ''));
        $journal = $this->undoJournal();
        $this->pdo->beginTransaction();
        try {
            $turn = UndoJournal::turnKey($this->getSnapshot()['state']['combat'][$sceneId] ?? null);
            $result = ['turn' => $turn !== null, 'turnKey' => $turn, 'stamp' => $journal->stamp($sceneId),
                'actions' => $turn === null ? 0 : $journal->actionCount($sceneId, $turn, $actorId)];
            $this->pdo->commit();
            return $result;
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();
            throw $error;
        }
    }

    public function undoAccepted(array $command, string $actor, bool $whole, ?int $fromStep): bool
    {
        return $this->undoJournal()->wasAccepted(UndoJournal::cleanId($command['operationId'] ?? '', 100),
            $this->undoKey($command, $actor, $whole, $fromStep));
    }

    private function undoKey(array $command, string $actor, bool $whole, ?int $fromStep): string
    {
        return hash('sha256', json_encode([trim($actor), trim((string) ($command['sceneId'] ?? '')), $whole,
            $fromStep, $command['expectedStamp'] ?? null, $command['expectedTurn'] ?? null], JSON_THROW_ON_ERROR));
    }

    /** The sheet lock is always taken before SQLite. Do not accept unauthenticated browser-supplied deltas. */
    public function saveWithSheetStep(?array $command, string $actorId, callable $write, ?callable $withBoard = null): bool
    {
        $this->undoJournal();
        $this->beginWrite();
        $this->joiningTurnTransaction = true;
        try {
            if ($command && $this->undoJournal()->hasPayment((string) $command['operationId'])) {
                throw new InvalidArgumentException('This change was already saved. Refresh the sheet to check the total.');
            }
            $paired = $withBoard ? $withBoard($this->getSnapshot()) : null;
            if (is_string($paired) && $paired !== '' && isset($command['payload']['vitals'])) {
                // The placement step already owns the healing. Keep only the paired Recovery cost.
                if ($command['payload']['counter'] === 'stamina') $command = null;
                else {
                    unset($command['payload']['vitals']);
                    $command['payload']['pairedToken'] = $paired;
                }
            }
            if ($command) $this->recordSheetUndoStep($command, $actorId);
            if (!$write()) throw new RuntimeException('Sheet save failed. No changes recorded.');
            $this->pdo->exec('COMMIT');
            return true;
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();
            throw $error;
        } finally {
            $this->joiningTurnTransaction = false;
        }
    }

    public function recordSheetUndoStep(array $command, string $actorId): array
    {
        $sceneId = trim((string) ($command['sceneId'] ?? ''));
        $payload = is_array($command['payload'] ?? null) ? $command['payload'] : [];
        $character = UndoJournal::cleanId($payload['characterId'] ?? '');
        $counter = (string) ($payload['counter'] ?? '');
        $delta = $payload['delta'] ?? null;
        if ($sceneId === '' || $character === '' || !in_array($counter, ['resource', 'surges', 'recoveries', 'victories', 'stamina'], true) || !is_int($delta) || $delta === 0 || abs($delta) > 1000000) {
            throw new InvalidArgumentException('An undo record needs a scene, a character, a counter and a whole-number change.');
        }
        $snapshot = $this->getSnapshot();
        $encounter = (string) ($snapshot['state']['combat'][$sceneId]['encounterId'] ?? '');
        if (!empty($payload['encounterId']) && $encounter !== $payload['encounterId']) {
            throw new InvalidArgumentException('Combat changed. Refresh before paying.');
        }
        $before = ['counter' => $counter, 'character' => $character, 'name' => UndoJournal::cleanLabel($payload['characterName'] ?? '')];
        if (is_int($payload['balance'] ?? null)) $before['balance'] = $payload['balance'];
        if (isset($payload['vitals'])) $before['vitals'] = $payload['vitals'];
        if (isset($payload['pairedToken'])) $before['pairedToken'] = $payload['pairedToken'];
        $this->journalUndoSteps($snapshot['state'], [[$sceneId, $character, $before, [...array_intersect_key($before, array_flip(['counter','character','name'])), 'delta' => $delta]]],
            ['payload' => $payload], trim($actorId), (int) $snapshot['revision'], UndoJournal::cleanId($command['operationId'] ?? '') ?: ('sheet-' . bin2hex(random_bytes(6))), 'sheet');
        return ['recorded' => UndoJournal::moment($snapshot['state']['combat'][$sceneId] ?? null) !== null];
    }

    /** The result and selection of a rewind commit together. Retrying it cannot consume an older action. */
    public function undoTurnSteps(array $command, string $actorId, bool $whole, ?int $fromStep = null, ?callable $settleSheets = null): array
    {
        $actorId = trim($actorId);
        $sceneId = trim((string) ($command['sceneId'] ?? ''));
        $operationId = UndoJournal::cleanId($command['operationId'] ?? '', 100);
        if ($actorId === '' || $sceneId === '' || strlen($operationId) < 8) throw new InvalidArgumentException('An undo needs an authenticated user, a scene and an operation ID.');
        $requestKey = $this->undoKey($command, $actorId, $whole, $fromStep);
        $journal = $this->undoJournal();
        $this->beginWrite();
        $this->joiningTurnTransaction = true;
        try {
            if ($journal->wasAccepted($operationId, $requestKey)) {
                $this->pdo->exec('COMMIT');
                return ['status' => 'accepted', 'idempotent' => true, 'events' => [],
                    'undo' => ['sceneId' => $sceneId, 'whole' => $whole, 'steps' => [], 'skipped' => [], 'touched' => [], 'replayed' => true]];
            }
            $snapshot = $this->getSnapshot();
            if ((isset($command['expectedStamp']) && $command['expectedStamp'] !== $journal->stamp($sceneId))
                || (isset($command['expectedTurn']) && $command['expectedTurn'] !== UndoJournal::turnKey($snapshot['state']['combat'][$sceneId] ?? null))) {
                return $this->rollbackConflict('History changed. Check the refreshed list and choose again.', $snapshot);
            }
            if ($fromStep !== null) {
                $moment = UndoJournal::moment($snapshot['state']['combat'][$sceneId] ?? null);
                if ($moment === null) throw new InvalidArgumentException('This encounter is no longer active.');
                $journal->assertBoundary($sceneId, $moment['encounter'], $fromStep);
            }
            $result = $this->restoreTurnSteps($snapshot, $sceneId, $operationId, $actorId, $whole, $fromStep);
            if (($result['status'] ?? '') !== 'accepted') {
                $this->rollbackTransactionSilently();
                return $result;
            }
            $journal->remember($operationId, $requestKey, $this->nowMilliseconds());
            if ($settleSheets) $settleSheets($result['undo'], $snapshot['state'], $this->getSnapshot()['state']);
            $this->pdo->exec('COMMIT');
            return $result;
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();
            throw $error;
        } finally {
            $this->joiningTurnTransaction = false;
        }
    }

    private function restoreTurnSteps(array $snapshot, string $sceneId, string $operationId, string $actorId, bool $whole, ?int $fromStep): array
    {
        $state = $snapshot['state'];
        $turn = UndoJournal::turnKey($state['combat'][$sceneId] ?? null);
        if ($fromStep !== null) {
            // History, back to a point: that step and everything after it, whatever turn or round it was made in.
            $rows = $this->undoJournal()->since($sceneId, $fromStep);
            if ($rows === []) throw new InvalidArgumentException('Nothing from there on is left to undo.');
        } else {
            if ($turn === null) throw new InvalidArgumentException('No turn is running, so there is no turn to undo.');
            // Undo takes back your own actions, and what they set off: never what someone else did meanwhile.
            $rows = $this->undoJournal()->standing($sceneId, $turn, $whole, $actorId);
            if ($rows === []) throw new InvalidArgumentException($this->undoJournal()->actionCount($sceneId, $turn) > 0
                ? 'Nothing of yours is left to undo this turn. Undo takes back only your own actions.' : 'Nothing left to undo this turn.');
        }
        $fight = null;

        $working = [];
        $restores = [];
        $putBack = [];
        $takeOff = [];
        $mend = [];
        $malice = 0;
        $undone = [];
        $skipped = [];
        $replay = $fromStep === null ? $this->undoJournal()->prepareReplay($rows) : null;
        foreach ($rows as $row) {
            if ($row['kind'] === 'placement') {
                $id = (string) $row['entity_id'];
                $current = array_key_exists($id, $working) ? $working[$id] : ($state['placements'][$sceneId][$id] ?? null);
                if (!is_array($current)) { $skipped[] = [...$row, 'reason' => 'gone']; continue; }
                // Only independently verified changes have been rebased. An unrecorded change
                // must not be mistaken for another hit, a heal or a refundable payment.
                $give = [];
                $left = [];
                foreach ($row['after'] as $key => $value) {
                    $has = $current[$key] ?? null;
                    $was = $row['before'][$key] ?? null;
                    if (json_encode($has) === json_encode($value) || ($key === 'tempStamina' && (int) $value === (int) $has)
                        || ($key === 'readyTriggerPayloads' && TurnReplay::matchPopups($value, $has, $was))) {
                        $give[$key] = $was;
                    } else {
                        $left[$key] = true;
                    }
                }
                // A move goes back whole or not at all.
                $positionKeys = UndoJournal::positionKeys($row['before'], $row['after']);
                if (array_intersect(array_keys($left), $positionKeys)) {
                    foreach ($positionKeys as $key) if (array_key_exists($key, $give)) { unset($give[$key]); $left[$key] = true; }
                }
                if ($left !== []) $skipped[] = [...$row, 'before' => array_intersect_key($row['before'], $left), 'after' => array_intersect_key($row['after'], $left), 'reason' => 'changed'];
                if ($give === []) continue;
                $row['before'] = array_intersect_key($row['before'], $give);
                $row['after'] = array_intersect_key($row['after'], $give);
                // A push that broke through a wall, undone in the turn: the wall is made whole again too, as the move
                // undo does (Brandon, October 12, 2026: "I need a way to undo a breakthrough"). The move is found on the
                // token's own receipt by where it went from and to.
                if (isset($row['before']['column'], $row['after']['column'])) {
                    $history = is_array($current['_movementUndo']['history'] ?? null) ? $current['_movementUndo']['history'] : [];
                    for ($k = count($history) - 1; $k >= 0; $k--) {
                        $step = $history[$k];
                        if ((float) ($step['to']['column'] ?? NAN) !== (float) $row['after']['column'] || (float) ($step['to']['row'] ?? NAN) !== (float) ($row['after']['row'] ?? $current['row'])
                            || (float) ($step['from']['column'] ?? NAN) !== (float) $row['before']['column'] || (float) ($step['from']['row'] ?? NAN) !== (float) ($row['before']['row'] ?? $current['row'])) continue;
                        foreach ($step['broke'] ?? [] as $wallId) if (is_string($wallId)) $mend[$wallId] = true;
                        break;
                    }
                }
                if (isset($give['hp'], $current['overlays']['hitPoints']['value']) && !array_key_exists('overlays', $give)) {
                    $give['overlays'] = $current['overlays'];
                    $give['overlays']['hitPoints']['value'] = $give['hp'];
                }
                foreach ($give as $key => $value) $current[$key] = $value;
                $working[$id] = $current;
                // Newest first: an older step's "before" replaces a newer one's for the same field.
                $restores[$sceneId . '::' . $id] = [...($restores[$sceneId . '::' . $id] ?? []), ...$give];
                $undone[] = $row;
            } elseif ($row['kind'] === 'token') {
                // A token taken off the map is put back whole; one put on the map is taken off. The steps are read
                // newest first, so what was done to a token before it was taken off is then undone on the token as it
                // is put back, and what was done to one after it was put on goes with it.
                $id = (string) $row['entity_id'];
                $there = array_key_exists($id, $working) ? is_array($working[$id]) : is_array($state['placements'][$sceneId][$id] ?? null);
                if (($row['after']['change'] ?? '') === 'removed') {
                    $kept = $row['before']['placement'] ?? null;
                    if ($there || !is_array($kept)) { $skipped[] = [...$row, 'reason' => 'changed']; continue; }
                    $working[$id] = $kept;
                    $putBack[$id] = true;
                    unset($takeOff[$id]);
                } else {
                    if (!$there) { $skipped[] = [...$row, 'reason' => 'gone']; continue; }
                    $wasPutBack = isset($putBack[$id]);
                    $working[$id] = null;
                    unset($restores[$sceneId . '::' . $id], $putBack[$id]);
                    if (!$wasPutBack) $takeOff[$id] = true;
                }
                $undone[] = $row;
            } elseif ($row['kind'] === 'malice') {
                $malice += (int) ($row['before']['malice'] ?? 0) - (int) ($row['after']['malice'] ?? 0);
                $undone[] = $row;
            } elseif ($row['kind'] === 'combat') {
                // A turn or a round beginning: put back only while the fight still stands where that left it.
                $stands = $fight ?? UndoJournal::combatFields(is_array($state['combat'][$sceneId] ?? null) ? $state['combat'][$sceneId] : []);
                if (empty($state['combat'][$sceneId]['active']) || (int) ($stands['round'] ?? 0) !== (int) ($row['after']['round'] ?? 0)
                    || ($stands['activeCombatantId'] ?? null) !== ($row['after']['activeCombatantId'] ?? null)) { $skipped[] = [...$row, 'reason' => 'changed']; continue; }
                $fight = UndoJournal::combatFields($row['before']);
                // The Malice a round brought goes with the round.
                $malice -= (int) ($row['after']['maliceGain'] ?? 0);
                $undone[] = $row;
            } else {
                $undone[] = $row;
            }
        }

        if ($skipped !== []) {
            // A later move supersedes an isolated walk. Never take a payment, effect or a dependent
            // response back alone when the remainder of that action can no longer be restored.
            foreach ($skipped as $missed) {
                if ($fromStep !== null || $undone || $missed['reason'] === 'gone'
                    || $missed['kind'] !== 'placement' || array_diff(array_keys($missed['after']), UndoJournal::positionKeys($missed['before'], $missed['after']))) {
                    throw new InvalidArgumentException('A later change prevents a complete undo. Nothing changed. Check History or undo the later action first.');
                }
            }
        }

        // Whose work this undo takes back besides the undoer's own (an action theirs set off): each is told on their
        // own page. History's going back is the Director's and says so in chat; nobody is told one by one.
        $touched = [];
        $what = '';
        if ($fromStep === null) {
            $me = strtolower($actorId);
            foreach (array_reverse($undone) as $row) {
                $who = UndoJournal::ownerOf($row);
                if ($who === $me) { if ($what === '' && $row['label'] !== '') $what = (string) $row['label']; continue; }
                $touched[$who][$row['group_id']] = (string) $row['label'];
            }
            $touched = array_map(static fn(array $labels): array => array_slice(array_values(array_unique($labels)), 0, 6), $touched);
        }

        if ($replay?->changedDamage()) {
            foreach ($state['placements'][$sceneId] ?? [] as $id => $token) {
                $target = array_key_exists($id, $working) ? $working[$id] : $token;
                if (empty($target['readyTriggerPayloads'])) continue;
                $previous = $target['readyTriggerPayloads'];
                $replay->refreshDamage($target);
                if ($previous === $target['readyTriggerPayloads']) continue;
                $working[$id] = $target;
                $restores[$sceneId . '::' . $id]['readyTriggerPayloads'] = $target['readyTriggerPayloads'];
            }
        }
        $events = [];
        if ($restores !== [] || $putBack !== [] || $takeOff !== []) {
            $actions = [];
            foreach ($putBack as $id => $yes) {
                // Put back as it was before everything undone here: the older steps were undone on $working.
                unset($restores[$sceneId . '::' . $id]);
                $actions[] = ['kind' => 'add', 'sceneId' => $sceneId, 'placementId' => (string) $id, 'placement' => $working[$id]];
            }
            foreach ($takeOff as $id => $yes) {
                $actions[] = ['kind' => 'remove', 'sceneId' => $sceneId, 'placementId' => (string) $id,
                    'entityRevision' => (int) ($state['placements'][$sceneId][$id]['_entityRevision'] ?? 0)];
            }
            foreach ($restores as $key => $patch) {
                [$restoreScene, $placementId] = explode('::', $key, 2);
                $actions[] = ['kind' => 'patch', 'sceneId' => $restoreScene, 'placementId' => $placementId,
                    'entityRevision' => (int) ($state['placements'][$restoreScene][$placementId]['_entityRevision'] ?? 0), 'patch' => $patch];
            }
            $result = $this->acceptPlacementBatch(['operationId' => $operationId . ':tokens', 'type' => 'placement.batch',
                'baseRevision' => $snapshot['revision'], 'payload' => ['actions' => $actions, ...($touched !== [] ? ['undoNotice' => ['by' => $actorId, 'what' => $what, 'touched' => $touched]] : [])]],
                $actorId, true, $snapshot['revision'], $restores);
            if (($result['status'] ?? '') !== 'accepted') return [...$result, 'events' => [], 'undo' => []];
            if (!empty($result['idempotent'])) throw new InvalidArgumentException('That token undo ID was already used. Refresh History.');
            $events[] = $result['event'];
        }
        if ($mend !== []) {
            $mendEvents = [];
            $this->mendWalls($sceneId, array_keys($mend), $actorId, $operationId . ':mend', $mendEvents);
            foreach ($mendEvents ?? [] as $mendEvent) $events[] = $mendEvent;
        }
        if ($fight !== null) {
            $this->restoringCombat = true;
            try {
                $result = $this->acceptCombatCommand(['operationId' => $operationId . ':fight', 'type' => 'combat.restore', 'sceneId' => $sceneId,
                    'baseRevision' => 0, 'payload' => ['fields' => $fight, 'undoReplay' => true]], $actorId, true);
            } finally {
                $this->restoringCombat = false;
            }
            if (($result['status'] ?? '') !== 'accepted' || !empty($result['idempotent'])) throw new InvalidArgumentException('The turn could not be restored. Refresh History.');
            $events[] = $result['event'];
        }
        if ($malice !== 0) {
            $total = (int) ($state['combat'][$sceneId]['malice'] ?? 0) + $malice;
            if ($total < 0) throw new InvalidArgumentException('Later spending used this Malice. Undo the spending first.');
            $result = $this->acceptCombatCommand(['operationId' => $operationId . ':malice', 'type' => 'combat.patch', 'sceneId' => $sceneId,
                'baseRevision' => 0, 'payload' => ['patch' => ['malice' => $total], 'undoReplay' => true]], $actorId, true);
            if (($result['status'] ?? '') !== 'accepted' || !empty($result['idempotent'])) throw new InvalidArgumentException('Malice could not be restored. Refresh History.');
            $events[] = $result['event'];
        }
        $restoredState = $this->getSnapshot()['state'];
        foreach ($rows as $row) {
            if ($row['kind'] !== 'placement' || empty($row['before']['_settledHero'])) continue;
            require_once __DIR__ . '/TurnSheets.php';
            foreach ([$state, $restoredState] as $version) {
                $link = TurnSheets::selected($this, $version, $row['before']['_settledHero']);
                if (!$link || $link['sceneId'] !== $sceneId || $link['placementId'] !== $row['entity_id']) {
                    throw new InvalidArgumentException('The primary token or player map changed. Return to the original map and review Stamina before undoing.');
                }
            }
        }
        // A skipped step is set aside too, or every later Ctrl+Z would stop at it and never reach older actions.
        $undone = $this->undoJournal()->verifyPayments($undone);
        $this->undoJournal()->markUndone([...array_column($undone, 'id'), ...array_column($skipped, 'id')], $actorId, $this->nowMilliseconds());
        $turn = UndoJournal::turnKey($restoredState['combat'][$sceneId] ?? null);
        $describe = static fn(array $row): array => [
            'id' => $row['id'], 'kind' => $row['kind'], 'entityId' => $row['entity_id'], 'actorId' => $row['actor_id'], 'groupId' => $row['group_id'],
            'label' => $row['label'], 'before' => $row['kind'] === 'token' ? array_diff_key($row['before'], ['placement' => true]) : $row['before'], 'after' => $row['after'],
            'reason' => $row['reason'] ?? null,
        ];
        return [
            'status' => 'accepted',
            'events' => $events,
            'undo' => [
                'whole' => $whole,
                'sceneId' => $sceneId,
                'steps' => array_map($describe, $undone),
                'skipped' => array_map($describe, $skipped),
                'remaining' => $turn === null ? 0 : $this->undoJournal()->actionCount($sceneId, $turn, $fromStep === null ? $actorId : null),
                'touched' => $touched,
            ],
        ];
    }


    /**
     * History (Brandon, December 2, 2026): every step kept for a scene, oldest first, with what the page needs to
     * word it and no more. `have` is the stamp of what the page already holds: unchanged, nothing is sent again.
     */
    public function historyStamp(string $sceneId): string
    {
        return $this->undoJournal()->stamp($sceneId);
    }

    public function undoHistory(array $command): array
    {
        $this->undoJournal();
        $this->pdo->beginTransaction();
        try {
            $result = $this->readUndoHistory($command);
            $this->pdo->commit();
            return $result;
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();
            throw $error;
        }
    }

    private function readUndoHistory(array $command): array
    {
        $sceneId = trim((string) ($command['sceneId'] ?? ''));
        if ($sceneId === '') throw new InvalidArgumentException('History needs a scene.');
        $combat = $this->getSnapshot()['state']['combat'][$sceneId] ?? [];
        $combat = is_array($combat) ? $combat : [];
        $now = ['active' => !empty($combat['active']), 'encounter' => (string) ($combat['encounterId'] ?? ''), 'round' => (int) ($combat['round'] ?? 0),
            'combatant' => is_string($combat['activeCombatantId'] ?? null) ? $combat['activeCombatantId'] : '', 'turnKey' => UndoJournal::turnKey($combat) ?? ''];
        $stamp = $this->undoJournal()->stamp($sceneId);
        if (is_string($command['have'] ?? null) && $command['have'] === $stamp) return ['same' => true, 'stamp' => $stamp, 'now' => $now];
        $from = filter_var($command['from'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) ?: 0;
        // Reversing one hit can redistribute a later hit between ordinary and temporary Stamina.
        // Refresh retained sums after an undo. Ordinary new actions still use the small incremental answer.
        $held = explode(':', is_string($command['have'] ?? null) ? $command['have'] : '');
        if (isset($held[2]) && $held[2] !== explode(':', $stamp)[2]) $from = 0;
        // What is shown of a token's change; any other field is named and its value left out.
        $shown = ['hp', 'tempStamina', 'column', 'row', 'levelId', 'flightHeight', 'dead', 'hidden', 'malice', 'counter', 'character', 'name', 'delta', 'change',
            'round', 'activeCombatantId', 'type', 'combatantId', 'maliceGain', 'heroes', 'triggeredActionUsedThisRound', 'mainActionUsedThisTurn', 'maneuverUsedThisTurn'];
        $names = static fn(mixed $list): array => array_values(array_filter(array_map(
            static fn(mixed $item): string => is_string($item) ? $item : (is_array($item) ? (string) ($item['label'] ?? $item['name'] ?? '') : ''),
            is_array($list) && array_is_list($list) ? $list : ($list === null ? [] : [$list])), static fn(string $name): bool => $name !== ''));
        $slim = static function (array $fields) use ($shown, $names): array {
            $kept = [];
            foreach ($fields as $key => $value) {
                if ($key === '_settledHero') continue;
                if ($key === 'conditions' || $key === 'condition') $kept[$key] = $names($value);
                else $kept[$key] = in_array($key, $shown, true) ? $value : null;
            }
            return $kept;
        };
        $steps = array_map(static fn(array $row): array => [
            'id' => $row['id'], 'kind' => $row['kind'], 'entityId' => $row['entity_id'], 'actorId' => $row['actor_id'], 'groupId' => $row['group_id'],
            'label' => $row['label'], 'note' => (string) ($row['note'] ?? ''), 'roll' => (string) ($row['roll'] ?? ''),
            'round' => (int) ($row['round'] ?? 0), 'combatantId' => (string) ($row['combatant_id'] ?? ''), 'turnKey' => $row['turn_key'],
            'at' => (int) $row['created_at'], 'undone' => $row['undone_at'] !== null,
            'before' => $slim($row['before']), 'after' => $slim($row['after']),
            // A token put on or taken off the map while hidden from the players: not for a player's list.
            ...($row['kind'] === 'token' && !empty($row['after']['hidden']) ? ['unseen' => true] : []),
        ], $from ? $this->undoJournal()->after($sceneId, $from) : $this->undoJournal()->history($sceneId));
        // A page that says which step it has up to ("from") is sent only the newer ones, with what it needs to bring
        // its own list up to date: the oldest step still kept and which steps are undone. Sending the whole list
        // (some 140 KB in a fight of fourteen) after every action of an open History window was most of its cost.
        if ($from) return ['same' => false, 'part' => true, 'stamp' => $stamp, 'now' => $now, 'steps' => $steps,
            'oldest' => $this->undoJournal()->oldest($sceneId), 'undone' => $this->undoJournal()->undoneIds($sceneId)];
        return ['same' => false, 'stamp' => $stamp, 'now' => $now, 'steps' => $steps];
    }

    public function undoMovementGroup(array $command,string $actorId,bool $isGm): array
    {
        $actorId=trim($actorId);
        $sceneId=trim((string)($command['sceneId'] ?? ''));
        $anchorId=trim((string)($command['entityId'] ?? ''));
        $operationId=trim((string)($command['operationId'] ?? ''));
        if ($actorId==='' || $sceneId==='' || $anchorId==='') throw new InvalidArgumentException('A group undo requires an authenticated actor and anchor token.');
        if (strlen($operationId)<8 || strlen($operationId)>128 || preg_match('/^[A-Za-z0-9._:-]+$/',$operationId)!==1) throw new InvalidArgumentException('operationId is invalid.');
        $existing=$this->findEventByOperationId($operationId);
        if ($existing!==null) {
            if (($existing['actorId'] ?? '')!==$actorId || ($existing['payload']['groupUndoAnchor'] ?? '')!==$sceneId.'::'.$anchorId) throw new InvalidArgumentException('Operation ID is already in use.');
            return ['status'=>'accepted','event'=>$existing,'idempotent'=>true];
        }
        $snapshot=$this->getSnapshot();
        $anchor=$snapshot['state']['placements'][$sceneId][$anchorId] ?? null;
        if (!$anchor || (!$isGm && ($this->placementIsHidden($anchor) || !$this->playerMayMovePlacement($anchor)))) throw new InvalidArgumentException('The group move is unavailable.');
        $revision=$this->normalizeEntityRevision($command);
        if ($revision!==($anchor['_entityRevision'] ?? 0)) return ['status'=>'conflict','error'=>'entity_revision_mismatch','snapshot'=>$snapshot];
        $history=$anchor['_movementUndo']['history'] ?? [];
        $sourceId=end($history)['operationId'] ?? null;
        $source=is_string($sourceId)?$this->findEventByOperationId($sourceId):null;
        if (!$source || ($source['actorId'] ?? '')!==$actorId) throw new InvalidArgumentException('This group move has no usable receipt for the current user.');
        $actions=[];$restores=[];
        foreach ($source['payload']['mutations'] ?? [] as $mutation) {
            $record=$mutation['placement'] ?? [];
            $entries=$record['_movementUndo']['history'] ?? [];
            if ((end($entries)['operationId'] ?? null)!==$sourceId) continue;
            $memberScene=$mutation['sceneId'];$id=$mutation['placementId'];
            $current=$snapshot['state']['placements'][$memberScene][$id] ?? null;
            if (!$current || (!$isGm && ($this->placementIsHidden($current) || !$this->playerMayMovePlacement($current)))) throw new InvalidArgumentException('A member of this group move is no longer available.');
            $latest=$current['_movementUndo']['history'] ?? [];
            if ((end($latest)['operationId'] ?? null)!==$sourceId) throw new InvalidArgumentException('A member moved again after this group move.');
            $restore=MovementUndo::restore($current,$actorId,(int)($current['_movementUndo']['revision'] ?? -1),$snapshot['state']['sceneConfig'][$memberScene]['mapLevels'] ?? []);
            $restores[$memberScene.'::'.$id]=$restore;
            $actions[]=['kind'=>'patch','sceneId'=>$memberScene,'placementId'=>$id,'entityRevision'=>$current['_entityRevision'],
                'patch'=>['column'=>$restore['column'],'row'=>$restore['row']]];
        }
        if (count($actions)<2 || !isset($restores[$sceneId.'::'.$anchorId])) throw new InvalidArgumentException('This receipt does not identify a group movement.');
        return $this->acceptPlacementBatch([...$command,'type'=>'placement.batch','baseRevision'=>$snapshot['revision'],'payload'=>['actions'=>$actions]],
            $actorId,$isGm,$snapshot['revision'],$restores,$sceneId.'::'.$anchorId);
    }

    /**
     * Apply all placement and ownership mutations under one SQLite write
     * lock. Validation is performed against a working copy and no state or
     * event is written unless every action succeeds.
     *
     * @return array{status:string,event?:array,snapshot?:array,idempotent?:bool,error?:string}
     */
    public function acceptPlacementBatch(
        array $command,
        string $actorId,
        bool $isGm,
        ?int $expectedWorldRevision = null,
        ?array $movementRestores = null,
        ?string $groupUndoAnchor = null,
        ?callable $settleStamina = null
    ): array {
        $normalized = $this->normalizePlacementBatch($command, $expectedWorldRevision === null ? 100 : 5000);
        $actorId = trim($actorId);
        if ($actorId === '') {
            throw new InvalidArgumentException('An authenticated actor ID is required.');
        }

        if (!$this->joiningTurnTransaction) $this->beginWrite();
        try {
            $existing = $this->findEventByOperationId($normalized['operationId']);
            if ($existing !== null) {
                if ($groupUndoAnchor !== null && (($existing['actorId'] ?? '') !== $actorId || ($existing['payload']['groupUndoAnchor'] ?? '') !== $groupUndoAnchor)) throw new InvalidArgumentException('Operation ID is already in use.');
                if (!$this->joiningTurnTransaction) $this->pdo->exec('COMMIT');
                return ['status' => 'accepted', 'event' => $existing, 'idempotent' => true];
            }
            $snapshot = $this->getSnapshot();
            if ($expectedWorldRevision !== null && $snapshot['revision'] !== $expectedWorldRevision) {
                return $this->rollbackConflict($groupUndoAnchor !== null ? 'group_undo_stale' : 'checkpoint_preview_stale', $snapshot);
            }
            if ($normalized['baseRevision'] > $snapshot['revision']) {
                $this->pdo->exec('ROLLBACK');
                $this->rolledBack();
                return [
                    'status' => 'conflict',
                    'error' => 'base_revision_ahead',
                    'snapshot' => $snapshot,
                ];
            }

            $state = $snapshot['state'];
            $state['placements'] = is_array($state['placements'] ?? null)
                ? $state['placements']
                : [];
            $mutations = [];
            $zoneEntryReceipts = [];
            $levelChangedPlacements = [];
            $undoChanges = [];

            // A push that was told to break through: break what it breaks first, as its own change,
            // then make the rest of the push through the opening.
            $breakDamage = 0; $brokeWalls = [];
            $only = count($normalized['actions']) === 1 ? $normalized['actions'][0] : null;
            if ($only !== null && $only['kind'] === 'patch' && $movementRestores === null && ($only['forcedDestination']['breakThrough'] ?? false) === true) {
                $mover = $state['placements'][$only['sceneId']][$only['placementId']] ?? null;
                // Only for a mover this command is about to move: a stale one is refused below, untouched.
                $broke = is_array($mover) && max(0, (int) ($mover['_entityRevision'] ?? 0)) === $only['entityRevision'] ? $this->breakThrough($only['sceneId'], $mover, $only['forcedDestination'], $state, $actorId, $normalized['operationId']) : null;
                if ($broke !== null) {
                    $snapshot = $this->getSnapshot();
                    $state = $snapshot['state'];
                    $normalized['actions'][0]['forcedDestination'] = $broke['intent'];
                    $breakDamage = $broke['damage'];
                    $brokeWalls = $broke['broke'];
                }
            }

            $groupMove = count(array_filter($normalized['actions'], static fn(array $action): bool =>
                $action['kind'] === 'patch' && (array_key_exists('column', $action['patch']) || array_key_exists('row', $action['patch']))
            )) > 1;
            foreach ($normalized['actions'] as $action) {
                $sceneId = $action['sceneId'];
                $placementId = $action['placementId'];
                $state['placements'][$sceneId] = is_array($state['placements'][$sceneId] ?? null)
                    ? $state['placements'][$sceneId]
                    : [];
                $current = $state['placements'][$sceneId][$placementId] ?? null;
                $movementConfig = WallCubes::withTemplates($state['sceneConfig'][$sceneId] ?? [], $state['templates'][$sceneId] ?? [], $current);

                if ($action['kind'] === 'add') {
                    if ($current !== null) {
                        return $this->rollbackConflict('placement_exists', $snapshot);
                    }
                    $placement = $action['placement'];
                    if (isset($placement['visionOwners'])) {
                        if (!$isGm && $placement['visionOwners']!==[]) throw new InvalidArgumentException('Only the GM may assign vision owners.');
                        $placement['visionOwners']=$this->validateVisionOwners($placement['visionOwners']);
                    }
                    if (isset($placement['primaryPc']) && !is_bool($placement['primaryPc'])) throw new InvalidArgumentException('Primary token flag must be boolean.');
                    if (!$isGm && !empty($placement['primaryPc'])) throw new InvalidArgumentException('Only the GM may select a primary token.');
                    if (($placement['primaryPc'] ?? false) === true && $this->linkedPlayerProfileForPlacement($placement) === null) throw new InvalidArgumentException('A primary token must link to a configured player profile.');
                    if (isset($placement['movementMode']) && !in_array($placement['movementMode'], ['ground','fly','hover'], true)) throw new InvalidArgumentException('Unknown movement mode.');
                    if (($placement['movementMode'] ?? '') === 'fly' && FloorGeometry::flightInterrupted($placement)) throw new InvalidArgumentException('Prone or speed-zero conditions prevent ordinary flight.');
                    if(array_key_exists('flightHeight',$placement))FlightHeight::validate($placement['flightHeight']);
                    if(FloorGeometry::isAirborne($placement))$placement['flightHeight']=FlightHeight::resolve($placement,$placement,$movementConfig);
                    unset($placement['_movementUndo']);
                    // Only a server-owned undo can return a removed token
                    // with its compact shape and its signed stair footing.
                    if ($movementRestores === null) unset($placement['_floorTraversal'], $placement['_supportSurfaceId'], $placement['_squeeze']);
                    if (!$isGm && $this->placementIsHidden($placement)) {
                        throw new InvalidArgumentException('Players cannot add hidden placements.');
                    }
                    $placement['id'] = $placementId;
                    // A token an undo puts back comes back newer than it left, so no page takes it for an old copy.
                    $addedRevision = $movementRestores !== null ? max(1, (int) ($action['placement']['_entityRevision'] ?? 0) + 2) : 1;
                    $placement['_entityRevision'] = $addedRevision;
                    $state['placements'][$sceneId][$placementId] = $placement;
                    // History: a token put on the map during a fight is a step (going back past it takes it off).
                    if ($movementRestores === null) {
                        $undoChanges[] = [$sceneId, $placementId, ['name' => (string) ($placement['name'] ?? '')],
                            ['name' => (string) ($placement['name'] ?? ''), 'change' => 'added', 'hidden' => $this->placementIsHidden($placement)], 'token'];
                    }
                    $mutations[] = [
                        'kind' => 'upsert',
                        'sceneId' => $sceneId,
                        'placementId' => $placementId,
                        'placement' => $placement,
                        'entityRevision' => $addedRevision,
                        'changedFields' => ['*'],
                        'wasPlayerVisible' => false,
                    ];
                    continue;
                }

                if (!is_array($current)) {
                    return $this->rollbackConflict('placement_missing', $snapshot);
                }
                $currentRevision = max(0, (int) ($current['_entityRevision'] ?? 0));
                if ($action['entityRevision'] !== $currentRevision) {
                    return $this->rollbackConflict('entity_revision_mismatch', $snapshot);
                }
                if (!$isGm && $this->placementIsHidden($current)) {
                    throw new InvalidArgumentException('You cannot change this placement.');
                }
                if (!$isGm && $action['kind'] === 'remove') {
                    throw new InvalidArgumentException('Only the GM may remove placements.');
                }
                $nextRevision = $currentRevision + 1;

                if ($action['kind'] === 'remove') {
                    unset($state['placements'][$sceneId][$placementId]);
                    // History: a token taken off the map during a fight (a dropped minion, a body cleared away) is a
                    // step that keeps the token whole, so going back past it puts it back as it was.
                    if ($movementRestores === null) {
                        $kept = $current;
                        unset($kept['_movementUndo']);
                        $undoChanges[] = [$sceneId, $placementId, ['name' => (string) ($current['name'] ?? ''), 'placement' => $kept],
                            ['name' => (string) ($current['name'] ?? ''), 'change' => 'removed', 'hidden' => $this->placementIsHidden($current)], 'token'];
                    }
                    $mutations[] = [
                        'kind' => 'remove',
                        'sceneId' => $sceneId,
                        'placementId' => $placementId,
                        'entityRevision' => $nextRevision,
                        'playerVisible' => !$this->placementIsHidden($current),
                    ];
                    continue;
                }

                $restore = $movementRestores[$sceneId.'::'.$placementId] ?? null;
                $patch = $restore ?? $action['patch'];
                if (array_key_exists('visionOwners',$patch)) $patch['visionOwners']=$this->validateVisionOwners($patch['visionOwners']);
                if(array_key_exists('flightHeight',$patch)){FlightHeight::validate($patch['flightHeight']);if(!$isGm&&!$this->playerMayMovePlacement($current))throw new InvalidArgumentException('You cannot change this token flight height.');}
                if (array_key_exists('movementMode', $patch)) {
                    if (!in_array($patch['movementMode'], ['ground', 'fly', 'hover'], true)) throw new InvalidArgumentException('Unknown movement mode.');
                    if (!$isGm && !$this->playerMayMovePlacement($current)) throw new InvalidArgumentException('You cannot change this token movement mode.');
                    if (!$isGm) foreach (($movementConfig['mapLevels']['levels'] ?? []) as $level) {
                        if (($level['id'] ?? '') === ($current['levelId'] ?? 'level-0') && ($level['hidden'] ?? false) === true) throw new InvalidArgumentException('You cannot change a token on a hidden floor.');
                    }
                }
                if (!$isGm && $restore === null) {
                    $this->assertPlayerPatchAllowed($patch);
                }
                unset($patch['id'], $patch['_entityRevision'], $patch['_movementUndo'], $patch['_floorTraversal'], $patch['_supportSurfaceId'], $patch['_squeeze']);
                if(!empty($current['_squeeze'])&&((isset($patch['width'])&&$patch['width']!=$current['width'])||
                    (isset($patch['height'])&&$patch['height']!=$current['height'])))$patch['_squeeze']=null;
                $explicitFloorOnly = $isGm && $restore === null && array_key_exists('levelId', $patch)
                    && $patch['levelId'] !== ($current['levelId'] ?? 'level-0')
                    && !FloorGeometry::isAirborne($current)
                    && !array_intersect(array_keys($patch), ['column', 'row', 'movementMode', 'flightHeight'])
                    && $action['teleportChoice'] === null;
                $floor=null;
                $next = [...$current, ...$patch];
                if (isset($next['primaryPc']) && !is_bool($next['primaryPc'])) throw new InvalidArgumentException('Primary token flag must be boolean.');
                if (($next['primaryPc'] ?? false) === true
                    && array_intersect(array_keys($patch), ['primaryPc','profileId','profile','playerId','player','owner','controller','metadata','meta','name'])
                    && $this->linkedPlayerProfileForPlacement($next) === null) {
                    throw new InvalidArgumentException('A primary token must link to a configured player profile. Clear its primary choice before unlinking it.');
                }
                if (($next['movementMode'] ?? 'ground') === 'fly' && FloorGeometry::flightInterrupted($next)) {
                    if (($patch['movementMode'] ?? '') === 'fly') throw new InvalidArgumentException('Prone or speed-zero conditions prevent ordinary flight. Use Hover only when an effect grants it.');
                    $patch['movementMode'] = 'ground'; $next['movementMode'] = 'ground';
                }
                if (array_key_exists('movementMode', $patch)) {
                    $floor = FloorGeometry::move($next, $next, $movementConfig['mapLevels'] ?? [], 'forced', [], FloorSupport::surfaces($movementConfig['environment']['walls']['value']??[]), fn($p)=>WallMovement::terrain($p['column']+($p['width']??1)/2,$p['row']+($p['height']??1)/2,$movementConfig));
                    $tread=null;
                    if(FloorGeometry::isAirborne($current)&&!FloorGeometry::isAirborne($next)){
                        $config=$movementConfig;
                        $landing=FloorSupport::landing($next,FloorSupport::surfaces($config['environment']['walls']['value']??[]),$config['mapLevels']??[],WallMovement::height($current,$config),WallMovement::terrain($next['column']+($next['width']??1)/2,$next['row']+($next['height']??1)/2,$config));
                        $tread=FloorSupport::rampCatch($next,$config,WallMovement::height($current,$config),$landing['height']);
                        $floor=$tread?['levelId'=>$tread['levelId'],'traversal'=>$tread['traversal'],'cause'=>'fall','supportSurfaceId'=>null]:
                            ['levelId'=>$landing['levelId'],'traversal'=>null,'cause'=>'fall','supportSurfaceId'=>$landing['id']??null];
                    }
                    $patch['levelId'] = $floor['levelId']; $patch['_floorTraversal'] = $tread['traversal']??null;
                    if(array_key_exists('supportSurfaceId',$floor))$patch['_supportSurfaceId']=$floor['supportSurfaceId'];
                    $patch['_movementUndo'] = [];
                    $next = [...$next, ...$patch];
                }
                $plan=null;
                if($restore===null && $action['forcedDestination']!==null){
                    $plan=ForcedMovement::plan($current,$next,$action['forcedDestination'],$action['movementKind'],$state['placements'][$sceneId],$movementConfig);
                    $next['column']=$plan['column'];$next['row']=$plan['row'];$patch['column']=$plan['column'];$patch['row']=$plan['row'];
                    (new CollisionEffects($this->pdo,$this->worldId))->record($normalized['operationId'],$sceneId,$actorId,$placementId,$plan,$action['collisionDamageType'],$breakDamage);
                }
                if ($restore === null && $action['forcedDestination']===null && (array_key_exists('column',$patch)||array_key_exists('row',$patch))) {
                    if($action['movementKind']==='forced'){$next=ForcedMovement::clearSquare($current,$next,$state['placements'][$sceneId],$movementConfig);$patch['column']=$next['column'];$patch['row']=$next['row'];}
                    WallMovement::assertAllowed($current,$next,$movementConfig,$action['movementKind'],$action['path'],$isGm,null,$action['climbLow']??false,$action['moveAnyway']??false);
                }
                if (!array_key_exists('levelId', $patch)
                    && (array_key_exists('column', $patch) || array_key_exists('row', $patch))) {
                    $edge=($restore===null && in_array($action['movementKind'],['walk','shift'],true) && !FloorGeometry::isAirborne($current))?[]:null;
                    $floor = FloorGeometry::move($current, $next, $movementConfig['mapLevels'] ?? [], $action['movementKind'], $action['path'], FloorSupport::surfaces($movementConfig['environment']['walls']['value']??[]), fn($p)=>WallMovement::terrain($p['column']+($p['width']??1)/2,$p['row']+($p['height']??1)/2,$movementConfig),$edge);
                    if ($edge) $floor=LedgeClimb::walkLanding($current,$next,$movementConfig,$action,$edge,$floor);
                    $patch['levelId'] = $floor['levelId'];
                    $patch['_floorTraversal'] = $floor['traversal'];
                    if(array_key_exists('supportSurfaceId',$floor))$patch['_supportSurfaceId']=$floor['supportSurfaceId'];
                    $next = [...$next, ...$patch];
                } elseif (array_key_exists('levelId', $patch)) {
                    $next['_floorTraversal'] = null;
                    if ($explicitFloorOnly && !FloorGeometry::isAirborne($next)) {
                        // The GM's existing floor arrows choose a floor, not the
                        // retained physical plate from the previous floor.
                        $support = FloorSupport::stairLanding($next,
                            FloorSupport::surfaces($movementConfig['environment']['walls']['value'] ?? []),
                            $movementConfig['mapLevels'] ?? []);
                        $patch['_supportSurfaceId'] = $support['id'] ?? null;
                        $patch['_floorTraversal'] = null;
                        $next = [...$next, ...$patch];
                    }
                }
                if(FloorGeometry::isAirborne($next)||array_key_exists('flightHeight',$current)||array_key_exists('flightHeight',$patch)){
                    $resolvedHeight=FlightHeight::resolve($current,$next,$movementConfig,$action['movementKind'],$action['path']);
                    $next['flightHeight']=$resolvedHeight;
                    // Only a height that was sent or that changed goes into the patch: an hp-only hit on a token with a
                    // stored (even null) height was reported as a height change, so every page redrew every token and a
                    // floating damage number played twice (October 2026).
                    $storedHeight=$current['flightHeight']??null;
                    $sameHeight=($storedHeight===null&&$resolvedHeight===null)||(is_numeric($storedHeight)&&is_numeric($resolvedHeight)&&abs((float)$storedHeight-(float)$resolvedHeight)<1e-9);
                    if(array_key_exists('flightHeight',$patch)||!$sameHeight)$patch['flightHeight']=$resolvedHeight;
                }
                if(array_key_exists('flightHeight',$patch)||array_key_exists('movementMode',$patch))WallCubes::assertDestination($next,$movementConfig);
                $teleport=null;
                if($action['teleportChoice']!==null){
                    if($action['movementKind']!=='teleport'||!is_array($action['teleportChoice']))throw new InvalidArgumentException('Invalid teleport choice.');
                    $teleport=TeleportLanding::resolve($current,$next,$movementConfig,$action['teleportChoice'],$isGm);$next=$teleport['placement'];$patch['levelId']=$next['levelId'];$patch['_supportSurfaceId']=$next['_supportSurfaceId'];$patch['flightHeight']=$next['flightHeight']??null;
                } elseif(!empty($next['_supportSurfaceId'])&&!TeleportLanding::retained($next,$movementConfig)){$next['_supportSurfaceId']=null;$patch['_supportSurfaceId']=null;}
                if($restore===null){
                    if($action['movementKind']==='teleport')WallCubes::assertDestination($next,$movementConfig);
                    $fall=$teleport['fall']??FallOutcome::plan($current,$next,$movementConfig,$explicitFloorOnly?'teleport':$action['movementKind'],$action['path'],$floor['cause']??'',($action['climbDown']??false)===true,$floor['edgeTop']??null);
                    if($fall&&!empty($fall['throughToGround'])){$patch['levelId']=$next['levelId']='level-0';$next['_supportSurfaceId']=null;$next['_floorTraversal']=null;$patch['_supportSurfaceId']=null;$patch['_floorTraversal']=null;}
                    if($fall&&!empty($fall['landsOn'])){$next=[...$next,'levelId'=>$fall['landsOn']['levelId'],'_supportSurfaceId'=>$fall['landsOn']['id'],'_floorTraversal'=>$fall['landsOn']['traversal']??null];$patch['levelId']=$next['levelId'];$patch['_supportSurfaceId']=$next['_supportSurfaceId'];$patch['_floorTraversal']=$next['_floorTraversal'];}
                    if($fall){$landing=FallOutcome::landing($next,$state['placements'][$sceneId],$movementConfig);$next=$landing['placement'];$patch['column']=$next['column'];$patch['row']=$next['row'];unset($landing['placement']);$landing=FallOutcome::withBreaks($fall,$landing);(new CollisionEffects($this->pdo,$this->worldId))->recordFall($normalized['operationId'],$sceneId,$actorId,$placementId,[...$fall,...$landing,'movementKind'=>$action['movementKind']]);}
                }
                $next['id'] = $placementId;
                $next['_entityRevision'] = $nextRevision;
                if ($restore !== null) { $next = [...$next, ...$restore]; $patch = [...$patch, ...$restore]; }
                if ($restore === null && (array_key_exists('column', $patch) || array_key_exists('row', $patch))) {
                    $next['_movementUndo'] = MovementUndo::note(MovementUndo::broke(MovementUndo::record($current, $next, $actorId, $movementConfig['mapLevels'] ?? [], $normalized['operationId'], $groupMove), $brokeWalls),
                        MovementUndo::kindOf($action['forcedDestination'] !== null || $action['teleportChoice'] !== null ? $action['movementKind'] : ($action['saidKind'] ? $action['movementKind'] : 'walk'), $action['forcedDestination'], $action['teleportChoice'] !== null, array_key_exists('lastForcedMove', $patch) ? $patch['lastForcedMove'] : null),
                        $action['path'], $action['forcedDestination'] !== null && (!empty($brokeWalls) || (is_array($plan ?? null) && (!empty($plan['wall']) || !empty($plan['collidedIds'])))));
                    $patch['_movementUndo'] = $next['_movementUndo'];
                }
                if ($restore === null && (array_key_exists('column', $patch) || array_key_exists('row', $patch) || array_key_exists('levelId', $patch))) {
                    $zoneEntryReceipts[] = ZoneEntryReceipt::create($sceneId, $placementId, $current, $next, $state['combat'][$sceneId] ?? [], $action['movementKind']);
                }
                $state['placements'][$sceneId][$placementId] = $next;
                // Turn undo: what this change did to the token (restores are undos themselves and are not kept).
                if ($movementRestores === null && ($changedBy = UndoJournal::diff($current, $next, array_keys($patch))) !== null) {
                    $undoChanges[] = [$sceneId, $placementId, $changedBy[0], $changedBy[1]];
                }
                if (
                    $this->placementLevelId($current)
                    !== $this->placementLevelId($next)
                ) {
                    $levelChangedPlacements[$sceneId . "\0" . $placementId] = [
                        'sceneId' => $sceneId,
                        'placementId' => $placementId,
                    ];
                }
                $mutations[] = [
                    'kind' => 'upsert',
                    'sceneId' => $sceneId,
                    'placementId' => $placementId,
                    'placement' => $next,
                    'entityRevision' => $nextRevision,
                    'changedFields' => array_values(array_keys($patch)),
                    'wasPlayerVisible' => !$this->placementIsHidden($current),
                ];
            }

            foreach (array_unique(array_column($mutations, 'sceneId')) as $changedSceneId) {
                $primaryProfiles = [];
                foreach ($state['placements'][$changedSceneId] ?? [] as $placement) {
                    if (($placement['primaryPc'] ?? false) !== true) continue;
                    $profile = $this->linkedPlayerProfileForPlacement($placement);
                    // A removed roster member can leave historical flags. They
                    // do not participate in following or block unrelated edits.
                    if ($profile === null) continue;
                    if (isset($primaryProfiles[$profile])) throw new InvalidArgumentException('Select only one primary token per player in a scene.');
                    $primaryProfiles[$profile] = true;
                }
            }
            $serverTime = $this->nowMilliseconds();
            $userLevelMutations = [];
            $linkedUpdatesByScene = [];
            foreach ($levelChangedPlacements as $candidate) {
                $sceneId = $candidate['sceneId'];
                $placementId = $candidate['placementId'];
                $placements = $state['placements'][$sceneId] ?? [];
                if (!is_array($placements) || !is_array($placements[$placementId] ?? null)) {
                    continue;
                }
                $userId = $this->uniqueLinkedPlayerForPlacement($placements, $placementId);
                if ($userId === null || ($state['sceneConfig'][$sceneId]['userLevelState'][$userId]['followToken'] ?? true) === false) {
                    continue;
                }
                $linkedUpdatesByScene[$sceneId][$userId] = [
                    'placementId' => $placementId,
                    'levelId' => $this->placementLevelId($placements[$placementId]),
                ];
            }
            $state['sceneConfig'] = is_array($state['sceneConfig'] ?? null)
                ? $state['sceneConfig']
                : [];
            foreach ($linkedUpdatesByScene as $sceneId => $updatesByUser) {
                $config = is_array($state['sceneConfig'][$sceneId] ?? null)
                    ? $state['sceneConfig'][$sceneId]
                    : [];
                $config['userLevelState'] = is_array($config['userLevelState'] ?? null)
                    ? $config['userLevelState']
                    : [];
                $config['_revision'] = max(0, (int) ($config['_revision'] ?? 0)) + 1;
                foreach ($updatesByUser as $userId => $update) {
                    $entry = [
                        'levelId' => $update['levelId'],
                        'source' => 'token',
                        'tokenId' => $update['placementId'],
                        'updatedAt' => $serverTime,
                    ];
                    $entry = $this->preserveFloorFollowPreference($entry, $config['userLevelState'][$userId] ?? []);
                    $config['userLevelState'][$userId] = $entry;
                    $userLevelMutations[] = [
                        'sceneId' => $sceneId,
                        'userId' => $userId,
                        'entry' => $entry,
                        'sceneConfigRevision' => $config['_revision'],
                    ];
                }
                $state['sceneConfig'][$sceneId] = $config;
            }

            $revision = $snapshot['revision'] + 1;
            $fallen = [];
            foreach ($mutations as $mutation) {
                $scene = $mutation['sceneId'];
                $id = $mutation['placementId'];
                $before = $snapshot['state']['placements'][$scene][$id] ?? null;
                $after = $state['placements'][$scene][$id] ?? null;
                if ($before !== null && ($after === null || (
                    is_numeric($before['hp']['current'] ?? null) && (int)$before['hp']['current'] > 0
                    && is_numeric($after['hp']['current'] ?? null) && (int)$after['hp']['current'] <= 0
                ))) $fallen[$scene][$id] = true;
            }
            foreach ($fallen as $scene => $casters) {
                $this->expireAbilityWalls($state, (string)$scene, $casters, $actorId, $normalized['operationId'], $revision, $serverTime);
            }
            $event = [
                'revision' => $revision,
                'operationId' => $normalized['operationId'],
                'type' => 'placement.batchApplied',
                'actorId' => $actorId,
                'sceneId' => null,
                'entityId' => null,
                'entityRevision' => null,
                'payload' => [
                    'mutations' => $mutations,
                    'userLevelMutations' => $userLevelMutations,
                ],
                'serverTime' => $serverTime,
            ];
            if ($settleStamina) {
                if (!$only || $only['kind'] !== 'patch' || !array_intersect(['hp', 'tempStamina'], array_keys($only['patch']))) {
                    throw new InvalidArgumentException('A linked Stamina edit needs one hero token.');
                }
                $event['payload']['sheetSettled'] = true;
            }
            // Only the server's own linked sheet update can identify this as a sheet change.
            if ($this->joiningTurnTransaction && $movementRestores === null && isset($command['sheetStaminaBefore'])) {
                $event['payload']['sheetStaminaBefore'] = $command['sheetStaminaBefore'];
            }
            if ($groupUndoAnchor !== null) {
                $event['payload']['groupUndoAnchor'] = $groupUndoAnchor;
                $event['payload']['movementKind'] = 'undo';
            }
            // A turn undo that took back someone else's action with the undoer's own: said on that person's page.
            // Only the server's own undo says it ($movementRestores), never a page's command.
            if ($movementRestores !== null && is_array($command['payload']['undoNotice'] ?? null)) $event['payload']['undoNotice'] = $command['payload']['undoNotice'];
            if ($zoneEntryReceipts !== []) $event['payload']['zoneEntryReceipts'] = $zoneEntryReceipts;
            // A group move of one kind says which (a group walk raises opportunity-attack reminders like a single one).
            if ($groupUndoAnchor === null) {
                $kinds = array_values(array_unique(array_map(static fn(array $action): string => $action['movementKind'] ?? 'forced', array_filter($normalized['actions'], static fn(array $action): bool => $action['kind'] === 'patch' && (array_key_exists('column', $action['patch']) || array_key_exists('row', $action['patch']))))));
                if (count($kinds) === 1 && in_array($kinds[0], ['walk', 'shift'], true)) $event['payload']['movementKind'] = $kinds[0];
            }
            $this->insertEvent($event);
            $this->journalUndoSteps($state, $undoChanges, $command, $actorId, $revision, $normalized['operationId'],
                pairedStamina: $settleStamina !== null || ($this->joiningTurnTransaction && $movementRestores === null));
            $this->updateWorldState($revision, $state, $serverTime);
            if ($revision % $this->snapshotInterval === 0) {
                $this->insertSnapshot($revision, $state, $serverTime);
            }
            $this->pruneEvents($revision);
            if ($settleStamina) $settleStamina($only, $snapshot['state'], $state, $normalized['operationId']);
            if (!$this->joiningTurnTransaction) $this->pdo->exec('COMMIT');
            return ['status' => 'accepted', 'event' => $event, 'idempotent' => false];
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();
            throw $error;
        }
    }

    /**
     * Accept a Phase 1 shadow command atomically.
     *
     * @return array{status:string,event?:array,snapshot?:array,idempotent?:bool,error?:string}
     */
    public function acceptShadowCommand(array $command, string $actorId): array
    {
        $normalized = $this->normalizeShadowCommand($command);
        $actorId = trim($actorId);
        if ($actorId === '') {
            throw new InvalidArgumentException('An authenticated actor ID is required.');
        }

        $this->beginWrite();
        try {
            $existing = $this->findEventByOperationId($normalized['operationId']);
            if ($existing !== null) {
                $this->pdo->exec('COMMIT');
                return [
                    'status' => 'accepted',
                    'event' => $existing,
                    'idempotent' => true,
                ];
            }

            $snapshot = $this->getSnapshot();
            if ($normalized['baseRevision'] !== $snapshot['revision']) {
                $this->pdo->exec('ROLLBACK');
                $this->rolledBack();
                return [
                    'status' => 'conflict',
                    'error' => 'base_revision_mismatch',
                    'snapshot' => $snapshot,
                ];
            }

            $revision = $snapshot['revision'] + 1;
            $serverTime = $this->nowMilliseconds();
            $event = [
                'revision' => $revision,
                'operationId' => $normalized['operationId'],
                'type' => 'shadow.observed',
                'actorId' => $actorId,
                'sceneId' => $normalized['sceneId'],
                'entityId' => $normalized['entityId'],
                'entityRevision' => $normalized['entityRevision'],
                'payload' => $normalized['payload'],
                'serverTime' => $serverTime,
            ];

            $state = $snapshot['state'];
            $observations = $state['shadow']['observations'] ?? [];
            if (!is_array($observations)) {
                $observations = [];
            }
            $observations[] = [
                'revision' => $revision,
                'operationId' => $normalized['operationId'],
                'actorId' => $actorId,
                'sceneId' => $normalized['sceneId'],
                'entityId' => $normalized['entityId'],
                'payload' => $normalized['payload'],
                'serverTime' => $serverTime,
            ];
            $state['shadow'] = [
                'mode' => 'shadow',
                'observations' => array_slice($observations, -200),
            ];

            $this->insertEvent($event);
            $this->updateWorldState($revision, $state, $serverTime);

            if ($revision % $this->snapshotInterval === 0) {
                $this->insertSnapshot($revision, $state, $serverTime);
            }
            $this->pruneEvents($revision);
            $this->pdo->exec('COMMIT');

            return [
                'status' => 'accepted',
                'event' => $event,
                'idempotent' => false,
            ];
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();
            throw $error;
        }
    }

    /**
     * Atomically validate and accept one canonical token movement.
     *
     * The global base revision is an observation/recovery cursor, not a lock
     * on the whole world. A client may be behind because an unrelated token
     * moved; the per-entity revision is the conflict boundary that prevents
     * simultaneous moves of the same token from silently overwriting.
     *
     * @return array{status:string,event?:array,snapshot?:array,idempotent?:bool,error?:string}
     */
    public function acceptTokenMove(array $command, string $actorId, bool $isGm = false): array
    {
        $normalized = $this->normalizeTokenMove($command);
        $actorId = trim($actorId);
        if ($actorId === '') {
            throw new InvalidArgumentException('An authenticated actor ID is required.');
        }

        $this->beginWrite();
        try {
            $existing = $this->findEventByOperationId($normalized['operationId']);
            if ($existing !== null) {
                $this->pdo->exec('COMMIT');
                return [
                    'status' => 'accepted',
                    'event' => $existing,
                    'idempotent' => true,
                ];
            }

            $snapshot = $this->getSnapshot();
            if ($normalized['baseRevision'] > $snapshot['revision']) {
                $this->pdo->exec('ROLLBACK');
                $this->rolledBack();
                return [
                    'status' => 'conflict',
                    'error' => 'base_revision_ahead',
                    'snapshot' => $snapshot,
                ];
            }

            $state = $snapshot['state'];
            if (!isset($state['placements']) || !is_array($state['placements'])) {
                $state['placements'] = [];
            }
            if (!isset($state['placements'][$normalized['sceneId']])
                || !is_array($state['placements'][$normalized['sceneId']])) {
                $state['placements'][$normalized['sceneId']] = [];
            }
            $current = $state['placements'][$normalized['sceneId']][$normalized['entityId']] ?? null;
            if (!is_array($current)) return $this->rollbackConflict('placement_missing', $snapshot);
            if (!$isGm) {
                if (!$this->playerMayMovePlacement($current)
                    && !$this->playerMayPushPlacement($current, $normalized['movementKind'], $normalized['forcedDestination'], $normalized['undoRevision'])) {
                    throw new InvalidArgumentException('You cannot move this token.');
                }
                foreach (($state['sceneConfig'][$normalized['sceneId']]['mapLevels']['levels'] ?? []) as $level) {
                    if (($level['id'] ?? null) === $this->placementLevelId($current) && ($level['hidden'] ?? false) === true) {
                        throw new InvalidArgumentException('You cannot move a token on a hidden floor.');
                    }
                }
            }
            $currentEntityRevision = max(0, (int) ($current['_entityRevision'] ?? 0));
            if ($normalized['entityRevision'] !== $currentEntityRevision) {
                $this->pdo->exec('ROLLBACK');
                $this->rolledBack();
                return [
                    'status' => 'conflict',
                    'error' => 'entity_revision_mismatch',
                    'snapshot' => $snapshot,
                ];
            }

            // A push that was told to break through: break what it breaks first, as its own change,
            // then make the rest of the push through the opening.
            $breakDamage = 0; $brokeWalls = [];
            if ($normalized['movementKind'] === 'forced' && $normalized['undoRevision'] === null && ($normalized['forcedDestination']['breakThrough'] ?? false) === true) {
                $broke = $this->breakThrough($normalized['sceneId'], $current, $normalized['forcedDestination'], $state, $actorId, $normalized['operationId']);
                if ($broke !== null) {
                    $snapshot = $this->getSnapshot();
                    $state = $snapshot['state'];
                    $normalized['forcedDestination'] = $broke['intent'];
                    $breakDamage = $broke['damage'];
                    $brokeWalls = $broke['broke'];
                }
            }
            // Undoing a push that broke through: what it broke is made whole again first, as its own change
            // (Brandon, October 12, 2026: "I need a way to undo a breakthrough"). The receipt is tried before
            // anything is mended, so a move that can no longer be undone mends nothing.
            if ($normalized['undoRevision'] !== null && ($mend = MovementUndo::lastBroke($current))) {
                MovementUndo::restore($current, $actorId, $normalized['undoRevision'], WallCubes::withTemplates($state['sceneConfig'][$normalized['sceneId']] ?? [], $state['templates'][$normalized['sceneId']] ?? [])['mapLevels'] ?? []);
                if ($this->mendWalls($normalized['sceneId'], $mend, $actorId, $normalized['operationId'] . ':mend') !== null) {
                    $snapshot = $this->getSnapshot();
                    $state = $snapshot['state'];
                }
            }

            $revision = $snapshot['revision'] + 1;
            $entityRevision = $currentEntityRevision + 1;
            $serverTime = $this->nowMilliseconds();
            $event = [
                'revision' => $revision,
                'operationId' => $normalized['operationId'],
                'type' => 'token.moved',
                'actorId' => $actorId,
                'sceneId' => $normalized['sceneId'],
                'entityId' => $normalized['entityId'],
                'entityRevision' => $entityRevision,
                'payload' => [
                    'column' => $normalized['column'],
                    'row' => $normalized['row'],
                ],
                'serverTime' => $serverTime,
            ];
            $state['placements'][$normalized['sceneId']][$normalized['entityId']] = [
                ...$current,
                'id' => $normalized['entityId'],
                'column' => $normalized['column'],
                'row' => $normalized['row'],
                '_entityRevision' => $entityRevision,
            ];
            $sceneId = $normalized['sceneId'];
            $movementConfig = WallCubes::withTemplates($state['sceneConfig'][$sceneId] ?? [], $state['templates'][$sceneId] ?? [], $current);
            $placementId = $normalized['entityId'];
            $next = $state['placements'][$sceneId][$placementId];
            $mapLevels = $movementConfig['mapLevels'] ?? [];
            $restore = $normalized['undoRevision'] !== null
                ? MovementUndo::restore($current, $actorId, $normalized['undoRevision'], $mapLevels) : null;
            $descent=$normalized['ledgeDescent'];
            if ($descent!==null && (!is_array($descent) || !$normalized['climbDown'] || $restore!==null ||
                !in_array($normalized['movementKind'],['walk','shift'],true) || FloorGeometry::isAirborne($current) ||
                $normalized['teleportChoice']!==null || $normalized['forcedDestination']!==null ||
                $normalized['ledgeClimb']!==null || ($normalized['walkTarget']!==null && !isset($normalized['walkTarget']['edge'])))) {
                throw new InvalidArgumentException('Invalid descent.');
            }
            $walkTarget=$normalized['walkTarget'];
            if($walkTarget!==null && (!is_array($walkTarget) || $restore!==null ||
                !in_array($normalized['movementKind'],['walk','shift'],true) ||
                $normalized['teleportChoice']!==null || $normalized['forcedDestination']!==null ||
                $normalized['ledgeClimb']!==null || !is_numeric($walkTarget['height']??null))) {
                throw new InvalidArgumentException('Invalid walking destination.');
            }
            $squeezing=isset($walkTarget['squeeze']);
            $walkingFrom=$squeezing?Squeeze::enter($current,$next,$movementConfig,$normalized):$current;
            if($squeezing)$next=[...$next,...Squeeze::shape($walkingFrom)];
            $collisionPlan=null;
            if($restore===null && $normalized['forcedDestination']!==null){
                $collisionPlan=ForcedMovement::plan($current,$next,$normalized['forcedDestination'],$normalized['movementKind'],$state['placements'][$sceneId],$movementConfig);
                $next['column']=$collisionPlan['column'];$next['row']=$collisionPlan['row'];
            }
            if ($restore === null && $collisionPlan===null && $normalized['movementKind']==='forced') $next=ForcedMovement::clearSquare($current,$next,$state['placements'][$sceneId],$movementConfig);
            if ($normalized['ledgeClimb']!==null) {
                $floor=LedgeClimb::resolve($current,$next,$movementConfig,$normalized);
            } else {
                if ($restore === null && $collisionPlan===null) WallMovement::assertAllowed($walkingFrom,$next,$movementConfig,$normalized['movementKind'],$normalized['path'],$isGm&&$walkTarget===null&&$descent===null,null,$normalized['climbLow'],$normalized['moveAnyway']);
                $edge=($restore===null && in_array($normalized['movementKind'],['walk','shift'],true) && !FloorGeometry::isAirborne($walkingFrom))?[]:null;
                $floor = $restore !== null
                    ? ['levelId'=>$restore['levelId'], 'traversal'=>$restore['_floorTraversal'], 'cause'=>'undo']
                    : FloorGeometry::move($walkingFrom, $next, $mapLevels, $normalized['movementKind'], $normalized['path'], FloorSupport::surfaces($movementConfig['environment']['walls']['value']??[]), fn($p)=>WallMovement::terrain($p['column']+($p['width']??1)/2,$p['row']+($p['height']??1)/2,$movementConfig),$edge);
                if ($edge || isset($walkTarget['edge'])) $floor=LedgeClimb::walkLanding($walkingFrom,$next,$movementConfig,$normalized,$edge,$floor);
            }
            if ($restore !== null) $next = [...$next, ...$restore];
            $next['levelId'] = $floor['levelId'];
            $next['_floorTraversal'] = $floor['traversal'];
            if(array_key_exists('supportSurfaceId',$floor))$next['_supportSurfaceId']=$floor['supportSurfaceId'];
            if(FloorGeometry::isAirborne($next)||array_key_exists('flightHeight',$current)){
                $next['flightHeight']=FlightHeight::resolve($current,$next,$movementConfig,$restore !== null ? 'undo' : $normalized['movementKind'],$normalized['path']);
                $event['payload']['flightHeight']=$next['flightHeight'];
            }
            $teleport=null;
            if($normalized['teleportChoice']!==null){
                if($normalized['movementKind']!=='teleport'||!is_array($normalized['teleportChoice']))throw new InvalidArgumentException('Invalid teleport choice.');
                $teleport=TeleportLanding::resolve($current,$next,$movementConfig,$normalized['teleportChoice'],$isGm);$next=$teleport['placement'];$floor['levelId']=$next['levelId'];$floor['traversal']=null;$event['payload']['flightHeight']=$next['flightHeight']??null;
            } elseif(!empty($next['_supportSurfaceId'])&&!TeleportLanding::retained($next,$movementConfig))$next['_supportSurfaceId']=null;
            // A 3D selection is a postcondition, never permission to change floors.
            // Fail before recording a fall or notifying other clients if the
            // current geometry no longer produces that landing.
            if ($walkTarget!==null) {
                $z=WallMovement::height($next,$movementConfig);
                if (!is_finite((float)$walkTarget['height']) || abs($z-$walkTarget['height'])>.55 ||
                    ($walkTarget['levelId']??null)!==$next['levelId'] ||
                    ($walkTarget['rampId']??null)!==($next['_floorTraversal']['stairId']??null) ||
                    (isset($walkTarget['surfaceId']) && $walkTarget['surfaceId']!==($next['_supportSurfaceId']??null))) {
                    throw new InvalidArgumentException('The walk no longer reaches the selected floor. Choose a new route.');
                }
            }
            $event['payload']['_supportSurfaceId']=$next['_supportSurfaceId']??null;
            $fall=null;
            if($restore===null){
                if($normalized['movementKind']==='teleport')WallCubes::assertDestination($next,$movementConfig);
                $fall=$teleport['fall']??FallOutcome::plan($walkingFrom,$next,$movementConfig,$normalized['movementKind'],$normalized['path'],$floor['cause'],$normalized['climbDown'],$floor['edgeTop']??null);
                if($squeezing&&($fall||!WallMovement::fitsHere($next,$movementConfig,WallMovement::height($next,$movementConfig))))
                    throw new InvalidArgumentException('The passage has no safe exit at that square.');
                if ($descent!==null) {
                    $next=LedgeClimb::descend($next,$movementConfig,$fall,$descent);
                    $floor['levelId']=$next['levelId'];
                    $floor['traversal']=$next['_floorTraversal']??null;
                    $floor['cause']='climbDown';
                    $event['payload']['_supportSurfaceId']=$next['_supportSurfaceId']??null;
                    // A controlled descent creates no collision or damage review.
                    $fall=null;
                }
                if($fall&&!empty($fall['throughToGround'])){$floor['levelId']=$next['levelId']='level-0';$next['_supportSurfaceId']=null;$next['_floorTraversal']=null;$event['payload']['_supportSurfaceId']=null;}
                if($fall&&!empty($fall['landsOn'])){$next=[...$next,'levelId'=>$fall['landsOn']['levelId'],'_supportSurfaceId'=>$fall['landsOn']['id'],'_floorTraversal'=>$fall['landsOn']['traversal']??null];$event['payload']['_supportSurfaceId']=$next['_supportSurfaceId'];$floor['levelId']=$next['levelId'];$floor['traversal']=$next['_floorTraversal'];}
                if($fall){$landing=FallOutcome::landing($next,$state['placements'][$sceneId],$movementConfig);$next=$landing['placement'];unset($landing['placement']);$landing=FallOutcome::withBreaks($fall,$landing);(new CollisionEffects($this->pdo,$this->worldId))->recordFall($normalized['operationId'],$sceneId,$actorId,$placementId,[...$fall,...$landing,'movementKind'=>$normalized['movementKind']]);}
            }
            if($collisionPlan!==null)(new CollisionEffects($this->pdo,$this->worldId))->record($normalized['operationId'],$sceneId,$actorId,$placementId,$collisionPlan,'',$breakDamage);
            $travelEnd=['column'=>$next['column'],'row'=>$next['row']];
            if($restore===null&&!empty($next['_squeeze'])&&!$fall&&$normalized['movementKind']!=='forced'){
                $next=Squeeze::relax($next,$movementConfig,$state['placements'][$sceneId]);
            }
            $changedShape=Squeeze::shape($current)!==Squeeze::shape($next);
            if ($restore === null) $next['_movementUndo'] = MovementUndo::note(MovementUndo::broke(MovementUndo::record($current, $next, $actorId, $mapLevels, $normalized['operationId']), $brokeWalls),
                MovementUndo::kindOf($normalized['movementKind'], $normalized['forcedDestination'] ?? null, $normalized['teleportChoice'] !== null), $normalized['path'],
                !empty($brokeWalls) || ($collisionPlan !== null && (!empty($collisionPlan['wall']) || !empty($collisionPlan['collidedIds']))), $floor['climb']??null);
            if($restore===null&&($squeezing||($changedShape&&!empty($current['_squeeze'])))){
                $i=array_key_last($next['_movementUndo']['history']);
                $next['_movementUndo']['history'][$i]['travelBody']=[
                   'column'=>$walkingFrom['column'],'row'=>$walkingFrom['row'],
                   'width'=>$walkingFrom['width']??1,'height'=>$walkingFrom['height']??1];
                // Key presses have no ruler. Retain their true end before
                // expansion so no extra distance is charged for resizing.
                if(empty($normalized['path']))$next['_movementUndo']['history'][$i]['path']=[
                    ['column'=>$walkingFrom['column'],'row'=>$walkingFrom['row']],$travelEnd
                ];
            }
            $state['placements'][$sceneId][$placementId] = $next;
            $event['payload']['column'] = $next['column'];
            $event['payload']['row'] = $next['row'];
            $event['payload']['_movementUndo'] = $next['_movementUndo'];
            $event['payload']['movementKind'] = $restore !== null ? 'undo' : $normalized['movementKind'];
            // The corners a walk went round, so a page can count the squares walked and not only the squares
            // between where it began and ended ("1 damage for each square they move").
            if ($restore === null && $normalized['path'] !== []) $event['payload']['path'] = $normalized['path'];
            $event['payload']['_floorTraversal'] = $floor['traversal'];
            $event['payload']['levelId'] = $floor['levelId'];
            $changedMode=($current['movementMode']??'ground')!==($next['movementMode']??'ground') ||
                !empty($current['clinging'])!==!empty($next['clinging']);
            $changedLevel=$this->placementLevelId($current) !== $floor['levelId'];
            if ($changedLevel || $changedMode || $changedShape) {
                $userLevelMutations = [];
                $userId = $changedLevel ? $this->uniqueLinkedPlayerForPlacement($state['placements'][$sceneId], $placementId) : null;
                if ($userId !== null && ($state['sceneConfig'][$sceneId]['userLevelState'][$userId]['followToken'] ?? true) !== false) {
                    $config = $state['sceneConfig'][$sceneId] ?? [];
                    $config['_revision'] = max(0, (int) ($config['_revision'] ?? 0)) + 1;
                    $entry = ['levelId'=>$floor['levelId'], 'source'=>'token', 'tokenId'=>$placementId, 'updatedAt'=>$serverTime];
                    $entry = $this->preserveFloorFollowPreference($entry, $config['userLevelState'][$userId] ?? []);
                    $config['userLevelState'][$userId] = $entry;
                    $state['sceneConfig'][$sceneId] = $config;
                    $userLevelMutations[] = ['sceneId'=>$sceneId, 'userId'=>$userId, 'entry'=>$entry, 'sceneConfigRevision'=>$config['_revision']];
                }
                // Reuse the existing atomic placement + linked-view reducer and
                // player projection for structural floor transitions.
                $event['type'] = 'placement.batchApplied';
                $event['payload'] = [
                    'mutations'=>[['kind'=>'upsert','sceneId'=>$sceneId,'placementId'=>$placementId,
                        'placement'=>$next,'entityRevision'=>$entityRevision,
                        'changedFields'=>['column','row','levelId','_floorTraversal','_supportSurfaceId',
                             ...($changedShape?['width','height','_squeeze']:[]),
                             ...($changedMode?['movementMode','flightHeight','clinging']:[])],
                        'wasPlayerVisible'=>!$this->placementIsHidden($current)]],
                    'userLevelMutations'=>$userLevelMutations,
                    'movementKind'=>$restore !== null ? 'undo' : $normalized['movementKind'],
                    ...($restore===null&&$normalized['path']?['path'=>$normalized['path']]:[]),
                    'movementTransition'=>['kind'=>$floor['cause'],'fromLevelId'=>$this->placementLevelId($current),'toLevelId'=>$floor['levelId']],
                ];
            }

            if($fall)$event['payload']['fallDistance']=$fall['squares'];
            if ($restore === null) {
                $event['payload']['zoneEntryReceipt'] = ZoneEntryReceipt::create(
                    $sceneId, $placementId, $current, $next, $state['combat'][$sceneId] ?? [], $normalized['movementKind']
                );
            }

            $this->insertEvent($event);
            if ($restore === null && is_array($state['placements'][$sceneId][$placementId] ?? null)
                && ($moved = UndoJournal::diff($current, $state['placements'][$sceneId][$placementId],
                    UndoJournal::positionKeys($current, $state['placements'][$sceneId][$placementId]))) !== null) {
                $this->journalUndoSteps($state, [[$sceneId, $placementId, $moved[0], $moved[1]]], $command, $actorId, $revision, $normalized['operationId']);
            }
            $this->updateWorldState($revision, $state, $serverTime);
            if ($revision % $this->snapshotInterval === 0) {
                $this->insertSnapshot($revision, $state, $serverTime);
            }
            $this->pruneEvents($revision);
            $this->pdo->exec('COMMIT');

            return [
                'status' => 'accepted',
                'event' => $event,
                'idempotent' => false,
            ];
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();
            throw $error;
        }
    }

    // Old releases left pending rows behind. Check the shared scene catalog only when
    // there is a row to inspect. A missing creature or an inactive scene is still reviewable.
    private function effectSceneExists(): Closure
    {
        $state = null;
        return function (string $sceneId) use (&$state): bool {
            $state ??= $this->getSnapshot()['state'];
            foreach (['placements', 'combat', 'sceneConfig', 'templates', 'drawings'] as $domain) {
                if (isset($state[$domain][$sceneId])) return true;
            }
            return false;
        };
    }

    public function collisionEffects(array $request,string $actor,bool $gm,bool $write=false):array {
        $ledger=new CollisionEffects($this->pdo,$this->worldId);
        if (!$write) return $ledger->list($actor, $gm, $request['operationId'] ?? null, $this->effectSceneExists());
        $this->beginWrite();
        try{
            $result = $ledger->update($request, $actor, $gm, $this->effectSceneExists());
            // Confirming a fall onto something breakable breaks it, in the same step as the claim, so
            // the outcome is applied once or not at all. A player may confirm their own fall.
            if(($result['granted']??false)&&($breaks=$ledger->breaks((string)$request['operationId'],(string)$request['targetId']))!==null){
                $event=$this->breakWalls($breaks['sceneId'],$breaks['ids'],$actor,$request['operationId'].':break');
                if($event!==null)$result['brokenWalls']=count($breaks['ids']);
            }
            $this->pdo->exec('COMMIT');return $result;
        }
        catch(Throwable $e){$this->rollbackTransactionSilently();throw $e;}
    }

    /**
     * An ability breaks what it names (Return to Formlessness, the opening Motivate Earth makes, Instantaneous
     * Excavation): standing breakable walls and objects of the map's design by their wall ids, squares of breakable
     * floor plates ("<plate>@<col>,<row>") and cubes of summoned walls (any side of the cube). Whatever else is named
     * is left alone, as in breakWalls. The table's rule is never to block an ability, so any signed-in player may: it
     * is an event every browser gets, and the Director mends with the Break tool. Applied once for an operation id.
     */
    public function abilityBreak(string $sceneId, $ids, string $actorId, string $operationId, $unreduced = []): array
    {
        if (!is_array($unreduced) || !array_is_list($unreduced) || count($unreduced) > 256) throw new InvalidArgumentException('Invalid fallers.');
        foreach ($unreduced as $id) if (!is_string($id) || $id === '' || strlen($id) > 160) throw new InvalidArgumentException('Invalid faller.');
        if ($sceneId === '' || strlen($sceneId) > 160 || strlen($operationId) < 8 || strlen($operationId) > 120 || preg_match('/^[A-Za-z0-9._:-]+$/', $operationId) !== 1) throw new InvalidArgumentException('Invalid break request.');
        if (!is_array($ids) || !array_is_list($ids) || $ids === [] || count($ids) > 256) throw new InvalidArgumentException('Name what breaks (up to 256 pieces).');
        foreach ($ids as $id) if (!is_string($id) || $id === '' || strlen($id) > 200) throw new InvalidArgumentException('Invalid piece to break.');
        if (!isset($this->getSnapshot()['state']['sceneConfig'][$sceneId])) throw new InvalidArgumentException('That scene is unavailable.');
        $this->beginWrite();
        try {
            $event = $this->breakWalls($sceneId, array_values(array_unique($ids)), $actorId, $operationId . ':break', 'ability', $unreduced);
            $this->pdo->exec('COMMIT');
        } catch (Throwable $error) { $this->rollbackTransactionSilently(); throw $error; }
        return ['broke' => $event !== null];
    }

    /**
     * What an ability could break near a creature, for the picker that shows it (Brandon, November 26, 2026: "expose
     * all the breakable walls that are visible around him and he can click x amount to destroy"). Outlines only: what
     * a piece is made of stays the Director's to know. `$origin` is the creature's square(s); `$within` squares from
     * it, measured flat; `$what` is "any", "wall" (walls, objects, cubes of summoned walls) or "floor" (squares of
     * breakable floor plates). A floor hidden from players is left out for a player.
     *
     * @return array{things: list<array>}
     */
    public function abilityBreakOffer(string $sceneId, $origin, int $within, string $what, bool $isGm): array
    {
        if (!is_array($origin) || !is_numeric($origin['column'] ?? null) || !is_numeric($origin['row'] ?? null)) throw new InvalidArgumentException('Invalid break request.');
        $state = $this->getSnapshot()['state'];
        $config = $state['sceneConfig'][$sceneId] ?? null;
        if (!is_array($config)) throw new InvalidArgumentException('That scene is unavailable.');
        $within = max(0, min(40, $within));
        $left = (float) $origin['column']; $top = (float) $origin['row'];
        $right = $left + max(1.0, (float) ($origin['width'] ?? 1)); $bottom = $top + max(1.0, (float) ($origin['height'] ?? 1));
        $near = static function (array $box) use ($left, $top, $right, $bottom, $within): bool {
            return max(0, $box[0] - $right, $left - $box[2], $box[1] - $bottom, $top - $box[3]) <= $within + 1e-7;
        };
        $hidden = [];
        if (!$isGm) foreach (($config['mapLevels']['levels'] ?? []) as $level) if (is_array($level) && !empty($level['hidden']) && is_string($level['id'] ?? null)) $hidden[$level['id']] = true;
        $things = [];
        if ($what !== 'floor') {
            // The map's own walls and the cubes of summoned walls, as one list (WallCubes::withTemplates).
            $walls = WallCubes::withTemplates($config, $state['templates'][$sceneId] ?? [])['environment']['walls']['value'] ?? [];
            $nodes = array_column($walls['nodes'] ?? [], null, 'id');
            foreach ($walls['segments'] ?? [] as $edge) {
                if (!is_array($edge) || !WallObjects::breakable($edge)) continue;
                $a = $nodes[$edge['a'] ?? ''] ?? null; $b = $nodes[$edge['b'] ?? ''] ?? null;
                if (!$a || !$b || !is_string($edge['id'] ?? null)) continue;
                $key = is_string($edge['object'] ?? null) ? 'object:' . $edge['object'] : (is_string($edge['group'] ?? null) ? 'group:' . $edge['group'] : 'wall:' . $edge['id']);
                $thing = $things[$key] ?? ['key' => $key, 'kind' => str_starts_with((string) ($edge['group'] ?? ''), 'template-cube:') ? 'cube' : 'wall', 'ids' => [], 'lines' => [],
                    'baseMode' => ($edge['baseMode'] ?? 'terrain') === 'fixed' ? 'fixed' : 'terrain', 'base' => (float) ($edge['base'] ?? 0), 'height' => (float) ($edge['height'] ?? 0),
                    'box' => [INF, INF, -INF, -INF]];
                $thing['ids'][] = $edge['id'];
                $thing['lines'][] = [[(float) $a['x'], (float) $a['y']], [(float) $b['x'], (float) $b['y']]];
                $thing['box'] = [min($thing['box'][0], $a['x'], $b['x']), min($thing['box'][1], $a['y'], $b['y']), max($thing['box'][2], $a['x'], $b['x']), max($thing['box'][3], $a['y'], $b['y'])];
                $things[$key] = $thing;
            }
        }
        if ($what !== 'wall') {
            $design = $config['environment']['walls']['value'] ?? [];
            foreach ($design['roofs'] ?? [] as $roof) {
                if (!is_array($roof) || !is_string($roof['id'] ?? null) || !FloorSupport::breakablePlate($roof) || isset($hidden[$roof['levelId'] ?? 'level-0'])) continue;
                $roof['points'] ??= FloorSupport::surfaces(['nodes' => $design['nodes'] ?? [], 'roofs' => [array_diff_key($roof, ['broken' => 1])]])[0]['points'] ?? [];
                $broken = array_flip(array_filter((array) ($roof['broken'] ?? []), 'is_string'));
                foreach (FloorSupport::plateSquares($roof) as [$c, $r]) {
                    if (isset($broken[$c . ',' . $r])) continue;
                    $key = 'square:' . $roof['id'] . '@' . $c . ',' . $r;
                    $things[$key] = ['key' => $key, 'kind' => 'floor', 'ids' => [$roof['id'] . '@' . $c . ',' . $r], 'lines' => [], 'baseMode' => 'fixed',
                        'base' => (float) ($roof['height'] ?? 0), 'height' => 0.0, 'box' => [$c, $r, $c + 1, $r + 1], 'levelId' => $roof['levelId'] ?? 'level-0'];
                }
            }
        }
        $out = [];
        foreach ($things as $thing) { if (!$near($thing['box'])) continue; $out[] = $thing; if (count($out) >= 600) break; }
        return ['things' => $out];
    }

    /**
     * What a push would break if it were told to break through, for the pop-up that asks first.
     * Null when it would break nothing. The material of a standing wall is the GM's to know; a
     * player is told it here only for walls their own push is able to break.
     */
    public function forcedBreakOffer(string $sceneId, string $placementId, $intent, bool $isGm): ?array
    {
        ForcedMovement::assertIntent($intent);
        $state = $this->getSnapshot()['state'];
        $current = $state['placements'][$sceneId][$placementId] ?? null;
        if (!is_array($current) || (!$isGm && $this->placementIsHidden($current))) throw new InvalidArgumentException('That creature is unavailable.');
        $config = WallCubes::withTemplates($state['sceneConfig'][$sceneId] ?? [], $state['templates'][$sceneId] ?? [], $current);
        $through = ForcedMovement::through($current, $intent, $state['placements'][$sceneId] ?? [], $config);
        if (!$through['breaks']) return null;
        return [
            'destination' => ['column' => $through['column'], 'row' => $through['row']],
            'steps' => $through['steps'],
            'breakDamage' => $through['breakDamage'],
            'damage' => $through['damage'],
            'collidedIds' => $through['collidedIds'],
            'wall' => $through['wall'],
            'walls' => count($through['breaks']),
            'stopped' => ['column' => $through['stopped']['column'], 'row' => $through['stopped']['row'], 'damage' => $through['stopped']['damage']],
            // A slide's later legs that paid for some of it: what is left of them.
            ...(isset($through['intent']['beyond']) ? ['beyond' => $through['intent']['beyond']] : []),
        ];
    }

    /** Emit ordinary removals inside the same transaction, before the triggering event.
     * A player still cannot edit another user's template or remove permanent terrain.
     * A null set means the encounter ended. Otherwise only the listed casters fell.
     */
    private function expireAbilityWalls(array &$state, string $scene, ?array $casters, string $actor, string $op, int &$revision, int $time): void
    {
        foreach ($state['templates'][$scene] ?? [] as $id => $wall) {
            $rule = $wall['wallRule'] ?? null;
            if (($wall['type'] ?? null) !== 'wall' || !is_array($rule)) continue;
            if ($casters === null ? empty($rule['untilEncounterEnd'])
                : (empty($rule['untilDying']) || !isset($casters[$rule['casterId'] ?? '']))) continue;
            unset($state['templates'][$scene][$id]);
            $this->insertEvent([
                'revision' => $revision, 'operationId' => $op . ':wall-end:' . $revision,
                'type' => 'template.removed', 'actorId' => $actor, 'sceneId' => $scene,
                'entityId' => (string)$id, 'entityRevision' => 1 + (int)($wall['_entityRevision'] ?? 0),
                'payload' => [], 'serverTime' => $time,
            ]);
            $revision++;
        }
    }

    /**
     * Breaks what a push breaks, inside the caller's transaction, before the push itself is made.
     * Returns where the rest of the push aims and the damage for the pushed creature, or null when
     * the push breaks nothing (it is then made as an ordinary push).
     */
    private function breakThrough(string $sceneId, array $current, $intent, array $state, string $actorId, string $operationId): ?array
    {
        ForcedMovement::assertIntent($intent);
        // An ability's push or pull is held to its line here, before anything is broken: what is left of the push
        // after a wall carries on from where it stopped, and names no pusher.
        ForcedMovement::assertLine($current, $intent, $state['placements'][$sceneId] ?? []);
        $config = WallCubes::withTemplates($state['sceneConfig'][$sceneId] ?? [], $state['templates'][$sceneId] ?? [], $current);
        $through = ForcedMovement::through($current, $intent, $state['placements'][$sceneId] ?? [], $config);
        if (!$through['breaks']) return null;
        if ($this->breakWalls($sceneId, array_column($through['breaks'], 'id'), $actorId, $operationId . ':break', 'forced') === null) return null;
        return ['intent' => $through['intent'], 'damage' => $through['breakDamage'], 'broke' => array_values(array_column($through['breaks'], 'id'))];
    }

    /**
     * Breaks (or mends) the squares of breakable floor plates named among `$ids` as "<plate>@<col>,<row>". Only a
     * breakable plate's own squares change. Returns whether anything did.
     */
    private static function plateSquareMarks(array &$walls,array $ids,bool $break): bool
    {
        $want=[];
        foreach($ids as $id){$square=is_string($id)?FloorSupport::squareOf($id):null;if($square!==null)$want[$square[0]][$square[1].','.$square[2]]=true;}
        if(!$want)return false;
        $changed=false;
        foreach($walls['value']['roofs']??[] as $i=>$roof){
            $id=$roof['id']??null;if(!is_string($id)||!isset($want[$id])||!FloorSupport::breakablePlate($roof))continue;
            $broken=array_values(array_filter((array)($roof['broken']??[]),'is_string'));
            if($break){
                $roof['points']??=FloorSupport::surfaces(['nodes'=>$walls['value']['nodes']??[],'roofs'=>[$roof]])[0]['points']??[];
                $own=[];foreach(FloorSupport::plateSquares($roof) as [$c,$r])$own[$c.','.$r]=true;
                $add=array_values(array_filter(array_keys($want[$id]),fn($key)=>isset($own[$key])&&!in_array($key,$broken,true)));
                if(!$add)continue;$broken=[...$broken,...$add];
            } else {
                $left=array_values(array_filter($broken,fn($key)=>!isset($want[$id][$key])));
                if(count($left)===count($broken))continue;$broken=$left;
            }
            if($broken)$walls['value']['roofs'][$i]['broken']=$broken;else unset($walls['value']['roofs'][$i]['broken']);
            $changed=true;
        }
        return $changed;
    }

    /**
     * Marks standing breakable walls as broken, inside the caller's transaction, and tells every
     * browser the way a GM's wall save does. Walls that are gone, already broken or not breakable
     * are left alone. Returns the event, or null when nothing changed.
     */
    private function breakWalls(string $sceneId,array $ids,string $actorId,string $operationId,string $cause='fall',array $unreduced=[]): ?array
    {
        if($this->findEventByOperationId($operationId)!==null)return null;
        $snapshot=$this->getSnapshot();$state=$snapshot['state'];$revision=$snapshot['revision'];$serverTime=$this->nowMilliseconds();$events=[];
        // Walls of the map's own design.
        $config=$state['sceneConfig'][$sceneId]??null;$walls=$config['environment']['walls']??null;
        if(is_array($walls)&&is_array($walls['value']['segments']??null)){
            $changed=false;
            foreach($walls['value']['segments'] as $i=>$edge){
                if(!in_array($edge['id']??null,$ids,true)||!WallObjects::breakable($edge))continue;
                $walls['value']['segments'][$i]['broken']=true;$changed=true;
            }
            // Squares of breakable floor plates ("<plate>@<col>,<row>", plan part 4), and the ones a broken object held up.
            $oldRoofs = $walls['value']['roofs'] ?? [];
            if(self::plateSquareMarks($walls,[...$ids,...MapLabels::heldSquares($walls['value'],$ids)],true))$changed=true;
            if($changed){
                // The Director's page initiates the actual falls. Restrict a full-height
                // result to a token still standing over a newly broken square.
                unset($walls['unreducedFalls']);
                if ($unreduced) {
                    $opened = [];
                    foreach ($walls['value']['roofs'] ?? [] as $i => $roof) {
                        foreach (array_diff($roof['broken'] ?? [], $oldRoofs[$i]['broken'] ?? []) as $square) {
                            $opened[$roof['id']][$square] = true;
                        }
                    }
                    foreach (array_unique($unreduced) as $id) {
                        $token = $state['placements'][$sceneId][$id] ?? [];
                        $plate = $token['_supportSurfaceId'] ?? '';
                        if (empty($opened[$plate]) || FloorGeometry::isAirborne($token)) continue;
                        foreach (array_keys($opened[$plate]) as $square) {
                            [$col, $row] = array_map('intval', explode(',', $square));
                            if ($col + 1 <= $token['column'] || $col >= $token['column'] + ($token['width'] ?? 1)
                                || $row + 1 <= $token['row'] || $row >= $token['row'] + ($token['height'] ?? 1)) continue;
                            $walls['unreducedFalls'][] = ['id' => $id, 'square' => $plate . '@' . $square];
                            break;
                        }
                    }
                }
                $walls['revision']=(int)($walls['revision']??0)+1;
                $config['environment']['walls']=$walls;$config['_revision']=max(0,(int)($config['_revision']??0))+1;
                $state['sceneConfig'][$sceneId]=$config;
                $events[]=['revision'=>++$revision,'operationId'=>$operationId,'type'=>'environment.changed','actorId'=>$actorId,'sceneId'=>$sceneId,'entityId'=>null,
                    'entityRevision'=>$config['_revision'],'payload'=>['field'=>'walls','entry'=>$walls,'cause'=>$cause],'serverTime'=>$serverTime];
            }
        }
        // Cubes of summoned walls: the cube is marked broken in its template, which is kept.
        $cubes=[];
        foreach($ids as $id){$cube=is_string($id)?WallCubes::cubeOf($id):null;if($cube!==null)$cubes[$cube[0]][$cube[1]]=true;}
        foreach($cubes as $templateId=>$keys){
            $templateId=(string)$templateId;$template=$state['templates'][$sceneId][$templateId]??null;
            if(!is_array($template)||WallCubes::stamina($template)===null)continue;
            $broken=WallCubes::breakCubes($template,array_map('strval',array_keys($keys)));
            if($broken===null)continue;
            $broken['_entityRevision']=max(0,(int)($template['_entityRevision']??0))+1;
            $state['templates'][$sceneId][$templateId]=$broken;
            $events[]=['revision'=>++$revision,'operationId'=>$operationId.':cube:'.count($events),'type'=>'template.updated','actorId'=>$actorId,'sceneId'=>$sceneId,'entityId'=>$templateId,
                'entityRevision'=>$broken['_entityRevision'],'payload'=>['template'=>$broken,'cause'=>$cause],'serverTime'=>$serverTime];
        }
        if(!$events)return null;
        foreach($events as $event){
            $this->insertEvent($event);
            if($event['revision'] % $this->snapshotInterval===0)$this->insertSnapshot($event['revision'],$state,$serverTime);
        }
        $this->updateWorldState($revision,$state,$serverTime);
        $this->pruneEvents($revision);
        return $events[0];
    }

    /**
     * Makes broken walls whole again, inside the caller's transaction, and tells every browser: the walls of
     * the map's own design by id, and the cubes of summoned walls. Walls that are gone or already whole are
     * left alone. Returns the first event, or null when nothing changed. The other half of breakWalls.
     */
    private function mendWalls(string $sceneId,array $ids,string $actorId,string $operationId,?array &$all=null): ?array
    {
        if($this->findEventByOperationId($operationId)!==null)return null;
        $snapshot=$this->getSnapshot();$state=$snapshot['state'];$revision=$snapshot['revision'];$serverTime=$this->nowMilliseconds();$events=[];
        $config=$state['sceneConfig'][$sceneId]??null;$walls=$config['environment']['walls']??null;
        if(is_array($walls)&&is_array($walls['value']['segments']??null)){
            $changed=false;
            foreach($walls['value']['segments'] as $i=>$edge){
                if(!in_array($edge['id']??null,$ids,true)||($edge['broken']??false)!==true)continue;
                unset($walls['value']['segments'][$i]['broken']);$changed=true;
            }
            if(self::plateSquareMarks($walls,[...$ids,...MapLabels::heldSquares($walls['value'],$ids)],false))$changed=true;
            if($changed){
                $walls['revision']=(int)($walls['revision']??0)+1;
                $config['environment']['walls']=$walls;$config['_revision']=max(0,(int)($config['_revision']??0))+1;
                $state['sceneConfig'][$sceneId]=$config;
                $events[]=['revision'=>++$revision,'operationId'=>$operationId,'type'=>'environment.changed','actorId'=>$actorId,'sceneId'=>$sceneId,'entityId'=>null,
                    'entityRevision'=>$config['_revision'],'payload'=>['field'=>'walls','entry'=>$walls,'cause'=>'undo'],'serverTime'=>$serverTime];
            }
        }
        $cubes=[];
        foreach($ids as $id){$cube=is_string($id)?WallCubes::cubeOf($id):null;if($cube!==null)$cubes[$cube[0]][$cube[1]]=true;}
        foreach($cubes as $templateId=>$keys){
            $templateId=(string)$templateId;$template=$state['templates'][$sceneId][$templateId]??null;
            if(!is_array($template))continue;
            $mended=WallCubes::mendCubes($template,array_map('strval',array_keys($keys)));
            if($mended===null)continue;
            $mended['_entityRevision']=max(0,(int)($template['_entityRevision']??0))+1;
            $state['templates'][$sceneId][$templateId]=$mended;
            $events[]=['revision'=>++$revision,'operationId'=>$operationId.':cube:'.count($events),'type'=>'template.updated','actorId'=>$actorId,'sceneId'=>$sceneId,'entityId'=>$templateId,
                'entityRevision'=>$mended['_entityRevision'],'payload'=>['template'=>$mended,'cause'=>'undo'],'serverTime'=>$serverTime];
        }
        if(!$events)return null;
        foreach($events as $event){
            $this->insertEvent($event);
            if($event['revision'] % $this->snapshotInterval===0)$this->insertSnapshot($event['revision'],$state,$serverTime);
        }
        $this->updateWorldState($revision,$state,$serverTime);
        $this->pruneEvents($revision);
        $all=$events;
        return $events[0];
    }

    public function unresolvedZoneEntries(string $actorId,bool $isGm): array
    {
        if (trim($actorId)==='') throw new InvalidArgumentException('Authentication required.');
        return (new ZoneEntryClaims($this->pdo, $this->worldId))->unresolved($actorId, $isGm, $this->effectSceneExists());
    }

    public function finishZoneEntry(array $request,string $actorId,bool $isGm): array
    {
        if (trim($actorId)==='' || !is_string($request['claimId'] ?? null) || !is_string($request['status'] ?? null)) throw new InvalidArgumentException('Invalid claim outcome.');
        $reason=$request['reason'] ?? '';
        if (!is_string($reason)) throw new InvalidArgumentException('Invalid claim review reason.');
        $ledger=new ZoneEntryClaims($this->pdo,$this->worldId);
        $this->beginWrite();
        try {
            $result=$ledger->finish($request['claimId'],$request['status'],$actorId,$isGm,$reason);
            $this->pdo->exec('COMMIT');return $result;
        } catch (Throwable $error) {$this->rollbackTransactionSilently();throw $error;}
    }

    /** Reserve one entry from trusted accepted movement; no gameplay effects run here. */
    public function claimZoneEntry(array $request, string $actorId, bool $isGm): array
    {
        $ids=[];
        foreach (['sceneId','placementId','zoneId','movementOperationId'] as $key) {
            $value=$request[$key] ?? null;
            if (!is_string($value) || trim($value)==='' || strlen($value)>200) throw new InvalidArgumentException('Invalid zone entry request.');
            $ids[$key]=trim($value);
        }
        if (trim($actorId)==='') throw new InvalidArgumentException('Authentication required.');
        $ledger=new ZoneEntryClaims($this->pdo,$this->worldId);
        $this->beginWrite();
        try {
            $event=$this->findEventByOperationId($ids['movementOperationId']);
            if (!$event || strtolower((string)($event['actorId'] ?? ''))!==strtolower(trim($actorId))) throw new InvalidArgumentException('Entry must reference your accepted movement.');
            $receipts=$event['payload']['zoneEntryReceipts'] ?? [];
            if (isset($event['payload']['zoneEntryReceipt'])) $receipts[]=$event['payload']['zoneEntryReceipt'];
            $receipt=null;
            foreach ($receipts as $candidate) if (($candidate['sceneId'] ?? null)===$ids['sceneId'] && ($candidate['placementId'] ?? null)===$ids['placementId']) {$receipt=$candidate;break;}
            if (!$receipt) throw new InvalidArgumentException('Accepted movement evidence is unavailable.');
            $snapshot=$this->getSnapshot();$state=$snapshot['state'];$sceneId=$ids['sceneId'];
            $placements=$state['placements'][$sceneId] ?? [];
            $mover=$placements[$ids['placementId']] ?? null;
            if (!is_array($mover) || (!$isGm && !$this->playerMayMovePlacement($mover))) throw new InvalidArgumentException('Token is unavailable for entry claims.');
            $combat=$state['combat'][$sceneId] ?? [];
            if (($receipt['boundary'] ?? null)!==ZoneEntryReceipt::boundary($combat)) throw new InvalidArgumentException('That movement belongs to an earlier combat round.');
            $current=ZoneEntryReceipt::create($sceneId,$ids['placementId'],$mover,$mover,$combat);
            if ($current['to'] != $receipt['to']) throw new InvalidArgumentException('Token moved again before the entry was claimed.');
            $zone=null;$owner=null;
            foreach ($placements as $placement) foreach ((is_array($placement['persistentZones'] ?? null) ? $placement['persistentZones'] : []) as $candidate) {
                if (is_array($candidate) && ($candidate['id'] ?? null)===$ids['zoneId']) {$zone=$candidate;$owner=$placement;break 2;}
            }
            if (!$zone || !is_array($zone['triggers'] ?? null) || !in_array('onEnter',$zone['triggers'],true)) throw new InvalidArgumentException('Zone is unavailable for entry claims.');
            $levels=array_column(FloorGeometry::orderedLevels($state['sceneConfig'][$sceneId]['mapLevels'] ?? []),null,'id');
            foreach ([$mover,$owner,$zone] as $item) {
                $floor=ZoneEntryClaims::level($item);
                if (!isset($levels[$floor]) || (!$isGm && (($levels[$floor]['hidden'] ?? false)===true || $this->placementIsHidden($item)))) throw new InvalidArgumentException('Zone or token floor is unavailable.');
            }
            if (($zone['createdAt'] ?? 0)>($event['serverTime'] ?? 0)) throw new InvalidArgumentException('Zone was created after that movement.');
            // A zone is stored on its caster. Resolve sides relative to that token, just as for a turn tick.
            $filter = strtolower(trim((string)($zone['affects'] ?? 'creature')));
            $caster = $placements[$zone['casterId'] ?? ''] ?? $owner;
            $sameSide = $this->combatantTeam($mover) === $this->combatantTeam($caster);
            $affects = match ($filter) {
                'enemy' => !$sameSide,
                'ally', 'selforally', 'self or ally', 'selfandally', 'self and ally' => $sameSide,
                'self', 'source' => ($caster['id'] ?? '') === $ids['placementId'],
                default => true,
            };
            if (!$affects) throw new InvalidArgumentException('Zone does not affect this creature.');
            if (!ZoneEntryClaims::enters($zone,$receipt['from'],$receipt['to'],$receipt['movementKind'] ?? 'walk')) throw new InvalidArgumentException('Movement does not enter this zone.');
            $result=$ledger->reserve($receipt,$zone,$ids['movementOperationId'],trim($actorId));
            $this->pdo->exec('COMMIT');
            return $result;
        } catch (Throwable $error) {
            $this->rollbackTransactionSilently();throw $error;
        }
    }

    /** How near a hero must stand to a door to work it, in squares from his own square to the door. */
    public const DOOR_REACH = 1.0;

    /**
     * A player may open or close an ordinary door that a hero stands next to, on the door's own floor.
     * Brandon, October 12, 2026: players open ordinary doors by clicking them; secret doors are still only
     * revealed by the Director. So: a door, not a window; not broken; not secret (a secret door answers exactly
     * as a wall piece that is not there would, open or shut, so asking tells nothing); a locked door says so and
     * does not move; and one of the heroes the players move must be within a square of it, with his feet between
     * a square below its foot and its top. Whether he can see it is the page's part: it only offers the doors
     * his own sight shows. The Director is never asked any of this.
     */
    private function assertPlayerDoor(array $state, string $sceneId, array $config, array $payload): void
    {
        $model = $config['environment']['walls']['value'] ?? [];
        $edge = null;
        foreach ($model['segments'] ?? [] as $candidate) if (($candidate['id'] ?? null) === ($payload['segmentId'] ?? null)) { $edge = $candidate; break; }
        if ($edge === null || ($edge['secret'] ?? false) === true) throw new InvalidArgumentException('Portal does not exist.');
        if (($edge['interaction'] ?? 'none') !== 'door' || ($edge['broken'] ?? false) === true) throw new InvalidArgumentException('Only the GM can change that.');
        if (($edge['locked'] ?? false) === true) throw new InvalidArgumentException('That door is locked.');
        // Asked first and answered "Open anyway", or "Open and go" on a walk through it (Brandon, November 8, 2026: never block).
        if (($payload['anyway'] ?? false) === true) return;
        $nodes = array_column($model['nodes'] ?? [], null, 'id'); $a = $nodes[$edge['a']] ?? null; $b = $nodes[$edge['b']] ?? null;
        if ($a === null || $b === null) throw new InvalidArgumentException('Portal does not exist.');
        $movementConfig = WallCubes::withTemplates($config, $state['templates'][$sceneId] ?? []);
        $foot = ($edge['baseMode'] ?? 'terrain') === 'fixed' ? (float) ($edge['base'] ?? 0)
            : WallMovement::terrain(($a['x'] + $b['x']) / 2, ($a['y'] + $b['y']) / 2, $movementConfig) + (float) ($edge['base'] ?? 0);
        $top = $foot + (float) ($edge['height'] ?? 2);
        foreach ($state['placements'][$sceneId] ?? [] as $placement) {
            if (!is_array($placement) || !$this->playerMayMovePlacement($placement)) continue;
            if (self::squareToSegment($placement, $a, $b) > self::DOOR_REACH + 1e-6) continue;
            $feet = WallMovement::height($placement, $movementConfig);
            if ($feet >= $foot - 1 - 1e-6 && $feet < $top - 1e-6) return;
        }
        throw new InvalidArgumentException('Stand next to the door to use it.');
    }

    /** The shortest distance, in squares, from a token's own square to a wall piece: nought when the piece touches or crosses it. */
    private static function squareToSegment(array $token, array $a, array $b): float
    {
        $left = (float) $token['column']; $top = (float) $token['row']; $right = $left + max(1, (float) ($token['width'] ?? 1)); $bottom = $top + max(1, (float) ($token['height'] ?? 1));
        $toSquare = static fn (float $x, float $y): float => hypot(max($left - $x, 0, $x - $right), max($top - $y, 0, $y - $bottom));
        $toPiece = static function (float $x, float $y) use ($a, $b): float {
            $dx = $b['x'] - $a['x']; $dy = $b['y'] - $a['y']; $length = $dx * $dx + $dy * $dy;
            $t = $length > 0 ? max(0, min(1, (($x - $a['x']) * $dx + ($y - $a['y']) * $dy) / $length)) : 0;
            return hypot($x - ($a['x'] + $dx * $t), $y - ($a['y'] + $dy * $t));
        };
        // A piece that passes through the square is inside it at some point of its own length.
        for ($k = 0; $k <= 16; $k++) { $x = $a['x'] + ($b['x'] - $a['x']) * $k / 16; $y = $a['y'] + ($b['y'] - $a['y']) * $k / 16; if ($toSquare($x, $y) < 1e-9) return 0.; }
        return min($toSquare((float) $a['x'], (float) $a['y']), $toSquare((float) $b['x'], (float) $b['y']), $toPiece($left, $top), $toPiece($right, $top), $toPiece($right, $bottom), $toPiece($left, $bottom));
    }

    public function playerMayMovePlacement(array $placement): bool
    {
        return !$this->placementIsHidden($placement)
            && $this->combatantTeam($placement) === 'ally';
    }

    /**
     * A push by hand. A player cannot move a creature that is not theirs, but may force-move one (Brandon,
     * November 25, 2026: "non GM users cannot push enemy tokens. Their abilities can do it but not the normal
     * pushes. Let's say they can't move a token, but if they hold for a push, it allows that type of movement").
     * Only a forced move with its destination stated, as every hand push sends; never the undo of a move, and
     * never a token hidden from players.
     */
    public function playerMayPushPlacement(array $placement, $movementKind, $forcedDestination, $undoRevision = null): bool
    {
        return !$this->placementIsHidden($placement)
            && $movementKind === 'forced'
            && is_array($forcedDestination)
            && $undoRevision === null;
    }

    /**
     * Return ordered events after a revision, or a canonical snapshot when
     * the caller's gap predates retention or exceeds the response limit.
     */
    public function replayAfter(int $afterRevision, int $limit = 500): array
    {
        $afterRevision = max(0, $afterRevision);
        $limit = max(1, min(1000, $limit));
        // Idle polling and event replay need the cursor, not every map's geometry.
        // Decode the full world only when a real snapshot fallback is necessary.
        $metadata = $this->worldMetadata(false);

        if ($afterRevision >= $metadata['revision']) {
            return [
                'mode' => 'events',
                'fromRevision' => $afterRevision,
                'revision' => $metadata['revision'],
                'events' => [],
            ];
        }

        $minimum = $this->minimumRetainedRevision();
        if ($minimum !== null && $afterRevision < $minimum - 1) {
            return [
                'mode' => 'snapshot',
                'reason' => 'event_retention_gap',
                'snapshot' => $this->getSnapshot(),
            ];
        }

        $statement = $this->pdo->prepare(
            'SELECT *
             FROM vtt_events
             WHERE world_id = :world_id AND revision > :after_revision AND revision <= :through_revision
             ORDER BY revision ASC
             LIMIT :event_limit'
        );
        $statement->bindValue(':world_id', $this->worldId, PDO::PARAM_STR);
        $statement->bindValue(':after_revision', $afterRevision, PDO::PARAM_INT);
        $statement->bindValue(':through_revision', $metadata['revision'], PDO::PARAM_INT);
        $statement->bindValue(':event_limit', $limit + 1, PDO::PARAM_INT);
        $statement->execute();
        $rows = $statement->fetchAll();

        if (count($rows) > $limit) {
            return [
                'mode' => 'snapshot',
                'reason' => 'event_limit_exceeded',
                'snapshot' => $this->getSnapshot(),
            ];
        }

        // Concurrent retention pruning cannot produce a partial declared cursor.
        $expected = $afterRevision + 1;
        foreach ($rows as $row) {
            if ((int) $row['revision'] !== $expected++) break;
        }
        if ($expected - 1 !== $metadata['revision'] || count($rows) !== $metadata['revision'] - $afterRevision) {
            return ['mode'=>'snapshot','reason'=>'event_retention_gap','snapshot'=>$this->getSnapshot()];
        }
        return [
            'mode' => 'events',
            'fromRevision' => $afterRevision,
            'revision' => $metadata['revision'],
            'events' => array_map(fn (array $row): array => $this->decodeEventRow($row), $rows),
        ];
    }

    public function getOperationalStatus(): array
    {
        $metadata = $this->worldMetadata();
        $counts = [];
        foreach (['vtt_events', 'vtt_operations', 'vtt_snapshots'] as $table) {
            $statement = $this->pdo->prepare(
                "SELECT COUNT(*) FROM {$table} WHERE world_id = :world_id"
            );
            $statement->execute(['world_id' => $this->worldId]);
            $counts[$table] = (int) $statement->fetchColumn();
        }
        return [
            'worldId' => $this->worldId,
            'revision' => $metadata['revision'],
            'updatedAt' => $metadata['serverTime'],
            'minimumRetainedRevision' => $this->minimumRetainedRevision(),
            'retainedEvents' => $counts['vtt_events'],
            'operationLedgerEntries' => $counts['vtt_operations'],
            'snapshots' => $counts['vtt_snapshots'],
            'eventRetention' => $this->eventRetention,
            'snapshotInterval' => $this->snapshotInterval,
            'snapshotRetention' => $this->snapshotRetention,
            'operationRetention' => $this->operationRetention,
            'storage' => $this->storage->status(),
        ];
    }

    private function worldMetadata(bool $includeTimestamp = true): array
    {
        return $this->storage->revision($includeTimestamp);
    }

    private function initializeSchema(): void
    {
        $this->pdo->exec('CREATE TABLE IF NOT EXISTS vtt_scene_imports (
            world_id TEXT NOT NULL, operation_id TEXT NOT NULL, actor_id TEXT NOT NULL,
            scene_id TEXT NOT NULL, request_hash TEXT NOT NULL, catalog_json TEXT NOT NULL,
            pending_catalog INTEGER NOT NULL DEFAULT 1,
            PRIMARY KEY (world_id, operation_id), UNIQUE (world_id, scene_id))');
        $this->pdo->exec(
            'CREATE TABLE IF NOT EXISTS vtt_world_state (
                world_id TEXT PRIMARY KEY,
                revision INTEGER NOT NULL CHECK (revision >= 0),
                state_json TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            )'
        );
        $this->pdo->exec(
            'CREATE TABLE IF NOT EXISTS vtt_events (
                world_id TEXT NOT NULL,
                revision INTEGER NOT NULL CHECK (revision > 0),
                operation_id TEXT NOT NULL,
                actor_id TEXT NOT NULL,
                scene_id TEXT,
                entity_id TEXT,
                entity_revision INTEGER,
                event_type TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                PRIMARY KEY (world_id, revision),
                UNIQUE (world_id, operation_id)
            )'
        );
        $this->pdo->exec(
            'CREATE INDEX IF NOT EXISTS idx_vtt_events_world_created
             ON vtt_events (world_id, created_at)'
        );
        $this->pdo->exec(
            'CREATE TABLE IF NOT EXISTS vtt_operations (
                world_id TEXT NOT NULL,
                operation_id TEXT NOT NULL,
                event_json TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                PRIMARY KEY (world_id, operation_id)
            )'
        );
        $this->pdo->exec(
            'CREATE TABLE IF NOT EXISTS vtt_snapshots (
                world_id TEXT NOT NULL,
                revision INTEGER NOT NULL,
                state_json TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                PRIMARY KEY (world_id, revision)
            )'
        );
        $this->pdo->exec(
            'CREATE TABLE IF NOT EXISTS vtt_presence (
                world_id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                is_gm INTEGER NOT NULL DEFAULT 0,
                last_seen INTEGER NOT NULL,
                PRIMARY KEY (world_id, user_id)
            )'
        );
        $this->pdo->exec(
            'CREATE INDEX IF NOT EXISTS idx_vtt_presence_world_seen
             ON vtt_presence (world_id, last_seen)'
        );

        $this->storage->createTables();

        // Even INSERT OR IGNORE asks SQLite for the only write lock. Polls
        // open a fresh store, and revision zero ages out of snapshot retention.
        // Seed only a missing world or a world with no snapshots at all.
        $initialized = $this->pdo->prepare(
            'SELECT EXISTS(SELECT 1 FROM vtt_world_state WHERE world_id = :world)
                AND EXISTS(SELECT 1 FROM vtt_snapshots WHERE world_id = :world)'
        );
        $initialized->execute(['world' => $this->worldId]);
        $ready = (bool) $initialized->fetchColumn();
        $initialized->closeCursor();
        if ($ready) {
            $this->storage->settle();
            return;
        }

        $now = $this->nowMilliseconds();
        $initialState = $this->encodeJson([
            'shadow' => [
                'mode' => 'shadow',
                'observations' => [],
            ],
        ]);
        $statement = $this->pdo->prepare(
            'INSERT OR IGNORE INTO vtt_world_state
             (world_id, revision, state_json, updated_at)
             VALUES (:world_id, 0, :state_json, :updated_at)'
        );
        $statement->execute([
            'world_id' => $this->worldId,
            'state_json' => $initialState,
            'updated_at' => $now,
        ]);
        $snapshot = $this->pdo->prepare(
            'INSERT OR IGNORE INTO vtt_snapshots
             (world_id, revision, state_json, created_at)
             VALUES (:world_id, 0, :state_json, :created_at)'
        );
        $snapshot->execute([
            'world_id' => $this->worldId,
            'state_json' => $initialState,
            'created_at' => $now,
        ]);
        // Last, because a world that has not been decided for is carried over from the row made above.
        $this->storage->settle();
    }

    /** Where the world is kept in the file, for the Director. */
    public function storageStatus(): array
    {
        return $this->storage->status();
    }

    /** Director only: put the world back into the first layout, or carry it over to the split one. */
    public function changeStorageLayout(string $layout, bool $isGm): array
    {
        if (!$isGm) {
            throw new InvalidArgumentException('Only the GM may change where the world is kept.');
        }
        if (!in_array($layout, [SyncV2Layout::SINGLE, SyncV2Layout::SPLIT], true)) {
            throw new InvalidArgumentException('Unknown storage layout.');
        }
        $this->snapshotCache = null;
        try {
            return $layout === SyncV2Layout::SINGLE ? $this->storage->makeSingle() : $this->storage->makeSplit();
        } finally {
            $this->snapshotCache = null;
        }
    }

    private function normalizeShadowCommand(array $command): array
    {
        $operationId = trim((string) ($command['operationId'] ?? ''));
        if (
            strlen($operationId) < 8
            || strlen($operationId) > 128
            || preg_match('/^[A-Za-z0-9._:-]+$/', $operationId) !== 1
        ) {
            throw new InvalidArgumentException('operationId is invalid.');
        }

        if (($command['type'] ?? null) !== 'shadow.observe') {
            throw new InvalidArgumentException('Phase 1 only accepts shadow.observe commands.');
        }

        $baseRevision = filter_var(
            $command['baseRevision'] ?? null,
            FILTER_VALIDATE_INT,
            ['options' => ['min_range' => 0]]
        );
        if ($baseRevision === false) {
            throw new InvalidArgumentException('baseRevision must be a non-negative integer.');
        }

        $payload = $command['payload'] ?? [];
        if (!is_array($payload)) {
            throw new InvalidArgumentException('payload must be a JSON object.');
        }
        if (strlen($this->encodeJson($payload)) > 32768) {
            throw new InvalidArgumentException('payload exceeds the Phase 1 size limit.');
        }

        $entityRevision = null;
        if (array_key_exists('entityRevision', $command) && $command['entityRevision'] !== null) {
            $validated = filter_var(
                $command['entityRevision'],
                FILTER_VALIDATE_INT,
                ['options' => ['min_range' => 0]]
            );
            if ($validated === false) {
                throw new InvalidArgumentException('entityRevision must be a non-negative integer.');
            }
            $entityRevision = (int) $validated;
        }

        return [
            'operationId' => $operationId,
            'baseRevision' => (int) $baseRevision,
            'sceneId' => $this->normalizeOptionalId($command['sceneId'] ?? null),
            'entityId' => $this->normalizeOptionalId($command['entityId'] ?? null),
            'entityRevision' => $entityRevision,
            'payload' => $payload,
        ];
    }

    private function normalizeTokenMove(array $command): array
    {
        $operationId = trim((string) ($command['operationId'] ?? ''));
        if (
            strlen($operationId) < 8
            || strlen($operationId) > 128
            || preg_match('/^[A-Za-z0-9._:-]+$/', $operationId) !== 1
        ) {
            throw new InvalidArgumentException('operationId is invalid.');
        }
        if (($command['type'] ?? null) !== 'token.move') {
            throw new InvalidArgumentException('Expected token.move.');
        }
        $sceneId = $this->normalizeOptionalId($command['sceneId'] ?? null);
        $entityId = $this->normalizeOptionalId(
            $command['entityId'] ?? $command['payload']['placementId'] ?? null
        );
        if ($sceneId === null || $entityId === null) {
            throw new InvalidArgumentException('token.move requires sceneId and entityId.');
        }
        $baseRevision = filter_var(
            $command['baseRevision'] ?? null,
            FILTER_VALIDATE_INT,
            ['options' => ['min_range' => 0]]
        );
        $entityRevision = filter_var(
            $command['entityRevision'] ?? null,
            FILTER_VALIDATE_INT,
            ['options' => ['min_range' => 0]]
        );
        if ($baseRevision === false || $entityRevision === false) {
            throw new InvalidArgumentException('Revisions must be non-negative integers.');
        }
        $column = $command['payload']['column'] ?? null;
        $row = $command['payload']['row'] ?? null;
        if (!is_numeric($column) || !is_numeric($row)) {
            throw new InvalidArgumentException('token.move requires numeric column and row.');
        }
        $column = (float) $column;
        $row = (float) $row;
        if (!is_finite($column) || !is_finite($row) || $column < 0 || $row < 0
            || $column > 100000 || $row > 100000) {
            throw new InvalidArgumentException('token.move coordinates are out of range.');
        }
        return [
            'operationId' => $operationId,
            'baseRevision' => (int) $baseRevision,
            'entityRevision' => (int) $entityRevision,
            'sceneId' => $sceneId,
            'entityId' => $entityId,
            'column' => $column,
            'row' => $row,
            'movementKind' => $this->normalizeMovementKind($command['payload']['movementKind'] ?? 'walk'),
            'path' => $this->normalizeMovementPath($command['payload']['path'] ?? []),
            'forcedDestination' => $command['payload']['forcedDestination'] ?? null,
            'teleportChoice' => $command['payload']['teleportChoice'] ?? null,
            'ledgeClimb' => $command['payload']['ledgeClimb'] ?? null,
            'ledgeDescent' => $command['payload']['ledgeDescent'] ?? null,
            'walkTarget' => $command['payload']['walkTarget'] ?? null,
            'undoRevision' => isset($command['payload']['undoRevision']) ? (int) $command['payload']['undoRevision'] : null,
            // The mover said yes to climbing over a low barrier (a rail, a fence): WallMovement::LOW_BARRIER.
            'climbLow' => ($command['payload']['climbLow'] ?? false) === true,
            // The mover was asked about a wall or a shut door on the way and said "Move anyway" (Brandon, November 8, 2026: never block).
            'moveAnyway' => ($command['payload']['moveAnyway'] ?? false) === true,
            // Asked about a ledge and answered "Climb down" all the way: no fall breaks what it comes down onto.
            'climbDown' => ($command['payload']['climbDown'] ?? false) === true,
        ];
    }

    public function sceneCheckpoints(): SceneCheckpointArchive
    {
        return new SceneCheckpointArchive($this->pdo, $this->worldId);
    }

    private function reconcileFloorViews(array $views, array $before, array $after): array
    {
        $available = ['level-0'=>true];
        $visible = ['level-0'=>true];
        foreach (($after['levels'] ?? []) as $level) {
            if (!is_array($level) || !is_string($level['id'] ?? null)) continue;
            $available[$level['id']] = true;
            if (($level['hidden'] ?? false) !== true) $visible[$level['id']] = true;
        }
        $ordered = array_values(array_filter($before['levels'] ?? [], 'is_array'));
        usort($ordered, static fn($a, $b) => ((float) ($a['zIndex'] ?? 0)) <=> ((float) ($b['zIndex'] ?? 0)));
        foreach ($views as $userId => $entry) {
            if (!is_array($entry)) continue;
            $levelId = (string) ($entry['levelId'] ?? 'level-0');
            $allowed = strtolower((string) $userId) === 'gm' ? $available : $visible;
            if (isset($allowed[$levelId])) continue;
            $fallback = 'level-0';
            foreach ($ordered as $level) {
                if (($level['id'] ?? null) === $levelId) break;
                if (isset($visible[$level['id'] ?? ''])) $fallback = $level['id'];
            }
            // Unknown old IDs have no meaningful place in the stack.
            if (!in_array($levelId, array_column($ordered, 'id'), true)) $fallback = 'level-0';
            $views[$userId] = [...$entry, 'levelId'=>$fallback, 'source'=>'manual', 'updatedAt'=>$this->nowMilliseconds()];
            unset($views[$userId]['tokenId']);
        }
        return $views;
    }

    private function preserveFloorFollowPreference(array $entry, array $previous): array
    {
        if (!array_key_exists('followToken', $entry) && isset($previous['followToken']) && is_bool($previous['followToken'])) $entry['followToken'] = $previous['followToken'];
        return $entry;
    }

    private function relocateDeletedFloorPlacements(array &$state, string $sceneId, array $before, array $after): array
    {
        $old = FloorGeometry::orderedLevels($before);
        $remaining = array_column(FloorGeometry::orderedLevels($after), null, 'id');
        $oldIds = array_column($old, 'id');
        $removed = array_fill_keys(array_values(array_diff($oldIds, array_keys($remaining))), true);
        $mutations = [];
        foreach (($state['placements'][$sceneId] ?? []) as $id => $placement) {
            $next = $placement;
            $changedFields = [];
            if (is_array($placement['persistentZones'] ?? null)) {
                $zones = array_values(array_filter($placement['persistentZones'], static function ($zone) use ($removed): bool {
                    if (!is_array($zone)) return true;
                    $zoneLevel = $zone['levelId'] ?? $zone['template']['levelId'] ?? FloorGeometry::BASE;
                    return !is_string($zoneLevel) || !isset($removed[trim($zoneLevel)]);
                }));
                if (count($zones) !== count($placement['persistentZones'])) {
                    $next['persistentZones'] = $zones === [] ? null : $zones;
                    $changedFields[] = 'persistentZones';
                }
            }
            $levelId = $placement['levelId'] ?? FloorGeometry::BASE;
            $index = array_search($levelId, $oldIds, true);
            if ($index !== false && !isset($remaining[$levelId])) {
                $destination = FloorGeometry::BASE;
                for ($i = $index - 1; $i > 0; $i--) {
                    $candidate = $remaining[$old[$i]['id']] ?? null;
                    if ($candidate && ($candidate['hidden'] ?? false) !== true && !FloorGeometry::fullyUnsupported($placement, $candidate)) {
                        $destination = $candidate['id']; break;
                    }
                }
                $next['levelId'] = $destination;
                $next['_supportSurfaceId'] = null;
                $next['_floorTraversal'] = null;
                $next['_movementUndo'] = [];
                array_push($changedFields, 'levelId', '_floorTraversal', '_movementUndo', '_supportSurfaceId');
            }
            if ($changedFields === []) continue;
            $next['_entityRevision'] = max(0, (int) ($placement['_entityRevision'] ?? 0)) + 1;
            $state['placements'][$sceneId][$id] = $next;
            $mutations[] = ['kind'=>'upsert', 'sceneId'=>$sceneId, 'placementId'=>(string) $id, 'placement'=>$next,
                'entityRevision'=>$next['_entityRevision'], 'changedFields'=>$changedFields,
                'wasPlayerVisible'=>!$this->placementIsHidden($placement)];
        }
        return $mutations;
    }

    private function cleanDeletedFloorContent(array &$state, string $sceneId, array &$config, array &$after): ?array
    {
        $before = array_column(FloorGeometry::orderedLevels($config['mapLevels'] ?? []), null, 'id');
        $remaining = array_column(FloorGeometry::orderedLevels($after), null, 'id');
        $removed = array_diff_key($before, $remaining);
        if ($removed === []) return null;
        $content = [];
        foreach (['drawings', 'templates'] as $domain) {
            foreach (($state[$domain][$sceneId] ?? []) as $id => $entry) {
                $levelId = $entry['levelId'] ?? FloorGeometry::BASE;
                if (!isset($removed[$levelId])) continue;
                unset($state[$domain][$sceneId][$id]);
                $content[] = ['domain'=>$domain, 'id'=>(string) $id, 'playerVisible'=>($removed[$levelId]['hidden'] ?? false) !== true];
            }
        }
        foreach ($removed as $levelId => $level) unset($config['fogOfWar']['byLevel'][$levelId]);
        $disconnect = static function (array $stairs) use ($removed): array {
            foreach ($stairs as &$stair) {
                if (is_array($stair) && isset($removed[$stair['linkedLevelId'] ?? ''])) $stair['linkedLevelId'] = null;
            }
            unset($stair);
            return $stairs;
        };
        if (is_array($after['baseStairs'] ?? null)) $after['baseStairs'] = $disconnect($after['baseStairs']);
        foreach ($after['levels'] ?? [] as $index => $level) {
            if (is_array($level['stairs'] ?? null)) $after['levels'][$index]['stairs'] = $disconnect($level['stairs']);
        }
        if (isset($removed[$after['activeLevelId'] ?? ''])) $after['activeLevelId'] = null;
        return $content;
    }

    private function floorVisibilityChanges(array $state, string $sceneId, array $before, array $after): array
    {
        $old = array_column(FloorGeometry::orderedLevels($before), null, 'id');
        $changed = [];
        foreach (FloorGeometry::orderedLevels($after) as $level) {
            $id = $level['id'];
            if (!isset($old[$id]) || (($old[$id]['hidden'] ?? false) === true) === (($level['hidden'] ?? false) === true)) continue;
            $entry = ['hidden'=>($level['hidden'] ?? false) === true, 'placements'=>[], 'drawings'=>[], 'templates'=>[]];
            foreach (['placements', 'drawings', 'templates'] as $domain) {
                foreach (($state[$domain][$sceneId] ?? []) as $entityId => $entity) {
                    if (($entity['levelId'] ?? FloorGeometry::BASE) === $id) $entry[$domain][(string) $entityId] = $entity;
                }
            }
            $changed[] = $entry;
        }
        return $changed;
    }

    private function checkpointLayoutPlan(array $checkpoint, array $snapshot): array
    {
        $placements = $snapshot['state']['placements'][$checkpoint['sceneId']] ?? [];
        $links = [];
        foreach ($this->playerCharacterUserIds as $userId) $links[$userId] = $this->resolvePcPlacementIdForUser($placements, $userId);
        return SceneCheckpointRestore::planLayout($checkpoint,$snapshot,$links);
    }

    public function previewCheckpointLayout(array $checkpoint): array
    {
        return $this->checkpointLayoutPlan($checkpoint,$this->getSnapshot())['preview'];
    }

    public function restoreCheckpointLayout(array $command, string $actorId, bool $isGm): array
    {
        if (!$isGm || trim($actorId) === '') throw new InvalidArgumentException('Checkpoint layout restore is GM-only.');
        $operationId = $command['operationId'] ?? '';
        if (!is_string($operationId) || !preg_match('/^[A-Za-z0-9._:-]{8,128}$/',$operationId)) throw new InvalidArgumentException('Invalid operation ID.');
        if (($command['type'] ?? '') !== 'checkpoint.restoreLayout') throw new InvalidArgumentException('Expected checkpoint.restoreLayout.');
        $reviewed = $command['payload']['reviewedRevision'] ?? null;
        if (!is_int($reviewed) || $reviewed < 0) throw new InvalidArgumentException('A reviewed revision is required.');
        $this->beginWrite();
        try {
            $existing = $this->findEventByOperationId($operationId);
            if ($existing !== null) {
                if ($existing['actorId'] !== $actorId || $existing['type'] !== 'scene.layoutRestored') throw new InvalidArgumentException('Operation ID is already in use.');
                $this->pdo->exec('COMMIT');
                return ['status'=>'accepted','event'=>$existing,'idempotent'=>true];
            }
            $snapshot = $this->getSnapshot();
            if ($snapshot['revision'] !== $reviewed) return $this->rollbackConflict('checkpoint_preview_stale',$snapshot);
            $checkpoint = $this->sceneCheckpoints()->get((string)($command['payload']['checkpointId'] ?? ''));
            if ($checkpoint === null) throw new InvalidArgumentException('Checkpoint no longer exists.');
            $plan = $this->checkpointLayoutPlan($checkpoint,$snapshot);
            if (!$plan['preview']['hasChanges']) throw new InvalidArgumentException('The scene layout already matches this checkpoint.');
            $sceneId = $checkpoint['sceneId']; $revision = $snapshot['revision']+1;
            $domains = $plan['domains']; $state = $snapshot['state']; $now = $this->nowMilliseconds();
            $domains['sceneConfig']['_revision'] = max($revision,(int)($state['sceneConfig'][$sceneId]['_revision'] ?? 0)+1);
            foreach ($plan['preview']['viewerChanges'] as $change) $domains['sceneConfig']['userLevelState'][$change['userId']]['updatedAt']=$now;
            foreach (['placements','drawings','templates'] as $domain) foreach ($domains[$domain] as $id=>&$entry) {
                $entry['_entityRevision']=max($revision,(int)($entry['_entityRevision'] ?? 0)+1,(int)($state[$domain][$sceneId][$id]['_entityRevision'] ?? 0)+1);
                unset($entry['_revision']);
            }
            unset($entry);
            foreach ($domains as $domain=>$entries) $state[$domain][$sceneId]=$entries;
            $event=['revision'=>$revision,'operationId'=>$operationId,'actorId'=>$actorId,'type'=>'scene.layoutRestored',
                'sceneId'=>$sceneId,'entityId'=>null,'entityRevision'=>$domains['sceneConfig']['_revision'],
                'payload'=>['domains'=>$domains,'checkpointId'=>$checkpoint['id']],'serverTime'=>$now];
            $this->insertEvent($event); $this->updateWorldState($revision,$state,$now);
            if ($revision % $this->snapshotInterval === 0) $this->insertSnapshot($revision,$state,$now);
            $this->pruneEvents($revision); $this->pdo->exec('COMMIT');
            return ['status'=>'accepted','event'=>$event,'idempotent'=>false];
        } catch (Throwable $error) { $this->rollbackTransactionSilently(); throw $error; }
    }

    public function restoreCheckpointPositions(array $command, string $actorId, bool $isGm): array
    {
        if (!$isGm) throw new InvalidArgumentException('Checkpoint restore is GM-only.');
        if (trim($actorId) === '') throw new InvalidArgumentException('An authenticated actor ID is required.');
        $operationId = $command['operationId'] ?? '';
        if (!is_string($operationId) || preg_match('/^[A-Za-z0-9._:-]{8,128}$/', $operationId) !== 1) {
            throw new InvalidArgumentException('operationId is invalid.');
        }
        if (($command['type'] ?? '') !== 'checkpoint.restorePositions') throw new InvalidArgumentException('Expected checkpoint.restorePositions.');
        $reviewedRevision = $command['payload']['reviewedRevision'] ?? null;
        if (!is_int($reviewedRevision) || $reviewedRevision < 0) throw new InvalidArgumentException('A reviewed revision is required.');
        // Retrying an accepted command returns its original event, even if the
        // checkpoint was subsequently deleted or the board has moved on.
        $existing = $this->findEventByOperationId($operationId);
        if ($existing !== null) return ['status'=>'accepted', 'event'=>$existing, 'idempotent'=>true];
        $checkpoint = $this->sceneCheckpoints()->get((string) ($command['payload']['checkpointId'] ?? ''));
        if ($checkpoint === null) throw new InvalidArgumentException('Checkpoint no longer exists.');
        $snapshot = $this->getSnapshot();
        if ($snapshot['revision'] !== $reviewedRevision) {
            return ['status'=>'conflict', 'error'=>'checkpoint_preview_stale', 'snapshot'=>$snapshot];
        }
        $preview = SceneCheckpointRestore::previewPositions($checkpoint, $snapshot);
        $actions = [];
        foreach ($preview['changes'] as $change) {
            $actions[] = ['kind'=>'patch', 'movementKind'=>'teleport', 'sceneId'=>$preview['sceneId'], 'placementId'=>$change['id'],
                'entityRevision'=>$change['entityRevision'], 'patch'=>$change['to']];
        }
        if ($actions === []) throw new InvalidArgumentException('No positions differ. Refresh the preview.');
        // The reviewed revision is checked again inside the write transaction.
        return $this->acceptPlacementBatch(['type'=>'placement.batch', 'operationId'=>$operationId,
            'baseRevision'=>$reviewedRevision, 'payload'=>['actions'=>$actions]], $actorId, true, $reviewedRevision);
    }

    private function normalizeMovementKind($kind): string
    {
        if (!in_array($kind, ['walk','shift','forced','teleport'], true)) throw new InvalidArgumentException('Unknown movement kind.');
        return $kind;
    }

    private function normalizeMovementPath($path): array
    {
        if (!is_array($path) || count($path) > 256) throw new InvalidArgumentException('Movement path requires at most 256 waypoints.');
        foreach ($path as $point) if (!is_array($point)) throw new InvalidArgumentException('Movement waypoints must be objects.');
        return array_values($path);
    }

    /**
     * The camera a focus ping carries (the Director's, so every 3D board looks from where he looks):
     * ['camera' => ['position' => [x, y, z], 'target' => [x, y, z]]] in board units, or nothing.
     */
    private function pingCamera(array $ping): array
    {
        $camera = $ping['camera'] ?? null;
        if (($ping['type'] ?? '') !== 'focus' || !is_array($camera)) return [];
        $out = [];
        foreach (['position', 'target'] as $key) {
            $list = $camera[$key] ?? null;
            if (!is_array($list) || count($list) !== 3) return [];
            $numbers = [];
            foreach (array_values($list) as $n) {
                if ((!is_int($n) && !is_float($n)) || !is_finite((float) $n) || abs((float) $n) > 1000000) return [];
                $numbers[] = (float) $n;
            }
            $out[$key] = $numbers;
        }
        return ['camera' => $out];
    }

    private function normalizeBoardDomainCommand(array $command): array
    {
        $operationId = trim((string) ($command['operationId'] ?? ''));
        if (
            strlen($operationId) < 8
            || strlen($operationId) > 128
            || preg_match('/^[A-Za-z0-9._:-]+$/', $operationId) !== 1
        ) {
            throw new InvalidArgumentException('operationId is invalid.');
        }
        $type = (string) ($command['type'] ?? '');
        $allowed = [
            'template.upsert', 'template.remove',
            'drawing.upsert', 'drawing.remove',
            'ping.add', 'fog.set', 'levels.set', 'level.delete',
            'level.user.set', 'level.activate', 'grid.set', 'environment.set', 'environment.portal.set', 'environment.terrain.patch',
            'scene.activate', 'routing.set',
        ];
        if (!in_array($type, $allowed, true)) {
            throw new InvalidArgumentException('Unsupported board-domain command.');
        }
        $baseRevision = filter_var(
            $command['baseRevision'] ?? null,
            FILTER_VALIDATE_INT,
            ['options' => ['min_range' => 0]]
        );
        $entityRevision = filter_var(
            $command['entityRevision'] ?? 0,
            FILTER_VALIDATE_INT,
            ['options' => ['min_range' => 0]]
        );
        $payload = $command['payload'] ?? [];
        if ($baseRevision === false || $entityRevision === false || !is_array($payload)) {
            throw new InvalidArgumentException('Board-domain command revisions and payload are invalid.');
        }
        if (strlen($this->encodeJson($payload)) > 1048576) {
            throw new InvalidArgumentException('Board-domain command payload is too large.');
        }
        $sceneId = $this->normalizeOptionalId($command['sceneId'] ?? null);
        $entityId = $this->normalizeOptionalId($command['entityId'] ?? null);
        if ($type !== 'routing.set' && $sceneId === null) {
            throw new InvalidArgumentException('Board-domain command requires sceneId.');
        }
        if (in_array($type, [
            'template.upsert', 'template.remove',
            'drawing.upsert', 'drawing.remove', 'ping.add',
        ], true) && $entityId === null) {
            throw new InvalidArgumentException('Board-domain command requires entityId.');
        }
        if ($type === 'template.upsert' && !is_array($payload['template'] ?? null)) {
            throw new InvalidArgumentException('template.upsert requires template.');
        }
        if ($type === 'drawing.upsert' && !is_array($payload['drawing'] ?? null)) {
            throw new InvalidArgumentException('drawing.upsert requires drawing.');
        }
        if ($type === 'ping.add' && !is_array($payload['ping'] ?? null)) {
            throw new InvalidArgumentException('ping.add requires ping.');
        }
        if ($type === 'ping.add' && ($payload['ping']['type'] ?? '') === 'miniEffect') {
            $sourceId = $this->normalizeOptionalId($payload['ping']['sourceId'] ?? null);
            $slot = $payload['ping']['slot'] ?? null;
            if ($sourceId === null || !is_int($slot) || $slot < 0 || $slot > 255) {
                throw new InvalidArgumentException('Invalid effect source or slot.');
            }
            $payload = ['ping' => ['type' => 'miniEffect', 'sourceId' => $sourceId, 'slot' => $slot]];
        } elseif ($type === 'ping.add') {
            $x = $payload['ping']['x'] ?? null;
            $y = $payload['ping']['y'] ?? null;
            if (
                !is_numeric($x) || !is_numeric($y)
                || !is_finite((float) $x) || !is_finite((float) $y)
                || (float) $x < 0 || (float) $x > 1
                || (float) $y < 0 || (float) $y > 1
            ) {
                throw new InvalidArgumentException('ping.add coordinates must be between zero and one.');
            }
            // The height of what was pinged, in squares: a ping on a floor above is drawn on that floor.
            $z = $payload['ping']['z'] ?? 0;
            if ((!is_int($z) && !is_float($z)) || !is_finite((float) $z) || abs($z) > 1000000) {
                throw new InvalidArgumentException('ping.add height must be a number.');
            }
            $payload['ping'] = [
                'id' => $entityId,
                'sceneId' => $sceneId,
                'x' => (float) $x,
                'y' => (float) $y,
                'type' => ($payload['ping']['type'] ?? '') === 'focus' ? 'focus' : 'ping',
                ...((float) $z !== 0.0 ? ['z' => (float) $z] : []),
                ...$this->pingCamera($payload['ping']),
            ];
        }
        if ($type === 'fog.set' && !is_array($payload['fogOfWar'] ?? null)) {
            throw new InvalidArgumentException('fog.set requires fogOfWar.');
        }
        if ($type === 'fog.set' && array_key_exists('automaticEnabled', $payload['fogOfWar']) && !is_bool($payload['fogOfWar']['automaticEnabled'])) {
            throw new InvalidArgumentException('Automatic fog must be a boolean.');
        }
        if ($type === 'levels.set' && !is_array($payload['mapLevels'] ?? null)) {
            throw new InvalidArgumentException('levels.set requires mapLevels.');
        }
        if ($type === 'levels.set') FloorGeometry::validateElevations($payload['mapLevels']);
        if ($type === 'level.delete' && (!is_string($payload['levelId'] ?? null) || trim($payload['levelId']) === '' || $payload['levelId'] === 'level-0')) {
            throw new InvalidArgumentException('Only a stored floor can be deleted.');
        }
        if ($type === 'grid.set' && !is_array($payload['grid'] ?? null)) {
            throw new InvalidArgumentException('grid.set requires grid.');
        }
        if ($type === 'level.user.set') {
            $userId = strtolower(trim((string) ($payload['userId'] ?? '')));
            $levelId = trim((string) ($payload['entry']['levelId'] ?? ''));
            if ($userId === '' || $levelId === '') {
                throw new InvalidArgumentException('level.user.set requires userId and levelId.');
            }
            $payload['userId'] = $userId;
            $payload['entry'] = [
                'levelId' => $levelId,
                'source' => trim((string) ($payload['entry']['source'] ?? 'manual')) ?: 'manual',
                'updatedAt' => $this->nowMilliseconds(),
            ];
            $tokenId = $this->normalizeOptionalId($command['payload']['entry']['tokenId'] ?? null);
            if (array_key_exists('followToken', $command['payload']['entry'] ?? [])) {
                $follow = $command['payload']['entry']['followToken'];
                if (!is_bool($follow)) throw new InvalidArgumentException('Floor following preference must be boolean.');
                $payload['entry']['followToken'] = $follow;
            }
            if ($tokenId !== null) {
                $payload['entry']['tokenId'] = $tokenId;
            }
        }
        if ($type === 'level.activate') {
            $levelId = trim((string) ($payload['levelId'] ?? ''));
            $userIds = [];
            foreach (($payload['userIds'] ?? []) as $userId) {
                $id = strtolower(trim((string) $userId));
                if ($id !== '' && !in_array($id, $userIds, true)) {
                    $userIds[] = $id;
                }
            }
            if ($levelId === '' || $userIds === []) {
                throw new InvalidArgumentException('level.activate requires levelId and userIds.');
            }
            $payload = compact('levelId', 'userIds');
        }
        if ($type === 'scene.activate') {
            // Older clients send no payload and set the picture with a second command.
            if (array_key_exists('mapUrl', $payload)) {
                $mapUrl = $payload['mapUrl'];
                if ($mapUrl !== null && (!is_string($mapUrl) || strlen($mapUrl) > 2048)) {
                    throw new InvalidArgumentException('scene.activate mapUrl is invalid.');
                }
                $payload = ['mapUrl' => $mapUrl];
            } else {
                $payload = [];
            }
        }
        if ($type === 'routing.set') {
            $routing = is_array($payload['routing'] ?? null) ? $payload['routing'] : [];
            $allowedRouting = [
                'activeSceneId', 'mapUrl', 'playerMapDisabled', 'playerActiveSceneId',
                'playerMapUrl', 'playerThumbnailUrl',
            ];
            $routing = array_intersect_key($routing, array_flip($allowedRouting));
            if ($routing === []) {
                throw new InvalidArgumentException('routing.set requires supported routing fields.');
            }
            $payload = ['routing' => $routing];
        }
        return [
            'operationId' => $operationId,
            'type' => $type,
            'baseRevision' => (int) $baseRevision,
            'entityRevision' => (int) $entityRevision,
            'sceneId' => $sceneId,
            'entityId' => $entityId,
            'payload' => $payload,
        ];
    }

    private function assertBoardDomainPermission(
        string $type,
        array $payload,
        string $actorId,
        bool $isGm
    ): void {
        if ($isGm) {
            return;
        }
        if (in_array($type, [
            'template.upsert', 'template.remove', 'drawing.upsert', 'drawing.remove', 'ping.add',
        ], true)) {
            return;
        }
        // A door: which door, and whether a hero stands at it, is judged where the scene is in hand (assertPlayerDoor).
        if ($type === 'environment.portal.set') {
            return;
        }
        if ($type === 'level.user.set') {
            $target = strtolower(trim((string) ($payload['userId'] ?? '')));
            if ($target !== strtolower(trim($actorId))) {
                throw new InvalidArgumentException('Players may only change their own viewer level.');
            }
            return;
        }
        throw new InvalidArgumentException('This board-domain command is GM-only.');
    }

    private function normalizePlacementBatch(array $command, int $maxActions = 100): array
    {
        $operationId = trim((string) ($command['operationId'] ?? ''));
        if (
            strlen($operationId) < 8
            || strlen($operationId) > 128
            || preg_match('/^[A-Za-z0-9._:-]+$/', $operationId) !== 1
        ) {
            throw new InvalidArgumentException('operationId is invalid.');
        }
        if (($command['type'] ?? null) !== 'placement.batch') {
            throw new InvalidArgumentException('Expected placement.batch.');
        }
        $baseRevision = filter_var(
            $command['baseRevision'] ?? null,
            FILTER_VALIDATE_INT,
            ['options' => ['min_range' => 0]]
        );
        $actions = $command['payload']['actions'] ?? null;
        if ($baseRevision === false || !is_array($actions) || $actions === [] || count($actions) > $maxActions) {
            throw new InvalidArgumentException("placement.batch requires 1 to {$maxActions} actions.");
        }
        if (strlen($this->encodeJson(['actions' => $actions])) > 1048576) {
            throw new InvalidArgumentException('placement.batch payload is too large.');
        }
        $normalized = [];
        foreach ($actions as $action) {
            if (!is_array($action)) {
                throw new InvalidArgumentException('Each placement action must be an object.');
            }
            $kind = (string) ($action['kind'] ?? '');
            if (!in_array($kind, ['add', 'patch', 'remove'], true)) {
                throw new InvalidArgumentException('Unsupported placement action.');
            }
            $sceneId = $this->normalizeOptionalId($action['sceneId'] ?? null);
            $placementId = $this->normalizeOptionalId($action['placementId'] ?? null);
            if ($sceneId === null || $placementId === null) {
                throw new InvalidArgumentException('Placement actions require sceneId and placementId.');
            }
            $entry = compact('kind', 'sceneId', 'placementId');
            if ($kind === 'add') {
                if (!is_array($action['placement'] ?? null)) {
                    throw new InvalidArgumentException('add requires placement.');
                }
                $entry['placement'] = $action['placement'];
            } elseif ($kind === 'patch') {
                if (!is_array($action['patch'] ?? null)) {
                    throw new InvalidArgumentException('patch requires a patch object.');
                }
                $entry['patch'] = $action['patch'];
                $entry['movementKind'] = $this->normalizeMovementKind($action['movementKind'] ?? 'forced');
                $entry['saidKind'] = isset($action['movementKind']);
                $entry['path'] = $this->normalizeMovementPath($action['path'] ?? []);
                $entry['forcedDestination'] = $action['forcedDestination'] ?? null;
                $entry['teleportChoice']=$action['teleportChoice']??null;
                // Each token of a group move carries its own answers (Brandon, November 8, 2026: each token worked out separately).
                $entry['climbLow']=($action['climbLow']??false)===true;
                $entry['moveAnyway']=($action['moveAnyway']??false)===true;
                $entry['climbDown']=($action['climbDown']??false)===true;
                $entry['collisionDamageType'] = $action['collisionDamageType'] ?? '';
                if(!is_string($entry['collisionDamageType'])||strlen($entry['collisionDamageType'])>64)throw new InvalidArgumentException('Invalid collision damage type.');
                if($entry['forcedDestination']!==null && (count($command['payload']['actions'])!==1 || isset($action['patch']['levelId']) || $entry['movementKind']!=='forced'))throw new InvalidArgumentException('Collision intent requires one forced movement without an explicit floor override.');
                $entry['entityRevision'] = $this->normalizeEntityRevision($action);
            } elseif ($kind === 'remove') {
                $entry['entityRevision'] = $this->normalizeEntityRevision($action);
            }
            $normalized[] = $entry;
        }
        return [
            'operationId' => $operationId,
            'baseRevision' => (int) $baseRevision,
            'actions' => $normalized,
        ];
    }

    private function normalizeCombatCommand(array $command): array
    {
        $operationId = trim((string) ($command['operationId'] ?? ''));
        if (
            strlen($operationId) < 8
            || strlen($operationId) > 128
            || preg_match('/^[A-Za-z0-9._:-]+$/', $operationId) !== 1
        ) {
            throw new InvalidArgumentException('operationId is invalid.');
        }
        $type = (string) ($command['type'] ?? '');
        if (!in_array($type, [
            'combat.start', 'turn.start', 'turn.complete', 'turn.cancel',
            'combat.uncomplete', 'round.advance', 'combat.end', 'combat.patch',
            'combat.automation.claim', 'combat.restore',
        ], true)) {
            throw new InvalidArgumentException('Unsupported combat command.');
        }
        $sceneId = $this->normalizeOptionalId($command['sceneId'] ?? null);
        $baseRevision = filter_var(
            $command['baseRevision'] ?? null,
            FILTER_VALIDATE_INT,
            ['options' => ['min_range' => 0]]
        );
        $payload = $command['payload'] ?? [];
        if ($sceneId === null || $baseRevision === false || !is_array($payload)) {
            throw new InvalidArgumentException('Combat commands require sceneId, baseRevision, and payload.');
        }
        if (strlen($this->encodeJson($payload)) > 262144) {
            throw new InvalidArgumentException('Combat command payload is too large.');
        }
        return [
            'operationId' => $operationId,
            'type' => $type,
            'sceneId' => $sceneId,
            'baseRevision' => (int) $baseRevision,
            'payload' => $payload,
        ];
    }

    private function normalizeRequestedTestCommand(array $command): array
    {
        $operationId = trim((string) ($command['operationId'] ?? ''));
        if (
            strlen($operationId) < 8
            || strlen($operationId) > 128
            || preg_match('/^[A-Za-z0-9._:-]+$/', $operationId) !== 1
        ) {
            throw new InvalidArgumentException('operationId is invalid.');
        }
        $type = (string) ($command['type'] ?? '');
        if (!in_array($type, [
            'requestedTest.create', 'requestedTest.reassign',
            'requestedTest.resolve', 'requestedTest.claim', 'requestedTest.cancel',
            'requestedTest.complete',
        ], true)) {
            throw new InvalidArgumentException('Unsupported requested-test command.');
        }
        $sceneId = $this->normalizeOptionalId($command['sceneId'] ?? null);
        $baseRevision = filter_var(
            $command['baseRevision'] ?? null,
            FILTER_VALIDATE_INT,
            ['options' => ['min_range' => 0]]
        );
        $payload = is_array($command['payload'] ?? null) ? $command['payload'] : [];
        $requestId = $this->normalizeOptionalId(
            $command['entityId'] ?? $payload['requestId'] ?? $payload['request']['id'] ?? null
        );
        if ($sceneId === null || $baseRevision === false || $requestId === null) {
            throw new InvalidArgumentException('Requested-test commands require sceneId, baseRevision, and requestId.');
        }
        if (strlen($this->encodeJson($payload)) > 524288) {
            throw new InvalidArgumentException('Requested-test command payload is too large.');
        }
        return [
            'operationId' => $operationId,
            'type' => $type,
            'sceneId' => $sceneId,
            'baseRevision' => (int) $baseRevision,
            'requestId' => $requestId,
            'payload' => $payload,
        ];
    }

    private function normalizeRequestedTestRecord(array $raw): array
    {
        $id = $this->normalizeOptionalId($raw['id'] ?? null);
        $sceneId = $this->normalizeOptionalId($raw['sceneId'] ?? null);
        $initiatorId = strtolower(trim((string) ($raw['initiatorId'] ?? '')));
        $recipientId = strtolower(trim((string) ($raw['recipientId'] ?? '')));
        if ($id === null || $sceneId === null || $initiatorId === '' || $recipientId === '') {
            throw new InvalidArgumentException('Requested-test record is missing routing fields.');
        }
        $attribute = trim((string) ($raw['attribute'] ?? ''));
        $validAttributes = ['Might', 'Agility', 'Reason', 'Intuition', 'Presence'];
        $matchedAttribute = null;
        foreach ($validAttributes as $candidate) {
            if (strtolower($candidate) === strtolower($attribute)) {
                $matchedAttribute = $candidate;
                break;
            }
        }
        if ($matchedAttribute === null) {
            throw new InvalidArgumentException('Requested tests require a standard ability score.');
        }
        $rollMode = (string) ($raw['rollMode'] ?? 'individual');
        if (!in_array($rollMode, ['individual', 'singleHighest', 'groupByAttribute'], true)) {
            throw new InvalidArgumentException('Unknown requested-test roll mode.');
        }
        $targetIds = [];
        foreach (($raw['targetIds'] ?? []) as $targetId) {
            $normalized = $this->normalizeOptionalId($targetId);
            if ($normalized !== null && !in_array($normalized, $targetIds, true)) {
                $targetIds[] = $normalized;
            }
        }
        if ($targetIds === [] || count($targetIds) > 100) {
            throw new InvalidArgumentException('Requested tests require 1 to 100 targets.');
        }
        $record = [
            'id' => $id,
            'sceneId' => $sceneId,
            'initiatorId' => $initiatorId,
            'recipientId' => $recipientId,
            'originalRecipientId' => strtolower(trim((string) ($raw['originalRecipientId'] ?? $recipientId))) ?: $recipientId,
            'wantedRecipientId' => substr(strtolower(trim((string) ($raw['wantedRecipientId'] ?? ''))), 0, 120),
            'status' => 'pending',
            'abilityName' => substr(trim((string) ($raw['abilityName'] ?? 'Ability')), 0, 160),
            'sourcePlacementId' => $this->normalizeOptionalId($raw['sourcePlacementId'] ?? null),
            'attribute' => $matchedAttribute,
            'rollMode' => $rollMode,
            'targetIds' => $targetIds,
            'targetNames' => array_slice(array_values(array_map(
                static fn ($value): string => substr(trim((string) $value), 0, 120),
                is_array($raw['targetNames'] ?? null) ? $raw['targetNames'] : []
            )), 0, count($targetIds)),
            'test' => is_array($raw['test'] ?? null) ? $raw['test'] : [],
            'continuation' => is_array($raw['continuation'] ?? null) ? $raw['continuation'] : [],
            'resourceReservation' => is_array($raw['resourceReservation'] ?? null) ? $raw['resourceReservation'] : null,
            'createdAt' => max(0, (int) ($raw['createdAt'] ?? $this->nowMilliseconds())),
            'updatedAt' => max(0, (int) ($raw['updatedAt'] ?? $this->nowMilliseconds())),
        ];
        return $record;
    }

    private function normalizeRequestedTestResult($raw): array
    {
        if (!is_array($raw)) {
            throw new InvalidArgumentException('Requested-test result must be an object.');
        }
        $tier = strtolower(trim((string) ($raw['tier'] ?? '')));
        if (!in_array($tier, ['tier1', 'tier2', 'tier3'], true)) {
            throw new InvalidArgumentException('Requested-test result requires tier1, tier2, or tier3.');
        }
        $result = [
            'tier' => $tier,
            'total' => (int) ($raw['total'] ?? 0),
            'dice' => array_slice(array_values(array_map('intval', is_array($raw['dice'] ?? null) ? $raw['dice'] : [])), 0, 10),
            'bonus' => (int) ($raw['bonus'] ?? 0),
            'edgeCount' => max(0, min(2, (int) ($raw['edgeCount'] ?? 0))),
            'baneCount' => max(0, min(2, (int) ($raw['baneCount'] ?? 0))),
            'rollerTokenId' => $this->normalizeOptionalId($raw['rollerTokenId'] ?? null),
            'rollerTokenName' => substr(trim((string) ($raw['rollerTokenName'] ?? '')), 0, 120),
            'targetIds' => [],
        ];
        foreach (($raw['targetIds'] ?? []) as $targetId) {
            $normalized = $this->normalizeOptionalId($targetId);
            if ($normalized !== null && !in_array($normalized, $result['targetIds'], true)) {
                $result['targetIds'][] = $normalized;
            }
        }
        return $result;
    }

    /**
     * `$fallbackFirst`: when the wanted seat is away the fallback gets it at once, before a present Director (a
     * player who started another hero's turn is taking it, and answers for it).
     */
    private function resolvePromptRecipient(string $desiredRecipient, string $fallbackRecipient, bool $fallbackFirst = false): string
    {
        $cutoff = $this->nowMilliseconds() - 5000;
        if ($desiredRecipient !== '' && $desiredRecipient !== '__gm__') {
            $statement = $this->pdo->prepare(
                'SELECT 1 FROM vtt_presence
                 WHERE world_id = :world_id AND user_id = :user_id AND last_seen >= :cutoff'
            );
            $statement->execute([
                'world_id' => $this->worldId,
                'user_id' => $desiredRecipient,
                'cutoff' => $cutoff,
            ]);
            if ($statement->fetchColumn() !== false) {
                return $desiredRecipient;
            }
        }
        if ($fallbackFirst) return $fallbackRecipient;
        $gm = $this->pdo->prepare(
            'SELECT user_id FROM vtt_presence
             WHERE world_id = :world_id AND is_gm = 1 AND last_seen >= :cutoff
             ORDER BY last_seen DESC LIMIT 1'
        );
        $gm->execute(['world_id' => $this->worldId, 'cutoff' => $cutoff]);
        $gmId = $gm->fetchColumn();
        return is_string($gmId) && trim($gmId) !== '' ? strtolower(trim($gmId)) : $fallbackRecipient;
    }

    private function normalizeCombatState($raw): array
    {
        $raw = is_array($raw) ? $raw : [];
        $active = !empty($raw['active']) || !empty($raw['isActive']);
        $round = isset($raw['round']) && is_numeric($raw['round'])
            ? max(0, (int) $raw['round'])
            : 0;
        $activeId = $this->normalizeOptionalId($raw['activeCombatantId'] ?? null);
        $completed = [];
        $rawCompleted = is_array($raw['completedCombatantIds'] ?? null)
            ? $raw['completedCombatantIds']
            : [];
        foreach ($rawCompleted as $id) {
            $normalized = $this->normalizeOptionalId($id);
            if ($normalized !== null && !in_array($normalized, $completed, true)) {
                $completed[] = $normalized;
            }
        }
        $groups = [];
        $rawGroups = is_array($raw['groups'] ?? null) ? $raw['groups'] : [];
        foreach ($rawGroups as $group) {
            if (!is_array($group)) {
                continue;
            }
            $representativeId = $this->normalizeOptionalId($group['representativeId'] ?? null);
            $memberIds = [];
            $rawMemberIds = is_array($group['memberIds'] ?? null)
                ? $group['memberIds']
                : [];
            foreach ($rawMemberIds as $memberId) {
                $member = $this->normalizeOptionalId($memberId);
                if ($member !== null && !in_array($member, $memberIds, true)) {
                    $memberIds[] = $member;
                }
            }
            if ($representativeId !== null && !in_array($representativeId, $memberIds, true)) {
                array_unshift($memberIds, $representativeId);
            }
            if ($representativeId !== null && $memberIds !== []) {
                $groups[] = [
                    ...$group,
                    'representativeId' => $representativeId,
                    'memberIds' => $memberIds,
                ];
            }
        }
        $startingTeam = $this->normalizeCombatTeam($raw['startingTeam'] ?? null);
        $currentTeam = $this->normalizeCombatTeam($raw['currentTeam'] ?? null);
        $lastTeam = $this->normalizeCombatTeam($raw['lastTeam'] ?? null);
        return [
            ...$raw,
            'active' => $active,
            'isActive' => $active,
            'round' => $active ? max(1, $round) : 0,
            'activeCombatantId' => $active ? $activeId : null,
            'completedCombatantIds' => $active ? $completed : [],
            'startingTeam' => $active ? $startingTeam : null,
            'currentTeam' => $active ? $currentTeam : null,
            'lastTeam' => $active ? $lastTeam : null,
            'turnPhase' => !$active ? 'idle' : ($activeId !== null ? 'active' : 'pick'),
            'roundTurnCount' => $active && is_numeric($raw['roundTurnCount'] ?? null)
                ? max(0, (int) $raw['roundTurnCount'])
                : 0,
            'malice' => $active && is_numeric($raw['malice'] ?? null)
                ? max(0, (int) $raw['malice'])
                : 0,
            'encounterId' => $this->normalizeOptionalId($raw['encounterId'] ?? null),
            'sequence' => is_numeric($raw['sequence'] ?? null)
                ? max(0, (int) $raw['sequence'])
                : 0,
            'updatedAt' => is_numeric($raw['updatedAt'] ?? null)
                ? max(0, (int) $raw['updatedAt'])
                : 0,
            'turnLock' => $activeId !== null && is_array($raw['turnLock'] ?? null)
                ? $raw['turnLock']
                : null,
            'intentHistory' => is_array($raw['intentHistory'] ?? null)
                ? array_values($raw['intentHistory'])
                : [],
            'lastEffect' => is_array($raw['lastEffect'] ?? null) ? $raw['lastEffect'] : null,
            'lastEffects' => is_array($raw['lastEffects'] ?? null)
                ? array_values($raw['lastEffects'])
                : [],
            'groups' => $groups,
        ];
    }

    private function normalizeCombatTeam($value): ?string
    {
        if (!is_string($value)) {
            return null;
        }
        $team = strtolower(trim($value));
        if (in_array($team, ['ally', 'allies', 'player', 'players', 'hero', 'heroes'], true)) {
            return 'ally';
        }
        if (in_array($team, ['enemy', 'enemies', 'monster', 'monsters', 'foe'], true)) {
            return 'enemy';
        }
        return null;
    }

    private function resolveCombatRepresentative(array $combat, ?string $combatantId): ?string
    {
        if ($combatantId === null) {
            return null;
        }
        foreach (($combat['groups'] ?? []) as $group) {
            if (!is_array($group)) {
                continue;
            }
            $representative = $this->normalizeOptionalId($group['representativeId'] ?? null);
            $members = is_array($group['memberIds'] ?? null) ? $group['memberIds'] : [];
            if ($representative !== null && ($combatantId === $representative || in_array($combatantId, $members, true))) {
                return $representative;
            }
        }
        return $combatantId;
    }

    private function combatantTeam(array $placement): ?string
    {
        $metadata = is_array($placement['metadata'] ?? null) ? $placement['metadata'] : [];
        $team = $this->normalizeCombatTeam(
            $placement['team']
                ?? $placement['combatTeam']
                ?? $metadata['team']
                ?? $metadata['combatTeam']
                ?? null
        );
        if ($team !== null) {
            return $team;
        }
        return !empty($placement['monster'])
            || !empty($placement['monsterId'])
            || !empty($metadata['monster'])
            || !empty($metadata['monsterId'])
            ? 'enemy'
            : 'ally';
    }

    private function endCombatState(array $combat): array
    {
        return [
            ...$combat,
            'active' => false,
            'isActive' => false,
            'round' => 0,
            'activeCombatantId' => null,
            'completedCombatantIds' => [],
            'startingTeam' => null,
            'currentTeam' => null,
            'lastTeam' => null,
            'turnPhase' => 'idle',
            'roundTurnCount' => 0,
            'malice' => 0,
            'turnLock' => null,
        ];
    }

    private function normalizeEntityRevision(array $action): int
    {
        $revision = filter_var(
            $action['entityRevision'] ?? null,
            FILTER_VALIDATE_INT,
            ['options' => ['min_range' => 0]]
        );
        if ($revision === false) {
            throw new InvalidArgumentException('Placement entityRevision must be non-negative.');
        }
        return (int) $revision;
    }

    private function rollbackConflict(string $error, array $snapshot): array
    {
        $this->pdo->exec('ROLLBACK');
        $this->rolledBack();
        return ['status' => 'conflict', 'error' => $error, 'snapshot' => $snapshot];
    }

    private function rollbackTransactionSilently(): void
    {
        try {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
                $this->rolledBack();
                return;
            }
            // BEGIN IMMEDIATE issued through exec() is not reported by
            // PDO::inTransaction() on every Windows SQLite build.
            $this->pdo->exec('ROLLBACK');
            $this->rolledBack();
        } catch (Throwable $ignored) {
            // Preserve the original validation or persistence failure.
            $this->rolledBack();
        }
    }

    private function placementLevelId(array $placement): string
    {
        $levelId = trim((string) ($placement['levelId'] ?? ''));
        return $levelId !== '' ? $levelId : 'level-0';
    }

    private function combatHeroCount(array $state, string $sceneId): int
    {
        $profiles = [];
        foreach ($state['placements'][$sceneId] ?? [] as $placement) {
            if (!is_array($placement) || $this->combatantTeam($placement) !== 'ally') continue;
            $profile = $this->linkedPlayerProfileForPlacement($placement);
            if ($profile !== null) $profiles[$profile] = true;
        }
        return count($profiles);
    }

    /** The player a token is (its profile field, or exactly one player's name or id in its name), or null. */
    public function linkedPlayerProfileForPlacement(array $placement): ?string
    {
        $metadata = is_array($placement['metadata'] ?? null)
            ? $placement['metadata']
            : (is_array($placement['meta'] ?? null) ? $placement['meta'] : []);
        // A test dummy (Brandon, November 17, 2026; vtt/assets/js/ui/test-dummy.mjs) is no player's token, whatever its
        // name: never their hero on the map, never counted, never moved or seen by them as theirs.
        if (is_array($metadata['testDummy'] ?? null)) {
            return null;
        }
        $keys = ['profileId', 'profile', 'playerId', 'player', 'owner', 'controller'];
        foreach ([$placement, $metadata] as $source) {
            foreach ($keys as $key) {
                if (!is_string($source[$key] ?? null) || trim($source[$key]) === '') {
                    continue;
                }
                $profileId = strtolower(trim($source[$key]));
                return in_array($profileId, $this->playerCharacterUserIds, true)
                    ? $profileId
                    : null;
            }
        }

        // Name-only matching cannot turn a monster into a hero. A real
        // profile above still works for a hero using a monster stat block.
        if (!empty($placement['monsterId']) || !empty($placement['monster']) || !empty($metadata['monsterId'])
            || !empty($metadata['monster']) || !empty($metadata['monsterSnapshot'])) {
            return null;
        }
        $name = strtolower(trim((string) ($placement['name'] ?? '')));
        $normalizedName = trim((string) preg_replace('/[^a-z0-9]+/', ' ', $name));
        if ($normalizedName === '') {
            return null;
        }
        $matches = [];
        foreach ($this->playerCharacterUserIds as $profileId) {
            // The id, or the player's display name (a new player's id is "player5"; their token is called by name).
            foreach ($this->playerAliases[$profileId] ?? [preg_replace('/[^a-z0-9]+/', ' ', $profileId)] as $alias) {
                if (preg_match('/(^|\s)' . preg_quote($alias, '/') . '(\s|$)/', $normalizedName) === 1) {
                    $matches[] = $profileId;
                    break;
                }
            }
        }
        return count($matches) === 1 ? $matches[0] : null;
    }

    /**
     * A profile follows only when exactly one placement in this scene links
     * to it. This avoids making an arbitrary choice when duplicate PC tokens
     * exist.
     *
     * @param array<string,array> $placements
     */
    private function uniqueLinkedPlayerForPlacement(array $placements, string $placementId): ?string
    {
        $target = $placements[$placementId] ?? null;
        if (!is_array($target) || $this->placementIsHidden($target)) {
            return null;
        }
        $profileId = $this->linkedPlayerProfileForPlacement($target);
        if ($profileId === null) {
            return null;
        }
        $primaryIds = [];
        foreach ($placements as $id => $placement) {
            if (($placement['primaryPc'] ?? false) === true && $this->linkedPlayerProfileForPlacement($placement) === $profileId) $primaryIds[] = $id;
        }
        if ($primaryIds !== []) return count($primaryIds) === 1 && $primaryIds[0] === $placementId ? $profileId : null;
        $matchCount = 0;
        foreach ($placements as $placement) {
            if (
                is_array($placement)
                && $this->linkedPlayerProfileForPlacement($placement) === $profileId
            ) {
                $matchCount += 1;
                if ($matchCount > 1) {
                    return null;
                }
            }
        }
        return $matchCount === 1 ? $profileId : null;
    }

    public function resolvePcPlacementIdForUser(array $placements, string $userId): ?string
    {
        $userId = strtolower(trim($userId));
        $matches = []; $primary = [];
        foreach ($placements as $id => $placement) {
            if (!is_array($placement) || $this->linkedPlayerProfileForPlacement($placement) !== $userId) continue;
            $matches[] = (string) $id;
            if (($placement['primaryPc'] ?? false) === true) $primary[] = (string) $id;
        }
        $candidates = $primary !== [] ? $primary : $matches;
        return count($candidates) === 1 && !$this->placementIsHidden($placements[$candidates[0]]) ? $candidates[0] : null;
    }

    private function placementIsHidden(array $placement): bool
    {
        return !empty($placement['hidden'])
            || !empty($placement['isHidden'])
            || !empty($placement['flags']['hidden']);
    }

    private function assertPlayerPatchAllowed(array $patch): void
    {
        $gmOnly = [
            'visionOwners', 'primaryPc', 'profileId', 'profile', 'playerId', 'player', 'owner', 'controller', 'meta',
            'id', 'hidden', 'isHidden', 'flags', 'levelId', '_floorTraversal', '_movementUndo', 'width', 'height',
            'size', 'stackOrder', 'monster', 'monsterId', 'monsterRef',
            'team', 'name', 'label', 'image', 'imageUrl', 'tokenId',
            'metadata', 'authorId', 'authorRole', 'authorIsGm',
            'dead',   // the Director's mark on a body
        ];
        foreach (array_keys($patch) as $field) {
            if (in_array((string) $field, $gmOnly, true)) {
                throw new InvalidArgumentException('Only the GM may change placement field: ' . $field);
            }
        }
    }

    private function validateVisionOwners($owners): array
    {
        $normalized=PlayerRoster::normalize($owners);
        if (array_diff($normalized,$this->playerCharacterUserIds)) throw new InvalidArgumentException('Vision owner must be a configured player.');
        return $normalized;
    }

    private function normalizeOptionalId($value): ?string
    {
        if (!is_string($value)) {
            return null;
        }
        $normalized = trim($value);
        if ($normalized === '') {
            return null;
        }
        if (strlen($normalized) > 128) {
            throw new InvalidArgumentException('Identifier exceeds 128 characters.');
        }
        return $normalized;
    }

    private function findEventByOperationId(string $operationId): ?array
    {
        $statement = $this->pdo->prepare(
            'SELECT event_json
             FROM vtt_operations
             WHERE world_id = :world_id AND operation_id = :operation_id'
        );
        $statement->execute([
            'world_id' => $this->worldId,
            'operation_id' => $operationId,
        ]);
        $row = $statement->fetch();
        return is_array($row) ? $this->decodeObject((string) $row['event_json']) : null;
    }

    private function insertEvent(array $event): void
    {
        $statement = $this->pdo->prepare(
            'INSERT INTO vtt_events (
                world_id, revision, operation_id, actor_id, scene_id,
                entity_id, entity_revision, event_type, payload_json, created_at
             ) VALUES (
                :world_id, :revision, :operation_id, :actor_id, :scene_id,
                :entity_id, :entity_revision, :event_type, :payload_json, :created_at
             )'
        );
        $statement->execute([
            'world_id' => $this->worldId,
            'revision' => $event['revision'],
            'operation_id' => $event['operationId'],
            'actor_id' => $event['actorId'],
            'scene_id' => $event['sceneId'],
            'entity_id' => $event['entityId'],
            'entity_revision' => $event['entityRevision'],
            'event_type' => $event['type'],
            'payload_json' => $this->encodeJson($event['payload']),
            'created_at' => $event['serverTime'],
        ]);

        $operation = $this->pdo->prepare(
            'INSERT INTO vtt_operations
             (world_id, operation_id, event_json, created_at)
             VALUES (:world_id, :operation_id, :event_json, :created_at)'
        );
        $operation->execute([
            'world_id' => $this->worldId,
            'operation_id' => $event['operationId'],
            'event_json' => $this->encodeJson($event),
            'created_at' => $event['serverTime'],
        ]);
    }

    private function updateWorldState(int $revision, array $state, int $serverTime): void
    {
        $this->snapshotCache = null;
        $this->savedInRequest = true;
        $saved = $this->storage->write($revision, $state, $serverTime);
        if ($saved === null) {
            return;
        }
        if (getenv('VTT_SYNC_V2_VERIFY_WRITES') === '1') {
            // Tests run with this on: what was just saved must read back identical from the file.
            $check = new SyncV2Layout($this->pdo, $this->worldId, '');
            $check->settle();
            $back = $check->read();
            if ($back['revision'] !== $revision || $back['serverTime'] !== $serverTime || $back['state'] !== $saved || $saved != $state) {
                throw new LogicException('The saved world does not read back the same.');
            }
        }
        // $saved is the world exactly as a read would return it now, so the reply does not unpack it all again.
        // A rollback drops it (rolledBack). Our own writes do not change data_version; another connection's do.
        $this->snapshotDataVersion = (int) $this->pdo->query('PRAGMA data_version')->fetchColumn();
        $this->snapshotCache = ['revision' => $revision, 'state' => $saved, 'serverTime' => $serverTime];
    }

    /** After any rollback: what this request saved was not kept, so nothing remembered from it may be used. */
    private function rolledBack(): void
    {
        if (!$this->savedInRequest) {
            return;
        }
        $this->savedInRequest = false;
        $this->snapshotCache = null;
        $this->storage->forget();
    }

    private function insertSnapshot(int $revision, array $state, int $serverTime): void
    {
        $statement = $this->pdo->prepare(
            'INSERT OR REPLACE INTO vtt_snapshots
             (world_id, revision, state_json, created_at)
             VALUES (:world_id, :revision, :state_json, :created_at)'
        );
        $statement->execute([
            'world_id' => $this->worldId,
            'revision' => $revision,
            'state_json' => $this->encodeJson($state),
            'created_at' => $serverTime,
        ]);
        $prune = $this->pdo->prepare(
            'DELETE FROM vtt_snapshots
             WHERE world_id = :world_id
               AND revision NOT IN (
                   SELECT revision FROM vtt_snapshots
                   WHERE world_id = :sub_world_id
                   ORDER BY revision DESC
                   LIMIT :snapshot_limit
               )'
        );
        $prune->bindValue(':world_id', $this->worldId, PDO::PARAM_STR);
        $prune->bindValue(':sub_world_id', $this->worldId, PDO::PARAM_STR);
        $prune->bindValue(':snapshot_limit', $this->snapshotRetention, PDO::PARAM_INT);
        $prune->execute();
        $this->pruneOperations();
    }

    /**
     * The ledger of accepted commands (vtt_operations) is what lets a command that arrives twice be answered once:
     * a page that did not hear its answer sends the same command again and is given the first answer. A page only
     * does that while it is open, so only the newest rows are ever asked for. Until Build 653 nothing removed the
     * older ones: on November 25, 2026 the live file held every command since July, 12,447 rows and 90 MB.
     *
     * The newest `operationRetention` rows of the file are kept. A repeat of a command older than that is treated
     * as a new command, and the revision checks every command already passes decide it.
     *
     * Rows are numbered in the order they were written, so "older than the newest N" is worked out from the two
     * ends of the numbering and never opens a row (a row's JSON sits in the same pages as its number: counting or
     * scanning them would read the whole table). It runs when a snapshot is taken, inside that command's
     * transaction, and removes at most OPERATION_PRUNE_BATCH rows. The file does not shrink: the freed pages are
     * used again by the rows that follow.
     */
    private function pruneOperations(): void
    {
        $newest = $this->pdo->query('SELECT MAX(rowid) FROM vtt_operations')->fetchColumn();
        $oldest = $this->pdo->query('SELECT MIN(rowid) FROM vtt_operations')->fetchColumn();
        if ($newest === null || $newest === false || $oldest === null || $oldest === false) {
            return;
        }
        $last = min((int) $newest - $this->operationRetention, (int) $oldest + self::OPERATION_PRUNE_BATCH - 1);
        if ($last < (int) $oldest) {
            return;
        }
        $statement = $this->pdo->prepare('DELETE FROM vtt_operations WHERE rowid <= :last');
        $statement->bindValue(':last', $last, PDO::PARAM_INT);
        $statement->execute();
    }

    private function pruneEvents(int $currentRevision): void
    {
        $cutoff = $currentRevision - $this->eventRetention;
        if ($cutoff <= 0) {
            return;
        }
        $statement = $this->pdo->prepare(
            'DELETE FROM vtt_events
             WHERE world_id = :world_id AND revision <= :cutoff'
        );
        $statement->execute([
            'world_id' => $this->worldId,
            'cutoff' => $cutoff,
        ]);
    }

    private function minimumRetainedRevision(): ?int
    {
        $statement = $this->pdo->prepare(
            'SELECT MIN(revision) AS minimum_revision
             FROM vtt_events
             WHERE world_id = :world_id'
        );
        $statement->execute(['world_id' => $this->worldId]);
        $value = $statement->fetchColumn();
        return $value === false || $value === null ? null : (int) $value;
    }

    private function decodeEventRow(array $row): array
    {
        return [
            'revision' => (int) $row['revision'],
            'operationId' => (string) $row['operation_id'],
            'type' => (string) $row['event_type'],
            'actorId' => (string) $row['actor_id'],
            'sceneId' => $row['scene_id'] === null ? null : (string) $row['scene_id'],
            'entityId' => $row['entity_id'] === null ? null : (string) $row['entity_id'],
            'entityRevision' => $row['entity_revision'] === null
                ? null
                : (int) $row['entity_revision'],
            'payload' => $this->decodeObject((string) $row['payload_json']),
            'serverTime' => (int) $row['created_at'],
        ];
    }

    private function encodeJson(array $value): string
    {
        $encoded = json_encode($value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        if (!is_string($encoded)) {
            throw new InvalidArgumentException('Value is not JSON serializable.');
        }
        return $encoded;
    }

    private function decodeObject(string $json): array
    {
        $decoded = json_decode($json, true);
        if (!is_array($decoded)) {
            throw new RuntimeException('Stored Sync V2 JSON is invalid.');
        }
        return $decoded;
    }

    private function nowMilliseconds(): int
    {
        return (int) floor(microtime(true) * 1000);
    }
}
