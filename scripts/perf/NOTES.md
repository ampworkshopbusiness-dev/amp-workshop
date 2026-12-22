# Ride performance notes

## Tools

- `scripts/perf/profile_ride.mjs <scenario> [seconds] [baseUrl]` drives the built ride in headless Chrome and reports rAF frame windows plus CPU profiles split by file (traffic.ts vs three.js vs world/react). Set `PERF_GPU=1` to use the hardware GPU (realistic frame times). Scenarios: `cityOn`, `cityOff`, `cityDriveOn` (holds W along Crosstown; toggles traffic off/on in the same view at the end), `fwyOn`, `fwyOff` (spawns on The Belt and holds W).
- `scripts/perf/profile_traffic.ts` steps the traffic simulation in Node (no rendering) and reports step cost, actor counts and heap per 10 s window. Build it with esbuild, then `node <out>.mjs [seconds] [density]`.

## Measured bottleneck (traffic step)

Default density, seed 1, 240 cars + 36 cyclists + 96 peds:

| Condition | Before | After (`traffic-obb-fast.patch`) |
| --- | --- | --- |
| Node step cost (300 s run) | 5.4-6.0 ms/frame | 1.7-2.1 ms/frame |
| Node wall time, 300 s sim | 101 s | 33 s |
| Browser, city start, CPU profile | ~20-21 ms/frame in traffic.ts | ~6.3 ms/frame |
| Browser, city start, frame avg / p50 / p95 | 30-31 / 30.3 / 36-43 ms | 14.6-15.4 / 12.2 / 18-24 ms |
| Browser, Crosstown drive, frame avg (first 5 s) | 31-52 ms | 14.0 ms |
| Same view, traffic Off vs Normal | 7-8 ms vs 28-31 ms | 6.8 ms vs 12.6 ms |
| Browser, Belt mid-run (t ~40 s), traffic.ts | 20.7 ms/frame | 3.5 ms/frame |
| Browser, Belt mid-run, frame avg | 30.9 ms | 14.3 ms |

Test conditions: RTX 3060 headless Chrome (`PERF_GPU=1`), 600x400 viewport, dev build, `SEED` dirt build, default traffic. The machine also ran other agents' jobs, so frame averages vary by roughly 10-60%; the same-view Off/Normal toggle and the CPU-profile split are stable.

CPU profile before the patch (Node, 30 s): `axisOfYaw` 30% + `obbHit` 28% (both dominate slotFree/poseClear), `desiredSpeed` 10%, `boxConflict` 8%, `slotFree` 8%, GC 3%. `axisOfYaw` allocated two objects per oriented-box test, so every collision query allocated heavily.

## Patch

`scripts/perf/traffic-obb-fast.patch` replaces `axisOfYaw`/`obbHit` with an allocation-free SAT test that reuses each vehicle's stored unit heading (`hx`, `hz`) and adds a circle reject in `slotFree`. It is pure optimisation: audit at 60 s still shows 0 overlaps, 0 penetration, 0 teleports, 0 wrong-way. Rebuild the patch with `git apply` (or `patch -p1`) after any other `traffic.ts` edit; if the lines moved, replace the `obbHit`/`slotFree` block (search for `const axisOfYaw`) with the patched version.

No leak or growth was found after the patch: actor counts stay at 240/36/96, heap stays within +/-2 MB over 300 s, detail chunks stay within 28-49 with location, and there is no console logging in the ride. With traffic Off the ride holds 6-8 ms per frame, so rendering is not the bottleneck; the remaining traffic.ts cost is the all-vehicle loops in `desiredSpeed` (~2.5 ms/frame in the browser) and `boxConflict` (~0.8 ms/frame).

## Re-measure after the crossing-yield fix (rev5 final)

Node 300 s run, seed 1, default density, on the release-candidate `traffic.ts` (with the mid-block crossing yield rule): step avg 3.1-3.5 ms/frame, 60.5 s wall, 0 stopped > 25 s, heap within +/-5 MB. The machine was busier than during the first measurement (the unpatched OBB kernel still measured ~1.9 ms/frame then and the same code measured ~3.2-3.6 ms now), and the crossing rule itself adds no measurable cost: the bundle without the rule and the bundle with it measured the same range on the same machine state. The 300 s traffic audits (seeds 1-5) are clean: 0 overlaps, 0 penetration, 0 teleports, 0 wrong-way, 0 stuck samples, 0 stopped-long at the end.
