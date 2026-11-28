<?php
require_once __DIR__ . '/../chat_handler.php';

// Brandon, November 27, 2026: the chat dropped everything after a "<" ("Guard resisted M<2." showed as "Guard
// resisted M"). A "<" that is not the start of a tag stays; markup is still taken out; what is kept is escaped.

function assertChatText($expected, $typed, $label)
{
    $actual = html_entity_decode(sanitizeMessage($typed), ENT_QUOTES, 'UTF-8');
    if ($expected !== $actual) {
        fwrite(STDERR, $label . "
Expected: " . var_export($expected, true) . "
Actual: " . var_export($actual, true) . "
");
        exit(1);
    }
}

assertChatText('Guard resisted M<2. Slowed is not applied.', 'Guard resisted M<2. Slowed is not applied.', 'A potency line keeps what follows the "<".');
assertChatText('Might < 2 and Agility > 1', 'Might < 2 and Agility > 1', 'Comparisons with spaces are kept.');
assertChatText('3<4, 5>2 <3', '3<4, 5>2 <3', 'Numbers on both sides are kept.');
assertChatText('hello there', '<b>hello</b> <i class="x">there</i>', 'Tags are still taken out.');
assertChatText('alert(1)', '<script>alert(1)</script>', 'A script tag is taken out.');
assertChatText('', '   <br>  ', 'Only markup: nothing is left.');

$stored = sanitizeMessage('M<2 & "quoted"');
if (strpos($stored, '<') !== false || strpos($stored, '"') !== false) {
    fwrite(STDERR, "What is stored must be escaped.
Actual: " . var_export($stored, true) . "
");
    exit(1);
}

echo "chat less-than test passed
";
