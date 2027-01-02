/** Anything standing at a spot, as wide as `r`. */
interface Spot {
  x: number;
  z: number;
  r: number;
}
const CELL = 16;

/**
 * Finds what is close to a point without looking at the whole coast: everything is filed by how far
 * down the road it is. A crash asks this hundreds of times a picture, so it has to be cheap.
 */
export function fileByRoad<S extends Spot>(list: S[]) {
  const cells = new Map<number, S[]>();
  const cell = (z: number) => Math.floor(z / CELL);
  for (const o of list)
    for (let i = cell(o.z - o.r); i <= cell(o.z + o.r); i++) {
      const have = cells.get(i);
      if (have) have.push(o);
      else cells.set(i, [o]);
    }
  /** Calls `found` once for each thing within `r` of the point. */
  return (x: number, z: number, r: number, found: (o: S) => void) => {
    const from = cell(z - r);
    for (let i = from; i <= cell(z + r); i++) {
      const here = cells.get(i);
      if (!here) continue;
      for (const o of here) {
        /* Something long is filed more than once. Only its first place counts. */
        if (i !== from && cell(o.z - o.r) < i) continue;
        const [dx, dz, far] = [o.x - x, o.z - z, r + o.r];
        if (dx * dx + dz * dz < far * far) found(o);
      }
    }
  };
}
