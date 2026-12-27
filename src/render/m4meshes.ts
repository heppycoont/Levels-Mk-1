import * as THREE from "three";
import { painted } from "./textures";
import type { KeywordId } from "../keywords/registry";
import { combinedTint, findCombo } from "../keywords/registry";
import { WEAPON_RARITY_HEX, type EnemyRarity, type WeaponRarity } from "../game/rarity";
import type { ItemDef } from "../entities/types";

export type TreeSilhouette =
  | "lava-oak"
  | "ember-pine"
  | "cinder-split"
  | "frost-deadwood"
  | "ice-pine"
  | "glacier-snag"
  | "bog-willow"
  | "fungal-cap"
  | "mangrove"
  | "obsidian-spire"
  | "rift-bark"
  | "ironwood";

export type GoblinVariant = "scrap" | "ember" | "frost" | "blight" | "void";

function mat(color: number, emissive = 0x000000, intensity = 0, metalness = 0.04): THREE.MeshStandardMaterial {
  return painted({ color, emissive, emissiveIntensity: intensity, metalness, roughness: metalness > 0.3 ? 0.56 : 0.86 });
}

function add(g: THREE.Group, geo: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  g.add(m);
  return m;
}

export function makeBiomeTree(kind: TreeSilhouette): THREE.Group {
  const g = new THREE.Group();
  g.name = `tree-${kind}`;
  g.userData.silhouette = kind;
  g.scale.setScalar(1.9);
  const barkColor =
    kind === "lava-oak" ? 0x4a2418 :
    kind === "ember-pine" ? 0x3a2218 :
    kind === "cinder-split" ? 0x2a201c :
    kind === "frost-deadwood" ? 0x6a7380 :
    kind === "ice-pine" ? 0x4a5c68 :
    kind === "glacier-snag" ? 0x8eb4c8 :
    kind === "bog-willow" ? 0x3a4030 :
    kind === "fungal-cap" ? 0x3d3428 :
    kind === "mangrove" ? 0x2c3828 :
    kind === "obsidian-spire" ? 0x1a1422 :
    kind === "rift-bark" ? 0x2a2038 :
    0x3a342c;
  const bark = mat(barkColor);
  const leaf =
    kind === "lava-oak" ? mat(0xc45222, 0xff5a18, 0.45) :
    kind === "ember-pine" ? mat(0x8a3a22, 0xff6a28, 0.28) :
    kind === "cinder-split" ? mat(0x3a2820, 0xff4a18, 0.18) :
    kind === "frost-deadwood" ? mat(0xb9d4e4, 0x9fd8f0, 0.22) :
    kind === "ice-pine" ? mat(0xd7f2ff, 0xa8e4ff, 0.3) :
    kind === "glacier-snag" ? mat(0xd8f6ff, 0xc8f0ff, 0.55) :
    kind === "bog-willow" ? mat(0x3f6a38, 0x6dcc4a, 0.16) :
    kind === "fungal-cap" ? mat(0x6a3a58, 0xc45cff, 0.22) :
    kind === "mangrove" ? mat(0x2f5a34, 0x4aaa44, 0.12) :
    kind === "obsidian-spire" ? mat(0x241832, 0x7a4cff, 0.35) :
    kind === "rift-bark" ? mat(0x6a48b0, 0x9a6cff, 0.4) :
    mat(0x4a4038, 0x88c8ff, 0.2);

  if (kind === "ember-pine" || kind === "ice-pine") {
    const h = kind === "ember-pine" ? 7.4 : 6.6;
    add(g, new THREE.CylinderGeometry(0.12, 0.28, h, 6), bark, 0, h * 0.5, 0);
    for (let i = 0; i < 5; i++) {
      const cone = add(g, new THREE.ConeGeometry(1.35 - i * 0.18, 1.15, 6), leaf, 0, 1.8 + i * 0.95, 0);
      cone.rotation.y = i * 0.4;
    }
  } else if (kind === "cinder-split" || kind === "glacier-snag" || kind === "ironwood") {
    const trunk = add(g, new THREE.CylinderGeometry(0.16, 0.28, 3.4, 6), bark, 0, 1.7, 0);
    trunk.rotation.z = kind === "ironwood" ? 0.18 : 0.08;
    const split = add(g, new THREE.CylinderGeometry(0.08, 0.14, 2.2, 5), bark, 0.35, 2.6, 0.05);
    split.rotation.z = -0.55;
    add(g, new THREE.DodecahedronGeometry(0.55, 0), leaf, 0.15, 3.5, 0);
    if (kind === "glacier-snag") add(g, new THREE.OctahedronGeometry(0.28, 0), leaf, -0.2, 2.8, 0.15);
  } else if (kind === "bog-willow") {
    add(g, new THREE.CylinderGeometry(0.14, 0.26, 3.2, 6), bark, 0, 1.6, 0);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const strand = add(g, new THREE.CylinderGeometry(0.025, 0.04, 2.1, 4), leaf, Math.cos(a) * 0.55, 2.3, Math.sin(a) * 0.55);
      strand.rotation.z = Math.cos(a) * 0.45;
      strand.rotation.x = Math.sin(a) * 0.45;
    }
  } else if (kind === "fungal-cap") {
    add(g, new THREE.CylinderGeometry(0.16, 0.24, 2.6, 6), bark, 0, 1.3, 0);
    add(g, new THREE.SphereGeometry(1.05, 8, 6), leaf, 0, 2.85, 0).scale.y = 0.42;
    add(g, new THREE.SphereGeometry(0.42, 6, 5), leaf, 0.55, 2.35, 0.2).scale.y = 0.4;
  } else if (kind === "mangrove") {
    add(g, new THREE.CylinderGeometry(0.16, 0.22, 2.8, 6), bark, 0, 1.8, 0);
    for (const side of [-1, 1]) {
      const root = add(g, new THREE.CylinderGeometry(0.06, 0.1, 1.8, 5), bark, side * 0.55, 0.7, 0.1);
      root.rotation.z = side * 0.7;
    }
    add(g, new THREE.SphereGeometry(0.85, 7, 5), leaf, 0, 3.3, 0).scale.y = 0.55;
  } else if (kind === "obsidian-spire") {
    add(g, new THREE.ConeGeometry(0.55, 4.6, 5), bark, 0, 2.3, 0);
    add(g, new THREE.OctahedronGeometry(0.22, 0), leaf, 0.18, 3.4, 0.1);
  } else if (kind === "rift-bark") {
    add(g, new THREE.CylinderGeometry(0.12, 0.24, 3.6, 6), bark, 0, 1.8, 0);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(g, new THREE.OctahedronGeometry(0.22, 0), leaf, Math.cos(a) * 0.45, 3.3 + (i % 2) * 0.25, Math.sin(a) * 0.45);
    }
  } else {
    add(g, new THREE.CylinderGeometry(0.18, 0.34, 3.8, 6), bark, 0, 1.9, 0);
    add(g, new THREE.SphereGeometry(1.15, 7, 5), leaf, 0, 4.15, 0).scale.y = 0.72;
    if (kind === "frost-deadwood") add(g, new THREE.SphereGeometry(0.7, 6, 5), leaf, 0.35, 3.5, 0.1).scale.y = 0.6;
  }
  g.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  return g;
}

export function dressGoblin(root: THREE.Object3D, variant: GoblinVariant, rarity: EnemyRarity): void {
  const tint =
    variant === "ember" ? 0xff6a32 :
    variant === "frost" ? 0xb7e7ff :
    variant === "blight" ? 0x6dcc3a :
    variant === "void" ? 0x8a62d8 :
    0xffffff;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const material of mats) {
      if (!(material instanceof THREE.MeshStandardMaterial) && !(material instanceof THREE.MeshLambertMaterial)) continue;
      if (variant === "scrap") continue;
      material.color.offsetHSL(0, 0, variant === "frost" ? 0.08 : -0.02);
      material.color.lerp(new THREE.Color(tint), variant === "void" ? 0.62 : 0.5);
      if ("emissive" in material) {
        material.emissive = new THREE.Color(tint);
        material.emissiveIntensity = Math.max(material.emissiveIntensity, variant === "void" ? 0.38 : 0.2);
      }
    }
  });
  if (variant === "blight") root.scale.multiplyScalar(0.92);
  if (variant === "ember") root.scale.multiplyScalar(1.04);
  const auraColor =
    rarity === "boss" ? 0xfbbf24 :
    rarity === "elite" ? 0xc084fc :
    rarity === "champion" ? 0x4ade80 :
    tint;
  if (rarity !== "normal" || variant !== "scrap") {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.58, 18),
      new THREE.MeshBasicMaterial({ color: auraColor, transparent: true, opacity: rarity === "normal" ? 0.28 : 0.55, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    ring.name = "rarity-aura";
    root.add(ring);
  }
  if (variant === "void" || variant === "ember") {
    const glow = new THREE.PointLight(tint, variant === "void" ? 0.7 : 0.45, 3.2, 2);
    glow.position.set(0.15, 0.9, 0.1);
    root.add(glow);
  }
  root.userData.goblinVariant = variant;
}

const nameplates = new Map<string, THREE.SpriteMaterial>();

export function prewarmNameplates(names: string[], colors: string[]): void {
  for (const name of names) {
    for (const color of colors) {
      makeNameplate(name, color);
      for (const title of ["Champion", "Elite", "Boss"]) makeNameplate(`${title} ${name}`, color);
    }
  }
}

export function makeNameplate(text: string, color: string, y = 1.55): THREE.Sprite {
  const key = `${text}|${color}`;
  let mat = nameplates.get(key);
  if (!mat) {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, 256, 64);
      ctx.fillStyle = "rgba(8,8,14,0.62)";
      ctx.fillRect(8, 12, 240, 40);
      ctx.font = "bold 22px sans-serif";
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.fillText(text.slice(0, 22), 128, 40);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.userData.shared = true;
    mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    mat.userData.shared = true;
    nameplates.set(key, mat);
  }
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.7, 0.42, 1);
  sprite.position.y = y;
  sprite.name = "nameplate";
  return sprite;
}

export function makeWeaponModel(item: ItemDef): THREE.Group {
  const g = new THREE.Group();
  const rarity = item.rarity ?? "common";
  const combo = findCombo(item.keywords);
  const tint = combo?.color ?? combinedTint(item.keywords, 0xc5c0b4);
  const trim = WEAPON_RARITY_HEX[rarity];
  const metal = mat(0xb8b4aa, tint, rarity === "common" ? 0.04 : 0.28, 0.62);
  const grip = mat(0x3a2a20, 0x000000, 0, 0.05);
  const edge = mat(trim, trim, rarity === "legendary" ? 0.7 : rarity === "epic" ? 0.45 : 0.18, 0.7);
  const id = item.id;
  add(g, new THREE.CylinderGeometry(0.025, 0.03, 0.28, 6), grip, 0, 0.12, 0);
  if (id === "curved-scimitar") {
    const blade = add(g, new THREE.TorusGeometry(0.28, 0.035, 5, 10, Math.PI * 0.85), metal, 0.08, 0.42, 0);
    blade.rotation.z = -0.4;
  } else if (id === "runed-claymore") {
    add(g, new THREE.BoxGeometry(0.08, 1.15, 0.025), metal, 0, 0.78, 0);
    add(g, new THREE.BoxGeometry(0.28, 0.04, 0.04), edge, 0, 0.28, 0);
  } else if (id === "flamberge" || id === "mythic-flamberge") {
    for (let i = 0; i < 5; i++) {
      const seg = add(g, new THREE.BoxGeometry(0.07, 0.16, 0.02), metal, (i % 2 === 0 ? 0.025 : -0.025), 0.38 + i * 0.14, 0);
      seg.rotation.z = i % 2 === 0 ? 0.25 : -0.25;
    }
  } else if (id === "notched-hatchet") {
    add(g, new THREE.CylinderGeometry(0.02, 0.025, 0.55, 5), grip, 0, 0.28, 0);
    add(g, new THREE.BoxGeometry(0.22, 0.16, 0.04), metal, 0.1, 0.52, 0);
  } else if (id === "bearded-axe") {
    add(g, new THREE.CylinderGeometry(0.022, 0.028, 0.7, 5), grip, 0, 0.34, 0);
    const head = add(g, new THREE.BoxGeometry(0.28, 0.26, 0.045), metal, 0.12, 0.62, 0);
    head.rotation.z = -0.15;
    add(g, new THREE.BoxGeometry(0.08, 0.16, 0.04), edge, 0.2, 0.48, 0);
  } else if (id === "executioner-greataxe") {
    add(g, new THREE.CylinderGeometry(0.028, 0.034, 0.95, 5), grip, 0, 0.46, 0);
    add(g, new THREE.BoxGeometry(0.46, 0.28, 0.05), metal, 0, 0.92, 0);
    add(g, new THREE.BoxGeometry(0.5, 0.05, 0.055), edge, 0, 0.92, 0);
  } else if (id === "obsidian-cleaver") {
    add(g, new THREE.CylinderGeometry(0.024, 0.03, 0.62, 5), grip, 0, 0.3, 0);
    const blade = add(g, new THREE.BoxGeometry(0.16, 0.42, 0.04), mat(0x1a1224, trim, 0.35, 0.4), 0.08, 0.62, 0);
    blade.rotation.z = -0.2;
  } else if (id === "heavy-mace") {
    add(g, new THREE.CylinderGeometry(0.03, 0.036, 0.72, 6), grip, 0, 0.34, 0);
    add(g, new THREE.DodecahedronGeometry(0.13, 0), metal, 0, 0.78, 0);
  } else if (item.archetype === "pickaxe") {
    add(g, new THREE.CylinderGeometry(0.022, 0.028, 0.78, 6), grip, 0, 0.38, 0);
    const head = add(g, new THREE.TorusGeometry(0.16, 0.028, 5, 10, Math.PI * 0.92), metal, 0.02, 0.78, 0);
    head.rotation.z = Math.PI * 0.08;
    add(g, new THREE.ConeGeometry(0.035, 0.16, 5), edge, 0.2, 0.86, 0).rotation.z = -1.15;
    add(g, new THREE.ConeGeometry(0.03, 0.14, 5), metal, -0.16, 0.8, 0).rotation.z = 1.2;
  } else {
    add(g, new THREE.BoxGeometry(0.07, 0.72, 0.022), metal, 0, 0.58, 0);
    add(g, new THREE.BoxGeometry(0.22, 0.035, 0.035), edge, 0, 0.26, 0);
  }
  if (rarity !== "common") {
    const gem = add(g, new THREE.OctahedronGeometry(0.035, 0), edge, 0, 0.24, 0.03);
    gem.name = "rarity-gem";
  }
  g.userData.weaponId = item.id;
  return g;
}

export type ChestRarity = WeaponRarity;

export function makeChest(rarity: ChestRarity): THREE.Group {
  const g = new THREE.Group();
  const bodyColor =
    rarity === "legendary" ? 0x1a1210 :
    rarity === "epic" ? 0x3a2458 :
    rarity === "rare" ? 0x1d3d68 :
    rarity === "uncommon" ? 0x3d4a38 :
    0x6a4a2c;
  const trim = WEAPON_RARITY_HEX[rarity];
  const wood = mat(bodyColor, trim, rarity === "common" ? 0.02 : 0.16, rarity === "common" ? 0.04 : 0.28);
  const band = mat(trim, trim, 0.2, 0.7);
  add(g, new THREE.BoxGeometry(0.92, 0.42, 0.62), wood, 0, 0.24, 0);
  add(g, new THREE.BoxGeometry(0.96, 0.06, 0.66), band, 0, 0.42, 0);
  const lidPivot = new THREE.Group();
  lidPivot.name = "chest-lid";
  lidPivot.position.set(0, 0.46, -0.28);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.62), wood);
  lid.position.set(0, 0.08, 0.28);
  lidPivot.add(lid);
  const lidBand = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.04, 0.66), band);
  lidBand.position.set(0, 0.16, 0.28);
  lidPivot.add(lidBand);
  g.add(lidPivot);
  const glow = new THREE.PointLight(trim, rarity === "legendary" ? 0.85 : 0.35, 2.8, 2);
  glow.position.set(0, 0.4, 0);
  g.add(glow);
  g.userData.chestRarity = rarity;
  g.userData.lidAngle = 0;
  g.scale.setScalar(1.45);
  return g;
}

export function makeLootChunk(kind: "gold" | "potion" | "ore", color: number): THREE.Group {
  const g = new THREE.Group();
  if (kind === "potion") {
    add(g, new THREE.CylinderGeometry(0.06, 0.07, 0.16, 6), mat(color, color, 0.55, 0.1), 0, 0.1, 0);
    add(g, new THREE.CylinderGeometry(0.025, 0.025, 0.05, 5), mat(0xd8c8a0), 0, 0.2, 0);
  } else if (kind === "ore") {
    add(g, new THREE.DodecahedronGeometry(0.11, 0), mat(color, color, 0.25, 0.45), 0, 0.1, 0);
  } else {
    add(g, new THREE.CylinderGeometry(0.08, 0.08, 0.04, 8), mat(0xe0b84a, 0xf0d070, 0.35, 0.8), 0, 0.04, 0);
  }
  return g;
}

export function biomeGround(color: number, size: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size, 1, 1),
    painted({ color, roughness: 0.92 }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  return mesh;
}

export function keywordAccent(tags: KeywordId[]): number {
  return findCombo(tags)?.color ?? combinedTint(tags, 0xffcc88);
}
