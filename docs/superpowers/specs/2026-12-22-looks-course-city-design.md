# Bike looks, obstacle course and city upgrade

Approved by the owner on 2026-12-22 ("Build it, free account").

## What and why
Give riders more to customize, give members more to unlock, and make the ride worth replaying.

1. **Looks** (`src/data/cosmetics.ts`): headlight (stock, Baja-style, light bar), lens color, fork
   plate and design, seat cover, battery case. The first entry of each list is free; colors, prints
   and carbon are for members. Lens color also colors the beam in the ride. Batteries are always
   black or carbon with the brand in plain letters. No copied logos.
2. **Obstacle course**: a separate small map chosen before the ride. Ramps, tabletop, whoops,
   hairpins, chicane, 3-2-1 start, checkpoints, timer, restart, best time on the device. About 40
   seconds for a clean run on the default 28 mph build. No sandbox. Needs an account: a free Google
   sign-in or a membership.
3. **City**: improve the existing city in place. Better trees, building fronts, road surface,
   light and sky; better car models, brake lights, turn signals, and drivers who differ.

## Approaches considered
- Course inside the city (Jump Yard) vs. its own map: own map, because it loads faster and has no
  traffic to spoil a timed run.
- New city vs. upgrading this one: upgrade, because its roads, collisions and traffic rules are
  already checked by `scripts/city`.

## Limits
- Locks are what the page shows, like the frame color lock. They are not security.
- Leaderboards between riders are not part of this.
- Frame time in the city must not get worse than before.

## Added by the owner while this was being built
- The Baja-style light and the fork plate follow a photo the owner sent: a wide twin-reflector
  light on the handlebar clamp, above a solid faceted plate strapped to the fork. The light bar
  mounts on the handlebar too.
- Brakes are a choice in the build lab: 2-piston or 4-piston calipers, 203 or 220 mm rotors.
  Stronger brakes stop harder in the ride. That strength is a game setting, not a measurement,
  and brakes carry no price because none has been sourced.

## City, as built
- Walls, roads, sidewalks, grass, clouds and reflections are drawn on small canvases when the ride
  opens (`src/ride/city/surfaces.ts`). Nothing new is downloaded.
- Cars are modeled in `src/ride/city/cars.ts` and drawn as instances, shared by traffic and the
  parking lots. Brake lights and turn signals follow what the driver is actually doing.
- Each driver has a temper that sets speed, following distance and pull-away. The no-overlap rule
  and the merge rule in `traffic.ts` are unchanged; `scripts/city/audit_traffic.ts` still proves them.
- The city has separate day and night colors (`tone` in `freeRoam.ts`), and rooms light up at night.
