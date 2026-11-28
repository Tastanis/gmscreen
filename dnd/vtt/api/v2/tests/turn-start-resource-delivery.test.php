<?php
declare(strict_types=1);

require_once __DIR__ . '/../../../lib/SyncV2Store.php';

$roster = tmpfile();
fwrite($roster, '["zepha","cal"]');
fflush($roster);
putenv('VTT_PLAYER_ROSTER_PATH=' . stream_get_meta_data($roster)['uri']);
$store = new SyncV2Store(':memory:', 'turn-delivery');
$store->migrateLegacyPlacements(['placements' => ['arena' => [
    ['id' => 'hero', 'team' => 'ally', 'metadata' => ['profileId' => 'Zepha']],
    ['id' => 'practice-dummy', 'team' => 'ally', 'metadata' => ['testDummy' => []]],
]]]);

function command(SyncV2Store $store, string $type, string $actor, array $payload): array
{
    $revision = $store->getSnapshot()['revision'];
    $result = $store->acceptCombatCommand([
        'type' => $type, 'operationId' => 'delivery-' . $revision, 'sceneId' => 'arena',
        'baseRevision' => $revision, 'payload' => $payload,
    ], $actor, $actor === 'GM');
    if ($result['status'] !== 'accepted') {
        throw new RuntimeException('Unexpected ' . $type . ' result: ' . json_encode($result));
    }
    return $result['event']['payload']['transition'];
}

function checkDelivery(SyncV2Store $store, string $actor, ?string $recipient, string $token = 'hero'): void
{
    $payload = ['combatantId' => $token];
    $transition = command($store, 'turn.start', $actor, $payload);
    if (($transition['turnStartResourceRecipientId'] ?? null) !== $recipient
        || $transition['interactionOwnerId'] !== $actor) {
        throw new RuntimeException('Unexpected delivery or turn owner: ' . json_encode($transition));
    }
    command($store, 'turn.cancel', $actor, $payload);
}

command($store, 'combat.start', 'GM', ['startingTeam' => 'ally']);
checkDelivery($store, 'GM', 'gm');         // A solo Director starts a player's turn.
checkDelivery($store, 'zepha', 'zepha');   // Starting one's own turn establishes presence for this decision.
// Brandon, November 26, 2026: "I do want players to be able to take other players turns sometimes. So it says if the
// director took their turn but should also do the same for other players." A teammate who starts an absent hero's
// turn is taking it, and answers for it (it used to stay with the absent seat, or go to a present Director).
checkDelivery($store, 'cal', 'cal');       // A teammate takes the turn while both other seats are away.
$store->touchPresence('GM', true);
checkDelivery($store, 'cal', 'cal');       // ...and while only the Director is present: still the one taking the turn.
$store->touchPresence('Zepha', false);
checkDelivery($store, 'GM', 'zepha');      // A connected player takes precedence over the Director.
checkDelivery($store, 'cal', 'zepha');     // ...and over a teammate who started their turn for them.
checkDelivery($store, 'GM', null, 'practice-dummy');
echo "Turn start routed to the intended seat in all seven cases.\n";
