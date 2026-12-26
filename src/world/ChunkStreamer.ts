import * as THREE from "three";
import type { PhysicsWorld } from "../physics/PhysicsWorld";
import type { TextureSet } from "../render/textures";
import { makeFallenLog, makeStandingStone } from "../render/m5meshes";
import { makeFence } from "../render/m6meshes";
import { makeBoulder, makeMistRibbon } from "../render/meshes";
import { makeEzTree } from "../render/eztree";
import { makeBiomeRuin, makeClutter, makePool, painterlyGround } from "../render/terrain";
import type { KeywordId } from "../keywords/registry";
import type { EnemyArchetype } from "../entities/types";
import type { GoblinVariant } from "../render/m4meshes";
import { Rng } from "./rng";
import {
  CHUNK_RADIUS,
  CHUNK_SIZE,
  biomeForChunk,
  chunkCenter,
  chunkCoord,
  chunkKey,
  chunkRngSeed,
  dangerDamageScale,
  dangerHpScale,
  dangerTier,
} from "./overworld";
import { rollEnemyRarityAt } from "../game/rarity";
import { nodesFor } from "../game/resources";
import type { BiomeId, WorldBuilder, WorldState } from "./World";

interface LoadedChunk {
  key: string;
  cx: number;
  cz: number;
  biome: BiomeId;
  root: THREE.Group;
  entityIds: Set<string>;
}

export class ChunkStreamer {
  private readonly loaded = new Map<string, LoadedChunk>();

  constructor(
    private readonly builder: WorldBuilder,
    private readonly world: WorldState,
    private readonly physics: PhysicsWorld,
    private readonly textures: TextureSet,
  ) {}

  get loadedCount(): number {
    return this.loaded.size;
  }

  loadedBiomes(): BiomeId[] {
    return [...this.loaded.values()].map((chunk) => chunk.biome);
  }

  update(x: number, z: number, heldId: string | null): void {
    const pcx = chunkCoord(x);
    const pcz = chunkCoord(z);
    const keep = new Set<string>();
    for (let dz = -CHUNK_RADIUS; dz <= CHUNK_RADIUS; dz++) {
      for (let dx = -CHUNK_RADIUS; dx <= CHUNK_RADIUS; dx++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = chunkKey(cx, cz);
        keep.add(key);
        if (!this.loaded.has(key)) this.load(cx, cz);
      }
    }
    keep.add(chunkKey(0, 0));
    if (!this.loaded.has(chunkKey(0, 0))) this.load(0, 0);

    for (const [key, chunk] of this.loaded) {
      const dist = Math.max(Math.abs(chunk.cx - pcx), Math.abs(chunk.cz - pcz));
      if (keep.has(key) || dist <= CHUNK_RADIUS + 1) continue;
      if (heldId && chunk.entityIds.has(heldId)) continue;
      this.unload(key);
    }
  }

  disposeAll(): void {
    for (const key of [...this.loaded.keys()]) this.unload(key);
  }

  private load(cx: number, cz: number): void {
    const biome = biomeForChunk(this.world.seed, cx, cz);
    const key = chunkKey(cx, cz);
    const root = new THREE.Group();
    root.name = `chunk-${key}`;
    this.world.chunkRoot.add(root);
    const chunk: LoadedChunk = { key, cx, cz, biome, root, entityIds: new Set() };
    this.loaded.set(key, chunk);
    if (biome === "town") return;

    const rng = new Rng(chunkRngSeed(this.world.seed, cx, cz));
    const center = chunkCenter(cx, cz);
    const ground = painterlyGround(biome, CHUNK_SIZE + 1.2);
    ground.position.set(center.x, 0.015, center.z);
    ground.frustumCulled = false;
    root.add(ground);
    root.add(makeClutter(biome, chunkRngSeed(this.world.seed, cx, cz), center.x, center.z, CHUNK_SIZE));
    if (biome === "meadow" || biome === "mire") {
      const poolRng = new Rng(chunkRngSeed(this.world.seed ^ 0x51f, cx, cz));
      if (poolRng.chance(biome === "mire" ? 0.72 : 0.4)) {
        root.add(makePool(biome, center.x + poolRng.range(-8, 8), center.z + poolRng.range(-8, 8), poolRng.range(2.2, 4.2)));
      }
    }

    const spot = () => ({
      x: center.x + rng.range(-CHUNK_SIZE * 0.42, CHUNK_SIZE * 0.42),
      z: center.z + rng.range(-CHUNK_SIZE * 0.42, CHUNK_SIZE * 0.42),
    });

    if (biome === "meadow") this.dressMeadow(chunk, rng, spot);
    else if (biome === "woods") this.dressWoods(chunk, rng, spot);
    else this.dressHostile(chunk, rng, spot);
    this.dressResources(chunk, rng, spot);
  }

  private dressResources(chunk: LoadedChunk, rng: Rng, spot: () => { x: number; z: number }): void {
    const defs = nodesFor(chunk.biome);
    for (const def of defs) {
      const count = def.id === "pumpkin" ? 2 : rng.chance(0.35) ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const p = spot();
        this.track(chunk, this.builder.spawnStreamResource(this.world, chunk.root, def, p.x, p.z).id);
      }
    }
    const veins = rng.chance(0.45) ? 2 : 1;
    for (let i = 0; i < veins; i++) {
      const p = spot();
      this.track(chunk, this.builder.spawnStreamOre(this.world, chunk.root, chunk.biome, p.x, p.z).id);
    }
  }

  private track(chunk: LoadedChunk, id: string): void {
    chunk.entityIds.add(id);
    const ent = this.world.entities.find((e) => e.id === id);
    if (ent) ent.mesh.userData.chunkKey = chunk.key;
  }

  private dressMeadow(chunk: LoadedChunk, rng: Rng, spot: () => { x: number; z: number }): void {
    for (let i = 0; i < 3; i++) {
      const p = spot();
      const boulder = makeBoulder(this.textures, rng);
      this.track(chunk, this.builder.spawnStreamProp(this.world, chunk.root, boulder, "Meadow Boulder", "stone", ["stone"], p.x, p.z, "meadow", 0.42, 0.28, 0.38).id);
    }
    if (rng.chance(0.7)) {
      const p = spot();
      const log = makeFallenLog(0x6a5340);
      this.track(chunk, this.builder.spawnStreamProp(this.world, chunk.root, log, "Fallen Meadow Log", "crate", ["light"], p.x, p.z, "meadow", 0.85, 0.18, 0.22).id);
    }
    if (rng.chance(0.45)) {
      const p = spot();
      const fence = makeFence();
      fence.rotation.y = rng.range(0, Math.PI);
      chunk.root.add(fence);
      fence.position.set(p.x, 0, p.z);
    }
    const trees = rng.int(2, 4);
    for (let i = 0; i < trees; i++) {
      const p = spot();
      const birch = rng.chance(0.45);
      const mesh = makeEzTree("meadow", birch ? 1 : 0, chunkRngSeed(this.world.seed, chunk.cx, chunk.cz) + i);
      this.track(chunk, this.builder.spawnStreamTree(this.world, chunk.root, mesh, birch ? "Meadow Birch" : "Meadow Oak", ["light"], p.x, p.z, "meadow", 28).id);
    }
    for (let i = 0; i < 3; i++) {
      const p = spot();
      this.track(chunk, this.builder.spawnStreamGather(this.world, chunk.root, i === 2 ? "stick" : "stone", p.x, p.z, "meadow").id);
    }
  }

  private dressWoods(chunk: LoadedChunk, rng: Rng, spot: () => { x: number; z: number }): void {
    for (let i = 0; i < 8; i++) {
      const p = spot();
      const pine = makeEzTree("woods", 1, chunkRngSeed(this.world.seed, chunk.cx, chunk.cz) + i * 3);
      this.track(chunk, this.builder.spawnStreamTree(this.world, chunk.root, pine, "Tall Forest Pine", ["light"], p.x, p.z, "woods", 36).id);
    }
    for (let i = 0; i < 3; i++) {
      const p = spot();
      this.track(chunk, this.builder.spawnStreamTree(this.world, chunk.root, makeEzTree("woods", 0, chunkRngSeed(this.world.seed, chunk.cx + 3, chunk.cz) + i), "Mossy Forest Oak", ["light"], p.x, p.z, "woods", 34).id);
    }
    for (let i = 0; i < 2; i++) {
      const p = spot();
      const mist = makeMistRibbon(this.textures);
      mist.position.set(p.x, 1.1, p.z);
      chunk.root.add(mist);
    }
    const logSpot = spot();
    this.track(chunk, this.builder.spawnStreamProp(this.world, chunk.root, makeFallenLog(0x3a3024), "Fallen Forest Trunk", "crate", ["light"], logSpot.x, logSpot.z, "woods", 0.9, 0.2, 0.24).id);
    if (rng.chance(0.55)) {
      const p = spot();
      this.track(chunk, this.builder.spawnStreamProp(this.world, chunk.root, makeBiomeRuin("woods"), "Moss-Draped Forest Arch", "stone", ["stone"], p.x, p.z, "woods", 0.28, 1.05, 0.28).id);
      if (rng.chance(0.7)) {
        this.track(chunk, this.builder.spawnStreamChest(this.world, chunk.root, "woods", p.x + 1.6, p.z + 0.8, rng.chance(0.25) ? "uncommon" : "common", ["stone", "light"]).id);
      }
    }
    const boars = rng.int(1, 2);
    for (let i = 0; i < boars; i++) {
      const p = spot();
      this.track(chunk, this.builder.spawnStreamEnemy(this.world, chunk.root, "boar", p.x, p.z, "woods", ["heavy"], { name: "Forest Boar" }).id);
    }
    if (rng.chance(0.55)) {
      const p = spot();
      this.track(chunk, this.builder.spawnStreamEnemy(this.world, chunk.root, "ent", p.x, p.z, "woods", ["heavy", "stone"], { name: "Ancient Ent" }).id);
    }
    const plants = rng.int(1, 2);
    for (let i = 0; i < plants; i++) {
      const p = spot();
      this.track(chunk, this.builder.spawnStreamEnemy(this.world, chunk.root, "plant", p.x, p.z, "woods", ["venom", "poison"], { name: "Thorny Sporebloom" }).id);
    }
  }

  private dressHostile(chunk: LoadedChunk, rng: Rng, spot: () => { x: number; z: number }): void {
    const biome = chunk.biome;
    const tier = dangerTier(chunk.cx, chunk.cz);
    const hpScale = dangerHpScale(chunk.cx, chunk.cz);
    const damageScale = dangerDamageScale(chunk.cx, chunk.cz);
    const trees = hostileTrees(biome);
    for (let i = 0; i < 6; i++) {
      const p = spot();
      const spec = trees[i % trees.length]!;
      this.track(chunk, this.builder.spawnStreamTree(this.world, chunk.root, makeEzTree(biome, i, chunkRngSeed(this.world.seed, chunk.cx, chunk.cz) + i * 5), spec.name, spec.tags, p.x, p.z, biome, 40).id);
    }
    const prop = spot();
    const color = biome === "crypt" ? 0x8aa0b4 : biome === "mire" ? 0x3a4a30 : biome === "void" ? 0x2a2038 : 0x4a3028;
    this.track(chunk, this.builder.spawnStreamProp(this.world, chunk.root, makeStandingStone(color), "Biome Standing Stone", "stone", hostileTags(biome), prop.x, prop.z, biome, 0.32, 0.85, 0.32).id);
    if (rng.chance(0.7)) {
      const ruinSpot = spot();
      const ruinName = biome === "crypt" ? "Broken Crypt Pillar" : biome === "forest" ? "Charred Wooden Fence" : biome === "void" ? "Shattered Void Arch" : "Moss-Draped Mire Arch";
      this.track(chunk, this.builder.spawnStreamProp(this.world, chunk.root, makeBiomeRuin(biome), ruinName, "stone", hostileTags(biome), ruinSpot.x, ruinSpot.z, biome, 0.28, 0.9, 0.28).id);
    }
    if (rng.chance(0.65)) {
      const p = spot();
      const rarity = tier >= 2.6 ? "rare" : tier >= 1.8 ? "uncommon" : "common";
      this.track(chunk, this.builder.spawnStreamChest(this.world, chunk.root, biome, p.x, p.z, rarity, hostileTags(biome)).id);
    }
    const roster = hostileRoster(biome, rng, tier);
    for (const spawn of roster) {
      const p = spot();
      this.track(
        chunk,
        this.builder.spawnStreamEnemy(this.world, chunk.root, spawn.archetype, p.x, p.z, biome, spawn.tags, {
          variant: spawn.variant,
          name: spawn.name,
          hpScale,
          damageScale,
          rarity: rollEnemyRarityAt(tier, rng.next() * 100),
        }).id,
      );
    }
  }

  private unload(key: string): void {
    const chunk = this.loaded.get(key);
    if (!chunk) return;
    const ids = chunk.entityIds;
    this.world.enemies = this.world.enemies.filter((brain) => !ids.has(brain.entity.id));
    const remain = [];
    for (const ent of this.world.entities) {
      if (!ids.has(ent.id)) {
        remain.push(ent);
        continue;
      }
      if (ent.body) this.physics.remove(ent.body);
      ent.mesh.parent?.remove(ent.mesh);
    }
    this.world.entities = remain;
    chunk.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !obj.geometry.userData.shared) obj.geometry.dispose();
    });
    chunk.root.parent?.remove(chunk.root);
    this.loaded.delete(key);
  }
}

function hostileTags(biome: BiomeId): KeywordId[] {
  if (biome === "crypt") return ["frost", "stone"];
  if (biome === "mire") return ["venom", "stone"];
  if (biome === "void") return ["void", "stone"];
  return ["fire", "stone"];
}

function hostileTrees(biome: BiomeId): Array<{ kind: string; name: string; tags: KeywordId[] }> {
  if (biome === "crypt") {
    return [
      { kind: "frost-deadwood", name: "Frost Deadwood", tags: ["frost"] },
      { kind: "ice-pine", name: "Ice Pine", tags: ["frost", "light"] },
      { kind: "glacier-snag", name: "Glacier Snag", tags: ["frost", "stone"] },
    ];
  }
  if (biome === "mire") {
    return [
      { kind: "bog-willow", name: "Weeping Bog-Willow", tags: ["venom"] },
      { kind: "fungal-cap", name: "Fungal-Cap Swamp Tree", tags: ["venom", "poison"] },
      { kind: "mangrove", name: "Root-Arch Mangrove", tags: ["venom", "heavy"] },
    ];
  }
  if (biome === "void") {
    return [
      { kind: "obsidian-spire", name: "Obsidian Spire", tags: ["void", "stone"] },
      { kind: "rift-bark", name: "Rift Bark", tags: ["void"] },
      { kind: "ironwood", name: "Ironwood", tags: ["void", "heavy"] },
    ];
  }
  return [
    { kind: "lava-oak", name: "Charred Lava-Sap Oak", tags: ["fire", "stone"] },
    { kind: "ember-pine", name: "Ember-Needled Scorched Pine", tags: ["fire"] },
    { kind: "cinder-split", name: "Twisted Split Cinder-Trunk", tags: ["fire", "heavy"] },
  ];
}

function hostileRoster(
  biome: BiomeId,
  rng: Rng,
  tier: number,
): Array<{ archetype: EnemyArchetype; tags: KeywordId[]; variant?: GoblinVariant; name?: string }> {
  const depth = Math.max(0, tier - 1);
  const ogreChance = Math.min(0.7, 0.12 + depth * 0.07);
  if (biome === "crypt") {
    const list: Array<{ archetype: EnemyArchetype; tags: KeywordId[]; name?: string }> = [
      { archetype: "ice_skeleton", tags: ["frost", "undead"] },
      { archetype: "skeleton", tags: ["frost", "undead"] },
      { archetype: "draugr", tags: ["frost", "undead", "heavy"] },
    ];
    if (rng.chance(Math.min(0.62, 0.22 + depth * 0.05))) list.push({ archetype: "lich", tags: ["frost", "arcane", "undead"], name: "Frost Lich" });
    return list;
  }
  if (biome === "mire") {
    return [
      { archetype: "spider", tags: ["venom", "poison"], name: "Mire Spider" },
      { archetype: "spider", tags: ["venom"], name: "Mire Spider" },
      { archetype: "thrall", tags: ["venom", "undead"], name: "Mire Thrall" },
      { archetype: "goblin", tags: ["venom"], variant: "blight" },
    ];
  }
  if (biome === "void") {
    const list: Array<{ archetype: EnemyArchetype; tags: KeywordId[]; variant?: GoblinVariant; name?: string }> = [
      { archetype: "goblin", tags: ["void"], variant: "void" },
      { archetype: "thrall", tags: ["void", "undead"], name: "Void Thrall" },
      { archetype: "spider", tags: ["void"], name: "Rift Spider" },
    ];
    if (rng.chance(ogreChance)) list.push({ archetype: "ogre", tags: ["void", "heavy"], name: "Void Ogre" });
    return list;
  }
  const list: Array<{ archetype: EnemyArchetype; tags: KeywordId[]; variant?: GoblinVariant; name?: string }> = [
    { archetype: "goblin", tags: ["fire"], variant: "ember" },
    { archetype: "goblin", tags: ["light", "stone"], variant: "scrap" },
    { archetype: "spider", tags: ["fire"], name: "Cinder Spider" },
  ];
  if (rng.chance(0.35)) list.push({ archetype: "brute", tags: ["heavy", "fire"] });
  if (rng.chance(ogreChance)) list.push({ archetype: "ogre", tags: ["fire", "heavy"], name: "Ash Ogre" });
  return list;
}
