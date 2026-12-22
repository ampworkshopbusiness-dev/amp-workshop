# Bike model credits

- **"Electric off-road dirt bike"** by **Macai140** — https://skfb.ly/pNRnI
- License: Creative Commons Attribution 4.0 International (CC BY 4.0) — http://creativecommons.org/licenses/by/4.0/
- Permission confirmed by the site owner: free for commercial use with credit.

## Changes made to the model

The supplied download (`output.usdc` inside the provided USDZ) was one fused mesh
of 600,000 triangles with a single grey material and no usable textures.
`scripts/model/rebuild_bike.py` makes the following changes:

- Moved into the site's canonical bike space (metres, +X forward, +Y up, +Z side,
  rear axle at x = -0.635, front axle at x = +0.635, wheel centres at y = 0.3175).
- Kept from the original, cut apart along traced outlines and simplified: frame,
  subframe, tank cover, tail, seat, fenders, rear plate, battery case and trim.
- Replaced with new parts modelled for this site: fork, brake discs, calipers and
  lines, wheels, sprockets, swingarm, shock, mid motor, hub motor and controller.
- Re-coloured at runtime by the site's build colours, one finish per part.
- UVs dropped (unused without textures).

Files: `ultra-bee.glb` (high quality) and `ultra-bee-lite.glb` (low quality).
Its inputs are the earlier versions of those files in git history; the usage line at
the top of the script lists them. `build_ultra_bee.py`, `repair_ultra_bee.py` and
`refine_ultra_bee.py` made those earlier versions and are kept only for that reason.

Not changed: the overall silhouette and proportions of the bike.

# Motors

`motor-mid.glb` and `motor-hub.glb` are original work for this site, made by
`scripts/model/build_motors.py`. They show a typical motor of each kind. They are not
measured from, or a copy of, any brand's motor.

# Headlights and fork plates

`bike-addons.glb` is original work for this site, made by `scripts/model/build_addons.py`.
Plate designs, seat covers and battery lettering are drawn in `src/components/labs/bikeTextures.ts`.
No brand's logo or artwork is used.

# Computer racers

`rival-rider.glb` is made by `scripts/model/build_rivals.py`. The bike in it is a thinned-out
copy of `ultra-bee-lite.glb`, so the credit and license at the top of this file cover it.
The rider is original work for this site.
