import math
import os
import struct
import json
import bpy
import bmesh
import numpy as np


def clear_scene():
    """Reset scene to clean factory state with metric units at 30 fps."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0
    scene.render.fps = 30
    scene.render.fps_base = 1.0
    return scene


def _tileable_noise(size: int, seed: int, octaves: int = 4) -> np.ndarray:
    rng = np.random.default_rng(seed)
    acc = np.zeros((size, size), dtype=np.float32)
    amp = 1.0
    total_amp = 0.0
    for oct_i in range(octaves):
        freq = 2 ** (oct_i + 2)
        grid = rng.random((freq, freq), dtype=np.float32)
        # Tileable bilinear upscale via FFT-free periodic indexing
        ys = (np.arange(size, dtype=np.float32) / size) * freq
        xs = (np.arange(size, dtype=np.float32) / size) * freq
        y0 = np.floor(ys).astype(np.int32) % freq
        x0 = np.floor(xs).astype(np.int32) % freq
        y1 = (y0 + 1) % freq
        x1 = (x0 + 1) % freq
        fy = (ys - np.floor(ys))[:, None]
        fx = (xs - np.floor(xs))[None, :]
        fy = fy * fy * (3.0 - 2.0 * fy)
        fx = fx * fx * (3.0 - 2.0 * fx)

        v00 = grid[y0[:, None], x0[None, :]]
        v10 = grid[y0[:, None], x1[None, :]]
        v01 = grid[y1[:, None], x0[None, :]]
        v11 = grid[y1[:, None], x1[None, :]]

        interp = (
            v00 * (1.0 - fy) * (1.0 - fx)
            + v10 * (1.0 - fy) * fx
            + v01 * fy * (1.0 - fx)
            + v11 * fy * fx
        )
        acc += interp * amp
        total_amp += amp
        amp *= 0.5
    return acc / max(total_amp, 1e-6)


def _height_to_normal(height: np.ndarray, strength: float = 2.0) -> np.ndarray:
    h_dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    h_dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx = -h_dx
    ny = -h_dy
    nz = np.ones_like(height)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    r = np.clip((nx / norm) * 0.5 + 0.5, 0.0, 1.0)
    g = np.clip((ny / norm) * 0.5 + 0.5, 0.0, 1.0)
    b = np.clip((nz / norm) * 0.5 + 0.5, 0.0, 1.0)
    rgba = np.stack([r, g, b, np.ones_like(r)], axis=-1).astype(np.float32)
    return rgba


def _pack_image(name: str, rgba: np.ndarray, colorspace: str) -> bpy.types.Image:
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def _rgba_from_rgb(rgb: np.ndarray) -> np.ndarray:
    h, w, _ = rgb.shape
    alpha = np.ones((h, w, 1), dtype=np.float32)
    return np.concatenate([np.clip(rgb, 0.0, 1.0), alpha], axis=-1).astype(np.float32)


def _scalar_map(val: np.ndarray) -> np.ndarray:
    v = np.clip(val, 0.0, 1.0).astype(np.float32)
    return np.stack([v, v, v, np.ones_like(v)], axis=-1)


def _generate_maps(kind: str, size: int = 256):
    y_idx, x_idx = np.mgrid[0:size, 0:size]
    u = x_idx.astype(np.float32) / size
    v = y_idx.astype(np.float32) / size

    n1 = _tileable_noise(size, seed=101 + (abs(hash(kind)) % 900), octaves=4)
    n2 = _tileable_noise(size, seed=313 + (abs(hash(kind)) % 700), octaves=3)

    if kind == "ironclad_hull":
        # Dark riveted iron plates with subtle rust & salt weathering
        plate_u = (u * 6.0) % 1.0
        plate_v = (v * 12.0) % 1.0
        seam = ((plate_u < 0.03) | (plate_v < 0.04)).astype(np.float32)
        rivet = (((np.abs(plate_u - 0.07) < 0.015) | (np.abs(plate_u - 0.93) < 0.015)) & ((np.sin(plate_v * math.pi * 10.0) > 0.7))).astype(np.float32)
        rust = np.clip((n2 - 0.58) * 3.0, 0.0, 1.0)
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.09 + n1 * 0.04 + rust * 0.16 - seam * 0.04
        base[..., 1] = 0.095 + n1 * 0.04 + rust * 0.07 - seam * 0.04
        base[..., 2] = 0.105 + n1 * 0.04 + rust * 0.03 - seam * 0.04
        rough = 0.42 + n1 * 0.18 + rust * 0.35 + seam * 0.25
        metal = 0.88 - rust * 0.55 - seam * 0.3
        height = n1 * 0.25 - seam * 0.6 + rivet * 0.45
    elif kind == "ironclad_turret":
        seam = (((v * 4.0) % 1.0 < 0.03) | ((u * 8.0) % 1.0 < 0.03)).astype(np.float32)
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.13 + n1 * 0.05 - seam * 0.05
        base[..., 1] = 0.135 + n1 * 0.05 - seam * 0.05
        base[..., 2] = 0.145 + n1 * 0.05 - seam * 0.05
        rough = 0.46 + n2 * 0.2 + seam * 0.25
        metal = 0.85 - seam * 0.2
        height = n1 * 0.2 - seam * 0.5
    elif kind == "weathered_wood_hull":
        plank = (v * 18.0) % 1.0
        seam = (plank < 0.06).astype(np.float32)
        streak = _tileable_noise(size, seed=77, octaves=3)
        grain = np.sin(u * 28.0 + streak * 6.0) * 0.5 + 0.5
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.08 + grain * 0.04 + n1 * 0.03 - seam * 0.05
        base[..., 1] = 0.07 + grain * 0.03 + n1 * 0.025 - seam * 0.05
        base[..., 2] = 0.065 + grain * 0.02 + n1 * 0.02 - seam * 0.04
        rough = 0.72 + n1 * 0.15 + seam * 0.15
        metal = np.zeros_like(n1)
        height = grain * 0.25 - seam * 0.65
    elif kind == "wood_deck":
        plank = (u * 24.0) % 1.0
        joint = ((v * 6.0 + np.floor(u * 24.0) * 0.37) % 1.0 < 0.02).astype(np.float32)
        seam = ((plank < 0.07) | (joint > 0.5)).astype(np.float32)
        grain = np.sin(v * 40.0 + n1 * 8.0) * 0.5 + 0.5
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.36 + grain * 0.09 + n2 * 0.07 - seam * 0.25
        base[..., 1] = 0.28 + grain * 0.07 + n2 * 0.05 - seam * 0.20
        base[..., 2] = 0.18 + grain * 0.05 + n2 * 0.04 - seam * 0.14
        rough = 0.74 + n1 * 0.15
        metal = np.zeros_like(n1)
        height = grain * 0.2 - seam * 0.6
    elif kind == "walnut_wood":
        grain = np.sin(u * 35.0 + n1 * 9.0) * 0.5 + 0.5
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.20 + grain * 0.11 + n2 * 0.04
        base[..., 1] = 0.10 + grain * 0.06 + n2 * 0.02
        base[..., 2] = 0.05 + grain * 0.03 + n2 * 0.01
        rough = 0.48 + grain * 0.18
        metal = np.zeros_like(n1)
        height = grain * 0.2 + n2 * 0.15
    elif kind == "brass_cannon":
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.58 + n1 * 0.10 - n2 * 0.08
        base[..., 1] = 0.44 + n1 * 0.08 - n2 * 0.06
        base[..., 2] = 0.17 + n1 * 0.05
        rough = 0.30 + n2 * 0.22
        metal = 0.92 - n2 * 0.15
        height = n1 * 0.15
    elif kind == "dark_steel":
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.15 + n1 * 0.05
        base[..., 1] = 0.16 + n1 * 0.05
        base[..., 2] = 0.18 + n1 * 0.05
        rough = 0.32 + n2 * 0.18
        metal = np.full_like(n1, 0.90)
        height = n1 * 0.15
    elif kind == "copper_hull":
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.42 + n1 * 0.08 - n2 * 0.12
        base[..., 1] = 0.22 + n1 * 0.12
        base[..., 2] = 0.14 + n2 * 0.10
        rough = 0.45 + n2 * 0.25
        metal = 0.80 - n2 * 0.25
        height = n1 * 0.2
    elif kind == "canvas_sail":
        weave = (np.sin(u * size * 0.5) * np.sin(v * size * 0.5)) * 0.04
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.78 + n1 * 0.08 + weave
        base[..., 1] = 0.74 + n1 * 0.08 + weave
        base[..., 2] = 0.65 + n1 * 0.07 + weave
        rough = 0.88 + n2 * 0.08
        metal = np.zeros_like(n1)
        height = n1 * 0.15 + weave * 2.0
    elif kind == "chile_wool":
        weave = (np.sin(u * size * 0.6) * np.sin(v * size * 0.6)) * 0.02
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.065 + n1 * 0.025 + weave
        base[..., 1] = 0.105 + n1 * 0.03 + weave
        base[..., 2] = 0.21 + n1 * 0.04 + weave
        rough = 0.90 + n2 * 0.08
        metal = np.zeros_like(n1)
        height = n1 * 0.25 + weave * 3.0
    elif kind == "peru_wool":
        weave = (np.sin(u * size * 0.6) * np.sin(v * size * 0.6)) * 0.02
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.22 + n1 * 0.04 + weave
        base[..., 1] = 0.23 + n1 * 0.04 + weave
        base[..., 2] = 0.20 + n1 * 0.04 + weave
        rough = 0.89 + n2 * 0.08
        metal = np.zeros_like(n1)
        height = n1 * 0.25 + weave * 3.0
    elif kind == "trousers_light":
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.58 + n1 * 0.08
        base[..., 1] = 0.55 + n1 * 0.07
        base[..., 2] = 0.49 + n1 * 0.06
        rough = 0.92 + n2 * 0.05
        metal = np.zeros_like(n1)
        height = n1 * 0.25
    elif kind == "crimson_accent":
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.52 + n1 * 0.06
        base[..., 1] = 0.08 + n1 * 0.02
        base[..., 2] = 0.09 + n1 * 0.02
        rough = 0.82 + n2 * 0.1
        metal = np.zeros_like(n1)
        height = n1 * 0.2
    elif kind == "leather_black":
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.06 + n1 * 0.03
        base[..., 1] = 0.05 + n1 * 0.025
        base[..., 2] = 0.045 + n1 * 0.02
        rough = 0.52 + n2 * 0.2
        metal = np.zeros_like(n1)
        height = n1 * 0.2
    elif kind == "skin_tone":
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.62 + n1 * 0.06
        base[..., 1] = 0.45 + n1 * 0.05
        base[..., 2] = 0.36 + n1 * 0.04
        rough = 0.65 + n2 * 0.1
        metal = np.zeros_like(n1)
        height = n1 * 0.08
    elif kind == "sandbag_burlap":
        weave = (np.sin(u * size * 0.45) + np.sin(v * size * 0.45)) * 0.03
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.55 + n1 * 0.10 + weave
        base[..., 1] = 0.46 + n1 * 0.08 + weave
        base[..., 2] = 0.32 + n1 * 0.06 + weave
        rough = 0.95 + n2 * 0.04
        metal = np.zeros_like(n1)
        height = n1 * 0.35 + weave * 3.0
    elif kind == "flag_chile":
        base = np.zeros((size, size, 3), dtype=np.float32)
        # Top half: left third blue, right two thirds white. Bottom half: red.
        # In Blender image coords v=0 is bottom, v=1 is top!
        top = v >= 0.5
        canton = top & (u <= 0.34)
        white_top = top & (u > 0.34)
        bottom = v < 0.5
        base[bottom] = [0.68, 0.08, 0.10]
        base[white_top] = [0.90, 0.89, 0.86]
        base[canton] = [0.05, 0.14, 0.42]
        # 5-point star centered at (0.17, 0.75)
        dx = (u - 0.17) * 1.0
        dy = (v - 0.75) * 1.0
        r = np.sqrt(dx * dx + dy * dy)
        ang = np.arctan2(dy, dx) - math.pi * 0.5
        star_r = 0.085 * (0.52 + 0.48 * np.cos(5.0 * ang) ** 2)
        star = canton & (r < star_r)
        base[star] = [0.93, 0.93, 0.91]
        base += (n1[..., None] - 0.5) * 0.04
        rough = 0.84 + n2 * 0.08
        metal = np.zeros_like(n1)
        height = n1 * 0.18
    elif kind == "flag_peru":
        base = np.zeros((size, size, 3), dtype=np.float32)
        red_band = (u < 0.333) | (u > 0.666)
        white_band = ~red_band
        base[red_band] = [0.70, 0.07, 0.10]
        base[white_band] = [0.91, 0.90, 0.87]
        # Central shield crest silhouette
        dx = (u - 0.50) / 0.08
        dy = (v - 0.50) / 0.11
        crest = (dx * dx + dy * dy) < 1.0
        base[crest] = [0.58, 0.44, 0.14]
        inner = (dx * dx + dy * dy) < 0.55
        base[inner] = [0.16, 0.36, 0.18]
        base += (n1[..., None] - 0.5) * 0.04
        rough = 0.84 + n2 * 0.08
        metal = np.zeros_like(n1)
        height = n1 * 0.18
    elif kind == "painted_white":
        streak = np.clip((n2 - 0.56) * 2.2, 0.0, 1.0)
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.80 + n1 * 0.05 - streak * 0.11
        base[..., 1] = 0.79 + n1 * 0.05 - streak * 0.13
        base[..., 2] = 0.74 + n1 * 0.04 - streak * 0.15
        rough = 0.50 + n1 * 0.20 + streak * 0.22
        metal = np.zeros_like(n1)
        height = n1 * 0.12 + streak * 0.15
    elif kind == "ochre_paint":
        streak = np.clip((n1 - 0.5) * 2.0, 0.0, 1.0)
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.70 + n2 * 0.07 - streak * 0.06
        base[..., 1] = 0.46 + n2 * 0.06 - streak * 0.06
        base[..., 2] = 0.11 + n2 * 0.03
        rough = 0.48 + n1 * 0.20
        metal = np.zeros_like(n1)
        height = n1 * 0.10
    elif kind == "tarred_rope":
        twist = np.sin((u * 9.0 + v * 36.0) * math.pi * 2.0) * 0.5 + 0.5
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.085 + twist * 0.035 + n1 * 0.020
        base[..., 1] = 0.070 + twist * 0.028 + n1 * 0.017
        base[..., 2] = 0.050 + twist * 0.020 + n1 * 0.012
        rough = 0.88 + n2 * 0.08
        metal = np.zeros_like(n1)
        height = twist * 0.45 + n1 * 0.20
    elif kind == "glass_pane":
        base = np.zeros((size, size, 3), dtype=np.float32)
        base[..., 0] = 0.035 + n1 * 0.030
        base[..., 1] = 0.055 + n1 * 0.035
        base[..., 2] = 0.075 + n1 * 0.040
        rough = 0.10 + n1 * 0.12
        metal = np.full_like(n1, 0.55)
        height = n1 * 0.04
    else:
        base = np.full((size, size, 3), 0.5, dtype=np.float32)
        rough = np.full((size, size), 0.6, dtype=np.float32)
        metal = np.zeros((size, size), dtype=np.float32)
        height = n1 * 0.1

    return (
        _rgba_from_rgb(base),
        _scalar_map(rough),
        _scalar_map(metal),
        _height_to_normal(height, strength=2.2),
    )


def get_pbr_material(name: str, kind: str, size: int = 256) -> bpy.types.Material:
    if name in bpy.data.materials:
        return bpy.data.materials[name]

    mat = bpy.data.materials.new(name=name)
    if hasattr(mat, "use_nodes") and not mat.use_nodes:
        mat.use_nodes = True

    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")

    base_rgba, rough_rgba, metal_rgba, normal_rgba = _generate_maps(kind, size=size)

    img_base = _pack_image(f"{name}_basecolor", base_rgba, "sRGB")
    img_rough = _pack_image(f"{name}_roughness", rough_rgba, "Non-Color")
    img_metal = _pack_image(f"{name}_metallic", metal_rgba, "Non-Color")
    img_norm = _pack_image(f"{name}_normal", normal_rgba, "Non-Color")

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    tex_coord.location = (-800, 0)

    def add_tex(img, y_pos):
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        node.location = (-500, y_pos)
        nt.links.new(tex_coord.outputs["UV"], node.inputs["Vector"])
        return node

    t_base = add_tex(img_base, 300)
    t_rough = add_tex(img_rough, 50)
    t_metal = add_tex(img_metal, -200)
    t_norm = add_tex(img_norm, -450)

    norm_map = nt.nodes.new("ShaderNodeNormalMap")
    norm_map.location = (-220, -450)
    norm_map.inputs["Strength"].default_value = 0.7

    nt.links.new(t_base.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(t_rough.outputs["Color"], bsdf.inputs["Roughness"])
    nt.links.new(t_metal.outputs["Color"], bsdf.inputs["Metallic"])
    nt.links.new(t_norm.outputs["Color"], norm_map.inputs["Color"])
    nt.links.new(norm_map.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def finalize_mesh_object(obj: bpy.types.Object, smooth: bool = True, box_uv_scale: float = 1.0):
    """Recalculate outward normals, generate clean box UVs if missing, and set shading."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        f.smooth = smooth
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co * box_uv_scale
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x, co.y)
            elif ax >= ay and ax >= az:
                loop[uv_layer].uv = (co.y, co.z)
            else:
                loop[uv_layer].uv = (co.x, co.z)
    bm.to_mesh(me)
    bm.free()
    me.update()


def assign_planar_flag_uvs(obj: bpy.types.Object):
    """Assign exact 0..1 UVs across flag width (-Y..+Y or +X..-X) and height."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    span_x = max(xs) - min(xs)
    span_y = max(ys) - min(ys)
    min_u = min(ys) if span_y >= span_x else min(xs)
    span_u = max(span_y if span_y >= span_x else span_x, 1e-4)
    min_v = min(zs)
    span_v = max(max(zs) - min_v, 1e-4)

    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        f.smooth = True
        for loop in f.loops:
            co = loop.vert.co
            u = ((co.y if span_y >= span_x else co.x) - min_u) / span_u
            v = (co.z - min_v) / span_v
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(me)
    bm.free()
    me.update()


def push_actions_to_nla(obj: bpy.types.Object, actions_dict: dict):
    """Push Blender 5.3 actions onto named NLA tracks for glTF multi-clip export."""
    if not obj.animation_data:
        obj.animation_data_create()
    ad = obj.animation_data
    ad.action = None
    for track in list(ad.nla_tracks):
        ad.nla_tracks.remove(track)

    for clip_name, act in actions_dict.items():
        act.use_fake_user = True
        track = ad.nla_tracks.new()
        track.name = clip_name
        strip = track.strips.new(clip_name, 1, act)
        if hasattr(act, "slots") and len(act.slots) > 0:
            try:
                strip.action_slot = act.slots[0]
            except Exception:
                pass


def export_glb(filepath: str, export_animations: bool = True, anim_mode: str = "NLA_TRACKS"):
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    bpy.context.view_layer.update()
    kwargs = dict(
        filepath=filepath,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_animations=export_animations,
    )
    if export_animations:
        kwargs["export_animation_mode"] = anim_mode
        kwargs["export_force_sampling"] = True
        kwargs["export_nla_strips_merged_animation_name"] = "Animation"
    bpy.ops.export_scene.gltf(**kwargs)


def inspect_glb_json(filepath: str) -> dict:
    """Parse binary GLB header + JSON chunk for automated verification."""
    size_bytes = os.path.getsize(filepath)
    with open(filepath, "rb") as f:
        magic, version, length = struct.unpack("<III", f.read(12))
        if magic != 0x46546C67:
            raise ValueError(f"Invalid GLB magic in {filepath}")
        chunk_len, chunk_type = struct.unpack("<II", f.read(8))
        if chunk_type != 0x4E4F534A:
            raise ValueError(f"Expected JSON chunk in {filepath}")
        data = json.loads(f.read(chunk_len).decode("utf-8"))

    nodes = [n.get("name", "") for n in data.get("nodes", [])]
    anims = [a.get("name", "") for a in data.get("animations", [])]
    meshes = len(data.get("meshes", []))
    images = len(data.get("images", []))
    materials = [m.get("name", "") for m in data.get("materials", [])]
    return {
        "file": os.path.basename(filepath),
        "size_kb": round(size_bytes / 1024.0, 1),
        "meshes": meshes,
        "images": images,
        "materials": materials,
        "nodes": nodes,
        "animations": anims,
    }
