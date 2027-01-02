import type * as THREE from "three";

type Three = typeof import("three");
type RGB = [number, number, number];

/** Quads collected into one mesh. */
export class Sheet {
  pos: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  vert(p: RGB, u = 0, v = 0, c: RGB = [1, 1, 1]): number {
    this.pos.push(...p);
    this.uv.push(u, v);
    this.col.push(...c);
    return this.pos.length / 3 - 1;
  }
  quad(a: RGB, b: RGB, c: RGB, d: RGB, uv: [number, number, number, number] = [0, 0, 1, 1], tint: RGB = [1, 1, 1]) {
    const i = this.vert(a, uv[0], uv[1], tint);
    this.vert(b, uv[2], uv[1], tint);
    this.vert(c, uv[2], uv[3], tint);
    this.vert(d, uv[0], uv[3], tint);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  build(T: Three): THREE.BufferGeometry {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new T.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}
