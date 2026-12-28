/**
 * Writes a gzipped copy of each 3D model into dist (`ultra-bee.glb` becomes `ultra-bee.bin`). The host
 * does not compress .glb files, so the page asks for the small one and unpacks it (glbParts.ts).
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const dir = "dist/models/";
let [before, after] = [0, 0];
for (const name of readdirSync(dir).filter((f) => f.endsWith(".glb"))) {
  const whole = readFileSync(dir + name);
  const small = gzipSync(whole, { level: 9 });
  writeFileSync(dir + name.replace(/\.glb$/, ".bin"), small);
  before += whole.length;
  after += small.length;
}
console.log(`[models] ${(before / 1e6).toFixed(1)} MB packed to ${(after / 1e6).toFixed(1)} MB`);
