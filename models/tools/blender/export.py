"""Blender adapter. Read each project in a clean process context and emit an isolated GLB."""
import json
import os
from pathlib import Path
import sys
import bpy

if os.getenv("NUMPY_LIB"):
    sys.path.insert(0, os.environ["NUMPY_LIB"])

queue = Path(sys.argv[sys.argv.index("--") + 1])
for job in json.loads(queue.read_text(encoding="utf8")):
    source, output = Path(job["source"]).resolve(), Path(job["output"]).resolve()
    if source.suffix != ".blend" or output.suffix != ".glb" or output.exists():
        raise ValueError(f"Invalid paths or existing output: {source}, {output}")
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    bpy.ops.export_scene.gltf(
        filepath=str(output), export_lights=True, export_cameras=True,
        export_import_convert_lighting_mode="RAW", export_materials="EXPORT",
        export_animations=True, export_skins=True, export_morph=True,
        export_animation_mode="ACTIONS", export_extras=True,
    )
    with output.open("rb") as stream:
        if stream.read(8) != b"glTF\x02\x00\x00\x00":
            raise ValueError(f"Expected binary glTF 2.0: {output}")
    print("EXPORTED", output, flush=True)
