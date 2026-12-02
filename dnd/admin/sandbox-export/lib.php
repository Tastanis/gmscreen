<?php
declare(strict_types=1);

// Standalone: never bootstrap the application, initialize storage, or impersonate a player.
function sandboxPath(string $path): string
{
    if ($path === '' || preg_match('/[\\\\:\x00-\x1f]/', $path)) {
        throw new RuntimeException('Invalid path.');
    }
    foreach (explode('/', $path) as $part) {
        if ($part === '' || $part === '.' || $part === '..' || str_starts_with($part, '.')) {
            throw new RuntimeException('Invalid path.');
        }
    }
    return $path;
}

function sandboxJson($value): string
{
    return json_encode($value, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
}

function sandboxPolicy(string $path): string
{
    $parts = explode('/', strtolower($path));
    $name = end($parts);
    if ($name === 'error_log' || $name === 'license' || $path === 'dnd/v1' || str_ends_with($name, '.example')) return 'excluded:non-runtime';
    foreach ($parts as $part) {
        if (str_starts_with($part, '.') || in_array($part, ['backups', 'backup', 'logs', 'sessions', 'node_modules', 'tests', '__tests__', 'tools', 'ai-reference', 'docs'], true)) {
            return 'excluded:non-runtime';
        }
    }
    if (preg_match('/^sess_[a-zA-Z0-9,-]+$/D', $name)) return 'excluded:session';
    if (str_ends_with($name, '.old')) return 'excluded:non-runtime';
    if (str_contains($path, '/admin/')) return 'excluded:administration';
    if (preg_match('/(?:secret|credential|password|config\.local|\.env|\/private\/)/i', $path)) return 'excluded:private';
    if (preg_match('/(?:\.lock|\.log|\.tmp|\.part|-wal|-shm|-journal)$/i', $name)) return 'excluded:transient';
    if (preg_match('/(?:backup|_log\.)/i', $name)) return 'excluded:non-runtime';
    // The dated copy the store writes beside the database before it changes layout (SyncV2Layout). A safety copy,
    // not part of the running site: never listed, checksummed or downloaded.
    if (str_contains($name, '.before-split-')) return 'excluded:non-runtime';
    // What the site makes for itself and makes again when it is gone: the board's unpacked design parts
    // (SyncV2CompiledParts: generated .php files, their .ok markers, "losses" and "off") and the ability catalog cut
    // up for quick reading (AbilityCatalog: a .dat file and its index). Neither is the site's code or its data. They
    // stopped the pull on December 2, 2026: the markers were kinds of file nobody had looked at, and the generated
    // .php files were listed as the site's code, which no copy of the code can ever match.
    if (in_array('compiled-parts', $parts, true) || in_array('catalog_cache', $parts, true)) return 'excluded:transient';
    $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    if (in_array($ext, ['md', 'map'], true)) return 'excluded:documentation';
    // The Strixhaven 3D map's texture decoder and its packed terrain: files the map needs to run, of kinds not taken
    // anywhere else. Named exactly, so another .wasm or .gz somewhere else is still looked at before it is taken.
    if ($path === 'dnd/strixhaven/map3d/lib/three/examples/jsm/libs/basis/basis_transcoder.wasm'
        || (str_starts_with($path, 'dnd/strixhaven/map3d/terrain/') && str_ends_with($name, '.bin.gz'))) return 'file';
    // Licence and notice files beside bundled libraries (board3d/lib/THREE-LICENSE has no extension) are documentation too.
    if (preg_match('/^(?:[A-Za-z0-9_.-]*[-_.])?(?:LICEN[CS]E|NOTICE|COPYING)(?:\.txt)?$/i', $name)) return 'excluded:documentation';
    if (in_array($ext, ['php', 'js', 'mjs', 'css', 'html', 'htm'], true)) return 'code';
    if (in_array($ext, ['sqlite', 'sqlite3', 'db'], true)) return 'sqlite';
    if (in_array($ext, ['json', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif', 'ico', 'pdf', 'mp3', 'ogg', 'wav', 'mp4', 'webm', 'woff', 'woff2', 'ttf', 'glb', 'gltf', 'bin', 'dam'], true)) return 'file';
    return 'unreviewed';
}

/** Server-controlled mounts only. Never accept a filesystem root from a request. */
function sandboxRoots(string $dndRoot, array $config): array
{
    $roots = ['dnd' => $dndRoot];
    foreach (($config['extra_dnd_roots'] ?? []) as $mount => $absolute) {
        sandboxPath((string)$mount);
        if (!str_starts_with($mount, 'dnd/') || !is_string($absolute)) throw new RuntimeException('Invalid D&D mount.');
        $roots[$mount] = $absolute;
    }
    return $roots;
}

function sandboxInventory(array $roots): array
{
    $files = []; $excluded = []; $unreviewed = [];
    foreach ($roots as $mount => $root) {
        if (!is_dir($root) || is_link($root)) throw new RuntimeException('A configured root is unavailable.');
        $root = realpath($root);
        $walk = function (string $directory, string $prefix) use (&$walk, &$files, &$excluded, &$unreviewed, $root): void {
            $entries = scandir($directory);
            if ($entries === false) throw new RuntimeException('A directory cannot be read.');
            foreach ($entries as $entry) {
                if ($entry === '.' || $entry === '..') continue;
                $absolute = $directory . DIRECTORY_SEPARATOR . $entry;
                $relative = $prefix . '/' . $entry;
                if (is_link($absolute)) { $unreviewed[] = ['path'=>$relative, 'reason'=>'symbolic-link']; continue; }
                $kind = sandboxPolicy($relative);
                if (str_starts_with($kind, 'excluded:')) { $excluded[] = ['path'=>$relative, 'reason'=>$kind]; continue; }
                if (is_dir($absolute)) { $walk($absolute, $relative); continue; }
                sandboxPath($relative);
                if (!is_file($absolute) || !is_readable($absolute)) throw new RuntimeException('A file cannot be read.');
                if ($kind === 'unreviewed') { $unreviewed[] = ['path'=>$relative, 'reason'=>'unknown-file-type']; continue; }
                if (isset($files[$relative])) throw new RuntimeException('Overlapping mounts.');
                $files[$relative] = ['absolute'=>$absolute, 'kind'=>$kind];
            }
        };
        $walk($root, $mount);
    }
    ksort($files, SORT_STRING);
    return ['files'=>$files, 'excluded'=>$excluded, 'unreviewed'=>$unreviewed];
}

/** A request that asks for more than one answer may carry. Answered 413 with its message. */
final class SandboxTooMuch extends RuntimeException
{
}

const SANDBOX_CHECKSUM_PATHS = 200;
const SANDBOX_CHECKSUM_BYTES = 300 * 1048576;

/**
 * `$kinds` are the kinds of file the caller may be given. Code is never downloadable, so the
 * default leaves it out; a checksum of it may still be asked for (sandboxChecksums).
 */
function sandboxResolve(array $roots, string $path, array $kinds = ['file', 'sqlite']): ?array
{
    sandboxPath($path);
    $found = null;
    foreach ($roots as $mount => $root) {
        if (!str_starts_with($path, $mount . '/')) continue;
        $absolute = realpath($root);
        if ($absolute === false || is_link($root)) throw new RuntimeException('Root unavailable.');
        $prefix = $mount;
        foreach (explode('/', substr($path, strlen($mount) + 1)) as $part) {
            $absolute .= DIRECTORY_SEPARATOR . $part;
            $prefix .= '/' . $part;
            if (is_link($absolute) || str_starts_with(sandboxPolicy($prefix), 'excluded:')) continue 2;
        }
        if (!is_file($absolute)) continue;
        if ($found !== null) throw new RuntimeException('Overlapping mounts.');
        $kind = sandboxPolicy($path);
        if (!in_array($kind, $kinds, true)) continue;
        $found = ['absolute'=>$absolute, 'kind'=>$kind];
    }
    return $found;
}

/** SQLite's backup API includes committed WAL data and all tables/receipts. */
function sandboxSqliteCopy(string $source): string
{
    if (!class_exists('SQLite3')) throw new RuntimeException('PHP sqlite3 extension is required.');
    $temp = tempnam(sys_get_temp_dir(), 'dnd-capture-');
    if ($temp === false) throw new RuntimeException('Private temporary storage unavailable.');
    @chmod($temp, 0600);
    register_shutdown_function(static function () use ($temp): void { if (is_file($temp)) @unlink($temp); });
    try {
        $input = new SQLite3($source, SQLITE3_OPEN_READONLY);
        $input->enableExceptions(true);
        $input->busyTimeout(5000);
        $output = new SQLite3($temp);
        $output->enableExceptions(true);
        if (!$input->backup($output)) throw new RuntimeException('SQLite backup failed.');
        if ($output->querySingle('PRAGMA quick_check') !== 'ok') throw new RuntimeException('SQLite integrity check failed.');
        $output->close(); $input->close();
        return $temp;
    } catch (Throwable $error) {
        unset($output, $input);
        @unlink($temp);
        throw $error;
    }
}

/**
 * Sends a file a piece at a time, straight out, and returns how many bytes went.
 *
 * It used to be readfile(). With an output buffer open (the host's own setting, or compression's) readfile puts
 * the WHOLE file into that buffer before anything is sent, so a file larger than PHP's memory limit ended the
 * request with "Allowed memory size exhausted": a fatal error, which no try/catch sees and the server reports as
 * a bare HTTP 500. The store's database passed that size when its layout was split (the old row is kept beside
 * the new ones), and the site could no longer be downloaded, or backed up, at all.
 *
 * Every buffer that can be closed is closed first, compression is turned off for this answer, and what cannot be
 * closed is flushed after every piece, so no more than one piece is ever held.
 */
const SANDBOX_SEND_PIECE = 1048576;
function sandboxSend(string $source): int
{
    $handle = @fopen($source, 'rb');
    if ($handle === false) throw new RuntimeException('Unable to open a file for sending.');
    @set_time_limit(0);
    @ini_set('zlib.output_compression', '0');
    while (ob_get_level() > 0) { if (!@ob_end_clean()) break; }
    $sent = 0;
    try {
        while (!feof($handle)) {
            $piece = fread($handle, SANDBOX_SEND_PIECE);
            if ($piece === false) throw new RuntimeException('Unable to read a file while sending it.');
            if ($piece === '') continue;
            echo $piece; $sent += strlen($piece);
            if (ob_get_level() > 0) @ob_flush();
            flush();
            if (connection_aborted()) break;
        }
    } finally { fclose($handle); }
    return $sent;
}

function sandboxFingerprint(array $entry): array
{
    $path = $entry['kind'] === 'sqlite' ? sandboxSqliteCopy($entry['absolute']) : $entry['absolute'];
    try {
        $hash = hash_file('sha256', $path); $size = filesize($path);
        if ($hash === false || $size === false) throw new RuntimeException('Unable to fingerprint a file.');
        return ['kind'=>$entry['kind'], 'sha256'=>$hash, 'size'=>$size];
    } finally {
        if ($entry['kind'] === 'sqlite') @unlink($path);
    }
}

/** Size on disk and last-changed time, without opening the file. For a database: of its main file as it stands. */
function sandboxStat(array $entry): array
{
    clearstatcache(true, $entry['absolute']);
    $size = filesize($entry['absolute']); $mtime = filemtime($entry['absolute']);
    if ($size === false || $mtime === false) throw new RuntimeException('Unable to read a file\'s size or time.');
    return ['kind'=>$entry['kind'], 'size'=>$size, 'mtime'=>$mtime];
}

/**
 * Checksums for a named set of paths, so a large site can be checked in parts and only where it
 * changed. Code may be named (fingerprint only; it is still never downloadable). A path that is
 * gone, left out by the rules or of an unknown kind is reported as missing, not as an error.
 * For a database the checksum and size are of its backup copy, exactly as the whole list gives
 * them, so a download by that checksum still matches; a database must be asked for alone.
 */
function sandboxChecksums(array $roots, array $paths): array
{
    if (count($paths) > SANDBOX_CHECKSUM_PATHS) throw new SandboxTooMuch('Too many paths in one request: at most ' . SANDBOX_CHECKSUM_PATHS . '.');
    $found = []; $missing = []; $bytes = 0; $databases = 0;
    foreach ($paths as $path) {
        if (!is_string($path)) throw new RuntimeException('Invalid path.');
        $path = sandboxPath($path);
        if (isset($found[$path]) || in_array($path, $missing, true)) continue;
        $entry = sandboxResolve($roots, $path, ['file', 'sqlite', 'code']);
        if ($entry === null || !is_readable($entry['absolute'])) { $missing[] = $path; continue; }
        $stat = sandboxStat($entry);
        $bytes += $stat['size'];
        if ($entry['kind'] === 'sqlite') $databases++;
        $found[$path] = [$entry, $stat];
    }
    if ($databases > 0 && count($found) > 1) throw new SandboxTooMuch('A database must be asked for alone in its request.');
    if ($bytes > SANDBOX_CHECKSUM_BYTES) throw new SandboxTooMuch('Too much to checksum in one request: at most ' . intdiv(SANDBOX_CHECKSUM_BYTES, 1048576) . ' MB of listed size.');
    $files = [];
    foreach ($found as $path => [$entry, $stat]) $files[$path] = sandboxFingerprint($entry) + ['mtime'=>$stat['mtime']];
    return ['schema'=>'gmscreen-sandbox-capture/v1', 'generated_at'=>gmdate('c'), 'files'=>$files, 'missing'=>$missing];
}

/**
 * The list of the site. With `$checksums` false nothing is opened: each file is given by kind,
 * size and last-changed time, which takes seconds however large the site is, and the list says
 * so with "checksums": false. With it true (the first form of this request) every file is read.
 */
function sandboxManifest(array $roots, array $config, bool $checksums = true): array
{
    $inventory = sandboxInventory($roots); $entries = [];
    foreach ($inventory['files'] as $path => $entry) $entries[$path] = $checksums ? sandboxFingerprint($entry) : sandboxStat($entry);
    $issues = $inventory['unreviewed'];
    foreach (['dnd/data/characters.json', 'dnd/character_sheet/data/character_sheets.json', 'dnd/vtt/storage/sync-v2.sqlite', 'dnd/vtt/storage/scenes.json', 'dnd/vtt/storage/tokens.json'] as $required) {
        if (!isset($entries[$required])) $issues[] = ['path'=>$required, 'reason'=>'required-runtime-store-missing'];
    }
    // No implicit JSON fallback: this choice must reflect the deployed hex storage.
    if (($config['hex_storage'] ?? 'unreviewed') !== 'json') {
        $issues[] = ['path'=>'dnd/includes/hex-data-manager.php', 'reason'=>'mysql-or-unreviewed-hex-storage: requires a separate scoped database export/import'];
    }
    if (getenv('VTT_PLAYER_ROSTER_PATH')) {
        $issues[] = ['path'=>'dnd/vtt/config/player-roster.json', 'reason'=>'external-player-roster-override: must be mapped before sandbox use'];
    }
    return ($checksums ? [] : ['checksums'=>false]) + [
        'schema'=>'gmscreen-sandbox-capture/v1', 'generated_at'=>gmdate('c'),
        'files'=>$entries, 'excluded'=>$inventory['excluded'], 'issues'=>$issues,
        'environment'=>['php'=>PHP_VERSION, 'world_id'=>getenv('VTT_SYNC_V2_WORLD_ID') ?: 'default'],
        'consistency'=>'Per-database SQLite snapshots; file hashes checked before and after download. Not a globally atomic site backup. Capture while the game is idle.',
        'limitations'=>['Browser-only IndexedDB/localStorage and remote media are not stored in this server capture.', 'Code is fingerprinted, not downloaded. Private configuration and backups are excluded.'],
    ];
}
