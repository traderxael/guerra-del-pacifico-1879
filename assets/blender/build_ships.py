import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common_pbr as pbr

import ship_kit as sk

ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(ROOT_DIR, "public", "models")


def _new_mesh_obj(name: str, bm: bmesh.types.BMesh, mat: bpy.types.Material, parent=None, location=(0, 0, 0), smooth=True, uv_scale=0.35):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    if parent is not None:
        obj.parent = parent
    if mat is not None:
        obj.data.materials.append(mat)
    pbr.finalize_mesh_object(obj, smooth=smooth, box_uv_scale=uv_scale)
    return obj


def _create_hull_mesh(length: float, beam: float, draft: float, freeboard: float, ram_prow: float = 0.0, tumblehome: float = 0.92):
    """Build symmetric ship hull oriented forward +Y, up +Z, waterline Z=0."""
    bm = bmesh.new()
    stations = 18
    rings = []
    half_l = length * 0.5
    half_b = beam * 0.5

    for i in range(stations + 1):
        t = i / stations  # 0 = stern (-Y), 1 = bow (+Y)
        y = -half_l + t * length
        # Longitudinal beam profile
        if t < 0.15:
            w = 0.35 + 0.65 * math.sin((t / 0.15) * math.pi * 0.5)
        elif t > 0.72:
            w = math.cos(((t - 0.72) / 0.28) * math.pi * 0.5) ** 0.85
        else:
            w = 1.0
        w = max(w, 0.025)
        bx = half_b * w

        # Ram extension at bow lower waterline
        y_keel = y + (ram_prow if t > 0.95 else (ram_prow * 0.35 if t > 0.88 else 0.0))
        y_wl = y + (ram_prow * 0.85 if t > 0.95 else 0.0)

        # Raised forecastle / poop deck sheer
        sheer = 0.0
        if t > 0.84:
            sheer = (t - 0.84) / 0.16 * 0.85
        elif t < 0.16:
            sheer = (0.16 - t) / 0.16 * 0.65
        z_top = freeboard + sheer

        # Cross-section vertices (port top -> bottom keel -> starboard top)
        pts = [
            Vector((-bx * tumblehome, y, z_top)),
            Vector((-bx, y_wl, freeboard * 0.25)),
            Vector((-bx * 0.92, y_wl, -draft * 0.35)),
            Vector((-bx * 0.45, y_keel, -draft * 0.85)),
            Vector((0.0, y_keel, -draft)),
            Vector((bx * 0.45, y_keel, -draft * 0.85)),
            Vector((bx * 0.92, y_wl, -draft * 0.35)),
            Vector((bx, y_wl, freeboard * 0.25)),
            Vector((bx * tumblehome, y, z_top)),
        ]
        ring = [bm.verts.new(p) for p in pts]
        rings.append(ring)

    for i in range(len(rings) - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for j in range(len(r0) - 1):
            bm.faces.new((r0[j], r0[j + 1], r1[j + 1], r1[j]))
        # Deck top face
        bm.faces.new((r0[-1], r0[0], r1[0], r1[-1]))

    # Cap stern & bow
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def _create_cylinder(radius_bottom: float, radius_top: float, height: float, segs: int = 20, center_z: bool = False):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=radius_bottom,
        radius2=radius_top,
        depth=height,
    )
    if not center_z:
        bmesh.ops.translate(bm, verts=bm.verts[:], vec=Vector((0, 0, height * 0.5)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def _create_box(sx: float, sy: float, sz: float):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, verts=bm.verts[:], vec=Vector((sx, sy, sz)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def _add_deck_railing(root, mat, deck_z: float, side_x: float, y_min: float, y_max: float, step: float = 3.0):
    """Deck-edge railings (stanchions + two rails) along port & starboard.

    Adds silhouette/detail realism to the decks. Geometry is axis-aligned or
    aligned to Y only, so it sits cleanly at the deck edge without clipping.
    """
    for sx in (-side_x, side_x):
        y = y_min
        i = 0
        while y <= y_max + 1e-6:
            st_bm = _create_cylinder(0.05, 0.05, 0.95, segs=6)
            _new_mesh_obj(f"Rail_St_{int(sx * 10)}_{i}", st_bm, mat, parent=root, location=(sx, y, deck_z + 0.47), smooth=True, uv_scale=0.6)
            y += step
            i += 1
        rail_len = y_max - y_min
        rail_c = (y_min + y_max) / 2.0
        for k, rz in enumerate((0.92, 0.58)):
            r_bm = _create_cylinder(0.045, 0.045, rail_len, segs=8, center_z=True)
            bmesh.ops.rotate(r_bm, verts=r_bm.verts[:], matrix=Euler((math.pi * 0.5, 0, 0)).to_matrix())
            _new_mesh_obj(f"Rail_{int(sx * 10)}_{k}", r_bm, mat, parent=root, location=(sx, rail_c, deck_z + rz), smooth=True, uv_scale=0.6)


def _create_animated_flag(name: str, mat: bpy.types.Material, parent, location, width: float = 3.2, height: float = 2.0):
    """Create a 4-bone skinned flag along -Y (trailing astern) with FlagWave action."""
    arm_data = bpy.data.armatures.new(f"{name}_ArmData")
    arm_obj = bpy.data.objects.new(f"{name}_Rig", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    arm_obj.parent = parent
    arm_obj.location = location

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    segs = 4
    seg_len = width / segs
    bones = []
    prev = None
    for i in range(segs):
        b = arm_data.edit_bones.new(f"Flag_{i}")
        b.head = Vector((0.0, -i * seg_len, 0.0))
        b.tail = Vector((0.0, -(i + 1) * seg_len, 0.0))
        if prev is not None:
            b.parent = prev
            b.use_connect = True
        prev = b
        bones.append(b.name)
    bpy.ops.object.mode_set(mode="OBJECT")

    # Build flag cloth mesh extending -Y, centered vertically
    bm = bmesh.new()
    cols = 12
    rows = 4
    grid = []
    for r in range(rows + 1):
        z = -height * 0.5 + (r / rows) * height
        row_v = []
        for c in range(cols + 1):
            y = -(c / cols) * width
            row_v.append(bm.verts.new(Vector((0.0, y, z))))
        grid.append(row_v)
    for r in range(rows):
        for c in range(cols):
            bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))

    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()

    flag_obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(flag_obj)
    flag_obj.parent = arm_obj
    flag_obj.data.materials.append(mat)
    pbr.assign_planar_flag_uvs(flag_obj)

    # Weight vertices smoothly to the 4 flag bones
    for bname in bones:
        flag_obj.vertex_groups.new(name=bname)
    for v in flag_obj.data.vertices:
        dist_y = abs(v.co.y)
        idx = min(int(dist_y / seg_len), segs - 1)
        frac = (dist_y - idx * seg_len) / seg_len
        if idx == 0 and frac < 0.25:
            flag_obj.vertex_groups[bones[0]].add([v.index], 1.0, "REPLACE")
        else:
            next_idx = min(idx + 1, segs - 1)
            w_next = max(0.0, min(1.0, frac * 0.5))
            flag_obj.vertex_groups[bones[idx]].add([v.index], 1.0 - w_next, "REPLACE")
            if next_idx != idx:
                flag_obj.vertex_groups[bones[next_idx]].add([v.index], w_next, "ADD")

    mod = flag_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj

    # Animate FlagWave (60 frames loop at 30 fps)
    arm_obj.animation_data_create()
    act = bpy.data.actions.new(f"{name}_FlagWave")
    arm_obj.animation_data.action = act
    for bname in bones:
        arm_obj.pose.bones[bname].rotation_mode = "QUATERNION"

    total_frames = 60
    for f in range(1, total_frames + 1):
        bpy.context.scene.frame_set(f)
        phase = ((f - 1) / total_frames) * math.pi * 2.0
        for idx, bname in enumerate(bones):
            pb = arm_obj.pose.bones[bname]
            amp = 0.08 + idx * 0.06
            yaw = math.sin(phase - idx * 0.9) * amp
            roll = math.cos(phase * 2.0 - idx * 1.1) * (amp * 0.25)
            pb.rotation_quaternion = Euler((roll, 0.0, yaw), "XYZ").to_quaternion()
            pb.keyframe_insert("rotation_quaternion", frame=f)

    pbr.push_actions_to_nla(arm_obj, {"FlagWave": act})
    return arm_obj





def _emit_kits(kits, mat_map, parent, prefix, uv_scale=None):
    objs = {}
    for key, kit in kits.items():
        if kit.ops == 0:
            kit.bm.free()
            continue
        objs[key] = kit.emit(f"{prefix}_{key.title()}", mat_map[key], parent=parent, uv_scale=uv_scale)
    return objs


def _arc_pts(cx, cy, r, a0, a1, n, z):
    return [(cx + math.cos(a0 + (a1 - a0) * i / n) * r, cy + math.sin(a0 + (a1 - a0) * i / n) * r, z) for i in range(n + 1)]


def _propeller(name, mat, parent, location, hub_len=1.25, hub_r=0.36, blade_len=1.25, blade_w=0.62, blades=4):
    """Screw propeller built around the node origin; shaft axis = Y."""
    kp = sk.Kit(0.5)
    kp.lathe((0, -hub_len * 0.5, 0), (0, 1, 0), [(0.0, hub_r * 0.55), (0.10 * hub_len, hub_r * 0.95), (0.55 * hub_len, hub_r), (hub_len * 0.85, hub_r * 0.72), (hub_len, hub_r * 0.28), (hub_len, 0.0)], segs=12)
    for i in range(blades):
        ang = sk.TAU * i / blades
        d = Vector((math.cos(ang), 0.0, math.sin(ang)))
        t = Vector((-math.sin(ang), 0.0, math.cos(ang)))
        p = 0.58
        ax = t * math.cos(p) + Vector((0, 1, 0)) * math.sin(p)
        az = -t * math.sin(p) + Vector((0, 1, 0)) * math.cos(p)
        kp.box_axes(d * (hub_r + blade_len * 0.42), ax, d, az, (blade_w, blade_len, 0.09))
        kp.sphere(d * (hub_r + blade_len * 0.85), blade_w * 0.32, segs=6, rings=4, scale=(1.0, 0.35, 1.2))
    return kp.emit(name, mat, parent=parent, location=location, smooth=True, uv_scale=0.5)


def _stern_gear(kit, ys, draft, z_p, hub_len, hub_r, depth, blade_r, stock_r=0.15, strut_r=0.13, half_beam=2.4):
    """Static stern frame: shaft boss, A-frame struts, heel shoe, rudder bearing girder and collar.

    ys is the transom plane (hull half-length), z_p the propeller shaft height. The screw hub
    tucks 0.10 m into the transom and the rudder hangs behind the screw (period single-screw
    arrangement). Returns (rudder_origin, r_y, r_top, r_bot, stock_top).
    """
    y_p = ys - hub_len * 0.5 + 0.10
    y_hub_front = y_p + hub_len * 0.5
    y_hub_rear = y_p - hub_len * 0.5
    # Shaft boss housing emerging from the transom into the hub
    kit.cyl((0.0, ys + 0.9, z_p), (0.0, y_hub_front + 0.22, z_p), hub_r * 1.28, hub_r * 0.60, segs=12)
    # Twin A-frame struts from the hull bottom to the boss
    for side in (-1, 1):
        kit.cyl((side * min(hub_r + 0.75, half_beam * 0.45), ys + 0.60, -draft + 0.42),
                (side * hub_r * 0.72, y_hub_front - 0.16, z_p - 0.04), strut_r, strut_r * 0.9, segs=8)
    # Heel shoe / stern skeg under the screw sweep, carrying the rudder heel
    shoe_top_limit = min(-draft + 0.02, z_p - blade_r - 0.10)
    shoe_h = 0.46
    shoe_z = shoe_top_limit - shoe_h * 0.5
    shoe_bot = shoe_top_limit - shoe_h
    r_bot = shoe_top_limit - 0.04
    r_y = y_hub_rear - 0.30 - depth * 0.5
    y0, y1 = ys + 1.4, r_y + 0.12
    kit.box((0.0, (y0 + y1) * 0.5, shoe_z), (0.34, y1 - y0, shoe_h))
    kit.box((0.0, ys - 0.10, shoe_z + 0.06), (0.56, 0.40, shoe_h + 0.12))
    # Rudder bearing girder across the transom to the stock, plus collar and transom pad
    stock_top = z_p + blade_r + 0.62
    r_top = stock_top - 0.52
    gy0, gy1 = ys + 0.15, r_y + 0.34
    kit.box((0.0, (gy0 + gy1) * 0.5, stock_top - 0.06), (0.44, gy1 - gy0, 0.30))
    kit.band((0.0, r_y, stock_top - 0.06), (0, 0, 1), stock_r + 0.02, stock_r + 0.13, -0.20, 0.20, segs=12)
    kit.box((0.0, ys - 0.18, stock_top - 0.06), (0.66, 0.44, 0.56))
    # Gudgeon ring around the lower stock just above the blade
    kit.cyl((0.0, r_y, r_top + 0.04), (0.0, r_y, r_top + 0.20), stock_r + 0.09, stock_r + 0.09, segs=12)
    z_r = (r_top + r_bot) * 0.5
    return (0.0, r_y, z_r), r_y, r_top, r_bot, stock_top


def _rudder_mesh(depth, z_top, z_bot, thick, stock_r, stock_top, z_origin):
    """Rudder blade, straps and stock post in node-local coordinates (origin on the stock axis)."""
    bm = bmesh.new()
    res = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, verts=res["verts"], vec=Vector((thick, depth, z_top - z_bot)))
    bmesh.ops.translate(bm, verts=res["verts"], vec=Vector((0.0, 0.0, (z_top + z_bot) * 0.5 - z_origin)))
    for zz in (z_top - 0.20, (z_top + z_bot) * 0.5, z_bot + 0.24):
        res = bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, verts=res["verts"], vec=Vector((thick + 0.09, depth + 0.07, 0.16)))
        bmesh.ops.translate(bm, verts=res["verts"], vec=Vector((0.0, 0.0, zz - z_origin)))
    h = stock_top - z_top + 0.12
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=10, radius1=stock_r, radius2=stock_r, depth=h)
    bmesh.ops.translate(bm, verts=res["verts"], vec=Vector((0.0, 0.0, z_top - 0.10 + h * 0.5 - z_origin)))
    cap = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=10, radius1=stock_r + 0.07, radius2=stock_r + 0.07, depth=0.14)
    bmesh.ops.translate(bm, verts=cap["verts"], vec=Vector((0.0, 0.0, stock_top + 0.02 - z_origin)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def build_huascar():
    pbr.clear_scene()
    mat_hull = pbr.get_pbr_material("Huascar_Iron_Hull", "ironclad_hull", 256)
    mat_turret = pbr.get_pbr_material("Huascar_Turret_Armor", "ironclad_turret", 256)
    mat_deck = pbr.get_pbr_material("Huascar_Wood_Deck", "wood_deck", 256)
    mat_steel = pbr.get_pbr_material("Huascar_Steel", "dark_steel", 256)
    mat_brass = pbr.get_pbr_material("Huascar_Brass", "brass_cannon", 256)
    mat_sail = pbr.get_pbr_material("Huascar_Canvas", "canvas_sail", 256)
    mat_flag = pbr.get_pbr_material("Huascar_Flag_Peru", "flag_peru", 256)
    mat_white = pbr.get_pbr_material("Huascar_White_Paint", "painted_white", 128)
    mat_ochre = pbr.get_pbr_material("Huascar_Ochre_Funnel", "ochre_paint", 128)
    mat_rope = pbr.get_pbr_material("Huascar_Tarred_Rope", "tarred_rope", 128)
    mat_glass = pbr.get_pbr_material("Huascar_Glass", "glass_pane", 128)

    root = bpy.data.objects.new("Huascar_Root", None)
    bpy.context.collection.objects.link(root)

    K = {
        "iron": sk.Kit(0.30), "steel": sk.Kit(0.5), "brass": sk.Kit(0.6), "wood": sk.Kit(0.35),
        "white": sk.Kit(0.4), "ochre": sk.Kit(0.4), "rope": sk.Kit(0.8), "glass": sk.Kit(0.6),
        "canvas": sk.Kit(0.35),
    }
    mat_map = {
        "iron": mat_hull, "steel": mat_steel, "brass": mat_brass, "wood": mat_deck, "white": mat_white,
        "ochre": mat_ochre, "rope": mat_rope, "glass": mat_glass, "canvas": mat_sail,
    }

    HL, HB, HF, TUMBLE = 59.4, 10.7, 1.75, 0.94
    DZ = 1.90            # main deck surface
    FZ = 2.625           # forecastle / poop deck surface
    DW = lambda y: 4.75 * sk.hull_w(y + 0.5, 54.0)

    def edge(y):
        return (max(DW(y) - 0.10, 0.30), DZ - 0.04)

    # 1. Main armored hull + wooden deck + forecastle / poop (core shapes unchanged)
    hull_bm = _create_hull_mesh(length=HL, beam=HB, draft=4.2, freeboard=HF, ram_prow=2.4, tumblehome=TUMBLE)
    _new_mesh_obj("Huascar_Hull", hull_bm, mat_hull, parent=root, smooth=True, uv_scale=0.15)
    deck_bm = _create_hull_mesh(length=54.0, beam=9.5, draft=0.05, freeboard=0.18, ram_prow=0.0, tumblehome=1.0)
    _new_mesh_obj("Huascar_Deck", deck_bm, mat_deck, parent=root, location=(0, -0.5, 1.72), smooth=False, uv_scale=0.25)
    # Forecastle & poop follow the hull plan (no boxy overhang)
    def fcw(y):
        return max(min(3.15, 4.58 * sk.hull_w(y + 0.5, 54.0) - 0.16), 0.18)

    def pw(y):
        return max(min(3.75, 4.62 * sk.hull_w(y + 0.5, 54.0) - 0.14), 0.18)

    fc_ys = sk.yrange(18.5, 27.35, 0.72)
    K["iron"].sweep([ [(-fcw(y), y, 1.83), (fcw(y), y, 1.83), (fcw(y), y, 2.61), (-fcw(y), y, 2.61)] for y in fc_ys], closed=True, cap_ends=True)
    K["wood"].sweep([ [(-(fcw(y) - 0.04), y, 2.595), (fcw(y) - 0.04, y, 2.595), (fcw(y) - 0.04, y, 2.64), (-(fcw(y) - 0.04), y, 2.64)] for y in fc_ys], closed=True, cap_ends=True)
    pp_ys = sk.yrange(-27.45, -17.25, 0.74)
    K["iron"].sweep([ [(-pw(y), y, 1.83), (pw(y), y, 1.83), (pw(y), y, 2.61), (-pw(y), y, 2.61)] for y in pp_ys], closed=True, cap_ends=True)
    K["wood"].sweep([ [(-(pw(y) - 0.04), y, 2.595), (pw(y) - 0.04, y, 2.595), (pw(y) - 0.04, y, 2.64), (-(pw(y) - 0.04), y, 2.64)] for y in pp_ys], closed=True, cap_ends=True)

    # 1b. Riveted iron plating: armor belt, plate rows, ram stem bar, riveted superstructures
    for side in (-1, 1):
        sk.hull_strake(K["iron"], side, sk.yrange(-26.3, 26.3, 1.3), 0.92, 1.42, HL, HB, HF, TUMBLE, thickness=0.085, embed=0.14)
        sk.hull_rivet_row(K["steel"], side, -24.0, 24.0, 1.2, lambda y: 1.60, HL, HB, HF, TUMBLE, r=0.06, h=0.055)
        sk.hull_rivet_row(K["steel"], side, -24.0, 24.0, 1.2, lambda y: 0.78, HL, HB, HF, TUMBLE, r=0.06, h=0.055)
        sk.hull_rivet_row(K["iron"], side, -25.0, 25.0, 2.7, lambda y: 1.17, HL, HB, HF, TUMBLE, r=0.075, h=0.07)
        sk.hull_rivet_row(K["steel"], side, 18.5, 27.2, 0.78, lambda y: 1.42, HL, HB, HF, TUMBLE, r=0.058, h=0.052)
        sk.hull_rivet_row(K["steel"], side, 18.5, 27.2, 0.78, lambda y: 0.84, HL, HB, HF, TUMBLE, r=0.058, h=0.052)
        sk.hull_rivet_row(K["steel"], side, -27.2, -17.0, 0.8, lambda y: 1.48, HL, HB, HF, TUMBLE, r=0.058, h=0.052)
        # lofted forecastle & poop plating: strakes, butt straps and rivet rows following the sheer plan
        for ys_, fn, zs in ((fc_ys, fcw, (2.06, 2.46)), (pp_ys, pw, (2.04, 2.46))):
            for zz in zs:
                secs = []
                for yy in ys_:
                    xx = fn(yy) + 0.022
                    secs.append([(side * (xx - 0.02), yy, zz - 0.045), (side * (xx + 0.035), yy, zz - 0.045),
                                 (side * (xx + 0.035), yy, zz + 0.045), (side * (xx - 0.02), yy, zz + 0.045)])
                K["iron"].sweep(secs, closed=True, cap_ends=True)
            step = 1.38 if fn is fcw else 1.32
            for yy in sk.yrange(ys_[0] + 0.35, ys_[-1] - 0.35, step):
                xx = fn(yy) + 0.035
                K["iron"].box((side * xx, yy, 2.26), (0.05, 0.10, 0.66))
            for yy in sk.yrange(ys_[0] + 0.45, ys_[-1] - 0.4, 0.78):
                dy = 0.09
                slope = (fn(min(yy + dy, ys_[-1])) - fn(max(yy - dy, ys_[0]))) / max(min(yy + dy, ys_[-1]) - max(yy - dy, ys_[0]), 1e-3)
                nrm = Vector((side, -slope, 0.0)).normalized()
                for zz in zs:
                    K["steel"].rivet((side * (fn(yy) + 0.072), yy, zz), nrm, r=0.055, h=0.045, segs=4)
    # forecastle aft bulkhead (y=18.5) and poop forward bulkhead (y=-17.25) with doorway, rivets and butt straps
    for side in (-1, 1):
        for xx in sk.yrange(0.55, 2.95, 0.60):
            K["iron"].box((side * xx, 18.485, 2.25), (0.10, 0.055, 0.68))
            for zz in (2.06, 2.46):
                K["steel"].rivet((side * xx, 18.45, zz), (0, -1, 0), r=0.056, h=0.048, segs=4)
        for xx in sk.yrange(0.6, 3.55, 0.65):
            K["iron"].box((side * xx, -17.235, 2.25), (0.10, 0.055, 0.70))
            for zz in (2.06, 2.46):
                K["steel"].rivet((side * xx, -17.20, zz), (0, 1, 0), r=0.056, h=0.048, segs=4)
    for zz in (2.06, 2.46):
        K["iron"].box((0, 18.485, zz), (6.25, 0.06, 0.075))
        K["iron"].box((0, -17.235, zz), (7.45, 0.06, 0.075))
    # forecastle companionway (dark doorway with steel frame) and poop deck house door
    K["steel"].box((0.0, 18.44, 2.30), (1.05, 0.08, 0.86))
    K["iron"].box((0.0, 18.39, 2.30), (0.86, 0.06, 0.72))
    for sx_ in (-1, 1):
        K["steel"].box((sx_ * 0.56, 18.42, 2.30), (0.09, 0.10, 0.94))
    K["steel"].box((0.0, 18.42, 2.76), (1.22, 0.10, 0.09))
    # ram stem bar + rivets
    stem_a = Vector((0.0, 29.74, 2.42))
    stem_b = Vector((0.0, 31.95, -4.05))
    K["iron"].cyl(stem_a, stem_b, 0.22, 0.14, segs=10)
    for i in range(11):
        t = (i + 0.5) / 11.0
        q = stem_a.lerp(stem_b, t)
        for side in (-1, 1):
            K["steel"].rivet(q + Vector((side * 0.17, 0.02, 0.0)), (side * 0.95, 0.32, 0.0), r=0.06, h=0.055, segs=4)
    # iron cutwater / ram plates at the bow
    for side in (-1, 1):
        for zz in (0.35, -0.75, -1.85):
            xe = sk.hull_side_x(27.6 + (0.3 if zz < 0 else 0.0), zz, HL, HB, HF, TUMBLE)
            K["iron"].box((side * (xe * 0.62), 28.7 - 0.12 * zz, zz), (0.10, 1.25, 0.20), rot=(0.28, 0, side * 0.42))

    # 2. Iconic Coles rotating turret (hierarchical nodes kept for real-time aiming)
    turret_pivot = bpy.data.objects.new("Turret_Coles", None)
    bpy.context.collection.objects.link(turret_pivot)
    turret_pivot.parent = root
    turret_pivot.location = (0.0, 5.5, 1.85)

    turret_bm = _create_cylinder(3.45, 3.30, 2.35, segs=28)
    _new_mesh_obj("Turret_Armor", turret_bm, mat_turret, parent=turret_pivot, smooth=True, uv_scale=0.3)
    roof_bm = _create_cylinder(3.32, 2.95, 0.28, segs=28)
    _new_mesh_obj("Turret_Roof", roof_bm, mat_hull, parent=turret_pivot, location=(0, 0, 2.35), smooth=True, uv_scale=0.3)

    KT = {"iron": sk.Kit(0.3), "steel": sk.Kit(0.5), "brass": sk.Kit(0.6), "wood": sk.Kit(0.35)}
    # toothed roller race ring around the base on deck
    KT["steel"].band((0, 0, 0), (0, 0, 1), 3.42, 3.94, -0.03, 0.24, segs=28)
    for k in range(28):
        a = sk.TAU * k / 28.0
        KT["steel"].rivet((math.cos(a) * 3.76, math.sin(a) * 3.76, 0.24), (math.cos(a) * 0.25, math.sin(a) * 0.25, 1.0), r=0.07, h=0.055, segs=4)
    # armor plate hoops, vertical butt straps and rivet columns
    for z in (0.42, 0.94, 1.46, 1.98):
        r = 3.45 - 0.15 * (z / 2.35)
        KT["iron"].band((0, 0, 0), (0, 0, 1), r - 0.02, r + 0.045, z - 0.055, z + 0.055, segs=28)
    for k in range(24):
        a = sk.TAU * k / 24.0 + 0.13
        er = Vector((math.cos(a), math.sin(a), 0.0))
        et = Vector((-math.sin(a), math.cos(a), 0.0))
        KT["iron"].box_axes(er * 3.385 + Vector((0, 0, 1.20)), et, er, (0, 0, 1), (0.12, 0.06, 2.12))
        if k % 2 == 0:
            for z in (0.68, 1.20, 1.72):
                KT["steel"].rivet(er * 3.43 + Vector((0, 0, z)), er, r=0.062, h=0.048, segs=4)
    # roof rim, hatch, sighting cupola, ventilators, lifting rings
    KT["steel"].band((0, 0, 2.34), (0, 0, 1), 3.24, 3.37, 0.0, 0.12, segs=28)
    KT["steel"].lathe((0.55, -1.30, 2.62), (0, 0, 1), [(0.0, 0.60), (0.05, 0.64), (0.16, 0.60), (0.20, 0.46), (0.20, 0.0)], segs=12)
    KT["brass"].torus((0.55, -1.30, 2.93), (0, 0, 1), 0.17, 0.035, segs_major=10, segs_minor=4)
    for sx in (-1, 1):
        KT["steel"].box((0.55 + sx * 0.46, -1.62, 2.84), (0.14, 0.20, 0.10))
    KT["wood"].lathe((1.05, 0.45, 2.62), (0, 0, 1), [(0.0, 0.38), (0.30, 0.34), (0.42, 0.24), (0.44, 0.0)], segs=10)
    KT["steel"].box_axes((1.05, 0.45 + 0.32, 2.90), (1, 0, 0), (0, 1, 0), (0, 0, 1), (0.44, 0.10, 0.11))
    KT["steel"].lathe((-0.80, 0.15, 2.62), (0, 0, 1), [(0.0, 0.14), (0.42, 0.12), (0.48, 0.26), (0.56, 0.24), (0.60, 0.0)], segs=8)
    KT["steel"].lathe((-0.30, -1.55, 2.62), (0, 0, 1), [(0.0, 0.12), (0.30, 0.10), (0.35, 0.21), (0.42, 0.20), (0.45, 0.0)], segs=8)
    for k in range(4):
        a = sk.TAU * (k + 0.5) / 4.0
        er = Vector((math.cos(a), math.sin(a), 0.0))
        et = Vector((-math.sin(a), math.cos(a), 0.0))
        KT["brass"].torus(er * 2.58 + Vector((0, 0, 2.72)), et, 0.13, 0.035, segs_major=10, segs_minor=4)
    # armored gun-port housings, dark openings, lintels, sills, folded-up shutters
    for sx_ in (-1.0, 1.0):
        bx = sx_ * 0.86
        KT["iron"].box((bx, 3.22, 1.34), (1.36, 0.54, 1.08))
        KT["steel"].box((bx, 3.49, 1.34), (1.05, 0.05, 0.83))
        KT["steel"].box((bx, 3.52, 1.84), (1.30, 0.08, 0.10))
        KT["steel"].box((bx, 3.51, 0.86), (1.30, 0.06, 0.09))
        for dx in (-0.58, 0.0, 0.58):
            for dz in (-0.46, 0.46):
                KT["steel"].rivet((bx + dx, 3.495, 1.34 + dz), (0, 1, 0), r=0.058, h=0.05, segs=4)
        hinge = Vector((bx, 3.49, 1.89))
        ang = math.radians(116.0)
        lid_c = hinge + Vector((0.0, 0.42 * math.sin(ang), -0.42 * math.cos(ang)))
        KT["iron"].box(lid_c, (1.20, 0.10, 0.88), rot=(ang, 0.0, 0.0))
        KT["steel"].box(lid_c + Vector((0, -0.05 * math.sin(ang), 0.05 * math.cos(ang))), (1.02, 0.06, 0.70), rot=(ang, 0.0, 0.0))
        for dx in (-0.36, 0.36):
            KT["steel"].cyl(hinge + Vector((dx - 0.16, 0, 0)), hinge + Vector((dx + 0.16, 0, 0)), 0.075, 0.075, segs=8)
    _emit_kits(KT, {"iron": mat_turret, "steel": mat_steel, "brass": mat_brass, "wood": mat_deck}, turret_pivot, "Turret_Detail")

    # 2b. Main battery: two 12.5-inch 300-pdr Armstrong muzzle loaders (children of Guns_Elevation)
    guns_pivot = bpy.data.objects.new("Guns_Elevation", None)
    bpy.context.collection.objects.link(guns_pivot)
    guns_pivot.parent = turret_pivot
    guns_pivot.location = (0.0, 2.2, 1.35)
    for side_name, sx_ in [("Gun_L", -0.85), ("Gun_R", 0.85)]:
        kg = sk.Kit(0.6)
        sk.gun_barrel(kg, (0.0, -1.2, 0.0), (0.0, 1.0, 0.0), 4.55, 0.47, 0.31, "rml300", segs=18)
        kg.band((0.0, -1.2, 0.0), (0, 1, 0), 0.39, 0.52, 1.05, 1.24, segs=18)
        kg.emit(side_name, mat_steel, parent=guns_pivot, location=(sx_, 0.0, 0.0), smooth=True, uv_scale=0.6)

    # 3. Hexagonal armored conning tower + vision slits, roof, handrail, ladder
    conning_bm = _create_cylinder(1.55, 1.45, 2.3, segs=6)
    _new_mesh_obj("Conning_Tower", conning_bm, mat_turret, parent=root, location=(0.0, -3.5, 1.85), smooth=False, uv_scale=0.4)
    K["iron"].lathe((0.0, -3.5, 4.15), (0, 0, 1), [(0.0, 1.60), (0.06, 1.67), (0.20, 1.63), (0.26, 1.50), (0.26, 0.0)], segs=6)
    K["steel"].torus((0.0, -3.5, 4.64), (0, 0, 1), 1.26, 0.045, segs_major=12, segs_minor=4)
    for k in range(6):
        a = sk.TAU * k / 6.0 + 0.3
        K["steel"].cyl((math.cos(a) * 1.26, -3.5 + math.sin(a) * 1.26, 4.41), (math.cos(a) * 1.26, -3.5 + math.sin(a) * 1.26, 4.64), 0.035, 0.035, segs=5)
    for k in range(6):
        a = sk.TAU * (k + 0.5) / 6.0
        er = Vector((math.cos(a), math.sin(a), 0.0))
        et = Vector((-math.sin(a), math.cos(a), 0.0))
        c = Vector((0.0, -3.5, 3.57)) + er * 1.33
        K["steel"].box_axes(c, et, er, (0, 0, 1), (0.60, 0.12, 0.16))
        K["brass"].box_axes(c + er * 0.04 + Vector((0, 0, 0.16)), et, er, (0, 0, 1), (0.76, 0.18, 0.07))
    sk.ladder(K["steel"], (0.30, -4.88, 1.92), (0.30, -4.62, 4.42), width=0.50, rungs=7)
    K["steel"].cyl((0.62, -3.35, 4.41), (0.62, -3.35, 5.05), 0.055, 0.055, segs=6)
    K["steel"].sphere((0.62, -3.35, 5.08), 0.09, segs=6, rings=4)

    # 4. Ochre funnel with black top, hoops, steam pipe, whistle and guys (marker Smokestack_Tip kept)
    stack_bm = _create_cylinder(1.12, 1.02, 7.6, segs=20)
    _new_mesh_obj("Smokestack", stack_bm, mat_ochre, parent=root, location=(0.0, -8.5, 1.85), smooth=True, uv_scale=0.3)
    collar_bm = _create_cylinder(1.18, 1.18, 0.45, segs=20)
    _new_mesh_obj("Smokestack_Collar", collar_bm, mat_brass, parent=root, location=(0.0, -8.5, 9.2), smooth=True, uv_scale=0.5)
    tip = bpy.data.objects.new("Smokestack_Tip", None)
    bpy.context.collection.objects.link(tip)
    tip.parent = root
    tip.location = (0.0, -8.5, 9.6)

    def fr(z):
        return 1.12 - 0.10 * (z / 7.6)

    K["steel"].band((0, -8.5, 1.85), (0, 0, 1), 0.96, 1.30, 0.0, 0.55, segs=20)
    K["steel"].band((0, -8.5, 1.85), (0, 0, 1), fr(6.1) - 0.03, fr(6.3) + 0.05, 6.05, 7.35, segs=20)
    for z in (1.4, 2.7, 3.9, 5.0, 6.1):
        K["ochre"].band((0, -8.5, 1.85), (0, 0, 1), fr(z) - 0.02, fr(z) + 0.045, z - 0.06, z + 0.06, segs=20)
    for k in range(10):
        a = sk.TAU * k / 10.0 + 0.15
        er = Vector((math.cos(a), math.sin(a), 0.0))
        K["steel"].rivet(er * fr(5.0) + Vector((0, -8.5, 1.85 + 5.0)), er, r=0.06, h=0.05, segs=4)
        K["steel"].rivet(er * fr(2.7) + Vector((0, -8.5, 1.85 + 2.7)), er, r=0.06, h=0.05, segs=4)
    # steam pipe + whistle along the forward-starboard side of the funnel
    pa = Vector((0.70, -9.18, 1.92))
    pb = Vector((0.70, -9.18, 9.05))
    K["steel"].cyl(pa, pb, 0.075, 0.075, segs=7)
    K["steel"].tube([pb, pb + Vector((0, 0, 0.28)), pb + Vector((-0.05, 0.10, 0.46)), pb + Vector((-0.20, 0.22, 0.48))], 0.07, segs=7)
    K["brass"].cyl((0.70, -9.18, 9.10), (0.70, -9.18, 9.48), 0.045, 0.045, segs=6)
    K["brass"].sphere((0.70, -9.18, 9.52), 0.12, segs=8, rings=5, scale=(1.0, 1.0, 1.15))
    K["brass"].cyl((0.70, -9.18, 9.70), (0.70, -9.18, 9.86), 0.06, 0.035, segs=6)
    # four funnel guys to the deck
    for sx_, sy_ in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        top_p = Vector((sx_ * 0.74, -8.5 + sy_ * 0.74, 1.85 + 6.9))
        base_p = Vector((sx_ * 2.75, -8.5 + sy_ * 2.75, 1.94))
        K["rope"].rope(top_p, base_p, 0.026, segs=5)
        K["steel"].band(base_p - Vector((0, 0, 0.10)), (0, 0, 1), 0.03, 0.11, 0.0, 0.14, segs=8)
        K["rope"].torus(top_p, (sx_, sy_, 0), 1.14, 0.035, segs_major=18, segs_minor=4) if False else None



    # 5. Masts: fore mast with armored fighting top, main mast with open top and gaff
    for m_name, my, mh in [("Mast_Fore", 15.5, 22.0), ("Mast_Main", -15.5, 23.5)]:
        m_bm = _create_cylinder(0.32, 0.14, mh, segs=14)
        _new_mesh_obj(m_name, m_bm, mat_deck, parent=root, location=(0.0, my, 1.8), smooth=True, uv_scale=0.3)

    mast_specs = [
        ("fore", 15.5, 22.0, 0.54, 1.55, "armored", [(0.42, 6.1), (0.66, 4.5), (0.85, 3.1)]),
        ("main", -15.5, 23.5, 0.50, 1.62, "open", [(0.43, 6.3), (0.67, 4.9), (0.87, 3.4)]),
    ]
    for tag, my, mh, top_f, top_r, top_style, yards in mast_specs:
        base = 1.8
        top_z = base + mh * top_f
        # cap at main mast head and pole topmast + brass truck
        K["steel"].band((0, my, base), (0, 0, 1), 0.27, 0.38, mh - 0.18, mh + 0.14, segs=14)
        sk.mast_hoops(K, my, base, mh, (0.14, 0.27, top_f, 0.75), 0.32, 0.14, key="iron", extra=0.03, half_w=0.065)
        sk.mast_pole(K, my, base, mh, 0.32, 0.14, key="wood", bands=(0.18, 0.42, 0.68), truck=True)
        sk.fitting_top(K, my, top_z, 0.24, radius=top_r, style=top_style)
        # yards, furled sails, lifts, footropes and braces
        for k, (zf, hl) in enumerate(yards):
            zy = base + mh * zf
            ya = my + 0.36
            K["wood"].cyl((-hl, ya, zy), (0.0, ya, zy), 0.105, 0.145, segs=9)
            K["wood"].cyl((0.0, ya, zy), (hl, ya, zy), 0.145, 0.105, segs=9)
            K["steel"].band((0.0, ya, zy), (1, 0, 0), 0.12, 0.19, -0.20, 0.20, segs=10)
            for s in (-1, 1):
                K["steel"].band((0.0, ya, zy), (1, 0, 0), 0.08, 0.135, s * hl - 0.16, s * hl + 0.12, segs=8)
            if k < 2:
                sk.furled_sail(K["canvas"], K["rope"], 0.0, ya + 0.04, zy - 0.26, hl * 0.86, r=0.29 if k == 0 else 0.24, lobes=6, gaskets=7)
            else:
                sk.furled_sail(K["canvas"], K["rope"], 0.0, ya + 0.04, zy - 0.20, hl * 0.84, r=0.18, lobes=4, gaskets=5)
            tgt_y = -15.5 if tag == "fore" else 15.5
            tgt_z = (1.8 + 23.5 * 0.50) if tag == "fore" else (1.8 + 22.0 * 0.54)
            sk.rig_yard(K, my, zy, hl, lift_h=2.2, braces=[(-1, (-0.52, tgt_y, tgt_z)), (1, (0.52, tgt_y, tgt_z))],
                        yard_y=0.36, foot_sag=0.42)
        # topmast shrouds with a few ratlines down to the fighting top rim
        for side in (-1, 1):
            for j, dy in enumerate((-0.42, 0.0, 0.42)):
                a = Vector((side * 0.10, my + dy * 0.25, base + mh + 1.9))
                b = Vector((side * (top_r - 0.16), my + dy, top_z + (0.68 if top_style == "armored" else 0.92)))
                K["rope"].cyl(a, b, 0.024, 0.024, segs=4)
            for h in range(4):
                zz = base + mh + 0.35 + h * 0.42
                t = (zz - (base + mh + 1.9)) / (top_z + 0.85 - (base + mh + 1.9))
                p0 = Vector((side * (0.10 + (top_r - 0.26) * t), my, zz))
                K["rope"].cyl(p0 + Vector((0, -0.28, 0)), p0 + Vector((0, 0.28, 0)), 0.014, 0.014, segs=4)
        # side shrouds, channels, chainplates, deadeyes and ratlines
        sk.add_shroud_set(K, 1, my, top_z - 0.30, top_y_half=0.62, top_x=0.44, edge_fn=edge, n=3, channel_half=1.52,
                          rat_step=0.62, rat_min_dz=1.0, shroud_r=0.032, rat_r=0.019, chain_drop=0.82)
        sk.add_shroud_set(K, -1, my, top_z - 0.30, top_y_half=0.62, top_x=0.44, edge_fn=edge, n=3, channel_half=1.52,
                          rat_step=0.62, rat_min_dz=1.0, shroud_r=0.032, rat_r=0.019, chain_drop=0.82)

    fore_my, main_my = 15.5, -15.5
    # standing rigging: stays, backstays and spring stays
    sk.add_stay(K["rope"], (0, fore_my, 1.8 + 20.6), (0, 28.9, 2.72), sag=0.32, r=0.045, n=12)
    sk.add_stay(K["rope"], (0, fore_my, 1.8 + 24.6), (0, 29.5, 2.50), sag=0.22, r=0.036, n=10)
    sk.add_stay(K["rope"], (0, fore_my, 1.8 + 26.6), (0, 27.9, 2.82), sag=0.16, r=0.030, n=9)
    sk.add_stay(K["rope"], (0, main_my, 1.8 + 21.8), (0, fore_my + 0.25, 1.8 + 3.2), sag=0.42, r=0.044, n=14)
    sk.add_stay(K["rope"], (0, main_my, 1.8 + 26.4), (0, fore_my + 0.05, 1.8 + 13.9), sag=0.25, r=0.033, n=10)
    for side in (-1, 1):
        # fore backstays to poop/deck quarter, main backstays to stern quarter
        ex1, ez1 = edge(-13.4)
        K["rope"].cyl((side * 0.12, fore_my, 1.8 + 20.4), (side * (ex1 - 0.25), -13.4, ez1 + 0.35), 0.030, 0.030, segs=5)
        ex2, ez2 = edge(-11.9)
        K["rope"].cyl((side * 0.10, fore_my, 1.8 + 24.4), (side * (ex2 - 0.32), -11.9, ez2 + 0.30), 0.026, 0.026, segs=5)
        K["rope"].cyl((side * 0.12, main_my, 1.8 + 21.9), (side * 3.15, -27.0, 2.95), 0.032, 0.032, segs=5)
        K["rope"].cyl((side * 0.10, main_my, 1.8 + 26.2), (side * 2.25, -27.25, 2.90), 0.026, 0.026, segs=5)
        # preventer / bowline leads from fore lower yard arms to forecastle deck
        K["rope"].cyl((side * 5.85, fore_my + 0.36, 1.8 + 22.0 * 0.42), (side * 0.45, 23.0, 2.70), 0.026, 0.026, segs=4)
    # main gaff with furled gaff sail and peak halyard
    gaff_a = Vector((0.0, main_my - 0.15, 1.8 + 23.5 * 0.70))
    gaff_b = Vector((0.0, main_my - 6.3, 1.8 + 23.5 * 0.70 - 1.55))
    K["wood"].cyl(gaff_a, gaff_b, 0.115, 0.075, segs=9)
    K["steel"].band(gaff_a, (gaff_b - gaff_a).normalized(), 0.09, 0.155, -0.12, 0.12, segs=9)
    K["rope"].cyl(gaff_b, (0.0, main_my - 0.05, 1.8 + 23.5 + 2.9), 0.026, 0.026, segs=5)
    gm = gaff_a.lerp(gaff_b, 0.58)
    K["canvas"].tube([gaff_a + Vector((0, -0.4, -0.30)), gm + Vector((0, 0, -0.32)), gaff_b + Vector((0, 0.4, -0.30))], 0.23, segs=8,
                     radii=[0.19, 0.28, 0.17])
    for f in (0.22, 0.46, 0.70, 0.90):
        gc = gaff_a.lerp(gaff_b, f) + Vector((0, 0, -0.28))
        gd = (gaff_b - gaff_a).normalized()
        K["rope"].torus(gc, gd, 0.255, 0.030, segs_major=8, segs_minor=4)

    # 6. Deck furniture: capstan, hatches, skylights, cowl ventilators, bollards, ladders
    sk.capstan(K["wood"], K["steel"], (0.0, 10.65, DZ), r=0.44, h=1.12, bars=6, bar_len=1.05)
    sk.grating_hatch(K["wood"], K["wood"], K["steel"], (0.0, 13.55, DZ), 1.12, 1.25, h=0.22)
    sk.hatch(K["steel"], K["wood"], K["steel"], (1.95, -6.15, DZ), 1.05, 1.30, h=0.22, battens=4, hinges_side=1)
    sk.hatch(K["steel"], K["wood"], K["steel"], (-1.95, -6.15, DZ), 1.05, 1.30, h=0.22, battens=4, hinges_side=1)
    sk.skylight(K["wood"], K["glass"], K["steel"], (0.0, -20.45, FZ + 0.015), 1.95, 2.75, h=0.22, roof_h=0.33, panes=3)
    sk.hatch(K["steel"], K["wood"], K["steel"], (0.0, -24.45, FZ + 0.015), 1.25, 1.45, h=0.22, battens=4, hinges_side=-1)
    sk.hatch(K["steel"], K["wood"], K["steel"], (0.0, 22.25, FZ + 0.015), 0.98, 1.55, h=0.20, battens=3, hinges_side=1)
    for sx_ in (-1, 1):
        sk.cowl_vent(K["white"], (sx_ * 1.72, -6.25, DZ), height=1.42, r=0.21, face=(sx_ * 1.0, 0.25, 1.0), bend=0.48, trim=K["steel"])
        sk.cowl_vent(K["white"], (sx_ * 1.55, -22.9, FZ + 0.015), height=1.30, r=0.19, face=(sx_ * 1.0, 0.35, 1.0), bend=0.44, trim=K["steel"])
        sk.bollard_pair(K["steel"], (sx_ * 1.05, 23.1, FZ + 0.015), axis=(0, 1, 0), spacing=0.52, r=0.135, h=0.40)
        sk.bollard_pair(K["steel"], (sx_ * 1.25, -25.7, FZ + 0.015), axis=(0, 1, 0), spacing=0.52, r=0.135, h=0.40)
        sk.bollard_pair(K["steel"], (sx_ * 4.05, -0.8, DZ), axis=(0, 1, 0), spacing=0.52, r=0.13, h=0.38)
    sk.bollard_pair(K["steel"], (0.0, 24.85, FZ + 0.015), axis=(1, 0, 0), spacing=0.58, r=0.14, h=0.40)
    sk.bollard_pair(K["steel"], (0.0, -26.25, FZ + 0.015), axis=(1, 0, 0), spacing=0.58, r=0.14, h=0.40)
    # forecastle and poop access steps
    for k in range(3):
        K["wood"].box((0.0, 17.85 + k * 0.26, DZ + 0.11 + k * 0.22), (1.25, 0.30, 0.20))
        K["steel"].box((0.0, 17.73 + k * 0.26, DZ + 0.22 + k * 0.22), (1.30, 0.05, 0.045))
    sk.ladder(K["steel"], (1.22, -16.55, DZ), (1.22, -17.20, FZ + 0.02), width=0.54, rungs=3, side_axis=(1, 0, 0))
    # ship's bell on forecastle and a pair of lifebuoys on the poop rail
    K["brass"].lathe((-0.85, 21.55, FZ + 0.78), (0, 0, 1), [(0.0, 0.20), (0.10, 0.17), (0.26, 0.12), (0.34, 0.13), (0.36, 0.0)], segs=10)
    K["steel"].cyl((-0.85, 21.50, FZ + 0.02), (-0.85, 21.55, FZ + 0.80), 0.055, 0.045, segs=6)
    for side in (-1, 1):
        K["white"].torus((side * (pw(-19.2) - 0.10), -19.2, FZ + 0.50), (1, 0, 0), 0.31, 0.075, segs_major=12, segs_minor=5)
        K["rope"].torus((side * (pw(-19.2) - 0.10), -19.2, FZ + 0.50), (1, 0, 0), 0.31, 0.04, segs_major=12, segs_minor=4)

    # deck-edge stanchion rails (gaps left at ships' boats, gangways and ladders)
    def rail_side(side, ys, zbase, xfn, height=0.86, mid=True, step=1.75, finial=False):
        pts = []
        n = max(1, int(round((ys[-1] - ys[0]) / step)))
        for i in range(n + 1):
            yy = ys[0] + (ys[-1] - ys[0]) * i / n
            pts.append((side * xfn(yy), yy, zbase))
        sk.stanchion_rail(K["steel"], K["rope"], pts, height=height, mid_rail=mid, finial=finial)

    for side in (-1, 1):
        # forecastle & poop deck rails follow the lofted edges (white-painted iron)
        rail_side(side, [19.15, 27.05], FZ + 0.01, lambda y: fcw(y) - 0.09, height=0.84, step=1.55)
        rail_side(side, [-27.15, -17.55], FZ + 0.01, lambda y: pw(y) - 0.09, height=0.84, step=1.55)
        # main deck rails, leaving the boat/davit bay and access clear
        for ya, yb in [(-7.50, 8.40), (10.05, 13.70), (17.25, 17.75)]:
            rail_side(side, [ya, yb], DZ, lambda y: DW(y) - 0.10, height=0.82, step=1.75)
    # bow and stern rails across the centreline
    sk.stanchion_rail(K["steel"], K["rope"], [(-fcw(27.05) + 0.09, 27.05, FZ + 0.01), (0.0, 27.32, FZ + 0.01), (fcw(27.05) - 0.09, 27.05, FZ + 0.01)], height=0.86, mid_rail=True)
    sk.stanchion_rail(K["steel"], K["rope"], [(-pw(-27.15) + 0.09, -27.15, FZ + 0.01), (-0.8, -27.38, FZ + 0.01)], height=0.86, mid_rail=True)
    sk.stanchion_rail(K["steel"], K["rope"], [(0.8, -27.38, FZ + 0.01), (pw(-27.15) - 0.09, -27.15, FZ + 0.01)], height=0.86, mid_rail=True)

    # 7. Ship's boats hung from iron davits with falls
    for side, tag in ((1, "Stbd"), (-1, "Port")):
        bc = Vector((side * 3.40, -10.90, 2.46))
        sk.boat(K["white"], K["wood"], bc, 5.30, 1.62, 0.64, rot_z=0.0, thwarts=4, oars=2)
        K["wood"].box(bc + Vector((0, 0.0, 0.10)), (0.16, 4.25, 0.05))
        for yy in (-8.55, -13.25):
            tip = sk.davit(K["steel"], (side * 3.95, yy, DZ), side, height=2.12, outreach=0.74, r=0.065)
            K["steel"].box((side * 3.95, yy, DZ + 0.02), (0.34, 0.34, 0.06))
            # falls from davit sheave to the boat's gunwale chocks
            for dx in (-0.10, 0.10):
                K["rope"].cyl(tip + Vector((dx, 0, -0.06)), Vector((side * 4.10 + dx, yy, 2.70)), 0.026, 0.026, segs=5)
            K["wood"].box((side * 4.06, yy + 0.5 * (1 if yy > -10.9 else -1), 2.68), (0.10, 0.24, 0.12))

    # 8. Anchors on iron catheads at the bow with cable and deck chain
    for side in (-1, 1):
        y_a = 25.25
        cat_a = Vector((side * (fcw(y_a) - 0.10), y_a, FZ + 0.16))
        cat_b = Vector((side * 2.75, y_a + 0.35, FZ + 0.24))
        K["wood"].cyl(cat_a, cat_b, 0.135, 0.10, segs=9)
        K["steel"].band(cat_b, (cat_b - cat_a).normalized(), 0.085, 0.155, -0.12, 0.16, segs=9)
        top = Vector((side * 2.42, y_a + 0.32, FZ + 0.02))
        sk.anchor(K["iron"], K["wood"], top, scale=0.86, side=side, flip=1)
        K["rope"].cyl(cat_b + Vector((0, 0, -0.04)), top + Vector((0, 0, 0.15)), 0.04, 0.04, segs=6)
        # hawse pipe lip on the hull side
        hx = sk.hull_side_x(y_a, 2.10, HL, HB, HF, TUMBLE)
        K["steel"].torus((side * (hx + 0.02), y_a + 0.1, 2.10), (side, 0, 0), 0.24, 0.065, segs_major=12, segs_minor=5)
        K["steel"].lathe((side * (hx - 0.04), y_a + 0.1, 2.10), (side, 0, 0), [(0.0, 0.20), (0.03, 0.20), (0.03, 0.0)], segs=12)
        # chain lying from hawse to the forecastle bitts
        sk.chain_run(K["steel"], [Vector((side * 2.05, y_a - 0.35, 2.44)), Vector((side * 1.25, 24.5, 2.68)),
                                  Vector((side * 0.80, 23.8, 2.69)), Vector((side * 0.95, 23.15, 2.70))],
                     r=0.040, link_r=0.080, every=0.46)

    # 9. Emit hull/superstructure detail kits grouped by material
    # Stern frame under the counter: shaft boss, A-frame struts, heel shoe, rudder bearing girder
    _hs_gear = _stern_gear(K["steel"], -29.7, 4.2, -2.25, 1.25, 0.34, 1.9, 1.674, stock_r=0.15, strut_r=0.12, half_beam=5.35)
    _emit_kits(K, mat_map, root, "Huascar_Detail")

    # 10. Stern lanterns, staff and white masthead pennant staff
    for side in (-1, 1):
        px = side * (pw(-27.25) - 0.18)
        K2 = {"steel": sk.Kit(0.5), "glass": sk.Kit(0.6), "brass": sk.Kit(0.6)}
        K2["steel"].tube([(px, -27.25, FZ + 0.72), (px + side * 0.18, -27.30, FZ + 1.25), (px + side * 0.30, -27.32, FZ + 1.55)], 0.045, segs=6)
        sk.lantern(K2["steel"], K2["glass"], (px + side * 0.30, -27.32, FZ + 1.68), s=1.15)
        _emit_kits(K2, {"steel": mat_steel, "glass": mat_glass, "brass": mat_brass}, root, f"Huascar_SternLantern_{'S' if side > 0 else 'P'}", uv_scale=0.5)

    # 11. Rudder & propeller nodes (shaft axis Y for the propeller spin); screw hub sits in the transom,
    # rudder hangs behind the screw on its own stock so both stay visible under the stern
    _, _ry, _rt, _rb, _rst = _hs_gear
    rudder_bm = _rudder_mesh(1.9, _rt, _rb, 0.22, 0.15, _rst, (_rt + _rb) * 0.5)
    _new_mesh_obj("Rudder", rudder_bm, mat_hull, parent=root, location=(0.0, _ry, (_rt + _rb) * 0.5), smooth=False, uv_scale=0.5)
    _propeller("Propeller", mat_brass, root, (0.0, -30.225, -2.25), hub_len=1.25, hub_r=0.34, blade_len=1.45, blade_w=0.78, blades=4)

    # 12. Animated Peruvian flag at the stern staff
    pole_bm = _create_cylinder(0.08, 0.05, 6.35, segs=8)
    _new_mesh_obj("Flag_Mast", pole_bm, mat_deck, parent=root, location=(0.0, -28.5, 2.15), smooth=True, uv_scale=0.5)
    _create_animated_flag("Flag_Peru", mat_flag, root, location=(0.0, -28.55, 7.2), width=3.6, height=2.2)

    # Deck-edge railings (detail improvement)
    _add_deck_railing(root, mat_steel, 1.95, 4.4, -18.0, 18.0)

    out_path = os.path.join(OUT_DIR, "huascar.glb")
    pbr.export_glb(out_path, export_animations=True, anim_mode="NLA_TRACKS")
    print(f"Exported Huascar -> {out_path}")



def _spanker_sail(kit, tack, clew, throat, peak, belly=0.55, thick=0.065, nu=9, nv=6):
    """Thick billowing fore-and-aft spanker between boom, gaff and mast."""
    tack, clew, throat, peak = Vector(tack), Vector(clew), Vector(throat), Vector(peak)
    A, B = [], []
    for i in range(nu + 1):
        u = i / nu
        ca, cb = [], []
        for j in range(nv + 1):
            v = j / nv
            foot = tack.lerp(clew, u)
            head = throat.lerp(peak, u * 0.94 + 0.03)
            p = foot.lerp(head, v)
            p.x += belly * (math.sin(math.pi * u) ** 0.9) * (math.sin(math.pi * v) ** 0.75) + 0.10 * u * v
            ca.append(kit.bm.verts.new(p + Vector((thick * 0.5, 0, 0))))
            cb.append(kit.bm.verts.new(p - Vector((thick * 0.5, 0, 0))))
        A.append(ca)
        B.append(cb)
    for i in range(nu):
        for j in range(nv):
            kit._face((A[i][j], A[i + 1][j], A[i + 1][j + 1], A[i][j + 1]))
            kit._face((B[i][j], B[i][j + 1], B[i + 1][j + 1], B[i + 1][j]))
    for i in range(nu):
        kit._face((A[i][0], B[i][0], B[i + 1][0], A[i + 1][0]))
        kit._face((A[i][nv], A[i + 1][nv], B[i + 1][nv], B[i][nv]))
    for j in range(nv):
        kit._face((A[0][j], A[0][j + 1], B[0][j + 1], B[0][j]))
        kit._face((A[nu][j], B[nu][j], B[nu][j + 1], A[nu][j + 1]))
    kit.ops += 1
    return [tack, clew, throat, peak]


def build_esmeralda():
    """Wooden steam corvette Esmeralda (1879): black hull, white gunport band, copper sheathing."""
    pbr.clear_scene()
    mat_hull = pbr.get_pbr_material("Esmeralda_Wood_Hull", "weathered_wood_hull", 256)
    mat_copper = pbr.get_pbr_material("Esmeralda_Copper", "copper_hull", 256)
    mat_deck = pbr.get_pbr_material("Esmeralda_Deck", "wood_deck", 256)
    mat_brass = pbr.get_pbr_material("Esmeralda_Brass", "brass_cannon", 256)
    mat_steel = pbr.get_pbr_material("Esmeralda_Steel", "dark_steel", 256)
    mat_sail = pbr.get_pbr_material("Esmeralda_Sail", "canvas_sail", 256)
    mat_flag = pbr.get_pbr_material("Esmeralda_Flag_Chile", "flag_chile", 256)
    mat_white = pbr.get_pbr_material("Esmeralda_White_Paint", "painted_white", 128)
    mat_ochre = pbr.get_pbr_material("Esmeralda_Ochre", "ochre_paint", 128)
    mat_rope = pbr.get_pbr_material("Esmeralda_Tarred_Rope", "tarred_rope", 128)
    mat_glass = pbr.get_pbr_material("Esmeralda_Glass", "glass_pane", 128)

    root = bpy.data.objects.new("Esmeralda_Root", None)
    bpy.context.collection.objects.link(root)

    K = {
        "hull": sk.Kit(0.28), "steel": sk.Kit(0.5), "brass": sk.Kit(0.55), "wood": sk.Kit(0.32),
        "white": sk.Kit(0.38), "ochre": sk.Kit(0.38), "rope": sk.Kit(0.8), "glass": sk.Kit(0.6),
        "canvas": sk.Kit(0.3), "copper": sk.Kit(0.3),
    }
    mat_map = {
        "hull": mat_hull, "steel": mat_steel, "brass": mat_brass, "wood": mat_deck, "white": mat_white,
        "ochre": mat_ochre, "rope": mat_rope, "glass": mat_glass, "canvas": mat_sail, "copper": mat_copper,
    }

    HL, HB, HF, TUMBLE = 61.0, 9.4, 2.85, 0.95
    SL, SB, SFB, STUM = 54.0, 9.56, 2.60, 0.96       # white gunport band shell
    DL, DB = 60.0, 8.8
    DZ = 2.92

    def dz(y):
        return DZ + sk.hull_sheer(y, DL, 0.85, 0.65)

    def DW(y):
        return DB * 0.5 * sk.hull_w(y, DL)

    def hull_x(y, z):
        return sk.hull_side_x(y, z, HL, HB, HF, TUMBLE)

    def edge(y):
        # channels sit on the hull top just outboard of the deck edge
        return (max(hull_x(y, 2.82) - 0.12, 0.25), DZ)

    def hframe(side_, y, z, L=SL, B=SB, FB=SFB, T=STUM):
        dy = 0.10
        ye = L * 0.5 - 0.3
        ya, yb = max(y - dy, -ye), min(y + dy, ye)
        X = sk.hull_side_x(y, z, L, B, FB, T)
        slope = (sk.hull_side_x(yb, z, L, B, FB, T) - sk.hull_side_x(ya, z, L, B, FB, T)) / max(yb - ya, 1e-3)
        pos = Vector((side_ * X, y, z))
        nrm = Vector((side_, -slope, 0.0)).normalized()
        tan = Vector((side_ * slope, 1.0, 0.0)).normalized()
        return pos, nrm, tan

    # 1. Hull, coppered bottom, white gunport band, full-length planked deck
    hull_bm = _create_hull_mesh(length=HL, beam=HB, draft=3.8, freeboard=HF, ram_prow=0.0, tumblehome=TUMBLE)
    _new_mesh_obj("Esmeralda_Hull", hull_bm, mat_hull, parent=root, smooth=True, uv_scale=0.14)
    stripe_bm = _create_hull_mesh(length=SL, beam=SB, draft=-1.1, freeboard=SFB, ram_prow=0.0, tumblehome=STUM)
    _new_mesh_obj("Esmeralda_Stripe", stripe_bm, mat_white, parent=root, smooth=True, uv_scale=0.22)
    copper_bm = _create_hull_mesh(length=HL - 2.0, beam=HB - 0.28, draft=3.85, freeboard=0.22, ram_prow=0.0, tumblehome=1.0)
    _new_mesh_obj("Esmeralda_Copper", copper_bm, mat_copper, parent=root, smooth=True, uv_scale=0.22)
    deck_bm = _create_hull_mesh(length=DL, beam=DB, draft=0.05, freeboard=0.18, ram_prow=0.0, tumblehome=1.0)
    _new_mesh_obj("Esmeralda_Deck", deck_bm, mat_deck, parent=root, location=(0.0, 0.0, 2.74), smooth=False, uv_scale=0.24)

    # 1b. Hull planking/shine details: wales, copper rivet lines, bow & stern scroll work, taffrail
    for side in (-1, 1):
        # heavy black wale under the gunport band and a second above it (follows the hull)
        for zc, hw, th in ((2.63, 0.075, 0.055), (2.80, 0.060, 0.050), (0.34, 0.060, 0.055)):
            secs = []
            for yy in sk.yrange(-27.0, 27.0, 0.9):
                x0 = hull_x(yy, zc - hw) if zc > 1.0 else sk.hull_side_x(yy, zc - hw, HL, HB, 0.22, 1.0)
                x1 = hull_x(yy, zc + hw) if zc > 1.0 else sk.hull_side_x(yy, zc + hw, HL, HB, 0.22, 1.0)
                secs.append([(side * (x0 - 0.04), yy, zc - hw), (side * (x0 + th), yy, zc - hw),
                             (side * (x1 + th), yy, zc + hw), (side * (x1 - 0.04), yy, zc + hw)])
            K["wood" if zc > 1.0 else "copper"].sweep(secs, closed=True, cap_ends=True)
        # copper sheathing rivet rows (small, catch the light along the bilge)
        for zz in (0.10, 0.48, 0.86):
            for yy in sk.yrange(-26.5, 26.0, 1.15):
                x = sk.hull_side_x(yy, zz, HL - 2.0, HB - 0.28, 0.22, 1.0)
                if x > 0.3:
                    K["copper"].rivet((side * (x - 0.012), yy, zz), (side, 0.0, 0.08), r=0.050, h=0.040, segs=4)
        # gilded scroll lines along the bow (stem cheeks)
        for zz0, off in ((2.62, 0.0), (2.42, 0.06)):
            pts = []
            for i in range(9):
                t = i / 8.0
                yy = 26.9 + t * 3.2
                zz = zz0 + 0.55 * math.sin(t * math.pi * 0.62) + off
                xx = sk.hull_side_x(min(yy, 30.2), zz, HL, HB, HF, TUMBLE)
                pts.append((side * (xx + 0.06), yy, zz))
            K["brass"].tube(pts, 0.050, segs=6)
            K["brass"].sphere(pts[-1], 0.095, segs=7, rings=4)
            # curlicue at the bow
            K["brass"].torus((pts[3][0] + side * 0.02, pts[3][1], pts[3][2] - 0.16), (side, 0, 0), 0.14, 0.036, segs_major=10, segs_minor=4)
        # stern quarter scrolls
        for k in range(3):
            yy0 = -29.1 - k * 0.35
            xx0 = hull_x(yy0, 3.05 - k * 0.17) + 0.05
            K["brass"].torus((side * xx0, yy0, 3.05 - k * 0.17), (side, 0.25, 0), 0.12, 0.032, segs_major=10, segs_minor=4)

    # 2. Ornate stern gallery, quarter galleries and gilt ornament (Victorian wooden corvette)
    K["white"].box((0.0, -30.72, 2.55), (3.30, 0.56, 1.72))
    K["white"].box((0.0, -30.86, 3.47), (3.62, 0.86, 0.14))
    K["white"].box((0.0, -30.88, 1.64), (3.46, 0.78, 0.16))
    # supporting scroll brackets under the counter
    for xx in (-1.30, -0.65, 0.0, 0.65, 1.30):
        K["white"].box((xx, -30.60, 1.32), (0.22, 0.65, 0.42), rot=(0.30, 0, 0))
    # gilded cornice mouldings and belt courses on the transom
    for zz, sx_, sy_ in ((3.38, 3.48, 0.08), (2.44, 3.40, 0.09), (1.76, 3.36, 0.08)):
        K["brass"].box((0.0, -31.015, zz), (sx_, sy_, 0.075))
    K["brass"].box((0.0, -31.02, 3.56), (3.66, 0.12, 0.075))
    # two rows of gallery windows with brass frames, glazing bars and sills
    for xx in (-1.08, -0.36, 0.36, 1.08):
        for zc, ww, hh in ((2.88, 0.44, 0.74), (2.08, 0.40, 0.54)):
            K["brass"].box((xx, -30.995, zc), (ww + 0.14, 0.035, hh + 0.14))
            K["glass"].box((xx, -31.018, zc), (ww, 0.03, hh))
            K["brass"].box((xx, -31.040, zc), (0.028, 0.035, hh))
            K["brass"].box((xx, -31.040, zc + 0.08), (ww, 0.035, 0.028))
            K["brass"].box((xx, -31.010, zc - hh * 0.5 - 0.10), (ww + 0.22, 0.09, 0.055))
            K["brass"].box((xx, -31.010, zc + hh * 0.5 + 0.10), (ww + 0.18, 0.07, 0.050))
    # central gilt crest: oval shield, laurel wreath, scrolls and naval crown
    K["brass"].sphere((0.0, -31.05, 3.12), 0.28, segs=10, rings=6, scale=(0.72, 0.26, 1.0))
    K["brass"].torus((0.0, -31.04, 3.13), (0, 1, 0), 0.30, 0.050, segs_major=16, segs_minor=5)
    for s in (-1, 1):
        K["brass"].tube([(s * 0.22, -31.06, 3.34), (s * 0.46, -31.07, 3.48), (s * 0.72, -31.06, 3.42), (s * 0.76, -31.05, 3.28), (s * 0.62, -31.05, 3.26)], 0.045, segs=6)
        K["brass"].sphere((s * 0.62, -31.06, 3.52), 0.09, segs=7, rings=4)
    K["brass"].torus((0.0, -31.05, 3.63), (0, 1, 0), 0.16, 0.040, segs_major=12, segs_minor=4)
    K["brass"].cyl((-0.13, -31.05, 3.45), (0.13, -31.05, 3.45), 0.035, 0.035, segs=6)
    # quarter galleries with windows and gold trim, port and starboard
    for side in (-1, 1):
        yq = -27.35
        xh = hull_x(yq, 2.95)
        K["white"].box((side * (xh + 0.10), yq, 2.92), (0.46, 1.72, 1.16))
        K["white"].box((side * (xh + 0.15), yq, 3.55), (0.64, 1.92, 0.12))
        K["brass"].box((side * (xh + 0.16), yq, 2.36), (0.58, 1.84, 0.07))
        K["brass"].box((side * (xh + 0.34), yq, 3.47), (0.05, 1.80, 0.06))
        for yy in (-27.85, -26.85):
            K["brass"].box((side * (xh + 0.335), yy, 3.01), (0.035, 0.52, 0.66))
            K["glass"].box((side * (xh + 0.358), yy, 3.01), (0.035, 0.38, 0.52))
            K["brass"].box((side * (xh + 0.382), yy, 3.01), (0.030, 0.025, 0.52))
            K["brass"].box((side * (xh + 0.382), yy, 3.08), (0.030, 0.38, 0.025))
        K["brass"].sphere((side * (xh + 0.28), yq, 3.68), 0.10, segs=7, rings=4)
        # gilt quarter badge / scroll on the hull just forward of the gallery
        K["brass"].torus((side * (hull_x(-25.8, 2.95) + 0.05), -25.8, 2.92), (side, 0.3, 0), 0.22, 0.045, segs_major=12, segs_minor=4)
        K["brass"].sphere((side * (hull_x(-25.8, 2.95) + 0.07), -25.8, 2.92), 0.11, segs=7, rings=4)

    # 3. Gilded figurehead, scroll knee and head rails under the bowsprit
    sk.figurehead(K["brass"], hip=(0.0, 30.16, 2.35), stem_return=(0.0, 29.78, 1.85), scale=0.90)
    for side in (-1, 1):
        # triple curved head rails from the bow to the bowsprit
        for k, (za, lift) in enumerate(((2.98, 0.62), (3.16, 0.50), (3.34, 0.38))):
            pts = []
            for i in range(8):
                t = i / 7.0
                yy = 28.25 + 1.85 * t
                xx = side * ((1.22 - 0.18 * k) * (1.0 - t) ** 1.15 + 0.13 * t + 0.10 * math.sin(math.pi * t))
                zz = za + lift * (t ** 1.2) + 0.10 * math.sin(math.pi * t)
                pts.append((xx, yy, zz))
            K["white"].tube(pts, 0.052, segs=6)
            K["brass"].sphere(pts[-1], 0.085, segs=6, rings=4)
        for f in (0.12, 0.42, 0.72):
            K["white"].cyl((side * 1.12 * (1 - f), 28.25 + 1.85 * f, 2.90 + 0.30 * f), (side * 1.08 * (1 - f), 28.25 + 1.85 * f, 3.34 + 0.38 * f), 0.038, 0.032, segs=5)
        # gilded stem cheeks
        K["brass"].tube([(side * 0.20, 30.30, 1.92), (side * 0.34, 30.42, 2.45), (side * 0.26, 30.38, 2.95), (side * 0.12, 30.24, 3.28)], 0.070, segs=7,
                        radii=[0.10, 0.085, 0.07, 0.05])

    # 4. Long bowsprit, jibboom, dolphin striker and bowsprit fittings
    BOW_ANG = -math.pi * 0.39
    bow_base = Vector((0.0, 28.55, 3.08))
    d_bow = Vector((0.0, -math.sin(BOW_ANG), math.cos(BOW_ANG)))        # (0, .941, .338)
    bow_len = 12.2
    bow_tip = bow_base + d_bow * bow_len
    bow_bm = _create_cylinder(0.25, 0.10, bow_len, segs=14)
    bmesh.ops.rotate(bow_bm, verts=bow_bm.verts[:], matrix=Euler((BOW_ANG, 0, 0)).to_matrix())
    _new_mesh_obj("Esmeralda_Bowsprit", bow_bm, mat_ochre, parent=root, location=tuple(bow_base), smooth=True, uv_scale=0.4)
    d_jib = Vector((0.0, 0.968, 0.251))
    jib_a = bow_tip - d_jib * 1.1
    jib_b = bow_tip + d_jib * 5.7
    K["ochre"].cyl(jib_a, jib_b, 0.115, 0.065, segs=10)
    K["steel"].band(jib_a, d_jib, 0.085, 0.16, -0.18, 0.18, segs=10)
    K["steel"].band(jib_b, d_jib, 0.045, 0.10, -0.14, 0.14, segs=8)
    K["brass"].sphere(jib_b + d_jib * 0.12, 0.105, segs=8, rings=5)
    # iron bands and bees around the bowsprit
    for hh, rr in ((1.8, 0.275), (4.4, 0.245), (7.0, 0.21), (9.6, 0.175)):
        q = bow_base + d_bow * hh
        K["steel"].band(q, d_bow, rr - 0.05, rr + 0.035, -0.10, 0.10, segs=12)
    # bowsprit bees / saddle under the jibboom heel
    q_bees = bow_base + d_bow * 11.2
    K["wood"].box_axes(q_bees + Vector((0, 0, -0.05)), (1, 0, 0), d_bow, Vector((0, -d_bow.z, d_bow.y)), (1.15, 0.95, 0.22))
    for s in (-1, 1):
        K["wood"].box((s * 0.50, q_bees.y, q_bees.z - 0.05), (0.10, 0.85, 0.30))
    # dolphin striker (martingale) with spreader and stays
    q_mart = bow_base + d_bow * 8.9
    mart_tip = Vector((0.0, q_mart.y + 0.55, q_mart.z - 3.75))
    K["steel"].cyl(q_mart, mart_tip, 0.075, 0.055, segs=8)
    K["wood"].box((0.0, mart_tip.y, mart_tip.z + 0.15), (1.25, 0.11, 0.11))
    K["brass"].sphere(mart_tip, 0.10, segs=7, rings=4)
    for s in (-1, 1):
        K["rope"].cyl((s * 0.58, mart_tip.y, mart_tip.z + 0.15), jib_b, 0.026, 0.026, segs=5)
        K["rope"].cyl((s * 0.58, mart_tip.y, mart_tip.z + 0.15), Vector((s * 0.25, q_bees.y + 0.1, q_bees.z + 0.2)), 0.024, 0.024, segs=5)
    K["rope"].cyl(mart_tip, jib_a + d_jib * 1.2, 0.028, 0.028, segs=5)
    # bobstay and bowsprit shrouds down to the cutwater
    K["rope"].cyl(bow_base + d_bow * 9.5 + Vector((0, 0, -0.18)), (0.0, 29.9, 1.55), 0.045, 0.045, segs=6)
    for s in (-1, 1):
        K["rope"].cyl(bow_base + d_bow * 8.2 + Vector((s * 0.18, 0, 0)), (s * 0.42, 30.10, 2.70), 0.035, 0.035, segs=5)
        K["rope"].cyl(bow_base + d_bow * 5.0 + Vector((s * 0.22, 0, 0)), (s * 0.62, 30.22, 2.96), 0.032, 0.032, segs=5)

    # 5. Broadside gunports with open lids + 6 bronze guns per side (game nodes kept at their origins)
    gun_ys = [-12.0, -7.0, -2.0, 3.0, 8.0, 13.0]
    port_group = bpy.data.objects.new("Port_Guns", None)
    bpy.context.collection.objects.link(port_group)
    port_group.parent = root
    stbd_group = bpy.data.objects.new("Starboard_Guns", None)
    bpy.context.collection.objects.link(stbd_group)
    stbd_group.parent = root

    for side in (-1, 1):
        for gy in gun_ys:
            pos, nrm, tan = hframe(side, gy, 2.16)
            # outer frame, dark opening and rolled-up wooden port lid
            K["steel"].box_axes(pos + nrm * 0.040, tan, nrm, (0, 0, 1), (1.16, 0.085, 0.90))
            K["hull"].box_axes(pos + nrm * 0.075, tan, nrm, (0, 0, 1), (0.98, 0.050, 0.72))
            K["brass"].box_axes(pos + nrm * 0.105 + Vector((0, 0, 0.40)), tan, nrm, (0, 0, 1), (1.06, 0.045, 0.075))
            p_h = pos + nrm * 0.055 + Vector((0.0, 0.0, 0.47))
            phi = math.radians(56.0)
            zdir = nrm * math.sin(phi) - Vector((0, 0, 1)) * math.cos(phi)
            ndir = nrm * math.cos(phi) + Vector((0, 0, 1)) * math.sin(phi)
            centre = p_h + zdir * 0.37
            K["hull"].box_axes(centre, tan, zdir, ndir, (1.06, 0.74, 0.075))
            K["steel"].box_axes(centre + ndir * 0.045, tan, zdir, ndir, (0.90, 0.58, 0.045))
            for off in (-0.34, 0.34):
                K["brass"].cyl(p_h + tan * (off - 0.09), p_h + tan * (off + 0.09), 0.060, 0.060, segs=8)
            # inside carriage (trucks, cheeks, cap squares) behind the gun
            cx = side * 3.35
            K["wood"].box((cx + side * 0.52, gy, 2.42), (0.22, 1.04, 0.14))
            for oy in (-0.42, 0.42):
                K["wood"].box((cx, gy + oy, 2.48), (1.15, 0.11, 0.50))
                for ox in (-0.42, 0.42):
                    K["wood"].cyl((cx + ox, gy + oy - 0.07, 2.20), (cx + ox, gy + oy + 0.07, 2.20), 0.175, 0.175, segs=10)
            K["steel"].box((cx + side * 0.30, gy, 2.73), (0.24, 0.72, 0.09))
            K["brass"].cyl((cx - side * 0.30, gy - 0.50, 2.54), (cx - side * 0.30, gy + 0.50, 2.54), 0.070, 0.070, segs=8)
            # breeching rope looped through the port ring
            K["rope"].sag_rope((cx - side * 0.36, gy - 0.32, 2.58), (side * 3.92, gy - 0.70, 2.30), sag=0.22, r=0.032, n=6, segs=5)
            K["rope"].sag_rope((cx - side * 0.36, gy + 0.32, 2.58), (side * 3.92, gy + 0.70, 2.30), sag=0.22, r=0.032, n=6, segs=5)
        # two extra closed ports forward and aft for a heavier, authentic gun-deck look
        for gy in (-17.0, 18.0):
            pos, nrm, tan = hframe(side, gy, 2.16)
            K["steel"].box_axes(pos + nrm * 0.035, tan, nrm, (0, 0, 1), (1.06, 0.075, 0.84))
            K["hull"].box_axes(pos + nrm * 0.066, tan, nrm, (0, 0, 1), (0.92, 0.05, 0.70))
            K["hull"].box_axes(pos + nrm * 0.095 + tan * 0.0, tan, nrm, (0, 0, 1), (1.10, 0.050, 0.80))
            K["brass"].box_axes(pos + nrm * 0.125, tan, nrm, (0, 0, 1), (0.86, 0.035, 0.055))
            for off in (-0.38, 0.38):
                K["brass"].box_axes(pos + nrm * 0.125 + Vector((0, 0, off * 0.85)), tan, nrm, (0, 0, 1), (0.12, 0.035, 0.38))

    for idx, gy in enumerate(gun_ys):
        for side, grp, tag in ((-1, port_group, "Port_Gun_"), (1, stbd_group, "Stbd_Gun_")):
            kg = sk.Kit(0.6)
            direction = (float(side), 0.0, 0.0)
            sk.gun_barrel(kg, (0.0, 0.0, 0.0), direction, 2.02, 0.205, 0.122, "bronze", segs=16)
            # muzzle swell ring and vent
            kg.band((0.0, 0.0, 0.0), direction, 0.118, 0.165, 1.80, 1.90, segs=16)
            kg.emit(f"{tag}{idx}", mat_brass, parent=grp, location=(side * 4.0, gy, 2.35), smooth=True, uv_scale=0.6)
            # iron trunnions and sight blade on the trunnion band
            K["steel"].cyl((side * 3.76, gy - 0.29, 2.35), (side * 3.76, gy + 0.29, 2.35), 0.075, 0.075, segs=8)
            K["steel"].box((side * 3.70, gy, 2.595), (0.07, 0.035, 0.13))

    # 6. Ochre funnel with black top, flared crown, base casing, whistle and guys (Smokestack_Tip kept)
    stack_bm = _create_cylinder(0.80, 0.72, 6.4, segs=22)
    _new_mesh_obj("Smokestack", stack_bm, mat_ochre, parent=root, location=(0.0, -3.5, 2.85), smooth=True, uv_scale=0.35)
    tip = bpy.data.objects.new("Smokestack_Tip", None)
    bpy.context.collection.objects.link(tip)
    tip.parent = root
    tip.location = (0.0, -3.5, 9.35)

    def sfr(z):
        return 0.80 - 0.08 * (z / 6.4)

    K["steel"].lathe((0.0, -3.5, 2.85), (0, 0, 1), [(0.0, 1.08), (0.06, 1.12), (0.50, 1.12), (0.62, 0.92), (0.68, 0.84)], segs=22, cap_start=True, cap_end=False)
    for k in range(14):
        a = sk.TAU * k / 14.0 + 0.12
        er = Vector((math.cos(a), math.sin(a), 0.0))
        K["brass"].rivet(er * 1.12 + Vector((0, -3.5, 2.85 + 0.30)), er, r=0.060, h=0.045, segs=4)
    # black top jacket with flared lip (lathe shell)
    K["steel"].lathe((0.0, -3.5, 2.85), (0, 0, 1), [(4.72, sfr(4.72) + 0.035), (6.10, sfr(6.10) + 0.035), (6.32, 0.80), (6.50, 0.86),
                                                   (6.50, 0.74), (6.10, sfr(6.10) - 0.04), (4.72, sfr(4.72) - 0.04)], segs=22, cap_start=False, cap_end=False, closed=True)
    K["brass"].band((0.0, -3.5, 2.85), (0, 0, 1), 0.745, 0.885, 6.47, 6.57, segs=22)
    K["brass"].band((0.0, -3.5, 2.85), (0, 0, 1), sfr(4.62) - 0.02, sfr(4.62) + 0.055, 4.58, 4.72, segs=22)
    for zz in (1.45, 2.55, 3.65):
        K["ochre"].band((0.0, -3.5, 2.85), (0, 0, 1), sfr(zz) - 0.02, sfr(zz) + 0.045, zz - 0.06, zz + 0.06, segs=22)
    # dark open funnel mouth with cross bars
    K["steel"].lathe((0.0, -3.5, 2.85), (0, 0, 1), [(6.30, 0.74), (6.28, 0.62), (6.20, 0.0)], segs=22, cap_start=False, cap_end=True)
    for off in (-0.28, 0.0, 0.28):
        K["steel"].box((off, -3.5, 2.85 + 6.33), (0.05, 1.42, 0.05))
    # steam pipe with elbow, brass whistle and relief valve along the port/forward side
    pa = Vector((-0.62, -4.16, 2.95))
    pb = Vector((-0.62, -4.16, 8.60))
    K["steel"].cyl(pa, pb, 0.070, 0.070, segs=8)
    K["steel"].tube([pb, pb + Vector((0, 0, 0.34)), pb + Vector((0.02, -0.04, 0.56)), pb + Vector((0.16, -0.12, 0.60))], 0.062, segs=8)
    K["brass"].cyl((-0.62, -4.16, 8.76), (-0.62, -4.16, 9.14), 0.050, 0.050, segs=8)
    K["brass"].sphere((-0.62, -4.16, 8.70), 0.115, segs=8, rings=5, scale=(1.0, 1.0, 0.65))
    K["brass"].cyl((-0.62, -4.16, 9.20), (-0.62, -4.16, 9.50), 0.090, 0.030, segs=8)
    for hh in (2.4, 4.2, 5.6):
        K["steel"].band(pa, (0, 0, 1), 0.06, 0.115, hh, hh + 0.11, segs=8)
    # four wire guys to the deck with eyebolts
    for sx_, sy_ in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        tp = Vector((sx_ * 0.70, -3.5 + sy_ * 0.70, 2.85 + 5.7))
        bp = Vector((sx_ * 2.45, -3.5 + sy_ * 2.55, DZ + 0.02))
        K["rope"].rope(tp, bp, 0.026, segs=5)
        K["steel"].torus(bp + Vector((0, 0, 0.05)), (0, 0, 1), 0.09, 0.030, segs_major=8, segs_minor=4)
        K["rope"].torus(tp, (0, 0, 1), 0.77, 0.032, segs_major=18, segs_minor=4)



    # 7. Three masts (fore & main square-rigged, mizzen gaff-rigged) with white fighting tops
    masts = [
        # name, my, mh, top_f, top_r, [(z_frac, half_yard, set_sail, sail_h), ...]
        ("Mast_Fore", 18.0, 24.5, 0.50, 1.68, [(0.36, 7.1, True, 5.1), (0.62, 5.6, True, 4.1), (0.82, 4.0, False, 0.0)]),
        ("Mast_Main", 0.5, 27.0, 0.48, 1.84, [(0.34, 7.7, True, 5.3), (0.60, 6.1, True, 4.2), (0.81, 4.4, False, 0.0)]),
        ("Mast_Mizzen", -19.0, 20.5, 0.60, 1.28, []),
    ]
    TOPZ = {m[1]: 2.7 + m[2] * m[3] for m in masts}
    for m_name, my, mh, top_f, top_r, yards in masts:
        base = 2.7
        top_z = base + mh * top_f
        TOPZ[my] = top_z
        m_bm = _create_cylinder(0.34, 0.13, mh, segs=14)
        _new_mesh_obj(m_name, m_bm, mat_ochre, parent=root, location=(0.0, my, base), smooth=True, uv_scale=0.3)
        # iron cap, mast hoops, white topsail pole and gilded truck
        K["steel"].band((0.0, my, base), (0, 0, 1), 0.28, 0.40, mh - 0.20, mh + 0.16, segs=14)
        sk.mast_hoops(K, my, base, mh, (0.12, 0.24, top_f - 0.06, 0.72, 0.86), 0.34, 0.13, key="steel", extra=0.035, half_w=0.070)
        # painted white topmast extension (functional upper pole)
        pole_top = sk.mast_pole(K, my, base, mh, 0.34, 0.13, key="white", bands=(0.30, 0.60), truck=True, truck_key="brass")
        K["steel"].band((0.0, my, base), (0, 0, 1), 0.115, 0.19, mh + 0.55, mh + 0.72, segs=12)
        K["steel"].band((0.0, my, base), (0, 0, 1), 0.085, 0.15, mh + 2.35, mh + 2.50, segs=10)
        # white fighting top with brass rail
        sk.fitting_top(K, my, top_z, 0.26, radius=top_r, style="open", structure_key="white", trim_key="brass", deck_key="wood", parapet_h=0.0)
        # a small swivel gun / lookouts' breastwork on the fore & main tops
        if tag_ok := (len(yards) > 0):
            K["steel"].cyl((0.0, my + top_r * 0.52, top_z + 0.05), (0.0, my + top_r * 0.92, top_z + 0.28), 0.06, 0.045, segs=7)
            K["brass"].band((0.0, my + top_r * 0.52, top_z + 0.05), (0, top_r * 0.40, 0.23), 0.045, 0.080, 0.08, 0.20, segs=8)
        for k, (zf, hl, set_sail, sail_h) in enumerate(yards):
            zy = base + mh * zf
            ya = my + 0.36
            # tapered yardarm built from two halves, iron truss band and yardarm bands
            K["wood"].cyl((-hl, ya, zy), (0.0, ya, zy), 0.105, 0.150, segs=10)
            K["wood"].cyl((0.0, ya, zy), (hl, ya, zy), 0.150, 0.105, segs=10)
            K["steel"].band((0.0, ya, zy), (1, 0, 0), 0.12, 0.195, -0.22, 0.22, segs=10)
            for s in (-1, 1):
                K["steel"].band((0.0, ya, zy), (1, 0, 0), 0.075, 0.135, s * hl - 0.18, s * hl + 0.12, segs=8)
                # jackstay along the top of the yard (rope) and stirrups
                K["rope"].cyl((s * 0.20, ya + 0.09, zy + 0.13), (s * hl * 0.95, ya + 0.09, zy + 0.10), 0.020, 0.020, segs=4)
            if set_sail:
                sw = hl * 2.0 * 0.88
                zs_top = zy - 0.16
                ys_ = ya + 0.02
                sk.sail_sheet(K["canvas"], 0.0, ys_, zs_top, sw, sail_h, belly=0.86, roach=0.38, thickness=0.075, nu=16, nv=7)
                sk.sail_rigging(K["rope"], 0.0, ys_, zs_top, sw, sail_h, 0.86, 0.38, reef_bands=(0.20, 0.33), r=0.034, seams=5)
                for s in (-1, 1):
                    # clewlines, buntlines and sheets leading down to the yard below / deck
                    low_corner = sk.sail_point(0.0, ys_, zs_top, sw, sail_h, 0.86, 0.38, 0.5 + s * 0.5, 1.0)
                    K["rope"].cyl(low_corner, Vector((s * hl * 0.93, ya, zy - 0.05)), 0.026, 0.026, segs=4)
                    bunt = sk.sail_point(0.0, ys_, zs_top, sw, sail_h, 0.86, 0.38, 0.5 + s * 0.24, 0.88)
                    K["rope"].cyl(bunt, Vector((s * 0.45, ya - 0.04, zy - 0.08)), 0.022, 0.022, segs=4)
                    # sheets from lower sail clews to the deck edge
                    if zf < 0.40:
                        deck_x = DW(ys_ + 1.6) - 0.25
                        K["rope"].sag_rope(low_corner, Vector((s * (hl * 0.98) + s * 2.5, ys_ - 0.8, dz(ys_ - 0.8) + 0.85)),
                                           sag=0.55, r=0.032, n=10, segs=5)
            else:
                sk.furled_sail(K["canvas"], K["rope"], 0.0, ya + 0.03, zy - 0.20, hl * 0.86, r=0.21, lobes=5, gaskets=6)
                for s in (-1, 1):
                    K["rope"].cyl((s * hl * 0.90, ya, zy), (s * 0.30, ya - 0.05, zy - 1.15), 0.022, 0.022, segs=4)
            # lifts, footropes & stirrups, and braces led to the next mast
            if my > 10:
                tgt_y, tgt_z = 0.5, TOPZ[0.5]
            elif my > -10:
                tgt_y, tgt_z = -19.0, TOPZ[-19.0]
            else:
                tgt_y, tgt_z = -19.0, TOPZ[-19.0]
            braces = [(s, (s * (0.55 if my > 10 else 0.42), tgt_y, tgt_z + (0.15 if zf < 0.70 else -0.30))) for s in (-1, 1)]
            sk.rig_yard(K, my, zy, hl, lift_h=2.4, braces=braces, yard_y=0.36, foot_sag=0.46, r=0.025)
        # topmast shrouds with ratlines down to the top rail
        for side in (-1, 1):
            for j, dy in enumerate((-0.46, 0.0, 0.46)):
                a = Vector((side * 0.10, my + dy * 0.22, base + mh + 1.9))
                b = Vector((side * (top_r - 0.12), my + dy, top_z + 0.92))
                K["rope"].cyl(a, b, 0.025, 0.025, segs=4)
            for h in range(5):
                zz = base + mh + 0.25 + h * 0.44
                t = (zz - (base + mh + 1.9)) / (top_z + 0.90 - (base + mh + 1.9))
                p0 = Vector((side * (0.10 + (top_r - 0.22) * t), my, zz))
                K["rope"].cyl(p0 + Vector((0, -0.32, 0)), p0 + Vector((0, 0.32, 0)), 0.015, 0.015, segs=4)
        # side shrouds: channels, deadeyes, chainplates and ratlines
        for side in (-1, 1):
            sk.add_shroud_set(K, side, my, top_z - 0.24, top_y_half=0.66, top_x=0.44, edge_fn=edge, n=3, channel_half=1.52,
                              rat_step=0.60, rat_min_dz=1.05, deadeye_r=0.145, shroud_r=0.031, rat_r=0.018, chain_drop=0.95,
                              wood_key="wood", iron_key="steel")

    # 7b. Standing rigging: stays to bowsprit/jibboom, between masts, backstays, bowlines & braces
    fb = bow_base
    db = d_bow
    sk.add_stay(K["rope"], (0, 18.0, 2.7 + 24.5 * 0.88), tuple(fb + db * 6.8), sag=0.36, r=0.046, segs=6, n=14)
    sk.add_stay(K["rope"], (0, 18.0, 2.7 + 24.5 + 1.6), tuple(fb + db * 10.2), sag=0.28, r=0.036, segs=6, n=12)
    sk.add_stay(K["rope"], (0, 18.0, 2.7 + 24.5 + 2.9), tuple(jib_b - d_jib * 0.6), sag=0.20, r=0.031, segs=6, n=11)
    sk.add_stay(K["rope"], (0, 18.0, 2.7 + 24.5 + 1.2), tuple(jib_a + d_jib * 2.2), sag=0.24, r=0.028, segs=6, n=11)
    sk.add_stay(K["rope"], (0, 0.5, 2.7 + 27.0 * 0.88), (0.0, 18.25, 4.55), sag=0.50, r=0.047, segs=6, n=16)
    sk.add_stay(K["rope"], (0, 0.5, 2.7 + 27.0 + 1.5), (0.0, 18.0, TOPZ[18.0] + 0.55), sag=0.32, r=0.036, segs=6, n=12)
    sk.add_stay(K["rope"], (0, 0.5, 2.7 + 27.0 + 2.9), (0.0, 18.0, 2.7 + 24.5 * 0.50 + 2.8), sag=0.22, r=0.029, segs=6, n=10)
    sk.add_stay(K["rope"], (0, -19.0, 2.7 + 20.5 * 0.86), (0.0, 0.85, 5.15), sag=0.20, r=0.040, segs=6, n=12)
    for side in (-1, 1):
        # fore topmast & top backstays to the ship's channels
        K["rope"].cyl((side * 0.14, 18.0, TOPZ[18.0] - 0.1), (side * (hull_x(14.3, 3.15) + 0.25), 14.3, 3.12), 0.031, 0.031, segs=5)
        K["rope"].cyl((side * 0.11, 18.0, TOPZ[18.0] + 2.4), (side * (hull_x(12.6, 3.15) + 0.15), 12.6, 3.10), 0.026, 0.026, segs=5)
        # main topmast & top backstays
        K["rope"].cyl((side * 0.14, 0.5, TOPZ[0.5] - 0.1), (side * (hull_x(-4.3, 3.15) + 0.25), -4.3, 3.12), 0.032, 0.032, segs=5)
        K["rope"].cyl((side * 0.11, 0.5, TOPZ[0.5] + 2.4), (side * (hull_x(-6.0, 3.15) + 0.15), -6.0, 3.10), 0.026, 0.026, segs=5)
        # mizzen topmast & top backstays
        K["rope"].cyl((side * 0.12, -19.0, TOPZ[-19.0] - 0.1), (side * (hull_x(-23.4, 3.35) + 0.22), -23.4, 3.38), 0.029, 0.029, segs=5)
        K["rope"].cyl((side * 0.10, -19.0, TOPZ[-19.0] + 2.2), (side * (hull_x(-25.3, 3.45) + 0.14), -25.3, 3.48), 0.025, 0.025, segs=5)
        # bobstays & bowsprit guys already added; add fore stay of mizzen to main + side stays
        # bowlines from the fore course leech to the bowsprit
        lb = fb + db * 7.8
        K["rope"].sag_rope((side * 7.1 * 0.88, 18.0 + 0.36 + 0.08, 18.0 + 24.5 * 0.36 - 1.5), lb, sag=0.45, r=0.024, n=9, segs=4)
        K["rope"].sag_rope((side * 7.7 * 0.88, 0.5 + 0.36 + 0.08, 0.5 + 27.0 * 0.34 - 1.6), (side * 0.45, 18.6, 4.25), sag=0.40, r=0.024, n=9, segs=4)

    # 7c. Mizzen gaff & boom with a set, billowing gaff spanker and its running rigging
    miz_my = -19.0
    boom_jaw = Vector((0.0, miz_my - 0.30, 5.78))
    boom_clew = Vector((0.0, miz_my - 7.10, 6.12))
    gaff_throat = Vector((0.0, miz_my - 0.30, 10.25))
    gaff_peak = Vector((0.0, miz_my - 5.35, 14.05))
    K["wood"].cyl(boom_clew, boom_jaw, 0.095, 0.135, segs=10)
    K["wood"].cyl(gaff_throat, gaff_peak, 0.105, 0.070, segs=10)
    for hc, ax in ((boom_jaw, (0, 1, 0)), (gaff_throat, (0.98, 0.20, 0.0))):
        K["wood"].torus(hc, (0, 0, 1), 0.30, 0.070, segs_major=12, segs_minor=5)
        K["steel"].band(hc, (0, 0, 1), 0.21, 0.30, -0.09, 0.09, segs=12)
    K["steel"].band(boom_clew, (0, 1, 0), 0.07, 0.135, -0.16, 0.12, segs=9)
    K["steel"].band(gaff_peak, (gaff_peak - gaff_throat).normalized(), 0.04, 0.10, -0.15, 0.12, segs=9)
    K["brass"].sphere(gaff_peak + Vector((0, -0.08, 0.02)), 0.11, segs=8, rings=5)
    tack = Vector((0.0, miz_my - 0.55, 5.98))
    clew = Vector((0.0, miz_my - 6.78, 6.18))
    throat = Vector((0.0, miz_my - 0.52, 10.16))
    peak = Vector((0.0, miz_my - 4.92, 13.62))
    _spanker_sail(K["canvas"], tack, clew, throat, peak, belly=0.62, thick=0.068, nu=10, nv=7)
    # bolt ropes and cloth seams
    for a, b in ((tack, clew), (clew, peak), (peak, throat), (throat, tack)):
        K["rope"].cyl(a, b, 0.036, 0.036, segs=5)
    for i in range(1, 5):
        u = i / 5.0
        f_ = tack.lerp(clew, u)
        h_ = throat.lerp(peak, u * 0.94 + 0.03)
        pts = []
        for j in range(8):
            v = j / 7.0
            p = f_.lerp(h_, v)
            p.x += 0.62 * (math.sin(math.pi * u) ** 0.9) * (math.sin(math.pi * v) ** 0.75) + 0.10 * u * v + 0.042
            pts.append(p)
        K["rope"].tube(pts, 0.017, segs=4)
    # reef band across the spanker
    rb = [tack.lerp(throat, 0.22).lerp(clew.lerp(peak, 0.22), i / 8.0) for i in range(9)]
    for i, p in enumerate(rb):
        u = i / 8.0
        p = p + Vector((0.62 * (math.sin(math.pi * u) ** 0.9) * (math.sin(math.pi * 0.22) ** 0.75) + 0.12, 0, 0))
        rb[i] = p
    K["rope"].tube(rb, 0.024, segs=4)
    # peak halyard, topping lift, vangs, sheet and mast winch
    K["rope"].cyl(gaff_peak, Vector((0.0, miz_my - 0.10, 2.7 + 20.5 + 1.2)), 0.030, 0.030, segs=5)
    K["rope"].cyl(gaff_peak.lerp(gaff_throat, 0.45), Vector((0.35, miz_my - 0.05, TOPZ[miz_my] - 0.3)), 0.026, 0.026, segs=5)
    K["rope"].cyl(boom_clew, Vector((0.20, miz_my - 0.10, TOPZ[miz_my] - 0.2)), 0.028, 0.028, segs=5)
    for side in (-1, 1):
        K["rope"].sag_rope(gaff_peak.lerp(gaff_throat, 0.82), (side * 2.65, miz_my - 6.0, 3.55), sag=0.22, r=0.025, n=8, segs=4)
        K["rope"].sag_rope(boom_clew, (side * DW(-27.6) * 0.92, -27.6, dz(-27.6) + 0.95), sag=0.28, r=0.028, n=8, segs=4)
    K["steel"].cyl((0.25, miz_my - 0.38, 4.45), (0.25, miz_my - 0.38, 4.86), 0.15, 0.15, segs=10)
    K["wood"].torus((0.25, miz_my - 0.38, 4.66), (0, 1, 0), 0.24, 0.045, segs_major=12, segs_minor=5)



    # 8. White-painted bulwarks with planked cap rail, hammock nettings and rolled hammocks
    for side in (-1, 1):
        ys_b = sk.yrange(-29.12, 28.50, 0.72)
        secs, caps = [], []
        for yy in ys_b:
            xe = DW(yy) - 0.04
            zb = dz(yy) - 0.04
            zt = dz(yy) + 0.55
            secs.append([(side * (xe - 0.04), yy, zb), (side * (xe + 0.08), yy, zb),
                         (side * (xe + 0.08), yy, zt), (side * (xe - 0.04), yy, zt)])
            caps.append([(side * (xe - 0.08), yy, zt), (side * (xe + 0.12), yy, zt),
                         (side * (xe + 0.12), yy, zt + 0.085), (side * (xe - 0.08), yy, zt + 0.085)])
        K["white"].sweep(secs, closed=True, cap_ends=True)
        K["wood"].sweep(caps, closed=True, cap_ends=True)
        # brass/ochre sheer moulding just under the cap rail
        rail_secs = []
        for yy in sk.yrange(-28.8, 28.0, 1.1):
            xe = DW(yy) - 0.04
            zt = dz(yy) + 0.44
            rail_secs.append([(side * (xe + 0.07), yy, zt - 0.035), (side * (xe + 0.12), yy, zt - 0.035),
                              (side * (xe + 0.12), yy, zt + 0.035), (side * (xe + 0.07), yy, zt + 0.035)])
        K["ochre"].sweep(rail_secs, closed=True, cap_ends=True)
        # hammock nettings on the waist & quarter bulwarks
        for ya, yb in ((-16.2, -5.0), (-2.2, 4.4), (8.2, 15.5)):
            n = max(2, int(round((yb - ya) / 1.95)))
            pts = []
            for i in range(n + 1):
                yy = ya + (yb - ya) * i / n
                pts.append((side * (DW(yy) - 0.02), yy, dz(yy) + 0.64))
            sk.hammock_nettings(K["white"], K["white"], K["rope"], pts, height=0.78, roll_r=0.105, net=True, mid_rail=True)
        # brass name scrolls and a boat boom (spar) rigged out over the water at the waist
        for k in range(2):
            yy = -18.0 - k * 7.2
            K["brass"].torus((side * (hull_x(yy, 2.72) + 0.05), yy, 2.72), (side, 0.25, 0), 0.15, 0.038, segs_major=10, segs_minor=4)
    # taffrail and bow breastwork caps joining the two bulwarks
    K["white"].box((0.0, -29.15, dz(-29.1) + 0.26), (3.94, 0.13, 0.56))
    K["wood"].box((0.0, -29.15, dz(-29.1) + 0.59), (4.08, 0.24, 0.095))
    K["white"].box((0.0, 28.50, dz(28.5) + 0.26), (0.72, 0.13, 0.56))
    K["wood"].box((0.0, 28.50, dz(28.5) + 0.59), (0.84, 0.24, 0.095))
    K["brass"].box((0.0, -29.22, dz(-29.1) + 0.12), (3.80, 0.035, 0.075))

    # 9. Deck houses: white wheelhouse with glazed windows, roof bridge, wheel & binnacle, skylights
    BY = -14.8
    K["white"].box((0.0, BY, DZ + 0.71), (4.40, 2.25, 1.42))
    # base plinth & top cornice
    K["hull"].box((0.0, BY, DZ + 0.055), (4.62, 2.47, 0.11))
    K["wood"].box((0.0, BY, DZ + 1.46), (4.86, 2.72, 0.12))
    K["brass"].box((0.0, BY + 1.375, DZ + 1.39), (4.72, 0.04, 0.075))
    K["brass"].box((0.0, BY - 1.375, DZ + 1.39), (4.72, 0.04, 0.075))
    for sx_ in (-1, 1):
        K["brass"].box((sx_ * 2.24, BY, DZ + 1.39), (0.04, 2.62, 0.075))
    # forward face (+Y, facing away from wheel? give it windows) and aft/side windows
    for xx in (-1.25, 0.0, 1.25):
        K["brass"].box((xx, BY + 1.140, DZ + 0.93), (0.74, 0.04, 0.74))
        K["glass"].box((xx, BY + 1.158, DZ + 0.93), (0.60, 0.03, 0.60))
        K["brass"].box((xx, BY + 1.180, DZ + 0.93), (0.035, 0.03, 0.60))
        K["brass"].box((xx, BY + 1.180, DZ + 0.93), (0.60, 0.03, 0.035))
    # aft face: door with glazed upper panel + two windows
    K["brass"].box((0.0, BY - 1.140, DZ + 0.62), (0.86, 0.05, 1.14))
    K["wood"].box((0.0, BY - 1.165, DZ + 0.48), (0.72, 0.055, 0.82))
    K["glass"].box((0.0, BY - 1.175, DZ + 1.03), (0.48, 0.045, 0.32))
    K["brass"].box((0.0, BY - 1.200, DZ + 1.03), (0.035, 0.035, 0.32))
    K["brass"].sphere((0.28, BY - 1.22, DZ + 0.58), 0.045, segs=6, rings=4)
    for xx in (-1.45, 1.45):
        K["brass"].box((xx, BY - 1.140, DZ + 0.93), (0.64, 0.04, 0.70))
        K["glass"].box((xx, BY - 1.158, DZ + 0.93), (0.52, 0.03, 0.58))
        K["brass"].box((xx, BY - 1.180, DZ + 0.93), (0.60, 0.03, 0.032))
    for side in (-1, 1):
        for yy in (BY - 0.52, BY + 0.52):
            K["brass"].box((side * 2.215, yy, DZ + 0.93), (0.045, 0.66, 0.72))
            K["glass"].box((side * 2.238, yy, DZ + 0.93), (0.035, 0.54, 0.60))
            K["brass"].box((side * 2.260, yy, DZ + 0.93), (0.03, 0.032, 0.60))
            K["brass"].box((side * 2.260, yy, DZ + 0.93), (0.03, 0.54, 0.032))
    # bridge rail around the wheelhouse roof (a real spotting/command platform)
    rt = DZ + 1.53
    rr = []
    for xx, yy in [(-2.34, BY - 1.26), (0.0, BY - 1.26), (2.34, BY - 1.26), (2.34, BY), (2.34, BY + 1.26), (0.0, BY + 1.26),
                   (-2.34, BY + 1.26), (-2.34, BY), (-2.34, BY - 1.26)]:
        rr.append((xx, yy, rt))
    sk.stanchion_rail(K["brass"], K["rope"], rr, height=0.66, mid_rail=True, top_r=0.042, post_r=0.032, finial=True)
    # engine telegraph on the roof front, and an open ladder to the roof on the port side
    K["brass"].lathe((0.60, BY + 0.80, rt), (0, 0, 1), [(0.0, 0.20), (0.05, 0.24), (0.10, 0.15), (0.42, 0.13), (0.48, 0.19), (0.55, 0.17), (0.58, 0.0)], segs=12)
    K["steel"].cyl((0.60, BY + 0.78, rt + 0.56), (0.60, BY + 0.98, rt + 0.72), 0.028, 0.022, segs=6)
    K["brass"].sphere((0.60, BY + 0.99, rt + 0.73), 0.06, segs=6, rings=4)
    sk.ladder(K["wood"], (-2.40, BY - 0.10, DZ), (-2.44, BY - 0.10, rt + 0.02), width=0.58, rungs=6, side_axis=(0, 1, 0))
    # ship's wheel and double binnacle on the open deck just forward of the wheelhouse
    sk.ship_wheel(K["wood"], K["brass"], (0.0, -12.85, DZ + 0.98), radius=0.62, axis=(0, 1, 0))
    sk.binnacle(K["wood"], K["brass"], (0.0, -11.75, DZ), h=0.94)
    for sx_ in (-1, 1):
        K["brass"].sphere((sx_ * 0.20, -11.75, DZ + 1.29), 0.11, segs=8, rings=5, scale=(1.0, 1.0, 0.78))
    # glazed skylights (forward of the main mast and on the aft deck)
    sk.skylight(K["wood"], K["glass"], K["white"], (0.0, 6.3, DZ), 2.10, 3.30, h=0.32, roof_h=0.38, panes=4)
    sk.skylight(K["wood"], K["glass"], K["white"], (0.0, -22.9, dz(-22.9) + 0.02), 1.70, 2.35, h=0.28, roof_h=0.32, panes=3)
    # white companionways / deck houses with varnished roofs and brass portholes
    for yy, sx_, sy_, hh in ((-8.4, 1.35, 1.55, 0.72), (-26.15, 1.20, 1.20, 0.68)):
        zb = dz(yy)
        K["white"].box((0.0, yy, zb + hh * 0.5), (sx_, sy_, hh))
        K["wood"].box((0.0, yy, zb + hh + 0.045), (sx_ + 0.20, sy_ + 0.20, 0.09))
        K["hull"].box((0.0, yy + sy_ * 0.5 + 0.012, zb + hh * 0.46), (sx_ * 0.64, 0.045, hh * 0.72))
        K["brass"].torus((0.0, yy + sy_ * 0.5 + 0.040, zb + hh * 0.62), (0, 1, 0), 0.135, 0.036, segs_major=12, segs_minor=4)
        K["glass"].cyl((0.0, yy + sy_ * 0.5 + 0.012, zb + hh * 0.62), (0.0, yy + sy_ * 0.5 + 0.040, zb + hh * 0.62), 0.120, 0.120, segs=12)
        K["brass"].sphere((sx_ * 0.30, yy + sy_ * 0.5 + 0.045, zb + hh * 0.40), 0.038, segs=6, rings=4)
    # grating hatch and capstan forward
    sk.grating_hatch(K["wood"], K["wood"], K["hull"], (0.0, 13.1, DZ), 1.55, 2.15, h=0.24)
    sk.capstan(K["wood"], K["brass"], (0.0, 15.1, DZ), r=0.46, h=1.14, bars=6, bar_len=1.18)
    # ship's bell in a white arch on the forecastle
    yb_ = 22.2
    zb_ = dz(yb_) + 0.62
    for sx_ in (-1, 1):
        K["white"].box((sx_ * 0.46, yb_, dz(yb_) + 0.48), (0.13, 0.19, 0.96))
        K["brass"].sphere((sx_ * 0.46, yb_, dz(yb_) + 1.00), 0.10, segs=7, rings=4)
    K["white"].box((0.0, yb_, dz(yb_) + 0.98), (1.10, 0.20, 0.15))
    K["brass"].lathe((0.0, yb_, zb_ + 0.18), (0, 0, 1), [(0.0, 0.21), (0.10, 0.18), (0.27, 0.13), (0.35, 0.14), (0.37, 0.0)], segs=12)
    K["brass"].cyl((0.0, yb_, zb_ + 0.55), (0.0, yb_, zb_ + 0.70), 0.038, 0.030, segs=6)
    K["brass"].sphere((0.0, yb_, zb_ + 0.09), 0.075, segs=7, rings=4)
    # cowl ventilators (white with brass collars), bollards and lifebuoys
    for sx_ in (-1, 1):
        for yy, face_, ht, rr_ in ((-5.6, (sx_, 0.35, 1.0), 1.45, 0.21), (3.6, (sx_, -0.2, 1.0), 1.30, 0.19), (-20.6, (sx_, 0.5, 1.0), 1.32, 0.19)):
            sk.cowl_vent(K["white"], (sx_ * 1.65, yy, dz(yy) + 0.01), height=ht, r=rr_, face=face_, bend=0.50, trim=K["brass"])
        sk.bollard_pair(K["brass"], (sx_ * 0.78, 24.15, dz(24.15) + 0.02), axis=(0, 1, 0), spacing=0.48, r=0.125, h=0.38)
        sk.bollard_pair(K["brass"], (sx_ * 0.82, -28.15, dz(-28.15) + 0.02), axis=(0, 1, 0), spacing=0.48, r=0.125, h=0.38)
        sk.bollard_pair(K["brass"], (sx_ * 3.52, 20.6, dz(20.6) + 0.02), axis=(0, 1, 0), spacing=0.48, r=0.12, h=0.36)
        # lifebuoys hanging on the quarter bulwark
        K["white"].torus((sx_ * (DW(-17.6) - 0.16), -17.6, dz(-17.6) + 0.38), (0, 1, 0), 0.28, 0.068, segs_major=12, segs_minor=5)
        K["rope"].torus((sx_ * (DW(-17.6) - 0.16), -17.6, dz(-17.6) + 0.38), (0, 1, 0), 0.28, 0.036, segs_major=12, segs_minor=4)
        K["white"].torus((sx_ * (DW(-6.4) - 0.16), -6.4, dz(-6.4) + 0.38), (0, 1, 0), 0.28, 0.068, segs_major=12, segs_minor=5)
        K["rope"].torus((sx_ * (DW(-6.4) - 0.16), -6.4, dz(-6.4) + 0.38), (0, 1, 0), 0.28, 0.036, segs_major=12, segs_minor=4)

    # 10. Ships' boats on davits (clear of Prat's station at x=2.2, y=-10.5)
    for side, tag in ((1, "Stbd"), (-1, "Port")):
        bc = Vector((side * 2.96, 9.20, 3.52))
        sk.boat(K["white"], K["wood"], bc, 5.25, 1.56, 0.62, rot_z=0.0, thwarts=4, oars=2)
        K["wood"].box(bc + Vector((0, 0.0, 0.11)), (0.14, 4.20, 0.05))
        # coloured sheer strake (ochre) and stern sheets seat
        for sx_ in (-1, 1):
            pts = [bc + Vector((sx_ * 0.70 * math.sin(math.pi * min(max(t, 0.04), 0.96)) ** 0.55, (t - 0.5) * 5.15, 0.15)) for t in [i / 12.0 for i in range(13)]]
            K["ochre"].tube(pts, 0.035, segs=5)
        for yy in (6.65, 11.60):
            tip = sk.davit(K["steel"], (side * 3.98, yy, DZ), side, height=1.96, outreach=0.58, r=0.064)
            K["steel"].box((side * 3.98, yy, DZ + 0.02), (0.34, 0.34, 0.065))
            K["wood"].box((side * 3.90, yy, DZ + 1.20), (0.18, 0.26, 0.22))
            for dx in (-0.09, 0.09):
                K["rope"].cyl(tip + Vector((dx, 0, -0.06)), Vector((side * 3.48 + dx, yy, 3.76)), 0.025, 0.025, segs=5)
            K["wood"].box((side * 3.50, yy + 0.50 * (1 if yy > 9.2 else -1), 3.75), (0.11, 0.24, 0.12))
        # gripes (lashing across the boat)
        for yy in (7.8, 10.6):
            K["rope"].sag_rope(Vector((side * 2.24, yy, 3.74)), Vector((side * 3.68, yy, 3.74)), sag=0.18, r=0.024, n=6, segs=4)

    # 11. Anchors, catheads, hawse pipes and cable runs
    for side in (-1, 1):
        ya_ = 27.32
        ca = Vector((side * 1.52, ya_, 3.28))
        cb = Vector((side * 3.10, ya_ + 0.12, 3.34))
        K["wood"].cyl(ca, cb, 0.125, 0.095, segs=9)
        K["steel"].band(cb, (cb - ca).normalized(), 0.075, 0.145, -0.14, 0.10, segs=9)
        K["brass"].sphere(cb + (cb - ca).normalized() * 0.12, 0.10, segs=7, rings=4)
        top = Vector((side * 2.80, ya_ + 0.06, 3.15))
        sk.anchor(K["hull"], K["wood"], top, scale=0.74, side=side, flip=1)
        # hawse pipe on the white band
        wp, wn, wt = hframe(side, 26.35, 2.26)
        K["brass"].torus(wp + wn * 0.055, wn, 0.18, 0.060, segs_major=12, segs_minor=5)
        K["hull"].cyl(wp - wn * 0.03, wp + wn * 0.035, 0.165, 0.165, segs=12)
        K["brass"].torus(wp + wn * 0.065, wn, 0.105, 0.035, segs_major=10, segs_minor=4)
        # stream cable from the anchor ring up over the cathead and down the bow to the hawse pipe
        sk.chain_run(K["steel"], [Vector((top.x, top.y + 0.04, top.z + 0.10)), Vector((side * 2.65, ya_ + 0.02, 3.38)),
                                  Vector((side * 1.90, ya_ - 0.18, 3.32)), Vector((side * 1.25, 26.80, 3.15)),
                                  wp + wn * 0.09 + Vector((0, 0, 0.05))],
                     r=0.042, link_r=0.085, every=0.44, sag=0.08)

    # 12. Stern lanterns on carved brackets at the taffrail
    zt_ = dz(-29.1) + 0.60
    for side in (-1, 1):
        px = side * 1.55
        K["brass"].tube([(px, -29.15, zt_), (px, -29.15, zt_ + 0.40), (px + side * 0.16, -29.28, zt_ + 0.64),
                         (px + side * 0.22, -29.34, zt_ + 0.82)], 0.052, segs=6)
        K["brass"].torus((px, -29.15, zt_ + 0.22), (1, 0, 0), 0.15, 0.035, segs_major=10, segs_minor=4)
        sk.lantern(K["brass"], K["glass"], (px + side * 0.22, -29.34, zt_ + 0.90), s=1.12)

    # 13. Emit all grouped detail kits (materials: hull wood, copper, steel, brass, wood, white, ochre, rope, glass, canvas)
    # Stern frame under the counter: shaft boss, A-frame struts, heel shoe, rudder bearing girder
    _es_gear = _stern_gear(K["steel"], -30.5, 3.8, -2.0, 1.05, 0.32, 1.8, 1.442, stock_r=0.14, strut_r=0.11, half_beam=4.7)
    _emit_kits(K, mat_map, root, "Esmeralda_Detail")

    # 14. Rudder, shaft propeller and animated Chilean flag at the stern (nodes kept for gameplay)
    _, _ry, _rt, _rb, _rst = _es_gear
    rudder_bm = _rudder_mesh(1.8, _rt, _rb, 0.20, 0.14, _rst, (_rt + _rb) * 0.5)
    _new_mesh_obj("Rudder", rudder_bm, mat_hull, parent=root, location=(0.0, _ry, (_rt + _rb) * 0.5), smooth=False, uv_scale=0.5)
    _propeller("Propeller", mat_brass, root, (0.0, -30.925, -2.0), hub_len=1.05, hub_r=0.32, blade_len=1.22, blade_w=0.66, blades=4)

    pole_bm = _create_cylinder(0.08, 0.05, 6.2, segs=8)
    _new_mesh_obj("Flag_Mast", pole_bm, mat_deck, parent=root, location=(0.0, -29.2, 3.0), smooth=True, uv_scale=0.5)
    KF = {"brass": sk.Kit(0.6)}
    KF["brass"].sphere((0.0, -29.2, 3.0 + 6.25), 0.10, segs=8, rings=5)
    KF["brass"].torus((0.0, -29.2, 3.0 + 5.05), (0, 0, 1), 0.14, 0.035, segs_major=10, segs_minor=4)
    _emit_kits(KF, {"brass": mat_brass}, root, "Esmeralda_FlagStaff", uv_scale=0.5)
    _create_animated_flag("Flag_Chile", mat_flag, root, location=(0.0, -29.25, 8.0), width=3.6, height=2.2)

    # Deck-edge railings (detail improvement)
    _add_deck_railing(root, mat_deck, 2.95, 3.9, -20.0, 20.0)

    out_path = os.path.join(OUT_DIR, "esmeralda.glb")
    pbr.export_glb(out_path, export_animations=True, anim_mode="NLA_TRACKS")
    print(f"Exported Esmeralda -> {out_path}")


_GLYPHS = {
    "C": [(0.62, 0.86, 0.40, 1.0), (0.40, 1.0, 0.0, 1.0), (0.0, 1.0, 0.0, 0.0), (0.0, 0.0, 0.40, 0.0), (0.40, 0.0, 0.62, 0.14)],
    "O": [(0.14, 1.0, 0.48, 1.0), (0.48, 1.0, 0.62, 0.84), (0.62, 0.84, 0.62, 0.16), (0.62, 0.16, 0.48, 0.0),
          (0.48, 0.0, 0.14, 0.0), (0.14, 0.0, 0.0, 0.16), (0.0, 0.16, 0.0, 0.84), (0.0, 0.84, 0.14, 1.0)],
    "H": [(0.0, 0.0, 0.0, 1.0), (0.62, 0.0, 0.62, 1.0), (0.0, 0.5, 0.62, 0.5)],
    "R": [(0.0, 0.0, 0.0, 1.0), (0.0, 1.0, 0.44, 1.0), (0.44, 1.0, 0.60, 0.86), (0.60, 0.86, 0.60, 0.62),
          (0.60, 0.62, 0.44, 0.50), (0.44, 0.50, 0.0, 0.50), (0.32, 0.50, 0.62, 0.0)],
    "A": [(0.0, 0.0, 0.31, 1.0), (0.31, 1.0, 0.62, 0.0), (0.11, 0.36, 0.51, 0.36)],
    "N": [(0.0, 0.0, 0.0, 1.0), (0.62, 0.0, 0.62, 1.0), (0.0, 1.0, 0.62, 0.0)],
    "E": [(0.0, 0.0, 0.0, 1.0), (0.0, 1.0, 0.60, 1.0), (0.0, 0.5, 0.46, 0.5), (0.0, 0.0, 0.60, 0.0)],
}


def _block_text(kit, text, center, right, up, normal, height, depth, thick, spacing=0.15):
    """Raised gilded/brass lettering made of thin stroke boxes, centred on `center`."""
    right, up, normal = Vector(right).normalized(), Vector(up).normalized(), Vector(normal).normalized()
    step = (0.62 + spacing) * height
    total = step * (len(text) - 1) + 0.62 * height
    o = Vector(center) - right * (total * 0.5) - up * (height * 0.5)
    for i, ch in enumerate(text):
        x0 = i * step
        for (a0, b0, a1, b1) in _GLYPHS[ch]:
            p0 = o + right * (x0 + a0 * height) + up * (b0 * height)
            p1 = o + right * (x0 + a1 * height) + up * (b1 * height)
            d = p1 - p0
            ln = d.length
            if ln < 1e-5:
                continue
            d = d / ln
            side = d.cross(normal)
            kit.box_axes((p0 + p1) * 0.5 + normal * (depth * 0.5), d, normal, side, (ln + thick, depth, thick))


def _window(kb, kg, c, right, up, normal, w, h, frame=0.075, bars=True, sill=True, depth=0.045):
    """Brass-framed window with glazing bars and sill on a wall plane (c = centre on wall)."""
    r, u, n = Vector(right).normalized(), Vector(up).normalized(), Vector(normal).normalized()
    c = Vector(c)
    az = r.cross(n)          # right-handed third axis (sizes are symmetric about it)
    kb.box_axes(c + n * 0.014, r, n, az, (w + 2 * frame, depth, h + 2 * frame))
    kg.box_axes(c + n * (0.014 + depth * 0.72), r, n, az, (w, depth * 0.7, h))
    if bars:
        kb.box_axes(c + n * (0.014 + depth * 1.18), r, n, az, (0.036, depth * 0.5, h))
        kb.box_axes(c + n * (0.014 + depth * 1.18), r, n, az, (w, depth * 0.5, 0.036))
    if sill:
        kb.box_axes(c - u * (h * 0.5 + frame + 0.03) + n * 0.045, r, n, az, (w + 2 * frame + 0.14, 0.10, 0.06))


def build_cochrane():
    """Chilean central-battery armoured frigate Almirante Cochrane (1874, 1879 campaign fit)."""
    pbr.clear_scene()
    mat_hull = pbr.get_pbr_material("Cochrane_Iron_Hull", "ironclad_hull", 256)
    mat_casemate = pbr.get_pbr_material("Cochrane_Casemate_Armor", "ironclad_turret", 256)
    mat_deck = pbr.get_pbr_material("Cochrane_Deck", "wood_deck", 256)
    mat_steel = pbr.get_pbr_material("Cochrane_Steel", "dark_steel", 256)
    mat_brass = pbr.get_pbr_material("Cochrane_Brass", "brass_cannon", 256)
    mat_sail = pbr.get_pbr_material("Cochrane_Sail", "canvas_sail", 256)
    mat_flag = pbr.get_pbr_material("Cochrane_Flag_Chile", "flag_chile", 256)
    mat_white = pbr.get_pbr_material("Cochrane_White_Paint", "painted_white", 128)
    mat_ochre = pbr.get_pbr_material("Cochrane_Ochre", "ochre_paint", 128)
    mat_rope = pbr.get_pbr_material("Cochrane_Tarred_Rope", "tarred_rope", 128)
    mat_glass = pbr.get_pbr_material("Cochrane_Glass", "glass_pane", 128)

    root = bpy.data.objects.new("Cochrane_Root", None)
    bpy.context.collection.objects.link(root)

    K = {
        "iron": sk.Kit(0.30), "casemate": sk.Kit(0.30), "steel": sk.Kit(0.5), "brass": sk.Kit(0.6), "wood": sk.Kit(0.35),
        "white": sk.Kit(0.4), "ochre": sk.Kit(0.4), "rope": sk.Kit(0.8), "glass": sk.Kit(0.6), "canvas": sk.Kit(0.35),
    }
    mat_map = {
        "iron": mat_hull, "casemate": mat_casemate, "steel": mat_steel, "brass": mat_brass, "wood": mat_deck,
        "white": mat_white, "ochre": mat_ochre, "rope": mat_rope, "glass": mat_glass, "canvas": mat_sail,
    }

    HL, HB, HF, TUMBLE, DRAFT, RAM = 64.0, 14.0, 2.65, 0.92, 4.5, 2.6
    DL, DB = 59.5, 12.6
    DZ = 2.77               # main deck top in the flat sheer region
    ZL = HF * 0.25

    def top_hull(y):
        return HF + sk.hull_sheer(y, HL, 0.85, 0.65)

    def dz(y):
        return DZ + sk.hull_sheer(y + 0.5, DL, 0.85, 0.65)

    def DW(y):
        return DB * 0.5 * sk.hull_w(y + 0.5, DL)

    def station_hx(bx, z, z_top):
        zz = [-DRAFT, -DRAFT * 0.85, -DRAFT * 0.35, ZL, z_top]
        fx = [0.0, 0.45 * bx, 0.92 * bx, bx, bx * TUMBLE]
        if z <= zz[0]:
            return 0.0
        if z >= zz[-1]:
            return bx * TUMBLE
        for i in range(4):
            if zz[i] <= z <= zz[i + 1]:
                return fx[i] + (fx[i + 1] - fx[i]) * (z - zz[i]) / (zz[i + 1] - zz[i])
        return bx * TUMBLE

    def hull_x(y, z):
        return station_hx(HB * 0.5 * sk.hull_w(y, HL), z, top_hull(y))

    def edge(y):
        return (max(hull_x(y, top_hull(y) - 0.03) - 0.05, 0.25), top_hull(y) - 0.02)

    def rail_path(corners, gap=1.05):
        """Evenly sampled polyline through corner points (for stanchion rails)."""
        pts = []
        for i in range(len(corners) - 1):
            a, b = Vector(corners[i]), Vector(corners[i + 1])
            n = max(1, int(round((b - a).length / gap)))
            for k in range(0 if i == 0 else 1, n + 1):
                pts.append(tuple(a.lerp(b, k / n)))
        return pts

    # 1. Core hull & deck (same dimensions as the original ship so physics stay identical)
    hull_bm = _create_hull_mesh(length=HL, beam=HB, draft=DRAFT, freeboard=HF, ram_prow=RAM, tumblehome=TUMBLE)
    _new_mesh_obj("Cochrane_Hull", hull_bm, mat_hull, parent=root, smooth=True, uv_scale=0.14)
    deck_bm = _create_hull_mesh(length=DL, beam=DB, draft=0.05, freeboard=0.22, ram_prow=0.0, tumblehome=1.0)
    _new_mesh_obj("Cochrane_Deck", deck_bm, mat_deck, parent=root, location=(0.0, -0.5, 2.55), smooth=False, uv_scale=0.24)

    # 1b. Waterline armour belt (raised, riveted, butt-strapped), upper plating rivets & seams, bow ram reinforcement
    z0b, z1b, th, emb = 0.08, 1.58, 0.070, 0.20
    for side in (-1, 1):
        secs = []
        for yy in sk.yrange(-27.2, 21.8, 0.8):
            bx = HB * 0.5 * sk.hull_w(yy, HL)
            zt = top_hull(yy)
            x0, x1 = station_hx(bx, z0b, zt), station_hx(bx, z1b, zt)
            secs.append([(side * (x0 + th), yy, z0b), (side * (x1 + th), yy, z1b),
                         (side * (x1 - emb), yy, z1b), (side * (x0 - emb), yy, z0b)])
        K["steel"].sweep(secs, closed=True, cap_ends=True)
        # vertical butt straps joining the armour plates
        for yy in sk.yrange(-26.4, 21.4, 2.4):
            s2 = []
            for yj in (yy - 0.055, yy + 0.055):
                bxj = HB * 0.5 * sk.hull_w(yj, HL)
                zt = top_hull(yj)
                x0, x1 = station_hx(bxj, z0b + 0.02, zt), station_hx(bxj, z1b - 0.02, zt)
                s2.append([(side * (x0 + th + 0.036), yj, z0b + 0.02), (side * (x1 + th + 0.036), yj, z1b - 0.02),
                           (side * (x1 + th - 0.02), yj, z1b - 0.02), (side * (x0 + th - 0.02), yj, z0b + 0.02)])
            K["steel"].sweep(s2, closed=True, cap_ends=True)
        # belt rivet rows (two lines, staggered)
        for zz, stg in ((1.40, 0.0), (0.26, 0.21)):
            for yy in sk.yrange(-26.9, 21.5, 0.42):
                xx = hull_x(yy, zz) + th
                K["steel"].rivet((side * (xx - 0.012), yy + stg, zz), (side, 0.0, 0.10), r=0.060, h=0.050, segs=4)
        # upper hull plating: rivet rows + vertical plate seams
        for zz in (1.88, 2.36):
            for yy in sk.yrange(-25.6, 21.2, 0.48):
                xr = hull_x(yy, zz)
                K["steel"].rivet((side * (xr - 0.015), yy, zz), (side, 0.0, 0.08), r=0.052, h=0.045, segs=4)
        for yy in sk.yrange(-25.0, 21.2, 2.6):
            sk.hull_strake(K["steel"], side, [yy - 0.05, yy + 0.05], 1.64, top_hull(yy) - 0.10, HL, HB, HF, TUMBLE,
                           thickness=0.022, embed=0.06)
        # narrowing bow belt + rivets up to the stem
        sk.hull_strake(K["steel"], side, sk.yrange(21.8, 29.9, 0.75), 0.72, 1.50, HL, HB, HF, TUMBLE,
                       thickness=0.060, embed=0.18)
        for yy in sk.yrange(22.0, 29.4, 0.55):
            K["steel"].rivet((side * (hull_x(yy, 1.34) + 0.050), yy, 1.34), (side, 0.0, 0.12), r=0.055, h=0.045, segs=4)
        # stern counter rivets
        for zz in (1.95, 2.75):
            for yy in sk.yrange(-30.9, -27.4, 0.55):
                K["steel"].rivet((side * (hull_x(yy, zz) - 0.015), yy, zz), (side, 0.0, 0.08), r=0.052, h=0.045, segs=4)

    # ram stem reinforcement bar with bolts and steel ram head
    stem_pts = [(0.0, 31.95, 3.42), (0.0, 32.55, 2.25), (0.0, 33.42, 1.00), (0.0, 34.22, -0.50),
                (0.0, 34.66, -2.30), (0.0, 34.72, -4.12)]
    K["steel"].tube(stem_pts, 0.25, segs=8, radii=[0.33, 0.30, 0.28, 0.27, 0.26, 0.23])
    K["steel"].sphere((0.0, 34.72, -4.16), 0.30, segs=10, rings=6, scale=(0.86, 1.12, 0.90))
    for side in (-1, 1):
        for p, nr in zip(stem_pts[:-1], [(side, -0.18, 0.55), (side, -0.10, 0.28), (side, -0.05, 0.12),
                                         (side, 0.0, 0.0), (side, 0.04, -0.12)]):
            K["steel"].rivet((p[0] + side * 0.255, p[1], p[2]), nr, r=0.068, h=0.058, segs=4)

    # 1c. Stern transom ornament: gilded name COCHRANE, mouldings, wreath crest and cabin windows
    K["brass"].box((0.0, -32.03, 2.40), (4.30, 0.075, 0.070))
    K["brass"].box((0.0, -32.03, 3.00), (4.56, 0.080, 0.080))
    K["brass"].box((0.0, -32.03, 1.66), (4.50, 0.075, 0.070))
    _block_text(K["brass"], "COCHRANE", (0.0, -32.035, 2.68), (1, 0, 0), (0, 0, 1), (0, -1, 0),
                height=0.34, depth=0.085, thick=0.058, spacing=0.15)
    # laurel wreath / crest between the name and the taffrail
    K["brass"].torus((0.0, -32.06, 3.13), (0, 1, 0), 0.16, 0.034, segs_major=14, segs_minor=4)
    K["brass"].sphere((0.0, -32.07, 3.13), 0.075, segs=8, rings=5, scale=(1.0, 0.45, 1.0))
    for s in (-1, 1):
        K["brass"].tube([(s * 0.16, -32.05, 3.13), (s * 0.34, -32.04, 3.20), (s * 0.50, -32.04, 3.10), (s * 0.46, -32.04, 2.99)], 0.034, segs=5)
        # transom cabin windows with brass frames and glass
        c = Vector((s * 1.58, -32.0, 2.02))
        K["brass"].box((c.x, -32.03, c.z), (0.56, 0.06, 0.58))
        K["glass"].box((c.x, -32.065, c.z), (0.42, 0.035, 0.44))
        K["brass"].box((c.x, -32.085, c.z), (0.028, 0.03, 0.44))
        K["brass"].box((c.x, -32.085, c.z), (0.42, 0.03, 0.028))
        K["brass"].box((c.x, -32.04, c.z - 0.33), (0.72, 0.09, 0.06))
        # gilded quarter scrolls on the hull sides near the stern
        xx = hull_x(-28.4, 2.42)
        K["brass"].torus((side * (xx + 0.055), -28.4, 2.42), (side, 0.25, 0), 0.24, 0.045, segs_major=14, segs_minor=4)
        K["brass"].sphere((side * (xx + 0.075), -28.4, 2.42), 0.11, segs=8, rings=5, scale=(0.55, 1.0, 1.0))

    # 2. Central armoured casemate: bolt rows, butt straps, base moulding, gun-port embrasures
    CY0, CY1, CZ0, CZ1, CXW = -7.75, 10.75, 2.575, 5.125, 5.80
    casemate_bm = _create_box(11.6, 18.5, 2.55)
    _new_mesh_obj("Casemate_Armor", casemate_bm, mat_casemate, parent=root, location=(0.0, 1.5, 3.85), smooth=False, uv_scale=0.25)
    udek_bm = _create_box(11.2, 18.0, 0.25)
    _new_mesh_obj("Casemate_UpperDeck", udek_bm, mat_deck, parent=root, location=(0.0, 1.5, 5.20), smooth=False, uv_scale=0.3)
    UZ = 5.325
    UDY0, UDY1 = -7.5, 10.5

    G_H = 3.95
    GUNS = [(-4.0, 0.18), (1.5, 0.0), (7.0, -0.22)]          # (y, yaw_off) matching the original gun arcs
    for side in (-1, 1):
        # rivet rows above and below the gun ports along both casemate sides
        for zz, sp in ((2.97, 0.46), (4.98, 0.46)):
            for yy in sk.yrange(CY0 + 0.30, CY1 - 0.30, sp):
                K["steel"].rivet((side * (CXW + 0.012), yy, zz), (side, 0, 0), r=0.056, h=0.048, segs=4)
    for gy, yaw in GUNS:
        yc = gy - 0.2 * math.tan(yaw)
        for side in (-1, 1):
            # embrasure: armoured frame + dark port opening
            nrm = Vector((side, 0.0, 0.0))
            up = Vector((0.0, 0.0, 1.0))
            tan = Vector((0.0, 1.0, 0.0))
            zax = tan.cross(nrm)
            K["steel"].box_axes((side * (CXW + 0.040), yc, G_H), tan, nrm, zax, (2.08, 0.10, 1.66))
            K["iron"].box_axes((side * (CXW + 0.030), yc, G_H), tan, nrm, zax, (1.74, 0.06, 1.32))
            K["brass"].box_axes((side * (CXW + 0.095), yc, G_H + 0.70), tan, nrm, zax, (1.92, 0.05, 0.065))
            K["steel"].box_axes((side * (CXW + 0.085), yc, G_H - 0.70), tan, nrm, zax, (1.96, 0.10, 0.08))
            # bolts round the embrasure frame
            for oy in (-0.99, -0.55, 0.0, 0.55, 0.99):
                for oz in (-0.76, 0.76):
                    K["steel"].rivet((side * (CXW + 0.090), yc + oy, G_H + oz), nrm, r=0.050, h=0.045, segs=4)
            for oz in (-0.38, 0.0, 0.38):
                for oy in (-0.99, 0.99):
                    K["steel"].rivet((side * (CXW + 0.090), yc + oy, G_H + oz), nrm, r=0.050, h=0.045, segs=4)
            # raised armoured shutter hinged on the lintel, swung up & out like a visor
            p_h = Vector((side * (CXW + 0.045), yc, G_H + 0.83))
            phi = math.radians(112.0)
            zdir = nrm * math.sin(phi) - up * math.cos(phi)
            ndir = nrm * math.cos(phi) + up * math.sin(phi)
            centre = p_h + zdir * 0.68
            sax = tan.cross(zdir)
            K["casemate"].box_axes(centre, tan, zdir, sax, (1.90, 1.36, 0.085))
            K["steel"].box_axes(centre + ndir * 0.055, tan, zdir, sax, (1.68, 0.92, 0.045))
            K["steel"].box_axes(centre + ndir * 0.085, tan, zdir, sax, (0.09, 1.14, 0.035))
            for oy in (-0.62, -0.31, 0.0, 0.31, 0.62):
                K["steel"].box_axes(centre + ndir * 0.095, tan, zdir, sax, (0.075, 1.22, 0.040))
            for oy in (-0.82, 0.82):
                K["steel"].rivet(centre + tan * oy + ndir * 0.06 + zdir * 0.52, ndir, r=0.050, h=0.045, segs=4)
                K["steel"].rivet(centre + tan * oy + ndir * 0.06 - zdir * 0.52, ndir, r=0.050, h=0.045, segs=4)
            for oy in (-0.72, 0.72):
                K["brass"].cyl(p_h + tan * (oy - 0.11), p_h + tan * (oy + 0.11), 0.065, 0.065, segs=8)
                K["brass"].sphere(p_h + tan * (oy - 0.12), 0.075, segs=6, rings=4)
            # shutter stay arm
            K["steel"].cyl(centre + zdir * 0.54 - tan * 0.55 - ndir * 0.03, p_h + up * 0.42 - tan * 0.55, 0.028, 0.028, segs=5)

    for side in (-1, 1):
        # side plate seams (vertical butt straps), base apron and top cornice
        for yy in (-7.05, -2.30, 4.42, 9.62):
            K["steel"].box((side * (CXW + 0.022), yy, 3.85), (0.045, 0.085, 2.34))
        K["steel"].box((side * (CXW + 0.035), 1.5, 2.80), (0.09, 18.56, 0.13))
        K["steel"].box((side * (CXW + 0.030), 1.5, 5.075), (0.08, 18.60, 0.10))
        # cornice bolts
        for yy in sk.yrange(CY0 + 0.3, CY1 - 0.3, 0.46):
            K["steel"].rivet((side * (CXW + 0.070), yy, 5.075), (side, 0, 0), r=0.052, h=0.045, segs=4)

    # casemate forward & aft transverse walls: plate seams, bolt rows, gilded forward crest
    for yface, ny, xrow in ((CY1, 1.0, sk.yrange(-5.4, 5.4, 0.45)), (CY0, -1.0, sk.yrange(-5.4, 5.4, 0.45))):
        for xx in (-3.7, 0.0, 3.7):
            K["steel"].box((xx, yface + ny * 0.022, 3.86), (0.085, 0.045, 2.36))
        for zz in (2.97, 4.98):
            for xx in xrow:
                K["steel"].rivet((xx, yface + ny * 0.012, zz), (0, ny, 0), r=0.056, h=0.048, segs=4)
        K["steel"].box((0.0, yface + ny * 0.035, 2.80), (11.62, 0.09, 0.13))
        K["steel"].box((0.0, yface + ny * 0.030, 5.075), (11.62, 0.08, 0.10))
        for xx in sk.yrange(-5.4, 5.4, 0.46):
            K["steel"].rivet((xx, yface + ny * 0.070, 5.075), (0, ny, 0), r=0.052, h=0.045, segs=4)

    # forward casemate face: "COCHRANE" name board between the two forward ports + brass scroll
    _block_text(K["brass"], "COCHRANE", (0.0, CY1 + 0.075, 4.30), (-1, 0, 0), (0, 0, 1), (0, 1, 0),
                height=0.32, depth=0.075, thick=0.054, spacing=0.15)
    for zz in (4.06, 4.56):
        K["brass"].box((0.0, CY1 + 0.035, zz), (2.20, 0.065, 0.065))
    for s in (-1, 1):
        K["brass"].torus((s * 2.75, CY1 + 0.05, 4.31), (0, 1, 0), 0.26, 0.05, segs_major=14, segs_minor=4)
        K["brass"].sphere((s * 2.75, CY1 + 0.07, 4.31), 0.11, segs=8, rings=5, scale=(1.0, 0.5, 1.0))
        K["brass"].tube([(s * 0.30, CY1 + 0.05, 4.31), (s * 0.55, CY1 + 0.05, 4.42), (s * 0.72, CY1 + 0.05, 4.31),
                         (s * 0.55, CY1 + 0.05, 4.20), (s * 0.30, CY1 + 0.05, 4.31)], 0.036, segs=5)

    # casemate roof ledge: rivets on the exposed armor ledge, steel coaming and pipe rail round the hurricane deck
    for yy in sk.yrange(CY0 + 0.25, CY1 - 0.25, 0.48):
        for side in (-1, 1):
            K["steel"].rivet((side * 5.70, yy, CZ1 + 0.008), (0, 0, 1), r=0.052, h=0.045, segs=4)
    for xx in sk.yrange(-5.2, 5.2, 0.48):
        K["steel"].rivet((xx, CY1 - 0.10, CZ1 + 0.008), (0, 0, 1), r=0.052, h=0.045, segs=4)
        K["steel"].rivet((xx, CY0 + 0.10, CZ1 + 0.008), (0, 0, 1), r=0.052, h=0.045, segs=4)
    # steel rim around the upper deck slab
    RX, RY0, RY1 = 5.60, UDY0, UDY1
    K["steel"].box((-RX - 0.02, 1.5, UZ + 0.03), (0.12, 18.10, 0.30))
    K["steel"].box((RX + 0.02, 1.5, UZ + 0.03), (0.12, 18.10, 0.30))
    K["steel"].box((0.0, RY1 + 0.02, UZ + 0.03), (11.48, 0.12, 0.30))
    K["steel"].box((0.0, RY0 - 0.02, UZ + 0.03), (11.48, 0.12, 0.30))
    # low steel coaming around the roof planking
    K["wood"].box((0.0, 1.5, UZ + 0.018), (10.86, 17.66, 0.036))
    # pipe railing with openings for the two roof ladders and the bridge scaffold
    RX_RAIL = 5.40
    for side in (-1, 1):
        runs = [(-7.34, -6.62), (-5.78, -1.25), (0.85, 10.34)]
        for ya, yb in runs:
            pts = [(side * RX_RAIL, yy, UZ + 0.05) for yy in sk.yrange(ya, yb, 1.05)]
            sk.stanchion_rail(K["steel"], K["steel"], pts, height=0.76, mid_rail=True, top_r=0.045, post_r=0.036)
    sk.stanchion_rail(K["steel"], K["steel"], rail_path([(-RX_RAIL, 10.34, UZ + 0.05), (RX_RAIL, 10.34, UZ + 0.05)]),
                      height=0.76, mid_rail=True, top_r=0.045, post_r=0.036)
    sk.stanchion_rail(K["steel"], K["steel"], rail_path([(-RX_RAIL, -7.34, UZ + 0.05), (RX_RAIL, -7.34, UZ + 0.05)]),
                      height=0.76, mid_rail=True, top_r=0.045, post_r=0.036)

    # 3. White armoured pilothouse / bridge on the hurricane deck (Cochrane_Bridge carved to a proper wheelhouse)
    BY = 8.25
    bridge_bm = _create_box(7.8, 2.55, 1.56)
    _new_mesh_obj("Cochrane_Bridge", bridge_bm, mat_white, parent=root, location=(0.0, BY, UZ + 0.78), smooth=False, uv_scale=0.4)
    K["wood"].box((0.0, BY, UZ + 0.055), (8.08, 2.82, 0.11))
    K["wood"].box((0.0, BY, UZ + 1.615), (8.26, 3.00, 0.12))
    K["brass"].box((0.0, BY + 1.52, UZ + 1.555), (8.20, 0.05, 0.075))
    K["brass"].box((0.0, BY - 1.52, UZ + 1.555), (8.20, 0.05, 0.075))
    for sx_ in (-1, 1):
        K["brass"].box((sx_ * 4.115, BY, UZ + 1.555), (0.05, 3.02, 0.075))
        K["brass"].box((sx_ * 3.93, BY, UZ + 0.11), (0.05, 2.62, 0.075))
    K["brass"].box((0.0, BY + 1.305, UZ + 0.11), (7.92, 0.05, 0.075))
    # forward windows (facing the bow, +Y)
    for xx in (-2.92, -0.98, 0.98, 2.92):
        _window(K["brass"], K["glass"], (xx, BY + 1.275, UZ + 0.96), (1, 0, 0), (0, 0, 1), (0, 1, 0), 1.02, 0.72)
    # side windows (port & starboard)
    for side in (-1, 1):
        for yy in (BY - 0.56, BY + 0.56):
            _window(K["brass"], K["glass"], (side * 3.90, yy, UZ + 0.96), (0, 1, 0), (0, 0, 1), (side, 0, 0), 0.78, 0.72)
    # aft face: door with glazed upper light, brass handle, plus two windows
    K["brass"].box((0.0, BY - 1.290, UZ + 0.65), (0.98, 0.06, 1.24))
    K["wood"].box((0.0, BY - 1.318, UZ + 0.44), (0.80, 0.040, 0.76))
    K["glass"].box((0.0, BY - 1.318, UZ + 1.02), (0.56, 0.036, 0.40))
    K["brass"].box((0.0, BY - 1.346, UZ + 0.82), (0.82, 0.026, 0.05))
    K["brass"].box((0.0, BY - 1.346, UZ + 1.02), (0.034, 0.026, 0.40))
    K["brass"].sphere((0.31, BY - 1.355, UZ + 0.52), 0.046, segs=6, rings=4)
    for xx in (-2.35, 2.35):
        _window(K["brass"], K["glass"], (xx, BY - 1.275, UZ + 0.96), (1, 0, 0), (0, 0, 1), (0, -1, 0), 0.86, 0.72)
    # bridge roof pipe rail (with a landing gap for the aft access ladder)
    RT = UZ + 1.675
    rr = rail_path([(3.22, 6.90, RT), (3.98, 6.90, RT), (3.98, 9.62, RT), (-3.98, 9.62, RT), (-3.98, 6.90, RT), (2.42, 6.90, RT)])
    sk.stanchion_rail(K["brass"], K["brass"], rr, height=0.66, mid_rail=True, top_r=0.042, post_r=0.032, finial=True)
    # engine telegraph, pelorus compass and binnacle on the bridge roof
    K["brass"].lathe((0.62, BY + 0.52, RT), (0, 0, 1), [(0.0, 0.19), (0.05, 0.23), (0.10, 0.14), (0.40, 0.12), (0.46, 0.18), (0.53, 0.16), (0.56, 0.0)], segs=12)
    K["steel"].cyl((0.62, BY + 0.50, RT + 0.54), (0.62, BY + 0.70, RT + 0.70), 0.028, 0.022, segs=6)
    K["brass"].sphere((0.62, BY + 0.71, RT + 0.71), 0.06, segs=6, rings=4)
    K["brass"].lathe((-0.75, BY + 0.35, RT), (0, 0, 1), [(0.0, 0.16), (0.06, 0.20), (0.10, 0.08), (0.78, 0.065), (0.84, 0.11), (0.88, 0.10), (0.90, 0.0)], segs=10)
    K["brass"].torus((-0.75, BY + 0.35, RT + 0.97), (0, 0, 1), 0.16, 0.028, segs_major=14, segs_minor=4)
    K["glass"].cyl((-0.75, BY + 0.35, RT + 0.90), (-0.75, BY + 0.35, RT + 0.935), 0.10, 0.10, segs=10)
    # aft access ladder from the roof deck to the bridge roof
    sk.ladder(K["wood"], (2.82, 5.72, UZ), (2.82, 6.93, RT + 0.01), width=0.60, rungs=7, rail_r=0.042, rung_r=0.028, side_axis=(1, 0, 0))
    for dx in (-0.36, 0.36):
        K["wood"].box((2.82 + dx, 5.72, UZ + 0.03), (0.12, 0.46, 0.06))
    # steering wheel & binnacle on the hurricane deck abaft the bridge (helmsman faces forward)
    sk.ship_wheel(K["wood"], K["brass"], (0.0, 6.22, UZ + 1.08), radius=0.62, axis=(0, 1, 0))
    K["wood"].box((0.0, 6.22, UZ + 0.46), (0.30, 0.34, 1.09))
    K["brass"].box((0.0, 6.40, UZ + 0.98), (0.46, 0.10, 0.10))
    sk.binnacle(K["wood"], K["brass"], (0.0, 5.42, UZ), h=0.95)
    for sx_ in (-1, 1):
        K["brass"].sphere((sx_ * 0.21, 5.42, UZ + 1.30), 0.115, segs=8, rings=5, scale=(1.0, 1.0, 0.78))
    # roof grating hatch & cowl ventilators
    sk.grating_hatch(K["wood"], K["wood"], K["iron"], (0.0, 4.10, UZ), 1.45, 1.80, h=0.24)
    for sx_ in (-1, 1):
        sk.cowl_vent(K["white"], (sx_ * 3.05, 4.55, UZ), height=1.22, r=0.20, face=(sx_ * 0.9, 0.25, 1.0), bend=0.46, trim=K["brass"])
    # two small brass saluting / boat howitzers on steel pedestals at the forward corners of the roof
    for side in (-1, 1):
        c = Vector((side * 4.72, 9.80, UZ))
        K["steel"].lathe(c, (0, 0, 1), [(0.0, 0.28), (0.06, 0.28), (0.10, 0.16), (0.52, 0.12), (0.58, 0.17), (0.64, 0.15), (0.66, 0.0)], segs=10)
        K["steel"].box((c.x, c.y, UZ + 0.70), (0.10, 0.40, 0.20))
        for sy_ in (-0.2, 0.2):
            K["steel"].box((c.x, c.y + sy_, UZ + 0.80), (0.11, 0.05, 0.26))
        gdir = Vector((side * 0.70, 0.66, 0.24)).normalized()
        sk.gun_barrel(K["brass"], (c.x, c.y - 0.08, UZ + 0.84), gdir, 1.36, 0.105, 0.070, "bronze", segs=12)
        K["steel"].band((c.x, c.y - 0.08, UZ + 0.84), gdir, 0.10, 0.135, 0.42, 0.50, segs=10)

    # 4. Six 9-inch 250-lb Armstrong rifled breech-loaders in the casemate (node origins unchanged)
    port_group = bpy.data.objects.new("Port_Guns", None)
    bpy.context.collection.objects.link(port_group)
    port_group.parent = root
    stbd_group = bpy.data.objects.new("Starboard_Guns", None)
    bpy.context.collection.objects.link(stbd_group)
    stbd_group.parent = root

    for idx, (gy, yaw) in enumerate(GUNS):
        for side, grp, tag in ((-1, port_group, "Port_Gun_"), (1, stbd_group, "Stbd_Gun_")):
            if side < 0:
                direction = Vector((-math.cos(yaw), -math.sin(yaw), 0.0))
            else:
                direction = Vector((math.cos(yaw), -math.sin(yaw), 0.0))
            kg = sk.Kit(0.6)
            sk.gun_barrel(kg, (0.0, 0.0, 0.0), direction, 3.2, 0.24, 0.16, "rbl9", segs=16)
            # bronze/steel reinforcing hoop at the breech, trunnions, sight blade and elevating arc
            kg.band((0.0, 0.0, 0.0), direction, 0.238, 0.292, 0.47, 0.62, segs=16)
            tr_c = direction * 0.72
            kg.cyl(tr_c + Vector((0, -0.34, 0)), tr_c + Vector((0, 0.34, 0)), 0.095, 0.095, segs=10)
            kg.box(tr_c + Vector((0, 0, 0.30)), (0.05, 0.04, 0.14))
            kg.cyl(direction * 0.06 + Vector((0, 0, -0.10)), direction * 0.06 + Vector((0, 0, -0.34)), 0.055, 0.055, segs=8)
            kg.sphere(direction * 0.06 + Vector((0, 0, -0.37)), 0.085, segs=8, rings=5, scale=(1.0, 1.0, 0.8))
            kg.emit(f"{tag}{idx}", mat_steel, parent=grp, location=(side * 5.6, gy, G_H), smooth=True, uv_scale=0.6)
            # steel trunnion caps / carriage cheeks bolted just inside the embrasure
            yc = gy - 0.2 * math.tan(yaw)
            K["steel"].box_axes((side * 5.86, yc, G_H - 0.30), Vector((0.0, 1.0, 0.0)), Vector((side, 0, 0)), Vector((0, 0, -side)), (0.56, 0.16, 0.52))



    # 5. Twin ochre funnels with black tops, brass crowns, base casings, steam pipes, ladders and guys
    # Empty gameplay marker at the rim of the forward funnel (smoke origin; name preserved for main.ts / ShipController)
    tip = bpy.data.objects.new("Smokestack_Tip", None)
    bpy.context.collection.objects.link(tip)
    tip.parent = root
    tip.location = (0.0, -2.8, 13.72)
    FNY = (-2.8, -6.15)          # second funnel nudged 0.35 m forward so its casing sits on the roof
    for idx, sy in enumerate(FNY):
        sb = _create_cylinder(1.05, 0.96, 8.2, segs=24)
        _new_mesh_obj(f"Smokestack_{idx}", sb, mat_ochre, parent=root, location=(0.0, sy, 5.2), smooth=True, uv_scale=0.3)
        # brass crown ring kept as its own node (same name as before)
        kc = sk.Kit(0.55)
        kc.lathe((0.0, 0.0, 0.0), (0, 0, 1), [(0.0, 1.035), (0.18, 1.06), (0.28, 1.14), (0.36, 1.15), (0.40, 1.02),
                                                (0.40, 0.92), (0.0, 0.92)], segs=24, closed=True)
        kc.emit(f"Smokestack_Collar_{idx}", mat_brass, parent=root, location=(0.0, sy, 13.2), smooth=True, uv_scale=0.5)

        def fr(h):
            return 1.05 - 0.09 * (h / 8.2)

        # steel base casing with rivets
        K["steel"].lathe((0.0, sy, UZ), (0, 0, 1), [(0.0, 1.42), (0.07, 1.42), (0.13, 1.34), (0.36, 1.34), (0.44, 1.18), (0.48, 1.07)],
                         segs=24, cap_start=True, cap_end=False)
        K["steel"].band((0.0, sy, UZ), (0, 0, 1), 1.26, 1.385, 0.16, 0.25, segs=24)
        for k in range(18):
            a = sk.TAU * k / 18.0 + 0.1
            er = Vector((math.cos(a), math.sin(a), 0.0))
            K["steel"].rivet(Vector((er.x * 1.34, sy + er.y * 1.34, UZ + 0.33)), er, r=0.055, h=0.045, segs=4)
        # black top jacket (local z measured from the funnel base at 5.2)
        K["steel"].lathe((0.0, sy, 5.2), (0, 0, 1), [(7.02, fr(7.02) + 0.035), (7.96, fr(7.96) + 0.035), (8.16, 1.055), (8.16, 0.90),
                                                     (7.96, fr(7.96) - 0.04), (7.02, fr(7.02) - 0.04)], segs=24, closed=True)
        K["brass"].band((0.0, sy, 5.2), (0, 0, 1), fr(7.02) - 0.015, fr(7.02) + 0.075, 6.95, 7.09, segs=24)
        for hh in (1.35, 3.05, 4.75, 6.35):
            K["ochre"].band((0.0, sy, 5.2), (0, 0, 1), fr(hh) - 0.02, fr(hh) + 0.050, hh - 0.065, hh + 0.065, segs=24)
        # dark mouth with spark-arrestor cross bars
        K["steel"].lathe((0.0, sy, 5.2), (0, 0, 1), [(8.13, 0.965), (8.08, 0.82), (7.99, 0.0)], segs=24, cap_start=False, cap_end=True)
        K["steel"].box((0.0, sy, 5.2 + 8.12), (0.055, 1.86, 0.055))
        K["steel"].box((0.0, sy, 5.2 + 8.13), (1.86, 0.055, 0.055))
        # steel ladder up the aft face of each funnel
        for sx_ in (-0.23, 0.23):
            pts = [Vector((sx_, sy - fr(h) - 0.075, 5.2 + h)) for h in (0.75, 2.4, 4.1, 5.8, 7.3, 7.95)]
            K["steel"].tube(pts, 0.035, segs=5)
        for hr in sk.yrange(1.05, 7.80, 0.40):
            yb_ = sy - fr(hr) - 0.12
            K["steel"].cyl((-0.25, yb_, 5.2 + hr), (0.25, yb_, 5.2 + hr), 0.028, 0.028, segs=5)
        # boiler steam pipe, relief valve & brass whistle (forward funnel) / auxiliary exhaust (after funnel)
        if idx == 0:
            pa = Vector((0.70, sy + 0.74, UZ + 0.02))
            pb = Vector((0.70, sy + 0.74, 12.02))
            K["steel"].cyl(pa, pb, 0.080, 0.080, segs=10)
            K["steel"].tube([pb, pb + Vector((0, 0, 0.36)), pb + Vector((0.02, -0.05, 0.60)), pb + Vector((0.17, -0.13, 0.66))], 0.072, segs=8)
            for hh in (1.6, 3.6, 5.6):
                K["steel"].band(pa, (0, 0, 1), 0.06, 0.125, hh, hh + 0.11, segs=8)
            K["brass"].cyl((0.70, sy + 0.74, 12.20), (0.70, sy + 0.74, 12.62), 0.052, 0.052, segs=8)
            K["brass"].sphere((0.70, sy + 0.74, 12.14), 0.125, segs=8, rings=5, scale=(1.0, 1.0, 0.62))
            K["brass"].cyl((0.70, sy + 0.74, 12.66), (0.70, sy + 0.74, 12.98), 0.105, 0.036, segs=8)
            K["steel"].box((0.70, sy + 0.74, 5.52), (0.30, 0.22, 0.08))
        else:
            pe = Vector((-0.56, sy - 0.88, UZ + 0.02))
            K["steel"].cyl(pe, Vector((-0.56, sy - 0.88, 9.85)), 0.095, 0.085, segs=10)
            K["steel"].tube([Vector((-0.56, sy - 0.88, 9.85)), Vector((-0.56, sy - 0.88, 10.18)), Vector((-0.50, sy - 1.06, 10.36)),
                             Vector((-0.34, sy - 1.16, 10.40))], 0.082, segs=8)
            K["brass"].band(pe, (0, 0, 1), 0.080, 0.135, 2.2, 2.33, segs=10)
            K["steel"].box((-0.56, sy - 0.88, 5.54), (0.34, 0.24, 0.08))
        # four wire guys to deck eyebolts
        top_dy = {0: ((1.9, -5.85), (-1.9, -5.85), (1.35, -4.15), (-1.35, -4.15)),
                  1: ((1.9, 5.85), (-1.9, 5.85), (1.35, 4.15), (-1.35, 4.15))}[idx]
        for k, (dyv, ay) in enumerate(top_dy):
            sx_ = 1.0 if k % 2 == 0 else -1.0
            r_top = fr(7.18)
            tt = (r_top + 0.02) / math.hypot(dyv, ay)
            tp = Vector((sx_ * abs(dyv) * tt, sy + ay * tt, 5.2 + 7.18))
            yb_ = sy + ay * 0.72
            bp = Vector((sx_ * 4.25, yb_, UZ + 0.06 if yb_ > -7.55 else dz(yb_) + 0.07))
            K["rope"].sag_rope(tp, bp, sag=0.06, r=0.028, n=9, segs=5)
            K["steel"].torus(bp + Vector((0, 0, 0.05)), (0, 0, 1), 0.085, 0.028, segs_major=8, segs_minor=4)
            K["rope"].torus(tp, (0, 0, 1), r_top + 0.01, 0.030, segs_major=20, segs_minor=4)

    # 6. Three masts (fore & main square-rigged, mizzen square topsailer) with steel fighting tops and furled sails
    masts = [
        # name, my, mh, top_f, top_r, [(z_frac, half_yard), ...]
        ("Mast_Fore", 19.0, 24.5, 0.52, 1.80, [(0.42, 6.15), (0.70, 4.55), (0.88, 3.25)]),
        ("Mast_Main", 2.0, 26.5, 0.50, 1.88, [(0.40, 6.50), (0.68, 4.75), (0.87, 3.40)]),
        ("Mast_Mizzen", -19.5, 20.5, 0.60, 1.34, [(0.46, 4.70), (0.76, 3.40)]),
    ]
    MBASE = 2.6
    TOPZ = {m[1]: MBASE + m[2] * m[3] for m in masts}
    for m_name, my, mh, top_f, top_r, yards in masts:
        base = MBASE
        top_z = TOPZ[my]
        m_bm = _create_cylinder(0.34, 0.14, mh, segs=14)
        _new_mesh_obj(m_name, m_bm, mat_ochre, parent=root, location=(0.0, my, base), smooth=True, uv_scale=0.3)
        # iron cap, black mast hoops, white topgallant pole with brass truck
        K["steel"].band((0.0, my, base), (0, 0, 1), 0.28, 0.41, mh - 0.20, mh + 0.16, segs=14)
        sk.mast_hoops(K, my, base, mh, (0.12, 0.24, top_f - 0.06, 0.72, 0.86), 0.34, 0.14, key="steel", extra=0.035, half_w=0.070)
        sk.mast_pole(K, my, base, mh, 0.34, 0.14, key="white", bands=(0.30, 0.60), truck=True, truck_key="brass")
        K["steel"].band((0.0, my, base), (0, 0, 1), 0.125, 0.20, mh + 0.55, mh + 0.73, segs=12)
        K["steel"].band((0.0, my, base), (0, 0, 1), 0.090, 0.155, mh + 2.35, mh + 2.51, segs=10)
        # steel mast partners where the mast passes through the deck / roof
        zp = UZ if my == 2.0 else dz(my)
        K["wood"].lathe((0.0, my, zp - 0.02), (0, 0, 1), [(0.0, 0.72), (0.05, 0.72), (0.11, 0.56), (0.20, 0.50)], segs=14, closed=True)
        K["steel"].band((0.0, my, zp), (0, 0, 1), 0.44, 0.53, 0.08, 0.17, segs=14)
        for k in range(10):
            a = sk.TAU * k / 10.0 + 0.2
            er = Vector((math.cos(a), math.sin(a), 0.0))
            K["steel"].rivet(Vector((er.x * 0.53, my + er.y * 0.53, zp + 0.125)), er, r=0.045, h=0.04, segs=4)
        # steel fighting top (open, with rail) + a brass glass / swivel at the forward rail
        sk.fitting_top(K, my, top_z, 0.28, radius=top_r, style="open", structure_key="steel", trim_key="steel", deck_key="wood", parapet_h=0.0)
        if my > -10:
            K["steel"].cyl((0.0, my + top_r * 0.55, top_z + 0.04), (0.0, my + top_r * 0.95, top_z + 0.30), 0.065, 0.048, segs=7)
            K["brass"].band((0.0, my + top_r * 0.55, top_z + 0.04), (0, top_r * 0.40, 0.26), 0.048, 0.085, 0.08, 0.21, segs=8)
        for k, (zf, hl) in enumerate(yards):
            zy = base + mh * zf
            ya = my + 0.36
            K["wood"].cyl((-hl, ya, zy), (0.0, ya, zy), 0.105, 0.150, segs=10)
            K["wood"].cyl((0.0, ya, zy), (hl, ya, zy), 0.150, 0.105, segs=10)
            K["steel"].band((0.0, ya, zy), (1, 0, 0), 0.12, 0.20, -0.22, 0.22, segs=10)
            for s in (-1, 1):
                K["steel"].band((0.0, ya, zy), (1, 0, 0), 0.075, 0.135, s * hl - 0.19, s * hl + 0.11, segs=8)
                K["rope"].cyl((s * 0.20, ya + 0.09, zy + 0.13), (s * hl * 0.95, ya + 0.09, zy + 0.10), 0.020, 0.020, segs=4)
            sk.furled_sail(K["canvas"], K["rope"], 0.0, ya + 0.035, zy - 0.23, hl * 0.86, r=0.235, lobes=5, gaskets=6)
            # clewlines / buntlines from the furled bundle up to the yard
            for s in (-1, 1):
                K["rope"].cyl((s * hl * 0.52, ya + 0.04, zy - 0.20), (s * hl * 0.50, ya - 0.02, zy - 0.04), 0.021, 0.021, segs=4)
                K["rope"].cyl((s * 0.42, ya + 0.04, zy - 0.22), (s * 0.40, ya - 0.02, zy - 0.05), 0.021, 0.021, segs=4)
            if my == 19.0:
                tgt_y, tgt_z = 2.0, TOPZ[2.0]
            elif my == 2.0:
                tgt_y, tgt_z = -19.5, TOPZ[-19.5]
            else:
                tgt_y, tgt_z = 2.0, TOPZ[2.0]
            braces = [(s, (s * (0.55 if my < 10 else 0.46), tgt_y, tgt_z + (0.25 if zf < 0.65 else -0.35))) for s in (-1, 1)]
            sk.rig_yard(K, my, zy, hl, lift_h=2.5, braces=braces, yard_y=0.36, foot_sag=0.46, r=0.025)
        # topmast shrouds with ratlines
        for side in (-1, 1):
            for j, dy in enumerate((-0.46, 0.0, 0.46)):
                a = Vector((side * 0.10, my + dy * 0.22, base + mh + 1.9))
                b = Vector((side * (top_r - 0.12), my + dy, top_z + 0.92))
                K["rope"].cyl(a, b, 0.025, 0.025, segs=4)
            for hh in range(5):
                zz = base + mh + 0.25 + hh * 0.44
                t = (zz - (base + mh + 1.9)) / (top_z + 0.90 - (base + mh + 1.9))
                p0 = Vector((side * (0.10 + (top_r - 0.22) * t), my, zz))
                K["rope"].cyl(p0 + Vector((0, -0.32, 0)), p0 + Vector((0, 0.32, 0)), 0.015, 0.015, segs=4)
        # side shrouds with channels, deadeyes, chainplates and ratlines
        for side in (-1, 1):
            big = my > -10
            sk.add_shroud_set(K, side, my, top_z - 0.24, top_y_half=(0.70 if big else 0.55), top_x=(0.46 if big else 0.36), edge_fn=edge,
                              n=(4 if big else 3), channel_half=(1.72 if big else 1.26), rat_step=0.62, rat_min_dz=1.08,
                              deadeye_r=0.15, shroud_r=0.032, rat_r=0.018, chain_drop=1.0, wood_key="wood", iron_key="steel")

    # 6b. Bowsprit, jibboom, dolphin striker, bowsprit bitts and standing rigging (stays, backstays)
    BOW_ANG = -0.30
    bow_base = Vector((0.0, 28.0, 3.02))
    d_bow = Vector((0.0, -math.sin(BOW_ANG), math.cos(BOW_ANG)))        # (0, .9553, .2955)
    bow_len = 11.5
    bow_tip = bow_base + d_bow * bow_len
    bow_bm = _create_cylinder(0.26, 0.105, bow_len, segs=14)
    bmesh.ops.rotate(bow_bm, verts=bow_bm.verts[:], matrix=Euler((BOW_ANG, 0, 0)).to_matrix())
    _new_mesh_obj("Cochrane_Bowsprit", bow_bm, mat_ochre, parent=root, location=tuple(bow_base), smooth=True, uv_scale=0.4)
    d_jib = Vector((0.0, 0.985, 0.172))
    jib_a = bow_tip - d_jib * 1.1
    jib_b = bow_tip + d_jib * 5.2
    K["ochre"].cyl(jib_a, jib_b, 0.120, 0.062, segs=10)
    K["steel"].band(jib_a, d_jib, 0.085, 0.165, -0.18, 0.18, segs=10)
    K["steel"].band(jib_b, d_jib, 0.045, 0.10, -0.14, 0.14, segs=8)
    K["brass"].sphere(jib_b + d_jib * 0.12, 0.105, segs=8, rings=5)
    for hh, rr in ((1.6, 0.29), (4.2, 0.255), (6.8, 0.22), (9.4, 0.185)):
        q = bow_base + d_bow * hh
        K["steel"].band(q, d_bow, rr - 0.05, rr + 0.038, -0.10, 0.10, segs=12)
    q_bees = bow_base + d_bow * 10.6
    K["wood"].box_axes(q_bees + Vector((0, 0, -0.05)), (1, 0, 0), d_bow, Vector((0, -d_bow.z, d_bow.y)), (1.18, 0.95, 0.22))
    for s in (-1, 1):
        K["wood"].box((s * 0.52, q_bees.y, q_bees.z - 0.05), (0.10, 0.85, 0.30))
    # bowsprit bitts & gammoning at the stem head
    yst = 31.25
    zst = bow_base.z + ((yst - bow_base.y) / d_bow.y) * d_bow.z
    for s in (-1, 1):
        K["steel"].box((s * 0.46, yst, 3.86), (0.20, 0.26, 1.05))
        K["wood"].box((s * 0.46, yst, 4.32), (0.26, 0.32, 0.12))
    K["steel"].box((0.0, yst, zst - 0.02), (1.14, 0.20, 0.16))
    for i in range(4):
        K["rope"].torus(bow_base + d_bow * ((yst + 0.16 - bow_base.y) / d_bow.y + i * 0.085 - 0.12), d_bow, 0.275, 0.036, segs_major=12, segs_minor=4)
    K["rope"].sag_rope((0.34, yst, 4.30), (0.0, yst + 0.30, zst - 0.28), sag=0.08, r=0.034, n=6, segs=5)
    K["rope"].sag_rope((-0.34, yst, 4.30), (0.0, yst + 0.30, zst - 0.28), sag=0.08, r=0.034, n=6, segs=5)
    # dolphin striker (martingale) with spreader and stays
    q_mart = bow_base + d_bow * 8.5
    mart_tip = Vector((0.0, q_mart.y + 0.60, q_mart.z - 3.20))
    K["steel"].cyl(q_mart, mart_tip, 0.078, 0.056, segs=8)
    K["wood"].box((0.0, mart_tip.y, mart_tip.z + 0.15), (1.28, 0.11, 0.11))
    K["brass"].sphere(mart_tip, 0.10, segs=7, rings=4)
    for s in (-1, 1):
        K["rope"].cyl((s * 0.59, mart_tip.y, mart_tip.z + 0.15), jib_b, 0.026, 0.026, segs=5)
        K["rope"].cyl((s * 0.59, mart_tip.y, mart_tip.z + 0.15), Vector((s * 0.26, q_bees.y + 0.1, q_bees.z + 0.2)), 0.024, 0.024, segs=5)
    K["rope"].cyl(mart_tip, jib_a + d_jib * 1.2, 0.028, 0.028, segs=5)
    # bobstay & bowsprit shrouds down to the cutwater / bow
    K["rope"].cyl(bow_base + d_bow * 8.3 + Vector((0, 0, -0.20)), (0.0, 34.42, 0.30), 0.050, 0.050, segs=6)
    for s in (-1, 1):
        K["rope"].cyl(bow_base + d_bow * 6.6 + Vector((s * 0.20, 0, 0)), (s * 0.95, 30.4, 2.62), 0.036, 0.036, segs=5)
        K["rope"].cyl(bow_base + d_bow * 3.9 + Vector((s * 0.24, 0, 0)), (s * 1.55, 28.6, 2.72), 0.034, 0.034, segs=5)

    # 6c. Stays between the masts and to the bowsprit, plus topmast / top backstays to the ship's sides
    def hull_side_pt(side, y, zoff=0.28):
        return Vector((side * (hull_x(y, top_hull(y) - 0.05) + zoff), y, top_hull(y) + 0.06))

    sk.add_stay(K["rope"], (0, 19.0, 2.6 + 24.5 * 0.86), tuple(bow_base + d_bow * 6.2), sag=0.38, r=0.048, segs=6, n=15)
    sk.add_stay(K["rope"], (0, 19.0, 2.6 + 24.5 + 1.6), tuple(bow_base + d_bow * 9.8), sag=0.28, r=0.038, segs=6, n=12)
    sk.add_stay(K["rope"], (0, 19.0, 2.6 + 24.5 + 2.9), tuple(jib_b - d_jib * 0.6), sag=0.20, r=0.032, segs=6, n=11)
    sk.add_stay(K["rope"], (0, 19.0, 2.6 + 24.5 + 1.2), tuple(jib_a + d_jib * 2.2), sag=0.24, r=0.029, segs=6, n=11)
    sk.add_stay(K["rope"], (0, 2.0, 2.6 + 26.5 * 0.88), (0.0, 19.25, 4.55), sag=0.52, r=0.048, segs=6, n=17)
    sk.add_stay(K["rope"], (0, 2.0, 2.6 + 26.5 + 1.5), (0.0, 19.0, TOPZ[19.0] + 0.55), sag=0.34, r=0.038, segs=6, n=13)
    sk.add_stay(K["rope"], (0, 2.0, 2.6 + 26.5 + 2.9), (0.0, 19.0, 2.6 + 24.5 * 0.52 + 2.9), sag=0.24, r=0.030, segs=6, n=11)
    sk.add_stay(K["rope"], (0, -19.5, 2.6 + 20.5 * 0.86), (0.0, 2.25, 5.12), sag=0.22, r=0.042, segs=6, n=13)
    sk.add_stay(K["rope"], (0, -19.5, 2.6 + 20.5 + 1.4), (0.0, 2.0, TOPZ[2.0] + 0.35), sag=0.28, r=0.032, segs=6, n=12)
    for side in (-1, 1):
        K["rope"].cyl((side * 0.14, 19.0, TOPZ[19.0] - 0.1), hull_side_pt(side, 14.7, 0.27), 0.032, 0.032, segs=5)
        K["rope"].cyl((side * 0.11, 19.0, TOPZ[19.0] + 2.4), hull_side_pt(side, 12.7, 0.20), 0.027, 0.027, segs=5)
        K["rope"].cyl((side * 0.14, 2.0, TOPZ[2.0] - 0.1), hull_side_pt(side, -3.4, 0.27), 0.033, 0.033, segs=5)
        K["rope"].cyl((side * 0.11, 2.0, TOPZ[2.0] + 2.4), hull_side_pt(side, -5.5, 0.20), 0.027, 0.027, segs=5)
        K["rope"].cyl((side * 0.12, -19.5, TOPZ[-19.5] - 0.1), hull_side_pt(side, -24.3, 0.24), 0.029, 0.029, segs=5)
        K["rope"].cyl((side * 0.10, -19.5, TOPZ[-19.5] + 2.2), hull_side_pt(side, -26.2, 0.18), 0.025, 0.025, segs=5)
        # bowlines from the fore course yardarms to the bowsprit / fore stay
        K["rope"].sag_rope((side * 6.15 * 0.90, 19.0 + 0.36 + 0.05, 2.6 + 24.5 * 0.42 - 0.2), bow_base + d_bow * 7.4, sag=0.50, r=0.024, n=10, segs=4)
        K["rope"].sag_rope((side * 6.50 * 0.90, 2.0 + 0.36 + 0.05, 2.6 + 26.5 * 0.40 - 0.2), (side * 0.48, 19.6, 4.35), sag=0.42, r=0.024, n=10, segs=4)

    # 7. Main deck: white galley forward, hatches, capstans, cowls, bollards, bell, deckhouses, skylights
    def porthole(kb, kg, c, normal, r=0.14):
        n = Vector(normal).normalized()
        c = Vector(c)
        kb.torus(c + n * 0.02, n, r, 0.040, segs_major=12, segs_minor=4)
        kg.cyl(c - n * 0.01, c + n * 0.035, r * 0.86, r * 0.86, segs=10)

    # forward galley / charthouse (white with varnished roof, skylight, brass portholes and a stove pipe)
    GY = 12.35
    gb = dz(GY)
    K["steel"].box((0.0, GY, gb + 0.05), (3.02, 2.30, 0.10))
    K["white"].box((0.0, GY, gb + 0.58), (2.75, 2.05, 1.05))
    K["wood"].box((0.0, GY, gb + 1.15), (2.95, 2.25, 0.09))
    K["brass"].box((0.0, GY + 1.035, gb + 1.08), (2.80, 0.045, 0.065))
    K["brass"].box((0.0, GY - 1.035, gb + 1.08), (2.80, 0.045, 0.065))
    for sx_ in (-1, 1):
        porthole(K["brass"], K["glass"], (sx_ * 1.385, GY + 0.42, gb + 0.68), (sx_, 0, 0), r=0.13)
        porthole(K["brass"], K["glass"], (sx_ * 1.385, GY - 0.42, gb + 0.68), (sx_, 0, 0), r=0.13)
        # skylight panes on the roof
        K["glass"].box((sx_ * 0.62, GY, gb + 1.20), (0.86, 1.42, 0.055))
        K["brass"].box((sx_ * 0.62, GY, gb + 1.195), (0.03, 1.46, 0.075))
        K["brass"].box((sx_ * 0.62, GY, gb + 1.195), (0.92, 0.03, 0.075))
    K["brass"].box((0.10, GY + 1.035, gb + 0.60), (0.76, 0.045, 1.12))
    K["wood"].box((0.10, GY + 1.065, gb + 0.37), (0.60, 0.042, 0.60))
    K["glass"].box((0.10, GY + 1.063, gb + 0.87), (0.58, 0.038, 0.38))
    K["brass"].box((0.10, GY + 1.090, gb + 0.67), (0.64, 0.026, 0.05))
    K["brass"].box((0.10, GY + 1.090, gb + 0.87), (0.032, 0.026, 0.38))
    K["brass"].sphere((0.32, GY + 1.10, gb + 0.50), 0.042, segs=6, rings=4)
    K["steel"].cyl((0.95, GY - 0.55, gb + 1.15), (0.95, GY - 0.55, gb + 2.15), 0.075, 0.075, segs=8)
    K["steel"].tube([(0.95, GY - 0.55, gb + 2.15), (0.95, GY - 0.55, gb + 2.42), (0.90, GY - 0.70, gb + 2.56), (0.76, GY - 0.80, gb + 2.58)], 0.068, segs=7)
    # grating hatch, capstan, cowls, bell and bollards on the fore deck
    sk.capstan(K["wood"], K["brass"], (0.0, 14.85, gb), r=0.52, h=1.26, bars=6, bar_len=1.42)
    sk.grating_hatch(K["wood"], K["wood"], K["iron"], (0.0, 17.55, gb), 1.42, 1.78, h=0.25)
    for sx_ in (-1, 1):
        sk.cowl_vent(K["white"], (sx_ * 2.15, 13.85, gb), height=1.55, r=0.22, face=(sx_ * 0.6, 1.0, 1.0), bend=0.52, trim=K["brass"])
        sk.bollard_pair(K["steel"], (sx_ * 2.55, 22.6, dz(22.6) + 0.01), axis=(0, 1, 0), spacing=0.56, r=0.145, h=0.44)
    sk.bollard_pair(K["steel"], (0.0, 25.55, dz(25.55) + 0.01), axis=(0, 1, 0), spacing=0.60, r=0.15, h=0.46)
    # ship's bell in a steel arch
    yb_ = 21.3
    zb_ = dz(yb_)
    for sx_ in (-1, 1):
        K["steel"].box((sx_ * 0.46, yb_, zb_ + 0.52), (0.13, 0.19, 1.04))
        K["brass"].sphere((sx_ * 0.46, yb_, zb_ + 1.06), 0.10, segs=7, rings=4)
    K["steel"].box((0.0, yb_, zb_ + 1.04), (1.10, 0.20, 0.15))
    K["brass"].lathe((0.0, yb_, zb_ + 0.22), (0, 0, 1), [(0.0, 0.22), (0.10, 0.19), (0.28, 0.135), (0.36, 0.145), (0.38, 0.0)], segs=12)
    K["brass"].cyl((0.0, yb_, zb_ + 0.60), (0.0, yb_, zb_ + 0.76), 0.038, 0.030, segs=6)
    K["brass"].sphere((0.0, yb_, zb_ + 0.12), 0.078, segs=7, rings=4)

    # aft main deck: cowls, engine-room skylight, grating hatch, white wardroom deckhouse, bollards
    sk.skylight(K["wood"], K["glass"], K["white"], (0.0, -11.5, gb), 2.0, 2.8, h=0.30, roof_h=0.36, panes=4)
    sk.grating_hatch(K["wood"], K["wood"], K["iron"], (0.0, -15.1, gb), 1.42, 1.80, h=0.25)
    for sx_ in (-1, 1):
        sk.cowl_vent(K["white"], (sx_ * 2.15, -9.35, gb), height=1.52, r=0.22, face=(sx_ * 0.6, -1.0, 1.0), bend=0.52, trim=K["brass"])
    AY = -23.7
    gba = dz(AY)             # deck sheers up aft: base the wardroom house on the local deck height
    K["steel"].box((0.0, AY, gba + 0.045), (3.66, 3.12, 0.09))
    K["white"].box((0.0, AY, gba + 0.56), (3.34, 2.80, 1.00))
    K["wood"].box((0.0, AY, gba + 1.10), (3.56, 3.02, 0.09))
    for sx_ in (-1, 1):
        K["brass"].box((sx_ * 1.70, AY, gba + 1.03), (0.045, 3.06, 0.065))
        for yy_ in (AY - 0.70, AY, AY + 0.70):
            porthole(K["brass"], K["glass"], (sx_ * 1.675, yy_, gba + 0.66), (sx_, 0, 0), r=0.135)
    K["brass"].box((0.0, AY + 1.405, gba + 1.03), (3.40, 0.045, 0.065))
    K["brass"].box((0.0, AY - 1.405, gba + 1.03), (3.40, 0.045, 0.065))
    # door on the forward face of the wardroom house
    K["brass"].box((0.0, AY + 1.425, gba + 0.56), (0.86, 0.05, 0.94))
    K["wood"].box((0.0, AY + 1.455, gba + 0.50), (0.70, 0.055, 0.80))
    K["brass"].sphere((0.26, AY + 1.49, gba + 0.52), 0.042, segs=6, rings=4)
    # roof skylight of the wardroom
    K["glass"].box((0.0, AY, gba + 1.165), (1.35, 1.95, 0.055))
    for yy_ in (AY - 0.66, AY, AY + 0.66):
        K["brass"].box((0.0, yy_, gba + 1.15), (1.46, 0.035, 0.08))
    for sx_ in (-0.70, 0.70):
        K["brass"].box((sx_, AY, gba + 1.15), (0.035, 2.04, 0.08))
    for sx_ in (-1, 1):
        sk.bollard_pair(K["steel"], (sx_ * 1.55, -28.3, dz(-28.3) + 0.01), axis=(0, 1, 0), spacing=0.54, r=0.14, h=0.43)

    # 7b. Steel pipe rail round the main deck edge (gaps for boats/davits, mast channels and gangways)
    for side in (-1, 1):
        for ya, yb in ((-30.02, -16.45), (-9.55, -1.05), (0.65, 10.40), (11.0, 16.4), (21.5, 27.0)):
            pts = [(side * (DW(yy) - 0.10), yy, dz(yy) + 0.02) for yy in sk.yrange(ya, yb, 1.05)]
            sk.stanchion_rail(K["steel"], K["steel"], pts, height=0.82, mid_rail=True, top_r=0.048, post_r=0.036)
        # steel ladders from the main deck up to the hurricane deck (through gaps in the rail beside the casemate)
        sk.ladder(K["steel"], (side * 6.26, -0.20, dz(-0.20) + 0.02), (side * 5.66, -0.20, UZ + 0.16),
                  width=0.62, rungs=9, rail_r=0.040, rung_r=0.028, side_axis=(0, 1, 0))
        # white lifebuoys hung on the inboard face of the rail, with rope strops
        for yy in (-24.6, -9.05):
            c = Vector((side * (DW(yy) - 0.26), yy, dz(yy) + 0.46))
            K["white"].torus(c, (1, 0, 0), 0.29, 0.070, segs_major=14, segs_minor=5)
            for ang in (0.55, 2.15, 3.70, 5.30):
                rad = Vector((0.0, math.cos(ang), math.sin(ang)))
                K["rope"].torus(c + rad * 0.29, rad, 0.086, 0.024, segs_major=10, segs_minor=4)
    # stern cross rail with two lantern posts & gilded stern lanterns
    SY = -30.06
    sz = dz(-30.05)
    sk.stanchion_rail(K["steel"], K["steel"], [(-2.10, SY, sz + 0.02), (-0.7, SY, sz + 0.02), (0.7, SY, sz + 0.02), (2.10, SY, sz + 0.02)],
                      height=0.82, mid_rail=True, top_r=0.048, post_r=0.036)
    for side in (-1, 1):
        px = side * 2.02
        K["steel"].cyl((px, SY, sz), (px, SY, sz + 1.22), 0.048, 0.040, segs=8)
        K["brass"].tube([(px, SY, sz + 1.10), (px, SY, sz + 1.30), (px + side * 0.10, SY - 0.12, sz + 1.44), (px + side * 0.20, SY - 0.20, sz + 1.50)], 0.045, segs=6)
        K["brass"].torus((px, SY, sz + 1.16), (1, 0, 0), 0.13, 0.030, segs_major=10, segs_minor=4)
        sk.lantern(K["brass"], K["glass"], (px + side * 0.20, SY - 0.21, sz + 1.56), s=1.12)

    # 8. Ship's boats swung out on steel davits at the quarter (clear of the hull and channels)
    for side, tag in ((1, "Stbd"), (-1, "Port")):
        bc = Vector((side * 7.34, -13.0, 4.22))
        sk.boat(K["white"], K["wood"], bc, 5.70, 1.72, 0.76, rot_z=0.0, thwarts=4, oars=2)
        # ochre sheer strake and stern-sheet grating grating patch
        for sx_ in (-1, 1):
            pts = [bc + Vector((sx_ * 0.80 * math.sin(math.pi * min(max(t, 0.04), 0.96)) ** 0.55, (t - 0.5) * 5.58, 0.175)) for t in [i / 12.0 for i in range(13)]]
            K["ochre"].tube(pts, 0.038, segs=5)
        K["wood"].box(bc + Vector((0, -1.55, 0.14)), (0.92, 0.62, 0.05))
        for yy in (-15.62, -10.38):
            base = Vector((side * 5.86, yy, dz(yy)))
            tip = sk.davit(K["steel"], base, side, height=2.86, outreach=1.48, r=0.078)
            K["steel"].box((base.x, yy, dz(yy) + 0.035), (0.44, 0.44, 0.07))
            K["wood"].box((base.x + side * 0.32, yy, dz(yy) + 1.55), (0.20, 0.28, 0.24))
            K["steel"].cyl(base + Vector((-side * 0.35, 0, 0.10)), base + Vector((side * 0.55, 0, 1.55)), 0.042, 0.036, segs=6)
            sgn = 1.0 if yy > -13.0 else -1.0
            for dx in (-0.10, 0.10):
                K["rope"].cyl(tip + Vector((dx, 0, -0.06)), Vector((bc.x + dx, yy + sgn * 0.62, 4.42)), 0.027, 0.027, segs=5)
                K["rope"].cyl(Vector((bc.x + dx, yy + sgn * 0.62, 4.42)), Vector((bc.x + dx * 0.6, yy + sgn * 0.74, 3.86)), 0.024, 0.024, segs=5)
        # gripes lashing the boat to the davits
        for yy in (-15.0, -11.0):
            K["rope"].sag_rope(Vector((bc.x - side * 0.80, yy, 4.40)), Vector((bc.x + side * 0.62, yy, 4.56)), sag=0.16, r=0.026, n=6, segs=4)

    # 9. Anchors, catheads, hawse pipes & chain cables at the bow
    for side in (-1, 1):
        ya_ = 27.55
        zb_cat = dz(27.55) + 0.02
        # wooden cathead with steel bands, sheave and knee
        ca = Vector((side * 0.92, 27.42, zb_cat))
        cb = Vector((side * 3.44, ya_ + 0.06, 3.46))
        K["wood"].cyl(ca, cb, 0.155, 0.115, segs=10)
        K["steel"].band(cb, (cb - ca).normalized(), 0.085, 0.150, -0.16, 0.10, segs=10)
        K["steel"].band(ca.lerp(cb, 0.62), (cb - ca).normalized(), 0.10, 0.165, -0.07, 0.07, segs=10)
        K["brass"].sphere(cb + (cb - ca).normalized() * 0.12, 0.10, segs=7, rings=4)
        K["steel"].box((side * 1.25, 27.52, zb_cat - 0.22), (0.16, 0.22, 0.46))
        top = Vector((side * 3.16, ya_ + 0.04, 3.28))
        sk.anchor(K["steel"], K["wood"], top, scale=0.84, side=side, flip=1)
        # hawse pipe on the upper hull plating
        yh = 25.1
        zh = 2.12
        xh = hull_x(yh, zh)
        wn = Vector((side, -0.16, 0.0)).normalized()
        wp = Vector((side * xh, yh, zh))
        K["brass"].torus(wp + wn * 0.055, wn, 0.21, 0.068, segs_major=14, segs_minor=5)
        K["iron"].cyl(wp - wn * 0.04, wp + wn * 0.035, 0.185, 0.185, segs=12)
        K["brass"].torus(wp + wn * 0.07, wn, 0.115, 0.038, segs_major=10, segs_minor=4)
        # chain cable from the anchor ring up over the cathead and in through the hawse pipe
        sk.chain_run(K["steel"], [Vector((top.x, top.y + 0.05, top.z + 0.12)), Vector((side * 2.86, 27.50, 3.54)),
                                  Vector((side * 1.50, 27.34, 3.56)), Vector((side * 2.05, 26.98, 3.28)),
                                  Vector((side * 2.98, 26.36, 3.08)), Vector((side * 3.95, 25.62, 2.72)), wp + wn * 0.14],
                     r=0.044, link_r=0.090, every=0.46, sag=0.07)

    # 10. Emit every grouped detail kit (iron hull, casemate armour, steel, brass, wood, white, ochre, rope, glass, canvas)
    # Stern frame under the counter: shaft boss, A-frame struts, heel shoe, rudder bearing girder
    _co_gear = _stern_gear(K["steel"], -32.0, 4.5, -2.3, 1.30, 0.40, 2.0, 1.826, stock_r=0.17, strut_r=0.15, half_beam=7.0)
    _emit_kits(K, mat_map, root, "Cochrane_Detail")

    # 11. Rudder, screw propeller and animated Chilean flag at the stern (gameplay nodes, names preserved)
    _, _ry, _rt, _rb, _rst = _co_gear
    rudder_bm = _rudder_mesh(2.0, _rt, _rb, 0.24, 0.17, _rst, (_rt + _rb) * 0.5)
    _new_mesh_obj("Rudder", rudder_bm, mat_hull, parent=root, location=(0.0, _ry, (_rt + _rb) * 0.5), smooth=False, uv_scale=0.5)
    _propeller("Propeller", mat_brass, root, (0.0, -32.55, -2.3), hub_len=1.30, hub_r=0.40, blade_len=1.55, blade_w=0.88, blades=4)

    pole_bm = _create_cylinder(0.085, 0.05, 6.4, segs=8)
    _new_mesh_obj("Flag_Mast", pole_bm, mat_ochre, parent=root, location=(0.0, -30.8, 3.0), smooth=True, uv_scale=0.5)
    KF = {"brass": sk.Kit(0.6), "steel": sk.Kit(0.5), "rope": sk.Kit(0.8)}
    KF["brass"].sphere((0.0, -30.8, 3.0 + 6.45), 0.105, segs=8, rings=5)
    KF["brass"].torus((0.0, -30.8, 3.0 + 5.22), (0, 0, 1), 0.14, 0.035, segs_major=10, segs_minor=4)
    KF["steel"].band((0.0, -30.8, 3.0), (0, 0, 1), 0.06, 0.125, 0.0, 0.16, segs=10)
    KF["steel"].band((0.0, -30.8, 3.0), (0, 0, 1), 0.05, 0.10, 2.4, 2.52, segs=10)
    KF["rope"].torus((0.0, -30.8, 3.0 + 5.95), (0, 0, 1), 0.085, 0.028, segs_major=8, segs_minor=4)
    _emit_kits(KF, {"brass": mat_brass, "steel": mat_steel, "rope": mat_rope}, root, "Cochrane_FlagStaff", uv_scale=0.5)
    _create_animated_flag("Flag_Chile", mat_flag, root, location=(0.0, -30.85, 8.2), width=3.8, height=2.3)

    # Deck-edge railings (detail improvement)
    _add_deck_railing(root, mat_steel, 2.8, 5.9, -22.0, 22.0)

    out_path = os.path.join(OUT_DIR, "cochrane.glb")
    pbr.export_glb(out_path, export_animations=True, anim_mode="NLA_TRACKS")
    print(f"Exported Almirante Cochrane -> {out_path}")


if __name__ == "__main__":
    build_huascar()
    build_esmeralda()
    build_cochrane()
