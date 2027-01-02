<?php
// Chat handler for dashboard real-time messaging
// Handles chat_send, chat_fetch, and chat_upload actions

require_once __DIR__ . '/includes/chat_pusher.php';
require_once __DIR__ . '/includes/ask-test.php';
require_once __DIR__ . '/includes/chat-media.php';

if (PHP_SAPI !== 'cli' && !defined('CHAT_LIBRARY_ONLY')) {
    if (session_status() === PHP_SESSION_NONE) {
        session_start();
    }
    require_once __DIR__ . '/includes/players.php'; players_gate(); // a player turned off is logged out

    $chatDataFile = __DIR__ . '/data/chat_messages.json';
    $chatUploadsDir = __DIR__ . '/chat_uploads';
    $maxMessages = 100;
    $chatParticipantsMap = require __DIR__ . '/includes/chat_participants.php';
    $chatParticipantIds = array_keys($chatParticipantsMap);

    ensureChatStorage($chatDataFile, $chatUploadsDir);

    $chatAction = substr($_POST['action'], 5); // remove "chat_" prefix

    // Sending reads the signed-in identity but changes no session fields. The chat
    // history lock still serializes writers, even if delivery to Pusher stalls.
    if (in_array($chatAction, ['fetch', 'test_state', 'send'], true) && session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }

    switch ($chatAction) {
        case 'send':
            handleChatSend($chatDataFile, $maxMessages, $chatParticipantIds);
            break;

        case 'fetch':
            handleChatFetch($chatDataFile, $chatParticipantIds);
            break;

        case 'upload':
            handleChatUpload($chatUploadsDir);
            break;

        case 'update_roll':
            handleRollStatusUpdate($chatDataFile);
            break;

        case 'clear':
            handleChatClear($chatDataFile);
            break;

        // The Director asks heroes for a test (includes/ask-test.php).
        case 'test_ask':
        case 'test_state':
        case 'test_sheet':
        case 'test_roll':
        case 'test_cancel':
            handleAskTest($chatAction, $chatDataFile, $maxMessages, $chatParticipantsMap);
            break;

        default:
            echo json_encode(['success' => false, 'error' => 'Invalid chat action']);
            exit;
    }
}

function ensureChatStorage($dataFile, $uploadsDir) {
    $dataDir = dirname($dataFile);
    if (!is_dir($dataDir)) {
        mkdir($dataDir, 0755, true);
    }

    if (!file_exists($dataFile)) {
        file_put_contents($dataFile, json_encode([], JSON_PRETTY_PRINT), LOCK_EX);
    }

    if (!is_dir($uploadsDir)) {
        mkdir($uploadsDir, 0755, true);
    }
}

function loadChatMessages($dataFile, $forWrite = false) {
    if ($forWrite && (!is_file($dataFile) || !is_readable($dataFile))) {
        throw new RuntimeException('Chat history is unavailable.');
    }
    if (!file_exists($dataFile)) {
        return [];
    }

    $fp = fopen($dataFile, 'r');
    if ($fp === false) {
        if ($forWrite) throw new RuntimeException('Cannot open chat history.');
        return [];
    }

    $content = '';
    if (flock($fp, LOCK_SH)) {
        $content = stream_get_contents($fp);
        flock($fp, LOCK_UN);
    }
    fclose($fp);

    $data = json_decode($content, true);
    if ($forWrite && !is_array($data)) {
        throw new RuntimeException('Cannot read chat history.');
    }
    return is_array($data) ? $data : [];
}

function saveChatMessages($dataFile, array $messages, array $previous = []) {
    $json = json_encode($messages, JSON_PRETTY_PRINT);
    if ($json === false) return false;
    if ($previous && count($messages) <= count($previous)
        && array_filter($previous, static fn ($item) => isset($item['payload']['slot']))) {
        try {
            require_once __DIR__ . '/schedule/project-rolls.php';
            archiveProjectRolls($dataFile, $previous, $messages);
        } catch (Throwable $error) {
            // Preserve the original chat if a roll cannot be retained.
            return false;
        }
    }
    // All chat writers hold the history lock. Publish only a complete file so
    // a failed save cannot strand the old messages or their attachments.
    $pending = $dataFile . '.pending';
    if (file_put_contents($pending, $json, LOCK_EX) !== strlen($json) || !rename($pending, $dataFile)) {
        @unlink($pending);
        return false;
    }
    if ($previous && count($messages) <= count($previous)) {
        $expired = array_diff_key(chatMediaReferences($previous), chatMediaReferences($messages));
        removeChatMedia(dirname($dataFile, 2) . '/chat_uploads/clips', $expired);
    }
    return true;
}

function lockChatHistory($dataFile)
{
    $lock = acquireChatRollDecisionLock($dataFile);
    if (!$lock) {
        throw new RuntimeException('Unable to lock chat history.');
    }
    return $lock;
}

function acquireChatRollDecisionLock($dataFile)
{
    $lockHandle = fopen($dataFile . '.roll.lock', 'c');
    if ($lockHandle === false || !flock($lockHandle, LOCK_EX)) {
        if (is_resource($lockHandle)) {
            fclose($lockHandle);
        }
        return null;
    }

    return $lockHandle;
}

function sanitizeMessage($message) {
    $clean = trim($message);
    // Markup is taken out, but only what is markup: a "<" that opens a tag name. strip_tags() took "<2" for the start
    // of a tag and dropped the rest of the line ("Guard resisted M<2." came out as "Guard resisted M"; Brandon,
    // November 27, 2026). What is left is escaped below and shown as text, so a stray "<" can do no harm.
    $clean = trim(preg_replace('/<\/?[a-zA-Z!][^<>]*>/', '', $clean) ?? $clean);
    if ($clean === '') {
        return '';
    }

    return htmlspecialchars($clean, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** The name a board-written chat line is shown under: plain text, one line, 40 characters at most. */
function sanitizeChatSpeaker($value)
{
    $name = preg_replace('/\s+/u', ' ', sanitizePlainText($value)) ?? '';
    return function_exists('mb_substr') ? mb_substr($name, 0, 40) : substr($name, 0, 40);
}

function sanitizePlainText($value)
{
    if (!is_string($value)) {
        return '';
    }

    return trim(strip_tags($value));
}

function sanitizeMessageType($type)
{
    if (!is_string($type)) {
        return 'text';
    }

    $clean = strtolower(trim($type));
    $allowed = ['text', 'dice_roll', 'project_roll', 'whisper'];
    return in_array($clean, $allowed, true) ? $clean : 'text';
}

function parseKnownProjectRollStatuses($value)
{
    if (!is_string($value) || trim($value) === '') {
        return [];
    }

    $decoded = json_decode($value, true);
    if (!is_array($decoded)) {
        return [];
    }

    $allowed = ['pending', 'accepted', 'denied'];
    $normalized = [];
    foreach ($decoded as $messageId => $status) {
        if (count($normalized) >= 100) {
            break;
        }
        if (!is_string($messageId) || !is_string($status)) {
            continue;
        }
        $messageId = trim($messageId);
        $status = strtolower(trim($status));
        if ($messageId !== '' && in_array($status, $allowed, true)) {
            $normalized[$messageId] = $status;
        }
    }

    return $normalized;
}

function hasProjectRollStatusChanged(array $message, array $knownStatuses)
{
    $messageId = isset($message['id']) && is_string($message['id']) ? $message['id'] : '';
    if ($messageId === '' || !array_key_exists($messageId, $knownStatuses)) {
        return false;
    }

    if (sanitizeMessageType($message['type'] ?? 'text') !== 'project_roll') {
        return false;
    }

    $payload = isset($message['payload']) && is_array($message['payload']) ? $message['payload'] : [];
    $currentStatus = sanitizeRollPayload('project_roll', $payload)['status'] ?? 'pending';
    return $knownStatuses[$messageId] !== $currentStatus;
}

function resolveProjectRollStatusTransition($previousStatus, $requestedStatus)
{
    $previousStatus = is_string($previousStatus) ? strtolower(trim($previousStatus)) : 'pending';
    $requestedStatus = is_string($requestedStatus) ? strtolower(trim($requestedStatus)) : 'pending';
    return $previousStatus === 'pending' ? $requestedStatus : $previousStatus;
}

function sanitizeChatTarget($value, array $validParticipants)
{
    if (!is_string($value)) {
        return '';
    }

    $trimmed = trim($value);
    if ($trimmed === '') {
        return '';
    }

    return in_array($trimmed, $validParticipants, true) ? $trimmed : '';
}

function normalizeWhisperConversationKey($sender, $recipient)
{
    $participants = [$sender ?? '', $recipient ?? ''];
    sort($participants, SORT_STRING);
    return implode('|', $participants);
}

function pruneWhisperMessages(array $messages, $limitPerConversation = 5)
{
    if ($limitPerConversation <= 0) {
        return $messages;
    }

    $conversationMap = [];

    foreach ($messages as $index => $message) {
        if (!is_array($message)) {
            continue;
        }

        $type = sanitizeMessageType($message['type'] ?? 'text');
        if ($type !== 'whisper') {
            continue;
        }

        $sender = isset($message['user']) ? (string) $message['user'] : '';
        $recipient = isset($message['target']) ? (string) $message['target'] : '';
        if ($sender === '' || $recipient === '') {
            continue;
        }

        $key = normalizeWhisperConversationKey($sender, $recipient);
        if (!isset($conversationMap[$key])) {
            $conversationMap[$key] = [];
        }

        $conversationMap[$key][] = $index;
    }

    foreach ($conversationMap as $indices) {
        if (count($indices) <= $limitPerConversation) {
            continue;
        }

        $excess = count($indices) - $limitPerConversation;
        sort($indices, SORT_NUMERIC);
        for ($i = 0; $i < $excess; $i++) {
            $removeIndex = $indices[$i];
            unset($messages[$removeIndex]);
        }
    }

    return array_values($messages);
}

function isWhisperVisibleTo(array $message, $currentUser)
{
    // A line the site itself wrote for named people only (the result of a test the Director asked for): nobody
    // else is sent it. A message that comes in through chat_send never carries this.
    if (isset($message['only'])) {
        return is_array($message['only']) && is_string($currentUser) && in_array($currentUser, $message['only'], true);
    }

    $type = sanitizeMessageType($message['type'] ?? 'text');
    if ($type !== 'whisper') {
        return true;
    }

    if (!is_string($currentUser) || $currentUser === '') {
        return false;
    }

    $sender = isset($message['user']) ? (string) $message['user'] : '';
    $recipient = isset($message['target']) ? (string) $message['target'] : '';

    return $sender === $currentUser || $recipient === $currentUser;
}

function sanitizeDiceNotation($notation)
{
    if (!is_string($notation)) {
        return '';
    }

    $clean = preg_replace('/[^0-9dD+\-\s]/', '', $notation);
    return trim($clean);
}

function sanitizeRollBreakdown(array $breakdown)
{
    $sanitized = [];

    foreach ($breakdown as $entry) {
        if (!is_array($entry) || !isset($entry['type'])) {
            continue;
        }

        $type = $entry['type'];
        if ($type === 'dice') {
            $rolls = [];
            if (isset($entry['rolls']) && is_array($entry['rolls'])) {
                foreach ($entry['rolls'] as $roll) {
                    $rolls[] = intval($roll);
                }
            }

            $sanitized[] = [
                'type' => 'dice',
                'notation' => sanitizeDiceNotation($entry['notation'] ?? ''),
                'rolls' => $rolls,
                'total' => isset($entry['total']) ? intval($entry['total']) : array_sum($rolls)
            ];
        } elseif ($type === 'modifier') {
            $value = isset($entry['value']) ? intval($entry['value']) : 0;
            $sanitized[] = [
                'type' => 'modifier',
                'notation' => sanitizeDiceNotation($entry['notation'] ?? ''),
                'value' => $value
            ];
        }
    }

    return $sanitized;
}

function sanitizeRollComponents($components)
{
    if (!is_array($components)) {
        return [];
    }

    $sanitized = [];
    foreach ($components as $component) {
        $sanitized[] = sanitizeDiceNotation(is_string($component) ? $component : '');
    }

    return $sanitized;
}

function sanitizeProjectIdentifier($value)
{
    if (!is_string($value)) {
        return '';
    }

    return preg_replace('/[^a-z0-9_\-]/i', '', $value);
}

function sanitizeRollPayload($type, $payload)
{
    if (!is_array($payload)) {
        return [];
    }

    switch ($type) {
        case 'dice_roll':
            return [
                'expression' => sanitizeDiceNotation($payload['expression'] ?? ''),
                'components' => sanitizeRollComponents($payload['components'] ?? []),
                'breakdown' => sanitizeRollBreakdown($payload['breakdown'] ?? []),
                'total' => isset($payload['total']) ? intval($payload['total']) : 0
            ];

        case 'project_roll':
            if (isset($payload['slot'])) require_once __DIR__ . '/schedule/project-rolls.php';
            $status = strtolower(trim($payload['status'] ?? 'pending'));
            if (!in_array($status, ['pending', 'accepted', 'denied'], true)) {
                $status = 'pending';
            }

            return [
                'expression' => sanitizeDiceNotation($payload['expression'] ?? ''),
                'components' => sanitizeRollComponents($payload['components'] ?? []),
                'breakdown' => sanitizeRollBreakdown($payload['breakdown'] ?? []),
                'total' => isset($payload['total']) ? intval($payload['total']) : 0,
                'projectName' => sanitizePlainText($payload['projectName'] ?? ''),
                'projectId' => sanitizeProjectIdentifier($payload['projectId'] ?? ''),
                'projectIndex' => isset($payload['projectIndex']) ? max(0, intval($payload['projectIndex'])) : 0,
                'characterId' => sanitizeProjectIdentifier($payload['characterId'] ?? ''),
                'status' => $status
            ] + (isset($payload['slot']) ? ['slot' => projectRollSlot($payload['slot'])] : []);

        default:
            return [];
    }
}

// Resolve at roll time, while the player still has the chosen project open.
// Older records get a stable ID only on an intentional edit or roll.
function bindProjectRoll(array $payload): array
{
    require_once __DIR__ . '/includes/character-data.php';
    $hero = $payload['characterId'] ?? '';
    if ($hero === '' || !is_file(character_data_file())) return ['error' => 'Character data not found'];
    $result = character_data_modify(function (&$data) use ($hero, $payload) {
        if (!empty($payload['slot']['followerId'])) {
            $slot = $payload['slot'];
            $follower = $data[$slot['actor']]['project_followers'][$slot['followerId']] ?? null;
            if (empty($follower['name'])) return ['error' => 'That follower is unavailable. Choose another.'];
            $payload['slot']['followerName'] = $follower['name'];
        }
        $index = character_project_index($data[$hero]['projects'] ?? [], $payload['projectId'] ?? '', $payload['projectName'] ?? '');
        if ($index === null) return ['error' => 'Project missing or ambiguous. Reload the projects and choose again.'];
        $project = &$data[$hero]['projects'][$index];
        $hasId = !empty($project['project_id']);
        $payload['projectId'] = character_project_id($project);
        $payload['projectIndex'] = $index;
        $payload['projectName'] = (string)($project['project_name'] ?? $project['name'] ?? '');
        $payload['status'] = 'pending';
        return $hasId ? ['save' => false, 'result' => $payload] : $payload;
    });
    return $result['result'] ?? ['error' => $result['error'] ?? 'Could not identify the project.'];
}

function applyProjectRollAward(array $payload, string $messageId = '', bool $accept = true, array $retainedIds = [], string $roller = '', string $target = '')
{
    require_once __DIR__ . '/includes/character-data.php';
    $character = trim((string)($payload['characterId'] ?? ''));
    $projectId = trim((string)($payload['projectId'] ?? ''));
    $title = trim((string)($payload['projectName'] ?? ''));
    $delta = (int)($payload['total'] ?? 0);
    if ($character === '') return $accept ? ['error' => 'Character not specified'] : null;
    if (!is_file(character_data_file())) return $accept ? ['error' => 'Character data not found'] : null;

    // The chat history lock serializes decisions. Keep the receipt in the same
    // atomic character write as the points, so a failed chat write can be repaired
    // even if another GM tab subsequently tries to deny the pending message.
    $fingerprint = hash('sha256', serialize([$character, $projectId, $title, $delta, $roller]));
    $result = character_data_modify(function (&$data) use ($character, $projectId, $title, $delta, $messageId, $fingerprint, $accept, $retainedIds, $target) {
        $receipts = $data[$character]['_projectRollAwards'] ?? [];
        if ($messageId !== '' && isset($receipts[$messageId])) {
            $receipt = $receipts[$messageId];
            if (($receipt['fingerprint'] ?? null) !== $fingerprint) return ['error' => 'This roll changed since it was awarded.'];
            $saved = $receipt['award'];
            $saved['replayed'] = true;
            $saved['projectIndex'] = character_project_index($data[$character]['projects'] ?? [], $saved['projectId'], '');
            return ['save' => false, 'result' => $saved];
        }
        if (!$accept) return ['save' => false, 'result' => null];
        if (!isset($data[$character])) return ['error' => 'Character not found'];
        $projects = $data[$character]['projects'] ?? [];
        $index = character_project_index($projects, $projectId, $title);
        // A legacy name alone cannot distinguish a replacement that now has a permanent ID.
        if ($projectId === '' && $index !== null && !empty($projects[$index]['project_id'])) $index = null;
        if ($index === null || $target !== '') {
            // Only the Director can make this second, explicit decision. Compare
            // the exact choices shown, under the lock, before awarding any points.
            $choices = [];
            $version = hash('sha256', serialize([$messageId, $fingerprint, $projects]));
            $selected = null;
            foreach ($projects as $i => $candidate) {
                if (!is_array($candidate)) continue;
                $key = hash('sha256', $version . ':' . $i);
                $choices[] = ['key' => $key, 'index' => $i, 'name' => (string)($candidate['project_name'] ?? $candidate['name'] ?? ''),
                    'points' => (int)($candidate['points_earned'] ?? 0), 'total' => (int)($candidate['total_points'] ?? 0)];
                if ($key === $target) $selected = $i;
            }
            if ($selected === null || ($index !== null && $selected !== $index)) {
                return ['save' => false, 'result' => [
                    'error' => $target !== '' ? 'The project list changed. Select again. No points awarded.'
                        : 'The original project is missing or ambiguous. No points were awarded.',
                    'choices' => $choices,
                ]];
            }
            $index = $selected;
        }
        $project = &$data[$character]['projects'][$index];
        $newTotal = (int)($project['points_earned'] ?? 0) + $delta;
        $done = character_project_complete($project);
        character_data_set_project_points($project, $newTotal);
        $award = [
            'character' => $character, 'projectIndex' => $index, 'projectId' => character_project_id($project),
            'projectName' => (string)($project['project_name'] ?? $project['name'] ?? $title),
            'delta' => $delta, 'newPoints' => $newTotal,
            'completed' => !$done && character_project_complete($project),
        ];
        if ($messageId !== '') {
            // Expire only decisions no longer reachable in chat, never a pending one.
            if ($retainedIds) $receipts = array_intersect_key($receipts, array_fill_keys($retainedIds, true));
            $receipts[$messageId] = ['fingerprint' => $fingerprint, 'award' => $award];
            $data[$character]['_projectRollAwards'] = $receipts;
        }
        return $award;
    });
    if (empty($result['success'])) return ['error' => $result['error'] ?? 'Failed to award project roll.'];
    return $result['result'];
}

function sanitizeImageUrl($url) {
    if (!is_string($url)) {
        return '';
    }

    $trimmed = trim($url);
    if ($trimmed === '') {
        return '';
    }

    $sanitized = filter_var($trimmed, FILTER_SANITIZE_URL);
    if ($sanitized === '') {
        return '';
    }

    $lower = strtolower($sanitized);
    if (strpos($lower, 'javascript:') === 0) {
        return '';
    }

    if (preg_match('#^(https?:)?//#', $sanitized)) {
        return $sanitized;
    }

    if (strpos($sanitized, '..') !== false) {
        return '';
    }

    if ($sanitized[0] === '/') {
        return $sanitized;
    }

    if (preg_match('#^[A-Za-z0-9_\-./]+$#', $sanitized)) {
        return $sanitized;
    }

    return '';
}

function handleChatSend($dataFile, $maxMessages, array $validParticipants) {
    if (!isset($_SESSION['user'])) {
        echo json_encode(['success' => false, 'error' => 'Not authenticated']);
        exit;
    }

    $rawMessage = $_POST['message'] ?? '';
    $rawImageUrl = $_POST['imageUrl'] ?? '';
    $rawThumbnailUrl = $_POST['thumbnailUrl'] ?? '';
    $message = sanitizeMessage($rawMessage);
    $imageUrl = sanitizeImageUrl($rawImageUrl);
    $thumbnailUrl = sanitizeImageUrl($rawThumbnailUrl);

    $hasClip = isset($_FILES['clip']) || isset($_FILES['preview']);
    if (!$hasClip && $message === '' && $imageUrl === '') {
        echo json_encode(['success' => false, 'error' => 'Message cannot be empty']);
        exit;
    }

    $messageType = sanitizeMessageType($_POST['type'] ?? 'text');
    $targetRaw = $_POST['target'] ?? '';
    $target = sanitizeChatTarget($targetRaw, $validParticipants);
    $payloadRaw = $_POST['payload'] ?? '';
    $payload = [];
    if ($payloadRaw !== '') {
        $decoded = json_decode($payloadRaw, true);
        if (is_array($decoded)) {
            $payload = sanitizeRollPayload($messageType, $decoded);
        }
    }

    $currentUser = $_SESSION['user'];

    if ($messageType === 'whisper') {
        if ($target === '' || $target === $currentUser) {
            echo json_encode(['success' => false, 'error' => 'Invalid whisper target']);
            exit;
        }
    } else {
        $target = '';
    }

    $clientId = $_POST['clientMessageId'] ?? '';
    if (!is_string($clientId) || ($clientId !== '' && !preg_match('/^[a-zA-Z0-9_-]{12,96}$/D', $clientId))) {
        echo json_encode(['success' => false, 'error' => 'Invalid message id.']);
        exit;
    }
    $lock = lockChatHistory($dataFile);
    $previous = $messages = loadChatMessages($dataFile, true);
    // A request may have committed before the browser received a response.
    // Reuse its actual line under the same lock, before storing a clip or rolling again.
    if ($clientId !== '') {
        foreach ($messages as $prior) {
            if (($prior['user'] ?? '') !== $currentUser || ($prior['clientMessageId'] ?? '') !== $clientId) continue;
            $same = ($prior['type'] ?? 'text') === $messageType && ($prior['message'] ?? '') === $message
                && ($prior['target'] ?? '') === $target && ($hasClip || ($prior['imageUrl'] ?? '') === $imageUrl);
            fclose($lock);
            echo json_encode($same
                ? ['success' => true, 'message' => $prior, 'replayed' => true]
                : ['success' => false, 'error' => 'That message id is already in use.']);
            exit;
        }
    }
    if ($messageType === 'project_roll') {
        if (isset($decoded) && is_array($decoded) && array_key_exists('slot', $decoded)) {
            if (empty($payload['slot'])) {
                echo json_encode(['success' => false, 'error' => 'Choose a valid project block.']);
                exit;
            }
            try {
                $check = checkProjectSlot($dataFile, $messages, $payload['slot'], $currentUser,
                    $payload['characterId'], $decoded['extraAfter'] ?? null);
            } catch (Throwable $error) {
                $check = ['error' => 'Could not verify this block. Please retry.'];
            }
            if ($check) {
                echo json_encode(['success' => isset($check['message'])] + $check);
                exit;
            }
        }
        $payload = bindProjectRoll($payload ?? []);
        if (isset($payload['error'])) {
            echo json_encode(['success' => false, 'error' => $payload['error']]);
            exit;
        }
    }
    $directory = dirname($dataFile, 2) . '/chat_uploads/clips';
    if ($hasClip) {
        try {
            $media = storeChatClip($directory, $messages, $_FILES);
            $imageUrl = $media['imageUrl'];
            $thumbnailUrl = $media['thumbnailUrl'];
        } catch (RuntimeException $error) {
            echo json_encode(['success' => false, 'error' => $error->getMessage()]);
            exit;
        }
    }

    $entry = [
        'id' => uniqid('msg_', true),
        'timestamp' => nextChatTimestamp($messages),
        'user' => $currentUser,
        'message' => $message,
        'type' => $messageType
    ];
    if ($clientId !== '') $entry['clientMessageId'] = $clientId;

    if ($imageUrl !== '') {
        $entry['imageUrl'] = $imageUrl;
    }

    if ($thumbnailUrl !== '') {
        $entry['thumbnailUrl'] = $thumbnailUrl;
    }

    if (!empty($payload)) {
        $entry['payload'] = $payload;
    }

    if ($target !== '') {
        $entry['target'] = $target;
    }

    // A line the board writes itself (what a zone, a trigger or the start of a turn did) is shown under the name it
    // gives ("Table"), not under the name of whoever's page happened to work it out: the page of whoever started the
    // turn or dealt the damage runs it, so such lines read as if that player had said them (Brandon, November 25,
    // 2026: "an ability will happen and it will say cal said it, with his name at the top"). 'user' still records
    // whose page sent it. Plain lines only; a whisper or a roll is always its sender's.
    $speaker = sanitizeChatSpeaker($_POST['speaker'] ?? '');
    if ($speaker !== '' && $messageType === 'text') {
        $entry['speaker'] = $speaker;
    }

    $messages[] = $entry;
    $messages = pruneWhisperMessages($messages, 5);
    if (count($messages) > $maxMessages) {
        $messages = array_slice($messages, -1 * $maxMessages);
    }

    if (!saveChatMessages($dataFile, $messages, $previous)) {
        if ($hasClip) removeChatMedia($directory, chatMediaReferences([$entry]));
        echo json_encode(['success' => false, 'error' => 'Failed to save message']);
        exit;
    }
    fclose($lock);
    broadcastChatUpdate($messageType === 'whisper' ? 'whisper' : 'message');

    echo json_encode(['success' => true, 'message' => $entry]);
    exit;
}

function handleChatFetch($dataFile, array $validParticipants) {
    if (!isset($_SESSION['user'])) {
        echo json_encode(['success' => false, 'error' => 'Not authenticated']);
        exit;
    }

    $messages = loadChatMessages($dataFile);
    // To the millisecond (nextChatTimestamp): with whole seconds, a message written in the same second as the
    // last one a page had seen was never sent to that page.
    $sinceTime = chatTimestampValue($_POST['since'] ?? '');
    $currentUser = $_SESSION['user'];
    $knownRollStatuses = parseKnownProjectRollStatuses($_POST['knownRollStatuses'] ?? '');
    $filtered = [];

    foreach ($messages as $message) {
        if (!is_array($message)) {
            continue;
        }

        if (!isWhisperVisibleTo($message, $currentUser)) {
            continue;
        }

        if ($sinceTime !== false && !hasProjectRollStatusChanged($message, $knownRollStatuses)) {
            if (!isset($message['timestamp'])) {
                continue;
            }

            $messageTime = chatTimestampValue($message['timestamp']);
            if ($messageTime === false || $messageTime <= $sinceTime) {
                continue;
            }
        }

        $filtered[] = $message;
    }

    $latest = null;
    if (!empty($messages)) {
        $latest = $messages[count($messages) - 1]['timestamp'] ?? null;
    }

    echo json_encode([
        'success' => true,
        'messages' => array_values($filtered),
        'latest' => $latest,
        'oldest' => $messages[0]['timestamp'] ?? null,
        // A mark that changes when a test is asked for or rolled, so the page asks for the tests only then.
        'tests' => AskTest::stamp(askTestFile())
    ]);
    exit;
}

function handleChatClear($dataFile)
{
    if (!isset($_SESSION['user']) || $_SESSION['user'] !== 'GM') {
        echo json_encode(['success' => false, 'error' => 'Only the GM can clear the chat history.']);
        exit;
    }

    $lock = lockChatHistory($dataFile);
    if (!saveChatMessages($dataFile, [], loadChatMessages($dataFile, true))) {
        echo json_encode(['success' => false, 'error' => 'Failed to clear chat history.']);
        exit;
    }

    fclose($lock);
    broadcastChatUpdate('clear');

    echo json_encode(['success' => true]);
    exit;
}

function projectCompletionLine(string $hero, string $title): array
{
    require_once __DIR__ . '/includes/players.php';
    return ['user' => $hero, 'speaker' => 'Table', 'type' => 'text', 'projectComplete' => $title,
        'message' => 'Project complete! ' . $title . ' (' . player_display_name($hero) . ')'];
}

function handleRollStatusUpdate($dataFile)
{
    if (!isset($_SESSION['user']) || $_SESSION['user'] !== 'GM') {
        echo json_encode(['success' => false, 'error' => 'Only GM can modify roll status']);
        exit;
    }

    $messageId = isset($_POST['messageId']) ? trim($_POST['messageId']) : '';
    $status = isset($_POST['status']) ? strtolower(trim($_POST['status'])) : '';
    $allowed = ['pending', 'accepted', 'denied'];

    if ($messageId === '' || !in_array($status, $allowed, true)) {
        echo json_encode(['success' => false, 'error' => 'Invalid request']);
        exit;
    }

    // Serialize project-roll decisions across GM tabs. This makes the
    // pending-to-terminal transition atomic and prevents duplicate awards.
    $decisionLock = acquireChatRollDecisionLock($dataFile);
    if ($decisionLock === null) {
        echo json_encode(['success' => false, 'error' => 'Unable to lock project roll decision']);
        exit;
    }

    $messages = loadChatMessages($dataFile, true);
    $updatedMessage = null;
    $awardResult = null;
    $awardError = null;
    $choices = [];
    $messageFound = false;
    $statusChanged = false;

    foreach ($messages as &$message) {
        if (!isset($message['id']) || $message['id'] !== $messageId) {
            continue;
        }

        $messageFound = true;

        $messageType = sanitizeMessageType($message['type'] ?? 'text');
        if ($messageType !== 'project_roll') {
            break;
        }

        if (!isset($message['payload']) || !is_array($message['payload'])) {
            $message['payload'] = [];
        }

        $sanitizedPayload = sanitizeRollPayload('project_roll', $message['payload']);
        $previousStatus = $sanitizedPayload['status'] ?? 'pending';
        $resolvedStatus = resolveProjectRollStatusTransition($previousStatus, $status);

        // Accept/deny is a one-time decision. A stale second GM tab must not
        // reverse a completed decision or award the same project roll twice.
        if ($previousStatus !== 'pending') {
            $sanitizedPayload['status'] = $resolvedStatus;
            $message['payload'] = $sanitizedPayload;
            $updatedMessage = $message;
            break;
        }

        $sanitizedPayload['status'] = $resolvedStatus;
        $statusChanged = $resolvedStatus !== $previousStatus;

        $awardResult = applyProjectRollAward($sanitizedPayload, $messageId, $status === 'accepted',
            array_column($messages, 'id'), (string)($message['user'] ?? ''), sanitizeProjectIdentifier($_POST['targetProject'] ?? ''));
        if ($status === 'accepted' || $awardResult !== null) {

            if (!is_array($awardResult) || isset($awardResult['error'])) {
                $awardError = is_array($awardResult) && isset($awardResult['error'])
                    ? $awardResult['error']
                    : 'Failed to award project roll.';
                $choices = $awardResult['choices'] ?? [];
                $awardResult = null;
                break;
            }

            $sanitizedPayload['status'] = 'accepted';
            $statusChanged = true;
            $sanitizedPayload['projectId'] = $awardResult['projectId'];
            $sanitizedPayload['projectName'] = $awardResult['projectName'] ?? $sanitizedPayload['projectName'];
            if (isset($awardResult['projectIndex'])) {
                $sanitizedPayload['projectIndex'] = $awardResult['projectIndex'];
            }
        }

        $message['payload'] = $sanitizedPayload;
        $updatedMessage = $message;
        break;
    }

    if ($updatedMessage === null && !$messageFound) {
        echo json_encode(['success' => false, 'error' => 'Message not found']);
        exit;
    }

    if ($awardError !== null) {
        echo json_encode(['success' => false, 'error' => $awardError, 'choices' => $choices]);
        exit;
    }

    // Save the public announcement and accepted status together. On a failed chat
    // write, the character receipt reproduces the same completion on retry.
    unset($message);
    $previous = [];
    if ($statusChanged && !empty($awardResult['completed'])) {
        $previous = $messages;
        $messages[] = ['id' => uniqid('msg_', true), 'timestamp' => nextChatTimestamp($messages)]
            + projectCompletionLine($awardResult['character'], $awardResult['projectName']);
        $messages = array_slice($messages, -100);
    }
    if (!saveChatMessages($dataFile, $messages, $previous)) {
        $error = $awardResult ? 'Points recorded. Retry approval to finish updating chat. The award will count once.' : 'Failed to update message';
        echo json_encode(['success' => false, 'error' => $error]);
        exit;
    }

    fclose($decisionLock);
    broadcastChatUpdate('roll-status');

    echo json_encode([
        'success' => true,
        'message' => $updatedMessage,
        'award' => $awardResult,
        'changed' => $statusChanged
    ]);
    exit;
}

function generateChatThumbnail($sourcePath, $mimeType, $uploadsDir, $originalName) {
    $imageTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (!in_array($mimeType, $imageTypes)) {
        return null;
    }

    $imageInfo = @getimagesize($sourcePath);
    if ($imageInfo === false) {
        return null;
    }

    $origWidth = $imageInfo[0];
    $origHeight = $imageInfo[1];

    $maxWidth = 400;
    $maxHeight = 300;

    if ($origWidth <= $maxWidth && $origHeight <= $maxHeight) {
        return null; // Already small enough
    }

    $ratio = min($maxWidth / $origWidth, $maxHeight / $origHeight);
    $newWidth = (int) round($origWidth * $ratio);
    $newHeight = (int) round($origHeight * $ratio);

    switch ($mimeType) {
        case 'image/jpeg':
            $sourceImage = @imagecreatefromjpeg($sourcePath);
            break;
        case 'image/png':
            $sourceImage = @imagecreatefrompng($sourcePath);
            break;
        case 'image/gif':
            $sourceImage = @imagecreatefromgif($sourcePath);
            break;
        case 'image/webp':
            $sourceImage = @imagecreatefromwebp($sourcePath);
            break;
        default:
            return null;
    }

    if (!$sourceImage) {
        return null;
    }

    $thumbnail = imagecreatetruecolor($newWidth, $newHeight);
    if (!$thumbnail) {
        imagedestroy($sourceImage);
        return null;
    }

    // Preserve transparency for PNG and WebP
    if ($mimeType === 'image/png' || $mimeType === 'image/webp') {
        imagealphablending($thumbnail, false);
        imagesavealpha($thumbnail, true);
        $transparent = imagecolorallocatealpha($thumbnail, 0, 0, 0, 127);
        imagefilledrectangle($thumbnail, 0, 0, $newWidth, $newHeight, $transparent);
    }

    imagecopyresampled($thumbnail, $sourceImage, 0, 0, 0, 0, $newWidth, $newHeight, $origWidth, $origHeight);

    $thumbName = 'thumb_' . $originalName;
    $thumbPath = rtrim($uploadsDir, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . $thumbName;

    $saved = false;
    switch ($mimeType) {
        case 'image/jpeg':
            $saved = imagejpeg($thumbnail, $thumbPath, 80);
            break;
        case 'image/png':
            $saved = imagepng($thumbnail, $thumbPath, 6);
            break;
        case 'image/gif':
            $saved = imagegif($thumbnail, $thumbPath);
            break;
        case 'image/webp':
            $saved = imagewebp($thumbnail, $thumbPath, 80);
            break;
    }

    imagedestroy($sourceImage);
    imagedestroy($thumbnail);

    if ($saved) {
        return 'chat_uploads/' . $thumbName;
    }

    return null;
}

function handleChatUpload($uploadsDir) {
    if (!isset($_SESSION['user'])) {
        echo json_encode(['success' => false, 'error' => 'Not authenticated']);
        exit;
    }

    if (!isset($_FILES['file'])) {
        echo json_encode(['success' => false, 'error' => 'No file uploaded']);
        exit;
    }

    $file = $_FILES['file'];
    if ($file['error'] !== UPLOAD_ERR_OK) {
        echo json_encode(['success' => false, 'error' => 'Upload failed']);
        exit;
    }

    $maxSize = 5 * 1024 * 1024; // 5 MB
    if ($file['size'] > $maxSize) {
        echo json_encode(['success' => false, 'error' => 'File is too large']);
        exit;
    }

    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mimeType = $finfo->file($file['tmp_name']);
    $allowedTypes = [
        'image/jpeg' => '.jpg',
        'image/png' => '.png',
        'image/gif' => '.gif',
        'image/webp' => '.webp',
        'application/pdf' => '.pdf'
    ];

    if (!isset($allowedTypes[$mimeType])) {
        echo json_encode(['success' => false, 'error' => 'Unsupported file type']);
        exit;
    }

    if (!is_dir($uploadsDir)) {
        mkdir($uploadsDir, 0755, true);
    }

    $safeName = uniqid('chat_', true) . $allowedTypes[$mimeType];
    $destination = rtrim($uploadsDir, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . $safeName;

    if (!move_uploaded_file($file['tmp_name'], $destination)) {
        echo json_encode(['success' => false, 'error' => 'Failed to store upload']);
        exit;
    }

    $relativePath = 'chat_uploads/' . $safeName;

    $response = [
        'success' => true,
        'url' => $relativePath,
        'filename' => $safeName,
        'mime' => $mimeType
    ];

    $thumbnailUrl = generateChatThumbnail($destination, $mimeType, $uploadsDir, $safeName);
    if ($thumbnailUrl !== null) {
        $response['thumbnailUrl'] = $thumbnailUrl;
    }

    echo json_encode($response);
    exit;
}

/**
 * The time of a chat message as a number, to the millisecond, or false when it is not a time.
 */
function chatTimestampValue($timestamp)
{
    if (!is_string($timestamp) || trim($timestamp) === '') {
        return false;
    }

    try {
        return (float) (new DateTimeImmutable($timestamp))->format('U.v');
    } catch (Throwable $e) {
        return false;
    }
}

/**
 * The time to write on the next chat message: now, to the millisecond, and always later than the last message
 * already there. Pages ask for "everything after the last time I have", so two messages must never carry the
 * same time (with whole seconds they often did, and the second was then never sent to a page that had fetched
 * in between).
 */
function nextChatTimestamp(array $messages): string
{
    $now = new DateTimeImmutable('now');
    $last = end($messages);
    $lastTime = is_array($last) ? chatTimestampValue($last['timestamp'] ?? null) : false;
    $nowTime = (float) $now->format('U.v');

    // Never more than a moment ahead of the clock: a stored time far in the future is not chased.
    if ($lastTime !== false && $lastTime >= $nowTime && $lastTime - $nowTime < 5) {
        $next = DateTimeImmutable::createFromFormat('U.u', sprintf('%.6F', $lastTime + 0.001));
        if ($next !== false) {
            $now = $next->setTimezone($now->getTimezone());
        }
    }

    return $now->format('Y-m-d\TH:i:s.vP');
}

function askTestFile(): string
{
    return __DIR__ . '/data/ask_tests.json';
}

/**
 * Every hero's sheet, or null when the file is there and could not be read (it is being written): a roll must
 * never be made from numbers that were not read.
 */
function askTestSheets(): ?array
{
    $file = __DIR__ . '/character_sheet/data/character_sheets.json';
    if (!is_file($file)) {
        return [];
    }

    for ($try = 0; $try < 4; $try++) {
        $handle = @fopen($file, 'r');
        if ($handle !== false) {
            $content = flock($handle, LOCK_SH) ? stream_get_contents($handle) : '';
            flock($handle, LOCK_UN);
            fclose($handle);
            $decoded = json_decode((string) $content, true);
            if (is_array($decoded)) {
                return $decoded;
            }
        }
        usleep(60000);
    }

    return null;
}

/**
 * Adds a line the site itself writes to the chat (a test asked for privately, a test's result).
 */
function appendChatLine($dataFile, $maxMessages, array $line): array
{
    $lock = lockChatHistory($dataFile);
    $previous = $messages = loadChatMessages($dataFile, true);
    $entry = ['id' => uniqid('msg_', true), 'timestamp' => nextChatTimestamp($messages)] + $line;
    $messages[] = $entry;
    $messages = pruneWhisperMessages($messages, 5);
    if (count($messages) > $maxMessages) {
        $messages = array_slice($messages, -1 * $maxMessages);
    }
    if (!saveChatMessages($dataFile, $messages, $previous)) {
        throw new RuntimeException('Failed to save chat message.');
    }

    return $entry;
}

/**
 * The Director asks heroes for a test; each player answers; the roll is made here (includes/ask-test.php).
 *
 *   chat_test_ask    the Director: heroes (JSON list), characteristics (JSON list, may be empty), private (1 or 0)
 *   chat_test_state  anyone signed in: the tests they may see (a hero sees only their own row)
 *   chat_test_sheet  a hero: their own characteristics and skills, and the five skill groups
 *   chat_test_roll   a hero who was asked: test, characteristic, skill, edge (-1, 0, 1), extra
 *   chat_test_cancel the Director: test. Every hero still waiting on it is let off ("cancelled"); rolls stay.
 */
function handleAskTest($action, $dataFile, $maxMessages, array $participants)
{
    $answer = static function (array $body): void {
        echo json_encode($body);
        exit;
    };
    $refuse = static function (string $why) use ($answer): void {
        $answer(['success' => false, 'error' => $why]);
    };

    $user = isset($_SESSION['user']) && is_string($_SESSION['user']) ? $_SESSION['user'] : '';
    if ($user === '') {
        $refuse('Not authenticated');
    }

    $isGm = $user === 'GM';
    $heroes = array_values(array_diff(array_keys($participants), ['GM']));
    $isHero = in_array($user, $heroes, true);
    $file = askTestFile();
    $now = time();

    try {
        if ($action === 'test_state') {
            $tests = AskTest::read($file, $stamp);
            if (isset($_POST['stamp']) && $_POST['stamp'] === $stamp) {
                $answer(['success' => true, 'stamp' => $stamp, 'unchanged' => true]);
            }
            $answer(['success' => true, 'stamp' => $stamp, 'tests' => AskTest::visibleTo($tests, $user, $isGm, $now)]);
        }

        if ($action === 'test_sheet') {
            if (!$isHero) {
                $refuse('Only a hero has a sheet to roll from.');
            }
            $sheets = askTestSheets();
            if ($sheets === null) {
                $refuse('Your sheet could not be read just now. Try again.');
            }
            $sheet = AskTest::sheetOf($sheets, $user);
            $answer(['success' => true, 'hero' => $user, 'stats' => $sheet['stats'], 'skills' => (object) $sheet['skills'], 'groups' => AskTest::groups($sheet)]);
        }

        if ($action === 'test_ask') {
            if (!$isGm) {
                $refuse('Only the Director asks for a test.');
            }
            $named = json_decode((string) ($_POST['heroes'] ?? ''), true);
            $asked = array_values(array_intersect($heroes, array_filter(is_array($named) ? $named : [], 'is_string')));
            if (!$asked) {
                $refuse('Pick a hero.');
            }
            $private = ($_POST['private'] ?? '') === '1';
            if ($private && count($asked) !== 1) {
                $refuse('A private test is for one hero.');
            }
            $characteristics = AskTest::characteristics(json_decode((string) ($_POST['characteristics'] ?? ''), true));
            $test = AskTest::create($asked, $characteristics, $private, $now);
            AskTest::change($file, static function (array $tests) use ($test, $private, $asked, $dataFile, $maxMessages) {
                $tests[] = $test;
                // Asked privately, it is said in that hero's whispers; asked of the table, the pop-ups say it.
                if ($private) {
                    appendChatLine($dataFile, $maxMessages, ['user' => 'GM', 'message' => 'Test: ' . AskTest::asks($test), 'type' => 'whisper', 'target' => $asked[0]]);
                }
                return ['tests' => $tests];
            });
            broadcastChatUpdate('test');
            $tests = AskTest::read($file, $stamp);
            $answer(['success' => true, 'id' => $test['id'], 'stamp' => $stamp, 'tests' => AskTest::visibleTo($tests, $user, true, $now)]);
        }

        if ($action === 'test_cancel') {
            if (!$isGm) {
                $refuse('Only the Director cancels a test.');
            }
            $id = is_string($_POST['test'] ?? null) ? $_POST['test'] : '';
            $result = AskTest::change($file, static function (array $tests) use ($id, $now) {
                foreach ($tests as $index => $test) {
                    if (($test['id'] ?? '') !== $id) continue;
                    foreach ($test['rows'] as $hero => $row) {
                        if (($row['status'] ?? '') === 'waiting') $tests[$index]['rows'][$hero] = ['status' => 'cancelled', 'cancelledAt' => $now];
                    }
                    return ['tests' => $tests];
                }
                return ['error' => 'That test is not here any more.'];
            });
            if (is_array($result) && isset($result['error'])) {
                $refuse($result['error']);
            }
            broadcastChatUpdate('test');
            $tests = AskTest::read($file, $stamp);
            $answer(['success' => true, 'stamp' => $stamp, 'tests' => AskTest::visibleTo($tests, $user, true, $now)]);
        }

        if ($action === 'test_roll') {
            if (!$isHero) {
                $refuse('Only a hero who was asked rolls a test.');
            }
            $id = is_string($_POST['test'] ?? null) ? $_POST['test'] : '';
            $sheets = askTestSheets();
            if ($sheets === null) {
                $refuse('Your sheet could not be read just now. Try again.');
            }
            $sheet = AskTest::sheetOf($sheets, $user);
            $choice = [
                'characteristic' => $_POST['characteristic'] ?? '',
                'skill' => $_POST['skill'] ?? '',
                'edge' => is_numeric($_POST['edge'] ?? null) ? (int) $_POST['edge'] : 0,
                'extra' => $_POST['extra'] ?? 0,
            ];
            $result = AskTest::change($file, static function (array $tests) use ($id, $user, $sheet, $choice, $now, $dataFile, $maxMessages) {
                foreach ($tests as $index => $test) {
                    if (($test['id'] ?? '') !== $id) {
                        continue;
                    }
                    if (!isset($test['rows'][$user])) {
                        return ['error' => 'That test is not asking you.'];
                    }
                    if (($test['rows'][$user]['status'] ?? '') !== 'waiting') {
                        return ['error' => 'You have already rolled this test.'];
                    }
                    // The dice are rolled here, never on the player's page.
                    $row = AskTest::roll($test, $sheet, $choice, [random_int(1, 10), random_int(1, 10)], $now);
                    $tests[$index]['rows'][$user] = $row;
                    $words = 'Test: ' . AskTest::words($row);
                    // Asked privately, the result goes back in the whispers; otherwise it is a chat line that
                    // only the roller and the Director are sent. Written while the tests are held, so two heroes
                    // rolling at once cannot lose a line.
                    appendChatLine($dataFile, $maxMessages, !empty($test['private'])
                        ? ['user' => $user, 'message' => $words, 'type' => 'whisper', 'target' => 'GM']
                        : ['user' => $user, 'message' => $words, 'type' => 'text', 'only' => [$user, 'GM']]);
                    return ['tests' => $tests, 'row' => $row + ['words' => AskTest::words($row)]];
                }
                return ['error' => 'That test is no longer there.'];
            });
            if (isset($result['error'])) {
                $answer(['success' => false, 'error' => $result['error'], 'stamp' => AskTest::stamp($file)]);
            }
            broadcastChatUpdate('test');
            $answer(['success' => true, 'row' => $result['row'], 'stamp' => AskTest::stamp($file)]);
        }
    } catch (InvalidArgumentException $e) {
        $refuse($e->getMessage());
    } catch (Throwable $e) {
        error_log('[Ask test] ' . $e->getMessage());
        $refuse('The test could not be saved. Try again.');
    }

    $refuse('Invalid chat action');
}
