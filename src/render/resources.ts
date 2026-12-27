import * as THREE from "three";

const mats = new Map<string, THREE.MeshStandardMaterial>();
const geos = new Map<string, THREE.BufferGeometry>();

function mat(color: number, emissive = 0x000000, intensity = 0, metalness = 0.04): THREE.MeshStandardMaterial {
  const key = `${color}:${emissive}:${intensity}:${metalness}`;
  const cached = mats.get(key);
  if (cached) return cached;
  const created = new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: intensity,
    roughness: Math.max(0.52, metalness > 0.3 ? 0.48 : 0.78),
    metalness,
  });
  created.userData.shared = true;
  mats.set(key, created);
  return created;
}

function geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const cached = geos.get(key);
  if (cached) return cached;
  const created = make();
  created.userData.shared = true;
  geos.set(key, created);
  return created;
}

function add(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function makeResourceNode(id: string): THREE.Group {
  const g = new THREE.Group();
  g.userData.resourceNode = id;
  if (id === "berry-bush") {
    add(g, geo("sph-0.42-8-6", () => new THREE.SphereGeometry(0.42, 8, 6)), mat(0x2f6a32), 0, 0.38, 0);
    add(g, geo("sph-0.28-7-5", () => new THREE.SphereGeometry(0.28, 7, 5)), mat(0x3d7a38), 0.22, 0.48, 0.08);
    for (const [x, z] of [[-0.12, 0.16], [0.16, -0.1], [0.02, 0.22]] as const) {
      add(g, geo("sph-0.06-6-5", () => new THREE.SphereGeometry(0.06, 6, 5)), mat(0xb42848), x, 0.52, z);
    }
  } else if (id === "pumpkin") {
    const body = add(g, geo("sph-0.28-8-6", () => new THREE.SphereGeometry(0.28, 8, 6)), mat(0xd47828), 0, 0, 0);
    body.scale.set(1.15, 0.82, 1.05);
    add(g, geo("cyl-0.03-0.04-0.12-5", () => new THREE.CylinderGeometry(0.03, 0.04, 0.12, 5)), mat(0x3d6a28), 0, 0.24, 0);
  } else if (id === "meadow-hive" || id === "tree-hive") {
    add(g, geo("cyl-0.05-0.06-1.15-6", () => new THREE.CylinderGeometry(0.05, 0.06, 1.15, 6)), mat(0x6a4a28), 0, 0.58, 0);
    add(g, geo("sph-0.22-8-6", () => new THREE.SphereGeometry(0.22, 8, 6)), mat(0xc8a24a), 0, 1.22, 0).scale.set(1, 1.25, 1);
    add(g, geo("cyl-0.05-0.05-0.04-6", () => new THREE.CylinderGeometry(0.05, 0.05, 0.04, 6)), mat(0x3a2814), 0, 1.05, 0.16);
  } else if (id === "herb-cluster") {
    for (let i = 0; i < 5; i++) {
      const leaf = add(g, geo("cone-0.06-0.38-5", () => new THREE.ConeGeometry(0.06, 0.38, 5)), mat(0x4f8a3a), Math.cos(i) * 0.12, 0.2, Math.sin(i) * 0.12);
      leaf.rotation.z = (i - 2) * 0.12;
    }
  } else if (id === "glow-cap" || id === "venom-cap") {
    const cap = id === "venom-cap" ? 0x6a3a78 : 0x7dcea0;
    const glow = id === "venom-cap" ? 0x8a48c8 : 0x66e0a0;
    add(g, geo("cyl-0.04-0.05-0.22-6", () => new THREE.CylinderGeometry(0.04, 0.05, 0.22, 6)), mat(0xe8dcc0), 0, 0.12, 0);
    add(g, geo("sph-0.16-8-6", () => new THREE.SphereGeometry(0.16, 8, 6)), mat(cap, glow, 0.35), 0, 0.28, 0).scale.y = 0.55;
    add(g, geo("cyl-0.03-0.04-0.16-6", () => new THREE.CylinderGeometry(0.03, 0.04, 0.16, 6)), mat(0xe8dcc0), 0.16, 0.08, 0.04);
    add(g, geo("sph-0.1-7-5", () => new THREE.SphereGeometry(0.1, 7, 5)), mat(cap, glow, 0.3), 0.16, 0.18, 0.04).scale.y = 0.55;
  } else if (id === "ember-root") {
    add(g, geo("cyl-0.08-0.14-0.55-6", () => new THREE.CylinderGeometry(0.08, 0.14, 0.55, 6)), mat(0x4a2818, 0xff5a18, 0.25), 0, 0.28, 0);
    add(g, geo("sph-0.12-6-5", () => new THREE.SphereGeometry(0.12, 6, 5)), mat(0xff6a22, 0xff4a10, 0.55), 0.08, 0.52, 0);
  } else if (id === "lava-sap") {
    add(g, geo("cyl-0.16-0.2-0.28-7", () => new THREE.CylinderGeometry(0.16, 0.2, 0.28, 7)), mat(0x3a2418), 0, 0.14, 0);
    add(g, geo("sph-0.12-7-5", () => new THREE.SphereGeometry(0.12, 7, 5)), mat(0xff7a28, 0xff5a10, 0.7), 0, 0.32, 0);
  } else if (id === "frost-lotus") {
    add(g, geo("cyl-0.03-0.04-0.28-5", () => new THREE.CylinderGeometry(0.03, 0.04, 0.28, 5)), mat(0x8ab0c4), 0, 0.14, 0);
    for (let i = 0; i < 5; i++) {
      const petal = add(g, geo("sph-0.08-6-5", () => new THREE.SphereGeometry(0.08, 6, 5)), mat(0xd7f2ff, 0x9fd8ff, 0.25), Math.cos(i * 1.25) * 0.1, 0.3, Math.sin(i * 1.25) * 0.1);
      petal.scale.set(1.3, 0.35, 0.7);
    }
  } else if (id === "rime-vein" || id === "obsidian-vein" || id === "void-crystal") {
    const color = id === "rime-vein" ? 0xc8e8f4 : id === "obsidian-vein" ? 0x1a1424 : 0x6a48b0;
    const glow = id === "void-crystal" ? 0x8a5cff : id === "rime-vein" ? 0x9fd8ff : 0x000000;
    add(g, geo("dodeca-0.22", () => new THREE.DodecahedronGeometry(0.22, 0)), mat(color, glow, glow ? 0.45 : 0), 0, 0.28, 0);
    add(g, geo("octa-0.12", () => new THREE.OctahedronGeometry(0.12, 0)), mat(color, glow, glow ? 0.4 : 0), 0.18, 0.18, 0.06);
  } else if (id === "spore-bulb") {
    add(g, geo("sph-0.2-8-6", () => new THREE.SphereGeometry(0.2, 8, 6)), mat(0x6dcc3a, 0x8ed85a, 0.4), 0, 0.24, 0);
    add(g, geo("sph-0.1-6-5", () => new THREE.SphereGeometry(0.1, 6, 5)), mat(0x4a8a28, 0x6dcc3a, 0.3), 0.16, 0.16, 0.05);
  } else {
    add(g, geo("sph-0.22-7-5", () => new THREE.SphereGeometry(0.22, 7, 5)), mat(0x6a8a48), 0, 0.22, 0);
  }
  return g;
}

const PICKUP_COLOR: Record<string, number> = {
  "wild-berries": 0xb42848,
  "field-pumpkin": 0xd47828,
  "raw-honey": 0xe0b84a,
  "forest-herb": 0x4f8a3a,
  "glow-cap": 0x7dcea0,
  "golden-sap": 0xe0c060,
  "ember-root": 0xff6a22,
  "lava-sap": 0xff7a28,
  "frost-lotus": 0xd7f2ff,
  "rime-shard": 0xc8e8f4,
  "venom-cap": 0x6a3a78,
  "mire-spore": 0x6dcc3a,
  "obsidian-shard": 0x1a1424,
  "void-essence": 0x8a5cff,
  "copper-ore": 0xc46a32,
  "iron-ore": 0x8a9098,
  "ember-iron": 0xc45a28,
  "silver-ore": 0xd5dde4,
  "bog-iron": 0x5a6a48,
  "obsidian-ore": 0x1a1424,
  ruby: 0xc42838,
  "frost-sapphire": 0x6eb6e8,
  emerald: 0x2f9a58,
  "void-amethyst": 0x8a5cff,
};

export interface OreBoulderSpec {
  id: string;
  name: string;
  stone: number;
  ore: string;
  gem: string;
  oreColor: number;
  gemColor: number;
  keywords: ("stone" | "fire" | "frost" | "venom" | "void" | "heavy")[];
}

export function oreSpecFor(biome: string): OreBoulderSpec {
  if (biome === "forest") {
    return { id: "ember-vein", name: "Basalt Ember Vein", stone: 0x3a2a28, ore: "ember-iron", gem: "ruby", oreColor: 0xc45a28, gemColor: 0xc42838, keywords: ["stone", "fire"] };
  }
  if (biome === "crypt") {
    return { id: "silver-vein", name: "Marble Silver Vein", stone: 0xd5dde6, ore: "silver-ore", gem: "frost-sapphire", oreColor: 0xd5dde4, gemColor: 0x6eb6e8, keywords: ["stone", "frost"] };
  }
  if (biome === "mire") {
    return { id: "bog-vein", name: "Mire Bog-Iron Vein", stone: 0x4a5340, ore: "bog-iron", gem: "emerald", oreColor: 0x5a6a48, gemColor: 0x2f9a58, keywords: ["stone", "venom"] };
  }
  if (biome === "void") {
    return { id: "void-vein", name: "Void Obsidian Vein", stone: 0x1c1628, ore: "obsidian-ore", gem: "void-amethyst", oreColor: 0x2a2038, gemColor: 0x8a5cff, keywords: ["stone", "void"] };
  }
  const granite = biome === "woods" ? 0x6a6660 : 0x8a8478;
  return {
    id: biome === "woods" ? "iron-vein" : "copper-vein",
    name: biome === "woods" ? "Forest Iron Vein" : "Meadow Copper Vein",
    stone: granite,
    ore: biome === "woods" ? "iron-ore" : "copper-ore",
    gem: biome === "woods" ? "copper-ore" : "iron-ore",
    oreColor: biome === "woods" ? 0x8a9098 : 0xc46a32,
    gemColor: biome === "woods" ? 0xc46a32 : 0x8a9098,
    keywords: ["stone"],
  };
}

export function makeOreBoulder(spec: OreBoulderSpec): THREE.Group {
  const g = new THREE.Group();
  g.userData.oreBoulder = spec.id;
  g.userData.oreDrop = spec.ore;
  g.userData.gemDrop = spec.gem;
  const shell = new THREE.Group();
  shell.name = "ore-shell";
  const rock = mat(spec.stone);
  const body = add(shell, geo("dodeca-0.48", () => new THREE.DodecahedronGeometry(0.48, 0)), rock, 0, 0.42, 0);
  body.scale.set(1.15, 0.92, 1.05);
  add(shell, geo("dodeca-0.28", () => new THREE.DodecahedronGeometry(0.28, 0)), rock, 0.28, 0.28, 0.12);
  add(shell, geo("dodeca-0.22", () => new THREE.DodecahedronGeometry(0.22, 0)), rock, -0.26, 0.24, -0.08);
  g.add(shell);
  const ore = add(g, geo("dodeca-0.12", () => new THREE.DodecahedronGeometry(0.12, 0)), mat(spec.oreColor, spec.oreColor, 0.18, 0.55), 0.22, 0.5, 0.28);
  ore.name = "ore-nugget";
  const gem = add(g, geo("octa-0.1", () => new THREE.OctahedronGeometry(0.1, 0)), mat(spec.gemColor, spec.gemColor, 0.55, 0.2), -0.16, 0.56, 0.26);
  gem.name = "ore-gem";
  return g;
}

export function setOreShellStage(mesh: THREE.Object3D, ratio: number): void {
  const shell = mesh.getObjectByName("ore-shell");
  if (!shell) return;
  const scale = 0.62 + Math.max(0, ratio) * 0.38;
  shell.scale.setScalar(scale);
  shell.visible = ratio > 0.02;
}

export function makeResourcePickup(id: string): THREE.Group | null {
  const color = PICKUP_COLOR[id];
  if (color === undefined) return null;
  const g = new THREE.Group();
  const glow = id.includes("void") || id.includes("glow") || id.includes("ember") || id.includes("lava") || id.includes("frost") || id.includes("rime") || id.includes("spore");
  const mesh = new THREE.Mesh(
    id === "field-pumpkin" ? new THREE.SphereGeometry(0.16, 7, 5) : new THREE.DodecahedronGeometry(0.11, 0),
    new THREE.MeshStandardMaterial({
      color,
      emissive: glow ? color : 0x000000,
      emissiveIntensity: glow ? 0.35 : 0,
      roughness: 0.55,
    }),
  );
  mesh.castShadow = true;
  g.add(mesh);
  return g;
}

export function makeAlchemyStation(tier: number): THREE.Group {
  const g = new THREE.Group();
  g.name = "alchemy-station";
  const wood = mat(0x6a4a2c);
  const stone = mat(tier >= 3 ? 0x1c1628 : 0x6e6a60);
  add(g, new THREE.BoxGeometry(1.5, 0.12, 0.9), stone, 0, 0.06, 0);
  if (tier <= 0) {
    add(g, new THREE.BoxGeometry(0.7, 0.08, 0.45), wood, 0, 0.16, 0);
    return g;
  }
  add(g, new THREE.CylinderGeometry(0.28, 0.34, 0.42, 10), mat(0x3a3a40), -0.28, 0.34, 0);
  add(g, new THREE.SphereGeometry(0.16, 8, 6), mat(0x66dd88, 0x33aa55, 0.45), -0.28, 0.58, 0);
  add(g, new THREE.BoxGeometry(0.08, 0.7, 0.55), wood, 0.48, 0.48, 0);
  add(g, new THREE.CylinderGeometry(0.05, 0.05, 0.16, 6), mat(0xd7f2ff, 0x88c8e8, 0.2), 0.48, 0.42, 0.12);
  if (tier >= 2) {
    const coil = add(g, new THREE.TorusGeometry(0.16, 0.025, 6, 12), mat(0xb87333, 0x000000, 0), 0.05, 0.62, -0.1);
    coil.rotation.x = Math.PI / 2;
    add(g, new THREE.CylinderGeometry(0.06, 0.07, 0.22, 7), mat(0x7dcea0, 0x66e0a0, 0.4), 0.18, 0.28, 0.22);
    add(g, new THREE.SphereGeometry(0.08, 6, 5), mat(0x4f8a3a), 0.42, 0.78, -0.1);
  }
  if (tier >= 3) {
    add(g, new THREE.CylinderGeometry(0.16, 0.2, 0.5, 7), mat(0x1a1424, 0x6a48b0, 0.2), -0.28, 0.4, 0);
    add(g, new THREE.SphereGeometry(0.1, 7, 5), mat(0xff7a28, 0xff5a10, 0.8), 0.42, 0.28, 0.22);
    add(g, new THREE.CylinderGeometry(0.045, 0.045, 0.2, 6), mat(0xc8b0ff, 0x8a5cff, 0.55), 0.55, 0.7, 0.1);
  }
  return g;
}
