from PIL import Image, ImageDraw, ImageFont

SRC = "C:/Users/wobby/AppData/Local/Temp/rev5-bike"
OUT = "C:/Users/wobby/dev/amp-ship-freebuff/docs/bike-preview-v4.png"

# Front close-up crop from the orbit view.
m2 = Image.open(f"{SRC}/orbit/mid-2.png").convert("RGB")
m2.crop((250, 90, 560, 400)).resize((560, 560), Image.LANCZOS).save(f"{SRC}/orbit/crop_front.png")
m3 = Image.open(f"{SRC}/orbit/mid-3.png").convert("RGB")
m3.crop((250, 90, 560, 400)).resize((560, 560), Image.LANCZOS).save(f"{SRC}/orbit/crop_front2.png")

panels = [
    ("orbit/mid-1", "Mid-drive, Volt yellow, 3/4 view: original mud cover and headlight restored; no added plate, arc fender or bracket lines"),
    ("orbit/mid-2", "Orbit view 2: front end clear of added slabs and lines"),
    ("orbit/mid-3", "Orbit view 3: front three-quarter"),
    ("orbit/mid-4", "Orbit view 4: rider side"),
    ("orbit/hub-1", "Hub motor build: same restored front mud cover and headlight"),
    ("orbit/mid-aero-1", "Aero discs recessed in both rims (kept)"),
    ("orbit/crop_front", "Front close-up: original Sur-Ron mud cover, headlight (housing, clear lens, bulb), fork guards underneath"),
    ("orbit/crop_front2", "Front close-up 2: no front plate, no added brackets, original fork and wiring kept"),
]
cols = 3
cell_w = 560
cell_h = 470
pad = 14
head = 78
foot = 48
try:
    f_title = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 30)
    f_cap = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 16)
except Exception:
    f_title = f_cap = ImageFont.load_default()

rows = (len(panels) + cols - 1) // cols
W = cols * cell_w + (cols + 1) * pad
H = head + rows * (cell_h + foot) + (rows + 1) * pad
sheet = Image.new("RGB", (W, H), (12, 14, 18))
d = ImageDraw.Draw(sheet)
d.text((pad, 16), "Light Bee shared model - revision 4 (original mud cover + kept headlight, added plate/arc removed)", font=f_title, fill=(240, 244, 250))
for i, (name, cap) in enumerate(panels):
    im = Image.open(f"{SRC}/{name}.png").convert("RGB")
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
    # wrap caption to two lines
    words = cap.split()
    lines, cur = [], ""
    for w in words:
        if len(cur) + len(w) + 1 > 74:
            lines.append(cur)
            cur = w
        else:
            cur = (cur + " " + w).strip()
    if cur:
        lines.append(cur)
    for li, line in enumerate(lines[:2]):
        d.text((cx + 8, cy + cell_h + 8 + li * 19), line, font=f_cap, fill=(196, 206, 220))
sheet.save(OUT, optimize=True)
print("wrote", OUT, sheet.size)
