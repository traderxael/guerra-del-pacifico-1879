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

# Bone coordinates (head, tail, parent) in meters, soldier standing at Z=0, facing +Y
BONE_SPECS = [
    ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.15), None, False),
    ("Hips", (0.0, 0.0, 0.90), (0.0, 0.0, 1.04), "Root", False),
    ("Spine", (0.0, 0.0, 1.04), (0.0, 0.0, 1.24), "Hips", True),
    ("Chest", (0.0, 0.0, 1.24), (0.0, 0.0, 1.46), "Spine", True),
    ("Neck", (0.0, 0.0, 1.46), (0.0, 0.0, 1.54), "Chest", True),
    ("Head", (0.0, 0.0, 1.54), (0.0, 0.0, 1.76), "Neck", True),

    ("Shoulder_L", (-0.06, 0.0, 1.41), (-0.18, 0.0, 1.40), "Chest", False),
    ("UpperArm_L", (-0.18, 0.0, 1.40), (-0.21, 0.02, 1.14), "Shoulder_L", True),
    ("Forearm_L", (-0.21, 0.02, 1.14), (-0.20, 0.06, 0.90), "UpperArm_L", True),
    ("Hand_L", (-0.20, 0.06, 0.90), (-0.20, 0.10, 0.82), "Forearm_L", True),

    ("Shoulder_R", (0.06, 0.0, 1.41), (0.18, 0.0, 1.40), "Chest", False),
    ("UpperArm_R", (0.18, 0.0, 1.40), (0.21, 0.02, 1.14), "Shoulder_R", True),
    ("Forearm_R", (0.21, 0.02, 1.14), (0.20, 0.06, 0.90), "Forearm_R_dummy" if False else "UpperArm_R", True),
    ("Hand_R", (0.20, 0.06, 0.90), (0.20, 0.10, 0.82), "Forearm_R", True),

    ("Thigh_L", (-0.10, 0.0, 0.90), (-0.10, 0.0, 0.48), "Hips", False),
    ("Shin_L", (-0.10, 0.0, 0.48), (-0.10, 0.0, 0.08), "Thigh_L", True),
    ("Foot_L", (-0.10, 0.0, 0.08), (-0.10, 0.16, 0.02), "Shin_L", True),

    ("Thigh_R", (0.10, 0.0, 0.90), (0.10, 0.0, 0.48), "Hips", False),
    ("Shin_R", (0.10, 0.0, 0.48), (0.10, 0.0, 0.08), "Thigh_R", True),
    ("Foot_R", (0.10, 0.0, 0.08), (0.10, 0.16, 0.02), "Shin_R", True),

    # Weapon socket parented to Chest so rifle pose can be cleanly keyed per clip
    ("WeaponSocket", (0.08, 0.20, 1.18), (0.08, 0.45, 1.18), "Chest", False),
]


def _append_part(bm_dst: bmesh.types.BMesh, bm_src: bmesh.types.BMesh, mat_idx: int, weight_tag: str, part_groups: list):
    """Append bm_src into bm_dst, assign material_index and record vertex indices for bone weights."""
    start_idx = len(bm_dst.verts)
    vert_map = {}
    for v in bm_src.verts:
        nv = bm_dst.verts.new(v.co)
        vert_map[v.index] = nv
    bm_dst.verts.ensure_lookup_table()
    for f in bm_src.faces:
        nf = bm_dst.faces.new([vert_map[v.index] for v in f.verts])
        nf.material_index = mat_idx
        nf.smooth = True
    end_idx = len(bm_dst.verts)
    part_groups.append((start_idx, end_idx, weight_tag))
    bm_src.free()


def _limb_taper(p0: Vector, p1: Vector, r0_x: float, r0_y: float, r1_x: float, r1_y: float, segs: int = 12, rings: int = 4):
    bm = bmesh.new()
    axis = (p1 - p0)
    length = axis.length
    z_dir = axis.normalized()
    up_ref = Vector((0, 1, 0)) if abs(z_dir.y) < 0.9 else Vector((1, 0, 0))
    x_dir = z_dir.cross(up_ref).normalized()
    y_dir = z_dir.cross(x_dir).normalized()

    ring_verts = []
    for ri in range(rings + 1):
        t = ri / rings
        center = p0 + z_dir * (t * length)
        rx = r0_x + (r1_x - r0_x) * t
        ry = r0_y + (r1_y - r0_y) * t
        rv = []
        for si in range(segs):
            ang = (si / segs) * math.pi * 2.0
            pos = center + x_dir * (math.cos(ang) * rx) + y_dir * (math.sin(ang) * ry)
            rv.append(bm.verts.new(pos))
        ring_verts.append(rv)

    for ri in range(rings):
        rA, rB = ring_verts[ri], ring_verts[ri + 1]
        for si in range(segs):
            ns = (si + 1) % segs
            bm.faces.new((rA[si], rA[ns], rB[ns], rB[si]))
    bm.faces.new(list(reversed(ring_verts[0])))
    bm.faces.new(ring_verts[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def _ellipsoid(center: Vector, radii: Vector, u_segs: int = 14, v_segs: int = 10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=1.0)
    for v in bm.verts:
        v.co.x = v.co.x * radii.x + center.x
        v.co.y = v.co.y * radii.y + center.y
        v.co.z = v.co.z * radii.z + center.z
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def _box_part(center: Vector, size: Vector, rot: Euler = None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, verts=bm.verts[:], vec=size)
    if rot is not None:
        bmesh.ops.rotate(bm, verts=bm.verts[:], matrix=rot.to_matrix())
    bmesh.ops.translate(bm, verts=bm.verts[:], vec=center)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def _build_soldier_mesh(faction: str):
    """Build full historical soldier mesh + attached rifle, returning (obj, materials_list, part_groups)."""
    is_chile = faction == "chile"
    mat_tunic = pbr.get_pbr_material(f"Mat_{faction}_Tunic", "chile_wool" if is_chile else "peru_wool", 256)
    mat_trousers = pbr.get_pbr_material(f"Mat_{faction}_Trousers", "trousers_light" if is_chile else "peru_wool", 256)
    mat_leather = pbr.get_pbr_material(f"Mat_{faction}_Leather", "leather_black", 256)
    mat_skin = pbr.get_pbr_material(f"Mat_{faction}_Skin", "skin_tone", 256)
    mat_brass = pbr.get_pbr_material(f"Mat_{faction}_Brass", "brass_cannon", 256)
    mat_accent = pbr.get_pbr_material(f"Mat_{faction}_Accent", "canvas_sail" if is_chile else "crimson_accent", 256)
    mat_wood = pbr.get_pbr_material(f"Mat_{faction}_RifleWood", "walnut_wood", 256)
    mat_steel = pbr.get_pbr_material(f"Mat_{faction}_Steel", "dark_steel", 256)

    mats = [mat_tunic, mat_trousers, mat_leather, mat_skin, mat_brass, mat_accent, mat_wood, mat_steel]
    # Mat indices: 0=tunic, 1=trousers, 2=leather, 3=skin, 4=brass, 5=accent, 6=wood, 7=steel

    bm = bmesh.new()
    part_groups = []

    # Pelvis / hips & tunic skirt
    _append_part(bm, _limb_taper(Vector((0, 0, 0.84)), Vector((0, 0, 1.05)), 0.16, 0.12, 0.15, 0.11, 14, 3), 0, "Hips", part_groups)
    # Spine / waist
    _append_part(bm, _limb_taper(Vector((0, 0, 1.03)), Vector((0, 0, 1.25)), 0.15, 0.11, 0.175, 0.125, 14, 3), 0, "Spine", part_groups)
    # Chest / shoulders
    _append_part(bm, _limb_taper(Vector((0, 0, 1.23)), Vector((0, 0, 1.46)), 0.175, 0.125, 0.19, 0.12, 14, 3), 0, "Chest", part_groups)
    # Collar
    _append_part(bm, _limb_taper(Vector((0, 0, 1.45)), Vector((0, 0, 1.51)), 0.075, 0.075, 0.068, 0.068, 12, 1), 5 if not is_chile else 0, "Chest", part_groups)

    # Leather waist belt + brass buckle + rear cartridge pouch + backpack bedroll
    _append_part(bm, _limb_taper(Vector((0, 0, 0.99)), Vector((0, 0, 1.05)), 0.162, 0.122, 0.160, 0.120, 14, 1), 2, "Hips", part_groups)
    _append_part(bm, _box_part(Vector((0, 0.125, 1.02)), Vector((0.06, 0.025, 0.055))), 4, "Hips", part_groups)
    _append_part(bm, _box_part(Vector((0.10, -0.11, 0.98)), Vector((0.11, 0.065, 0.10))), 2, "Hips", part_groups)
    # Mochila / campaign pack on back
    _append_part(bm, _box_part(Vector((0, -0.16, 1.28)), Vector((0.26, 0.11, 0.28))), 2, "Chest", part_groups)
    _append_part(bm, _limb_taper(Vector((-0.14, -0.17, 1.43)), Vector((0.14, -0.17, 1.43)), 0.045, 0.045, 0.045, 0.045, 10, 2), 5, "Chest", part_groups)
    # Brass tunic buttons
    for bz in [1.12, 1.20, 1.28, 1.36, 1.42]:
        _append_part(bm, _ellipsoid(Vector((0.0, 0.125, bz)), Vector((0.012, 0.012, 0.012)), 8, 6), 4, "Chest", part_groups)

    # Neck + Head + Kepi (historic 1879-1880 forage cap)
    _append_part(bm, _limb_taper(Vector((0, 0, 1.47)), Vector((0, 0, 1.56)), 0.055, 0.055, 0.05, 0.05, 10, 1), 3, "Neck", part_groups)
    _append_part(bm, _ellipsoid(Vector((0, 0.01, 1.635)), Vector((0.088, 0.102, 0.112)), 14, 10), 3, "Head", part_groups)
    # Kepi crown & visor
    _append_part(bm, _limb_taper(Vector((0, 0.01, 1.69)), Vector((0, 0.00, 1.79)), 0.095, 0.105, 0.082, 0.088, 14, 2), 0 if is_chile else 5, "Head", part_groups)
    _append_part(bm, _box_part(Vector((0, 0.105, 1.695)), Vector((0.14, 0.08, 0.014)), Euler((0.22, 0, 0))), 2, "Head", part_groups)
    if is_chile:
        # White kepi sun-flap (cubrenuca) characteristic of Atacama campaign
        _append_part(bm, _box_part(Vector((0, -0.09, 1.64)), Vector((0.17, 0.02, 0.15)), Euler((-0.12, 0, 0))), 5, "Head", part_groups)

    # Arms (Left & Right)
    for side, sgn in [("L", -1.0), ("R", 1.0)]:
        _append_part(bm, _ellipsoid(Vector((sgn * 0.17, 0.0, 1.40)), Vector((0.068, 0.068, 0.065)), 10, 8), 0, f"UpperArm_{side}", part_groups)
        _append_part(bm, _limb_taper(Vector((sgn * 0.18, 0.0, 1.40)), Vector((sgn * 0.21, 0.02, 1.14)), 0.058, 0.058, 0.048, 0.048, 10, 3), 0, f"UpperArm_{side}", part_groups)
        _append_part(bm, _limb_taper(Vector((sgn * 0.21, 0.02, 1.14)), Vector((sgn * 0.20, 0.06, 0.90)), 0.048, 0.048, 0.036, 0.036, 10, 3), 0, f"Forearm_{side}", part_groups)
        _append_part(bm, _ellipsoid(Vector((sgn * 0.20, 0.08, 0.86)), Vector((0.036, 0.045, 0.052)), 10, 8), 3, f"Hand_{side}", part_groups)

    # Legs (Thighs, Gaiters/Shins, Boots)
    for side, sgn in [("L", -1.0), ("R", 1.0)]:
        _append_part(bm, _limb_taper(Vector((sgn * 0.10, 0.0, 0.90)), Vector((sgn * 0.10, 0.0, 0.48)), 0.085, 0.085, 0.066, 0.066, 12, 3), 1, f"Thigh_{side}", part_groups)
        # Upper calf trouser + leather gaiters (polainas)
        _append_part(bm, _limb_taper(Vector((sgn * 0.10, 0.0, 0.48)), Vector((sgn * 0.10, 0.0, 0.28)), 0.066, 0.066, 0.058, 0.058, 12, 2), 1, f"Shin_{side}", part_groups)
        _append_part(bm, _limb_taper(Vector((sgn * 0.10, 0.0, 0.28)), Vector((sgn * 0.10, 0.0, 0.08)), 0.060, 0.060, 0.050, 0.050, 12, 2), 2, f"Shin_{side}", part_groups)
        # Marching boot
        _append_part(bm, _box_part(Vector((sgn * 0.10, 0.055, 0.045)), Vector((0.095, 0.23, 0.09))), 2, f"Foot_{side}", part_groups)

    # Attached 3rd-person Rifle (Comblain / Chassepot with fixed bayonet) at WeaponSocket (0.08, 0.20, 1.18) pointing forward +Y
    wx, wy, wz = 0.08, 0.20, 1.18
    # Stock & body
    _append_part(bm, _box_part(Vector((wx, wy - 0.14, wz - 0.02)), Vector((0.036, 0.42, 0.07))), 6, "WeaponSocket", part_groups)
    _append_part(bm, _box_part(Vector((wx, wy + 0.18, wz)), Vector((0.032, 0.34, 0.052))), 6, "WeaponSocket", part_groups)
    # Receiver & barrel
    _append_part(bm, _box_part(Vector((wx, wy + 0.05, wz + 0.01)), Vector((0.034, 0.16, 0.045))), 7, "WeaponSocket", part_groups)
    _append_part(bm, _limb_taper(Vector((wx, wy + 0.12, wz + 0.022)), Vector((wx, wy + 0.86, wz + 0.022)), 0.014, 0.014, 0.011, 0.011, 10, 1), 7, "WeaponSocket", part_groups)
    # Brass barrel bands
    for by in [wy + 0.25, wy + 0.50, wy + 0.72]:
        _append_part(bm, _limb_taper(Vector((wx, by, wz + 0.012)), Vector((wx, by + 0.022, wz + 0.012)), 0.020, 0.026, 0.020, 0.026, 10, 1), 4, "WeaponSocket", part_groups)
    # Fixed bayonet (0.45 m steel blade)
    _append_part(bm, _limb_taper(Vector((wx + 0.018, wy + 0.76, wz + 0.018)), Vector((wx + 0.018, wy + 1.24, wz + 0.018)), 0.012, 0.014, 0.002, 0.002, 6, 1), 7, "WeaponSocket", part_groups)

    me = bpy.data.meshes.new(f"Soldier_{faction}_Mesh")
    bm.to_mesh(me)
    bm.free()

    obj = bpy.data.objects.new(f"Soldier_{faction}", me)
    bpy.context.collection.objects.link(obj)
    for m in mats:
        obj.data.materials.append(m)

    pbr.finalize_mesh_object(obj, smooth=True, box_uv_scale=2.0)
    return obj, part_groups


def _build_armature(faction: str) -> bpy.types.Object:
    arm_data = bpy.data.armatures.new(f"Soldier_{faction}_ArmData")
    arm_obj = bpy.data.objects.new(f"Soldier_{faction}_Rig", arm_data)
    bpy.context.collection.objects.link(arm_obj)

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    created = {}
    for bname, head, tail, parent_name, connected in BONE_SPECS:
        eb = arm_data.edit_bones.new(bname)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        if parent_name is not None:
            eb.parent = created[parent_name]
            eb.use_connect = connected
        created[bname] = eb
    bpy.ops.object.mode_set(mode="OBJECT")

    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"
    return arm_obj


def _assign_weights(mesh_obj: bpy.types.Object, arm_obj: bpy.types.Object, part_groups: list):
    mesh_obj.parent = arm_obj
    for bname, _, _, _, _ in BONE_SPECS:
        mesh_obj.vertex_groups.new(name=bname)

    for start_idx, end_idx, bname in part_groups:
        vg = mesh_obj.vertex_groups[bname]
        vg.add(list(range(start_idx, end_idx)), 1.0, "REPLACE")

    mod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj


def _pose_frame(arm_obj, frame: int, poses: dict, root_loc=(0.0, 0.0, 0.0)):
    bpy.context.scene.frame_set(frame)
    # Reset all pose bones first
    for pb in arm_obj.pose.bones:
        pb.location = Vector((0.0, 0.0, 0.0))
        pb.rotation_quaternion = Euler((0.0, 0.0, 0.0), "XYZ").to_quaternion()

    if "Hips" in arm_obj.pose.bones:
        arm_obj.pose.bones["Hips"].location = Vector(root_loc)
        arm_obj.pose.bones["Hips"].keyframe_insert("location", frame=frame)

    for bname, rot_deg in poses.items():
        if bname in arm_obj.pose.bones:
            pb = arm_obj.pose.bones[bname]
            if isinstance(rot_deg, tuple) and len(rot_deg) == 2 and isinstance(rot_deg[0], tuple):
                # (rot_deg, loc_vec)
                r_deg, loc_v = rot_deg
                pb.location = Vector(loc_v)
                pb.keyframe_insert("location", frame=frame)
                pb.rotation_quaternion = Euler([math.radians(a) for a in r_deg], "XYZ").to_quaternion()
            else:
                pb.rotation_quaternion = Euler([math.radians(a) for a in rot_deg], "XYZ").to_quaternion()
            pb.keyframe_insert("rotation_quaternion", frame=frame)

    # Ensure unmentioned bones also hold identity on keyframe boundaries
    for pb in arm_obj.pose.bones:
        if pb.name not in poses:
            pb.keyframe_insert("rotation_quaternion", frame=frame)


def _create_all_animations(arm_obj: bpy.types.Object):
    arm_obj.animation_data_create()
    actions = {}

    def make_clip(name: str, frame_count: int, fn):
        act = bpy.data.actions.new(name)
        arm_obj.animation_data.action = act
        fn(act)
        actions[name] = act

    # Common base combat rifle-ready upper body pose
    ready_arms = {
        "UpperArm_R": (38, 0, -25),
        "Forearm_R": (55, 0, -15),
        "UpperArm_L": (42, 0, 32),
        "Forearm_L": (65, 0, 22),
        "WeaponSocket": ((12, 0, -24), (0.04, 0.06, -0.02)),
    }

    # 1. Idle (60 frames loop)
    def anim_idle(_act):
        for f in range(1, 61, 15):
            phase = ((f - 1) / 60.0) * math.pi * 2.0
            br = math.sin(phase) * 2.5
            pose = dict(ready_arms)
            pose["Spine"] = (2 + br, 0, 0)
            pose["Chest"] = (br * 0.8, 0, 0)
            pose["Head"] = (-br, 0, math.sin(phase * 0.5) * 4.0)
            _pose_frame(arm_obj, f, pose, (0, 0, math.sin(phase) * 0.008))
        # Exact loop seam
        pose0 = dict(ready_arms)
        pose0["Spine"] = (2, 0, 0)
        pose0["Chest"] = (0, 0, 0)
        pose0["Head"] = (0, 0, 0)
        _pose_frame(arm_obj, 61, pose0, (0, 0, 0))

    # 2. Walk (36 frames loop)
    def anim_walk(_act):
        steps = [1, 10, 19, 28, 37]
        for idx, f in enumerate(steps):
            ang = (idx % 4) * (math.pi * 0.5)
            sw = math.sin(ang) * 32.0
            kn_l = max(0.0, -math.cos(ang)) * 38.0
            kn_r = max(0.0, math.cos(ang)) * 38.0
            bob = abs(math.cos(ang)) * 0.028
            pose = dict(ready_arms)
            pose.update({
                "Thigh_L": (sw, 0, 0),
                "Shin_L": (-kn_l, 0, 0),
                "Thigh_R": (-sw, 0, 0),
                "Shin_R": (-kn_r, 0, 0),
                "Spine": (5, math.sin(ang) * 3, math.cos(ang) * 4),
                "Chest": (3, 0, -math.cos(ang) * 4),
            })
            _pose_frame(arm_obj, f, pose, (0, 0, -bob))

    # 3. Run (24 frames loop)
    def anim_run(_act):
        steps = [1, 7, 13, 19, 25]
        for idx, f in enumerate(steps):
            ang = (idx % 4) * (math.pi * 0.5)
            sw = math.sin(ang) * 52.0
            kn_l = max(10.0, -math.cos(ang) * 65.0)
            kn_r = max(10.0, math.cos(ang) * 65.0)
            bob = abs(math.cos(ang)) * 0.055
            pose = {
                "Spine": (18, 0, math.cos(ang) * 6),
                "Chest": (10, 0, -math.cos(ang) * 6),
                "Head": (-18, 0, 0),
                "UpperArm_R": (50, 0, -18),
                "Forearm_R": (65, 0, -15),
                "UpperArm_L": (52, 0, 25),
                "Forearm_L": (70, 0, 20),
                "WeaponSocket": ((22, 0, -35), (0.03, 0.05, -0.04)),
                "Thigh_L": (sw, 0, 0),
                "Shin_L": (-kn_l, 0, 0),
                "Foot_L": (15, 0, 0),
                "Thigh_R": (-sw, 0, 0),
                "Shin_R": (-kn_r, 0, 0),
                "Foot_R": (15, 0, 0),
            }
            _pose_frame(arm_obj, f, pose, (0, 0, -bob))

    # 4. Aim (30 frames loop)
    aim_pose = {
        "Spine": (4, 0, -18),
        "Chest": (4, 0, -12),
        "Head": (4, 0, 26),
        "UpperArm_R": (72, 0, -20),
        "Forearm_R": (75, 0, -25),
        "UpperArm_L": (78, 0, 22),
        "Forearm_L": (42, 0, 18),
        "WeaponSocket": ((0, 0, 0), (0.04, 0.02, 0.14)),
        "Thigh_L": (16, 0, 8),
        "Shin_L": (-18, 0, 0),
        "Thigh_R": (-16, 0, -12),
        "Shin_R": (-12, 0, 0),
    }

    def anim_aim(_act):
        for f, b in [(1, 0.0), (16, 1.2), (31, 0.0)]:
            p = dict(aim_pose)
            p["Chest"] = (4 + b, 0, -12)
            _pose_frame(arm_obj, f, p, (0, 0, -0.02))

    # 5. Fire (18 frames)
    def anim_fire(_act):
        _pose_frame(arm_obj, 1, aim_pose, (0, 0, -0.02))
        recoil = dict(aim_pose)
        recoil["Chest"] = (-8, 0, -14)
        recoil["UpperArm_R"] = (84, 0, -20)
        recoil["WeaponSocket"] = ((-10, 0, 0), (0.04, -0.04, 0.16))
        _pose_frame(arm_obj, 4, recoil, (0, -0.02, -0.02))
        _pose_frame(arm_obj, 18, aim_pose, (0, 0, -0.02))

    # 6. Reload (66 frames: lower rifle, open breech, reach pouch, insert round, close & return)
    def anim_reload(_act):
        _pose_frame(arm_obj, 1, ready_arms, (0, 0, 0))
        open_breech = {
            "Spine": (12, 0, 5),
            "Chest": (8, 0, 5),
            "Head": (18, 0, -5),
            "UpperArm_L": (48, 0, 24),
            "Forearm_L": (58, 0, 22),
            "UpperArm_R": (25, 0, -35),
            "Forearm_R": (60, 0, -20),
            "WeaponSocket": ((32, 0, -28), (-0.02, 0.08, -0.10)),
            "Thigh_L": (10, 0, 0),
            "Shin_L": (-14, 0, 0),
            "Thigh_R": (-10, 0, 0),
            "Shin_R": (-10, 0, 0),
        }
        reach_pouch = dict(open_breech)
        reach_pouch["UpperArm_R"] = (-18, 0, -25)
        reach_pouch["Forearm_R"] = (45, 0, 15)
        insert_round = dict(open_breech)
        insert_round["UpperArm_R"] = (48, 0, -18)
        insert_round["Forearm_R"] = (72, 0, -25)
        _pose_frame(arm_obj, 14, open_breech, (0, 0, -0.02))
        _pose_frame(arm_obj, 30, reach_pouch, (0, 0, -0.02))
        _pose_frame(arm_obj, 48, insert_round, (0, 0, -0.02))
        _pose_frame(arm_obj, 66, ready_arms, (0, 0, 0))

    # 7. BayonetCharge (24 frames loop)
    def anim_bayonet(_act):
        steps = [1, 7, 13, 19, 25]
        for idx, f in enumerate(steps):
            ang = (idx % 4) * (math.pi * 0.5)
            sw = math.sin(ang) * 55.0
            thrust = math.sin(ang * 2.0) * 0.08
            pose = {
                "Spine": (24, 0, 0),
                "Chest": (14, 0, 0),
                "Head": (-26, 0, 0),
                "UpperArm_R": (68, 0, -10),
                "Forearm_R": (35, 0, -10),
                "UpperArm_L": (74, 0, 18),
                "Forearm_L": (30, 0, 12),
                "WeaponSocket": ((4, 0, 0), (0.04, 0.16 + thrust, 0.02)),
                "Thigh_L": (sw, 0, 0),
                "Shin_L": (-max(12, -math.cos(ang) * 65), 0, 0),
                "Thigh_R": (-sw, 0, 0),
                "Shin_R": (-max(12, math.cos(ang) * 65), 0, 0),
            }
            _pose_frame(arm_obj, f, pose, (0, 0, -0.07))

    # 8. Death (36 frames)
    def anim_death(_act):
        _pose_frame(arm_obj, 1, ready_arms, (0, 0, 0))
        stagger = {
            "Spine": (-18, 5, 10),
            "Chest": (-15, 0, 12),
            "Head": (-20, 0, -10),
            "UpperArm_L": (20, 0, 45),
            "UpperArm_R": (15, 0, -45),
            "WeaponSocket": ((45, 15, -35), (0.10, 0.05, -0.15)),
            "Thigh_L": (25, 0, 5),
            "Shin_L": (-45, 0, 0),
            "Thigh_R": (-10, 0, -5),
            "Shin_R": (-35, 0, 0),
        }
        _pose_frame(arm_obj, 12, stagger, (0, -0.10, -0.15))
        fallen = {
            "Hips": (-85, 10, 15),
            "Spine": (-5, 0, 0),
            "Chest": (-5, 0, 0),
            "Head": (12, 0, 18),
            "UpperArm_L": (10, 0, 65),
            "Forearm_L": (25, 0, 20),
            "UpperArm_R": (15, 0, -68),
            "Forearm_R": (20, 0, -25),
            "WeaponSocket": ((80, 25, 0), (0.25, 0.10, -0.25)),
            "Thigh_L": (8, 0, 12),
            "Shin_L": (-12, 0, 0),
            "Thigh_R": (5, 0, -10),
            "Shin_R": (-8, 0, 0),
        }
        _pose_frame(arm_obj, 36, fallen, (0, -0.35, -0.78))

    # 9. Salute (48 frames: present arms & raise rifle/hand in victory)
    def anim_salute(_act):
        _pose_frame(arm_obj, 1, ready_arms, (0, 0, 0))
        cheer = {
            "Spine": (-6, 0, 0),
            "Chest": (-6, 0, 0),
            "Head": (-14, 0, 0),
            "UpperArm_R": (125, 0, -15),
            "Forearm_R": (25, 0, -10),
            "UpperArm_L": (118, 0, 15),
            "Forearm_L": (20, 0, 10),
            "WeaponSocket": ((-58, 0, 0), (0.04, 0.12, 0.28)),
        }
        _pose_frame(arm_obj, 18, cheer, (0, 0, 0.02))
        _pose_frame(arm_obj, 34, cheer, (0, 0, 0.02))
        _pose_frame(arm_obj, 48, ready_arms, (0, 0, 0))

    make_clip("Idle", 61, anim_idle)
    make_clip("Walk", 37, anim_walk)
    make_clip("Run", 25, anim_run)
    make_clip("Aim", 31, anim_aim)
    make_clip("Fire", 18, anim_fire)
    make_clip("Reload", 66, anim_reload)
    make_clip("BayonetCharge", 25, anim_bayonet)
    make_clip("Death", 36, anim_death)
    make_clip("Salute", 48, anim_salute)

    pbr.push_actions_to_nla(arm_obj, actions)


def build_soldier(faction: str):
    pbr.clear_scene()
    mesh_obj, part_groups = _build_soldier_mesh(faction)
    arm_obj = _build_armature(faction)
    _assign_weights(mesh_obj, arm_obj, part_groups)
    _create_all_animations(arm_obj)

    out_path = os.path.join(OUT_DIR, f"soldier_{faction}.glb")
    pbr.export_glb(out_path, export_animations=True, anim_mode="NLA_TRACKS")
    print(f"Exported Soldier ({faction}) -> {out_path}")


if __name__ == "__main__":
    build_soldier("chile")
    build_soldier("peru")
