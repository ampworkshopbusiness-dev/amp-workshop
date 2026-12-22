# Amp City road plan v2b — notes (proposal, not deployed)

> **Out of date.** The highways in this plan were removed and the city was rebuilt on a 20 x 20 block grid. The plan
> picture, `export_plan.mjs`, `build_road_plan.py`, `overlay_road_plan.py`, `road_plan_panel.py` and
> `check_crossings.mjs` describe the old map and no longer run. `check_layout.mjs` checks the current one.

Deliverable: `docs/city-road-plan.png` (3400 x 2650 px). Owner approval is required before this layout is deployed.

## Footprint and scale

- **15 x 15 tiles of 64 m = 960 m x 960 m.** Tile = one 64 m block. Street grid: 15 lines each way from -448 m to +448 m (14 x 14 blocks = 196 tiles).
- Playable limit ±460 m; tall perimeter fence at **±464 m**. Non-playable backdrop blocks, trees and skyline sit behind the fence (visible band to ±560 m on the map, about ±800 m in game).
- Freeway deck heights: **The Belt 10.5 m**, **I-64 Crosstown 15.5 m** (bridges over the Belt at x = ±256), both easing to grade at the perimeter. Hills: Foothills NW +5.0 m, Southbank SE +3.5 m, maximum grade 5%.

## What changed after the first map review

1. **Jump Yard — 3 x 3 tiles (192 x 192 m)**, blocks (5..7, 8..10): `JUMP_YARD = { x1: -128, z1: 64, x2: 64, z2: 256 }`. One dirt lot, five landing/launch mounds, and six sand launch ramps in `RAMPS` (heights 4.2 / 3.4 / 3.0 / 2.2 / 2.0 / 1.8 m; lengths 18–34 m). The 12 internal grid edges are closed, so the yard is one open superblock. Gate on the north edge street at (-32, 64); spawn moved beside it to (16, 64), facing west.
2. **Foothills Raceway — 3 x 2 tiles (192 x 128 m)**, blocks (0..2, 3..4): `RACETRACK = { x: -352, z: -192, rx: 80, rz: 47, halfW: 6.5, entrance: { x: -320, z: -128 } }`. Oval 160 x 94 m with infield grandstand and pit-garage parcels plus an infield collider (`-352, -192`, hx 54, hz 22) so riders stay on the oval. 64-point `RACETRACK_PATH`. Seven internal street edges closed.
3. **Less 1 x 1 grid.**
   - **Superblocks** (closed grid segments): Southbank 2x3 (blocks 8..9, 11..13), Works 2x1 (11..12, 11), Market 2x1 (8..9, 8), Eastgate 2x1 (12..13, 8), Northside 1x2 (10, 1..2), Westgate 1x2 (1, 7..8). 31 edges closed in total (`CLOSED_STREETS`). Each merged group is planned once at its root block (`superblockAt`, `allSuperblocks`); non-root blocks return a fragment with no parcels/trees/parked cars and a copy of the root colliders.
   - **Long straight:** closing z = 320 and z = 384 between x = 64 and x = 192 leaves x = 64 and x = 192 running 3 blocks (z = 256..448) with no cross street.
   - **Long sweeping curve:** `maple-crescent` in `CURVED_ROADS` — radius 320 m arc from (128, -448) to (448, -128), concentric with the Belt NE corner, cutting across NE blocks.
   - **Diagonal boulevard:** `southbank-diagonal` in `STRAIGHT_ROADS` — (-448, 192) to (-128, 448), width 11 m, cutting across SW blocks at grade.
   - New intersection shape: closed streets disappear from `baseSurface`/`collidesAt`; buildings and plaza trees fill the superblocks.
4. **Racetrack ramps:** `r-racetrack-on` moved to start at the raceway gate (-320, -128) and merge into `belt-ccw-outer` at (-261.6, -32); new `r-raceway-off` leaves `belt-cw-outer` at (-250.4, -64) and lands at the same gate. Ramp count: 13 surface ramps + 8 interchange links = 21.
5. **Stadium** moved from (-352, 288) to **(-352, 352)** so the Southbank Diagonal clears it.

## Freeway / ramp directory (R1–R13 on the map)

| Code | Ramp | Type | Joins / leaves | Surface end | Destination |
| --- | --- | --- | --- | --- | --- |
| R1 | Maple Heights On | ON | belt-ccw-outer | (192, -320) | Maple Heights / Northside |
| R2 | Campus Off | OFF | belt-ccw-outer | (-192, -320) | Campus / Northside |
| R3 | Downtown East On | ON | belt-cw-outer | (192, -192) | Downtown |
| R4 | Eastside Off | OFF | belt-cw-outer | (192, 192) | Market / Hospital / Works |
| R5 | Raceway Off | OFF | belt-cw-outer | (-320, -128) | Foothills Raceway |
| R6 | Racetrack On | ON | belt-ccw-outer | (-320, -128) | Foothills / Raceway |
| R7 | Foothills Off | OFF | belt-ccw-outer | (-320, 192) | Foothills / Campus |
| R8 | Stadium On | ON | belt-cw-outer | (192, 192) | Stadium Quarter |
| R9 | Southbank Off | OFF | belt-cw-outer | (-128, 192) | Southbank / Jump Yard |
| R10 | West End Exit | OFF | crosstown-wb-outer | (-448, -64) | Perimeter Blvd / Westgate |
| R11 | West End On | ON | crosstown-eb-outer | (-448, 64) | Crosstown East |
| R12 | East End Exit | OFF | crosstown-eb-outer | (448, 64) | Perimeter Blvd / Eastgate |
| R13 | East End On | ON | crosstown-wb-outer | (448, -64) | Crosstown West |

Interchange links (yellow, unnumbered): 4 at Interchange West (-256, 0) and 4 at Interchange East (256, 0).

## Sample route shown on the map (1 → 6)

1. Start in Westgate homes at (-384, 128).
2. West on z = 128 St to Perimeter Blvd (-448), north to West End On.
3. West End On joins I-64 EB; through Interchange West (-256, 0).
4. Through Interchange East (256, 0); link `ie-eb-to-cw` to The Belt CW.
5. Eastside Off leaves at (250.4, 96), lands at (192, 192).
6. North on x = 192 St to z = 0, west under I-64 on Crosstown St to Downtown (0, 0).

## Counts (from `node scripts/city/check_layout.mjs`)

- Landmarks 10 (8 pin labels + Jump Yard + Raceway), signal junctions 79, stop-sign junctions 138.
- Parcels 425, parked cars 114, trees 619, colliders 606, freeway columns 96, obstacles 863.
- Freeway lanes 29 (4 Belt ring, 4 Crosstown, 21 ramps/links); closed street edges 31; superblocks 8 (incl. Jump Yard and Raceway).
- Terrain check: centre 0.00 m, Foothills 5.00 m, Southbank 3.50 m, max slope 5.00%.

## Layout exports CityBuild must know (traffic.ts / freeRoam.ts)

Added or changed in `src/ride/city/layout.ts`:

- Street network: `CLOSED_STREETS`, `hEdgeOpen(i,j)`, `vEdgeOpen(i,j)`, `junctionOpen(ix,iz)`, `OPEN_STREET_EDGES` (`{axis,i,j,x1,z1,x2,z2}`), `STREET_RUNS` (contiguous open runs `{axis,line,from,to,x1,z1,x2,z2}`), `nearestLineIndex(v)`.
- Non-grid roads: `CURVED_ROADS` (+ `maple-crescent`), `curvedRoadAt`, `inCurvedRoadCorridor`, `STRAIGHT_ROADS`, `straightRoadAt(x,z,pad)`, `inStraightRoadCorridor`, `SURFACE_ROADS` (all arcs + diagonal as sampled polylines: `{id,name,kind,halfW,pts}`).
- Freeway: `FWY_RAMPS` now 21 (added `r-raceway-off`; `r-racetrack-on` moved). `FREEWAY_INFO.ramps` matches.
- Places: `JUMP_YARD`, `RACETRACK` (3 x 2 + entrance), `RACETRACK_PATH` (64 pts), `RAMPS` (8: 6 Jump Yard + 2 ramp parks at blocks 12,5 and 0,6), `DIRT_LOTS[0]` = Jump Yard dirt with 5 mounds, `SPAWN = { x: 16, z: 64, yaw: -PI/2 }`, `STADIUM_SPOT = { x: -352, z: 352 }`, `LANDMARKS` (jump-yard, racetrack, stadium updated).
- Merged blocks: `superblockAt(bx,bz)`, `allSuperblocks()`; `blockPlan` non-root blocks are fragments (empty parcels/trees/parkedCars/bays, colliders copied from root). `BlockKind` adds `"superblock"`. `RACETRACK_BLOCKS` = 6 blocks, Jump Yard = 9 blocks.
- `baseSurface` now respects closed edges, the diagonal and Maple Crescent. Signals/stops exclude fully closed junctions. `minimapData().roads` uses open runs + diagonal; intersections only open junctions.
- Unchanged names/meanings: `BLOCKS`, `GRID_N`, `GRID_MIN`, `CITY_LINES`, `CITY_BOUND`, `FENCE`, `TILES`, `CHUNK_SIZE`, `BELT`, `CROSSTOWN`, `FREEWAY_LANES`, `terrainHeight`, `heightAtPoint`, `surfaceAtPoint`, `collidesAt`, `freewayLayersAt`, `inFreewayCorridor`, `freewayColumns`, `allObstacles`, `obstaclesNear`, `districtAt`.

## Rebuild the PNG

```
node scripts/city/export_plan.mjs          # layout.ts -> scripts/city/out/plan.json
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python scripts/city/build_road_plan.py
python scripts/city/overlay_road_plan.py   # -> docs/city-road-plan.png
node scripts/city/check_layout.mjs         # layout sanity checks (expect LAYOUT CHECK: PASS)
```

`build_road_plan.py` builds the real 3D route geometry and elevations (surface street runs, curved corners, Maple Crescent, Southbank Diagonal, 3 x 2 oval + infield, Jump Yard lot/mounds/ramps, Belt deck with rails, Crosstown deck with rails, 21 ramps/links, columns, parcels, landmarks, trees, parked cars, backdrop city), renders the orthographic top view at 2600 px (`ROAD_PLAN_RES` env overrides), writes `out/blender_geometry.json`, and saves `out/amp-city-road-plan.blend`. `overlay_road_plan.py` + `road_plan_panel.py` add all labels, markers, route and the legend panel with Pillow.

## Known limits

- The PNG shows signal and stop markers at all grade junctions, including those under the elevated decks (accurate for the surface streets below).
- The DLL/3D map geometry and the in-game meshes are both generated from the same `layout.ts` export; the in-game visuals/traffic are owned by the CityBuild stream and must be checked against these exports.
- `out/` scratch renders and the `.blend` are development artifacts; only `docs/city-road-plan.png` and these notes are the deliverables (plus scripts).
