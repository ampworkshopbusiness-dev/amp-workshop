import type * as THREE from "three";

type Three = typeof import("three");

/**
 * Lightning while it rains: a forked bolt far off, a cold light on everything, and one soft flash.
 *
 * Strikes are at least nine seconds apart and never strobe. With reduced motion there is no flash
 * at all, only the thunder. `strike` hands back how long the thunder takes to arrive.
 */
export function createLightning(T: Three, scene: THREE.Scene, opts: { still: boolean }) {
  const sky = new T.HemisphereLight(0xbfd4ff, 0x39465c, 0);
  scene.add(sky);
  const fade = { value: 0 };
  const veil = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { uFade: fade },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: "varying float vY; void main() { vY = uv.y; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: "uniform float uFade; varying float vY; void main() { gl_FragColor = vec4(vec3(0.42, 0.5, 0.78) * uFade * (0.06 + 0.24 * smoothstep(0.35, 1.0, vY)), 1.0); }",
    }),
  );
  veil.frustumCulled = false;
  veil.renderOrder = 40;
  veil.visible = false;
  const boltMat = new T.MeshBasicMaterial({ color: 0xdfe8ff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false, toneMapped: false });
  const bolt = new T.Mesh(new T.BufferGeometry(), boltMat);
  bolt.frustumCulled = false;
  bolt.visible = false;
  scene.add(veil, bolt);

  const draw = () => {
    const pos: number[] = [];
    const run = (x: number, y: number, wide: number, forks: number) => {
      while (y > 0 && wide > 0.12) {
        const [nx, ny] = [x + (Math.random() - 0.5) * 17, y - 5 - Math.random() * 9];
        pos.push(x - wide, y, 0, x + wide, y, 0, nx - wide, ny, 0, nx - wide, ny, 0, x + wide, y, 0, nx + wide, ny, 0);
        if (forks > 0 && Math.random() < 0.28) run(nx, ny, wide * 0.5, forks - 1);
        [x, y] = [nx, ny];
        wide *= forks < 2 ? 0.86 : 0.985;
      }
    };
    run(0, 170, 0.85, 2);
    bolt.geometry.dispose();
    bolt.geometry = new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  };

  /* One bolt to begin with, so the loading screen has something to get ready. */
  draw();
  let wait = 5 + Math.random() * 6;
  let t = 9;
  const ahead = new T.Vector3();
  let asked: [number, number] | null = null;
  let last: [number, number] = [0, 200];
  return {
    /** Returns seconds until the thunder, once, on the frame it strikes. */
    step(dt: number, on: boolean, camera: THREE.Camera, own = true): number | null {
      let thunder: number | null = null;
      /* In a room only the host makes lightning: `own` false waits for it to be asked for. */
      if (on && (own || wait <= 0)) wait -= dt;
      if (on && wait <= 0) {
        wait = 11 + Math.random() * 15;
        t = 0;
        const far = asked?.[1] ?? 190 + Math.random() * 110;
        if (asked) ahead.set(Math.sin(asked[0]), 0, -Math.cos(asked[0]));
        else camera.getWorldDirection(ahead).setY(0).normalize().applyAxisAngle(sky.up, (Math.random() - 0.5) * 1.1);
        last = [Math.atan2(ahead.x, -ahead.z), far];
        asked = null;
        bolt.position.copy(camera.position).addScaledVector(ahead, far).setY(0);
        bolt.rotation.y = Math.atan2(-ahead.x, -ahead.z);
        if (!opts.still) draw();
        thunder = far / 160;
      }
      t += dt;
      /* One rise, a small second glow, then a slow fade. */
      const glow = opts.still || !on ? 0 : Math.min(1, t / 0.05) * Math.exp(-t * 3.4) + 0.35 * Math.max(0, 1 - Math.abs(t - 0.42) / 0.16);
      const lit = glow > 0.01;
      fade.value = glow;
      sky.intensity = lit ? glow * 1.7 : 0;
      veil.visible = lit;
      bolt.visible = lit && t < 0.55;
      boltMat.opacity = Math.min(1, glow * 1.3);
      return thunder;
    },
    /** Strikes at once: that way and that far off, or somewhere ahead. */
    now(way?: number, far?: number): void {
      wait = 0;
      asked = way === undefined || far === undefined ? null : [way, Math.min(400, Math.max(100, far))];
    },
    /** Where the last bolt came down: heading and metres. */
    last: () => last,
    dispose(): void {
      scene.remove(sky, veil, bolt);
      veil.geometry.dispose();
      veil.material.dispose();
      bolt.geometry.dispose();
      boltMat.dispose();
      sky.dispose();
    },
  };
}
