"""Shared modelling helpers for rebuild_bike.py and build_motors.py (Blender as a Python module).

Points are in the site's bike space: x forward, y up, z rider's right, metres.
Shapes collect in a bag; done(name) joins them into one named mesh.
"""
import math

import bpy
from mathutils import Vector

HIGH = True
SEG = 40


def quality(high):
    global HIGH, SEG
    HIGH, SEG = high, 40 if high else 20


bag = []


def B(p):
    return Vector((p[0], -p[2], p[1]))


def apply(o):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    o.modifiers.clear()
    o.data = me


def solid(verts, faces, bevel=0.0, smooth=True):
    me = bpy.data.meshes.new("p")
    me.from_pydata([B(v) for v in verts], [], faces)
    me.update()
    o = bpy.data.objects.new("p", me)
    bpy.context.scene.collection.objects.link(o)
    if bevel:
        b = o.modifiers.new("b", "BEVEL")
        b.width, b.segments, b.limit_method, b.angle_limit = bevel, 2 if HIGH else 1, "ANGLE", 0.6
        apply(o)
    if smooth:
        o.data.shade_smooth()
        w = o.modifiers.new("w", "WEIGHTED_NORMAL")
        w.keep_sharp = True
        o.data.set_sharp_from_angle(angle=0.7)
        apply(o)
    bag.append(o)
    return o


def frame_of(d):
    d = Vector(d).normalized()
    u = d.cross(Vector((0, 0, 1)))
    if u.length < 0.2:
        u = Vector((1, 0, 0)) if abs(d.x) < 0.9 else Vector((0, 1, 0))
        u = (u - d * u.dot(d)).normalized()
    u.normalize()
    return u, d.cross(u), d


def lathe(p, q, prof, seg=None, bevel=0.0, squash=1.0):
    """Turn a profile [(distance 0..1 along p->q, radius)...]; the ends are capped if radius > 0."""
    seg = seg or SEG
    p, q = Vector(p), Vector(q)
    u, w, d = frame_of(q - p)
    L = (q - p).length
    vs, fs = [], []
    for s, r in prof:
        for i in range(seg):
            a = 2 * math.pi * i / seg
            vs.append(p + d * (s * L) + u * (math.cos(a) * r) + w * (math.sin(a) * r * squash))
    for k in range(len(prof) - 1):
        for i in range(seg):
            j = (i + 1) % seg
            fs.append((k * seg + i, k * seg + j, (k + 1) * seg + j, (k + 1) * seg + i))
    if prof[0] != prof[-1]:
        fs.append(tuple(range(seg))[::-1])
        fs.append(tuple((len(prof) - 1) * seg + i for i in range(seg)))
    return solid(vs, fs, bevel)


def cyl(p, q, r, r2=None, seg=None, bevel=0.0):
    return lathe(p, q, [(0, r), (1, r if r2 is None else r2)], seg, bevel)


def tube_ring(c, z0, z1, ro, ri, seg=None, bevel=0.0):
    x, y = c
    return lathe((x, y, z0), (x, y, z1), [(0, ri), (0, ro), (1, ro), (1, ri), (0, ri)], seg, bevel)


def plate(outline, z0, z1, bevel=0.0, holes=()):
    """Extrude a side-view outline between two z planes; holes are other outlines."""
    from mathutils.geometry import tessellate_polygon

    loops = [list(outline)] + [list(h) for h in holes]
    flat = [p for l in loops for p in l]
    tris = tessellate_polygon([[Vector((x, y, 0)) for x, y in l] for l in loops])
    n = len(flat)
    vs = [(x, y, z0) for x, y in flat] + [(x, y, z1) for x, y in flat]
    fs = []
    for a, b, c in tris:
        ax, ay = flat[a]; bx, by = flat[b]; cx, cy = flat[c]
        if (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) < 0:
            b, c = c, b
        fs += [(c, b, a), (a + n, b + n, c + n)]
    k = 0
    for i, l in enumerate(loops):
        area = sum(l[j][0] * l[(j + 1) % len(l)][1] - l[(j + 1) % len(l)][0] * l[j][1] for j in range(len(l)))
        fwd = (area > 0) == (i == 0)
        for j in range(len(l)):
            a, b = k + j, k + (j + 1) % len(l)
            fs.append((a, b, b + n, a + n) if fwd else (b, a, a + n, b + n))
        k += len(l)
    return solid(vs, fs, bevel)


def box(c, s, rot=0.0, bevel=0.002):
    x, y, z = c
    hx, hy, hz = (k / 2 for k in s)
    ca, sa = math.cos(rot), math.sin(rot)
    pts = [(x + a * ca - b * sa, y + a * sa + b * ca) for a, b in ((-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy))]
    return plate(pts, z - hz, z + hz, bevel)


def sweep(path, r, seg=8, closed=False, steps=6):
    """Round tube through 3D points (Catmull-Rom)."""
    P = [Vector(p) for p in path]
    pts = []
    m = len(P)
    for i in range(m if closed else m - 1):
        g = lambda k: P[k % m] if closed else P[max(0, min(m - 1, k))]
        a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
        for s in range(steps):
            t = s / steps
            pts.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3))
    if not closed:
        pts.append(P[-1])
    return tube(pts, r, seg, closed)


def tube(pts, r, seg=8, closed=False):
    n = len(pts)
    vs, fs, u = [], [], None
    for i, p in enumerate(pts):
        a = pts[i - 1] if (i or closed) else p
        b = pts[(i + 1) % n] if (i < n - 1 or closed) else p
        d = (b - a).normalized()
        u = frame_of(d)[0] if u is None else (u - d * u.dot(d)).normalized()
        w = d.cross(u)
        for k in range(seg):
            q = 2 * math.pi * k / seg
            vs.append(p + u * (math.cos(q) * r) + w * (math.sin(q) * r))
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for k in range(seg):
            l = (k + 1) % seg
            fs.append((i * seg + k, i * seg + l, j * seg + l, j * seg + k))
    if not closed:
        fs += [tuple(range(seg))[::-1], tuple((n - 1) * seg + k for k in range(seg))]
    return solid(vs, fs)


def bolt(x, y, z, side, r=0.006, h=0.005):
    cyl((x, y, z), (x, y, z + side * h), r, seg=6)


def done(name):
    """Join everything built since the last call into one named mesh."""
    global bag
    bpy.ops.object.select_all(action="DESELECT")
    for o in bag:
        o.select_set(True)
    bpy.context.view_layer.objects.active = bag[0]
    if len(bag) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    o.data.materials.clear()
    bag = []
    print(f"{name:20s} {sum(len(p.vertices) - 2 for p in o.data.polygons)} tris")
    return o


def circle(c, r, n, a0=0.0):
    return [(c[0] + r * math.cos(a0 + 2 * math.pi * i / n), c[1] + r * math.sin(a0 + 2 * math.pi * i / n)) for i in range(n)]



def export(path):
    for o in bpy.data.objects:
        m = bpy.data.materials.get(o.name) or bpy.data.materials.new(o.name)
        o.data.materials.clear()
        o.data.materials.append(m)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_apply=True, export_normals=True,
                              export_texcoords=False, export_materials="EXPORT", export_animations=False, export_extras=False)
    print("TOTAL", sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects), "tris")
