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
