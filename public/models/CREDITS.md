# Bike model credits

- **"Electric off-road dirt bike"** by **Macai140** — https://skfb.ly/pNRnI
- License: Creative Commons Attribution 4.0 International (CC BY 4.0) — http://creativecommons.org/licenses/by/4.0/
- Permission confirmed by the site owner: free for commercial use with credit.

## Changes made to the model

The supplied download (`output.usdc` inside the provided USDZ) was one fused mesh
of 600,000 triangles with a single grey material and no usable textures. The build
script `scripts/model/build_ultra_bee.py` makes the following changes:

- Moved into the site's canonical bike space (metres, +X forward, +Y up, +Z side,
  rear axle at x = -0.635, front axle at x = +0.635, wheel centres at y = 0.3175).
- Decimated to 120,000 triangles (`ultra-bee.glb`, 2.8 MB) and 42,000 triangles
  (`ultra-bee-lite.glb`, 0.85 MB).
- Split by region into labeled parts: frame, trim, fork, swingarm, seat,
  fair_heavy, fair_medium, fair_light, battery, motor, controller, rim_f, rim_r,
  tire_f, tire_r.
- Re-coloured at runtime by the site's build colours (frame finish, battery brand,
  motor brand, controller brand) and given swappable battery, motor, controller
  sizes/finishes and procedural tyres for non-knobby treads.
- UVs dropped (unused without textures).

Not changed: the overall silhouette and proportions of the bike.
