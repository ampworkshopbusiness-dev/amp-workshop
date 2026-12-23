import type * as THREE from "three";
import { copy } from "../../data/copy";
import { NEON } from "./downtown";

type Three = typeof import("three");

/**
 * The screens over the city, all of them for the workshop itself. Eight ads share one picture:
 * four wide ones on the left half, four tall ones on the right. The material shows each screen a
 * different ad every few seconds, so a street full of them is still a single draw.
 */
export function createAds(T: Three, time: { value: number }, high: boolean) {
  const size = high ? 2048 : 1024;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  const css = (n: number, a = 1) => `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  /* Drawn as if the sheet were 2048 across, whatever it really is. */
  const text = (words: string, x: number, y: number, px: number, color: string, maxW: number, glow = "", align: CanvasTextAlign = "left") => {
    if (!g) return;
    let s = px;
    do g.font = `900 ${s}px "Arial Narrow", Arial, Helvetica, sans-serif`;
    while (g.measureText(words).width > maxW && (s -= 2) > 14);
    g.textAlign = align;
    g.shadowColor = glow || "transparent";
    g.shadowBlur = glow ? 26 * (size / 2048) : 0;
    g.fillStyle = color;
    g.fillText(words, x, y);
    g.shadowBlur = 0;
  };
  /** Words broken to fit, biggest that fills the space. */
  const block = (words: string, x: number, y: number, w: number, h: number, color: string, glow: string) => {
    if (!g) return;
    for (let s = 190; s > 30; s -= 6) {
      g.font = `900 ${s}px "Arial Narrow", Arial, Helvetica, sans-serif`;
      const lines: string[] = [];
      for (const word of words.toUpperCase().split(" ")) {
        const next = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
        if (lines.length && g.measureText(next).width <= w) lines[lines.length - 1] = next;
        else lines.push(word);
      }
      if (lines.length * s * 0.98 > h || lines.some((l) => (g as CanvasRenderingContext2D).measureText(l).width > w)) continue;
      lines.forEach((l, i) => text(l, x, y + s * 0.82 + i * s * 0.98, s, color, w + 4, glow));
      return;
    }
  };
  const bolt = (x: number, y: number, s: number, color: string) => {
    if (!g) return;
    g.fillStyle = color;
    g.beginPath();
    [[0.58, 0], [0.12, 0.56], [0.46, 0.56], [0.36, 1], [0.88, 0.38], [0.52, 0.38]].forEach(([u, v]) => g.lineTo(x + u * s, y + v * s));
    g.fill();
  };
  /** A wheel, spokes and all, half off the edge of the ad. */
  const wheel = (x: number, y: number, r: number, color: number) => {
    if (!g) return;
    g.strokeStyle = css(color, 0.85);
    g.lineWidth = r * 0.13;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.stroke();
    g.lineWidth = r * 0.025;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * 6.2832;
      g.beginPath();
      g.moveTo(x + Math.cos(a + 0.3) * r * 0.16, y + Math.sin(a + 0.3) * r * 0.16);
      g.lineTo(x + Math.cos(a) * r * 0.93, y + Math.sin(a) * r * 0.93);
      g.stroke();
    }
    g.beginPath();
    g.arc(x, y, r * 0.16, 0, 7);
    g.fillStyle = css(color, 0.9);
    g.fill();
  };
  const ads = copy.labs.ride.city.ads;
  if (g) {
    g.scale(size / 2048, size / 2048);
    g.fillStyle = "#06060c";
    g.fillRect(0, 0, 2048, 2048);
    g.textBaseline = "alphabetic";
    const draw = (i: number, x: number, y: number, w: number, h: number) => {
      const ad = ads.list[i % ads.list.length];
      const [a, b] = [NEON[i % NEON.length], NEON[(i + 2) % NEON.length]];
      const tall = h > w;
      g.save();
      g.beginPath();
      g.rect(x, y, w, h);
      g.clip();
      const back = g.createLinearGradient(x, y, x + w, y + h);
      back.addColorStop(0, css(a, 0.95));
      back.addColorStop(0.42, "#1a0b2e");
      back.addColorStop(1, "#070a18");
      g.fillStyle = back;
      g.fillRect(x, y, w, h);
      /* Slashes of the second color, then the wheel. */
      g.fillStyle = css(b, 0.2);
      for (let k = 0; k < 4; k++) {
        const o = w * (0.5 + k * 0.17);
        g.beginPath();
        [[o, 0], [o + w * 0.08, 0], [o - h * 0.3 + w * 0.08, h], [o - h * 0.3, h]].forEach(([u, v]) => g.lineTo(x + u, y + v));
        g.fill();
      }
      if (tall) wheel(x + w * 0.72, y + h * 0.8, w * 0.44, b);
      else wheel(x + w * 0.9, y + h * 0.62, h * 0.46, b);
      const pad = 34;
      bolt(x + pad, y + pad, 62, "#ffffff");
      text(ads.name, x + pad + 72, y + pad + 50, 50, "#ffffff", w - pad * 2 - 72);
      if (tall) block(ad.title, x + pad, y + 140, w - pad * 2, h * 0.42, "#ffffff", css(a));
      else block(ad.title, x + pad, y + 122, w * 0.72, h - 250, "#ffffff", css(a));
      text(ad.sub, x + pad, y + h - (tall ? 118 : 86), 44, css(b), tall ? w - pad * 2 : w * 0.66);
      g.fillStyle = "rgba(4,5,12,.8)";
      g.fillRect(x, y + h - 66, w, 66);
      text(ads.site, x + pad, y + h - 20, 42, "#ffffff", w - pad * 2);
      g.strokeStyle = css(b);
      g.lineWidth = 12;
      g.strokeRect(x + 8, y + 8, w - 16, h - 16);
      g.restore();
    };
    for (let i = 0; i < 4; i++) {
      draw(i, 0, i * 512, 1024, 512);
      draw(i + 4, 1024 + (i % 2) * 512, Math.floor(i / 2) * 1024, 512, 1024);
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = high ? 8 : 4;

  /** Turns a plain sign material into a screen: the ad changes, tears as it does, and has scan lines. */
  const screen = (mat: THREE.Material) => {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = time;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;\nuniform float uTime;").replace(
        "#include <map_fragment>",
        `float wide = step(vMapUv.x, 0.5);
vec2 cell = mix(vec2(0.25, 0.5), vec2(0.5, 0.25), wide);
vec2 from = vec2(mix(0.5, 0.0, wide), 0.0);
vec2 spot = floor((vMapUv - from) / cell);
vec2 at = (vMapUv - from) / cell - spot;
float id = fract(sin(dot(floor(vAt.xz / 30.0), vec2(12.9, 78.2))) * 43758.5);
float beat = uTime / 6.5 + id * 4.0;
float turn = floor(beat);
float tear = smoothstep(0.07, 0.0, fract(beat)) + smoothstep(0.95, 1.0, fract(beat));
float now = mod(spot.x + spot.y * 2.0 * (1.0 - wide) + spot.y * wide + turn, 4.0);
vec2 pick = mix(vec2(mod(now, 2.0), floor(now / 2.0)), vec2(0.0, now), wide);
at.x = clamp(at.x + tear * 0.16 * sin(floor(at.y * 26.0) * 12.7 + turn), 0.004, 0.996);
vec4 ad = textureGrad(map, from + (pick + at) * cell, dFdx(vMapUv), dFdy(vMapUv));
ad.rgb *= 0.9 + 0.1 * sin(vAt.y * 34.0) + 0.12 * smoothstep(0.05, 0.0, abs(fract(uTime * 0.17 + id) - at.y)) + tear * 0.7;
diffuseColor *= ad;`,
      );
    };
    return mat;
  };

  /** A screen `w` by `h`: ads on both big faces and a dark edge. Wide ones are 2:1, tall ones 1:2. */
  const card = (tall: boolean, pick: number, w: number, h: number, depth: number): THREE.BufferGeometry => {
    const i = Math.abs(pick) % 4;
    const [u, v, cw, ch] = tall ? [0.5 + (i % 2) * 0.25, Math.floor(i / 2) * 0.5, 0.25, 0.5] : [0, i * 0.25, 0.5, 0.25];
    const geo = new T.BoxGeometry(w, h, depth);
    const uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) {
      const face = k >= 16;
      /* Kept off the exact edge, so a corner never reads the ad next door. */
      const [a, b] = face ? [0.002 + uv.getX(k) * 0.996, 0.002 + uv.getY(k) * 0.996] : [0.06, 0.05];
      uv.setXY(k, u + a * cw, v + b * ch);
    }
    return geo;
  };
  return { texture, screen, card };
}
