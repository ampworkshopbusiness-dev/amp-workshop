"""Build the two cutaway motors for the Tune for Speed and Current Limits labs.

  python build_motors.py <mid|hub> <out.glb>      (pip install bpy)

Mesh names say what moves:  <type>_fix_<part> stays still, <type>_rot_<part> spins about z.
  mid  inrunner mid-drive: magnets on a rotor INSIDE the wound stator, finned case, output sprocket
  hub  direct-drive hub: wound stator fixed to the axle, magnets and shell spin OUTSIDE it
A quarter of the case or cover is cut away so the copper, laminations and magnets show.
Original geometry; proportions are typical of each type, not one maker's drawing.
"""
import math
import sys

import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
import kit  # noqa: E402
from kit import bolt, circle, cyl, done, lathe, plate, solid, sweep, tube_ring  # noqa: E402

TAU = 2 * math.pi


def polar(r, a):
    return (r * math.cos(a), r * math.sin(a))


def arc_lathe(prof, a0, a1, seg=72):
    """Turn a closed (z, r) profile through part of a circle, with solid cut faces."""
    n = max(3, round(seg * (a1 - a0) / TAU))
    vs = [(*polar(r, a0 + (a1 - a0) * i / n), z) for i in range(n + 1) for z, r in prof]
    m, fs = len(prof), []
    for i in range(n):
        for k in range(m):
            l = (k + 1) % m
            fs.append((i * m + k, i * m + l, (i + 1) * m + l, (i + 1) * m + k))
    fs += [tuple(range(m))[::-1], tuple(n * m + k for k in range(m))]
    o = solid(vs, fs)
    import bmesh
    b = bmesh.new()
    b.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    b.to_mesh(o.data)
    b.free()
    return o


def ring(r0, r1, z0, z1, a0, a1, seg=72):
    return arc_lathe([(z0, r0), (z0, r1), (z1, r1), (z1, r0)], a0, a1, seg)


def tooth(a, r0, r1, neck, tip, tip_h, z, out):
    """One lamination tooth with its T-shaped shoe; `out` points it away from the centre."""
    s = 1 if out else -1
    R = [(r0, neck), (r1 - s * tip_h, neck), (r1 - s * tip_h * 0.5, tip), (r1, tip)]
    pts = [(r, w) for r, w in R] + [(r, -w) for r, w in reversed(R)]
    plate([(r * math.cos(a) - w * math.sin(a), r * math.sin(a) + w * math.cos(a)) for r, w in pts], -z, z)


def coil(a, r0, r1, w, z, layers, wire):
    """Copper wound round one tooth: stacked rounded-rectangle turns."""
    for k in range(layers):
        r = r0 + (r1 - r0) * (k + 0.5) / layers
        pts = []
        for x, y in ((-w, -z), (-w * 0.6, -z - w * 0.8), (w * 0.6, -z - w * 0.8), (w, -z), (w, z), (w * 0.6, z + w * 0.8), (-w * 0.6, z + w * 0.8), (-w, z)):
            pts.append((r * math.cos(a) - x * math.sin(a), r * math.sin(a) + x * math.cos(a), y))
        sweep(pts, wire, 5, closed=True, steps=1)


CUT = (math.radians(5), math.radians(100))          # the open quarter, facing up and forward
A0, A1 = CUT[1], CUT[0] + TAU

# ================================================================== mid-drive inrunner
L = 0.17
ring(0.300, 0.330, -L - 0.05, L + 0.05, A0, A1, 96)                          # case wall
for i in range(12):
    z = -L - 0.02 + (2 * L + 0.04) * i / 11
    ring(0.326, 0.372, z - 0.006, z + 0.006, A0, A1, 96)                     # fins
arc_lathe([(-L - 0.05, 0.085), (-L - 0.05, 0.345), (-L - 0.085, 0.335), (-L - 0.105, 0.16), (-L - 0.13, 0.13), (-L - 0.13, 0.085)], A0, A1, 96)
arc_lathe([(L + 0.05, 0.085), (L + 0.05, 0.345), (L + 0.08, 0.335), (L + 0.10, 0.16), (L + 0.13, 0.12), (L + 0.13, 0.085)], A0, A1, 96)
for sd in (-1, 1):
    for i in range(12):
        a = A0 + 0.12 + (A1 - A0 - 0.24) * i / 11
        plate([(r * math.cos(a) - w * math.sin(a), r * math.sin(a) + w * math.cos(a)) for r, w in ((0.15, -0.005), (0.32, -0.005), (0.32, 0.005), (0.15, 0.005))],
              *sorted((sd * (L + 0.06), sd * (L + 0.096))))
plate([(-0.22, -0.43), (0.22, -0.43), (0.22, -0.40), (0.12, -0.33), (-0.12, -0.33), (-0.22, -0.40)], -0.15, 0.15, 0.006)
done("mid_fix_case")
for sd in (-1, 1):
    for i in range(9):
        a = A0 + 0.2 + (A1 - A0 - 0.4) * i / 8
        bolt(*polar(0.322, a), sd * (L + 0.078), sd, 0.013, 0.014)
done("mid_fix_bolts")
ring(0.262, 0.300, -L, L, 0, TAU, 96)
SLOTS = 18
for i in range(SLOTS):
    tooth(TAU * i / SLOTS, 0.264, 0.158, 0.013, 0.023, 0.012, L, False)
done("mid_fix_stator")
for i in range(SLOTS):
    coil(TAU * i / SLOTS, 0.178, 0.258, 0.0195, L, 7, 0.0062)
done("mid_fix_copper")
P = 8
ring(0.04, 0.128, -L + 0.004, L - 0.004, 0, TAU, 64)
done("mid_rot_core")
for i in range(P):
    ring(0.128, 0.151, -L + 0.006, L - 0.006, TAU * i / P + 0.05, TAU * (i + 1) / P - 0.05, 80)
done("mid_rot_magnets")
lathe((0, 0, -L - 0.17), (0, 0, L + 0.25), [(0, 0.030), (0.02, 0.034), (0.30, 0.034), (0.30, 0.040), (0.72, 0.040), (0.72, 0.034), (0.98, 0.034), (1, 0.030)], 32)
done("mid_rot_shaft")
out = [polar(r, TAU * (i + f) / 14) for i in range(14) for f, r in ((0, 0.082), (0.25, 0.104), (0.45, 0.104), (0.7, 0.082))]
plate(out, L + 0.165, L + 0.190, 0.002, holes=[circle((0, 0), 0.033, 24)])
tube_ring((0, 0), L + 0.150, L + 0.205, 0.052, 0.033, 32)
cyl((0, 0, L + 0.205), (0, 0, L + 0.228), 0.050, seg=6)
done("mid_rot_sprocket")
for z in (-L - 0.108, L + 0.108):
    tube_ring((0, 0), z - 0.018, z + 0.018, 0.084, 0.068, 40)
    tube_ring((0, 0), z - 0.018, z + 0.018, 0.050, 0.035, 40)
    for i in range(9):
        lathe((*polar(0.059, TAU * i / 9), z - 0.010), (*polar(0.059, TAU * i / 9), z + 0.010), [(0, 0.004), (0.25, 0.0088), (0.5, 0.0102), (0.75, 0.0088), (1, 0.004)], 12)
done("mid_fix_bearings")
plate([(-0.40, -0.02), (-0.355, -0.10), (-0.355, 0.14), (-0.40, 0.12), (-0.435, 0.10), (-0.435, 0.0)], -0.11, 0.11, 0.006)
done("mid_fix_terminal_box")
for n, k in enumerate("abc"):
    z = -0.066 + 0.066 * n
    cyl((-0.430, 0.05, z), (-0.455, 0.05, z), 0.024, seg=20)
    sweep([(-0.45, 0.05, z), (-0.53, 0.045, z), (-0.60, -0.04, z * 1.1), (-0.63, -0.20, z * 1.2), (-0.70, -0.385, z * 1.4)], 0.0165, 12)
    done(f"mid_fix_phase_{k}")

# ================================================================== direct-drive hub motor
W = 0.075
S = 36
ring(0.255, 0.300, -W, W, 0, TAU, 96)
for i in range(6):  # stator spider to the axle
    a = TAU * i / 6
    plate([(r * math.cos(a + d), r * math.sin(a + d)) for r, d in ((0.06, -0.42), (0.262, -0.085), (0.262, 0.085), (0.06, 0.42))], -0.022, 0.022, 0.004)
tube_ring((0, 0), -0.05, 0.05, 0.085, 0.040, 40)
done("hub_fix_spider")
for i in range(S):
    tooth(TAU * i / S, 0.298, 0.372, 0.0105, 0.0225, 0.010, W, True)
done("hub_fix_stator")
for i in range(S):
    coil(TAU * i / S, 0.305, 0.360, 0.0155, W, 5, 0.0056)
ring(0.262, 0.286, W + 0.004, W + 0.022, 0, TAU, 72)
done("hub_fix_copper")
M = 40
for i in range(M):
    ring(0.378, 0.391, -W - 0.004, W + 0.004, TAU * i / M + 0.010, TAU * (i + 1) / M - 0.010, 160)
done("hub_rot_magnets")
ring(0.391, 0.412, -W - 0.012, W + 0.012, 0, TAU, 96)
for sd in (-1, 1):  # drilled spoke flanges
    c = sd * (W - 0.004)
    plate(circle((0, 0), 0.448, 96), c - 0.007, c + 0.007, 0.0015, holes=[circle((0, 0), 0.410, 72)] + [circle(polar(0.433, TAU * i / 36), 0.0065, 8) for i in range(36)])
done("hub_rot_shell")
prof = lambda sd: [(sd * (W + 0.012), 0.066), (sd * (W + 0.012), 0.408), (sd * (W + 0.026), 0.402), (sd * (W + 0.040), 0.30), (sd * (W + 0.052), 0.15), (sd * (W + 0.075), 0.105), (sd * (W + 0.075), 0.066)]
arc_lathe(prof(-1), 0, TAU - 1e-4, 96)
done("hub_rot_cover_back")
arc_lathe(prof(1), A0 + 0.5, A1 - 0.1, 96)                                    # near cover, cut open
for i in range(8):
    a = A0 + 0.62 + (A1 - A0 - 0.84) * i / 7
    plate([(r * math.cos(a) - w * math.sin(a), r * math.sin(a) + w * math.cos(a)) for r, w in ((0.13, -0.006), (0.37, -0.005), (0.37, 0.005), (0.13, 0.006))], W + 0.03, W + 0.052, 0.001)
done("hub_rot_cover")
for i in range(9):
    a = A0 + 0.56 + (A1 - A0 - 0.72) * i / 8
    bolt(*polar(0.392, a), W + 0.022, 1, 0.0095, 0.010)
done("hub_rot_bolts")
cyl((0, 0, -0.30), (0, 0, 0.30), 0.032, seg=32)
for sd in (-1, 1):  # nut and washer; the flats are what the torque arm holds
    cyl((0, 0, sd * 0.225), (0, 0, sd * 0.255), 0.055, seg=6)
    cyl((0, 0, sd * 0.215), (0, 0, sd * 0.225), 0.062, seg=32)
done("hub_fix_axle")
for sd in (-1, 1):
    tube_ring((0, 0), *sorted((sd * (W + 0.045), sd * (W + 0.07))), 0.066, 0.034, 40)
done("hub_fix_bearings")
for n, k in enumerate("abc"):
    d = (n - 1) * 0.022
    sweep([(-0.05 + d, -0.02, -0.16), (-0.06 + d, -0.05, -0.27), (-0.12 + d, -0.16, -0.31), (-0.24 + d, -0.32, -0.30), (-0.42, -0.40, -0.18 + d), (-0.68, -0.39, 0.0 + d * 2)], 0.0115, 10)
    done(f"hub_fix_phase_{k}")

for o in list(bpy.data.objects):
    if not o.name.startswith(sys.argv[1] + "_"):
        bpy.data.objects.remove(o, do_unlink=True)
kit.export(sys.argv[2])
