<?php
declare(strict_types=1);

// What makes the map's files quick to have. Every file of the map (its scripts, models, pictures and the ground) is asked for with a
// short fingerprint of its contents on its address (?x=...). A browser may then keep it for good (.htaccess says so for such addresses
// and no others), and the day a file changes its address changes with it. Nothing has to be done by hand when a file is edited.
// This file is only ever included by index.php; opened by itself it shows nothing.

/** Every file the page may ask for, with its fingerprint and, for a script, what it imports. Read again only where size or date changed. */
function map_files(string $dir): array
{
    $list = [];
    foreach (glob($dir . '/*.{js,css}', GLOB_BRACE) ?: [] as $path) {
        $list[basename($path)] = $path;
    }
    foreach (['lib', 'models', 'images', 'terrain', 'medpilis'] as $sub) {
        if (!is_dir("$dir/$sub")) {
            continue;
        }
        foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator("$dir/$sub", FilesystemIterator::SKIP_DOTS)) as $file) {
            if ($file->isFile()) {
                $path = str_replace('\\', '/', $file->getPathname());
                $list[substr($path, strlen($dir) + 1)] = $path;
            }
        }
    }
    ksort($list);
    $memo = rtrim(sys_get_temp_dir(), '/\\') . '/strixhaven-map-' . md5($dir . '|2') . '.json';
    $known = is_file($memo) ? json_decode((string) @file_get_contents($memo), true) : null;
    $known = is_array($known) ? $known : [];
    $files = [];
    $fresh = count($known) !== count($list);
    foreach ($list as $name => $path) {
        $size = (int) @filesize($path);
        $date = (int) @filemtime($path);
        $was = $known[$name] ?? null;
        if (is_array($was) && $was[0] === $size && $was[1] === $date) {
            $files[$name] = $was;
            continue;
        }
        $fresh = true;
        $script = substr($name, -3) === '.js';
        $text = $script || $size < 262144 ? (string) @file_get_contents($path) : map_sample($path, $size);
        $files[$name] = [$size, $date, substr(md5($size . $text), 0, 8), $script ? map_imports($text) : null];
    }
    if ($fresh) {
        $part = $memo . '.' . getmypid();
        if (@file_put_contents($part, json_encode($files, JSON_UNESCAPED_SLASHES)) === false || !@rename($part, $memo)) {
            @unlink($part);   // nowhere to keep it: it is worked out again next time
        }
    }
    return $files;
}

/** Thirty-two looks spread over a big file: enough to tell two versions of a model apart without reading all of it. */
function map_sample(string $path, int $size): string
{
    $in = @fopen($path, 'rb');
    if (!$in) {
        return '';
    }
    $text = '';
    for ($i = 0; $i < 32; $i++) {
        fseek($in, (int) floor($i * max(0, $size - 4096) / 31));
        $text .= fread($in, 4096);
    }
    fclose($in);
    return $text;
}

/** The addresses a script imports: [address, asked for at once (true) or only when needed (false)]. */
function map_imports(string $text): array
{
    $found = [];
    if (preg_match_all('/(?:^|[;}\n])\s*(?:import|export)\s*(?:[\w$*\s{},]*?\s*from\s*)?[\'"]([^\'"\n]+)[\'"]/', $text, $m)) {
        foreach ($m[1] as $address) {
            $found[$address] = true;
        }
    }
    if (preg_match_all('/\bimport\(\s*[\'"]([^\'"\n]+)[\'"]\s*\)/', $text, $m)) {
        foreach ($m[1] as $address) {
            $found[$address] = $found[$address] ?? false;
        }
    }
    return array_map(null, array_keys($found), array_values($found));
}

/** "sub/a.js" importing "../b.js?v=2" means "b.js", and is written "b.js?v=2" as the browser will write it. Null if it is not a file here. */
function map_resolve(string $from, string $address, array $names): ?array
{
    if (isset($names[$address])) {
        return [$names[$address], $address];   // a bare name out of the import map ("three")
    }
    if ($address === '' || $address[0] !== '.') {
        return null;
    }
    [$path, $query] = array_pad(explode('?', $address, 2), 2, null);
    $parts = [];
    foreach (explode('/', dirname($from) . '/' . $path) as $part) {
        if ($part === '..') {
            array_pop($parts);
        } elseif ($part !== '.' && $part !== '') {
            $parts[] = $part;
        }
    }
    $file = implode('/', $parts);
    return [$file, './' . $file . ($query === null ? '' : '?' . $query)];
}

/**
 * Which address each import really goes to, and every script the page needs at once, nearest first: named in the page's head, they all
 * come at the same time instead of one layer finding out about the next.
 */
function map_scripts(array $files, string $page): array
{
    $names = ['three' => 'lib/three/build/three.module.js'];
    foreach ($files as $name => $_) {
        if (strpos($name, 'lib/three/examples/jsm/') === 0) {
            $names['three/addons/' . substr($name, 23)] = $name;
        }
    }
    $imports = [];
    $first = [];
    $met = ['' => true];
    $line = [['', map_imports($page), true]];
    while ($line) {
        [$from, $list, $now] = array_shift($line);
        foreach ($list as [$address, $atOnce]) {
            $hit = map_resolve($from === '' ? 'index.php' : $from, $address, $names);
            if (!$hit || !isset($files[$hit[0]])) {
                continue;
            }
            [$file, $key] = $hit;
            $imports[$key] = './' . $file . '?x=' . $files[$file][2];
            $needed = $now && $atOnce;
            if ($needed && !isset($first[$file])) {
                $first[$file] = $imports[$key];
            }
            if (!isset($met[$file]) || $needed && $met[$file] === false) {
                $met[$file] = $needed;
                $line[] = [$file, $files[$file][3] ?? [], $needed];
            }
        }
    }
    return ['imports' => $imports, 'first' => array_values($first)];
}

/** The page's own big script, which stands at the foot of index.php. */
function map_code(string $page): string
{
    $to = strrpos($page, '</script>');   // Git may have given the file either kind of line end
    return $to === false || !preg_match('/<script type="module">\r?\n/', $page, $m, PREG_OFFSET_CAPTURE) ? '' : substr($page, $m[0][1] + strlen($m[0][0]), $to - $m[0][1] - strlen($m[0][0]));
}
