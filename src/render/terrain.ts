import * as THREE from "three";
import type { BiomeId } from "../world/World";

const textures = new Map<BiomeId, { map: THREE.CanvasTexture; bump: THREE.CanvasTexture; rough: THREE.CanvasTexture }>();
const groundMats = new Map<BiomeId, THREE.MeshStandardMaterial>();
const groundGeos = new Map<string, THREE.PlaneGeometry>();
const windCache = new Map<string, THREE.MeshStandardMaterial>();
const geoCache = new Map<string, THREE.BufferGeometry>();
const poolMatCache = new Map<string, THREE.ShaderMaterial>();
const poolGeoCache = new Map<string, THREE.CircleGeometry>();
const ruinCache = new Map<BiomeId, THREE.Group>();
const windMats: THREE.MeshStandardMaterial[] = [];
const poolMats: THREE.ShaderMaterial[] = [];

const BIOMES: BiomeId[] = ["town", "meadow", "woods", "forest", "crypt", "mire", "void"];

const PALETTE: Record<BiomeId, { base: string; a: string; b: string; c: string; d: string }> = {
  town: { base: "#6a5a40", a: "#8d7852", b: "#3e3428", c: "#b09a70", d: "#4a4034" },
  meadow: { base: "#5f7a38", a: "#86a44c", b: "#3d5424", c: "#c4b06a", d: "#6a5430" },
  woods: { base: "#2a4630", a: "#3f6844", b: "#1a2c1c", c: "#6a5434", d: "#243828" },
  forest: { base: "#3a2418", a: "#6a3820", b: "#16100c", c: "#a05830", d: "#2a1810" },
  crypt: { base: "#8aa0b0", a: "#d5e4ee", b: "#5a7080", c: "#f2f8fc", d: "#6a8494" },
  mire: { base: "#243828", a: "#3d5a34", b: "#121c14", c: "#6a7a38", d: "#1c2818" },
  void: { base: "#1c1628", a: "#342848", b: "#0c0a14", c: "#5a48a0", d: "#241c34" },
};

function hash(n: number): number {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

function paint(biome: BiomeId): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const cached = textures.get(biome);
  if (cached) return cached;
  const size = 512;
  const canvas = document.createElement("canvas");
  const bumpCanvas = document.createElement("canvas");
  const roughCanvas = document.createElement("canvas");
  canvas.width = bumpCanvas.width = roughCanvas.width = size;
  canvas.height = bumpCanvas.height = roughCanvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const bump = bumpCanvas.getContext("2d")!;
  const rough = roughCanvas.getContext("2d")!;
  const pal = PALETTE[biome];
  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, size, size);
  bump.fillStyle = "#808080";
  bump.fillRect(0, 0, size, size);
  rough.fillStyle = "#d0d0d0";
  rough.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = hash(i * 3.1 + biome.length) * size;
    const y = hash(i * 7.7 + 2) * size;
    const tone = i % 4 === 0 ? pal.a : i % 4 === 1 ? pal.b : i % 4 === 2 ? pal.c : pal.d;
    ctx.fillStyle = tone;
    ctx.globalAlpha = 0.22 + hash(i) * 0.28;
    ctx.beginPath();
    ctx.ellipse(x, y, 8 + hash(i + 4) * 28, 5 + hash(i + 9) * 16, hash(i + 2) * Math.PI, 0, Math.PI * 2);
    ctx.fill();
    bump.fillStyle = i % 2 === 0 ? "#9a9a9a" : "#5c5c5c";
    bump.globalAlpha = 0.35;
    bump.beginPath();
    bump.ellipse(x, y, 6 + hash(i + 1) * 16, 4 + hash(i + 3) * 10, 0, 0, Math.PI * 2);
    bump.fill();
    rough.fillStyle = i % 3 === 0 ? "#f2f2f2" : "#b4b4b4";
    rough.globalAlpha = 0.4;
    rough.fillRect(x, y, 10 + hash(i) * 18, 6 + hash(i + 5) * 12);
  }

  ctx.globalAlpha = 0.55;
  ctx.lineWidth = biome === "town" ? 1.4 : 1.1;
  for (let i = 0; i < 180; i++) {
    const x = hash(i * 11.3) * size;
    const y = hash(i * 5.9 + 8) * size;
    ctx.strokeStyle = biome === "meadow" || biome === "woods" ? pal.a : pal.c;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 8, y - 10 - hash(i) * 16, x + hash(i + 1) * 6, y - 18 - hash(i + 2) * 14);
    ctx.stroke();
  }

  if (biome === "town" || biome === "crypt") {
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = pal.b;
    for (let y = 0; y < size; y += 28) {
      for (let x = 0; x < size; x += 36) {
        ctx.strokeRect(x + (y % 56 === 0 ? 0 : 16), y, 30, 22);
      }
    }
  }
  if (biome === "forest") {
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = "#1a100c";
    for (let i = 0; i < 40; i++) {
      ctx.beginPath();
      ctx.moveTo(hash(i) * size, hash(i + 3) * size);
      ctx.lineTo(hash(i + 1) * size, hash(i + 4) * size);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  bump.globalAlpha = 1;
  rough.globalAlpha = 1;

  const map = new THREE.CanvasTexture(canvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  const roughMap = new THREE.CanvasTexture(roughCanvas);
  for (const tex of [map, bumpMap, roughMap]) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(biome === "town" ? 10 : 8, biome === "town" ? 10 : 8);
    tex.anisotropy = 4;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  const packed = { map, bump: bumpMap, rough: roughMap };
  textures.set(biome, packed);
  return packed;
}

function groundMaterial(biome: BiomeId): THREE.MeshStandardMaterial {
  const cached = groundMats.get(biome);
  if (cached) return cached;
  const tex = paint(biome);
  const mat = new THREE.MeshStandardMaterial({
    map: tex.map,
    bumpMap: tex.bump,
    bumpScale: 0.045,
    roughnessMap: tex.rough,
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.02,
  });
  mat.userData.shared = true;
  groundMats.set(biome, mat);
  return mat;
}

function groundGeometry(size: number): THREE.PlaneGeometry {
  const key = size.toFixed(2);
  const cached = groundGeos.get(key);
  if (cached) return cached;
  const geo = new THREE.PlaneGeometry(size, size, 1, 1);
  geo.userData.shared = true;
  groundGeos.set(key, geo);
  return geo;
}

export function painterlyGround(biome: BiomeId, size: number): THREE.Mesh {
  const mesh = new THREE.Mesh(groundGeometry(size), groundMaterial(biome));
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  mesh.userData.painterly = true;
  return mesh;
}

export function applyPainterlyTown(mesh: THREE.Mesh): void {
  const mat = mesh.material;
  if (!(mat instanceof THREE.MeshStandardMaterial)) return;
  const tex = paint("town");
  mat.map = tex.map;
  mat.bumpMap = tex.bump;
  mat.bumpScale = 0.04;
  mat.roughnessMap = tex.rough;
  mat.color.setHex(0xffffff);
  mat.roughness = 0.92;
  mat.needsUpdate = true;
}

function windMaterial(color: number, emissive = 0x000000): THREE.MeshStandardMaterial {
  const key = `${color}:${emissive}`;
  const cached = windCache.get(key);
  if (cached) return cached;
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: emissive ? 0.45 : 0,
    roughness: 0.86,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  mat.customProgramCacheKey = () => "levels-clutter-wind";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = { value: 0 };
    mat.userData.shader = shader;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uWind;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         float sway = sin(uWind * 1.7 + instanceMatrix[3][0] * 0.35 + instanceMatrix[3][2] * 0.27) * 0.16;
         transformed.x += sway * max(transformed.y, 0.0);
         transformed.z += sway * 0.45 * max(transformed.y, 0.0);`,
      );
  };
  mat.userData.shared = true;
  windCache.set(key, mat);
  windMats.push(mat);
  return mat;
}

function cachedGeo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const cached = geoCache.get(key);
  if (cached) return cached;
  const geo = make();
  geo.userData.shared = true;
  geoCache.set(key, geo);
  return geo;
}

export function tickWind(time: number): void {
  for (const mat of windMats) {
    const shader = mat.userData.shader as { uniforms: { uWind: { value: number } } } | undefined;
    if (shader) shader.uniforms.uWind.value = time;
  }
  for (const mat of poolMats) mat.uniforms.uTime!.value = time;
}

function tuftGeometry(kind: "blade" | "fern" | "reed"): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const blades = kind === "fern" ? 5 : 4;
  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI;
    const w = kind === "reed" ? 0.035 : kind === "fern" ? 0.07 : 0.055;
    const h = kind === "reed" ? 0.95 : kind === "fern" ? 0.48 : 0.62;
    const cx = Math.cos(ang);
    const cz = Math.sin(ang);
    const base = positions.length / 3;
    const lean = kind === "fern" ? 0.16 : 0.08;
    positions.push(-cx * w, 0, -cz * w, cx * w, 0, cz * w, cx * w * 0.25 + lean, h, cz * w * 0.25, -cx * w * 0.25 + lean, h * 0.92, -cz * w * 0.25);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.userData.shared = true;
  return geo;
}

function sharedTuft(kind: "blade" | "fern" | "reed"): THREE.BufferGeometry {
  return cachedGeo(`tuft:${kind}`, () => tuftGeometry(kind));
}

function scatter(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  count: number,
  seed: number,
  cx: number,
  cz: number,
  size: number,
  yScale: number,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  let n = seed >>> 0;
  const rand = () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    dummy.position.set(cx + (rand() - 0.5) * size * 0.9, 0.02, cz + (rand() - 0.5) * size * 0.9);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    const s = 0.75 + rand() * 0.7;
    dummy.scale.set(s, yScale * (0.8 + rand() * 0.55), s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

function clutterLook(biome: BiomeId): { bladeColor: number; accent: number; emissive: number; kind: "blade" | "fern" | "reed"; primaryCount: number } {
  const bladeColor =
    biome === "meadow" ? 0x6f9a3c :
    biome === "woods" ? 0x3a6840 :
    biome === "forest" ? 0x5a2814 :
    biome === "crypt" ? 0xd5e8f2 :
    biome === "mire" ? 0x3f6230 :
    biome === "void" ? 0x4a3a78 :
    0x6a6248;
  const accent =
    biome === "meadow" ? 0xe0c45a :
    biome === "woods" ? 0x6a8a48 :
    biome === "forest" ? 0xff6a28 :
    biome === "crypt" ? 0xe8f6ff :
    biome === "mire" ? 0xc45a48 :
    biome === "void" ? 0x8a62ff :
    0x8a7858;
  const emissive = biome === "void" ? 0x6a40ff : biome === "forest" ? 0xff5a18 : 0x000000;
  const kind = biome === "mire" ? "reed" : biome === "woods" ? "fern" : "blade";
  const primaryCount = biome === "meadow" ? 140 : biome === "woods" ? 110 : 72;
  return { bladeColor, accent, emissive, kind, primaryCount };
}

export function makeClutterLayer(biome: BiomeId, seed: number, cx: number, cz: number, size: number, layer: 0 | 1): THREE.InstancedMesh {
  const look = clutterLook(biome);
  if (layer === 0) {
    if (biome === "crypt" || biome === "void") {
      const shard = cachedGeo(`shard:${biome}`, () => {
        const geo = new THREE.ConeGeometry(biome === "void" ? 0.07 : 0.05, biome === "void" ? 0.55 : 0.38, 5);
        geo.translate(0, 0.24, 0);
        return geo;
      });
      return scatter(shard, windMaterial(look.bladeColor, look.emissive), look.primaryCount, seed, cx, cz, size, 1);
    }
    return scatter(sharedTuft(look.kind), windMaterial(look.bladeColor, look.emissive), look.primaryCount, seed, cx, cz, size, 1);
  }
  if (biome === "crypt" || biome === "void") {
    const crystal = cachedGeo("crystal", () => {
      const geo = new THREE.OctahedronGeometry(0.12, 0);
      geo.translate(0, 0.12, 0);
      return geo;
    });
    return scatter(crystal, windMaterial(look.accent, biome === "void" ? 0x6a40ff : 0x88c8e8), 18, seed + 9, cx, cz, size, 1);
  }
  const accentGeo = cachedGeo(`accent:${biome === "mire" ? "mire" : "cone"}`, () => {
    const geo = biome === "mire" ? new THREE.SphereGeometry(0.09, 6, 5) : new THREE.ConeGeometry(0.045, 0.16, 5);
    geo.translate(0, biome === "mire" ? 0.08 : 0.42, 0);
    return geo;
  });
  return scatter(accentGeo, windMaterial(look.accent, biome === "forest" ? 0xff6a22 : 0x000000), biome === "meadow" ? 36 : 22, seed + 17, cx, cz, size, 1);
}

export function makeClutter(biome: BiomeId, seed: number, cx: number, cz: number, size: number): THREE.Group {
  const group = new THREE.Group();
  group.userData.clutter = biome;
  group.add(makeClutterLayer(biome, seed, cx, cz, size, 0));
  group.add(makeClutterLayer(biome, seed, cx, cz, size, 1));
  return group;
}

function poolMaterial(biome: "meadow" | "mire"): THREE.ShaderMaterial {
  const cached = poolMatCache.get(biome);
  if (cached) return cached;
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color(biome === "mire" ? 0x143018 : 0x163e58) },
      uShallow: { value: new THREE.Color(biome === "mire" ? 0x4a7a30 : 0x7eb8c4) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vec2 p = vUv - 0.5;
        float r = length(p) * 2.0;
        float ripple = sin(vWorld.x * 2.4 + uTime * 1.6) * sin(vWorld.z * 2.1 - uTime * 1.2);
        float ripple2 = sin((vWorld.x + vWorld.z) * 3.4 - uTime * 0.8);
        vec3 col = mix(uDeep, uShallow, 0.38 + ripple * 0.16 + ripple2 * 0.08);
        float shore = smoothstep(1.0, 0.62, r);
        float alpha = shore * (0.62 + (1.0 - r) * 0.22);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  mat.userData.shared = true;
  poolMatCache.set(biome, mat);
  poolMats.push(mat);
  return mat;
}

function poolGeometry(radius: number): THREE.CircleGeometry {
  const key = radius.toFixed(2);
  const cached = poolGeoCache.get(key);
  if (cached) return cached;
  const geo = new THREE.CircleGeometry(radius, 28);
  geo.userData.shared = true;
  poolGeoCache.set(key, geo);
  return geo;
}

export function makePool(biome: "meadow" | "mire", x: number, z: number, radius: number): THREE.Mesh {
  const mesh = new THREE.Mesh(poolGeometry(radius), poolMaterial(biome));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.045, z);
  mesh.userData.pool = true;
  mesh.renderOrder = 2;
  return mesh;
}

function markShared(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.geometry.userData.shared = true;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) mat.userData.shared = true;
  });
}

export function makeBiomeRuin(biome: BiomeId): THREE.Group {
  const cached = ruinCache.get(biome);
  if (cached) return cached.clone(true);
  const g = buildBiomeRuin(biome);
  markShared(g);
  ruinCache.set(biome, g);
  return g.clone(true);
}

function buildBiomeRuin(biome: BiomeId): THREE.Group {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({
    color: biome === "crypt" ? 0x8aa0b0 : biome === "void" ? 0x2a2438 : biome === "mire" ? 0x3a4a34 : 0x4a4034,
    roughness: 0.88,
    metalness: 0.03,
  });
  const moss = new THREE.MeshStandardMaterial({ color: biome === "forest" ? 0x3a2018 : 0x3d5a32, roughness: 0.92 });
  if (biome === "crypt") {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 2.4, 7), stone);
    pillar.position.y = 1.2;
    pillar.rotation.z = 0.08;
    pillar.castShadow = true;
    const broken = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 1.1, 7), stone);
    broken.position.set(0.7, 0.55, 0.15);
    broken.rotation.z = 0.35;
    broken.castShadow = true;
    g.add(pillar, broken);
  } else if (biome === "forest") {
    const wood = new THREE.MeshStandardMaterial({ color: 0x2a1810, roughness: 0.9 });
    for (const x of [-0.7, 0.7]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.15, 0.1), wood);
      post.position.set(x, 0.55, 0);
      post.rotation.z = x * 0.08;
      post.castShadow = true;
      g.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.08), wood);
    rail.position.set(0, 0.72, 0);
    rail.rotation.z = 0.12;
    g.add(rail);
  } else {
    const left = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.0, 7), stone);
    left.position.set(-0.8, 1.0, 0);
    const right = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.55, 7), stone);
    right.position.set(0.8, 0.78, 0);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 0.28), stone);
    lintel.position.set(-0.05, 2.05, 0);
    lintel.rotation.z = 0.08;
    const drape = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 5), moss);
    drape.position.set(-0.55, 1.85, 0.08);
    drape.scale.set(1.4, 0.45, 0.7);
    g.add(left, right, lintel, drape);
  }
  g.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  return g;
}

export function prewarmTerrain(): void {
  for (const biome of BIOMES) {
    paint(biome);
    groundMaterial(biome);
    if (biome !== "town") makeClutter(biome, 1, 0, 0, 4);
    makeBiomeRuin(biome);
  }
  poolMaterial("meadow");
  poolMaterial("mire");
}

export function attachBiomeWarmup(root: THREE.Group): void {
  if (root.getObjectByName("biome-warmup")) return;
  const warm = new THREE.Group();
  warm.name = "biome-warmup";
  warm.position.set(0, -140, 0);
  for (const biome of BIOMES) {
    if (biome === "town") continue;
    const ground = painterlyGround(biome, 2);
    ground.frustumCulled = false;
    warm.add(ground);
    const clutter = makeClutter(biome, 3, 0, 0, 2);
    clutter.traverse((obj) => {
      obj.frustumCulled = false;
    });
    warm.add(clutter);
  }
  const meadowPool = makePool("meadow", 0, 0, 2.2);
  meadowPool.frustumCulled = false;
  const mirePool = makePool("mire", 3, 0, 2.2);
  mirePool.frustumCulled = false;
  warm.add(meadowPool, mirePool);
  root.add(warm);
}
