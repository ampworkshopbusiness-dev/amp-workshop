import type * as THREE from "three";
import { copy } from "../../data/copy";
import type { Seat } from "../benches";
import type { Obstacle } from "../city/layout";
import { solid } from "../terrain";
import { createTrails } from "../trails";
import { trailside } from "../trailside";
import { COAST_TRAILS, TILE } from "./land";
import { bend, ROAD_END } from "./layout";

/** The footpaths up the hills beside the coast road, one set for every stretch of hillside between the towns. */
export function createCoastTrails(T: typeof import("three"), root: THREE.Object3D, o: {
  small: boolean;
  edge: number;
  ground(x: number, z: number): number;
  own<X extends { dispose(): void }>(x: X): X;
  paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.Texture;
}) {
  const { own, ground } = o;
  const solids: Obstacle[] = [];
  const seats: Seat[] = [];
  const path = own(solid(T, !o.small, { vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  const plain = own(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
  const names = copy.labs.ride.coastTrails;
  const signs = new Map<number, THREE.Material>();
  const sign = (n: number, miles: string) => {
    const have = signs.get(n);
    if (have) return have;
    const map = o.paint(512, 128, (g) => {
      g.fillStyle = "#4a2f1a";
      g.fillRect(0, 0, 512, 128);
      g.fillStyle = "#f3e9cf";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = "700 56px system-ui, sans-serif";
      g.fillText(names[n], 256, 50, 480);
      g.font = "600 34px system-ui, sans-serif";
      g.fillText(miles, 256, 102, 480);
    });
    const made = own(new T.MeshLambertMaterial({ map }));
    signs.set(n, made);
    return made;
  };
  for (let k = 0; (k + 1) * TILE < ROAD_END - 300; k++)
    COAST_TRAILS.forEach((list, n) => {
      const points = list.map(({ out, t }) => ((z) => [bend(z) - o.edge - out, z] as const)(-k * TILE - t));
      const { line } = createTrails([{ name: n, points }]).lines[0];
      const [x, z] = [points[points.length - 1][0] + 1.7, points[points.length - 1][1]];
      const rest = { x, z, y: ground(x, z), yaw: Math.PI / 2 };
      const group = trailside(T, { line, rest, ground, drawn: ground, path, plain, own, sign: (miles) => sign(n + (k % 2) * 2, miles) });
      root.add(group);
      seats.push(rest);
      solids.push({ x, z, r: 0.8, h: rest.y + 0.9, kind: "prop" });
    });
  return { solids, seats };
}
