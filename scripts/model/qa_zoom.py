"""Zoomed colour-coded QA renders of the bike front end / cockpit (Blender -b).

Usage:
  blender.exe -b --factory-startup --python scripts/model/qa_zoom.py -- <in.glb> <out_dir> [filter,...]
Writes zoom_side.png, zoom_top.png, zoom_front.png, zoom_rear.png.
"""
import bpy
import colorsys
import sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SRC = argv[0] if len(argv) > 0 else "C:/Users/wobby/dev/amp-ship-freebuff/public/models/ultra-bee.glb"
OUT = (argv[1] if len(argv) > 1 else "C:/Users/wobby/AppData/Local/Temp/rev2-bike").rstrip("/")
FILTER = [s for s in argv[2].split(",") if s] if len(argv) > 2 else []

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = sorted([o for o in bpy.data.objects if o.type == "MESH"], key=lambda x: x.name)
for i, o in enumerate(meshes):
    o.color = (*colorsys.hsv_to_rgb((i * 0.381966) % 1.0, 0.82, 1.0), 1.0)
    if FILTER and not any(f.lower() in o.name.lower() for f in FILTER):
        o.hide_render = True

scn = bpy.context.scene
scn.render.engine = "BLENDER_WORKBENCH"
scn.display.shading.light = "FLAT"
scn.display.shading.color_type = "OBJECT"
scn.display.shading.show_cavity = False
scn.display.shading.show_shadows = False
scn.render.resolution_x = 1280
scn.render.resolution_y = 900
scn.world = bpy.data.worlds.new("w")
scn.world.color = (0.06, 0.06, 0.07)
scn.render.image_settings.file_format = "PNG"

cam_data = bpy.data.cameras.new("cam")
cam = bpy.data.objects.new("cam", cam_data)
scn.collection.objects.link(cam)
scn.camera = cam
cam_data.type = "ORTHO"


def shoot(loc, target, scale, name, up="Y"):
    cam_data.ortho_scale = scale
    cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", up).to_euler()
    scn.render.filepath = f"{OUT}/{name}.png"
    bpy.ops.render.render(write_still=True)


# Front end / cockpit, left side and top; front view from ahead; rear wheel area.
shoot((0.35, -6.0, 0.95), (0.35, 0.0, 0.95), 0.95, "zoom_side")
shoot((0.35, 0.0, 6.0), (0.35, 0.0, 0.95), 1.05, "zoom_top", up="Y")
shoot((6.0, 0.0, 0.95), (0.35, 0.0, 0.95), 0.95, "zoom_front")
shoot((-0.45, -6.0, 0.55), (-0.45, 0.0, 0.55), 1.05, "zoom_rear")
print("QA_ZOOM", [(o.name, tuple(round(c, 2) for c in o.color[:3])) for o in meshes])
