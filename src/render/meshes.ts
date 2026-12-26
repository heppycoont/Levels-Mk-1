import * as THREE from "three";
import { painted, type TextureSet } from "./textures";
import type { Rng } from "../world/rng";
import type { BodyPart, BodyPartId, EnemyArchetype } from "../entities/types";
import { cloneCharacterModel, findNamed, setCharacterHands } from "../game/modelLoader";
import { combinedTint, type KeywordId } from "../keywords/registry";
import type { EnemyRarity } from "../game/rarity";
import { makeOgre, makeSpider, makeThrall } from "./m5meshes";
import { makeBoar, makeEnt, makePlant } from "./m6meshes";

export const CRYPT_PILLAR_H = 3.8;
export const CRYPT_ARCH_R = 3.4;

function mesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = false;
  m.receiveShadow = false;
  return m;
}

function shadowDisc(r = 0.55): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(r, 14),
    new THREE.MeshBasicMaterial({ color: 0x05060c, transparent: true, opacity: 0.38, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.03;
  return m;
}

function addLight(
  g: THREE.Group,
  color: number,
  intensity: number,
  dist: number,
  x: number,
  y: number,
  z: number,
): THREE.PointLight {
  const light = new THREE.PointLight(color, intensity, dist, 2);
  light.position.set(x, y, z);
  g.add(light);
  g.userData.flicker = light;
  return light;
}

function lathe(points: [number, number][], segs = 8): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    points.map(([x, y]) => new THREE.Vector2(x, y)),
    segs,
  );
}

function flameCard(tex: TextureSet, w: number, h: number): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: tex.flame,
    color: new THREE.Color(1.55, 1.28, 0.95),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    opacity: 0.92,
  });
  const card = mesh(new THREE.PlaneGeometry(w, h), mat);
  card.userData.flame = true;
  return card;
}

export function makeGround(tex: THREE.Texture, crypt: boolean): THREE.Mesh {
  const mat = crypt
    ? painted({ color: 0x8e989c, map: tex, roughness: 0.96, metalness: 0.01, flat: false })
    : painted({
        color: 0xd8d0bc,
        map: tex,
        roughness: 0.97,
        metalness: 0.01,
        flat: false,
      });
  const g = new THREE.Mesh(new THREE.PlaneGeometry(90, 90, 32, 32), mat);
  g.rotation.x = -Math.PI / 2;
  const pos = g.geometry.attributes.position;
  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const h = crypt ? Math.sin(x * 0.22) * 0.025 : Math.sin(x * 0.17) * 0.06 + Math.cos(y * 0.13) * 0.045;
      pos.setZ(i, h);
    }
    pos.needsUpdate = true;
    g.geometry.computeVertexNormals();
  }
  if (!Array.isArray(g.material) && g.material instanceof THREE.MeshStandardMaterial && g.material.map) {
    g.material.map = g.material.map.clone();
    g.material.map.repeat.set(crypt ? 8 : 22, crypt ? 8 : 22);
    g.material.map.needsUpdate = true;
  }
  return g;
}

export function mossHeight(x: number, z: number): number {
  return Math.sin(x * 0.17) * 0.06 + Math.cos(z * 0.13) * 0.045;
}

type PathPoint = { x: number; z: number };

function pathSurfaceY(x: number, z: number, lift = 0.034): number {
  return mossHeight(x, z) + lift;
}

function pushUpTri(
  pos: number[],
  uv: number[],
  idx: number[],
  a: [number, number, number, number, number],
  b: [number, number, number, number, number],
  c: [number, number, number, number, number],
): void {
  const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  const verts = ny >= 0 ? [a, b, c] : [a, c, b];
  const base = pos.length / 3;
  for (const v of verts) {
    pos.push(v[0], v[1], v[2]);
    uv.push(v[3], v[4]);
  }
  idx.push(base, base + 1, base + 2);
}

function samplePolyline(points: PathPoint[], step = 0.38): PathPoint[] {
  const samples: PathPoint[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(2, Math.ceil(dist / step));
    for (let s = 0; s < n; s++) {
      const t = s / n;
      samples.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  const last = points[points.length - 1]!;
  samples.push({ x: last.x, z: last.z });
  return samples;
}

function addRibbon(pos: number[], uv: number[], idx: number[], points: PathPoint[], half: number, lift: number): void {
  const samples = samplePolyline(points);
  const left: [number, number, number, number, number][] = [];
  const right: [number, number, number, number, number][] = [];
  let dist = 0;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i]!;
    const prev = samples[Math.max(0, i - 1)]!;
    const next = samples[Math.min(samples.length - 1, i + 1)]!;
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    if (i > 0) dist += Math.hypot(p.x - prev.x, p.z - prev.z);
    const lx = p.x + nx * half;
    const lz = p.z + nz * half;
    const rx = p.x - nx * half;
    const rz = p.z - nz * half;
    left.push([lx, pathSurfaceY(lx, lz, lift), lz, 0, dist * 0.38]);
    right.push([rx, pathSurfaceY(rx, rz, lift), rz, 1, dist * 0.38]);
  }
  for (let i = 0; i < samples.length - 1; i++) {
    pushUpTri(pos, uv, idx, left[i]!, right[i]!, left[i + 1]!);
    pushUpTri(pos, uv, idx, right[i]!, right[i + 1]!, left[i + 1]!);
  }
}

function addPlaza(pos: number[], uv: number[], idx: number[], cx: number, cz: number, rx: number, rz: number, lift: number): void {
  const rings = 5;
  const segs = 22;
  const center: [number, number, number, number, number] = [cx, pathSurfaceY(cx, cz, lift), cz, cx * 0.32, cz * 0.32];
  let prevRing: [number, number, number, number, number][] = [];
  for (let r = 1; r <= rings; r++) {
    const t = r / rings;
    const ring: [number, number, number, number, number][] = [];
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const wobble = 1 + Math.sin(a * 3 + cx) * 0.035;
      const x = cx + Math.cos(a) * rx * t * wobble;
      const z = cz + Math.sin(a) * rz * t * wobble;
      ring.push([x, pathSurfaceY(x, z, lift), z, x * 0.32, z * 0.32]);
    }
    if (r === 1) {
      for (let s = 0; s < segs; s++) pushUpTri(pos, uv, idx, center, ring[s]!, ring[(s + 1) % segs]!);
    } else {
      for (let s = 0; s < segs; s++) {
        const n = (s + 1) % segs;
        pushUpTri(pos, uv, idx, prevRing[s]!, ring[s]!, prevRing[n]!);
        pushUpTri(pos, uv, idx, ring[s]!, ring[n]!, prevRing[n]!);
      }
    }
    prevRing = ring;
  }
}

export function makePathStrip(tex: TextureSet): THREE.Group {
  const g = new THREE.Group();
  g.name = "cobble-paths";
  const mat = painted({
    color: 0x7a6a56,
    map: tex.path,
    roughnessMap: tex.roughnessStone,
    roughness: 0.92,
    metalness: 0.02,
    flat: false,
    side: THREE.DoubleSide,
  });
  if (mat.map) {
    mat.map = mat.map.clone();
    mat.map.wrapS = THREE.RepeatWrapping;
    mat.map.wrapT = THREE.RepeatWrapping;
    mat.map.needsUpdate = true;
  }
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  mat.polygonOffsetUnits = -2;

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const routes: PathPoint[][] = [
    [
      { x: 0.05, z: 9.1 },
      { x: -0.15, z: 6.6 },
      { x: 0.05, z: 4.1 },
      { x: 0.0, z: 1.6 },
      { x: 0.05, z: -1.8 },
      { x: 0.0, z: -4.8 },
      { x: 0.0, z: -7.5 },
      { x: 0.0, z: -11.5 },
    ],
    [
      { x: -0.2, z: 3.7 },
      { x: -2.6, z: 3.75 },
      { x: -5.3, z: 3.85 },
    ],
    [
      { x: 0.3, z: 3.55 },
      { x: 2.5, z: 3.55 },
      { x: 4.3, z: 3.6 },
    ],
    [
      { x: -0.4, z: 1.5 },
      { x: -3.6, z: 0.4 },
      { x: -6.4, z: -0.8 },
      { x: -8.3, z: -1.7 },
    ],
    [
      { x: 0.5, z: 1.7 },
      { x: 3.8, z: 1.9 },
      { x: 6.6, z: 2.05 },
      { x: 8.3, z: 2.15 },
    ],
  ];
  for (const route of routes) addRibbon(pos, uv, idx, route, 1.42, 0.034);
  addPlaza(pos, uv, idx, 0.0, 2.3, 2.55, 2.15, 0.038);
  addPlaza(pos, uv, idx, -5.35, 3.85, 2.35, 1.85, 0.04);
  addPlaza(pos, uv, idx, 4.35, 3.6, 2.4, 1.9, 0.04);
  addPlaza(pos, uv, idx, -8.35, -1.65, 2.5, 2.05, 0.04);
  addPlaza(pos, uv, idx, 8.35, 2.15, 2.45, 2.0, 0.04);
  addPlaza(pos, uv, idx, 0.0, -7.45, 2.05, 1.55, 0.038);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const normals = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) normals[i + 1] = 1;
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  const road = new THREE.Mesh(geo, mat);
  road.name = "cobble-road";
  road.renderOrder = 1;
  road.receiveShadow = false;
  g.add(road);

  const edge = painted({ color: 0x8a8070, map: tex.cobble, roughness: 0.88 });
  for (let i = 0; i < routes[0]!.length; i++) {
    const p = routes[0]![i]!;
    for (const side of [-1, 1]) {
      const x = p.x + side * 1.62;
      const z = p.z;
      const stone = mesh(new THREE.DodecahedronGeometry(0.09, 0), edge, x, pathSurfaceY(x, z, 0.02), z);
      stone.scale.set(1.2, 0.45, 0.9);
      stone.rotation.y = i * 0.7;
      g.add(stone);
    }
  }
  return g;
}

function gnarledTrunk(mat: THREE.Material, h: number, rng: Rng): THREE.Group {
  const g = new THREE.Group();
  const segs = 6;
  let x = 0;
  let z = 0;
  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const rTop = 0.14 + (1 - t) * 0.2;
    const rBot = 0.2 + (1 - t) * 0.26;
    const segH = h / segs;
    const piece = mesh(new THREE.CylinderGeometry(rTop, rBot, segH, 7), mat, x, segH / 2 + i * segH, z);
    piece.rotation.z = rng.range(-0.14, 0.14);
    piece.rotation.x = rng.range(-0.1, 0.1);
    g.add(piece);
    x += rng.range(-0.08, 0.08);
    z += rng.range(-0.08, 0.08);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.3;
    const root = mesh(new THREE.CylinderGeometry(0.05, 0.12, 0.7, 5), mat, Math.cos(a) * 0.28, 0.12, Math.sin(a) * 0.28);
    root.rotation.z = Math.cos(a) * 0.9;
    root.rotation.x = Math.sin(a) * 0.9;
    g.add(root);
  }
  return g;
}

function faceCard(map: THREE.Texture, w: number, h: number): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    map,
    transparent: true,
    alphaTest: 0.2,
    roughness: 0.72,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  return mesh(new THREE.PlaneGeometry(w, h), mat);
}

function foliageCard(tex: THREE.Texture, color: number, w: number, h: number, emissive = 0.18): THREE.Mesh {
  const mat = painted({
    color,
    map: tex,
    transparent: true,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    emissive: color,
    emissiveIntensity: emissive,
    roughness: 0.88,
  });
  return mesh(new THREE.PlaneGeometry(w, h), mat);
}

function foliageCrown(
  tex: THREE.Texture,
  color: number,
  h: number,
  rng: Rng,
  count: number,
  spread: number,
  emissive = 0.08,
): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const card = foliageCard(tex, color, rng.range(1.35, 2.05), rng.range(1.15, 1.75), emissive);
    const a = (i / count) * Math.PI * 2 + rng.range(-0.18, 0.18);
    const layer = i % 3;
    const r = spread * (0.18 + layer * 0.28) + rng.range(-0.08, 0.12);
    card.position.set(Math.cos(a) * r, h + 0.15 + layer * 0.28 + rng.range(-0.12, 0.22), Math.sin(a) * r);
    card.rotation.y = a + rng.range(-0.35, 0.35);
    card.rotation.z = rng.range(-0.22, 0.22);
    card.rotation.x = rng.range(-0.12, 0.18);
    g.add(card);
  }
  for (let i = 0; i < 6; i++) {
    const card = foliageCard(tex, color, spread * 0.95, spread * 0.8, emissive);
    const a = (i / 6) * Math.PI * 2 + 0.4;
    card.position.set(Math.cos(a) * spread * 0.22, h + 0.7, Math.sin(a) * spread * 0.22);
    card.rotation.y = a;
    card.rotation.x = -0.35;
    g.add(card);
  }
  return g;
}

function addBranches(g: THREE.Group, mat: THREE.Material, h: number, rng: Rng): void {
  for (let i = 0; i < 3; i++) {
    const branch = mesh(new THREE.CylinderGeometry(0.04, 0.08, rng.range(0.9, 1.4), 5), mat, rng.range(-0.1, 0.1), h * rng.range(0.62, 0.86), 0);
    branch.rotation.z = rng.range(0.6, 1.15) * (i % 2 === 0 ? 1 : -1);
    branch.rotation.y = rng.range(0, Math.PI);
    g.add(branch);
  }
}

export function makeLavaTree(tex: TextureSet, rng: Rng): THREE.Group {
  const g = new THREE.Group();
  const bark = painted({ color: 0x4a2c20, map: tex.lavaBark, roughness: 0.84, emissive: 0x2a0c06, emissiveIntensity: 0.22 });
  const h = rng.range(3.8, 5.2);
  g.add(gnarledTrunk(bark, h, rng));
  addBranches(g, bark, h, rng);
  const sap = painted({ color: 0xff6a22, emissive: 0xff4a10, emissiveIntensity: 1.35, roughness: 0.36 });
  for (let i = 0; i < 6; i++) {
    const vein = mesh(new THREE.CylinderGeometry(0.02, 0.034, h * 0.62, 5), sap, rng.range(-0.12, 0.12), h * 0.42, 0.18);
    vein.rotation.z = rng.range(-0.16, 0.16);
    g.add(vein);
  }
  g.add(foliageCrown(tex.foliageFire, 0xffc090, h, rng, 24, 2.45, 0.08));
  g.add(foliageCrown(tex.foliageFire, 0xe07038, h - 0.45, rng, 16, 1.75, 0.05));
  addLight(g, 0xff6a22, 0.42, 5.6, 0, h * 0.55, 0.2);
  g.add(shadowDisc(0.72));
  return g;
}

export function makeCharredTree(tex: TextureSet, rng: Rng): THREE.Group {
  const g = new THREE.Group();
  const bark = painted({ color: 0x2a2420, map: tex.char, roughness: 0.92 });
  const h = rng.range(3.8, 5.4);
  g.add(gnarledTrunk(bark, h, rng));
  addBranches(g, bark, h, rng);
  g.add(shadowDisc(0.65));
  return g;
}

export function makeCanopyTree(tex: TextureSet, rng: Rng, variant: "fire" | "arcane" | "poison" = "fire"): THREE.Group {
  const g = new THREE.Group();
  const bark = painted({ color: 0x5a3c28, map: variant === "fire" ? tex.lavaBark : tex.bark, roughness: 0.88 });
  const h = rng.range(3.6, 5.0);
  g.add(gnarledTrunk(bark, h, rng));
  addBranches(g, bark, h, rng);
  if (variant === "arcane") {
    g.add(foliageCrown(tex.foliageArcane, 0xe4d4f4, h, rng, 22, 2.3, 0.02));
    g.add(foliageCrown(tex.foliageArcane, 0xb898d0, h - 0.35, rng, 14, 1.7, 0.01));
    addLight(g, 0x8a5ad0, 0.26, 5.2, 0, h + 0.3, 0);
  } else if (variant === "poison") {
    g.add(foliageCrown(tex.foliagePoison, 0xd4f0c0, h, rng, 18, 2.2, 0.02));
    g.add(foliageCrown(tex.foliagePoison, 0x8cbc78, h - 0.35, rng, 12, 1.6, 0.01));
    addLight(g, 0x4a9a3a, 0.22, 4.8, 0, h + 0.25, 0);
  } else {
    g.add(foliageCrown(tex.foliageFire, 0xffc090, h, rng, 24, 2.5, 0.08));
    g.add(foliageCrown(tex.foliageFire, 0xe07038, h - 0.38, rng, 16, 1.8, 0.05));
    addLight(g, 0xff9944, 0.36, 5.4, 0, h + 0.3, 0);
  }
  g.add(shadowDisc(0.72));
  return g;
}

export function makePine(tex: TextureSet, rng: Rng): THREE.Group {
  const g = new THREE.Group();
  const bark = painted({ color: 0x3a2c22, map: tex.bark, roughness: 0.92 });
  const h = rng.range(8.4, 12.4);
  g.add(mesh(new THREE.CylinderGeometry(0.16, 0.42, h * 0.92, 8), bark, 0, h * 0.46, 0));
  const tiers = 9;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const y = 1.7 + i * ((h - 2.3) / tiers);
    const r = 2.85 - t * 1.85;
    const boughs = 9;
    for (let k = 0; k < boughs; k++) {
      const card = foliageCard(tex.pine, 0xd8f0ea, r * 1.5, 2.7 - t * 0.55, 0.03);
      const a = (k / boughs) * Math.PI * 2 + i * 0.31;
      card.position.set(Math.cos(a) * r * 0.4, y - 0.32, Math.sin(a) * r * 0.4);
      card.rotation.y = a + Math.PI / 2;
      card.rotation.x = 0.46;
      card.rotation.z = 0.08;
      g.add(card);
    }
  }
  const tip = foliageCard(tex.pine, 0xc8e6de, 1.2, 1.8, 0.02);
  tip.position.set(0, h - 0.15, 0);
  g.add(tip);
  return g;
}

export function makeRunicStump(tex: TextureSet): THREE.Group {
  const g = new THREE.Group();
  const stone = painted({ color: 0x6a6258, map: tex.masonry, roughnessMap: tex.roughnessStone });
  const rune = painted({ color: 0xc49bff, map: tex.rune, emissive: 0xb07cff, emissiveIntensity: 1.1, roughness: 0.4 });
  g.add(mesh(new THREE.CylinderGeometry(0.55, 0.72, 0.75, 8), stone, 0, 0.38, 0));
  const ring = mesh(new THREE.TorusGeometry(0.42, 0.05, 6, 12), rune, 0, 0.78, 0);
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  addLight(g, 0xb07cff, 1.6, 8, 0, 1.0, 0);
  g.add(shadowDisc());
  return g;
}

export function makeSporeTrunk(tex: TextureSet, rng: Rng): THREE.Group {
  const g = new THREE.Group();
  const bark = painted({ color: 0x2a3a22, map: tex.bark, roughness: 0.88 });
  const h = rng.range(2.8, 3.6);
  g.add(gnarledTrunk(bark, h, rng));
  g.add(foliageCrown(tex.foliagePoison, 0x4a8a38, h * 0.55, rng, 6, 0.42, 0.2));
  addLight(g, 0x6fbf3a, 1.4, 8, 0, h * 0.7, 0);
  g.add(shadowDisc());
  return g;
}

export function makeMarble(tex: TextureSet, scale: number): THREE.Mesh {
  const mat = painted({ color: 0xf2eee6, map: tex.marble, roughness: 0.42, metalness: 0.06 });
  const m = mesh(new THREE.DodecahedronGeometry(0.38 * scale, 0), mat);
  m.scale.set(1.15, 0.85, 1);
  return m;
}

export function makeBasalt(tex: TextureSet, scale: number): THREE.Mesh {
  const mat = painted({ color: 0x6a6870, map: tex.basalt, roughnessMap: tex.roughnessStone, roughness: 0.78 });
  return mesh(new THREE.CylinderGeometry(0.26 * scale, 0.34 * scale, 0.95 * scale, 6), mat);
}

export function makeCobble(tex: TextureSet, scale: number): THREE.Group {
  const g = new THREE.Group();
  const mat = painted({ color: 0xb0a494, map: tex.cobble, roughness: 0.86 });
  g.add(mesh(new THREE.DodecahedronGeometry(0.22 * scale, 0), mat, -0.12, 0.16, 0));
  g.add(mesh(new THREE.DodecahedronGeometry(0.18 * scale, 0), mat, 0.16, 0.14, 0.08));
  g.add(mesh(new THREE.DodecahedronGeometry(0.16 * scale, 0), mat, 0.02, 0.3, -0.1));
  return g;
}

export function makeOre(tex: TextureSet, scale: number): THREE.Mesh {
  const mat = painted({
    color: 0xc8b070,
    map: tex.ore,
    roughnessMap: tex.roughnessMetal,
    roughness: 0.4,
    metalness: 0.5,
    emissive: 0x331808,
    emissiveIntensity: 0.18,
  });
  const m = mesh(new THREE.DodecahedronGeometry(0.32 * scale, 0), mat);
  m.scale.set(1.2, 0.8, 1.05);
  return m;
}

export function makeCrate(tex: TextureSet): THREE.Mesh {
  const wood = painted({ color: 0x8a5a2a, map: tex.wood, roughness: 0.8 });
  const crate = mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), wood);
  const band = painted({ color: 0x4a4e56, map: tex.plate, metalness: 0.6, roughness: 0.4 });
  crate.add(mesh(new THREE.BoxGeometry(0.84, 0.08, 0.84), band, 0, 0.28, 0));
  crate.add(mesh(new THREE.BoxGeometry(0.84, 0.08, 0.84), band, 0, -0.28, 0));
  return crate;
}

export function makeBoulder(tex: TextureSet, rng: Rng): THREE.Mesh {
  const mat = painted({ color: 0x6a7060, map: tex.cobble, roughness: 0.88 });
  const m = mesh(new THREE.DodecahedronGeometry(rng.range(0.28, 0.55), 0), mat);
  m.scale.set(1.2, 0.7, 1);
  m.position.y = 0.18;
  return m;
}

export function makeLog(tex: TextureSet, rng: Rng): THREE.Mesh {
  const mat = painted({ color: 0x3a2a20, map: tex.char, roughness: 0.9 });
  const m = mesh(new THREE.CylinderGeometry(0.12, 0.16, rng.range(1.1, 1.8), 6), mat);
  m.rotation.z = Math.PI / 2;
  m.rotation.y = rng.range(0, Math.PI);
  m.position.y = 0.14;
  return m;
}

export function makeGrassTuft(tex: TextureSet, rng: Rng): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const card = foliageCard(tex.grass, 0x3a5a40, 0.32, 0.62, 0.03);
    card.position.set(rng.range(-0.08, 0.08), 0.28, rng.range(-0.08, 0.08));
    card.rotation.y = rng.range(0, Math.PI);
    g.add(card);
  }
  return g;
}

export function makePillar(tex: TextureSet, h: number): THREE.Group {
  const g = new THREE.Group();
  const mat = painted({ color: 0x8a929c, map: tex.masonry, roughnessMap: tex.roughnessStone, roughness: 0.88 });
  g.add(mesh(new THREE.BoxGeometry(1.15, 0.28, 1.15), mat, 0, 0.14, 0));
  g.add(mesh(new THREE.BoxGeometry(0.96, 0.16, 0.96), mat, 0, 0.36, 0));
  const shaftH = h - 0.78;
  g.add(mesh(lathe([[0.34, 0], [0.4, 0.1], [0.38, shaftH * 0.5], [0.4, shaftH - 0.08], [0.34, shaftH]], 14), mat, 0, 0.44, 0));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    g.add(mesh(new THREE.BoxGeometry(0.055, shaftH * 0.92, 0.055), mat, Math.cos(a) * 0.36, 0.44 + shaftH * 0.5, Math.sin(a) * 0.36));
  }
  g.add(mesh(new THREE.BoxGeometry(0.98, 0.18, 0.98), mat, 0, h - 0.16, 0));
  g.add(mesh(new THREE.BoxGeometry(1.18, 0.14, 1.18), mat, 0, h - 0.02, 0));
  return g;
}

function vaultArch(stone: THREE.Material, radius: number, springY: number, depth: number): THREE.Group {
  const g = new THREE.Group();
  const n = 16;
  const span = (Math.PI * radius) / n + 0.16;
  for (let i = 0; i <= n; i++) {
    const theta = Math.PI * (i / n);
    const x = Math.cos(theta) * radius;
    const y = springY + Math.sin(theta) * radius;
    const block = mesh(new THREE.BoxGeometry(span, 0.78, depth), stone, x, y, 0);
    block.rotation.z = theta - Math.PI / 2;
    g.add(block);
  }
  const band = mesh(new THREE.TorusGeometry(radius, 0.28, 8, 28, Math.PI), stone, 0, springY, 0);
  g.add(band);
  const inner = mesh(new THREE.TorusGeometry(radius - 0.22, 0.12, 6, 24, Math.PI), stone, 0, springY, 0);
  g.add(inner);
  return g;
}

export function makeCryptBay(tex: TextureSet, z: number): THREE.Group {
  const g = new THREE.Group();
  const stone = painted({ color: 0x7e868f, map: tex.masonry, roughnessMap: tex.roughnessStone, roughness: 0.88 });
  const left = makePillar(tex, CRYPT_PILLAR_H);
  left.position.set(-CRYPT_ARCH_R, 0, 0);
  const right = makePillar(tex, CRYPT_PILLAR_H);
  right.position.set(CRYPT_ARCH_R, 0, 0);
  g.add(left);
  g.add(right);
  const springY = CRYPT_PILLAR_H + 0.02;
  g.add(mesh(new THREE.BoxGeometry(1.22, 0.28, 1.05), stone, -CRYPT_ARCH_R, springY + 0.08, 0));
  g.add(mesh(new THREE.BoxGeometry(1.22, 0.28, 1.05), stone, CRYPT_ARCH_R, springY + 0.08, 0));
  g.add(vaultArch(stone, CRYPT_ARCH_R, springY + 0.18, 0.92));
  g.add(mesh(new THREE.BoxGeometry(0.72, 0.62, 0.78), stone, 0, springY + 0.18 + CRYPT_ARCH_R + 0.12, 0));
  g.position.z = z;
  return g;
}

export function makePortal(tex: TextureSet, spacing = 1.7): THREE.Group {
  const g = new THREE.Group();
  const stone = painted({ color: 0x6e6860, map: tex.masonry, roughnessMap: tex.roughnessStone, roughness: 0.82 });
  const rune = painted({ color: 0x9fe7ff, map: tex.rune, emissive: 0x66c8ff, emissiveIntensity: 0.38, roughness: 0.4 });
  g.add(mesh(new THREE.BoxGeometry(1.05, 0.28, 1.05), stone, -spacing, 0.14, 0));
  g.add(mesh(new THREE.BoxGeometry(1.05, 0.28, 1.05), stone, spacing, 0.14, 0));
  g.add(mesh(new THREE.BoxGeometry(0.82, 3.7, 0.82), stone, -spacing, 1.95, 0));
  g.add(mesh(new THREE.BoxGeometry(0.82, 3.7, 0.82), stone, spacing, 1.95, 0));
  g.add(mesh(new THREE.BoxGeometry(1.05, 0.24, 0.95), stone, -spacing, 3.82, 0));
  g.add(mesh(new THREE.BoxGeometry(1.05, 0.24, 0.95), stone, spacing, 3.82, 0));
  g.add(vaultArch(stone, spacing, 3.9, 0.78));
  g.add(mesh(new THREE.BoxGeometry(0.55, 0.5, 0.62), stone, 0, 5.72, 0));
  g.add(mesh(new THREE.BoxGeometry(0.22, 0.85, 0.08), rune, -spacing, 2.2, 0.44));
  g.add(mesh(new THREE.BoxGeometry(0.22, 0.85, 0.08), rune, spacing, 2.2, 0.44));
  g.add(mesh(new THREE.BoxGeometry(0.7, 0.16, 0.08), rune, 0, 5.55, 0.34));
  const vortex = new THREE.Mesh(
    new THREE.CircleGeometry(1.28, 24),
    new THREE.MeshBasicMaterial({
      map: tex.vortex,
      color: new THREE.Color(1.35, 1.55, 1.7),
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      opacity: 0.92,
    }),
  );
  vortex.position.set(0, 1.85, 0);
  vortex.userData.vortex = true;
  g.add(vortex);
  addLight(g, 0x7ad4ff, 0.55, 7, 0, 1.9, 0.3);
  return g;
}

export function makeCampfire(tex: TextureSet): THREE.Group {
  const g = new THREE.Group();
  const wood = painted({ color: 0x4a2a14, map: tex.wood });
  const stone = painted({ color: 0x6a6258, map: tex.cobble, roughness: 0.85 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.add(mesh(new THREE.DodecahedronGeometry(0.12, 0), stone, Math.cos(a) * 0.38, 0.08, Math.sin(a) * 0.38));
  }
  const log = mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.95, 5), wood, 0.15, 0.12, 0);
  log.rotation.z = 1.2;
  g.add(log);
  const flame = flameCard(tex, 0.32, 0.55);
  flame.position.set(0, 0.5, 0);
  g.add(flame);
  const flame2 = flameCard(tex, 0.22, 0.4);
  flame2.position.set(0.04, 0.62, 0.02);
  flame2.rotation.y = 1.1;
  g.add(flame2);
  addLight(g, 0xff7722, 0.62, 6.2, 0, 0.7, 0);
  return g;
}

function flask(color: number, emissive: number): THREE.Group {
  const g = new THREE.Group();
  const glass = painted({
    color,
    emissive,
    emissiveIntensity: 0.22,
    roughness: 0.18,
    metalness: 0.04,
    transparent: true,
  });
  glass.opacity = 0.78;
  const liquid = painted({
    color,
    emissive,
    emissiveIntensity: 0.34,
    roughness: 0.28,
    transparent: true,
  });
  liquid.opacity = 0.9;
  const cork = painted({ color: 0x8a6230, roughness: 0.82 });
  g.add(mesh(lathe([[0.02, 0], [0.11, 0.02], [0.14, 0.1], [0.135, 0.24], [0.08, 0.32], [0.042, 0.4], [0.038, 0.54], [0.05, 0.58]], 14), glass));
  g.add(mesh(lathe([[0.02, 0.03], [0.1, 0.06], [0.115, 0.12], [0.11, 0.24], [0.06, 0.31]], 12), liquid));
  g.add(mesh(new THREE.CylinderGeometry(0.046, 0.04, 0.12, 8), cork, 0, 0.64, 0));
  const lip = mesh(new THREE.TorusGeometry(0.05, 0.012, 5, 10), glass, 0, 0.57, 0);
  lip.rotation.x = Math.PI / 2;
  g.add(lip);
  return g;
}

function pauldronPlate(plate: THREE.Material, trim: THREE.Material, x: number, y: number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const flare = x < 0 ? 1 : -1;
  const dome = mesh(new THREE.SphereGeometry(0.2 * scale, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), plate, flare * 0.02, 0.02, 0);
  dome.scale.set(1.15, 0.78, 1.05);
  dome.rotation.z = flare * 0.35;
  g.add(dome);
  const lower = mesh(new THREE.SphereGeometry(0.17 * scale, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), plate, flare * 0.06, -0.08 * scale, 0.01);
  lower.scale.set(1.2, 0.55, 1.05);
  lower.rotation.z = flare * 0.55;
  g.add(lower);
  const rim = mesh(new THREE.TorusGeometry(0.18 * scale, 0.018 * scale, 6, 12), trim, flare * 0.03, -0.02, 0);
  rim.rotation.x = Math.PI / 2;
  rim.rotation.z = flare * 0.25;
  g.add(rim);
  g.position.set(x, y, 0);
  return g;
}

function makeMerchantFallback(tex: TextureSet): THREE.Group {
  const g = new THREE.Group();
  const plate = painted({ color: 0x8a9aaa, map: tex.plate, metalness: 0.42, roughness: 0.62, flat: true });
  const gold = painted({ color: 0xd4b05a, map: tex.plate, metalness: 0.68, roughness: 0.32, flat: true });
  const chain = painted({ color: 0x7a828c, map: tex.chain, metalness: 0.5, roughness: 0.48, flat: true });
  const beard = painted({ color: 0xece6da, map: tex.beard, roughness: 0.9 });
  const skin = painted({ color: 0xd2ae86, roughness: 0.68 });
  const leather = painted({ color: 0x6a4428, map: tex.leather, roughness: 0.76, flat: true });
  g.add(mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.28, 8), leather, -0.12, 0.16, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.28, 8), leather, 0.12, 0.16, 0));
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.1, 0.28), plate, -0.12, 0.05, 0.04));
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.1, 0.28), plate, 0.12, 0.05, 0.04));
  g.add(mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.28, 10), chain, 0, 0.4, 0));
  g.add(mesh(lathe([[0.2, 0], [0.28, 0.08], [0.3, 0.28], [0.22, 0.4]], 10), plate, 0, 0.54, 0));
  g.add(mesh(new THREE.BoxGeometry(0.5, 0.08, 0.28), leather, 0, 0.52, 0));
  g.add(mesh(new THREE.BoxGeometry(0.1, 0.08, 0.05), gold, 0, 0.52, 0.16));
    g.add(pauldronPlate(plate, gold, -0.32, 0.9, 1.05));
  g.add(pauldronPlate(plate, gold, 0.32, 0.9, 1.05));
  g.add(mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.32, 8), chain, -0.34, 0.66, 0.02));
  g.add(mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.32, 8), chain, 0.34, 0.66, 0.02));
  g.add(mesh(new THREE.BoxGeometry(0.12, 0.1, 0.12), plate, -0.34, 0.48, 0.04));
  g.add(mesh(new THREE.BoxGeometry(0.12, 0.1, 0.12), plate, 0.34, 0.48, 0.04));
  g.add(mesh(new THREE.SphereGeometry(0.18, 12, 10), skin, 0, 1.08, 0.02));
  const gnomeFace = faceCard(tex.gnomeFace, 0.36, 0.38);
  gnomeFace.position.set(0, 1.08, 0.2);
  g.add(gnomeFace);
  g.add(mesh(new THREE.SphereGeometry(0.05, 8, 6), skin, 0, 1.03, 0.18));
  g.add(mesh(new THREE.SphereGeometry(0.16, 10, 8), beard, 0, 0.9, 0.1));
  g.add(mesh(new THREE.ConeGeometry(0.1, 0.28, 7), beard, -0.08, 0.76, 0.12));
  g.add(mesh(new THREE.ConeGeometry(0.1, 0.28, 7), beard, 0.08, 0.76, 0.12));
  g.add(mesh(new THREE.ConeGeometry(0.08, 0.24, 6), beard, 0, 0.72, 0.16));
  g.add(mesh(new THREE.SphereGeometry(0.07, 7, 6), beard, -0.12, 0.96, 0.1));
  g.add(mesh(new THREE.SphereGeometry(0.07, 7, 6), beard, 0.12, 0.96, 0.1));
  const helmPlate = painted({ color: 0x6e7c8c, map: tex.plate, metalness: 0.42, roughness: 0.64, flat: false });
  g.add(mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.1, 10), helmPlate, 0, 1.2, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.28, 0.26, 0.035, 12), helmPlate, 0, 1.26, 0));
  const crown = mesh(new THREE.ConeGeometry(0.2, 0.42, 8), helmPlate, 0, 1.46, -0.02);
  crown.rotation.x = -0.18;
  g.add(crown);
  g.add(mesh(new THREE.BoxGeometry(0.28, 0.05, 0.06), helmPlate, 0, 1.18, 0.16));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.add(mesh(new THREE.SphereGeometry(0.014, 5, 4), gold, Math.cos(a) * 0.24, 1.25, Math.sin(a) * 0.24));
  }

  const stall = painted({ color: 0x6a4428, map: tex.wood, roughness: 0.82 });
  const cloth = painted({ color: 0xffffff, map: tex.awning, roughness: 0.88, side: THREE.DoubleSide });
  g.add(mesh(new THREE.BoxGeometry(1.55, 0.1, 0.82), stall, 1.12, 0.74, 0.18));
  g.add(mesh(new THREE.BoxGeometry(0.1, 0.74, 0.1), stall, 0.46, 0.37, 0.5));
  g.add(mesh(new THREE.BoxGeometry(0.1, 0.74, 0.1), stall, 1.78, 0.37, 0.5));
  g.add(mesh(new THREE.BoxGeometry(0.1, 0.74, 0.1), stall, 0.46, 0.37, -0.14));
  g.add(mesh(new THREE.BoxGeometry(0.1, 0.74, 0.1), stall, 1.78, 0.37, -0.14));
  g.add(mesh(new THREE.BoxGeometry(0.08, 1.22, 0.08), stall, 0.46, 1.2, -0.22));
  g.add(mesh(new THREE.BoxGeometry(0.08, 1.22, 0.08), stall, 1.78, 1.2, -0.22));
  g.add(mesh(new THREE.BoxGeometry(1.5, 0.06, 0.08), stall, 1.12, 1.78, -0.22));
  const awning = mesh(new THREE.PlaneGeometry(1.7, 1.15), cloth, 1.12, 1.58, 0.18);
  awning.rotation.x = -0.62;
  g.add(awning);
  const awningLip = mesh(new THREE.PlaneGeometry(1.7, 0.22), cloth, 1.12, 1.18, 0.62);
  awningLip.rotation.x = -0.15;
  g.add(awningLip);
  const amber = flask(0xff9944, 0xff7722);
  amber.position.set(0.74, 0.8, 0.5);
  amber.scale.setScalar(0.58);
  const green = flask(0x66dd88, 0x33aa55);
  green.position.set(1.02, 0.8, 0.42);
  green.scale.setScalar(0.58);
  const blue = flask(0x88c8ff, 0x4499dd);
  blue.position.set(1.28, 0.8, 0.46);
  blue.scale.setScalar(0.58);
  g.add(amber);
  g.add(green);
  g.add(blue);
  const crate = makeCrate(tex);
  crate.scale.setScalar(0.28);
  crate.position.set(1.58, 0.9, -0.02);
  g.add(crate);
  g.add(mesh(new THREE.BoxGeometry(0.22, 0.12, 0.16), stall, 0.62, 0.86, 0.02));
  g.add(mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.22, 8), stall, 0.58, 0.9, -0.08));
  const pouch = painted({ color: 0x8a6230, map: tex.leather, roughness: 0.8 });
  const parchment = painted({ color: 0xd8c8a0, map: tex.cloth, roughness: 0.86 });
  g.add(mesh(new THREE.SphereGeometry(0.055, 7, 5), pouch, 0.78, 0.84, 0.08));
  g.add(mesh(new THREE.SphereGeometry(0.048, 7, 5), pouch, 0.9, 0.83, 0.02));
  const scroll = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 8), parchment, 1.42, 0.84, 0.08);
  scroll.rotation.z = Math.PI / 2;
  g.add(scroll);
  const scroll2 = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.18, 8), parchment, 1.46, 0.84, -0.06);
  scroll2.rotation.z = Math.PI / 2;
  scroll2.rotation.y = 0.4;
  g.add(scroll2);
  const stallLantern = cageLantern(tex);
  stallLantern.position.set(1.12, 1.28, 0.28);
  stallLantern.scale.setScalar(0.72);
  g.add(stallLantern);
  addLight(g, 0xffc078, 0.22, 4.2, 0.7, 1.32, 0.5);
  g.add(shadowDisc(0.7));
  return g;
}

export function makeMerchant(tex: TextureSet): THREE.Group {
  const gnome = cloneCharacterModel("gnome_merchant");
  if (!gnome) return makeMerchantFallback(tex);
  const g = makeMerchantFallback(tex);
  const keep = new Set<THREE.Object3D>();
  for (const child of g.children) {
    const y = child.position.y;
    const isGnomeBody = y > 0.02 && y < 1.7 && Math.abs(child.position.x) < 0.45 && child.position.z < 0.35 && child.type !== "PointLight";
    if (!isGnomeBody) keep.add(child);
  }
  for (const child of [...g.children]) {
    if (!keep.has(child) && child.name !== "lantern") g.remove(child);
  }
  gnome.position.set(0, 0.08, 0);
  gnome.scale.setScalar(1.12);
  setCharacterHands(gnome, "open", "grab");
  g.add(gnome);
  g.add(shadowDisc(0.7));
  const held = flask(0xffb060, 0xff8830);
  held.scale.setScalar(0.26);
  held.rotation.z = 0.22;
  held.rotation.x = 0.08;
  held.position.set(0.0, 0.04, 0.02);
  const socket = findNamed(gnome, "PotionSocket", "WeaponSocket");
  if (socket) socket.add(held);
  else {
    held.position.set(0.3, 0.66, 0.2);
    g.add(held);
  }
  return g;
}

function gothicWindow(stone: THREE.Material, iron: THREE.Material, glass: THREE.Material, recess: THREE.Material, x: number, y: number, z: number, yaw = 0): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(0.5, 0.78, 0.12), recess, 0, 0.02, 0));
  const pane = mesh(new THREE.CircleGeometry(0.2, 12, 0, Math.PI), glass, 0, 0.16, 0.05);
  g.add(pane);
  g.add(mesh(new THREE.BoxGeometry(0.34, 0.42, 0.04), glass, 0, -0.08, 0.05));
  g.add(mesh(new THREE.BoxGeometry(0.045, 0.54, 0.04), iron, 0, -0.02, 0.09));
  g.add(mesh(new THREE.BoxGeometry(0.36, 0.045, 0.04), iron, 0, -0.02, 0.09));
  g.add(mesh(new THREE.BoxGeometry(0.035, 0.52, 0.035), iron, -0.1, -0.02, 0.09));
  g.add(mesh(new THREE.BoxGeometry(0.035, 0.52, 0.035), iron, 0.1, -0.02, 0.09));
  g.add(mesh(new THREE.BoxGeometry(0.34, 0.03, 0.03), iron, 0, 0.16, 0.09));
  g.add(mesh(new THREE.BoxGeometry(0.34, 0.03, 0.03), iron, 0, -0.2, 0.09));
  const arch = mesh(new THREE.TorusGeometry(0.22, 0.06, 6, 14, Math.PI), stone, 0, 0.28, 0.03);
  g.add(arch);
  g.add(mesh(new THREE.BoxGeometry(0.5, 0.08, 0.08), stone, 0, 0.26, 0.03));
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  return g;
}

export function makeShrine(tex: TextureSet): THREE.Group {
  const g = new THREE.Group();
  const stone = painted({ color: 0xc4b8a4, map: tex.masonry, roughnessMap: tex.roughnessStone, roughness: 0.84, emissive: 0x3a2c1c, emissiveIntensity: 0.12 });
  const slate = painted({ color: 0x2e2c36, map: tex.slate, roughness: 0.8 });
  const wood = painted({ color: 0x5a3a22, map: tex.wood, roughness: 0.8 });
  const iron = painted({ color: 0x3a3e46, map: tex.plate, metalness: 0.45, roughness: 0.62 });
  const glass = painted({ color: 0xf0b45a, map: tex.glass, emissive: 0xff9a32, emissiveIntensity: 1.28, roughness: 0.42 });
  const recess = painted({ color: 0x1a1410, roughness: 0.9 });
  g.add(mesh(new THREE.BoxGeometry(3.3, 0.16, 2.7), stone, 0, 0.08, 0.18));
  g.add(mesh(new THREE.BoxGeometry(2.75, 0.14, 2.2), stone, 0, 0.22, 0.22));
  g.add(mesh(new THREE.BoxGeometry(2.25, 0.12, 1.75), stone, 0, 0.34, 0.24));
  g.add(mesh(new THREE.BoxGeometry(2.0, 2.05, 1.65), stone, 0, 1.38, 0));
  for (const [bx, bz] of [[-1.12, 0.86], [1.12, 0.86], [-1.12, -0.86], [1.12, -0.86]] as const) {
    g.add(mesh(new THREE.BoxGeometry(0.34, 2.2, 0.34), stone, bx, 1.42, bz));
    g.add(mesh(new THREE.BoxGeometry(0.46, 0.16, 0.46), stone, bx, 0.42, bz));
    g.add(mesh(new THREE.BoxGeometry(0.42, 0.12, 0.42), stone, bx, 2.48, bz));
  }
  const roofL = mesh(new THREE.BoxGeometry(1.55, 0.26, 2.35), slate, -0.62, 2.98, 0);
  roofL.rotation.z = 0.78;
  const roofR = mesh(new THREE.BoxGeometry(1.55, 0.26, 2.35), slate, 0.62, 2.98, 0);
  roofR.rotation.z = -0.78;
  g.add(roofL);
  g.add(roofR);
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-1.08, 0);
  gableShape.lineTo(1.08, 0);
  gableShape.lineTo(0, 1.22);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.42, bevelEnabled: false });
  const gableFront = mesh(gableGeo, stone, 0, 2.36, 0.74);
  const gableBack = mesh(gableGeo, stone, 0, 2.36, -1.16);
  g.add(gableFront);
  g.add(gableBack);
  g.add(mesh(new THREE.BoxGeometry(2.32, 0.16, 0.4), slate, 0, 2.4, 1.0));
  g.add(mesh(new THREE.BoxGeometry(2.32, 0.16, 0.4), slate, 0, 2.4, -1.0));
  g.add(mesh(new THREE.BoxGeometry(0.1, 0.1, 2.4), wood, 0, 3.58, 0));
  g.add(mesh(new THREE.BoxGeometry(2.2, 0.1, 0.12), slate, 0, 2.4, 1.08));
  g.add(mesh(new THREE.BoxGeometry(2.2, 0.1, 0.12), slate, 0, 2.4, -1.08));
  g.add(mesh(new THREE.ConeGeometry(0.05, 0.32, 4), iron, 0, 3.8, 0));
  g.add(mesh(new THREE.BoxGeometry(0.08, 0.18, 0.08), iron, 0, 3.98, 0));
  g.add(mesh(new THREE.BoxGeometry(0.66, 1.22, 0.1), wood, 0, 1.0, 0.86));
  g.add(mesh(new THREE.BoxGeometry(0.07, 1.22, 0.05), iron, -0.22, 1.0, 0.92));
  g.add(mesh(new THREE.BoxGeometry(0.07, 1.22, 0.05), iron, 0.22, 1.0, 0.92));
  g.add(mesh(new THREE.BoxGeometry(0.66, 0.06, 0.05), iron, 0, 1.15, 0.92));
  const doorArch = mesh(new THREE.TorusGeometry(0.36, 0.07, 6, 12, Math.PI), stone, 0, 1.58, 0.86);
  g.add(doorArch);
  const dPeakL = mesh(new THREE.BoxGeometry(0.08, 0.32, 0.08), stone, -0.16, 1.82, 0.86);
  dPeakL.rotation.z = 0.6;
  const dPeakR = mesh(new THREE.BoxGeometry(0.08, 0.32, 0.08), stone, 0.16, 1.82, 0.86);
  dPeakR.rotation.z = -0.6;
  g.add(dPeakL);
  g.add(dPeakR);
  g.add(mesh(new THREE.BoxGeometry(0.1, 0.28, 0.04), glass, 0, 1.28, 0.92));
  g.add(gothicWindow(stone, iron, glass, recess, -0.62, 1.58, 0.84));
  g.add(gothicWindow(stone, iron, glass, recess, 0.62, 1.58, 0.84));
  g.add(gothicWindow(stone, iron, glass, recess, 1.02, 1.55, 0.08, Math.PI / 2));
  const lantern = cageLantern(tex);
  lantern.position.set(0.42, 1.12, 1.02);
  lantern.scale.setScalar(0.85);
  g.add(lantern);
  const rune = painted({ color: 0xffd27a, map: tex.rune, emissive: 0xffc060, emissiveIntensity: 0.32 });
  const ring = mesh(new THREE.TorusGeometry(0.38, 0.035, 6, 16), rune, 0, 2.42, 0.1);
  ring.rotation.x = Math.PI / 2;
  ring.userData.spin = true;
  g.add(ring);
  g.add(makeBrazier(tex, -1.45, 1.05));
  g.add(makeBrazier(tex, 1.45, 1.05));
  addLight(g, 0xffb060, 0.72, 7.2, 0, 1.45, 0.7);
  addLight(g, 0xffc888, 0.28, 4.5, 0, 2.1, 0.2);
  g.add(shadowDisc(1.35));
  return g;
}

export function makeBrazier(tex: TextureSet, x = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  const iron = painted({ color: 0x3e424a, map: tex.plate, metalness: 0.7, roughness: 0.42 });
  g.add(mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.72, 6), iron, 0, 0.36, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.26, 0.16, 0.16, 8), iron, 0, 0.76, 0));
  const rim = mesh(new THREE.TorusGeometry(0.22, 0.03, 5, 10), iron, 0, 0.86, 0);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  const flame = flameCard(tex, 0.38, 0.68);
  flame.position.set(0, 1.12, 0);
  g.add(flame);
  const flame2 = flameCard(tex, 0.28, 0.52);
  flame2.position.set(0.02, 1.16, 0.02);
  flame2.rotation.y = 1.2;
  g.add(flame2);
  const flame3 = flameCard(tex, 0.22, 0.42);
  flame3.position.set(-0.02, 1.2, 0);
  flame3.rotation.y = 0.6;
  g.add(flame3);
  const light = new THREE.PointLight(0xff8833, 0.42, 5.2, 2);
  light.position.set(0, 1.15, 0);
  g.add(light);
  const smoke = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex.mist, transparent: true, depthWrite: false, opacity: 0.35 }),
  );
  smoke.scale.set(0.45, 0.8, 1);
  smoke.position.set(0, 1.65, 0);
  (smoke.material as THREE.SpriteMaterial).opacity = 0.18;
  smoke.userData.smoke = true;
  g.add(smoke);
  g.position.set(x, 0, z);
  g.userData.smoke = true;
  return g;
}

function icePropMaterial(tex: TextureSet, emissive = 0.42): THREE.MeshStandardMaterial {
  const ice = painted({
    color: 0x7fd8ff,
    map: tex.crystal,
    emissive: 0x36a6e8,
    emissiveIntensity: emissive,
    roughness: 0.32,
    metalness: 0.14,
    transparent: true,
    flat: true,
  });
  ice.opacity = 0.88;
  ice.depthWrite = false;
  return ice;
}

export function makeIcicle(tex: TextureSet, length: number): THREE.Group {
  const g = new THREE.Group();
  const ice = icePropMaterial(tex, 0.48);
  const radius = 0.055 + length * 0.028;
  const shaft = mesh(new THREE.CylinderGeometry(radius * 0.22, radius, length * 0.78, 6), ice, 0, length * 0.08, 0);
  const tip = mesh(new THREE.ConeGeometry(radius * 0.24, length * 0.28, 6), ice, 0, -length * 0.42, 0);
  tip.rotation.x = Math.PI;
  const collar = mesh(new THREE.OctahedronGeometry(radius * 0.72, 0), ice, 0, length * 0.42, 0);
  g.add(shaft);
  g.add(tip);
  g.add(collar);
  g.userData.iceLength = length;
  g.userData.baseEmissive = 0.48;
  return g;
}

export function makeIceBlock(tex: TextureSet, scale: number): THREE.Group {
  const g = new THREE.Group();
  const ice = icePropMaterial(tex, 0.38);
  const core = mesh(new THREE.BoxGeometry(0.62 * scale, 0.5 * scale, 0.58 * scale), ice, 0, 0, 0);
  core.rotation.y = 0.18;
  const chipA = mesh(new THREE.OctahedronGeometry(0.22 * scale, 0), ice, 0.22 * scale, 0.16 * scale, 0.12 * scale);
  const chipB = mesh(new THREE.TetrahedronGeometry(0.2 * scale, 0), ice, -0.2 * scale, -0.08 * scale, -0.14 * scale);
  chipA.rotation.set(0.4, 0.6, 0.2);
  chipB.rotation.set(-0.3, 0.5, 0.7);
  g.add(core);
  g.add(chipA);
  g.add(chipB);
  return g;
}

export function makeCrystal(tex: TextureSet): THREE.Group {
  const g = new THREE.Group();
  const rock = painted({ color: 0x5a646c, map: tex.masonry, roughness: 0.84 });
  const ice = painted({
    color: 0xb8f0ff,
    map: tex.crystal,
    emissive: 0x5ab8e0,
    emissiveIntensity: 1.02,
    roughness: 0.22,
    metalness: 0.12,
    transparent: true,
  });
  ice.opacity = 0.88;
  g.add(mesh(new THREE.DodecahedronGeometry(0.34, 0), rock, 0, 0.14, 0));
  g.add(mesh(new THREE.DodecahedronGeometry(0.22, 0), rock, 0.22, 0.1, -0.16));
  g.add(mesh(new THREE.DodecahedronGeometry(0.18, 0), rock, -0.2, 0.08, 0.14));
  const shards: [number, number, number, number, number][] = [
    [0, 1.35, 0, 0.18, 2.35],
    [0.34, 0.92, 0.18, 0.13, 1.55],
    [-0.32, 0.84, -0.16, 0.12, 1.42],
    [0.16, 0.68, -0.34, 0.1, 1.18],
    [-0.14, 0.58, 0.32, 0.09, 1.02],
    [0.26, 0.48, 0.3, 0.08, 0.82],
    [-0.28, 0.42, 0.22, 0.07, 0.7],
    [0.08, 0.38, 0.36, 0.06, 0.58],
  ];
  for (const [x, y, z, r, h] of shards) {
    const shard = mesh(new THREE.CylinderGeometry(r * 0.72, r, h, 6), ice, x, y, z);
    shard.rotation.z = x * 0.42;
    shard.rotation.x = z * 0.38;
    g.add(shard);
    const tip = mesh(new THREE.ConeGeometry(r * 0.7, r * 1.2, 6), ice, 0, h * 0.5 + r * 0.52, 0);
    shard.add(tip);
  }
  const core = mesh(new THREE.SphereGeometry(0.07, 8, 6), painted({ color: 0xe8fbff, emissive: 0x9fe7ff, emissiveIntensity: 1.45 }), 0, 0.72, 0);
  g.add(core);
  addLight(g, 0x9fe7ff, 0.32, 4.5, 0, 0.9, 0);
  return g;
}

export function makeSarcophagus(tex: TextureSet): THREE.Group {
  const g = new THREE.Group();
  const stone = painted({ color: 0x6a7078, map: tex.masonry, roughnessMap: tex.roughnessStone, roughness: 0.8 });
  g.add(mesh(new THREE.BoxGeometry(2.2, 0.16, 1.3), stone, 0, 0.08, 0));
  g.add(mesh(new THREE.BoxGeometry(1.9, 0.16, 1.05), stone, 0, 0.24, 0));
  g.add(mesh(new THREE.BoxGeometry(1.7, 0.42, 0.78), stone, 0, 0.52, 0));
  g.add(mesh(new THREE.BoxGeometry(1.82, 0.12, 0.86), stone, 0, 0.78, 0));
  g.add(mesh(new THREE.BoxGeometry(0.7, 0.06, 0.28), painted({ color: 0x9fe7ff, map: tex.rune, emissive: 0x66c8ff, emissiveIntensity: 0.55 }), 0, 0.86, 0));
  return g;
}

export function makeSconce(tex: TextureSet): THREE.Group {
  const g = new THREE.Group();
  const iron = painted({ color: 0x3a3e46, map: tex.plate, metalness: 0.65, roughness: 0.42 });
  g.add(mesh(new THREE.BoxGeometry(0.08, 0.28, 0.08), iron, 0, 0, 0));
  g.add(mesh(new THREE.BoxGeometry(0.16, 0.06, 0.22), iron, 0, 0.08, 0.1));
  const flame = flameCard(tex, 0.22, 0.34);
  flame.position.set(0, 0.28, 0.12);
  g.add(flame);
  const light = new THREE.PointLight(0xff9944, 0.72, 6.4, 2);
  light.position.set(0, 0.3, 0.14);
  g.add(light);
  return g;
}

export function makeChainHang(tex: TextureSet, links = 7): THREE.Group {
  const g = new THREE.Group();
  const iron = painted({ color: 0x4a4e56, map: tex.plate, metalness: 0.62, roughness: 0.42 });
  for (let i = 0; i < links; i++) {
    const link = mesh(new THREE.TorusGeometry(0.07, 0.016, 5, 8), iron, 0, -i * 0.12, 0);
    link.rotation.y = i % 2 === 0 ? 0 : Math.PI / 2;
    g.add(link);
  }
  return g;
}

export function makeCryptNiche(tex: TextureSet): THREE.Group {
  const g = new THREE.Group();
  const stone = painted({ color: 0x6a7078, map: tex.masonry, roughnessMap: tex.roughnessStone, roughness: 0.82 });
  const dark = painted({ color: 0x1a1c22, map: tex.masonry, roughness: 0.9 });
  g.add(mesh(new THREE.BoxGeometry(1.5, 2.4, 0.18), stone, 0, 1.3, 0));
  g.add(mesh(new THREE.BoxGeometry(1.05, 1.7, 0.22), dark, 0, 1.15, 0.08));
  const arch = mesh(new THREE.TorusGeometry(0.52, 0.08, 6, 10, Math.PI), stone, 0, 2.0, 0.1);
  g.add(arch);
  return g;
}

export function makeMistRibbon(tex: TextureSet): THREE.Sprite {
  const mist = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex.mist, transparent: true, depthWrite: false, opacity: 0.28 }),
  );
  mist.scale.set(2.4, 0.7, 1);
  mist.userData.mist = true;
  return mist;
}

export function makeBanner(tex: TextureSet): THREE.Mesh {
  const mat = painted({ color: 0x6a3040, map: tex.banner, roughness: 0.88, side: THREE.DoubleSide });
  const banner = mesh(new THREE.PlaneGeometry(0.7, 1.5), mat);
  banner.userData.banner = true;
  return banner;
}

export function makeFern(tex: TextureSet, rng: Rng): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const card = foliageCard(tex.grass, 0x2e5438, 0.55, 0.62, 0.04);
    card.position.set(rng.range(-0.16, 0.16), 0.26, rng.range(-0.16, 0.16));
    card.rotation.y = rng.range(0, Math.PI);
    card.rotation.x = -0.4;
    g.add(card);
  }
  return g;
}

function weaponBlade(tex: TextureSet, heavy: boolean): THREE.Group {
  const g = new THREE.Group();
  if (heavy) {
    const haft = painted({ color: 0x5a4030, map: tex.wood });
    const head = painted({ color: 0x8a9098, map: tex.plate, metalness: 0.7, roughness: 0.34 });
    g.add(mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.05, 6), haft, 0, 0.05, 0));
    g.add(mesh(new THREE.BoxGeometry(0.32, 0.18, 0.16), head, 0, 0.58, 0));
    g.add(mesh(new THREE.BoxGeometry(0.1, 0.26, 0.1), head, 0.16, 0.58, 0));
  } else {
    const hilt = painted({ color: 0x5a3a22, map: tex.leather });
    const guard = painted({ color: 0xc4a050, map: tex.plate, metalness: 0.7, roughness: 0.3 });
    const steel = painted({ color: 0xc5d0da, map: tex.plate, metalness: 0.42, roughness: 0.46, flat: true });
    const rune = painted({
      color: 0x8ee0c4,
      emissive: 0x1a6a4c,
      emissiveIntensity: 0.62,
      metalness: 0.22,
      roughness: 0.3,
    });
    g.add(mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.24, 7), hilt, 0, -0.26, 0));
    g.add(mesh(new THREE.SphereGeometry(0.036, 7, 6), guard, 0, -0.38, 0));
    g.add(mesh(new THREE.BoxGeometry(0.18, 0.038, 0.055), guard, 0, -0.14, 0));
    g.add(mesh(new THREE.BoxGeometry(0.035, 0.055, 0.06), guard, -0.08, -0.14, 0));
    g.add(mesh(new THREE.BoxGeometry(0.035, 0.055, 0.06), guard, 0.08, -0.14, 0));
    const shape = new THREE.Shape();
    shape.moveTo(-0.13, 0);
    shape.lineTo(0.14, 0);
    shape.lineTo(0.06, 0.74);
    shape.lineTo(0, 0.98);
    shape.lineTo(-0.055, 0.74);
    shape.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.005,
      bevelSegments: 1,
    });
    bladeGeo.translate(0, 0, -0.013);
    g.add(mesh(bladeGeo, steel, 0, -0.12, 0));
    g.add(mesh(new THREE.BoxGeometry(0.016, 0.62, 0.01), painted({ color: 0x8a96a0, metalness: 0.5, roughness: 0.4 }), 0, 0.28, 0.016));
    g.add(mesh(new THREE.BoxGeometry(0.014, 0.58, 0.008), rune, 0, 0.3, 0.022));
  }
  return g;
}

function cageLantern(tex: TextureSet): THREE.Group {
  const lantern = new THREE.Group();
  lantern.name = "lantern";
  const iron = painted({ color: 0x8a8070, map: tex.plate, metalness: 0.48, roughness: 0.58 });
  const glass = painted({ color: 0xc4843a, emissive: 0x8a4a16, emissiveIntensity: 0.16, roughness: 0.46, transparent: true });
  glass.opacity = 0.78;
  lantern.add(mesh(new THREE.BoxGeometry(0.14, 0.2, 0.14), glass, 0, 0, 0));
  const core = mesh(new THREE.SphereGeometry(0.038, 8, 6), painted({ color: 0xffc878, emissive: 0xa85a18, emissiveIntensity: 0.18 }), 0, 0, 0);
  lantern.add(core);
  for (const [x, z] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]] as const) {
    lantern.add(mesh(new THREE.BoxGeometry(0.034, 0.44, 0.034), iron, x, 0, z));
  }
  lantern.add(mesh(new THREE.BoxGeometry(0.3, 0.022, 0.022), iron, 0, 0.02, 0.13));
  lantern.add(mesh(new THREE.BoxGeometry(0.3, 0.022, 0.022), iron, 0, 0.02, -0.13));
  lantern.add(mesh(new THREE.BoxGeometry(0.022, 0.022, 0.3), iron, 0.13, 0.02, 0));
  lantern.add(mesh(new THREE.BoxGeometry(0.022, 0.022, 0.3), iron, -0.13, 0.02, 0));
  lantern.add(mesh(new THREE.BoxGeometry(0.32, 0.03, 0.32), iron, 0, -0.19, 0));
  lantern.add(mesh(new THREE.BoxGeometry(0.32, 0.026, 0.32), iron, 0, 0.19, 0));
  const cap = mesh(new THREE.ConeGeometry(0.2, 0.14, 4), iron, 0, 0.29, 0);
  cap.rotation.y = Math.PI / 4;
  lantern.add(cap);
  lantern.add(mesh(new THREE.TorusGeometry(0.085, 0.018, 5, 10), iron, 0, 0.4, 0));
  lantern.add(mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 5), iron, 0, 0.52, 0));
  return lantern;
}

function makePlayerFallback(tex: TextureSet, armored: boolean): THREE.Group {
  const g = new THREE.Group();
  const plate = painted({
    color: armored ? 0x9ec0d8 : 0x8a7458,
    map: armored ? tex.plate : tex.leather,
    metalness: armored ? 0.46 : 0.12,
    roughness: armored ? 0.62 : 0.7,
    emissive: armored ? 0x142838 : 0x000000,
    emissiveIntensity: armored ? 0.04 : 0,
    flat: false,
  });
  const trim = painted({ color: 0xd4b05a, map: tex.plate, metalness: 0.48, roughness: 0.58, flat: false });
  const chain = painted({ color: 0x8a929c, map: tex.chain, metalness: 0.46, roughness: 0.58, flat: false });
  const cloth = painted({ color: 0x6e2840, map: tex.cloth, roughness: 0.86, side: THREE.DoubleSide, emissive: 0x2a1018, emissiveIntensity: 0.08 });
  const leather = painted({ color: 0x6a4428, map: tex.leather, roughness: 0.75, flat: false });
  const tabard = painted({ color: 0x243044, map: tex.cloth, roughness: 0.88 });
  const dark = painted({ color: 0x0c0c12, roughness: 0.35 });
  const limb = armored ? plate : leather;

  g.add(mesh(new THREE.BoxGeometry(0.26, 0.1, 0.4), plate, -0.17, 0.06, 0.06));
  g.add(mesh(new THREE.BoxGeometry(0.26, 0.1, 0.4), plate, 0.17, 0.06, 0.06));
  g.add(mesh(new THREE.BoxGeometry(0.22, 0.06, 0.14), trim, -0.17, 0.11, 0.24));
  g.add(mesh(new THREE.BoxGeometry(0.22, 0.06, 0.14), trim, 0.17, 0.11, 0.24));
  g.add(mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.4, 8), limb, -0.17, 0.34, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.4, 8), limb, 0.17, 0.34, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.12, 8), plate, -0.17, 0.56, 0.02));
  g.add(mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.12, 8), plate, 0.17, 0.56, 0.02));
  g.add(mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.28, 8), limb, -0.17, 0.74, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.28, 8), limb, 0.17, 0.74, 0));
  g.add(mesh(new THREE.BoxGeometry(0.24, 0.18, 0.08), plate, -0.17, 0.7, 0.14));
  g.add(mesh(new THREE.BoxGeometry(0.24, 0.18, 0.08), plate, 0.17, 0.7, 0.14));

  const torso = new THREE.Group();
  torso.name = "torso";
  torso.add(mesh(lathe([[0.24, 0], [0.33, 0.1], [0.36, 0.3], [0.34, 0.5], [0.28, 0.62]], 14), plate, 0, 0.82, 0));
  torso.add(mesh(lathe([[0.26, 0], [0.32, 0.08], [0.3, 0.16]], 12), plate, 0, 1.4, 0));
  torso.add(mesh(new THREE.BoxGeometry(0.52, 0.42, 0.06), plate, 0, 1.16, -0.28));
  torso.add(mesh(new THREE.BoxGeometry(0.4, 0.04, 0.03), trim, 0, 1.28, -0.32));
  torso.add(mesh(new THREE.BoxGeometry(0.08, 0.46, 0.04), trim, 0, 1.16, 0.32));
  torso.add(mesh(new THREE.TorusGeometry(0.3, 0.018, 6, 14), trim, 0, 1.36, 0.02));
  torso.add(mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.16, 10), chain, 0, 0.86, 0));
  torso.add(mesh(new THREE.BoxGeometry(0.26, 0.7, 0.03), tabard, 0, 0.9, 0.3));
  torso.add(mesh(new THREE.BoxGeometry(0.035, 0.26, 0.02), trim, 0, 1.02, 0.32));
  torso.add(mesh(new THREE.BoxGeometry(0.14, 0.035, 0.02), trim, 0, 1.1, 0.32));
  torso.add(mesh(new THREE.BoxGeometry(0.14, 0.4, 0.03), tabard, -0.15, 0.6, 0.24));
  torso.add(mesh(new THREE.BoxGeometry(0.14, 0.4, 0.03), tabard, 0.15, 0.6, 0.24));
  torso.add(mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 10), leather, 0, 0.8, 0));
  torso.add(mesh(new THREE.BoxGeometry(0.16, 0.12, 0.05), trim, 0, 0.8, 0.3));
  g.add(torso);

  const helm = new THREE.Group();
  helm.name = "head";
  helm.add(mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.28, 10), plate, 0, 0.02, 0));
  helm.add(mesh(new THREE.SphereGeometry(0.21, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), plate, 0, 0.14, 0));
  const peak = mesh(new THREE.ConeGeometry(0.07, 0.16, 6), plate, 0, 0.34, -0.02);
  peak.rotation.x = -0.25;
  helm.add(peak);
  helm.add(mesh(new THREE.BoxGeometry(0.4, 0.06, 0.08), plate, 0, 0.1, 0.18));
  helm.add(mesh(new THREE.BoxGeometry(0.28, 0.028, 0.03), dark, 0, 0.07, 0.22));
  helm.add(mesh(new THREE.BoxGeometry(0.045, 0.2, 0.04), plate, 0, -0.02, 0.2));
  helm.add(mesh(new THREE.BoxGeometry(0.07, 0.22, 0.16), plate, -0.18, -0.02, 0.06));
  helm.add(mesh(new THREE.BoxGeometry(0.07, 0.22, 0.16), plate, 0.18, -0.02, 0.06));
  helm.add(mesh(new THREE.BoxGeometry(0.28, 0.1, 0.1), plate, 0, -0.14, 0.12));
  helm.add(mesh(new THREE.TorusGeometry(0.21, 0.016, 6, 12), trim, 0, 0.16, 0));
  helm.position.set(0, 1.64, 0.02);
  g.add(helm);
  g.add(mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.1, 8), chain, 0, 1.46, 0));

  if (armored) {
    g.add(pauldronPlate(plate, trim, -0.46, 1.44, 1.28));
    g.add(pauldronPlate(plate, trim, 0.46, 1.44, 1.28));
  } else {
    const padL = mesh(new THREE.SphereGeometry(0.16, 8, 6), leather, -0.42, 1.4, 0);
    padL.scale.set(1.15, 0.55, 1);
    const padR = mesh(new THREE.SphereGeometry(0.16, 8, 6), leather, 0.42, 1.4, 0);
    padR.scale.set(1.15, 0.55, 1);
    g.add(padL);
    g.add(padR);
  }

  g.add(mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.36, 8), limb, -0.48, 1.16, 0.02));
  g.add(mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.36, 8), limb, 0.48, 1.16, 0.02));
  g.add(mesh(new THREE.CylinderGeometry(0.07, 0.078, 0.26, 8), plate, -0.48, 0.86, 0.04));
  g.add(mesh(new THREE.CylinderGeometry(0.07, 0.078, 0.26, 8), plate, 0.48, 0.86, 0.04));
  g.add(mesh(new THREE.BoxGeometry(0.14, 0.12, 0.16), plate, -0.48, 0.66, 0.06));
  g.add(mesh(new THREE.BoxGeometry(0.14, 0.12, 0.16), plate, 0.48, 0.66, 0.06));

  const cloak = new THREE.Group();
  cloak.name = "cloak";
  const cloakBack = mesh(new THREE.PlaneGeometry(0.78, 1.28, 1, 5), cloth, 0, 0.78, -0.28);
  cloakBack.rotation.x = 0.12;
  cloak.add(cloakBack);
  const cloakL = mesh(new THREE.PlaneGeometry(0.28, 1.22), cloth, -0.36, 0.76, -0.16);
  cloakL.rotation.y = 0.7;
  cloakL.rotation.x = 0.12;
  const cloakR = mesh(new THREE.PlaneGeometry(0.28, 1.22), cloth, 0.36, 0.76, -0.16);
  cloakR.rotation.y = -0.7;
  cloakR.rotation.x = 0.12;
  cloak.add(cloakL);
  cloak.add(cloakR);
  cloak.add(mesh(new THREE.BoxGeometry(0.72, 0.05, 0.05), trim, 0, 1.4, -0.14));
  g.add(cloak);
  g.add(mesh(new THREE.SphereGeometry(0.04, 6, 5), trim, -0.16, 1.42, -0.04));
  g.add(mesh(new THREE.SphereGeometry(0.04, 6, 5), trim, 0.16, 1.42, -0.04));

  const blade = weaponBlade(tex, false);
  blade.name = "weapon-light";
  blade.position.set(0.58, 0.78, 0.22);
  blade.rotation.z = -0.55;
  blade.rotation.y = 0.35;
  blade.rotation.x = 0.12;
  blade.scale.setScalar(1.28);
  g.add(blade);
  const maul = weaponBlade(tex, true);
  maul.name = "weapon-heavy";
  maul.position.set(0.54, 0.98, 0.16);
  maul.rotation.z = -0.22;
  maul.scale.setScalar(1.12);
  maul.visible = false;
  g.add(maul);
  const weapon = new THREE.Group();
  weapon.name = "weapon";
  g.add(weapon);

  const slash = mesh(
    new THREE.TorusGeometry(0.85, 0.028, 5, 16, Math.PI * 0.9),
    painted({ color: 0xb8ffe0, emissive: 0x66e0aa, emissiveIntensity: 0.45, transparent: true }),
    0.2,
    1.15,
    0.55,
  );
  slash.name = "slash-arc";
  slash.rotation.y = 0.4;
  slash.visible = false;
  g.add(slash);

  const lantern = cageLantern(tex);
  lantern.position.set(-0.64, 0.62, 0.24);
  lantern.scale.setScalar(1.18);
  g.add(lantern);
  const torchLight = new THREE.PointLight(0xffb060, 0.22, 3.6, 2);
  torchLight.position.set(-0.58, 0.7, 0.16);
  g.add(torchLight);
  g.add(shadowDisc(0.62));
  return g;
}

export function makePlayer(tex: TextureSet, armored: boolean): THREE.Group {
  const model = cloneCharacterModel(armored ? "knight" : "knight_tunic");
  if (!model) return makePlayerFallback(tex, armored);
  const g = new THREE.Group();
  g.add(model);

  const blade = weaponBlade(tex, false);
  blade.name = "weapon-light";
  const bladeScale = 0.64;
  blade.scale.setScalar(bladeScale);
  // Hilt center is authored at local y=-0.26; seat that leather grip in the palm so the blade rises past the thumb.
  blade.rotation.set(0, 0, 0);
  blade.position.set(0.0, 0.26 * bladeScale, 0.0);
  const maul = weaponBlade(tex, true);
  maul.name = "weapon-heavy";
  const maulScale = 0.76;
  maul.scale.setScalar(maulScale);
  maul.rotation.set(0, 0, 0);
  maul.position.set(0.0, 0.0, 0.0);
  maul.visible = false;
  const weaponSocket = findNamed(model, "WeaponSocket");
  if (weaponSocket) {
    weaponSocket.add(blade);
    weaponSocket.add(maul);
  } else {
    blade.position.set(0.58, 0.78, 0.22);
    maul.position.set(0.54, 0.98, 0.16);
    g.add(blade);
    g.add(maul);
  }
  const weapon = new THREE.Group();
  weapon.name = "weapon";
  g.add(weapon);

  const slash = mesh(
    new THREE.TorusGeometry(0.85, 0.028, 5, 16, Math.PI * 0.9),
    painted({ color: 0xb8ffe0, emissive: 0x66e0aa, emissiveIntensity: 0.45, transparent: true }),
    0.2,
    1.15,
    0.55,
  );
  slash.name = "slash-arc";
  slash.rotation.y = 0.4;
  slash.visible = false;
  g.add(slash);

  const lantern = cageLantern(tex);
  const lanternScale = 0.78;
  lantern.scale.setScalar(lanternScale);
  // Top ring is authored at local y=0.40; seat that ring on the curled fingers.
  lantern.rotation.set(0, 0, 0);
  lantern.position.set(0.0, -0.40 * lanternScale, 0.0);
  const lanternSocket = findNamed(model, "LanternSocket");
  if (lanternSocket) lanternSocket.add(lantern);
  else {
    lantern.position.set(-0.64, 0.62, 0.24);
    g.add(lantern);
  }
  setCharacterHands(model, "lantern", "weapon");
  const torchLight = new THREE.PointLight(0xffb060, 0.22, 3.6, 2);
  torchLight.position.set(-0.58, 0.7, 0.16);
  g.add(torchLight);
  g.add(shadowDisc(0.62));
  return g;
}

function makeEnemyFallback(archetype: EnemyArchetype, tex: TextureSet): { group: THREE.Group; parts: BodyPart[] } {
  const g = new THREE.Group();
  const parts: BodyPart[] = [];
  const addPart = (id: BodyPartId, m: THREE.Object3D, hp: number) => {
    m.name = id;
    g.add(m);
    parts.push({ id, mesh: m, hp, maxHp: hp, severed: false });
  };

  if (archetype === "goblin") {
    const skin = painted({ color: 0x6f9a3c, map: tex.goblin, roughness: 0.68, flat: true });
    const leather = painted({ color: 0x5a3820, map: tex.leather, roughness: 0.78, flat: true });
    const rag = painted({ color: 0x3e2a1c, map: tex.cloth, roughness: 0.9 });
    const iron = painted({ color: 0x8a9098, map: tex.plate, metalness: 0.55, roughness: 0.42, flat: true });
    const gold = painted({ color: 0xc4a050, metalness: 0.6, roughness: 0.35, flat: true });
    const torso = new THREE.Group();
    torso.add(mesh(new THREE.BoxGeometry(0.42, 0.4, 0.28), skin, 0, 0.18, 0));
    torso.add(mesh(new THREE.BoxGeometry(0.36, 0.22, 0.26), skin, 0, -0.08, 0.02));
    torso.add(mesh(new THREE.BoxGeometry(0.4, 0.28, 0.08), rag, 0, 0.12, 0.14));
    const strap = mesh(new THREE.BoxGeometry(0.5, 0.07, 0.06), leather, 0.02, 0.22, 0.12);
    strap.rotation.z = 0.55;
    torso.add(strap);
    torso.add(mesh(new THREE.BoxGeometry(0.44, 0.07, 0.3), leather, 0, -0.04, 0));
    torso.add(mesh(new THREE.BoxGeometry(0.1, 0.08, 0.05), gold, 0.02, -0.04, 0.16));
    torso.position.set(0, 0.78, 0.06);
    torso.rotation.x = 0.28;
    addPart("torso", torso, 28);
    const head = new THREE.Group();
    const skull = mesh(new THREE.SphereGeometry(0.26, 6, 5), skin, 0, 0.02, 0.04);
    skull.scale.set(1.12, 0.92, 1.18);
    head.add(skull);
    const gobFace = faceCard(tex.goblinFace, 0.5, 0.52);
    gobFace.position.set(0, -0.02, 0.3);
    head.add(gobFace);
    const brow = mesh(new THREE.BoxGeometry(0.38, 0.08, 0.14), skin, 0, 0.1, 0.18);
    brow.rotation.x = -0.35;
    head.add(brow);
    head.add(mesh(new THREE.BoxGeometry(0.22, 0.08, 0.12), skin, 0, -0.12, 0.2));
    const tooth = painted({ color: 0xf0e6c8, roughness: 0.45 });
    const toothL = mesh(new THREE.ConeGeometry(0.018, 0.08, 4), tooth, -0.04, -0.14, 0.28);
    toothL.rotation.x = 0.4;
    const toothR = mesh(new THREE.ConeGeometry(0.018, 0.08, 4), tooth, 0.04, -0.14, 0.28);
    toothR.rotation.x = 0.4;
    head.add(toothL);
    head.add(toothR);
    head.add(mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.12, 6), skin, 0, -0.2, -0.02));
    const earL = mesh(new THREE.ConeGeometry(0.07, 0.62, 5), skin, -0.3, 0.16, -0.02);
    earL.rotation.z = 1.15;
    earL.rotation.y = -0.35;
    const earR = mesh(new THREE.ConeGeometry(0.07, 0.62, 5), skin, 0.3, 0.16, -0.02);
    earR.rotation.z = -1.15;
    earR.rotation.y = 0.35;
    head.add(earL);
    head.add(earR);
    const eye = painted({ color: 0xffcc44, emissive: 0xffaa22, emissiveIntensity: 0.4 });
    const eyeL = mesh(new THREE.SphereGeometry(0.032, 6, 5), eye, -0.075, 0.03, 0.24);
    eyeL.scale.set(1.15, 0.62, 0.8);
    const eyeR = mesh(new THREE.SphereGeometry(0.032, 6, 5), eye, 0.075, 0.03, 0.24);
    eyeR.scale.set(1.15, 0.62, 0.8);
    head.add(eyeL);
    head.add(eyeR);
    head.position.set(0, 1.22, 0.18);
    addPart("head", head, 12);
    const leftArm = new THREE.Group();
    leftArm.add(mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.4, 7), skin, 0, 0, 0));
    leftArm.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 7), iron, 0, -0.18, 0));
    leftArm.add(mesh(new THREE.SphereGeometry(0.06, 6, 5), skin, 0, -0.28, 0.03));
    leftArm.position.set(-0.3, 0.86, 0.1);
    leftArm.rotation.x = 0.35;
    leftArm.rotation.z = 0.18;
    addPart("leftArm", leftArm, 10);
    const rightArm = new THREE.Group();
    rightArm.add(mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.4, 7), skin, 0, 0, 0));
    rightArm.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 7), iron, 0, -0.18, 0));
    const blade = painted({ color: 0xd8e0e8, map: tex.plate, metalness: 0.68, roughness: 0.3, flat: true });
    rightArm.add(mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.16, 6), leather, 0.02, -0.3, 0.04));
    const scim = new THREE.Shape();
    scim.moveTo(0, 0);
    scim.quadraticCurveTo(0.22, 0.18, 0.08, 0.62);
    scim.lineTo(0.0, 0.58);
    scim.quadraticCurveTo(0.1, 0.2, -0.04, 0.02);
    scim.closePath();
    const scimGeo = new THREE.ExtrudeGeometry(scim, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 1 });
    const scimitar = mesh(scimGeo, blade, 0.02, -0.18, 0.12);
    scimitar.rotation.z = -1.15;
    scimitar.rotation.y = 0.25;
    scimitar.scale.setScalar(1.35);
    rightArm.add(scimitar);
    rightArm.add(mesh(new THREE.BoxGeometry(0.05, 0.08, 0.02), blade, 0.16, -0.52, 0.1));
    rightArm.position.set(0.3, 0.86, 0.1);
    rightArm.rotation.x = -0.2;
    addPart("rightArm", rightArm, 10);
    addPart("leftLeg", mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.4, 7), leather, -0.12, 0.28, 0.02), 12);
    addPart("rightLeg", mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.4, 7), leather, 0.12, 0.28, 0.02), 12);
    g.add(mesh(new THREE.BoxGeometry(0.14, 0.08, 0.2), leather, -0.12, 0.05, 0.06));
    g.add(mesh(new THREE.BoxGeometry(0.14, 0.08, 0.2), leather, 0.12, 0.05, 0.06));
    g.add(mesh(new THREE.BoxGeometry(0.26, 0.24, 0.06), rag, 0, 0.5, 0.16));
  } else if (archetype === "skeleton") {
    const bone = painted({ color: 0xe8e0cc, map: tex.bone, roughness: 0.5, flat: true });
    const skullMap = painted({ color: 0xf4ecd8, map: tex.skull, roughness: 0.48 });
    const hood = painted({ color: 0x3a3048, map: tex.cloth, roughness: 0.9, side: THREE.DoubleSide });
    const rust = painted({ color: 0x6a4a38, map: tex.plate, metalness: 0.42, roughness: 0.52, flat: true });
    const cavity = painted({ color: 0x0c0a10, roughness: 0.95 });
    const torso = new THREE.Group();
    torso.add(mesh(new THREE.BoxGeometry(0.08, 0.62, 0.08), bone, 0, 0, -0.02));
    torso.add(mesh(new THREE.BoxGeometry(0.28, 0.52, 0.12), cavity, 0, 0.02, -0.04));
    for (let i = 0; i < 6; i++) {
      const rib = mesh(new THREE.TorusGeometry(0.24 - i * 0.01, 0.034, 5, 12, Math.PI), bone, 0, 0.24 - i * 0.07, 0.06);
      rib.rotation.x = Math.PI / 2;
      torso.add(rib);
    }
    torso.add(mesh(new THREE.BoxGeometry(0.36, 0.08, 0.18), rust, 0, -0.3, 0));
    torso.add(mesh(new THREE.BoxGeometry(0.12, 0.22, 0.06), rust, -0.14, -0.44, 0.04));
    torso.add(mesh(new THREE.BoxGeometry(0.12, 0.22, 0.06), rust, 0.14, -0.44, 0.04));
    torso.position.set(0, 1.12, 0);
    addPart("torso", torso, 22);
    const head = new THREE.Group();
    const cranium = mesh(new THREE.SphereGeometry(0.22, 12, 10), skullMap, 0, 0.04, 0.02);
    cranium.scale.set(0.98, 1.08, 1.02);
    head.add(cranium);
    const skullFace = faceCard(tex.skullFace, 0.5, 0.54);
    skullFace.position.set(0, 0.0, 0.26);
    head.add(skullFace);
    head.add(mesh(new THREE.BoxGeometry(0.16, 0.08, 0.12), bone, 0, -0.14, 0.12));
    const hoodCap = mesh(new THREE.ConeGeometry(0.345, 0.6, 6), hood, 0, 0.32, -0.06);
    hoodCap.rotation.x = -0.18;
    head.add(hoodCap);
    head.add(mesh(new THREE.BoxGeometry(0.54, 0.48, 0.12), hood, 0, -0.04, -0.26));
    const drapeL = mesh(new THREE.BoxGeometry(0.16, 0.58, 0.18), hood, -0.26, -0.1, -0.02);
    drapeL.rotation.z = 0.2;
    const drapeR = mesh(new THREE.BoxGeometry(0.16, 0.58, 0.18), hood, 0.26, -0.1, -0.02);
    drapeR.rotation.z = -0.2;
    head.add(drapeL);
    head.add(drapeR);
    const cowl = mesh(new THREE.TorusGeometry(0.26, 0.052, 5, 10, Math.PI), hood, 0, 0.0, 0.06);
    cowl.rotation.x = 0.55;
    head.add(cowl);
    const socket = painted({ color: 0x9af4ff, emissive: 0x44c8ff, emissiveIntensity: 0.7 });
    head.add(mesh(new THREE.SphereGeometry(0.026, 6, 5), socket, -0.065, 0.05, 0.22));
    head.add(mesh(new THREE.SphereGeometry(0.026, 6, 5), socket, 0.065, 0.05, 0.22));
    head.position.set(0, 1.58, 0.02);
    addPart("head", head, 10);
    addPart("leftArm", mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.58, 6), bone, -0.28, 1.02, 0), 8);
    const rightArm = new THREE.Group();
    rightArm.add(mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.58, 6), bone, 0, 0, 0));
    const steel = painted({ color: 0xe4eef6, map: tex.plate, metalness: 0.7, roughness: 0.24, flat: true });
    const ice = painted({ color: 0xb8f0ff, emissive: 0x4ab0e0, emissiveIntensity: 0.22, metalness: 0.35, roughness: 0.26 });
    rightArm.add(mesh(new THREE.BoxGeometry(0.32, 0.045, 0.07), rust, 0.02, -0.3, 0.04));
    rightArm.add(mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.18, 6), painted({ color: 0x3a2a22, map: tex.leather }), 0.02, -0.4, 0.04));
    const gs = new THREE.Shape();
    gs.moveTo(-0.05, 0);
    gs.lineTo(0.05, 0);
    gs.lineTo(0.026, 0.98);
    gs.lineTo(0, 1.16);
    gs.lineTo(-0.026, 0.98);
    gs.closePath();
    const gsGeo = new THREE.ExtrudeGeometry(gs, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 });
    const greatsword = mesh(gsGeo, steel, 0.1, -0.42, 0.1);
    greatsword.rotation.z = -0.28;
    greatsword.rotation.y = 0.35;
    greatsword.scale.setScalar(1.15);
    rightArm.add(greatsword);
    rightArm.add(mesh(new THREE.BoxGeometry(0.014, 0.9, 0.01), ice, 0.1, 0.14, 0.12));
    rightArm.position.set(0.3, 1.02, 0.06);
    rightArm.rotation.x = -0.18;
    addPart("rightArm", rightArm, 8);
    addPart("leftLeg", mesh(new THREE.CylinderGeometry(0.04, 0.048, 0.62, 6), bone, -0.12, 0.36, 0), 10);
    addPart("rightLeg", mesh(new THREE.CylinderGeometry(0.04, 0.048, 0.62, 6), bone, 0.12, 0.36, 0), 10);
    g.add(mesh(new THREE.BoxGeometry(0.12, 0.08, 0.18), rust, -0.12, 0.05, 0.04));
    g.add(mesh(new THREE.BoxGeometry(0.12, 0.08, 0.18), rust, 0.12, 0.05, 0.04));
    const cloak = mesh(new THREE.PlaneGeometry(0.92, 1.38), hood, 0, 0.98, -0.22);
    g.add(mesh(new THREE.BoxGeometry(0.84, 0.18, 0.22), hood, 0, 1.42, -0.08));
    cloak.rotation.x = 0.08;
    g.add(cloak);
    const cloakL = mesh(new THREE.PlaneGeometry(0.32, 1.12), hood, -0.32, 0.92, -0.08);
    cloakL.rotation.y = 0.7;
    const cloakR = mesh(new THREE.PlaneGeometry(0.32, 1.12), hood, 0.32, 0.92, -0.08);
    cloakR.rotation.y = -0.7;
    g.add(cloakL);
    g.add(cloakR);
    g.add(pauldronPlate(rust, rust, -0.3, 1.34, 0.9));
    g.add(pauldronPlate(rust, rust, 0.3, 1.34, 0.9));
    const spL = mesh(new THREE.ConeGeometry(0.045, 0.22, 5), rust, -0.36, 1.5, 0);
    spL.rotation.z = 0.8;
    const spR = mesh(new THREE.ConeGeometry(0.045, 0.22, 5), rust, 0.36, 1.5, 0);
    spR.rotation.z = -0.8;
    g.add(spL);
    g.add(spR);
  } else {
    const plate = painted({ color: 0x6a727c, map: tex.plate, metalness: 0.44, roughness: 0.62, flat: true });
    const skin = painted({ color: 0x5f9440, map: tex.goblin, roughness: 0.64, flat: true });
    const fur = painted({ color: 0x4a3220, map: tex.cloth, roughness: 0.88 });
    const chain = painted({ color: 0x6a7078, map: tex.chain, metalness: 0.5, roughness: 0.48, flat: true });
    const torso = new THREE.Group();
    torso.add(mesh(new THREE.BoxGeometry(0.78, 0.7, 0.46), skin, 0, 0.1, 0));
    torso.add(mesh(new THREE.BoxGeometry(0.84, 0.42, 0.12), plate, 0, 0.22, 0.24));
    torso.add(mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), plate, -0.22, 0.3, 0.31));
    torso.add(mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), plate, 0.22, 0.3, 0.31));
    torso.add(mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), plate, -0.22, 0.12, 0.31));
    torso.add(mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), plate, 0.22, 0.12, 0.31));
    torso.add(mesh(new THREE.BoxGeometry(0.7, 0.1, 0.4), plate, 0, 0.46, 0.02));
    torso.add(mesh(new THREE.BoxGeometry(0.62, 0.22, 0.4), chain, 0, -0.28, 0));
    torso.add(mesh(new THREE.BoxGeometry(0.66, 0.2, 0.42), fur, 0, -0.4, 0));
    torso.position.set(0, 1.18, 0);
    addPart("torso", torso, 55);
    g.add(mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.18, 7), skin, 0, 1.6, 0.06));
    const head = new THREE.Group();
    const skull = mesh(new THREE.SphereGeometry(0.3, 6, 5), skin, 0, 0, 0.02);
    skull.scale.set(1.16, 0.9, 1.12);
    head.add(skull);
    const orcFace = faceCard(tex.orcFace, 0.56, 0.56);
    orcFace.position.set(0, -0.02, 0.3);
    head.add(orcFace);
    const orcBrow = mesh(new THREE.BoxGeometry(0.36, 0.09, 0.14), skin, 0, 0.08, 0.16);
    orcBrow.rotation.x = -0.4;
    head.add(orcBrow);
    head.add(mesh(new THREE.BoxGeometry(0.26, 0.12, 0.16), skin, 0, -0.14, 0.16));
    const eye = painted({ color: 0xffcc66, emissive: 0xaa6622, emissiveIntensity: 0.32 });
    const orcEyeL = mesh(new THREE.SphereGeometry(0.028, 6, 5), eye, -0.08, 0.02, 0.24);
    orcEyeL.scale.set(1.2, 0.55, 0.8);
    const orcEyeR = mesh(new THREE.SphereGeometry(0.028, 6, 5), eye, 0.08, 0.02, 0.24);
    orcEyeR.scale.set(1.2, 0.55, 0.8);
    head.add(orcEyeL);
    head.add(orcEyeR);
    const ivory = painted({ color: 0xf0e4c8, roughness: 0.4 });
    const tuskL = mesh(new THREE.ConeGeometry(0.055, 0.42, 6), ivory, -0.13, -0.08, 0.24);
    tuskL.rotation.x = 0.35;
    tuskL.rotation.z = 0.2;
    const tuskR = mesh(new THREE.ConeGeometry(0.055, 0.42, 6), ivory, 0.13, -0.08, 0.24);
    tuskR.rotation.x = 0.4;
    tuskR.rotation.z = -0.18;
    head.add(tuskL);
    head.add(tuskR);
    head.position.set(0, 1.86, 0.06);
    addPart("head", head, 18);
    const leftArm = new THREE.Group();
    leftArm.add(mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.62, 8), skin, 0, 0, 0));
    leftArm.add(mesh(new THREE.SphereGeometry(0.1, 7, 6), skin, 0, -0.38, 0.02));
    leftArm.position.set(-0.56, 1.22, 0);
    addPart("leftArm", leftArm, 16);
    const rightArm = new THREE.Group();
    rightArm.add(mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.62, 8), skin, 0, 0, 0));
    rightArm.add(mesh(new THREE.SphereGeometry(0.1, 7, 6), skin, 0.02, -0.38, 0.02));
    rightArm.add(mesh(new THREE.CylinderGeometry(0.038, 0.046, 1.05, 6), painted({ color: 0x4a3020, map: tex.wood }), 0.08, -0.42, 0.16));
    const axe = new THREE.Shape();
    axe.moveTo(0.02, -0.16);
    axe.lineTo(0.42, -0.28);
    axe.lineTo(0.5, -0.02);
    axe.lineTo(0.4, 0.26);
    axe.lineTo(0.02, 0.16);
    axe.closePath();
    const axeGeo = new THREE.ExtrudeGeometry(axe, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 1 });
    const axeHead = mesh(axeGeo, plate, 0.1, -0.78, 0.18);
    axeHead.rotation.y = 0.35;
    axeHead.rotation.z = -0.2;
    axeHead.scale.setScalar(1.28);
    rightArm.add(axeHead);
    rightArm.add(mesh(new THREE.BoxGeometry(0.1, 0.18, 0.08), plate, 0.06, -0.78, 0.16));
    rightArm.position.set(0.56, 1.28, 0.04);
    rightArm.rotation.x = -0.28;
    rightArm.rotation.z = 1.22;
    rightArm.rotation.y = 0.18;
    addPart("rightArm", rightArm, 16);
    addPart("leftLeg", mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.58, 8), skin, -0.22, 0.38, 0), 18);
    addPart("rightLeg", mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.58, 8), skin, 0.22, 0.38, 0), 18);
    g.add(mesh(new THREE.BoxGeometry(0.24, 0.12, 0.32), plate, -0.22, 0.07, 0.04));
    g.add(mesh(new THREE.BoxGeometry(0.24, 0.12, 0.32), plate, 0.22, 0.07, 0.04));
    g.add(pauldronPlate(plate, plate, -0.52, 1.62, 1.32));
    g.add(pauldronPlate(plate, plate, 0.52, 1.62, 1.32));
    const spikeL = mesh(new THREE.ConeGeometry(0.07, 0.32, 5), plate, -0.74, 1.82, 0);
    spikeL.rotation.z = 0.95;
    const spikeR = mesh(new THREE.ConeGeometry(0.07, 0.32, 5), plate, 0.74, 1.82, 0);
    spikeR.rotation.z = -0.95;
    g.add(spikeL);
    g.add(spikeR);
  }
  if (archetype === "skeleton") g.scale.setScalar(1.3);
  if (archetype === "goblin") g.scale.setScalar(1.18);
  if (archetype === "brute") g.scale.setScalar(1.16);
  g.add(shadowDisc(archetype === "brute" ? 0.85 : 0.55));
  return { group: g, parts };
}

function enemyModelId(archetype: EnemyArchetype): "orc_brute" | "skeleton_knight" | "goblin_raider" | "ice_skeleton" | "nordic_draugr" | "frost_lich" | "ogre" {
  if (archetype === "brute") return "orc_brute";
  if (archetype === "skeleton") return "skeleton_knight";
  if (archetype === "ice_skeleton") return "ice_skeleton";
  if (archetype === "draugr") return "nordic_draugr";
  if (archetype === "lich") return "frost_lich";
  if (archetype === "ogre") return "ogre";
  return "goblin_raider";
}

const KEYWORD_TINT_TAGS = new Set<KeywordId>(["frost", "fire", "venom", "poison", "void", "storm", "arcane"]);

/** Light keyword wash and emissive accent that leaves packed albedo readable. */
export function tintPackedEnemy(root: THREE.Object3D, tags: readonly KeywordId[]): void {
  const tintTags = tags.filter((tag) => KEYWORD_TINT_TAGS.has(tag));
  if (tintTags.length === 0) return;
  const tint = new THREE.Color(combinedTint(tintTags, 0xffffff));
  const strength = tintTags.includes("void") ? 0.16 : 0.1;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const material of mats) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue;
      material.color.lerp(tint, strength);
      const eye = material.name.toLowerCase().includes("eye");
      if (eye) {
        material.emissive.lerp(tint, 0.45);
        material.emissiveIntensity = Math.max(material.emissiveIntensity, 0.42);
      }
      material.needsUpdate = true;
    }
  });
}

export function addEnemyRarityAura(root: THREE.Object3D, rarity: EnemyRarity, radius: number): void {
  if (rarity === "normal" || root.getObjectByName("rarity-aura")) return;
  const color = rarity === "boss" ? 0xfbbf24 : rarity === "elite" ? 0xc084fc : 0x4ade80;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.72, radius, 20),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  ring.name = "rarity-aura";
  root.add(ring);
}

export function enemyBodyHeight(archetype: EnemyArchetype | null): number {
  if (archetype === "ogre") return 0.92;
  if (archetype === "ent") return 1.15;
  if (archetype === "boar") return 0.4;
  if (archetype === "plant") return 0.42;
  if (archetype === "spider") return 0.28;
  if (archetype === "thrall") return 0.52;
  if (archetype === "brute") return 0.7;
  if (archetype === "lich") return 1.18;
  if (archetype === "draugr") return 0.5;
  return 0.55;
}

export function makeEnemy(
  archetype: EnemyArchetype,
  tex: TextureSet,
  tags: readonly KeywordId[] = [],
): { group: THREE.Group; parts: BodyPart[] } {
  if (archetype === "spider") return makeSpider(tags);
  if (archetype === "thrall") return makeThrall(tags);
  if (archetype === "boar") return makeBoar();
  if (archetype === "ent") return makeEnt();
  if (archetype === "plant") return makePlant();
  const model = cloneCharacterModel(enemyModelId(archetype));
  if (!model) {
    if (archetype === "ogre") return makeOgre(tags);
    return makeEnemyFallback(archetype === "goblin" || archetype === "brute" ? archetype : "skeleton", tex);
  }
  const g = new THREE.Group();
  // Blender exports are already metres, feet at Y=0, facing +Z. Leave that scale alone.
  if (archetype === "skeleton" || archetype === "ice_skeleton") model.scale.setScalar(1.22);
  if (archetype === "goblin") model.scale.setScalar(model.userData.authoredHands ? 1.0 : 1.16);
  if (archetype === "brute") model.scale.setScalar(1.18);
  if (archetype === "draugr") model.scale.setScalar(model.userData.authoredHands ? 1.0 : 1.2);
  if (archetype === "lich") model.scale.setScalar(model.userData.authoredHands ? 1.0 : 1.16);
  if (archetype === "ogre") model.scale.setScalar(1.0);
  g.add(model);
  if (archetype === "draugr" || archetype === "ogre") tintPackedEnemy(model, tags);
  if (archetype === "lich") setCharacterHands(model, "cast", "weapon");
  else setCharacterHands(model, "open", "weapon");
  if (archetype === "ice_skeleton") {
    model.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
        if (!mat.name.toLowerCase().includes("ice")) continue;
        mat.color.setHex(0x7fd8ff);
        mat.emissive.setHex(0x36a6e8);
        mat.emissiveIntensity = 0.10;
        mat.roughness = 0.34;
        mat.metalness = 0.12;
        mat.transparent = true;
        mat.opacity = 0.88;
        mat.depthWrite = false;
      }
    });
  }
  const parts: BodyPart[] = [];
  const bind = (pid: BodyPartId, names: string[], hp: number) => {
    const meshObj = findNamed(model, ...names);
    if (!meshObj) return;
    parts.push({ id: pid, mesh: meshObj, hp, maxHp: hp, severed: false });
  };
  if (archetype === "goblin") {
    bind("torso", ["Torso", "torso"], 28);
    bind("head", ["Head", "head"], 12);
    bind("leftArm", ["ArmL", "leftArm"], 10);
    bind("rightArm", ["ArmR", "rightArm"], 10);
    bind("leftLeg", ["LegL", "leftLeg"], 12);
    bind("rightLeg", ["LegR", "rightLeg"], 12);
  } else if (archetype === "skeleton" || archetype === "ice_skeleton") {
    bind("torso", ["Torso", "torso"], 22);
    bind("head", ["Head", "head"], 10);
    bind("leftArm", ["ArmL", "leftArm"], 8);
    bind("rightArm", ["ArmR", "rightArm"], 8);
    bind("leftLeg", ["LegL", "leftLeg"], 10);
    bind("rightLeg", ["LegR", "rightLeg"], 10);
  } else if (archetype === "lich") {
    bind("torso", ["Torso", "torso"], 34);
    bind("head", ["Head", "head"], 16);
    bind("leftArm", ["ArmL", "leftArm"], 12);
    bind("rightArm", ["ArmR", "rightArm"], 12);
    bind("leftLeg", ["LegL", "leftLeg"], 10);
    bind("rightLeg", ["LegR", "rightLeg"], 10);
  } else if (archetype === "draugr") {
    bind("torso", ["Torso", "torso"], 42);
    bind("head", ["Head", "head"], 16);
    bind("leftArm", ["ArmL", "leftArm"], 14);
    bind("rightArm", ["ArmR", "rightArm"], 14);
    bind("leftLeg", ["LegL", "leftLeg"], 16);
    bind("rightLeg", ["LegR", "rightLeg"], 16);
  } else if (archetype === "ogre") {
    bind("torso", ["Torso", "torso"], 120);
    bind("head", ["Head", "head"], 48);
    bind("leftArm", ["ArmL", "leftArm"], 36);
    bind("rightArm", ["ArmR", "rightArm"], 36);
    bind("leftLeg", ["LegL", "leftLeg"], 40);
    bind("rightLeg", ["LegR", "rightLeg"], 40);
    g.userData.ogreHeight = 3.42;
  } else {
    bind("torso", ["Torso", "torso"], 55);
    bind("head", ["Head", "head"], 18);
    bind("leftArm", ["ArmL", "leftArm"], 16);
    bind("rightArm", ["ArmR", "rightArm"], 16);
    bind("leftLeg", ["LegL", "leftLeg"], 18);
    bind("rightLeg", ["LegR", "rightLeg"], 18);
  }
  g.add(shadowDisc(archetype === "ogre" ? 1.15 : archetype === "brute" || archetype === "draugr" ? 0.85 : archetype === "lich" ? 0.7 : 0.55));
  void tex;
  return { group: g, parts };
}

export function makeWeaponMesh(heavy: boolean): THREE.Mesh {
  if (heavy) {
    return mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.85, 5), painted({ color: 0x6a6660, metalness: 0.5 }));
  }
  return mesh(new THREE.BoxGeometry(0.06, 0.85, 0.12), painted({ color: 0xd0d4dc, metalness: 0.5 }));
}

export function makeLootOrb(color: number): THREE.Mesh {
  return mesh(
    new THREE.OctahedronGeometry(0.16, 0),
    painted({ color, emissive: color, emissiveIntensity: 0.7, roughness: 0.28 }),
  );
}

export function makeSkyDome(tex: TextureSet): THREE.Group {
  const g = new THREE.Group();
  g.name = "sky-dome";
  const mat = new THREE.MeshBasicMaterial({
    map: tex.sky,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
  });
  g.add(new THREE.Mesh(new THREE.SphereGeometry(160, 40, 24), mat));
  const starCount = 980;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const u = Math.random();
    const v = Math.random() * 0.62;
    const theta = u * Math.PI * 2;
    const phi = v * Math.PI * 0.72;
    const r = 148;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi) * 0.85 + 8;
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const warm = Math.random() > 0.72;
    starCol[i * 3] = warm ? 1 : 0.86;
    starCol[i * 3 + 1] = warm ? 0.94 : 0.9;
    starCol[i * 3 + 2] = warm ? 0.82 : 1;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(starCol, 3));
  const starCanvas = document.createElement("canvas");
  starCanvas.width = 32;
  starCanvas.height = 32;
  const sctx = starCanvas.getContext("2d");
  if (sctx) {
    const sg = sctx.createRadialGradient(16, 16, 0, 16, 16, 14);
    sg.addColorStop(0, "rgba(255,255,255,1)");
    sg.addColorStop(0.28, "rgba(255,255,255,0.9)");
    sg.addColorStop(1, "rgba(255,255,255,0)");
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 32, 32);
  }
  const starMap = new THREE.CanvasTexture(starCanvas);
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({
      map: starMap,
      size: 2.4,
      sizeAttenuation: false,
      vertexColors: true,
      fog: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.95,
    }),
  );
  stars.name = "sky-stars";
  g.add(stars);
  const moonCanvas = document.createElement("canvas");
  moonCanvas.width = 256;
  moonCanvas.height = 256;
  const mctx = moonCanvas.getContext("2d");
  if (mctx) {
    mctx.clearRect(0, 0, 256, 256);
    const halo = mctx.createRadialGradient(128, 128, 70, 128, 128, 124);
    halo.addColorStop(0, "rgba(210, 232, 255, 0.0)");
    halo.addColorStop(0.62, "rgba(180, 214, 245, 0.28)");
    halo.addColorStop(1, "rgba(80, 120, 180, 0)");
    mctx.fillStyle = halo;
    mctx.fillRect(0, 0, 256, 256);
    const grad = mctx.createRadialGradient(112, 108, 10, 128, 128, 78);
    grad.addColorStop(0, "#f7fcff");
    grad.addColorStop(0.55, "#d7e8f6");
    grad.addColorStop(1, "#9eb6cc");
    mctx.fillStyle = grad;
    mctx.beginPath();
    mctx.arc(128, 128, 78, 0, Math.PI * 2);
    mctx.fill();
    const craters: [number, number, number][] = [
      [104, 108, 14],
      [148, 122, 11],
      [122, 150, 9],
      [156, 150, 7],
      [98, 142, 6],
      [136, 96, 5],
    ];
    for (const [cx, cy, r] of craters) {
      mctx.fillStyle = "rgba(120, 142, 164, 0.38)";
      mctx.beginPath();
      mctx.arc(cx, cy, r, 0, Math.PI * 2);
      mctx.fill();
      mctx.strokeStyle = "rgba(230, 240, 248, 0.35)";
      mctx.lineWidth = 1.5;
      mctx.beginPath();
      mctx.arc(cx - 1, cy - 1, r * 0.72, 0, Math.PI * 2);
      mctx.stroke();
    }
  }
  const moonTex = new THREE.CanvasTexture(moonCanvas);
  moonTex.colorSpace = THREE.SRGBColorSpace;
  const moon = new THREE.Mesh(
    new THREE.CircleGeometry(13, 32),
    new THREE.MeshBasicMaterial({ map: moonTex, transparent: true, fog: false, depthWrite: false }),
  );
  moon.name = "sky-moon";
  moon.position.set(18, 36, -88);
  moon.lookAt(0, 6, 0);
  g.add(moon);
  return g;
}
