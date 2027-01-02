import type * as THREE from "three";
import type { Detail } from "./detail";
import type { SunMap } from "./sunlight";

type Three = typeof import("three");
interface Glow {
  x: number;
  y: number;
  z: number;
  color: number;
}
/** Farthest a street lamp or sign is worth a shadow, in meters. */
const REACH = 24;

/**
 * Shadows from lamps after dark. The headlamp throws the shadow of whatever it lights, so trees and
 * riders sweep past in its beam. In town the nearest street lamp or sign also lights the bike, and
 * the bike's shadow swings round it going by. While these do the work the moon casts none.
 */
export function createLampShadows(T: Three, scene: THREE.Scene, beam: THREE.SpotLight, sun: THREE.DirectionalLight, o: { map: SunMap; level: Detail; glows: Glow[]; shadows: number }) {
  if (o.level === "low") return { set() {}, step() {}, rest() {}, quality() {}, dispose() {} };
  beam.castShadow = true;
  beam.shadow.bias = -0.0012;
  beam.shadow.normalBias = 0.04;
  const lamp = o.map === "city" ? new T.SpotLight(0xffffff, 0, 44, 0.82, 0.95, 1.2) : null;
  if (lamp) {
    lamp.castShadow = true;
    lamp.shadow.bias = -0.0012;
    lamp.shadow.normalBias = 0.05;
    scene.add(lamp, lamp.target);
  }
  /** 3 sharp, 2 soft, 1 simple, 0 none. */
  const dress = (pick: number) => {
    const size = pick < 2 ? 512 : o.level === "ultra" ? 2048 : 1024;
    for (const l of lamp ? [beam, lamp] : [beam]) {
      l.shadow.mapSize.set(size, size);
      l.shadow.radius = pick === 3 ? 1.2 : pick < 2 ? 1.5 : l === lamp ? 2.5 : o.level === "ultra" ? 4 : 2.6;
      l.shadow.map?.dispose();
      l.shadow.map = null;
    }
  };
  dress(o.shadows);
  const spots = o.glows.filter((g) => g.y > 2.6 && g.y < 16);
  /* By neighborhood, so finding the nearest one does not mean asking all of them. */
  const cells = new Map<string, Glow[]>();
  const cell = (x: number, z: number) => `${Math.floor(x / REACH)},${Math.floor(z / REACH)}`;
  for (const g of spots) cells.set(cell(g.x, g.z), [...(cells.get(cell(g.x, g.z)) ?? []), g]);
  let night = false;
  let tired = false;
  let resting = o.shadows === 0;
  let on: Glow | null = null;
  let level = 0;
  let turn = false;
  const distance = (g: Glow, x: number, z: number) => Math.hypot(g.x - x, g.z - z);
  const nearest = (x: number, y: number, z: number): Glow | null => {
    let best: Glow | null = null;
    let far = REACH;
    for (const i of [-1, 0, 1])
      for (const j of [-1, 0, 1])
        for (const g of cells.get(cell(x + i * REACH, z + j * REACH)) ?? []) {
          const d = distance(g, x, z);
          if (d < far && g.y > y + 2.4) [best, far] = [g, d];
        }
    return best;
  };
  const stop = (l: THREE.SpotLight) => {
    l.shadow.autoUpdate = false;
    l.shadow.intensity = 0;
  };
  return {
    /** Call after the sun has been set: at night this takes the moon's shadow over where a lamp does it better. */
    set(day: boolean) {
      night = !day;
      if (resting) return;
      for (const l of lamp ? [beam, lamp] : [beam]) {
        /* In town two lamps throw shadows, so they take turns in `step`. */
        l.shadow.autoUpdate = night && !lamp;
        l.shadow.intensity = night ? 1 : 0;
      }
      const taken = night && (o.map === "mountain" || o.map === "city");
      sun.shadow.autoUpdate = !taken;
      if (taken) sun.shadow.intensity = 0;
    },
    step(x: number, y: number, z: number, dt: number) {
      if (!lamp) return;
      const want = night && !resting ? nearest(x, y, z) : null;
      /* One lamp fades before the next takes over, and a slightly nearer one does not steal the bike. */
      const swap = !!on && want !== on && (!want || distance(want, x, z) < distance(on, x, z) - 3 || distance(on, x, z) > REACH);
      if ((!on || (swap && level < 0.02)) && want) {
        on = want;
        lamp.position.set(on.x, on.y, on.z);
        lamp.color.setHex(on.color).lerp(new T.Color(0xffffff), 0.35);
      }
      const goal = on && !swap && night ? Math.max(0, 1 - distance(on, x, z) / REACH) ** 0.7 : 0;
      level += (goal - level) * Math.min(1, dt * (swap ? 9 : 5));
      lamp.intensity = 105 * level;
      if (night && !resting) {
        turn = !turn;
        beam.shadow.needsUpdate = turn || !beam.shadow.map;
        lamp.shadow.needsUpdate = (!turn && level > 0.02) || !lamp.shadow.map;
      }
      lamp.target.position.set(x, y + 0.4, z);
    },
    rest() {
      tired = resting = true;
      for (const l of lamp ? [beam, lamp] : [beam]) stop(l);
    },
    /** The player picked another shadow quality. Call `set` again after it. */
    quality(pick: number) {
      dress(pick);
      resting = tired || pick === 0;
      if (resting) for (const l of lamp ? [beam, lamp] : [beam]) stop(l);
    },
    dispose() {
      if (lamp) {
        scene.remove(lamp, lamp.target);
        lamp.dispose();
      }
      beam.shadow.dispose();
    },
  };
}
