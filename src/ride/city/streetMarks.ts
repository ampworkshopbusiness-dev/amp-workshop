import type * as THREE from "three";

type Three = typeof import("three");

/**
 * What is written on and beside the city's streets: lane words and arrows painted on the road,
 * street name blades, stop signs and curb signs. Two drawn sheets, so every word in the city is
 * two materials however many signs there are.
 */

/** Streets that run east to west, from the north edge down, then the numbered ones across them. */
const ACROSS = [
  "Mission St", "Younger Ave", "Hedding St", "Taylor St", "Jackson St", "Empire St", "Washington St", "Julian St", "St James St", "St John St", "Santa Clara St", "Post St", "San Fernando St",
  "Park Ave", "San Carlos St", "San Salvador St", "William St", "Reed St", "Margaret St", "Virginia St", "Willow St", "Keyes St", "Alma Ave", "Humboldt St", "Floyd St",
];
const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
const NAMES = [...ACROSS, ...ACROSS.map((_, i) => `${ordinal(i + 1)} St`)];

export type Word = "bus" | "bike" | "rider" | "stop" | "ahead" | "aheadLeft" | "aheadRight" | "speed";
const WORDS: Word[] = ["bus", "bike", "rider", "stop", "ahead", "aheadLeft", "aheadRight", "speed"];
export type Plate = "stop" | "speed" | "bus" | "bike" | "parking" | "walk";
const PLATES: Plate[] = ["stop", "speed", "bus", "bike", "parking", "walk"];

type G = CanvasRenderingContext2D;
/** A bicycle seen from the side, in a box one unit wide. */
function bicycle(g: G, x: number, y: number, s: number): void {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.lineWidth = 0.055;
  g.lineJoin = g.lineCap = "round";
  g.beginPath();
  for (const cx of [-0.29, 0.29]) {
    g.moveTo(cx + 0.19, 0.14);
    g.arc(cx, 0.14, 0.19, 0, 7);
  }
  g.moveTo(-0.29, 0.14);
  for (const [px, py] of [[-0.13, -0.14], [0.17, -0.14], [-0.02, 0.14], [-0.29, 0.14]]) g.lineTo(px, py);
  g.moveTo(-0.02, 0.14);
  g.lineTo(-0.16, -0.23);
  g.moveTo(-0.24, -0.23);
  g.lineTo(-0.08, -0.23);
  g.moveTo(0.29, 0.14);
  g.lineTo(0.15, -0.25);
  g.lineTo(0.27, -0.28);
  g.stroke();
  g.restore();
}

export function createStreetMarks(T: Three) {
  const sheet = (w: number, h: number, draw: (g: G) => void): THREE.Texture => {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const g = cv.getContext("2d");
    if (g) {
      g.textAlign = "center";
      g.textBaseline = "middle";
      draw(g);
    }
    const t = new T.CanvasTexture(cv);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const fit = (g: G, text: string, x: number, y: number, size: number, wide: number, tall = 1): void => {
    g.save();
    g.font = `700 ${size}px "Barlow Semi Condensed", "Arial Narrow", Arial, sans-serif`;
    g.translate(x, y);
    g.scale(Math.min(1, wide / g.measureText(text).width), tall);
    g.fillText(text, 0, 0);
    g.restore();
  };

  /* Road paint: four words by two, each 256 x 512, drawn tall because it is read lying down. */
  const paint = sheet(1024, 1024, (g) => {
    g.fillStyle = g.strokeStyle = "#fff";
    const arrow = (x: number, y: number, h: number) => {
      g.fillRect(x - 14, y - h / 2 + 90, 28, h - 90);
      g.beginPath();
      g.moveTo(x, y - h / 2);
      g.lineTo(x + 52, y - h / 2 + 110);
      g.lineTo(x - 52, y - h / 2 + 110);
      g.fill();
    };
    WORDS.forEach((w, i) => {
      const x = (i % 4) * 256 + 128;
      const y = Math.floor(i / 4) * 512 + 256;
      /* The first word is nearest the rider, as it is on a real road. */
      if (w === "bus" || w === "bike") {
        fit(g, w === "bus" ? "ONLY" : "LANE", x, y - 122, 128, 226, 1.75);
        fit(g, w === "bus" ? "BUS" : "BIKE", x, y + 128, 128, 226, 1.75);
      } else if (w === "stop") fit(g, "STOP", x, y, 128, 236, 2.6);
      else if (w === "speed") fit(g, "25", x, y, 170, 220, 2.2);
      else if (w === "rider") {
        g.save();
        g.translate(x, y + 110);
        g.scale(1, 1.5);
        bicycle(g, 0, 0, 220);
        g.restore();
        arrow(x, y - 120, 220);
      } else {
        arrow(x, y, 470);
        if (w === "ahead") return;
        const k = w === "aheadLeft" ? -1 : 1;
        g.fillRect(Math.min(x, x + k * 62), y + 40, 62, 40);
        g.beginPath();
        g.moveTo(x + k * 118, y + 60);
        g.lineTo(x + k * 58, y - 10);
        g.lineTo(x + k * 58, y + 130);
        g.fill();
      }
    });
  });

  /* Signs: two name blades a row in two columns, then a row of plates. */
  const ROW = 62;
  const LINES = ACROSS.length;
  const TOP = LINES * ROW;
  const SIDE = 170;
  const signs = sheet(1024, 2048, (g) => {
    NAMES.forEach((n, i) => {
      const x = i < LINES ? 0 : 512;
      const y = (i % LINES) * ROW;
      g.fillStyle = "#0c6b45";
      g.fillRect(x, y, 512, ROW);
      g.strokeStyle = "#e9f3ee";
      g.lineWidth = 3;
      g.strokeRect(x + 5, y + 5, 502, ROW - 10);
      g.fillStyle = "#fff";
      fit(g, n, x + 256, y + ROW / 2 + 3, 47, 470);
    });
    PLATES.forEach((p, i) => {
      const x = i * SIDE;
      const cx = x + SIDE / 2;
      if (p === "stop") {
        const oct = (r: number) => {
          g.beginPath();
          for (let k = 0; k < 8; k++) g.lineTo(cx + Math.cos((k + 0.5) * (Math.PI / 4)) * r, TOP + 110 + Math.sin((k + 0.5) * (Math.PI / 4)) * r);
          g.fill();
        };
        g.fillStyle = "#fff";
        oct(84);
        g.fillStyle = "#c0151d";
        oct(78);
        g.fillStyle = "#fff";
        fit(g, "STOP", cx, TOP + 113, 62, 128, 1.1);
        return;
      }
      const line = (text: string, y: number, size: number) => fit(g, text, cx, TOP + y, size, 140);
      g.fillStyle = p === "walk" ? "#ffcf1a" : "#f6f8f9";
      g.fillRect(x + 4, TOP + 4, SIDE - 8, 212);
      g.strokeStyle = g.fillStyle = p === "parking" ? "#c0151d" : "#15181c";
      g.lineWidth = 5;
      g.strokeRect(x + 11, TOP + 11, SIDE - 22, 198);
      if (p === "speed") {
        line("SPEED", 40, 38);
        line("LIMIT", 78, 38);
        line("25", 152, 104);
      } else if (p === "bus") {
        line("BUS", 52, 58);
        line("LANE", 106, 58);
        g.fillStyle = "#c0151d";
        line("BUSES ONLY", 168, 34);
      } else if (p === "bike") {
        bicycle(g, cx, TOP + 74, 118);
        line("BIKE", 142, 46);
        line("LANE", 184, 46);
      } else if (p === "parking") {
        line("NO", 48, 56);
        line("PARKING", 104, 40);
        line("ANY TIME", 160, 32);
      } else {
        line("WATCH FOR", 60, 32);
        line("PEOPLE", 110, 42);
        line("CROSSING", 160, 34);
      }
    });
    g.fillStyle = "#6b727a";
    g.fillRect(0, 2000, 64, 48);
  });

  /** Put a plane's corners on part of a sheet, given in pixels from its top left. */
  const crop = (geo: THREE.BufferGeometry, w: number, h: number, x: number, y: number, cw: number, ch: number): THREE.BufferGeometry => {
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * cw) / w, 1 - (y + (1 - uv.getY(i)) * ch) / h);
    return geo;
  };

  return {
    paint,
    signs,
    /** A word on the road, read by someone heading along (dx, dz). */
    word(kind: Word, x: number, y: number, z: number, dx: number, dz: number, wide: number, long: number): THREE.BufferGeometry {
      const i = WORDS.indexOf(kind);
      const g = crop(new T.PlaneGeometry(1, 1), 1024, 1024, (i % 4) * 256, Math.floor(i / 4) * 512, 256, 512);
      const right = new T.Vector3(-dz, 0, dx).multiplyScalar(wide);
      const ahead = new T.Vector3(dx, 0, dz).multiplyScalar(long);
      const m = new T.Matrix4().makeBasis(right, ahead, new T.Vector3(0, 1, 0)).setPosition(x, y, z);
      return g.applyMatrix4(m);
    },
    /** Both faces of a street name blade. Streets across come first, then the numbered ones. */
    blade(name: number, x: number, y: number, z: number, along: "x" | "z"): THREE.BufferGeometry[] {
      return [0, Math.PI].map((turn) =>
        crop(new T.PlaneGeometry(2.2, 0.31), 1024, 2048, name < LINES ? 0 : 512, (name % LINES) * ROW, 512, ROW)
          .translate(0, 0, 0.05)
          .rotateY(turn + (along === "x" ? 0 : Math.PI / 2))
          .translate(x, y, z),
      );
    },
    /** A curb sign facing (nx, nz), with a plain back. */
    plate(kind: Plate, x: number, y: number, z: number, nx: number, nz: number): THREE.BufferGeometry[] {
      const stop = kind === "stop";
      const turn = Math.atan2(nx, nz);
      const place = (g: THREE.BufferGeometry, r: number) => g.translate(0, 0, 0.05).rotateY(r).translate(x, y, z);
      const front = crop(new T.PlaneGeometry(stop ? 0.92 : 0.62, stop ? 0.92 : 0.8), 1024, 2048, PLATES.indexOf(kind) * SIDE, TOP + (stop ? 25 : 0), SIDE, stop ? SIDE : 220);
      const back = crop(new T.PlaneGeometry(stop ? 0.66 : 0.6, stop ? 0.66 : 0.78), 1024, 2048, 8, 2008, 40, 30);
      return [place(front, turn), place(back, turn + Math.PI)];
    },
    dispose(): void {
      paint.dispose();
      signs.dispose();
    },
  };
}
