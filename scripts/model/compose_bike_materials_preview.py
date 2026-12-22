"""Compose the Light Bee material-assignment proof sheet from make_bike_materials_preview.py renders.

Usage (system Python with Pillow):
  python scripts/model/compose_bike_materials_preview.py <render_dir> <out.png>
"""
import os
import sys
from PIL import Image, ImageDraw, ImageFont

SRC = (sys.argv[1] if len(sys.argv) > 1 else "C:/Users/wobby/AppData/Local/Temp/rev5-bike/matprev").rstrip("/")
OUT = sys.argv[2] if len(sys.argv) > 2 else "docs/bike-materials-v5.png"

PANELS = [
    ("exploded_hub", "Exploded, hub build palette: Volt yellow frame/bodywork, Chi green battery, QS Motor silver motor, Fardriver red controller accent, dark hardware and seat"),
    ("exploded_hub_side", "Exploded side view: every colour-bearing part is a separate mesh with one material slot; no shell objects"),
    ("iso_frame_hub", "Isolated frame + bodywork (paint colour: frame, fair_medium, fair_heavy only)"),
    ("iso_battery_hub", "Isolated battery pack: battery colour touches this mesh only (battery_cover stays dark)"),
    ("iso_motor_hub", "Isolated motor disc: motor colour touches this mesh only, not frame or swingarm"),
    ("iso_hardware_hub", "Isolated swingarm + trim: fixed dark hardware, never sees motor/battery/frame colour"),
    ("iso_seat_hub", "Isolated seat + battery cover: fixed dark vinyl and cover colour"),
    ("iso_bodywork_hub", "Isolated bodywork: tank/shroud (fair_medium) and tail (fair_heavy) share the frame paint"),
    ("iso_top_hub", "Isolated steering + electrical: fork, cockpit, controller housing, metal connectors"),
    ("hub_l", "Assembled hub build, rider's left side: clean pack panel, motor disc, tank line, no bleed patches"),
    ("hub_r", "Assembled hub build, rider's right side: same clean regions"),
    ("hub_ql", "Hub build three-quarter view: frame paint and hardware stay fixed"),
    ("hub_qr", "Hub build rear three-quarter view"),
    ("mid_l", "Assembled mid-drive build, rider's left: Racing red frame, EWatt blue battery, TORP teal motor"),
    ("mid_r", "Assembled mid-drive build, rider's right: battery/motor colours stay off frame and swingarm"),
    ("mid_ql", "Mid-drive three-quarter view: TORP motor housing only is teal"),
    ("mid_qr", "Mid-drive rear three-quarter view"),
]

cols = 3
cell_w = 560
cell_h = 400
pad = 14
head = 84
foot = 46
try:
    f_title = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 30)
    f_sub = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 16)
    f_cap = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 15)
except Exception:
    f_title = f_sub = f_cap = ImageFont.load_default()

rows = (len(PANELS) + cols - 1) // cols
W = cols * cell_w + (cols + 1) * pad
H = head + rows * (cell_h + foot + pad) + pad
sheet = Image.new("RGB", (W, H), (12, 14, 18))
d = ImageDraw.Draw(sheet)
d.text((pad, 14), "Light Bee shared model - revision 5 material assignments (clean split, no bleed)", font=f_title, fill=(240, 244, 250))
d.text(
    (pad, 52),
    "Runtime colours from src/components/labs/ultraBee.ts. Hub: Volt yellow / Chi green / QS silver / Fardriver red. Mid: Racing red / EWatt blue / TORP teal.",
    font=f_sub,
    fill=(170, 182, 200),
)


def wrap(text, max_chars=68):
    words = text.split()
    lines, cur = [], ""
    for w in words:
        if len(cur) + len(w) + 1 > max_chars:
            lines.append(cur)
            cur = w
        else:
            cur = (cur + " " + w).strip()
    if cur:
        lines.append(cur)
    return lines[:2]


for i, (name, cap) in enumerate(PANELS):
    path = os.path.join(SRC, name + ".png")
    im = Image.open(path).convert("RGB")
    scale = max(cell_w / im.width, cell_h / im.height)
    im2 = im.resize((max(cell_w, int(im.width * scale)), max(cell_h, int(im.height * scale))), Image.LANCZOS)
    x0 = (im2.width - cell_w) // 2
    y0 = (im2.height - cell_h) // 2
    im2 = im2.crop((x0, y0, x0 + cell_w, y0 + cell_h))
    cx = pad + (i % cols) * (cell_w + pad)
    cy = head + pad + (i // cols) * (cell_h + foot + pad)
    sheet.paste(im2, (cx, cy))
    d.rectangle([cx, cy, cx + cell_w - 1, cy + cell_h - 1], outline=(40, 48, 60))
    for li, line in enumerate(wrap(cap)):
        d.text((cx + 6, cy + cell_h + 6 + li * 19), line, font=f_cap, fill=(196, 206, 220))

out_path = OUT if os.path.isabs(OUT) else os.path.join("C:/Users/wobby/dev/amp-ship-freebuff", OUT)
sheet.save(out_path, optimize=True)
print("wrote", out_path, sheet.size)
