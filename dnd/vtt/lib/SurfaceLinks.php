<?php
declare(strict_types=1);

/** Plate joins and explicit approaches. Keep the physical tests paired with
 * ui/surface-links.mjs. A view level, a floating flag and a movement speed
 * are never connections on their own. */
final class SurfaceLinks
{
    private const EPS = 1e-6;
    public const SIDES = ['north'=>[0,-1], 'south'=>[0,1], 'west'=>[-1,0], 'east'=>[1,0]];
    private const ID = '/^[A-Za-z0-9_.:-]{1,128}$/D';

    /** Read-only migration for the exact earlier plate set. Never persist
     * the overlay or replace an authored map's own labels. */
    public static function legacy(array $plates): array
    {
        if (!$plates) return $plates;
        static $sets=null,$before=null,$after=null;
        if ($before===$plates) return $after;
        if ($sets===null) {
            $source=file_get_contents(__DIR__.'/../assets/js/ui/legacy-surface-links.mjs');
            $start=strpos($source,'/*links*/'); $end=strpos($source,'/*end*/');
            if ($start===false||$end===false||$end<=$start+9)
                throw new RuntimeException('Surface compatibility data is missing.');
            $sets=json_decode(substr($source,$start+9,$end-$start-9),true,512,JSON_THROW_ON_ERROR);
        }
        $before=$plates;
        foreach ($sets as $set) {
            if (count($plates)<count($set['plates'])) continue;
            $lookup=array_column($plates,null,'id');
            foreach ($set['match'] as $id) if (!isset($lookup[$id])) continue 2;
            foreach ($set['plates'] as $id=>$meta) {
                if (!isset($lookup[$id]) || abs($lookup[$id]['height']-$meta[0])>.00001 ||
                    isset($lookup[$id]['walkGroup']) || isset($lookup[$id]['climbEdges'])) continue 2;
            }
            foreach ($plates as $i=>$s) if (($meta=$set['plates'][$s['id']??'']??null)!==null) {
                if (isset($meta[1])) $plates[$i]['walkGroup']=$meta[1];
                if (isset($meta[2])) $plates[$i]['climbEdges']=$meta[2];
            }
            break;
        }
        return $after=$plates;
    }

    /** Quick diagnostics in import preview. Structural type errors are
     * rejected at save. Broken references after editing simply grant no route. */
    public static function check(array $surfaces,array $model,array $map): array
    {
        $plates=array_column($surfaces,null,'id');
        $levels=['level-0'=>[],...array_column($map['levels']??[],null,'id')];
        $segments=array_column($model['segments']??[],null,'id');
        $notes=[]; $groups=[]; $chains=0;
        foreach ($surfaces as $s) {
            $id=$s['id']??'?'; $level=$s['levelId']??'level-0';
            if (isset($s['walkGroup'])) $groups[$s['walkGroup']][$level][]=$id;
            foreach ($s['climbEdges']??[] as $e) {
                if (!empty($e['disabled'])) continue;
                $name='Climb on '.$id.' at '.$e['column'].','.$e['row'].' '.$e['side'];
                if (!isset($levels[$level])) $notes[]=$name.' needs a valid landing level.';
                if (isset($e['anchor']) && !isset($segments[$e['anchor']])) $notes[]=$name.' has a missing wall anchor.';
                if (isset($e['from']) && $e['from']!=='@terrain') {
                    $from=$plates[$e['from']]??null;
                    if (!$from || ($from['kind']??'')!=='floor' || abs($from['height']-$e['base'])>.125001)
                        $notes[]=$name.' needs a standing origin at its declared base.';
                }
                if (!empty($e['draw']) && (++$chains>128 || $s['height']-$e['base']>35))
                    $notes[]=$name.' exceeds the chain drawing budget. Supply the model in the art.';
                if ($s['height']-$e['base']<=1.500001) $notes[]=$name.' is within a step. Use a continuous landing or a ramp.';
            }
        }
        foreach ($groups as $group=>$byLevel) {
            if (count($byLevel)>1) $notes[]="Walk group $group spans display levels. Use one level per connected sheet.";
            foreach ($byLevel as $level=>$ids) if (count($ids)<2)
                $notes[]="Walk group $group has no neighbour for ".$ids[0].'.';
        }
        foreach ($model['ramps']??[] as $r) foreach (['fromLevel','toLevel'] as $field)
            if (isset($r[$field]) && !isset($levels[$r[$field]])) $notes[]='Ramp '.($r['id']??'?').' references a missing '.$field.'.';
        return $notes;
    }

    public static function validate(array $plates): void
    {
        $ids = [];
        $named = [];
        $total = 0;
        foreach ($plates as $plate) {
            $id = $plate['id'] ?? '';
            if (is_string($id)) $ids[$id] = ($ids[$id] ?? 0) + 1;
            if (!is_array($plate) || (!array_key_exists('walkGroup',$plate) && !array_key_exists('climbEdges',$plate))) continue;
            if (!is_string($id) || !preg_match(self::ID,$id) || ($plate['kind']??'') !== 'floor' ||
                !is_string($plate['levelId']??null) || !empty($plate['boxTop']) || !empty($plate['templateCube'])) {
                throw new InvalidArgumentException('Surface links need an identified standing floor with a level.');
            }
            $named[$id] = true;
            if (array_key_exists('walkGroup',$plate) && (!is_string($plate['walkGroup']) || !preg_match(self::ID,$plate['walkGroup']))) {
                throw new InvalidArgumentException("Invalid walkGroup on $id.");
            }
            if (!array_key_exists('climbEdges',$plate)) continue;
            $links = $plate['climbEdges'];
            if (!is_array($links) || !array_is_list($links) || count($links)>2048 || ($total+=count($links))>20000) {
                throw new InvalidArgumentException("Invalid climbEdges on $id.");
            }
            $unique = [];
            foreach ($links as $e) {
                if (!is_array($e) || array_diff(array_keys($e),['column','row','side','base','kind','anchor','from','disabled','draw']) ||
                    !in_array($e['kind']??null,['wall','ladder','rope','chain','vine','holds'],true) ||
                    !is_string($e['side']??null) || !isset(self::SIDES[$e['side']]) ||
                    !is_int($e['column']??null) || !is_int($e['row']??null) || min($e['column'],$e['row'])<0 ||
                    max($e['column'],$e['row'])>100000 || (!is_int($e['base']??null) && !is_float($e['base']??null)) ||
                    !is_finite((float)$e['base']) || abs($e['base'])>1000000 || $e['base']>=($plate['height']??-INF) ||
                    (array_key_exists('disabled',$e) && !is_bool($e['disabled'])) ||
                    (array_key_exists('draw',$e) && (!is_bool($e['draw']) || ($e['draw'] && $e['kind']!=='chain'))) ||
                    ($e['kind']==='wall' && !isset($e['anchor'])) ||
                    (array_key_exists('anchor',$e) && (!is_string($e['anchor']) || !preg_match(self::ID,$e['anchor']))) ||
                    (array_key_exists('from',$e) && (!is_string($e['from']) || $e['from']===$id ||
                        ($e['from']!=='@terrain' && !preg_match(self::ID,$e['from']))))) {
                    throw new InvalidArgumentException("Invalid climb edge on $id. Check side, cell, base, kind and anchor.");
                }
                $key=implode('/',[$e['column'],$e['row'],$e['side']]);
                foreach ($unique[$key]??[] as $z) if (abs($z-$e['base'])<=.250002)
                    throw new InvalidArgumentException("Ambiguous climb edge on $id at $key.");
                $unique[$key][]=$e['base'];
            }
        }
        foreach ($named as $id=>$_) if ($ids[$id]!==1) throw new InvalidArgumentException("Duplicate linked plate $id.");
    }

    /** Scan the shared grid border at the moving footprint, and check that
     * both thin strips are still solid after holes, cutouts and breaks. */
    public static function joined(array $a,array $b,array $previous,array $p,callable $overlap): bool
    {
        if (($a['walkGroup']??'')==='' || $a['walkGroup']!==($b['walkGroup']??null) ||
            $a['id']===$b['id'] || $a['levelId']!==$b['levelId'] || !empty($a['boxTop']) || !empty($b['boxTop']) ||
            $a['kind']!=='floor' || $b['kind']!=='floor') return false;
        foreach ([['column','row','width','height','x','y'],['row','column','height','width','y','x']] as [$axis,$other,$size,$breadth,$x,$y]) {
            $dir=$p[$axis]<=>$previous[$axis];
            if (!$dir) continue;
            $limit=$dir<0?($p[$size]??1):0;
            $seam=round($p[$axis]+$limit);
            if (($previous[$axis]+$limit-$seam)*$dir>self::EPS || ($p[$axis]+$limit-$seam)*$dir< -self::EPS) continue;
            $lo=min($previous[$other],$p[$other]);
            $hi=max($previous[$other],$p[$other])+($p[$breadth]??1);
            $borders=static function($s) use($x,$y,$seam,$lo,$hi) {
                $ring=$s['points']??[]; $out=[];
                for ($i=0,$j=count($ring)-1;$i<count($ring);$j=$i++) {
                    $u=$ring[$i]; $v=$ring[$j];
                    if (abs($u[$x]-$seam)>self::EPS || abs($v[$x]-$seam)>self::EPS) continue;
                    $l=max($lo,min($u[$y],$v[$y])); $h=min($hi,max($u[$y],$v[$y]));
                    if ($h-$l>self::EPS) $out[]=[$l,$h];
                }
                return $out;
            };
            $aa=$borders($a);
            if (!$aa) continue;
            foreach ($borders($b) as [$left,$right]) foreach ($aa as [$l,$h]) {
                $low=max($left,$l); $high=min($right,$h);
                if ($high-$low<=self::EPS) continue;
                for ($k=floor($low);$k<$high;$k++) {
                    $t=max($k,$low); $span=min($k+1,$high)-$t;
                    if ($span<=self::EPS) continue;
                    $strip=static fn($sign)=>[$axis=>$seam-($sign<0?.0001:0),$other=>$t,$size=>.0001,$breadth=>$span];
                    if ($overlap($strip(-$dir),$a) && $overlap($strip($dir),$b)) return true;
                }
            }
        }
        return false;
    }

    // On a diagonal the last sample can leave the two sides of a tile
    // together. Require two unbroken borders through a local side tile,
    // with support on both steps. Never join two corners across a void.
    // The caller verifies the overall rise. Paired with diagonalSheet.
    public static function diagonal(array $a,array $b,array $previous,array $p,callable $overlap,array $near,float $limit): bool
    {
        if ($previous['column']==$p['column'] || $previous['row']==$p['row'] ||
            $a['levelId']!==$b['levelId'] || empty($a['walkGroup']) ||
            $a['walkGroup']!==($b['walkGroup']??null) || $a['id']===$b['id']) return false;
        foreach ($near as $s) {
            if (($s['walkGroup']??null)!==$a['walkGroup'] || $s['id']===$a['id'] || $s['id']===$b['id'] ||
                $s['levelId']!==$a['levelId'] || $s['kind']!=='floor' || !empty($s['boxTop']) || !empty($s['templateCube']) ||
                abs($s['height']-$a['height'])>$limit+self::EPS || abs($s['height']-$b['height'])>$limit+self::EPS ||
                !$overlap($previous,$s)) continue;
            foreach (['column','row'] as $axis) {
                $turn=$previous;
                $turn[$axis]=$p[$axis];
                if ($overlap($turn,$s) && self::joined($a,$s,$previous,$turn,$overlap) &&
                    self::joined($s,$b,$turn,$p,$overlap)) return true;
            }
        }
        return false;
    }

    private static function inCell(array $p,int $x,int $y): bool
    {
        return $x>=$p['column']-self::EPS && $x+1<=$p['column']+($p['width']??1)+self::EPS &&
               $y>=$p['row']-self::EPS && $y+1<=$p['row']+($p['height']??1)+self::EPS;
    }

    public static function anchorUsable(array $e,array $model,array $plate,array $at): bool
    {
        if (empty($e['anchor'])) return $e['kind']!=='wall';
        $wall=null;
        foreach ($model['segments']??[] as $w) if ($w['id']===$e['anchor']) { $wall=$w; break; }
        if (!$wall || !empty($wall['broken']) || !empty($wall['open']) ||
            ($wall['interaction']??'none')!=='none' || ($wall['movement']??'block')==='pass') return false;
        $nodes=array_column($model['nodes']??[],null,'id');
        $a=$nodes[$wall['a']]??null; $b=$nodes[$wall['b']]??null;
        if (!$a || !$b) return false;
        $dx=self::SIDES[$e['side']][0];
        $axis=$dx?'x':'y'; $other=$dx?'y':'x'; $pos=$e[$dx?'column':'row']; $t=$e[$dx?'row':'column'];
        if (abs($a[$axis]-$b[$axis])>self::EPS || $a[$axis]<$pos-self::EPS || $a[$axis]>$pos+1+self::EPS ||
            min($a[$other],$b[$other])>$t+.5+self::EPS || max($a[$other],$b[$other])<$t+.5-self::EPS) return false;
        $side=($b['x']-$a['x'])*($at['row']+($at['height']??1)/2-$a['y'])-($b['y']-$a['y'])*($at['column']+($at['width']??1)/2-$a['x']);
        if (($wall['baseMode']??'terrain')!=='fixed' || !isset($wall['base'],$wall['height']) ||
            $wall['base']>$plate['height']+self::EPS || $wall['base']+$wall['height']<$plate['height']-self::EPS) return false;
        return $e['kind']!=='wall' || (($wall['climbable']??true)!==false && $wall['base']<=$e['base']+self::EPS &&
            (!isset($wall['climbSide']) || $wall['climbSide']===($side>0?'left':'right')));
    }

    public static function access(array $plate,array $at,array $landing,float $feet,array $met,array $model,?array $source,callable $overlap): ?array
    {
        foreach ($plate['climbEdges']??[] as $e) {
            [$dx,$dy]=self::SIDES[$e['side']];
            if (abs($e['base']-$feet)>.125+self::EPS || (isset($e['from']) && $e['from']!==($at['_supportSurfaceId']??'@terrain')) ||
                !self::inCell($landing,$e['column'],$e['row']) || !self::inCell($at,$e['column']+$dx,$e['row']+$dy)) continue;
            return empty($e['disabled']) && self::anchorUsable($e,$model,$plate,$at)?$e:null;
        }
        if ($source && self::joined($source,$plate,$at,$landing,$overlap)) return ['kind'=>'slope'];
        foreach ($met as $m) if ($m['kind']==='climb' && $m['base']<=$feet+self::EPS && $m['top']>=$plate['height']-self::EPS &&
            ($m['edge']['climbable']??false)===true && ($m['edge']['interaction']??'none')==='none' && empty($m['edge']['broken'])) {
            return ['kind'=>'wall','anchor'=>$m['edge']['id']];
        }
        return null;
    }
}
