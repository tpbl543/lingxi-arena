"""Blender adapter for the character motion library. Outputs must be new files."""
import json
import math
import os
from pathlib import Path
import sys
import bpy

if os.getenv("NUMPY_LIB"):
    sys.path.insert(0, os.environ["NUMPY_LIB"])


def inspect_scene():
    scene = bpy.data.scenes[0]
    meshes = bpy.data.meshes
    images = [image for image in bpy.data.images if image.source == "FILE"]
    if not images or not all(image.packed_file for image in images) or not scene.camera:
        raise ValueError("Missing packed images or camera")
    return {
        "meshes": len(meshes),
        "vertices": sum(len(m.vertices) for m in meshes),
        "faces": sum(len(m.polygons) for m in meshes),
        "uv": sum(bool(m.uv_layers) for m in meshes),
        "materials": len(bpy.data.materials),
        "packed": len(images),
        "shapes": [k.name for m in meshes if m.shape_keys for k in m.shape_keys.key_blocks],
        "bones": sum(len(o.pose.bones) for o in scene.objects if o.type == "ARMATURE"),
        "actions": {a.name: list(a.frame_range) for a in bpy.data.actions},
    }


def sample(scene, frame):
    scene.frame_set(frame)
    values = []
    for obj in scene.objects:
        if obj.type == "ARMATURE":
            for bone in obj.pose.bones:
                values.extend(v for row in bone.matrix.row for v in row)
        elif obj.animation_data:
            values.extend(v for row in obj.matrix_world.row for v in row)
    if not values or not all(map(math.isfinite, values)):
        raise ValueError("Missing or invalid transforms")
    return values


def bindings(scene):
    # A single Action can control many parts, each using a different slot.
    result = {}
    for obj in scene.objects:
        data = obj.animation_data
        if not data:
            continue
        for track in data.nla_tracks:
            for strip in track.strips:
                if strip.action:
                    result.setdefault(strip.action.name, []).append((data, strip.action, strip.action_slot))
    return result


def activate(groups, name):
    if name not in groups:
        raise ValueError(f"Missing action binding: {name}")
    for data, action, slot in groups[name]:
        data.action = action
        data.action_slot = slot


def playback(scene, name, stats):
    start, end = stats["actions"][name]
    scene.frame_start, scene.frame_end = round(start), round(end) - 1
    scene.frame_set(scene.frame_start)


def verify_motion(scene, actions, preview):
    groups = bindings(scene)
    active = {o.animation_data.action.name for o in scene.objects if o.animation_data and o.animation_data.action}
    print("ACTIVE", sorted(active), scene.frame_start, scene.frame_end, flush=True)
    # Test actual playback after reopening, before trying other clips.
    if len(active) != 1:
        raise ValueError(f"Expected a single active clip, got {active}")
    current, = active
    for name in [current] + [other for other in actions if other != current]:
        first, last = actions[name]
        if name != current:
            activate(groups, name)
        begin = sample(scene, round(first))
        quarter = sample(scene, round(first + (last - first) * 0.25))
        middle = sample(scene, round((first + last) / 2))
        if not any(abs(x - y) > 1e-5 for pose in (quarter, middle) for x, y in zip(begin, pose)):
            raise ValueError(f"Unchanging motion: {name}")
        if preview and preview["action"] == name:
            scene.render.resolution_percentage = 50
            scene.render.filepath = preview["path"]
            bpy.ops.render.render(write_still=True)
    return current


def import_actor(source):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.data.scenes[0]
    scene.render.fps = 24
    bpy.ops.import_scene.gltf(
        filepath=str(source), import_pack_images=True, import_shading="NORMALS",
        bone_heuristic="BLENDER", disable_bone_shape=True,
        export_import_convert_lighting_mode="RAW", import_select_created_objects=False,
    )
    scene.camera = next(o for o in scene.objects if o.type == "CAMERA")
    scene.render.resolution_x = scene.render.resolution_y = 1024
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    bpy.ops.file.pack_all()


queue = Path(sys.argv[sys.argv.index("--") + 1])
for job in json.loads(queue.read_text(encoding="utf8")):
    source = Path(job["source"]).resolve()
    if source.suffix == ".glb":
        import_actor(source)
    elif source.suffix == ".blend":
        bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    else:
        raise ValueError(f"Invalid source: {source}")
    before = inspect_scene()
    if set(before["actions"]) != set(job["actions"]):
        raise ValueError(f"Action list mismatch: {source}, {before}")
    if job.get("output"):
        output = Path(job["output"]).resolve()
        if output.suffix != ".blend" or output.exists():
            raise ValueError(f"Invalid or existing output: {output}")
        output.parent.mkdir(parents=True, exist_ok=True)
        scene = bpy.data.scenes[0]
        clip = job.get("action", "idle")
        activate(bindings(scene), clip)
        playback(scene, clip, before)
        bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
        bpy.ops.wm.open_mainfile(filepath=str(output), load_ui=False, use_scripts=False)
    after = inspect_scene()
    if after != before:
        raise ValueError(f"Scene changed on reopen: {source}, {after}")
    playing = verify_motion(bpy.data.scenes[0], after["actions"], job.get("preview"))
    if job.get("output") and playing != clip:
        raise ValueError(f"Incorrect active action: {playing}")
    print("VERIFIED", source.stem, json.dumps(after, ensure_ascii=False), flush=True)
