<?php
declare(strict_types=1);

require_once __DIR__ . '/../../bootstrap.php';
require_once __DIR__ . '/../../lib/SyncV2Store.php';

function vttSyncV2Respond(int $status, array $payload): void
{
    http_response_code($status);
    header('Content-Type: application/json');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

/**
 * Where a command's time went, for whoever looks next: a Server-Timing header on the answer (the browser's network
 * panel shows it) and one line in `storage/command-times.log`, which keeps its newest quarter megabyte.
 * The line holds the time, the command's kind and milliseconds; nothing about who or what.
 *   store    through the commit, including queue and dbwait
 *   queue    waiting for another command from this user to finish writing
 *   dbwait   acquiring the SQLite write transaction
 *   publish  telling the live-update service (the command waits for that call before it answers)
 *   parts    large design parts that came ready-unpacked / that had to be unpacked from their text
 * November 24, 2026 could not be explained from the host's log alone: it shows 490 ms for a command and not where.
 */
function vttSyncV2NoteCommandTime(string $type, float $startedAt, float $storeDoneAt, float $publishDoneAt, int $status = 200): void
{
    try {
        $now = hrtime(true);
        $store = max(0, ($storeDoneAt - $startedAt) / 1e6);
        $publish = max(0, ($publishDoneAt - $storeDoneAt) / 1e6);
        $total = max(0, ($now - $startedAt) / 1e6);
        $queue = vttSyncV2ChangeTurns()['waitMs'];
        $dbwait = vttSyncV2StoreHolder()?->writeWaitMs() ?? 0;
        [$ready, $fromText] = class_exists('SyncV2CompiledParts', false) ? SyncV2CompiledParts::tally() : [0, 0];
        if (!headers_sent()) {
            header(sprintf('Server-Timing: store;dur=%.1f, publish;dur=%.1f, total;dur=%.1f, queue;dur=%.1f, dbwait;dur=%.1f',
                $store, $publish, $total, $queue, $dbwait));
        }
        $kind = preg_replace('/[^A-Za-z0-9._-]/', '', $type);
        require_once __DIR__ . '/../../../includes/capped-log.php';
        cappedLogLine(
            vttSyncV2StorageFolder() . '/command-times.log',
            sprintf("%s %s total=%d store=%d publish=%d parts=%d/%d queue=%d dbwait=%d status=%d\n",
                gmdate('Y-m-d\\TH:i:s\\Z'), $kind === '' ? '-' : substr($kind, 0, 48), round($total),
                round($store), round($publish), $ready, $fromText, round($queue), round($dbwait), $status)
        );
    } catch (Throwable $error) {
        // Measuring must never be what stops a command from being answered.
    }
}

function vttSyncV2ReadJson(): array
{
    $raw = file_get_contents('php://input');
    if (!is_string($raw) || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        vttSyncV2Respond(400, [
            'success' => false,
            'error' => 'Request body must be valid JSON.',
        ]);
    }
    return $decoded;
}

function vttSyncV2RequireShadowGm(): array
{
    return vttSyncV2RequireGm(
        'Sync V2 shadow endpoints are GM-only during Phase 1.'
    );
}

/**
 * Who is asking, read from the session. Nothing in the VTT writes the session, so every request here lets go of
 * the session file as soon as it knows who is asking. PHP otherwise holds that file until the request ends, and
 * every other request from the same browser (the sheet, the chat, the next sync) waits in a queue behind it, each
 * one a process held open on the host.
 *
 * A GET only reads (sync, snapshot, vision, status) and simply goes ahead.
 *
 * A request that changes something first takes that person's turn (vttSyncV2TakeChangeTurn): their changes are
 * still taken one at a time, in the order they arrive, as the session used to make them. What no longer happens
 * is their reads waiting behind a change. On November 24, 2026 half of the board's commands took over 0.75 s and
 * the slowest 8.8 s; every poll from that browser stood in line for all of it, two processes each.
 */
function vttSyncV2AuthContext(): array
{
    static $released = null;
    if ($released !== null) {
        return $released;
    }
    $auth = getVttUserContext();
    if (session_status() === PHP_SESSION_ACTIVE) {
        // The session first, then the turn: a change waiting for its turn must not hold the session meanwhile.
        session_write_close();
        $released = $auth;
        if (
            strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? '')) !== 'GET'
            && ($auth['isLoggedIn'] ?? false)
        ) {
            vttSyncV2TakeChangeTurn((string) ($auth['user'] ?? ''));
        }
    }
    return $auth;
}

/** Where the board keeps its database; the turn files sit beside it. */
function vttSyncV2StorageFolder(): string
{
    $configuredPath = getenv('VTT_SYNC_V2_DATABASE');
    return is_string($configuredPath) && trim($configuredPath) !== ''
        ? dirname(trim($configuredPath))
        : (__DIR__ . '/../../storage');
}

function &vttSyncV2ChangeTurns(): array
{
    static $turns = ['handles' => [], 'waitMs' => 0.0];
    return $turns;
}

/**
 * One change at a time for each person. Commands release the lock after committing and preparing the two views,
 * before calling the live-update service. PHP also releases it on exit. A second change from the same person
 * waits here, as it used to wait for the session. Returns false when the file could not be opened or locked: the
 * change then goes ahead, and the store's own revision checks and database lock still guard it.
 */
function vttSyncV2TakeChangeTurn(string $user): bool
{
    $turns = &vttSyncV2ChangeTurns();
    $key = sha1(strtolower(trim($user)));
    if (isset($turns['handles'][$key])) {
        return true;
    }
    $handle = @fopen(vttSyncV2StorageFolder() . '/turn-' . $key . '.lock', 'c');
    if ($handle === false) {
        return false;
    }
    $start = hrtime(true);
    if (!flock($handle, LOCK_EX)) {
        fclose($handle);
        return false;
    }
    $turns['waitMs'] += (hrtime(true) - $start) / 1e6;
    $turns['handles'][$key] = $handle;
    return true;
}

function vttSyncV2ReleaseChangeTurn(string $user): void
{
    $turns = &vttSyncV2ChangeTurns();
    $key = sha1(strtolower(trim($user)));
    if (isset($turns['handles'][$key])) {
        fclose($turns['handles'][$key]);
        unset($turns['handles'][$key]);
    }
}

function vttSyncV2RequireGm(string $message = 'GM access required.'): array
{
    $auth = vttSyncV2AuthContext();
    if (!($auth['isLoggedIn'] ?? false)) {
        vttSyncV2Respond(401, [
            'success' => false,
            'error' => 'Authentication required.',
        ]);
    }
    if (!($auth['isGM'] ?? false)) {
        vttSyncV2Respond(403, [
            'success' => false,
            'error' => $message,
        ]);
    }
    return $auth;
}

function vttSyncV2RequireAuthenticated(): array
{
    $auth = vttSyncV2AuthContext();
    if (!($auth['isLoggedIn'] ?? false)) {
        vttSyncV2Respond(401, [
            'success' => false,
            'error' => 'Authentication required.',
        ]);
    }
    return $auth;
}

function vttSyncV2BuildPusherAuthorization(
    string $socketId,
    string $channelName,
    string $key,
    string $secret
): array {
    $socketId = trim($socketId);
    $channelName = trim($channelName);
    $key = trim($key);
    $secret = trim($secret);
    if (
        preg_match('/^\d+\.\d+$/', $socketId) !== 1
        || preg_match('/^private-[A-Za-z0-9_-]{1,90}$/', $channelName) !== 1
        || $key === ''
        || $secret === ''
    ) {
        throw new InvalidArgumentException('Invalid Pusher authorization request.');
    }
    return [
        'auth' => $key . ':' . hash_hmac('sha256', $socketId . ':' . $channelName, $secret),
    ];
}

function vttSyncV2Config(): array
{
    $configPath = __DIR__ . '/../../config/sync-v2.php';
    $config = is_file($configPath) ? require $configPath : [];
    return is_array($config) ? $config : [];
}

function vttSyncV2DomainEnabled(string $domain): bool
{
    $config = vttSyncV2Config();
    return ($config['domains'][$domain] ?? false) === true;
}

function vttSyncV2FindPlacement(string $sceneId, string $placementId): ?array
{
    $snapshot = vttSyncV2Store()->getSnapshot();
    $placement = $snapshot['state']['placements'][$sceneId][$placementId] ?? null;
    return is_array($placement) ? $placement : null;
}

function vttSyncV2PlacementHidden(array $placement): bool
{
    return !empty($placement['hidden'])
        || !empty($placement['isHidden'])
        || !empty($placement['flags']['hidden']);
}

/**
 * @return array<string,bool>
 */
function vttSyncV2HiddenMapLevelIds(array $sceneConfig): array
{
    $hidden = [];
    foreach (($sceneConfig['mapLevels']['levels'] ?? []) as $level) {
        if (
            is_array($level)
            && !empty($level['hidden'])
            && is_string($level['id'] ?? null)
            && trim($level['id']) !== ''
        ) {
            $hidden[trim($level['id'])] = true;
        }
    }
    return $hidden;
}

/**
 * A token of a player the GM has turned off (the site's player list): players are not sent it, as a hidden token,
 * until that player is on again. Nothing on the token is changed.
 */
function vttSyncV2PlacementOfPlayerOff(array $placement): bool
{
    static $off = null;
    $off ??= array_flip(array_values(array_diff(PlayerRoster::playerIds(), PlayerRoster::activeIds())));
    if (!$off) {
        return false;
    }
    $profile = vttSyncV2Store()->linkedPlayerProfileForPlacement($placement);
    return $profile !== null && isset($off[$profile]);
}

function vttSyncV2PlacementHiddenForPlayer(array $placement, array $sceneConfig): bool
{
    if (vttSyncV2PlacementHidden($placement) || vttSyncV2PlacementOfPlayerOff($placement)) {
        return true;
    }
    $levelId = is_string($placement['levelId'] ?? null)
        ? trim($placement['levelId'])
        : '';
    return $levelId !== ''
        && isset(vttSyncV2HiddenMapLevelIds($sceneConfig)[$levelId]);
}

function vttSyncV2ProjectSceneConfigForPlayer(array $sceneConfig): array
{
    if(isset($sceneConfig['environment']))$sceneConfig['environment']=SceneEnvironment::project($sceneConfig['environment']);
    $hiddenLevelIds = vttSyncV2HiddenMapLevelIds($sceneConfig);
    if ($hiddenLevelIds === []) {
        return $sceneConfig;
    }

    $mapLevels = is_array($sceneConfig['mapLevels'] ?? null)
        ? $sceneConfig['mapLevels']
        : [];
    $elevations = FloorGeometry::elevations($mapLevels);
    $visibleLevels = [];
    foreach (($mapLevels['levels'] ?? []) as $level) {
        if (!is_array($level)) {
            continue;
        }
        $levelId = is_string($level['id'] ?? null) ? trim($level['id']) : '';
        if ($levelId === '' || isset($hiddenLevelIds[$levelId])) {
            continue;
        }
        $level['elevationSquares'] = $elevations[$levelId];
        if (is_array($level['stairs'] ?? null)) {
            $level['stairs'] = array_values(array_filter(
                $level['stairs'],
                static function ($stair) use ($hiddenLevelIds): bool {
                    $linkedLevelId = is_array($stair)
                        && is_string($stair['linkedLevelId'] ?? null)
                        ? trim($stair['linkedLevelId'])
                        : '';
                    return $linkedLevelId === '' || !isset($hiddenLevelIds[$linkedLevelId]);
                }
            ));
        }
        $visibleLevels[] = $level;
    }
    $mapLevels['levels'] = $visibleLevels;
    if (isset($hiddenLevelIds[(string) ($mapLevels['activeLevelId'] ?? '')])) {
        $mapLevels['activeLevelId'] = null;
        foreach ($visibleLevels as $level) {
            if (!empty($level['defaultForPlayers'])) {
                $mapLevels['activeLevelId'] = $level['id'];
                break;
            }
        }
        if ($mapLevels['activeLevelId'] === null && isset($visibleLevels[0]['id'])) {
            $mapLevels['activeLevelId'] = $visibleLevels[0]['id'];
        }
    }
    if (is_array($mapLevels['baseStairs'] ?? null)) {
        $mapLevels['baseStairs'] = array_values(array_filter(
            $mapLevels['baseStairs'],
            static function ($stair) use ($hiddenLevelIds): bool {
                $linkedLevelId = is_array($stair)
                    && is_string($stair['linkedLevelId'] ?? null)
                    ? trim($stair['linkedLevelId'])
                    : '';
                return $linkedLevelId === '' || !isset($hiddenLevelIds[$linkedLevelId]);
            }
        ));
    }
    $sceneConfig['mapLevels'] = $mapLevels;

    if (is_array($sceneConfig['fogOfWar']['byLevel'] ?? null)) {
        foreach (array_keys($hiddenLevelIds) as $hiddenLevelId) {
            unset($sceneConfig['fogOfWar']['byLevel'][$hiddenLevelId]);
        }
    }
    foreach (($sceneConfig['userLevelState'] ?? []) as $userId => $entry) {
        $levelId = is_array($entry) && is_string($entry['levelId'] ?? null)
            ? trim($entry['levelId'])
            : '';
        if ($levelId !== '' && isset($hiddenLevelIds[$levelId])) {
            unset($sceneConfig['userLevelState'][$userId]);
        }
    }
    return $sceneConfig;
}

/** `$move` is the move's payload: a player's push by hand of a creature not theirs is allowed (playerMayPushPlacement). */
function vttSyncV2CanMovePlacement(
    array $auth,
    string $sceneId,
    string $placementId,
    array $placement,
    array $move = []
): bool {
    if (($auth['isGM'] ?? false) === true) {
        return true;
    }
    if (vttSyncV2PlacementHidden($placement)) {
        return false;
    }
    return vttSyncV2Store()->playerMayMovePlacement($placement)
        || vttSyncV2Store()->playerMayPushPlacement($placement, $move['movementKind'] ?? null, $move['forcedDestination'] ?? null, $move['undoRevision'] ?? null);
}

/** Shared player projection. Null means unavailable; never disclose a hidden ID. */
function vttSyncV2ViewerPcAssociations(array $snapshot, array $auth, ?array $sceneIds = null): array
{
    $state = $snapshot['state'] ?? [];
    $sceneIds ??= array_unique([...array_keys($state['sceneConfig'] ?? []), ...array_keys($state['placements'] ?? [])]);
    $result = [];
    foreach ($sceneIds as $sceneId) {
        $placements = $state['placements'][$sceneId] ?? [];
        $result[$sceneId] = [];
        foreach (PlayerRoster::playerIds() as $userId) {
            $id = vttSyncV2Store()->resolvePcPlacementIdForUser($placements, $userId);
            if ($id !== null && vttSyncV2PlacementHiddenForPlayer($placements[$id], $state['sceneConfig'][$sceneId] ?? [])) $id = null;
            $result[$sceneId][$userId] = $id;
        }
    }
    return $result;
}

/** A read-only projection, never a session impersonation or presence update. */
function vttSyncV2BuildPlayerPreview(array $snapshot, string $userId): array
{
    $userId = strtolower(trim($userId));
    if (!in_array($userId, PlayerRoster::playerIds(), true)) {
        throw new InvalidArgumentException('Choose a configured player.');
    }
    return [
        'userId' => $userId,
        'readOnly' => true,
        'snapshot' => vttSyncV2ProjectSnapshotForUser($snapshot, ['user'=>$userId, 'isGM'=>false]),
    ];
}

function vttSyncV2ProjectSnapshotForUser(array $snapshot, array $auth): array
{
    if (!isset($snapshot['state']) || !is_array($snapshot['state'])) {
        $snapshot['state'] = [];
    }
    $canonical = $snapshot['state']['placements'] ?? [];
    if (!($auth['isGM'] ?? false)) {
        foreach (vttSyncV2ViewerPcAssociations($snapshot, $auth) as $sceneId => $id) {
            $snapshot['state']['sceneConfig'][$sceneId]['pcTokenAssociations'] = $id;
            foreach ($snapshot['state']['sceneConfig'][$sceneId]['userLevelState'] ?? [] as $userId => $entry) {
                $tokenId = $entry['tokenId'] ?? null;
                if ($tokenId !== null && (!isset($canonical[$sceneId][$tokenId]) || vttSyncV2PlacementHiddenForPlayer($canonical[$sceneId][$tokenId], $snapshot['state']['sceneConfig'][$sceneId]))) {
                    unset($snapshot['state']['sceneConfig'][$sceneId]['userLevelState'][$userId]['tokenId']);
                }
            }
        }
    }
    $sceneConfig = is_array($snapshot['state']['sceneConfig'] ?? null)
        ? $snapshot['state']['sceneConfig']
        : [];
    $projected = [];
    foreach ($canonical as $sceneId => $placements) {
        if (!is_string($sceneId) || !is_array($placements)) {
            continue;
        }
        foreach ($placements as $placementId => $placement) {
            if (
                !is_string($placementId)
                || !is_array($placement)
                || (
                    !($auth['isGM'] ?? false)
                    && vttSyncV2PlacementHiddenForPlayer(
                        $placement,
                        is_array($sceneConfig[$sceneId] ?? null) ? $sceneConfig[$sceneId] : []
                    )
                )
            ) {
                continue;
            }
            $projected[$sceneId][$placementId] = ($auth['isGM'] ?? false)
                ? $placement
                : sanitizePlacementForPlayerView($placement);
        }
    }
    $snapshot['state']['placements'] = $projected;
    unset($snapshot['state']['claims']);
    $requestedTests = is_array($snapshot['state']['requestedTests'] ?? null)
        ? $snapshot['state']['requestedTests']
        : [];
    $projectedTests = [];
    foreach ($requestedTests as $requestId => $request) {
        if (!is_string($requestId) || !is_array($request)) {
            continue;
        }
        $projectedRequest = vttSyncV2ProjectRequestedTestRecordForUser($request, $auth);
        if ($projectedRequest !== null) {
            $projectedTests[$requestId] = $projectedRequest;
        }
    }
    $snapshot['state']['requestedTests'] = $projectedTests;
    if (!($auth['isGM'] ?? false)) {
        foreach (['drawings', 'templates'] as $domain) {
            foreach (($snapshot['state'][$domain] ?? []) as $sceneId => $entries) {
                $hiddenLevels = vttSyncV2HiddenMapLevelIds($sceneConfig[$sceneId] ?? []);
                foreach ($entries as $id => $entry) {
                    if (isset($hiddenLevels[$entry['levelId'] ?? 'level-0'])) {
                        unset($snapshot['state'][$domain][$sceneId][$id]);
                    } elseif ($domain === 'templates' && is_array($entry)) {
                        // What it takes to break a summoned wall is the GM's to know.
                        $snapshot['state'][$domain][$sceneId][$id] = WallCubes::forPlayer($entry);
                    }
                }
            }
        }
        foreach ($sceneConfig as $sceneId => $config) {
            if (is_string($sceneId) && is_array($config)) {
                $snapshot['state']['sceneConfig'][$sceneId] =
                    vttSyncV2ProjectSceneConfigForPlayer($config);
            }
        }
        foreach (($snapshot['state']['combat'] ?? []) as $sceneId => $combat) {
            if (!is_array($combat)) {
                continue;
            }
            $placements = array_values($projected[$sceneId] ?? []);
            $snapshot['state']['combat'][$sceneId] = sanitizeCombatStateForPlayerView(
                $combat,
                $placements
            );
        }
        $routing = is_array($snapshot['state']['routing'] ?? null)
            ? $snapshot['state']['routing']
            : [];
        if (!empty($routing['playerMapDisabled'])) {
            $routing['activeSceneId'] = null;
            $routing['mapUrl'] = null;
            $routing['thumbnailUrl'] = null;
        } else {
            if (is_string($routing['playerActiveSceneId'] ?? null)) {
                $routing['activeSceneId'] = $routing['playerActiveSceneId'];
            }
            if (is_string($routing['playerMapUrl'] ?? null)) {
                $routing['mapUrl'] = $routing['playerMapUrl'];
            }
            if (is_string($routing['playerThumbnailUrl'] ?? null)) {
                $routing['thumbnailUrl'] = $routing['playerThumbnailUrl'];
            }
        }
        unset(
            $routing['playerMapDisabled'],
            $routing['playerActiveSceneId'],
            $routing['playerMapUrl'],
            $routing['playerThumbnailUrl']
        );
        $snapshot['state']['routing'] = $routing;
    }
    return $snapshot;
}

// ---- a page only needs the scene it is showing ---------------------------------------------------------------
// Brandon, October 13, 2026, on every map page downloading every scene: "it only needs the scene that they're on.
// It doesn't need the rest." Four fifths of a snapshot is one thing: every scene's design (ground heights, walls,
// zones, what has been explored). A page that asks with ?designs= is sent that for one scene only, and fetches
// another scene's (scene-design.php) when it comes to show it. Everything light is still sent for every scene:
// tokens, floors, fights, drawings. A page that does not ask is answered exactly as before, so a page still open
// from before a deploy goes on working. Nothing here changes what is stored or what a command does.

/**
 * Which scene's design a page asked to be sent whole: "own" (the scene this viewer is shown) or a scene id.
 * Null when the page asked the old way.
 */
function vttSyncV2DesignsAsked(): ?string
{
    $asked = $_GET['designs'] ?? null;
    if ($asked === null || $asked === '') {
        return null;
    }
    if (!is_string($asked) || ($asked !== 'own' && preg_match('/^[A-Za-z0-9_-]{1,120}$/D', $asked) !== 1)) {
        vttSyncV2Respond(422, [
            'success' => false,
            'error' => 'designs must be "own" or a scene id.',
        ]);
    }
    return $asked;
}

/**
 * A snapshot ALREADY made for its viewer (vttSyncV2ProjectSnapshotForUser), with every scene's design but one
 * left out. `designs.scene` names the scene whose design is in it (null: none); `designs.held` lists each scene
 * whose design was left out, with the version of each of its parts, so a page knows a design exists that it has
 * not been sent. Nothing else in the snapshot is touched. With $asked null the snapshot is returned as it came.
 */
function vttSyncV2ScopeDesigns(array $snapshot, ?string $asked): array
{
    if ($asked === null) {
        return $snapshot;
    }
    $scene = $asked === 'own' ? ($snapshot['state']['routing']['activeSceneId'] ?? null) : $asked;
    if (!is_string($scene) || $scene === '') {
        $scene = null;
    }
    $held = [];
    $configs = $snapshot['state']['sceneConfig'] ?? [];
    foreach (is_array($configs) ? $configs : [] as $sceneId => $config) {
        if ((string) $sceneId === $scene || !is_array($config) || !array_key_exists('environment', $config)) {
            continue;
        }
        $versions = [];
        foreach (is_array($config['environment']) ? $config['environment'] : [] as $part => $entry) {
            $versions[(string) $part] = is_array($entry) ? max(0, (int) ($entry['revision'] ?? 0)) : 0;
        }
        unset($snapshot['state']['sceneConfig'][$sceneId]['environment']);
        $held[(string) $sceneId] = (object) $versions;
    }
    $snapshot['designs'] = ['scene' => $scene, 'held' => (object) $held];
    return $snapshot;
}

/**
 * One scene's design out of a snapshot already made for its viewer: exactly what vttSyncV2ScopeDesigns left out
 * for that scene, so that a page which puts it back has what the whole snapshot would have given it.
 * @return array{sceneId:string, revision:int, configRevision:?int, hasDesign:bool, environment:mixed}
 */
function vttSyncV2SceneDesign(array $snapshot, string $sceneId): array
{
    $config = $snapshot['state']['sceneConfig'][$sceneId] ?? null;
    $has = is_array($config) && array_key_exists('environment', $config);
    return [
        'sceneId' => $sceneId,
        'revision' => max(0, (int) ($snapshot['revision'] ?? 0)),
        'configRevision' => is_array($config) && isset($config['_revision']) ? (int) $config['_revision'] : null,
        'hasDesign' => $has,
        'environment' => $has ? $config['environment'] : null,
    ];
}

function vttSyncV2ProjectRecoveryForUser(array $recovery, array $auth): array
{
    if (($recovery['mode'] ?? '') === 'snapshot' && is_array($recovery['snapshot'] ?? null)) {
        $recovery['snapshot'] = vttSyncV2ProjectSnapshotForUser($recovery['snapshot'], $auth);
        return $recovery;
    }
    if (!is_array($recovery['events'] ?? null)) {
        return $recovery;
    }
    foreach ($recovery['events'] as $index => $event) {
        if (!is_array($event)) {
            continue;
        }
        $recovery['events'][$index] = vttSyncV2ProjectEventForUser($event, $auth);
    }
    return $recovery;
}

function vttSyncV2RedactedEvent(array $event): array
{
    return [
        'revision' => $event['revision'],
        'operationId' => $event['operationId'],
        'type' => 'sync.redacted',
        'actorId' => null,
        'sceneId' => null,
        'entityId' => null,
        'entityRevision' => null,
        'payload' => [],
        'serverTime' => $event['serverTime'] ?? null,
    ];
}

function vttSyncV2ProjectEventForUser(array $event, array $auth): array
{
    if (($event['type'] ?? '') === 'ping.added' && ($event['payload']['ping']['type'] ?? '') === 'miniEffect') {
        // Compute elapsed time on one clock, including on a fallback poll. Old
        // cues advance the revision without replaying an expired animation.
        $age = max(0, (int) floor(microtime(true) * 1000) - (int) ($event['serverTime'] ?? 0));
        if ($age >= 20000) return vttSyncV2RedactedEvent($event);
        $event['payload']['ping']['ageMs'] = $age;
        if (empty($auth['isGM'])) {
            $state = vttSyncV2Store()->getSnapshot()['state'];
            $scene = $event['sceneId'];
            $routing = $state['routing'] ?? [];
            $source = $state['placements'][$scene][$event['payload']['ping']['sourceId']] ?? null;
            if (!empty($routing['playerMapDisabled'])
                || ($routing['playerActiveSceneId'] ?? $routing['activeSceneId'] ?? null) !== $scene
                || !is_array($source)
                || vttSyncV2PlacementHiddenForPlayer($source, $state['sceneConfig'][$scene] ?? [])) {
                return vttSyncV2RedactedEvent($event);
            }
            $event['actorId'] = null;
        }
        return $event;
    }
    if (($auth['isGM'] ?? false) === true) {
        return $event;
    }
    // An undo that took back someone else's action tells that person: a player is sent only their own part of it.
    if (is_array($event['payload']['undoNotice']['touched'] ?? null)) {
        $mine = strtolower(trim((string) ($auth['user'] ?? '')));
        $event['payload']['undoNotice']['touched'] = array_intersect_key($event['payload']['undoNotice']['touched'], [$mine => true]);
        if ($event['payload']['undoNotice']['touched'] === []) unset($event['payload']['undoNotice']);
    }
    // Full movement evidence stays server-side; a batch may include hidden tokens.
    unset($event['payload']['zoneEntryReceipt'], $event['payload']['zoneEntryReceipts'], $event['payload']['groupUndoAnchor']);
    $type = (string) ($event['type'] ?? '');
    if(isset($event['payload']['environment']))$event['payload']['environment']=SceneEnvironment::project($event['payload']['environment']);
    if($type==='environment.changed' && ($event['payload']['field']??'')==='walls'){
        $safe=SceneEnvironment::project(['walls'=>$event['payload']['entry']]);$event['payload']['entry']=$safe['walls'];
    }
    if($type==='environment.changed' && ($event['payload']['field']??'')==='zones'){
        $safe=SceneEnvironment::project(['zones'=>$event['payload']['entry']]);$event['payload']['entry']=$safe['zones'];
    }
    if($type==='environment.portalChanged'){
        $safe=SceneEnvironment::project(['walls'=>['value'=>['segments'=>[$event['payload']['segment']]]]]);
        $event['payload']['segment']=$safe['walls']['value']['segments'][0];
    }
    if (in_array($type, ['scene.installed','scene.layoutRestored'], true)) {
        $sceneId = $event['sceneId'];
        $state = [];
        foreach ($event['payload']['domains'] ?? [] as $domain=>$entries) $state[$domain][$sceneId] = $entries;
        $projected = vttSyncV2ProjectSnapshotForUser(['revision'=>$event['revision'],'state'=>$state], $auth);
        $domains = [];
        foreach (['placements','sceneConfig','drawings','templates'] as $domain) $domains[$domain] = $projected['state'][$domain][$sceneId] ?? [];
        $event['payload'] = ['domains'=>$domains];
        return $event;
    }
    if (in_array($type, ['placement.batchApplied', 'levels.replaced'], true)) {
        $sceneIds = array_values(array_unique(array_filter([
            $event['sceneId'] ?? null, ...array_column($event['payload']['mutations'] ?? [], 'sceneId'),
        ], 'is_string')));
        $event['payload']['viewerPcAssociations'] = vttSyncV2ViewerPcAssociations(vttSyncV2Store()->getSnapshot(), $auth, $sceneIds);
    }
    if ($type === 'requestedTest.changed') {
        return vttSyncV2ProjectRequestedTestEventForUser($event, $auth);
    }
    if ($type === 'placement.batchApplied') {
        return vttSyncV2ProjectPlacementEventForUser($event, $auth);
    }
    if ($type === 'combat.transitioned') {
        return vttSyncV2ProjectCombatEventForUser($event, $auth);
    }
    if (in_array($type, ['scene.activated', 'routing.changed'], true)) {
        return vttSyncV2ProjectBoardEventForUser($event, $auth);
    }
    if (in_array($type, ['drawing.updated', 'template.updated'], true)) {
        $snapshot = vttSyncV2Store()->getSnapshot();
        $config = $snapshot['state']['sceneConfig'][$event['sceneId']] ?? [];
        $hiddenLevels = vttSyncV2HiddenMapLevelIds(is_array($config) ? $config : []);
        $key = $type === 'drawing.updated' ? 'drawing' : 'template';
        if (isset($hiddenLevels[$event['payload'][$key]['levelId'] ?? 'level-0'])) {
            return vttSyncV2RedactedEvent($event);
        }
        if ($key === 'template' && is_array($event['payload']['template'] ?? null)) $event['payload']['template'] = WallCubes::forPlayer($event['payload']['template']);
    }
    if ($type === 'levels.replaced' && is_array($event['payload']['mapLevels'] ?? null)) {
        foreach (($event['payload']['visibilityChanges'] ?? []) as $visibility) {
            foreach (($visibility['placements'] ?? []) as $id => $placement) {
                if (vttSyncV2PlacementHidden($placement)) continue;
                $mutation = ['kind'=>$visibility['hidden'] ? 'remove' : 'upsert', 'sceneId'=>$event['sceneId'],
                    'placementId'=>(string) $id, 'entityRevision'=>(int) ($placement['_entityRevision'] ?? 0),
                    'projectionOnly'=>true, 'playerVisible'=>true, 'changedFields'=>['*']];
                if (!$visibility['hidden']) $mutation['placement'] = $placement;
                $event['payload']['mutations'][] = $mutation;
            }
            foreach (['drawings', 'templates'] as $domain) {
                foreach (($visibility[$domain] ?? []) as $id => $entry) {
                    if ($visibility['hidden']) $event['payload']['removedContent'][] = ['domain'=>$domain, 'id'=>(string) $id, 'playerVisible'=>true];
                    else $event['payload']['revealedContent'][] = ['domain'=>$domain, 'id'=>(string) $id, 'entry'=>$domain === 'templates' && is_array($entry) ? WallCubes::forPlayer($entry) : $entry];
                }
            }
        }
        unset($event['payload']['visibilityChanges']);
        if (isset($event['payload']['mutations'])) $event = vttSyncV2ProjectPlacementEventForUser($event, $auth);
        $projected = vttSyncV2ProjectSceneConfigForPlayer($event['payload']);
        if (isset($event['payload']['removedContent'])) {
            $event['payload']['removedContent'] = array_values(array_map(static function ($entry) {
                unset($entry['playerVisible']); return $entry;
            }, array_filter($event['payload']['removedContent'], static fn($entry) => ($entry['playerVisible'] ?? false) === true)));
        }
        if (isset($event['payload']['fogOfWar'])) $event['payload']['fogOfWar'] = $projected['fogOfWar'] ?? [];
        $event['payload']['mapLevels'] = $projected['mapLevels'];
        if (isset($event['payload']['userLevelState'])) {
            $event['payload']['userLevelState'] = $projected['userLevelState'] ?? [];
        }
    }
    if ($type === 'fog.replaced' && is_array($event['payload']['fogOfWar'] ?? null)) {
        $snapshot = vttSyncV2Store()->getSnapshot();
        $sceneConfig = $snapshot['state']['sceneConfig'][$event['sceneId']] ?? [];
        $projectedConfig = vttSyncV2ProjectSceneConfigForPlayer(
            is_array($sceneConfig) ? $sceneConfig : []
        );
        $event['payload']['fogOfWar'] = is_array($projectedConfig['fogOfWar'] ?? null)
            ? $projectedConfig['fogOfWar']
            : [];
    }
    if (in_array($type, ['level.userChanged', 'level.activated'], true)) {
        $snapshot = vttSyncV2Store()->getSnapshot();
        $sceneConfig = $snapshot['state']['sceneConfig'][$event['sceneId']] ?? [];
        $hiddenLevelIds = vttSyncV2HiddenMapLevelIds(
            is_array($sceneConfig) ? $sceneConfig : []
        );
        $levelId = $type === 'level.userChanged'
            ? ($event['payload']['entry']['levelId'] ?? null)
            : ($event['payload']['levelId'] ?? null);
        $levelId = is_string($levelId) ? trim($levelId) : '';
        if ($levelId !== '' && isset($hiddenLevelIds[$levelId])) {
            return vttSyncV2RedactedEvent($event);
        }
        if ($type === 'level.activated') {
            $projectedConfig = vttSyncV2ProjectSceneConfigForPlayer(
                is_array($sceneConfig) ? $sceneConfig : []
            );
            $event['payload']['userLevelState'] =
                $projectedConfig['userLevelState'] ?? [];
        }
    }
    if ($type === 'token.moved') {
        $snapshot = vttSyncV2Store()->getSnapshot();
        $placement = $snapshot['state']['placements'][$event['sceneId']][$event['entityId']] ?? null;
        $sceneConfig = $snapshot['state']['sceneConfig'][$event['sceneId']] ?? [];
        if (
            !is_array($placement)
            || vttSyncV2PlacementHiddenForPlayer(
                $placement,
                is_array($sceneConfig) ? $sceneConfig : []
            )
        ) {
            return vttSyncV2RedactedEvent($event);
        }
    }
    $event['actorId'] = null;
    return $event;
}

function vttSyncV2ProjectRequestedTestRecordForUser(array $request, array $auth): ?array
{
    if (($auth['isGM'] ?? false) === true) {
        return $request;
    }
    $userId = strtolower(trim((string) ($auth['user'] ?? '')));
    if ($userId === '') {
        return null;
    }
    $initiatorId = strtolower(trim((string) ($request['initiatorId'] ?? '')));
    $recipientId = strtolower(trim((string) ($request['recipientId'] ?? '')));
    if ($userId !== $initiatorId && $userId !== $recipientId) {
        return null;
    }
    if ($userId !== $initiatorId) {
        unset($request['continuation'], $request['resourceReservation']);
    }
    return $request;
}

function vttSyncV2ProjectRequestedTestEventForUser(array $event, array $auth): array
{
    if (($auth['isGM'] ?? false) === true) {
        return $event;
    }
    $userId = strtolower(trim((string) ($auth['user'] ?? '')));
    $visibleTo = array_map(
        static fn ($value): string => strtolower(trim((string) $value)),
        is_array($event['payload']['visibleTo'] ?? null) ? $event['payload']['visibleTo'] : []
    );
    // No user at all: this is the copy for the channel every player shares. It is blanked, as it must be, but it
    // says "ask": one of the players has more to hear, and only the server can tell each of them which. A page
    // that took the blank as the whole of it never asked, and a test sent to a player never reached him while
    // live push was on (the page had already moved past the event when its own copy could have been fetched).
    if ($userId === '') {
        return [...vttSyncV2RedactedEvent($event), 'payload' => ['ask' => true]];
    }
    if (!in_array($userId, $visibleTo, true)) {
        return vttSyncV2RedactedEvent($event);
    }
    $request = is_array($event['payload']['request'] ?? null)
        ? $event['payload']['request']
        : null;
    $projected = $request === null
        ? null
        : vttSyncV2ProjectRequestedTestRecordForUser($request, $auth);
    $projectedRequests = [];
    foreach (is_array($event['payload']['requests'] ?? null) ? $event['payload']['requests'] : [] as $id => $batchRequest) {
        if (!is_array($batchRequest)) continue;
        $visible = vttSyncV2ProjectRequestedTestRecordForUser($batchRequest, $auth);
        if ($visible !== null) $projectedRequests[$id] = $visible;
    }
    if ($projected === null && $projectedRequests !== []) {
        $projected = reset($projectedRequests);
    }
    if ($projected === null) {
        $event['payload'] = [
            'requestId' => $event['payload']['requestId'] ?? $event['entityId'] ?? null,
            'request' => null,
            'removed' => true,
        ];
    } else {
        $event['payload']['request'] = $projected;
        $event['payload']['requests'] = $projectedRequests;
        unset($event['payload']['visibleTo']);
    }
    $event['actorId'] = null;
    return $event;
}

function vttSyncV2ProjectBoardEventForUser(array $event, array $auth): array
{
    if (($auth['isGM'] ?? false) === true) {
        return $event;
    }
    if (!in_array(($event['type'] ?? ''), ['scene.activated', 'routing.changed'], true)) {
        $event['actorId'] = null;
        return $event;
    }
    $snapshot = vttSyncV2ProjectSnapshotForUser(vttSyncV2Store()->getSnapshot(), $auth);
    $routing = $snapshot['state']['routing'] ?? [];
    $event['sceneId'] = is_string($routing['activeSceneId'] ?? null)
        ? $routing['activeSceneId']
        : null;
    if (($event['type'] ?? '') === 'scene.activated' && $event['sceneId'] === null) {
        $event['type'] = 'routing.changed';
    }
    $event['payload'] = ['routing' => $routing];
    $event['actorId'] = null;
    return $event;
}

function vttSyncV2ProjectCombatEventForUser(array $event, array $auth): array
{
    if (($auth['isGM'] ?? false) === true) {
        return $event;
    }
    $sceneId = (string) ($event['sceneId'] ?? '');
    $combat = $event['payload']['combat'] ?? null;
    if (!is_array($combat)) {
        $event['actorId'] = null;
        return $event;
    }
    $snapshot = vttSyncV2Store()->getSnapshot();
    $sceneConfig = $snapshot['state']['sceneConfig'][$sceneId] ?? [];
    $placements = array_values(array_filter(
        $snapshot['state']['placements'][$sceneId] ?? [],
        static function ($placement) use ($sceneConfig): bool {
            return is_array($placement)
                && !vttSyncV2PlacementHiddenForPlayer(
                    $placement,
                    is_array($sceneConfig) ? $sceneConfig : []
                );
        }
    ));
    $event['payload']['combat'] = sanitizeCombatStateForPlayerView($combat, $placements);
    $visibleIds = [];
    foreach ($placements as $placement) {
        if (
            is_array($placement)
            && !vttSyncV2PlacementHidden($placement)
            && is_string($placement['id'] ?? null)
            && trim($placement['id']) !== ''
        ) {
            $visibleIds[trim($placement['id'])] = true;
        }
    }
    if (is_array($event['payload']['transition'] ?? null)) {
        foreach (['combatantId', 'previousCombatantId'] as $field) {
            $id = $event['payload']['transition'][$field] ?? null;
            if (is_string($id) && trim($id) !== '' && !isset($visibleIds[trim($id)])) {
                $event['payload']['transition'][$field] = '__hidden_enemy__';
                if ($field === 'combatantId') {
                    unset($event['payload']['transition']['turnStartResourceRecipientId']);
                }
            }
        }
    }
    $event['actorId'] = null;
    return $event;
}

function vttSyncV2CombatEventIsPublicSafe(array $event): bool
{
    $projected = vttSyncV2ProjectCombatEventForUser($event, ['isGM' => false]);
    return ($projected['payload']['combat'] ?? null) === ($event['payload']['combat'] ?? null)
        && ($projected['payload']['transition'] ?? null) === ($event['payload']['transition'] ?? null);
}

function vttSyncV2ProjectPlacementEventForUser(array $event, array $auth): array
{
    if (($auth['isGM'] ?? false) === true) {
        return $event;
    }
    unset($event['payload']['sheetStaminaBefore']);
    $snapshot = vttSyncV2Store()->getSnapshot();
    $projected = [];
    foreach (($event['payload']['mutations'] ?? []) as $mutation) {
        if (!is_array($mutation)) {
            continue;
        }
        if (($mutation['kind'] ?? '') === 'upsert') {
            $placement = $mutation['placement'] ?? null;
            $sceneId = is_string($mutation['sceneId'] ?? null)
                ? $mutation['sceneId']
                : '';
            $sceneConfig = $snapshot['state']['sceneConfig'][$sceneId] ?? [];
            if (
                !is_array($placement)
                || vttSyncV2PlacementHiddenForPlayer(
                    $placement,
                    is_array($sceneConfig) ? $sceneConfig : []
                )
            ) {
                if (($mutation['wasPlayerVisible'] ?? false) === true) {
                    $projected[] = [
                        'kind' => 'remove',
                        'sceneId' => $mutation['sceneId'] ?? null,
                        'placementId' => $mutation['placementId'] ?? null,
                        'entityRevision' => $mutation['entityRevision'] ?? null,
                    ];
                }
                continue;
            }
            $mutation['placement'] = sanitizePlacementForPlayerView($placement);
        } elseif (
            ($mutation['kind'] ?? '') === 'remove'
            && ($mutation['playerVisible'] ?? false) !== true
        ) {
            continue;
        }
        unset($mutation['playerVisible'], $mutation['wasPlayerVisible']);
        $projected[] = $mutation;
    }
    $event['payload']['mutations'] = $projected;
    $projectedUserLevels = [];
    foreach (($event['payload']['userLevelMutations'] ?? []) as $mutation) {
        if (!is_array($mutation)) {
            continue;
        }
        $sceneId = is_string($mutation['sceneId'] ?? null)
            ? trim($mutation['sceneId'])
            : '';
        $levelId = is_string($mutation['entry']['levelId'] ?? null)
            ? trim($mutation['entry']['levelId'])
            : '';
        $sceneConfig = $snapshot['state']['sceneConfig'][$sceneId] ?? [];
        if (
            $sceneId === ''
            || $levelId === ''
            || isset(vttSyncV2HiddenMapLevelIds(
                is_array($sceneConfig) ? $sceneConfig : []
            )[$levelId])
        ) {
            continue;
        }
        $projectedUserLevels[] = $mutation;
    }
    $event['payload']['userLevelMutations'] = $projectedUserLevels;
    $event['actorId'] = null;
    return $event;
}

function vttSyncV2PlacementEventIsPublicSafe(array $event): bool
{
    foreach (($event['payload']['mutations'] ?? []) as $mutation) {
        if (!is_array($mutation) || ($mutation['kind'] ?? '') !== 'upsert') {
            return false;
        }
        $placement = $mutation['placement'] ?? null;
        if (
            !is_array($placement)
            || vttSyncV2PlacementHidden($placement)
            || sanitizePlacementForPlayerView($placement) !== $placement
        ) {
            return false;
        }
    }
    if (($event['payload']['userLevelMutations'] ?? []) !== []) {
        return false;
    }
    return true;
}

/** Where the one store of a request is kept. (Apart from vttSyncV2Store so that vttSyncV2ForgetStore can reach it.) */
function &vttSyncV2StoreHolder(): ?SyncV2Store
{
    static $store = null;
    return $store;
}

/**
 * Lets go of the store, which closes its database file. For tests: on Windows a test cannot remove its temporary
 * database while this is held, and they were being left behind in the temporary folder. A request never calls it.
 */
function vttSyncV2ForgetStore(): void
{
    $store = &vttSyncV2StoreHolder();
    $store = null;
}

function vttSyncV2Store(): SyncV2Store
{
    $store = &vttSyncV2StoreHolder();
    if ($store instanceof SyncV2Store) {
        return $store;
    }
    $config = vttSyncV2Config();
    $configuredPath = getenv('VTT_SYNC_V2_DATABASE');
    $databasePath = is_string($configuredPath) && trim($configuredPath) !== ''
        ? trim($configuredPath)
        : (__DIR__ . '/../../storage/sync-v2.sqlite');

    $store = new SyncV2Store(
        $databasePath,
        (string) ($config['world_id'] ?? 'default'),
        (int) ($config['event_retention'] ?? 1000),
        (int) ($config['snapshot_interval'] ?? 100),
        (int) ($config['snapshot_retention'] ?? 20),
        (int) ($config['operation_retention'] ?? 5000)
    );
    return $store;
}

function vttSyncV2HandleFailure(Throwable $error): void
{
    if ($error instanceof InvalidArgumentException) {
        vttSyncV2Respond(422, [
            'success' => false,
            'error' => $error->getMessage(),
        ]);
    }

    error_log('[VTT Sync V2] ' . $error->getMessage());
    $sqliteUnavailable = str_contains($error->getMessage(), 'PDO SQLite');
    vttSyncV2Respond($sqliteUnavailable ? 503 : 500, [
        'success' => false,
        'error' => $sqliteUnavailable
            ? 'Sync V2 storage is unavailable on this server.'
            : 'Unexpected Sync V2 server error.',
    ]);
}
