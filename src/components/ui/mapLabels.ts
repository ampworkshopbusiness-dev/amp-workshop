/**
 * Where each place name goes on the map.
 *
 * A name is placed by trying a ring of positions around its dot and taking the
 * first that does not collide with a name already placed or with another dot.
 * A name that will not fit anywhere is left off: a missing label is a smaller
 * mistake than two names drawn on top of each other.
 *
 * Everything here is in CSS pixels. The map asks for its marks in pixels and
 * converts them to viewBox units afterwards, so the layout only has to be right
 * once and it stays right when the frame changes shape.
 */

export interface LabelBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface LabelRequest {
  key: string;
  text: string;
  /** Dot position, in pixels. */
  x: number;
  y: number;
  /** Dot radius, in pixels. */
  r: number;
  /** Text size, in pixels. */
  size: number;
  /** Lower runs first and gets first pick of the positions. */
  priority: number;
  tone: "base" | "dropoff" | "town" | "probe";
}

export interface PlacedLabel extends LabelRequest {
  anchor: "start" | "middle" | "end";
  tx: number;
  ty: number;
}

/** Rough advance width of a mixed-case label, in em. */
const CHAR_W = 0.56;

/** Space kept between a name and whatever it is written next to. */
const GAP = 3;

export function textWidth(text: string, size: number): number {
  return text.length * size * CHAR_W;
}

function boxFor(req: LabelRequest, anchor: "start" | "middle" | "end", tx: number, ty: number): LabelBox {
  const w = textWidth(req.text, req.size);
  const h = req.size * 1.1;
  const x0 = anchor === "start" ? tx : anchor === "end" ? tx - w : tx - w / 2;
  return { x0, y0: ty - h / 2, x1: x0 + w, y1: ty + h / 2 };
}

function rectsHit(a: LabelBox, b: LabelBox, pad: number): boolean {
  return a.x0 - pad < b.x1 && a.x1 + pad > b.x0 && a.y0 - pad < b.y1 && a.y1 + pad > b.y0;
}

function rectHitsDot(box: LabelBox, dot: { x: number; y: number; r: number }): boolean {
  const cx = Math.min(Math.max(dot.x, box.x0), box.x1);
  const cy = Math.min(Math.max(dot.y, box.y0), box.y1);
  const dx = dot.x - cx;
  const dy = dot.y - cy;
  return dx * dx + dy * dy < dot.r * dot.r;
}

/** The positions a name may take, in the order they are tried. */
function candidates(req: LabelRequest): { anchor: "start" | "middle" | "end"; tx: number; ty: number }[] {
  const gap = req.r + GAP;
  const lift = req.size * 0.7;
  return [
    { anchor: "start", tx: req.x + gap, ty: req.y },
    { anchor: "end", tx: req.x - gap, ty: req.y },
    { anchor: "middle", tx: req.x, ty: req.y - gap - lift * 0.4 },
    { anchor: "middle", tx: req.x, ty: req.y + gap + lift * 0.6 },
    { anchor: "start", tx: req.x + req.r * 0.7 + 2, ty: req.y - gap },
    { anchor: "end", tx: req.x - req.r * 0.7 - 2, ty: req.y - gap },
    { anchor: "start", tx: req.x + req.r * 0.7 + 2, ty: req.y + gap + lift * 0.5 },
    { anchor: "end", tx: req.x - req.r * 0.7 - 2, ty: req.y + gap + lift * 0.5 },
  ];
}

/**
 * Place every name that can be placed without a collision.
 *
 * `dots` are the markers the names must keep clear of - their own dot and every
 * other one. Dots that are not labelled still count: a name must never run
 * across a marker it does not belong to.
 */
export function placeLabels(requests: LabelRequest[], dots: { x: number; y: number; r: number }[]): PlacedLabel[] {
  const placed: PlacedLabel[] = [];
  const taken: LabelBox[] = [];
  const sorted = [...requests].sort((a, b) => a.priority - b.priority);

  for (const req of sorted) {
    for (const c of candidates(req)) {
      const box = boxFor(req, c.anchor, c.tx, c.ty);
      if (taken.some((t) => rectsHit(box, t, 1.5))) continue;
      if (dots.some((d) => rectHitsDot(box, d))) continue;
      taken.push(box);
      placed.push({ ...req, anchor: c.anchor, tx: c.tx, ty: c.ty });
      break;
    }
  }

  return placed;
}
