import * as T from "three";
import { createCrowdReach } from "../../src/ride/detail";

/** Only the near part of a crowd is drawn, and what was changed while drawn stays changed. */
let bad = 0;
const ok = (pass: boolean, what: string) => {
  if (!pass) bad++;
  console.log(`${pass ? "ok  " : "FAIL"} ${what}`);
};
const geo = new T.BoxGeometry();
geo.computeBoundingSphere();
const N = 400;
const mesh = new T.InstancedMesh(geo, new T.MeshBasicMaterial(), N);
const m = new T.Matrix4();
for (let i = 0; i < N; i++) {
  mesh.setMatrixAt(i, m.makeTranslation(i * 5, 0, 0));
  mesh.setColorAt(i, new T.Color(i / N, 0, 0));
}
const list = createCrowdReach(mesh);
const drawn = () =>
  Array.from({ length: mesh.count }, (_, n) => {
    mesh.getMatrixAt(n, m);
    const c = new T.Color();
    mesh.getColorAt(n, c);
    return { x: m.elements[12], flat: m.elements[0] === 0, red: c.r };
  });
const right = (x: number, reach: number) => {
  const got = drawn();
  const want = Array.from({ length: N }, (_, i) => i * 5).filter((v) => Math.abs(v - x) < reach);
  return want.every((v) => got.some((g) => g.x === v)) && got.every((g) => Math.abs(g.x - x) < reach + 2 && Math.abs(g.red - g.x / 5 / N) < 1e-5);
};
list(0, 0, 200);
ok(mesh.count < 50 && right(0, 200), `${mesh.count} of ${N} drawn at one end, in their own colors`);
/* Knock the one at 100 down, the way the city does it. */
const at = drawn().findIndex((g) => g.x === 100);
mesh.getMatrixAt(at, m);
mesh.setMatrixAt(at, m.scale(new T.Vector3(0, 0, 0)));
list(1500, 0, 200);
ok(right(1500, 200), "the other end is drawn after riding there");
list(0, 0, 200);
ok(right(0, 200) && drawn().filter((g) => g.flat).map((g) => g.x).join() === "100", "back again, only the tree that was knocked down is gone");
list(0, 0, 1e6);
ok(mesh.count === N, "with no fog everything is drawn");
console.log(bad ? `CROWD CHECK: ${bad} failed` : "CROWD CHECK OK");
if (bad) process.exit(1);
