"""Render isolated parts of a bike GLB as small side-view PNGs (for repair QA).

Usage:
  blender.exe -b --factory-startup --python scripts/model/render_parts.py -- \
      <in.glb> <out_dir> [part,part,...]
Each output is <out_dir>/part_<name>.png; ground at z=0, front on the right (+X).
"""
import bpy
import sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SRC = argv[0]
OUT = argv[1].rstrip("/")
WANT = argv[2].split(",") if len(argv) > 2 else None

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
names = WANT or [o.name for o in sorted(meshes, key=lambda x: x.name)]

scn = bpy.context.scene
scn.render.engine = "BLENDER_WORKBENCH"
scn.display.shading.light = "STUDIO"
scn.display.shading.color_type = "SINGLE"
scn.display.shading.single_color = (0.8, 0.82, 0.85)
scn.display.shading.show_cavity = True
scn.render.resolution_x = 640
scn.render.resolution_y = 420
scn.render.film_transparent = False

cam_data = bpy.data.cameras.new("cam")
cam = bpy.data.objects.new("cam", cam_data)
scn.collection.objects.link(cam)
scn.camera = cam
cam_data.type = "ORTHO"
cam_data.ortho_scale = 2.1
target = Vector((0.0, 0.0, 0.42))
for loc in [(0.0, -5.0, 0.45)]:
    cam.location = loc
    cam.rotation_euler = (target - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

for name in names:
    for o in meshes:
        o.hide_render = o.name != name
    scn.render.filepath = f"{OUT}/part_{name}.png"
    bpy.ops.render.render(write_still=True)
print("DONE")
