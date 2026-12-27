/**
 * The raised roads: every meter of every deck can be ridden both ways, every ramp starts on a
 * street, no deck touches a building or the train, and an edge holds a bike in.
 */
import { DECKS, PARAPET, RAMP_FEET, RAMP_TOPS, RING_Y, edgeOpen, skywayAt } from "../../src/ride/city/skyway";
import { CITY_BOUND, RAIL, RAIL_LENGTH, blockIndex, blockPlan, collidesAt, heightAtPoint, railAt, surfaceAtPoint, terrainHeight } from "../../src/ride/city/layout";
import { createVerticalState, deckHug, rideGround, wallAhead } from "../../src/ride/rideModel";

let bad = 0;
const ok = (pass: boolean, what: string) => {
  if (!pass) bad++;
  console.log(`${pass ? "ok  " : "FAIL"} ${what}`);
};
let meters = 0;
let steep = 0;
const drops: string[] = [];
const walls: string[] = [];
const hits: string[] = [];
const low: string[] = [];
for (const d of DECKS) {
  meters += d.cum[d.cum.length - 1];
  for (const dir of [1, -1]) {
    const pts = dir > 0 ? d.pts : [...d.pts].reverse();
    let y = pts[0].y;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const [fx, fz] = [(b.x - a.x) / len, (b.z - a.z) / len];
      steep = Math.max(steep, Math.abs(b.y - a.y) / len);
      for (const lat of [-0.55, 0, 0.55]) {
        const o = lat * d.halfW;
        for (let s = 0; s < len; s += 0.5) {
          const [x, z] = [a.x + fx * s - fz * o, a.z + fz * s + fx * o];
          const h = heightAtPoint(x, z, y + 0.6);
          const want = a.y + ((b.y - a.y) * s) / len;
          if (Math.abs(h - want) > 0.45) drops.push(`${d.id} ${x.toFixed(0)},${z.toFixed(0)} ${h.toFixed(1)} for ${want.toFixed(1)}`);
          if (collidesAt(x, z, 0.42, want + 0.6)) hits.push(`${d.id} ${x.toFixed(0)},${z.toFixed(0)}`);
          if (lat === 0 && wallAhead({ x, z }, fx, fz, 1.2, want, (px, pz) => heightAtPoint(px, pz, want + 0.6)) && !(i > pts.length - 3)) walls.push(`${d.id} ${x.toFixed(0)},${z.toFixed(0)}`);
        }
      }
      y = b.y;
      /* Buildings under or beside a deck. */
      const [bx, bz] = [blockIndex(a.x), blockIndex(a.z)];
      for (let nx = Math.max(0, bx - 1); nx <= Math.min(23, bx + 1); nx++)
        for (let nz = Math.max(0, bz - 1); nz <= Math.min(23, bz + 1); nz++)
          for (const c of blockPlan(nx, nz).colliders) {
            const dx = Math.max(0, Math.abs(a.x - c.x) - c.hx);
            const dz = Math.max(0, Math.abs(a.z - c.z) - c.hz);
            if (Math.hypot(dx, dz) < d.halfW + 0.2) low.push(`${d.id} ${a.x.toFixed(0)},${a.z.toFixed(0)} building`);
          }
    }
  }
}
const few = (l: string[]) => (l.length ? `: ${[...new Set(l)].slice(0, 6).join(" | ")}` : "");
ok(!drops.length, `every deck holds a bike all the way along, both ways${few(drops)}`);
ok(!hits.length, `nothing solid stands on a deck${few(hits)}`);
ok(!walls.length, `no wall across a road where decks meet${few(walls)}`);
ok(!low.length, `no deck touches a building${few(low)}`);
ok(steep < 0.2, `steepest grade ${(steep * 100).toFixed(0)}%`);
let gap = Infinity;
for (let s = 0; s < RAIL_LENGTH; s += 2) {
  const p = railAt(s);
  const y = skywayAt(p.x, p.z, 40);
  if (y !== null) gap = Math.min(gap, y - RAIL.y);
}
ok(gap > 5.5, `trains pass ${gap.toFixed(1)} m under the decks`);
for (const f of RAMP_FEET) {
  const [x, z] = [f.x - Math.cos(f.yaw) * 3, f.z + Math.sin(f.yaw) * 3];
  const ground = terrainHeight(x, z);
  ok(heightAtPoint(x, z, ground + 0.6) - ground < 0.3 && !collidesAt(x, z, 0.42, ground + 0.6) && Math.abs(x) < CITY_BOUND, `ramp at ${f.x}, ${f.z} starts on open ${surfaceAtPoint(x, z)}`);
}
ok(RAMP_TOPS.length === RAMP_FEET.length && RAMP_TOPS.every((p) => (skywayAt(p.x, p.z, 40) ?? 0) >= RING_Y - 0.5), "every exit on the map is up on the highway");
/* Ride straight at the edge from the middle of the ring. */
const edge = wallAhead({ x: 448 + 5.6, z: 200 }, 1, 0, 1.2, RING_Y, (x, z) => heightAtPoint(x, z, RING_Y + 0.6));
ok(!!edge && edge.nx < 0, `a ${PARAPET} m parapet stops a bike at the edge`);
ok(heightAtPoint(448, 200, 0.6) < 0.1 && !collidesAt(448 + 4, 200, 0.42, 0.6), "the street under the ring is still a street");
ok(collidesAt(384, 0, 0.42, 0.6) === false && collidesAt(350, 0, 0.42, 0.6), "a ramp is solid from the side and clear once it is high enough");
/* Ride up every straight ramp at every speed: the wheels stay down, so nobody is thrown getting on. */
let most = 0;
let where = "";
RAMP_FEET.slice(0, 5).forEach((f, i) => {
  const [fx, fz] = [Math.cos(f.yaw), -Math.sin(f.yaw)];
  const long = Math.hypot(RAMP_TOPS[i].x - f.x, RAMP_TOPS[i].z - f.z);
  for (const mps of [5, 9, 13, 20, 27, 40, 60])
    for (const fps of [30, 60])
      for (const side of [-0.7, 0, 0.7]) {
        let [x, z] = [f.x - fx * 25 - fz * side * f.halfW, f.z - fz * 25 + fx * side * f.halfW];
        let v = createVerticalState(terrainHeight(x, z));
        for (let s = -25; s < long - 26; s += mps / fps) {
          const from = { x, z };
          [x, z] = [x + (fx * mps) / fps, z + (fz * mps) / fps];
          const h = (px: number, pz: number) => heightAtPoint(px, pz, v.y + 0.6);
          v = rideGround(from, { x, z }, v, h, 1 / fps, mps, v.y > 0.6 ? deckHug(mps) : 0).state;
          const air = v.y - h(x, z);
          if (air > most) [most, where] = [air, `ramp ${i} at ${(mps * 2.237).toFixed(0)} mph, ${s.toFixed(0)} m up`];
        }
      }
});
ok(most < 0.12, `getting on at 11 to 134 mph, the wheels leave the ramp by ${(most * 100).toFixed(0)} cm at most${where ? ` (${where})` : ""}`);
void edgeOpen;
console.log(`${DECKS.length} decks, ${(meters / 1609.34).toFixed(1)} miles`);
console.log(bad ? `SKYWAY: ${bad} FAILED` : "SKYWAY: ALL OK");
process.exit(bad ? 1 : 0);
