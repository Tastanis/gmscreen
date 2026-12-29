<?php
declare(strict_types=1);

require_once __DIR__ . '/_common.php';
require_once __DIR__ . '/../../lib/RecordedStrikes.php';
require_once __DIR__ . '/../monster_helpers.php';
require_once __DIR__ . '/../../../character_sheet/AbilityCatalog.php';

try {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') vttSyncV2Respond(405, ['success' => false]);
    $auth = vttSyncV2RequireAuthenticated();
    $scene = $_GET['sceneId'] ?? null;
    if (!is_string($scene) || !$scene || strlen($scene) > 160) vttSyncV2Respond(422, ['success' => false]);
    $state = vttSyncV2Store()->getSnapshot()['state'];
    if (RecordedStrikes::activeScene($state, !empty($auth['isGM'])) !== $scene) {
        vttSyncV2Respond(409, ['success' => false, 'error' => 'The active scene changed.']);
    }
    $config = $state['sceneConfig'][$scene] ?? [];
    $visible = static fn ($token) => !vttSyncV2PlacementHiddenForPlayer($token, $config);
    $heroes = static function (array $ids): array {
        $refs = array_map(static fn ($id) => ['catalogId' => $id], $ids);
        return AbilityCatalog::forSheet(__DIR__ . '/../../../character_sheet/data', ['actions' => ['mains' => $refs]])['abilities'];
    };
    $follow = $_GET['follow'] ?? '';
    if (!is_string($follow) || strlen($follow) > 160) vttSyncV2Respond(422, ['success' => false]);
    $records = $follow !== ''
        ? RecordedStrikes::followUp($state, $scene, $follow, $visible, $heroes)
        : RecordedStrikes::forScene($state, $scene, $visible, $heroes, static fn (string $id) => findMonsterById($id));
    $combat = $state['combat'][$scene] ?? [];
    vttSyncV2Respond(200, ['success' => true, 'records' => $records,
        'encounterId' => $combat['encounterId'] ?? null, 'round' => $combat['round'] ?? null]);
} catch (Throwable $error) {
    vttSyncV2HandleFailure($error);
}
