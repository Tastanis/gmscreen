<?php
declare(strict_types=1);
require_once __DIR__.'/WallMovement.php';
require_once __DIR__.'/FallOutcome.php';
require_once __DIR__.'/WallCubes.php';
require_once __DIR__.'/FlightHeight.php';

/** A chosen climb onto an exposed plate. Paired with ui/ledge-climb.mjs. */
final class LedgeClimb
{
    private const EPS=1e-6;

    private static function check(bool $ok): void
    {
        if (!$ok) throw new InvalidArgumentException('That climb is no longer clear. Choose a new route.');
    }

    private static function same(array $a,array $b): bool
    {
        return is_numeric($a['column']??null) && is_numeric($a['row']??null)
            && $a['column']==$b['column'] && $a['row']==$b['row'];
    }

    /** Use the existing fall geometry to locate the floor below the ledge.
     * The client chooses how far to descend, never an absolute flight height. */
    public static function descend(array $next,array $config,?array $fall,array $choice): array
    {
        $n=$choice['squares']??null;
        if (!$fall || !is_int($n) || $n<1 || $n>$fall['squares'] ||
            !is_numeric($choice['top']??null) || !is_numeric($choice['bottom']??null) ||
            !is_finite((float)$choice['top']) || !is_finite((float)$choice['bottom']) ||
            abs($choice['top']-$fall['fromHeight'])>.05 || abs($choice['bottom']-$fall['landingHeight'])>.05 ||
            $fall['fromHeight']-$fall['landingHeight']<=WallMovement::LOW_BARRIER+self::EPS) {
            throw new InvalidArgumentException('The drop changed. Choose the descent again.');
        }
        if (isset($fall['landsOn'])) {
            $next['levelId']=$fall['landsOn']['levelId'];
            $next['_supportSurfaceId']=$fall['landsOn']['id'];
            $next['_floorTraversal']=$fall['landsOn']['traversal']??null;
        }
        if ($n<$fall['squares']) {
            $next['movementMode']='hover';
            $next['flightHeight']=$fall['fromHeight']-$n;
            $next['clinging']=true;
            $next['_supportSurfaceId']=null;
            $next['_floorTraversal']=null;
            FlightHeight::validate($next['flightHeight']);
        }
        WallCubes::assertDestination($next,$config);
        return $next;
    }


    /** Recheck a voluntary fall against the first physical loss. Both the
     * GM and player choose an action, never the height or the support.
     * Legacy short walks can still fall without a 3D target. */
    public static function walkLanding(array $from,array $to,array $config,array $move,?array $edge,array $floor): array
    {
        $target=$move['walkTarget']??null;
        $claim=$target['edge']??null;
        if (!$edge) {
            if ($claim!==null) throw new InvalidArgumentException('The edge changed. Select the landing again.');
            return $floor;
        }
        $fail=static function(): never {
            throw new InvalidArgumentException('Stop at the first landing and choose the next move from there.');
        };
        if ($edge['remaining']>=1-self::EPS || isset($target['squeeze'])) $fail();
        $model=$config['environment']['walls']['value']??[];
        $floors=array_filter(FloorSupport::surfaces($model),static fn($s)=>($s['kind']??'')==='floor' || !empty($s['templateCube']));
        $ground=WallMovement::terrain($to['column']+($to['width']??1)/2,$to['row']+($to['height']??1)/2,$config);
        $landing=FloorSupport::landing($to,$floors,$config['mapLevels']??[],$edge['top'],$ground,true);
        $id=$landing['id']??null;
        $level=$landing['levelId']??'level-0';
        $bottom=$landing['height'];
        if ($edge['surfaceId']!==$id || $edge['levelId']!==$level || abs($bottom-$edge['bottom'])>.126 ||
            $edge['top']-$bottom<=WallMovement::LOW_BARRIER+self::EPS) $fail();
        // Recheck the original missed plate at the snapped footprint
        // before considering a stair between that plate and the lip.
        $stair=FloorSupport::rampCatch($to,$config,$edge['top'],$bottom);
        if($stair){
            $bottom=$stair['height']; $level=$stair['levelId']; $id=null;
            if(!empty($move['climbDown'])) $fail();
        }
        if ($target!==null && (!is_array($claim) || !is_numeric($claim['top']??null) ||
            !is_finite((float)$claim['top']) || abs($claim['top']-$edge['top'])>.01 ||
            ($claim['source']??null)!==$edge['source'] || ($target['surfaceId']??null)!==$id ||
            ($target['levelId']??null)!==$level || abs($target['height']-$bottom)>.01 ||
            ($target['rampId']??null)!==($stair['rampId']??null))) $fail();
        $below=[...$to,'_floorTraversal'=>null,'_supportSurfaceId'=>$id,'levelId'=>$level];
        if (!empty($move['climbDown']) && !self::reverseAccess($below,$config,$edge,$move['movementKind'])) {
            throw new InvalidArgumentException('No climbable route reaches that landing. Choose the drop or another path.');
        }
        return ['levelId'=>$level,'traversal'=>$stair['traversal']??null,'cause'=>'fall','supportSurfaceId'=>$id,'edgeTop'=>$edge['top']];
    }

    /** Try a single reverse face only. No approach, no free movement and
     * no permission implied by merely standing on a high surface. */
    private static function reverseAccess(array $below,array $config,array $edge,string $kind): bool
    {
        $walls=$config['environment']['walls']['value']??[];
        $source=array_column(FloorSupport::surfaces($walls),null,'id')[$edge['source']]??null;
        if (!$source) return false;
        $w=$below['width']??1; $h=$below['height']??1;
        $at=['column'=>$below['column'],'row'=>$below['row']];
        foreach ([[$w,0],[-$w,0],[0,$h],[0,-$h]] as [$dx,$dy]) {
            $end=['column'=>$at['column']+$dx,'row'=>$at['row']+$dy];
            if (min($end)<0 || !FloorSupport::intersects([...$below,...$end],$source)) continue;
            $met=WallMovement::climbSpan($below,[...$below,...$end],$config,$edge['bottom'],$edge['top']+WallMovement::BODY);
            $crest=max([$edge['top'],...array_column($met,'top')]);
            $choice=['surfaceId'=>$source['id'],'levelId'=>$source['levelId'],'height'=>$edge['top'],'crest'=>$crest,'approach'=>$at];
            try {
                self::resolve($below,[...$below,...$end],$config,['movementKind'=>$kind,'path'=>[$at,$end],'ledgeClimb'=>$choice]);
                return true;
            } catch (InvalidArgumentException $error) { continue; }
        }
        return false;
    }

    public static function resolve(array $from,array $to,array $config,array $move): array
    {
        $choice=$move['ledgeClimb'];
        $kind=$move['movementKind'];
        self::check(is_array($choice) && in_array($kind,['walk','shift'],true)
            && !FloorGeometry::isAirborne($from) && empty($from['_floorTraversal']));
        foreach (['undoRevision','forcedDestination','teleportChoice','climbLow','climbDown','moveAnyway'] as $other) {
            self::check(!isset($move[$other]) || $move[$other]===false);
        }
        $approach=$choice['approach']??null;
        self::check(is_array($approach) && is_numeric($choice['height']??null) && is_numeric($choice['crest']??null));
        foreach (['column','row'] as $axis) {
            $n=$approach[$axis]??null;
            self::check(is_numeric($n) && $n>=0 && $n<=100000 && is_finite((float)$n));
            $approach[$axis]=(float)$n;
        }
        $at=[...$from,'column'=>$approach['column'],'row'=>$approach['row']];
        $w=$from['width']??1;
        $h=$from['height']??1;
        foreach ([$w,$h] as $n) self::check($n>=1 && $n<=16 && $n==(int)$n);
        $dx=abs($at['column']-$to['column']);
        $dy=abs($at['row']-$to['row']);
        self::check(($dx==$w && $dy==0) || ($dx==0 && $dy==$h));
        // A caller cannot send a different path to triggers or movement history.
        $expected=self::same($at,$from)?[$from,$to]:[$from,$at,$to];
        self::check(count($expected)===count($move['path']));
        foreach ($move['path'] as $i=>$point) self::check(self::same($point,$expected[$i]));

        $map=$config['mapLevels']??[];
        $levels=['level-0'=>[],...array_column($map['levels']??[],null,'id')];
        $surfaces=FloorSupport::surfaces($config['environment']['walls']['value']??[]);
        $plate=null;
        foreach ($surfaces as $s) if (($s['id']??null)===($choice['surfaceId']??null)) { $plate=$s; break; }
        $level=$plate['levelId']??null;
        self::check($plate && ($plate['kind']??'')==='floor' && (empty($plate['boxTop']) || ($plate['climbable']??false)===true) && empty($plate['templateCube'])
            && isset($levels[$level]) && empty($levels[$level]['hidden']) && $level===($choice['levelId']??null)
            && abs($plate['height']-$choice['height'])<.01);
        $touches=static fn($p,$s)=>FloorSupport::intersects($p,$s,$levels[$s['levelId']??'']['cutouts']??[]);
        self::check(!$touches($at,$plate));
        for ($x=0;$x<$w;$x++) for ($y=0;$y<$h;$y++) {
            self::check($touches(['column'=>$to['column']+$x,'row'=>$to['row']+$y,'width'=>1,'height'=>1],$plate));
        }
        // Check the approach as a normal walker, even for a GM.
        if (!self::same($at,$from)) {
            WallMovement::assertAllowed($from,$at,$config,$kind,[],false);
            $lost=[];
            $floor=FloorGeometry::move($from,$at,$map,$kind,[],$surfaces,
                fn($p)=>WallMovement::terrain($p['column']+$w/2,$p['row']+$h/2,$config),$lost);
            self::check(!$lost && $floor['levelId']===($from['levelId']??'level-0') && empty($floor['traversal'])
                && !in_array($floor['cause'],['fall','stairs'],true));
            if (array_key_exists('supportSurfaceId',$floor)) $at['_supportSurfaceId']=$floor['supportSurfaceId'];
            self::check(FallOutcome::plan($from,$at,$config,$kind,[],$floor['cause'])===null);
        }
        $feet=WallMovement::height($at,$config);
        $crest=$height=(float)$plate['height'];
        self::check($height-$feet>WallMovement::LOW_BARRIER+self::EPS);
        $met=WallMovement::climbSpan($at,$to,$config,$feet,$height+WallMovement::BODY);
        $source=FloorSupport::retained($at,$surfaces,$map);
        $access=SurfaceLinks::access($plate,$at,$to,$feet,$met,$config['environment']['walls']['value']??[],$source,$touches);
        self::check($access!==null);
        foreach ($met as $wall) {
            self::check($wall['kind']!=='door' && !str_starts_with($wall['edge']['id'],'template-cube:')
                && $wall['top']<=$height+WallMovement::LOW_BARRIER+self::EPS && $wall['base']<=$height+self::EPS
                && ($wall['base']>=$height-self::EPS || in_array($wall['kind'],['climb','step'],true)
                    || ($access['kind']==='wall' && $access['anchor']===$wall['edge']['id'])));
            $crest=max($crest,$wall['top']);
        }
        $head=$crest+WallMovement::BODY;
        self::check(abs($crest-$choice['crest'])<.01 && !WallMovement::climbSpan($at,$to,$config,$crest,$head));
        foreach ($surfaces as $s) {
            if ($s['id']===$plate['id'] || $s['height']<=$feet+self::EPS || $s['height']>=$head-self::EPS
                || !empty($levels[$s['levelId']??'']['hidden'])) continue;
            self::check(!$touches($at,$s) && ($s['height']<=$height+self::EPS || !$touches($to,$s)));
        }
        $landing=[...$to,'levelId'=>$level,'_floorTraversal'=>null,'_supportSurfaceId'=>$plate['id']];
        WallCubes::assertDestination($landing,$config);
        return ['levelId'=>$level,'traversal'=>null,'cause'=>'ledgeClimb','supportSurfaceId'=>$plate['id'],
            'climb'=>['approach'=>['column'=>$at['column'],'row'=>$at['row']],'feet'=>$feet,'height'=>$height,'crest'=>$crest]];
    }
}
