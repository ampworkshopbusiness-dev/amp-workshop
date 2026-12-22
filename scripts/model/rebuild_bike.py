"""Rebuild the bike GLB: clean body cut + real, separate hardware.

  python rebuild_bike.py <fused.glb> <current.glb> <out.glb> [high|low]      (pip install bpy)

<fused.glb>   the first split of Macai140's model, still complete:
              git show be8b12e:public/models/ultra-bee.glb > fused.glb
<current.glb> supplies the parts that were already clean (tyres, bars, grips, display, headlight):
              git show afb0a16:public/models/ultra-bee.glb > current.glb

Why it exists: earlier splits gave each FACE to a part by its position, so one frame spar was
part "bodywork", part "motor" and part "battery", and a brand colour ran onto the frame with a
ragged edge. Here every body part has a hand-traced side outline and triangles are CUT along it,
so a colour edge is always the real edge of a part. Everything mechanical (fork, brakes, shock,
swingarm, motor, sprockets, wheels) is separate new geometry, never a patch of the fused mesh.

Coordinates below are the site's bike space in metres: x forward, y up, z rider's right.
Hardware proportions are drawn to look right beside the bike; they are not maker dimensions.
"""
import math
import sys

import bpy
import numpy as np
from mathutils import Vector

import kit
from kit import B, apply, bolt, box, circle, cyl, done, frame_of, lathe, plate, solid, sweep, tube, tube_ring

FUSED, CURRENT, OUT = sys.argv[1:4]
HIGH = (sys.argv[4] if len(sys.argv) > 4 else "high") == "high"
kit.quality(HIGH)
WHEEL_Y, FX, RX = 0.3175, 0.635, -0.635

bpy.ops.wm.read_factory_settings(use_empty=True)


# ------------------------------------------------------------------ read
def load(path):
    """name -> (verts in bike space, triangles)."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    out = {}
    for o in set(bpy.data.objects) - before:
        if o.type == "MESH":
            o.data.calc_loop_triangles()
            v = np.array([o.matrix_world @ p.co for p in o.data.vertices])
            t = np.array([t.vertices[:] for t in o.data.loop_triangles])
            out[o.name.split(".")[0]] = (np.c_[v[:, 0], v[:, 2], -v[:, 1]], t)
        bpy.data.objects.remove(o, do_unlink=True)
    return out


def weld(v, t):
    _, first, inv = np.unique(np.round(v, 5), axis=0, return_index=True, return_inverse=True)
    t = inv.reshape(-1)[t]
    ok = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])
    return v[first], t[ok]


def smooth_normals(v, t):
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, t[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


# ------------------------------------------------------------------ cut
def sd_poly(pts, poly):
    """Signed distance to a side-view polygon, positive inside."""
    p = pts[:, :2]
    poly = np.array(poly, float)
    d = np.full(len(p), 1e9)
    inside = np.zeros(len(p), bool)
    for a, b in zip(poly, np.roll(poly, -1, 0)):
        e, w = b - a, p - a
        h = np.clip((w @ e) / (e @ e), 0, 1)
        d = np.minimum(d, np.linalg.norm(w - h[:, None] * e, axis=1))
        c = (a[1] > p[:, 1]) != (b[1] > p[:, 1])
        with np.errstate(divide="ignore", invalid="ignore"):
            inside ^= c & (p[:, 0] < (b[0] - a[0]) * (p[:, 1] - a[1]) / (b[1] - a[1]) + a[0])
    return np.where(inside, d, -d)


def poly(*pts):
    return lambda v: sd_poly(v, pts)


def both(*fs):
    return lambda v: np.min([f(v) for f in fs], 0)


def either(*fs):
    return lambda v: np.max([f(v) for f in fs], 0)


def minus(f, *gs):
    return lambda v: np.min([f(v)] + [-g(v) for g in gs], 0)


def outer(z):
    return lambda v: np.abs(v[:, 2]) - z


def inner(z):
    return lambda v: z - np.abs(v[:, 2])


def refine(m, f, size=0.007):
    """Split the longest edge of big triangles that cross the outline, so the cut is smooth."""
    v, n, t = m
    for _ in range(5):
        s = f(v)[t]
        P = v[t]
        L = np.stack([np.linalg.norm(P[:, (k + 1) % 3] - P[:, k], axis=1) for k in range(3)], 1)
        near = (s.min(1) < 0) & (s.max(1) > 0)
        hit = near & (L.max(1) > size)
        if not hit.any():
            break
        th, k = t[hit], L[hit].argmax(1)
        r = np.arange(len(th))
        a, b, c = th[r, k], th[r, (k + 1) % 3], th[r, (k + 2) % 3]
        mid = len(v) + r
        v = np.r_[v, (v[a] + v[b]) / 2]
        n = np.r_[n, (n[a] + n[b]) / 2]
        t = np.r_[t[~hit], np.c_[a, mid, c], np.c_[mid, b, c]]
    return v, n, t


def cut(m, f):
    """(inside, outside) of f, with triangles split exactly on the outline."""
    v, n, t = refine(m, f)
    s = f(v)
    s = np.where(np.abs(s) < 1e-7, 1e-7, s)
    pos = (s[t] > 0).sum(1)
    ins, out = [t[pos == 3]], [t[pos == 0]]
    for count in (1, 2):
        tt = t[pos == count]
        lone = (s[tt] > 0) if count == 1 else (s[tt] < 0)
        k = lone.argmax(1)
        r = np.arange(len(tt))
        a, b, c = tt[r, k], tt[r, (k + 1) % 3], tt[r, (k + 2) % 3]
        new = []
        for q in (b, c):
            w = (s[a] / (s[a] - s[q]))[:, None]
            new.append(len(v) + r)
            v = np.r_[v, v[a] + (v[q] - v[a]) * w]
            n = np.r_[n, n[a] + (n[q] - n[a]) * w]
            s = np.r_[s, np.zeros(len(r))]
        ab, ac = new
        tip = np.c_[a, ab, ac]
        rest = np.r_[np.c_[ab, b, c], np.c_[ab, c, ac]]
        (ins if count == 1 else out).append(tip)
        (out if count == 1 else ins).append(rest)
    return (v, n, np.concatenate(ins)), (v, n, np.concatenate(out))


def islands(v, t, keep):
    """Drop loose crumbs: keep islands whose bounding box is larger than `keep` metres."""
    parent = np.arange(len(v))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for a, b, c in t:
        ra = root(a)
        parent[root(b)] = ra
        parent[root(c)] = root(ra)
    lab = np.array([root(a) for a in t[:, 0]])
    good = np.zeros(len(t), bool)
    for l in np.unique(lab):
        sel = lab == l
        p = v[t[sel]].reshape(-1, 3)
        good[sel] = np.linalg.norm(np.ptp(p, axis=0)) > keep
    return t[good]


def emit_mesh(name, m, keep=0.03, ratio=1.0):
    v, n, t = m
    if not len(t):
        raise SystemExit(f"{name}: outline caught nothing")
    # weld by position AND index map so islands connect across cut seams
    used, inv = np.unique(np.round(v[t.reshape(-1)], 6), axis=0, return_inverse=True)
    tt = inv.reshape(-1, 3)
    nn = np.zeros_like(used)
    np.add.at(nn, inv.reshape(-1), n[t.reshape(-1)])
    ok = (tt[:, 0] != tt[:, 1]) & (tt[:, 1] != tt[:, 2]) & (tt[:, 0] != tt[:, 2])
    tt = islands(used, tt[ok], keep)
    idx, inv = np.unique(tt, return_inverse=True)
    vv, nn, tt = used[idx], nn[idx], inv.reshape(-1, 3)
    nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.c_[vv[:, 0], -vv[:, 2], vv[:, 1]].tolist(), [], tt.tolist())
    me.update()
    me.shade_smooth()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    me.normals_split_custom_set_from_vertices(np.c_[nn[:, 0], -nn[:, 2], nn[:, 1]].tolist())
    if ratio < 1:  # fewer triangles, but keep the full mesh's shading so nothing looks faceted
        full = o.copy()
        full.data = me.copy()
        bpy.context.scene.collection.objects.link(full)
        d = o.modifiers.new("d", "DECIMATE")
        d.ratio = ratio
        apply(o)
        d = o.modifiers.new("n", "DATA_TRANSFER")
        d.object, d.use_loop_data, d.data_types_loops, d.loop_mapping = full, True, {"CUSTOM_NORMAL"}, "POLYINTERP_NEAREST"
        apply(o)
        bpy.data.objects.remove(full, do_unlink=True)
    print(f"{name:20s} {len(o.data.polygons)} tris")
    return o


# ================================================================== 1. body, cut from the scan
src = load(FUSED)
cur = load(CURRENT)
vs, ts, k = [], [], 0
for name, (v, t) in src.items():
    if name == "tire_f":
        continue
    vs.append(v); ts.append(t + k); k += len(v)
V, T = weld(np.concatenate(vs), np.concatenate(ts))
N = smooth_normals(V, T)
for _ in range(4):  # calm the scan's small dents: shade from the neighbourhood, keep the shape
    m = N.copy()
    for k in range(3):
        np.add.at(m, T[:, k], N[T[:, (k + 1) % 3]] + N[T[:, (k + 2) % 3]])
    N = m / np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-12)
rest = (V, N, T)

SEAT_LINE = [(-0.505, 0.862), (-0.47, 0.8535), (-0.42, 0.838), (-0.37, 0.82), (-0.32, 0.801), (-0.28, 0.792), (-0.235, 0.789),
             (-0.19, 0.793), (-0.16, 0.809), (-0.135, 0.830), (-0.118, 0.8375)]
SEAT = poly(*SEAT_LINE, (-0.125, 0.86), (-0.13, 0.905), (-0.3, 0.93), (-0.49, 0.96), (-0.513, 0.94), (-0.51, 0.90))
TAIL = poly((-0.70, 0.80), (-0.47, 0.80), (-0.47, 0.8535), (-0.505, 0.862), (-0.51, 0.90), (-0.513, 0.94), (-0.52, 1.0), (-0.70, 1.0))
TANK = poly((-0.118, 0.8375), (-0.025, 0.8185), (-0.006, 0.85), (0.012, 0.885), (0.03, 0.892), (0.06, 0.8935), (0.09, 0.879),
            (0.12, 0.867), (0.165, 0.862), (0.192, 0.887), (0.18, 0.905), (0.17, 0.95), (-0.13, 0.95), (-0.13, 0.905), (-0.125, 0.86))
FENDER = poly((0.23, 0.655), (0.25, 0.715), (0.275, 0.745), (0.30, 0.763), (0.335, 0.785), (0.375, 0.797), (0.40, 0.812), (0.43, 0.842),
              (0.50, 0.87), (0.62, 0.875), (0.80, 0.86), (0.80, 0.815), (0.62, 0.82), (0.46, 0.795), (0.40, 0.755), (0.30, 0.70), (0.245, 0.655))
OUTLINE = poly(
    (-0.205, 0.425), (-0.185, 0.462), (-0.168, 0.492), (-0.147, 0.538), (-0.09, 0.638), (-0.045, 0.718), (-0.002, 0.783), (0.02, 0.799),
    (0.12, 0.846), (0.165, 0.862), (0.192, 0.887), (0.205, 0.885), (0.25, 0.925), (0.275, 0.96), (0.33, 0.96), (0.345, 0.90), (0.37, 0.855),
    (0.365, 0.832), (0.33, 0.829), (0.305, 0.815), (0.28, 0.797), (0.262, 0.765), (0.245, 0.748), (0.231, 0.715), (0.215, 0.677), (0.192, 0.669),
    (0.178, 0.62), (0.16, 0.572), (0.143, 0.545), (0.12, 0.531), (0.04, 0.505), (-0.02, 0.480), (-0.05, 0.464), (-0.09, 0.442), (-0.124, 0.416),
    (-0.145, 0.392), (-0.185, 0.398))
UPPER_WINDOW = poly((-0.018, 0.643), (0.0, 0.667), (0.022, 0.708), (0.043, 0.741), (0.08, 0.761), (0.13, 0.788), (0.19, 0.822), (0.225, 0.842),
                    (0.262, 0.852), (0.232, 0.812), (0.198, 0.768), (0.165, 0.725), (0.146, 0.706), (0.12, 0.692), (0.06, 0.670), (0.01, 0.653))
LOWER_WINDOW = poly((0.143, 0.651), (0.10, 0.636), (0.05, 0.619), (0.0, 0.598), (-0.03, 0.581), (-0.053, 0.555), (-0.072, 0.528), (-0.089, 0.502),
                    (-0.06, 0.511), (0.0, 0.534), (0.05, 0.549), (0.092, 0.560), (0.112, 0.585), (0.128, 0.62))
SUBFRAME = poly((-0.37, 0.82), (-0.335, 0.786), (-0.318, 0.771), (-0.288, 0.741), (-0.276, 0.695), (-0.255, 0.65), (-0.224, 0.607), (-0.20, 0.585),
                (-0.165, 0.60), (-0.148, 0.632), (-0.178, 0.672), (-0.20, 0.71), (-0.217, 0.765), (-0.214, 0.792), (-0.235, 0.789), (-0.28, 0.792), (-0.32, 0.801))
PANEL = poly((-0.42, 0.695), (-0.36, 0.695), (-0.31, 0.768), (-0.335, 0.79), (-0.42, 0.80))
MUDGUARD = poly((-0.50, 0.70), (-0.34, 0.70), (-0.33, 0.548), (-0.345, 0.541), (-0.38, 0.524), (-0.40, 0.55), (-0.45, 0.62), (-0.50, 0.65))
CASE = poly((-0.205, 0.425), (-0.05, 0.464), (0.04, 0.505), (0.143, 0.545), (0.192, 0.669), (0.231, 0.715), (0.27, 0.66), (0.24, 0.50), (0.12, 0.30),
            (-0.02, 0.2835), (-0.165, 0.2835), (-0.192, 0.34), (-0.192, 0.40))
FORK_BAND = poly((0.28, 1.06), (0.345, 1.06), (0.66, 0.36), (0.58, 0.30))

parts = {}


LIGHTEN = {"frame": 0.62, "battery": 0.4, "trim": 0.4, "front_fender": 0.5, "seat": 0.5, "subframe": 0.6}


def take(name, f, **kw):
    global rest
    got, rest = cut(rest, f)
    if name:
        emit_mesh(name, got, ratio=LIGHTEN.get(name, 0.7) * (1.0 if HIGH else 0.33), **kw)


take(None, both(FORK_BAND, outer(0.0545)))
take("front_fender", FENDER, keep=0.08)
take(None, lambda v: np.maximum(v[:, 0] - (0.335 + (0.93 - v[:, 1]) * 0.42), v[:, 1] - 0.955 + 1e9 * np.minimum(0, v[:, 0] - 0.25)))
take("seat", SEAT, keep=0.1)
take("fair_heavy", TAIL, keep=0.1)
take("fair_medium", TANK, keep=0.06)
take("battery", lambda v: either(UPPER_WINDOW, LOWER_WINDOW)(v) - 0.003, keep=0.05)
take("frame", OUTLINE, keep=0.06)
take("subframe", SUBFRAME, keep=0.08)
take("fair_light", PANEL, keep=0.05)
take("mudguard", both(MUDGUARD, inner(0.075)), keep=0.08)
take("trim", either(CASE, poly((0.0, 0.79), (0.12, 0.846), (0.165, 0.862), (0.12, 0.867), (0.06, 0.8935), (0.012, 0.885), (-0.025, 0.8185)),
                    poly((0.18, 0.87), (0.29, 0.93), (0.27, 0.97), (0.16, 0.93))), keep=0.05)

for name in ("tire_f", "tire_r", "headlight", "headlight_lens", "headlight_bulb", "bar", "grip", "throttle", "display", "display_screen"):
    v, t = cur[name]
    if name.startswith("tire"):
        v, t = weld(v, t)
        cx = FX if name.endswith("f") else RX  # trim the ragged bead; the new rim lip covers the cut
        m, _ = cut((v, smooth_normals(v, t), t), lambda p: np.hypot(p[:, 0] - cx, p[:, 1] - WHEEL_Y) - 0.2575)
        emit_mesh(name, m, keep=0.1, ratio=0.5 if HIGH else 0.22)
    else:
        me = bpy.data.meshes.new(name)
        me.from_pydata([B(p) for p in v], [], t.tolist())
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        me.shade_smooth()
        me.set_sharp_from_angle(angle=0.7)

# ================================================================== 2. front suspension
FD = Vector((0.257, -0.60, 0)).normalized()          # fork axis, down the leg
F0 = Vector((0.309, 1.022, 0))                       # top of the leg


def F(s, z=0.0, off=0.0):
    p = F0 + FD * s + Vector((-FD.y, FD.x, 0)) * off  # +off = ahead of the leg
    return (p.x, p.y, z)


Z = 0.086
for sd in (-1, 1):  # upside-down fork: fat outer tube on top
    lathe(F(0.0, sd * Z), F(0.43, sd * Z), [(0, 0.0255), (0.40, 0.0255), (0.44, 0.0285), (0.93, 0.0285), (0.95, 0.031), (1, 0.031)])
done("fork_outer")
for sd in (-1, 1):
    cyl(F(0.42, sd * Z), F(0.645, sd * Z), 0.0205)
done("fork_stanchion")
for sd in (-1, 1):
    lathe(F(-0.004, sd * Z), F(0.0, sd * Z), [(0, 0.021), (1, 0.0255)])
    cyl(F(-0.012, sd * Z), F(-0.003, sd * Z), 0.011, seg=6)
done("fork_cap")
for sd in (-1, 1):  # cast foot that carries the axle
    lathe(F(0.625, sd * Z), F(0.70, sd * Z), [(0, 0.0235), (0.1, 0.0255), (0.7, 0.0255), (1, 0.02)])
    a, b = F(0.655, 0, -0.018), F(0.72, 0, -0.012)
    plate([a[:2], b[:2], (FX - 0.012, WHEEL_Y - 0.027), (FX + 0.018, WHEEL_Y - 0.022), (FX + 0.028, WHEEL_Y + 0.006), (FX + 0.012, WHEEL_Y + 0.03), F(0.655, 0, 0.022)[:2]],
          sd * Z - 0.013, sd * Z + 0.013, 0.004)
    cyl((FX, WHEEL_Y, sd * (Z - 0.016)), (FX, WHEEL_Y, sd * (Z + 0.018)), 0.021, bevel=0.002)
done("fork_foot")
for s, h in ((0.03, 0.030), (0.205, 0.036)):  # triple clamps
    for sd in (-1, 1):
        lathe(F(s - h / 2, sd * Z), F(s + h / 2, sd * Z), [(0, 0.035), (1, 0.035)], bevel=0.003)
        c = F(s, sd * Z, 0.036)
        for d in (-0.009, 0.009):
            e = F(s + d, sd * (Z - 0.016), 0.034)
            cyl(e, (e[0], e[1], sd * (Z + 0.018)), 0.0042, seg=8)
    pts = [F(s - h / 2, 0, -0.030), F(s + h / 2, 0, -0.030), F(s + h / 2, 0, 0.030), F(s - h / 2, 0, 0.030)]
    plate([p[:2] for p in pts], -Z + 0.026, Z - 0.026, 0.005)
cyl(F(0.0, 0, -0.012), F(0.22, 0, -0.012), 0.022)
cyl(F(-0.004, 0, -0.012), F(0.012, 0, -0.012), 0.019, seg=6)
done("fork_clamp")
for sd in (-1, 1):  # stanchion guards sit ahead of the sliders
    v = []
    for s, r in ((0.40, 0.034), (0.62, 0.034), (0.66, 0.030)):
        for a in np.linspace(-1.35, 1.35, 9):
            for rr in (r, r + 0.003):
                p = F(s, sd * Z + sd * 0 + rr * math.sin(a), rr * math.cos(a))
                v.append(p)
    f = []
    W = 18
    for i in range(2):
        for j in range(8):
            for q in (0, 1):
                a, b, c, d = i * W + j * 2 + q, i * W + j * 2 + 2 + q, (i + 1) * W + j * 2 + 2 + q, (i + 1) * W + j * 2 + q
                f.append((a, b, c, d) if q else (d, c, b, a))
        for j in (0, 16):
            f.append((i * W + j, i * W + j + 1, (i + 1) * W + j + 1, (i + 1) * W + j))
    for i in (0, 2):
        f += [(i * W + j * 2, i * W + j * 2 + 1, i * W + j * 2 + 3, i * W + j * 2 + 2) for j in range(8)]
    solid(v, f)
done("fork_guard")

# ================================================================== 3. brakes
FDZ, RDZ = -0.052, -0.074       # disc planes, both on the rider's left


def disc(name, cx, z, ro, ri, arms):
    n = 96 if HIGH else 48
    wave = [(cx + (ro - 0.0035 * (0.5 + 0.5 * math.cos(12 * a))) * math.cos(a), WHEEL_Y + (ro - 0.0035 * (0.5 + 0.5 * math.cos(12 * a))) * math.sin(a))
            for a in (2 * math.pi * i / n for i in range(n))]
    holes = [circle((cx, WHEEL_Y), ri, 40 if HIGH else 24)]
    mid = (ro + ri) / 2 - 0.001
    for i in range(12):
        a = 2 * math.pi * i / 12
        for dr, da in (((ro - ri) * 0.22, 0.0), (-(ro - ri) * 0.22, 0.14), (0.0, 0.29)):
            r = mid + dr
            holes.append(circle((cx + r * math.cos(a + da), WHEEL_Y + r * math.sin(a + da)), 0.0042, 8 if HIGH else 5))
    plate(wave, z - 0.0020, z + 0.0020, holes=holes)
    done(name)


def carrier(name, cx, z, ri, arms):
    out = []
    for i in range(arms):  # star carrier, swept arms
        a = 2 * math.pi * i / arms
        for da, r in ((-0.30, 0.034), (-0.02, ri + 0.004), (0.13, ri + 0.004), (0.12, 0.036)):
            out.append((cx + r * math.cos(a + da), WHEEL_Y + r * math.sin(a + da)))
    plate(out, z - 0.0035, z + 0.0035, 0.001, holes=[circle((cx, WHEEL_Y), 0.019, 24)])
    for i in range(arms):
        a = 2 * math.pi * i / arms
        for sd in (-1, 1):
            cyl((cx + ri * math.cos(a + 0.055), WHEEL_Y + ri * math.sin(a + 0.055), z), (cx + ri * math.cos(a + 0.055), WHEEL_Y + ri * math.sin(a + 0.055), z + sd * 0.006), 0.006, seg=10)
        bolt(cx + 0.027 * math.cos(a), WHEEL_Y + 0.027 * math.sin(a), z, -1, 0.0042, 0.008)
    done(name)


disc("disc_f", FX, FDZ, 0.120, 0.090, 6)
carrier("disc_f_carrier", FX, FDZ, 0.090, 6)
disc("disc_r", RX, RDZ, 0.110, 0.082, 6)
carrier("disc_r_carrier", RX, RDZ, 0.082, 6)


def caliper(name, cx, z, r, ang, mount):
    """Opposed-piston caliper over the disc edge, its bridge, pads, pistons, bolts and bracket."""
    u = (math.cos(ang), math.sin(ang))
    t = (-u[1], u[0])
    P = lambda a, b: (cx + u[0] * (r + a) + t[0] * b, WHEEL_Y + u[1] * (r + a) + t[1] * b)
    half = [P(-0.031, -0.030), P(-0.034, -0.012), P(-0.034, 0.012), P(-0.031, 0.030), P(-0.004, 0.040), P(0.013, 0.033), P(0.016, 0.0), P(0.013, -0.033), P(-0.004, -0.040)]
    for sd in (-1, 1):
        plate(half, z + sd * 0.0085 - (0.0 if sd > 0 else 0.015), z + sd * 0.0085 + (0.015 if sd > 0 else 0.0), 0.003)
    plate([P(0.003, -0.034), P(0.003, -0.014), P(0.016, -0.014), P(0.013, -0.033)], z - 0.009, z + 0.009, 0.001)
    plate([P(0.003, 0.014), P(0.003, 0.034), P(0.013, 0.033), P(0.016, 0.014)], z - 0.009, z + 0.009, 0.001)
    plate([P(*mount[0]), P(*mount[1]), P(*mount[2]), P(*mount[3])], z - 0.028, z - 0.019, 0.002)
    done(name)
    for b in (-0.015, 0.015):
        c = P(-0.013, b)
        cyl((*c, z - 0.0235), (*c, z - 0.027), 0.0115, seg=20)
        cyl((*c, z + 0.0235), (*c, z + 0.027), 0.0115, seg=20)
    for b in (-0.030, 0.030):
        c = P(0.004, b)
        bolt(*c, z - 0.0235, -1, 0.006, 0.006)
    n = P(0.013, 0.0)
    cyl((n[0], n[1], z - 0.014), (n[0] + u[0] * 0.014, n[1] + u[1] * 0.014, z - 0.014), 0.0045, seg=8)
    done(name + "_bolts")
    for sd in (-1, 1):
        plate([P(-0.029, -0.026), P(-0.029, 0.026), P(0.001, 0.026), P(0.001, -0.026)], z + sd * 0.0052 - 0.0028, z + sd * 0.0052 + 0.0028)
    done(name + "_pads")
    return n


fa, ra = math.radians(158), math.radians(38)
fn = caliper("caliper_f", FX, FDZ, 0.115, fa, ((-0.045, 0.0), (-0.030, 0.034), (0.006, 0.026), (0.006, -0.020)))
rn = caliper("caliper_r", RX, RDZ, 0.105, ra, ((-0.060, -0.012), (-0.060, 0.012), (0.0, 0.026), (0.0, -0.026)))
sweep([(fn[0], fn[1], FDZ - 0.014), (fn[0] - 0.03, fn[1] + 0.03, -0.075), F(0.50, -Z, -0.045), F(0.34, -Z, -0.040), F(0.20, -Z + 0.01, -0.050), F(0.05, -0.06, -0.035), (0.30, 1.05, -0.10), (0.303, 1.07, -0.18)],
      0.0038, 7)
done("brake_line_f")
sweep([(rn[0], rn[1], RDZ - 0.014), (rn[0] + 0.03, rn[1] + 0.015, -0.082), (-0.44, 0.425, -0.084), (-0.33, 0.475, -0.084), (-0.22, 0.47, -0.080), (-0.15, 0.52, -0.05)], 0.0038, 7)
done("brake_line_r")

# ================================================================== 4. wheels
SPOKES = 32


def wheel(tag, cx, w, hubw):
    r0 = 0.247  # rim bed; the lip reaches 0.262 and holds the trimmed tyre bead
    a, b = (cx, WHEEL_Y, -w), (cx, WHEEL_Y, w)
    lathe(a, b, [(0, r0), (0, r0 + 0.014), (0.07, r0 + 0.015), (0.16, r0 + 0.004), (0.38, r0 - 0.002), (0.62, r0 - 0.002), (0.84, r0 + 0.004), (0.93, r0 + 0.015),
                 (1, r0 + 0.014), (1, r0), (0.84, r0 - 0.006), (0.64, r0 - 0.013), (0.36, r0 - 0.013), (0.16, r0 - 0.006), (0, r0)], 72 if HIGH else 40)
    done("rim_" + tag)
    k = hubw
    lathe((cx, WHEEL_Y, -k), (cx, WHEEL_Y, k), [(0, 0.024), (0.10, 0.026), (0.12, 0.040), (0.18, 0.040), (0.24, 0.024), (0.76, 0.024), (0.82, 0.040), (0.88, 0.040), (0.90, 0.026), (1, 0.024)])
    done("hub_" + tag)
    for i in range(SPOKES):
        sd = 1 if i % 2 else -1
        ah = 2 * math.pi * i / SPOKES
        ar = ah + (0.42 if (i // 2) % 2 else -0.42)
        ar = 2 * math.pi * round(ar / (2 * math.pi) * SPOKES) / SPOKES
        h = (cx + 0.036 * math.cos(ah), WHEEL_Y + 0.036 * math.sin(ah), sd * k * 0.70)
        q = Vector((cx + (r0 - 0.008) * math.cos(ar), WHEEL_Y + (r0 - 0.008) * math.sin(ar), sd * 0.006))
        cyl(h, q, 0.0016, seg=5 if HIGH else 3)
        n = q + (Vector(h) - q).normalized() * 0.016
        cyl(n, q, 0.0030, seg=6 if HIGH else 3)
    done("spokes_" + tag)


wheel("f", FX, 0.034, 0.050)
wheel("r", RX, 0.044, 0.070)
cyl((FX, WHEEL_Y, -0.108), (FX, WHEEL_Y, 0.108), 0.009, seg=16)
for sd in (-1, 1):
    bolt(FX, WHEEL_Y, sd * 0.104, sd, 0.015, 0.009)
done("axle_f")

SPZ = 0.079
teeth, ro = 48, 0.110


def sprocket(name, cx, cy, teeth, r, th, spider):
    out = []
    for i in range(teeth):
        for f, rr in ((0.0, r - 0.0035), (0.28, r + 0.005), (0.44, r + 0.005), (0.72, r - 0.0035)):
            a = 2 * math.pi * (i + f) / teeth
            out.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    holes = [circle((cx, cy), 0.022 if spider else 0.009, 20)]
    if spider:
        for i in range(6):  # slotted lightening windows
            a0 = 2 * math.pi * i / 6
            h = [(cx + (r - 0.018) * math.cos(a0 + d), cy + (r - 0.018) * math.sin(a0 + d)) for d in np.linspace(0.14, 0.92, 7)]
            h += [(cx + 0.046 * math.cos(a0 + d), cy + 0.046 * math.sin(a0 + d)) for d in np.linspace(0.80, 0.26, 5)]
            holes.append(h)
    plate(out, SPZ - th / 2, SPZ + th / 2, holes=holes)
    if spider:
        for i in range(6):
            a = 2 * math.pi * i / 6
            bolt(cx + 0.034 * math.cos(a), cy + 0.034 * math.sin(a), SPZ + th / 2, 1, 0.0055, 0.004)
    done(name)


sprocket("sprocket_r", RX, WHEEL_Y, teeth, ro, 0.006, True)
sprocket("sprocket_drive", -0.235, 0.42, 15, 0.040, 0.007, False)

# ================================================================== 5. swingarm
ZA = 0.101
H = 0.0165


def beam(path, h0, h1, z, th=0.022):
    """Box-section arm following a side-view path, tapering from h0 to h1."""
    P = [Vector((x, y)) for x, y in path]
    up, dn = [], []
    for i, p in enumerate(P):
        a, b = P[max(0, i - 1)], P[min(len(P) - 1, i + 1)]
        d = (b - a).normalized()
        n = Vector((-d.y, d.x))
        h = h0 + (h1 - h0) * i / (len(P) - 1)
        up.append(tuple(p + n * h)); dn.append(tuple(p - n * h))
    plate(up + dn[::-1], z - th / 2, z + th / 2, 0.005)


def curve(pts, n=5):
    P = [Vector((*p, 0)) for p in pts]
    out = []
    for i in range(len(P) - 1):
        a, b, c, d = P[max(0, i - 1)], P[i], P[i + 1], P[min(len(P) - 1, i + 2)]
        for s in range(n):
            t = s / n
            q = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3)
            out.append((q.x, q.y))
    return out + [tuple(pts[-1])]


for sd in (-1, 1):
    z = sd * ZA
    beam(curve([(-0.180, 0.470), (-0.250, 0.500), (-0.325, 0.519), (-0.385, 0.503), (-0.455, 0.465), (-0.540, 0.415), (-0.625, 0.362)]), 0.019, 0.016, z)
    beam(curve([(-0.185, 0.452), (-0.260, 0.452), (-0.330, 0.436), (-0.380, 0.425), (-0.430, 0.440), (-0.462, 0.460)]), 0.019, 0.015, z, 0.021)
    beam([(-0.385, 0.418), (-0.505, 0.375), (-0.625, 0.334)], 0.014, 0.013, z, 0.0205)
    plate([(-0.600, 0.322), (-0.592, 0.378), (-0.625, 0.382), (-0.690, 0.352), (-0.700, 0.340), (-0.700, 0.300), (-0.690, 0.292), (-0.625, 0.296)], z - 0.012, z + 0.012, 0.004)
    cyl((-0.178, 0.462, sd * 0.088), (-0.178, 0.462, sd * 0.113), 0.030, bevel=0.003)
cyl((-0.178, 0.462, -0.09), (-0.178, 0.462, 0.09), 0.019)
plate([(-0.262, 0.470), (-0.262, 0.500), (-0.292, 0.512), (-0.300, 0.482)], -0.095, 0.095, 0.006)
plate([(-0.215, 0.455), (-0.200, 0.505), (-0.186, 0.520), (-0.172, 0.505), (-0.186, 0.455)], -0.034, -0.022, 0.003)
plate([(-0.215, 0.455), (-0.200, 0.505), (-0.186, 0.520), (-0.172, 0.505), (-0.186, 0.455)], 0.022, 0.034, 0.003)
done("swingarm")
cyl((RX, WHEEL_Y, -0.118), (RX, WHEEL_Y, 0.118), 0.010, seg=16)
for sd in (-1, 1):
    bolt(RX, WHEEL_Y, sd * 0.113, sd, 0.016, 0.010)
    box((RX - 0.004, WHEEL_Y, sd * 0.1155), (0.042, 0.032, 0.004))          # axle block
    cyl((RX - 0.064, WHEEL_Y, sd * ZA), (RX - 0.080, WHEEL_Y, sd * ZA), 0.0045, seg=8)  # chain adjuster
    cyl((RX - 0.066, WHEEL_Y, sd * ZA), (RX - 0.072, WHEEL_Y, sd * ZA), 0.008, seg=6)
    bolt(-0.178, 0.462, sd * 0.113, sd, 0.017, 0.007)
done("axle_r")
plate([(-0.205, 0.482), (-0.250, 0.4995), (-0.31, 0.494), (-0.31, 0.489), (-0.25, 0.492), (-0.205, 0.472)], SPZ - 0.010, SPZ + 0.010, 0.001)  # slider
done("chain_guide")

# ================================================================== 6. rear shock (coil-over with piggyback)
S0, S1 = Vector((-0.098, 0.706, 0)), Vector((-0.186, 0.500, 0))
sd_ = (S1 - S0).normalized()
SL = (S1 - S0).length
sp = lambda s, z=0.0, off=0.0: tuple(S0 + sd_ * (s * SL) + Vector((-sd_.y, sd_.x, 0)) * off + Vector((0, 0, z)))
lathe(sp(0.10), sp(0.55), [(0, 0.017), (0.05, 0.0245), (1, 0.0245)])
for i in range(7 if HIGH else 4):  # preload threads
    s = 0.15 + i * 0.018
    lathe(sp(s), sp(s + 0.008), [(0, 0.0245), (0.5, 0.0262), (1, 0.0245)], 24)
tb = lambda s: sp(s, 0, 0.052)
cyl(sp(0.10, 0, 0.0), tb(0.12), 0.012, seg=16)
done("shock_body")
lathe(tb(0.04), tb(0.60), [(0, 0.012), (0.05, 0.0175), (0.95, 0.0175), (1, 0.012)])
for s in (0.24, 0.30):  # preload rings
    lathe(sp(s - 0.02), sp(s + 0.02), [(0, 0.032), (1, 0.032)], 18, 0.001)
lathe(sp(0.855), sp(0.905), [(0, 0.036), (0.6, 0.036), (1, 0.022)], 28)
done("shock_collar")
cyl(sp(0.5), sp(0.93), 0.0075, seg=16)
done("shock_shaft")
turns, n = 6.0, 22 if HIGH else 12
pts = []
u, w, d = frame_of(sd_)
for i in range(int(turns * n) + 1):
    a = 2 * math.pi * i / n
    s = 0.33 + (0.85 - 0.33) * i / (turns * n)
    pts.append(Vector(sp(s)) + (u * math.cos(a) + w * math.sin(a)) * 0.0345)
tube(pts, 0.0058, 8 if HIGH else 5)
done("shock_spring")
for s in (0.02, 0.98):
    c = sp(s)
    cyl((c[0], c[1], -0.020), (c[0], c[1], 0.020), 0.0175)
    cyl((c[0], c[1], -0.036), (c[0], c[1], 0.036), 0.007, seg=12)
    for sd in (-1, 1):
        bolt(c[0], c[1], sd * 0.036, sd, 0.010, 0.005)
cyl(sp(0.0), sp(0.12), 0.014)
cyl(sp(0.90), sp(0.985), 0.013)
done("shock_eye")
for sd in (-1, 1):  # upper shock ears and the plates that tie the subframe to the main spars
    plate([(-0.112, 0.694), (-0.112, 0.720), (-0.092, 0.728), (-0.035, 0.728), (-0.062, 0.682), (-0.090, 0.688)], sd * 0.029 - 0.004, sd * 0.029 + 0.004, 0.0015)
    plate([(-0.222, 0.612), (-0.192, 0.634), (-0.160, 0.622), (-0.092, 0.622), (-0.118, 0.580), (-0.165, 0.580), (-0.200, 0.582)], sd * 0.047 - 0.004, sd * 0.047 + 0.004, 0.002)
    for x, y in ((-0.186, 0.612), (-0.166, 0.594)):
        bolt(x, y, sd * 0.051, sd, 0.0075, 0.005)
cyl((-0.060, 0.700, -0.098), (-0.060, 0.700, 0.098), 0.013)
cyl((-0.186, 0.612, -0.047), (-0.186, 0.612, 0.047), 0.010)
done("brackets")

# ================================================================== 7. mid-drive motor: finned case, side covers, bolts, terminals
MC = (-0.058, 0.393)
MR = 0.094
cyl((*MC, -0.112), (*MC, 0.112), MR - 0.010)
for k in range(14):  # cooling fins round the case; the outer ones stand proud of the frame
    z = -0.117 + k * 0.018
    tube_ring(MC, z - 0.0026, z + 0.0026, MR + 0.003, MR - 0.014, 64 if HIGH else 32)
for sd in (-1, 1):  # bolted end bells with radial webs
    lathe((*MC, sd * 0.112), (*MC, sd * 0.134), [(0, MR - 0.004), (0.4, MR - 0.004), (0.7, 0.080), (1, 0.074)], 64 if HIGH else 32)
    for i in range(16):
        a = 2 * math.pi * i / 16
        ca, sa = math.cos(a), math.sin(a)
        q = [(MC[0] + r * ca - o * sa, MC[1] + r * sa + o * ca) for r, o in ((0.066, -0.002), (0.090, -0.002), (0.090, 0.002), (0.066, 0.002))]
        plate(q, min(sd * 0.120, sd * 0.133), max(sd * 0.120, sd * 0.133))
done("motor")
for sd in (-1, 1):  # brand-coloured cap: the only motor part that takes the brand colour
    lathe((*MC, sd * 0.130), (*MC, sd * 0.143), [(0, 0.064), (0.6, 0.064), (1, 0.056)], 56 if HIGH else 28)
done("motor_cover")
for sd in (-1, 1):
    for i in range(8):
        a = 2 * math.pi * (i + 0.5) / 8
        bolt(MC[0] + 0.083 * math.cos(a), MC[1] + 0.083 * math.sin(a), sd * 0.122, sd, 0.0058, 0.009)
    for i in range(6):
        a = 2 * math.pi * i / 6
        bolt(MC[0] + 0.049 * math.cos(a), MC[1] + 0.049 * math.sin(a), sd * 0.143, sd, 0.0042, 0.003)
    lathe((*MC, sd * 0.142), (*MC, sd * 0.147), [(0, 0.022), (1, 0.019)], 28)
done("motor_bolts")
# hub motor for the rear wheel: finned drum between the brake disc and the sprocket
RC = (RX, WHEEL_Y)
lathe((*RC, -0.058), (*RC, 0.058), [(0, 0.045), (0.04, 0.098), (0.12, 0.112), (0.12, 0.124), (0.18, 0.124), (0.18, 0.112), (0.82, 0.112), (0.82, 0.124), (0.88, 0.124), (0.88, 0.112), (0.96, 0.098), (1, 0.045)],
      72 if HIGH else 36)
for k in range(7):
    tube_ring(RC, -0.0295 + k * 0.009, -0.0265 + k * 0.009, 0.119, 0.110, 64 if HIGH else 32)
for sd in (-1, 1):
    for i in range(12):
        a = 2 * math.pi * i / 12
        bolt(RX + 0.099 * math.cos(a), WHEEL_Y + 0.099 * math.sin(a), sd * 0.053, sd, 0.0048, 0.005)
done("hub_motor")
for sd in (-1, 1):
    lathe((*RC, sd * 0.056), (*RC, sd * 0.0645), [(0, 0.084), (0.6, 0.084), (1, 0.074)], 56 if HIGH else 28)
done("hub_motor_cap")
# reduction case behind the motor that carries the drive sprocket shaft
plate([(-0.120, 0.330), (-0.120, 0.450), (-0.165, 0.452), (-0.235, 0.450), (-0.262, 0.436), (-0.266, 0.408), (-0.250, 0.388), (-0.200, 0.350)], -0.060, 0.062, 0.008)
cyl((-0.235, 0.42, 0.060), (-0.235, 0.42, 0.071), 0.022)
cyl((-0.235, 0.42, 0.070), (-0.235, 0.42, 0.090), 0.009)
bolt(-0.235, 0.42, 0.083, 1, 0.0135, 0.006)
done("gearcase")

# ================================================================== 8. controller (finned heat-sink case) under the seat
CC = (-0.112, 0.762)
box((*CC, 0), (0.170, 0.052, 0.104), 0, 0.004)
for i in range(11 if HIGH else 8):
    n = 11 if HIGH else 8
    box((CC[0], CC[1] + 0.031, -0.047 + 0.094 * i / (n - 1)), (0.160, 0.014, 0.0035), 0, 0.0)
box((CC[0], CC[1] - 0.029, 0), (0.186, 0.007, 0.112), 0, 0.002)
done("controller")
for sd in (-1, 1):
    plate([(CC[0] - 0.066, CC[1] - 0.017), (CC[0] + 0.066, CC[1] - 0.017), (CC[0] + 0.066, CC[1] + 0.017), (CC[0] - 0.066, CC[1] + 0.017)], min(sd * 0.0515, sd * 0.0545), max(sd * 0.0515, sd * 0.0545), 0.001)
done("controller_accent")
for i in range(5):  # terminal studs on the rear face
    z = -0.036 + i * 0.018
    cyl((CC[0] - 0.085, CC[1] - 0.004, z), (CC[0] - 0.100, CC[1] - 0.004, z), 0.0065, seg=10)
for sx in (-0.085, 0.085):
    for sz in (-0.048, 0.048):
        cyl((CC[0] + sx, CC[1] - 0.026, sz), (CC[0] + sx, CC[1] - 0.021, sz), 0.0055, seg=6)
done("controller_connectors")

kit.export(OUT)
