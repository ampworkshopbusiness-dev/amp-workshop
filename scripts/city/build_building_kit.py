"""Blender authoring script: street-level building detail kit for Amp Workshop Ride.

Builds a compact set of facade modules with real depth (recessed doorways and shop
windows, awnings with brackets, storefront ledges, roofline parapet caps) and writes
them as triangles into src/ride/city/buildingKit.ts so freeRoam.ts can merge them into
the existing static batch (no async GLB load, no draw-call growth).

Canonical Blender space for every module (normalised, placed on the wall plane):
  X = width along the facade, centred on 0
  Y = depth OUT of the wall (0 at the wall, positive toward the street)
  Z = up (0 at the ground / storefront base)
Three.js space after mapping: (x, y, z) = (X, Z, Y) - see map() below.

Run:
  blender.exe -b --factory-startup --python scripts/city/build_building_kit.py
Outputs:
  src/ride/city/buildingKit.ts
  public/models/city-details.glb  (optional viewer asset, not loaded by the game)
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TS_OUT = os.path.join(ROOT, "src", "ride", "city", "buildingKit.ts")
GLB_OUT = os.path.join(ROOT, "public", "models", "city-details.glb")


def reset():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)


def box(role, size, loc=(0, 0, 0), rot=(0, 0, 0)):
    """Axis-aligned (or rotated) box. size = (X width, Y depth, Z height), loc = (X, Y, Z)."""
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = size
    o["kit_role"] = role
    return o


def cyl(role, radius, depth, loc=(0, 0, 0), rot=(0, 0, 0), verts=10):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object
    o["kit_role"] = role
    return o


def join(objs, name, role):
    for o in bpy.data.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    o["kit_role"] = role
    return o


def bumpy_box(role, size, loc, rot=(0, 0, 0)):
    return box(role, size, loc, rot)


def make_modules():
    """Return {module: [(role, object), ...]} in Blender canonical space."""
    modules = {}

    # ---------------------------------------------------------------- awning
    # Sloped canopy, front valance, two wall brackets and a front rail.
    parts = {}
    a = []
    # canopy: 1.0 wide, ~1.14 depth, 0.055 thick, slopes down toward the street
    a.append(box("awning", (1.0, 1.14, 0.055), (0, 0.52, 0.255), (math.radians(-11.0), 0, 0)))
    # rolled front valance (hangs down from the lip)
    a.append(box("awning", (1.0, 0.05, 0.20), (0, 1.065, 0.055)))
    # side skirt strips so the canopy reads thick from the side
    for sx in (-1, 1):
        a.append(box("awning", (0.055, 1.08, 0.24), (sx * 0.475, 0.52, 0.17), (math.radians(-11.0), 0, 0)))
    parts["awning"] = join(a, "kit_awning_canvas", "awning")
    b = []
    # two steel brackets from the wall to the front rail
    for sx in (-1, 1):
        b.append(box("trimDark", (0.06, 1.02, 0.06), (sx * 0.44, 0.47, 0.105), (math.radians(17.0), 0, 0)))
        b.append(box("trimDark", (0.05, 0.16, 0.16), (sx * 0.44, 0.04, 0.14)))
        b.append(box("trimDark", (0.05, 0.30, 0.05), (sx * 0.44, 0.16, 0.24)))
    # front tie rod under the valance
    b.append(cyl("trimDark", 0.022, 0.98, (0, 1.07, 0.02), (0, math.radians(90), 0), 8))
    parts["trimDark"] = join(b, "kit_awning_brackets", "trimDark")
    modules["awning"] = parts

    # ---------------------------------------------------------------- door
    # Recessed doorway: stepped dark recess, glazed leaf, jambs, lintel, stone step.
    parts = {}
    d = []
    # dark recess face sits proud of the wall only 0.03 so the frame and step read in front
    d.append(box("door", (1.34, 0.045, 2.34), (0, 0.022, 1.24)))
    # door leaf panel with a small inset
    d.append(box("door", (0.98, 0.06, 2.12), (0, 0.06, 1.15)))
    parts["door"] = join(d, "kit_door_recess", "door")
    g = []
    # glazed slit in the door leaf
    g.append(box("glass", (0.46, 0.035, 0.92), (0, 0.085, 1.62)))
    g.append(box("glass", (0.62, 0.035, 0.42), (0, 0.04, 2.36)))
    parts["glass"] = join(g, "kit_door_glass", "glass")
    t = []
    # jambs + lintel (frame sticks out 0.16 from the wall)
    for sx in (-1, 1):
        t.append(box("trim", (0.16, 0.17, 2.58), (sx * 0.76, 0.075, 1.29)))
    t.append(box("trim", (1.74, 0.20, 0.17), (0, 0.09, 2.62)))
    # door handle
    t.append(cyl("trimDark", 0.035, 0.10, (0.38, 0.11, 1.12), (math.radians(90), 0, 0), 8))
    # step slab at the base, projecting 0.52 into the sidewalk setback
    t.append(box("trim", (1.82, 0.44, 0.11), (0, 0.20, 0.055)))
    parts["trim"] = join(t, "kit_door_frame", "trim")
    modules["door"] = parts

    # ---------------------------------------------------------------- window
    # Shopfront window: glass pane, mullion, frame, projecting sill and lintel.
    parts = {}
    g = []
    g.append(box("glass", (2.06, 0.035, 1.52), (0, 0.03, 1.06)))
    # transom light above the main pane
    g.append(box("glass", (2.06, 0.05, 0.24), (0, 0.035, 1.96)))
    parts["glass"] = join(g, "kit_window_glass", "glass")
    t = []
    # projecting stone sill
    t.append(box("trim", (2.46, 0.28, 0.13), (0, 0.12, 0.15)))
    # lintel
    t.append(box("trim", (2.46, 0.21, 0.17), (0, 0.085, 2.20)))
    # jambs
    for sx in (-1, 1):
        t.append(box("trim", (0.15, 0.15, 1.98), (sx * 1.165, 0.06, 1.14)))
    # centre mullion + transom bar
    t.append(box("trim", (0.085, 0.10, 1.60), (0, 0.065, 1.12)))
    t.append(box("trim", (2.20, 0.10, 0.075), (0, 0.065, 1.86)))
    parts["trim"] = join(t, "kit_window_frame", "trim")
    # low stall riser (dark panel under the glass)
    k = [box("trimDark", (2.08, 0.065, 0.32), (0, 0.05, 0.34))]
    parts["trimDark"] = join(k, "kit_window_riser", "trimDark")
    modules["window"] = parts

    # ---------------------------------------------------------------- ledge
    # Storefront cornice band: 1.0 wide (scaled along the facade), 0.34 deep.
    parts = {}
    t = []
    t.append(box("trim", (1.0, 0.30, 0.20), (0, 0.15, 0.50)))
    t.append(box("trim", (1.0, 0.42, 0.085), (0, 0.21, 0.645)))
    parts["trim"] = join(t, "kit_ledge_cornice", "trim")
    dk = []
    dk.append(box("trimDark", (1.0, 0.10, 0.075), (0, 0.05, 0.36)))
    parts["trimDark"] = join(dk, "kit_ledge_shadow", "trimDark")
    modules["ledge"] = parts

    # ---------------------------------------------------------------- roofcap
    # Parapet wall + coping cap + two end piers: distinct roofline profile (1.0 wide scaled).
    parts = {}
    r = []
    r.append(box("roof", (1.0, 0.30, 0.56), (0, 0.13, 0.28)))
    parts["roof"] = join(r, "kit_roof_parapet", "roof")
    t = []
    t.append(box("trim", (1.0, 0.42, 0.10), (0, 0.18, 0.61)))
    for sx in (-1, 1):
        t.append(box("trim", (0.12, 0.38, 0.26), (sx * 0.44, 0.17, 0.74)))
    parts["trim"] = join(t, "kit_roof_coping", "trim")
    modules["roofcap"] = parts

    # ---------------------------------------------------------------- bay
    # Projecting upper-floor bay window for taller close buildings.
    parts = {}
    gf = []
    gf.append(box("glass", (1.34, 0.04, 1.38), (0, 0.37, 0.95)))
    for sx in (-1, 1):
        gf.append(box("glass", (0.04, 0.34, 1.38), (sx * 0.67, 0.20, 0.95)))
    parts["glass"] = join(gf, "kit_bay_glass", "glass")
    t = []
    t.append(box("trim", (1.58, 0.44, 0.10), (0, 0.22, 0.20)))  # floor slab
    t.append(box("trim", (1.58, 0.46, 0.12), (0, 0.23, 1.70)))  # head/cornice
    for sx in (-1, 1):
        t.append(box("trim", (0.12, 0.42, 1.50), (sx * 0.73, 0.21, 0.95)))
    t.append(box("trim", (0.07, 0.08, 1.42), (0, 0.38, 0.95)))
    # two brackets under the floor slab
    for sx in (-1, 1):
        t.append(box("trimDark", (0.08, 0.34, 0.34), (sx * 0.58, 0.16, 0.02), (math.radians(18.0), 0, 0)))
    parts["trim"] = join(t, "kit_bay_frame", "trim")
    modules["bay"] = parts

    return modules


def to_three(v):
    """Blender (X, Y, Z) -> Three (x, y, z)."""
    return [round(v[0], 4), round(v[2], 4), round(v[1], 4)]


def export_module_tris(objs):
    """Return {role: {pos: [...], nor: [...]}} with flat-shaded world-space triangles."""
    out = {}
    deps = bpy.context.evaluated_depsgraph_get()
    for o in objs:
        role = o.get("kit_role", "trim")
        rec = out.setdefault(role, {"pos": [], "nor": []})
        ev = o.evaluated_get(deps)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        mw = ev.matrix_world
        rot = mw.to_3x3().inverted().transposed()
        for tri in me.loop_triangles:
            n = (rot @ tri.normal).normalized()
            if not n.length:
                continue
            nn = to_three(n)
            for li in tri.loops:
                co = mw @ me.vertices[me.loops[li].vertex_index].co
                rec["pos"].extend(to_three(co))
                rec["nor"].extend(nn)
        ev.to_mesh_clear()
    return out


def main():
    reset()
    modules = make_modules()
    kit = {}
    for name, parts in modules.items():
        objs = list(parts.values())
        kit[name] = {role: rec for role, rec in export_module_tris(objs).items() if rec["pos"]}
    # one merged viewer mesh (roles as materials) for public/models/city-details.glb
    viewer_parts = []
    role_cols = {
        "trim": (0.72, 0.70, 0.66, 1.0),
        "trimDark": (0.16, 0.18, 0.21, 1.0),
        "glass": (0.18, 0.30, 0.42, 1.0),
        "door": (0.10, 0.13, 0.17, 1.0),
        "roof": (0.34, 0.32, 0.29, 1.0),
        "awning": (0.72, 0.24, 0.20, 1.0),
    }
    for name, parts in modules.items():
        for role, o in parts.items():
            # place modules side by side for the viewer asset; the game uses the raw TS kit
            d = o.copy()
            d.data = o.data.copy()
            bpy.context.scene.collection.objects.link(d)
            d.location.y += 3.2
            viewer_parts.append(d)
            mat = bpy.data.materials.get("kit_" + role)
            if mat is None:
                mat = bpy.data.materials.new("kit_" + role)
                mat.use_nodes = True
                bsdf = mat.node_tree.nodes.get("Principled BSDF")
                if bsdf:
                    bsdf.inputs["Base Color"].default_value = role_cols[role]
                    if role == "glass":
                        bsdf.inputs["Roughness"].default_value = 0.06
                        bsdf.inputs["Metallic"].default_value = 0.3
                    elif role in ("trimDark",):
                        bsdf.inputs["Metallic"].default_value = 0.5
                        bsdf.inputs["Roughness"].default_value = 0.35
                    else:
                        bsdf.inputs["Roughness"].default_value = 0.65
            d.data.materials.clear()
            d.data.materials.append(mat)
    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
    for o in bpy.data.objects:
        o.select_set(False)
    for o in viewer_parts:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT, export_format="GLB", use_selection=True,
        export_apply=True, export_yup=True, export_materials="EXPORT",
        export_cameras=False, export_lights=False,
    )

    header = (
        "/** GENERATED by scripts/city/build_building_kit.py (Blender). Do not edit by hand.\n"
        " * Street-level building detail kit: modules in canonical space (x = width along the\n"
        " * facade, y = up, z = depth out of the wall). Triangles are flat shaded.\n"
        " * Regenerate: blender -b --factory-startup --python scripts/city/build_building_kit.py */\n"
        "export type KitRole = \"trim\" | \"trimDark\" | \"glass\" | \"door\" | \"roof\" | \"awning\";\n"
        "export interface KitGeo { pos: number[]; nor: number[] }\n"
        "export type KitModule = Partial<Record<KitRole, KitGeo>>;\n"
        "export const BUILDING_KIT: Record<string, KitModule> = "
    )
    os.makedirs(os.path.dirname(TS_OUT), exist_ok=True)
    with open(TS_OUT, "w", encoding="utf-8") as f:
        f.write(header + json.dumps(kit, separators=(",", ":")) + ";\n")
    tris = sum(len(r["pos"]) // 9 for m in kit.values() for r in m.values())
    print("KIT modules:", {k: {r: len(v["pos"]) // 9 for r, v in m.items()} for k, m in kit.items()})
    print("KIT total tris:", tris, "->", TS_OUT)
    print("KIT viewer:", GLB_OUT, os.path.getsize(GLB_OUT), "bytes")
    print("KIT tables:", sorted(kit.keys()))


if __name__ == "__main__":
    main()
