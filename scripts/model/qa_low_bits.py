import bpy, sys
argv = sys.argv[sys.argv.index("--") + 1 :]
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=argv[0])
name = argv[1] if len(argv) > 1 else "frame"
o = bpy.data.objects.get(name)
mw = o.matrix_world
cs = [mw @ p.center for p in o.data.polygons]
low = [c for c in cs if c.z < 0.36]
print("LOW total", len(low))
bins = {}
for c in low:
    k = int((c.x + 0.5) / 0.05)
    bins.setdefault(k, []).append(c)
for k in sorted(bins):
    g = bins[k]
    print(f"  x {k*0.05-0.5:+.2f}..{(k+1)*0.05-0.5:+.2f}: n={len(g):4d} y=[{min(c.y for c in g):+.3f},{max(c.y for c in g):+.3f}] z=[{min(c.z for c in g):.3f},{max(c.z for c in g):.3f}]")
