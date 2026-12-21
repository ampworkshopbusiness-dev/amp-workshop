from PIL import Image, ImageDraw, ImageFont

SRC = "C:/Users/wobby/AppData/Local/Temp/rev4-bike/show"
OUT = "C:/Users/wobby/dev/amp-ship-freebuff/docs/bike-preview-v3.png"

panels = [
    ("mid-1", "Mid-drive, Volt yellow, 3/4 view (no headlight, no kickstand, no floor lines)"),
    ("mid-2", "Mid-drive, front view: black number plate, repaired fender"),
    ("crop_mid", "Mid-drive close-up: seat sides, pack, frame, motor, wiring"),
    ("hub-1", "Hub motor, Volt yellow, 3/4 view"),
    ("mid-aero-1", "Aero discs recessed in both rims (mid-drive)"),
    ("crop_aero", "Aero disc close-up: inside the rim, hub visible, clear of brake/fork"),
]
cols = 3
cell_w = 560
cell_h = 470
pad = 14
head = 70
foot = 44
try:
    f_title = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 30)
    f_cap = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 17)
except Exception:
    f_title = f_cap = ImageFont.load_default()

rows = (len(panels) + cols - 1) // cols
W = cols * cell_w + (cols + 1) * pad
H = head + rows * (cell_h + foot) + (rows + 1) * pad
sheet = Image.new("RGB", (W, H), (12, 14, 18))
d = ImageDraw.Draw(sheet)
d.text((pad, 18), "Light Bee shared model - revision 3 (rebuilt GLB + runtime)", font=f_title, fill=(240, 244, 250))
for i, (name, cap) in enumerate(panels):
    im = Image.open(f"{SRC}/{name}.png").convert("RGB")
    # centre crop to the panel aspect
    tw, th = cell_w, cell_h
    scale = max(tw / im.width, th / im.height)
    im2 = im.resize((max(tw, int(im.width * scale)), max(th, int(im.height * scale))), Image.LANCZOS)
    x0 = (im2.width - tw) // 2
    y0 = (im2.height - th) // 2
    im2 = im2.crop((x0, y0, x0 + tw, y0 + th))
    cx = pad + (i % cols) * (cell_w + pad)
    cy = head + pad + (i // cols) * (cell_h + foot + pad)
    sheet.paste(im2, (cx, cy))
    d.rectangle([cx, cy, cx + cell_w - 1, cy + cell_h - 1], outline=(40, 48, 60))
    d.text((cx + 8, cy + cell_h + 8), cap, font=f_cap, fill=(196, 206, 220))
sheet.save(OUT, optimize=True)
print("wrote", OUT, sheet.size)
