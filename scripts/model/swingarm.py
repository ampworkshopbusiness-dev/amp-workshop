"""The swingarm: two billet arms cut from plate, a truss from the side, on a machined bridge.

rebuild_bike.py calls build(). Run alone it writes just its own parts, to swap into a finished model:
    python swingarm.py out.glb [low]
Each arm is three layers, the way a cutter would step down through the block: a base with the
windows right through it, a web whose openings are a step wider, and a rim standing proud round the
edge. The inner face stays at INNER, clear of the chain on one side and the brake disc on the other.
"""
import math
import sys

import bpy
from mathutils import Vector

import kit
from kit import cyl, done, lathe, plate, solid

INNER = 0.090
PIVOT = (-0.178, 0.462)
AXLE = (-0.635, 0.3175)
"""The base is deep enough to hide the widest caliper behind it."""
BASE, WEB, RIM = 0.1080, 0.1140, 0.1205
"""Side view, all the way round: up from the pivot to the peak, down the long top edge, the axle block, and back."""
EDGE = [(-0.262, 0.540), (-0.306, 0.5455), (-0.586, 0.3655), (-0.600, 0.3580), (-0.698, 0.3500), (-0.706, 0.3420), (-0.706, 0.2960), (-0.698, 0.2880), (-0.596, 0.2880), (-0.246, 0.4230)]
WINDOWS = [
    [(-0.291, 0.434), (-0.291, 0.508), (-0.303, 0.516), (-0.322, 0.505), (-0.361, 0.412), (-0.354, 0.408)],
    [(-0.347, 0.487), (-0.357, 0.487), (-0.480, 0.408), (-0.488, 0.394), (-0.476, 0.362), (-0.466, 0.363), (-0.396, 0.391), (-0.388, 0.399)],
]
"""Cut into the web only, so they have a floor."""
POCKETS = [
    [(-0.219, 0.452), (-0.224, 0.486), (-0.262, 0.511), (-0.274, 0.504), (-0.272, 0.442), (-0.262, 0.437), (-0.232, 0.442)],
    [(-0.508, 0.3860), (-0.564, 0.3500), (-0.572, 0.3380), (-0.572, 0.3270), (-0.562, 0.3260), (-0.506, 0.3475)],
]
SLOT = [(-0.606, 0.3000), (-0.606, 0.3385), (-0.690, 0.3385), (-0.690, 0.3000)]
BOLTS = [(-0.268, 0.5255), (-0.293, 0.5300), (-0.318, 0.5225)]


def turn(l):
    """Which way round a loop runs: 1 if anticlockwise."""
    a = sum(l[i][0] * l[(i + 1) % len(l)][1] - l[(i + 1) % len(l)][0] * l[i][1] for i in range(len(l)))
    return 1 if a > 0 else -1


def grow(loop, by):
    """The same loop with every side moved out by `by` (in, if negative)."""
    P = [Vector(p) for p in loop]
    s, n, out = turn(loop), len(P), []
    for i, p in enumerate(P):
        a, b = (p - P[i - 1]).normalized(), (P[(i + 1) % n] - p).normalized()
        na, nb = Vector((a.y, -a.x)) * s, Vector((b.y, -b.x)) * s
        m = (na + nb).normalized()
        out.append(tuple(p + m * (by / max(0.35, m.dot(na)))))
    return out


def soften(loop, r):
    """Round every corner off, by no more than a third of its shorter side."""
    k = 2 if kit.HIGH else 1
    P, out = [Vector(p) for p in loop], []
    for i, p in enumerate(P):
        a, b = P[i - 1] - p, P[(i + 1) % len(P)] - p
        d = min(r, a.length * 0.34, b.length * 0.34)
        s, e = p + a.normalized() * d, p + b.normalized() * d
        for j in range(k + 1):
            t = j / k
            out.append(tuple(s * (1 - t) ** 2 + p * (2 * t * (1 - t)) + e * t * t))
    return out


def outline(by=0.0):
    """The arm's edge with the round pivot end joined on."""
    r, n = 0.0315 + by, 14 if kit.HIGH else 7
    a0, a1 = math.radians(-100), math.radians(98)
    end = [(PIVOT[0] + r * math.cos(a0 + (a1 - a0) * i / n), PIVOT[1] + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]
    body = grow(end + EDGE, by)[len(end):] if by else EDGE
    return end + soften(body, 0.006)


def bridge(plan, y0, y1, bevel):
    """A block seen from above: points are (x, z)."""
    n = len(plan)
    vs = [(x, y0, z) for x, z in plan] + [(x, y1, z) for x, z in plan]
    fs = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    if turn(plan) < 0:
        fs = [f[::-1] for f in fs]
    return solid(vs, fs, bevel)


def build():
    fine = kit.HIGH
    for sd in (-1, 1):
        at = lambda a, b: sorted((sd * a, sd * b))
        plate(outline(), *at(INNER, BASE), 0.002 if fine else 0, holes=[soften(w, 0.005) for w in WINDOWS])
        step = [soften(grow(w, 0.0045), 0.006) for w in WINDOWS]
        plate(outline(-0.0015), *at(BASE - 0.001, WEB), 0.0014 if fine else 0, holes=step + [soften(p, 0.005) for p in POCKETS] + [soften(SLOT, 0.004)])
        plate(outline(), *at(BASE - 0.002, RIM), 0.0026, holes=[outline(-0.0085)])
        # The pivot's bearing housing, and the spool a paddock stand lifts by.
        lathe((*PIVOT, sd * 0.086), (*PIVOT, sd * 0.1148), [(0, 0.024), (0.9, 0.0245), (0.96, 0.0235), (1, 0.0205)])
        lathe((-0.7, AXLE[1], sd * 0.112), (-0.7, AXLE[1], sd * 0.144), [(0, 0.0145), (0.36, 0.0145), (0.42, 0.0085), (0.68, 0.0085), (0.74, 0.0145), (0.95, 0.0145), (1, 0.0115)], seg=20 if fine else 10)
        z = at(0.022, 0.034)
        plate([(-0.215, 0.455), (-0.200, 0.505), (-0.186, 0.520), (-0.172, 0.505), (-0.186, 0.455)], *z, 0.003)
    cyl((*PIVOT, -0.09), (*PIVOT, 0.09), 0.021)
    # The bridge: wide where it bolts to the arms, scooped at the back to clear the tire.
    side = [(-0.252, 0.092), (-0.326, 0.092), (-0.322, 0.078), (-0.304, 0.056), (-0.296, 0.028)]
    front = [(-0.262, 0.030), (-0.258, 0.066)]
    plan = [front[1], *side, *[(x, -z) for x, z in side[::-1]], (front[1][0], -front[1][1]), (front[0][0], -front[0][1]), front[0]]
    bridge(plan, 0.494, 0.519, 0.004)
    done("swingarm")
    for sd in (-1, 1):
        for x, y in BOLTS:
            cyl((x, y, sd * (WEB - 0.001)), (x, y, sd * (RIM + 0.0012)), 0.0066, 0.0058, seg=16 if fine else 8)
            lathe((x, y, sd * (RIM + 0.0011)), (x, y, sd * (RIM + 0.0016)), [(0, 0.0032), (1, 0.0032)], seg=6)
        cyl((-0.7, AXLE[1], sd * 0.143), (-0.7, AXLE[1], sd * 0.1455), 0.0068, seg=6)
    done("swingarm_bolts")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit.quality("low" not in args)
    build()
    kit.export(args[0])
