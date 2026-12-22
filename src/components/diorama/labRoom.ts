/**
 * The Lab's room: a battery pack on a bench in a dark warehouse, charging and discharging,
 * with the wall behind it covered in screens that plot what the pack is doing.
 */
import type * as THREE from "three";
import type { Diorama } from "./scenes";

type Three = typeof import("three");

export function createLabRoom(T: Three): Diorama {
  const scene = new T.Scene();
  scene.background = new T.Color(0x04060b);
  scene.fog = new T.Fog(0x04060b, 5, 15);
  const camera = new T.PerspectiveCamera(42, 1.4, 0.05, 40);
  const owned: { dispose(): void }[] = [];
  const own = <O extends { dispose(): void }>(o: O): O => (owned.push(o), o);
  const mat = (color: number, roughness: number, metalness: number, more: THREE.MeshStandardMaterialParameters = {}) => own(new T.MeshStandardMaterial({ color, roughness, metalness, ...more }));
  const put = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D = scene) => {
    const o = new T.Mesh(own(geo), m);
    o.position.set(x, y, z);
    to.add(o);
    return o;
  };
  const box = (w: number, h: number, d: number) => new T.BoxGeometry(w, h, d);
  const steel = mat(0x2a313c, 0.5, 0.7);
  const dark = mat(0x10141b, 0.8, 0.2);
  const line = own(new T.MeshBasicMaterial({ color: 0x35c8ff }));
  const pink = own(new T.MeshBasicMaterial({ color: 0xd64bff }));

  /* The shell of the building: floor, back wall, roof trusses, racks fading into the dark. */
  put(new T.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), mat(0x14181f, 0.32, 0.45), 0, 0, 0);
  put(box(16, 6, 0.2), mat(0x151a23, 0.9, 0.1), 0, 3, -3.4);
  for (let i = -4; i <= 4; i++) put(box(0.12, 6, 0.16), steel, i * 1.9, 3, -3.25);
  put(box(16, 0.03, 0.03), line, 0, 0.16, -3.2);
  put(box(16, 0.03, 0.03), pink, 0, 4.05, -3.2);
  for (const z of [-2, 1, 4]) {
    put(box(16, 0.14, 0.14), steel, 0, 4.9, z);
    put(box(16, 0.08, 0.08), steel, 0, 4.4, z);
    for (let i = -6; i <= 6; i++) put(box(0.05, 0.6, 0.05), steel, i * 1.15, 4.65, z).rotation.z = i % 2 ? 0.6 : -0.6;
  }
  for (const s of [-1, 1]) {
    for (const y of [0.5, 1.4, 2.3]) {
      put(box(1, 0.05, 5), steel, s * 4.8, y, -0.4);
      for (let i = 0; i < 6; i++) put(box(0.5, 0.36 + ((i * 7) % 3) * 0.08, 0.55), i % 3 ? dark : mat(0x24303f, 0.8, 0.1), s * 4.8, y + 0.24, -2.5 + i * 0.82);
    }
    for (const z of [-2.9, 2.1]) put(box(0.07, 3, 0.07), steel, s * 4.35, 1.5, z);
  }

  /* The bench. */
  put(box(2.7, 0.07, 1.15), mat(0x272d37, 0.38, 0.5), 0, 0.86, 0);
  put(box(2.72, 0.012, 0.012), line, 0, 0.885, 0.58);
  for (const x of [-1.25, 1.25]) for (const z of [-0.48, 0.48]) put(box(0.07, 0.84, 0.07), steel, x, 0.42, z);
  put(box(2.4, 0.04, 0.9), steel, 0, 0.24, 0);
  put(box(0.5, 0.26, 0.4), dark, -0.7, 0.39, 0);
  put(box(1.0, 0.008, 0.62), mat(0x0c3b46, 0.9, 0), 0, 0.9, 0);

  /* The pack: 13 groups of 4, nickel across the top, a case bottom and its board. */
  const COLS = 13;
  const ROWS = 4;
  const PX = 0.0565;
  const pack = new T.Group();
  pack.position.set(0, 0.92, 0);
  scene.add(pack);
  put(box(COLS * PX + 0.05, 0.03, ROWS * PX + 0.05), dark, 0, 0.012, 0, pack);
  const cells = own(new T.InstancedMesh(own(new T.CylinderGeometry(0.0255, 0.0255, 0.17, 18)), mat(0xffffff, 0.35, 0.15, { emissive: 0xffffff, emissiveIntensity: 0 }), COLS * ROWS));
  const cellGlow = own(new T.InstancedMesh(own(new T.CylinderGeometry(0.0262, 0.0262, 1, 18, 1, true).translate(0, 0.5, 0)), own(new T.MeshBasicMaterial({ transparent: true, opacity: 0.85 })), COLS * ROWS));
  const caps = own(new T.InstancedMesh(own(new T.CylinderGeometry(0.012, 0.014, 0.012, 12)), mat(0xc9ced6, 0.3, 0.9), COLS * ROWS));
  const m4 = new T.Matrix4();
  const spot = (c: number, r: number) => [(c - (COLS - 1) / 2) * PX, (r - (ROWS - 1) / 2) * PX] as const;
  const shell = new T.Color(0x1d3658);
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) {
      const i = c * ROWS + r;
      const [x, z] = spot(c, r);
      cells.setMatrixAt(i, m4.makeTranslation(x, 0.112, z));
      cells.setColorAt(i, shell);
      caps.setMatrixAt(i, m4.makeTranslation(x, 0.2, z));
    }
  }
  cellGlow.frustumCulled = false;
  pack.add(cells, cellGlow, caps);
  const nickel = mat(0xb9bfc9, 0.28, 0.95);
  /* Plates join the groups in series, two at a time. */
  for (let c = 0; c < COLS; c += 2) {
    const wide = c + 1 < COLS;
    put(box(PX * (wide ? 1.85 : 0.85), 0.003, ROWS * PX * 0.94), nickel, spot(c, 0)[0] + (wide ? PX / 2 : 0), 0.207, 0, pack);
  }
  put(box(0.4, 0.012, 0.055), mat(0x0d5a3a, 0.6, 0.1), 0.02, 0.05, ROWS * PX * 0.5 + 0.065, pack);
  for (let i = 0; i < 9; i++) put(box(0.022, 0.012, 0.022), dark, -0.14 + i * 0.04, 0.06, ROWS * PX * 0.5 + 0.065, pack);
  const wire = (color: number, pts: [number, number, number][], r = 0.006) =>
    put(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p))), 40, r, 7), mat(color, 0.5, 0), 0, 0, 0);
  wire(0xd12a2a, [[0.36, 1.12, 0.02], [0.52, 1.16, 0.04], [0.66, 0.95, 0.1], [0.85, 0.95, -0.02]], 0.011);
  wire(0x14161a, [[-0.36, 1.12, 0.05], [-0.2, 1.24, 0.25], [0.4, 0.94, 0.34], [0.85, 0.95, 0.06]], 0.011);

  /* A bench charger, a meter and a hand lamp. */
  put(box(0.34, 0.2, 0.34), mat(0x222a35, 0.5, 0.4), 1.02, 1.0, 0);
  const small = own(new T.MeshBasicMaterial({ color: 0x2effa4 }));
  put(box(0.16, 0.06, 0.004), small, 1.02, 1.05, 0.172);
  put(box(0.13, 0.03, 0.2), mat(0xe0a81c, 0.6, 0), -0.82, 0.915, 0.28).rotation.y = 0.4;
  put(new T.CylinderGeometry(0.012, 0.012, 0.75, 8), steel, -1.12, 1.26, -0.3);
  put(new T.CylinderGeometry(0.05, 0.12, 0.13, 20), steel, -0.98, 1.62, -0.24).rotation.z = 0.7;
  const lamp = new T.SpotLight(0xe8f2ff, 14, 5, 0.75, 0.7, 1.6);
  lamp.position.set(-0.9, 2.1, 0.5);
  lamp.target.position.set(0, 0.95, 0);
  const over = new T.SpotLight(0xbfe0ff, 26, 8, 0.6, 0.9, 1.5);
  over.position.set(0.6, 4.3, 1);
  over.target.position.set(0, 0.8, 0);
  const wash = new T.PointLight(0x2fb8ff, 9, 7, 1.6);
  wash.position.set(-1.2, 2.2, -2.2);
  const wash2 = new T.PointLight(0xb646ff, 8, 7, 1.6);
  wash2.position.set(2.2, 2.4, -2.2);
  scene.add(lamp, lamp.target, over, over.target, wash, wash2, new T.HemisphereLight(0x8fb4e8, 0x10131a, 0.5));

  /* The screens. Each one draws its own live plot onto a canvas. */
  type Draw = (g: CanvasRenderingContext2D, w: number, h: number, t: number, level: number) => void;
  const grid = (g: CanvasRenderingContext2D, w: number, h: number) => {
    g.fillStyle = "#050b16";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(120,170,230,.16)";
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x <= w; x += w / 8) (g.moveTo(x, 0), g.lineTo(x, h));
    for (let y = 0; y <= h; y += h / 5) (g.moveTo(0, y), g.lineTo(w, y));
    g.stroke();
  };
  const plot = (g: CanvasRenderingContext2D, w: number, h: number, color: string, f: (x: number) => number, fill = false) => {
    g.beginPath();
    for (let i = 0; i <= 80; i++) {
      const y = h * (1 - f(i / 80));
      if (i) g.lineTo((i / 80) * w, y);
      else g.moveTo(0, y);
    }
    g.strokeStyle = color;
    g.lineWidth = 4;
    g.shadowColor = color;
    g.shadowBlur = 12;
    g.stroke();
    g.shadowBlur = 0;
    if (!fill) return;
    g.lineTo(w, h);
    g.lineTo(0, h);
    g.globalAlpha = 0.14;
    g.fillStyle = color;
    g.fill();
    g.globalAlpha = 1;
  };
  /* A lithium cell's shape: a quick drop, a long flat middle, then a cliff. */
  const curve = (x: number) => 0.86 - 0.12 * (1 - Math.exp(-x * 9)) - 0.2 * x - 0.5 * Math.max(0, x - 0.86) * 5;
  const draws: Draw[] = [
    (g, w, h, _t, level) => {
      grid(g, w, h);
      plot(g, w, h, "#35c8ff", curve, true);
      const x = 1 - level;
      g.fillStyle = "#fff";
      g.beginPath();
      g.arc(x * w, h * (1 - curve(x)), 9, 0, 7);
      g.fill();
      g.fillStyle = "#dcecff";
      g.font = "700 40px system-ui, sans-serif";
      g.fillText(`${(39 + level * 15.6).toFixed(1)} V`, 24, h - 26);
    },
    (g, w, h, t) => {
      grid(g, w, h);
      for (const [k, c] of ["#ff4fa3", "#ffc53d", "#2effa4"].entries()) plot(g, w, h, c, (x) => 0.5 + 0.34 * Math.sin(x * 12 + t * 3 + (k * Math.PI * 2) / 3));
    },
    (g, w, h, t) => {
      grid(g, w, h);
      for (let i = 0; i < 13; i++) {
        const v = 0.62 + 0.13 * Math.sin(t * 0.8 + i * 1.7) + 0.05 * Math.sin(t * 2.1 + i);
        g.fillStyle = v > 0.68 ? "#2effa4" : v > 0.55 ? "#35c8ff" : "#ffc53d";
        g.fillRect(14 + (i * (w - 28)) / 13, h * (1 - v), (w - 28) / 13 - 7, h * v);
      }
    },
    (g, w, h, t) => {
      grid(g, w, h);
      plot(g, w, h, "#c77dff", (x) => 0.18 + 0.6 * Math.exp(-30 * ((((x * 1.4 - t * 0.22) % 1) + 1) % 1 - 0.4) ** 2), true);
    },
    (g, w, h, t) => {
      g.fillStyle = "#050b16";
      g.fillRect(0, 0, w, h);
      /* Heat across the pack, seen from above. */
      for (let x = 0; x < 13; x++)
        for (let y = 0; y < 6; y++) {
          const d = Math.hypot(x - 6 - Math.sin(t * 0.5) * 2, (y - 2.5) * 1.6);
          g.fillStyle = `hsl(${205 - Math.max(0, 1 - d / 7) * 190} 95% ${34 + Math.max(0, 1 - d / 7) * 26}%)`;
          g.fillRect((x * w) / 13 + 2, (y * h) / 6 + 2, w / 13 - 4, h / 6 - 4);
        }
    },
    (g, w, h, _t, level) => {
      g.fillStyle = "#050b16";
      g.fillRect(0, 0, w, h);
      g.lineWidth = 20;
      g.strokeStyle = "#12233d";
      g.beginPath();
      g.arc(w / 2, h * 0.6, h * 0.38, Math.PI * 0.85, Math.PI * 2.15);
      g.stroke();
      g.strokeStyle = "#2effa4";
      g.beginPath();
      g.arc(w / 2, h * 0.6, h * 0.38, Math.PI * 0.85, Math.PI * (0.85 + 1.3 * level));
      g.stroke();
      g.fillStyle = "#eafff4";
      g.font = "700 62px system-ui, sans-serif";
      g.textAlign = "center";
      g.fillText(`${Math.round(level * 100)}%`, w / 2, h * 0.7);
      g.textAlign = "left";
    },
  ];
  const wall: [number, number, number, number][] = [[-0.05, 2.35, 2.1, 1.2], [-1.95, 2.72, 1.45, 0.86], [1.85, 2.72, 1.45, 0.86], [-1.95, 1.74, 1.45, 0.86], [1.85, 1.74, 1.45, 0.86], [-3.4, 2.24, 1.2, 0.86]];
  const screens = draws.map((draw, i) => {
    const [x, y, w, h] = wall[i];
    const canvas = document.createElement("canvas");
    canvas.width = i ? 384 : 640;
    canvas.height = Math.round((canvas.width * h) / w);
    const map = own(new T.CanvasTexture(canvas));
    map.colorSpace = T.SRGBColorSpace;
    put(box(w + 0.06, h + 0.06, 0.06), dark, x, y, -3.1);
    put(new T.PlaneGeometry(w, h), own(new T.MeshBasicMaterial({ map, fog: false, toneMapped: false })), x, y, -3.065);
    return { draw, map, w: canvas.width, h: canvas.height, g: canvas.getContext("2d") };
  });

  const hot = new T.Color();
  const v = new T.Vector3();
  const s = new T.Vector3();
  const q = new T.Quaternion();
  let turn = 0;
  /** Where the camera stands and what it looks at, for each bench in the Lab. */
  const SPOTS = [
    { from: [0, 1.62, 2.35], at: [0, 1.3, -0.5] },
    { from: [0.05, 1.95, 0.9], at: [-0.05, 2.25, -3.1] },
    { from: [0.7, 1.7, 1.5], at: [1.3, 1.95, -3.1] },
  ].map((s) => ({ from: new T.Vector3(...s.from), at: new T.Vector3(...s.at) }));
  let spotNow = 0;
  const eye = SPOTS[0].from.clone();
  const aim = SPOTS[0].at.clone();
  return {
    scene,
    camera,
    film: true,
    step(dt, time, yaw) {
      /* Down and back up again, one group at a time. */
      const level = 0.5 + 0.44 * Math.cos(time * 0.32);
      for (let c = 0; c < COLS; c++) {
        const fill = Math.min(1, Math.max(0.05, level * COLS - c + Math.sin(time * 3 + c) * 0.03));
        hot.setHSL(fill > 0.5 ? 0.44 : 0.09 + fill * 0.2, 0.95, 0.3 + 0.12 * fill);
        for (let r = 0; r < ROWS; r++) {
          const [x, z] = spot(c, r);
          cellGlow.setMatrixAt(c * ROWS + r, m4.compose(v.set(x, 0.03, z), q, s.set(1, 0.16 * fill, 1)));
          cellGlow.setColorAt(c * ROWS + r, hot);
        }
      }
      cellGlow.instanceMatrix.needsUpdate = true;
      if (cellGlow.instanceColor) cellGlow.instanceColor.needsUpdate = true;
      /* Two screens a frame keeps the drawing cheap; nobody can see the difference. */
      for (let k = 0; k < (turn ? 2 : screens.length); k++) {
        const one = screens[(turn + k) % screens.length];
        if (one.g) one.draw(one.g, one.w, one.h, time, level);
        one.map.needsUpdate = true;
      }
      turn += 2;
      const a = Math.sin(time * 0.16) * 0.42 - yaw;
      const ease = dt ? 1 - Math.exp(-dt * 2.2) : 1;
      eye.lerp(SPOTS[spotNow].from, ease);
      aim.lerp(SPOTS[spotNow].at, ease);
      camera.position.set(eye.x + Math.sin(a) * eye.z, eye.y + Math.sin(time * 0.2) * 0.08, Math.cos(a) * eye.z);
      camera.lookAt(aim);
      return 1;
    },
    focus(n) {
      spotNow = n % SPOTS.length;
    },
    dispose() {
      for (const o of owned) o.dispose();
    },
  };
}
