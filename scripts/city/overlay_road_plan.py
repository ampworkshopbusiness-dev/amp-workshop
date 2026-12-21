"""Compose the labeled Amp City road-plan PNG (revision 2b) from the Blender top view.

Inputs:  scripts/city/out/plan.json (layout.ts export via export_plan.mjs)
         scripts/city/out/base_top.png (Blender orthographic top render, 2600 px)
Output:  docs/city-road-plan.png

Usage:   python scripts/city/overlay_road_plan.py
"""
import json
import math
import os
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "docs", "city-road-plan.png")

with open(os.path.join(HERE, "out", "plan.json"), "r", encoding="utf-8") as fh:
    P = json.load(fh)

META = P["meta"]
HALF = META["worldHalf"]  # 560 m visible half-size
FENCE = META["fence"]  # 464 m

# ------------------------------------------------------------------ canvas + fonts
M = 2400  # map panel size in px
MX, MY = 60, 170
PANEL_X = MX + M + 70  # 2530
PANEL_W = 820
W = PANEL_X + PANEL_W + 50  # 3400
H = MY + M + 80  # 2650

FONT_DIR = "C:/Windows/Fonts"


def F(name, size):
    for cand in (name, "arial.ttf"):
        try:
            return ImageFont.truetype(os.path.join(FONT_DIR, cand), size)
        except OSError:
            continue
    return ImageFont.load_default()


F_TITLE = F("arialbd.ttf", 58)
F_SUB = F("arial.ttf", 25)
F_PILL = F("arialbd.ttf", 22)
F_DIST = F("arialbd.ttf", 30)
F_TAG = F("ariali.ttf", 16)
F_PLATE = F("arialbd.ttf", 19)
F_PLATE_S = F("arial.ttf", 17)
F_BADGE = F("arialbd.ttf", 15)
F_ROUTE = F("arialbd.ttf", 20)
F_LM = F("arialbd.ttf", 16)
F_SMALL = F("arialbd.ttf", 14)
F_MICRO = F("arialbd.ttf", 12)

# palette
PAPER = (243, 239, 230)
INK = (27, 35, 48)
MUTED = (86, 97, 112)
CARD = (255, 255, 255)
LINE = (214, 208, 196)
BELT = (29, 78, 216)
CROSS = (180, 83, 9)
ON = (15, 138, 74)
OFF = (192, 57, 43)
LINK = (234, 179, 8)
ROUTE = (162, 28, 175)
FENCE_C = (127, 29, 29)
GATE = (13, 120, 86)


def px(x, z):
    """World metres -> canvas pixels (north = -z = up)."""
    return (MX + (x + HALF) / (2 * HALF) * M, MY + (z + HALF) / (2 * HALF) * M)


def mp(x, z):
    """World metres -> pixels inside the base image (2600 px)."""
    return ((x + HALF) / (2 * HALF) * 2600, (z + HALF) / (2 * HALF) * 2600)


# ------------------------------------------------------------------ primitives
def rrect(draw, box, radius, fill, outline=None, width=2):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def text_w(draw, text, font):
    b = draw.textbbox((0, 0), text, font=font)
    return b[2] - b[0], b[3] - b[1]


def plate(draw, cx, cy, lines, font=None, fg=INK, bg=(255, 255, 255, 236), border=None,
          pad=(10, 5), radius=8, spacing=3, width=None, align="center"):
    """Rounded label plate centered on (cx, cy). lines may be str or list of (text, font, fill)."""
    font = font or F_PLATE
    if isinstance(lines, str):
        lines = [(lines, font, fg)]
    # measure in a scratch layer so alpha fills work
    if width is None:
        width = max(text_w(draw, t, f)[0] for t, f, _ in lines) + pad[0] * 2
    height = sum(text_w(draw, t, f)[1] for t, f, _ in lines) + spacing * (len(lines) - 1) + pad[1] * 2
    x0, y0 = cx - width / 2, cy - height / 2
    overlay = Image.new("RGBA", (int(width) + 4, int(height) + 4), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    od.rounded_rectangle([0, 0, width + 2, height + 2], radius=radius, fill=bg, outline=border or LINE, width=2)
    y = pad[1] + 1
    for t, f, c in lines:
        tw, th = text_w(od, t, f)
        if align == "left":
            tx = pad[0]
        elif align == "right":
            tx = width - pad[0] - tw
        else:
            tx = (width - tw) / 2
        od.text((tx, y), t, font=f, fill=c)
        y += th + spacing
    return overlay, (int(x0), int(y0))


def paste_plate(canvas, draw, cx, cy, lines, **kw):
    overlay, pos = plate(draw, cx, cy, lines, **kw)
    canvas.alpha_composite(overlay, pos)
    return (pos[0], pos[1], pos[0] + overlay.width, pos[1] + overlay.height)


def rot_plate(canvas, draw, cx, cy, text, angle_deg, font=None, fg=INK, bg=(255, 255, 255, 236), pad=(10, 5)):
    font = font or F_PLATE
    w, h = text_w(draw, text, font)
    w += pad[0] * 2
    h += pad[1] * 2
    layer = Image.new("RGBA", (w + 6, h + 6), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    ld.rounded_rectangle([0, 0, w + 2, h + 2], radius=8, fill=bg, outline=LINE, width=2)
    ld.text((pad[0] + 1, pad[1]), text, font=font, fill=fg)
    layer = layer.rotate(angle_deg, expand=True, resample=Image.BICUBIC)
    canvas.alpha_composite(layer, (int(cx - layer.width / 2), int(cy - layer.height / 2)))


def dashed_line(draw, a, b, dash=18, gap=11, fill=FENCE_C, width=6):
    x1, y1 = a
    x2, y2 = b
    length = math.hypot(x2 - x1, y2 - y1)
    if length < 1:
        return
    ux, uy = (x2 - x1) / length, (y2 - y1) / length
    d = 0.0
    while d < length:
        e = min(length, d + dash)
        draw.line([(x1 + ux * d, y1 + uy * d), (x1 + ux * e, y1 + uy * e)], fill=fill, width=width)
        d += dash + gap


def arrow_head(draw, cx, cy, tx, ty, size, fill, outline=(255, 255, 255), owidth=2):
    l = math.hypot(tx, ty) or 1
    tx, ty = tx / l, ty / l
    nx, ny = -ty, tx
    tip = (cx + tx * size, cy + ty * size)
    b1 = (cx - tx * size * 0.65 + nx * size * 0.62, cy - ty * size * 0.65 + ny * size * 0.62)
    b2 = (cx - tx * size * 0.65 - nx * size * 0.62, cy - ty * size * 0.65 - ny * size * 0.62)
    draw.polygon([tip, b1, b2], fill=fill, outline=outline)
    if owidth > 0:
        draw.line([tip, b1, b2, tip], fill=outline, width=owidth)


def arrows_along(draw, pts, step_px, size=11, fill=(255, 255, 255), outline=INK, skip_first=0.5):
    """Place arrowheads along a world-polyline (pts: [(x, z)]) every step_px pixels."""
    pix = [px(x, z) for x, z in pts]
    acc = 0.0
    next_at = skip_first * step_px
    for i in range(len(pix) - 1):
        ax, ay = pix[i]
        bx, by = pix[i + 1]
        seg = math.hypot(bx - ax, by - ay)
        if seg < 0.01:
            continue
        while next_at <= acc + seg:
            f = (next_at - acc) / seg
            arrow_head(draw, ax + (bx - ax) * f, ay + (by - ay) * f, bx - ax, by - ay, size, fill, outline, 2)
            next_at += step_px
        acc += seg


def sample_polyline_px(pts, distances):
    """Return (x, y, tx, ty) at given pixel distances along a world-polyline."""
    pix = [px(x, z) for x, z in pts]
    segs = []
    total = 0.0
    for i in range(len(pix) - 1):
        ax, ay = pix[i]
        bx, by = pix[i + 1]
        d = math.hypot(bx - ax, by - ay)
        segs.append((total, d, ax, ay, bx - ax, by - ay))
        total += d
    out = []
    for target in distances:
        hit = None
        for s0, d, ax, ay, dx, dy in segs:
            if target <= s0 + d and d > 0.01:
                f = (target - s0) / d
                hit = (ax + dx * f, ay + dy * f, dx / d, dy / d)
                break
        if hit is None and segs:
            s0, d, ax, ay, dx, dy = segs[-1]
            hit = (ax + dx, ay + dy, dx / (d or 1), dy / (d or 1))
        if hit:
            out.append(hit)
    return out, total


def polyline_len_px(pts):
    pix = [px(x, z) for x, z in pts]
    return sum(math.hypot(pix[i + 1][0] - pix[i][0], pix[i + 1][1] - pix[i][1]) for i in range(len(pix) - 1))


# ------------------------------------------------------------------ base canvas
canvas = Image.new("RGBA", (W, H), PAPER + (255,))
base = Image.open(os.path.join(HERE, "out", "base_top.png")).convert("RGB").resize((M, M), Image.LANCZOS)
canvas.paste(base, (MX, MY))
# soft map border
d0 = ImageDraw.Draw(canvas)
d0.rectangle([MX - 2, MY - 2, MX + M + 2, MY + M + 2], outline=(190, 184, 172), width=3)

# header
d0.text((MX, 34), "AMP CITY — ROAD PLAN v2b", font=F_TITLE, fill=INK)
d0.text((MX + 2, 108), "15 x 15 tiles of 64 m = 960 m x 960 m  ·  3 x 3 Jump Yard  ·  3 x 2 Foothills Raceway  ·  superblocks, long curves + diagonal  ·  generated from layout.ts",
        font=F_SUB, fill=MUTED)
pw, ph = text_w(d0, "PROPOSAL — NOT DEPLOYED", F_PILL)
rrect(d0, [PANEL_X + PANEL_W - pw - 40, 40, PANEL_X + PANEL_W, 40 + ph + 26], 10, (253, 232, 232), (185, 28, 28), 3)
d0.text((PANEL_X + PANEL_W - pw - 20, 53), "PROPOSAL — NOT DEPLOYED", font=F_PILL, fill=(153, 27, 27))

# card for the right panel
rrect(d0, [PANEL_X, MY, PANEL_X + PANEL_W, MY + M], 18, CARD, LINE, 2)

# ------------------------------------------------------------------ fence + backdrop notes
fx0, fz0 = px(-FENCE, -FENCE)
fx1, fz1 = px(FENCE, FENCE)
for a, b in [((fx0, fz0), (fx1, fz0)), ((fx1, fz0), (fx1, fz1)), ((fx1, fz1), (fx0, fz1)), ((fx0, fz1), (fx0, fz0))]:
    dashed_line(d0, a, b, dash=20, gap=11, fill=FENCE_C, width=7)
for label, z in [("PERIMETER FENCE · ±464 m · playable edge", -FENCE - 22), ("PERIMETER FENCE · ±464 m · playable edge", FENCE + 22)]:
    cx, cy = px(0, z)
    tw, th = text_w(d0, label, F_SMALL)
    ww = tw + 18
    d0.rounded_rectangle([cx - ww / 2, cy - th / 2 - 6, cx + ww / 2, cy + th / 2 + 6], 8, fill=(255, 250, 246), outline=FENCE_C, width=2)
    d0.text((cx, cy), label, font=F_SMALL, fill=FENCE_C, anchor="mm")
for label, z in [("BACKDROP CITY — not playable (blocks, trees, skyline continue behind the fence)", -FENCE - 62),
                 ("BACKDROP CITY — not playable (blocks, trees, skyline continue behind the fence)", FENCE + 56)]:
    cx, cy = px(0, z)
    d0.text((cx, cy), label, font=F_PLATE_S, fill=(92, 84, 72), anchor="mm",
            stroke_width=3, stroke_fill=(238, 233, 222))

# ------------------------------------------------------------------ districts (large soft labels)
DISTRICTS = [
    ("DOWNTOWN CORE", -36, -74, 32),
    ("MIDTOWN", -192, 126, 26),
    ("MAPLE HEIGHTS", 320, -282, 30),
    ("FOOTHILLS", -362, -298, 28),
    ("WESTGATE", -394, 120, 24),
    ("STADIUM QUARTER", -366, 306, 24),
    ("SOUTHBANK", 354, 356, 26),
    ("WORKS DISTRICT", 404, 190, 22),
    ("EASTGATE", 388, 112, 24),
]
for name, x, z, size in DISTRICTS:
    cx, cy = px(x, z)
    f = F("arialbd.ttf", size)
    d0.text((cx, cy), name, font=f, fill=(64, 76, 92), anchor="mm", stroke_width=4, stroke_fill=(238, 235, 226))

# superblock tags
SUPER_TAGS = [
    ("2x3 SUPERBLOCK · plaza + big-box", 128, 352),
    ("2x1 SUPERBLOCK · works", 298, 304),
    ("2x1 SUPERBLOCK · market arcade", 128, 96),
    ("1x2 SUPERBLOCK", 224, -320),
    ("1x2 SUPERBLOCK", -352, 64),
    ("2x1 SUPERBLOCK", 384, 84),
]
for txt, x, z in SUPER_TAGS:
    cx, cy = px(x, z)
    d0.text((cx, cy), txt, font=F_TAG, fill=(72, 82, 96), anchor="mm", stroke_width=3, stroke_fill=(246, 243, 236))

# ------------------------------------------------------------------ signals + stop signs
def belt_dist(x, z):
    ax, az = abs(x), abs(z)
    a = P["belt"]["cornerAt"]
    if ax <= a and az <= a:
        return P["belt"]["straight"] - max(ax, az)
    cx, cz = min(ax, a), min(az, a)
    return abs(math.hypot(ax - cx, az - cz) - P["belt"]["cornerR"])


ramp_pts_all = []
for r in P["ramps"]:
    ramp_pts_all.extend((q["x"], q["z"]) for q in r["pts"][::2])


def under_freeway(x, z):
    if belt_dist(x, z) < 12:
        return True
    if abs(z) < 12 and abs(x) <= 452:
        return True
    for rx, rz in ramp_pts_all:
        if abs(rx - x) < 5 and abs(rz - z) < 5:
            return True
    return False


sig_shown = stop_shown = 0
for j in P["signals"]:
    cx, cy = px(j["x"], j["z"])
    rrect(d0, [cx - 8, cy - 6, cx + 8, cy + 6], 3, (24, 30, 40), (255, 255, 255), 1)
    for dx, col in [(-4.6, (239, 68, 68)), (0, (245, 158, 11)), (4.6, (34, 197, 94))]:
        d0.ellipse([cx + dx - 1.9, cy - 1.9, cx + dx + 1.9, cy + 1.9], fill=col)
    sig_shown += 1
for j in P["stops"]:
    cx, cy = px(j["x"], j["z"])
    oct_poly = [(cx + 6.4 * math.cos(math.pi / 8 + i * math.pi / 4), cy + 6.4 * math.sin(math.pi / 8 + i * math.pi / 4)) for i in range(8)]
    d0.polygon(oct_poly, fill=(220, 38, 38), outline=(255, 255, 255))
    d0.line(oct_poly + [oct_poly[0]], fill=(255, 255, 255), width=1)
    stop_shown += 1

# ------------------------------------------------------------------ freeway arrows + labels
lanes = {l["id"]: l for l in P["lanes"]}
cw = [(q["x"], q["z"]) for q in lanes["belt-cw-outer"]["pts"]]
ccw = [(q["x"], q["z"]) for q in lanes["belt-ccw-outer"]["pts"]]
eb = [(q["x"], q["z"]) for q in lanes["crosstown-eb-outer"]["pts"]]
wb = [(q["x"], q["z"]) for q in lanes["crosstown-wb-outer"]["pts"]]
arrows_along(d0, cw, 300, 13, (255, 255, 255), (23, 37, 84))
arrows_along(d0, ccw, 300, 11, (219, 234, 254), (23, 37, 84))
arrows_along(d0, eb, 330, 12, (255, 247, 237), (124, 45, 18))
arrows_along(d0, wb, 330, 11, (255, 237, 213), (124, 45, 18))
for r in P["ramps"]:
    pts = [(q["x"], q["z"]) for q in r["pts"]]
    pix = [px(x, z) for x, z in pts]
    mid = len(pix) // 2
    if 2 <= mid < len(pix):
        ax, ay = pix[mid - 1]
        bx, by = pix[mid]
        arrow_head(d0, (ax + bx) / 2, (ay + by) / 2, bx - ax, by - ay, 9, (255, 255, 255),
                   (30, 58, 138) if r["kind"] != "link" else (113, 63, 18), 2)

# fixed labels
paste_plate(canvas, d0, *px(0, -302), [("THE BELT · ring freeway", F_PLATE, (23, 37, 84)),
                                        ("10.5 m deck · 2 lanes each way · CW + CCW", F_PLATE_S, MUTED)], pad=(12, 6))
d0.line([px(-100, -294)[0] + 40, px(-100, -294)[1], px(-40, -264)[0], px(-40, -264)[1]], fill=(23, 37, 84), width=3)
paste_plate(canvas, d0, *px(40, 30), [("I-64 CROSSTOWN · 15.5 m deck over the Belt", F_PLATE, (124, 45, 18)),
                                      ("connecting freeway · grade at both ends (x = ±448 m)", F_PLATE_S, MUTED)], pad=(12, 6))
paste_plate(canvas, d0, *px(0, -232), "BELT CW  ↻  (inner lanes)", font=F_SMALL, fg=(23, 37, 84))
paste_plate(canvas, d0, *px(0, 232), "BELT CCW  ↺  (outer lanes)", font=F_SMALL, fg=(23, 37, 84))
paste_plate(canvas, d0, *px(-150, -26), "I-64 EB →", font=F_SMALL, fg=(124, 45, 18))
paste_plate(canvas, d0, *px(150, -26), "← I-64 WB", font=F_SMALL, fg=(124, 45, 18))
# interchange badges
for code, x, z, fg in [("IX-W", -304, -32, (23, 37, 84)), ("IX-E", 304, 32, (23, 37, 84))]:
    cx, cy = px(x, z)
    paste_plate(canvas, d0, cx, cy, [(code, F_PLATE, fg), ("4 links", F_MICRO, MUTED)], pad=(9, 4), radius=10, bg=(239, 246, 255, 244), border=(29, 78, 216))

# ------------------------------------------------------------------ Jump Yard + Racetrack
JY = P["jumpYard"]
a = px(JY["x1"], JY["z1"])
b = px(JY["x2"], JY["z2"])
for p0, p1 in [((a[0], a[1]), (b[0], a[1])), ((b[0], a[1]), (b[0], b[1])), ((b[0], b[1]), (a[0], b[1])), ((a[0], b[1]), (a[0], a[1]))]:
    dashed_line(d0, p0, p1, dash=16, gap=9, fill=(124, 74, 32), width=6)
paste_plate(canvas, d0, *px(-32, 80), "JUMP YARD · 3 x 3 tiles (192 x 192 m) · 6 launch ramps up to 4.2 m",
            font=F_PLATE, fg=(92, 51, 23), bg=(255, 249, 240, 242), border=(180, 120, 60), pad=(10, 5))

RT = P["racetrack"]
a = px(RT["x"] - 96, RT["z"] - 64)
b = px(RT["x"] + 96, RT["z"] + 64)
for p0, p1 in [((a[0], a[1]), (b[0], a[1])), ((b[0], a[1]), (b[0], b[1])), ((b[0], b[1]), (a[0], b[1])), ((a[0], b[1]), (a[0], a[1]))]:
    dashed_line(d0, p0, p1, dash=16, gap=9, fill=(31, 41, 55), width=6)
# raceway callout in the left backdrop margin
rl = paste_plate(canvas, d0, *px(-515, -192), [("FOOTHILLS", F_SMALL, INK), ("RACEWAY", F_SMALL, INK), ("3 x 2 tiles", F_PLATE_S, MUTED),
                                                 ("192 x 128 m", F_PLATE_S, MUTED)], pad=(8, 5), bg=(255, 255, 255, 240))
tx, ty = px(-442, -192)
d0.line([px(-515, -192)[0] + 52, px(-515, -192)[1], tx, ty], fill=INK, width=3)
arrow_head(d0, tx - 8, ty, 1, 0, 9, INK, (255, 255, 255), 2)


def gate_marker(cx, cy):
    rrect(d0, [cx - 13, cy - 13, cx + 13, cy + 13], 6, GATE, (255, 255, 255), 2)
    d0.line([cx - 6, cy + 6, cx - 6, cy - 6, cx + 6, cy - 6, cx + 6, cy + 6], fill=(255, 255, 255), width=2)
    d0.line([cx - 8, cy - 1, cx + 8, cy - 1], fill=(255, 255, 255), width=2)


# spawn star
spx, spy = px(P["spawn"]["x"], P["spawn"]["z"])
star = []
for i in range(10):
    ang = -math.pi / 2 + i * math.pi / 5
    rad = 17 if i % 2 == 0 else 7.5
    star.append((spx + math.cos(ang) * rad, spy + math.sin(ang) * rad))
d0.polygon(star, fill=(250, 204, 21), outline=(30, 30, 30))
paste_plate(canvas, d0, *px(46, 42), "SPAWN (star)", font=F_SMALL, bg=(255, 252, 232, 244), border=(180, 140, 20), pad=(8, 4))
d0.line([px(46, 42)[0] - 30, px(46, 42)[1] + 12, spx + 9, spy - 10], fill=(120, 90, 10), width=2)

# gates: Jump Yard + Raceway
gate_marker(*px(JY["entrance"]["x"], JY["entrance"]["z"]))
paste_plate(canvas, d0, *px(-56, 42), "Jump Yard gate", font=F_SMALL, bg=(236, 253, 245, 244), border=GATE, pad=(8, 4))
d0.line([px(-56, 42)[0] + 44, px(-56, 42)[1] + 12, *px(JY["entrance"]["x"], JY["entrance"]["z"] - 6)], fill=GATE, width=2)
gate_marker(*px(RT["entrance"]["x"], RT["entrance"]["z"]))
paste_plate(canvas, d0, *px(-374, -112), "Raceway gate", font=F_SMALL, bg=(236, 253, 245, 244), border=GATE, pad=(8, 4))
d0.line([px(-374, -112)[0] + 52, px(-374, -112)[1], *px(RT["entrance"]["x"], RT["entrance"]["z"])], fill=GATE, width=2)

# ------------------------------------------------------------------ landmarks
LM_OFFSETS = {
    "amp-tower": (-42, -140), "clock-tower": (-160, -58), "campus-hall": (-288, -342),
    "stadium": (-352, 404), "brick-works": (348, 332), "hospital": (288, 58),
    "market": (96, 126), "civic-park": (-102, 12),
}
LM_LIST = []
for lm in P["landmarks"]:
    if lm["id"] in ("racetrack", "jump-yard"):
        continue
    LM_LIST.append(lm)
    cx, cy = px(lm["x"], lm["z"])
    d0.polygon([(cx, cy - 10), (cx + 10, cy), (cx, cy + 10), (cx - 10, cy)], fill=(30, 58, 138), outline=(255, 255, 255))
    d0.text((cx, cy), str(len(LM_LIST)), font=F_MICRO, fill=(255, 255, 255), anchor="mm")
    ox, oz = LM_OFFSETS.get(lm["id"], (lm["x"], lm["z"] - 24))
    lx, ly = px(ox, oz)
    bb = paste_plate(canvas, d0, lx, ly, lm["name"], font=F_PLATE_S, bg=(255, 255, 255, 238), pad=(8, 4), radius=8)
    # leader from label edge to landmark pin
    ex = min(max(cx, bb[0]), bb[2])
    ey = min(max(cy, bb[1]), bb[3])
    if (ex - cx) ** 2 + (ey - cy) ** 2 > 20 ** 2:
        d0.line([(cx, cy), (ex, ey)], fill=(30, 58, 138), width=2)

# ------------------------------------------------------------------ ramp badges + directory
RAMP_ORDER = [
    "r-maples-on", "r-campus-off", "r-downtown-e-on", "r-eastside-off",
    "r-raceway-off", "r-racetrack-on", "r-foothills-off", "r-stadium-on", "r-southbank-off",
    "r-west-end-off", "r-west-end-on", "r-east-end-off", "r-east-end-on",
]
BADGE_POS = {
    "r-maples-on": (134, -336), "r-campus-off": (-96, -338), "r-downtown-e-on": (176, -142),
    "r-eastside-off": (180, 128), "r-raceway-off": (-224, -130), "r-racetrack-on": (-326, -62),
    "r-foothills-off": (-332, 124), "r-stadium-on": (132, 274), "r-southbank-off": (-86, 276),
    "r-west-end-off": (-404, -84), "r-west-end-on": (-404, 84),
    "r-east-end-off": (428, 96), "r-east-end-on": (404, -84),
}
ramp_by_id = {r["id"]: r for r in P["ramps"]}
RAMP_LIST = []
for idx, rid in enumerate(RAMP_ORDER, 1):
    r = ramp_by_id[rid]
    code = f"R{idx}"
    RAMP_LIST.append((code, r))
    bx, bz = BADGE_POS.get(rid, (r["x"], r["z"]))
    cx, cy = px(bx, bz)
    mx, my = px(r["x"], r["z"])
    d0.line([cx, cy, mx, my], fill=(31, 41, 55), width=2)
    col = ON if r["kind"] == "on" else OFF
    d0.ellipse([cx - 16, cy - 16, cx + 16, cy + 16], fill=col, outline=(255, 255, 255), width=3)
    d0.text((cx, cy), code, font=F_BADGE, fill=(255, 255, 255), anchor="mm")

# ------------------------------------------------------------------ straight / curve annotations
lbl = px(64, 352)
rot_plate(canvas, d0, lbl[0] - 22, lbl[1] + 8, "LONG STRAIGHT · 3 blocks without a cross street", 90, font=F_TAG,
          fg=(55, 65, 81), bg=(248, 250, 252, 236))
rot_plate(canvas, d0, *px(352, -352), "MAPLE CRESCENT · long sweep r = 320 m", -45, font=F_PLATE_S, fg=(55, 65, 81))
rot_plate(canvas, d0, *px(-272, 296), "SOUTHBANK DIAGONAL · cuts across blocks at grade", 45, font=F_PLATE_S, fg=(55, 65, 81))
# rounded corner callout (NW corner)
paste_plate(canvas, d0, *px(-430, -310), "rounded corner arc", font=F_TAG, bg=(255, 255, 255, 225), pad=(7, 3))
# uphill / downhill arrows
def grad_arrow(x1, z1, x2, z2, label, lx, lz, col=(22, 101, 52)):
    ax, ay = px(x1, z1)
    bx, by = px(x2, z2)
    d0.line([ax, ay, bx, by], fill=(255, 255, 255), width=10)
    d0.line([ax, ay, bx, by], fill=col, width=5)
    arrow_head(d0, bx, by, bx - ax, by - ay, 14, col, (255, 255, 255), 2)
    paste_plate(canvas, d0, *px(lx, lz), label, font=F_SMALL, fg=col, bg=(240, 253, 244, 238), border=col, pad=(8, 4))


grad_arrow(-300, -330, -392, -392, "UPHILL +5.0 m (Foothills)", -282, -318)
grad_arrow(-420, -430, -330, -372, "DOWNHILL", -440, -446)
grad_arrow(300, 380, 392, 392, "UPHILL +3.5 m (Southbank)", 282, 362)
grad_arrow(400, 420, 310, 392, "DOWNHILL", 424, 434)

# ------------------------------------------------------------------ sample route
def build_route():
    pts = [(-384, 128), (-448, 128), (-448, 64)]
    pts += [(q["x"], q["z"]) for q in lanes["r-west-end-on"]["pts"]]
    pts += [(q["x"], q["z"]) for q in lanes["crosstown-eb-outer"]["pts"] if -288.01 <= q["x"] <= 232.01]
    pts += [(q["x"], q["z"]) for q in lanes["ie-eb-to-cw"]["pts"]]
    ring = lanes["belt-cw-outer"]["pts"]
    i0 = min(range(len(ring)), key=lambda i: (ring[i]["x"] - 250.4) ** 2 + (ring[i]["z"] - 64) ** 2)
    i1 = min(range(len(ring)), key=lambda i: (ring[i]["x"] - 250.4) ** 2 + (ring[i]["z"] - 96) ** 2)
    i = i0
    for _ in range(len(ring) + 2):
        pts.append((ring[i]["x"], ring[i]["z"]))
        if i == i1:
            break
        i = (i + 1) % len(ring)
    pts += [(q["x"], q["z"]) for q in lanes["r-eastside-off"]["pts"]]
    pts += [(192, 192), (192, 0), (0, 0)]
    clean = []
    for p in pts:
        if not clean or math.hypot(p[0] - clean[-1][0], p[1] - clean[-1][1]) > 0.4:
            clean.append(p)
    return clean


route = build_route()
rpix = [px(x, z) for x, z in route]
d0.line(rpix, fill=(255, 255, 255), width=20, joint="curve")
d0.line(rpix, fill=ROUTE, width=10, joint="curve")
rlen = polyline_len_px(route)
arrow_at, _ = sample_polyline_px(route, [100 + i * 210 for i in range(int(rlen // 210) + 1)])
for x, y, tx, ty in arrow_at:
    arrow_head(d0, x, y, tx, ty, 14, ROUTE, (255, 255, 255), 3)

ROUTE_STOPS = [
    (1, "Start · Westgate homes", (-384, 128)),
    (2, "West End On ramp", (-448, 64)),
    (3, "I-64 EB through Interchange West", (-256, 5.6)),
    (4, "Interchange East · link to Belt CW", (249, 36)),
    (5, "Eastside Off ramp", (221, 141)),
    (6, "Downtown finish (Crosstown St)", (0, 0)),
]
STOP_OFFSETS = {1: (8, 30), 2: (-42, 20), 3: (-180, 32), 4: (20, 64), 5: (58, 16), 6: (58, -36)}
for num, label, (wx, wz) in ROUTE_STOPS:
    # snap to the nearest route point so the marker sits on the line
    idx = min(range(len(route)), key=lambda i: (route[i][0] - wx) ** 2 + (route[i][1] - wz) ** 2)
    rx, rz = route[idx]
    cx, cy = px(rx, rz)
    d0.ellipse([cx - 21, cy - 21, cx + 21, cy + 21], fill=(255, 255, 255), outline=ROUTE, width=5)
    d0.text((cx, cy), str(num), font=F_ROUTE, fill=ROUTE, anchor="mm")
    ox, oz = STOP_OFFSETS[num]
    lx, ly = px(rx + ox, rz + oz)
    bb = paste_plate(canvas, d0, lx, ly, f"{num}  {label}", font=F_PLATE_S, fg=(88, 28, 135),
                     bg=(253, 244, 255, 244), border=ROUTE, pad=(9, 4), radius=9)
    ex = min(max(cx, bb[0]), bb[2])
    ey = min(max(cy, bb[1]), bb[3])
    ax, ay = cx + (ex - cx) * 0.55, cy + (ey - cy) * 0.55
    d0.line([ax, ay, ex, ey], fill=ROUTE, width=2)

# ------------------------------------------------------------------ right panel
sys.path.insert(0, HERE)
from road_plan_panel import draw_panel  # noqa: E402

draw_panel(canvas, d0, PANEL_X, MY, PANEL_W, M, P, RAMP_LIST, ROUTE_STOPS, LM_LIST,
           {"signals": len(P["signals"]), "signals_shown": sig_shown, "stops": len(P["stops"]), "stops_shown": stop_shown},
           F)

# ------------------------------------------------------------------ footer + save
d0.text((MX, MY + M + 24), "Amp City road plan v2b · proposal for owner approval · the in-game minimap is removed; this PNG is not a HUD element.",
        font=F_PLATE_S, fill=MUTED)
out = canvas.convert("RGB")
out.save(OUT, "PNG", optimize=True)
print("ROAD PLAN PNG:", OUT, out.size, "ramps", len(RAMP_LIST), "signals shown", sig_shown, "/", len(P["signals"]),
      "stops shown", stop_shown, "/", len(P["stops"]))
