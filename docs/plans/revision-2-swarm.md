# Revision 2 swarm plan (working doc)

Repo: `C:/Users/wobby/dev/amp-ship-freebuff` (git `main` at `630f3c9`). All agents work there, not in the Freebuff workspace folder.
**Do not commit, push or deploy.** The lead commits. Hold deployment of the new city layout until the owner approves the map PNG.

## Request (short)

1. Light Bee shared model: fix materials and geometry at the source (GLB + `ultraBee.ts`):
   - handlebars + throttle housing always black; brake levers silver with clear shapes, animate when braking;
   - display: black housing + distinct screen; headlight: black housing + clear lens + visible bulb;
   - fork, front plate, front fender black and never paint-overridden; seat has its own material;
   - motor accent on motor housing only; no brand colour on frame/swingarm;
   - controller: distinct housing, edges, readable cable connectors; battery pack coloured but lid/enclosure/cover separate;
   - believable wiring battery -> controller -> motor -> controls; no floating cables, no clipping wheels, no cable moving with the wrong part;
   - test strongest contrasting colours in hub AND mid-drive, in every preview (Build a Bike, bike tester/other labs, Simulations banner, Ride Your Setup);
   - remove the frame selector from Build a Bike completely. Keep the frame-colour membership rule separate.
2. Mods and Safety: remove the bulky aero fairing mesh/option. Keep normal bodywork. Aero = wheel discs mounted on the wheels, checked for clearance (fork, swingarm, brakes, tyre); off restores stock wheels. Lab keeps using the player's build and never rewrites the saved build.
3. City: 15 x 15 tile ceiling. Deliver a labeled top-down PNG first (proposal). Freeway ring/loop + connecting freeway, distinct on-ramps/exits, merge points, at least one interchange, travel directions, elevated vs street line styles. Surface streets: downtown, residential, curved corners, uphill/downhill, major intersections, over/under freeway, stop signs + traffic lights. Places: spawn, racetrack entrance, jump park entrance, landmarks, sample route neighborhood -> freeway -> town. Edge: tall perimeter fence, non-playable backdrop city behind it. Blender builds route geometry + elevations. PNG is for approval, not a HUD element; keep the in-game minimap removed.
4. City feel: >= 200 moving cars at default density, parked counted separately; busy downtown/ramps/intersections; trucks, sports cars, police cars, ambulances; more pedestrians, NPC cyclists, trees, streetlights, distinct buildings; functional signs/signals; cars stop, queue, merge, turn; no teleporting NPCs or spawning in the player's lane; longer skyline view, stream ahead, fog and gradual detail.
5. Ride: sandbox caps 200 mph and 2000% torque (100% = build baseline), clamp typed values, game-only, never written to the saved build. Braking applies front + rear, stronger and progressive; selectable brake setups with visible response. Double-tap S = stoppie (rear rises, settles when braking eases; needs speed/brake/state; normal S does not trigger). Double-tap-and-hold W = wheelie, more responsive to torque/speed/brake, no snap-down at the speed cap; test weak and strong builds. More off-throttle slowdown, distinct from braking, no abrupt drop on release.
6. Wind streaks in the camera view (first person, third person, orbit), scale with speed, centre clear, reduced-motion/effects-off respected, not attached to the bike.

## Ownership (do not edit files owned by another stream)

| Stream | Owns |
| --- | --- |
| CityPlan | `src/ride/city/layout.ts`, `scripts/city/**`, `docs/city-road-plan*.png`, `docs/city-road-plan*.md` |
| CityBuild | `src/ride/city/traffic.ts`, `src/ride/freeRoam.ts` |
| BikeModel | `scripts/model/**`, `public/models/*.glb`, `src/components/labs/ultraBee.ts`, `src/components/labs/EMoto3D.tsx`, `src/components/labs/emotoBuild.ts` |
| BikeLabs | `src/components/interactive/BuildLab.tsx`, `src/components/interactive/ModsLab.tsx`, `src/styles/mods.css`, `src/data/copy.ts` |
| Ride | `src/ride/RideYourSetup.tsx`, `src/ride/rideModel.ts`, `src/styles/ride.css`, `src/ride/rideAudio.ts` |
| Lead | integration fixes, `docs/plans/*`, git, final QA |

Cross-file API changes: keep existing names and props where possible; report any change clearly.

## City layout contract (CityPlan implements; CityBuild consumes)

The file `src/ride/city/layout.ts` stays pure (no three.js). Keep these existing exports and meanings: `CHUNK_SIZE`, `ROAD_HALF`, `WALK_W`, `SETBACK`, `LOT_TOP`, `ROAD_TOP`, `BLOCKS`, `GRID_N`, `GRID_MIN`, `CITY_LINES`, `CITY_BOUND`, `DIRT_LOTS`, `RAMPS`, `BlockPlan`, `blockPlan`, `blockIndex`, `districtAt`, `collidesAt`, `outOfBounds`, `inWaterAt`, `surfaceAtPoint`, `heightAtPoint`, `baseHeightAt`, `elevatedFreewayY`, `onElevatedFootprint`, `allObstacles`, `obstaclesNear`, `minimapData`, `parking`/`parkedCars` in `BlockPlan`, `BlockKind`.

Grid v2:
- 15 x 15 tiles of 64 m = 960 m x 960 m footprint. Tile = one 64 m city block.
- `CHUNK_SIZE = 64`, `GRID_MIN = -448`, `GRID_N = 15`, `BLOCKS = 14`, `CITY_LINES = [-448, -384, ..., 448]` (15 lines, step 64, centre line at 0).
- `CITY_BOUND = 460`. Tall perimeter fence at +/-464. Non-playable backdrop blocks/buildings/trees behind the fence (not in `collidesAt`, not obstacles); skyline and fake far city continue to about +/-800 m.
- 14 x 14 = 196 blocks. Dense: downtown inside the ring, homes outside, landmarks/park/racetrack/jump park/parking/industrial spread out.

Freeway network v2 (names fixed for the map):
- **The Belt** (ring): closed rounded-square loop. Straight sides on lines x = +/-256 (|z| <= 128) and z = +/-256 (|x| <= 128); corners are quarter circles radius 128 centred at (+/-128, +/-128). Deck 10.5 m above grade, half width 8 m, two lanes each direction. Clockwise = "Belt Clockwise" (northbound on the west side, eastbound on the north side, southbound on the east side, westbound on the south side).
- **Crosstown Freeway** (connecting segment, "I-64 Crosstown"): straight along the z = 0 street from x = -448 to x = +448, deck 15.5 m where it bridges over the Belt, easing down to grade at both ends (x = +/-448) and joining the Belt-level ramps. Runs over downtown.
- **Interchange West** at (-256, 0) and **Interchange East** at (256, 0): system interchanges between the Belt and the Crosstown, with direction ramps in all four movements (Belt -> Crosstown, Crosstown -> Belt, both ways).
- At least 6 surface on/off ramps on the Belt, each with a name and a destination (e.g. Downtown, Canal Park, Stadium, Racetrack, Jump Park, Campus, Market). Every ramp connects the deck to a real surface street at grade with a merge/diverge nose. A ramp that does not reach the surface street is not finished.
- Crosstown end ramps: one exit and one on-ramp near each end so traffic can leave/enter before the mainline meets the perimeter street.
- Export `FREEWAY_LANES`: array of drivable lane centerlines for traffic, in travel order:
  `{ id: string; kind: "ring" | "crosstown" | "ramp-on" | "ramp-off" | "ramp-link"; laneHalf: number; speed: number; pts: { x: number; z: number; y: number }[] }`
  Sampling about every 5-8 m. Cover every freeway lane and every ramp/link so traffic can follow them.
- Export `FREEWAY_INFO`: `{ ring: {...}, crosstown: {...}, interchanges: [{ id, name, x, z }], ramps: [{ id, name, kind: "on" | "off", system: "ring" | "crosstown" | "interchange", destination, surfaceX, surfaceZ, x, z, yaw }] }` for signs, HUD and the map.
- Export `LANDMARKS`: `{ id, name, kind, x, z }[]` (tower, clock tower, campus hall, stadium, racetrack, jump park, brick works, hospital, market).
- Export `DISTRICTS` or keep `districtAt` with names like Downtown, Canal Park, Northside, Eastgate, Southbank, Foothills, Stadium Quarter, Works.
- Elevation: streets and ground outside the flat centre get gentle hills (analytic `terrainHeight(x, z)`, 0 in the city centre, up to about 5 m in the Foothills NW and Southbank SE, slope <= 7%). Street surface, block buildings, trees, parked cars and traffic must follow it. Curved surface street corners: round the four outer perimeter boulevard corners (radius about 128 m, connecting x = +/-448 to z = +/-448 through corner parkland) and/or one curved hillside avenue; export these as surface road centerlines so visuals and traffic can use them.
- Racetrack: keep a real oval circuit outside the Belt (NW), entrance signed from the perimeter boulevard and reachable from a Belt exit. Jump Park: dirt lot with sand ramps, entrance signed; keep `RAMPS` and `DIRT_LOTS`.
- Functional signals: export `SIGNAL_JUNCTIONS` (traffic-light junctions, downtown/major) and `STOP_JUNCTIONS` (stop-sign junctions, residential) as `{ ix, iz, x, z }[]`; `blockPlan` may add corner lamps.

## Map PNG requirements (CityPlan)

- File: `docs/city-road-plan.png`, at least 2400 px wide, readable on its own. Title, date, "PROPOSAL - not deployed", dimensions + tile scale, north arrow, legend, scale bar.
- Base layer built by Blender (`scripts/city/build_road_plan.py`): real extruded route geometry with elevation for the Belt, Crosstown, ramps, surface streets, curved corners, hills, columns; render an orthographic top view (elevated roads solid/thick, streets below thin, different colours). The script writes a JSON of the same geometry for the label overlay.
- Labels: every freeway (Belt, Crosstown), both interchanges with movement arrows, every on-ramp/exit with name + ON/OFF + destination, merge points, travel directions (arrows), deck elevations, surface districts (Downtown, residential, Foothills uphill/downhill arrows, curved corners, perimeter boulevard, over/under crossings), traffic-light and stop-sign junctions, spawn, racetrack entrance, jump park entrance, landmarks, perimeter fence line with "backdrop city beyond fence", and a numbered sample route: Start (residential) -> on-ramp -> Belt -> Interchange -> Crosstown or Belt -> off-ramp -> Downtown.
- Compose labels with Python PIL (Pillow 12 is installed) or headless Chrome; keep the overlay script in `scripts/city/`.
- Do not change the game to depend on the PNG. The in-game minimap HUD is removed (Ride stream).

## Verification and reporting

- Tools: Node/npm, Python 3.13 + Pillow, Blender `C:/Program Files/Blender Foundation/Blender 5.3/blender.exe`, headless Chrome `C:/Program Files/Google/Chrome/Application/chrome.exe`.
- Vite dev servers: use your own port on 127.0.0.1 (e.g. 4191-4195) with `--strictPort`. Do not kill other servers. QA screenshots go in `C:/Users/wobby/AppData/Local/Temp/rev2-<stream>/`.
- Gates: `npx tsc --noEmit -p tsconfig.app.json` for changed code; `npm run content:check` if `src/data/copy.ts` changes. Do not run whole-site deploy or push.
- Report: files changed, what you tested with real numbers/outputs, what failed or is still open, and anything not visually verified. Do not claim untested behaviour.

## Owner feedback after first map review (supersedes earlier grid details)

1. **Jump Yard**: one **3 x 3 tile** area (192 m x 192 m) dedicated to sand jumps and ramps that really launch the bike. Several ramps of different heights and directions, big sand mounds, landings clear of roads/buildings; marked as "Jump Yard" with a signed entrance. Export it as `JUMP_YARD` and put its ramps in `RAMPS` (ramp lift must be in `heightAtPoint` / `rampLift` so the ride launches off them).
2. **Racetrack**: **3 x 2 tiles** (about 192 m x 128 m) instead of 2 x 1. Keep a real oval/road-course layout with a signed entrance reachable by road, grandstand/landmark buildings, and no buildings/trees on the track. Export `RACETRACK` bounds and the track centerline `RACETRACK_PATH`.
3. **Less 1 x 1 square grid**: break the uniform grid like the San Jose reference:
   - long straights (avenues running 2-3 tiles without cross streets, or with only minor alleys);
   - long sweeping curves / diagonal boulevards that cut across blocks (e.g. a diagonal avenue plus a curved hillside parkway) with curved intersections and triangular/trapezoid leftover blocks;
   - merged superblocks (2x1, 1x2, 2x2) where grid streets are removed, with larger varied building footprints, plazas and parking;
   - more curved freeway connectors / flyover ramps at the interchanges so the freeway reads like a real interchange, not a square.
   Implementation in `layout.ts` must drive everything: surface queries (`baseSurface`, `baseHeightAt`), curved roads, blocks/parcels, traffic lane graph, minimap data and the Blender map. Export removed street indices / active street lines and extra road centerlines (`SURFACE_ROADS` or `CURVED_ROADS`) so CityBuild can route traffic and visuals from them.
4. Map PNG must be updated to show these: Jump Yard 3x3, Racetrack 3x2, long straights, curves, superblocks, diagonal/curved avenues and the real interchange shape.
