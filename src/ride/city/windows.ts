import type * as THREE from "three";

/**
 * Real windows for the city's walls. A wall sheet marks its glass in the alpha channel; behind
 * that glass this shader looks into a room with walls, a ceiling lamp, furniture and sometimes a
 * blind, and lays the sky and the street over it as a reflection. It is all worked out per pixel,
 * so a tower full of rooms costs no more to draw than a flat wall.
 */
export interface WindowLook {
  time: { value: number };
  /** 0 by day, 1 at night. */
  night: { value: number };
  /** Sky overhead and along the horizon, for the reflection. */
  high: { value: THREE.Color };
  low: { value: THREE.Color };
  /** The way to the sun, for the flash off a pane, and how strong it is: 0 at night and in rain. */
  sun: { value: THREE.Vector3 };
  flash: { value: number };
}

const SHADER = `
{
  float pane = 1.0 - smoothstep(0.56, 0.9, sampledDiffuseColor.a);
  if (pane > 0.01) {
    vec2 cell = vMapUv * 4.0;
    float blur = max(fwidth(cell.x), fwidth(cell.y));
    vec2 id = floor(cell), f = cell - id;
    float a = winHash(id), b = winHash(id + 17.3), c = winHash(id + 41.9);
    if (distance(vWallAt, cameraPosition) > 85.0) {
      /* Far off, a window is one flat color: on or off. */
      vec3 lampFar = c < 0.5 ? vec3(1.0, 0.72, 0.4) : c < 0.76 ? vec3(0.86, 0.93, 1.0) : c < 0.85 ? vec3(1.0, 0.25, 0.62) : c < 0.94 ? vec3(0.2, 0.85, 1.0) : vec3(0.62, 0.4, 1.0);
      vec3 off = mix(vec3(0.045, 0.055, 0.065), vec3(0.006, 0.007, 0.012), uNight);
      vec3 flat0 = mix(off, mix(vec3(0.1), lampFar * (0.38 + 0.36 * b), uNight), step(1.0 - uLitShare, a));
      diffuseColor.rgb *= 1.0 - pane;
      totalEmissiveRadiance += pane * mix(flat0, uSkyLow, mix(0.4, 0.2, uNight));
    } else {
    vec3 N = normalize(vWallN);
    vec3 side = vec3(N.z, 0.0, -N.x);
    vec3 see = normalize(vWallAt - cameraPosition);
    float into = max(0.05, -dot(see, N));

    /* Where the line of sight lands inside a room one bay wide, one floor high and 4.6 m deep. */
    vec3 ray = vec3(dot(see, side) / 3.3, see.y / 3.5, into / 4.6);
    vec2 edge = vec2(ray.x > 0.0 ? 1.0 - f.x : f.x, ray.y > 0.0 ? 1.0 - f.y : f.y) / max(abs(ray.xy), 1e-4);
    float back = 1.0 / ray.z;
    float far = min(back, min(edge.x, edge.y));
    vec3 hit = vec3(f, 0.0) + ray * far;
    vec3 room;
    if (far == back) {
      room = vec3(0.8);
      /* A shelf, a sofa or a picture against the back wall. */
      float thing = step(abs(hit.x - 0.25 - b * 0.5), 0.12 + c * 0.16) * step(hit.y, 0.24 + a * 0.4);
      room *= 1.0 - 0.72 * thing;
      room *= 1.0 - 0.4 * step(abs(hit.x - 0.8 + c * 0.6), 0.09) * step(abs(hit.y - 0.64), 0.1);
    } else if (edge.y < edge.x) room = ray.y > 0.0 ? vec3(0.62) + 2.6 * step(length((hit.xz - 0.5) * vec2(1.0, 2.2)), 0.2) : vec3(0.34, 0.27, 0.22);
    else room = vec3(0.6);
    room *= 0.5 + 0.75 * hit.y * (1.0 - 0.45 * hit.z);
    /* From far off a room is only a glow. */
    room = mix(room, vec3(0.6), smoothstep(0.18, 0.6, blur));

    float on = step(1.0 - uLitShare, a);
    float shown = on;
    if (b > 0.8) shown *= smoothstep(-0.15, 0.15, sin(uTime * (0.1 + c * 0.4) + c * 60.0));
    if (b < 0.06) shown *= 0.5 + 0.5 * fract(sin(floor(uTime * 7.0) * 3.7 + c * 50.0) * 91.3);
    vec3 lamp = c < 0.5 ? vec3(1.0, 0.72, 0.4) : c < 0.76 ? vec3(0.86, 0.93, 1.0) : c < 0.85 ? vec3(1.0, 0.25, 0.62) : c < 0.94 ? vec3(0.2, 0.85, 1.0) : vec3(0.62, 0.4, 1.0);
    /* A blind part way down glows with the light behind it. */
    float drop = b > 0.45 && b < 0.72 ? 0.25 + 0.6 * fract(b * 37.0) : 0.0;
    float blind = step(1.0 - f.y, drop) * (1.0 - smoothstep(0.3, 0.7, blur));
    room = mix(room, vec3(0.42 + 0.1 * step(0.5, fract(f.y * 22.0))), blind);
    vec3 night = room * mix(vec3(0.008, 0.01, 0.018), lamp * (0.6 + 0.6 * b), shown);
    vec3 day = room * mix(vec3(0.07, 0.085, 0.1), vec3(0.17, 0.16, 0.13), shown);

    vec3 bounce = reflect(see, N);
    float up = clamp(bounce.y * 1.7 + 0.04, 0.0, 1.0);
    vec3 sky = mix(uSkyLow, uSkyHigh, up);
    /* The block across the street, in outline. */
    float block = floor(atan(bounce.z, bounce.x) * 9.0 + dot(floor(vWallAt.xz / 30.0), vec2(3.0, 7.0)));
    sky = mix(sky, uSkyLow * 0.35, step(bounce.y, 0.05 + 0.3 * winHash(vec2(block, 3.0))) * 0.8);
    float gloss = 0.1 + 0.9 * pow(1.0 - into, 4.0);
    vec3 glass = mix(mix(day, night, uNight), sky, mix(0.28, 0.16, uNight) + gloss * 0.6);
    /* Every pane sits a hair off true, so a wall flashes window by window as the bike goes by. */
    float hot = max(0.0, dot(normalize(bounce + side * (a - 0.5) * 0.07 + vec3(0.0, (b - 0.5) * 0.05, 0.0)), uSunDir));
    glass += uFlash * vec3(1.0, 0.86, 0.62) * (2.6 * pow(hot, 420.0) + 0.32 * pow(hot, 26.0));
    /* At night the street's neon runs down the glass at a low angle. */
    glass += uNight * 0.2 * gloss * lamp * smoothstep(9.0, 2.0, vWallAt.y);
    diffuseColor.rgb *= 1.0 - pane;
    totalEmissiveRadiance += glass * pane;
    }
  }
}`;

/** `share` is how many rooms have the light on. */
export function realWindows<M extends THREE.MeshLambertMaterial | THREE.MeshStandardMaterial>(m: M, look: WindowLook, share: number): M {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: look.time, uNight: look.night, uSkyHigh: look.high, uSkyLow: look.low, uSunDir: look.sun, uFlash: look.flash, uLitShare: { value: share } });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWallAt, vWallN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWallAt = position; vWallN = normal;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vWallAt, vWallN;
uniform float uTime, uNight, uLitShare;
uniform vec3 uSkyHigh, uSkyLow, uSunDir;
uniform float uFlash;
float winHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130) + 0.17); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }`,
      )
      .replace("#include <map_fragment>", `#include <map_fragment>\n${SHADER}`);
  };
  m.customProgramCacheKey = () => "real-windows";
  return m;
}
