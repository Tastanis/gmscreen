<?php
declare(strict_types=1);
// Offline, read-only builder gate. Use with map-label-check.php and the art pieces file.
// A check imports the portable data in memory. No server, campaign or login is needed.
if (PHP_SAPI!=='cli') { http_response_code(404); exit; }
require_once __DIR__.'/../lib/SyncV2Store.php';
require_once __DIR__.'/../lib/ScenePackage.php';

function cell(int $column,int $row,int $size=1): array {
    return compact('column','row')+['width'=>$size,'height'=>$size,'movementMode'=>'ground'];
}
function reportMovement(array $package): array {
    $input=$package['domains']['sceneConfig']??null;
    if (!is_array($input)) throw new InvalidArgumentException('No scene configuration.');
    foreach ($input['environment']??[] as $field=>$part) SceneEnvironment::validate($field,$part['value']);
    $result=ScenePackage::prepareForNewScene($package,'scn-map-movement-check');
    // Derive the runtime object tops and summoned cubes, including those in
    // lower approaches and over a shaft. Keep authored counts separate.
    $c=WallCubes::withTemplates($result['package']['domains']['sceneConfig'],$result['package']['domains']['templates']??[]);
    $m=$c['environment']['walls']['value']; $map=$c['mapLevels']??[];
    $levels=['level-0'=>[],...array_column($map['levels']??[],null,'id')];
    $issues=[]; $stats=['imports'=>1,'standing'=>0,'floorPieces'=>0,'groups'=>0,'walkJoins'=>0,'diagonalJoins'=>0,'steepJoins'=>0,
        'overlappingApproaches'=>0,'up'=>0,'down'=>0,'disabled'=>0,'rampEnds'=>0,'doorsClosed'=>0];
    $add=static function(string $s) use (&$issues){$issues[]=$s;};
    if (!MapLabels::labelled($m)) $add('Missing walls.labels=1.');
    if (!empty($package['domains']['placements'])) $add('Remove witness tokens from the final export.');
    // Give authors a diagnostic before the client has to truncate a view
    // list or discard an invalid caption. Old, unnamed maps remain supported.
    $auth=$input['mapLevels']??[];
    $named=array_key_exists('baseName',$auth);
    $validTitle=static function($s):bool {
        return is_string($s) && trim($s)!=='' && preg_match('/^[^\x00-\x1f\x7f]{1,80}$/uD',$s) &&
            preg_match_all('/./us',$s)+preg_match_all('/[\x{10000}-\x{10ffff}]/u',$s)<=80;
    };
    if ($named&&!$validTitle($auth['baseName'])) $add('Use a short, nonempty mapLevels.baseName.');
    if (count($auth['levels']??[])>5) $add('Use at most five stored levels above the base. Extra decks can share a view.');
    $captioned=[];
    $plateIds=array_column($input['environment']['walls']['value']['roofs']??[],'id');
    $order=[];
    foreach ($auth['levels']??[] as $level) {
        $z=$level['elevationSquares']??null;$id=$level['id']??'?';
        if ($id==='level-0'||$id==='?'||$id==='') $add('Give every stored level a distinct ID. Leave level-0 virtual.');
        if ($named&&!$validTitle($level['name']??null)) $add("Level $id needs a short, nonempty display name.");
        if (array_key_exists('captionPrefixes',$level)) {
            $prefixes=$level['captionPrefixes'];
            if (!$named) $add("Level $id needs mapLevels.baseName to enable captions.");
            if (!is_array($prefixes)||!array_is_list($prefixes)||!$prefixes||count($prefixes)>24)
                $add("Level $id needs an array of 1 to 24 caption prefixes.");
            else foreach ($prefixes as $prefix) {
                if (!is_string($prefix)||!preg_match('/^[a-zA-Z0-9_.:-]{1,96}$/D',$prefix)) {
                    $add("Level $id has an invalid plate ID prefix.");
                    continue;
                }
                $found=false;
                foreach ($plateIds as $plateId) {
                    if (!is_string($plateId)||!str_starts_with($plateId,$prefix)) continue;
                    $found=true;
                    if (isset($captioned[$plateId])&&$captioned[$plateId]!==$id)
                        $add("Plate $plateId has competing view names on {$captioned[$plateId]} and $id.");
                    $captioned[$plateId]=$id;
                }
                if (!$found) $add("Level $id prefix $prefix matches no plate ID.");
            }
        }
        if (!is_numeric($z)||is_string($z)||$z<=0||floor((float)$z)!==(float)$z)
            $add("Level $id needs a positive whole elevationSquares. Use level-0 for the lowest area.");
        if (!isset($level['zIndex'])||isset($order[$level['zIndex']])) $add("Level $id needs a distinct zIndex.");
        $order[$level['zIndex']??0]=$z;
    }
    $bounds=$c['environment']['terrain']['value']['bounds']??null;
    $inside=static function(array $q)use($bounds){
        $x=$q['column'];$y=$q['row'];
        if (min($x,$y)<0) return false;
        return !$bounds||($x>=$bounds['left']&&$y>=$bounds['top']&&
            $x+1<=$bounds['left']+$bounds['width']&&$y+1<=$bounds['top']+$bounds['height']);
    };
    $rampIds=[];
    foreach ($input['environment']['walls']['value']['ramps']??[] as $r) {
        $name=$r['id']??'';
        if ($name===''||isset($rampIds[$name])) $add("Missing or duplicate ramp id $name.");
        $rampIds[$name]=true;
        if (!isset($r['fromLevel'],$r['toLevel'],$r['direction']))$add("Ramp $name needs fromLevel, toLevel and direction.");
        if ($r['height']<=$r['base']) $add("Ramp $name must rise from its base toward its direction.");
    }
    $surfaces=FloorSupport::surfaces($m);
    $plates=array_column($surfaces,null,'id');
    $before=$input['environment']['walls']['value']['roofs']??[];
    $used=[];
    foreach ($before as $s) {
        $id=$s['id']??'';
        if ($id===''||isset($used[$id])) $add("Missing or duplicate plate id $id.");
        $used[$id]=true;
        if (!isset($s['levelId'],$s['kind'])) $add("Plate $id needs kind and levelId.");
        if (!empty($s['broken'])) $add("Plate $id starts damaged.");
        $p=$plates[$id]??[];
        if (!in_array($s['kind']??'',['floor','roof'],true)||count($p['points']??[])<3)
            $add("Plate $id needs a valid kind and a polygon.");
        if (($s['kind']??'')==='floor'&&isset($s['material'])) {
            $ring=$p['points']??[];
            if ($ring) {
                $xs=array_column($ring,'x');$ys=array_column($ring,'y');
                $area=(ceil(max($xs))-floor(min($xs)))*(ceil(max($ys))-floor(min($ys)));
                if ($area>1000000) $add("Split oversize floor $id.");
                else {
                    $squares=FloorSupport::plateSquares($p,$levels[$p['levelId']]['cutouts']??[]);
                    if (!$squares) $add("Plate $id has no breakable squares after cutouts.");
                    $stats['floorPieces']=($stats['floorPieces']??0)+count($squares);
                }
            }
        }
        foreach(['walkGroup','climbEdges','height','points','holes','kind','material'] as $k) {
            if (($s[$k]??null)!==($p[$k]??null) && !($k==='points'&&!isset($s['points']))) {
                $add("$id changed $k during import. Ship explicit labels with the package.");
            }
        }
        if (isset($s['levelId'])&&($result['idMap']['levels'][$s['levelId']]??null)!==($p['levelId']??null))
            $add("$id did not keep the intended level.");
    }
    foreach ($m['segments']??[] as $w) {
        if (($w['interaction']??'')==='door') {
            if (($w['open']??null)!==false) $add('Close door '.$w['id'].' before packaging.');
            else $stats['doorsClosed']++;
        }
        if (!empty($w['broken'])) $add($w['id'].' starts broken.');
    }
    foreach (SurfaceLinks::check($surfaces,$m,$map) as $s) $add($s);
    $ground=static fn($p)=>WallMovement::terrain($p['column']+($p['width']??1)/2,$p['row']+($p['height']??1)/2,$c);
    $touch=static fn($p,$s)=>FloorSupport::intersects($p,$s,$levels[$s['levelId']??'level-0']['cutouts']??[]);
    $on=static fn($p,$s)=>[...$p,'levelId'=>$s['levelId']??'level-0','_supportSurfaceId'=>$s['id']??null];
    $base=static function(array $pos,float $h,?string $id=null,?string $level=null) use ($plates,$touch,$ground,$levels,$on){
        if (min($pos['column'],$pos['row'])<0) return null;
        foreach ($plates as $s) {
            if (($id!==null&&$s['id']!==$id)||($level!==null&&($s['levelId']??'level-0')!==$level)||
                ($s['kind']??'roof')!=='floor'||abs($s['height']-$h)>.125001||!empty($levels[$s['levelId']]['hidden']))continue;
            if ($touch($pos,$s))return $on($pos,$s);
        }
        if (($id===null||$id==='@terrain')&&($level===null||$level==='level-0')&&abs($ground($pos)-$h)<=.125001)return $on($pos,null);
        return null;
    };
    $rise=static function(array $from,array $to,array $target) use ($c){
        $feet=WallMovement::height($from,$c);
        $span=WallMovement::climbSpan($from,$to,$c,$feet,$target['height']+WallMovement::BODY);
        $crest=max([$target['height'],...array_column($span,'top')]);
        return LedgeClimb::resolve($from,$to,$c,['movementKind'=>'walk','path'=>[$from,$to],'ledgeClimb'=>[
            'approach'=>$from,'surfaceId'=>$target['id'],'levelId'=>$target['levelId'],'height'=>$target['height'],'crest'=>$crest]]);
    };
    $down=static function(array $from,array $to) use ($c,$ground,$map,$surfaces) {
        $edge=[];
        $floor=FloorGeometry::move($from,$to,$map,'walk',[],$surfaces,$ground,$edge);
        if (!$edge) throw new InvalidArgumentException('No usable edge here.');
        $f=LedgeClimb::walkLanding($from,$to,$c,['movementKind'=>'walk','climbDown'=>true],$edge,$floor);
        if ($f['levelId']!==$to['levelId']||$f['supportSurfaceId']!==$to['_supportSurfaceId'])
            throw new InvalidArgumentException('Descent ends on another surface.');
    };
    $groups=[]; $borders=[]; $corners=[];
    foreach ($plates as $id=>$s) {
        if (($s['kind']??'roof')!=='floor' || !empty($s['boxTop']) || !empty($s['templateCube'])) continue;
        $stats['standing']++;
        foreach ($s['climbEdges']??[] as $e) {
            if (!empty($e['disabled'])) {$stats['disabled']++;continue;}
            $x=$e['column'];$y=$e['row'];[$dx,$dy]=SurfaceLinks::SIDES[$e['side']];
            $label="$id $x,$y ".$e['side'];
            $to=$on(cell($x,$y),$s);
            if (!$inside($to)||!$inside(cell($x+$dx,$y+$dy))) {$add("$label leaves the playable bounds.");continue;}
            $from=$base(cell($x+$dx,$y+$dy),$e['base'],$e['from']??null);
            if (!$from) {$add("$label has no standing approach at its base.");continue;}
            if (!$touch($to,$s)||$touch($from,$s)) {$add("$label does not cross an exposed edge.");continue;}
            try {
                $rise($from,$to,$s); $stats['up']++;
                $down($to,$from); $stats['down']++;
            } catch (InvalidArgumentException $error) { $add("$label ".$error->getMessage()); }
        }
        if (!isset($s['walkGroup'])) continue;
        $g=$s['walkGroup']; $groups[$g][$id]=[];
        $ring=$s['points']??[];
        for ($i=0,$j=count($ring)-1;$i<count($ring);$j=$i++) {
            $a=$ring[$i];$b=$ring[$j];
            foreach ([['x','y'],['y','x']] as [$axis,$t]) {
                $k=(int)round($a[$axis]);
                if (abs($a[$axis]-$k)>1e-6||abs($b[$axis]-$k)>1e-6)continue;
                $lo=min($a[$t],$b[$t]);$hi=max($a[$t],$b[$t]);
                if($hi-$lo>10000)throw new InvalidArgumentException('Split unusually long map borders.');
                for($v=(int)floor($lo);$v<$hi-1e-6;$v++)$borders[$g]["$axis,$k,$v"][$id]=true;
            }
        }
    }

    $stats['groups']=count($groups);
    $step=MovementRules::get('stepUp');
    foreach($borders as $g=>$sections) foreach ($sections as $k=>$names) {
        if(count($names)<2)continue;
        [$axis,$line,$t]=explode(',',$k); $line=(int)$line; $t=(int)$t;
        $left=$axis==='x'?cell($line-1,$t):cell($t,$line-1);
        $right=$axis==='x'?cell($line,$t):cell($t,$line);
        foreach ($names as $a=>$_) foreach ($names as $b=>$unused) {
            if ($a===$b) continue;
            $src=$plates[$a];$dst=$plates[$b];
            if (!$touch($left,$src)||!$touch($right,$dst)||!SurfaceLinks::joined($src,$dst,$left,$right,$touch))continue;
            $groups[$g][$a][$b]=$groups[$g][$b][$a]=true;
            $from=$on($left,$src);$to=$on($right,$dst);
            if (abs($src['height']-$dst['height'])<=$step+1e-6) {
                $ok=true;
                foreach ([[$from,$to],[$to,$from]] as [$p,$q]) {
                    $s=FloorSupport::walkContact($p,$q,[],$surfaces,$map,$ground);
                    if (($s['id']??null)!==$q['_supportSurfaceId']) {
                        $add('Walking '.$p['_supportSurfaceId'].' to '.$q['_supportSurfaceId'].' finds '.($s['id']??'no contact').'.');
                        $ok=false;
                    }
                }
                if ($ok) {
                    $stats['walkJoins']++;
                    $corners[json_encode($from)][]=$to;
                    $corners[json_encode($to)][]=$from;
                }
            } else {
                [$lower,$higher,$upper]=$src['height']<$dst['height']?[$from,$to,$dst]:[$to,$from,$src];
                // Two roofs may meet at the eave. Test the exposed approach
                // only if it is explicitly named and physically covers the foot.
                foreach ($upper['climbEdges']??[] as $e) {
                    $sheet=$plates[$e['from']??'']??null;
                    [$dx,$dy]=SurfaceLinks::SIDES[$e['side']];
                    if (!$sheet || !empty($e['disabled']) || $e['column']!==$higher['column'] || $e['row']!==$higher['row']
                        || $e['column']+$dx!==$lower['column'] || $e['row']+$dy!==$lower['row'] || !$touch($lower,$sheet))continue;
                    $dz=$sheet['height']-$plates[$lower['_supportSurfaceId']]['height'];
                    if ($dz>0 && $dz<=FloorSupport::PLATE_REACH) {
                        $lower=$on($lower,$sheet);
                        $stats['overlappingApproaches']++;
                    }
                }
                try {
                    $rise($lower,$higher,$upper);
                    $down($higher,$lower);
                    $stats['steepJoins']++;
                } catch (InvalidArgumentException $e) { $add("Steep join $a and $b. ".$e->getMessage()); }
            }
        }
    }
    // An incline can pass every straight seam and still drop the user
    // on a diagonal. Discover expected pairs from two perpendicular,
    // verified edges in the same intermediate cell. Check both directions
    // once, without treating a corner alone as an edge or ignoring walls
    // in gameplay. This verifies support underfoot, not passage permission.
    $done=[];
    foreach ($corners as $neighbors) foreach ($neighbors as $p) foreach ($neighbors as $q) {
        if ($q['column']-$p['column']!==1||abs($q['row']-$p['row'])!==1) continue;
        $a=$p['_supportSurfaceId']; $b=$q['_supportSurfaceId'];
        if ($a===$b||abs($plates[$a]['height']-$plates[$b]['height'])>$step+1e-6) continue;
        $pair=json_encode([$p,$q]);
        if (isset($done[$pair]))continue;
        $done[$pair]=true;
        $ok=true;
        foreach ([[$p,$q],[$q,$p]] as [$u,$v]) {
            $contact=FloorSupport::walkContact($u,$v,[],$surfaces,$map,$ground);
            if (($contact['id']??null)!==$v['_supportSurfaceId']) {
                $add("Diagonal from {$u['_supportSurfaceId']} to {$v['_supportSurfaceId']} at {$v['column']},{$v['row']} finds ".($contact['id']??'no contact').'.');
                $ok=false;
            }
        }
        if ($ok)$stats['diagonalJoins']++;
    }
    foreach ($groups as $group=>$graph) {
        $rest=$graph;$parts=0;
        while($rest){
            $queue=[array_key_first($rest)];$parts++;
            while($queue){
                $p=array_pop($queue); if(!isset($rest[$p]))continue;
                unset($rest[$p]); foreach($graph[$p] as $q=>$_) if(isset($rest[$q]))$queue[]=$q;
            }
        }
        if($parts>1)$add("Walk group $group has $parts disconnected parts. Check seams or split the group.");
    }
    foreach ($m['ramps']??[] as $ri=>$r) {
        if (!isset($r['direction'],$r['fromLevel'],$r['toLevel'])) continue;
        if (($r['fromLevel']??'level-0')===($r['toLevel']??'level-0'))continue;
        $name=$input['environment']['walls']['value']['ramps'][$ri]['id']??'?';
        $elevations=FloorGeometry::elevations($map);
        foreach (['fromLevel'=>'base','toLevel'=>'height'] as $key=>$z) {
            $id=$r[$key]??'';
            if ($id!=='level-0'&&abs(($elevations[$id]??-INF)-$r[$z])>.125001) $add("Stair $name $z disagrees with its level.");
        }
        if(!MapLabels::stairOf($r)){$add("Invalid stair $name.");continue;}
        $wide=in_array($r['direction'],['east','west'],true);
        $pos=in_array($r['direction'],['east','south'],true);
        $near=$wide?$r['left']:$r['top'];$far=$wide?$r['right']:$r['bottom'];
        for($u=(int)($wide?$r['top']:$r['left']);$u<($wide?$r['bottom']:$r['right']);$u++){
            $positions=[];
            foreach([false,true] as $top){
                $z=$top?'height':'base';$level=$r[$top?'toLevel':'fromLevel'];
                $p=(int)(($top===$pos)?$far:$near-1);
                $point=$wide?cell($p,$u):cell($u,$p);
                $at=$base($point,(float)$r[$z],null,$level);
                if(!$inside($point)){$add("Stair $name leaves the board at its $z landing in lane $u.");continue;}
                if(!$at){$add("Stair $name has no matching $z landing in lane $u.");continue;}
                // Inspect both margins and the centre. Positive-area
                // support alone can hide a tiny strip of missing landing.
                if ($at['_supportSurfaceId']!==null) {
                    foreach ([.001,.5,.999] as $x) foreach ([.001,.5,.999] as $y) {
                        $probe=['column'=>$point['column']+$x-.0005,'row'=>$point['row']+$y-.0005,'width'=>.001,'height'=>.001];
                        if (!$base($probe,(float)$r[$z],null,$level)) {
                            $add("Stair $name has an incomplete $z landing in lane $u.");
                            break 2;
                        }
                    }
                }
                $positions[]=$at; $stats['rampEnds']++;
            }
            if(count($positions)!==2)continue;
            foreach([$positions,array_reverse($positions)] as [$a,$b]){
                $obstacle=WallMovement::question($a,$b,$c);
                if ($obstacle['kind']!=='none') $add("Stair $name lane $u hits ".$obstacle['kind'].' '.($obstacle['edge']['id']??'').'.');
                if ($obstacle['kind']==='none') {
                    // The actual command checks headroom above a low step as well.
                    try { WallMovement::assertAllowed($a,$b,$c,'walk',[],false); }
                    catch (InvalidArgumentException $ex) { $add("Stair $name lane $u ".$ex->getMessage()); }
                }
                $edge=[];$f=FloorGeometry::move($a,$b,$map,'walk',[],$surfaces,$ground,$edge);
                if($f['levelId']!==$b['levelId']||$edge||$f['traversal']||$f['cause']!=='stairs')$add("Stair $name does not link both landings in lane $u.");
            }
        }
    }
    return ['ok'=>!$issues,'checks'=>$stats,'issues'=>array_values(array_unique($issues))];
}
function checkMovementCounts(array $report,array $expected): array {
    if(!is_array($expected)||!$expected||array_is_list($expected)) throw new InvalidArgumentException('Use a JSON object of expected check counts.');
    foreach($expected as $key=>$n){
        if(!is_int($n)||$n<0) throw new InvalidArgumentException("Invalid expected count for $key.");
        $actual=$report['checks'][$key]??'missing';
        if($n!==$actual)$report['issues'][]="Expected $n $key, found $actual.";
    }
    $report['ok']=!$report['issues'];
    return $report;
}
if (realpath($_SERVER['SCRIPT_FILENAME']??'')!==__FILE__)return;
try {
    $path=$argv[1]??'';
    if (!$path||!is_file($path)) throw new InvalidArgumentException('Use php map-movement-check.php <package.vttmap> [expected-counts.json]');
    $doc=json_decode(file_get_contents($path),true,512,JSON_THROW_ON_ERROR);
    $report=reportMovement($doc['package']??$doc);
    // Supply independently approved counts. A well-formed export with
    // every link accidentally omitted must not pass its release gate.
    if (isset($argv[2])) {
        if(!is_file($argv[2])) throw new InvalidArgumentException('Supply a file of expected check counts.');
        $expected=json_decode(file_get_contents($argv[2]),true,32,JSON_THROW_ON_ERROR);
        if(!is_array($expected))throw new InvalidArgumentException('Use a JSON object of expected check counts.');
        $report=checkMovementCounts($report,$expected);
    }
} catch (Throwable $e) {
    $report=['ok'=>false,'issues'=>[$e->getMessage()]];
}
echo json_encode($report,JSON_PRETTY_PRINT|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR).PHP_EOL;
exit($report['ok']?0:1);
