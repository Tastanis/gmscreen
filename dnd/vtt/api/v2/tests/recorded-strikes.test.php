<?php
declare(strict_types=1);
require_once __DIR__.'/../../../lib/RecordedStrikes.php';
function checkStrike(bool $ok, string $message): void { if (!$ok) throw new RuntimeException($message); }
$auto = ['keywords'=>['Strike','Weapon'], 'cards'=>[['type'=>'powerRoll','attribute'=>'Might']]];
$base = ['name'=>'Slam', 'actionId'=>'body:action:Slam', 'cost'=>'', 'encounterId'=>'fight', 'round'=>1, 'at'=>3, 'keywords'=>['strike']];
$card = ['name'=>'Slam','automation'=>$auto,'effect'=>'GM description'];
$monster = ['id'=>'ogre','abilities'=>['action'=>[$card, ['name'=>'Secret']]],'stamina'=>100];
$body = ['id'=>'body','name'=>'Ogre','monster'=>$monster,'abilityLog'=>[$base]];
$pc = ['id'=>'hero','name'=>'Hero','abilityLog'=>[
    array_replace($base,['name'=>'Spike','catalogId'=>'spike','cost'=>'5 Essence','at'=>10]),
    array_replace($base,['name'=>'Spike','catalogId'=>'spike','cost'=>'5 Essence','at'=>11]),
    array_replace($base,['name'=>'Unlinked custom strike']),
]];
$scene = ['combat'=>['scene'=>['active'=>true,'encounterId'=>'fight','round'=>1]],'placements'=>['scene'=>[$pc,$body]]];
$read = static function (array $state) use ($monster,$auto) {
    return RecordedStrikes::forScene($state,'scene',static fn ($p) => empty($p['hidden']),
        static fn ($ids) => ['spike'=>['name'=>'Spike','automation'=>$auto]],
        static fn ($id) => $id === 'ogre' ? $monster : null);
};
$actual = $read($scene);
checkStrike(array_column($actual,'name') === ['Spike','Slam'], 'Only recorded strikes, newest first and no duplicate.');
checkStrike(array_column($actual,'cost') === [5,0], 'Printed prices.');
checkStrike(!preg_match('/stamina|GM description|Secret|ogre|Unlinked/', json_encode($actual)), 'No private sheet, custom or monster fields.');
checkStrike($actual[0]['catalogId'] === 'spike', 'Reference the public catalog only, never a sheet id.');
$state = $scene;
$state['placements']['scene'][0]['abilityLog'][0]['cost']='Free!';
$state['placements']['scene'][0]['abilityLog'][1]['cost']='1 Malice';
checkStrike(array_column($read($state),'cost') === [0,0], 'Free with punctuation is a real stored price.');
$state['routing'] = ['activeSceneId'=>'prep', 'playerActiveSceneId'=>'scene'];
checkStrike(RecordedStrikes::activeScene($state, false) === 'scene' && RecordedStrikes::activeScene($state, true) === 'prep', 'Separate player and director scenes.');
$state['routing']['playerMapDisabled'] = true;
checkStrike(RecordedStrikes::activeScene($state, false) === null, 'Respect disabled player map.');
$later = $auto;
$later['cards'][] = ['type'=>'trigger','match'=>['event'=>'move']];
$lookup = static fn ($ids) => ['spike'=>['name'=>'Spike','automation'=>$later]];
$follow = static fn ($s) => RecordedStrikes::followUp($s, 'scene', 'spike', static fn($p) => empty($p['hidden']), $lookup);
checkStrike($follow($scene) === [], 'Observing a strike alone cannot open its delayed rider.');
$waiting = $scene;
$waiting['placements']['scene'][0]['runtimeTriggers'][] = ['copyCatalogId'=>'spike'];
$waiting['combat']['scene']['round']++;
checkStrike(array_column($follow($waiting)[0]['automation']['cards'], 'type') === ['trigger'], 'An armed copy persists across the round without replaying the attack.');
$waiting['placements']['scene'][0]['hidden'] = true;
checkStrike($follow($waiting) === [], 'Hidden watchers stay private.');
foreach ([['cost'=>'1 Malice'],['spent'=>[['resource'=>'Malice','amount'=>2]]],['round'=>2],['encounterId'=>'earlier'],
    ['keywords'=>['area']],['name'=>'Secret'],['actionId'=>'body:malice:Slam']] as $diff) {
    $state = $scene;
    $state['placements']['scene'][1]['abilityLog']=[array_replace($base,$diff)];
    checkStrike(array_column($read($state),'name') === ['Spike'], 'Excluded '.json_encode($diff));
}
$state = $scene;
$state['placements']['scene'][1]['monster']['abilities']['action'][0]['automation']['cards'][0]['attribute']='Presence';
checkStrike(count($read($state)) === 1, 'An edited monster strike is not offered.');
$state['placements']['scene'][0]['hidden']=true;
checkStrike(!$read($state), 'Hidden actor is not offered.');
$state = $scene;
$state['combat']['scene']['active']=false;
checkStrike(!$read($state), 'Nothing outside combat.');
echo "recorded strikes passed\n";
