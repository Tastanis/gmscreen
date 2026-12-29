<?php
declare(strict_types=1);
require_once __DIR__.'/FloorSupport.php';

/** Pure geometry for authoritative movement. No persistence, sessions, or UI. */
final class FloorGeometry
{
    public const BASE = 'level-0';
    private const EPSILON = 0.000001;
    /**
     * A ramp that rises this much or more per square is a climb (a vine, a ladder), not a slope: a
     * step that high counts as two squares of climbing. Forced movement is carried only by slopes.
     */
    public const CLIMB_GRADE = 1.5;

    public static function isAirborne(array $placement): bool
    {
        return ($placement['movementMode'] ?? 'ground') === 'hover'
            || (($placement['movementMode'] ?? 'ground') === 'fly' && !self::flightInterrupted($placement));
    }

    public static function flightInterrupted(array $placement): bool
    {
        foreach (is_array($placement['conditions'] ?? null) ? $placement['conditions'] : [] as $condition) {
            $name = is_array($condition) ? ($condition['name'] ?? $condition['id'] ?? '') : $condition;
            if (is_string($name) && in_array(strtolower(trim($name)), ['prone','grabbed','restrained','unconscious'], true)) return true;
        }
        return false;
    }

    public static function orderedLevels(array $mapLevels): array
    {
        $levels = [];
        foreach (($mapLevels['levels'] ?? []) as $index => $level) {
            if (!is_array($level) || empty($level['id']) || $level['id'] === self::BASE) continue;
            $levels[] = [...$level, '_sourceIndex' => $index];
        }
        usort($levels, static fn (array $a, array $b): int =>
            (($a['zIndex'] ?? $a['_sourceIndex']) <=> ($b['zIndex'] ?? $b['_sourceIndex']))
            ?: ($a['_sourceIndex'] <=> $b['_sourceIndex']));
        return [['id' => self::BASE, 'cutouts' => []], ...$levels];
    }

    public static function validateElevations(array $mapLevels): void
    {
        foreach (($mapLevels['levels'] ?? []) as $level) {
            if (!is_array($level) || !array_key_exists('elevationSquares', $level)) continue;
            $height = $level['elevationSquares'];
            if ((!is_int($height) && !is_float($height)) || !is_finite((float) $height)
                || floor((float) $height) !== (float) $height || $height < 1 || $height > 1000000) {
                throw new InvalidArgumentException('Floor height must be a whole number from 1 to 1000000 squares.');
            }
        }
    }

    /** Compute before player filtering so hidden floors never compress vertical distances. */
    public static function elevations(array $mapLevels): array
    {
        $result = [self::BASE => 0];
        $previous = 0;
        foreach (self::orderedLevels($mapLevels) as $level) {
            if ($level['id'] === self::BASE) continue;
            $explicit = $level['elevationSquares'] ?? null;
            $height = (is_int($explicit) || is_float($explicit)) && is_finite((float) $explicit)
                && floor((float) $explicit) === (float) $explicit && $explicit > 0 && $explicit <= 9007199254740991
                ? $explicit : $previous + 1;
            $result[$level['id']] = $height;
            $previous = $height;
        }
        return $result;
    }

    /** Exact union coverage, including fractional positions and partial support. */
    public static function fullyUnsupported(array $placement, array $level): bool
    {
        $x = (float) ($placement['column'] ?? 0);
        $y = (float) ($placement['row'] ?? 0);
        $right = $x + max(1, (float) ($placement['width'] ?? 1));
        $bottom = $y + max(1, (float) ($placement['height'] ?? 1));
        $cuts = [];
        $boundaries = [$x, $right];
        foreach (($level['cutouts'] ?? []) as $cutout) {
            if (!is_array($cutout)) continue;
            $left = (float) ($cutout['column'] ?? $cutout['col'] ?? $cutout['x'] ?? 0);
            $top = (float) ($cutout['row'] ?? $cutout['y'] ?? 0);
            $end = $left + max(1, (float) ($cutout['width'] ?? $cutout['columns'] ?? $cutout['w'] ?? 1));
            $low = $top + max(1, (float) ($cutout['height'] ?? $cutout['rows'] ?? $cutout['h'] ?? 1));
            if ($end <= $x || $left >= $right || $low <= $y || $top >= $bottom) continue;
            $cuts[] = [max($x, $left), max($y, $top), min($right, $end), min($bottom, $low)];
            $boundaries[] = max($x, $left);
            $boundaries[] = min($right, $end);
        }
        sort($boundaries, SORT_NUMERIC);
        for ($i = 1; $i < count($boundaries); $i++) {
            if ($boundaries[$i] - $boundaries[$i - 1] < self::EPSILON) continue;
            $intervals = array_values(array_filter($cuts, static fn ($cut) =>
                $cut[0] <= $boundaries[$i - 1] && $cut[2] >= $boundaries[$i]));
            usort($intervals, static fn ($a, $b) => $a[1] <=> $b[1]);
            $coveredTo = $y;
            foreach ($intervals as $cut) {
                if ($cut[1] > $coveredTo + self::EPSILON) return false;
                $coveredTo = max($coveredTo, $cut[3]);
            }
            if ($coveredTo < $bottom - self::EPSILON) return false;
        }
        return count($cuts) > 0;
    }

    public static function fallingDestination(array $placement, array $mapLevels, array $surfaces = []): ?string
    {
        $levels = self::orderedLevels($mapLevels);
        $id = $placement['levelId'] ?? self::BASE;
        $start = array_search($id, array_column($levels, 'id'), true);
        if ($start === false || $start === 0) return null;
        $index = $start;
        while ($index > 0) {
            $level = $levels[$index];
            $supported=FloorSupport::supported([...$placement,'levelId'=>$level['id']],$surfaces,$level['cutouts']??[]);
            if (($level['hidden'] ?? false) !== true && ($supported ?? !self::fullyUnsupported($placement, $level))) break;
            $index--;
        }
        return $index === $start ? null : $levels[$index]['id'];
    }

    /** Same axis-only perimeter and canonical edge IDs as stairs-geometry.js. */
    public static function perimeter(array $corners): array
    {
        if (count($corners) !== 4) return [];
        $segments = [];
        for ($i = 0; $i < 4; $i++) {
            $a = $corners[$i]; $b = $corners[($i + 1) % 4];
            if (!isset($a['column'], $a['row'], $b['column'], $b['row'])) return [];
            $x = (int) $a['column']; $y = (int) $a['row'];
            $dx = (int) $b['column'] - $x; $dy = (int) $b['row'] - $y;
            $nx = abs($dx); $ny = abs($dy); $total = $nx + $ny;
            if ($total > 10000) return []; // Bound work for malformed/oversized stairs.
            $h = 0; $v = 0;
            for ($k = 1; $k <= $total; $k++) {
                $from = ['x' => $x, 'y' => $y];
                $horizontal = $h >= $nx ? false : ($v >= $ny || $h + 0.5 < $k * $nx / $total);
                if ($horizontal) { $x += $dx <=> 0; $h++; }
                else { $y += $dy <=> 0; $v++; }
                $to = ['x' => $x, 'y' => $y];
                [$first, $last] = ($from['x'] < $x || ($from['x'] === $x && $from['y'] < $y)) ? [$from, $to] : [$to, $from];
                $key = $first['x'] . ',' . $first['y'] . '-' . $last['x'] . ',' . $last['y'];
                $segments[$key] = ['id' => $key, 'from' => $from, 'to' => $to];
            }
        }
        return array_values($segments);
    }

    /**
     * The ground's height just beyond one end of a stair: the middle of its edges of that colour ('red' foot of an up
     * stair, 'green' its head), half a square outside the stair. Null when the stair has no edge of that colour.
     * Paired with stairEndHeight in route-walker.mjs.
     */
    public static function stairEndHeight(array $stair, string $colour, callable $terrainAt): ?float
    {
        $edges = self::perimeter($stair['corners'] ?? []);
        if (!$edges) return null;
        $sx = 0.0; $sy = 0.0; $n = 0; $cx = 0.0; $cy = 0.0;
        foreach ($stair['corners'] as $corner) { $cx += (float) $corner['column'] / 4; $cy += (float) $corner['row'] / 4; }
        foreach ($edges as $edge) {
            if (($stair['edgeColors'][$edge['id']] ?? 'barrier') !== $colour) continue;
            $sx += ($edge['from']['x'] + $edge['to']['x']) / 2; $sy += ($edge['from']['y'] + $edge['to']['y']) / 2; $n++;
        }
        if (!$n) return null;
        $x = $sx / $n; $y = $sy / $n; $dx = $x - $cx; $dy = $y - $cy; $length = sqrt($dx * $dx + $dy * $dy);
        if ($length > 1e-9) { $x += $dx / $length * .5; $y += $dy / $length * .5; }
        $height = (float) $terrainAt(['column' => $x - .5, 'row' => $y - .5, 'width' => 1, 'height' => 1]);
        return is_finite($height) ? $height : null;
    }

    private static function inside(array $point, array $edges): bool
    {
        $inside = false;
        foreach ($edges as $edge) {
            $a = $edge['from']; $b = $edge['to'];
            if (($a['y'] > $point['y']) !== ($b['y'] > $point['y'])
                && $point['x'] < ($b['x'] - $a['x']) * ($point['y'] - $a['y']) / ($b['y'] - $a['y']) + $a['x']) $inside = !$inside;
        }
        return $inside;
    }

    public static function crossing(array $path, array $stair, ?string $priorEntry = null, ?array &$passage=null): array
    {
        $passage=[];
        $edges = self::perimeter($stair['corners'] ?? []);
        $result = ['fired' => false, 'entry' => null, 'endsInside' => false];
        if (!$edges || count($path) < 2) return $result;
        $entry = in_array($priorEntry, ['red', 'green', 'barrier'], true) ? $priorEntry
            : (self::inside($path[0], $edges) ? 'barrier' : null);
        $endsInside = self::inside($path[0], $edges);
        for ($i = 1; $i < count($path); $i++) {
            $a = $path[$i - 1]; $b = $path[$i];
            $dx = $b['x'] - $a['x']; $dy = $b['y'] - $a['y'];
            $length = hypot($dx, $dy);
            if ($length < self::EPSILON) continue;
            $hits = [];
            foreach ($edges as $edge) {
                $q = $edge['from']; $r = $edge['to'];
                $ex = $r['x'] - $q['x']; $ey = $r['y'] - $q['y'];
                $denominator = $dx * $ey - $dy * $ex;
                if (abs($denominator) < self::EPSILON) continue;
                $t = (($q['x'] - $a['x']) * $ey - ($q['y'] - $a['y']) * $ex) / $denominator;
                $u = (($q['x'] - $a['x']) * $dy - ($q['y'] - $a['y']) * $dx) / $denominator;
                if ($t < 0 || $t > 1 || $u < 0 || $u >= 1) continue;
                $hits[] = ['t' => $t, 'color' => $stair['edgeColors'][$edge['id']] ?? 'barrier'];
            }
            usort($hits, static fn ($a, $b) => $a['t'] <=> $b['t']);
            foreach ($hits as $hit) {
                $t = $hit['t']; $delta = self::EPSILON / $length;
                $before = self::inside(['x'=>$a['x']+($t-$delta)*$dx, 'y'=>$a['y']+($t-$delta)*$dy], $edges);
                $after = self::inside(['x'=>$a['x']+($t+$delta)*$dx, 'y'=>$a['y']+($t+$delta)*$dy], $edges);
                if ($before === $after) continue; // Tangency, not an entrance/exit.
                // Sandbox: the bottom two squares admit a side entrance.
                if ($hit['color'] === 'barrier' && ((!$before && ($stair['direction'] ?? '') === 'up') || ($before && ($stair['direction'] ?? '') === 'down' && $entry === 'green'))) {
                    $point = ['x'=>$a['x']+$t*$dx, 'y'=>$a['y']+$t*$dy];
                    foreach ($edges as $lowEdge) {
                        if (($stair['edgeColors'][$lowEdge['id']] ?? 'barrier') !== 'red') continue;
                        $lo=$lowEdge['from']; $hi=$lowEdge['to']; $lx=$hi['x']-$lo['x']; $ly=$hi['y']-$lo['y'];
                        $ll=$lx*$lx+$ly*$ly; $u=$ll ? max(0,min(1,(($point['x']-$lo['x'])*$lx+($point['y']-$lo['y'])*$ly)/$ll)) : 0;
                        if (hypot($point['x']-$lo['x']-$u*$lx,$point['y']-$lo['y']-$u*$ly)<=2+self::EPSILON) { $hit['color']='red'; break; }
                    }
                }
                $endsInside = $after;
                if (!$before) {
                    // Don't count a completed prior entrance twice at a shared endpoint.
                    if ($t > self::EPSILON || $entry === null || ($i === 1 && $priorEntry === null)) {
                        $entry = $hit['color'];
                        $passage['enter']=[$i,$t];
                    }
                    continue;
                }
                $up = ($stair['direction'] ?? '') === 'up';
                if (($up && $entry === 'red' && $hit['color'] === 'green')
                    || (!$up && ($stair['direction'] ?? '') === 'down' && $entry === 'green' && $hit['color'] === 'red')) {
                    $passage['exit']=[$i,$t];
                    return ['fired'=>true, 'entry'=>null, 'endsInside'=>false];
                }
                $entry = null;
            }
        }
        return ['fired'=>false, 'entry'=>$endsInside ? $entry : null, 'endsInside'=>$endsInside];
    }

    /** The stairs of one floor. */
    private static function stairsOn(string $levelId, array $mapLevels): array
    {
        if ($levelId === self::BASE) return $mapLevels['baseStairs'] ?? [];
        foreach (($mapLevels['levels'] ?? []) as $level) if (is_array($level) && ($level['id'] ?? null) === $levelId) return $level['stairs'] ?? [];
        return [];
    }

    /**
     * How many squares a stair rises for each square travelled along it: the height between the
     * two floors it joins, over its length from foot (red) to head (green). 0 when that cannot be read.
     */
    public static function stairGrade(array $stair, string $levelId, array $mapLevels): float
    {
        $corners = $stair['corners'] ?? [];
        $axis = null;
        foreach (self::perimeter($corners) as $edge) {
            if (!in_array($stair['edgeColors'][$edge['id']] ?? 'barrier', ['red', 'green'], true)) continue;
            $travel = $edge['from']['y'] === $edge['to']['y'] ? 'row' : 'column';
            if ($axis !== null && $axis !== $travel) return 0.0;
            $axis = $travel;
        }
        if ($axis === null) return 0.0;
        $values = array_map(static fn ($corner) => (float) $corner[$axis], $corners);
        $run = max($values) - min($values);
        $heights = self::elevations($mapLevels);
        $rise = abs(($heights[$stair['linkedLevelId'] ?? ''] ?? 0) - ($heights[$levelId] ?? 0));
        return $run > self::EPSILON ? $rise / $run : 0.0;
    }

    /**
     * True while a creature is being carried by a stair or ramp: it came onto it by the end that
     * belongs to its floor (the foot of a stair going up, the head of one going down) and has not
     * left it. A creature carried by a ramp is standing on it, not falling past it.
     */
    public static function carriedByStair(array $placement, array $mapLevels): bool
    {
        $traversal = $placement['_floorTraversal'] ?? null;
        if (!is_array($traversal) || empty($traversal['stairId'])) return false;
        foreach (self::stairsOn((string) ($placement['levelId'] ?? self::BASE), $mapLevels) as $stair) {
            if (($stair['id'] ?? null) !== $traversal['stairId']) continue;
            $entry = $traversal['entry'] ?? null; $direction = $stair['direction'] ?? '';
            return ($direction === 'up' && $entry === 'red') || ($direction === 'down' && $entry === 'green');
        }
        return false;
    }

    /**
     * The path a token walks a stair by. A stair is crossed by one point of the token, its centre.
     * A token wider than the stair, or standing to one side of it, has its centre on the stair's
     * side line or beyond it, which is neither on the stair nor off it, so it never climbed. Such a
     * token walks the stair with the part of it that is on the stair: across the stair's width the
     * point is moved onto the stair's own squares. A token that fits inside the stair is unchanged.
     */
    public static function stairLane(array $path, array $stair, float $width, float $height): array
    {
        $corners = $stair['corners'] ?? [];
        // The red and green edges lie across the direction of travel; that is the axis to adjust.
        $across = null;
        foreach (self::perimeter($corners) as $edge) {
            if (!in_array($stair['edgeColors'][$edge['id']] ?? 'barrier', ['red', 'green'], true)) continue;
            $axis = $edge['from']['y'] === $edge['to']['y'] ? 'x' : 'y';
            if ($across !== null && $across !== $axis) return $path; // Not a straight stair: leave it alone.
            $across = $axis;
        }
        if ($across === null) return $path;
        $size = $across === 'x' ? $width : $height;
        $values = array_map(static fn ($corner) => (float) $corner[$across === 'x' ? 'column' : 'row'], $corners);
        $min = min($values); $max = max($values);
        foreach ($path as &$point) {
            $start = $point[$across] - $size / 2;
            $lo = max($start, $min); $hi = min($start + $size, $max);
            // At least one whole square of the token lies within the stair's width.
            if ($hi - $lo >= 1 - self::EPSILON) $point[$across] = max($lo + 0.5, min($hi - 0.5, $point[$across]));
        }
        unset($point);
        return $path;
    }

    /** Resizing in a narrow lane keeps the stair the walker actually
     * entered. A stale or unrelated stair must be picked again. */
    public static function resizedStair(array $before,array $after,array $levels): array
    {
        $prior=$before['_floorTraversal']??[];
        $level=$before['levelId']??self::BASE;
        $map=array_column(self::orderedLevels($levels),null,'id');
        $stairs=$level===self::BASE?($levels['baseStairs']??[]):($map[$level]['stairs']??[]);
        foreach($stairs as $s){
            if(($s['id']??null)!==($prior['stairId']??null))continue;
            $signature=static fn($p)=>hash('sha256',json_encode([$level,max(1,(float)($p['width']??1)),max(1,(float)($p['height']??1)),$s]));
            if(($prior['signature']??null)!==$signature($before))break;
            return [...$prior,'signature'=>$signature($after)];
        }
        throw new InvalidArgumentException('The stairs changed. Choose the passage again.');
    }

    /**
     * Check the actual approach and the run beyond the exit separately.
     * The stair carries the token between those events. A long drag may
     * still meet a hole on either side. Do not inherit the starting height
     * when a fall begins at the far landing.
     */
    private static function stairLoss(array $from, array $path, array $passage, ?array $fired,
        array $map, array $surfaces, callable $ground): array
    {
        $w=$from['width']??1; $h=$from['height']??1;
        $points=array_map(static fn($p)=>['column'=>$p['x']-$w/2,'row'=>$p['y']-$h/2],$path);
        $split=static function($hit) use ($points){
            [$i,$t]=$hit;
            $a=$points[$i-1]; $b=$points[$i];
            $at=[];
            foreach(['column','row'] as $key)$at[$key]=$a[$key]+($b[$key]-$a[$key])*$t;
            return [$at,array_slice($points,1,$i-1),array_slice($points,$i)];
        };
        $distance=static function($a,$tail){
            $d=0;
            foreach($tail as $b){
                $d+=max(abs($a['column']-$b['column']),abs($a['row']-$b['row']));
                $a=$b;
            }
            return $d;
        };
        $lost=[];
        if (isset($passage['enter'])&&empty($from['_floorTraversal'])) {
            [$at,$before,$tail]=$split($passage['enter']);
            FloorSupport::walkContact($from,[...$from,...$at],$before,$surfaces,$map,$ground,true,$lost);
            if ($lost) {
                $lost['remaining']+=$distance($at,$tail);
                return $lost;
            }
        }
        if (!$fired||!isset($passage['exit'])) return [];
        [$at,,$tail]=$split($passage['exit']);
        $level=$fired['linkedLevelId'];
        $feet=[...$from,...$at,'levelId'=>$level,'_floorTraversal'=>null,'_supportSurfaceId'=>null];
        $panels=array_values(array_filter($surfaces,static fn($s)=>($s['kind']??'')==='floor'&&empty($s['boxTop'])&&empty($s['templateCube'])));
        $p=FloorSupport::stairLanding($feet,$panels,$map);
        if (!$p) {
            // Empty legacy levels still have their implicit plane. Authored
            // levels with a missing exit square have an actual hole.
            if ($level===self::BASE||FloorSupport::supported($feet,$panels)===null) return [];
            $top=self::elevations($map)[$level]??0;
            $below=FloorSupport::landing($feet,$surfaces,$map,$top,$ground($feet),true);
            if ($top-$below['height']<=FloorSupport::BOX_REACH+self::EPSILON) return [];
            return ['top'=>$top,'bottom'=>$below['height'],'source'=>'@stair:'.$fired['id'],
                    'surfaceId'=>$below['id']??null,'levelId'=>$below['levelId']??self::BASE,'at'=>$feet,
                    'remaining'=>$distance($at,$tail),'leg'=>$passage['exit'][0]-1];
        }
        $feet['_supportSurfaceId']=$p['id'];
        $to=array_pop($tail);
        FloorSupport::walkContact($feet,[...$feet,...$to],$tail,$panels,$map,$ground,true,$lost);
        return $lost;
    }

    /** Derive floor and resumable stair progress from canonical geometry only. */
    public static function move(array $current, array $destination, array $mapLevels, string $kind = 'walk', array $waypoints = [], array $surfaces = [], ?callable $terrainAt = null, ?array &$edge = null): array
    {
        $levelId = (string) ($current['levelId'] ?? self::BASE);
        $levels = self::orderedLevels($mapLevels);
        $byId = array_column($levels, null, 'id');
        $result = ['levelId'=>$levelId, 'traversal'=>null, 'cause'=>null];
        $supportedStair = false;
        $firedStair = null;
        $passage=[];
        $width = max(1, (float) ($current['width'] ?? 1));
        $height = max(1, (float) ($current['height'] ?? 1));
        $path = [];
        // Teleports use the direct stair route only; skipped waypoints are not travelled.
        foreach ([$current, ...($kind === 'teleport' ? [] : $waypoints), $destination] as $point) {
            if (!is_numeric($point['column'] ?? null) || !is_numeric($point['row'] ?? null)) throw new InvalidArgumentException('Movement path requires numeric coordinates.');
            $x = (float) $point['column']; $y = (float) $point['row'];
            if (!is_finite($x) || !is_finite($y) || $x < 0 || $y < 0 || $x > 100000 || $y > 100000) throw new InvalidArgumentException('Movement path coordinates are out of range.');
            $path[] = ['x'=>$x+$width/2, 'y'=>$y+$height/2];
        }
        if (count($path) > 258) throw new InvalidArgumentException('Movement path has too many waypoints.');
        if (self::isAirborne($current)) return $result;
        $retained=FloorSupport::retained([...$current,...$destination],$surfaces,$mapLevels);
        if($retained&&($retained['kind']??'roof')!=='floor')return $result;
        // A stair or ramp carries a creature that is pushed, pulled or slid along it, the same as one
        // that walks it: it stays on the ramp, changes height with it, and changes floor at its end.
        // A ramp too steep to be a slope carries walkers only; shoved along it, a creature falls.
        if (in_array($kind, ['walk','shift','teleport','forced'], true) && ($byId[$levelId]['hidden'] ?? false) !== true) {
            $stairs = $levelId === self::BASE ? ($mapLevels['baseStairs'] ?? []) : ($byId[$levelId]['stairs'] ?? []);
            foreach ($stairs as $stair) {
                $target = $stair['linkedLevelId'] ?? '';
                if (!isset($byId[$target]) || $target === $levelId || ($byId[$target]['hidden'] ?? false) === true) continue;
                if ($kind === 'forced' && self::stairGrade($stair, $levelId, $mapLevels) >= self::CLIMB_GRADE - self::EPSILON) continue;
                $signature = hash('sha256', json_encode([$levelId, $width, $height, $stair]));
                $prior = $current['_floorTraversal'] ?? [];
                $crossing = self::crossing(self::stairLane($path, $stair, $width, $height), $stair, ($prior['signature'] ?? '') === $signature ? ($prior['entry'] ?? null) : null,$passage);
                if ($crossing['fired']) { $result['levelId']=$target; $result['cause']='stairs'; $firedStair=$stair; break; }
                if ($crossing['endsInside']) {
                    $result['traversal']=['stairId'=>$stair['id'], 'signature'=>$signature, 'entry'=>$crossing['entry']];
                    $supportedStair = (($stair['direction'] ?? '') === 'down' && $crossing['entry'] === 'green') || (($stair['direction'] ?? '') === 'up' && $crossing['entry'] === 'red');
                    break;
                }
            }
        }
        // A walker on a floor plate level with the ground at a ground stair's foot steps off onto that ground and up the
        // stair in the same move (Medpilis: the great hall's floor over the chapel and the hall's stairs beside it).
        // Its own floor has no stair there; the ground's is the one it would take a step later. Brandon, October 16,
        // 2026, on code rather than map faults. Paired with commandSurfaceEnding in route-walker.mjs.
        if ($result['cause'] === null && $result['traversal'] === null && $levelId !== self::BASE && $terrainAt !== null && in_array($kind, ['walk','shift'], true)) {
            $plate = FloorSupport::retained($current, $surfaces, $mapLevels);
            if ($plate && ($plate['kind'] ?? 'roof') === 'floor') {
                foreach (($mapLevels['baseStairs'] ?? []) as $stair) {
                    $target = $stair['linkedLevelId'] ?? '';
                    if (!isset($byId[$target]) || $target === self::BASE || ($byId[$target]['hidden'] ?? false) === true) continue;
                    $foot = self::stairEndHeight($stair, ($stair['direction'] ?? 'up') === 'down' ? 'green' : 'red', $terrainAt);
                    if ($foot === null || abs($foot - (float) ($plate['height'] ?? 0)) > .55) continue;
                    $crossing = self::crossing(self::stairLane($path, $stair, $width, $height), $stair, null,$passage);
                    if ($crossing['fired']) { $result['levelId']=$target; $result['cause']='stairs'; $firedStair=$stair; break; }
                    if ($crossing['endsInside']) {
                        $result['levelId']=self::BASE;
                        $result['traversal']=['stairId'=>$stair['id'], 'signature'=>hash('sha256', json_encode([self::BASE, $width, $height, $stair])), 'entry'=>$crossing['entry']];
                        $supportedStair = (($stair['direction'] ?? '') === 'down' && $crossing['entry'] === 'green') || (($stair['direction'] ?? '') === 'up' && $crossing['entry'] === 'red');
                        break;
                    }
                }
            }
        }
        if ($edge===[] && $terrainAt && $surfaces && ($firedStair || $supportedStair)) {
            $edge=self::stairLoss($current,$path,$passage,$firedStair,$mapLevels,$surfaces,$terrainAt);
            if ($edge) return $result;
        }
        // Leaving through the entry returns a walker to the original floor.
        // Record a real supporting plate there, just as for a full crossing.
        if ($result['cause']===null && $result['traversal']===null && in_array($kind,['walk','shift'],true)
            && self::carriedByStair($current,$mapLevels)) {
            $contact=FloorSupport::stairLanding([...$current,...$destination,'levelId'=>$levelId],$surfaces,$mapLevels);
            if ($contact) return [...$result,'cause'=>'surface','supportSurfaceId'=>$contact['id']];
        }
        if($result['cause']==='stairs'){
            $p=[...$current,...$destination,'levelId'=>$result['levelId']];
            $contact=FloorSupport::stairLanding($p,$surfaces,$mapLevels);
            if($contact){$result['supportSurfaceId']=$contact['id']??null;return $result;}
            // Down a stair to the ground and on: a floor plate level with the stair's foot, where the walk ends, is
            // stood on; the walker does not drop through it to whatever is under it (Medpilis: down from the gallery
            // onto the hall floor over the chapel). Paired with commandSurfaceEnding in route-walker.mjs.
            if($result['levelId']===self::BASE&&$firedStair!==null&&$terrainAt!==null){
                $exit=self::stairEndHeight($firedStair,($firedStair['direction']??'up')==='down'?'red':'green',$terrainAt);
                $levels=array_column(self::orderedLevels($mapLevels),null,'id');$best=null;
                if($exit!==null)foreach($surfaces as $s){
                    if(($s['kind']??'')!=='floor'||!empty($s['boxTop'])||!empty($s['templateCube'])||!isset($levels[$s['levelId']??''])||($levels[$s['levelId']]['hidden']??false)===true)continue;
                    if(abs((float)$s['height']-$exit)>.55||!FloorSupport::intersects($p,$s,$levels[$s['levelId']]['cutouts']??[]))continue;
                    if(!$best||abs((float)$s['height']-$exit)<abs((float)$best['height']-$exit))$best=$s;
                }
                if($best)return ['levelId'=>$best['levelId'],'traversal'=>null,'cause'=>'stairs','supportSurfaceId'=>$best['id']??null];
            }
        }
        if($terrainAt!==null && $surfaces && $kind!=='teleport' && !$supportedStair && $result['traversal']===null && $result['cause']!=='stairs'){
            $contact=FloorSupport::walkContact($current,[...$current,...$destination],$waypoints,$surfaces,$mapLevels,$terrainAt,true,$edge);
             $contact??=FloorSupport::cubeStepDown($current,[...$current,...$destination],$surfaces,$mapLevels);
            if($contact){
                $prior=FloorSupport::retained($current,$surfaces,$mapLevels);
                $cause=$prior&&!empty($prior['templateCube'])&&$prior['height']-$contact['height']>=2-1e-7?'fall':'surface';
                return ['levelId'=>$contact['levelId'],'traversal'=>null,'cause'=>$cause,'supportSurfaceId'=>$contact['id']??null];
            }
        }
        $fall = $supportedStair ? null : self::fallingDestination([...$current, ...$destination, 'levelId'=>$result['levelId']], $mapLevels, $surfaces);
        if ($fall !== null) { $result['levelId']=$fall; $result['cause']='fall'; $result['traversal']=null; }

        // Reacquire contact at the accepted endpoint. Do not infer an elevated
        // intermediate route that wall/stair authority has not validated.
        if($terrainAt!==null && $surfaces && $result['levelId']===self::BASE && !$supportedStair && $result['traversal']===null && $result['cause']!=='stairs'){
            $p=[...$current,...$destination];
            $contact=FloorSupport::terrainContact($p,$surfaces,$mapLevels,$terrainAt($p));
            if($contact){$result['levelId']=$contact['levelId'];$result['cause']='surface';$result['supportSurfaceId']=$contact['id']??null;}
        }
        return $result;
    }
}
