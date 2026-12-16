<?php
require_once __DIR__ . '/../chat_handler.php';

function checkChatMedia(bool $condition, string $reason): void
{
    if (!$condition) throw new RuntimeException($reason);
}

$root = sys_get_temp_dir() . '/chat-media-' . bin2hex(random_bytes(8));
$directory = $root . '/chat_uploads/clips';
$history = $root . '/data/chat_messages.json';
mkdir($directory, 0700, true);
mkdir(dirname($history), 0700, true);
$base = str_repeat('a', 32);
$clip = ['imageUrl' => "chat_uploads/clips/$base.mp4", 'thumbnailUrl' => "chat_uploads/clips/$base.jpg"];
$files = ["$directory/$base.mp4", "$directory/$base.jpg"];
$orphan = $directory . '/' . str_repeat('b', 32) . '.gif';
$unrelated = $directory . '/existing.jpg';
try {
    foreach (array_merge($files, [$orphan, $unrelated]) as $path) file_put_contents($path, 'sample');
    $messages = [array_merge($clip, ['id' => 'one']), array_merge($clip, ['id' => 'two'])];
    checkChatMedia(saveChatMessages($history, $messages), 'Could not create fixture.');
    reserveChatMedia($directory, $messages, CHAT_MEDIA_BUDGET - 12);
    checkChatMedia(!is_file($orphan) && is_file($unrelated), 'Only abandoned managed files may be reclaimed.');
    try {
        reserveChatMedia($directory, $messages, CHAT_MEDIA_BUDGET - 11);
        throw new LogicException('Over-budget upload was accepted.');
    } catch (RuntimeException $error) {
        checkChatMedia(str_contains($error->getMessage(), '128 MB'), 'Unexpected storage error.');
    }
    appendChatLine($history, 2, ['message' => 'first']);
    checkChatMedia(is_file($files[0]) && is_file($files[1]), 'A remaining reference must retain both files.');
    appendChatLine($history, 2, ['message' => 'second']);
    checkChatMedia(!is_file($files[0]) && !is_file($files[1]), 'Final eviction must remove both files.');
    checkChatMedia(is_file($unrelated), 'An unrelated file was removed.');
    checkChatMedia(count(loadChatMessages($history)) === 2, 'History must stay bounded.');
    file_put_contents($history, 'invalid');
    try {
        appendChatLine($history, 2, ['message' => 'third']);
        throw new LogicException('Unreadable history was overwritten.');
    } catch (RuntimeException $error) {
        checkChatMedia(file_get_contents($history) === 'invalid', 'Failed read must preserve history.');
    }
    echo "Chat storage and eviction tests passed.\n";
} finally {
    foreach (array_merge($files, [$orphan, $unrelated, $history, $history . '.roll.lock']) as $path) {
        if (is_file($path)) unlink($path);
    }
    rmdir($directory);
    rmdir(dirname($directory));
    rmdir(dirname($history));
    rmdir($root);
}
