<?php
declare(strict_types=1);
require_once __DIR__.'/FlightHeight.php';
require_once __DIR__.'/TerrainContact.php';
require_once __DIR__.'/TravelPath.php';

/** Canonical counterpart of wall-properties.mjs. No mutation or damage side effects. */
final class WallMovement
{
    /**
     * `$travel` is the mover's path from `$from`, when the caller already has one: a push that is
     * looking for where it stops asks about many points on one line.
     */
    /**
     * A wall this many squares or less above the mover's feet (a rail, a fence, a box, a low wall) is a plain step: no
     * question, no extra cost (Brandon, November 8, 2026: "up to 1.5 squares is a plain step with no question"). The
     * rules table's stepUp; movement-rules.test.php keeps the two the same. Paired with LOW_BARRIER in wall-properties.mjs.
     */
    public const LOW_BARRIER=1.5;
    /** A low box (WallBoxes) stands on rough ground: its wall is still low when its base is no more than this above the walker's feet. The rules table's boxFoot. */
    public const BOX_FOOT=.5;
    /**
     * How tall a mover's body is for walls in its way, whatever its size (the rules table's bodyHeight). A wall above
     * that and below the mover's size is head room: a warning only (Brandon, November 8, 2026: big low creatures and
     * anything under trees must pass).
     */
    public const BODY=1.0;
    /** The refusals a browser turns into questions (board-interactions.js): what was met, then the words. */
    public const MET_WALL='Movement blocked by a wall or closed door/window.';
    public const MET_DOOR='Movement blocked by a closed door or window.';
    public const MET_CLIMB='Movement needs a climb.';

    /**
     * What a walk meets on its way, for the question it is asked (Brandon, November 8, 2026: "every hard refusal becomes
     * a question or a warning"): 'none'; 'climb' (a climbable face above a plain step); 'door' (a shut door or window);
     * 'wall'. With the tallest climb (rise), the first wall or door met (edge) and whether a door met is locked.
     */
    public static function question(array $from, array $to, array $config, array $path=[]): array
    {
        $model=$config['environment']['walls']['value']??[];$answer=['kind'=>'none','rise'=>0.,'edge'=>null,'locked'=>false];
        if (empty($model['segments'])) return $answer;
        $nodes=array_column($model['nodes'],null,'id');$rank=['none'=>0,'climb'=>1,'door'=>2,'wall'=>3];
        $previous=$from;$points=[...$path,$to];$last=count($points)-1;
        foreach ($points as $i=>$point) {
            $next=[...$previous,'column'=>$point['column'],'row'=>$point['row']];
            foreach (self::met($model,$nodes,$previous,$next,$config,'walk') as $wall) {
                if ($wall['kind']==='step') continue;
                if ($wall['kind']==='climb') $answer['rise']=max($answer['rise'],$wall['rise']);
                if ($rank[$wall['kind']]>$rank[$answer['kind']]) $answer=[...$answer,'kind'=>$wall['kind'],'edge'=>$wall['edge'],'locked'=>($wall['edge']['locked']??false)===true];
            }
            if ($i<$last) $previous=self::walkWaypoint($previous,$next,$config);
        }
        return $answer;
    }

    /** True when a climbable wall may be climbed from where the mover is: from either side, or from its `climbSide` (left of a→b). */
    public static function climbableFrom(array $edge, float $side): bool
    {
        if (!self::climbable($edge)) return false;
        $only=$edge['climbSide']??null;
        return $only===null||abs($side)<1e-8||($only==='left'?$side>0:$side<0);
    }

    /**
     * The setting `climbable` (Brandon, October 10, 2026: "we need a wall type called climbable ... We can just make
     * that a setting instead of trying to make sure every block is the right height"): a wall that says so is climbed
     * on a yes whatever its height, and a closed ring of them is stood on at its real top (WallBoxes). A door or a
     * window is opened, not climbed. Paired with `climbable` in wall-properties.mjs.
     */
    public static function climbable(array $edge): bool
    {
        return ($edge['climbable'] ?? false) === true && ($edge['interaction'] ?? 'none') === 'none';
    }

    /**
     * `$climb`: the mover has said yes to climbing over low barriers (the climb pop-up), so a walk or a
     * shift is stopped only by something else.
     */
    public static function assertAllowed(array $from, array $to, array $config, string $kind, array $path, bool $isGm, ?TravelPath $travel=null, bool $climb=false, bool $anyway=false): void
    {
        // Preserve the GM's ordinary placement override; forced movement still collides. A walk the mover was asked
        // about and said "Move anyway" to (a wall, a shut door) is never refused (Brandon, November 8, 2026).
        if ($kind==='teleport' || (($isGm || $anyway) && in_array($kind,['walk','shift'],true))) return;
        if($kind==='forced'){
            $previous=$from;
            foreach([...$path,$to] as $point){
// A pushed creature that leaves its footing travels on level (TravelPath), so a rise
                // in the ground far below it is not in its way. Ground that rises above it is.
                $leg=$travel!==null&&$previous===$from?$travel:new TravelPath($previous,$config,'forced');
                if(TerrainContact::first($previous,$point,fn($x,$y)=>self::terrain($x,$y,$config),fn($p)=>$leg->heightAt($p,true))!==null||$leg->slams($point))throw new InvalidArgumentException('Forced movement blocked by a steep uphill slope.');
                $previous=[...$previous,...$point];
            }
        }
        $model=$config['environment']['walls']['value']??[];
        if (empty($model['segments'])) return;
        $previous=$from;$points=[...$path,$to];$last=count($points)-1;
        foreach ($points as $i=>$point) {
            $next=[...$previous,'column'=>$point['column'],'row'=>$point['row']];
            if (in_array($kind,['walk','shift'],true)) {
                // A walk says what stopped it, so the browser can ask the right question.
                $nodes=array_column($model['nodes'],null,'id');$met=self::met($model,$nodes,$previous,$next,$config,$kind,$previous===$from?$travel:null);
                foreach ($met as $wall) if ($wall['kind']==='door') throw new InvalidArgumentException(self::MET_DOOR);
                foreach ($met as $wall) if ($wall['kind']==='wall') throw new InvalidArgumentException(self::MET_WALL);
                if (!$climb) foreach ($met as $wall) if ($wall['kind']==='climb') throw new InvalidArgumentException(self::MET_CLIMB);
                if ($met && self::overLifts($model,$nodes,$previous,$next,$config,$kind,$met)) throw new InvalidArgumentException(self::MET_WALL);
            } elseif (self::blocked($model,$previous,$next,$config,$kind,$previous===$from?$travel:null)) throw new InvalidArgumentException(self::MET_WALL);
            // Where he stands after this leg matters only to the leg after it. Working it out walks the leg again from
            // its start, and a push looking for where it stops asks about one leg some thirty times.
            if ($i<$last) $previous=in_array($kind,['walk','shift'],true)
                ?self::walkWaypoint($previous,$next,$config):self::movementPlacement($previous,$next,$config);
        }
    }

    public static function terrain(float $x,float $y,array $config): float
    {
        return FlightHeight::ground(['column'=>$x,'row'=>$y,'width'=>0,'height'=>0,'levelId'=>'level-0'],$config);
    }

    private static function inside(float $x,float $y,array $ring): bool
    {
        $inside=false;$j=count($ring)-1;
        foreach($ring as $i=>$p){$q=$ring[$j];
            if(($p['y']>$y)!==($q['y']>$y) && $x<($q['x']-$p['x'])*($y-$p['y'])/($q['y']-$p['y'])+$p['x'])$inside=!$inside;
            $j=$i;
        }
        return $inside;
    }

    public static function height(array $token,array $config): float
    {
        $level=$token['levelId']??'level-0';
        $base=(float)(FloorGeometry::elevations($config['mapLevels']??[])[$level]??0);
        if(FloorGeometry::isAirborne($token))return max($base,(float)($token['flightHeight']??(FlightHeight::ground($token,$config)+1)));
        $surface=FloorSupport::retained($token,FloorSupport::surfaces($config['environment']['walls']['value']??[]),$config['mapLevels']??[]);
        // A creature carried by a stair stands at the stair's height, even while the floor it came
        // from still lies under it (the lower floor of a building runs on under its stairs).
        // Otherwise the plate it is known to stand on decides.
        if($surface&&!FloorGeometry::carriedByStair($token,$config['mapLevels']??[]))return (float)$surface['height'];
        $x=$token['column']+($token['width']??1)/2;$y=$token['row']+($token['height']??1)/2;
        $model=$config['environment']['walls']['value']??[];
        foreach($model['ramps']??[] as $s){
            if(isset($token['_floorTraversal']['stairId'])&&$s['id']!==$token['_floorTraversal']['stairId'])continue;
            if($x<$s['left']-1e-7||$x>$s['right']+1e-7||$y<$s['top']-1e-7||$y>$s['bottom']+1e-7)continue;
            $direction=$s['direction']??'north';
            $distance=match($direction){'west'=>$s['right']-$x,'east'=>$x-$s['left'],'south'=>$y-$s['top'],default=>$s['bottom']-$y};
            $entry=$token['_floorTraversal']['entry']??null;
$length=in_array($direction,['west','east'],true)?$s['right']-$s['left']:$s['bottom']-$s['top'];
            // A creature near the foot of a stair with no record of how it got there is taken to be on
            // the stair. Not on a climb (a vine, a ladder): nothing stands part-way up one by accident,
            // so a creature shoved into a vine's square is on the ground under it and has fallen that far.
            $slope=$length>0&&abs($s['height']-$s['base'])/$length<FloorGeometry::CLIMB_GRADE-1e-6;
            $supported=$level===($s['toLevel']??null)||($level===($s['fromLevel']??null)&&$entry!=='barrier'&&($entry==='red'||($slope&&!isset($token['_floorTraversal'])&&$distance<=2+1e-7)));
            if($supported)return $s['base']+($s['height']-$s['base'])*$distance/$length;
            break; // Client rampAt uses the first intersecting ramp too.
        }
        // Carried by a stair that has no ramp here to give a height: the plate under it decides after all.
        if($surface)return (float)$surface['height'];
        // Only maps with canonical floor plates use imported-map terrain fallback.
        if($level!=='level-0'){
            $cuts=[];foreach($config['mapLevels']['levels']??[] as $floor)if($floor['id']===$level){$cuts=$floor['cutouts']??[];break;}
            if(FloorSupport::supported($token,FloorSupport::surfaces($model),$cuts)===false)return self::terrain($x,$y,$config);
        }
        if($level==='level-0'){
            $ground=self::terrain($x,$y,$config);
            $contact=empty($token['_floorTraversal'])?FloorSupport::terrainContact($token,FloorSupport::surfaces($model),$config['mapLevels']??[],$ground):null;
            return $contact?(float)$contact['height']:$ground;
        }
        return $base;
    }

    public static function movementHeight(array $from,array $to,array $config): float
    {
        // Part-way through a move he is not yet up on a low box (WallBoxes): its walls are judged from where he stands.
        return self::height(self::movementPlacement($from,$to,$config,false),$config);
    }

    // A wall is tested at the feet on the stair, including the last step
    // where the old floor can still lie underneath. Mirrors stairFooting.
    private static function stairFooting(array $from, array $at, array $config): ?float
    {
        $ramps=$config['environment']['walls']['value']['ramps']??[];
        if (!$ramps || !empty($from['_trajectoryStairTransition']) || FloorGeometry::isAirborne($from)) return null;
        $levels=$config['mapLevels']??[];
        $id=$from['levelId']??'level-0';
        $byId=array_column(FloorGeometry::orderedLevels($levels),null,'id');
        if (!isset($byId[$id]) || !empty($byId[$id]['hidden'])) return null;
        $stairs=$id==='level-0'?($levels['baseStairs']??[]):($byId[$id]['stairs']??[]);
        $w=max(1,(float)($from['width']??1)); $h=max(1,(float)($from['height']??1));
        $x=$at['column']+$w/2; $y=$at['row']+$h/2;
        $path=[['x'=>$from['column']+$w/2,'y'=>$from['row']+$h/2],['x'=>$x,'y'=>$y]];
        foreach ($stairs as $stair) {
            $target=$stair['linkedLevelId']??'';
            if ($target===$id || !isset($byId[$target]) || !empty($byId[$target]['hidden'])) continue;
            $prior=$from['_floorTraversal']??null;
            $cross=FloorGeometry::crossing(FloorGeometry::stairLane($path,$stair,$w,$h),$stair,
                ($prior['stairId']??null)===$stair['id']?($prior['entry']??null):null);
            if (!$cross['fired'] && !$cross['endsInside']) continue;
            foreach ($ramps as $r) {
                if ($r['id']!==$stair['id']) continue;
                if ($cross['fired']) return self::height([...$at,'levelId'=>$target,'_floorTraversal'=>null,'_supportSurfaceId'=>null],$config);
                if ($cross['entry']!==($stair['direction']==='down'?'green':'red')) return null;
                if ($x<$r['left']-1e-7 || $x>$r['right']+1e-7 || $y<$r['top']-1e-7 || $y>$r['bottom']+1e-7) return null;
                $t=match($r['direction']??'north'){
                    'west'=>($r['right']-$x)/($r['right']-$r['left']),
                    'east'=>($x-$r['left'])/($r['right']-$r['left']),
                    'south'=>($y-$r['top'])/($r['bottom']-$r['top']),
                    default=>($r['bottom']-$y)/($r['bottom']-$r['top']),
                };
                return $r['base']+($r['height']-$r['base'])*$t;
            }
            break;
        }
        return null;
    }

    private static function walkWaypoint(array $from,array $to,array $config): array
    {
        if ($from['column']==$to['column'] && $from['row']==$to['row']) return $from;
        $walls=$config['environment']['walls']['value']??[];
        if (empty($walls['ramps']) || FloorGeometry::isAirborne($from)) return self::movementPlacement($from,$to,$config);
        $levels=$config['mapLevels']??[];
        if (!empty($from['_trajectoryStairTransition'])) return self::movementPlacement($from,$to,$config);
        $floor=FloorGeometry::move($from,$to,$levels,'walk',[],FloorSupport::surfaces($walls),
            fn($p)=>self::terrain($p['column']+($p['width']??1)/2,$p['row']+($p['height']??1)/2,$config));
        return [...$to,'levelId'=>$floor['levelId'],'_floorTraversal'=>$floor['traversal'],
            '_supportSurfaceId'=>$floor['supportSurfaceId']??null,'_trajectoryStairTransition'=>$floor['cause']==='stairs'];
    }

    private static function movementPlacement(array $from,array $to,array $config,bool $enter=true): array
    {
        $surface=FloorSupport::walkContact($from,$to,[],FloorSupport::surfaces($config['environment']['walls']['value']??[]),$config['mapLevels']??[],fn($p)=>self::terrain($p['column']+($p['width']??1)/2,$p['row']+($p['height']??1)/2,$config),$enter);
         $surface??=FloorSupport::cubeStepDown($from,$to,FloorSupport::surfaces($config['environment']['walls']['value']??[]),$config['mapLevels']??[]);
        return $surface?[...$to,'levelId'=>$surface['levelId'],'_supportSurfaceId'=>$surface['id']??null]:$to;
    }

    // Expanding in place must test the final body, even though the
    // ordinary swept-segment test intentionally ignores zero-length moves.
    public static function fitsHere(array $token,array $config,float $feet): bool
    {
        $model=$config['environment']['walls']['value']??[];
        $nodes=array_column($model['nodes']??[],null,'id');
        $travel=null;$detail=null;
        foreach($model['segments']??[] as $edge){
            if(!isset($nodes[$edge['a']],$nodes[$edge['b']]))continue;
            $a=$nodes[$edge['a']];$b=$nodes[$edge['b']];
            if(max($a['x'],$b['x'])<=$token['column']||min($a['x'],$b['x'])>=$token['column']+$token['width']
                ||max($a['y'],$b['y'])<=$token['row']||min($a['y'],$b['y'])>=$token['row']+$token['height'])continue;
            if(self::entry($edge,$nodes,$token,$token,$config,'walk',$travel,null,false,$detail,null,$feet)!==null)return false;
        }
        return true;
    }

    public static function blocked(array $model,array $from,array $to,array $config,string $kind='walk',?TravelPath $travel=null,bool $climb=false): bool
    {
        if($to['column']==$from['column']&&$to['row']==$from['row'])return false;
        $nodes=array_column($model['nodes'],null,'id');
        if(!$climb){
            foreach($model['segments'] as $edge)if(self::entry($edge,$nodes,$from,$to,$config,$kind,$travel)!==null)return true;
            return false;
        }
        // Plain steps and (said yes to) climbs are gone over; anything else that is met stops the move.
        $met=self::met($model,$nodes,$from,$to,$config,$kind,$travel);
        foreach($met as $wall)if(!in_array($wall['kind'],['step','climb'],true))return true;
        return $met&&self::overLifts($model,$nodes,$from,$to,$config,$kind,$met,$travel);
    }

    /**
     * Every wall a step meets, each with what it is to the mover: 'step' (no higher than a plain step above his feet),
     * 'climb' (climbable from his side and higher than that), 'door' (shut) or 'wall'; and where along the step it
     * is met (lo, hi), its top and its rise above his feet.
     */
    public static function met(array $model,array $nodes,array $from,array $to,array $config,string $kind='walk',?TravelPath $travel=null): array
    {
        $met=[];
        if($to['column']==$from['column']&&$to['row']==$from['row'])return $met;
        foreach($model['segments'] as $i=>$edge){
            $detail=null;
            if(self::entry($edge,$nodes,$from,$to,$config,$kind,$travel,null,true,$detail)===null)continue;
            $met[$i]=[...$detail,'edge'=>$edge];
        }
        return $met;
    }

    /** Sweep the full vertical space used by a climb, including head room above a rail. */
    public static function climbSpan(array $from,array $to,array $config,float $feet,float $top): array
    {
        $model=$config['environment']['walls']['value']??[];
        $nodes=array_column($model['nodes']??[],null,'id');
        $met=[];
        $travel=null;
        foreach($model['segments']??[] as $edge){
            $detail=null;
            if(self::entry($edge,$nodes,$from,$to,$config,'walk',$travel,null,true,$detail,$top-$feet,$feet)!==null){
                $met[]=[...$detail,'edge'=>$edge];
            }
        }
        return $met;
    }

    /** Over a plain step or a climb the mover is at its top: a wall above it there (a window over a sill) still stops him. */
    private static function overLifts(array $model,array $nodes,array $from,array $to,array $config,string $kind,array $met,?TravelPath $travel=null): bool
    {
        $lifts=array_values(array_filter($met,fn($wall)=>in_array($wall['kind'],['step','climb'],true)));
        foreach($model['segments'] as $i=>$edge)if(!isset($met[$i])&&self::entry($edge,$nodes,$from,$to,$config,$kind,$travel,$lifts)!==null)return true;
        return false;
    }

    /**
     * Head room (Brandon, November 8, 2026: a warning only): the first wall this walk passes under that is lower than
     * the mover's size but above its body (a size 2 creature under an arch leg), or null.
     */
    public static function headRoom(array $from,array $to,array $config,array $path=[]): ?array
    {
        $size=max((float)($from['width']??1),(float)($from['height']??1));
        if($size<=self::BODY+1e-9)return null;
        $model=$config['environment']['walls']['value']??[];
        if(empty($model['segments']))return null;
        $nodes=array_column($model['nodes'],null,'id');$previous=$from;
        foreach([...$path,$to] as $point){
            $next=[...$previous,'column'=>$point['column'],'row'=>$point['row']];
            $travel=null;
            foreach($model['segments'] as $edge){$detail=null;if(self::entry($edge,$nodes,$previous,$next,$config,'walk',$travel,null,true,$detail,$size)!==null&&$detail['kind']!=='step'&&self::entry($edge,$nodes,$previous,$next,$config,'walk',$travel)===null)return $edge;}
            $previous=self::walkWaypoint($previous,$next,$config);
        }
        return null;
    }

    /** True when a wall runs along the edge between squares (a rail, a fence), not through or inside one. */
    private static function onGridLine(array $a,array $b): bool
    {
        return (abs($a['x']-$b['x'])<1e-6&&abs($a['x']-round($a['x']))<1e-6)||(abs($a['y']-$b['y'])<1e-6&&abs($a['y']-round($a['y']))<1e-6);
    }

    /**
     * The walls a move strikes first, for a push that may break them (ForcedMovement::through).
     * Returns null when no wall is in the way, or
     * ['distance'=>squares travelled when it strikes, 'walls'=>[['edge'=>wall, 'squares'=>n], ...]].
     * `squares` is how many squares of that wall the creature's side meets: one for an ordinary
     * creature, two for a large one against a long wall.
     */
    public static function struck(array $model,array $from,array $to,array $config,string $kind='forced',?TravelPath $travel=null): ?array
    {
        $dx=$to['column']-$from['column'];$dy=$to['row']-$from['row'];$d=max(abs($dx),abs($dy));
        if($d<1e-9)return null;
        $nodes=array_column($model['nodes'],null,'id');$hits=[];$first=INF;
        foreach($model['segments'] as $edge){
            $t=self::entry($edge,$nodes,$from,$to,$config,$kind,$travel);
            if($t===null)continue;
            $hits[]=[$t,$edge];$first=min($first,$t);
        }
        if(!$hits)return null;
        $w=max(1,(float)($from['width']??1));$h=max(1,(float)($from['height']??1));
        // The creature's square at the moment it strikes, a little larger so a wall it touches counts.
        $left=$from['column']+$dx*$first-.06;$top=$from['row']+$dy*$first-.06;$right=$left+$w+.12;$bottom=$top+$h+.12;
        $walls=[];
        foreach($hits as [$t,$edge]){
            if(($t-$first)*$d>.05)continue;
            $a=$nodes[$edge['a']];$b=$nodes[$edge['b']];$vx=$b['x']-$a['x'];$vy=$b['y']-$a['y'];$lo=0.;$hi=1.;
            foreach([[-$vx,$a['x']-$left],[$vx,$right-$a['x']],[-$vy,$a['y']-$top],[$vy,$bottom-$a['y']]] as [$p,$q]){
                if(abs($p)<1e-12){if($q<0){$hi=-1;break;}continue;}
                $u=$q/$p;if($p<0)$lo=max($lo,$u);else $hi=min($hi,$u);
            }
            $walls[]=['edge'=>$edge,'squares'=>max(1,(int)ceil(hypot($vx,$vy)*max(0,$hi-$lo)-.25)),'met'=>hypot($vx,$vy)*max(0,$hi-$lo)];
        }
        // A wall met end-on beside one met face-on is that one's corner, not a second wall struck:
        // the sides of a crate, when the creature hits its front.
        if(array_filter($walls,fn($wall)=>$wall['met']>=.25))$walls=array_values(array_filter($walls,fn($wall)=>$wall['met']>=.25));
        return ['distance'=>$first*$d,'walls'=>array_map(fn($wall)=>['edge'=>$wall['edge'],'squares'=>$wall['squares']],$walls)];
    }

    /**
     * Where along the move (0 at the start, 1 at the end) the mover's square first meets this
     * wall, or null when the wall does not stop it: it is open, broken, passable, one-way from the
     * other side, off the path, or does not reach the height the mover is travelling at.
     */
    /**
     * `$lifts` are low barriers already found on this move: while the mover is over one he is at its top.
     * `$describe` fills `$detail` for a wall that is met: where along the move (lo, hi), its top, the most
     * it stands above the mover's feet (rise), and `low` when it is a low barrier all the way: a plain wall
     * along a square's edge or one of a low box's own (WallBoxes), standing on his floor, no more than LOW_BARRIER above his feet.
     */
    private static function entry(array $edge,array $nodes,array $from,array $to,array $config,string $kind,?TravelPath &$travel,?array $lifts=null,bool $describe=false,?array &$detail=null,?float $body=null,?float $feet=null): ?float
    {
        $w=max(1,(float)($from['width']??1));$h=max(1,(float)($from['height']??1));
        $ox=$from['column']+$w/2;$oy=$from['row']+$h/2;$dx=$to['column']-$from['column'];$dy=$to['row']-$from['row'];
        $e=[...['movement'=>'block','movementDirection'=>'both','interaction'=>'none','open'=>false,'baseMode'=>'terrain','base'=>0,'height'=>2,'topMode'=>'follow'],...$edge];
        // A broken wall is still stored, so it can be repaired, but it stops nothing.
        if($e['movement']==='pass'||($e['open']&&$e['interaction']!=='none')||($edge['broken']??false)===true)return null;
        $a=$nodes[$e['a']];$b=$nodes[$e['b']];$vx=$b['x']-$a['x'];$vy=$b['y']-$a['y'];
        if($vx*$vx+$vy*$vy<1e-16)return null;
        $side=$vx*($oy-$a['y'])-$vy*($ox-$a['x']);
        if($e['movementDirection']!=='both'&&abs($side)>=1e-8&&($e['movementDirection']==='left'?$side<=0:$side>=0))return null;
        $lo=0.;$hi=1.;
        foreach([[1,0],[0,1],[-$vy,$vx]] as [$ax,$ay]){
            $length=hypot($ax,$ay);if(!$length)continue;$nx=$ax/$length;$ny=$ay/$length;
            $r=abs($nx)*$w/2+abs($ny)*$h/2;$c=$ox*$nx+$oy*$ny;$d=$dx*$nx+$dy*$ny;
            $min=min($a['x']*$nx+$a['y']*$ny,$b['x']*$nx+$b['y']*$ny)-$r+1e-7;
            $max=max($a['x']*$nx+$a['y']*$ny,$b['x']*$nx+$b['y']*$ny)+$r-1e-7;
            if(abs($d)<1e-9){if($c<=$min||$c>=$max){$hi=-1;break;}}
            else{$q=($min-$c)/$d;$s=($max-$c)/$d;$lo=max($lo,min($q,$s));$hi=min($hi,max($q,$s));}
        }
        if($lo>=$hi||$hi<0||$lo>1)return null;
        $steps=max(1,min(8192,(int)ceil(hypot($dx,$dy)*($hi-$lo)*8)));
        // How tall the mover is to this wall: its body (head room above that is a warning only, never a stop).
        $tall=$body??min(max($w,$h),self::BODY);
        // A summoned wall's cubes (WallCubes) are walls whatever their height: never a plain step.
        $hit=false;$can=self::climbableFrom($e,$side);$step=$e['interaction']==='none'&&!str_starts_with((string)($edge['id']??''),'template-cube:');$highest=-INF;$lowest=INF;$rise=0.;
        for($i=0;$i<=$steps;$i++){
            $t=$lo+($hi-$lo)*($i+.5)/($steps+1);
            $token=[...$from,'column'=>$from['column']+$dx*$t,'row'=>$from['row']+$dy*$t];
            $px=$token['column']+$w/2;$py=$token['row']+$h/2;
            $u=max(0,min(1,(($px-$a['x'])*$vx+($py-$a['y'])*$vy)/($vx*$vx+$vy*$vy)));
            $base=$e['baseMode']==='fixed'?$e['base']:self::terrain($a['x']+$vx*$u,$a['y']+$vy*$u,$config)+$e['base'];
            $top=$e['baseMode']==='fixed'||$e['topMode']==='follow'?$base+$e['height']:max(self::terrain($a['x'],$a['y'],$config),self::terrain($b['x'],$b['y'],$config))+$e['base']+$e['height'];
            // The height the mover is travelling at here, not the height of the ground under it:
            // a wall on the floor does not stop a creature going over it six squares up.
            $z=$feet;
            if ($z===null) {
                $travel??=new TravelPath($from,$config,$kind);
                $z=(in_array($kind,['walk','shift'],true)?self::stairFooting($from,$token,$config):null)??$travel->heightAt($token);
            }
            if($lifts)foreach($lifts as $lift)if($t>=$lift['lo']-1e-9&&$t<=$lift['hi']+1e-9&&$lift['top']>$z)$z=$lift['top'];
            if($z<$top-1e-7&&$z+$tall>$base+1e-7){
                if(!$describe)return max(0.,$lo);
                $hit=true;$foot=!empty($edge['boxWall'])||$can||isset($edge['object'])?min(self::BOX_FOOT,max(0.,$base-$z)):0.;
                if($top-$z-$foot>self::LOW_BARRIER+1e-6||$base>$z+$foot+1e-6)$step=false;
                $lowest=min($lowest,$base);$highest=max($highest,$top);$rise=max($rise,$top-$z);
            }
        }
        if($hit){
            $what=$e['interaction']!=='none'?'door':($step?'step':($can?'climb':'wall'));
            $detail=['lo'=>max(0.,$lo),'hi'=>min(1.,$hi),'low'=>$what==='step'||$what==='climb','kind'=>$what,'base'=>$lowest,'top'=>$highest,'rise'=>$rise];return max(0.,$lo);
        }
        return null;
    }
}
