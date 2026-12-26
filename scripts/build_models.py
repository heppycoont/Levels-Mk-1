#!/usr/bin/env python3
"""Author sculpted low-poly WoW Classic-style character GLBs.

Blender is optional; this script builds welded, smooth-shaded lofted meshes,
hand-painted albedo maps, and named pivots, then writes binary glTF 2.0 files.

knight.glb, frost_lich.glb, goblin_raider.glb, nordic_draugr.glb, and ogre.glb
are Blender-authored replacements. This script skips those files unless
--overwrite-blender is passed, so a rebuild cannot accidentally clobber the
sculpted models.
"""

from __future__ import annotations

import json
import math
import struct
from dataclasses import dataclass, field
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "models"
TAU = math.pi * 2.0


def v3(x: float, y: float, z: float) -> np.ndarray:
    return np.array([x, y, z], dtype=np.float64)


def norm(a: np.ndarray) -> np.ndarray:
    n = float(np.linalg.norm(a))
    return a / n if n > 1e-8 else v3(0.0, 1.0, 0.0)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def clamp(x: float, a: float, b: float) -> float:
    return max(a, min(b, x))


@dataclass
class Mesh:
    positions: list[list[float]] = field(default_factory=list)
    normals: list[list[float]] = field(default_factory=list)
    uvs: list[list[float]] = field(default_factory=list)
    indices: list[int] = field(default_factory=list)

    def add_vertex(self, p: np.ndarray, uv: tuple[float, float]) -> int:
        self.positions.append([float(p[0]), float(p[1]), float(p[2])])
        self.uvs.append([float(uv[0]), float(uv[1])])
        self.normals.append([0.0, 1.0, 0.0])
        return len(self.positions) - 1

    def tri(self, a: int, b: int, c: int) -> None:
        self.indices.extend((a, b, c))

    def quad(self, a: int, b: int, c: int, d: int) -> None:
        self.tri(a, b, c)
        self.tri(a, c, d)

    def transform(self, rot: np.ndarray | None = None, translate: np.ndarray | None = None) -> None:
        r = np.eye(3) if rot is None else rot
        t = v3(0, 0, 0) if translate is None else translate
        for i, p in enumerate(self.positions):
            q = r @ np.array(p) + t
            self.positions[i] = [float(q[0]), float(q[1]), float(q[2])]
        for i, n in enumerate(self.normals):
            q = r @ np.array(n)
            self.normals[i] = [float(q[0]), float(q[1]), float(q[2])]

    def scale(self, sx: float, sy: float | None = None, sz: float | None = None) -> None:
        sy = sx if sy is None else sy
        sz = sx if sz is None else sz
        for i, p in enumerate(self.positions):
            self.positions[i] = [p[0] * sx, p[1] * sy, p[2] * sz]
        self.compute_normals()

    def compute_normals(self) -> None:
        acc = np.zeros((len(self.positions), 3), dtype=np.float64)
        for i in range(0, len(self.indices), 3):
            ia, ib, ic = self.indices[i : i + 3]
            a = np.array(self.positions[ia])
            b = np.array(self.positions[ib])
            c = np.array(self.positions[ic])
            fn = np.cross(b - a, c - a)
            acc[ia] += fn
            acc[ib] += fn
            acc[ic] += fn
        for i, n in enumerate(acc):
            nn = norm(n)
            self.normals[i] = [float(nn[0]), float(nn[1]), float(nn[2])]

    def merge(self, other: "Mesh") -> None:
        base = len(self.positions)
        self.positions.extend(other.positions)
        self.normals.extend(other.normals)
        self.uvs.extend(other.uvs)
        self.indices.extend(i + base for i in other.indices)


def rot_x(a: float) -> np.ndarray:
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], dtype=np.float64)


def rot_y(a: float) -> np.ndarray:
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], dtype=np.float64)


def rot_z(a: float) -> np.ndarray:
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], dtype=np.float64)


def frame_from_tangent(tangent: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    t = norm(tangent)
    helper = v3(0, 0, 1) if abs(t[1]) > 0.92 else v3(0, 1, 0)
    b = norm(np.cross(t, helper))
    n = norm(np.cross(b, t))
    if abs(t[1]) > 0.92 and n[0] < 0:
        n = -n
        b = -b
    return t, n, b


def loft_spine(
    spine: list[np.ndarray],
    radii: list[tuple[float, float]],
    segs: int = 12,
    cap_start: bool = True,
    cap_end: bool = True,
    twist: float = 0.0,
    flatten_front: float = 0.0,
    profile=None,
) -> Mesh:
    mesh = Mesh()
    rings: list[list[int]] = []
    for ri, (center, (rx, rz)) in enumerate(zip(spine, radii)):
        if ri == 0:
            tangent = spine[1] - spine[0]
        elif ri == len(spine) - 1:
            tangent = spine[-1] - spine[-2]
        else:
            tangent = spine[ri + 1] - spine[ri - 1]
        _, n, b = frame_from_tangent(tangent)
        ring: list[int] = []
        v = ri / max(1, len(spine) - 1)
        for s in range(segs + 1):
            u = s / segs
            a = TAU * (s % segs) / segs + twist * v
            sx, sz = (1.0, 1.0) if profile is None else profile(a, v)
            ox = math.cos(a) * rx * sx
            oz = math.sin(a) * rz * sz
            if flatten_front and math.sin(a) > 0:
                oz *= 1.0 - flatten_front * math.sin(a)
            # rx follows the lateral axis, rz follows the facing axis.
            p = center + b * ox + n * oz
            ring.append(mesh.add_vertex(p, (u, v)))
        rings.append(ring)
    # Ring angle increases from +X toward +Z, so reverse the old winding to keep
    # outward-facing triangles after rx/rz were mapped onto the binormal/normal.
    for ri in range(len(rings) - 1):
        for s in range(segs):
            mesh.quad(rings[ri][s], rings[ri + 1][s], rings[ri + 1][s + 1], rings[ri][s + 1])
    if cap_start:
        c = mesh.add_vertex(spine[0], (0.5, 0.0))
        for s in range(segs):
            mesh.tri(c, rings[0][s], rings[0][s + 1])
    if cap_end:
        c = mesh.add_vertex(spine[-1], (0.5, 1.0))
        last = rings[-1]
        for s in range(segs):
            mesh.tri(c, last[s + 1], last[s])
    mesh.compute_normals()
    return mesh


def loft_y(
    ys: list[float],
    rxs: list[float],
    rzs: list[float],
    segs: int = 14,
    zoff: list[float] | None = None,
    xoff: list[float] | None = None,
    cap_start: bool = True,
    cap_end: bool = True,
    flatten_front: float = 0.0,
    profile=None,
) -> Mesh:
    spine = []
    radii = []
    for i, y in enumerate(ys):
        spine.append(v3(0.0 if xoff is None else xoff[i], y, 0.0 if zoff is None else zoff[i]))
        radii.append((rxs[i], rzs[i]))
    return loft_spine(
        spine,
        radii,
        segs=segs,
        cap_start=cap_start,
        cap_end=cap_end,
        flatten_front=flatten_front,
        profile=profile,
    )


def uv_sphere(rx: float, ry: float, rz: float, segs: int = 16, rings: int = 12) -> Mesh:
    mesh = Mesh()
    grid: list[list[int]] = []
    for r in range(rings + 1):
        v = r / rings
        phi = v * math.pi
        row: list[int] = []
        for s in range(segs + 1):
            u = s / segs
            th = (s % segs) / segs * TAU
            p = v3(rx * math.sin(phi) * math.cos(th), ry * math.cos(phi), rz * math.sin(phi) * math.sin(th))
            row.append(mesh.add_vertex(p, (u, 1.0 - v)))
        grid.append(row)
    for r in range(rings):
        for s in range(segs):
            mesh.quad(grid[r][s], grid[r][s + 1], grid[r + 1][s + 1], grid[r + 1][s])
    mesh.compute_normals()
    return mesh


def displace(mesh: Mesh, fn) -> None:
    for i, p in enumerate(mesh.positions):
        q = fn(np.array(p, dtype=np.float64))
        mesh.positions[i] = [float(q[0]), float(q[1]), float(q[2])]
    mesh.compute_normals()


def paint_face_uvs(mesh: Mesh) -> None:
    xs = [p[0] for p in mesh.positions]
    ys = [p[1] for p in mesh.positions]
    minx, maxx = min(xs), max(xs)
    miny, maxy = min(ys), max(ys)
    dx = max(maxx - minx, 1e-4)
    dy = max(maxy - miny, 1e-4)
    for i, p in enumerate(mesh.positions):
        if p[2] >= -0.02:
            u = 0.18 + 0.64 * (p[0] - minx) / dx
            v = 0.16 + 0.68 * (p[1] - miny) / dy
        else:
            u, v = 0.04, 0.04
        mesh.uvs[i] = [float(clamp(u, 0.0, 1.0)), float(clamp(v, 0.0, 1.0))]


def cloth_sheet(w: float, h: float, cols: int, rows: int, fold) -> Mesh:
    mesh = Mesh()
    grid: list[list[int]] = []
    for r in range(rows + 1):
        v = r / rows
        row: list[int] = []
        for c in range(cols + 1):
            u = c / cols
            x = (u - 0.5) * w
            y = -v * h
            z = fold(u, v)
            row.append(mesh.add_vertex(v3(x, y, z), (u, 1.0 - v)))
        grid.append(row)
    for r in range(rows):
        for c in range(cols):
            mesh.quad(grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c])
    mesh.compute_normals()
    return mesh


def wrapped_cape(width: float, height: float, cols: int = 18, rows: int = 20) -> Mesh:
    """Single draped mantle: curved across the back, folds, ragged hem only."""
    mesh = Mesh()
    grid: list[list[int]] = []
    for r in range(rows + 1):
        v = r / rows
        row: list[int] = []
        half = width * (0.50 + 0.10 * v)
        wrap = 2.15 + 0.45 * v
        for c in range(cols + 1):
            u = c / cols
            ang = (u - 0.5) * wrap
            fold = 0.055 * math.sin(u * math.pi * 5.0) * (0.2 + 0.8 * v)
            fold += 0.022 * math.sin(u * math.pi * 8.0 + v * 2.4) * v
            x = math.sin(ang) * half
            z = -math.cos(ang) * (0.20 + 0.10 * v) - 0.03 * v - fold
            y = -v * height + 0.02 * math.sin(u * math.pi) * (1.0 - v)
            if r == rows:
                y += 0.028 * abs(math.sin(u * math.pi * 5.0))
                z -= 0.01 * abs(math.sin(u * math.pi * 5.0))
            row.append(mesh.add_vertex(v3(x, y, z), (u, 1.0 - v)))
        grid.append(row)
    for r in range(rows):
        for c in range(cols):
            mesh.quad(grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c])
    mesh.compute_normals()
    return mesh


def cape_mantle(width: float = 0.62) -> Mesh:
    mesh = Mesh()
    cols = 14
    rings = []
    for ri, (y, z, half, thick) in enumerate(
        ((0.04, -0.02, width * 0.42, 0.05), (0.0, -0.08, width * 0.50, 0.06), (-0.05, -0.14, width * 0.52, 0.04))
    ):
        ring = []
        for c in range(cols + 1):
            u = c / cols
            ang = (u - 0.5) * 2.2
            x = math.sin(ang) * half
            zz = z - math.cos(ang) * thick
            ring.append(mesh.add_vertex(v3(x, y, zz), (u, 1.0 - ri / 2)))
        rings.append(ring)
    for r in range(len(rings) - 1):
        for c in range(cols):
            mesh.quad(rings[r][c], rings[r][c + 1], rings[r + 1][c + 1], rings[r + 1][c])
    mesh.compute_normals()
    return mesh


def curved_tusk(length: float, radius: float, curve: float, segs: int = 8) -> Mesh:
    spine = []
    radii = []
    steps = 8
    for i in range(steps):
        t = i / (steps - 1)
        spine.append(v3(0.0, math.sin(t * curve) * length * 0.42, t * length))
        r = radius * (1.0 - t * 0.84)
        radii.append((r, r * 0.82))
    return loft_spine(spine, radii, segs=segs, cap_start=True, cap_end=True)


def _cross2(a: tuple[float, float], b: tuple[float, float], c: tuple[float, float]) -> float:
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


def _point_in_tri(p, a, b, c) -> bool:
    c1 = _cross2(a, b, p)
    c2 = _cross2(b, c, p)
    c3 = _cross2(c, a, p)
    return (c1 >= -1e-9 and c2 >= -1e-9 and c3 >= -1e-9) or (c1 <= 1e-9 and c2 <= 1e-9 and c3 <= 1e-9)


def ear_clip(poly: list[tuple[float, float]]) -> list[tuple[int, int, int]]:
    pts = poly[:]
    if len(pts) >= 2 and pts[0] == pts[-1]:
        pts = pts[:-1]
    idx = list(range(len(pts)))
    area = 0.0
    for i in range(len(pts)):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % len(pts)]
        area += x1 * y2 - x2 * y1
    if area < 0:
        idx.reverse()
    tris: list[tuple[int, int, int]] = []
    guard = 0
    while len(idx) > 3 and guard < 256:
        guard += 1
        clipped = False
        for i in range(len(idx)):
            i0, i1, i2 = idx[(i - 1) % len(idx)], idx[i], idx[(i + 1) % len(idx)]
            a, b, c = pts[i0], pts[i1], pts[i2]
            if _cross2(a, b, c) <= 1e-10:
                continue
            if any(_point_in_tri(pts[j], a, b, c) for j in idx if j not in (i0, i1, i2)):
                continue
            tris.append((i0, i1, i2))
            del idx[i]
            clipped = True
            break
        if not clipped:
            break
    if len(idx) == 3:
        tris.append((idx[0], idx[1], idx[2]))
    elif len(idx) > 3:
        # Concave weapon outlines can stall ear clipping; fan from the remaining loop.
        for i in range(1, len(idx) - 1):
            tris.append((idx[0], idx[i], idx[i + 1]))
    return tris


def extrude_profile(poly: list[tuple[float, float]], thickness: float, bevel: float = 0.012) -> Mesh:
    mesh = Mesh()
    tris = ear_clip(poly)
    xs = [p[0] for p in poly]
    ys = [p[1] for p in poly]
    minx, maxx = min(xs), max(xs)
    miny, maxy = min(ys), max(ys)
    dx = max(maxx - minx, 1e-4)
    dy = max(maxy - miny, 1e-4)

    def uv(p: tuple[float, float]) -> tuple[float, float]:
        return ((p[0] - minx) / dx, (p[1] - miny) / dy)

    hz = thickness * 0.5
    front = [mesh.add_vertex(v3(p[0], p[1], hz), uv(p)) for p in poly]
    back = [mesh.add_vertex(v3(p[0], p[1], -hz), uv(p)) for p in poly]
    for a, b, c in tris:
        mesh.tri(front[a], front[b], front[c])
        mesh.tri(back[a], back[c], back[b])
    n = len(poly)
    for i in range(n):
        j = (i + 1) % n
        mesh.quad(front[i], back[i], back[j], front[j])
    if bevel > 0:
        cx = sum(xs) / n
        cy = sum(ys) / n
        inset = []
        for p in poly:
            vx, vy = p[0] - cx, p[1] - cy
            L = math.hypot(vx, vy) or 1.0
            inset.append((p[0] - vx / L * bevel, p[1] - vy / L * bevel))
        ridge_f = [mesh.add_vertex(v3(p[0], p[1], hz + bevel * 0.35), uv(p)) for p in inset]
        ridge_b = [mesh.add_vertex(v3(p[0], p[1], -hz - bevel * 0.35), uv(p)) for p in inset]
        for i in range(n):
            j = (i + 1) % n
            mesh.quad(front[i], front[j], ridge_f[j], ridge_f[i])
            mesh.quad(back[j], back[i], ridge_b[i], ridge_b[j])
    mesh.compute_normals()
    return mesh


def battle_axe_head() -> Mesh:
    """Wide flat notched crescent blade with a short rear spike, mounted on the haft."""
    mesh = Mesh()
    # Outline in the blade plane: X across the bit, Y along the haft.
    outline = [
        (0.00, 0.16),
        (0.16, 0.26),
        (0.34, 0.30),
        (0.50, 0.22),
        (0.58, 0.08),
        (0.56, -0.06),
        (0.46, -0.02),
        (0.54, -0.18),
        (0.40, -0.32),
        (0.22, -0.24),
        (0.08, -0.14),
        (0.00, -0.16),
        (-0.08, -0.10),
        (-0.22, -0.04),
        (-0.26, 0.02),
        (-0.18, 0.08),
        (-0.06, 0.12),
    ]
    hz = 0.028
    bevel = 0.012
    cx = 0.12
    cy = 0.00

    def add_ring(z: float, inset: float) -> list[int]:
        ids = []
        for x, y in outline:
            vx, vy = x - cx, y - cy
            length = math.hypot(vx, vy) or 1.0
            px = x - vx / length * inset
            py = y - vy / length * inset
            u = (px + 0.28) / 0.90
            v = (py + 0.34) / 0.68
            ids.append(mesh.add_vertex(v3(px, py, z), (clamp(u, 0.0, 1.0), clamp(v, 0.0, 1.0))))
        return ids

    front = add_ring(hz, 0.0)
    back = add_ring(-hz, 0.0)
    ridge_f = add_ring(hz + bevel, bevel)
    ridge_b = add_ring(-hz - bevel, bevel)
    hub_f = mesh.add_vertex(v3(cx, cy, hz + bevel), (0.45, 0.50))
    hub_b = mesh.add_vertex(v3(cx, cy, -hz - bevel), (0.45, 0.50))
    n = len(outline)
    for i in range(n):
        j = (i + 1) % n
        mesh.tri(hub_f, ridge_f[i], ridge_f[j])
        mesh.tri(hub_b, ridge_b[j], ridge_b[i])
        mesh.quad(front[i], front[j], ridge_f[j], ridge_f[i])
        mesh.quad(back[j], back[i], ridge_b[i], ridge_b[j])
        mesh.quad(front[i], back[i], back[j], front[j])
    eye = loft_y([-0.09, 0.09], [0.048, 0.048], [0.042, 0.042], segs=10)
    mesh.merge(eye)
    mesh.compute_normals()
    return mesh


def scimitar_blade() -> Mesh:
    poly = [
        (0.00, 0.00),
        (0.05, 0.02),
        (0.10, 0.16),
        (0.14, 0.34),
        (0.12, 0.52),
        (0.06, 0.68),
        (0.00, 0.78),
        (-0.03, 0.70),
        (-0.02, 0.50),
        (-0.03, 0.28),
        (-0.04, 0.08),
    ]
    return extrude_profile(poly, 0.028, 0.006)


def sword_blade(length: float, width: float) -> Mesh:
    poly = [
        (-width, 0.00),
        (width, 0.00),
        (width * 0.72, length * 0.78),
        (0.00, length),
        (-width * 0.72, length * 0.78),
    ]
    return extrude_profile(poly, 0.028, 0.005)


def paint_noise(img: Image.Image, rng: np.random.Generator, amp: int = 18) -> None:
    arr = np.array(img).astype(np.int16)
    noise = rng.integers(-amp, amp + 1, size=arr.shape[:2], dtype=np.int16)
    for c in range(3):
        arr[:, :, c] = np.clip(arr[:, :, c] + noise, 0, 255)
    img.paste(Image.fromarray(arr.astype(np.uint8)))


def make_texture(kind: str, seed: int = 1) -> bytes:
    rng = np.random.default_rng(seed)
    img = Image.new("RGB", (256, 256), (128, 128, 128))
    draw = ImageDraw.Draw(img)
    if kind == "steel":
        img.paste((112, 132, 154), [0, 0, 256, 256])
        for y in range(256):
            t = y / 255.0
            shade = int(10 * (0.55 - t))
            draw.line([(0, y), (256, y)], fill=(112 + shade, 132 + shade, 154 + shade))
        for _ in range(22):
            x = int(rng.integers(0, 256))
            y = int(rng.integers(0, 256))
            draw.ellipse([x, y, x + int(rng.integers(10, 28)), y + int(rng.integers(8, 18))], fill=(122, 142, 162))
        paint_noise(img, rng, 4)
    elif kind == "gold":
        img.paste((176, 138, 62), [0, 0, 256, 256])
        for y in range(256):
            t = y / 255.0
            shade = int(12 * (0.5 - t))
            draw.line([(0, y), (256, y)], fill=(176 + shade, 138 + shade, 62 + shade // 2))
        paint_noise(img, rng, 5)
    elif kind == "leather":
        img.paste((106, 68, 40), [0, 0, 256, 256])
        for _ in range(220):
            x, y = int(rng.integers(0, 256)), int(rng.integers(0, 256))
            draw.ellipse([x, y, x + 3, y + 2], fill=(86, 52, 30))
        paint_noise(img, rng, 10)
    elif kind == "cloth":
        img.paste((92, 36, 52), [0, 0, 256, 256])
        for y in range(0, 256, 5):
            draw.line([(0, y), (256, y)], fill=(78, 28, 44))
        for x in range(0, 256, 5):
            draw.line([(x, 0), (x, 256)], fill=(104, 42, 58))
        paint_noise(img, rng, 6)
    elif kind == "tabard":
        img.paste((36, 48, 68), [0, 0, 256, 256])
        draw.rectangle([108, 20, 148, 236], fill=(168, 132, 58))
        draw.rectangle([70, 108, 186, 132], fill=(168, 132, 58))
        paint_noise(img, rng, 6)
    elif kind == "chain":
        img.paste((112, 120, 130), [0, 0, 256, 256])
        for y in range(0, 256, 10):
            for x in range(0, 256, 10):
                ox = 5 if (y // 10) % 2 else 0
                draw.ellipse([x + ox, y, x + ox + 8, y + 8], outline=(78, 86, 96))
    elif kind == "skin":
        img.paste((196, 158, 122), [0, 0, 256, 256])
        paint_noise(img, rng, 8)
    elif kind == "gnome_skin":
        img.paste((214, 176, 138), [0, 0, 256, 256])
        paint_noise(img, rng, 6)
    elif kind == "gnome_face":
        img.paste((214, 176, 138), [0, 0, 256, 256])
        draw.ellipse([78, 142, 112, 168], fill=(206, 128, 112))
        draw.ellipse([144, 142, 178, 168], fill=(206, 128, 112))
        draw.ellipse([112, 128, 144, 158], fill=(198, 132, 112))
        paint_noise(img, rng, 4)
    elif kind == "beard":
        img.paste((232, 226, 214), [0, 0, 256, 256])
        for x in range(0, 256, 5):
            draw.line([(x, 0), (x + int(rng.integers(-6, 7)), 256)], fill=(206, 198, 184), width=2)
        paint_noise(img, rng, 6)
    elif kind == "orc_skin":
        img.paste((92, 128, 62), [0, 0, 256, 256])
        paint_noise(img, rng, 9)
    elif kind == "orc_face":
        img.paste((92, 128, 62), [0, 0, 256, 256])
        draw.polygon([(62, 96), (118, 88), (118, 108), (64, 112)], fill=(48, 78, 36))
        draw.polygon([(138, 88), (194, 96), (192, 112), (138, 108)], fill=(48, 78, 36))
        draw.polygon([(82, 114), (106, 110), (102, 122), (84, 124)], fill=(28, 22, 16))
        draw.polygon([(150, 110), (174, 114), (172, 124), (154, 122)], fill=(28, 22, 16))
        draw.polygon([(90, 115), (100, 113), (98, 120), (91, 121)], fill=(214, 164, 58))
        draw.polygon([(156, 113), (166, 115), (164, 121), (157, 120)], fill=(214, 164, 58))
        draw.polygon([(112, 128), (144, 128), (136, 158), (120, 158)], fill=(58, 88, 42))
        draw.arc([96, 168, 160, 206], 20, 160, fill=(42, 28, 22), width=3)
        paint_noise(img, rng, 6)
    elif kind == "goblin_skin":
        img.paste((108, 148, 64), [0, 0, 256, 256])
        paint_noise(img, rng, 8)
    elif kind == "goblin_face":
        img.paste((108, 148, 64), [0, 0, 256, 256])
        draw.polygon([(58, 98), (116, 86), (114, 108), (62, 114)], fill=(52, 86, 34))
        draw.polygon([(140, 86), (198, 98), (194, 114), (142, 108)], fill=(52, 86, 34))
        draw.polygon([(80, 116), (104, 112), (100, 124), (82, 126)], fill=(24, 20, 14))
        draw.polygon([(152, 112), (176, 116), (174, 126), (156, 124)], fill=(24, 20, 14))
        draw.polygon([(88, 117), (98, 115), (96, 122), (89, 123)], fill=(232, 188, 52))
        draw.polygon([(158, 115), (168, 117), (166, 123), (159, 122)], fill=(232, 188, 52))
        draw.polygon([(118, 124), (138, 124), (150, 188), (106, 188)], fill=(78, 112, 44))
        draw.arc([88, 176, 168, 220], 12, 168, fill=(48, 28, 22), width=3)
        paint_noise(img, rng, 5)
    elif kind == "bone":
        img.paste((228, 220, 198), [0, 0, 256, 256])
        for _ in range(16):
            x, y = int(rng.integers(0, 256)), int(rng.integers(0, 256))
            draw.line([(x, y), (x + int(rng.integers(-20, 20)), y + int(rng.integers(10, 40)))], fill=(186, 176, 154), width=1)
        paint_noise(img, rng, 6)
    elif kind == "skull":
        img.paste((230, 222, 200), [0, 0, 256, 256])
        draw.polygon([(86, 108), (118, 100), (122, 132), (90, 138)], fill=(28, 24, 26))
        draw.polygon([(138, 100), (170, 108), (166, 138), (134, 132)], fill=(28, 24, 26))
        draw.polygon([(118, 140), (138, 140), (128, 164)], fill=(36, 30, 32))
        draw.polygon([(108, 176), (148, 176), (142, 196), (114, 196)], fill=(48, 40, 40))
        for x in (112, 122, 132, 142):
            draw.rectangle([x, 178, x + 7, 194], fill=(236, 228, 210))
        paint_noise(img, rng, 4)
    elif kind == "hood":
        img.paste((52, 42, 66), [0, 0, 256, 256])
        for y in range(0, 256, 7):
            draw.line([(0, y), (256, y + 10)], fill=(42, 34, 56), width=2)
        paint_noise(img, rng, 6)
    elif kind == "fur":
        img.paste((74, 50, 32), [0, 0, 256, 256])
        for _ in range(280):
            x, y = int(rng.integers(0, 256)), int(rng.integers(0, 256))
            draw.line([(x, y), (x + int(rng.integers(-4, 5)), y + int(rng.integers(6, 16)))], fill=(96, 66, 40), width=1)
    elif kind == "ivory":
        img.paste((236, 226, 196), [0, 0, 256, 256])
        paint_noise(img, rng, 5)
    elif kind == "wood":
        img.paste((90, 58, 34), [0, 0, 256, 256])
        for x in range(0, 256, 7):
            draw.line([(x, 0), (x + 4, 256)], fill=(72, 44, 26), width=2)
    elif kind == "tunic":
        img.paste((122, 96, 64), [0, 0, 256, 256])
        paint_noise(img, rng, 8)
    elif kind == "visor":
        img.paste((18, 20, 24), [0, 0, 256, 256])
    elif kind == "builder_skin":
        img.paste((186, 142, 108), [0, 0, 256, 256])
        paint_noise(img, rng, 7)
    elif kind == "builder_face":
        img.paste((186, 142, 108), [0, 0, 256, 256])
        draw.ellipse([86, 108, 112, 128], fill=(42, 32, 28))
        draw.ellipse([144, 108, 170, 128], fill=(42, 32, 28))
        draw.ellipse([92, 112, 100, 120], fill=(230, 220, 200))
        draw.ellipse([150, 112, 158, 120], fill=(230, 220, 200))
        draw.polygon([(118, 128), (138, 128), (132, 156), (124, 156)], fill=(168, 112, 88))
        draw.arc([104, 164, 152, 196], 20, 160, fill=(92, 52, 40), width=3)
        paint_noise(img, rng, 4)
    elif kind == "builder_beard":
        img.paste((92, 62, 40), [0, 0, 256, 256])
        for x in range(0, 256, 5):
            draw.line([(x, 0), (x + int(rng.integers(-5, 6)), 256)], fill=(68, 44, 28), width=2)
        paint_noise(img, rng, 6)
    elif kind == "robe":
        img.paste((28, 78, 68), [0, 0, 256, 256])
        for y in range(0, 256, 8):
            draw.line([(0, y), (256, y)], fill=(22, 62, 54))
        paint_noise(img, rng, 6)
    elif kind == "apothecary_face":
        img.paste((198, 164, 132), [0, 0, 256, 256])
        draw.ellipse([88, 112, 112, 130], fill=(36, 48, 42))
        draw.ellipse([144, 112, 168, 130], fill=(36, 48, 42))
        draw.ellipse([94, 116, 102, 124], fill=(220, 230, 210))
        draw.ellipse([150, 116, 158, 124], fill=(220, 230, 210))
        draw.polygon([(120, 132), (136, 132), (132, 154), (124, 154)], fill=(176, 124, 104))
        paint_noise(img, rng, 4)
    elif kind == "brass":
        img.paste((168, 132, 64), [0, 0, 256, 256])
        paint_noise(img, rng, 5)
    elif kind == "ice":
        img.paste((127, 216, 255), [0, 0, 256, 256])
        for y in range(256):
            t = y / 255.0
            shade = int(18 * (0.5 - t))
            draw.line([(0, y), (256, y)], fill=(127 + shade, 216 + shade, 255))
        for _ in range(28):
            x = int(rng.integers(0, 256))
            y = int(rng.integers(0, 256))
            draw.polygon(
                [(x, y), (x + int(rng.integers(8, 22)), y + 4), (x + 6, y + int(rng.integers(10, 24)))],
                fill=(168, 232, 255),
            )
        paint_noise(img, rng, 5)
    elif kind == "frost_cloth":
        img.paste((28, 32, 68), [0, 0, 256, 256])
        for y in range(0, 256, 6):
            draw.line([(0, y), (256, y + 8)], fill=(18, 22, 48), width=2)
        for x in range(18, 256, 42):
            draw.line([(x, 12), (x + 8, 244)], fill=(72, 128, 168), width=1)
        paint_noise(img, rng, 6)
    elif kind == "indigo_hood":
        img.paste((36, 32, 62), [0, 0, 256, 256])
        for y in range(0, 256, 7):
            draw.line([(0, y), (256, y + 10)], fill=(24, 22, 46), width=2)
        paint_noise(img, rng, 6)
    elif kind == "draugr_skin":
        img.paste((78, 82, 88), [0, 0, 256, 256])
        for _ in range(40):
            x, y = int(rng.integers(0, 256)), int(rng.integers(0, 256))
            draw.line([(x, y), (x + int(rng.integers(-18, 18)), y + int(rng.integers(8, 28)))], fill=(58, 60, 66), width=1)
        paint_noise(img, rng, 8)
    elif kind == "draugr_face":
        img.paste((78, 82, 88), [0, 0, 256, 256])
        draw.polygon([(70, 100), (118, 92), (116, 118), (72, 122)], fill=(28, 32, 38))
        draw.polygon([(138, 92), (186, 100), (184, 122), (140, 118)], fill=(28, 32, 38))
        draw.polygon([(86, 108), (108, 106), (106, 118), (88, 120)], fill=(168, 214, 232))
        draw.polygon([(148, 106), (170, 108), (168, 120), (150, 118)], fill=(168, 214, 232))
        draw.polygon([(112, 128), (144, 128), (138, 156), (118, 156)], fill=(52, 54, 58))
        draw.arc([92, 164, 164, 214], 18, 162, fill=(32, 28, 28), width=4)
        for x in (108, 120, 132, 144):
            draw.rectangle([x, 176, x + 8, 196], fill=(168, 164, 150))
        paint_noise(img, rng, 5)
    elif kind == "bronze":
        img.paste((138, 98, 52), [0, 0, 256, 256])
        for y in range(256):
            t = y / 255.0
            shade = int(10 * (0.5 - t))
            draw.line([(0, y), (256, y)], fill=(138 + shade, 98 + shade, 52 + shade // 2))
        paint_noise(img, rng, 6)
    elif kind == "lich_bone":
        img.paste((198, 214, 220), [0, 0, 256, 256])
        paint_noise(img, rng, 5)
    else:
        paint_noise(img, rng, 10)
    img = img.filter(ImageFilter.SMOOTH)
    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@dataclass
class Material:
    name: str
    texture: str
    metalness: float
    roughness: float
    emissive: tuple[float, float, float] = (0.0, 0.0, 0.0)
    double_sided: bool = False
    opacity: float = 1.0
    alpha_mode: str = "OPAQUE"


@dataclass
class Prim:
    mesh: Mesh
    material: str


@dataclass
class Node:
    name: str
    translation: tuple[float, float, float] = (0.0, 0.0, 0.0)
    rotation_euler: tuple[float, float, float] = (0.0, 0.0, 0.0)
    prims: list[Prim] = field(default_factory=list)
    children: list["Node"] = field(default_factory=list)


def euler_quat(rx: float, ry: float, rz: float) -> list[float]:
    cx, sx = math.cos(rx * 0.5), math.sin(rx * 0.5)
    cy, sy = math.cos(ry * 0.5), math.sin(ry * 0.5)
    cz, sz = math.cos(rz * 0.5), math.sin(rz * 0.5)
    qw = cx * cy * cz + sx * sy * sz
    qx = sx * cy * cz - cx * sy * sz
    qy = cx * sy * cz + sx * cy * sz
    qz = cx * cy * sz - sx * sy * cz
    return [qx, qy, qz, qw]


class GlbBuilder:
    def __init__(self) -> None:
        self.textures: dict[str, bytes] = {}
        self.materials: list[Material] = []
        self.mat_index: dict[str, int] = {}

    def tex(self, name: str, kind: str, seed: int) -> None:
        if name not in self.textures:
            self.textures[name] = make_texture(kind, seed)

    def mat(self, material: Material) -> None:
        if material.name not in self.mat_index:
            self.mat_index[material.name] = len(self.materials)
            self.materials.append(material)

    def write(self, root: Node, path: Path) -> None:
        bin_blob = bytearray()
        buffer_views: list[dict] = []
        accessors: list[dict] = []
        images: list[dict] = []
        textures: list[dict] = []
        materials: list[dict] = []
        meshes: list[dict] = []
        nodes: list[dict] = []

        def align() -> None:
            while len(bin_blob) % 4:
                bin_blob.append(0)

        def add_bytes(data: bytes, target: int | None = None) -> int:
            align()
            offset = len(bin_blob)
            bin_blob.extend(data)
            view = {"buffer": 0, "byteOffset": offset, "byteLength": len(data)}
            if target is not None:
                view["target"] = target
            buffer_views.append(view)
            return len(buffer_views) - 1

        tex_index: dict[str, int] = {}
        for name, png in self.textures.items():
            view = add_bytes(png)
            images.append({"mimeType": "image/png", "bufferView": view, "name": name})
            textures.append({"source": len(images) - 1, "sampler": 0})
            tex_index[name] = len(textures) - 1

        for mat in self.materials:
            entry = {
                "name": mat.name,
                "pbrMetallicRoughness": {
                    "baseColorFactor": [1, 1, 1, mat.opacity],
                    "metallicFactor": mat.metalness,
                    "roughnessFactor": mat.roughness,
                    "baseColorTexture": {"index": tex_index[mat.texture]},
                },
                "emissiveFactor": list(mat.emissive),
                "doubleSided": mat.double_sided,
            }
            if mat.alpha_mode != "OPAQUE" or mat.opacity < 0.999:
                entry["alphaMode"] = mat.alpha_mode if mat.alpha_mode != "OPAQUE" else "BLEND"
            materials.append(entry)

        def add_mesh(prims: list[Prim]) -> int:
            primitives = []
            for prim in prims:
                mesh = prim.mesh
                mesh.compute_normals()
                pos = np.array(mesh.positions, dtype=np.float32)
                nrm = np.array(mesh.normals, dtype=np.float32)
                uv = np.array(mesh.uvs, dtype=np.float32)
                idx = np.array(mesh.indices, dtype=np.uint32)
                pv = add_bytes(pos.tobytes(), 34962)
                nv = add_bytes(nrm.tobytes(), 34962)
                uvv = add_bytes(uv.tobytes(), 34962)
                iv = add_bytes(idx.tobytes(), 34963)
                accessors.append(
                    {
                        "bufferView": pv,
                        "componentType": 5126,
                        "count": len(mesh.positions),
                        "type": "VEC3",
                        "min": pos.min(axis=0).tolist(),
                        "max": pos.max(axis=0).tolist(),
                    }
                )
                pi = len(accessors) - 1
                accessors.append({"bufferView": nv, "componentType": 5126, "count": len(mesh.normals), "type": "VEC3"})
                ni = len(accessors) - 1
                accessors.append({"bufferView": uvv, "componentType": 5126, "count": len(mesh.uvs), "type": "VEC2"})
                ui = len(accessors) - 1
                accessors.append({"bufferView": iv, "componentType": 5125, "count": len(mesh.indices), "type": "SCALAR"})
                ii = len(accessors) - 1
                primitives.append(
                    {
                        "attributes": {"POSITION": pi, "NORMAL": ni, "TEXCOORD_0": ui},
                        "indices": ii,
                        "material": self.mat_index[prim.material],
                    }
                )
            meshes.append({"primitives": primitives})
            return len(meshes) - 1

        def add_node(node: Node) -> int:
            entry: dict = {"name": node.name}
            if node.translation != (0.0, 0.0, 0.0):
                entry["translation"] = list(node.translation)
            if node.rotation_euler != (0.0, 0.0, 0.0):
                entry["rotation"] = euler_quat(*node.rotation_euler)
            if node.prims:
                entry["mesh"] = add_mesh(node.prims)
            child_ids = [add_node(child) for child in node.children]
            if child_ids:
                entry["children"] = child_ids
            nodes.append(entry)
            return len(nodes) - 1

        root_id = add_node(root)
        gltf = {
            "asset": {"version": "2.0", "generator": "levels-build-models"},
            "scene": 0,
            "scenes": [{"nodes": [root_id]}],
            "nodes": nodes,
            "meshes": meshes,
            "materials": materials,
            "textures": textures,
            "images": images,
            "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
            "accessors": accessors,
            "bufferViews": buffer_views,
            "buffers": [{"byteLength": len(bin_blob)}],
        }
        json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
        while len(json_bytes) % 4:
            json_bytes += b" "
        while len(bin_blob) % 4:
            bin_blob.append(0)
        total = 12 + 8 + len(json_bytes) + 8 + len(bin_blob)
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("wb") as f:
            f.write(struct.pack("<4sII", b"glTF", 2, total))
            f.write(struct.pack("<I4s", len(json_bytes), b"JSON"))
            f.write(json_bytes)
            f.write(struct.pack("<I4s", len(bin_blob), b"BIN\x00"))
            f.write(bin_blob)
        print(f"wrote {path} ({path.stat().st_size} bytes, {len(nodes)} nodes)")


def limb(length: float, r0: float, r1: float, bulge: float, segs: int = 10) -> Mesh:
    spine = []
    radii = []
    steps = 8
    for i in range(steps):
        t = i / (steps - 1)
        y = -t * length
        swell = 1.0 + bulge * math.sin(t * math.pi)
        r = lerp(r0, r1, t) * swell
        spine.append(v3(0.0, y, 0.015 * math.sin(t * math.pi)))
        radii.append((r, r * 0.9))
    return loft_spine(spine, radii, segs=segs)


def box(sx: float, sy: float, sz: float) -> Mesh:
    mesh = Mesh()
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    faces = [
        [(-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)],
        [(hx, -hy, -hz), (-hx, -hy, -hz), (-hx, hy, -hz), (hx, hy, -hz)],
        [(-hx, hy, hz), (hx, hy, hz), (hx, hy, -hz), (-hx, hy, -hz)],
        [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, -hy, hz), (-hx, -hy, hz)],
        [(hx, -hy, hz), (hx, -hy, -hz), (hx, hy, -hz), (hx, hy, hz)],
        [(-hx, -hy, -hz), (-hx, -hy, hz), (-hx, hy, hz), (-hx, hy, -hz)],
    ]
    uvs = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
    for face in faces:
        ids = [mesh.add_vertex(v3(*p), uvs[i]) for i, p in enumerate(face)]
        mesh.quad(ids[0], ids[1], ids[2], ids[3])
    mesh.compute_normals()
    return mesh


def crystal_shard(length: float, radius: float, segs: int = 5) -> Mesh:
    spine = [v3(0, 0, 0), v3(0, length * 0.45, 0), v3(0, length, 0)]
    radii = [(radius, radius * 0.72), (radius * 0.62, radius * 0.46), (0.008, 0.006)]
    return loft_spine(spine, radii, segs=segs)


def bone_limb(length: float, r0: float, r1: float, segs: int = 8) -> Mesh:
    mesh = limb(length, r0, r1, 0.02, segs)
    knob_a = uv_sphere(r0 * 1.22, r0 * 1.08, r0 * 1.12, 8, 6)
    knob_b = uv_sphere(r1 * 1.28, r1 * 1.12, r1 * 1.16, 8, 6)
    knob_b.transform(translate=v3(0, -length, 0))
    mesh.merge(knob_a)
    mesh.merge(knob_b)
    mesh.compute_normals()
    return mesh


def make_hand(
    side: float,
    scale: float,
    mat: str,
    socket: str | None = None,
    claw: bool = False,
    curl: float = 0.92,
) -> Node:
    """Right-side-up fist: palm faces the torso, thumb on top, pinky toward the pommel."""
    prefix = "L" if side < 0 else "R"
    inward = -1.0 if side > 0 else 1.0
    hand = Node(f"Hand{prefix}")
    palm_w = (0.070 if claw else 0.100) * scale
    palm_h = (0.108 if claw else 0.128) * scale
    palm_d = (0.042 if claw else 0.054) * scale
    grip_y = -palm_h * 0.42
    palm = box(palm_d, palm_h, palm_w)
    palm.transform(translate=v3(inward * palm_d * 0.08, grip_y, 0.0))
    hand.prims.append(Prim(palm, mat))
    knuckle = box(palm_d * 0.72, palm_h * 0.28, palm_w * 0.92)
    knuckle.transform(translate=v3(-inward * palm_d * 0.42, grip_y + palm_h * 0.28, palm_w * 0.08))
    hand.prims.append(Prim(knuckle, mat))

    thumb = Node(
        f"Thumb{prefix}",
        (inward * palm_d * 0.15, grip_y + palm_h * 0.46, palm_w * 0.28),
        (-0.15, inward * 0.35, inward * 0.55),
    )
    thumb_len = (0.056 if claw else 0.052) * scale
    thumb_mesh = loft_y([0.0, -thumb_len], [0.016 * scale, 0.012 * scale], [0.014 * scale, 0.010 * scale], segs=6)
    thumb_mesh.transform(rot_x(1.15) @ rot_z(inward * 0.85))
    thumb.prims.append(Prim(thumb_mesh, mat))
    tip = uv_sphere(0.013 * scale, 0.011 * scale, 0.011 * scale, 6, 5)
    tip.transform(translate=v3(inward * 0.028 * scale, -0.012 * scale, 0.034 * scale))
    thumb.prims.append(Prim(tip, mat))
    hand.children.append(thumb)

    # Fingers stack from index (top) to pinky (bottom) and curl inward across the palm.
    fingers = Node(
        f"Fingers{prefix}",
        (-inward * palm_d * 0.55, grip_y + palm_h * 0.18, palm_w * 0.42),
        (0.0, inward * abs(curl), 0.0),
    )
    ys = (0.034, 0.012, -0.010, -0.032) if not claw else (0.030, 0.010, -0.010, -0.028)
    prox_len = (0.046 if claw else 0.044) * scale
    dist_len = (0.040 if claw else 0.036) * scale
    for y in ys:
        thick = (0.015 if claw else 0.018) * scale
        prox = box(thick, thick * 0.92, prox_len)
        prox.transform(translate=v3(0.0, y * scale, prox_len * 0.42))
        fingers.prims.append(Prim(prox, mat))
        dist = box(thick * 0.86, thick * 0.78, dist_len)
        dist.transform(rot_y(inward * 1.05), v3(inward * dist_len * 0.28, y * scale, prox_len * 0.78))
        fingers.prims.append(Prim(dist, mat))
    hand.children.append(fingers)
    if socket:
        hand.children.append(Node(socket, (inward * palm_d * 0.12, grip_y, 0.0)))
    return hand


def boot(length: float, width: float, height: float) -> Mesh:
    spine = [v3(0, 0.03, -0.06), v3(0, 0.055, 0.04), v3(0, 0.05, length * 0.72), v3(0, 0.042, length)]
    radii = [
        (width * 0.92, height * 0.78),
        (width * 1.08, height * 1.05),
        (width * 0.95, height * 0.82),
        (width * 0.62, height * 0.48),
    ]
    return loft_spine(spine, radii, segs=10)


def fitted_pauldron(scale: float = 1.0) -> Mesh:
    mesh = uv_sphere(0.145 * scale, 0.078 * scale, 0.125 * scale, 14, 10)

    def shape(p: np.ndarray) -> np.ndarray:
        q = p.copy()
        if q[1] < 0.0:
            q[1] *= 0.22
        q[1] += 0.012 * scale
        q[0] *= 1.04
        return q

    displace(mesh, shape)
    return mesh


def pauldron_rim(scale: float = 1.0) -> Mesh:
    return loft_spine(
        [v3(0.0, -0.028 * scale, 0.0), v3(0.0, -0.008 * scale, 0.0)],
        [(0.152 * scale, 0.132 * scale), (0.156 * scale, 0.136 * scale)],
        segs=14,
        cap_start=False,
        cap_end=False,
    )


def sculpt_knight_helm() -> Mesh:
    """Smooth paladin armet: rounded skull, sloped cheeks, pointed bevor, low crown ridge."""
    mesh = uv_sphere(0.122, 0.138, 0.126, 20, 16)

    def shape(p: np.ndarray) -> np.ndarray:
        q = p.copy()
        if q[1] > 0.02:
            q[0] *= 0.98
            q[2] *= 0.98
            q[1] = 0.02 + (q[1] - 0.02) * 1.04
        if q[1] < -0.01:
            t = clamp((-q[1] - 0.01) / 0.14, 0.0, 1.0)
            q[0] *= 1.0 - 0.16 * t
            if q[2] > 0.0:
                q[2] += 0.012 * t
        if q[1] < -0.09 and q[2] > -0.01:
            q[1] -= 0.028
            q[0] *= 0.72
            q[2] += 0.018
        if q[2] > 0.03 and 0.018 < q[1] < 0.062:
            brow = 1.0 - abs(q[1] - 0.040) / 0.024
            q[2] += 0.020 * max(0.0, brow) * (1.0 - abs(q[0]) * 1.6)
            q[1] += 0.004 * max(0.0, brow)
        if q[2] > 0.05 and -0.01 < q[1] < 0.028 and abs(q[0]) < 0.07:
            q[2] -= 0.016
        if q[1] > 0.08 and abs(q[0]) < 0.018:
            q[1] += 0.010
            q[0] *= 0.55
        return q

    displace(mesh, shape)
    mesh.compute_normals()
    return mesh


def sculpt_face(kind: str) -> Mesh:
    if kind == "gnome":
        mesh = uv_sphere(0.148, 0.152, 0.142, 16, 12)

        def shape(p: np.ndarray) -> np.ndarray:
            q = p.copy()
            n = norm(q + v3(0, 0.001, 0))
            if n[2] > 0.35 and abs(q[0]) < 0.04 and -0.01 < q[1] < 0.04:
                q[2] += 0.048 * (1.0 - abs(q[0]) / 0.04)
                q[1] -= 0.006
            if n[2] > 0.25 and abs(q[0]) > 0.045 and -0.03 < q[1] < 0.04:
                q[2] += 0.014
            if q[1] > 0.08:
                q[1] = 0.08 + (q[1] - 0.08) * 0.7
            return q

        displace(mesh, shape)
        paint_face_uvs(mesh)
        return mesh
    if kind in ("builder", "apothecary"):
        mesh = uv_sphere(0.15, 0.158, 0.146, 16, 12)

        def shape(p: np.ndarray) -> np.ndarray:
            q = p.copy()
            n = norm(q + v3(0, 0.001, 0))
            if n[2] > 0.3 and abs(q[0]) < 0.035:
                q[2] += 0.03
            if q[1] > 0.09:
                q[1] = 0.09 + (q[1] - 0.09) * 0.72
            return q

        displace(mesh, shape)
        paint_face_uvs(mesh)
        return mesh
    if kind == "orc":
        mesh = uv_sphere(0.22, 0.20, 0.20, 16, 12)

        def shape(p: np.ndarray) -> np.ndarray:
            q = p.copy()
            n = norm(q + v3(0, 0.001, 0))
            if n[2] > 0.08 and q[1] > 0.02:
                q[2] += 0.07
                q[1] += 0.01
            if q[1] < -0.04:
                q[2] += 0.045
                q[0] *= 1.08
            if abs(q[0]) > 0.13 and q[1] > -0.02:
                q[0] *= 1.04
            if q[1] > 0.12:
                q[1] *= 0.92
            return q

        displace(mesh, shape)
        paint_face_uvs(mesh)
        return mesh
    if kind == "draugr":
        mesh = uv_sphere(0.148, 0.162, 0.142, 16, 12)

        def shape(p: np.ndarray) -> np.ndarray:
            q = p.copy()
            n = norm(q + v3(0, 0.001, 0))
            if n[2] > 0.28 and abs(q[0]) < 0.04:
                q[2] += 0.028
            if q[1] < -0.05:
                q[0] *= 0.90
                q[2] += 0.018
            if abs(q[0]) > 0.09 and -0.02 < q[1] < 0.05:
                q[0] *= 1.04
            if q[1] > 0.10:
                q[1] = 0.10 + (q[1] - 0.10) * 0.78
            if n[2] > 0.2 and abs(abs(q[0]) - 0.048) < 0.03 and 0.01 < q[1] < 0.07:
                q[2] -= 0.028
            return q

        displace(mesh, shape)
        paint_face_uvs(mesh)
        return mesh
    if kind == "goblin":
        mesh = uv_sphere(0.155, 0.15, 0.155, 16, 12)

        def shape(p: np.ndarray) -> np.ndarray:
            q = p.copy()
            n = norm(q + v3(0, 0.001, 0))
            if n[2] > 0.28 and abs(q[0]) < 0.04:
                q[2] += 0.12 * clamp((q[2] + 0.02) / 0.16, 0, 1)
                q[1] -= 0.03
            if n[2] > 0.15 and q[1] > 0.03:
                q[1] += 0.016
                q[2] += 0.028
            if q[1] < -0.04:
                q[2] += 0.03
            return q

        displace(mesh, shape)
        paint_face_uvs(mesh)
        return mesh
    mesh = loft_y(
        [-0.155, -0.09, -0.02, 0.05, 0.11, 0.165],
        [0.062, 0.092, 0.118, 0.128, 0.112, 0.062],
        [0.068, 0.092, 0.108, 0.112, 0.098, 0.055],
        segs=18,
        zoff=[0.028, 0.018, 0.008, 0.0, -0.008, -0.018],
    )

    def skull(p: np.ndarray) -> np.ndarray:
        q = p.copy()
        # Angular recessed sockets, not round panda discs.
        if q[2] > 0.02 and abs(abs(q[0]) - 0.040) < 0.034 and 0.008 < q[1] < 0.078:
            inset = 0.078 * (1.0 - abs(abs(q[0]) - 0.040) / 0.034)
            q[2] -= inset
            q[1] += 0.006 * (1.0 if q[0] > 0 else -1.0) * 0.15
        if q[2] > 0.02 and 0.072 < q[1] < 0.112 and abs(q[0]) < 0.095:
            q[2] += 0.022
            q[1] += 0.004
        if q[2] > 0.03 and abs(q[0]) < 0.022 and -0.02 < q[1] < 0.03:
            q[2] -= 0.062
        if abs(q[0]) > 0.068 and -0.01 < q[1] < 0.045:
            q[0] *= 1.08
            q[2] += 0.008
        if q[1] < -0.07:
            q[0] *= 0.86
            q[2] += 0.016
        if q[1] > 0.12:
            q[1] = 0.12 + (q[1] - 0.12) * 0.85
        return q

    displace(mesh, skull)
    paint_face_uvs(mesh)
    return mesh


def ear(length: float, width: float) -> Mesh:
    spine = [v3(0, 0, 0), v3(0, length * 0.45, -0.02), v3(0, length, -0.04)]
    radii = [(width, width * 0.28), (width * 0.7, width * 0.18), (0.012, 0.01)]
    return loft_spine(spine, radii, segs=8)


def beard_clump(length: float, radius: float) -> Mesh:
    spine = [v3(0, 0, 0), v3(0, -length * 0.38, 0.025), v3(0, -length * 0.72, 0.04), v3(0, -length, 0.048)]
    radii = [
        (radius * 1.15, radius * 0.72),
        (radius * 1.05, radius * 0.68),
        (radius * 0.72, radius * 0.48),
        (radius * 0.18, radius * 0.14),
    ]
    return loft_spine(spine, radii, segs=8)


def beard_mass() -> Mesh:
    mesh = uv_sphere(0.105, 0.078, 0.055, 12, 8)

    def shape(p: np.ndarray) -> np.ndarray:
        q = p.copy()
        if q[1] > 0.02:
            q[1] *= 0.45
        if q[1] < -0.02:
            q[0] *= 0.92
            q[2] *= 0.85
        return q

    displace(mesh, shape)
    return mesh


def reaper_cowl() -> Mesh:
    mesh = Mesh()
    rings_spec = [
        (v3(0.0, 0.52, -0.34), 0.012, 0.012),
        (v3(0.0, 0.38, -0.24), 0.07, 0.07),
        (v3(0.0, 0.24, -0.12), 0.15, 0.13),
        (v3(0.0, 0.12, -0.02), 0.19, 0.15),
        (v3(0.0, 0.02, 0.02), 0.20, 0.13),
        (v3(0.0, -0.10, -0.02), 0.23, 0.12),
        (v3(0.0, -0.24, -0.06), 0.26, 0.11),
    ]
    rings: list[list[int]] = []
    segs = 16
    for ri, (center, rx, rz) in enumerate(rings_spec):
        ring = []
        v = ri / (len(rings_spec) - 1)
        for s in range(segs + 1):
            u = s / segs
            a = TAU * (s % segs) / segs
            front = math.sin(a)
            if ri >= 3 and front > 0.05:
                # Open cowl frames the skull instead of swallowing it.
                p = center + v3(math.cos(a) * rx * 1.08, -0.01 * front, front * rz * 0.22)
            else:
                p = center + v3(math.cos(a) * rx, 0.0, math.sin(a) * rz)
            fold = 0.01 * math.sin(a * 3.0 + v * 3.0)
            p = p + v3(fold, 0.0, fold * 0.35)
            ring.append(mesh.add_vertex(p, (u, v)))
        rings.append(ring)
    for ri in range(len(rings) - 1):
        for s in range(segs):
            mesh.quad(rings[ri][s], rings[ri][s + 1], rings[ri + 1][s + 1], rings[ri + 1][s])
    tip = mesh.add_vertex(rings_spec[0][0], (0.5, 0.0))
    for s in range(segs):
        mesh.tri(tip, rings[0][s + 1], rings[0][s])
    mesh.compute_normals()
    return mesh


def chest_profile(a: float, v: float) -> tuple[float, float]:
    # Broader shoulders, tighter waist, slightly flatter breastplate front.
    waist = 0.78 + 0.28 * v
    front = 0.88 if math.sin(a) > 0.15 else 1.0
    return waist, front


def build_knight(armored: bool) -> tuple[Node, GlbBuilder]:
    b = GlbBuilder()
    b.tex("steel", "steel", 3)
    b.tex("gold", "gold", 4)
    b.tex("leather", "leather", 5)
    b.tex("cloth", "cloth", 6)
    b.tex("tabard", "tabard", 7)
    b.tex("chain", "chain", 8)
    b.tex("tunic", "tunic", 9)
    b.tex("visor", "visor", 10)
    b.mat(Material("armor_steel", "steel", 0.36 if armored else 0.12, 0.58 if armored else 0.7))
    b.mat(Material("armor_gold", "gold", 0.38, 0.56))
    b.mat(Material("leather", "leather", 0.08, 0.74))
    b.mat(Material("cloth", "cloth", 0.04, 0.86, double_sided=True))
    b.mat(Material("tabard", "tabard", 0.04, 0.84))
    b.mat(Material("chain", "chain", 0.38, 0.6))
    b.mat(Material("tunic", "tunic", 0.06, 0.78))
    b.mat(Material("visor", "visor", 0.08, 0.72))
    body = "armor_steel" if armored else "tunic"
    limb_mat = "armor_steel" if armored else "leather"

    torso = Node("Torso", (0, 0.96, 0))
    chest = loft_y(
        [-0.02, 0.12, 0.28, 0.44, 0.56],
        [0.118, 0.142, 0.198, 0.236, 0.248],
        [0.098, 0.112, 0.128, 0.122, 0.104],
        segs=16,
        zoff=[0.0, 0.012, 0.028, 0.012, 0.0],
        profile=chest_profile,
    )
    torso.prims.append(Prim(chest, body))
    if armored:
        plate = loft_y(
            [0.18, 0.32, 0.46],
            [0.168, 0.214, 0.228],
            [0.038, 0.046, 0.040],
            segs=12,
            cap_start=False,
            cap_end=False,
            flatten_front=0.2,
        )
        plate.transform(translate=v3(0, 0, 0.118))
        torso.prims.append(Prim(plate, "armor_steel"))
        ridge = loft_y([0.20, 0.44], [0.012, 0.011], [0.01, 0.01], segs=8)
        ridge.transform(translate=v3(0, 0, 0.162))
        torso.prims.append(Prim(ridge, "armor_gold"))
        trim = loft_y([0.30, 0.322], [0.214, 0.210], [0.132, 0.128], segs=14, cap_start=False, cap_end=False)
        torso.prims.append(Prim(trim, "armor_gold"))
        collar = loft_y([0.50, 0.555], [0.138, 0.130], [0.102, 0.096], segs=12, cap_start=False, cap_end=False)
        torso.prims.append(Prim(collar, "armor_gold"))
        for i, y in enumerate((0.02, -0.06, -0.13)):
            fauld = loft_y(
                [0.0, 0.055],
                [0.168 + i * 0.01, 0.158 + i * 0.01],
                [0.125, 0.118],
                segs=12,
                cap_start=False,
                cap_end=False,
            )
            fauld.transform(translate=v3(0, y, 0))
            torso.prims.append(Prim(fauld, "armor_steel"))
    belt = loft_y([0.0, 0.05], [0.156, 0.156], [0.118, 0.118], segs=12)
    torso.prims.append(Prim(belt, "leather"))
    buckle = loft_y([0.004, 0.046], [0.036, 0.036], [0.016, 0.016], segs=8)
    buckle.transform(translate=v3(0, 0.0, 0.128))
    torso.prims.append(Prim(buckle, "armor_gold"))
    tabard = cloth_sheet(0.18, 0.46, 5, 8, lambda u, v: 0.012 + 0.008 * math.sin(u * 6))
    tabard.transform(translate=v3(0, 0.42, 0.155))
    torso.prims.append(Prim(tabard, "tabard"))
    chain = loft_y([-0.04, 0.06], [0.16, 0.165], [0.12, 0.122], segs=12)
    torso.prims.append(Prim(chain, "chain"))

    head = Node("Head", (0, 1.58, 0.02))
    head.prims.append(Prim(sculpt_knight_helm(), "armor_steel"))
    visor = box(0.112, 0.016, 0.010)
    visor.transform(translate=v3(0.0, 0.018, 0.112))
    head.prims.append(Prim(visor, "visor"))
    slit = box(0.092, 0.005, 0.006)
    slit.transform(translate=v3(0.0, 0.018, 0.118))
    head.prims.append(Prim(slit, "visor"))
    brow_trim = loft_spine(
        [v3(-0.10, 0.046, 0.108), v3(0.0, 0.058, 0.124), v3(0.10, 0.046, 0.108)],
        [(0.006, 0.005), (0.007, 0.006), (0.006, 0.005)],
        segs=6,
    )
    head.prims.append(Prim(brow_trim, "armor_gold"))
    ridge = loft_spine(
        [v3(0.0, 0.10, 0.02), v3(0.0, 0.145, -0.01), v3(0.0, 0.12, -0.08)],
        [(0.008, 0.006), (0.010, 0.007), (0.006, 0.005)],
        segs=6,
    )
    head.prims.append(Prim(ridge, "armor_steel"))
    gorget = loft_y([-0.06, 0.025], [0.092, 0.105], [0.09, 0.1], segs=10)
    head.prims.append(Prim(gorget, "chain"))

    def arm(side: float, name: str) -> Node:
        node = Node(name, (side * 0.292, 1.42, 0.02), (-0.90 if side > 0 else -0.62, 0.18 if side > 0 else -0.08, side * -0.10))
        upper = limb(0.34, 0.064, 0.056, 0.06)
        node.prims.append(Prim(upper, limb_mat))
        lower = limb(0.3, 0.054, 0.046, 0.05)
        lower.transform(translate=v3(0, -0.34, 0.01))
        node.prims.append(Prim(lower, limb_mat))
        gaunt = loft_y([-0.70, -0.56], [0.052, 0.068], [0.048, 0.058], segs=10)
        node.prims.append(Prim(gaunt, "armor_steel" if armored else "leather"))
        pad = fitted_pauldron(0.92 if armored else 0.74)
        pad.transform(rot_z(side * -0.38), v3(side * 0.01, 0.04, 0))
        node.prims.append(Prim(pad, "armor_steel" if armored else body))
        if armored:
            rim = pauldron_rim(0.90)
            rim.transform(rot_z(side * -0.38), v3(side * 0.01, 0.018, 0))
            node.prims.append(Prim(rim, "armor_gold"))
        socket = "LanternSocket" if side < 0 else "WeaponSocket"
        hand = make_hand(side, 1.22, "armor_steel" if armored else "leather", socket, curl=1.18)
        hand.translation = (0.0, -0.68, 0.012)
        hand.rotation_euler = (1.28 if side > 0 else 1.08, 0.0, side * 0.08)
        node.children.append(hand)
        return node

    def leg(side: float, name: str) -> Node:
        node = Node(name, (side * 0.205, 0.92, 0.0))
        thigh = limb(0.38, 0.082, 0.070, 0.06)
        node.prims.append(Prim(thigh, limb_mat))
        shin = limb(0.36, 0.068, 0.058, 0.04)
        shin.transform(translate=v3(0, -0.38, 0.01))
        node.prims.append(Prim(shin, limb_mat))
        knee = loft_y([-0.42, -0.33], [0.086, 0.080], [0.076, 0.070], segs=10)
        node.prims.append(Prim(knee, "armor_steel" if armored else "leather"))
        cop = uv_sphere(0.058, 0.044, 0.042, 10, 8)
        cop.transform(translate=v3(0, -0.375, 0.058))
        node.prims.append(Prim(cop, "armor_steel" if armored else "leather"))
        greave = loft_y([-0.78, -0.58, -0.44], [0.070, 0.086, 0.078], [0.064, 0.076, 0.068], segs=10)
        node.prims.append(Prim(greave, "armor_steel" if armored else "leather"))
        sab = boot(0.30, 0.100, 0.070)
        sab.transform(translate=v3(0, -0.86, 0.02))
        node.prims.append(Prim(sab, "armor_steel" if armored else "leather"))
        return node

    cloak = Node("cloak", (0, 1.48, -0.10))
    cloak.prims.append(Prim(cape_mantle(0.58), "cloth"))
    cloak.prims.append(Prim(wrapped_cape(0.62, 1.12), "cloth"))

    root = Node("Knight")
    root.children = [torso, head, arm(-1, "ArmL"), arm(1, "ArmR"), leg(-1, "LegL"), leg(1, "LegR"), cloak]
    return root, b


def build_gnome() -> tuple[Node, GlbBuilder]:
    b = GlbBuilder()
    b.tex("steel", "steel", 11)
    b.tex("gold", "gold", 12)
    b.tex("leather", "leather", 13)
    b.tex("cloth", "cloth", 14)
    b.tex("gnome_skin", "gnome_skin", 15)
    b.tex("gnome_face", "gnome_face", 18)
    b.tex("beard", "beard", 16)
    b.tex("tunic", "tunic", 17)
    b.tex("visor", "visor", 19)
    b.mat(Material("armor_steel", "steel", 0.38, 0.62))
    b.mat(Material("visor", "visor", 0.06, 0.7))
    b.mat(Material("armor_gold", "gold", 0.42, 0.56))
    b.mat(Material("leather", "leather", 0.08, 0.74))
    b.mat(Material("cloth", "cloth", 0.04, 0.86))
    b.mat(Material("skin", "gnome_skin", 0.04, 0.68))
    b.mat(Material("face", "gnome_face", 0.04, 0.68))
    b.mat(Material("beard", "beard", 0.02, 0.9))
    b.mat(Material("tunic", "tunic", 0.05, 0.8))

    torso = Node("Torso", (0, 0.54, 0))
    body = loft_y([0.0, 0.12, 0.26, 0.38], [0.2, 0.25, 0.26, 0.2], [0.16, 0.19, 0.19, 0.15], segs=14)
    torso.prims.append(Prim(body, "tunic"))
    apron = cloth_sheet(0.36, 0.4, 6, 7, lambda u, v: 0.025 + 0.015 * math.sin(u * 6))
    apron.transform(translate=v3(0, 0.28, 0.18))
    torso.prims.append(Prim(apron, "leather"))
    belt = loft_y([0.02, 0.075], [0.25, 0.25], [0.19, 0.19], segs=12)
    torso.prims.append(Prim(belt, "leather"))
    buckle = loft_y([0.025, 0.065], [0.04, 0.04], [0.016, 0.016], segs=8)
    buckle.transform(translate=v3(0, 0, 0.2))
    torso.prims.append(Prim(buckle, "armor_gold"))
    pouch = loft_y([0.0, 0.09], [0.055, 0.048], [0.045, 0.038], segs=8)
    pouch.transform(translate=v3(-0.15, 0.0, 0.15))
    torso.prims.append(Prim(pouch, "leather"))
    pouch2 = loft_y([0.0, 0.08], [0.048, 0.042], [0.04, 0.036], segs=8)
    pouch2.transform(translate=v3(0.14, 0.01, 0.15))
    torso.prims.append(Prim(pouch2, "leather"))

    head = Node("Head", (0, 1.08, 0.03))
    face = sculpt_face("gnome")
    head.prims.append(Prim(face, "face"))
    nose = uv_sphere(0.026, 0.022, 0.03, 10, 8)
    nose.transform(translate=v3(0, -0.012, 0.148))
    head.prims.append(Prim(nose, "skin"))
    for sx in (-1, 1):
        eye = uv_sphere(0.018, 0.02, 0.014, 8, 6)
        eye.transform(translate=v3(sx * 0.046, 0.022, 0.136))
        head.prims.append(Prim(eye, "visor"))
        glint = uv_sphere(0.005, 0.005, 0.004, 6, 4)
        glint.transform(translate=v3(sx * 0.041, 0.028, 0.148))
        head.prims.append(Prim(glint, "beard"))
        brow = uv_sphere(0.042, 0.016, 0.014, 8, 6)
        brow.transform(rot_z(sx * -0.18), v3(sx * 0.046, 0.050, 0.128))
        head.prims.append(Prim(brow, "beard"))
        brow2 = uv_sphere(0.028, 0.012, 0.012, 8, 6)
        brow2.transform(rot_z(sx * -0.32), v3(sx * 0.072, 0.042, 0.118))
        head.prims.append(Prim(brow2, "beard"))
        cheek = uv_sphere(0.028, 0.020, 0.016, 8, 6)
        cheek.transform(translate=v3(sx * 0.070, -0.026, 0.118))
        head.prims.append(Prim(cheek, "face"))
    mass = beard_mass()
    mass.transform(translate=v3(0.0, -0.078, 0.112))
    head.prims.append(Prim(mass, "beard"))
    for i, x in enumerate((-0.062, -0.028, 0.0, 0.028, 0.062)):
        clump = beard_clump(0.16 + (0.04 if i == 2 else 0.015 if i in (1, 3) else 0.0), 0.034)
        clump.transform(translate=v3(x, -0.055, 0.108))
        head.prims.append(Prim(clump, "beard"))
    mustache = beard_clump(0.055, 0.026)
    mustache.transform(rot_z(1.15), v3(-0.018, -0.022, 0.142))
    head.prims.append(Prim(mustache, "beard"))
    mustache_r = beard_clump(0.055, 0.026)
    mustache_r.transform(rot_z(-1.15), v3(0.018, -0.022, 0.142))
    head.prims.append(Prim(mustache_r, "beard"))
    helm = loft_y([0.09, 0.15, 0.2], [0.155, 0.168, 0.138], [0.155, 0.165, 0.132], segs=12)
    head.prims.append(Prim(helm, "armor_steel"))
    brim = loft_y([0.125, 0.148], [0.188, 0.18], [0.182, 0.176], segs=12)
    head.prims.append(Prim(brim, "armor_steel"))
    point = loft_spine([v3(0, 0.18, 0), v3(0, 0.34, -0.03), v3(0, 0.48, -0.07)], [(0.12, 0.12), (0.06, 0.06), (0.012, 0.012)], segs=10)
    head.prims.append(Prim(point, "armor_steel"))

    def arm(side: float, name: str) -> Node:
        node = Node(name, (side * 0.26, 0.86, 0.02), (0.18 if side > 0 else 0.08, 0, side * -0.12))
        node.prims.append(Prim(limb(0.24, 0.058, 0.048, 0.06, 9), "tunic"))
        pad = fitted_pauldron(0.52)
        pad.transform(rot_z(side * -0.3), v3(side * 0.01, 0.02, 0))
        node.prims.append(Prim(pad, "armor_steel"))
        socket = "PotionSocket" if side > 0 else None
        hand = make_hand(side, 0.82, "skin", socket, curl=0.98 if side > 0 else 0.35)
        hand.translation = (0.0, -0.26, 0.01)
        hand.rotation_euler = (0.35 if side > 0 else 0.15, 0.0, 0.0)
        node.children.append(hand)
        if side > 0:
            hand.children.append(Node("WeaponSocket", (0.0, -0.034, 0.012)))
        return node

    def leg(side: float, name: str) -> Node:
        node = Node(name, (side * 0.11, 0.52, 0))
        node.prims.append(Prim(limb(0.26, 0.08, 0.07, 0.06, 9), "leather"))
        sab = boot(0.18, 0.09, 0.065)
        sab.transform(translate=v3(0, -0.28, 0.02))
        node.prims.append(Prim(sab, "leather"))
        return node

    root = Node("GnomeMerchant")
    root.children = [torso, head, arm(-1, "ArmL"), arm(1, "ArmR"), leg(-1, "LegL"), leg(1, "LegR")]
    return root, b


def build_orc() -> tuple[Node, GlbBuilder]:
    b = GlbBuilder()
    b.tex("orc_skin", "orc_skin", 21)
    b.tex("orc_face", "orc_face", 27)
    b.tex("steel", "steel", 22)
    b.tex("leather", "leather", 23)
    b.tex("fur", "fur", 24)
    b.tex("ivory", "ivory", 25)
    b.tex("wood", "wood", 26)
    b.mat(Material("skin", "orc_skin", 0.05, 0.64))
    b.mat(Material("face", "orc_face", 0.05, 0.64))
    b.mat(Material("armor_steel", "steel", 0.4, 0.6))
    b.mat(Material("leather", "leather", 0.08, 0.74))
    b.mat(Material("fur", "fur", 0.03, 0.88))
    b.mat(Material("ivory", "ivory", 0.08, 0.52))
    b.mat(Material("wood", "wood", 0.04, 0.8))

    torso = Node("Torso", (0, 1.12, 0.04), (0.16, 0, 0))
    chest = loft_y(
        [-0.30, -0.12, 0.08, 0.26, 0.44],
        [0.17, 0.22, 0.34, 0.44, 0.48],
        [0.13, 0.16, 0.19, 0.18, 0.15],
        segs=16,
        zoff=[0.0, 0.015, 0.03, 0.012, -0.02],
        profile=chest_profile,
    )
    torso.prims.append(Prim(chest, "skin"))
    pec_l = loft_y([-0.02, 0.07, 0.15], [0.12, 0.155, 0.11], [0.028, 0.038, 0.024], segs=10, flatten_front=0.15)
    pec_l.transform(rot_z(-0.22) @ rot_x(-0.18), v3(-0.135, 0.15, 0.155))
    pec_r = loft_y([-0.02, 0.07, 0.15], [0.12, 0.155, 0.11], [0.028, 0.038, 0.024], segs=10, flatten_front=0.15)
    pec_r.transform(rot_z(0.22) @ rot_x(-0.18), v3(0.135, 0.15, 0.155))
    torso.prims.append(Prim(pec_l, "skin"))
    torso.prims.append(Prim(pec_r, "skin"))
    strap = cloth_sheet(0.095, 0.58, 3, 8, lambda u, v: 0.016)
    strap.transform(rot_z(0.68), v3(0.0, 0.30, 0.205))
    torso.prims.append(Prim(strap, "leather"))
    strap2 = cloth_sheet(0.09, 0.52, 3, 7, lambda u, v: 0.014)
    strap2.transform(rot_z(-0.62), v3(-0.02, 0.26, 0.200))
    torso.prims.append(Prim(strap2, "leather"))
    belt = loft_y([-0.26, -0.12], [0.26, 0.27], [0.18, 0.185], segs=12)
    torso.prims.append(Prim(belt, "fur"))
    loin = cloth_sheet(0.36, 0.32, 7, 6, lambda u, v: 0.03 + 0.02 * math.sin(u * 7))
    loin.transform(translate=v3(0, -0.16, 0.15))
    torso.prims.append(Prim(loin, "fur"))
    loin_back = cloth_sheet(0.32, 0.28, 6, 5, lambda u, v: -0.02 - 0.01 * v)
    loin_back.transform(translate=v3(0, -0.16, -0.14))
    torso.prims.append(Prim(loin_back, "fur"))

    head = Node("Head", (0, 1.68, 0.12), (0.12, 0, 0))
    head.prims.append(Prim(sculpt_face("orc"), "face"))
    brow = loft_y([0.055, 0.108], [0.168, 0.156], [0.052, 0.042], segs=12)
    brow.transform(translate=v3(0, 0.028, 0.168))
    head.prims.append(Prim(brow, "skin"))
    for sx in (-1, 1):
        ridge = loft_y([0.04, 0.095], [0.052, 0.046], [0.032, 0.026], segs=8)
        ridge.transform(rot_z(sx * -0.42), v3(sx * 0.078, 0.048, 0.172))
        head.prims.append(Prim(ridge, "skin"))
    for sx, rz in ((-1, 0.22), (1, -0.22)):
        tusk = curved_tusk(0.32, 0.042, 1.2)
        tusk.transform(rot_x(0.45) @ rot_z(rz), v3(sx * 0.1, -0.1, 0.15))
        head.prims.append(Prim(tusk, "ivory"))
        e = ear(0.2, 0.05)
        e.transform(rot_z(sx * -0.9) @ rot_y(sx * 0.3), v3(sx * 0.2, 0.05, -0.02))
        head.prims.append(Prim(e, "skin"))

    def arm(side: float, name: str, raised: bool) -> Node:
        rot = (-0.85, 0.2, 0.72) if raised else (0.18, 0, side * -0.12)
        node = Node(name, (side * 0.5, 1.4, 0.06), (-0.95, 0.18, 0.42) if raised else rot)
        node.prims.append(Prim(limb(0.4, 0.13, 0.11, 0.14, 10), "skin"))
        fore = limb(0.36, 0.11, 0.09, 0.12, 10)
        fore.transform(translate=v3(0, -0.4, 0.02))
        node.prims.append(Prim(fore, "skin"))
        bracer = loft_y([-0.7, -0.5], [0.1, 0.11], [0.09, 0.1], segs=10)
        node.prims.append(Prim(bracer, "leather"))
        hand = make_hand(side, 1.55, "skin", "WeaponSocket" if raised else None, curl=1.12 if raised else 0.4)
        hand.translation = (0.0, -0.74, 0.02)
        hand.rotation_euler = (1.20 if raised else 0.25, 0.0, side * 0.06)
        node.children.append(hand)
        if raised:
            socket = hand.children[-1]
            socket.rotation_euler = (0.0, 0.0, 0.0)
            haft = loft_spine([v3(0, 0.42, 0), v3(0, 0.0, 0), v3(0, -0.22, 0)], [(0.030, 0.030), (0.034, 0.034), (0.036, 0.036)], segs=8)
            socket.prims.append(Prim(haft, "wood"))
            axe = battle_axe_head()
            axe.scale(1.12)
            axe.transform(rot_y(-1.22) @ rot_z(-0.06), v3(0.0, 0.32, 0.0))
            socket.prims.append(Prim(axe, "armor_steel"))
        return node

    def leg(side: float, name: str) -> Node:
        node = Node(name, (side * 0.2, 0.92, 0))
        node.prims.append(Prim(limb(0.4, 0.125, 0.105, 0.1, 10), "skin"))
        shin = limb(0.34, 0.105, 0.09, 0.08, 10)
        shin.transform(translate=v3(0, -0.4, 0.01))
        node.prims.append(Prim(shin, "skin"))
        sab = boot(0.24, 0.125, 0.09)
        sab.transform(translate=v3(0, -0.8, 0.03))
        node.prims.append(Prim(sab, "leather"))
        return node

    root = Node("OrcBrute")
    root.children = [torso, head, arm(-1, "ArmL", False), arm(1, "ArmR", True), leg(-1, "LegL"), leg(1, "LegR")]
    return root, b


def build_goblin() -> tuple[Node, GlbBuilder]:
    b = GlbBuilder()
    b.tex("goblin_skin", "goblin_skin", 31)
    b.tex("goblin_face", "goblin_face", 35)
    b.tex("leather", "leather", 32)
    b.tex("cloth", "cloth", 33)
    b.tex("steel", "steel", 34)
    b.mat(Material("skin", "goblin_skin", 0.04, 0.66))
    b.mat(Material("face", "goblin_face", 0.04, 0.66))
    b.mat(Material("leather", "leather", 0.08, 0.76))
    b.mat(Material("cloth", "cloth", 0.04, 0.88, double_sided=True))
    b.mat(Material("armor_steel", "steel", 0.38, 0.58))

    torso = Node("Torso", (0, 0.78, 0.06), (0.22, 0, 0))
    body = loft_y([-0.12, 0.04, 0.18, 0.3], [0.13, 0.16, 0.17, 0.13], [0.10, 0.12, 0.125, 0.10], segs=12)
    torso.prims.append(Prim(body, "skin"))
    tunic = loft_y([-0.10, 0.06, 0.2], [0.16, 0.175, 0.145], [0.125, 0.135, 0.112], segs=12, cap_start=False, cap_end=False)
    torso.prims.append(Prim(tunic, "cloth"))
    harness = cloth_sheet(0.26, 0.22, 4, 4, lambda u, v: 0.016)
    harness.transform(translate=v3(0, 0.16, 0.125))
    torso.prims.append(Prim(harness, "leather"))
    scarf = loft_y([0.22, 0.3], [0.115, 0.128], [0.095, 0.105], segs=10)
    torso.prims.append(Prim(scarf, "cloth"))
    hem = cloth_sheet(0.32, 0.22, 10, 5, lambda u, v: 0.02 + 0.045 * abs(math.sin(u * 13.0)) * v)
    hem.transform(translate=v3(0, -0.02, 0.12))
    torso.prims.append(Prim(hem, "cloth"))
    rag = cloth_sheet(0.13, 0.20, 3, 5, lambda u, v: 0.012 + 0.03 * v)
    rag.transform(rot_z(0.45), v3(-0.13, 0.04, 0.09))
    torso.prims.append(Prim(rag, "cloth"))
    rag_r = cloth_sheet(0.10, 0.16, 3, 4, lambda u, v: 0.01 + 0.025 * v)
    rag_r.transform(rot_z(-0.55), v3(0.12, 0.02, 0.085))
    torso.prims.append(Prim(rag_r, "cloth"))

    head = Node("Head", (0, 1.16, 0.16), (0.08, 0, 0))
    head.prims.append(Prim(sculpt_face("goblin"), "face"))
    brow = loft_y([0.042, 0.086], [0.128, 0.116], [0.036, 0.028], segs=10)
    brow.transform(translate=v3(0, 0.022, 0.132))
    head.prims.append(Prim(brow, "skin"))
    for sx in (-1, 1):
        ridge = loft_y([0.028, 0.072], [0.042, 0.036], [0.026, 0.02], segs=7)
        ridge.transform(rot_z(sx * -0.52), v3(sx * 0.055, 0.038, 0.136))
        head.prims.append(Prim(ridge, "skin"))
    for sx in (-1, 1):
        e = ear(0.5, 0.085)
        e.transform(rot_z(sx * -1.15) @ rot_y(sx * 0.35), v3(sx * 0.14, 0.07, -0.02))
        head.prims.append(Prim(e, "skin"))

    def arm(side: float, name: str, weapon: bool) -> Node:
        rot = (-0.82, 0.12, 0.28) if weapon else (0.45, 0, side * 0.22)
        node = Node(name, (side * 0.26, 0.9, 0.1), rot)
        node.prims.append(Prim(limb(0.26, 0.048, 0.04, 0.06, 8), "skin"))
        fore = limb(0.24, 0.04, 0.036, 0.05, 8)
        fore.transform(translate=v3(0, -0.26, 0.01))
        node.prims.append(Prim(fore, "skin"))
        wrap = loft_y([-0.46, -0.34], [0.044, 0.048], [0.04, 0.044], segs=8)
        node.prims.append(Prim(wrap, "leather"))
        hand = make_hand(side, 0.78, "skin", "WeaponSocket" if weapon else None, curl=1.08 if weapon else 0.42)
        hand.translation = (0.0, -0.50, 0.012)
        hand.rotation_euler = (1.10 if weapon else 0.2, 0.0, side * 0.05)
        node.children.append(hand)
        if weapon:
            socket = hand.children[-1]
            socket.rotation_euler = (0.12, 0.0, 0.0)
            grip = loft_spine([v3(0, 0.06, 0), v3(0, -0.06, 0)], [(0.016, 0.016), (0.018, 0.018)], segs=7)
            socket.prims.append(Prim(grip, "leather"))
            scim = scimitar_blade()
            scim.scale(0.92)
            scim.transform(rot_z(-0.08), v3(0.0, 0.05, 0.0))
            socket.prims.append(Prim(scim, "armor_steel"))
        return node

    def leg(side: float, name: str) -> Node:
        node = Node(name, (side * 0.11, 0.62, 0.02), (0.18, 0, 0))
        node.prims.append(Prim(limb(0.26, 0.052, 0.044, 0.06, 8), "leather"))
        shin = limb(0.22, 0.044, 0.04, 0.05, 8)
        shin.transform(translate=v3(0, -0.26, 0.02))
        node.prims.append(Prim(shin, "leather"))
        sab = boot(0.15, 0.065, 0.048)
        sab.transform(translate=v3(0, -0.5, 0.02))
        node.prims.append(Prim(sab, "leather"))
        return node

    root = Node("GoblinRaider")
    root.children = [torso, head, arm(-1, "ArmL", False), arm(1, "ArmR", True), leg(-1, "LegL"), leg(1, "LegR")]
    return root, b


def build_skeleton() -> tuple[Node, GlbBuilder]:
    b = GlbBuilder()
    b.tex("bone", "bone", 41)
    b.tex("skull", "skull", 42)
    b.tex("hood", "hood", 43)
    b.tex("steel", "steel", 44)
    b.tex("leather", "leather", 45)
    b.mat(Material("bone", "bone", 0.06, 0.54))
    b.mat(Material("skull", "skull", 0.05, 0.52))
    b.mat(Material("hood", "hood", 0.03, 0.9, double_sided=True))
    b.mat(Material("rust", "steel", 0.38, 0.6))
    b.mat(Material("leather", "leather", 0.08, 0.74))
    b.mat(Material("eye", "skull", 0.04, 0.38, emissive=(0.35, 1.15, 1.45)))
    b.mat(Material("ice", "steel", 0.26, 0.52, emissive=(0.22, 0.62, 0.88)))

    torso = Node("Torso", (0, 1.18, 0))
    spine = loft_spine([v3(0, -0.28, -0.02), v3(0, 0.0, -0.03), v3(0, 0.28, -0.02)], [(0.028, 0.028), (0.034, 0.034), (0.030, 0.030)], segs=8)
    torso.prims.append(Prim(spine, "bone"))
    cavity = loft_y([-0.18, 0.22], [0.15, 0.17], [0.07, 0.08], segs=10)
    torso.prims.append(Prim(cavity, "hood"))
    for i in range(6):
        rib = loft_spine(
            [v3(-0.17, 0, 0), v3(-0.12, 0.025, 0.12), v3(0.0, 0.034, 0.16), v3(0.12, 0.025, 0.12), v3(0.17, 0, 0)],
            [(0.016, 0.013)] * 5,
            segs=7,
        )
        rib.transform(translate=v3(0, 0.2 - i * 0.068, 0.02))
        torso.prims.append(Prim(rib, "bone"))
    pelvis = loft_y([-0.38, -0.30, -0.24], [0.12, 0.16, 0.15], [0.08, 0.11, 0.10], segs=10)
    torso.prims.append(Prim(pelvis, "bone"))
    hip_l = uv_sphere(0.038, 0.034, 0.034, 8, 6)
    hip_l.transform(translate=v3(-0.11, -0.30, 0.0))
    hip_r = uv_sphere(0.038, 0.034, 0.034, 8, 6)
    hip_r.transform(translate=v3(0.11, -0.30, 0.0))
    torso.prims.append(Prim(hip_l, "bone"))
    torso.prims.append(Prim(hip_r, "bone"))
    belt = loft_y([-0.34, -0.28], [0.16, 0.165], [0.11, 0.112], segs=10)
    torso.prims.append(Prim(belt, "rust"))
    mantle = cloth_sheet(0.62, 0.24, 8, 4, lambda u, v: -0.03 - 0.04 * v + 0.015 * math.sin(u * 8))
    mantle.transform(translate=v3(0, 0.32, -0.08))
    torso.prims.append(Prim(mantle, "hood"))
    cape = wrapped_cape(0.78, 1.16, 14, 16)
    cape.transform(translate=v3(0, 0.3, -0.1))
    torso.prims.append(Prim(cape, "hood"))
    for sx in (-1.0, 1.0):
        pad = fitted_pauldron(0.78)
        pad.transform(rot_z(sx * -0.4), v3(sx * 0.24, 0.28, 0.0))
        torso.prims.append(Prim(pad, "rust"))

    head = Node("Head", (0, 1.62, 0.02))
    head.prims.append(Prim(sculpt_face("skeleton"), "skull"))
    jaw = loft_y([-0.172, -0.118, -0.078], [0.052, 0.078, 0.086], [0.046, 0.062, 0.068], segs=10)
    jaw.transform(translate=v3(0, -0.018, 0.036))
    head.prims.append(Prim(jaw, "bone"))
    cavity = loft_y([-0.118, -0.098], [0.034, 0.038], [0.01, 0.012], segs=8)
    cavity.transform(translate=v3(0, -0.006, 0.078))
    head.prims.append(Prim(cavity, "hood"))
    for x in (-0.036, -0.018, 0.0, 0.018, 0.036):
        upper = loft_y([-0.108, -0.086], [0.006, 0.007], [0.006, 0.007], segs=6)
        upper.transform(translate=v3(x, 0.0, 0.086))
        head.prims.append(Prim(upper, "bone"))
        lower = loft_y([-0.142, -0.118], [0.006, 0.007], [0.006, 0.007], segs=6)
        lower.transform(translate=v3(x, 0.0, 0.084))
        head.prims.append(Prim(lower, "bone"))
    nose = loft_y([-0.018, 0.016], [0.014, 0.018], [0.01, 0.012], segs=6)
    nose.transform(translate=v3(0, 0.002, 0.078))
    head.prims.append(Prim(nose, "hood"))
    for sx in (-1, 1):
        socket = uv_sphere(0.030, 0.024, 0.018, 8, 6)
        socket.transform(translate=v3(sx * 0.040, 0.038, 0.062))
        head.prims.append(Prim(socket, "hood"))
        eye = uv_sphere(0.011, 0.011, 0.008, 8, 6)
        eye.transform(translate=v3(sx * 0.040, 0.038, 0.078))
        head.prims.append(Prim(eye, "eye"))
    hood = reaper_cowl()
    hood.transform(translate=v3(0, 0.02, -0.03))
    head.prims.append(Prim(hood, "hood"))

    def arm(side: float, name: str, weapon: bool) -> Node:
        node = Node(name, (side * 0.26, 1.4, 0.02), (-0.62 if weapon else 0.08, 0.08 if weapon else 0, side * -0.28 if weapon else 0))
        node.prims.append(Prim(bone_limb(0.32, 0.034, 0.026, 8), "bone"))
        fore = bone_limb(0.30, 0.026, 0.022, 8)
        fore.transform(translate=v3(0, -0.32, 0))
        node.prims.append(Prim(fore, "bone"))
        hand = make_hand(side, 0.92, "bone", "WeaponSocket" if weapon else None, claw=True, curl=1.18 if weapon else 0.45)
        hand.translation = (0.0, -0.62, 0.01)
        hand.rotation_euler = (1.00 if weapon else 0.18, 0.0, side * 0.05)
        node.children.append(hand)
        if weapon:
            socket = hand.children[-1]
            socket.rotation_euler = (0.08, 0.0, 0.0)
            grip = loft_spine([v3(0, 0.05, 0), v3(0, -0.08, 0)], [(0.020, 0.020), (0.022, 0.022)], segs=7)
            socket.prims.append(Prim(grip, "leather"))
            guard = loft_y([0.0, 0.024], [0.08, 0.08], [0.016, 0.016], segs=8)
            guard.transform(translate=v3(0, 0.05, 0))
            socket.prims.append(Prim(guard, "rust"))
            blade = sword_blade(0.74, 0.042)
            blade.transform(translate=v3(0, 0.06, 0))
            socket.prims.append(Prim(blade, "ice"))
        return node

    def leg(side: float, name: str) -> Node:
        node = Node(name, (side * 0.11, 0.92, 0))
        node.prims.append(Prim(bone_limb(0.40, 0.036, 0.030, 8), "bone"))
        shin = bone_limb(0.38, 0.028, 0.024, 8)
        shin.transform(translate=v3(0, -0.40, 0))
        node.prims.append(Prim(shin, "bone"))
        greave = loft_y([-0.78, -0.5], [0.05, 0.055], [0.046, 0.05], segs=8)
        node.prims.append(Prim(greave, "rust"))
        sab = boot(0.15, 0.065, 0.048)
        sab.transform(translate=v3(0, -0.86, 0.02))
        node.prims.append(Prim(sab, "rust"))
        return node

    root = Node("SkeletonKnight")
    root.children = [torso, head, arm(-1, "ArmL", False), arm(1, "ArmR", True), leg(-1, "LegL"), leg(1, "LegR")]
    return root, b


def build_builder() -> tuple[Node, GlbBuilder]:
    b = GlbBuilder()
    b.tex("builder_skin", "builder_skin", 51)
    b.tex("builder_face", "builder_face", 52)
    b.tex("builder_beard", "builder_beard", 53)
    b.tex("leather", "leather", 54)
    b.tex("tunic", "tunic", 55)
    b.tex("steel", "steel", 56)
    b.tex("wood", "wood", 57)
    b.mat(Material("skin", "builder_skin", 0.04, 0.68))
    b.mat(Material("face", "builder_face", 0.04, 0.68))
    b.mat(Material("beard", "builder_beard", 0.02, 0.9))
    b.mat(Material("leather", "leather", 0.08, 0.74))
    b.mat(Material("tunic", "tunic", 0.05, 0.8))
    b.mat(Material("armor_steel", "steel", 0.4, 0.58))
    b.mat(Material("wood", "wood", 0.04, 0.8))

    torso = Node("Torso", (0, 0.92, 0))
    body = loft_y([0.0, 0.16, 0.34, 0.5], [0.2, 0.24, 0.25, 0.2], [0.15, 0.17, 0.17, 0.14], segs=14)
    torso.prims.append(Prim(body, "tunic"))
    apron = cloth_sheet(0.34, 0.52, 6, 8, lambda u, v: 0.02 + 0.012 * math.sin(u * 5))
    apron.transform(translate=v3(0, 0.34, 0.16))
    torso.prims.append(Prim(apron, "leather"))
    belt = loft_y([0.02, 0.08], [0.23, 0.23], [0.16, 0.16], segs=12)
    torso.prims.append(Prim(belt, "leather"))

    head = Node("Head", (0, 1.52, 0.02))
    head.prims.append(Prim(sculpt_face("builder"), "face"))
    hair = uv_sphere(0.152, 0.09, 0.148, 12, 8)
    hair.transform(translate=v3(0, 0.07, -0.01))
    head.prims.append(Prim(hair, "beard"))
    mass = beard_mass()
    mass.transform(translate=v3(0.0, -0.07, 0.1))
    head.prims.append(Prim(mass, "beard"))
    for x in (-0.05, 0.0, 0.05):
        clump = beard_clump(0.18, 0.032)
        clump.transform(translate=v3(x, -0.04, 0.1))
        head.prims.append(Prim(clump, "beard"))
    for sx in (-1, 1):
        braid = beard_clump(0.22, 0.024)
        braid.transform(rot_z(sx * 0.35), v3(sx * 0.1, -0.02, 0.02))
        head.prims.append(Prim(braid, "beard"))
        brow = uv_sphere(0.036, 0.012, 0.012, 8, 6)
        brow.transform(translate=v3(sx * 0.045, 0.048, 0.12))
        head.prims.append(Prim(brow, "beard"))

    def arm(side: float, name: str) -> Node:
        node = Node(name, (side * 0.28, 1.34, 0.02), (-0.48 if side > 0 else 0.05, 0.06 if side > 0 else 0, side * -0.22))
        node.prims.append(Prim(limb(0.28, 0.07, 0.06, 0.08, 9), "tunic"))
        fore = limb(0.26, 0.055, 0.048, 0.06, 9)
        fore.transform(translate=v3(0, -0.28, 0.01))
        node.prims.append(Prim(fore, "skin"))
        hand = make_hand(side, 1.05, "skin", "WeaponSocket" if side > 0 else None, curl=1.08 if side > 0 else 0.38)
        hand.translation = (0.0, -0.54, 0.012)
        hand.rotation_euler = (1.05 if side > 0 else 0.2, 0.0, side * 0.05)
        node.children.append(hand)
        if side > 0:
            socket = hand.children[-1]
            socket.rotation_euler = (0.0, 0.0, 0.0)
            haft = loft_spine([v3(0, 0.18, 0), v3(0, 0.0, 0), v3(0, -0.14, 0)], [(0.020, 0.020), (0.022, 0.022), (0.022, 0.022)], segs=7)
            socket.prims.append(Prim(haft, "wood"))
            head_m = loft_y([-0.04, 0.04], [0.07, 0.07], [0.045, 0.045], segs=8)
            head_m.transform(translate=v3(0, 0.18, 0))
            socket.prims.append(Prim(head_m, "armor_steel"))
        return node

    def leg(side: float, name: str) -> Node:
        node = Node(name, (side * 0.12, 0.9, 0))
        node.prims.append(Prim(limb(0.4, 0.085, 0.072, 0.06, 9), "leather"))
        sab = boot(0.22, 0.09, 0.07)
        sab.transform(translate=v3(0, -0.42, 0.02))
        node.prims.append(Prim(sab, "leather"))
        return node

    root = Node("BuilderNpc")
    root.children = [torso, head, arm(-1, "ArmL"), arm(1, "ArmR"), leg(-1, "LegL"), leg(1, "LegR")]
    return root, b


def build_potion_seller() -> tuple[Node, GlbBuilder]:
    b = GlbBuilder()
    b.tex("apothecary_face", "apothecary_face", 61)
    b.tex("builder_skin", "builder_skin", 62)
    b.tex("robe", "robe", 63)
    b.tex("leather", "leather", 64)
    b.tex("brass", "brass", 65)
    b.tex("visor", "visor", 66)
    b.mat(Material("face", "apothecary_face", 0.04, 0.68))
    b.mat(Material("skin", "builder_skin", 0.04, 0.68))
    b.mat(Material("robe", "robe", 0.04, 0.86))
    b.mat(Material("leather", "leather", 0.08, 0.74))
    b.mat(Material("brass", "brass", 0.42, 0.52))
    b.mat(Material("visor", "visor", 0.06, 0.4))

    torso = Node("Torso", (0, 0.86, 0))
    robe = loft_y([-0.28, -0.04, 0.22, 0.42], [0.24, 0.22, 0.2, 0.16], [0.18, 0.16, 0.15, 0.13], segs=14)
    torso.prims.append(Prim(robe, "robe"))
    belt = loft_y([0.0, 0.06], [0.21, 0.21], [0.155, 0.155], segs=12)
    torso.prims.append(Prim(belt, "leather"))
    for x in (-0.1, 0.0, 0.1):
        vial = loft_y([0.0, 0.08], [0.028, 0.024], [0.024, 0.022], segs=8)
        vial.transform(translate=v3(x, -0.02, 0.16))
        torso.prims.append(Prim(vial, "brass"))

    head = Node("Head", (0, 1.42, 0.02))
    head.prims.append(Prim(sculpt_face("apothecary"), "face"))
    hood = loft_y([-0.02, 0.1, 0.22, 0.32], [0.17, 0.175, 0.12, 0.03], [0.17, 0.18, 0.14, 0.04], segs=12)
    hood.transform(translate=v3(0, 0.02, -0.03))
    head.prims.append(Prim(hood, "robe"))
    cowl = loft_y([-0.08, 0.06], [0.175, 0.16], [0.12, 0.1], segs=12, cap_start=False, cap_end=False)
    cowl.transform(translate=v3(0, 0.0, -0.04))
    head.prims.append(Prim(cowl, "robe"))
    lining = loft_y([0.04, 0.12], [0.12, 0.125], [0.04, 0.04], segs=10, cap_start=False, cap_end=False)
    lining.transform(translate=v3(0, 0.02, 0.1))
    head.prims.append(Prim(lining, "leather"))
    for sx in (-1, 1):
        lens = loft_y([-0.012, 0.012], [0.028, 0.028], [0.008, 0.008], segs=10)
        lens.transform(translate=v3(sx * 0.042, 0.02, 0.14))
        head.prims.append(Prim(lens, "visor"))
        rim = loft_y([-0.016, 0.016], [0.032, 0.032], [0.006, 0.006], segs=10, cap_start=False, cap_end=False)
        rim.transform(translate=v3(sx * 0.042, 0.02, 0.142))
        head.prims.append(Prim(rim, "brass"))
    bridge = loft_y([-0.006, 0.006], [0.018, 0.018], [0.006, 0.006], segs=6)
    bridge.transform(translate=v3(0, 0.02, 0.145))
    head.prims.append(Prim(bridge, "brass"))

    def arm(side: float, name: str) -> Node:
        node = Node(name, (side * 0.24, 1.22, 0.02), (-0.42 if side > 0 else 0.06, 0.05 if side > 0 else 0, side * -0.18))
        node.prims.append(Prim(limb(0.26, 0.06, 0.05, 0.05, 9), "robe"))
        hand = make_hand(side, 0.88, "skin", "PotionSocket" if side > 0 else None, curl=1.02 if side > 0 else 0.36)
        hand.translation = (0.0, -0.28, 0.01)
        hand.rotation_euler = (0.4 if side > 0 else 0.15, 0.0, 0.0)
        node.children.append(hand)
        if side > 0:
            hand.children.append(Node("WeaponSocket", (0.0, -0.032, 0.01)))
        return node

    def leg(side: float, name: str) -> Node:
        node = Node(name, (side * 0.1, 0.78, 0))
        node.prims.append(Prim(limb(0.34, 0.07, 0.06, 0.04, 8), "robe"))
        sab = boot(0.18, 0.075, 0.055)
        sab.transform(translate=v3(0, -0.36, 0.02))
        node.prims.append(Prim(sab, "leather"))
        return node

    root = Node("PotionSeller")
    root.children = [torso, head, arm(-1, "ArmL"), arm(1, "ArmR"), leg(-1, "LegL"), leg(1, "LegR")]
    return root, b


def build_ice_skeleton() -> tuple[Node, GlbBuilder]:
    b = GlbBuilder()
    b.tex("ice", "ice", 71)
    b.tex("skull", "skull", 72)
    b.tex("hood", "hood", 73)
    b.tex("steel", "steel", 74)
    b.tex("leather", "leather", 75)
    b.mat(Material("ice_crystal", "ice", 0.12, 0.32, emissive=(0.06, 0.20, 0.32), opacity=0.88, alpha_mode="BLEND", double_sided=True))
    b.mat(Material("ice_skull", "ice", 0.10, 0.30, emissive=(0.05, 0.18, 0.28), opacity=0.90, alpha_mode="BLEND"))
    b.mat(Material("hood", "hood", 0.03, 0.9, double_sided=True))
    b.mat(Material("leather", "leather", 0.08, 0.74))
    b.mat(Material("eye", "skull", 0.04, 0.32, emissive=(0.28, 0.92, 1.25)))
    b.mat(Material("ice_blade", "ice", 0.18, 0.28, emissive=(0.16, 0.48, 0.72), opacity=0.92, alpha_mode="BLEND"))

    torso = Node("Torso", (0, 1.18, 0))
    spine = loft_spine(
        [v3(0, -0.28, -0.02), v3(0, 0.0, -0.03), v3(0, 0.28, -0.02)],
        [(0.030, 0.026), (0.036, 0.030), (0.032, 0.028)],
        segs=6,
    )
    torso.prims.append(Prim(spine, "ice_crystal"))
    cavity = loft_y([-0.18, 0.22], [0.15, 0.17], [0.07, 0.08], segs=8)
    torso.prims.append(Prim(cavity, "hood"))
    for i in range(6):
        rib = loft_spine(
            [v3(-0.17, 0, 0), v3(-0.12, 0.025, 0.12), v3(0.0, 0.034, 0.16), v3(0.12, 0.025, 0.12), v3(0.17, 0, 0)],
            [(0.018, 0.012)] * 5,
            segs=5,
        )
        rib.transform(translate=v3(0, 0.2 - i * 0.068, 0.02))
        torso.prims.append(Prim(rib, "ice_crystal"))
    pelvis = loft_y([-0.38, -0.30, -0.24], [0.12, 0.16, 0.15], [0.08, 0.11, 0.10], segs=6)
    torso.prims.append(Prim(pelvis, "ice_crystal"))
    for sx in (-1.0, 1.0):
        spike = crystal_shard(0.30, 0.048, 5)
        spike.transform(rot_z(sx * -0.85) @ rot_x(-0.25), v3(sx * 0.22, 0.28, -0.02))
        torso.prims.append(Prim(spike, "ice_crystal"))
        spike2 = crystal_shard(0.22, 0.034, 5)
        spike2.transform(rot_z(sx * -1.15) @ rot_y(sx * 0.4), v3(sx * 0.18, 0.18, -0.08))
        torso.prims.append(Prim(spike2, "ice_crystal"))
        spike3 = crystal_shard(0.16, 0.026, 5)
        spike3.transform(rot_z(sx * -0.55) @ rot_x(0.2), v3(sx * 0.24, 0.12, 0.04))
        torso.prims.append(Prim(spike3, "ice_crystal"))
    back_spike = crystal_shard(0.36, 0.040, 5)
    back_spike.transform(rot_x(-0.55), v3(0.0, 0.24, -0.10))
    torso.prims.append(Prim(back_spike, "ice_crystal"))

    head = Node("Head", (0, 1.62, 0.02))
    skull = sculpt_face("skeleton")
    head.prims.append(Prim(skull, "ice_skull"))
    jaw = loft_y([-0.172, -0.118, -0.078], [0.052, 0.078, 0.086], [0.046, 0.062, 0.068], segs=8)
    jaw.transform(translate=v3(0, -0.018, 0.036))
    head.prims.append(Prim(jaw, "ice_crystal"))
    for x in (-0.036, -0.018, 0.0, 0.018, 0.036):
        upper = loft_y([-0.108, -0.086], [0.006, 0.007], [0.006, 0.007], segs=5)
        upper.transform(translate=v3(x, 0.0, 0.086))
        head.prims.append(Prim(upper, "ice_crystal"))
        lower = loft_y([-0.142, -0.118], [0.006, 0.007], [0.006, 0.007], segs=5)
        lower.transform(translate=v3(x, 0.0, 0.084))
        head.prims.append(Prim(lower, "ice_crystal"))
    for sx in (-1, 1):
        socket = uv_sphere(0.030, 0.024, 0.018, 8, 6)
        socket.transform(translate=v3(sx * 0.040, 0.038, 0.062))
        head.prims.append(Prim(socket, "hood"))
        eye = uv_sphere(0.011, 0.011, 0.008, 8, 6)
        eye.transform(translate=v3(sx * 0.040, 0.038, 0.078))
        head.prims.append(Prim(eye, "eye"))
        crown = crystal_shard(0.26, 0.032, 5)
        crown.transform(rot_z(sx * 0.42) @ rot_x(-0.15), v3(sx * 0.06, 0.13, -0.02))
        head.prims.append(Prim(crown, "ice_crystal"))
    crown_c = crystal_shard(0.34, 0.036, 5)
    crown_c.transform(rot_x(-0.12), v3(0.0, 0.15, -0.03))
    head.prims.append(Prim(crown_c, "ice_crystal"))

    def arm(side: float, name: str, weapon: bool) -> Node:
        node = Node(name, (side * 0.26, 1.4, 0.02), (-0.48 if weapon else 0.10, 0.04 if weapon else 0, side * -0.14 if weapon else 0))
        node.prims.append(Prim(bone_limb(0.32, 0.034, 0.026, 5), "ice_crystal"))
        fore = bone_limb(0.30, 0.026, 0.022, 5)
        fore.transform(translate=v3(0, -0.32, 0))
        node.prims.append(Prim(fore, "ice_crystal"))
        shard = crystal_shard(0.14, 0.022, 5)
        shard.transform(rot_z(side * -0.7), v3(side * 0.03, -0.08, -0.02))
        node.prims.append(Prim(shard, "ice_crystal"))
        hand = make_hand(side, 0.94, "ice_crystal", "WeaponSocket" if weapon else None, claw=True, curl=1.18 if weapon else 0.45)
        hand.translation = (0.0, -0.62, 0.01)
        hand.rotation_euler = (0.82 if weapon else 0.16, 0.0, side * 0.05)
        node.children.append(hand)
        if weapon:
            socket = hand.children[-1]
            socket.rotation_euler = (0.10, 0.0, 0.0)
            grip = loft_spine([v3(0, 0.05, 0), v3(0, -0.08, 0)], [(0.020, 0.020), (0.022, 0.022)], segs=6)
            socket.prims.append(Prim(grip, "leather"))
            blade = sword_blade(0.72, 0.040)
            blade.transform(translate=v3(0, 0.06, 0))
            socket.prims.append(Prim(blade, "ice_blade"))
        return node

    def leg(side: float, name: str) -> Node:
        node = Node(name, (side * 0.11, 0.92, 0))
        node.prims.append(Prim(bone_limb(0.40, 0.036, 0.030, 6), "ice_crystal"))
        shin = bone_limb(0.38, 0.028, 0.024, 6)
        shin.transform(translate=v3(0, -0.40, 0))
        node.prims.append(Prim(shin, "ice_crystal"))
        foot = crystal_shard(0.12, 0.04, 5)
        foot.transform(rot_x(1.35), v3(0.0, -0.82, 0.04))
        node.prims.append(Prim(foot, "ice_crystal"))
        return node

    root = Node("IceSkeleton")
    root.children = [torso, head, arm(-1, "ArmL", False), arm(1, "ArmR", True), leg(-1, "LegL"), leg(1, "LegR")]
    return root, b


def build_frost_lich() -> tuple[Node, GlbBuilder]:
    b = GlbBuilder()
    b.tex("lich_bone", "lich_bone", 81)
    b.tex("skull", "skull", 82)
    b.tex("indigo_hood", "indigo_hood", 83)
    b.tex("frost_cloth", "frost_cloth", 84)
    b.tex("fur", "fur", 85)
    b.tex("ice", "ice", 86)
    b.tex("wood", "wood", 87)
    b.tex("steel", "steel", 88)
    b.mat(Material("bone", "lich_bone", 0.06, 0.50))
    b.mat(Material("skull", "skull", 0.05, 0.48))
    b.mat(Material("hood", "indigo_hood", 0.03, 0.90, double_sided=True))
    b.mat(Material("robe", "frost_cloth", 0.04, 0.86, double_sided=True))
    b.mat(Material("fur", "fur", 0.03, 0.88))
    b.mat(Material("ice_crystal", "ice", 0.14, 0.30, emissive=(0.14, 0.42, 0.64), opacity=0.90, alpha_mode="BLEND"))
    b.mat(Material("wood", "wood", 0.04, 0.8))
    b.mat(Material("eye", "skull", 0.04, 0.22, emissive=(0.28, 1.15, 1.55)))
    b.mat(Material("steel", "steel", 0.36, 0.56))

    b.mat(Material("rune", "frost_cloth", 0.04, 0.62, emissive=(0.18, 0.55, 0.78)))
    b.mat(Material("silver", "steel", 0.42, 0.54))
    b.mat(Material("phylactery", "ice", 0.12, 0.28, emissive=(0.18, 0.72, 1.05), opacity=0.92, alpha_mode="BLEND"))

    torso = Node("Torso", (0, 1.28, 0))
    robe = loft_y([-0.84, -0.38, 0.06, 0.34, 0.54], [0.36, 0.32, 0.28, 0.30, 0.18], [0.24, 0.21, 0.18, 0.18, 0.12], segs=14)
    torso.prims.append(Prim(robe, "robe"))
    mantle = cloth_sheet(0.78, 0.30, 10, 5, lambda u, v: -0.05 - 0.06 * v + 0.02 * math.sin(u * 8))
    mantle.transform(translate=v3(0, 0.48, -0.05))
    torso.prims.append(Prim(mantle, "fur"))
    collar = loft_y([0.40, 0.52], [0.16, 0.13], [0.12, 0.10], segs=12, cap_start=False, cap_end=False)
    torso.prims.append(Prim(collar, "hood"))
    trim = cloth_sheet(0.46, 0.10, 8, 3, lambda u, v: 0.01)
    trim.transform(translate=v3(0, 0.34, 0.16))
    torso.prims.append(Prim(trim, "rune"))
    hem = cloth_sheet(0.62, 0.46, 12, 8, lambda u, v: 0.03 + 0.07 * abs(math.sin(u * 11.0)) * v)
    hem.transform(translate=v3(0, -0.30, 0.08))
    torso.prims.append(Prim(hem, "robe"))
    ribbon_l = cloth_sheet(0.11, 0.58, 3, 8, lambda u, v: 0.02 + 0.04 * v)
    ribbon_l.transform(rot_z(0.18), v3(-0.16, -0.22, -0.12))
    ribbon_r = cloth_sheet(0.11, 0.54, 3, 8, lambda u, v: 0.02 + 0.035 * v)
    ribbon_r.transform(rot_z(-0.22), v3(0.18, -0.20, -0.10))
    torso.prims.append(Prim(ribbon_l, "hood"))
    torso.prims.append(Prim(ribbon_r, "hood"))
    belt = loft_y([0.00, 0.07], [0.22, 0.22], [0.16, 0.16], segs=10)
    torso.prims.append(Prim(belt, "hood"))
    for i, y in enumerate((0.18, 0.26, 0.34)):
        rib = loft_y([0.0, 0.018], [0.11 - i * 0.008, 0.10 - i * 0.008], [0.03, 0.028], segs=8, cap_start=False, cap_end=False)
        rib.transform(translate=v3(0, y, 0.12))
        torso.prims.append(Prim(rib, "bone"))
    clav_l = loft_spine([v3(-0.02, 0.40, 0.10), v3(-0.12, 0.42, 0.08)], [(0.012, 0.010), (0.010, 0.008)], segs=6)
    clav_r = loft_spine([v3(0.02, 0.40, 0.10), v3(0.12, 0.42, 0.08)], [(0.012, 0.010), (0.010, 0.008)], segs=6)
    torso.prims.append(Prim(clav_l, "bone"))
    torso.prims.append(Prim(clav_r, "bone"))
    gem = uv_sphere(0.038, 0.046, 0.028, 8, 6)
    gem.transform(translate=v3(0.0, 0.28, 0.16))
    torso.prims.append(Prim(gem, "phylactery"))
    chain = loft_spine([v3(-0.08, 0.40, 0.12), v3(0.0, 0.32, 0.16), v3(0.08, 0.40, 0.12)], [(0.006, 0.006), (0.006, 0.006), (0.006, 0.006)], segs=5)
    torso.prims.append(Prim(chain, "silver"))
    for sx in (-1.0, 1.0):
        pad = crystal_shard(0.30, 0.078, 5)
        pad.transform(rot_z(sx * -0.95) @ rot_x(-0.15), v3(sx * 0.28, 0.42, 0.02))
        torso.prims.append(Prim(pad, "ice_crystal"))
        pad2 = crystal_shard(0.22, 0.055, 5)
        pad2.transform(rot_z(sx * -1.25), v3(sx * 0.34, 0.34, -0.02))
        torso.prims.append(Prim(pad2, "ice_crystal"))
        pad3 = crystal_shard(0.18, 0.042, 5)
        pad3.transform(rot_z(sx * -0.55) @ rot_x(0.2), v3(sx * 0.26, 0.46, 0.06))
        torso.prims.append(Prim(pad3, "ice_crystal"))
        rim = loft_y([0.0, 0.04], [0.12, 0.10], [0.09, 0.08], segs=8)
        rim.transform(rot_z(sx * -0.4), v3(sx * 0.26, 0.38, 0.0))
        torso.prims.append(Prim(rim, "silver"))

    head = Node("Head", (0, 1.88, 0.04))
    skull = sculpt_face("skeleton")
    skull.scale(1.32)
    skull.transform(translate=v3(0.0, 0.02, 0.08))
    head.prims.append(Prim(skull, "skull"))
    jaw = loft_y([-0.188, -0.122, -0.072], [0.062, 0.090, 0.098], [0.054, 0.072, 0.076], segs=8)
    jaw.transform(translate=v3(0, -0.03, 0.10))
    head.prims.append(Prim(jaw, "bone"))
    for i, x in enumerate((-0.034, -0.012, 0.012, 0.034)):
        tooth = box(0.014, 0.026, 0.014)
        tooth.transform(translate=v3(x, -0.092, 0.145))
        head.prims.append(Prim(tooth, "bone"))
    for sx in (-1, 1):
        socket = uv_sphere(0.040, 0.032, 0.018, 8, 6)
        socket.transform(translate=v3(sx * 0.050, 0.055, 0.145))
        head.prims.append(Prim(socket, "hood"))
        eye = uv_sphere(0.020, 0.020, 0.014, 8, 6)
        eye.transform(translate=v3(sx * 0.050, 0.055, 0.168))
        head.prims.append(Prim(eye, "eye"))
        cheek = uv_sphere(0.034, 0.026, 0.020, 8, 6)
        cheek.transform(translate=v3(sx * 0.078, -0.005, 0.125))
        head.prims.append(Prim(cheek, "bone"))
    hood_back = cloth_sheet(0.34, 0.36, 8, 7, lambda u, v: -0.08 - 0.04 * v)
    hood_back.transform(translate=v3(0, 0.16, -0.12))
    head.prims.append(Prim(hood_back, "hood"))
    hood_l = cloth_sheet(0.12, 0.34, 3, 7, lambda u, v: 0.02)
    hood_l.transform(rot_y(0.7), v3(-0.14, 0.14, -0.02))
    hood_r = cloth_sheet(0.12, 0.34, 3, 7, lambda u, v: 0.02)
    hood_r.transform(rot_y(-0.7), v3(0.14, 0.14, -0.02))
    head.prims.append(Prim(hood_l, "hood"))
    head.prims.append(Prim(hood_r, "hood"))
    hood_top = loft_y([0.16, 0.28, 0.38], [0.15, 0.11, 0.03], [0.13, 0.10, 0.03], segs=10)
    hood_top.transform(translate=v3(0, 0.08, -0.10))
    head.prims.append(Prim(hood_top, "hood"))
    crown = loft_y([0.18, 0.23], [0.11, 0.10], [0.11, 0.10], segs=8)
    crown.transform(translate=v3(0, 0.02, -0.02))
    head.prims.append(Prim(crown, "silver"))
    for i, ang in enumerate((-0.7, -0.28, 0.0, 0.28, 0.7)):
        spike = crystal_shard(0.22 + (0.08 if i == 2 else 0.0), 0.028, 5)
        spike.transform(rot_z(ang) @ rot_x(-0.18), v3(math.sin(ang) * 0.09, 0.24, math.cos(ang) * 0.01 - 0.04))
        head.prims.append(Prim(spike, "ice_crystal"))

    def arm(side: float, name: str, staff: bool) -> Node:
        node = Node(name, (side * 0.30, 1.62, 0.02), (-0.42 if staff else -0.85, 0.10 if staff else -0.18, side * -0.22))
        sleeve = loft_y([-0.36, -0.08, 0.02], [0.07, 0.09, 0.08], [0.06, 0.08, 0.07], segs=8)
        node.prims.append(Prim(sleeve, "robe"))
        node.prims.append(Prim(bone_limb(0.34, 0.030, 0.024, 7), "bone"))
        cuff = cloth_sheet(0.16, 0.18, 4, 4, lambda u, v: 0.02 + 0.03 * v)
        cuff.transform(translate=v3(0, -0.28, 0.02))
        node.prims.append(Prim(cuff, "hood"))
        fore = bone_limb(0.32, 0.024, 0.020, 7)
        fore.transform(translate=v3(0, -0.34, 0))
        node.prims.append(Prim(fore, "bone"))
        hand = make_hand(side, 0.96, "bone", "WeaponSocket" if staff else None, claw=True, curl=1.22 if staff else 0.12)
        hand.translation = (0.0, -0.66, 0.01)
        hand.rotation_euler = (0.82 if staff else 0.35, 0.0, side * 0.08)
        node.children.append(hand)
        if not staff:
            mist = uv_sphere(0.045, 0.045, 0.045, 8, 6)
            mist.transform(translate=v3(0.0, -0.72, 0.06))
            node.prims.append(Prim(mist, "phylactery"))
        if staff:
            socket = hand.children[-1]
            socket.rotation_euler = (0.0, 0.0, 0.0)
            haft = loft_spine(
                [v3(0, 1.18, 0), v3(0.02, 0.42, 0.03), v3(0, -0.22, 0), v3(-0.02, -0.82, -0.02)],
                [(0.026, 0.026), (0.034, 0.032), (0.032, 0.030), (0.022, 0.022)],
                segs=7,
            )
            socket.prims.append(Prim(haft, "wood"))
            for ang in (-0.7, 0.0, 0.7):
                prong = crystal_shard(0.16, 0.016, 5)
                prong.transform(rot_z(ang), v3(math.sin(ang) * 0.05, 1.16, math.cos(ang) * 0.02))
                socket.prims.append(Prim(prong, "silver"))
            crown_s = loft_y([0.0, 0.08], [0.06, 0.05], [0.06, 0.05], segs=7)
            crown_s.transform(translate=v3(0, 1.12, 0))
            socket.prims.append(Prim(crown_s, "silver"))
            orb_node = Node("LichOrb", (0.0, 1.30, 0.0))
            orb = uv_sphere(0.11, 0.13, 0.11, 8, 6)
            orb_node.prims.append(Prim(orb, "phylactery"))
            facet = crystal_shard(0.20, 0.055, 6)
            orb_node.prims.append(Prim(facet, "ice_crystal"))
            socket.children.append(orb_node)
        return node

    def hem_leg(side: float, name: str) -> Node:
        node = Node(name, (side * 0.10, 0.72, 0))
        robe_leg = loft_y([-0.42, -0.08], [0.08, 0.10], [0.07, 0.09], segs=8)
        node.prims.append(Prim(robe_leg, "robe"))
        return node

    root = Node("FrostLich")
    root.children = [torso, head, arm(-1, "ArmL", False), arm(1, "ArmR", True), hem_leg(-1, "LegL"), hem_leg(1, "LegR")]
    return root, b


def build_nordic_draugr() -> tuple[Node, GlbBuilder]:
    b = GlbBuilder()
    b.tex("draugr_skin", "draugr_skin", 91)
    b.tex("draugr_face", "draugr_face", 92)
    b.tex("steel", "steel", 93)
    b.tex("bronze", "bronze", 94)
    b.tex("leather", "leather", 95)
    b.tex("fur", "fur", 96)
    b.tex("wood", "wood", 97)
    b.tex("hood", "hood", 98)
    b.mat(Material("skin", "draugr_skin", 0.05, 0.70))
    b.mat(Material("face", "draugr_face", 0.05, 0.68))
    b.mat(Material("iron", "steel", 0.40, 0.58))
    b.mat(Material("bronze", "bronze", 0.42, 0.54))
    b.mat(Material("leather", "leather", 0.08, 0.76))
    b.mat(Material("fur", "fur", 0.03, 0.90))
    b.mat(Material("wood", "wood", 0.04, 0.8))
    b.mat(Material("eye", "draugr_face", 0.04, 0.30, emissive=(0.42, 0.78, 0.95)))
    b.mat(Material("cavity", "hood", 0.03, 0.92))

    torso = Node("Torso", (0, 1.08, 0.04), (0.18, 0, 0))
    body = loft_y([-0.22, 0.02, 0.24, 0.44], [0.20, 0.26, 0.30, 0.26], [0.15, 0.18, 0.18, 0.15], segs=12)
    torso.prims.append(Prim(body, "skin"))
    for i, y in enumerate((0.08, 0.18, 0.28, 0.38)):
        scale_row = loft_y([0.0, 0.055], [0.27 - i * 0.008, 0.26 - i * 0.008], [0.17, 0.16], segs=12, cap_start=False, cap_end=False)
        scale_row.transform(translate=v3(0, y, 0.01))
        torso.prims.append(Prim(scale_row, "bronze" if i % 2 == 0 else "iron"))
    belt = loft_y([-0.18, -0.08], [0.26, 0.27], [0.18, 0.185], segs=12)
    torso.prims.append(Prim(belt, "leather"))
    buckle = loft_y([-0.16, -0.10], [0.04, 0.04], [0.018, 0.018], segs=8)
    buckle.transform(translate=v3(0, 0, 0.19))
    torso.prims.append(Prim(buckle, "bronze"))
    kilt = cloth_sheet(0.42, 0.38, 8, 7, lambda u, v: 0.03 + 0.025 * math.sin(u * 8))
    kilt.transform(translate=v3(0, -0.10, 0.14))
    torso.prims.append(Prim(kilt, "leather"))
    kilt_back = cloth_sheet(0.36, 0.32, 7, 6, lambda u, v: -0.02 - 0.015 * v)
    kilt_back.transform(translate=v3(0, -0.10, -0.13))
    torso.prims.append(Prim(kilt_back, "leather"))
    mantle = cloth_sheet(0.70, 0.26, 10, 4, lambda u, v: -0.03 - 0.04 * v)
    mantle.transform(translate=v3(0, 0.42, -0.04))
    torso.prims.append(Prim(mantle, "fur"))
    for sx in (-1.0, 1.0):
        pad = fitted_pauldron(0.95)
        pad.transform(rot_z(sx * -0.42), v3(sx * 0.26, 0.36, 0.0))
        torso.prims.append(Prim(pad, "fur"))

    head = Node("Head", (0, 1.62, 0.10), (0.10, 0, 0))
    face = sculpt_face("draugr")
    head.prims.append(Prim(face, "face"))
    jaw = loft_y([-0.16, -0.08, -0.02], [0.08, 0.11, 0.12], [0.07, 0.09, 0.09], segs=10)
    jaw.transform(translate=v3(0, -0.02, 0.06))
    head.prims.append(Prim(jaw, "skin"))
    for sx in (-1, 1):
        slit = uv_sphere(0.028, 0.012, 0.012, 8, 6)
        slit.transform(translate=v3(sx * 0.055, 0.04, 0.16))
        head.prims.append(Prim(slit, "eye"))
    helm = loft_y([-0.02, 0.08, 0.16, 0.22], [0.15, 0.16, 0.13, 0.05], [0.15, 0.155, 0.12, 0.04], segs=10)
    helm.transform(translate=v3(0, 0.04, -0.01))
    head.prims.append(Prim(helm, "iron"))
    nasal = box(0.028, 0.12, 0.03)
    nasal.transform(translate=v3(0.0, 0.02, 0.16))
    head.prims.append(Prim(nasal, "bronze"))
    brow = loft_y([0.06, 0.09], [0.16, 0.15], [0.04, 0.03], segs=8)
    brow.transform(translate=v3(0, 0.02, 0.14))
    head.prims.append(Prim(brow, "bronze"))
    for sx, rz in ((-1, 0.55), (1, -0.55)):
        horn = curved_tusk(0.42, 0.044, 1.12)
        horn.transform(rot_z(rz) @ rot_x(-0.18), v3(sx * 0.13, 0.15, -0.02))
        head.prims.append(Prim(horn, "bronze"))

    def arm(side: float, name: str, weapon: bool) -> Node:
        node = Node(name, (side * 0.36, 1.38, 0.06), (-1.02 if weapon else 0.16, 0.16 if weapon else 0, side * -0.10))
        node.prims.append(Prim(limb(0.34, 0.09, 0.078, 0.08, 9), "skin"))
        fore = limb(0.32, 0.076, 0.064, 0.06, 9)
        fore.transform(translate=v3(0, -0.34, 0.01))
        node.prims.append(Prim(fore, "skin"))
        bracer = loft_y([-0.64, -0.46], [0.078, 0.084], [0.070, 0.076], segs=8)
        node.prims.append(Prim(bracer, "iron"))
        hand = make_hand(side, 1.28, "skin", "WeaponSocket" if weapon else None, curl=1.18 if weapon else 0.4)
        hand.translation = (0.0, -0.66, 0.012)
        hand.rotation_euler = (1.38 if weapon else 0.22, 0.0, side * 0.06)
        node.children.append(hand)
        if weapon:
            socket = hand.children[-1]
            socket.rotation_euler = (0.06, 0.0, 0.0)
            haft = loft_spine([v3(0, 0.34, 0), v3(0, 0.0, 0), v3(0, -0.28, 0)], [(0.028, 0.028), (0.032, 0.032), (0.034, 0.034)], segs=7)
            socket.prims.append(Prim(haft, "wood"))
            axe = battle_axe_head()
            axe.scale(0.78)
            axe.transform(rot_y(-1.22) @ rot_z(-0.04), v3(0.0, 0.28, 0.0))
            socket.prims.append(Prim(axe, "bronze"))
        return node

    def leg(side: float, name: str) -> Node:
        node = Node(name, (side * 0.14, 0.92, 0))
        node.prims.append(Prim(limb(0.38, 0.09, 0.076, 0.06, 9), "leather"))
        shin = limb(0.34, 0.074, 0.064, 0.05, 9)
        shin.transform(translate=v3(0, -0.38, 0.01))
        node.prims.append(Prim(shin, "leather"))
        greave = loft_y([-0.74, -0.48], [0.078, 0.084], [0.070, 0.076], segs=8)
        node.prims.append(Prim(greave, "iron"))
        sab = boot(0.22, 0.09, 0.07)
        sab.transform(translate=v3(0, -0.80, 0.02))
        node.prims.append(Prim(sab, "leather"))
        return node

    root = Node("NordicDraugr")
    root.children = [torso, head, arm(-1, "ArmL", False), arm(1, "ArmR", True), leg(-1, "LegL"), leg(1, "LegR")]
    return root, b


BLENDER_AUTHORED = {"knight.glb", "frost_lich.glb", "goblin_raider.glb", "nordic_draugr.glb", "ogre.glb"}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    overwrite_blender = "--overwrite-blender" in __import__("sys").argv
    jobs = [
        ("knight.glb", build_knight(True)),
        ("knight_tunic.glb", build_knight(False)),
        ("gnome_merchant.glb", build_gnome()),
        ("orc_brute.glb", build_orc()),
        ("goblin_raider.glb", build_goblin()),
        ("skeleton_knight.glb", build_skeleton()),
        ("ice_skeleton.glb", build_ice_skeleton()),
        ("frost_lich.glb", build_frost_lich()),
        ("nordic_draugr.glb", build_nordic_draugr()),
        ("builder_npc.glb", build_builder()),
        ("potion_seller.glb", build_potion_seller()),
    ]
    for name, (root, builder) in jobs:
        dest = OUT / name
        if name in BLENDER_AUTHORED and dest.exists() and not overwrite_blender:
            print(f"skip {name}: Blender-authored model (pass --overwrite-blender to replace)")
            continue
        builder.write(root, dest)


if __name__ == "__main__":
    main()
