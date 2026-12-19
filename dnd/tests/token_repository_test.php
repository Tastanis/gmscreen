<?php
declare(strict_types=1);
// The library and Monster Creator overrides survive the move to canonical V2 placements.
require_once __DIR__ . '/../vtt/bootstrap.php';
require_once __DIR__ . '/../vtt/lib/MonsterTokens.php';

function checkLibrary(bool $ok, string $message): void
{
    if (!$ok) throw new RuntimeException($message);
}

$token = ['id' => 'book', 'name' => 'Animated Book', 'size' => '1x1', 'imageUrl' => '/assets/book.png'];
$monster = ['id' => 'bat', 'name' => 'Bat', 'imageUrl' => '/assets/bat.png', 'stamina' => 7];
$path = sys_get_temp_dir() . '/token-library-' . bin2hex(random_bytes(10)) . '.json';
try {
    checkLibrary(readVttTokenLibrary($path)['items'] === [] && !file_exists($path), 'First visit needs no token file.');
    foreach (['', 'null', '{"tokens":[', '{"tokens":"bad"}', '{"other":1}'] as $broken) {
        file_put_contents($path, $broken);
        try {
            readVttTokenLibrary($path);
            throw new RuntimeException('A broken library was mistaken for an empty one.');
        } catch (VttTokenLibraryUnavailable $error) {
            checkLibrary(file_get_contents($path) === $broken, 'Preserve the existing file for repair.');
        }
    }
    foreach ([[], [$token], ['tokens' => [$token]], ['items' => [$token]]] as $data) {
        file_put_contents($path, json_encode($data, JSON_THROW_ON_ERROR));
        checkLibrary(readVttTokenLibrary($path)['items'] === ($data ? [$token] : []), 'A repaired library loads on retry.');
    }
} finally {
    if (is_file($path)) unlink($path);
}
foreach ([null, [], [$token], ['items' => [$token]], ['tokens' => [null, $token, []], 'folders' => false]] as $input) {
    $stored = normalizeVttTokenLibrary($input);
    checkLibrary($stored['monsterTokens'] === [] && $stored['folders'] === [], 'Missing overrides and folders are empty lists.');
    $library = MonsterTokens::merge($stored, $stored['monsterTokens'], [$monster]);
    checkLibrary($library['items'] === array_values($library['items']), 'Items are a JSON list.');
    checkLibrary(count($library['items']) === ($input ? 2 : 1), 'Only valid saved and catalog tokens are present.');
    if ($input) checkLibrary($library['items'][0] === $token, 'A legacy library retains the token and its image.');
    checkLibrary(end($library['items'])['hp'] === 7, 'Default stamina survives a fresh or legacy library.');
    json_encode($library, JSON_THROW_ON_ERROR);
}

$folders = [['id' => 'books', 'name' => 'Books']];
$stored = normalizeVttTokenLibrary(['folders' => $folders, 'tokens' => [$token], 'monsterTokens' => ['bat' => ['hp' => 18]]]);
$library = MonsterTokens::merge($stored, $stored['monsterTokens'], [$monster]);
checkLibrary($library['folders'][0] === $folders[0] && $library['items'][1]['hp'] === 18, 'Preserve saved folders and Director overrides.');
echo "Token library first run, legacy lists and grouped libraries passed.\n";
