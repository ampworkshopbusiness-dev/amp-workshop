"""Render the Light Bee material-assignment proof sheet inputs (Blender -b).

Usage:
  blender.exe -b --factory-startup --python scripts/model/make_bike_materials_preview.py -- \
      <in.glb> <out_dir>

The GLB is coloured with the exact runtime material mapping from
src/components/labs/ultraBee.ts for two deliberately contrasting builds:
  hub  : Volt yellow frame/bodywork, Chi green battery, QS Motor silver motor,
         Fardriver red controller accent, dark hardware/seat/cover (hub build)
  mid  : Racing red frame/bodywork, EWatt blue battery, TORP teal motor/controller,
         dark hardware/seat/cover (mid-drive build)
Renders:
  exploded_hub.png                 parts pulled apart (3/4 view)
  iso_<part>_hub.png               one component at a time (frame, bodywork, battery,
                                   motor, hardware, seat, top) in the hub palette
  hub_l / hub_r / hub_ql / hub_qr  assembled orbit, both sides, hub palette
  mid_l / mid_r / mid_ql / mid_qr  assembled orbit, both sides, mid palette
Also prints a line per colour override: which GLB object names receive each colour.
"""
import bpy
import os
import sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SRC = argv[0] if len(argv) > 0 else "C:/Users/wobby/dev/amp-ship-freebuff/public/models/ultra-bee.glb"
OUT = (argv[1] if len(argv) > 1 else "C:/Users/wobby/AppData/Local/Temp/rev5-bike/matprev").rstrip("/")
os.makedirs(OUT, exist_ok=True)

# Runtime colours shared across builds (fixed hardware). Same hexes as ultraBee.ts.
C_HARDWARE = (0x1B / 255, 0x20 / 255, 0x27 / 255)
C_SEAT = (0x15 / 255, 0x18 / 255, 0x1D / 255)
C_COVER = (0x20 / 255, 0x25 / 255, 0x2D / 255)
C_BLACK = (0x10 / 255, 0x13 / 255, 0x17 / 255)
C_CTRL = (0x20 / 255, 0x26 / 255, 0x2E / 255)
C_EDGE = (0x9A / 255, 0xA4 / 255, 0xAF / 255)
C_RUBBER = (0x0E / 255, 0x11 / 255, 0x15 / 255)
C_RIM = (0xB4 / 255, 0xBF / 255, 0xCE / 255)
C_TIRE = (0x15 / 255, 0x1A / 255, 0x22 / 255)


def rgb(hexv):
    return ((hexv >> 16) / 255, ((hexv >> 8) & 255) / 255, (hexv & 255) / 255)


PALETTES = {
    "hub": {
        "frame": rgb(0xD2AC1C),   # Volt yellow (bikeColors "volt")
        "battery": rgb(0x24503F),  # ChiBatterySystems pack (#24503f)
        "motor": rgb(0x9AA3AD),    # QS Motor (#9aa3ad)
        "controller": rgb(0x8F2D26),  # Fardriver (#8f2d26)
    },
    "mid": {
        "frame": rgb(0xB02A20),   # Racing red (bikeColors "racing")
        "battery": rgb(0x2A5590),  # EWatt pack (#2a5590)
        "motor": rgb(0x1F6F78),    # TORP (#1f6f78)
        "controller": rgb(0x1F6F78),  # TORP controller (#1f6f78)
    },
}

# Which GLB meshes each runtime material is applied to (ultraBee.ts).
BINDING = {
    "frame_paint": ["frame", "fair_medium", "fair_heavy"],
    "battery_pack": ["battery"],
    "motor": ["motor"],
    "controller_brand": ["controller_accent"],
    "hardware": ["trim", "swingarm"],
    "seat": ["seat"],
    "battery_cover": ["battery_cover"],
}

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
for m in list(bpy.data.materials):
    bpy.data.materials.remove(m)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
base_pos = {o.name: o.location.copy() for o in meshes}
names = {o.name for o in meshes}


def paint(palette_name):
    P = PALETTES[palette_name]
    col = {
        "frame": P["frame"],
        "fair_medium": P["frame"],
        "fair_heavy": P["frame"],
        "battery": P["battery"],
        "motor": P["motor"],
        "controller_accent": P["controller"],
    }
    fixed = {
        "trim": C_HARDWARE,
        "swingarm": C_HARDWARE,
        "seat": C_SEAT,
        "battery_cover": C_COVER,
        "fork": C_BLACK,
        "fair_light": C_BLACK,
        "front_fender": C_BLACK,
        "headlight": C_BLACK,
        "throttle": C_BLACK,
        "display": C_BLACK,
        "bar": rgb(0x14171C),
        "grip": C_RUBBER,
        "headlight_lens": (0.80, 0.90, 0.98),
        "headlight_bulb": (1.0, 0.95, 0.80),
        "display_screen": (0x0A / 255, 0x22 / 255, 0x30 / 255),
        "controller": C_CTRL,
        "controller_connectors": C_EDGE,
        "rim_f": C_RIM,
        "rim_r": C_RIM,
        "tire_f": C_TIRE,
        "tire_r": C_TIRE,
    }
    col.update(fixed)
    for o in meshes:
        c = col.get(o.name, (0.9, 0.0, 0.9))
        o.color = (*c, 1.0)
    missing = [n for n in BINDING["frame_paint"] if n not in names]
    print("PAINT", palette_name, "frame paint objects:",
          [n for n in col if col[n] == P["frame"]],
          "battery:", [n for n in col if col[n] == P["battery"]],
          "motor:", [n for n in col if col[n] == P["motor"]],
          "missing:", missing)


scn = bpy.context.scene
scn.render.engine = "BLENDER_WORKBENCH"
scn.display.shading.light = "STUDIO"
scn.display.shading.color_type = "OBJECT"
scn.display.shading.show_cavity = True
scn.display.shading.show_shadows = False
scn.display.shading.show_object_outline = False
scn.render.resolution_x = 1000
scn.render.resolution_y = 720
scn.render.film_transparent = False
scn.world = bpy.data.worlds.new("w")
scn.world.color = (0.06, 0.07, 0.09)
scn.render.image_settings.file_format = "PNG"

cam_data = bpy.data.cameras.new("cam")
cam_data.type = "ORTHO"
cam = bpy.data.objects.new("cam", cam_data)
scn.collection.objects.link(cam)
scn.camera = cam
TARGET = Vector((0.0, 0.0, 0.56))


def shoot(name, direction, ortho=1.95, target=TARGET, res=(1000, 720)):
    scn.render.resolution_x, scn.render.resolution_y = res
    d = Vector(direction).normalized()
    cam.location = target + d * 5
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    cam_data.ortho_scale = ortho
    scn.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)


def reset_positions():
    for o in meshes:
        o.location = base_pos[o.name]


# ---------------------------------------------------------------- assembled orbit
for pal in ("hub", "mid"):
    paint(pal)
    reset_positions()
    shoot(f"{pal}_l", (0.0, -1.0, 0.04))
    shoot(f"{pal}_r", (0.0, 1.0, 0.04))
    shoot(f"{pal}_ql", (0.9, -0.9, 0.35))
    shoot(f"{pal}_qr", (0.9, 0.9, 0.35))


# ---------------------------------------------------------------- isolated parts
def show_only(selected):
    for o in meshes:
        o.hide_render = o.name not in selected


paint("hub")
reset_positions()
sets = {
    "iso_frame": ["frame", "fair_medium", "fair_heavy"],
    "iso_bodywork": ["fair_medium", "fair_heavy"],
    "iso_battery": ["battery"],
    "iso_motor": ["motor"],
    "iso_hardware": ["swingarm", "trim"],
    "iso_seat": ["seat", "battery_cover"],
    "iso_top": ["bar", "grip", "throttle", "display", "display_screen", "headlight", "headlight_lens",
                "headlight_bulb", "controller", "controller_accent", "controller_connectors", "fork", "fair_light"],
}
for fname, sel in sets.items():
    show_only(set(sel))
    shoot(fname + "_hub", (0.45, -1.0, 0.18), 1.95, Vector((0.0, 0.0, 0.55)))
for o in meshes:
    o.hide_render = False

# ---------------------------------------------------------------- exploded view (hub palette)
paint("hub")
offsets = {
    "frame": (0, 0, 0),
    "fair_medium": (-0.04, 0.20, 0.10),
    "fair_heavy": (-0.06, 0.20, 0.10),
    "seat": (0.02, 0, 0.30),
    "battery_cover": (0.02, 0, 0.20),
    "battery": (0.04, -0.22, 0.03),
    "motor": (0.04, -0.34, -0.01),
    "swingarm": (-0.05, -0.46, -0.03),
    "trim": (-0.05, -0.46, -0.07),
    "controller": (-0.02, 0.24, 0.12),
    "controller_accent": (-0.02, 0.24, 0.12),
    "controller_connectors": (-0.02, 0.24, 0.12),
    "fork": (0.10, 0.06, 0),
    "fair_light": (0.10, 0.06, 0),
    "front_fender": (0.10, 0.06, 0),
    "headlight": (0.10, 0.06, 0),
    "headlight_lens": (0.10, 0.06, 0),
    "headlight_bulb": (0.10, 0.06, 0),
    "bar": (0.10, 0.06, 0),
    "grip": (0.10, 0.06, 0),
    "throttle": (0.10, 0.06, 0),
    "display": (0.10, 0.06, 0),
    "display_screen": (0.10, 0.06, 0),
    "rim_f": (0.20, 0.24, -0.06),
    "tire_f": (0.20, 0.24, -0.06),
    "rim_r": (-0.20, 0.24, -0.06),
    "tire_r": (-0.20, 0.24, -0.06),
}
for o in meshes:
    dx, dy, dz = offsets.get(o.name, (0, 0, 0))
    o.location = base_pos[o.name] + Vector((dx, dy, dz))
shoot("exploded_hub", (0.72, 1.0, 0.42), 2.35, Vector((0.0, 0.0, 0.58)), (1200, 860))
shoot("exploded_hub_side", (0.0, 1.0, 0.06), 2.35, Vector((0.0, 0.0, 0.58)), (1200, 860))
print("MATERIAL PREVIEW RENDERS DONE", OUT)
