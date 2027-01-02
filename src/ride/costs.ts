import type * as THREE from "three";

export interface Cost {
  part: string;
  ms: number;
}
export interface CostReport {
  /** One whole picture, the ride's own thinking, and the pictures a second those allow. */
  draw: number;
  think: number;
  fps: number;
  calls: number;
  triangles: number;
  parts: Cost[];
}
/** Anything that is a switch and not a thing in the scene: shadows, effects, sharpness. */
export interface Switch {
  part: string;
  off(): void;
  on(): void;
}
/** Draws of each kind that are timed, after one that is not. */
const TRIES = 3;
const middle = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1];

/**
 * What the picture costs, part by part: each one is left out for a few draws and the time saved is its price.
 * One part a frame, so the ride never stands still for long. `userData.cost` on a mesh, its material or a parent names it.
 */
export function createCosts(renderer: THREE.WebGLRenderer, scene: THREE.Scene, timed: (work: () => void) => number, draw: () => void, switches: Switch[]) {
  const nameOf = (mesh: THREE.Mesh): string => {
    const own = [mesh.material].flat()[0]?.userData.cost as string | undefined;
    if (own) return own;
    for (let o: THREE.Object3D | null = mesh; o; o = o.parent) if (o.userData.cost) return o.userData.cost as string;
    return "map";
  };
  const gather = (): Switch[] => {
    const groups = new Map<string, { o: THREE.Object3D; mask: number }[]>();
    scene.traverseVisible((o) => {
      if (!(o as THREE.Mesh).isMesh || !o.layers.mask) return;
      const part = nameOf(o as THREE.Mesh);
      const list = groups.get(part) ?? [];
      groups.set(part, list);
      list.push({ o, mask: o.layers.mask });
    });
    /* Layers and not `visible`: hiding a parent would take its lights away and make every material set up again. */
    return [...groups].map(([part, list]) => ({
      part,
      off: () => list.forEach((q) => (q.o.layers.mask = 0)),
      on: () => list.forEach((q) => (q.o.layers.mask = q.mask)),
    }));
  };
  const time = (): number => {
    timed(draw);
    return middle(Array.from({ length: TRIES }, () => timed(draw)));
  };
  let todo: Switch[] = [];
  let parts: Cost[] = [];
  let whole: number[] = [];
  return {
    start(): void {
      todo = [...switches, ...gather()];
      parts = [];
      whole = [];
    },
    stop(): void {
      todo = [];
    },
    /** Call once a frame. Hands back the report when the last part is done. */
    step(think: number): CostReport | null {
      const next = todo.pop();
      if (!next) return null;
      const all = time();
      whole.push(all);
      next.off();
      let without = all;
      try {
        without = time();
      } finally {
        next.on();
      }
      parts.push({ part: next.part, ms: Math.max(0, all - without) });
      if (todo.length) return null;
      const info = renderer.info;
      const auto = info.autoReset;
      info.autoReset = false;
      info.reset();
      draw();
      const { calls, triangles } = info.render;
      info.autoReset = auto;
      const ms = middle(whole);
      return { draw: ms, think, fps: 1000 / Math.max(0.1, ms + think), calls, triangles, parts: parts.sort((a, b) => b.ms - a.ms) };
    },
  };
}
