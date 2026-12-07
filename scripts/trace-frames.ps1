# Traces the owner's three studio reference photos into SVG silhouettes for the
# build lab's frame bodies (src/components/anim/rig.tsx).
#
# The photos are dark-studio side profiles, so the subject is simply "anything
# brighter than the background". The pipeline per image:
#   1. downscale to a working width (bicubic, via System.Drawing)
#   2. threshold -> binary mask; optionally trim rows above TopPad (the moped's
#      bar tips would push it off the rig canvas - the rig draws bars over it)
#   3. keep every 4-connected component above a floor fraction of the largest,
#      so a wheel the threshold separated from the frame is not dropped
#   4. walk each component's outer boundary (Moore-neighbour tracing)
#   5. simplify each polygon (iterative Douglas-Peucker)
#   6. measure the alignment anchors: ground row, tire contact patches -> axle x,
#      wheel radii from the axle columns
#   7. emit one multi-subpath SVG path plus a final transform into rig space
#
# Rig space is 320x200 with the rear axle at x=86 and the front at x=244, so the
# horizontal scale is set by the photo's own wheelbase; the vertical scale is
# the same, capped so the silhouette never leaves the canvas. The result is the
# photo's shape, uniformly scaled, sitting on the wheels the reader picked.
#
# Output: src/components/anim/traces.ts. Run from the repo root:
#   powershell -File scripts\trace-frames.ps1            # write traces.ts
#   powershell -File scripts\trace-frames.ps1 -Diag       # ASCII of each mask
# Reference photos live in scripts/reference-frames/ - the owner's own images,
# kept with the generator so the trace is reproducible.

param(
  [int]$WorkW = 320,
  [double]$SimplifyEps = 1.35,
  [switch]$Diag,
  [int]$DiagCols = 110,
  [double]$MaxRigHeight = 172,
  # Trace only the named body (moto | fat-tire | moped). Empty = all three.
  [string]$Only = ""
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

# Per-image recipe. Axle positions are MEASURED, not guessed: the script finds
# the ground row, then the tire contact patches on it.
#   mode      -> "bright": dark studio, the subject is brighter than the cutoff.
#                "dark": white studio, the subject is *dimmer* than the cutoff.
#   threshold -> luminance cutoff for whichever mode is set
#   topPad     -> trace-space rows trimmed off the top before tracing
$images = @(
  @{ key = "moto";     file = "emoto-reference.png";   mode = "bright"; threshold = 40;  topPad = 0 }
  @{ key = "fat-tire"; file = "fat-reference.png";     mode = "dark";  threshold = 216; topPad = 0 }
  @{ key = "moped";    file = "minibike-reference.png"; mode = "dark"; threshold = 216; topPad = 0; rearX = 64; frontX = 269 }
  @{ key = "full-sus"; file = "fullsus-reference.png"; mode = "dark";  threshold = 216; topPad = 0; rearX = 64; frontX = 233 }
)

function Get-Mask {
  param($Path, $Width, $Threshold, $TopPad, [string]$Mode)
  $img = [System.Drawing.Image]::FromFile($Path)
  $height = [Math]::Max(1, [int][Math]::Round($img.Height / $img.Width * $Width))
  $bmp = New-Object System.Drawing.Bitmap($Width, $height)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.DrawImage($img, 0, 0, $Width, $height)
  $g.Dispose()
  $img.Dispose()
  $mask = New-Object 'bool[,]' $Width, $height
  for ($y = 0; $y -lt $height; $y++) {
    for ($x = 0; $x -lt $Width; $x++) {
      $c = $bmp.GetPixel($x, $y)
      $lum = 0.299 * $c.R + 0.587 * $c.G + 0.114 * $c.B
      $lit = if ($Mode -eq "dark") { $lum -lt $Threshold } else { $lum -gt $Threshold }
      $mask[$x, $y] = $lit -and ($y -ge $TopPad)
    }
  }
  $bmp.Dispose()
  return @{ mask = $mask; w = $Width; h = $height }
}

function Get-Holes {
  # Enclosed background: unmasked regions that a flood fill from the image
  # border cannot reach. These are the gaps that make a silhouette read - between
  # fork stanchions, under the bars, through a linkage - and they are emitted as
  # extra subpaths so `fill-rule: evenodd` punches them open. Returns the
  # largest few, skipping specks.
  param($Mask, $W, $H, [int]$MinCells = 120, [int]$MaxHoles = 12)
  $seen = New-Object 'bool[,]' $W, $H
  $stack = New-Object System.Collections.Stack
  for ($x = 0; $x -lt $W; $x++) {
    if (-not $Mask[$x, 0]) { $stack.Push(@{ x = $x; y = 0 }); $seen[$x, 0] = $true }
    if (-not $Mask[$x, ($H - 1)]) { $stack.Push(@{ x = $x; y = ($H - 1) }); $seen[$x, ($H - 1)] = $true }
  }
  for ($y = 0; $y -lt $H; $y++) {
    if (-not $Mask[0, $y]) { $stack.Push(@{ x = 0; y = $y }); $seen[0, $y] = $true }
    if (-not $Mask[($W - 1), $y]) { $stack.Push(@{ x = ($W - 1); y = $y }); $seen[($W - 1), $y] = $true }
  }
  while ($stack.Count -gt 0) {
    $p = $stack.Pop()
    foreach ($d in @(@(-1, 0), @(1, 0), @(0, -1), @(0, 1))) {
      $nx = $p.x + $d[0]; $ny = $p.y + $d[1]
      if ($nx -lt 0 -or $ny -lt 0 -or $nx -ge $W -or $ny -ge $H) { continue }
      if (-not $Mask[$nx, $ny] -and -not $seen[$nx, $ny]) {
        $seen[$nx, $ny] = $true
        $stack.Push(@{ x = $nx; y = $ny })
      }
    }
  }
  # remaining unmasked, unseen cells are enclosed holes: collect as components
  $holes = New-Object System.Collections.Generic.List[object]
  for ($y = 0; $y -lt $H; $y++) {
    for ($x = 0; $x -lt $W; $x++) {
      if ($Mask[$x, $y] -or $seen[$x, $y]) { continue }
      $stack2 = New-Object System.Collections.Stack
      $stack2.Push(@{ x = $x; y = $y })
      $seen[$x, $y] = $true
      $cells = New-Object System.Collections.Generic.List[object]
      while ($stack2.Count -gt 0) {
        $p = $stack2.Pop()
        $cells.Add($p)
        foreach ($d in @(@(-1, 0), @(1, 0), @(0, -1), @(0, 1))) {
          $nx = $p.x + $d[0]; $ny = $p.y + $d[1]
          if ($nx -lt 0 -or $ny -lt 0 -or $nx -ge $W -or $ny -ge $H) { continue }
          if (-not $Mask[$nx, $ny] -and -not $seen[$nx, $ny]) {
            $seen[$nx, $ny] = $true
            $stack2.Push(@{ x = $nx; y = $ny })
          }
        }
      }
      if ($cells.Count -ge $MinCells) { $holes.Add($cells) }
    }
  }
  return @($holes | Sort-Object -Property Count -Descending | Select-Object -First $MaxHoles)
}

function Get-Components {
  # Every 4-connected component at or above a floor fraction of the largest, so a
  # wheel that the threshold has separated from the frame is not silently dropped.
  # The rig masks the wheel regions out at runtime anyway; what matters is that the
  # frame, the bars and any separated bodywork all survive into the trace.
  param($Mask, $W, $H, [double]$Floor = 0.006)
  $seen = New-Object 'bool[,]' $W, $H
  $comps = New-Object System.Collections.Generic.List[object]
  for ($y = 0; $y -lt $H; $y++) {
    for ($x = 0; $x -lt $W; $x++) {
      if (-not $Mask[$x, $y] -or $seen[$x, $y]) { continue }
      $stack = New-Object System.Collections.Stack
      $stack.Push(@{ x = $x; y = $y })
      $seen[$x, $y] = $true
      $cells = New-Object System.Collections.Generic.List[object]
      while ($stack.Count -gt 0) {
        $p = $stack.Pop()
        $cells.Add($p)
        foreach ($d in @(@(-1, 0), @(1, 0), @(0, -1), @(0, 1))) {
          $nx = $p.x + $d[0]; $ny = $p.y + $d[1]
          if ($nx -lt 0 -or $ny -lt 0 -or $nx -ge $W -or $ny -ge $H) { continue }
          if ($Mask[$nx, $ny] -and -not $seen[$nx, $ny]) {
            $seen[$nx, $ny] = $true
            $stack.Push(@{ x = $nx; y = $ny })
          }
        }
      }
      $comps.Add($cells)
    }
  }
  # floor of the largest component: an absolute minimum as well as a fraction,
  # so the speckle a white studio background throws at a threshold cannot
  # survive as thousands of "components" in a photo whose subject is fragmented
  $max = 0
  foreach ($c in $comps) { if ($c.Count -gt $max) { $max = $c.Count } }
  $kept = @($comps | Where-Object { $_.Count -ge [Math]::Max(300, [int]($max * $Floor)) })
  Write-Host ("  components: {0} raw, largest {1} cells, kept {2}" -f $comps.Count, $max, $kept.Count)
  return $kept
}

function Trace-Contour {
  # Moore-neighbour boundary walk. Returns the outer contour of the component.
  param($Cells, $W, $H)
  $set = New-Object 'bool[,]' $W, $H
  foreach ($c in $Cells) { $set[$c.x, $c.y] = $true }

  $start = $null
  :outer for ($y = 0; $y -lt $H; $y++) {
    for ($x = 0; $x -lt $W; $x++) {
      if ($set[$x, $y]) { $start = @{ x = $x; y = $y }; break outer }
    }
  }
  if (-not $start) { return @() }

  $dirs = @(
    @{ dx = -1; dy = 0 }, @{ dx = -1; dy = -1 }, @{ dx = 0; dy = -1 }, @{ dx = 1; dy = -1 },
    @{ dx = 1; dy = 0 },  @{ dx = 1; dy = 1 },   @{ dx = 0; dy = 1 },  @{ dx = -1; dy = 1 }
  )
  $contour = New-Object System.Collections.Generic.List[object]
  $cur = $start
  $prevDir = 7
  do {
    $contour.Add($cur)
    $found = $false
    $d = ($prevDir + 1) % 8
    for ($i = 0; $i -lt 8; $i++) {
      $n = @{ x = $cur.x + $dirs[$d].dx; y = $cur.y + $dirs[$d].dy }
      if ($n.x -ge 0 -and $n.y -ge 0 -and $n.x -lt $W -and $n.y -lt $H -and $set[$n.x, $n.y]) {
        $cur = $n
        $prevDir = ($d + 4) % 8
        $found = $true
        break
      }
      $d = ($d + 1) % 8
    }
    if (-not $found) { break }
  } while (-not ($cur.x -eq $start.x -and $cur.y -eq $start.y))
  return $contour
}

function Simplify-Polygon {
  # Iterative Douglas-Peucker over the closed contour.
  param($Pts, $Eps)
  if ($Pts.Count -lt 3) { return $Pts }
  $keep = New-Object 'bool[]' $Pts.Count
  $keep[0] = $true; $keep[$Pts.Count - 1] = $true
  $stack = New-Object System.Collections.Stack
  $stack.Push(@{ lo = 0; hi = $Pts.Count - 1 })
  while ($stack.Count -gt 0) {
    $r = $stack.Pop()
    $lo = $r.lo; $hi = $r.hi
    if ($hi -le ($lo + 1)) { continue }
    $ax = $Pts[$lo].x; $ay = $Pts[$lo].y
    $bx = $Pts[$hi].x; $by = $Pts[$hi].y
    $dx = $bx - $ax; $dy = $by - $ay
    $len2 = $dx * $dx + $dy * $dy
    $bestD = -1.0; $bestI = -1
    for ($i = $lo + 1; $i -lt $hi; $i++) {
      if ($len2 -eq 0) {
        $d = [Math]::Sqrt([Math]::Pow($Pts[$i].x - $ax, 2) + [Math]::Pow($Pts[$i].y - $ay, 2))
      } else {
        $t = (($Pts[$i].x - $ax) * $dx + ($Pts[$i].y - $ay) * $dy) / $len2
        $t = [Math]::Max(0.0, [Math]::Min(1.0, $t))
        $px = $ax + $t * $dx; $py = $ay + $t * $dy
        $d = [Math]::Sqrt([Math]::Pow($Pts[$i].x - $px, 2) + [Math]::Pow($Pts[$i].y - $py, 2))
      }
      if ($d -gt $bestD) { $bestD = $d; $bestI = $i }
    }
    if ($bestD -gt $Eps) {
      $keep[$bestI] = $true
      $stack.Push(@{ lo = $lo; hi = $bestI })
      $stack.Push(@{ lo = $bestI; hi = $hi })
    }
  }
  $out = New-Object System.Collections.Generic.List[object]
  for ($i = 0; $i -lt $Pts.Count; $i++) { if ($keep[$i]) { $out.Add($Pts[$i]) } }
  return $out
}

function Measure-Anchors {
  # Ground row, tire contact patches -> axle x positions, wheel radii.
  param($Set, $W, $H, [int]$ManualRear = -1, [int]$ManualFront = -1)
  $ground = 0
  for ($y = 0; $y -lt $H; $y++) {
    for ($x = 0; $x -lt $W; $x++) { if ($Set[$x, $y] -and $y -gt $ground) { $ground = $y } }
  }
  # bottom edge per column
  $bottom = New-Object 'int[]' $W
  for ($x = 0; $x -lt $W; $x++) {
    $bottom[$x] = -1
    for ($y = $H - 1; $y -ge 0; $y--) { if ($Set[$x, $y]) { $bottom[$x] = $y; break } }
  }
  # contact runs: columns whose bottom edge sits near the ground. The window
  # widens until the two extreme runs are a plausible wheelbase apart - a bright
  # spoke can split one contact patch into two runs, and a faint tire (the moped
  # reference is a ghost render) can bottom out shy of the other wheel's line.
  # A config override (an axle the photo cannot show, e.g. a wheel cropped out
  # of frame) skips the search and uses the given trace-px x directly.
  $runs = $null
  $rearX = -1; $frontX = -1
  if ($ManualRear -ge 0 -and $ManualFront -ge 0) {
    $rearX = $ManualRear
    $frontX = $ManualFront
    Write-Host ("  ground={0}, manual axles: rear {1}, front {2}" -f $ground, $rearX, $frontX)
  }
  foreach ($window in @(5, 12, 20, 28, 40)) {
    $found = New-Object System.Collections.Generic.List[object]
    $x0 = -1
    for ($x = 0; $x -le $W; $x++) {
      $touch = ($x -lt $W) -and ($bottom[$x] -ge 0) -and ($bottom[$x] -ge $ground - $window)
      if ($touch -and $x0 -lt 0) { $x0 = $x }
      if (-not $touch -and $x0 -ge 0) {
        if ($x - $x0 -ge 6) { $found.Add(@{ from = $x0; to = $x - 1 }) }
        $x0 = -1
      }
    }
    if ($found.Count -lt 2) { continue }
    $rX = [int](($found[0].from + $found[0].to) / 2)
    $fX = [int](($found[$found.Count - 1].from + $found[$found.Count - 1].to) / 2)
    if ($fX - $rX -ge 150) { $runs = $found; $rearX = $rX; $frontX = $fX; break }
  }
  if ($rearX -lt 0) {
    Write-Host "  window ladder exhausted; ground=$ground; bottom profile (every 8th col):"
    $prof = ""
    for ($x = 0; $x -lt $W; $x += 8) { $prof += if ($bottom[$x] -lt 0) { "." } elseif ($bottom[$x] -ge $ground - 40) { "#" } else { " " } }
    Write-Host "  $prof"
    throw "no plausible pair of tire contact patches found"
  }
  Write-Host ("  ground={0}, contact runs: {1}" -f $ground, (($runs | ForEach-Object { "{0}-{1}" -f $_.from, $_.to }) -join "  "))
  if ($null -ne $runs) {
    $rearX = [int](($runs[0].from + $runs[0].to) / 2)
    $frontRun = $runs[$runs.Count - 1]
    $frontX = [int](($frontRun.from + $frontRun.to) / 2)
  }

  # wheel radius at an axle column: iterate to the top of the tire only
  function Get-WheelR([int]$ax, [int]$gy) {
    $r = 40.0
    for ($i = 0; $i -lt 4; $i++) {
      $top = $gy
      $lo = [Math]::Max(0, [int]($gy - 2 * $r - 4))
      for ($y = $lo; $y -le $gy; $y++) {
        if ($Set[$ax, $y]) { $top = $y; break }
      }
      $r = ($gy - $top) / 2.0
    }
    return [Math]::Max(20.0, $r)
  }
  $rearR = Get-WheelR $rearX $ground
  $frontR = Get-WheelR $frontX $ground
  return @{ ground = $ground; rearX = $rearX; frontX = $frontX; rearR = [int]$rearR; frontR = [int]$frontR; runs = $runs.Count }
}

$results = @{}
foreach ($img in ($images | Where-Object { $Only -eq "" -or $_.key -eq $Only })) {
  $path = Join-Path $PSScriptRoot ("reference-frames/" + $img.file)
  $m = Get-Mask -Path $path -Width $WorkW -Threshold $img.threshold -TopPad $img.topPad -Mode $img.mode
  $comps = Get-Components -Mask $m.mask -W $m.w -H $m.h
  $holes = Get-Holes -Mask $m.mask -W $m.w -H $m.h

  $set = New-Object 'bool[,]' $m.w, $m.h
  foreach ($cells in $comps) { foreach ($c in $cells) { $set[$c.x, $c.y] = $true } }

  if ($Diag) {
    $rows = [int][Math]::Round($m.h / $m.w * $DiagCols * 0.5)
    Write-Host ("=== {0}: {1} components, {2} cols ===" -f $img.key, $comps.Count, $DiagCols)
    for ($y = 0; $y -lt $rows; $y++) {
      $sy = [int][Math]::Floor($y / $rows * $m.h)
      $line = ""
      for ($x = 0; $x -lt $DiagCols; $x++) {
        $sx = [Math]::Min($m.w - 1, [int][Math]::Floor($x / $DiagCols * $m.w))
        $any = $false
        for ($yy = $sy; $yy -lt [Math]::Min($m.h, $sy + [Math]::Ceiling($m.h / $rows)); $yy++) {
          if ($set[$sx, $yy]) { $any = $true; break }
        }
        $line += if ($any) { "#" } else { " " }
      }
      Write-Host ("{0,3} {1}" -f $sy, $line)
    }
    continue
  }

  $mr = if ($null -ne $img.rearX) { [int]$img.rearX } else { -1 }
  $mf = if ($null -ne $img.frontX) { [int]$img.frontX } else { -1 }
  $anchors = Measure-Anchors -Set $set -W $m.w -H $m.h -ManualRear $mr -ManualFront $mf

  # one closed subpath per component, plus one per enclosed gap, joined into a
  # single multi-subpath `d` - the gaps read as holes under fill-rule evenodd
  $subpaths = @()
  $allPts = 0
  $topRow = $m.h
  foreach ($cells in $comps) {
    $contour = Trace-Contour -Cells $cells -W $m.w -H $m.h
    if ($contour.Count -lt 3) { continue }
    foreach ($p in $contour) { if ($p.y -lt $topRow) { $topRow = $p.y } }
    $pts = Simplify-Polygon -Pts $contour -Eps $SimplifyEps
    $allPts += $pts.Count
    $subpaths += ((($pts | ForEach-Object { "{0:N1} {1:N1}" -f [double]$_.x, [double]$_.y }) -join " L ") -replace "^", "M ") + " Z"
  }
  foreach ($cells in $holes) {
    $contour = Trace-Contour -Cells $cells -W $m.w -H $m.h
    if ($contour.Count -lt 3) { continue }
    $pts = Simplify-Polygon -Pts $contour -Eps $SimplifyEps
    $allPts += $pts.Count
    $subpaths += ((($pts | ForEach-Object { "{0:N1} {1:N1}" -f [double]$_.x, [double]$_.y }) -join " L ") -replace "^", "M ") + " Z"
  }
  $d = $subpaths -join " "

  # Fit into rig space: rear axle x=86, front axle x=244, ground line y=182.
  $wb = $anchors.frontX - $anchors.rearX
  $sx = 158.0 / $wb
  $heightPx = [Math]::Max(40, $anchors.ground - $topRow)
  $sy = [Math]::Max(0.2, [Math]::Min($sx, $MaxRigHeight / $heightPx))
  $tx = 86.0 - $anchors.rearX * $sx
  $ty = 182.0 - $anchors.ground * $sy

  $results[$img.key] = @{
    d      = $d
    pts    = $allPts
    comps  = $comps.Count
    sx     = [Math]::Round($sx, 5)
    sy     = [Math]::Round($sy, 5)
    tx     = [Math]::Round($tx, 2)
    ty     = [Math]::Round($ty, 2)
    rearR  = $anchors.rearR
    frontR = $anchors.frontR
  }
  Write-Host ("[{0}] {1} comps, {2} pts, wb {3}px, scale {4:N3}/{5:N3}, rearR {6}px, frontR {7}px, contacts {8}" -f `
    $img.key, $comps.Count, $allPts, $wb, $sx, $sy, $anchors.rearR, $anchors.frontR, $anchors.runs)
}

if ($Diag) {
  Write-Host ""
  Write-Host "diag only - no file written"
  exit 0
}

# Emit traces.ts with final transforms - rig.tsx applies them verbatim.
$ts = @()
$ts += "/**"
$ts += " * Frame silhouettes traced from the owner's studio reference photos by"
$ts += " * scripts/trace-frames.ps1. Do not edit by hand: re-run the script."
$ts += " *"
$ts += " * Each `d` is the photo's outline (threshold, components, Moore-walk,"
$ts += " * Douglas-Peucker) in trace-pixel space; the transform next to it maps that"
$ts += " * space onto the rig: the rear axle onto x=86, the front onto x=244, the"
$ts += " * tire contact line onto the ground. The wheels the rig draws are the ones"
$ts += " * the reader picked, so rig.tsx masks the two wheel regions out of the"
$ts += " * silhouette at runtime - archCut is the largest radius that mask must"
$ts += " * clear, scaled into rig units."
$ts += " */"
$ts += "export interface FrameTrace {"
$ts += "  /** Multi-subpath outline, closed, trace pixel space. */"
$ts += "  d: string;"
$ts += "  /** Rigid-ish mapping into rig space: X = sx*p.x + tx, Y = sy*p.y + ty. */"
$ts += "  sx: number;"
$ts += "  sy: number;"
$ts += "  tx: number;"
$ts += "  ty: number;"
$ts += "  /** Rear and front wheel radii in rig units: the arch-cut floor. */"
$ts += "  rearR: number;"
$ts += "  frontR: number;"
$ts += "}"
$ts += ""
$ts += "export const TRACES: Record<`"moto`" | `"fat-tire`" | `"moped`" | `"full-sus`", FrameTrace> = {"
$emitOrder = @("moto", "fat-tire", "moped", "full-sus") | Where-Object { $Only -eq "" -or $_ -eq $Only }
foreach ($key in $emitOrder) {
  $r = $results[$key]
  $ts += ("  `"{0}`": {{" -f $key)
  $ts += ("    d: `"{0}`"," -f $r.d)
  $ts += ("    sx: {0}, sy: {1}, tx: {2}, ty: {3}," -f $r.sx, $r.sy, $r.tx, $r.ty)
  $ts += ("    rearR: {0:N1}, frontR: {1:N1}," -f ($r.rearR * $r.sx), ($r.frontR * $r.sx))
  $ts += "  },"
}
$ts += "};"
$outPath = Join-Path (Split-Path -Parent $PSScriptRoot) "src\components\anim\traces.ts"
[System.IO.File]::WriteAllLines($outPath, $ts)
Write-Host ""
Write-Host ("wrote {0}" -f $outPath)
