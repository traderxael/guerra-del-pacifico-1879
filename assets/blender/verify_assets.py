import json
import math
import os
import sys
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common_pbr as pbr

ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
MODELS_DIR = os.path.join(ROOT_DIR, "public", "models")
QA_DIR = os.path.join(SCRIPT_DIR, "qa_renders")

EXPECTED = {
    "huascar.glb": {
        "nodes": ["Turret_Coles", "Guns_Elevation", "Smokestack_Tip", "Rudder", "Propeller"],
        "anims": ["FlagWave"],
    },
    "esmeralda.glb": {
        "nodes": ["Port_Guns", "Starboard_Guns", "Smokestack_Tip", "Rudder"],
        "anims": ["FlagWave"],
    },
    "cochrane.glb": {
        "nodes": ["Casemate_Armor", "Port_Guns", "Starboard_Guns", "Smokestack_Tip", "Rudder", "Propeller"],
        "anims": ["FlagWave"],
    },
    "arturo_prat.glb": {
        "nodes": ["ArturoPrat", "Hips", "WeaponSocket"],
        "anims": ["Idle", "Walk", "Run", "Salute"],
    },
    "soldier_chile.glb": {
        "nodes": ["Soldier_chile", "WeaponSocket"],
        "anims": ["Idle", "Walk", "Run", "Aim", "Fire", "Reload", "BayonetCharge", "Death", "Salute"],
    },
    "soldier_peru.glb": {
        "nodes": ["Soldier_peru", "WeaponSocket"],
        "anims": ["Idle", "Walk", "Run", "Aim", "Fire", "Reload", "BayonetCharge", "Death", "Salute"],
    },
    "rifle_comblain.glb": {
        "nodes": ["Receiver", "Barrel", "Bayonet", "BreechBlock"],
        "anims": ["Idle", "Fire", "Reload", "BayonetThrust"],
    },
    "rifle_chassepot.glb": {
        "nodes": ["Receiver", "Barrel", "Bayonet", "BoltHandle"],
        "anims": ["Idle", "Fire", "Reload", "BayonetThrust"],
    },
    "cannon_parrott.glb": {
        "nodes": ["Cannon_Barrel", "Parrott_Reinforce"],
        "anims": ["FireRecoil"],
    },
    "fort_props.glb": {
        "nodes": [
            "Sandbag_Wall",
            "Ammo_Crate",
            "Powder_Barrel",
            "Landmine_Polvorin",
            "Flagpole_Morro",
            "Gabion_Cluster",
            "Cheval_De_Frise",
            "Trench_Revetment",
        ],
        "anims": [],
    },
}


def _scene_bounds():
    bpy.context.view_layer.update()
    pts = []
    tris = 0
    for ob in bpy.data.objects:
        if ob.type == "MESH":
            tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
            for corner in ob.bound_box:
                pts.append(ob.matrix_world @ Vector(corner))
    if not pts:
        return Vector((0, 0, 0)), Vector((1, 1, 1)), 0
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return mn, mx, tris


def render_qa_shot(glb_path: str, out_png: str):
    pbr.clear_scene()
    bpy.ops.import_scene.gltf(filepath=glb_path)

    mn, mx, tris = _scene_bounds()
    center = (mn + mx) * 0.5
    diag = max((mx - mn).length, 0.5)

    scene = bpy.context.scene
    # Use Workbench textured/material studio lighting or EEVEE
    try:
        scene.render.engine = "BLENDER_EEVEE"
    except TypeError:
        scene.render.engine = "BLENDER_WORKBENCH"

    if scene.world is None:
        scene.world = bpy.data.worlds.new("QA_World")
    nt = scene.world.node_tree
    bg = next((n for n in nt.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs[0].default_value = (0.14, 0.16, 0.19, 1.0)
        bg.inputs[1].default_value = 1.1

    # Key & fill lights
    key_data = bpy.data.lights.new("KeyLight", type="SUN")
    key_data.energy = 3.2
    key_obj = bpy.data.objects.new("KeyLight", key_data)
    bpy.context.collection.objects.link(key_obj)
    key_obj.rotation_euler = (math.radians(48), math.radians(18), math.radians(-35))

    rim_data = bpy.data.lights.new("RimLight", type="SUN")
    rim_data.energy = 1.4
    rim_obj = bpy.data.objects.new("RimLight", rim_data)
    bpy.context.collection.objects.link(rim_obj)
    rim_obj.rotation_euler = (math.radians(60), 0, math.radians(145))

    # Camera 3/4 view pointing at center
    cam_data = bpy.data.cameras.new("QA_Cam")
    cam_data.clip_start = 0.02
    cam_data.clip_end = 500.0
    cam_obj = bpy.data.objects.new("QA_Cam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    dist = diag * 1.45
    cam_pos = center + Vector((dist * 0.72, -dist * 0.72, dist * 0.34))
    cam_obj.location = cam_pos
    direction = (center - cam_pos).normalized()
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    scene.render.resolution_x = 768
    scene.render.resolution_y = 512
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)

    dims = mx - mn
    return {
        "tris": tris,
        "dims_m": [round(dims.x, 2), round(dims.y, 2), round(dims.z, 2)],
        "qa_png": out_png,
    }


def main():
    os.makedirs(QA_DIR, exist_ok=True)
    report = []
    errors = []

    for fname, req in EXPECTED.items():
        fpath = os.path.join(MODELS_DIR, fname)
        if not os.path.exists(fpath):
            errors.append(f"Missing GLB: {fpath}")
            continue
        info = pbr.inspect_glb_json(fpath)
        if info["size_kb"] <= 1.0:
            errors.append(f"GLB too small: {fname} ({info['size_kb']} KB)")

        missing_nodes = [n for n in req["nodes"] if n not in info["nodes"]]
        missing_anims = [a for a in req["anims"] if a not in info["animations"]]
        if missing_nodes:
            errors.append(f"{fname} missing nodes: {missing_nodes}")
        if missing_anims:
            errors.append(f"{fname} missing anims: {missing_anims} (found: {info['animations']})")

        png_path = os.path.join(QA_DIR, fname.replace(".glb", "_qa.png"))
        render_stats = render_qa_shot(fpath, png_path)
        info.update(render_stats)
        report.append(info)

    print("@@QA_REPORT_BEGIN@@")
    print(json.dumps({"report": report, "errors": errors}, indent=2))
    print("@@QA_REPORT_END@@")

    if errors:
        raise RuntimeError(f"Asset verification failed: {errors}")


if __name__ == "__main__":
    main()
