"""Right-hand legend / directory panel for docs/city-road-plan.png."""
import math

from PIL import Image, ImageDraw

PAPER = (243, 239, 230)
INK = (27, 35, 48)
MUTED = (86, 97, 112)
LINE = (214, 208, 196)
BELT = (29, 78, 216)
CROSS = (180, 83, 9)
ON = (15, 138, 74)
OFF = (192, 57, 43)
LINK = (234, 179, 8)
ROUTE = (162, 28, 175)
FENCE_C = (127, 29, 29)
GATE = (13, 120, 86)


def draw_panel(canvas, draw, x, y0, w, h, plan, ramp_list, route_stops, landmarks, counts, F):
    cx = x + 34
    cw = w - 68
    y = y0 + 28

    f_hdr = F("arialbd.ttf", 27)
    f_body = F("arial.ttf", 19)
    f_bodyb = F("arialbd.ttf", 19)
    f_small = F("arial.ttf", 17)
    f_smallb = F("arialbd.ttf", 17)
    f_chip = F("arialbd.ttf", 15)
    f_num = F("arialbd.ttf", 17)

    def section(title, accent):
        nonlocal y
        draw.rounded_rectangle([cx, y + 2, cx + 7, y + 34], radius=3, fill=accent)
        draw.text((cx + 18, y + 1), title, font=f_hdr, fill=INK)
        y += 46

    def wrap(text, font, maxw):
        words = text.split()
        lines, cur = [], ""
        for wd in words:
            test = wd if not cur else cur + " " + wd
            if draw.textlength(test, font=font) <= maxw:
                cur = test
            else:
                if cur:
                    lines.append(cur)
                cur = wd
        if cur:
            lines.append(cur)
        return lines

    def para(text, font=None, fill=INK, line_h=26, indent=0, gap_after=4, maxw=None):
        nonlocal y
        font = font or f_body
        for ln in wrap(text, font, maxw or (cw - indent)):
            draw.text((cx + indent, y), ln, font=font, fill=fill)
            y += line_h
        y += gap_after

    def bullet(text, dot=(29, 78, 216), font=None, fill=INK, line_h=26, gap_after=3):
        nonlocal y
        font = font or f_body
        draw.ellipse([cx + 2, y + 9, cx + 11, y + 18], fill=dot)
        lines = wrap(text, font, cw - 20)
        for ln in lines:
            draw.text((cx + 20, y), ln, font=font, fill=fill)
            y += line_h
        y += gap_after

    # ------------------------------------------------------------ at a glance
    section("AT A GLANCE", (71, 85, 105))
    bullet("Footprint: 15 x 15 tiles of 64 m = 960 m x 960 m.", (71, 85, 105))
    bullet("Playable city: fence at ±464 m, 14 x 14 blocks (196 tiles), streets every 64 m.", (71, 85, 105))
    bullet("Hills: Foothills NW +5.0 m, Southbank SE +3.5 m (max grade 5%).", (71, 85, 105))
    y += 2
    # scale bar: 0-100-200 m
    ppm = 2400 / 1120.0
    bx0 = cx + 4
    by = y + 12
    draw.rectangle([bx0, by, bx0 + 100 * ppm, by + 8], fill=INK)
    draw.rectangle([bx0 + 100 * ppm, by, bx0 + 200 * ppm, by + 8], fill=(255, 255, 255), outline=INK, width=2)
    for m_val in (0, 100, 200):
        xx = bx0 + m_val * ppm
        draw.line([xx, by - 5, xx, by + 13], fill=INK, width=2)
        draw.text((xx, by + 16), f"{m_val} m", font=f_small, fill=INK, anchor="mt")
    draw.text((bx0 + 200 * ppm + 18, by - 8), "1 tile = 64 m", font=f_smallb, fill=MUTED)
    y = by + 46

    # ------------------------------------------------------------ freeway system
    section("FREEWAY SYSTEM", BELT)
    # swatches
    draw.line([cx, y + 12, cx + 46, y + 12], fill=BELT, width=9)
    draw.text((cx + 58, y), "THE BELT — closed ring loop, 10.5 m deck, 2 lanes each way.", font=f_bodyb, fill=INK)
    y += 26
    para("CW runs clockwise on the inner lanes; CCW runs anticlockwise on the outer lanes. White arrows on the map show travel.", f_small, MUTED, 24, 58, 4)
    draw.line([cx, y + 12, cx + 46, y + 12], fill=CROSS, width=9)
    draw.text((cx + 58, y), "I-64 CROSSTOWN — connecting freeway, 15.5 m deck.", font=f_bodyb, fill=(124, 45, 18))
    y += 26
    para("Runs east-west along z = 0, bridges over the Belt, eases to grade at x = ±448 and meets Perimeter Blvd.", f_small, MUTED, 24, 58, 4)
    draw.line([cx, y + 12, cx + 46, y + 12], fill=LINK, width=9)
    draw.text((cx + 58, y), "Interchange links — 8 yellow connectors, 4 per interchange.", font=f_bodyb, fill=INK)
    y += 26
    para("Interchange West (-256, 0) and Interchange East (256, 0): Belt ↔ Crosstown in all four directions.", f_small, MUTED, 24, 58, 4)
    draw.ellipse([cx + 10, y + 3, cx + 36, y + 27], fill=ON)
    draw.text((cx + 23, y + 15), "ON", font=f_chip, fill=(255, 255, 255), anchor="mm")
    draw.text((cx + 44, y), "on-ramp", font=f_small, fill=INK)
    draw.ellipse([cx + 138, y + 3, cx + 164, y + 27], fill=OFF)
    draw.text((cx + 151, y + 15), "OFF", font=f_chip, fill=(255, 255, 255), anchor="mm")
    draw.text((cx + 172, y), "exit / off-ramp", font=f_small, fill=INK)
    draw.text((cx + 300, y), "13 surface ramps · 8 links · every ramp meets a street", font=f_small, fill=MUTED)
    y += 38

    # ------------------------------------------------------------ ramps directory
    section("RAMPS, MERGES & EXITS", ON)
    for code, r in ramp_list:
        is_on = r["kind"] == "on"
        col = ON if is_on else OFF
        draw.rounded_rectangle([cx, y + 1, cx + 46, y + 25], radius=6, fill=col)
        draw.text((cx + 23, y + 13), "ON" if is_on else "OFF", font=f_chip, fill=(255, 255, 255), anchor="mm")
        head = f"{code}  {r['name']}"
        draw.text((cx + 54, y), head, font=f_smallb, fill=INK)
        hw = draw.textlength(head, font=f_smallb)
        dest = f"→ {r['destination']}"
        draw.text((cx + 54 + hw + 8, y), dest, font=f_small, fill=MUTED)
        y += 26
    para("Badges sit beside each ramp; leader lines point to it. Merge/diverge noses join the deck lanes in layout.ts.", f_small, MUTED, 23, 0, 6)
    y += 6

    # ------------------------------------------------------------ sample route
    section("SAMPLE ROUTE (1 → 6)", ROUTE)
    steps = [
        "Start in Westgate homes at (-384, 128).",
        "West on z = 128 St to Perimeter Blvd (-448), then north to West End On.",
        "West End On ramp joins I-64 Eastbound; ride east through Interchange West (-256, 0).",
        "Through Interchange East (256, 0), take the yellow link onto The Belt CW (heading south).",
        "Eastside Off ramp leaves at (250.4, 96) and lands at (192, 192).",
        "North 3 blocks on x = 192 St, then west under I-64 on Crosstown St to Downtown (0, 0).",
    ]
    for i, txt in enumerate(steps, 1):
        draw.ellipse([cx + 1, y + 1, cx + 27, y + 27], fill=(255, 255, 255), outline=ROUTE, width=3)
        draw.text((cx + 14, y + 14), str(i), font=f_num, fill=ROUTE, anchor="mm")
        lines = wrap(txt, f_small, cw - 38)
        for ln in lines:
            draw.text((cx + 38, y + 1), ln, font=f_small, fill=INK)
            y += 24
        y += 4
    y += 8

    # ------------------------------------------------------------ surface streets + places
    section("STREETS & PLACES TO RIDE", CROSS)
    # signal / stop icons
    sx, sy = cx + 2, y + 2
    draw.rounded_rectangle([sx, sy, sx + 18, sy + 14], radius=3, fill=(24, 30, 40), outline=(255, 255, 255))
    for dx, col in [(5, (239, 68, 68)), (9, (245, 158, 11)), (13, (34, 197, 94))]:
        draw.ellipse([sx + dx - 2, sy + 5, sx + dx + 2, sy + 9], fill=col)
    draw.text((cx + 26, y), f"Traffic lights: {counts['signals']} junctions", font=f_smallb, fill=INK)
    ox = cx + 300
    octp = [(ox + 9 + 8 * math.cos(math.pi / 8 + k * math.pi / 4), y + 8 + 8 * math.sin(math.pi / 8 + k * math.pi / 4)) for k in range(8)]
    draw.polygon(octp, fill=(220, 38, 38), outline=(255, 255, 255))
    draw.text((ox + 26, y), f"Stop signs: {counts['stops']} junctions", font=f_smallb, fill=INK)
    y += 30
    para("Major crossings (downtown, Crosstown St, Belt-side streets, ramp landings) are signalised; residential and superblock corners have stop signs. Cars stop, queue, merge and turn on these controls.", f_small, MUTED, 23, 0, 5)
    bullet("Jump Yard — 3 x 3 tiles (192 x 192 m): dirt lot, 6 sand launch ramps up to 4.2 m and landing mounds; gate on the north edge street (z = 64).", (146, 92, 36), f_small, INK, 24, 2)
    bullet("Foothills Raceway — 3 x 2 tiles (192 x 128 m): 160 x 94 m oval, infield grandstand and pit garage; gate at (-320, -128).", (31, 41, 55), f_small, INK, 24, 2)
    bullet("Long curves: 4 rounded Perimeter Blvd corners (r = 128 m) and Maple Crescent (r = 320 m) sweeping across the NE blocks.", (71, 85, 105), f_small, INK, 24, 2)
    bullet("Diagonal: Southbank Diagonal from (-448, 192) to (-128, 448) cuts across blocks at grade, leaving triangular lots.", (71, 85, 105), f_small, INK, 24, 2)
    bullet("Long straight: x = 64 and x = 192 avenues run 3 blocks (z = 256..448) with no cross street; z = -320 is closed from x = 192..256.", (71, 85, 105), f_small, INK, 24, 2)
    bullet("Superblocks: Southbank 2x3, Works 2x1, Market 2x1, Eastgate 2x1, Northside 1x2, Westgate 1x2, Raceway 3x2, Jump Yard 3x3.", (71, 85, 105), f_small, INK, 24, 2)
    y += 6
    draw.text((cx, y), "LANDMARKS", font=f_smallb, fill=MUTED)
    y += 25
    col_w = cw // 2
    for i, lm in enumerate(landmarks):
        col = i % 2
        row = i // 2
        lx = cx + col * col_w
        ly = y + row * 26
        draw.ellipse([lx, ly + 2, lx + 20, ly + 22], fill=(30, 58, 138))
        draw.text((lx + 10, ly + 12), str(i + 1), font=F("arialbd.ttf", 12), fill=(255, 255, 255), anchor="mm")
        draw.text((lx + 27, ly), lm["name"], font=f_small, fill=INK)
        draw.text((lx + 27, ly + 18), f"({lm['x']}, {lm['z']})", font=F("arial.ttf", 13), fill=MUTED)
    y += ((len(landmarks) + 1) // 2) * 44 + 6

    # ------------------------------------------------------------ edge
    section("PLAYABLE EDGE", FENCE_C)
    bullet("Short street name key: z = 0 is Crosstown St (under I-64); the outer ±448 m streets are Perimeter Blvd; x = 64 and x = 192 carry the 3-block straight.", (71, 85, 105), f_small, INK, 24, 2)
    bullet("Tall perimeter fence on all four sides at ±464 m (playable limit ±460 m).", FENCE_C, f_small, INK, 24, 2)
    bullet("Beyond the fence: non-playable backdrop blocks, trees and skyline continue so the city reads as going on past the edge.", FENCE_C, f_small, INK, 24, 2)
    bullet("No in-game minimap HUD. Street signs, ramp gantries, exit boards and landmarks carry navigation.", FENCE_C, f_small, INK, 24, 2)
    y += 8

    # ------------------------------------------------------------ files / re-run
    section("HOW THIS MAP IS MADE", (71, 85, 105))
    para("One source of truth: src/ride/city/layout.ts. It exports the grid, closed streets, freeway lanes/ramps, "
         "signal + stop junctions, Jump Yard and Raceway for the game and for this map.", f_small, MUTED, 24, 0, 6)
    para("node scripts/city/export_plan.mjs  →  Blender build_road_plan.py (3D routes + elevations)  →  "
         "overlay_road_plan.py + road_plan_panel.py (labels, directory, legend).", f_small, MUTED, 24, 0, 6)
    para("Out of scope for this PNG: no game HUD map, and the road layout is not deployed until the owner approves this plan.", f_small, MUTED, 24, 0, 6)

    if y > y0 + h - 12:
        print(f"WARNING: panel overflow, content ends at {y}, panel bottom {y0 + h}")
