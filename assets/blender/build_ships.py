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


def build_huascar():
    pbr.clear_scene()
    mat_hull = pbr.get_pbr_material("Huascar_Iron_Hull", "ironclad_hull", 256)
    mat_turret = pbr.get_pbr_material("Huascar_Turret_Armor", "ironclad_turret", 256)
    mat_deck = pbr.get_pbr_material("Huascar_Wood_Deck", "wood_deck", 256)
    mat_steel = pbr.get_pbr_material("Huascar_Steel", "dark_steel", 256)
    mat_brass = pbr.get_pbr_material("Huascar_Brass", "brass_cannon", 256)
    mat_sail = pbr.get_pbr_material("Huascar_Canvas", "canvas_sail", 256)
    mat_flag = pbr.get_pbr_material("Huascar_Flag_Peru", "flag_peru", 256)

    root = bpy.data.objects.new("Huascar_Root", None)
    bpy.context.collection.objects.link(root)

    # 1. Main armored hull (59.4m x 10.7m, low freeboard ~1.7m, draft 4.5m, ram prow 2.2m)
    hull_bm = _create_hull_mesh(length=59.4, beam=10.7, draft=4.2, freeboard=1.75, ram_prow=2.4, tumblehome=0.94)
    _new_mesh_obj("Huascar_Hull", hull_bm, mat_hull, parent=root, smooth=True, uv_scale=0.15)

    # Armored belt trim & bulwark rails
    deck_bm = _create_hull_mesh(length=54.0, beam=9.5, draft=0.05, freeboard=0.18, ram_prow=0.0, tumblehome=1.0)
    _new_mesh_obj("Huascar_Deck", deck_bm, mat_deck, parent=root, location=(0, -0.5, 1.72), smooth=False, uv_scale=0.25)

    # Forecastle & poop deck bulwarks
    fc_bm = _create_box(6.4, 9.0, 0.75)
    _new_mesh_obj("Huascar_Forecastle", fc_bm, mat_hull, parent=root, location=(0, 23.0, 2.25), smooth=False, uv_scale=0.3)
    poop_bm = _create_box(7.8, 10.5, 0.85)
    _new_mesh_obj("Huascar_PoopDeck", poop_bm, mat_hull, parent=root, location=(0, -22.5, 2.20), smooth=False, uv_scale=0.3)

    # 2. Iconic Coles Rotating Turret (hierarchical nodes for real-time Three.js aiming!)
    turret_pivot = bpy.data.objects.new("Turret_Coles", None)
    bpy.context.collection.objects.link(turret_pivot)
    turret_pivot.parent = root
    turret_pivot.location = (0.0, 5.5, 1.85)

    turret_bm = _create_cylinder(3.45, 3.30, 2.35, segs=28)
    _new_mesh_obj("Turret_Armor", turret_bm, mat_turret, parent=turret_pivot, smooth=True, uv_scale=0.3)
    roof_bm = _create_cylinder(3.32, 2.95, 0.28, segs=28)
    _new_mesh_obj("Turret_Roof", roof_bm, mat_hull, parent=turret_pivot, location=(0, 0, 2.35), smooth=True, uv_scale=0.3)

    guns_pivot = bpy.data.objects.new("Guns_Elevation", None)
    bpy.context.collection.objects.link(guns_pivot)
    guns_pivot.parent = turret_pivot
    guns_pivot.location = (0.0, 2.2, 1.35)

    for side_name, sx in [("Gun_L", -0.85), ("Gun_R", 0.85)]:
        g_bm = _create_cylinder(0.32, 0.21, 4.4, segs=16)
        bmesh.ops.rotate(g_bm, verts=g_bm.verts[:], matrix=Euler((-math.pi * 0.5, 0, 0)).to_matrix())
        _new_mesh_obj(side_name, g_bm, mat_steel, parent=guns_pivot, location=(sx, 0.0, 0.0), smooth=True, uv_scale=0.6)

    # 3. Hexagonal armored conning tower
    conning_bm = _create_cylinder(1.55, 1.45, 2.3, segs=6)
    _new_mesh_obj("Conning_Tower", conning_bm, mat_turret, parent=root, location=(0.0, -3.5, 1.85), smooth=False, uv_scale=0.4)

    # 4. Tall smokestack + exhaust collar + Smokestack_Tip marker
    stack_bm = _create_cylinder(1.12, 1.02, 7.6, segs=20)
    _new_mesh_obj("Smokestack", stack_bm, mat_hull, parent=root, location=(0.0, -8.5, 1.85), smooth=True, uv_scale=0.3)
    collar_bm = _create_cylinder(1.18, 1.18, 0.45, segs=20)
    _new_mesh_obj("Smokestack_Collar", collar_bm, mat_brass, parent=root, location=(0.0, -8.5, 9.2), smooth=True, uv_scale=0.5)
    tip = bpy.data.objects.new("Smokestack_Tip", None)
    bpy.context.collection.objects.link(tip)
    tip.parent = root
    tip.location = (0.0, -8.5, 9.6)

    # 5. Flank cannons (146-lb / 40-lb) + stern gun
    for side_name, sx, rot_z in [("Port_Cannon", -4.2, math.pi * 0.5), ("Starboard_Cannon", 4.2, -math.pi * 0.5)]:
        c_bm = _create_cylinder(0.18, 0.12, 2.4, segs=12)
        bmesh.ops.rotate(c_bm, verts=c_bm.verts[:], matrix=Euler((-math.pi * 0.5, 0, rot_z)).to_matrix())
        _new_mesh_obj(side_name, c_bm, mat_brass, parent=root, location=(sx, -14.0, 2.35), smooth=True, uv_scale=0.6)

    stern_bm = _create_cylinder(0.16, 0.11, 2.2, segs=12)
    bmesh.ops.rotate(stern_bm, verts=stern_bm.verts[:], matrix=Euler((math.pi * 0.5, 0, 0)).to_matrix())
    _new_mesh_obj("Stern_Cannon", stern_bm, mat_brass, parent=root, location=(0.0, -27.5, 2.75), smooth=True, uv_scale=0.6)

    # 6. Brigantine masts (Fore + Main) with yards & furled sails
    masts = [("Mast_Fore", 15.5, 22.0), ("Mast_Main", -15.5, 23.5)]
    for m_name, my, mh in masts:
        m_bm = _create_cylinder(0.32, 0.14, mh, segs=12)
        _new_mesh_obj(m_name, m_bm, mat_deck, parent=root, location=(0.0, my, 1.8), smooth=True, uv_scale=0.3)
        for z_frac, y_len in [(0.45, 11.5), (0.75, 8.5)]:
            y_bm = _create_cylinder(0.13, 0.09, y_len, segs=10, center_z=True)
            bmesh.ops.rotate(y_bm, verts=y_bm.verts[:], matrix=Euler((0, math.pi * 0.5, 0)).to_matrix())
            _new_mesh_obj(f"{m_name}_Yard_{int(z_frac*10)}", y_bm, mat_deck, parent=root, location=(0.0, my + 0.35, 1.8 + mh * z_frac), smooth=True, uv_scale=0.4)
            # Furled sail bundle under yard
            s_bm = _create_cylinder(0.28, 0.22, y_len * 0.88, segs=10, center_z=True)
            bmesh.ops.rotate(s_bm, verts=s_bm.verts[:], matrix=Euler((0, math.pi * 0.5, 0)).to_matrix())
            _new_mesh_obj(f"{m_name}_FurledSail_{int(z_frac*10)}", s_bm, mat_sail, parent=root, location=(0.0, my + 0.45, 1.8 + mh * z_frac - 0.26), smooth=True, uv_scale=0.5)

    # Ship's boats on davits
    for b_idx, bx in enumerate([-4.3, 4.3]):
        boat_bm = _create_hull_mesh(6.5, 1.8, 0.5, 0.55)
        _new_mesh_obj(f"Boat_{b_idx}", boat_bm, mat_deck, parent=root, location=(bx, -10.5, 3.3), smooth=True, uv_scale=0.5)

    # 7. Rudder & Propeller nodes
    rudder_bm = _create_box(0.22, 1.9, 2.8)
    _new_mesh_obj("Rudder", rudder_bm, mat_hull, parent=root, location=(0.0, -29.2, -1.8), smooth=False, uv_scale=0.5)

    prop_hub = _create_cylinder(0.42, 0.3, 1.2, segs=12, center_z=True)
    bmesh.ops.rotate(prop_hub, verts=prop_hub.verts[:], matrix=Euler((math.pi * 0.5, 0, 0)).to_matrix())
    prop_obj = _new_mesh_obj("Propeller", prop_hub, mat_brass, parent=root, location=(0.0, -28.0, -2.1), smooth=True, uv_scale=0.5)
    for b_i in range(3):
        ang = (b_i / 3.0) * math.pi * 2.0
        bl_bm = _create_box(0.14, 0.35, 1.35)
        bmesh.ops.translate(bl_bm, verts=bl_bm.verts[:], vec=Vector((0, 0, 0.75)))
        bmesh.ops.rotate(bl_bm, verts=bl_bm.verts[:], matrix=Euler((0, ang, 0.25)).to_matrix())
        _new_mesh_obj(f"Prop_Blade_{b_i}", bl_bm, mat_brass, parent=prop_obj, smooth=True, uv_scale=0.5)

    # 8. Animated Peruvian Flag at stern gaff
    pole_bm = _create_cylinder(0.08, 0.05, 6.0, segs=8)
    _new_mesh_obj("Flag_Mast", pole_bm, mat_deck, parent=root, location=(0.0, -28.5, 2.5), smooth=True, uv_scale=0.5)
    _create_animated_flag("Flag_Peru", mat_flag, root, location=(0.0, -28.55, 7.2), width=3.6, height=2.2)

    # Deck-edge railings (detail improvement)
    _add_deck_railing(root, mat_steel, 1.95, 4.4, -18.0, 18.0)

    out_path = os.path.join(OUT_DIR, "huascar.glb")
    pbr.export_glb(out_path, export_animations=True, anim_mode="NLA_TRACKS")
    print(f"Exported Huascar -> {out_path}")


def build_esmeralda():
    pbr.clear_scene()
    mat_hull = pbr.get_pbr_material("Esmeralda_Wood_Hull", "weathered_wood_hull", 256)
    mat_copper = pbr.get_pbr_material("Esmeralda_Copper", "copper_hull", 256)
    mat_deck = pbr.get_pbr_material("Esmeralda_Deck", "wood_deck", 256)
    mat_brass = pbr.get_pbr_material("Esmeralda_Brass", "brass_cannon", 256)
    mat_steel = pbr.get_pbr_material("Esmeralda_Steel", "dark_steel", 256)
    mat_sail = pbr.get_pbr_material("Esmeralda_Sail", "canvas_sail", 256)
    mat_flag = pbr.get_pbr_material("Esmeralda_Flag_Chile", "flag_chile", 256)

    root = bpy.data.objects.new("Esmeralda_Root", None)
    bpy.context.collection.objects.link(root)

    # 1. Classic wooden corvette hull (~61m x 9.4m, higher freeboard ~2.9m, no ram prow)
    hull_bm = _create_hull_mesh(length=61.0, beam=9.4, draft=3.8, freeboard=2.85, ram_prow=0.0, tumblehome=0.95)
    _new_mesh_obj("Esmeralda_Hull", hull_bm, mat_hull, parent=root, smooth=True, uv_scale=0.14)

    # White gunport stripe along sides (classic 1879 wooden corvette look)
    stripe_bm = _create_hull_mesh(length=54.0, beam=9.56, draft=-1.1, freeboard=2.35, ram_prow=0.0, tumblehome=0.96)
    _new_mesh_obj("Esmeralda_Stripe", stripe_bm, mat_sail, parent=root, smooth=True, uv_scale=0.2)

    # Coppered lower hull sheathing
    copper_bm = _create_hull_mesh(length=58.5, beam=9.1, draft=3.85, freeboard=0.25, ram_prow=0.0, tumblehome=1.0)
    _new_mesh_obj("Esmeralda_Copper", copper_bm, mat_copper, parent=root, smooth=True, uv_scale=0.2)

    deck_bm = _create_hull_mesh(length=57.0, beam=8.5, draft=0.05, freeboard=0.2, ram_prow=0.0, tumblehome=1.0)
    _new_mesh_obj("Esmeralda_Deck", deck_bm, mat_deck, parent=root, location=(0, 0, 2.72), smooth=False, uv_scale=0.25)

    # Quarterdeck bridge / wheelhouse & skylights
    bridge_bm = _create_box(6.2, 2.4, 1.3)
    _new_mesh_obj("Esmeralda_Bridge", bridge_bm, mat_deck, parent=root, location=(0.0, -14.5, 3.5), smooth=False, uv_scale=0.4)
    skylight_bm = _create_box(2.6, 4.2, 0.85)
    _new_mesh_obj("Esmeralda_Skylight", skylight_bm, mat_deck, parent=root, location=(0.0, 2.5, 3.2), smooth=False, uv_scale=0.4)

    # 2. Bowsprit extending forward (+Y)
    bow_bm = _create_cylinder(0.26, 0.12, 11.5, segs=12)
    bmesh.ops.rotate(bow_bm, verts=bow_bm.verts[:], matrix=Euler((-math.pi * 0.39, 0, 0)).to_matrix())
    _new_mesh_obj("Esmeralda_Bowsprit", bow_bm, mat_deck, parent=root, location=(0.0, 29.0, 3.2), smooth=True, uv_scale=0.4)

    # 3. Auxiliary midship smokestack + Smokestack_Tip
    stack_bm = _create_cylinder(0.78, 0.72, 6.4, segs=18)
    _new_mesh_obj("Smokestack", stack_bm, mat_steel, parent=root, location=(0.0, -3.5, 2.85), smooth=True, uv_scale=0.35)
    tip = bpy.data.objects.new("Smokestack_Tip", None)
    bpy.context.collection.objects.link(tip)
    tip.parent = root
    tip.location = (0.0, -3.5, 9.35)

    # 4. Broadside battery (6 guns per side = 12 cannons)
    port_group = bpy.data.objects.new("Port_Guns", None)
    bpy.context.collection.objects.link(port_group)
    port_group.parent = root
    stbd_group = bpy.data.objects.new("Starboard_Guns", None)
    bpy.context.collection.objects.link(stbd_group)
    stbd_group.parent = root

    for idx, gy in enumerate([-12.0, -7.0, -2.0, 3.0, 8.0, 13.0]):
        # Port (-X)
        gp = _create_cylinder(0.16, 0.11, 2.2, segs=12)
        bmesh.ops.rotate(gp, verts=gp.verts[:], matrix=Euler((0, -math.pi * 0.5, 0)).to_matrix())
        _new_mesh_obj(f"Port_Gun_{idx}", gp, mat_brass, parent=port_group, location=(-4.0, gy, 2.35), smooth=True, uv_scale=0.6)
        # Starboard (+X)
        gs = _create_cylinder(0.16, 0.11, 2.2, segs=12)
        bmesh.ops.rotate(gs, verts=gs.verts[:], matrix=Euler((0, math.pi * 0.5, 0)).to_matrix())
        _new_mesh_obj(f"Stbd_Gun_{idx}", gs, mat_brass, parent=stbd_group, location=(4.0, gy, 2.35), smooth=True, uv_scale=0.6)

    # 5. Three Barque Masts (Fore, Main, Mizzen) with square & gaff sails
    masts = [
        ("Mast_Fore", 18.0, 24.5, True),
        ("Mast_Main", 0.5, 27.0, True),
        ("Mast_Mizzen", -19.0, 20.5, False),
    ]
    for m_name, my, mh, has_square in masts:
        m_bm = _create_cylinder(0.34, 0.13, mh, segs=12)
        _new_mesh_obj(m_name, m_bm, mat_deck, parent=root, location=(0.0, my, 2.7), smooth=True, uv_scale=0.3)
        if has_square:
            for z_frac, y_len, sail_h in [(0.38, 13.0, 5.2), (0.66, 10.0, 4.0), (0.86, 7.2, 0.0)]:
                z_pos = 2.7 + mh * z_frac
                y_bm = _create_cylinder(0.14, 0.09, y_len, segs=10, center_z=True)
                bmesh.ops.rotate(y_bm, verts=y_bm.verts[:], matrix=Euler((0, math.pi * 0.5, 0)).to_matrix())
                _new_mesh_obj(f"{m_name}_Yard_{int(z_frac*10)}", y_bm, mat_deck, parent=root, location=(0.0, my + 0.4, z_pos), smooth=True, uv_scale=0.4)
                if sail_h > 0:
                    s_bm = _create_box(y_len * 0.88, 0.14, sail_h)
                    _new_mesh_obj(f"{m_name}_Sail_{int(z_frac*10)}", s_bm, mat_sail, parent=root, location=(0.0, my + 0.55, z_pos - sail_h * 0.52), smooth=True, uv_scale=0.3)
        else:
            # Gaff boom on mizzen
            gaff_bm = _create_cylinder(0.12, 0.08, 8.0, segs=10)
            bmesh.ops.rotate(gaff_bm, verts=gaff_bm.verts[:], matrix=Euler((math.pi * 0.36, 0, 0)).to_matrix())
            _new_mesh_obj("Mizzen_Gaff", gaff_bm, mat_deck, parent=root, location=(0.0, my - 0.3, 2.7 + mh * 0.55), smooth=True, uv_scale=0.4)

    # Rudder & Propeller
    rudder_bm = _create_box(0.20, 1.8, 2.6)
    _new_mesh_obj("Rudder", rudder_bm, mat_hull, parent=root, location=(0.0, -30.2, -1.6), smooth=False, uv_scale=0.5)
    prop_bm = _create_cylinder(0.35, 0.25, 1.0, segs=10, center_z=True)
    bmesh.ops.rotate(prop_bm, verts=prop_bm.verts[:], matrix=Euler((math.pi * 0.5, 0, 0)).to_matrix())
    _new_mesh_obj("Propeller", prop_bm, mat_brass, parent=root, location=(0.0, -29.0, -2.0), smooth=True, uv_scale=0.5)

    # Animated Chilean Flag at stern / mizzen peak
    pole_bm = _create_cylinder(0.08, 0.05, 6.2, segs=8)
    _new_mesh_obj("Flag_Mast", pole_bm, mat_deck, parent=root, location=(0.0, -29.2, 3.0), smooth=True, uv_scale=0.5)
    _create_animated_flag("Flag_Chile", mat_flag, root, location=(0.0, -29.25, 8.0), width=3.6, height=2.2)

    # Deck-edge railings (detail improvement)
    _add_deck_railing(root, mat_deck, 2.95, 3.9, -20.0, 20.0)

    out_path = os.path.join(OUT_DIR, "esmeralda.glb")
    pbr.export_glb(out_path, export_animations=True, anim_mode="NLA_TRACKS")
    print(f"Exported Esmeralda -> {out_path}")


def build_cochrane():
    """Build Chilean central-battery armored frigate Almirante Cochrane (1874/1879)."""
    pbr.clear_scene()
    mat_hull = pbr.get_pbr_material("Cochrane_Iron_Hull", "ironclad_hull", 256)
    mat_casemate = pbr.get_pbr_material("Cochrane_Casemate_Armor", "ironclad_turret", 256)
    mat_deck = pbr.get_pbr_material("Cochrane_Deck", "wood_deck", 256)
    mat_steel = pbr.get_pbr_material("Cochrane_Steel", "dark_steel", 256)
    mat_brass = pbr.get_pbr_material("Cochrane_Brass", "brass_cannon", 256)
    mat_sail = pbr.get_pbr_material("Cochrane_Sail", "canvas_sail", 256)
    mat_flag = pbr.get_pbr_material("Cochrane_Flag_Chile", "flag_chile", 256)

    root = bpy.data.objects.new("Cochrane_Root", None)
    bpy.context.collection.objects.link(root)

    # 1. Broad-beamed armored frigate hull (64m x 14m, ram prow 2.6m, freeboard 2.65m)
    hull_bm = _create_hull_mesh(length=64.0, beam=14.0, draft=4.5, freeboard=2.65, ram_prow=2.6, tumblehome=0.92)
    _new_mesh_obj("Cochrane_Hull", hull_bm, mat_hull, parent=root, smooth=True, uv_scale=0.14)

    deck_bm = _create_hull_mesh(length=59.5, beam=12.6, draft=0.05, freeboard=0.22, ram_prow=0.0, tumblehome=1.0)
    _new_mesh_obj("Cochrane_Deck", deck_bm, mat_deck, parent=root, location=(0, -0.5, 2.55), smooth=False, uv_scale=0.24)

    # 2. Iconic Central Battery Armored Casemate (recessed fore/aft gun arcs!)
    casemate_bm = _create_box(11.6, 18.5, 2.55)
    _new_mesh_obj("Casemate_Armor", casemate_bm, mat_casemate, parent=root, location=(0.0, 1.5, 3.85), smooth=False, uv_scale=0.25)

    # Upper hurricane deck over casemate + chart bridge
    hdeck_bm = _create_box(11.2, 18.0, 0.25)
    _new_mesh_obj("Casemate_UpperDeck", hdeck_bm, mat_deck, parent=root, location=(0.0, 1.5, 5.20), smooth=False, uv_scale=0.3)

    bridge_bm = _create_box(8.8, 2.6, 1.35)
    _new_mesh_obj("Cochrane_Bridge", bridge_bm, mat_casemate, parent=root, location=(0.0, 8.2, 5.95), smooth=False, uv_scale=0.4)

    # 3. Six 9-inch 250-lb Armstrong guns in central casemate (3 port, 3 starboard)
    port_group = bpy.data.objects.new("Port_Guns", None)
    bpy.context.collection.objects.link(port_group)
    port_group.parent = root
    stbd_group = bpy.data.objects.new("Starboard_Guns", None)
    bpy.context.collection.objects.link(stbd_group)
    stbd_group.parent = root

    for idx, (gy, yaw_off) in enumerate([(-4.0, 0.18), (1.5, 0.0), (7.0, -0.22)]):
        gp = _create_cylinder(0.24, 0.16, 3.2, segs=14)
        bmesh.ops.rotate(gp, verts=gp.verts[:], matrix=Euler((0, -math.pi * 0.5, yaw_off)).to_matrix())
        _new_mesh_obj(f"Port_Gun_{idx}", gp, mat_steel, parent=port_group, location=(-5.6, gy, 3.95), smooth=True, uv_scale=0.6)

        gs = _create_cylinder(0.24, 0.16, 3.2, segs=14)
        bmesh.ops.rotate(gs, verts=gs.verts[:], matrix=Euler((0, math.pi * 0.5, -yaw_off)).to_matrix())
        _new_mesh_obj(f"Stbd_Gun_{idx}", gs, mat_steel, parent=stbd_group, location=(5.6, gy, 3.95), smooth=True, uv_scale=0.6)

    # 4. Twin tall iron funnels + Smokestack_Tip marker
    for idx, sy in enumerate([-2.8, -6.5]):
        sb = _create_cylinder(1.05, 0.96, 8.2, segs=20)
        _new_mesh_obj(f"Smokestack_{idx}", sb, mat_hull, parent=root, location=(0.0, sy, 5.2), smooth=True, uv_scale=0.3)
        col = _create_cylinder(1.12, 1.12, 0.40, segs=20)
        _new_mesh_obj(f"Smokestack_Collar_{idx}", col, mat_brass, parent=root, location=(0.0, sy, 13.2), smooth=True, uv_scale=0.5)

    tip = bpy.data.objects.new("Smokestack_Tip", None)
    bpy.context.collection.objects.link(tip)
    tip.parent = root
    tip.location = (0.0, -2.8, 13.7)

    # 5. Three barque masts with yards & furled sails
    for m_name, my, mh in [("Mast_Fore", 19.0, 24.5), ("Mast_Main", 2.0, 26.5), ("Mast_Mizzen", -19.5, 20.5)]:
        m_bm = _create_cylinder(0.34, 0.14, mh, segs=12)
        _new_mesh_obj(m_name, m_bm, mat_deck, parent=root, location=(0.0, my, 2.6), smooth=True, uv_scale=0.3)
        for z_frac, y_len in [(0.46, 12.2), (0.76, 8.8)]:
            z_pos = 2.6 + mh * z_frac
            y_bm = _create_cylinder(0.13, 0.09, y_len, segs=10, center_z=True)
            bmesh.ops.rotate(y_bm, verts=y_bm.verts[:], matrix=Euler((0, math.pi * 0.5, 0)).to_matrix())
            _new_mesh_obj(f"{m_name}_Yard_{int(z_frac*10)}", y_bm, mat_deck, parent=root, location=(0.0, my + 0.35, z_pos), smooth=True, uv_scale=0.4)
            s_bm = _create_cylinder(0.28, 0.22, y_len * 0.86, segs=10, center_z=True)
            bmesh.ops.rotate(s_bm, verts=s_bm.verts[:], matrix=Euler((0, math.pi * 0.5, 0)).to_matrix())
            _new_mesh_obj(f"{m_name}_FurledSail_{int(z_frac*10)}", s_bm, mat_sail, parent=root, location=(0.0, my + 0.45, z_pos - 0.26), smooth=True, uv_scale=0.5)

    # Ship's boats
    for b_idx, bx in enumerate([-5.4, 5.4]):
        boat_bm = _create_hull_mesh(6.8, 1.9, 0.5, 0.55)
        _new_mesh_obj(f"Boat_{b_idx}", boat_bm, mat_deck, parent=root, location=(bx, -13.0, 4.1), smooth=True, uv_scale=0.5)

    # Rudder & twin-screw look propeller
    rudder_bm = _create_box(0.24, 2.1, 3.0)
    _new_mesh_obj("Rudder", rudder_bm, mat_hull, parent=root, location=(0.0, -31.5, -1.8), smooth=False, uv_scale=0.5)
    prop_bm = _create_cylinder(0.45, 0.30, 1.2, segs=12, center_z=True)
    bmesh.ops.rotate(prop_bm, verts=prop_bm.verts[:], matrix=Euler((math.pi * 0.5, 0, 0)).to_matrix())
    _new_mesh_obj("Propeller", prop_bm, mat_brass, parent=root, location=(0.0, -30.2, -2.2), smooth=True, uv_scale=0.5)

    # Animated Chilean Flag
    pole_bm = _create_cylinder(0.08, 0.05, 6.4, segs=8)
    _new_mesh_obj("Flag_Mast", pole_bm, mat_deck, parent=root, location=(0.0, -30.8, 3.0), smooth=True, uv_scale=0.5)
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
