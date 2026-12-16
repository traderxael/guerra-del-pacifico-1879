import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common_pbr as pbr
import build_soldiers as soldier_tools

ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(ROOT_DIR, "public", "models")


def _smart_uv_project(obj):
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    with bpy.context.temp_override(
        object=obj,
        active_object=obj,
        selected_objects=[obj],
        selected_editable_objects=[obj],
    ):
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        result = bpy.ops.uv.smart_project(island_margin=0.02, area_weight=0.0, correct_aspect=True, scale_to_bounds=True)
        if "FINISHED" not in result:
            raise RuntimeError(f"Smart UV Project failed: {result}")
        bpy.ops.object.mode_set(mode="OBJECT")
    obj.select_set(False)


def _build_prat_mesh():
    """Build a compact, fully weighted naval-officer character from the portrait brief."""
    mat_coat = pbr.get_pbr_material("Mat_ArturoPrat_Coat", "chile_wool", 256)
    mat_trousers = pbr.get_pbr_material("Mat_ArturoPrat_Trousers", "chile_wool", 256)
    mat_leather = pbr.get_pbr_material("Mat_ArturoPrat_Leather", "leather_black", 256)
    mat_skin = pbr.get_pbr_material("Mat_ArturoPrat_Skin", "skin_tone", 256)
    mat_gold = pbr.get_pbr_material("Mat_ArturoPrat_Gold", "brass_cannon", 256)
    mat_shirt = pbr.get_pbr_material("Mat_ArturoPrat_Shirt", "canvas_sail", 256)
    mat_hair = pbr.get_pbr_material("Mat_ArturoPrat_Hair", "leather_black", 256)
    mats = [mat_coat, mat_trousers, mat_leather, mat_skin, mat_gold, mat_shirt, mat_hair]

    bm = bmesh.new()
    part_groups = []
    append = soldier_tools._append_part
    limb = soldier_tools._limb_taper
    ellipsoid = soldier_tools._ellipsoid
    box = soldier_tools._box_part

    # Officer's long dark coat, divided at the natural waist and chest joints.
    append(bm, limb(Vector((0, 0, 0.82)), Vector((0, 0, 1.06)), 0.16, 0.12, 0.15, 0.11, 14, 3), 0, "Hips", part_groups)
    append(bm, limb(Vector((0, 0, 1.03)), Vector((0, 0, 1.25)), 0.15, 0.11, 0.175, 0.125, 14, 3), 0, "Spine", part_groups)
    append(bm, limb(Vector((0, 0, 1.23)), Vector((0, 0, 1.46)), 0.175, 0.125, 0.19, 0.12, 14, 3), 0, "Chest", part_groups)
    append(bm, limb(Vector((0, 0, 1.45)), Vector((0, 0, 1.51)), 0.075, 0.075, 0.068, 0.068, 12, 1), 5, "Chest", part_groups)

    # White shirt front, black bow tie, double-breasted brass buttons and waist belt.
    append(bm, box(Vector((0, 0.148, 1.315)), Vector((0.078, 0.018, 0.31))), 5, "Chest", part_groups)
    append(bm, box(Vector((0, 0.175, 1.485)), Vector((0.065, 0.018, 0.035))), 6, "Chest", part_groups)
    append(bm, box(Vector((-0.025, 0.18, 1.484)), Vector((0.033, 0.012, 0.024)), Euler((0, 0, -0.28))), 6, "Chest", part_groups)
    append(bm, box(Vector((0.025, 0.18, 1.484)), Vector((0.033, 0.012, 0.024)), Euler((0, 0, 0.28))), 6, "Chest", part_groups)
    for bz in [1.13, 1.20, 1.27, 1.34, 1.40]:
        for bx in [-0.035, 0.035]:
            append(bm, ellipsoid(Vector((bx, 0.171, bz)), Vector((0.009, 0.009, 0.009)), 8, 6), 4, "Chest", part_groups)
    append(bm, limb(Vector((0, 0, 0.99)), Vector((0, 0, 1.05)), 0.162, 0.122, 0.16, 0.12, 14, 1), 2, "Hips", part_groups)
    append(bm, box(Vector((0, 0.144, 1.02)), Vector((0.064, 0.025, 0.06))), 4, "Hips", part_groups)

    # Gold shoulder boards and short fringe, each attached to the chest/upper arm.
    for side, sgn in [("L", -1.0), ("R", 1.0)]:
        append(bm, ellipsoid(Vector((sgn * 0.17, 0.0, 1.43)), Vector((0.105, 0.12, 0.035)), 12, 8), 4, "Chest", part_groups)
        for i in range(4):
            x = sgn * (0.13 + i * 0.018)
            append(bm, limb(Vector((x, 0.04, 1.42)), Vector((x, 0.04, 1.365)), 0.006, 0.006, 0.004, 0.004, 6, 1), 4, f"UpperArm_{side}", part_groups)

    # Neck, bald crown with receding dark hair at the temples, beard, moustache and face.
    append(bm, limb(Vector((0, 0, 1.47)), Vector((0, 0, 1.56)), 0.055, 0.055, 0.05, 0.05, 10, 1), 3, "Neck", part_groups)
    append(bm, ellipsoid(Vector((0, 0.01, 1.635)), Vector((0.088, 0.102, 0.112)), 16, 12), 3, "Head", part_groups)
    for side, sgn in [("L", -1.0), ("R", 1.0)]:
        # Keep temple hair just outside the scalp so a game depth buffer does not shimmer.
        append(bm, ellipsoid(Vector((sgn * 0.102, -0.004, 1.64)), Vector((0.009, 0.045, 0.028)), 10, 8), 6, "Head", part_groups)
        append(bm, ellipsoid(Vector((sgn * 0.031, 0.105, 1.657)), Vector((0.009, 0.008, 0.006)), 8, 6), 6, "Head", part_groups)
        append(bm, ellipsoid(Vector((sgn * 0.031, 0.108, 1.675)), Vector((0.016, 0.009, 0.005)), 8, 6), 6, "Head", part_groups)
        append(bm, ellipsoid(Vector((sgn * 0.096, 0.008, 1.615)), Vector((0.018, 0.025, 0.03)), 8, 6), 3, "Head", part_groups)
    append(bm, ellipsoid(Vector((0, 0.135, 1.56)), Vector((0.072, 0.035, 0.063)), 12, 8), 6, "Head", part_groups)
    append(bm, limb(Vector((0, 0.14, 1.61)), Vector((0, 0.143, 1.49)), 0.052, 0.022, 0.006, 0.006, 12, 4), 6, "Head", part_groups)
    for side, sgn in [("L", -1.0), ("R", 1.0)]:
        append(bm, ellipsoid(Vector((sgn * 0.022, 0.17, 1.608)), Vector((0.028, 0.017, 0.012)), 10, 6), 6, "Head", part_groups)
    append(bm, ellipsoid(Vector((0, 0.111, 1.637)), Vector((0.012, 0.019, 0.025)), 8, 6), 3, "Head", part_groups)

    # Sleeves, gold cuff piping, hands, dark trousers and polished boots.
    for side, sgn in [("L", -1.0), ("R", 1.0)]:
        append(bm, ellipsoid(Vector((sgn * 0.17, 0.0, 1.40)), Vector((0.068, 0.068, 0.065)), 10, 8), 0, f"UpperArm_{side}", part_groups)
        append(bm, limb(Vector((sgn * 0.18, 0.0, 1.40)), Vector((sgn * 0.21, 0.02, 1.14)), 0.058, 0.058, 0.048, 0.048, 10, 3), 0, f"UpperArm_{side}", part_groups)
        append(bm, limb(Vector((sgn * 0.21, 0.02, 1.14)), Vector((sgn * 0.20, 0.06, 0.90)), 0.048, 0.048, 0.036, 0.036, 10, 3), 0, f"Forearm_{side}", part_groups)
        # A slightly larger gold cuff sits over the sleeve without coplanar surfaces.
        append(bm, limb(Vector((sgn * 0.20, 0.06, 0.96)), Vector((sgn * 0.20, 0.06, 0.92)), 0.052, 0.052, 0.046, 0.046, 10, 1), 4, f"Forearm_{side}", part_groups)
        append(bm, ellipsoid(Vector((sgn * 0.20, 0.08, 0.86)), Vector((0.036, 0.045, 0.052)), 10, 8), 3, f"Hand_{side}", part_groups)

        append(bm, limb(Vector((sgn * 0.10, 0.0, 0.90)), Vector((sgn * 0.10, 0.0, 0.48)), 0.085, 0.085, 0.066, 0.066, 12, 3), 1, f"Thigh_{side}", part_groups)
        append(bm, limb(Vector((sgn * 0.10, 0.0, 0.48)), Vector((sgn * 0.10, 0.0, 0.25)), 0.066, 0.066, 0.058, 0.058, 12, 2), 1, f"Shin_{side}", part_groups)
        append(bm, limb(Vector((sgn * 0.10, 0.0, 0.25)), Vector((sgn * 0.10, 0.0, 0.08)), 0.06, 0.06, 0.05, 0.05, 12, 2), 2, f"Shin_{side}", part_groups)
        append(bm, box(Vector((sgn * 0.10, 0.055, 0.045)), Vector((0.095, 0.23, 0.09))), 2, f"Foot_{side}", part_groups)

    mesh = bpy.data.meshes.new("ArturoPrat_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("ArturoPrat", mesh)
    bpy.context.collection.objects.link(obj)
    for mat in mats:
        obj.data.materials.append(mat)
    pbr.finalize_mesh_object(obj, smooth=True, box_uv_scale=1.0)
    _smart_uv_project(obj)
    return obj, part_groups


def _create_prat_animations(arm_obj):
    arm_obj.animation_data_create()
    actions = {}

    def make_clip(name, builder):
        action = bpy.data.actions.new(name)
        arm_obj.animation_data.action = action
        builder()
        actions[name] = action

    def idle():
        for frame in [1, 16, 31, 46, 61]:
            phase = ((frame - 1) / 60.0) * math.tau
            sway = math.sin(phase)
            pose = {
                "Spine": (1.0 + sway * 1.5, 0, 0),
                "Chest": (sway * 0.8, 0, 0),
                "Head": (-sway * 1.5, 0, math.sin(phase * 0.5) * 3.0),
            }
            soldier_tools._pose_frame(arm_obj, frame, pose, (0, 0, sway * 0.004))

    def walk():
        steps = [1, 10, 19, 28, 37]
        for idx, frame in enumerate(steps):
            phase = (idx % 4) * (math.pi * 0.5)
            swing = math.sin(phase) * 30.0
            knee_l = max(0.0, -math.cos(phase)) * 34.0
            knee_r = max(0.0, math.cos(phase)) * 34.0
            bob = abs(math.cos(phase)) * 0.025
            pose = {
                "Thigh_L": (swing, 0, 0), "Shin_L": (-knee_l, 0, 0),
                "Thigh_R": (-swing, 0, 0), "Shin_R": (-knee_r, 0, 0),
                "UpperArm_R": (-swing * 0.48, 0, -8), "Forearm_R": (-8, 0, -5),
                "UpperArm_L": (swing * 0.48, 0, 8), "Forearm_L": (-8, 0, 5),
                "Spine": (4, 0, math.cos(phase) * 2.0), "Chest": (2, 0, -math.cos(phase) * 2.0),
            }
            soldier_tools._pose_frame(arm_obj, frame, pose, (0, 0, -bob))

    def run():
        steps = [1, 7, 13, 19, 25]
        for idx, frame in enumerate(steps):
            phase = (idx % 4) * (math.pi * 0.5)
            swing = math.sin(phase) * 48.0
            knee_l = max(12.0, -math.cos(phase) * 60.0)
            knee_r = max(12.0, math.cos(phase) * 60.0)
            bob = abs(math.cos(phase)) * 0.05
            pose = {
                "Spine": (14, 0, math.cos(phase) * 4), "Chest": (8, 0, -math.cos(phase) * 4),
                "Head": (-10, 0, 0),
                "UpperArm_R": (-swing * 0.55, 0, -12), "Forearm_R": (-18, 0, -6),
                "UpperArm_L": (swing * 0.55, 0, 12), "Forearm_L": (-18, 0, 6),
                "Thigh_L": (swing, 0, 0), "Shin_L": (-knee_l, 0, 0), "Foot_L": (12, 0, 0),
                "Thigh_R": (-swing, 0, 0), "Shin_R": (-knee_r, 0, 0), "Foot_R": (12, 0, 0),
            }
            soldier_tools._pose_frame(arm_obj, frame, pose, (0, 0, -bob))

    def salute():
        neutral = {"Spine": (0, 0, 0), "Chest": (0, 0, 0), "Head": (0, 0, 0)}
        raised = {
            "Spine": (0, 0, 0), "Chest": (0, 0, 0), "Head": (-4, 0, 0),
            "UpperArm_R": (100, 0, -18), "Forearm_R": (72, 0, -8), "Hand_R": (0, 0, 0),
        }
        soldier_tools._pose_frame(arm_obj, 1, neutral)
        soldier_tools._pose_frame(arm_obj, 12, neutral)
        soldier_tools._pose_frame(arm_obj, 20, raised)
        soldier_tools._pose_frame(arm_obj, 34, raised)
        soldier_tools._pose_frame(arm_obj, 48, neutral)

    make_clip("Idle", idle)
    make_clip("Walk", walk)
    make_clip("Run", run)
    make_clip("Salute", salute)
    pbr.push_actions_to_nla(arm_obj, actions)


def build_arturo_prat():
    pbr.clear_scene()
    mesh_obj, part_groups = _build_prat_mesh()
    arm_obj = soldier_tools._build_armature("arturo_prat")
    arm_obj.name = "ArturoPrat_Rig"
    arm_obj.data.name = "ArturoPrat_Armature"
    soldier_tools._assign_weights(mesh_obj, arm_obj, part_groups)
    _create_prat_animations(arm_obj)

    out_path = os.path.join(OUT_DIR, "arturo_prat.glb")
    pbr.export_glb(out_path, export_animations=True, anim_mode="NLA_TRACKS")
    print(f"Exported Arturo Prat -> {out_path}")


if __name__ == "__main__":
    build_arturo_prat()
