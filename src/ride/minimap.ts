import type { MinimapData, MinimapRoad } from "./city/layout";

/** The corner map. It turns with the bike, so up is always straight ahead; the drag strip is one long bar. */
export interface Blip {
  x: number;
  z: number;
  color: string;
  /** Size in map pixels. */
  r?: number;
  /** Things worth riding to stay on the rim when they are off the map. */
  keep?: boolean;
  /** Drawn as a badge with an arrow: a ramp up to the highway, or one back down. */
  ramp?: "up" | "down";
}
export interface Minimap {
  draw(at: { x: number; z: number; yaw: number }, blips: Blip[]): void;
  /** Paints the way to ride over the roads. Null takes it off again. */
  route(way: [number, number][] | null): void;
  /** The whole map at once, north up. */
  full(at: { x: number; z: number; yaw: number }, blips: Blip[], names: { x: number; z: number; text: string }[]): void;
  /** The strip: how far along each bike is, 0 to 1. The rider is first. */
  bar(shares: number[], label: string): void;
}

const lines = (list: MinimapRoad[]): Path2D => {
  const p = new Path2D();
  let [x, z] = [NaN, NaN];
  for (const r of list) {
    if (r.x1 !== x || r.z1 !== z) p.moveTo(r.x1, r.z1);
    p.lineTo(r.x2, r.z2);
    [x, z] = [r.x2, r.z2];
  }
  return p;
};

/** `radius` is how many metres of ground reach from the middle to the edge. */
export function createMinimap(canvas: HTMLCanvasElement, data: MinimapData, o: { radius: number; road: number }): Minimap {
  const g = canvas.getContext("2d");
  const roads = lines(data.roads);
  const curves = lines(data.bridges);
  const tunnels = lines(data.tunnels);
  const ramps = lines(data.ramps ?? []);
  const decks = lines(data.decks ?? []);
  const slips = lines(data.slips ?? []);
  const lots = new Path2D();
  for (const l of data.lots) lots.rect(l.x1, l.z1, l.x2 - l.x1, l.z2 - l.z1);
  /* Told when its size changes: asking every frame makes the browser lay out the page there and then. */
  let css = canvas.clientWidth;
  new ResizeObserver(() => (css = canvas.clientWidth)).observe(canvas);
  /** Sizes the canvas to its box and clears it. Null while it is hidden. */
  const open = (): number | null => {
    if (!g || !css) return null;
    const want = Math.round(css * Math.min(2, devicePixelRatio || 1));
    if (canvas.width !== want) canvas.width = canvas.height = want;
    g.setTransform(want / css, 0, 0, want / css, 0, 0);
    g.clearRect(0, 0, css, css);
    return css;
  };
  /* The roads around the rider are painted once on a hidden canvas and only turned and moved after
     that, so the map can keep up with every frame. It is painted again after riding a way. */
  const REACH = 1.7;
  const patch = { canvas: document.createElement("canvas"), x: NaN, z: NaN, css: 0 };
  let route: Path2D | null = null;
  const near = (at: { x: number; z: number }, k: number, size: number): boolean => {
    const css = size * REACH;
    if (patch.css === css && Math.hypot(at.x - patch.x, at.z - patch.z) < o.radius * (REACH - 1) - 4) return true;
    const p = patch.canvas.getContext("2d");
    if (!p) return false;
    const ratio = Math.min(2, devicePixelRatio || 1);
    patch.canvas.width = patch.canvas.height = Math.round(css * ratio);
    Object.assign(patch, { x: at.x, z: at.z, css });
    p.scale(ratio, ratio);
    p.translate(css / 2, css / 2);
    p.scale(k, k);
    p.translate(-at.x, -at.z);
    p.lineCap = p.lineJoin = "round";
    p.fillStyle = "rgba(214,176,108,.42)";
    p.fill(lots);
    const wide = Math.max(o.road, 3.2 / k);
    p.setLineDash([8, 7]);
    p.strokeStyle = "#b06cff";
    p.lineWidth = Math.max(5, 1.8 / k);
    p.stroke(tunnels);
    p.setLineDash([]);
    for (const [color, w] of [["rgba(255,255,255,.2)", wide + 2.4 / k], ["#7f8da0", wide]] as const) {
      p.strokeStyle = color;
      p.lineWidth = w;
      p.stroke(roads);
      p.stroke(curves);
    }
    p.strokeStyle = "rgba(255,79,216,.85)";
    p.lineWidth = Math.max(6, 2 / k);
    p.stroke(decks);
    p.strokeStyle = "#3dffa2";
    p.lineWidth = Math.max(5, 2 / k);
    p.stroke(slips);
    p.strokeStyle = "#ffd166";
    p.lineWidth = Math.max(4, 2 / k);
    p.stroke(ramps);
    if (route) {
      p.strokeStyle = "#19e3ff";
      p.lineWidth = Math.max(9, 4 / k);
      p.stroke(route);
    }
    return true;
  };
  const dot = (x: number, y: number, r: number, color: string) => {
    if (!g) return;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fillStyle = color;
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = "rgba(4,7,12,.9)";
    g.stroke();
  };
  const badge = (x: number, y: number, way: "up" | "down", s: number) => {
    if (!g) return;
    const d = way === "up" ? -1 : 1;
    g.beginPath();
    g.roundRect(x - s, y - s, s * 2, s * 2, s * 0.45);
    g.fillStyle = way === "up" ? "#3dffa2" : "#ffb11f";
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = "rgba(4,7,12,.95)";
    g.stroke();
    g.beginPath();
    g.moveTo(x, y + d * s * 0.62);
    g.lineTo(x + s * 0.62, y - d * s * 0.02);
    g.moveTo(x, y + d * s * 0.62);
    g.lineTo(x - s * 0.62, y - d * s * 0.02);
    g.moveTo(x, y + d * s * 0.5);
    g.lineTo(x, y - d * s * 0.62);
    g.lineWidth = Math.max(1.6, s * 0.3);
    g.strokeStyle = "#06101f";
    g.stroke();
  };
  let shownWay: [number, number][] | null = null;
  return {
    route(way) {
      if (way === shownWay) return;
      shownWay = way;
      route = way && new Path2D();
      way?.forEach(([x, z], i) => (i ? route?.lineTo(x, z) : route?.moveTo(x, z)));
      patch.css = 0;
    },
    draw(at, blips) {
      const size = open();
      if (!g || !size) return;
      const c = size / 2;
      const k = c / o.radius;
      g.save();
      g.beginPath();
      g.arc(c, c, c - 1, 0, 7);
      g.clip();
      g.fillStyle = "rgba(9,13,20,.86)";
      g.fillRect(0, 0, size, size);
      if (!near(at, k, size)) return void g.restore();
      g.translate(c, c);
      g.rotate(-at.yaw);
      g.translate((patch.x - at.x) * k, (patch.z - at.z) * k);
      g.drawImage(patch.canvas, -patch.css / 2, -patch.css / 2, patch.css, patch.css);
      g.restore();
      const [cos, sin] = [Math.cos(-at.yaw), Math.sin(-at.yaw)];
      for (const b of blips) {
        const [dx, dz] = [(b.x - at.x) * k, (b.z - at.z) * k];
        let [x, y] = [dx * cos - dz * sin, dx * sin + dz * cos];
        const far = Math.hypot(x, y);
        const rim = c - 8;
        if (far > rim) {
          if (!b.keep) continue;
          x *= rim / far;
          y *= rim / far;
        }
        if (b.ramp) badge(c + x, c + y, b.ramp, 6.5);
        else dot(c + x, c + y, b.r ?? 3.4, b.color);
      }
      g.beginPath();
      g.moveTo(c, c - 8);
      g.lineTo(c + 5.6, c + 6);
      g.lineTo(c, c + 3);
      g.lineTo(c - 5.6, c + 6);
      g.closePath();
      g.fillStyle = "#ffffff";
      g.fill();
      g.strokeStyle = "rgba(4,7,12,.95)";
      g.lineWidth = 1.6;
      g.stroke();
      /* North, so the turning map still tells you which way is which. */
      g.fillStyle = "#ff7a6b";
      g.font = "700 10px Inter, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("N", c + sin * (c - 9), c - cos * (c - 9));
    },
    full(at, blips, names) {
      const css = canvas.getBoundingClientRect();
      if (!g || !css.width || !css.height) return;
      const ratio = Math.min(2, devicePixelRatio || 1);
      const [w, h] = [Math.round(css.width * ratio), Math.round(css.height * ratio)];
      if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, css.width, css.height);
      const b = data.bounds;
      const pad = 26;
      const k = Math.min((css.width - pad * 2) / (b.x2 - b.x1), (css.height - pad * 2) / (b.z2 - b.z1));
      const [ox, oy] = [css.width / 2 - ((b.x1 + b.x2) / 2) * k, css.height / 2 - ((b.z1 + b.z2) / 2) * k];
      g.save();
      g.translate(ox, oy);
      g.scale(k, k);
      g.lineCap = g.lineJoin = "round";
      g.fillStyle = "rgba(214,176,108,.42)";
      g.fill(lots);
      const wide = Math.max(o.road, 2.4 / k);
      g.setLineDash([16, 12]);
      g.strokeStyle = "#b06cff";
      g.lineWidth = Math.max(6, 2.4 / k);
      g.stroke(tunnels);
      g.setLineDash([]);
      g.strokeStyle = "#8391a5";
      g.lineWidth = wide;
      g.stroke(roads);
      g.stroke(curves);
      g.strokeStyle = "rgba(255,79,216,.85)";
      g.lineWidth = Math.max(7, 2 / k);
      g.stroke(decks);
      g.strokeStyle = "#3dffa2";
      g.lineWidth = Math.max(6, 2 / k);
      g.stroke(slips);
      g.strokeStyle = "#ffd166";
      g.lineWidth = Math.max(5, 2 / k);
      g.stroke(ramps);
      if (route) {
        g.strokeStyle = "#19e3ff";
        g.lineWidth = Math.max(10, 4 / k);
        g.stroke(route);
      }
      g.restore();
      const put = (x: number, z: number): [number, number] => [ox + x * k, oy + z * k];
      g.font = "600 12px Inter, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineWidth = 4;
      g.strokeStyle = "rgba(4,7,12,.92)";
      /* A name is left out where it would run off the edge or land on another one. */
      const taken: { x: number; y: number; w: number }[] = [];
      for (const n of names) {
        const [spot, y] = put(n.x, n.z);
        const wide = g.measureText(n.text).width / 2 + 5;
        const x = Math.min(css.width - wide, Math.max(wide, spot));
        if (taken.some((q) => Math.abs(q.y - y) < 17 && Math.abs(q.x - x) < q.w + wide)) continue;
        taken.push({ x, y, w: wide });
        g.strokeText(n.text, x, y);
        g.fillStyle = "#f2f6fb";
        g.fillText(n.text, x, y);
      }
      for (const q of blips) {
        if (q.ramp) badge(...put(q.x, q.z), q.ramp, 8);
        else dot(...put(q.x, q.z), (q.r ?? 3.4) + 1.6, q.color);
      }
      const [x, y] = put(at.x, at.z);
      g.save();
      g.translate(x, y);
      g.rotate(at.yaw);
      g.beginPath();
      g.moveTo(0, -11);
      g.lineTo(8, 8);
      g.lineTo(0, 4);
      g.lineTo(-8, 8);
      g.closePath();
      g.fillStyle = "#ffffff";
      g.fill();
      g.strokeStyle = "#0a0e14";
      g.lineWidth = 2;
      g.stroke();
      g.restore();
    },
    bar(shares, label) {
      const size = open();
      if (!g || !size) return;
      const [top, bottom, w] = [20, size - 12, Math.max(26, size * 0.3)];
      const x = size / 2;
      g.fillStyle = "rgba(9,13,20,.86)";
      g.beginPath();
      g.roundRect(x - size * 0.34, 0, size * 0.68, size, 12);
      g.fill();
      g.fillStyle = "#4a5563";
      g.fillRect(x - w / 2, top, w, bottom - top);
      g.setLineDash([4, 4]);
      g.strokeStyle = "rgba(255,255,255,.55)";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, top);
      g.lineTo(x, bottom);
      g.stroke();
      g.setLineDash([]);
      for (let i = 0; i < 6; i++) {
        g.fillStyle = i % 2 ? "#ffffff" : "#11151b";
        g.fillRect(x - w / 2 + (i * w) / 6, top - 3, w / 6, 4);
      }
      g.fillStyle = "#c9d3df";
      g.font = "600 10px Inter, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(label, x, 9);
      shares.forEach((s, i) => dot(x + (i ? -w / 4 : w / 4), bottom - (bottom - top) * Math.min(1, Math.max(0, s)), 4, i ? "#ff7a6b" : "#5aa9ff"));
    },
  };
}
