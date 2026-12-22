"""Inspect the parts inside public/models/ultra-bee.glb (run in Blender -b).

Usage:
  blender.exe -b --factory-startup --python scripts/model/inspect_ultra_bee.py -- \
      public/models/ultra-bee.glb [debug.png]
Prints each object's polygon count and bounds in canonical Blender space
(X forward, Y -side, Z up, ground at Z=0).
"""
import bpy
import sys

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SRC = argv[0] if len(argv) > 0 else "C:/Users/wobby/dev/amp-ship-freebuff/public/models/ultra-bee.glb"
DEBUG = argv[1] if len(argv) > 1 else ""

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=SRC)

meshes = [o for o in bpy.data.objects if o.type == "MESH"]
print("HIERARCHY")
for o in bpy.data.objects:
    print("  ", o.name, o.type, "parent=", o.parent.name if o.parent else None,
          "loc=", tuple(round(v, 3) for v in o.location),
          "rot=", tuple(round(v, 3) for v in o.rotation_euler),
          "scale=", tuple(round(v, 3) for v in o.scale))

print("PARTS")
for o in sorted(meshes, key=lambda x: x.name):
    me = o.data
    mn = [1e9, 1e9, 1e9]
    mx = [-1e9, -1e9, -1e9]
    for v in me.vertices:
        w = o.matrix_world @ v.co
        for i in range(3):
            mn[i] = min(mn[i], w[i])
            mx[i] = max(mx[i], w[i])
    mats = [m.name for m in me.materials if m]
    print(f"  {o.name:14s} polys={len(me.polygons):6d} verts={len(me.vertices):6d} "
          f"x=[{mn[0]:+.3f},{mx[0]:+.3f}] y=[{mn[1]:+.3f},{mx[1]:+.3f}] z=[{mn[2]:+.3f},{mx[2]:+.3f}] mats={mats}")

if DEBUG:
    scn = bpy.context.scene
    scn.render.engine = "BLENDER_WORKBENCH"
    scn.display.shading.light = "STUDIO"
    scn.display.shading.color_type = "OBJECT"
    scn.render.resolution_x = 1100
    scn.render.resolution_y = 760
    scn.render.film_transparent = False
    import colorsys
    for i, o in enumerate(sorted(meshes, key=lambda x: x.name)):
        o.color = (*colorsys.hsv_to_rgb((i * 0.37) % 1.0, 0.75, 0.9), 1.0)
    cam_data = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cam_data)
    scn.collection.objects.link(cam)
    scn.camera = cam
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 2.0
    from mathutils import Vector
    target = Vector((0.0, 0.0, 0.42))
    def shoot(loc, name):
        cam.location = loc
        d = target - Vector(loc)
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        scn.render.filepath = DEBUG.replace(".png", name)
        bpy.ops.render.render(write_still=True)
    shoot((0.0, -5.0, 0.45), "_side.png")
    shoot((0.0, 5.0, 0.45), "_side_b.png")
    shoot((2.6, -3.0, 1.4), "_quarter.png")
    print("RENDERED", DEBUG)
