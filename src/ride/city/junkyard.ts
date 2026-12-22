import type * as THREE from "three";
import { JUNKYARD, JUNK_STACKS, terrainHeight } from "./layout";
import type { DowntownKit } from "./downtown";
import { CAR_SPEC, type CarVariant } from "./cars";

/** The yard: dirt floor, a neon gate, the crusher, and walls of stacked wrecks. */
export function buildJunkyard(k: DowntownKit, sand: THREE.Material): { variant: CarVariant; x: number; z: number; y: number; yaw: number }[] {
  const { mats: m } = k;
  const J = JUNKYARD;
  const y = terrainHeight(J.x, J.z);
  k.box(sand, 45, 0.06, 41, J.x, y + 0.02, J.z);
  /* Gate on the street side. */
  for (const s of [-1, 1]) {
    k.box(m.pole, 0.7, 7, 0.7, J.x + s * 9, y + 3.5, J.gateZ);
    k.glow(0xb8ff2e, 0.12, 6.6, 0.12, J.x + s * 8.6, y + 3.4, J.gateZ + 0.3);
  }
  k.box(m.pole, 19, 0.5, 0.6, J.x, y + 7, J.gateZ);
  k.glow(0xb8ff2e, 18.4, 0.12, 0.12, J.x, y + 6.65, J.gateZ + 0.32);
  k.box(k.sign([{ text: J.name.toUpperCase(), size: 110 }], { bg: "#0d0a18", fg: "#b8ff2e", border: "#b8ff2e" }), 12, 2.2, 0.2, J.x, y + 8.4, J.gateZ);
  /* The crusher: two posts, a press head and a hopper lit from inside. */
  const c = J.crusher;
  k.box(m.dark, 9, 1.2, 5.4, c.x, y + 0.6, c.z);
  for (const s of [-1, 1]) {
    k.box(m.hazard, 0.9, 7.4, 5.4, c.x + s * 4.4, y + 3.7, c.z);
    for (let i = 0; i < 6; i++) k.box(m.dark, 0.94, 0.55, 5.44, c.x + s * 4.4, y + 1 + i * 1.15, c.z);
    k.glow(0xff5a1f, 0.14, 6.6, 0.14, c.x + s * 3.9, y + 3.8, c.z + 2.75);
  }
  k.box(m.pole, 9.8, 1.4, 5.6, c.x, y + 7.8, c.z);
  k.box(m.rim, 7.6, 1.5, 4.6, c.x, y + 5.4, c.z);
  k.box(m.pole, 1.1, 1.8, 1.1, c.x, y + 6.8, c.z);
  k.glow(0xff5a1f, 7.4, 0.12, 0.1, c.x, y + 4.6, c.z + 2.35);
  k.pool(0xff5a1f, c.x, y + 0.12, c.z + 6, 18);
  k.pool(0xb8ff2e, J.x, y + 0.12, J.gateZ, 20);
  /* Tires and barrels between the stacks. */
  for (let i = 0; i < 9; i++) {
    const x = J.x - 15 + (i % 3) * 0.9;
    k.box(i % 2 ? m.dark : m.hazard, 0.7, 0.95, 0.7, x, y + 0.5, J.z - 6 + Math.floor(i / 3) * 0.9);
  }
  const KINDS: CarVariant[] = ["sedan", "suv", "pickup", "sports", "van", "hatch" as CarVariant];
  return JUNK_STACKS.flatMap((s, i) =>
    Array.from({ length: s.n }, (_, h) => {
      const want = KINDS[(i * 2 + h) % KINDS.length];
      return { variant: want in CAR_SPEC ? want : "sedan", x: s.x + ((h * 7) % 3) * 0.15 - 0.15, z: s.z, y: y + h * 1.32, yaw: s.yaw + (h % 2 ? Math.PI + 0.06 : -0.05) };
    }),
  );
}
