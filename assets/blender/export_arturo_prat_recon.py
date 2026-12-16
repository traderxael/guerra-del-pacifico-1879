# -*- coding: utf-8 -*-
"""Exporta la reconstruccion de Arturo Prat (prat_recon.blend) a
public/models/arturo_prat.glb, que es el asset que carga el juego
(src/core/AssetManager.ts -> 'arturo_prat').

La fuente es prat_recon.blend (geometria nueva construida en Blender con
la referencia GLB como medida; ver scripts/04_build.py del proceso de
reconstruccion). Este script:
  1. Abre prat_recon.blend sin modificarlo en disco.
  2. Coloca el rig reconstructor en el origen y une las 9 mallas PRAT_*
     en una sola llamada ArturoPrat (7 materiales, mismos grupos).
  3. Renombra las acciones *.001 a Idle/Walk/Run/Salute eliminando los
     duplicados sin sufijo, para que el GLB exponga exactamente los
     clips que espera el juego (ver verify_assets.py).
  4. Exporta solo la seleccion (malla + rig reconstructor) como GLB.
"""
import os
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
SRC_BLEND = os.path.join(SCRIPT_DIR, "prat_recon.blend")
OUT_GLB = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", "public", "models", "arturo_prat.glb"))
CLIPS = ("Idle", "Walk", "Run", "Salute")

bpy.ops.wm.open_mainfile(filepath=SRC_BLEND)

rig2 = bpy.data.objects["ArturoPrat_Rig_Recon"]
rig2.location = (0.0, 0.0, 0.0)

# La malla de referencia ya se llama ArturoPrat: renombrarla para que la
# malla unida pueda quedarse con ese nombre de nodo en el GLB.
_ref_ob = bpy.data.objects.get("ArturoPrat")
if _ref_ob is not None:
    _ref_ob.name = "ArturoPrat_ReferenciaOriginal"

mesh_objs = [o for o in bpy.data.objects if o.name.startswith("PRAT_") and o.type == "MESH"]
assert len(mesh_objs) == 9, f"Se esperaban 9 mallas PRAT_*, hay {len(mesh_objs)}: {[o.name for o in mesh_objs]}"

# --- Unir las mallas reconstructoras en una sola malla skinned
bpy.ops.object.select_all(action="DESELECT")
for o in mesh_objs:
    o.hide_set(False)
    o.select_set(True)
active = bpy.data.objects.get("PRAT_Chaqueta") or mesh_objs[0]
bpy.context.view_layer.objects.active = active
bpy.ops.object.join()
joined = bpy.context.view_layer.objects.active
joined.name = "ArturoPrat"
joined.data.name = "ArturoPrat_Mesh"
print("JOINED", joined.name, "verts", len(joined.data.vertices),
      "mats", [m.name if m else None for m in joined.data.materials],
      "mods", [(m.name, m.type) for m in joined.modifiers],
      "parent", joined.parent.name if joined.parent else None)

# --- Acciones: quedarse con una copia por clip, nombrada sin sufijo
for base in CLIPS:
    src = bpy.data.actions.get(base + ".001") or bpy.data.actions.get(base)
    assert src is not None, f"Falta la accion {base}"
    dup = bpy.data.actions.get(base)
    if dup is not None and dup is not src:
        bpy.data.actions.remove(dup)
    if src.name != base:
        src.name = base
    print("ACTION", src.name, list(src.frame_range))

# Dejar Idle como accion activa del rig reconstructor (slot compartido)
idle = bpy.data.actions["Idle"]
ad = rig2.animation_data or rig2.animation_data_create()
ad.action = idle
if idle.slots:
    try:
        ad.action_slot = idle.slots[0]
    except Exception as exc:  # pragma: no cover - diagnostico
        print("slot advertencia:", exc)

# --- Exportar solo malla + rig reconstructor
bpy.ops.object.select_all(action="DESELECT")
joined.select_set(True)
rig2.select_set(True)
bpy.context.view_layer.objects.active = rig2

result = bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    use_selection=True,
    export_yup=True,
    export_apply=False,
    export_skins=True,
    export_all_influences=False,
    export_morph=False,
    export_materials="EXPORT",
    export_image_format="AUTO",
    export_animations=True,
    export_animation_mode="ACTIONS",
    export_frame_range=False,
    export_frame_step=1,
)
print("EXPORT", result, OUT_GLB, os.path.getsize(OUT_GLB))
