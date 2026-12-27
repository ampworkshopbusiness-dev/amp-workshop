import type * as THREE from "three";

type Three = typeof import("three");
/** How high the walls stand, how far off the middle of the street, and how far ahead they are lit. */
const HIGH = 4.2;
const HALF = 8.6;
const SEE = 190;
const GAP = 7;

/**
 * The street race's way round: glowing see-through walls down both sides of the route, closed
 * across every wrong turn, and arrows painted on the road between them. `way` is the route
 * as street corners; `heightAt` keeps everything on the ground.
 */
export function createRaceRoute(T: Three, scene: THREE.Object3D, way: [number, number][], heightAt: (x: number, z: number) => number) {
  const root = new T.Group();
  root.visible = false;
  scene.add(root);
  const n = way.length;
  const dir = (i: number): [number, number] => {
    const [a, b] = [way[Math.max(0, Math.min(n - 2, i))], way[Math.max(0, Math.min(n - 2, i)) + 1]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]));

  const pos: number[] = [];
  /** Along the wall, and up it. */
  const uv: number[] = [];
  /** Metres round the route, and 1 near a corner. */
  const info: number[] = [];
  for (const side of [-1, 1]) {
    /* Each corner of a wall is where its two streets' edges meet. */
    const edge = way.map(([x, z], i): [number, number] => {
      const [ax, az] = dir(i - 1);
      const [bx, bz] = dir(i);
      const straight = i === 0 || i === n - 1 || ax * bx + az * bz > 0.99;
      return straight ? [x - bz * side * HALF, z + bx * side * HALF] : [x + (-az - bz) * side * HALF, z + (ax + bx) * side * HALF];
    });
    let run = 0;
    for (let i = 0; i + 1 < n; i++) {
      const [[x0, z0], [x1, z1]] = [edge[i], edge[i + 1]];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const k = Math.max(1, Math.round(len / 8));
      for (let q = 0; q < k; q++) {
        const at = (t: number) => {
          const [x, z] = [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t];
          const m = cum[i] + (cum[i + 1] - cum[i]) * t;
          return { x, z, y: heightAt(x, z), u: run + len * t, m, turn: Math.max(0, 1 - Math.min(m - cum[i], cum[i + 1] - m) / 26) };
        };
        const [a, b] = [at(q / k), at((q + 1) / k)];
        for (const [p, up] of [[a, 0], [b, 0], [b, 1], [a, 0], [b, 1], [a, 1]] as const) {
          pos.push(p.x, p.y + 0.05 + up * HIGH, p.z);
          uv.push(p.u, up);
          info.push(p.m, p.turn);
        }
      }
      run += len;
    }
  }
  const wallGeo = new T.BufferGeometry();
  wallGeo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  wallGeo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  wallGeo.setAttribute("info", new T.Float32BufferAttribute(info, 2));
  const look = { time: { value: 0 }, at: { value: 0 }, see: { value: SEE } };
  const wallMat = new T.ShaderMaterial({
    uniforms: look,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: `attribute vec2 info; varying vec2 vUv; varying vec2 vInfo;
      void main() { vUv = uv; vInfo = info; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    /* Chevrons that run the way you should ride, brighter at a corner, with a hot line top and bottom. */
    fragmentShader: `uniform float time; uniform float at; uniform float see; varying vec2 vUv; varying vec2 vInfo;
      void main() {
        float d = vInfo.x - at;
        float near = smoothstep(-26.0, -4.0, d) * (1.0 - smoothstep(see * 0.45, see, d));
        if (near < 0.01) discard;
        float bend = abs(vUv.y - 0.5) * 2.4;
        float chev = smoothstep(0.62, 0.7, fract((vUv.x + bend - time * 9.0) / 5.0));
        float rim = smoothstep(0.95, 1.0, vUv.y) + (1.0 - smoothstep(0.0, 0.04, vUv.y));
        vec3 col = mix(vec3(0.1, 0.89, 1.0), vec3(1.0, 0.18, 0.58), vInfo.y);
        float a = (0.07 + chev * (0.16 + 0.42 * vInfo.y) * (1.0 - 0.35 * vUv.y) + rim * 0.85) * near;
        gl_FragColor = vec4(col * a, a);
      }`,
  });
  const wall = new T.Mesh(wallGeo, wallMat);
  wall.frustumCulled = false;
  wall.renderOrder = 6;
  root.add(wall);

  /* Arrows on the road. Round a corner they swing from one street into the next. */
  const arrow = new T.Shape();
  for (const [i, [x, y]] of [[0, 1.5], [1.5, -0.1], [1.5, -1.3], [0, 0.3], [-1.5, -1.3], [-1.5, -0.1]].entries()) if (i) arrow.lineTo(x, y);
  else arrow.moveTo(x, y);
  const arrowGeo = new T.ShapeGeometry(arrow).rotateX(-Math.PI / 2);
  const total = cum[n - 1];
  const marks: { m: number; turn: boolean }[] = [];
  const spots: THREE.Matrix4[] = [];
  const up = new T.Vector3(0, 1, 0);
  const one = new T.Vector3(1, 1, 1);
  for (let m = 6; m < total; m += GAP) {
    let i = 0;
    while (i < n - 2 && cum[i + 1] < m) i++;
    const [d, e] = [dir(i), dir(i + 1)];
    let [x, z] = [way[i][0] + d[0] * (m - cum[i]), way[i][1] + d[1] * (m - cum[i])];
    let yaw = Math.atan2(d[0], -d[1]);
    /* Within a few metres of a corner: on the curve between the two streets. */
    const ahead = cum[i + 1] - m;
    const behind = m - cum[i];
    const R = 8;
    const bend = (corner: number, a: [number, number], b: [number, number], k: number) => {
      const c = way[corner];
      const [p0, p2] = [[c[0] - a[0] * R, c[1] - a[1] * R], [c[0] + b[0] * R, c[1] + b[1] * R]];
      const u = 1 - k;
      [x, z] = [u * u * p0[0] + 2 * u * k * c[0] + k * k * p2[0], u * u * p0[1] + 2 * u * k * c[1] + k * k * p2[1]];
      yaw = Math.atan2(a[0] * u + b[0] * k, -(a[1] * u + b[1] * k));
    };
    if (ahead < R && i < n - 2) bend(i + 1, d, e, (R - ahead) / (2 * R));
    else if (behind < R && i > 0) bend(i, dir(i - 1), d, 0.5 + behind / (2 * R));
    marks.push({ m, turn: (ahead < 26 && i < n - 2) || (behind < 14 && i > 0) });
    spots.push(new T.Matrix4().compose(new T.Vector3(x, heightAt(x, z) + 0.09, z), new T.Quaternion().setFromAxisAngle(up, -yaw), one));
  }
  const arrowMat = new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const arrows = new T.InstancedMesh(arrowGeo, arrowMat, spots.length);
  spots.forEach((q, i) => arrows.setMatrixAt(i, q));
  arrows.frustumCulled = false;
  arrows.renderOrder = 5;
  const ink = new T.Color();
  arrows.setColorAt(0, ink);
  root.add(arrows);
  return {
    root,
    /** `at` is metres ridden so far, or null when there is no race. */
    set(at: number | null, now: number) {
      root.visible = at !== null;
      if (at === null) return;
      look.time.value = now;
      look.at.value = at;
      marks.forEach((q, i) => {
        const d = q.m - at;
        const near = d < -8 ? 0 : Math.min(1, (d + 8) / 6) * Math.max(0, 1 - Math.max(0, d - 60) / 90);
        const pulse = 0.5 + 0.5 * Math.max(0, Math.sin((q.m / GAP) * 0.9 - now * 7)) ** 3;
        ink.setHex(q.turn ? 0xff2e93 : 0x19e3ff).multiplyScalar(near * pulse);
        arrows.setColorAt(i, ink);
      });
      if (arrows.instanceColor) arrows.instanceColor.needsUpdate = true;
    },
    dispose() {
      scene.remove(root);
      wallGeo.dispose();
      wallMat.dispose();
      arrowGeo.dispose();
      arrowMat.dispose();
      arrows.dispose();
    },
  };
}
