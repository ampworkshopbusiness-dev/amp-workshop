"""The computer racers on the obstacle course: one light bike and one rider, in a few parts.

  python build_rivals.py <ultra-bee-lite.glb> <out.glb>      (pip install bpy)

The bike is the site's own low-quality bike, thinned out and joined by color, so five of
them cost less to draw than one of the player's. The rider is original work.
"""
import sys

import bpy  # first: it provides bmesh and mathutils
from mathutils import Vector

import kit
from kit import B, apply, box, done, lathe, sweep

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
kit.quality(False)
bpy.ops.import_scene.gltf(filepath=sys.argv[1])
src = {o.name: o for o in bpy.data.objects if o.type == "MESH"}

# part: (source meshes, share of triangles kept)
BIKE = {
    "bike_paint": (["fair_medium", "front_fender", "battery"], 0.5),
    "bike_black": (["frame", "subframe", "trim", "seat", "mudguard", "bar", "grip", "fork_outer", "fork_guard", "fork_clamp", "headlight", "controller", "gearcase", "fair_light"], 0.42),
    "bike_metal": (["swingarm", "motor", "motor_cover", "shock_body", "fork_foot", "caliper_f", "caliper_r", "axle_f", "axle_r"], 0.2),
    "bike_gold": (["fork_stanchion", "shock_spring"], 0.35),
    "front_tire": (["tire_f"], 0.3),
    "front_metal": (["rim_f", "hub_f", "spokes_f", "disc_f"], 0.25),
    "rear_tire": (["tire_r"], 0.3),
    "rear_metal": (["rim_r", "hub_r", "spokes_r", "disc_r", "sprocket_r"], 0.25),
}
total = 0
for name, (parts, keep) in BIKE.items():
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        o = src[p]
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.0004)
    bpy.ops.object.mode_set(mode="OBJECT")
    d = o.modifiers.new("d", "DECIMATE")
    d.ratio = keep
    apply(o)
    o.data.shade_smooth()
    o.data.set_sharp_from_angle(angle=0.6)
    o.name = o.data.name = name
    print(name, "tris", sum(len(f.vertices) - 2 for f in o.data.polygons))
for o in list(bpy.data.objects):
    if o.name not in BIKE:
        bpy.data.objects.remove(o)


def limb(a, b, ra, rb, seg=12):
    """Rounded, tapered limb between two joints."""
    lathe(a, b, [(-0.10 * ra / 0.06, ra * 0.35), (-0.05 * ra / 0.06, ra * 0.82), (0.06, ra), (0.5, (ra + rb) / 2 * 1.04), (0.94, rb), (1.05, rb * 0.8), (1.1, rb * 0.3)], seg=seg)


# Attack position: standing on the pegs, hips back, chest over the tank, elbows out.
HIP, CHEST, NECK = Vector((-0.20, 1.12, 0)), Vector((0.10, 1.42, 0)), Vector((0.17, 1.52, 0))
for s in (1, -1):
    hip, knee, ankle = (-0.20, 1.08, s * 0.10), (0.07, 0.80, s * 0.185), (-0.09, 0.40, s * 0.165)
    limb(hip, knee, 0.088, 0.066)
    limb(knee, ankle, 0.066, 0.05)
done("rider_pants")
for s in (1, -1):
    knee, ankle = Vector((0.07, 0.80, s * 0.185)), Vector((-0.09, 0.40, s * 0.165))
    mid = knee.lerp(ankle, 0.42)
    lathe(mid, ankle, [(0, 0.066), (0.5, 0.064), (1, 0.052)], seg=12)
    box((-0.035, 0.345, s * 0.165), (0.27, 0.075, 0.098), bevel=0.022)
    box((0.085, 0.80, s * 0.187), (0.05, 0.13, 0.10), rot=0.5, bevel=0.018)
    box((0.292, 1.035, s * 0.325), (0.10, 0.066, 0.095), rot=-0.3, bevel=0.022)
done("rider_boots")
lathe(HIP - Vector((0.05, 0.05, 0)), NECK, [(-0.03, 0.06), (0.03, 0.125), (0.22, 0.142), (0.42, 0.138), (0.66, 0.178), (0.85, 0.168), (0.96, 0.10), (1.03, 0.05)], seg=18, squash=0.72)
for s in (1, -1):
    shoulder, elbow, wrist = (0.10, 1.44, s * 0.175), (0.13, 1.20, s * 0.40), (0.262, 1.055, s * 0.335)
    limb(shoulder, elbow, 0.066, 0.05)
    limb(elbow, wrist, 0.05, 0.036)
done("rider_jersey")

H = Vector((0.225, 1.645, 0))
AX = Vector((0.10, 1.0, 0)).normalized()
lathe(H - AX * 0.13, H + AX * 0.135, [(0, 0.085), (0.08, 0.112), (0.3, 0.128), (0.55, 0.133), (0.75, 0.118), (0.9, 0.078), (0.98, 0.03), (1, 0.006)], seg=22, squash=1.12)
sweep([(0.215, 1.575, 0.112), (0.325, 1.572, 0.072), (0.37, 1.575, 0), (0.325, 1.572, -0.072), (0.215, 1.575, -0.112)], 0.036, seg=10, steps=5)
box((0.385, 1.742, 0), (0.18, 0.012, 0.17), rot=0.16, bevel=0.005)
done("rider_helmet")
box((0.335, 1.642, 0), (0.05, 0.092, 0.178), rot=-0.08, bevel=0.022)
done("rider_goggles")
for o in bpy.data.objects:
    if o.name.startswith("rider"):
        print(o.name, "tris", sum(len(f.vertices) - 2 for f in o.data.polygons))
kit.export(sys.argv[2])
