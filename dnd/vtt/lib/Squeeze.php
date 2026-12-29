<?php
declare(strict_types=1);

require_once __DIR__.'/WallMovement.php';

/**
 * A tight passage changes the occupied cells, never the monster sheet.
 * The actor owns its usual footprint. A command can only ask to use a
 * smaller centred subset, with the ordinary collision/floor checks still on.
 */
final class Squeeze
{
    public static function shape(array $p): array
    {
        return ['width'=>(int)($p['width']??1),'height'=>(int)($p['height']??1),'_squeeze'=>$p['_squeeze']??null];
    }

    private static function offsets(int $difference,?int $preferred=null): array
    {
        $choices=array_values(array_unique([intdiv($difference,2),intdiv($difference+1,2)]));
        if($preferred!==null&&$preferred===$choices[array_key_last($choices)])return array_reverse($choices);
        return $choices;
    }

    private static function bounded(array $p,array $config): bool
    {
        $b=$config['environment']['terrain']['value']['bounds']??null;
        if($p['column']<0||$p['row']<0)return false;
        if(!$b||empty($b['width'])||empty($b['height']))return true;
        return $p['column']>=($b['left']??0)&&$p['row']>=($b['top']??0)
            && $p['column']+$p['width']<=($b['left']??0)+$b['width']
            && $p['row']+$p['height']<=($b['top']??0)+$b['height'];
    }

    public static function enter(array $from,array $next,array $config,array $move): array
    {
        $intent=$move['walkTarget']['squeeze'];
        $rate=$intent['costMultiplier']??1;
        $size=$intent['size']??null;$dx=$intent['dx']??null;$dy=$intent['dy']??null;
        $w=(int)($from['width']??1);$h=(int)($from['height']??1);
        if(!is_array($intent)||!is_int($size)||!is_int($dx)||!is_int($dy)
            ||!in_array($rate,[1,2],true)
            ||(!empty($from['_squeeze'])&&($from['_squeeze']['costMultiplier']??1)!==$rate)
            ||$size<1||$size>=max($w,$h)||max($w,$h)>64
            ||!in_array($dx,self::offsets(max(0,$w-$size)),true)
            ||!in_array($dy,self::offsets(max(0,$h-$size)),true)
            ||($from['canSqueeze']??true)===false||($from['movementRules']['canSqueeze']??true)===false
            ||!in_array($move['movementKind'],['walk','shift'],true)||FloorGeometry::isAirborne($from)
            ||!empty($move['moveAnyway'])||!empty($move['climbLow'])||!empty($move['climbDown'])
            ||!empty($move['forcedDestination'])||!empty($move['teleportChoice']))
            throw new InvalidArgumentException('This creature cannot squeeze that way.');
        $usual=$from['_squeeze']??['width'=>$w,'height'=>$h];
        // An even footprint has two equally close grid origins inside an
        // odd one. Preserve the chosen offset for the return to open space.
        $usual['costMultiplier']=$rate;
        $usual['dx']=($usual['dx']??0)+$dx;
        $usual['dy']=($usual['dy']??0)+$dy;
        $travel=[...$from,'column'=>$from['column']+$dx,'row'=>$from['row']+$dy,
            'width'=>min($w,$size),'height'=>min($h,$size),'_squeeze'=>$usual];
        if(!empty($from['_floorTraversal'])){
            $travel['_floorTraversal']=FloorGeometry::resizedStair($from,$travel,$config['mapLevels']??[]);
        }
        $path=$move['path'];
        if(count($path)<2||count($path)>128)throw new InvalidArgumentException('Choose a shorter squeeze route.');
        $wide=[];$prev=$travel;$distance=0;
        foreach($path as $p){
            foreach(['column','row'] as $k){
                if(!is_numeric($p[$k]??null)||!is_finite((float)$p[$k])||$p[$k]<0||$p[$k]>100000)
                    throw new InvalidArgumentException('Invalid squeeze path.');
            }
            $distance+=max(abs($p['column']-$prev['column']),abs($p['row']-$prev['row']));
            $prev=$p;
            $wide[]=['column'=>$p['column']-$dx,'row'=>$p['row']-$dy];
            if(!self::bounded([...$travel,'column'=>$p['column'],'row'=>$p['row']],$config))
                throw new InvalidArgumentException('The squeeze route leaves the board.');
        }
        if($distance<=0||$distance>256||$path[0]['column']!=$travel['column']||$path[0]['row']!=$travel['row']
            ||$prev['column']!=$next['column']||$prev['row']!=$next['row']
            ||abs(WallMovement::height($from,$config)-WallMovement::height($travel,$config))>.55)
            throw new InvalidArgumentException('The entrance to the passage has changed.');
        // Prove there was an obstruction at the original size. A squeeze is
        // not a generic resize command or permission to ignore a door.
        $obstacle=WallMovement::question($from,[...$from,...$wide[array_key_last($wide)]],$config,array_slice($wide,1,-1));
        if(!in_array($obstacle['kind'],['wall','door'],true))
            throw new InvalidArgumentException('No narrow passage here. Try walking normally.');
        return $travel;
    }

    private static function clearOfOthers(array $p,array $placements,array $config,float $z): bool
    {
        foreach($placements as $other){
            if(($other['id']??null)===($p['id']??null)||!isset($other['column'],$other['row']))continue;
            if($other['column']>=$p['column']+$p['width']||$other['column']+($other['width']??1)<=$p['column']
              ||$other['row']>=$p['row']+$p['height']||$other['row']+($other['height']??1)<=$p['row'])continue;
            if(abs(WallMovement::height($other,$config)-$z)<1-1e-6)return false;
        }
        return true;
    }

    // Do not spread onto another level, over an unconnected lip or
    // across a broken plate just because the centre cell is intact.
    private static function sameLanding(array $shape,array $config,float $z): bool
    {
        for($y=0;$y<$shape['height'];$y++)for($x=0;$x<$shape['width'];$x++){
            $cell=[...$shape,'column'=>$shape['column']+$x,'row'=>$shape['row']+$y,'width'=>1,'height'=>1];
            if(abs(WallMovement::height($cell,$config)-$z)>.55)return false;
        }
        return true;
    }

    /** Reopen only after reaching a stable landing with enough clear space.
     * An occupied or too-small destination leaves the squeeze in effect. */
    public static function relax(array $p,array $config,array $placements): array
    {
        $natural=$p['_squeeze']??null;
        if(!$natural||!empty($p['_floorTraversal'])||FloorGeometry::isAirborne($p))return $p;
        $w=(int)$natural['width'];$h=(int)$natural['height'];
        if($w<$p['width']||$h<$p['height']||max($w,$h)>64)return $p;
        $z=WallMovement::height($p,$config);
        foreach(self::offsets($w-$p['width'],$natural['dx']??null) as $dx)
        foreach(self::offsets($h-$p['height'],$natural['dy']??null) as $dy){
            $large=[...$p,'width'=>$w,'height'=>$h,'column'=>$p['column']-$dx,'row'=>$p['row']-$dy];
            if(!self::bounded($large,$config)||abs(WallMovement::height($large,$config)-$z)>.125
                ||!WallMovement::fitsHere($large,$config,$z)||!self::clearOfOthers($large,$placements,$config,$z)
                ||!self::sameLanding($large,$config,$z))continue;
            unset($large['_squeeze']);
            return $large;
        }
        return $p;
    }
}
