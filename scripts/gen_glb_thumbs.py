"""Generate fast 3D-shaded isometric PNG previews ({stem}_preview.png) for .glb files.
Uses trimesh + numpy + PIL (no Blender/GPU required, works offline).
"""
import os
import sys
import numpy as np
import trimesh
from PIL import Image


def render_glb_preview(glb_path, out_path, size=384):
    scene = trimesh.load(glb_path, force="scene")
    if isinstance(scene, trimesh.Trimesh):
        meshes = [scene]
    else:
        meshes = [g for g in scene.geometry.values() if isinstance(g, trimesh.Trimesh) and len(g.faces) > 0]
    if not meshes:
        return False

    # Merge vertices/faces while capping very high-poly meshes cleanly via face stride
    all_v = []
    all_f = []
    offset = 0
    for m in meshes:
        v = np.asarray(m.vertices, dtype=np.float32)
        f = np.asarray(m.faces, dtype=np.int32)
        if len(f) == 0 or len(v) == 0:
            continue
        all_v.append(v)
        all_f.append(f + offset)
        offset += len(v)
    if not all_f:
        return False
    V = np.vstack(all_v)
    F = np.vstack(all_f)

    # Decimate evenly if huge (keeps crisp silhouette & renders in <0.1s per model)
    max_faces = 14000
    if len(F) > max_faces:
        idx = np.linspace(0, len(F) - 1, max_faces, dtype=np.int32)
        F = F[idx]

    # Center & normalize to unit sphere
    bmin = V.min(axis=0)
    bmax = V.max(axis=0)
    center = 0.5 * (bmin + bmax)
    scale = float(np.max(bmax - bmin))
    if scale <= 1e-6:
        return False
    V = (V - center) / scale

    # Rotate to 3/4 isometric view (yaw 35 deg, pitch 20 deg)
    yaw = np.deg2rad(35.0)
    pitch = np.deg2rad(20.0)
    Ry = np.array([
        [np.cos(yaw), 0.0, np.sin(yaw)],
        [0.0, 1.0, 0.0],
        [-np.sin(yaw), 0.0, np.cos(yaw)],
    ], dtype=np.float32)
    Rx = np.array([
        [1.0, 0.0, 0.0],
        [0.0, np.cos(pitch), -np.sin(pitch)],
        [0.0, np.sin(pitch), np.cos(pitch)],
    ], dtype=np.float32)
    R = Rx @ Ry
    Vr = V @ R.T

    # Face normals in view space
    v0 = Vr[F[:, 0]]
    v1 = Vr[F[:, 1]]
    v2 = Vr[F[:, 2]]
    n = np.cross(v1 - v0, v2 - v0)
    n_len = np.linalg.norm(n, axis=1, keepdims=True)
    n = n / np.maximum(n_len, 1e-6)

    # Painter's algorithm sorted back-to-front by centroid z
    cz = (v0[:, 2] + v1[:, 2] + v2[:, 2]) / 3.0
    order = np.argsort(cz)

    # Lighting: warm key + cool cyan rim + ambient
    l_key = np.array([0.45, 0.65, 0.61], dtype=np.float32)
    l_rim = np.array([-0.65, 0.35, -0.67], dtype=np.float32)
    ndotl = np.clip(np.abs(n @ l_key), 0.0, 1.0)
    rim = np.clip(1.0 - np.abs(n[:, 2]), 0.0, 1.0) ** 2.2
    rim_dir = np.clip(n @ l_rim, 0.0, 1.0)

    # Base cool slate-silver metallic tone matching Everything Studio theme
    base_rgb = np.array([150.0, 178.0, 210.0], dtype=np.float32)
    rim_rgb = np.array([56.0, 189.0, 248.0], dtype=np.float32)
    spec = (np.clip(n[:, 2] * 0.8 + ndotl * 0.4, 0.0, 1.0) ** 8) * 65.0
    col = base_rgb * (0.24 + 0.82 * ndotl[:, None]) + rim_rgb * (0.42 * rim[:, None] + 0.22 * rim_dir[:, None]) + spec[:, None]
    col = np.clip(col, 0, 255).astype(np.uint8)

    # Project ortho to canvas
    pad = size * 0.14
    span = max(float(np.max(Vr[:, 0]) - np.min(Vr[:, 0])), float(np.max(Vr[:, 1]) - np.min(Vr[:, 1])), 1e-4)
    sx = (size - 2 * pad) / span
    mx = 0.5 * (float(np.max(Vr[:, 0]) + np.min(Vr[:, 0])))
    my = 0.5 * (float(np.max(Vr[:, 1]) + np.min(Vr[:, 1])))
    px = (Vr[:, 0] - mx) * sx + size * 0.5
    py = -(Vr[:, 1] - my) * sx + size * 0.5

    # Fast dark radial studio background
    yy, xx = np.mgrid[0:size, 0:size]
    d = np.sqrt(((xx - size * 0.5) / (size * 0.65)) ** 2 + ((yy - size * 0.48) / (size * 0.65)) ** 2)
    d = np.clip(d, 0.0, 1.0)
    bg = np.zeros((size, size, 3), dtype=np.uint8)
    bg[:, :, 0] = (22 * (1 - d) + 7 * d).astype(np.uint8)
    bg[:, :, 1] = (38 * (1 - d) + 12 * d).astype(np.uint8)
    bg[:, :, 2] = (64 * (1 - d) + 24 * d).astype(np.uint8)

    img = Image.fromarray(bg, mode="RGB")
    from PIL import ImageDraw
    draw = ImageDraw.Draw(img)

    p0x, p0y = px[F[order, 0]], py[F[order, 0]]
    p1x, p1y = px[F[order, 1]], py[F[order, 1]]
    p2x, p2y = px[F[order, 2]], py[F[order, 2]]
    c_ord = col[order]

    for i in range(len(order)):
        rgb = (int(c_ord[i, 0]), int(c_ord[i, 1]), int(c_ord[i, 2]))
        draw.polygon(
            [(float(p0x[i]), float(p0y[i])), (float(p1x[i]), float(p1y[i])), (float(p2x[i]), float(p2y[i]))],
            fill=rgb,
        )

    img.save(out_path, "PNG", optimize=True)
    return True


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.environ.get("USERPROFILE", ""), "Documents", "Modly", "workspace")
    if not os.path.isdir(root):
        print(f"MISSING:{root}")
        return 1
    ok_cnt = 0
    skip_cnt = 0
    err_cnt = 0
    for rdir, _, files in os.walk(root):
        for fn in files:
            if not fn.lower().endswith(".glb"):
                continue
            src = os.path.join(rdir, fn)
            stem = os.path.splitext(fn)[0]
            out = os.path.join(rdir, f"{stem}_preview.png")
            if os.path.exists(out) and os.path.getsize(out) > 200:
                skip_cnt += 1
                continue
            try:
                if render_glb_preview(src, out):
                    ok_cnt += 1
                else:
                    err_cnt += 1
            except Exception as e:
                err_cnt += 1
                print(f"ERR {fn}: {e}")
    print(f"DONE ok={ok_cnt} skip={skip_cnt} err={err_cnt}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
