<?php
// Only files created by the combined chat send are owned by message history.
const CHAT_CLIP_LIMIT = 5 * 1024 * 1024;
const CHAT_PREVIEW_LIMIT = 200 * 1024;
const CHAT_MEDIA_BUDGET = 128 * 1024 * 1024;

function chatMediaReferences(array $messages): array
{
    $references = [];
    foreach ($messages as $message) {
        foreach (['imageUrl', 'thumbnailUrl'] as $field) {
            $path = rawurldecode((string) parse_url($message[$field] ?? '', PHP_URL_PATH));
            if (preg_match('~(?:^|/)chat_uploads/clips/([a-f0-9]{32}\.(?:gif|webp|mp4|jpg))$~D', $path, $match)) {
                $references[$match[1]] = true;
            }
        }
    }
    return $references;
}

function removeChatMedia(string $directory, array $files): void
{
    foreach ($files as $name => $_) {
        $path = $directory . '/' . $name;
        if (is_file($path) && !@unlink($path)) {
            error_log('Chat attachment cleanup failed. Will retry on the next upload.');
        }
    }
}

// Called under the same lock as the chat read/modify/write. A request interrupted
// between moving the files and saving the message can leave an unreferenced pair.
function reserveChatMedia(string $directory, array $messages, int $bytes): void
{
    if (!is_dir($directory) && !mkdir($directory, 0755, true)) {
        throw new RuntimeException('Unable to create chat media storage.');
    }
    $live = chatMediaReferences($messages);
    foreach (new DirectoryIterator($directory) as $file) {
        $name = $file->getFilename();
        if (!$file->isFile() || !preg_match('/^[a-f0-9]{32}\.(?:gif|webp|mp4|jpg)$/D', $name)) {
            continue;
        }
        if (!isset($live[$name]) && @unlink($file->getPathname())) {
            continue;
        }
        $bytes += $file->getSize();
    }
    if ($bytes > CHAT_MEDIA_BUDGET) {
        throw new RuntimeException('Chat clips have reached 128 MB. Try again after older messages leave history or ask the GM to clear chat.');
    }
}

function storeChatClip(string $directory, array $messages, array $files): array
{
    $clip = $files['clip'] ?? [];
    $preview = $files['preview'] ?? [];
    foreach ([$clip, $preview] as $upload) {
        if (($upload['error'] ?? null) !== UPLOAD_ERR_OK || !is_uploaded_file($upload['tmp_name'])) {
            throw new RuntimeException('The clip or preview upload failed.');
        }
    }
    if ($clip['size'] > CHAT_CLIP_LIMIT || $preview['size'] > CHAT_PREVIEW_LIMIT) {
        throw new RuntimeException('Clips must fit in 5 MB with a preview up to 200 KB.');
    }
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($clip['tmp_name']);
    $extension = ['image/gif' => 'gif', 'image/webp' => 'webp', 'video/mp4' => 'mp4'][$mime] ?? null;
    $size = @getimagesize($preview['tmp_name']);
    if (!$extension || !$size || $size[2] !== IMAGETYPE_JPEG || $size[0] !== 720 || $size[1] !== 360) {
        throw new RuntimeException('Invalid GIF, MP4 or preview.');
    }
    if ($extension !== 'mp4') {
        $dimensions = @getimagesize($clip['tmp_name']);
        if (!$dimensions || $dimensions[0] * $dimensions[1] > 4096 * 2160) {
            throw new RuntimeException('Invalid or oversized animation.');
        }
    }
    reserveChatMedia($directory, $messages, $clip['size'] + $preview['size']);
    $id = bin2hex(random_bytes(16));
    $full = $id . '.' . $extension;
    $thumb = $id . '.jpg';
    if (!move_uploaded_file($clip['tmp_name'], "$directory/$full") ||
        !move_uploaded_file($preview['tmp_name'], "$directory/$thumb")) {
        removeChatMedia($directory, [$full => true, $thumb => true]);
        throw new RuntimeException('Could not store the chat clip.');
    }
    return ['imageUrl' => "chat_uploads/clips/$full", 'thumbnailUrl' => "chat_uploads/clips/$thumb"];
}
