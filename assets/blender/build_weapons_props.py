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


def _new_obj(name: str, bm: bmesh.types.BMesh, mat: bpy.types.Material, parent=None, location=(0, 0, 0), smooth=True, uv_scale=2.0):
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


def _cyl(r1, r2, length, segs=14, axis="Y"):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=length)
    if axis == "Y":
        bmesh.ops.rotate(bm, verts=bm.verts[:], matrix=Euler((-math.pi * 0.5, 0, 0)).to_matrix())
    elif axis == "X":
        bmesh.ops.rotate(bm, verts=bm.verts[:], matrix=Euler((0, math.pi * 0.5, 0)).to_matrix())
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def _box(sx, sy, sz, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, verts=bm.verts[:], vec=Vector((sx, sy, sz)))
    if rot is not None:
        bmesh.ops.rotate(bm, verts=bm.verts[:], matrix=rot.to_matrix())
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def build_rifle(kind: str):
    """Build 1st-person animated historical rifle oriented forward +Y, sights aligned along X=0, Z=0.055."""
    pbr.clear_scene()
    is_comblain = kind == "comblain"
    mat_wood = pbr.get_pbr_material(f"{kind}_Walnut", "walnut_wood", 256)
    mat_steel = pbr.get_pbr_material(f"{kind}_Steel", "dark_steel", 256)
    mat_brass = pbr.get_pbr_material(f"{kind}_Brass", "brass_cannon", 256)

    # Armature for clean 1P weapon + breech/bolt + cartridge animation
    arm_data = bpy.data.armatures.new(f"Rifle_{kind}_ArmData")
    arm_obj = bpy.data.objects.new(f"Rifle_{kind}_Rig", arm_data)
    bpy.context.collection.objects.link(arm_obj)

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    b_root = arm_data.edit_bones.new("Rifle_Body")
    b_root.head = Vector((0, 0, 0))
    b_root.tail = Vector((0, 0.3, 0))

    b_mech = arm_data.edit_bones.new("Breech_Mech")
    b_mech.head = Vector((0, 0.04, 0.0))
    b_mech.tail = Vector((0, 0.12, 0.0))
    b_mech.parent = b_root

    b_cart = arm_data.edit_bones.new("Cartridge")
    b_cart.head = Vector((0, -0.02, 0.03))
    b_cart.tail = Vector((0, 0.04, 0.03))
    b_cart.parent = b_root

    b_hand_r = arm_data.edit_bones.new("Hand_R")
    b_hand_r.head = Vector((0.04, -0.10, -0.04))
    b_hand_r.tail = Vector((0.02, -0.03, -0.02))
    b_hand_r.parent = b_root
    bpy.ops.object.mode_set(mode="OBJECT")

    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"

    def bind_to_bone(obj, bone_name):
        obj.parent = arm_obj
        obj.parent_type = "BONE"
        obj.parent_bone = bone_name
        # Offset bone-parenting local position because Blender bone parenting anchors at bone tail!
        # Using Armature modifier + vertex group avoids tail-offset surprises cleanly.
        obj.parent_type = "OBJECT"
        vg = obj.vertex_groups.new(name=bone_name)
        vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm_obj

    # 1. Walnut stock & forestock
    butt_bm = _box(0.038, 0.34, 0.095, Euler((0.09, 0, 0)))
    bmesh.ops.translate(butt_bm, verts=butt_bm.verts[:], vec=Vector((0, -0.22, -0.035)))
    bind_to_bone(_new_obj("Stock_Butt", butt_bm, mat_wood, smooth=True), "Rifle_Body")

    fore_bm = _box(0.032, 0.56, 0.045)
    bmesh.ops.translate(fore_bm, verts=fore_bm.verts[:], vec=Vector((0, 0.34, -0.002)))
    bind_to_bone(_new_obj("Stock_Fore", fore_bm, mat_wood, smooth=True), "Rifle_Body")

    # Brass buttplate
    bp_bm = _box(0.040, 0.015, 0.105)
    bmesh.ops.translate(bp_bm, verts=bp_bm.verts[:], vec=Vector((0, -0.39, -0.052)))
    bind_to_bone(_new_obj("Buttplate", bp_bm, mat_brass, smooth=False), "Rifle_Body")

    # 2. Steel receiver & rifled barrel (sights aligned at Z = +0.055!)
    recv_bm = _box(0.036, 0.14, 0.052)
    bmesh.ops.translate(recv_bm, verts=recv_bm.verts[:], vec=Vector((0, 0.02, 0.012)))
    bind_to_bone(_new_obj("Receiver", recv_bm, mat_steel, smooth=False), "Rifle_Body")

    barrel_bm = _cyl(0.014, 0.011, 0.78, segs=14, axis="Y")
    bmesh.ops.translate(barrel_bm, verts=barrel_bm.verts[:], vec=Vector((0, 0.45, 0.024)))
    bind_to_bone(_new_obj("Barrel", barrel_bm, mat_steel, smooth=True), "Rifle_Body")

    # Brass barrel bands
    for by in [0.22, 0.44, 0.62]:
        band_bm = _cyl(0.019, 0.019, 0.024, segs=12, axis="Y")
        bmesh.ops.translate(band_bm, verts=band_bm.verts[:], vec=Vector((0, by, 0.014)))
        bind_to_bone(_new_obj(f"Band_{by:.2f}", band_bm, mat_brass, smooth=True), "Rifle_Body")

    # Rear tangent sight (notched U-post) & Front blade sight at Z=0.055
    rear_l = _box(0.006, 0.025, 0.018)
    bmesh.ops.translate(rear_l, verts=rear_l.verts[:], vec=Vector((-0.007, 0.14, 0.048)))
    bind_to_bone(_new_obj("RearSight_L", rear_l, mat_steel, smooth=False), "Rifle_Body")
    rear_r = _box(0.006, 0.025, 0.018)
    bmesh.ops.translate(rear_r, verts=rear_r.verts[:], vec=Vector((0.007, 0.14, 0.048)))
    bind_to_bone(_new_obj("RearSight_R", rear_r, mat_steel, smooth=False), "Rifle_Body")
    front_s = _box(0.003, 0.014, 0.018)
    bmesh.ops.translate(front_s, verts=front_s.verts[:], vec=Vector((0.0, 0.80, 0.046)))
    bind_to_bone(_new_obj("FrontSight", front_s, mat_brass, smooth=False), "Rifle_Body")

    # 3. Bayonet (triangular socket for Comblain, curved yataghan sword-bayonet for Chassepot)
    if is_comblain:
        bay_bm = _cyl(0.009, 0.0015, 0.44, segs=3, axis="Y")
        bmesh.ops.translate(bay_bm, verts=bay_bm.verts[:], vec=Vector((0.018, 0.98, 0.018)))
        bind_to_bone(_new_obj("Bayonet", bay_bm, mat_steel, smooth=False), "Rifle_Body")
    else:
        bay_bm = _box(0.005, 0.46, 0.024)
        bmesh.ops.translate(bay_bm, verts=bay_bm.verts[:], vec=Vector((0.020, 0.99, 0.012)))
        bind_to_bone(_new_obj("Bayonet", bay_bm, mat_steel, smooth=False), "Rifle_Body")
        guard_bm = _box(0.012, 0.02, 0.065)
        bmesh.ops.translate(guard_bm, verts=guard_bm.verts[:], vec=Vector((0.020, 0.77, 0.008)))
        bind_to_bone(_new_obj("Bayonet_Guard", guard_bm, mat_brass, smooth=False), "Rifle_Body")

    # 4. Moving BreechBlock (Comblain lever) or BoltHandle (Chassepot)
    if is_comblain:
        breech_bm = _box(0.028, 0.06, 0.042)
        bmesh.ops.translate(breech_bm, verts=breech_bm.verts[:], vec=Vector((0, 0.03, 0.020)))
        bind_to_bone(_new_obj("BreechBlock", breech_bm, mat_steel, smooth=False), "Breech_Mech")
        lever_bm = _box(0.016, 0.09, 0.022, Euler((-0.35, 0, 0)))
        bmesh.ops.translate(lever_bm, verts=lever_bm.verts[:], vec=Vector((0, -0.02, -0.030)))
        bind_to_bone(_new_obj("TriggerLever", lever_bm, mat_brass, smooth=False), "Breech_Mech")
    else:
        bolt_bm = _cyl(0.011, 0.011, 0.09, segs=10, axis="Y")
        bmesh.ops.translate(bolt_bm, verts=bolt_bm.verts[:], vec=Vector((0, 0.03, 0.028)))
        bind_to_bone(_new_obj("BoltBody", bolt_bm, mat_steel, smooth=True), "Breech_Mech")
        knob_bm = _cyl(0.006, 0.009, 0.045, segs=10, axis="X")
        bmesh.ops.translate(knob_bm, verts=knob_bm.verts[:], vec=Vector((0.025, 0.01, 0.028)))
        bind_to_bone(_new_obj("BoltHandle", knob_bm, mat_steel, smooth=True), "Breech_Mech")

    # 5. Brass Cartridge (visible during Reload clip)
    cart_bm = _cyl(0.0065, 0.0060, 0.055, segs=10, axis="Y")
    bmesh.ops.translate(cart_bm, verts=cart_bm.verts[:], vec=Vector((0, 0.03, 0.028)))
    bind_to_bone(_new_obj("Brass_Cartridge", cart_bm, mat_brass, smooth=True), "Cartridge")

    # 6. First-person sculpted uniform forearms, cuffs & hands (prefixed FP_ so 3P clones hide them cleanly)
    mat_sleeve = pbr.get_pbr_material(f"{kind}_Sleeve", "chile_wool" if is_comblain else "peru_wool", 256)
    mat_skin = pbr.get_pbr_material(f"{kind}_Skin", "skin_tone", 256)
    mat_cuff = pbr.get_pbr_material(f"{kind}_Cuff", "crimson_accent" if not is_comblain else "brass_cannon", 256)

    # Left support forearm + hand cradling forestock (Rifle_Body)
    l_sleeve = _cyl(0.052, 0.042, 0.28, segs=12, axis="Y")
    bmesh.ops.rotate(l_sleeve, verts=l_sleeve.verts[:], matrix=Euler((0.28, 0.0, -0.38)).to_matrix())
    bmesh.ops.translate(l_sleeve, verts=l_sleeve.verts[:], vec=Vector((-0.095, 0.14, -0.075)))
    bind_to_bone(_new_obj("FP_Forearm_L", l_sleeve, mat_sleeve, smooth=True), "Rifle_Body")

    l_cuff = _cyl(0.044, 0.043, 0.025, segs=12, axis="Y")
    bmesh.ops.rotate(l_cuff, verts=l_cuff.verts[:], matrix=Euler((0.28, 0.0, -0.38)).to_matrix())
    bmesh.ops.translate(l_cuff, verts=l_cuff.verts[:], vec=Vector((-0.042, 0.26, -0.036)))
    bind_to_bone(_new_obj("FP_Cuff_L", l_cuff, mat_cuff, smooth=True), "Rifle_Body")

    l_hand = _box(0.044, 0.078, 0.046, Euler((0.08, 0.0, -0.18)))
    bmesh.ops.translate(l_hand, verts=l_hand.verts[:], vec=Vector((-0.012, 0.30, -0.014)))
    bind_to_bone(_new_obj("FP_Hand_L", l_hand, mat_skin, smooth=True), "Rifle_Body")

    # Right firing/reloading forearm + hand gripping rifle wrist (Hand_R bone animates in Reload!)
    r_sleeve = _cyl(0.054, 0.043, 0.26, segs=12, axis="Y")
    bmesh.ops.rotate(r_sleeve, verts=r_sleeve.verts[:], matrix=Euler((0.22, 0.0, 0.34)).to_matrix())
    bmesh.ops.translate(r_sleeve, verts=r_sleeve.verts[:], vec=Vector((0.088, -0.20, -0.078)))
    bind_to_bone(_new_obj("FP_Forearm_R", r_sleeve, mat_sleeve, smooth=True), "Hand_R")

    r_cuff = _cyl(0.045, 0.044, 0.025, segs=12, axis="Y")
    bmesh.ops.rotate(r_cuff, verts=r_cuff.verts[:], matrix=Euler((0.22, 0.0, 0.34)).to_matrix())
    bmesh.ops.translate(r_cuff, verts=r_cuff.verts[:], vec=Vector((0.042, -0.09, -0.046)))
    bind_to_bone(_new_obj("FP_Cuff_R", r_cuff, mat_cuff, smooth=True), "Hand_R")

    r_hand = _box(0.042, 0.075, 0.048, Euler((0.05, 0.0, 0.15)))
    bmesh.ops.translate(r_hand, verts=r_hand.verts[:], vec=Vector((0.014, -0.045, -0.024)))
    bind_to_bone(_new_obj("FP_Hand_R", r_hand, mat_skin, smooth=True), "Hand_R")

    # Animations (Idle, Fire, Reload, BayonetThrust)
    arm_obj.animation_data_create()
    actions = {}

    def key_rifle(frame, body_loc=(0, 0, 0), body_rot=(0, 0, 0), mech_loc=(0, 0, 0), mech_rot=(0, 0, 0), cart_loc=(0, 0, -0.006), hand_r_loc=(0, 0, 0), hand_r_rot=(0, 0, 0)):
        bpy.context.scene.frame_set(frame)
        pb_b = arm_obj.pose.bones["Rifle_Body"]
        pb_m = arm_obj.pose.bones["Breech_Mech"]
        pb_c = arm_obj.pose.bones["Cartridge"]
        pb_hr = arm_obj.pose.bones["Hand_R"]
        pb_b.location = Vector(body_loc)
        pb_b.rotation_quaternion = Euler([math.radians(a) for a in body_rot], "XYZ").to_quaternion()
        pb_m.location = Vector(mech_loc)
        pb_m.rotation_quaternion = Euler([math.radians(a) for a in mech_rot], "XYZ").to_quaternion()
        pb_c.location = Vector(cart_loc)
        pb_c.rotation_quaternion = Euler((0, 0, 0), "XYZ").to_quaternion()
        pb_hr.location = Vector(hand_r_loc)
        pb_hr.rotation_quaternion = Euler([math.radians(a) for a in hand_r_rot], "XYZ").to_quaternion()
        for pb in (pb_b, pb_m, pb_c, pb_hr):
            pb.keyframe_insert("location", frame=frame)
            pb.keyframe_insert("rotation_quaternion", frame=frame)

    # Idle
    act_idle = bpy.data.actions.new("Idle")
    arm_obj.animation_data.action = act_idle
    key_rifle(1, (0, 0, 0), (0, 0, 0))
    key_rifle(31, (0, 0, 0.003), (0.6, 0, 0))
    key_rifle(61, (0, 0, 0), (0, 0, 0))
    actions["Idle"] = act_idle

    # Fire
    act_fire = bpy.data.actions.new("Fire")
    arm_obj.animation_data.action = act_fire
    key_rifle(1, (0, 0, 0), (0, 0, 0))
    key_rifle(3, (0, -0.055, 0.015), (7.5, 0, 0))
    key_rifle(8, (0, -0.020, 0.006), (2.5, 0, 0))
    key_rifle(16, (0, 0, 0), (0, 0, 0))
    actions["Fire"] = act_fire

    # Reload (right hand works lever/bolt and loads cartridge!)
    act_rel = bpy.data.actions.new("Reload")
    arm_obj.animation_data.action = act_rel
    key_rifle(1, (0, 0, 0), (0, 0, 0), (0, 0, 0), (0, 0, 0), (0, 0, -0.006), (0, 0, 0), (0, 0, 0))
    mech_open_loc = (0, 0, -0.028) if is_comblain else (0, -0.065, 0)
    mech_open_rot = (-24, 0, 0) if is_comblain else (0, 65, 0)
    key_rifle(14, (-0.03, -0.04, -0.04), (-14, 24, 18), mech_open_loc, mech_open_rot, (0, 0, -0.006), (0.02, 0.04, -0.03), (-18, 0, 10))
    key_rifle(28, (-0.03, -0.04, -0.04), (-14, 24, 18), mech_open_loc, mech_open_rot, (0.04, -0.04, 0.04), (0.05, 0.02, 0.04), (8, 12, -16))
    key_rifle(42, (-0.03, -0.04, -0.04), (-14, 24, 18), mech_open_loc, mech_open_rot, (0, 0.01, 0.0), (0.01, 0.06, 0.03), (5, 0, -8))
    key_rifle(54, (-0.02, -0.02, -0.02), (-6, 10, 8), (0, 0, 0), (0, 0, 0), (0, 0.01, -0.006), (0, 0.02, 0), (0, 0, 0))
    key_rifle(66, (0, 0, 0), (0, 0, 0), (0, 0, 0), (0, 0, 0), (0, 0, -0.006), (0, 0, 0), (0, 0, 0))
    actions["Reload"] = act_rel

    # BayonetThrust
    act_bay = bpy.data.actions.new("BayonetThrust")
    arm_obj.animation_data.action = act_bay
    key_rifle(1, (0, 0, 0), (0, 0, 0))
    key_rifle(5, (0.02, -0.10, -0.03), (-6, -12, 8))
    key_rifle(10, (0.0, 0.28, 0.01), (2, -18, 0))
    key_rifle(22, (0, 0, 0), (0, 0, 0))
    actions["BayonetThrust"] = act_bay

    pbr.push_actions_to_nla(arm_obj, actions)
    out_path = os.path.join(OUT_DIR, f"rifle_{kind}.glb")
    pbr.export_glb(out_path, export_animations=True, anim_mode="NLA_TRACKS")
    print(f"Exported Rifle ({kind}) -> {out_path}")


def build_parrott_cannon():
    """Build 100-lb Parrott / Krupp fortress cannon with FireRecoil animation."""
    pbr.clear_scene()
    mat_steel = pbr.get_pbr_material("Cannon_Steel", "dark_steel", 256)
    mat_brass = pbr.get_pbr_material("Cannon_Brass", "brass_cannon", 256)
    mat_wood = pbr.get_pbr_material("Cannon_Wood", "walnut_wood", 256)

    arm_data = bpy.data.armatures.new("Cannon_ArmData")
    arm_obj = bpy.data.objects.new("Cannon_Rig", arm_data)
    bpy.context.collection.objects.link(arm_obj)

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    b_carr = arm_data.edit_bones.new("Carriage")
    b_carr.head = Vector((0, 0, 0))
    b_carr.tail = Vector((0, 0.5, 0))
    b_tube = arm_data.edit_bones.new("Barrel_Tube")
    b_tube.head = Vector((0, 0, 0.85))
    b_tube.tail = Vector((0, 0.8, 0.85))
    b_tube.parent = b_carr
    bpy.ops.object.mode_set(mode="OBJECT")

    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"

    def bind(obj, bname):
        obj.parent = arm_obj
        vg = obj.vertex_groups.new(name=bname)
        vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm_obj

    # Carriage cheeks + axle + trail + wheels
    for sx in [-0.34, 0.34]:
        chk = _box(0.14, 1.9, 0.42)
        bmesh.ops.translate(chk, verts=chk.verts[:], vec=Vector((sx, -0.35, 0.58)))
        bind(_new_obj(f"Cheek_{sx:.2f}", chk, mat_wood, smooth=False), "Carriage")

    axle = _cyl(0.08, 0.08, 1.38, segs=12, axis="X")
    bmesh.ops.translate(axle, verts=axle.verts[:], vec=Vector((0, 0.15, 0.55)))
    bind(_new_obj("Axle", axle, mat_steel, smooth=True), "Carriage")

    for side, sx in [("L", -0.64), ("R", 0.64)]:
        rim = _cyl(0.55, 0.55, 0.10, segs=20, axis="X")
        bmesh.ops.translate(rim, verts=rim.verts[:], vec=Vector((sx, 0.15, 0.55)))
        bind(_new_obj(f"Wheel_{side}", rim, mat_wood, smooth=True), "Carriage")
        hub = _cyl(0.14, 0.14, 0.16, segs=12, axis="X")
        bmesh.ops.translate(hub, verts=hub.verts[:], vec=Vector((sx, 0.15, 0.55)))
        bind(_new_obj(f"Hub_{side}", hub, mat_brass, smooth=True), "Carriage")

    # Heavy Parrott barrel with reinforced breech band
    tube = _cyl(0.22, 0.13, 2.75, segs=18, axis="Y")
    bmesh.ops.translate(tube, verts=tube.verts[:], vec=Vector((0, 0.45, 0.88)))
    bind(_new_obj("Cannon_Barrel", tube, mat_steel, smooth=True), "Barrel_Tube")

    band = _cyl(0.255, 0.255, 0.65, segs=18, axis="Y")
    bmesh.ops.translate(band, verts=band.verts[:], vec=Vector((0, -0.42, 0.88)))
    bind(_new_obj("Parrott_Reinforce", band, mat_brass, smooth=True), "Barrel_Tube")

    knob = _cyl(0.09, 0.06, 0.22, segs=12, axis="Y")
    bmesh.ops.translate(knob, verts=knob.verts[:], vec=Vector((0, -1.0, 0.88)))
    bind(_new_obj("Cascabel", knob, mat_steel, smooth=True), "Barrel_Tube")

    # FireRecoil animation (28 frames)
    arm_obj.animation_data_create()
    act = bpy.data.actions.new("FireRecoil")
    arm_obj.animation_data.action = act
    pb_c = arm_obj.pose.bones["Carriage"]
    pb_t = arm_obj.pose.bones["Barrel_Tube"]

    for f, cy, ty, pitch in [(1, 0, 0, 0), (4, -0.18, -0.35, -3.5), (14, -0.12, -0.20, -1.5), (28, 0, 0, 0)]:
        bpy.context.scene.frame_set(f)
        pb_c.location = Vector((0, cy, 0))
        pb_c.rotation_quaternion = Euler((0, 0, 0), "XYZ").to_quaternion()
        pb_t.location = Vector((0, ty, 0))
        pb_t.rotation_quaternion = Euler((math.radians(pitch), 0, 0), "XYZ").to_quaternion()
        pb_c.keyframe_insert("location", frame=f)
        pb_c.keyframe_insert("rotation_quaternion", frame=f)
        pb_t.keyframe_insert("location", frame=f)
        pb_t.keyframe_insert("rotation_quaternion", frame=f)

    pbr.push_actions_to_nla(arm_obj, {"FireRecoil": act})
    out_path = os.path.join(OUT_DIR, "cannon_parrott.glb")
    pbr.export_glb(out_path, export_animations=True, anim_mode="NLA_TRACKS")
    print(f"Exported Parrott Cannon -> {out_path}")


def build_fort_props():
    """Build modular Morro de Arica fortification props pack with distinct named nodes."""
    pbr.clear_scene()
    mat_sand = pbr.get_pbr_material("Prop_Sandbag", "sandbag_burlap", 256)
    mat_wood = pbr.get_pbr_material("Prop_Wood", "walnut_wood", 256)
    mat_steel = pbr.get_pbr_material("Prop_Steel", "dark_steel", 256)
    mat_brass = pbr.get_pbr_material("Prop_Brass", "brass_cannon", 256)
    mat_crimson = pbr.get_pbr_material("Prop_Crimson", "crimson_accent", 256)
    mat_flag_cl = pbr.get_pbr_material("Prop_Flag_Chile", "flag_chile", 256)
    mat_flag_pe = pbr.get_pbr_material("Prop_Flag_Peru", "flag_peru", 256)

    # 1. Sandbag_Wall (4.2m wide x 1.35m tall, tightly stacked)
    bm_wall = bmesh.new()
    for row in range(6):
        z = 0.12 + row * 0.20
        count = 6 if row % 2 == 0 else 5
        for col in range(count):
            x = (col - (count - 1) * 0.5) * 0.62
            y = math.sin(col * 0.7 + row) * 0.03
            b_bag = bmesh.new()
            bmesh.ops.create_uvsphere(b_bag, u_segments=10, v_segments=6, radius=1.0)
            for v in b_bag.verts:
                v.co.x = v.co.x * 0.36 + x
                v.co.y = v.co.y * 0.26 + y
                v.co.z = v.co.z * 0.14 + z
            vm = {v.index: bm_wall.verts.new(v.co) for v in b_bag.verts}
            for f in b_bag.faces:
                bm_wall.faces.new([vm[v.index] for v in f.verts])
            b_bag.free()
    _new_obj("Sandbag_Wall", bm_wall, mat_sand, smooth=True, uv_scale=1.2)

    # 2. Ammo_Crate
    crate_bm = _box(0.85, 0.55, 0.45)
    bmesh.ops.translate(crate_bm, verts=crate_bm.verts[:], vec=Vector((0, 0, 0.225)))
    _new_obj("Ammo_Crate", crate_bm, mat_wood, smooth=False, uv_scale=1.5)

    # 3. Powder_Barrel
    barrel_bm = _cyl(0.28, 0.26, 0.72, segs=14, axis="Z")
    bmesh.ops.translate(barrel_bm, verts=barrel_bm.verts[:], vec=Vector((0, 0, 0.36)))
    _new_obj("Powder_Barrel", barrel_bm, mat_wood, smooth=True, uv_scale=1.5)

    # 4. Landmine_Polvorin (buried wooden box + red warning stake)
    mine_root = bpy.data.objects.new("Landmine_Polvorin", None)
    bpy.context.collection.objects.link(mine_root)
    mbox = _box(0.65, 0.65, 0.24)
    bmesh.ops.translate(mbox, verts=mbox.verts[:], vec=Vector((0, 0, 0.06)))
    _new_obj("Polvorin_Box", mbox, mat_wood, parent=mine_root, smooth=False)
    stake = _cyl(0.02, 0.015, 0.45, segs=8, axis="Z")
    bmesh.ops.translate(stake, verts=stake.verts[:], vec=Vector((0.25, 0.25, 0.22)))
    _new_obj("Polvorin_Stake", stake, mat_crimson, parent=mine_root, smooth=True)

    # 5. Flagpole_Morro (8m flagpole + Chile & Peru flags ready to swap/hoist in Three.js)
    pole_root = bpy.data.objects.new("Flagpole_Morro", None)
    bpy.context.collection.objects.link(pole_root)
    mast = _cyl(0.11, 0.055, 8.5, segs=12, axis="Z")
    bmesh.ops.translate(mast, verts=mast.verts[:], vec=Vector((0, 0, 4.25)))
    _new_obj("Flagpole_Mast", mast, mat_wood, parent=pole_root, smooth=True)
    finial = _cyl(0.10, 0.02, 0.30, segs=12, axis="Z")
    bmesh.ops.translate(finial, verts=finial.verts[:], vec=Vector((0, 0, 8.65)))
    _new_obj("Flagpole_Finial", finial, mat_brass, parent=pole_root, smooth=True)

    for fname, mat_f in [("Flag_Chile_Mesh", mat_flag_cl), ("Flag_Peru_Mesh", mat_flag_pe)]:
        bm_f = bmesh.new()
        cols, rows = 10, 4
        w, h = 2.6, 1.55
        grid = []
        for r in range(rows + 1):
            z = -h * 0.5 + (r / rows) * h
            row_v = [bm_f.verts.new(Vector((0.08 + (c / cols) * w, 0.0, z))) for c in range(cols + 1)]
            grid.append(row_v)
        for r in range(rows):
            for c in range(cols):
                bm_f.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
        me = bpy.data.meshes.new(fname)
        bm_f.to_mesh(me)
        bm_f.free()
        fobj = bpy.data.objects.new(fname, me)
        bpy.context.collection.objects.link(fobj)
        fobj.parent = pole_root
        fobj.location = (0.0, 0.0, 7.45)
        fobj.data.materials.append(mat_f)
        pbr.assign_planar_flag_uvs(fobj)

    # 6. Gabion_Cluster (3 wicker & earthwork artillery gabions)
    gab_root = bpy.data.objects.new("Gabion_Cluster", None)
    bpy.context.collection.objects.link(gab_root)
    for gi, gx in enumerate([-0.92, 0.0, 0.92]):
        gy = 0.20 if gi == 1 else 0.0
        g_cyl = _cyl(0.42, 0.42, 1.15, segs=12, axis="Z")
        bmesh.ops.translate(g_cyl, verts=g_cyl.verts[:], vec=Vector((gx, gy, 0.575)))
        _new_obj(f"Gabion_Body_{gi}", g_cyl, mat_wood, parent=gab_root, smooth=True, uv_scale=1.6)
        g_top = _cyl(0.39, 0.39, 0.12, segs=12, axis="Z")
        bmesh.ops.translate(g_top, verts=g_top.verts[:], vec=Vector((gx, gy, 1.12)))
        _new_obj(f"Gabion_Fill_{gi}", g_top, mat_sand, parent=gab_root, smooth=True, uv_scale=1.4)

    # 7. Cheval_De_Frise (3.2m anti-infantry spiked timber barrier)
    cdf_root = bpy.data.objects.new("Cheval_De_Frise", None)
    bpy.context.collection.objects.link(cdf_root)
    beam = _cyl(0.11, 0.11, 3.2, segs=10, axis="X")
    bmesh.ops.translate(beam, verts=beam.verts[:], vec=Vector((0.0, 0.0, 0.62)))
    _new_obj("CDF_Beam", beam, mat_wood, parent=cdf_root, smooth=True, uv_scale=1.5)
    for si in range(7):
        sx = -1.35 + si * 0.45
        for tilt in [-0.72, 0.72]:
            sp = _cyl(0.045, 0.01, 1.65, segs=6, axis="Z")
            bmesh.ops.rotate(sp, verts=sp.verts[:], matrix=Euler((tilt, 0.0, 0.0)).to_matrix())
            bmesh.ops.translate(sp, verts=sp.verts[:], vec=Vector((sx, 0.0, 0.62)))
            _new_obj(f"CDF_Spike_{si}_{'A' if tilt > 0 else 'B'}", sp, mat_wood, parent=cdf_root, smooth=False, uv_scale=1.5)

    # 8. Trench_Revetment (4.4m timber-braced earthen parapet)
    tr_root = bpy.data.objects.new("Trench_Revetment", None)
    bpy.context.collection.objects.link(tr_root)
    planks = _box(4.4, 0.16, 1.15)
    bmesh.ops.translate(planks, verts=planks.verts[:], vec=Vector((0.0, 0.0, 0.575)))
    _new_obj("Trench_Planks", planks, mat_wood, parent=tr_root, smooth=False, uv_scale=1.4)
    berm = _box(4.4, 0.95, 0.95)
    bmesh.ops.translate(berm, verts=berm.verts[:], vec=Vector((0.0, 0.55, 0.475)))
    _new_obj("Trench_Berm", berm, mat_sand, parent=tr_root, smooth=True, uv_scale=1.2)
    for pi in [-1.8, -0.6, 0.6, 1.8]:
        post = _cyl(0.06, 0.06, 1.32, segs=8, axis="Z")
        bmesh.ops.translate(post, verts=post.verts[:], vec=Vector((pi, -0.10, 0.66)))
        _new_obj(f"Trench_Post_{pi:.1f}", post, mat_wood, parent=tr_root, smooth=True, uv_scale=1.5)

    out_path = os.path.join(OUT_DIR, "fort_props.glb")
    pbr.export_glb(out_path, export_animations=False)
    print(f"Exported Fort Props -> {out_path}")


if __name__ == "__main__":
    build_rifle("comblain")
    build_rifle("chassepot")
    build_parrott_cannon()
    build_fort_props()
