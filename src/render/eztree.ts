import * as THREE from "three";
import { Tree } from "@dgreenheck/ez-tree";
import type { BiomeId } from "../world/World";

type TreeKind = "oak" | "birch" | "pine" | "dead" | "willow";

interface TreeLook {
  preset: string;
  kind: TreeKind;
  bark: number;
  leaf: number;
  height: number;
  bare: boolean;
}

const LOOK: Record<string, TreeLook> = {
  "meadow-oak": { preset: "Oak Medium", kind: "oak", bark: 0x6a4a30, leaf: 0x6f9a3c, height: 6.4, bare: false },
  "meadow-birch": { preset: "Ash Small", kind: "birch", bark: 0xd8d0c0, leaf: 0x8fbf55, height: 5.6, bare: false },
  "woods-pine": { preset: "Pine Medium", kind: "pine", bark: 0x4a3424, leaf: 0x2f5a34, height: 8.2, bare: false },
  "woods-oak": { preset: "Oak Small", kind: "oak", bark: 0x3e4a30, leaf: 0x3d6b38, height: 6.8, bare: false },
  "forest-oak": { preset: "Oak Medium", kind: "oak", bark: 0x2a1810, leaf: 0x8a3218, height: 6.6, bare: false },
  "forest-pine": { preset: "Pine Small", kind: "pine", bark: 0x241610, leaf: 0x5a2414, height: 7.2, bare: false },
  "crypt-dead": { preset: "Ash Medium", kind: "dead", bark: 0x8aa0b0, leaf: 0xd7f2ff, height: 6.2, bare: true },
  "crypt-pine": { preset: "Pine Small", kind: "pine", bark: 0x6a8494, leaf: 0xc8e8f4, height: 7.0, bare: false },
  "mire-willow": { preset: "Ash Medium", kind: "willow", bark: 0x2c3824, leaf: 0x3f6a32, height: 6.0, bare: false },
  "void-dead": { preset: "Oak Small", kind: "dead", bark: 0x1a1424, leaf: 0x6a48b0, height: 6.4, bare: true },
};

const prototypes = new Map<string, THREE.Group>();
const liveTrees: Tree[] = [];

function prepareMap(map: THREE.Texture | null, leaf: boolean): void {
  if (!map) return;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  if (leaf) {
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    map.magFilter = THREE.LinearFilter;
  }
  map.needsUpdate = true;
}

function tintTree(root: THREE.Object3D, look: TreeLook): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    obj.geometry.userData.shared = true;
    const uv = obj.geometry.getAttribute("uv");
    if (uv && !obj.geometry.getAttribute("uv1")) obj.geometry.setAttribute("uv1", uv);
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!(mat instanceof THREE.MeshPhongMaterial) && !(mat instanceof THREE.MeshStandardMaterial)) continue;
      const leaf = obj === (root as Tree).leavesMesh || mat.name.toLowerCase().includes("leaf");
      mat.color.setHex(leaf ? look.leaf : look.bark);
      if (mat instanceof THREE.MeshPhongMaterial) {
        mat.emissive.setHex(leaf ? look.leaf : 0x000000);
        mat.emissiveIntensity = leaf ? 0.16 : 0;
        mat.shininess = leaf ? 8 : 4;
        prepareMap(mat.map, leaf);
        if (mat.aoMap && !obj.geometry.getAttribute("uv1") && uv) obj.geometry.setAttribute("uv1", uv);
      }
      if ("roughness" in mat) mat.roughness = Math.max(0.62, (mat as THREE.MeshStandardMaterial).roughness ?? 0.7);
      mat.userData.shared = true;
    }
    if (look.bare && obj === (root as Tree).leavesMesh) obj.visible = false;
  });
}

function prototype(key: string, seed: number): THREE.Group {
  const cached = prototypes.get(key);
  if (cached) return cached;
  const look = LOOK[key]!;
  const tree = new Tree();
  tree.loadPreset(look.preset);
  tree.options.seed = seed;
  tree.options.branch.levels = Math.min(3, Math.max(2, tree.options.branch.levels));
  if (tree.options.leaves) tree.options.leaves.count = Math.min(16, Math.max(12, tree.options.leaves.count));
  tree.generate();
  const box = new THREE.Box3().setFromObject(tree);
  const size = new THREE.Vector3();
  box.getSize(size);
  const scale = look.height / Math.max(1, size.y);
  tree.scale.setScalar(scale);
  tree.position.y = -box.min.y * scale;
  tintTree(tree, look);
  tree.userData.ezTree = true;
  prototypes.set(key, tree);
  liveTrees.push(tree);
  return tree;
}

export function biomeTreeKey(biome: BiomeId, variant: number): string {
  if (biome === "meadow") return variant % 2 === 0 ? "meadow-oak" : "meadow-birch";
  if (biome === "woods") return variant % 3 === 0 ? "woods-oak" : "woods-pine";
  if (biome === "forest") return variant % 2 === 0 ? "forest-oak" : "forest-pine";
  if (biome === "crypt") return variant % 2 === 0 ? "crypt-dead" : "crypt-pine";
  if (biome === "mire") return "mire-willow";
  if (biome === "void") return "void-dead";
  return "meadow-oak";
}

export function prewarmEzTrees(): void {
  for (const key of Object.keys(LOOK)) prototype(key, 1000);
}

export function makeEzTree(biome: BiomeId, variant: number, seed: number): THREE.Group {
  const key = biomeTreeKey(biome, variant);
  const proto = prototype(key, 1000 + (seed % 97) + variant * 17);
  const clone = proto.clone(true);
  clone.userData.ezTree = true;
  clone.userData.sharedTree = true;
  clone.rotation.y = ((seed % 360) * Math.PI) / 180;
  const wobble = 0.92 + ((seed % 17) / 17) * 0.18;
  clone.scale.multiplyScalar(wobble);
  return clone;
}

export function updateEzTrees(time: number): void {
  for (const tree of liveTrees) tree.update(time);
}
