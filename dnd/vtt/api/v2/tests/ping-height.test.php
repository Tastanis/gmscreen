<?php
declare(strict_types=1);
// Brandon, October 12, 2026: "The pings have the same issue, being drawn on the lowest part of the map instead of
// the level you click on." A ping carries the height of what was clicked (in squares) so every page draws it on
// that floor. The browser's side is height-of-pings-and-auras.test.mjs.
require_once __DIR__ . '/../../../lib/SyncV2Store.php';
function pingCheck(bool $ok, string $message): void { if (!$ok) throw new RuntimeException($message); }

$database = sys_get_temp_dir() . '/vtt-ping-' . bin2hex(random_bytes(6)) . '.sqlite';
$store = new SyncV2Store($database);
try {
    $store->migrateLegacyPlacements(['placements'=>['scene'=>[
        ['id'=>'caster', 'name'=>'Caster', 'team'=>'enemy', 'column'=>1, 'row'=>2],
        ['id'=>'secret', 'hidden'=>true, 'column'=>4, 'row'=>3],
        ['id'=>'friend', 'team'=>'ally', 'column'=>2, 'row'=>2],
    ]]]);
    $send = static function (string $id, array $ping, string $actor = 'cal', bool $gm = false) use ($store) {
        $snap = $store->getSnapshot();
        return $store->acceptBoardDomainCommand(['type'=>'ping.add','operationId'=>'ping-height-' . $id,'sceneId'=>'scene','entityId'=>$id,'baseRevision'=>$snap['revision'],'payload'=>['ping'=>$ping]], $actor, $gm);
    };
    $result = $send('up', ['x'=>0.5, 'y'=>0.25, 'z'=>6.5, 'type'=>'ping']);
    $kept = $store->getSnapshot()['state']['pings']['up'] ?? null;
    pingCheck($result['status'] === 'accepted' && ($kept['z'] ?? null) === 6.5 && $kept['x'] === 0.5 && $kept['authorId'] === 'cal', 'A ping on a floor above keeps its height: ' . json_encode($kept));
    pingCheck(($result['event']['payload']['ping']['z'] ?? null) === 6.5, 'and every page is told it: ' . json_encode($result['event']['payload'] ?? null));
    $send('ground', ['x'=>0.5, 'y'=>0.25, 'type'=>'focus'], 'gm', true);
    $ground = $store->getSnapshot()['state']['pings']['ground'];
    pingCheck(!array_key_exists('z', $ground) && $ground['type'] === 'focus', 'A ping that says no height is on the ground, as before: ' . json_encode($ground));
    $send('zero', ['x'=>0.1, 'y'=>0.1, 'z'=>0]);
    pingCheck(!array_key_exists('z', $store->getSnapshot()['state']['pings']['zero']), 'and so is one at height nought');
    $send('pit', ['x'=>0.1, 'y'=>0.1, 'z'=>-8]);
    pingCheck((float) ($store->getSnapshot()['state']['pings']['pit']['z'] ?? 0) === -8.0, 'A ping down a pit keeps its depth');
    foreach (['high', [3], 2000000] as $k => $bad) {
        try { $send('bad' . $k, ['x'=>0.1, 'y'=>0.1, 'z'=>$bad]); pingCheck(false, "A height of " . json_encode($bad) . ' was accepted'); }
        catch (InvalidArgumentException $error) { pingCheck(str_contains($error->getMessage(), 'height must be a number'), 'A height that is not a number is refused plainly: ' . $error->getMessage()); }
    }
    // Brandon, October 2026: only the Director's Alt+right-click moves everyone's view, to his exact camera.
    $camera = ['position'=>[1.5, 20, -3.25], 'target'=>[0, 0, 4]];
    $send('look', ['x'=>0.2, 'y'=>0.2, 'type'=>'focus', 'camera'=>$camera], 'gm', true);
    $look = $store->getSnapshot()['state']['pings']['look'];
    pingCheck($look['type'] === 'focus' && $look['camera'] == $camera, "The Director's view-move carries his camera: " . json_encode($look));
    $send('mine', ['x'=>0.2, 'y'=>0.2, 'type'=>'focus', 'camera'=>$camera]);
    $mine = $store->getSnapshot()['state']['pings']['mine'];
    pingCheck($mine['type'] === 'ping' && !array_key_exists('camera', $mine), "A player's view-move is an ordinary ping: " . json_encode($mine));
    foreach ([['position'=>[1, 2], 'target'=>[0, 0, 0]], ['position'=>[1, 2, 'x'], 'target'=>[0, 0, 0]], ['position'=>[1, 2, 3e9], 'target'=>[0, 0, 0]], 'up'] as $k => $bad) {
        $send('cam' . $k, ['x'=>0.2, 'y'=>0.2, 'type'=>'focus', 'camera'=>$bad], 'gm', true);
        pingCheck(!array_key_exists('camera', $store->getSnapshot()['state']['pings']['cam' . $k]), 'A camera that is not two sets of three numbers is dropped: ' . json_encode($bad));
    }
    $send('plain', ['x'=>0.2, 'y'=>0.2, 'type'=>'ping', 'camera'=>$camera], 'gm', true);
    pingCheck(!array_key_exists('camera', $store->getSnapshot()['state']['pings']['plain']), 'An ordinary ping carries no camera');
    $before = $store->getSnapshot()['state'];
    $visual = ['type'=>'miniEffect','sourceId'=>'caster','slot'=>0];
    $played = $send('burst', $visual + ['camera'=>$camera, 'x'=>1, 'name'=>'Never send this'], 'gm', true);
    pingCheck($played['event']['payload'] === ['ping'=>$visual], 'A cue has no coordinates, names or camera.');
    pingCheck($store->getSnapshot()['state'] === $before, 'The animation leaves the world and saved pings intact.');
    pingCheck($send('burst',$visual,'gm',true)['idempotent'], 'A repeated command is only accepted once.');
    foreach ([
        ['secret', 0, true], ['missing', 0, true], ['caster', 0, false],
        ['caster', -1, true], ['caster', 256, true], ['caster', '0', true],
    ] as $k=>[$source,$slot,$gm]) {
        try {
            $send('reject-'.$k, ['type'=>'miniEffect','sourceId'=>$source,'slot'=>$slot], $gm?'gm':'cal', $gm);
            pingCheck(false, 'Unexpected effect accepted for case ' . $k);
        } catch (InvalidArgumentException $expected) {}
    }
    pingCheck($send('party', ['type'=>'miniEffect','sourceId'=>'friend','slot'=>1])['status']==='accepted',
        'Player-controlled tokens may also share registered effects.');
    unset($store);
} finally { @unlink($database); }
echo "ping height: a ping carries the height of what was clicked; the Director's view-move carries his camera\n";
