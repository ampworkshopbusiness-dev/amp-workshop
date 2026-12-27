import * as T from "three";
import { cutCrowd } from "../../src/ride/detail";

/** A crowd cut into tiles still has every one in its place and color, and is sent once. */
let bad = 0;
const ok = (pass: boolean, what: string) => {
  if (!pass) bad++;
  console.log(`${pass ? "ok  " : "FAIL"} ${what}`);
};
const N = 400;
const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), N);
const m = new T.Matrix4();
const c = new T.Color();
for (let i = 0; i < N; i++) {
  mesh.setMatrixAt(i, m.makeTranslation(i * 5 - 700, 0, (i % 7) * 60));
  mesh.setColorAt(i, new T.Color(i / N, 0, 0));
}
const parts = cutCrowd(T, mesh);
const all = parts.flatMap((p) =>
  Array.from({ length: p.count }, (_, n) => {
    p.getMatrixAt(n, m);
    p.getColorAt(n, c);
    return { x: m.elements[12], red: c.r, inside: p.boundingSphere!.distanceToPoint(new T.Vector3().setFromMatrixPosition(m)) <= 0 };
  }),
);
ok(all.length === N && new Set(all.map((a) => a.x)).size === N, `${N} in ${parts.length} tiles, none lost or doubled`);
ok(all.every((a) => Math.abs(a.red - (a.x + 700) / 5 / N) < 1e-5), "each kept its own color");
ok(all.every((a) => a.inside), "each tile knows how far it reaches, so none vanishes early");
ok(mesh.count === 0 && parts.every((p) => p.parent === mesh && p.instanceMatrix.usage === T.StaticDrawUsage), "nothing is drawn twice, and tiles are sent once");
console.log(bad ? `CROWD CHECK: ${bad} failed` : "CROWD CHECK OK");
if (bad) process.exit(1);
