<?php
declare(strict_types=1);
require_once __DIR__.'/SurfaceLinks.php';
/** Positive-area footprint support on floor polygons minus holes and cutouts. */
final class FloorSupport {
 public const GROUND_CLEARANCE = .125;
 private static function levels(array $mapLevels):array {return ['level-0'=>['id'=>'level-0','cutouts'=>[]],...array_column($mapLevels['levels']??[],null,'id')];}
 public static function contains(array $ring,float $x,float $y):bool {
  $inside=false;$j=count($ring)-1;foreach($ring as $i=>$p){$q=$ring[$j];if(($p['y']>$y)!==($q['y']>$y)&&$x<($q['x']-$p['x'])*($y-$p['y'])/($q['y']-$p['y'])+$p['x'])$inside=!$inside;$j=$i;}return $inside;
 }
 private static function bands(array $ring,float $x):array {
  $ys=[];$j=count($ring)-1;foreach($ring as $i=>$a){$b=$ring[$j];if(($a['x']>$x)!==($b['x']>$x))$ys[]=$a['y']+($x-$a['x'])*($b['y']-$a['y'])/($b['x']-$a['x']);$j=$i;}sort($ys,SORT_NUMERIC);$bands=[];for($i=0;$i+1<count($ys);$i+=2)$bands[]=[$ys[$i],$ys[$i+1]];return $bands;
 }
 private static array $cutIndexes=[];
 private static function nearbyCuts(array $cuts,float $left,float $right,float $top,float $bottom):array {
  if(!$cuts)return ['nearby'=>[],'boundaries'=>[]];
  $index=null;
  foreach(self::$cutIndexes as $cached)if($cached['source']===$cuts){$index=$cached;break;}
  if($index===null){
   $bins=[];$wide=[];$memberships=0;$boundaries=[];
   foreach($cuts as $id=>$c){$boundaries[]=$c['column'];$boundaries[]=$c['column']+$c['width'];$x0=(int)floor($c['column']);$x1=(int)ceil($c['column']+$c['width'])-1;$y0=(int)floor($c['row']);$y1=(int)ceil($c['row']+$c['height'])-1;
    // Bound total memberships too, not just one unusually large rectangle.
    $cost=($x1-$x0+1)*($y1-$y0+1);if($cost>4096||$memberships+$cost>8192){$wide[]=$id;continue;}$memberships+=$cost;
    for($x=$x0;$x<=$x1;$x++)for($y=$y0;$y<=$y1;$y++)$bins[$x.','.$y][]=$id;
   }
   sort($boundaries,SORT_NUMERIC);$unique=[];foreach($boundaries as $x)if(!$unique||$x!=$unique[count($unique)-1])$unique[]=$x;
   $index=['source'=>$cuts,'bins'=>$bins,'wide'=>$wide,'boundaries'=>$unique];if(count(self::$cutIndexes)>=8)self::$cutIndexes=[];self::$cutIndexes[]=$index;
  }
  $x0=(int)floor($left);$x1=(int)ceil($right)-1;$y0=(int)floor($top);$y1=(int)ceil($bottom)-1;
  if(($x1-$x0+1)*($y1-$y0+1)>4096)$ids=array_keys($cuts);
  else{$seen=array_fill_keys($index['wide'],true);for($x=$x0;$x<=$x1;$x++)for($y=$y0;$y<=$y1;$y++)foreach($index['bins'][$x.','.$y]??[] as $id)$seen[$id]=true;$ids=array_keys($seen);}
  sort($ids,SORT_NUMERIC); // Keep canonical cutout order in exact hole subtraction.
  $nearby=[];foreach($ids as $id){$c=$cuts[$id];if($c['column']<$right&&$c['column']+$c['width']>$left&&$c['row']<$bottom&&$c['row']+$c['height']>$top)$nearby[]=$c;}
  // Even distant cutout vertices historically partition x bands. Preserve those
  // exact partitions: skipping them can change sub-epsilon residual support.
  $all=$index['boundaries'];$lo=0;$hi=count($all);while($lo<$hi){$mid=intdiv($lo+$hi,2);if($all[$mid]<=$left)$lo=$mid+1;else $hi=$mid;}
  $boundaries=[];for($i=$lo;$i<count($all)&&$all[$i]<$right;$i++)$boundaries[]=$all[$i];
  return ['nearby'=>$nearby,'boundaries'=>$boundaries];
 }

 private static array $geometryCache=[];
 /**
  * The plain outlines asked about lately, under the plate's own id, held as they were given. The same arrays
  * again are known at a glance (PHP knows its own array without reading it), so they need no content key.
  * Making that key meant writing the whole outline out and hashing it, for every plate, at every eighth of a
  * square of every walk; and with more plates than the content cache holds, working the outline out again too.
  * An outline that has changed under the same id is not the same arrays, and takes the content key as before.
  */
 private static array $geometryKnown=[];
 private static function geometry(array $surface,array $cuts):array {
  $outer=$surface['points']??[];$holes=$surface['holes']??[];
  $id=!$cuts&&is_string($surface['id']??null)?$surface['id']:null;
  if($id!==null&&isset(self::$geometryKnown[$id])&&self::$geometryKnown[$id][0]===$outer&&self::$geometryKnown[$id][1]===$holes)return self::$geometryKnown[$id][2];
  $geometry=self::compiled($outer,$holes,$cuts);
  if($id!==null){if(count(self::$geometryKnown)>=1024)self::$geometryKnown=[];self::$geometryKnown[$id]=[$outer,$holes,$geometry];}
  return $geometry;
 }
 private static function compiled(array $outer,array $holes,array $cuts):array {
  $key=hash('sha256',serialize([$outer,$holes,$cuts]));
  if(isset(self::$geometryCache[$key]))return self::$geometryCache[$key];
  foreach($cuts as $c){$x=$c['column'];$y=$c['row'];$w=$c['width'];$h=$c['height'];$holes[]=[['x'=>$x,'y'=>$y],['x'=>$x+$w,'y'=>$y],['x'=>$x+$w,'y'=>$y+$h],['x'=>$x,'y'=>$y+$h]];}
  $edges=[];foreach([$outer,...$holes] as $ring){$j=count($ring)-1;foreach($ring as $a){$edges[]=[$a,$ring[$j]];$j++;if($j===count($ring))$j=0;}}
  // Bound cold compilation and cached topology; larger designs retain local work.
  $crossings=count($edges)>256?null:[];
  if($crossings!==null)for($i=0;$i<count($edges);$i++)for($j=$i+1;$j<count($edges);$j++){
   [$a,$b]=$edges[$i];[$c,$d]=$edges[$j];$vx=$b['x']-$a['x'];$vy=$b['y']-$a['y'];$wx=$d['x']-$c['x'];$wy=$d['y']-$c['y'];$den=$vx*$wy-$vy*$wx;if(abs($den)<1e-12)continue;
   $t=(($c['x']-$a['x'])*$wy-($c['y']-$a['y'])*$wx)/$den;$u=(($c['x']-$a['x'])*$vy-($c['y']-$a['y'])*$vx)/$den;
   if($t>=0&&$t<=1&&$u>=0&&$u<=1){if(count($crossings)>=1024){$crossings=null;break 2;}$crossings[]=['x'=>$a['x']+$t*$vx,'a'=>[min($a['x'],$b['x']),max($a['x'],$b['x']),min($a['y'],$b['y']),max($a['y'],$b['y'])],'b'=>[min($c['x'],$d['x']),max($c['x'],$d['x']),min($c['y'],$d['y']),max($c['y'],$d['y'])]];}
  }
  $geometry=['outer'=>$outer,'holes'=>$holes,'crossings'=>$crossings,'edges'=>$crossings===null?$edges:[],'left'=>$outer?min(array_column($outer,'x')):0,'right'=>$outer?max(array_column($outer,'x')):0,'top'=>$outer?min(array_column($outer,'y')):0,'bottom'=>$outer?max(array_column($outer,'y')):0];
  // Request-local and bounded. Geometry edits select a new content key.
  if(count(self::$geometryCache)>=64)self::$geometryCache=[];
  return self::$geometryCache[$key]=$geometry;
 }

 public static function intersects(array $p,array $surface,array $cuts=[]):bool {
  $left=(float)$p['column'];$right=$left+($p['width']??1);$top=(float)$p['row'];$bottom=$top+($p['height']??1);
  $geometry=self::geometry($surface,[]);$outer=$geometry['outer'];if(count($outer)<3)return false;
  // Broad phase rejects only wholly disjoint bounds; exact positive-area bands follow.
  if($right<=$geometry['left']||$left>=$geometry['right']||$bottom<=$geometry['top']||$top>=$geometry['bottom'])return false;
  $cutGeometry=self::nearbyCuts($cuts,$left,$right,$top,$bottom);$nearby=$cutGeometry['nearby'];if($nearby)$geometry=self::geometry($surface,$nearby);
  $holes=$geometry['holes'];$rings=[$outer,...$holes];$xs=[$left,$right,...$cutGeometry['boundaries']];
  foreach($rings as $ring){$j=count($ring)-1;foreach($ring as $i=>$a){$b=$ring[$j];$j=$i;if($a['x']>$left&&$a['x']<$right)$xs[]=$a['x'];foreach([$top,$bottom] as $y)if(($a['y']>$y)!==($b['y']>$y)){$x=$a['x']+($y-$a['y'])*($b['x']-$a['x'])/($b['y']-$a['y']);if($x>$left&&$x<$right)$xs[]=$x;}}}
  // Reuse topology, retaining the same local edge filter and epsilon partitions.
  if($geometry['crossings']!==null)foreach($geometry['crossings'] as $crossing){$x=$crossing['x'];if($x<=$left||$x>=$right)continue;foreach(['a','b'] as $edge){[$a,$b,$c,$d]=$crossing[$edge];if($b<=$left||$a>=$right||$d<=$top||$c>=$bottom)continue 2;}$xs[]=$x;}
  else{
   // Very large native rings keep the prior local algorithm instead of a
   // quadratic whole-map compilation cost on a cold request.
   $edges=array_values(array_filter($geometry['edges'],fn($e)=>max($e[0]['x'],$e[1]['x'])>$left&&min($e[0]['x'],$e[1]['x'])<$right&&max($e[0]['y'],$e[1]['y'])>$top&&min($e[0]['y'],$e[1]['y'])<$bottom));
   for($i=0;$i<count($edges);$i++)for($j=$i+1;$j<count($edges);$j++){
    [$a,$b]=$edges[$i];[$c,$d]=$edges[$j];$vx=$b['x']-$a['x'];$vy=$b['y']-$a['y'];$wx=$d['x']-$c['x'];$wy=$d['y']-$c['y'];$den=$vx*$wy-$vy*$wx;if(abs($den)<1e-12)continue;
    $t=(($c['x']-$a['x'])*$wy-($c['y']-$a['y'])*$wx)/$den;$u=(($c['x']-$a['x'])*$vy-($c['y']-$a['y'])*$vx)/$den;
    if($t>=0&&$t<=1&&$u>=0&&$u<=1){$x=$a['x']+$t*$vx;if($x>$left&&$x<$right)$xs[]=$x;}
   }
  }
  sort($xs,SORT_NUMERIC);
  for($i=1;$i<count($xs);$i++){
   if($xs[$i]-$xs[$i-1]<=1e-7)continue;$x=($xs[$i]+$xs[$i-1])/2;$blocked=[];foreach($holes as $hole)foreach(self::bands($hole,$x) as $band)$blocked[]=$band;usort($blocked,fn($a,$b)=>$a[0]<=>$b[0]);
   foreach(self::bands($outer,$x) as [$a,$b]){$cursor=max($top,$a);$end=min($bottom,$b);if($end-$cursor<=1e-7)continue;foreach($blocked as [$c,$d]){if($d<=$cursor)continue;if($c>$cursor+1e-7)return true;$cursor=max($cursor,$d);if($cursor>=$end-1e-7)break;}if($end-$cursor>1e-7)return true;}
  }
  return false;
 }
 /** Resolve both imported polygon plates and node-authored roofs. A plate's broken squares are holes in it. */
 public static function surfaces(array $model):array {
  $surfaces=SurfaceLinks::legacy($model['roofs']??[]);
  if(!array_filter($surfaces,fn($s)=>!isset($s['points'])||!empty($s['broken'])))return $surfaces;
  $nodes=array_column($model['nodes']??[],null,'id');
  return array_map(static function($surface)use($nodes){
   if(!isset($surface['points']))$surface['points']=array_values(array_filter(array_map(fn($id)=>$nodes[$id]??null,$surface['nodes']??[])));
   return self::withBrokenHoles($surface);
  },$surfaces);
 }

 // ---- Breakable floor plates (plan part 4, Brandon, November 8 and 11, 2026: "the bridges and stuff need this so that
 // the floors of them can be broken"). A `kind: floor` plate with a `material` breaks one grid square at a time; `broken`
 // lists the broken squares as "col,row". A broken square is a hole in the plate for standing, walking and landing.
 // A square is named `<plate id>@<col>,<row>` wherever a wall id would go (breaks, mends, the art's pieces file).
 public const PLATE_SQUARE='/^([A-Za-z0-9_.:-]{1,128})@(-?\d{1,6}),(-?\d{1,6})$/';
 public const SQUARE_KEY='/^-?\d{1,6},-?\d{1,6}$/';
 /** The most squares one plate is looked through for (a plate larger than this breaks only where it is listed). */
 public const PLATE_SQUARES_MAX=20000;
 public static function squareId(string $plate,int $col,int $row):string {return $plate.'@'.$col.','.$row;}
 /** [plate id, col, row] of a square's name, or null. */
 public static function squareOf(string $id):?array {return preg_match(self::PLATE_SQUARE,$id,$m)?[$m[1],(int)$m[2],(int)$m[3]]:null;}
 public static function breakablePlate(array $s):bool {return ($s['kind']??'')==='floor'&&empty($s['boxTop'])&&empty($s['templateCube'])&&in_array($s['material']??null,['glass','wood','stone','metal'],true);}
 private static function squareRing(int $c,int $r):array {return [['x'=>$c,'y'=>$r],['x'=>$c+1,'y'=>$r],['x'=>$c+1,'y'=>$r+1],['x'=>$c,'y'=>$r+1]];}
 public static function withBrokenHoles(array $s):array {
  if(empty($s['broken'])||!is_array($s['broken']))return $s;
  $holes=$s['holes']??[];foreach($s['broken'] as $key)if(is_string($key)&&preg_match(self::SQUARE_KEY,$key)){[$c,$r]=array_map('intval',explode(',',$key));$holes[]=self::squareRing($c,$r);}
  $s['holes']=$holes;return $s;
 }
 /** Every grid square [col,row] a plate covers by a positive area (its own holes and the level's cut-outs taken out, broken squares not). */
 public static function plateSquares(array $s,array $cuts=[]):array {
  $points=$s['points']??[];if(count($points)<3)return [];
  $xs=array_column($points,'x');$ys=array_column($points,'y');$out=[];
  for($r=(int)floor(min($ys));$r<(int)ceil(max($ys));$r++)for($c=(int)floor(min($xs));$c<(int)ceil(max($xs));$c++){
   if(count($out)>=self::PLATE_SQUARES_MAX)return $out;
   if(self::intersects(['column'=>$c,'row'=>$r,'width'=>1,'height'=>1],$s,$cuts))$out[]=[$c,$r];
  }
  return $out;
 }
 /** The squares of a breakable plate under a creature's footprint that still stand: [[col,row],...]. */
 public static function plateSquaresUnder(array $p,array $s,array $cuts=[]):array {
  $broken=array_flip(array_filter((array)($s['broken']??[]),'is_string'));$out=[];
  $left=(float)$p['column'];$top=(float)$p['row'];$right=$left+($p['width']??1);$bottom=$top+($p['height']??1);
  for($r=(int)floor($top+1e-7);$r<(int)ceil($bottom-1e-7);$r++)for($c=(int)floor($left+1e-7);$c<(int)ceil($right-1e-7);$c++){
   if(isset($broken[$c.','.$r]))continue;
   if(self::intersects(['column'=>$c,'row'=>$r,'width'=>1,'height'=>1],$s,$cuts))$out[]=[$c,$r];
  }
  return $out;
 }
 public static function supported(array $p,array $surfaces,array $cuts=[]):?bool {
  $matching=array_values(array_filter($surfaces,fn($s)=>($s['levelId']??'level-0')===($p['levelId']??'level-0')&&empty($s['templateCube'])&&empty($s['boxTop'])));
  $floors=array_values(array_filter($matching,fn($s)=>($s['kind']??'')==='floor'));
  // A roof-only level is bounded by its authored roof, not an infinite legacy plane.
  // Where a real floor exists, its support remains independent of the roof above it.
  if(!$floors)$floors=array_values(array_filter($matching,fn($s)=>($s['kind']??'roof')==='roof'));
  if(!$floors)return null;
  foreach($floors as $s)if(($s['levelId']??'level-0')===($p['levelId']??'level-0')&&self::intersects($p,$s,$cuts))return true;
  return false;
 }
 /** Contact tolerance for nearly flush imported paving; never a full-square climb. */
 // $below: how far under the ground a plate may sit and still count. Movement passes a tenth of a
 // square, so a walker standing level with a deck it overlaps is on it even when the deck's end is
 // sunk a hair into the land. Everything else keeps the strict "at or just above the ground" rule.
 public static function terrainContact(array $p,array $surfaces,array $mapLevels,float $ground,float $below=0.):?array {
  $levels=self::levels($mapLevels);$best=null;
  foreach($surfaces as $surface){
   $level=$levels[$surface['levelId']??'']??null;$height=(float)($surface['height']??0);
   if(($surface['kind']??'')!=='floor'||!$level||($level['hidden']??false)||$height<$ground-$below-1e-6||$height>$ground+self::GROUND_CLEARANCE+1e-6)continue;
   if(self::intersects($p,$surface,$level['cutouts']??[])&&(!$best||$height>$best['height']))$best=$surface;
  }
  return $best;
 }

 public static function retained(array $p,array $surfaces,array $mapLevels):?array {
  if(empty($p['_supportSurfaceId']))return null;
  $levels=self::levels($mapLevels);
  foreach($surfaces as $s)if(($s['id']??null)===$p['_supportSurfaceId']&&self::intersects($p,$s,$levels[$s['levelId']??'']['cutouts']??[]))return $s;
  return null;
 }

 public static function stairLanding(array $p,array $surfaces,array $mapLevels):?array {
  $id=$p['levelId']??'level-0';$levels=self::levels($mapLevels);$height=FloorGeometry::elevations($mapLevels)[$id]??0;$best=null;
  foreach($surfaces as $s){
   if(($s['kind']??'')!=='floor'||($s['levelId']??'level-0')!==$id||($levels[$id]['hidden']??false)||abs($s['height']-$height)>self::GROUND_CLEARANCE+1e-6)continue;
   if(self::intersects($p,$s,$levels[$id]['cutouts']??[])&&(!$best||$s['height']>$best['height']))$best=$s;
  }
  return $best;
 }

 /**
  * Stepping onto a floor plate (a walkway, a deck, a bridge). A walker with no plate under it is
  * on a plate as soon as its square is over any of the plate and the plate's top is within
  * PLATE_REACH of where the walker stands, up or down.
  *
  * It used to be within a tenth of a square, and only at the moment the two first touched. Where
  * the walker stands is the ground under its centre: at a bridge head the bank a square to the
  * side is often a quarter of a square lower than the deck, and a big token's centre is still on
  * the stair below the landing. So a diagonal step onto a bridge, or a size 2 walker at the top of
  * a stair, missed the plate and went on along the ground UNDER it. A plate less than a square
  * above a walker's feet cannot be walked under, so within half a square the only true answer is
  * "on it"; and a walker that somehow stands with a plate at its feet is put on it by its next
  * step. Once on a plate a walker keeps it while any of its square is still over it, as before.
  * Template cubes keep their own rule (first touch, a tenth of a square, or a touching cube).
  * Teleports and stair traversal do not use this path. Paired with walkFloorContact in
  * floor-support.js.
  */
 public const PLATE_REACH=.5;
 /**
  * The top of a low box (WallBoxes) is stepped up onto, and down off, from a square and a half away: a box a
  * square high whose base is up to half a square above his feet (WallMovement::BOX_FOOT). Leaving a box he
  * steps up onto a plate no further than onto any plate.
  * `$enter` false asks where a mover is while its move is still being judged: it is not up on a box until the
  * box's walls have let it in, so it steps onto no box top that stands above it (one it starts on, it keeps).
  */
 public const BOX_REACH=1.5;
 /** A box set climbable is of any height: stepped onto when its base is no more than this above his feet. Stepping off one that is taller than BOX_REACH is a drop, and the fall rule lands him. */
 public const BOX_FOOT=.5;
 /** A climbable thing is got up onto when its base is no higher above his feet than his body (the rules table's bodyHeight): once he has said yes to the climb he is on its top, never inside it. */
 public const CLIMB_FOOT=1.0;
 public static function walkContact(array $from,array $to,array $path,array $surfaces,array $mapLevels,callable $terrain,bool $enter=true,?array &$edge=null):?array {
  if(FloorGeometry::isAirborne($from)||!empty($from['_floorTraversal']))return null;
  $levels=self::levels($mapLevels);
  $floors=array_values(array_filter($surfaces,fn($s)=>(($s['kind']??'')==='floor'||!empty($s['templateCube']))&&isset($levels[$s['levelId']??''])&&!($levels[$s['levelId']]['hidden']??false)));
  if(!$floors)return null;
  $overlap=fn($p,$s)=>self::intersects($p,$s,$levels[$s['levelId']]['cutouts']??[]);
  $support=null;
  foreach($floors as $s)if(($from['_supportSurfaceId']??null)===($s['id']??null)&&$overlap($from,$s)){$support=$s;break;}
  if(!$support&&($from['levelId']??'level-0')!=='level-0'){
   // A newly placed token may have a display level but no plate id.
   // Prefer the panel nearest that level, regardless of export order.
   $z=FloorGeometry::elevations($mapLevels)[$from['levelId']]??0;
   $delta=INF;
   foreach($floors as $s)if(($s['kind']??'')==='floor'&&empty($s['boxTop'])&&empty($s['templateCube'])&&
      $from['levelId']===$s['levelId']&&abs($s['height']-$z)<$delta&&$overlap($from,$s)){
       $support=$s;$delta=abs($s['height']-$z);
   }
  }
  $boxes=array_values(array_filter($floors,fn($s)=>!empty($s['boxTop'])));
  $support??=self::terrainContact($from,$floors,$mapLevels,$terrain($from),.1);
  $origin=$support;
  $previous=$from;
  // Gone over an edge (off a top more than a plain step above the ground beside it): until he lands on something he is
  // up at the height he left, so he climbs onto nothing on the way down (Thornbriar, November 10, 2026: off the north
  // snag at 7 he was put up onto the climbable leg step at 4 from the ground under it, and no fall was counted).
  $air=null;
  $legs=[...$path,$to];
  foreach($legs as $index=>$end){
   $start=$previous;$dx=$end['column']-$start['column'];$dy=$end['row']-$start['row'];
   $steps=max(1,min(8192,(int)ceil(max(abs($dx),abs($dy))*8)));
   for($i=1;$i<=$steps;$i++){
    $p=[...$from,'column'=>$start['column']+$dx*$i/$steps,'row'=>$start['row']+$dy*$i/$steps];
    $height=$support['height']??$air??$terrain($previous);
    // A low box is stepped up onto from whatever he stands on, plate or ground: its walls have let him in.
    if($enter&&$air===null)foreach($boxes as $box)if(($support['id']??null)!==$box['id']&&$box['height']>$height+1e-6&&(!empty($box['climbable'])?$box['base']-$height<=self::CLIMB_FOOT+1e-6:$box['height']-$height<=self::BOX_REACH+1e-6)&&$overlap($p,$box)){$support=$box;$previous=$p;continue 2;}
    if(!$support||!$overlap($p,$support)){
     $priorSupport=$support;$support=null;
     if($priorSupport&&$air===null&&(float)$priorSupport['height']-$terrain($p)>self::BOX_REACH+1e-6)$air=(float)$priorSupport['height'];
     // The same test as ever, cheapest part first: a plate at another height is ruled out by its
     // number, before its outline (and every cut-out of its floor) is laid over the token's square.
     // On a map of many plates that outline work, done for every plate at every step, was nearly
     // all the time a push took.
     // Choose the connected sheet before any coincident, unrelated surface.
     // Joining is local to a supported walker and never widens PLATE_REACH.
     $ground=null;
     if(!empty($priorSupport['walkGroup']))foreach($floors as $s){
      if(($s['walkGroup']??null)!==$priorSupport['walkGroup']||abs($s['height']-$height)>self::BOX_REACH+1e-6
        ||$s['height']<($ground??=$terrain($p))-.1-1e-6||!$overlap($p,$s))continue;
      if(SurfaceLinks::joined($priorSupport,$s,$previous,$p,$overlap)||
         SurfaceLinks::diagonal($priorSupport,$s,$previous,$p,$overlap,$floors,self::BOX_REACH)){$support=$s;break;}
     }
     if(!$support)foreach($floors as $s){
      $cube=!empty($s['templateCube'])||!empty($priorSupport['templateCube']);
      $down=self::BOX_REACH;
      if((!empty($s['boxTop'])?($s['height']>$height?(!empty($s['climbable'])?$s['base']-$height>self::CLIMB_FOOT+1e-6:$s['height']-$height>self::BOX_REACH+1e-6):$height-$s['height']>$down+1e-6):(!empty($priorSupport['boxTop'])?$s['height']-$height>self::PLATE_REACH+1e-6||$height-$s['height']>$down+1e-6:abs($s['height']-$height)>($cube?.1:self::PLATE_REACH)+1e-6))||($support&&$s['height']<=$support['height'])||(!$enter&&!empty($s['boxTop'])&&$s['height']>$height+1e-6))continue;
      if($s['height']<($ground??=$terrain($p))-.1-1e-6||!$overlap($p,$s))continue;
      if(!$cube||!$overlap($previous,$s)||($priorSupport&&self::cubeTouches($priorSupport,$s)))$support=$s;
     }
     if($support)$air=null;
     elseif($edge===[] && $priorSupport && ($priorSupport['kind']??'')==='floor' && empty($priorSupport['templateCube']) &&
            $height-($ground??=$terrain($p))>self::BOX_REACH+1e-6){
      // No horizontal contact remains. The first solid deck directly
      // underneath wins, even within the same display level.
      $below=null;
      foreach($floors as $r){
       if($r['height']>$height+1e-6||$r['height']<$ground-1e-6||
          ($below&&$r['height']<=$below['height'])||!$overlap($p,$r))continue;
       $below=$r;
      }
      $bottom=$below['height']??$ground;
      if($height-$bottom>self::BOX_REACH+1e-6){
       $remaining=max(abs($dx),abs($dy))*(1-$i/$steps);
       for($j=$index+1;$j<count($legs);$j++)$remaining+=max(abs($legs[$j]['column']-$legs[$j-1]['column']),abs($legs[$j]['row']-$legs[$j-1]['row']));
       // Crossing a low rock on the rim in one move uses the lip
       // below it. Starting a later move on the rock uses its own top.
       $top=$height;
       if(!empty($priorSupport['boxTop']) && $origin && $origin['id']!==$priorSupport['id'] &&
          $height-$priorSupport['base']<1-1e-6 && abs($origin['height']-$priorSupport['base'])<=.125 &&
          $priorSupport['base']-$bottom>self::BOX_REACH+1e-6)$top=$priorSupport['base'];
       $edge=['top'=>$top,'bottom'=>$bottom,'source'=>$priorSupport['id'],'surfaceId'=>$below['id']??null,
              'levelId'=>$below['levelId']??'level-0','at'=>$p,'remaining'=>$remaining,'leg'=>$index];
      }elseif($below){
       // The descending footprint came to rest within a normal step.
       // Preserve the actual tile. Otherwise the display level takes its
       // place and a shallow diagonal roof step can cause fall damage.
       $support=$below;$air=null;
      }
     }
    }
    $previous=$p;
   }
  }
  return $support;
 }

 private static function cubeTouches(array $a,array $b):bool {
  $left=min(array_column($a['points'],'x'));$right=max(array_column($a['points'],'x'));$top=min(array_column($a['points'],'y'));$bottom=max(array_column($a['points'],'y'));
  return min(array_column($b['points'],'x'))<=$right+1e-7&&max(array_column($b['points'],'x'))>=$left-1e-7&&min(array_column($b['points'],'y'))<=$bottom+1e-7&&max(array_column($b['points'],'y'))>=$top-1e-7;
 }

 /** A step off a cube can land on a touching lower cube, never climb from terrain. */
 public static function cubeStepDown(array $from,array $to,array $surfaces,array $mapLevels):?array {
  $old=self::retained($from,$surfaces,$mapLevels);
  if(!$old||empty($old['templateCube'])||self::retained([...$from,...$to],$surfaces,$mapLevels))return null;
  $bounds=static fn($s)=>[min(array_column($s['points'],'x')),max(array_column($s['points'],'x')),min(array_column($s['points'],'y')),max(array_column($s['points'],'y'))];
  [$a,$b,$c,$d]=$bounds($old);$levels=self::levels($mapLevels);$best=null;
  foreach($surfaces as $s){
   if(empty($s['templateCube'])||$s['height']>$old['height']+1e-7||!self::intersects($to,$s,$levels[$s['levelId']]['cutouts']??[]))continue;
   [$e,$f,$g,$h]=$bounds($s);
   if($e>$b+1e-7||$a>$f+1e-7||$g>$d+1e-7||$c>$h+1e-7)continue;
   if(!$best||$s['height']>$best['height'])$best=$s;
  }
  return $best;
 }

 /** A vertical fall can land partway along a real stair. Return the
  * same resumable entry record that walking in from its lower floor
  * creates. Only an active two-ended slope can carry a falling token.
  * The @stair key identifies the impact in reports, never a floor id. */
 public static function rampCatch(array $p,array $config,float $altitude,float $below):?array {
  $ramps=$config['environment']['walls']['value']['ramps']??[];
  if(!$ramps)return null;
  $map=$config['mapLevels']??[];$levels=self::levels($map);
  $width=max(1,(float)($p['width']??1));$height=max(1,(float)($p['height']??1));
  $x=$p['column']+$width/2;$y=$p['row']+$height/2;$answer=null;
  foreach($ramps as $r){
   if(!isset($r['id'],$r['fromLevel'],$r['toLevel'],$r['base'],$r['height'],$r['left'],$r['right'],$r['top'],$r['bottom']))continue;
   $start=$r['fromLevel'];$end=$r['toLevel'];
   if($start===$end||!isset($levels[$start],$levels[$end])||!empty($levels[$start]['hidden'])||!empty($levels[$end]['hidden']))continue;
   if($x<=$r['left']+1e-7||$x>=$r['right']-1e-7||$y<=$r['top']+1e-7||$y>=$r['bottom']-1e-7)continue;
   $dir=$r['direction']??'north';
   $run=in_array($dir,['west','east'],true)?$r['right']-$r['left']:$r['bottom']-$r['top'];
   $rise=$r['height']-$r['base'];
   if($run<=0||$rise<=0||$rise/$run>=FloorGeometry::CLIMB_GRADE-1e-6)continue;
   $along=match($dir){'west'=>$r['right']-$x,'east'=>$x-$r['left'],'south'=>$y-$r['top'],default=>$r['bottom']-$y};
   $z=$r['base']+$rise*$along/$run;
   if($z>$altitude+1e-6||$z<=$below+1e-6)continue;
   $up=$start==='level-0'?($map['baseStairs']??[]):($levels[$start]['stairs']??[]);
   $down=$end==='level-0'?($map['baseStairs']??[]):($levels[$end]['stairs']??[]);
   $a=array_column($up,null,'id')[$r['id']]??null;$b=array_column($down,null,'id')[$r['id']]??null;
   if(($a['direction']??'')!=='up'||($a['linkedLevelId']??null)!==$end||
      ($b['direction']??'')!=='down'||($b['linkedLevelId']??null)!==$start)continue;
   $record=['stairId'=>$r['id'],'signature'=>hash('sha256',json_encode([$start,$width,$height,$a])),'entry'=>'red'];
   $answer=['id'=>'@stair:'.$r['id'],'height'=>$z,'levelId'=>$start,'rampId'=>$r['id'],'traversal'=>$record];
   $below=$z;
  }
  return $answer;
 }

 /** Highest supported visible surface below a descending flier. */
 public static function landing(array $p,array $surfaces,array $mapLevels,float $altitude,float $ground,bool $physicalOnly=false):array {
  $levels=self::levels($mapLevels);
  $best=['levelId'=>'level-0','height'=>$ground,'id'=>null];
  foreach($surfaces as $s){
   if($physicalOnly&&($s['kind']??'')!=='floor'&&empty($s['templateCube']))continue;
   $id=$s['levelId']??'level-0';$level=$levels[$id]??null;
   if(($id!=='level-0'&&!$level)||($level['hidden']??false)||$s['height']>$altitude+1e-6||$s['height']<$best['height']-1e-6)continue;
   // On equal-height neighbors, use the same first contact as the walker
   // and the renderer. Prefer actual decking over unlabelled terrain.
   if(($best['id']??null)!==null&&$s['height']<=$best['height'])continue;
   if(self::intersects($p,$s,$level['cutouts']??[]))$best=$s;
  }
  if($physicalOnly)return $best;
  foreach(FloorGeometry::elevations($mapLevels) as $id=>$height){
   if($id==='level-0'||($levels[$id]['hidden']??false)||$height>$altitude+1e-6||$height<=$best['height'])continue;
   if(self::supported([...$p,'levelId'=>$id],$surfaces)===null&&!FloorGeometry::fullyUnsupported($p,$levels[$id]))$best=['levelId'=>$id,'height'=>$height,'id'=>null];
  }
  return $best;
 }

}
