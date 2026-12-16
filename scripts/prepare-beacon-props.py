"""Blender 4.3 + FFmpeg, offline only.
blender -b --factory-startup --python-exit-code 1 --python scripts/prepare-beacon-props.py -- /path/to/exports
Rebuild the mobile mechanical props from the eight 15 December Meshy GLBs.
"""
import hashlib
import json
from pathlib import Path
import struct
import subprocess
import sys

import bpy
import numpy as np

source = Path(sys.argv[sys.argv.index("--") + 1])
dest = Path("public/models/beacon")
dest.mkdir(parents=True, exist_ok=True)
# Match by digest so a renamed download still uses the intended pivots.
# Triangles are per part, not per instance. Keep the three buoy copies cheap.
props = {
    "8942b908d0": ("16-socket", 384, {"socket": 1050, "lid": 320}),
    "3a1fe9da67": ("17-chute", 256, {"chute": 650}),
    "166ea37dc1": ("18-signal", 256, {"signal": 680, "lenses": 90}),
    "577b4ebc5f": ("19-sluice", 256, {"sluice": 410}),
    "927eece26c": ("20-repair", 256, {"repair": 850}),
    "ecc9f261f1": ("21-winch", 256, {"winch": 440, "drum": 520}),
    "b4c64a7bd8": ("22-cradle", 384, {"cradle": 860, "trunk": 790, "lever": 160}),
    "e160f74d03": ("23-buoy", 256, {"buoy": 750}),
}

def unpack(raw, side):
    n = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:20+n])
    bin = raw[28+n:]

    def view(index):
        v = doc["bufferViews"][index]
        start = v.get("byteOffset", 0)
        return bin[start:start+v["byteLength"]]

    def array(i):
        a = doc["accessors"][i]
        dtype = {5126: "<f4", 5125: "<u4", 5123: "<u2"}[a["componentType"]]
        return np.frombuffer(view(a["bufferView"]), dtype).reshape(a["count"], -1)

    p = doc["meshes"][0]["primitives"][0]
    pos = array(p["attributes"]["POSITION"])
    uv = array(p["attributes"]["TEXCOORD_0"])
    faces = array(p["indices"]).reshape(-1, 3)
    albedo = view(doc["images"][doc["textures"][0]["source"]]["bufferView"])
    jpg = subprocess.check_output(["ffmpeg", "-v", "error", "-f", "image2pipe", "-i", "-",
        "-vf", f"scale={side}:{side}:flags=lanczos", "-pix_fmt", "yuvj444p", "-q:v", "3",
        "-c:v", "mjpeg", "-threads", "1", "-f", "image2pipe", "-"], input=albedo)
    return pos, uv, faces, jpg

def components(coords, faces):
    # Reconnect UV seams. Ordering by least vertex is stable on the pinned sources.
    points, indices = np.unique(coords, axis=0, return_inverse=True)
    links = indices.reshape(-1)[faces]
    parent = list(range(len(points)))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for a, b, c in links:
        roots = [root(a), root(b), root(c)]
        for r in roots:
            parent[r] = min(roots)
    labels = np.unique([root(i) for i in range(len(points))], return_inverse=True)[1]
    return labels[links[:, 0]]

def separate(name, points, faces):
    parts = np.full(len(faces), name, dtype=object)
    pivots = {}
    groups = components(points, faces)
    if name == "winch":
        # Cut the crank at the collar, leaving the feet and cheeks fixed.
        crank = (groups == 11) & (points[faces].mean(1)[:, 0] > .258)
        parts[np.isin(groups, [1, 7, 8, 9, 10, 12, 17, 18, 19]) | crank] = "drum"
        pivots["drum"] = [0, .029, .020]
    if name == "cradle":
        parts[groups == 13] = "trunk"
        pivots["trunk"] = [-.027, .121, 0]
        parts[np.isin(groups, [47, 58, 59])] = "lever"
        pivots["lever"] = [.099, -.039, .402]
    if name == "socket":
        parts[groups == 10] = "lid"
        pivots["lid"] = [0, .16, .025]
    if name == "signal":
        parts[np.isin(groups, [44, 45, 46])] = "lenses"
    return parts, pivots

def simplify(name, coords, uv, faces, limit, pivot):
    # Work in original glTF Y-up space. UVs belong to corners, not vertices.
    points, indices = np.unique(coords[faces].reshape(-1, 3), axis=0, return_inverse=True)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points.tolist(), [], indices.reshape(-1, 3).tolist())
    tex = mesh.uv_layers.new()
    tex.data.foreach_set("uv", uv[faces].ravel())
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    modifier = obj.modifiers.new("Mobile", "DECIMATE")
    modifier.ratio = min(1., limit / len(faces))
    modifier.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    mesh = obj.data
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    mesh.set_sharp_from_angle(angle=.86)
    mesh.update()
    tex = mesh.uv_layers.active.data
    normals = mesh.corner_normals
    remap, rows, triangles = {}, [], []
    for tri in mesh.loop_triangles:
        ids = []
        for i in tri.loops:
            point = mesh.vertices[mesh.loops[i].vertex_index].co
            norm = normals[i].vector
            if norm.length < .9:
                norm = tri.normal
            row = tuple(point) + tuple(norm) + tuple(tex[i].uv)
            if row not in remap:
                remap[row] = len(rows)
                rows.append(row)
            ids.append(remap[row])
        if len(set(ids)) == 3 and tri.area > 1e-11:
            triangles.extend(ids)
    print(name, "faces", len(faces), "target", limit, "output", len(triangles)//3, flush=True)
    assert 0 < len(rows) < 65535 and 0 < len(triangles) <= max(limit*1.5, 200) * 3, name
    data = np.asarray(rows, dtype="<f4")
    data[:, :3] -= pivot
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(mesh)
    return data, np.asarray(triangles, dtype="<u2").reshape(-1, 1)

def pack(raw, stem, side, budgets):
    pos, uv, faces, image = unpack(raw, side)
    parts, pivots = separate(stem.split("-")[1], pos, faces)
    buf = bytearray()
    nodes, meshes, views, accessors = [], [], [], []

    def store(data):
        views.append(dict(buffer=0, byteLength=len(data), byteOffset=len(buf)))
        buf.extend(data)
        buf.extend(bytes(-len(buf) % 4))
        return len(views)-1

    def accessor(data, kind):
        accessors.append(dict(bufferView=store(data.tobytes()), type=kind, count=len(data),
            componentType=5123 if kind == "SCALAR" else 5126,
            min=data.min(0).tolist(), max=data.max(0).tolist()))
        return len(accessors)-1

    total = 0
    for name, limit in budgets.items():
        pivot = pivots.get(name, [0, 0, 0])
        verts, indices = simplify(name, pos, uv, faces[parts == name], limit, pivot)
        attributes = dict(POSITION=accessor(verts[:, :3], "VEC3"),
                          NORMAL=accessor(verts[:, 3:6], "VEC3"),
                          TEXCOORD_0=accessor(verts[:, 6:], "VEC2"))
        primitive = dict(attributes=attributes, indices=accessor(indices, "SCALAR"), material=0)
        nodes.append(dict(name=name, mesh=len(meshes), translation=pivot))
        meshes.append(dict(name=name, primitives=[primitive]))
        total += len(indices)//3
    images = [dict(bufferView=store(image), mimeType="image/jpeg")]
    pbr = dict(baseColorTexture=dict(index=0), metallicFactor=0, roughnessFactor=.85)
    doc = dict(asset=dict(version="2.0"), scene=0, scenes=[dict(nodes=list(range(len(nodes))))],
        nodes=nodes, meshes=meshes, images=images, materials=[dict(pbrMetallicRoughness=pbr)],
        textures=[dict(source=0)], accessors=accessors, bufferViews=views, buffers=[dict(byteLength=len(buf))])
    meta = json.dumps(doc, separators=(",", ":")).encode()
    meta += b" " * (-len(meta) % 4)
    header = struct.pack("<4sIII4s", b"glTF", 2, 28+len(buf)+len(meta), len(meta), b"JSON")
    (dest / (stem+".glb")).write_bytes(header + meta + struct.pack("<I4s", len(buf), b"BIN") + buf)
    print(stem, len(faces), "->", total, "triangles", len(buf)//1024, "KiB")

bpy.ops.wm.read_factory_settings(use_empty=True)
for path in sorted(source.rglob("*.glb")):
    raw = path.read_bytes()
    rule = props.pop(hashlib.sha256(raw).hexdigest()[:10], None)
    if rule:
        pack(raw, *rule)
if props:
    raise RuntimeError("Missing originals for " + ", ".join(rule[0] for rule in props.values()))
