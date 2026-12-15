"""Repack the supplied Meshy exports for the Mini App. Offline only.
Run python scripts/prepare-beacon.py from the repo root with numpy, scipy and Pillow.
"""
import io
import json
from pathlib import Path
import struct
import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

SOURCE = Path("docs/handoff/meshy-glb")
DEST = Path("public/models/beacon")
DEST.mkdir(exist_ok=True, parents=True)
# The ramp is a playable surface. It is generated from the collision profile.
TEXTURES = {"mill": 1024, "generator": 512, "rocks": 512, "cottage": 512,
            "lantern": 256, "pine": 512, "sawmill": 512, "arch": 512,
            "waterfall": 512, "dock": 512, "lighthouse": 512}


def separate_wheel(position, faces):
    # Reconnect UV seams for component selection only. Leave the axle supports,
    # awning and icicles in the static building. Meshy exported one primitive.
    vertices, ids = np.unique(position, axis=0, return_inverse=True)
    triangles = ids.reshape(-1)[faces]
    edges = (triangles.flatten(), np.roll(triangles, 1, axis=1).flatten())
    count, labels = connected_components(coo_matrix((np.ones(triangles.size), edges),
                                        shape=(len(vertices),) * 2), directed=False)
    rotor = []
    for i in range(count):
        v = vertices[labels == i]
        x, y, z = v.min(0)
        X, Y, Z = v.max(0)
        if x > .23 and X < .355 and Y < -.075 and z > -.27 and Z < .18:
            rotor.append(i)
    assert len(rotor) == 17
    return np.isin(labels[triangles[:, 0]], rotor)


def pack(path, size):
    name = path.stem.split("-")[1]
    raw = path.read_bytes()
    length = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:20+length])
    source = raw[28+length:]

    def view(index):
        v = doc["bufferViews"][index]
        return source[v["byteOffset"]:v["byteOffset"]+v["byteLength"]]

    def array(i):
        a = doc["accessors"][i]
        dtype = {5126: "<f4", 5125: "<u4", 5123: "<u2"}[a["componentType"]]
        return np.frombuffer(view(a["bufferView"]), dtype).reshape(a["count"], -1)

    primitive = doc["meshes"][0]["primitives"][0]
    attrs = {k: array(a) for k, a in primitive["attributes"].items()}
    faces = array(primitive["indices"]).reshape(-1, 3)
    image = Image.open(io.BytesIO(view(doc["images"][0]["bufferView"]))).convert("RGB")
    texture = io.BytesIO()
    image.resize((size, size), Image.Resampling.LANCZOS).save(
        texture, "JPEG", quality=89, subsampling=0, optimize=True)
    out = bytearray()
    for key in ["meshes", "nodes", "bufferViews", "accessors"]:
        doc[key] = []

    def store(buf):
        doc["bufferViews"].append({"buffer": 0, "byteOffset": len(out), "byteLength": len(buf)})
        out.extend(buf)
        out.extend(bytes(-len(out) % 4))
        return len(doc["bufferViews"])-1

    def accessor(data, kind):
        doc["accessors"].append(dict(bufferView=store(data.tobytes()), type=kind,
            componentType=5123 if kind == "SCALAR" else 5126, count=len(data),
            min=data.min(0).tolist(), max=data.max(0).tolist()))
        return len(doc["accessors"])-1

    def mesh(label, subset, pivot=None):
        used, indices = np.unique(subset.flatten(), return_inverse=True)
        assert len(used) < 65535
        attributes = {}
        for k, values in attrs.items():
            vertices = values[used]
            if pivot and k == "POSITION":
                vertices -= pivot
            attributes[k] = accessor(vertices, "VEC2" if k == "TEXCOORD_0" else "VEC3")
        index = accessor(indices.astype("<u2").reshape(-1, 1), "SCALAR")
        node = dict(name=label, mesh=len(doc["meshes"]))
        if pivot:
            node["translation"] = pivot
        doc["nodes"].append(node)
        doc["meshes"].append(dict(name=label, primitives=[dict(attributes=attributes,
                                                               indices=index, material=0)]))

    if name == "mill":
        wheel = separate_wheel(attrs["POSITION"], faces)
        mesh("mill", faces[~wheel])
        mesh("wheel", faces[wheel], [.294, -.294, -.042])
    else:
        mesh(name, faces)
    doc["images"] = [dict(bufferView=store(texture.getvalue()), mimeType="image/jpeg")]
    doc["scenes"][0]["nodes"] = list(range(len(doc["nodes"])))
    doc["buffers"] = [{"byteLength": len(out)}]
    meta = json.dumps(doc, separators=(",", ":")).encode()
    meta += b" " * (-len(meta) % 4)
    header = struct.pack("<4sIII4s", b"glTF", 2, 28+len(out)+len(meta), len(meta), b"JSON")
    (DEST / path.name).write_bytes(header + meta + struct.pack("<I4s", len(out), b"BIN") + out)
    print(path.name, len(faces), "triangles", len(out)//1024, "KiB")


for asset in sorted(SOURCE.glob("*.glb")):
    slot = asset.stem.split("-")[1]
    if slot in TEXTURES:
        pack(asset, TEXTURES[slot])
