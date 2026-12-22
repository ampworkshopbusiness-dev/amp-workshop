"""Material-coloured QA renders of the shared bike GLB (Blender -b).

Usage:
  blender.exe -b --factory-startup --python scripts/model/qa_materials.py -- <in.glb> <out_dir> [filter,...]

Each material name is painted a vivid flat colour (the same colours the runtime gives
the part classes) so colour bleed between parts is easy to see:
  frame yellow, battery cyan, motor magenta, controller green, fair_medium orange,
  fair_heavy lime, fair_light white, seat red, fork black, trim brown, swingarm blue,
  front_plate dark grey, front_fender purple, battery_cover dark cyan, display teal.
Writes mat_side.png, mat_quarter.png, mat_quarter_l.png, mat_top.png.
"""
import bpy
import math
import sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SRC = argv[0]
OUT = argv[1].rstrip("/")
FILTER = [s for s in argv[2].split(",") if s] if len(argv) > 2 else []

COL = {
    "frame": (1.0, 0.82, 0.0),
    "battery": (0.0, 0.85, 1.0),
    "motor": (1.0, 0.0, 0.62),
    "controller": (0.1, 0.55, 0.15),
    "controller_accent": (0.1, 0.55, 0.15),
    "controller_connectors": (0.1, 0.55, 0.15),
    "fair_medium": (1.0, 0.35, 0.0),
    "fair_heavy": (0.55, 1.0, 0.0),
    "fair_light": (1.0, 1.0, 1.0),
    "seat": (1.0, 0.05, 0.05),
    "fork": (0.02, 0.02, 0.02),
    "trim": (0.45, 0.22, 0.05),
    "swingarm": (0.0, 0.25, 1.0),
    "front_plate": (0.12, 0.12, 0.12),
    "front_fender": (0.6, 0.0, 0.8),
    "battery_cover": (0.0, 0.30, 0.45),
    "display": (0.0, 0.5, 0.5),
    "display_screen": (0.0, 1.0, 0.6),
    "bar": (0.1, 0.1, 0.1),
    "grip": (0.25, 0.25, 0.25),
    "throttle": (0.2, 0.2, 0.2),
    "rim_f": (0.6, 0.6, 0.6),
    "rim_r": (0.6, 0.6, 0.6),
    "tire_f": (0.15, 0.15, 0.15),
    "tire_r": (0.15, 0.15, 0.15),
}

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=SRC)
for o in [o for o in bpy.data.objects if o.type == "MESH"]:
    c = COL.get(o.name, (0.9, 0.0, 0.9))
    o.color = (*c, 1.0)
    if FILTER and not any(f.lower() in o.name.lower() for f in FILTER):
        o.hide_render = True

scn = bpy.context.scene
scn.render.engine = "BLENDER_WORKBENCH"
scn.display.shading.light = "FLAT"
scn.display.shading.color_type = "OBJECT"
scn.display.shading.show_cavity = False
scn.render.film_transparent = False
scn.world = bpy.data.worlds.new("W")
scn.world.color = (0.05, 0.06, 0.08)
scn.render.resolution_x = 1280
scn.render.resolution_y = 900
scn.render.image_settings.file_format = "PNG"

cam_data = bpy.data.cameras.new("Cam")
cam_data.type = "ORTHO"
cam = bpy.data.objects.new("Cam", cam_data)
scn.collection.objects.link(cam)
scn.camera = cam
TARGET = Vector((0.0, 0.0, 0.56))


def shoot(name, direction, ortho=1.85, target=TARGET):
    d = Vector(direction).normalized()
    cam.location = target + d * 5
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    cam_data.ortho_scale = ortho
    scn.render.filepath = f"{OUT}/{name}.png"
    bpy.ops.render.render(write_still=True)


shoot("mat_side", (0, 1, 0.02))          # rider's left side (-Y in Blender? camera at +Y looks -Y)
shoot("mat_side_r", (0, -1, 0.02))
shoot("mat_quarter", (1.0, 0.85, 0.42))
shoot("mat_quarter_r", (-1.0, -0.85, 0.42))
shoot("mat_front", (1.6, 0.25, 0.25))
print("MATERIAL RENDERS DONE")
