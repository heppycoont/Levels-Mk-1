import * as THREE from "three";
import { painted, type TextureSet } from "./textures";
import { cloneCharacterModel, findNamed } from "../game/modelLoader";
import { makeBanner, makeBrazier, makeCrate, mossHeight } from "./meshes";
import type { SettlementState } from "../persist/settlement";

export const VILLAGE = {
  chapel: { x: 4.4, z: 3.6 },
  merchant: { x: -5.4, z: 3.8 },
  builder: { x: -8.35, z: -1.65 },
  alchemy: { x: 8.35, z: 2.15 },
  station: { x: 5.45, z: 6.55 },
  gate: { x: 0, z: -7.55 },
} as const;

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

function groundY(x: number, z: number): number {
  return mossHeight(x, z);
}

function addLight(g: THREE.Group, color: number, intensity: number, dist: number, x: number, y: number, z: number): void {
  const light = new THREE.PointLight(color, intensity, dist, 2);
  light.position.set(x, y, z);
  g.add(light);
  g.userData.flicker = light;
}

export function makeLanternPost(tex: TextureSet): THREE.Group {
  const g = new THREE.Group();
  const wood = painted({ color: 0x5a3a22, map: tex.wood, roughness: 0.82 });
  const iron = painted({ color: 0x3e424a, map: tex.plate, metalness: 0.42, roughness: 0.58 });
  const glass = painted({ color: 0xe0a050, emissive: 0xa85a18, emissiveIntensity: 0.42, roughness: 0.46, transparent: true });
  glass.opacity = 0.82;
  g.add(mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.15, 6), wood, 0, 1.08, 0));
  g.add(mesh(new THREE.BoxGeometry(0.42, 0.05, 0.05), iron, 0.16, 2.08, 0));
  g.add(mesh(new THREE.BoxGeometry(0.16, 0.22, 0.16), glass, 0.34, 1.9, 0));
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.04, 0.2), iron, 0.34, 2.03, 0));
  addLight(g, 0xffb060, 0.62, 6.4, 0.34, 1.9, 0);
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffc078, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  glow.position.set(0.34, 1.9, 0);
  glow.userData.glow = true;
  g.add(glow);
  return g;
}

export function makeBarrel(tex: TextureSet): THREE.Group {
  const g = new THREE.Group();
  const wood = painted({ color: 0x6a4424, map: tex.wood, roughness: 0.8 });
  const iron = painted({ color: 0x4a4e56, map: tex.plate, metalness: 0.4, roughness: 0.55 });
  g.add(mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.62, 10), wood, 0, 0.31, 0));
  const hoopA = mesh(new THREE.TorusGeometry(0.29, 0.018, 5, 12), iron, 0, 0.16, 0);
  hoopA.rotation.x = Math.PI / 2;
  const hoopB = mesh(new THREE.TorusGeometry(0.29, 0.018, 5, 12), iron, 0, 0.46, 0);
  hoopB.rotation.x = Math.PI / 2;
  g.add(hoopA);
  g.add(hoopB);
  return g;
}

function timberRoof(tex: TextureSet, w: number, d: number, y: number): THREE.Group {
  const g = new THREE.Group();
  const shingle = painted({ color: 0xc48458, map: tex.wood, roughness: 0.82, emissive: 0x6a3e22, emissiveIntensity: 0.28 });
  const left = mesh(new THREE.BoxGeometry(w * 0.62, 0.12, d), shingle, -w * 0.24, y, 0);
  left.rotation.z = 0.62;
  const right = mesh(new THREE.BoxGeometry(w * 0.62, 0.12, d), shingle, w * 0.24, y, 0);
  right.rotation.z = -0.62;
  g.add(left);
  g.add(right);
  return g;
}

function roofGableMetrics(w: number, roofY: number): { peakY: number; eaveX: number; eaveY: number } {
  const half = (w * 0.62) / 2;
  const ang = 0.62;
  return {
    peakY: roofY + half * Math.sin(ang) + 0.06 * Math.cos(ang),
    eaveX: w * 0.24 + half * Math.cos(ang) + 0.06 * Math.sin(ang),
    eaveY: roofY - half * Math.sin(ang) + 0.06 * Math.cos(ang),
  };
}

function gableFill(mat: THREE.Material, halfW: number, height: number, z: number, y: number): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-halfW, 0);
  shape.lineTo(halfW, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false });
  geo.translate(0, 0, -0.06);
  return mesh(geo, mat, 0, y, z);
}

function closeRoofGables(mat: THREE.Material, w: number, roofY: number, depth: number): THREE.Group {
  const g = new THREE.Group();
  const m = roofGableMetrics(w, roofY);
  const height = Math.max(0.4, m.peakY - m.eaveY + 0.04);
  const halfW = m.eaveX + 0.04;
  g.add(gableFill(mat, halfW, height, depth * 0.5 + 0.02, m.eaveY - 0.02));
  g.add(gableFill(mat, halfW, height, -depth * 0.5 - 0.02, m.eaveY - 0.02));
  return g;
}

export function makeBuilderWorkshop(tex: TextureSet): THREE.Group {
  const g = new THREE.Group();
  g.name = "builder-workshop";
  const wood = painted({ color: 0xe0b078, map: tex.wood, roughness: 0.74, emissive: 0x8a5428, emissiveIntensity: 0.48 });
  const plaster = painted({ color: 0xf0d8ae, roughness: 0.84, emissive: 0x8a6234, emissiveIntensity: 0.46 });
  const stone = painted({ color: 0x8a8478, map: tex.masonry, roughness: 0.86 });
  const coal = painted({ color: 0xff6a22, emissive: 0xff4a10, emissiveIntensity: 0.85, roughness: 0.4 });
  g.add(mesh(new THREE.BoxGeometry(4.4, 0.16, 3.4), stone, 0, 0.08, 0));
  for (const [x, z] of [[-1.9, -1.4], [1.9, -1.4], [-1.9, 1.4], [1.9, 1.4]] as const) {
    g.add(mesh(new THREE.BoxGeometry(0.18, 2.35, 0.18), wood, x, 1.25, z));
  }
  g.add(mesh(new THREE.BoxGeometry(4.05, 0.14, 0.16), wood, 0, 2.38, -1.4));
  g.add(mesh(new THREE.BoxGeometry(4.05, 0.14, 0.16), wood, 0, 2.38, 1.4));
  const roof = timberRoof(tex, 4.6, 3.7, 2.72);
  g.add(roof);
  g.add(closeRoofGables(plaster, 4.6, 2.72, 3.7));
  addLight(g, 0xffc080, 0.55, 6.5, 0, 2.6, 1.9);
  g.add(mesh(new THREE.BoxGeometry(0.12, 1.22, 0.12), wood, 0, 2.92, 1.84));
  g.add(mesh(new THREE.BoxGeometry(0.12, 1.22, 0.12), wood, 0, 2.92, -1.84));
  g.add(mesh(new THREE.BoxGeometry(1.7, 0.12, 0.7), wood, -0.7, 0.78, 0.35));
  g.add(mesh(new THREE.BoxGeometry(0.1, 0.7, 0.1), wood, -1.4, 0.4, 0.1));
  g.add(mesh(new THREE.BoxGeometry(0.1, 0.7, 0.1), wood, 0.0, 0.4, 0.1));
  const anvil = painted({ color: 0x9aa3ad, map: tex.plate, metalness: 0.42, roughness: 0.54 });
  g.add(mesh(new THREE.BoxGeometry(0.62, 0.24, 0.4), anvil, 0.85, 0.74, 0.35));
  g.add(mesh(new THREE.BoxGeometry(0.3, 0.18, 0.78), anvil, 0.85, 0.94, 0.35));
  g.add(mesh(new THREE.BoxGeometry(0.16, 0.1, 0.22), anvil, 1.18, 0.98, 0.35));
  g.add(mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.42, 8), stone, 1.55, 0.28, -0.85));
  g.add(mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 8), coal, 1.55, 0.5, -0.85));
  addLight(g, 0xff7722, 0.7, 5.5, 1.55, 0.7, -0.85);
  for (let i = 0; i < 4; i++) {
    const beam = mesh(new THREE.CylinderGeometry(0.09, 0.1, 1.5, 6), wood, -1.55, 0.22 + (i % 2) * 0.18, -0.9 + Math.floor(i / 2) * 0.28);
    beam.rotation.z = Math.PI / 2;
    beam.rotation.y = 0.15;
    g.add(beam);
  }
  g.add(mesh(new THREE.BoxGeometry(0.42, 0.28, 0.32), stone, 1.5, 0.22, 1.05));
  g.add(mesh(new THREE.BoxGeometry(0.36, 0.24, 0.28), stone, 1.15, 0.2, 1.15));
  const lantern = makeLanternPost(tex);
  lantern.position.set(-1.7, 0, 1.15);
  lantern.scale.setScalar(0.72);
  g.add(lantern);
  return g;
}

export function makeAlchemyCottage(tex: TextureSet): THREE.Group {
  const g = new THREE.Group();
  g.name = "alchemy-cottage";
  const plaster = painted({ color: 0xf6e2c0, roughness: 0.82, emissive: 0xa87440, emissiveIntensity: 0.62 });
  const wood = painted({ color: 0xe0aa70, map: tex.wood, roughness: 0.72, emissive: 0x9a5c2c, emissiveIntensity: 0.58 });
  const stone = painted({ color: 0x8a8274, map: tex.masonry, roughness: 0.86 });
  const glass = painted({ color: 0xf0b45a, map: tex.glass, emissive: 0xff9a32, emissiveIntensity: 0.85, roughness: 0.42 });
  const brew = painted({ color: 0x66dd88, emissive: 0x33aa55, emissiveIntensity: 0.7, roughness: 0.3, transparent: true });
  brew.opacity = 0.85;
  g.add(mesh(new THREE.BoxGeometry(3.5, 0.28, 2.8), stone, 0, 0.14, 0));
  g.add(mesh(new THREE.BoxGeometry(3.15, 1.85, 2.45), plaster, 0, 1.15, 0));
  g.add(mesh(new THREE.BoxGeometry(0.12, 1.9, 2.5), wood, -1.52, 1.18, 0));
  g.add(mesh(new THREE.BoxGeometry(0.12, 1.9, 2.5), wood, 1.52, 1.18, 0));
  g.add(mesh(new THREE.BoxGeometry(3.2, 0.12, 0.12), wood, 0, 1.7, 1.22));
  g.add(mesh(new THREE.BoxGeometry(3.2, 0.12, 0.12), wood, 0, 0.7, 1.22));
  g.add(timberRoof(tex, 3.7, 2.9, 2.42));
  g.add(closeRoofGables(plaster, 3.7, 2.42, 2.9));
  addLight(g, 0xffc890, 1.05, 8.2, 0, 2.15, 1.85);
  addLight(g, 0xffb070, 0.55, 6.4, 0, 1.35, 1.7);
  g.add(mesh(new THREE.BoxGeometry(0.1, 1.12, 0.1), wood, 0, 2.58, 1.44));
  g.add(mesh(new THREE.BoxGeometry(0.1, 1.12, 0.1), wood, 0, 2.58, -1.44));
  g.add(mesh(new THREE.BoxGeometry(0.42, 1.15, 0.42), stone, 1.15, 2.55, -0.7));
  const smoke = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.mist, transparent: true, depthWrite: false, opacity: 0.28 }));
  smoke.scale.set(0.7, 1.1, 1);
  smoke.position.set(1.15, 3.35, -0.7);
  smoke.userData.smoke = true;
  g.add(smoke);
  g.add(mesh(new THREE.BoxGeometry(0.42, 0.5, 0.06), glass, -0.7, 1.35, 1.24));
  g.add(mesh(new THREE.BoxGeometry(0.42, 0.5, 0.06), glass, 0.55, 1.35, 1.24));
  g.add(mesh(new THREE.BoxGeometry(0.55, 1.15, 0.08), wood, 0, 0.72, 1.26));
  const sign = painted({ color: 0x3a6a48, map: tex.banner, roughness: 0.86, side: THREE.DoubleSide });
  g.add(mesh(new THREE.PlaneGeometry(0.7, 0.42), sign, 0, 2.05, 1.32));
  addLight(g, 0xffb060, 0.45, 5.2, 0, 1.4, 1.1);

  const yard = new THREE.Group();
  yard.name = "alchemy-yard";
  yard.add(mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.36, 10), stone, -1.7, 0.22, 1.55));
  yard.add(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 10), brew, -1.7, 0.4, 1.55));
  addLight(yard, 0x66dd88, 0.4, 4.2, -1.7, 0.55, 1.55);
  const vapor = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.mist, color: 0x88eeaa, transparent: true, depthWrite: false, opacity: 0.35 }));
  vapor.scale.set(0.55, 0.9, 1);
  vapor.position.set(-1.7, 0.85, 1.55);
  vapor.userData.smoke = true;
  yard.add(vapor);
  const shelf = mesh(new THREE.BoxGeometry(1.15, 0.08, 0.28), wood, 1.55, 0.95, 1.45);
  yard.add(shelf);
  const colors = [0xff9944, 0x66dd88, 0x88c8ff, 0xd4b05a];
  colors.forEach((color, i) => {
    const flask = painted({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.22, transparent: true });
    flask.opacity = 0.8;
    yard.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.18, 8), flask, 1.15 + i * 0.24, 1.08, 1.45));
  });
  const fence = painted({ color: 0x5a3a22, map: tex.wood, roughness: 0.84 });
  yard.add(mesh(new THREE.BoxGeometry(1.5, 0.08, 0.06), fence, 0.1, 0.28, 2.15));
  yard.add(mesh(new THREE.BoxGeometry(0.06, 0.32, 0.06), fence, -0.6, 0.16, 2.15));
  yard.add(mesh(new THREE.BoxGeometry(0.06, 0.32, 0.06), fence, 0.8, 0.16, 2.15));
  const herb = painted({ color: 0x3a6a38, map: tex.grass, roughness: 0.9 });
  for (let i = 0; i < 5; i++) {
    yard.add(mesh(new THREE.SphereGeometry(0.1, 6, 5), herb, -0.4 + i * 0.28, 0.12, 1.95));
  }
  g.add(yard);
  return g;
}

export function makeMerchantSquare(tex: TextureSet, marketTier: number): THREE.Group {
  const g = new THREE.Group();
  g.name = "merchant-square";
  const crateA = makeCrate(tex);
  crateA.position.set(-1.35, 0.4, 0.85);
  crateA.scale.setScalar(0.72);
  const crateB = makeCrate(tex);
  crateB.position.set(-1.55, 0.4, 0.15);
  crateB.scale.setScalar(0.62);
  g.add(crateA);
  g.add(crateB);
  const barrel = makeBarrel(tex);
  barrel.position.set(2.48, 0, 0.38);
  g.add(barrel);
  const sack = painted({ color: 0x8a6a40, map: tex.cloth, roughness: 0.9 });
  g.add(mesh(new THREE.SphereGeometry(0.22, 8, 6), sack, 1.15, 0.16, 0.7));
  const rug = painted({ color: 0x6a3040, map: tex.banner, roughness: 0.9 });
  const rugMesh = mesh(new THREE.CircleGeometry(0.85, 16), rug, 0.15, 0.045, 0.55);
  rugMesh.rotation.x = -Math.PI / 2;
  g.add(rugMesh);
  const lantern = makeLanternPost(tex);
  lantern.position.set(1.55, 0, 0.85);
  g.add(lantern);
  if (marketTier >= 1) {
    const banner = makeBanner(tex);
    banner.position.set(-0.2, 2.15, -0.7);
    g.add(banner);
    const extra = makeBarrel(tex);
    extra.position.set(-1.7, 0, -0.7);
    g.add(extra);
  }
  if (marketTier >= 2) {
    const lanternB = makeLanternPost(tex);
    lanternB.position.set(-1.8, 0, 1.2);
    g.add(lanternB);
  }
  return g;
}

function wallSegment(tex: TextureSet, length: number, height: number, palisade: boolean): THREE.Group {
  const g = new THREE.Group();
  const stone = painted({ color: 0x6e6a60, map: tex.masonry, roughness: 0.88 });
  const wood = painted({ color: 0x5a3a22, map: tex.wood, roughness: 0.82 });
  g.add(mesh(new THREE.BoxGeometry(length, 0.42, 0.38), stone, 0, 0.21, 0));
  if (palisade) {
    const stakes = Math.max(3, Math.round(length / 0.38));
    for (let i = 0; i < stakes; i++) {
      const x = -length / 2 + 0.18 + i * ((length - 0.36) / Math.max(1, stakes - 1));
      const h = height + ((i * 17) % 5) * 0.04;
      g.add(mesh(new THREE.CylinderGeometry(0.07, 0.09, h, 5), wood, x, 0.42 + h / 2, 0));
      const tip = mesh(new THREE.ConeGeometry(0.08, 0.18, 5), wood, x, 0.42 + h + 0.06, 0);
      g.add(tip);
    }
  }
  return g;
}

export function makePerimeter(tex: TextureSet, tier: number): THREE.Group {
  const g = new THREE.Group();
  g.name = "perimeter";
  const palisade = tier >= 1;
  const height = tier >= 3 ? 2.15 : tier >= 2 ? 1.75 : 1.35;
  const halfX = 11.4;
  const north = 8.7;
  const south = -8.55;
  const place = (x: number, z: number, yaw: number, length: number) => {
    const seg = wallSegment(tex, length, height, palisade);
    seg.position.set(x, groundY(x, z), z);
    seg.rotation.y = yaw;
    g.add(seg);
  };
  place(-7.1, north, 0, 8.4);
  place(7.1, north, 0, 8.4);
  place(-halfX, 6.15, Math.PI / 2, 5.1);
  place(-halfX, -5.95, Math.PI / 2, 5.1);
  place(halfX, 6.15, Math.PI / 2, 5.1);
  place(halfX, -5.95, Math.PI / 2, 5.1);
  place(-6.8, south, 0, 7.4);
  place(6.8, south, 0, 7.4);

  const post = painted({ color: 0x4a301c, map: tex.wood, roughness: 0.8 });
  const stone = painted({ color: 0x7a7468, map: tex.masonry, roughness: 0.86 });
  const makeGate = (name: string, x: number, z: number, yaw: number) => {
    const gate = new THREE.Group();
    gate.name = name;
    gate.add(mesh(new THREE.BoxGeometry(0.55, 2.6, 0.55), stone, -2.7, 1.3, 0));
    gate.add(mesh(new THREE.BoxGeometry(0.55, 2.6, 0.55), stone, 2.7, 1.3, 0));
    gate.add(mesh(new THREE.BoxGeometry(0.22, 2.8, 0.22), post, -2.7, 1.5, 0.2));
    gate.add(mesh(new THREE.BoxGeometry(0.22, 2.8, 0.22), post, 2.7, 1.5, 0.2));
    gate.add(mesh(new THREE.BoxGeometry(6.1, 0.28, 0.32), post, 0, 2.85, 0));
    gate.add(mesh(new THREE.TorusGeometry(2.35, 0.12, 6, 16, Math.PI), stone, 0, 2.55, 0));
    gate.position.set(x, groundY(x, z), z);
    gate.rotation.y = yaw;
    g.add(gate);
  };
  makeGate("village-gate", 0, south, 0);
  makeGate("village-gate-north", 0, north, 0);
  makeGate("village-gate-east", halfX, 0.1, Math.PI / 2);
  makeGate("village-gate-west", -halfX, 0.1, Math.PI / 2);

  const corners: [number, number][] = [
    [-halfX, north],
    [halfX, north],
    [-halfX, south],
    [halfX, south],
  ];
  for (const [x, z] of corners) {
    if (tier >= 2) {
      const tower = new THREE.Group();
      tower.add(mesh(new THREE.CylinderGeometry(0.55, 0.7, 2.4 + tier * 0.25, 8), stone, 0, 1.2, 0));
      const brazier = makeBrazier(tex);
      brazier.position.set(0, 2.35 + tier * 0.2, 0);
      tower.add(brazier);
      tower.position.set(x, groundY(x, z), z);
      g.add(tower);
    } else {
      const brazier = makeBrazier(tex);
      brazier.position.set(x, groundY(x, z), z);
      g.add(brazier);
    }
  }
  return g;
}

function flaskProp(color: number): THREE.Group {
  const g = new THREE.Group();
  const glass = painted({ color, emissive: color, emissiveIntensity: 0.4, roughness: 0.2, transparent: true });
  glass.opacity = 0.82;
  const cork = painted({ color: 0x8a6230, roughness: 0.82 });
  g.add(mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.16, 8), glass, 0, 0.08, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.05, 6), cork, 0, 0.18, 0));
  return g;
}

export function makeBuilderNpc(tex: TextureSet): THREE.Group {
  const model = cloneCharacterModel("builder_npc");
  const g = new THREE.Group();
  g.name = "builder-npc";
  if (model) {
    model.scale.setScalar(1.08);
    g.add(model);
  } else {
    const skin = painted({ color: 0xc4a07a, roughness: 0.68 });
    const leather = painted({ color: 0x6a4428, map: tex.leather, roughness: 0.76 });
    g.add(mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.7, 8), leather, 0, 0.85, 0));
    g.add(mesh(new THREE.SphereGeometry(0.16, 8, 6), skin, 0, 1.38, 0));
  }
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.5, 12),
    new THREE.MeshBasicMaterial({ color: 0x05060c, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  g.add(shadow);
  return g;
}

export function makePotionSeller(tex: TextureSet): THREE.Group {
  const model = cloneCharacterModel("potion_seller");
  const g = new THREE.Group();
  g.name = "potion-seller";
  if (model) {
    model.scale.setScalar(1.05);
    g.add(model);
    const held = flaskProp(0x66dd88);
    held.scale.setScalar(0.85);
    held.position.set(0.0, 0.02, 0.02);
    const socket = findNamed(model, "PotionSocket", "WeaponSocket");
    if (socket) socket.add(held);
    else {
      held.position.set(0.28, 0.7, 0.18);
      g.add(held);
    }
  } else {
    const robe = painted({ color: 0x1e4a3a, map: tex.cloth, roughness: 0.86 });
    g.add(mesh(new THREE.CylinderGeometry(0.2, 0.28, 1.1, 8), robe, 0, 0.7, 0));
  }
  void tex;
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.48, 12),
    new THREE.MeshBasicMaterial({ color: 0x05060c, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  g.add(shadow);
  return g;
}

export function applySettlementVisuals(root: THREE.Group, tex: TextureSet, state: SettlementState): void {
  const oldPerim = root.getObjectByName("perimeter");
  if (oldPerim) root.remove(oldPerim);
  root.add(makePerimeter(tex, state.palisade));

  const oldMarket = root.getObjectByName("merchant-square");
  if (oldMarket) root.remove(oldMarket);
  const market = makeMerchantSquare(tex, state.market);
  market.position.set(VILLAGE.merchant.x, groundY(VILLAGE.merchant.x, VILLAGE.merchant.z), VILLAGE.merchant.z);
  root.add(market);

  const cottage = root.getObjectByName("alchemy-cottage");
  const yard = cottage?.getObjectByName("alchemy-yard");
  if (yard) yard.visible = true;
  const brewLight = cottage?.getObjectByProperty("type", "PointLight");
  void brewLight;
  if (cottage) {
    cottage.traverse((obj) => {
      if (obj instanceof THREE.PointLight && obj.color.getHex() === 0x66dd88) {
        obj.intensity = 0.28 + state.alchemy * 0.16;
      }
    });
  }

  const workshop = root.getObjectByName("builder-workshop");
  if (workshop) {
    workshop.traverse((obj) => {
      if (obj instanceof THREE.PointLight && obj.color.getHex() === 0xff7722) {
        obj.intensity = 0.45 + state.forge * 0.18;
      }
    });
  }
  weatherSettlement(root);
}

const weatheredMats = new WeakSet<THREE.Material>();

export function weatherSettlement(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!(mat instanceof THREE.MeshStandardMaterial) || weatheredMats.has(mat)) continue;
      weatheredMats.add(mat);
      if (mat.transparent && mat.emissiveIntensity > 0.3) continue;
      mat.roughness = Math.max(0.62, mat.roughness);
      if (mat.metalness < 0.2) mat.color.offsetHSL(0.01, -0.04, -0.03);
      mat.needsUpdate = true;
    }
  });
}
