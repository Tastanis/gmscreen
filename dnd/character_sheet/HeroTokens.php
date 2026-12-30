<?php
declare(strict_types=1);

// The party pool lives outside individual sheets. Reading it never creates a save.
function readPartyHeroTokens(string $path = __DIR__ . '/data/hero_tokens.json'): ?array
{
    if (!is_file($path)) return [false, false];
    $json = @file_get_contents($path);
    $tokens = $json === false ? null : json_decode($json, true);
    if (!is_array($tokens) || !isset($tokens[0], $tokens[1])) return null;
    return [(bool) $tokens[0], (bool) $tokens[1]];
}
