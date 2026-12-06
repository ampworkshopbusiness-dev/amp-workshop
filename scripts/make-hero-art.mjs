/**
 * Turns the owner's reference picture into the hero art asset.
 *
 *   npm run hero:art
 *
 * Reads `scripts/fixtures/hero-source.png` and writes `public/img/hero-bike.png`: the same
 * picture with its ink turned white and its transparency kept. `hero.tsx` uses that file as a
 * luminance mask and paints the theme's frame colour through it, which is why the ink has to be
 * white - a black picture would mask out everything and the bike would be invisible.
 *
 * Not part of the build, and needs no dependencies. Run it only when the fixture changes; the
 * asset in `public/img` is generated output, so editing it is the wrong move.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const SRC = path.join(import.meta.dirname, "fixtures", "hero-source.png");
const OUT = path.resolve(import.meta.dirname, "..", "public", "img", "hero-bike.png");

/* ---------------------------------- decode ---------------------------------- */
const buf = fs.readFileSync(SRC);
let o = 8;
const idat = [];
let w = 0;
let h = 0;
let ch = 4;
while (o < buf.length) {
  const len = buf.readUInt32BE(o);
  const type = buf.toString("ascii", o + 4, o + 8);
  const d = buf.subarray(o + 8, o + 8 + len);
  if (type === "IHDR") {
    w = d.readUInt32BE(0);
    h = d.readUInt32BE(4);
    ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[d[9]];
  }
  if (type === "IDAT") idat.push(d);
  o += 12 + len;
}
if (ch !== 4) throw new Error(`${SRC} is not RGBA - flatten it to a transparent PNG first`);

/** Undo the per-scanline filters, so `px` is plain RGBA. */
const raw = zlib.inflateSync(Buffer.concat(idat));
const stride = w * ch;
const px = Buffer.alloc(h * stride);
let p = 0;
for (let y = 0; y < h; y++) {
  const f = raw[p++];
  for (let x = 0; x < stride; x++) {
    const cur = raw[p + x];
    const la = x >= ch ? px[y * stride + x - ch] : 0;
    const up = y > 0 ? px[(y - 1) * stride + x] : 0;
    const ul = x >= ch && y > 0 ? px[(y - 1) * stride + x - ch] : 0;
    let v;
    if (f === 0) v = cur;
    else if (f === 1) v = cur + la;
    else if (f === 2) v = cur + up;
    else if (f === 3) v = cur + ((la + up) >> 1);
    else {
      const qa = Math.abs(up - ul);
      const qb = Math.abs(la - ul);
      const qc = Math.abs(la - up);
      v = cur + (qa <= qb && qa <= qc ? la : qb <= qc ? up : la);
    }
    px[y * stride + x] = v & 255;
  }
  p += stride;
}

/* ---------------------------------- recolour --------------------------------- */
const body = Buffer.alloc(h * w * 4);
let ink = 0;
for (let i = 0; i < w * h; i++) {
  const a = px[i * ch + 3];
  body[i * 4] = 255;
  body[i * 4 + 1] = 255;
  body[i * 4 + 2] = 255;
  body[i * 4 + 3] = a;
  if (a >= 128) ink++;
}
if (ink < w * h * 0.02) throw new Error("almost nothing in the picture - is this the right file?");

/* ----------------------------------- encode ----------------------------------- */
const table = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
const crc = (b) => {
  let c = -1;
  for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const head = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc(head));
  return Buffer.concat([len, head, sum]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(w, 0);
ihdr.writeUInt32BE(h, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
const rows = Buffer.alloc(h * (1 + w * 4));
for (let y = 0; y < h; y++) {
  rows[y * (1 + w * 4)] = 0; // filter: none
  body.copy(rows, y * (1 + w * 4) + 1, y * w * 4, (y + 1) * w * 4);
}
fs.writeFileSync(
  OUT,
  Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]),
);
console.log(`${SRC} -> ${OUT}  ${w}x${h}, ${ink} ink px, ${(fs.statSync(OUT).size / 1024).toFixed(1)} kB`);
