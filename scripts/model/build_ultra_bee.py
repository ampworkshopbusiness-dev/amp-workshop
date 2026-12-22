"""Build the modular Ultra Bee asset from Macai140's supplied model.

Source model: "Electric off-road dirt bike" (https://skfb.ly/pNRnI) by Macai140,
licensed under Creative Commons Attribution 4.0 (http://creativecommons.org/licenses/by/4.0/).

The supplied USDZ contains one fused 600k-triangle mesh with a single grey material and
no textures. This script:
  1. imports the mesh and moves it to the site's canonical bike space
     (+X forward, +Y up, +Z side; rear axle at x=-0.635, front axle at x=+0.635,
     ground at y=0; wheel centres at y=0.3175),
  2. decimates it to a web-friendly triangle count,
  3. classifies every face into a labeled part by its position in the source space
     (the mesh is fused, so parts are split by region rather than by loose parts):
     frame, trim, fork, swingarm, seat, fair_heavy, fair_medium, fair_light,
     battery, motor, controller, rim_f, rim_r, tire_f, tire_r,
  4. separates those into objects with one material per part and exports a GLB.

Run (Git Bash):
  "/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup \
      --python scripts/model/build_ultra_bee.py -- <input.usdc> <out.glb> [decimate_ratio] [debug.png]

The region-only split this produces is repaired on the exported GLBs by
scripts/model/repair_ultra_bee.py (clean wheels, chain/guide separation, bar moved off
the fork mesh, controller housing + accent plate, non-tyre islands dropped). Run that
script after this one, or alone on the current public/models/*.glb files.
"""
import bpy
import sys
import math
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SRC = argv[0] if len(argv) > 0 else r"C:/Users/wobby/AppData/Local/Temp/ubmodel/source/x/output.usdc"
OUT = argv[1] if len(argv) > 1 else r"C:/Users/wobby/dev/amp-ship-freebuff/public/models/ultra-bee.glb"
RATIO = float(argv[2]) if len(argv) > 2 else 0.2
DEBUG = argv[3] if len(argv) > 3 else ""

# ---------------------------------------------------------------- canonical mapping
# Measured in the source (x lateral, y length with front at -y, z up):
#   front axle (-0.625, -0.256), rear axle (+0.615, -0.256), ground z=-0.566.
# Canonical target: front axle x=+0.635, rear axle x=-0.635, wheel centres y=0.3175,
# ground y=0.  Blender is Z-up: bx = forward, by = side, bz = up (exporter turns this
# into glTF +Y up with +X forward and +Z side).
SCALE = 1.27 / (0.615 + 0.625)
FRONT_SRC = (-0.625, -0.256)
REAR_SRC = (0.615, -0.256)
WHEEL_Y = 0.3175
TX = -0.635 + SCALE * 0.615          # rear axle -> canonical x = -0.635
TZ = -SCALE * -0.566                 # ground -> canonical y (up) = 0

def src_to_bl(x, y, z):
    return (-y * SCALE + TX, x * SCALE, z * SCALE + TZ)

def bl_to_src(bx, by, bz):
    return (by / SCALE, -(bx - TX) / SCALE, (bz - TZ) / SCALE)

# ---------------------------------------------------------------- part tables
# key -> (debug colour, fallback colour) ; runtime replaces colours via the site's
# shared mat factory, so these are only fallbacks / preview values.
PARTS = {
    "frame":      ((0.20, 0.45, 0.95), 0.20, 0.45, 0.95),
    "trim":       ((0.35, 0.38, 0.42), 0.35, 0.38, 0.42),
    "fork":       ((0.95, 0.55, 0.15), 0.95, 0.55, 0.15),
    "swingarm":   ((0.95, 0.85, 0.20), 0.95, 0.85, 0.20),
    "seat":       ((0.55, 0.25, 0.25), 0.55, 0.25, 0.25),
    "fair_heavy": ((0.25, 0.85, 0.35), 0.25, 0.85, 0.35),
    "fair_medium":((0.20, 0.85, 0.85), 0.20, 0.85, 0.85),
    "fair_light": ((0.70, 0.40, 0.95), 0.70, 0.40, 0.95),
    "battery":    ((0.95, 0.25, 0.65), 0.95, 0.25, 0.65),
    "motor":      ((0.95, 0.25, 0.25), 0.95, 0.25, 0.25),
    "controller": ((0.55, 0.25, 0.95), 0.55, 0.25, 0.95),
    "rim_f":      ((0.85, 0.85, 0.95), 0.85, 0.85, 0.95),
    "rim_r":      ((0.85, 0.85, 0.95), 0.85, 0.85, 0.95),
    "tire_f":     ((0.10, 0.10, 0.12), 0.10, 0.10, 0.12),
    "tire_r":     ((0.10, 0.10, 0.12), 0.10, 0.10, 0.12),
}
KEYS = list(PARTS.keys())

def seg_dist(py, pz, ay, az, by, bz):
    """Distance from (py,pz) to segment a-b in the side view."""
    dy, dz = by - ay, bz - az
    L2 = dy * dy + dz * dz
    t = max(0.0, min(1.0, ((py - ay) * dy + (pz - az) * dz) / L2)) if L2 > 0 else 0.0
    return math.hypot(py - (ay + dy * t), pz - (az + dz * t))

def classify(x, y, z):
    """Return the part key for a face centroid in source coordinates."""
    Cf = FRONT_SRC
    Cr = REAR_SRC
    rf = math.hypot(y - Cf[0], z - Cf[1])
    rr = math.hypot(y - Cr[0], z - Cr[1])
    ax = abs(x)
    # Fork centre line in the side view: steering head down to the front axle.
    fork_d = seg_dist(y, z, -0.385, 0.38, -0.625, -0.256)

    # --- fork guards (fair_light): slim plastic guards on the lower legs -------
    if fork_d <= 0.075 and 0.085 < ax < 0.135 and -0.62 <= y <= -0.40 and -0.06 <= z <= 0.20:
        return "fair_light"

    # --- fork / steering: tubes, clamps, stem, handlebar, grips, levers -------
    if fork_d <= 0.062 and z > -0.27 and ax >= 0.045 and y < -0.34:
        return "fork"
    if z > 0.36 and -0.56 <= y <= -0.30:
        return "fork"

    # --- wheels -------------------------------------------------------------
    # Tyre ring stays inside |x| <= 0.065 on the front and 0.062 on the rear; the fork
    # and swingarm cross beside the wheel at larger |x| and are already handled above.
    if y < -0.30 and ax <= 0.13:
        if 0.215 <= rf <= 0.375 and ax <= 0.065:
            return "tire_f"
        if rf < 0.215:
            # Brake disc, hub, spokes and rim.
            return "rim_f"
    if y > 0.24 and ax <= 0.13:
        if 0.215 <= rr <= 0.375 and ax <= 0.062:
            return "tire_r"
        if rr < 0.215:
            # Swingarm end / axle block right beside the axle stays with the swingarm.
            if rr < 0.10 and y < 0.56 and ax <= 0.10 and -0.20 < z < 0.02:
                return "swingarm"
            return "rim_r"

    # --- bodywork -----------------------------------------------------------
    # Front fender (fair_heavy).
    if y < -0.68 and 0.10 < z < 0.38 and ax < 0.16:
        return "fair_heavy"
    # Front number plate / headlight mask (fair_medium).
    if -0.68 <= y <= -0.44 and 0.10 <= z <= 0.34 and ax < 0.135:
        return "fair_medium"
    # Rear fender / tail (fair_heavy), with the small tail tip as fair_light.
    if y > 0.46 and 0.205 < z < 0.45 and ax < 0.16:
        if y > 0.84 and z < 0.26:
            return "fair_light"
        return "fair_heavy"
    # Seat (dark saddle) - top centre between tank and tail.
    if -0.22 <= y <= 0.50 and 0.245 < z < 0.42 and ax < 0.16:
        return "seat"
    # Tank / side shrouds (fair_medium): outer panels above the battery line.
    if -0.46 <= y <= 0.10 and z > 0.075 and ax > 0.095:
        return "fair_medium"

    # --- motor / battery / controller --------------------------------------
    # Motor housing: round case low in the frame at the swingarm pivot.
    if math.hypot(y - 0.085, z + 0.175) <= 0.135 and ax <= 0.135:
        return "motor"
    # Battery enclosure: big box in the cradle between the frame spars.
    if -0.36 <= y <= 0.06 and -0.24 <= z <= 0.20 and ax <= 0.105:
        return "battery"
    # Controller: box under the seat behind the battery.
    if 0.00 <= y <= 0.24 and 0.015 <= z <= 0.20 and ax <= 0.125:
        return "controller"

    # --- swingarm -----------------------------------------------------------
    # Tapered beams from the pivot area near the motor to the rear axle.
    if 0.04 <= y <= 0.56 and 0.045 <= ax <= 0.12 and -0.30 <= z <= -0.03:
        if seg_dist(y, z, 0.04, -0.10, 0.615, -0.256) <= 0.085:
            return "swingarm"

    # --- trim: side stand, chain run, bare hardware -------------------------
    if ax > 0.13 and z < -0.18:
        return "trim"
    # Chain runs from the motor sprocket/engine area to the rear sprocket: long thin
    # bars along the left side below z=-0.05.
    if 0.10 <= y <= 0.50 and ax > 0.07 and -0.30 <= z <= -0.04:
        return "trim"

    return "frame"

# ---------------------------------------------------------------- build
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
for m in list(bpy.data.materials):
    bpy.data.materials.remove(m)

bpy.ops.wm.usd_import(filepath=SRC)
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
if len(meshes) != 1:
    raise SystemExit(f"expected 1 fused mesh, got {len(meshes)}")
obj = meshes[0]
# drop any non-mesh empties from the import
for o in list(bpy.data.objects):
    if o is not obj:
        bpy.data.objects.remove(o, do_unlink=True)
bpy.context.view_layer.objects.active = obj
obj.select_set(True)

# Transform into canonical space (bake into the mesh).
me = obj.data
for v in me.vertices:
    x, y, z = v.co
    bx, by, bz = src_to_bl(x, y, z)
    v.co = (bx, by, bz)
me.update()

# Decimate to a web-friendly count before splitting.
mod = obj.modifiers.new("decimate", "DECIMATE")
mod.decimate_type = "COLLAPSE"
mod.ratio = RATIO
mod.use_collapse_triangulate = True
bpy.ops.object.modifier_apply(modifier=mod.name)
me = obj.data
print(f"DECIMATED polys={len(me.polygons)} verts={len(me.vertices)}")

# Materials: one per part key.
me.materials.clear()
mats = []
for key in KEYS:
    m = bpy.data.materials.new(key)
    m.use_nodes = True
    dbg, r, g, b = PARTS[key]
    col = dbg if DEBUG else (r, g, b)
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*col, 1.0)
        bsdf.inputs["Metallic"].default_value = 0.35 if key not in ("tire_f", "tire_r", "seat") else 0.05
        bsdf.inputs["Roughness"].default_value = 0.55 if key not in ("tire_f", "tire_r", "seat") else 0.85
    m.diffuse_color = (*col, 1.0)
    mats.append(m)
    me.materials.append(m)

# Classify every face by centroid.
counts = {k: 0 for k in KEYS}
idx_of = {k: i for i, k in enumerate(KEYS)}
verts = me.vertices
for p in me.polygons:
    c = p.center  # after baking, coordinates are canonical Blender coords
    sx, sy, sz = bl_to_src(c.x, c.y, c.z)
    key = classify(sx, sy, sz)
    p.material_index = idx_of[key]
    counts[key] += 1
me.update()
print("COUNTS", {k: v for k, v in counts.items() if v})

# Separate into one object per material slot, named by part key.
before = set(bpy.data.objects)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.separate(type="MATERIAL")
bpy.ops.object.mode_set(mode="OBJECT")
new_objs = [o for o in bpy.data.objects if o not in before]
all_objs = [obj] + new_objs
named = {}
for o in all_objs:
    if not o.data.materials:
        continue
    # object material slot -> part key
    keys_here = {m.name for m in o.data.materials if m}
    key = sorted(keys_here)[0] if len(keys_here) == 1 else None
    if key is None:
        # pick material used by the faces
        used = {}
        for p in o.data.polygons:
            used[p.material_index] = used.get(p.material_index, 0) + 1
        mi = max(used, key=used.get)
        key = o.data.materials[mi].name
    o.name = key
    o.data.name = "ub_" + key
    # keep only the used material in the slot list (the separate op keeps all slots)
    named[key] = o
print("OBJECTS", sorted(named.keys()))

# Remove unused material slots per object and flatten into clean single-material meshes.
for key, o in named.items():
    bpy.context.view_layer.objects.active = o
    for x in bpy.data.objects:
        x.select_set(False)
    o.select_set(True)
    # remove all slots except the part's own
    bpy.ops.object.material_slot_remove_unused()
    # drop the custom UV layer: no texture uses it (keeps the GLB smaller)
    while o.data.uv_layers:
        o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.update()

# Export GLB (only our part objects).
for x in bpy.data.objects:
    x.select_set(x in named.values())
bpy.context.view_layer.objects.active = list(named.values())[0]
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=True,
    export_materials="EXPORT",
    export_normals=True,
    export_texcoords=False,
    export_cameras=False,
    export_lights=False,
    export_extras=False,
)
print("EXPORTED", OUT)

if DEBUG:
    scn = bpy.context.scene
    scn.render.engine = "BLENDER_WORKBENCH"
    scn.display.shading.light = "STUDIO"
    scn.display.shading.color_type = "MATERIAL"
    scn.render.resolution_x = 1100
    scn.render.resolution_y = 760
    cam_data = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cam_data)
    scn.collection.objects.link(cam)
    scn.camera = cam
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 2.2
    target = Vector((0.0, 0.0, 0.33))
    def shoot(loc, name):
        cam.location = loc
        d = target - Vector(loc)
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        scn.render.filepath = DEBUG.replace(".png", name)
        bpy.ops.render.render(write_still=True)
    # Blender canonical: X forward, Y side, Z up. Side view from -Y shows front on the right.
    shoot((0.0, -5.0, 0.35), "_side.png")
    shoot((2.6, -3.0, 1.4), "_quarter.png")
    shoot((5.0, 0.0, 0.45), "_front.png")
    shoot((-1.8, 3.0, 1.2), "_rearq.png")
    print("RENDERED", DEBUG)
