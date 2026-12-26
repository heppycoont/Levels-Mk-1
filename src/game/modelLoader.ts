import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export const CHARACTER_MODELS = {
  knight: "/models/knight.glb",
  knight_tunic: "/models/knight_tunic.glb",
  gnome_merchant: "/models/gnome_merchant.glb",
  orc_brute: "/models/orc_brute.glb",
  goblin_raider: "/models/goblin_raider.glb",
  skeleton_knight: "/models/skeleton_knight.glb",
  ice_skeleton: "/models/ice_skeleton.glb",
  frost_lich: "/models/frost_lich.glb",
  nordic_draugr: "/models/nordic_draugr.glb",
  ogre: "/models/ogre.glb",
  builder_npc: "/models/builder_npc.glb",
  potion_seller: "/models/potion_seller.glb",
} as const;

export type CharacterModelId = keyof typeof CHARACTER_MODELS;
export type HandPose = "open" | "weapon" | "lantern" | "grab" | "cast";

const cache = new Map<CharacterModelId, THREE.Group>();
let preloadPromise: Promise<void> | null = null;

function isIceMaterial(mat: THREE.MeshStandardMaterial): boolean {
  const name = mat.name.toLowerCase();
  return name.includes("ice") || name.includes("frost");
}

function polishMaterials(root: THREE.Object3D, blenderAuthored = false): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
      if (blenderAuthored) {
        // Keep the sculpted albedo readable and stop glow maps from blooming out.
        mat.emissiveIntensity = Math.min(mat.emissiveIntensity, 0.38);
        mat.metalness = Math.min(mat.metalness, 0.55);
        mat.roughness = Math.max(mat.roughness, 0.52);
      } else if (isIceMaterial(mat)) {
        mat.metalness = Math.min(mat.metalness, 0.22);
        mat.roughness = Math.max(0.52, mat.roughness);
        mat.transparent = true;
        mat.opacity = Math.min(mat.opacity || 0.88, 0.92);
        mat.depthWrite = false;
        mat.emissiveIntensity = Math.min(Math.max(mat.emissiveIntensity, 0.55), 0.85);
      } else {
        mat.metalness = Math.min(mat.metalness, 0.48);
        mat.roughness = Math.max(mat.roughness, 0.52);
      }
      mat.flatShading = false;
      mat.needsUpdate = true;
      if (mat.map) {
        mat.map.colorSpace = THREE.SRGBColorSpace;
        mat.map.anisotropy = 4;
        mat.map.needsUpdate = true;
      }
      if (mat.emissiveMap) {
        mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
        mat.emissiveMap.needsUpdate = true;
      }
    }
  });
}

function cloneMaterials(root: THREE.Object3D): void {
  root.traverse((obj) => {
    obj.userData.restX = obj.rotation.x;
    obj.userData.restY = obj.rotation.y;
    obj.userData.restZ = obj.rotation.z;
    if (!(obj instanceof THREE.Mesh)) return;
    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map((mat) => mat.clone());
    } else {
      obj.material = obj.material.clone();
    }
  });
}

const POSE: Record<HandPose, { thumbX: number; thumbY: number; thumbZ: number; fingerY: number }> = {
  open: { thumbX: -0.08, thumbY: 0.18, thumbZ: 0.22, fingerY: 0.22 },
  weapon: { thumbX: -0.22, thumbY: 0.42, thumbZ: 0.62, fingerY: 1.12 },
  lantern: { thumbX: -0.28, thumbY: 0.48, thumbZ: 0.70, fingerY: 1.28 },
  grab: { thumbX: -0.32, thumbY: 0.52, thumbZ: 0.74, fingerY: 1.38 },
  cast: { thumbX: -0.04, thumbY: 0.10, thumbZ: 0.12, fingerY: 0.10 },
};

export function setHandPose(handGroup: THREE.Object3D, pose: HandPose): void {
  const side = handGroup.name.endsWith("L") ? -1 : 1;
  const spec = POSE[pose];
  const thumb = handGroup.getObjectByName(side < 0 ? "ThumbL" : "ThumbR");
  const fingers = handGroup.getObjectByName(side < 0 ? "FingersL" : "FingersR");
  if (thumb) {
    thumb.rotation.x = spec.thumbX;
    thumb.rotation.y = -side * spec.thumbY;
    thumb.rotation.z = -side * spec.thumbZ;
  }
  if (fingers) {
    fingers.rotation.x = 0;
    fingers.rotation.y = -side * spec.fingerY;
    fingers.rotation.z = 0;
  }
  handGroup.userData.pose = pose;
}

export function applyDefaultHandPoses(root: THREE.Object3D, id?: CharacterModelId): void {
  const left = root.getObjectByName("HandL");
  const right = root.getObjectByName("HandR");
  if (left) {
    const pose: HandPose = id === "knight" || id === "knight_tunic" ? "lantern" : left.getObjectByName("WeaponSocket") || left.getObjectByName("LanternSocket") ? "weapon" : "open";
    setHandPose(left, pose);
  }
  if (right) {
    let pose: HandPose = "open";
    if (id === "frost_lich") pose = "cast";
    else if (right.getObjectByName("WeaponSocket") || right.getObjectByName("PotionSocket") || right.getObjectByName("LanternSocket")) pose = "weapon";
    else if (id === "gnome_merchant" || id === "potion_seller") pose = "grab";
    setHandPose(right, pose);
  }
}

export function setCharacterHands(root: THREE.Object3D, left: HandPose, right: HandPose): void {
  if (
    root.userData.authoredHands ||
    root.getObjectByName("knight")?.userData.authoredHands ||
    root.getObjectByName("frost_lich")?.userData.authoredHands ||
    root.getObjectByName("goblin_raider")?.userData.authoredHands ||
    root.getObjectByName("nordic_draugr")?.userData.authoredHands ||
    root.getObjectByName("ogre")?.userData.authoredHands
  ) {
    return;
  }
  const handL = root.getObjectByName("HandL");
  const handR = root.getObjectByName("HandR");
  if (handL) setHandPose(handL, left);
  if (handR) setHandPose(handR, right);
}

export function modelsReady(): boolean {
  return cache.size === Object.keys(CHARACTER_MODELS).length;
}

export async function preloadCharacterModels(): Promise<void> {
  if (preloadPromise) return preloadPromise;
  preloadPromise = (async () => {
    const loader = new GLTFLoader();
    await Promise.all(
      (Object.entries(CHARACTER_MODELS) as [CharacterModelId, string][]).map(async ([id, url]) => {
        try {
          const gltf = await loader.loadAsync(url);
          const root = gltf.scene;
          const blenderAuthored = (gltf.asset?.generator ?? "").toLowerCase().includes("blender");
          root.userData.blenderAuthored = blenderAuthored;
          root.userData.authoredHands = blenderAuthored && (id === "knight" || id === "frost_lich" || id === "goblin_raider" || id === "nordic_draugr" || id === "ogre");
          polishMaterials(root, blenderAuthored);
          if (!root.userData.authoredHands) applyDefaultHandPoses(root, id);
          cache.set(id, root);
        } catch (err) {
          console.warn(`Character model ${id} failed to load from ${url}`, err);
        }
      }),
    );
  })();
  return preloadPromise;
}

export function cloneCharacterModel(id: CharacterModelId): THREE.Group | null {
  const src = cache.get(id);
  if (!src) return null;
  const clone = src.clone(true);
  cloneMaterials(clone);
  clone.userData.blenderAuthored = !!src.userData.blenderAuthored;
  clone.userData.authoredHands = !!src.userData.authoredHands;
  if (!clone.userData.authoredHands) applyDefaultHandPoses(clone, id);
  const group = new THREE.Group();
  group.name = id;
  group.userData.authoredHands = clone.userData.authoredHands;
  group.add(clone);
  return group;
}

export function findNamed(root: THREE.Object3D, ...names: string[]): THREE.Object3D | null {
  for (const name of names) {
    const found = root.getObjectByName(name);
    if (found) return found;
  }
  return null;
}
