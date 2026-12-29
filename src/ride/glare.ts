import type * as THREE from "three";

type Three = typeof import("three");
/** A lamp or sign the city lights at night. */
export interface Glow { x: number; y: number; z: number; color: number; size: number }

/** A hot middle, a long flat streak and four thin rays, the way a wet lens sees a light. */
function star(T: Three): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  if (g) {
    const img = g.createImageData(128, 128);
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) {
        const [u, v] = [(x - 63.5) / 63.5, (y - 63.5) / 63.5];
        const r = Math.hypot(u, v);
        const edge = Math.max(0, 1 - r) ** 1.5;
        const core = Math.exp(-r * r * 90) + 0.24 * Math.exp(-r * r * 11);
        const streak = 0.75 * Math.exp(-((v * 34) ** 2)) * Math.exp(-Math.abs(u) * 3.2);
        const rays = 0.4 * (Math.exp(-(((u - v) * 24) ** 2)) + Math.exp(-(((u + v) * 24) ** 2))) * Math.exp(-r * 6);
        const k = 255 * Math.min(1, (core + streak + rays) * edge);
        img.data.set([255, 255, 255, k], (y * 128 + x) * 4);
      }
    g.putImageData(img, 0, 0);
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

/**
 * Glare: the bike's own lamp when it points at the camera, sparks of light off its metal as it turns
 * under the sun or a street lamp, and a flare on every lamp and sign in the city after dark. The
 * city's are one draw together, however many there are.
 */
export function createGlare(T: Three, scene: THREE.Scene, bike: THREE.Object3D, steer: THREE.Object3D | undefined, o: { glows: Glow[]; lampColor: number; /** Ultra detail: brighter, wider glare. */ rich?: boolean }) {
  const more = o.rich ? 1.35 : 1;
  const tex = star(T);
  const mats: THREE.Material[] = [];
  const flare = (color: number) => {
    const m = new T.SpriteMaterial({ map: tex, color, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, fog: false });
    mats.push(m);
    const s = new T.Sprite(m);
    s.renderOrder = 8;
    scene.add(s);
    return s;
  };
  const lamp = flare(o.lampColor);
  /* Round metal that catches light: where it sits on the bike and which way the tube runs. */
  const METAL: { at: [number, number, number]; along: [number, number, number]; size: number }[] = [
    { at: [0.42, 1.06, 0.2], along: [0, 0, 1], size: 0.36 },
    { at: [0.42, 1.06, -0.22], along: [0, 0, 1], size: 0.3 },
    { at: [0.56, 0.62, 0.09], along: [-0.42, 0.9, 0], size: 0.3 },
    { at: [-0.08, 0.34, 0.12], along: [0.5, 0.1, 0.86], size: 0.26 },
  ];
  const glints = METAL.map((m) => ({ ...m, sprite: flare(0xffffff) }));

  const geo = new T.BufferGeometry();
  const pos = new Float32Array(o.glows.length * 3);
  const tint = new Float32Array(o.glows.length * 3);
  const c = new T.Color();
  o.glows.forEach((q, i) => {
    pos.set([q.x, q.y, q.z], i * 3);
    c.setHex(q.color).multiplyScalar(q.size);
    tint.set([c.r, c.g, c.b], i * 3);
  });
  geo.setAttribute("position", new T.BufferAttribute(pos, 3));
  geo.setAttribute("color", new T.BufferAttribute(tint, 3));
  const lampMat = new T.PointsMaterial({ map: tex, size: 10, vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false, blending: T.AdditiveBlending });
  const lamps = new T.Points(geo, lampMat);
  lamps.renderOrder = 7;
  lamps.frustumCulled = false;
  lamps.visible = false;
  if (o.glows.length) scene.add(lamps);

  /* The lights that move from sign to sign with the rider also light the bike's metal. */
  const near: THREE.PointLight[] = [];
  const [at, toLight, toEye, half, axis, fwd] = Array.from({ length: 6 }, () => new T.Vector3());
  let [day, rain] = [true, false];
  let found = false;
  return {
    set(isDay: boolean, isRain: boolean) {
      [day, rain] = [isDay, isRain];
      lamps.visible = !day;
      lampMat.opacity = (rain ? 0.78 : 0.55) * (o.rich ? 1.2 : 1);
      lampMat.size = (rain ? 13 : 10) * more;
    },
    /** `sun` is the way to the sun, or null when it is not shining on the bike. */
    step(camera: THREE.Camera, sun: THREE.Vector3 | null, on: boolean, skip: THREE.Object3D | null) {
      if (!found) {
        found = true;
        scene.traverse((n) => {
          if ((n as THREE.PointLight).isPointLight && n !== skip) near.push(n as THREE.PointLight);
        });
      }
      /* Straight into the lamp it blooms; a little to the side it is only a bright dot. */
      const from = steer ?? bike;
      lamp.position.set(0, 0, 0);
      from.localToWorld(lamp.position.set(0.72, 0.98, 0));
      fwd.set(0.72 + 1, 0.98 - 0.06, 0);
      from.localToWorld(fwd).sub(lamp.position).normalize();
      const facing = Math.max(0, toEye.copy(camera.position).sub(lamp.position).normalize().dot(fwd));
      const glare = on ? facing ** 10 * (day ? 0.4 : 1) + facing ** 3 * (day ? 0.08 : 0.3) : 0;
      lamp.visible = glare > 0.02;
      lamp.material.opacity = Math.min(1, glare);
      lamp.scale.setScalar((1.1 + 2.4 * glare) * more);

      let best: THREE.PointLight | null = null;
      if (!sun) for (const l of near) if (l.intensity > 2 && l.visible && (!best || l.position.distanceToSquared(bike.position) < best.position.distanceToSquared(bike.position))) best = l;
      const power = sun ? 1 : best ? Math.min(0.75, best.intensity / 18) * Math.max(0, 1 - best.position.distanceTo(bike.position) / 26) : 0;
      for (const g of glints) {
        g.sprite.visible = false;
        if (!on || power < 0.05) continue;
        bike.localToWorld(at.set(...g.at));
        axis.set(...g.along).normalize().transformDirection(bike.matrixWorld);
        if (sun) toLight.copy(sun);
        else toLight.copy(best!.position).sub(at).normalize();
        toEye.copy(camera.position).sub(at).normalize();
        /* A tube shines along the line where it stands square to both the light and the eye. */
        const off = half.copy(toLight).add(toEye).normalize().dot(axis);
        const shine = Math.exp(-((off / 0.13) ** 2)) * power;
        if (shine < 0.04) continue;
        g.sprite.visible = true;
        g.sprite.position.copy(at).addScaledVector(toEye, 0.06);
        g.sprite.material.opacity = shine * 0.85;
        g.sprite.scale.setScalar(g.size * (0.6 + shine) * more);
        if (sun) g.sprite.material.color.setHex(0xfff0d2);
        else g.sprite.material.color.copy(best!.color);
      }
    },
    dispose() {
      scene.remove(lamps, lamp, ...glints.map((g) => g.sprite));
      geo.dispose();
      lampMat.dispose();
      for (const m of mats) m.dispose();
      tex.dispose();
    },
  };
}
