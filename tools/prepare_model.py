"""Prepare a Tesla Model 3 glTF model for the Tesla card (run inside Blender).

    blender -b --python tools/prepare_model.py -- INPUT.glb OUTPUT.glb

Made for the "Tesla Model 3 2019" model whose nodes are named Door_LF_Spatial,
Window_LF_Spatial, Hood_Spatial, Trunk_Spatial, Charge_Cap_Spatial, Selection_LF … and that
carries one open/close animation. The card drives that animation per part, so it is kept.
This script:
  * names each wheel's spinning node Wheel_LF_Spin / _LR_ / _RF_ / _RR_ (the card turns those),
  * drops the US licence plate and the empty marker/placeholder nodes, except the charge port
    markers (ChargePort, ChargePortCalloutMarker) the card uses to place the plug and cable,
  * writes a GLB with WebP textures (about half the size of the original).
"""
import sys

import bpy

KEEP = {"ChargePort", "ChargePortCalloutMarker"}


def main(src: str, dst: str) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    objs = bpy.data.objects
    for side in ("LF", "LR", "RF", "RR"):
        sel = objs.get(f"Selection_{side}")
        if sel is None:
            raise SystemExit(f"node Selection_{side} not found: not the expected model")
        spin = [c for c in sel.children if c.name.startswith("Spatial")]
        if len(spin) != 1:
            raise SystemExit(f"unexpected children under Selection_{side}: {[c.name for c in sel.children]}")
        spin[0].name = f"Wheel_{side}_Spin"
    plate = objs.get("Plate_US")
    if plate is not None:
        objs.remove(plate, do_unlink=True)
    removed = 0
    for o in list(objs):
        if o.name in KEEP:
            continue
        if o.type == "EMPTY" and not o.children and not (o.animation_data and o.animation_data.action):
            objs.remove(o, do_unlink=True)
            removed += 1
    print(f"wheels renamed, {removed} empty nodes removed")
    bpy.ops.export_scene.gltf(
        filepath=dst, export_format="GLB", export_image_format="WEBP", export_image_quality=85,
        export_animations=True, export_yup=True, export_extras=False, export_cameras=False, export_lights=False,
    )
    print("written", dst)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if len(args) != 2:
        raise SystemExit("usage: blender -b --python prepare_model.py -- INPUT.glb OUTPUT.glb")
    main(args[0], args[1])
