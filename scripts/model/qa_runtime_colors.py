"""Render a GLB with the exact runtime part colours (src/components/labs/ultraBee.ts).

Usage (Blender -b):
  blender.exe -b --factory-startup --python scripts/model/qa_runtime_colors.py -- <in.glb> <out_dir> [frame=RRGGBB] [battery=RRGGBB] [motor=RRGGBB] [controller=RRGGBB] [tag]

Each GLB object is painted with the material the runtime gives that mesh, so any patch of
one component's colour on another component's surface is visible. Defaults use deliberately
contrasting colours (frame yellow, battery cyan, motor magenta, controller lime).
Writes side_l.png, side_r.png, q_l.png, q_r.png, front.png, rear.png, top.png,
pivot_l.png, pivot_r.png, head_l.png.
"""
import bpy
import sys
import os
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SRC = argv[0] if len(argv) > 0 else "C:/Users/wobby/dev/amp-ship-freebuff/public/models/ultra-bee.glb"
OUT = (argv[1] if len(argv) > 1 else "C:/Users/wobby/AppData/Local/Temp/rev5-bike/rt").rstrip("/")
os.makedirs(OUT, exist_ok=True)
over = {}
TAG = ""
for a in argv[2:]:
    if "=" in a:
        k, v = a.split("=", 1)
        over[k.lower()] = tuple(int(v[i : i + 2], 16) / 255 for i in (0, 2, 4))
    else:
        TAG = a

FRAME = over.get("frame", (1.0, 0.80, 0.0))
BATTERY = over.get("battery", (0.0, 0.86, 1.0))
MOTOR = over.get("motor", (1.0, 0.0, 0.62))
CTRL = over.get("controller", (0.1, 0.9, 0.2))
TRIM = over.get("trim", (0.16, 0.20, 0.24))

# Runtime material per GLB object name (ultraBee.ts startUltraBeeUpgrade).
RUNTIME = {
    "frame": FRAME,
    "fair_medium": FRAME,
    "fair_heavy": FRAME,
    "trim": TRIM,
    "swingarm": TRIM,
    "seat": (0.08, 0.09, 0.11),
    "fork": (0.06, 0.07, 0.09),
    "fair_light": (0.06, 0.07, 0.09),
    "front_fender": (0.06, 0.07, 0.09),
    "headlight": (0.06, 0.07, 0.09),
    "throttle": (0.06, 0.07, 0.09),
    "display": (0.06, 0.07, 0.09),
    "headlight_lens": (0.75, 0.88, 0.98),
    "headlight_bulb": (1.0, 0.95, 0.80),
    "bar": (0.08, 0.09, 0.11),
    "grip": (0.05, 0.06, 0.08),
    "display_screen": (0.04, 0.13, 0.19),
    "battery": BATTERY,
    "battery_cover": (0.13, 0.15, 0.18),
    "motor": MOTOR,
    "controller": (0.13, 0.15, 0.18),
    "controller_accent": CTRL,
    "controller_connectors": (0.60, 0.64, 0.70),
    "rim_f": (0.70, 0.75, 0.81),
    "rim_r": (0.70, 0.75, 0.81),
    "tire_f": (0.08, 0.10, 0.13),
    "tire_r": (0.08, 0.10, 0.13),
}

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
for m in list(bpy.data.materials):
    bpy.data.materials.remove(m)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
for o in meshes:
    o.color = (*RUNTIME.get(o.name, (0.9, 0.0, 0.9)), 1.0)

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
    scn.render.filepath = os.path.join(OUT, (TAG + "_" if TAG else "") + name + ".png")
    bpy.ops.render.render(write_still=True)


# Blender canonical: +X forward, +Y side (rider's left is -Y? runtime z = side), Z up.
shoot("side_l", (0.0, -1.0, 0.04))
shoot("side_r", (0.0, 1.0, 0.04))
shoot("q_l", (0.9, -0.9, 0.35))
shoot("q_r", (0.9, 0.9, 0.35))
shoot("front", (1.6, 0.0, 0.12))
shoot("rear", (-1.6, 0.0, 0.12))
shoot("top", (0.0, 0.0, 1.0))
# Close-ups: motor / swingarm / battery lower area, both sides.
shoot("pivot_l", (0.35, -1.0, 0.10), 0.95, Vector((-0.05, 0.0, 0.42)), (900, 700))
shoot("pivot_r", (0.35, 1.0, 0.10), 0.95, Vector((-0.05, 0.0, 0.42)), (900, 700))
# Close-up: tank / seat / battery top, both sides.
shoot("tank_l", (0.25, -1.0, 0.22), 0.95, Vector((0.10, 0.0, 0.78)), (900, 700))
shoot("tank_r", (0.25, 1.0, 0.22), 0.95, Vector((0.10, 0.0, 0.78)), (900, 700))
# Close-up: steering head / fork / frame front.
shoot("head_l", (0.45, -1.0, 0.16), 0.95, Vector((0.38, 0.0, 0.78)), (900, 700))
print("RUNTIME COLOR RENDERS DONE", OUT, TAG)
