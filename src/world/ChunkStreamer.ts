import * as THREE from "three";
import type { PhysicsWorld } from "../physics/PhysicsWorld";
import type { TextureSet } from "../render/textures";
import { makeFallenLog, makeStandingStone } from "../render/m5meshes";
import { makeFence } from "../render/m6meshes";
import { makeBoulder, makeEnemy, makeMistRibbon } from "../render/meshes";
import { makeEzTree, prewarmEzTrees } from "../render/eztree";
import { attachBiomeWarmup, makeBiomeRuin, makeClutterLayer, makePool, painterlyGround, prewarmTerrain } from "../render/terrain";
import type { KeywordId } from "../keywords/registry";
import type { EnemyArchetype, TaggedEntity } from "../entities/types";
import { prewarmNameplates, type GoblinVariant } from "../render/m4meshes";
import { ENEMY_RARITY_COLOR } from "../game/rarity";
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
import { NODES, nodesFor } from "../game/resources";
import { makeOreBoulder, makeResourceNode, oreSpecFor } from "../render/resources";
import type { BiomeId, WorldBuilder, WorldState } from "./World";

const LOAD_RADIUS = CHUNK_RADIUS;
const UNLOAD_RADIUS = CHUNK_RADIUS + 1;
const FRAME_BUDGET_MS = 5;
const STEP_LIMIT_MS = 8;
const DISPOSE_PER_FRAME = 6;
const STREAM_LIGHTS = 16;

class StreamLightPool {
  private readonly slots: THREE.PointLight[] = [];
  private readonly free: THREE.PointLight[] = [];
  private readonly bound: Array<{ slot: THREE.PointLight; anchor: THREE.Object3D; local: THREE.Vector3; ownerId: string }> = [];
  private readonly worldPos = new THREE.Vector3();

  constructor(parent: THREE.Object3D, count: number) {
    for (let i = 0; i < count; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 4, 2);
      light.name = "stream-light";
      parent.add(light);
      this.slots.push(light);
      this.free.push(light);
    }
  }

  absorb(root: THREE.Object3D, ownerId: string): void {
    const found: THREE.PointLight[] = [];
    root.traverse((obj) => {
      if (obj instanceof THREE.PointLight) found.push(obj);
    });
    for (const src of found) {
      const anchor = src.parent ?? root;
      const local = src.position.clone();
      src.parent?.remove(src);
      const slot = this.free.pop();
      if (!slot) continue;
      slot.color.copy(src.color);
      slot.intensity = src.intensity;
      slot.distance = src.distance;
      slot.decay = src.decay;
      this.bound.push({ slot, anchor, local, ownerId });
    }
    this.sync();
  }

  release(ownerId: string): void {
    for (let i = this.bound.length - 1; i >= 0; i--) {
      const item = this.bound[i]!;
      if (item.ownerId !== ownerId) continue;
      item.slot.intensity = 0;
      this.free.push(item.slot);
      this.bound.splice(i, 1);
    }
  }

  releaseAll(): void {
    for (const item of this.bound) {
      item.slot.intensity = 0;
      this.free.push(item.slot);
    }
    this.bound.length = 0;
  }

  sync(): void {
    for (const item of this.bound) {
      item.anchor.updateWorldMatrix(true, false);
      this.worldPos.copy(item.local).applyMatrix4(item.anchor.matrixWorld);
      item.slot.position.copy(this.worldPos);
    }
  }
}

interface LoadedChunk {
  key: string;
  cx: number;
  cz: number;
  biome: BiomeId;
  root: THREE.Group;
  entityIds: Set<string>;
  ready: boolean;
}

interface LoadJob {
  kind: "load";
  key: string;
  cx: number;
  cz: number;
  chunk: LoadedChunk;
  steps: Array<() => void>;
  index: number;
}

interface UnloadJob {
  kind: "unload";
  key: string;
  chunk: LoadedChunk;
  bodies: Array<NonNullable<TaggedEntity["body"]>>;
  meshes: THREE.Object3D[];
  bodyIndex: number;
  meshIndex: number;
  detached: boolean;
}

type StreamJob = LoadJob | UnloadJob;

export class ChunkStreamer {
  private readonly loaded = new Map<string, LoadedChunk>();
  private readonly disposeQueue: Array<THREE.BufferGeometry | THREE.InstancedMesh> = [];
  private pendingLoads: Array<{ cx: number; cz: number; key: string; dist: number }> = [];
  private pendingUnloads: Array<{ key: string; dist: number }> = [];
  private active: StreamJob | null = null;
  private playerX = 0;
  private playerZ = 0;
  private heldId: string | null = null;
  private readonly streamLights: StreamLightPool;

  constructor(
    private readonly builder: WorldBuilder,
    private readonly world: WorldState,
    private readonly physics: PhysicsWorld,
    private readonly textures: TextureSet,
  ) {
    prewarmTerrain();
    prewarmEzTrees();
    attachBiomeWarmup(this.world.chunkRoot);
    this.attachTreeWarmup();
    this.stripWarmupLights();
    this.streamLights = new StreamLightPool(this.world.chunkRoot, STREAM_LIGHTS);
    prewarmNameplates(
      [
        "Forest Boar",
        "Ancient Ent",
        "Thorny Sporebloom",
        "Frost Lich",
        "Mire Spider",
        "Mire Thrall",
        "Void Thrall",
        "Rift Spider",
        "Void Ogre",
        "Ember Pyro",
        "Scrap Raider",
        "Cinder Spider",
        "Ash Ogre",
        "Goblin Raider",
        "Armored Brute",
        "Crypt Skeleton",
        "Ice Skeleton",
        "Nordic Draugr",
        "Huge Ogre",
        "Swarm Spider",
        "Risen Thrall",
        "Blight Stalker",
        "Void Tinker",
      ],
      Object.values(ENEMY_RARITY_COLOR),
    );
  }

  private stripWarmupLights(): void {
    const warm = this.world.chunkRoot.getObjectByName("biome-warmup");
    if (!warm) return;
    const lights: THREE.PointLight[] = [];
    warm.traverse((obj) => {
      if (obj instanceof THREE.PointLight) lights.push(obj);
    });
    for (const light of lights) light.parent?.remove(light);
  }

  private attachTreeWarmup(): void {
    const warm = this.world.chunkRoot.getObjectByName("biome-warmup");
    if (!warm) return;
    const biomes: BiomeId[] = ["meadow", "woods", "forest", "crypt", "mire", "void"];
    let slot = 0;
    for (const biome of biomes) {
      const variants = biome === "mire" || biome === "void" ? [0] : [0, 1];
      for (const variant of variants) {
        const tree = makeEzTree(biome, variant, 20 + slot * 13);
        tree.position.set(slot * 1.4, 0, 2);
        tree.scale.multiplyScalar(0.12);
        tree.traverse((obj) => {
          obj.frustumCulled = false;
        });
        warm.add(tree);
        slot += 1;
      }
      const ruin = makeBiomeRuin(biome);
      ruin.position.set(slot * 1.4, 0, -2);
      ruin.scale.setScalar(0.2);
      ruin.traverse((obj) => {
        obj.frustumCulled = false;
      });
      warm.add(ruin);
    }
    let propSlot = 0;
    for (const node of NODES) {
      const mesh = makeResourceNode(node.id);
      mesh.position.set(propSlot * 0.8, 0, 4);
      mesh.scale.setScalar(0.2);
      mesh.traverse((obj) => {
        obj.frustumCulled = false;
      });
      warm.add(mesh);
      propSlot += 1;
    }
    const oreBiomes: BiomeId[] = ["meadow", "woods", "forest", "crypt", "mire", "void"];
    for (const biome of oreBiomes) {
      const ore = makeOreBoulder(oreSpecFor(biome));
      ore.position.set(propSlot * 0.8, 0, 5);
      ore.scale.setScalar(0.2);
      ore.traverse((obj) => {
        obj.frustumCulled = false;
      });
      warm.add(ore);
      propSlot += 1;
    }
    const enemies: EnemyArchetype[] = ["boar", "ent", "plant", "spider", "goblin", "thrall", "brute", "skeleton", "ice_skeleton", "draugr", "lich", "ogre"];
    for (const archetype of enemies) {
      const built = makeEnemy(archetype, this.textures);
      built.group.position.set(propSlot * 0.6, 0, 6);
      built.group.scale.multiplyScalar(0.08);
      built.group.traverse((obj) => {
        obj.frustumCulled = false;
      });
      warm.add(built.group);
      propSlot += 1;
    }
  }

  get loadedCount(): number {
    return this.loaded.size;
  }

  loadedBiomes(): BiomeId[] {
    return [...this.loaded.values()].map((chunk) => chunk.biome);
  }

  update(x: number, z: number, heldId: string | null): void {
    this.playerX = x;
    this.playerZ = z;
    this.heldId = heldId;
    this.streamLights.sync();
    this.rebuildQueues();
    this.pump(FRAME_BUDGET_MS, 1);
  }

  flush(): void {
    let guard = 0;
    while (guard++ < 800) {
      this.rebuildQueues();
      if (!this.active && this.pendingLoads.length === 0 && this.pendingUnloads.length === 0 && this.disposeQueue.length === 0) break;
      this.pump(40, 12);
    }
  }

  hideWarmup(): void {
    const warm = this.world.chunkRoot.getObjectByName("biome-warmup");
    if (warm) warm.visible = false;
  }

  disposeAll(): void {
    this.active = null;
    this.pendingLoads = [];
    this.pendingUnloads = [];
    this.streamLights.releaseAll();
    for (const key of [...this.loaded.keys()]) this.unloadNow(key);
    this.drainDispose(this.disposeQueue.length);
  }

  private rebuildQueues(): void {
    const pcx = chunkCoord(this.playerX);
    const pcz = chunkCoord(this.playerZ);
    const loads: Array<{ cx: number; cz: number; key: string; dist: number }> = [];
    for (let dz = -LOAD_RADIUS; dz <= LOAD_RADIUS; dz++) {
      for (let dx = -LOAD_RADIUS; dx <= LOAD_RADIUS; dx++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = chunkKey(cx, cz);
        if (this.loaded.has(key)) continue;
        if (this.active?.kind === "load" && this.active.key === key) continue;
        loads.push({ cx, cz, key, dist: Math.max(Math.abs(dx), Math.abs(dz)) });
      }
    }
    const townKey = chunkKey(0, 0);
    if (!this.loaded.has(townKey) && !(this.active?.kind === "load" && this.active.key === townKey)) {
      loads.push({ cx: 0, cz: 0, key: townKey, dist: Math.max(Math.abs(pcx), Math.abs(pcz)) });
    }
    loads.sort((a, b) => a.dist - b.dist || a.key.localeCompare(b.key));
    this.pendingLoads = loads;

    const unloads: Array<{ key: string; dist: number }> = [];
    for (const chunk of this.loaded.values()) {
      const dist = Math.max(Math.abs(chunk.cx - pcx), Math.abs(chunk.cz - pcz));
      if (chunk.key === townKey || dist <= UNLOAD_RADIUS) continue;
      if (this.heldId && chunk.entityIds.has(this.heldId)) continue;
      if (this.active?.kind === "unload" && this.active.key === chunk.key) continue;
      if (this.active?.kind === "load" && this.active.key === chunk.key) continue;
      unloads.push({ key: chunk.key, dist });
    }
    unloads.sort((a, b) => b.dist - a.dist || a.key.localeCompare(b.key));
    this.pendingUnloads = unloads;

    if (this.active?.kind === "load") {
      const dist = Math.max(Math.abs(this.active.cx - pcx), Math.abs(this.active.cz - pcz));
      if (this.active.key !== townKey && dist > UNLOAD_RADIUS) this.cancelActiveLoad();
    }
  }

  private pump(budgetMs: number, maxChunks: number): void {
    const start = performance.now();
    let finished = 0;
    let steps = 0;
    while (finished < maxChunks) {
      const elapsed = performance.now() - start;
      if (steps > 0 && elapsed >= 3) break;
      if (elapsed >= budgetMs) break;
      if (!this.active) this.startNextJob();
      if (!this.active) break;
      const stepStart = performance.now();
      const done = this.stepActive();
      steps += 1;
      if (done) finished += 1;
      if (performance.now() - stepStart > STEP_LIMIT_MS) break;
    }
    const remain = Math.max(0, budgetMs - (performance.now() - start));
    if (remain > 0.4) this.drainDispose(DISPOSE_PER_FRAME);
  }

  private startNextJob(): void {
    const load = this.pendingLoads.shift();
    if (load) {
      this.active = this.beginLoad(load.cx, load.cz);
      return;
    }
    const unload = this.pendingUnloads.shift();
    if (!unload) return;
    const chunk = this.loaded.get(unload.key);
    if (!chunk) return;
    this.active = this.beginUnload(chunk);
  }

  private stepActive(): boolean {
    const job = this.active;
    if (!job) return true;
    if (job.kind === "load") {
      if (job.index < job.steps.length) {
        job.steps[job.index]!();
        job.index += 1;
      }
      if (job.index < job.steps.length) return false;
      job.chunk.ready = true;
      this.active = null;
      return true;
    }
    if (job.bodyIndex < job.bodies.length) {
      const end = Math.min(job.bodies.length, job.bodyIndex + 4);
      for (; job.bodyIndex < end; job.bodyIndex++) this.physics.remove(job.bodies[job.bodyIndex]!);
      return false;
    }
    if (job.meshIndex < job.meshes.length) {
      const end = Math.min(job.meshes.length, job.meshIndex + 8);
      for (; job.meshIndex < end; job.meshIndex++) this.queueMeshDispose(job.meshes[job.meshIndex]!);
      return false;
    }
    if (!job.detached) {
      job.chunk.root.parent?.remove(job.chunk.root);
      this.loaded.delete(job.key);
      job.detached = true;
    }
    this.active = null;
    return true;
  }

  private beginLoad(cx: number, cz: number): LoadJob {
    const biome = biomeForChunk(this.world.seed, cx, cz);
    const key = chunkKey(cx, cz);
    const root = new THREE.Group();
    root.name = `chunk-${key}`;
    this.world.chunkRoot.add(root);
    const chunk: LoadedChunk = { key, cx, cz, biome, root, entityIds: new Set(), ready: false };
    this.loaded.set(key, chunk);
    const job: LoadJob = { kind: "load", key, cx, cz, chunk, steps: [], index: 0 };
    if (biome === "town") {
      chunk.ready = true;
      return job;
    }

    const rng = new Rng(chunkRngSeed(this.world.seed, cx, cz));
    const center = chunkCenter(cx, cz);
    const spot = () => ({
      x: center.x + rng.range(-CHUNK_SIZE * 0.42, CHUNK_SIZE * 0.42),
      z: center.z + rng.range(-CHUNK_SIZE * 0.42, CHUNK_SIZE * 0.42),
    });

    job.steps.push(() => {
      const ground = painterlyGround(biome, CHUNK_SIZE + 1.2);
      ground.position.set(center.x, 0.015, center.z);
      ground.frustumCulled = false;
      root.add(ground);
    });
    job.steps.push(() => {
      root.add(makeClutterLayer(biome, chunkRngSeed(this.world.seed, cx, cz), center.x, center.z, CHUNK_SIZE, 0));
    });
    job.steps.push(() => {
      root.add(makeClutterLayer(biome, chunkRngSeed(this.world.seed, cx, cz), center.x, center.z, CHUNK_SIZE, 1));
    });
    if (biome === "meadow" || biome === "mire") {
      job.steps.push(() => {
        const poolRng = new Rng(chunkRngSeed(this.world.seed ^ 0x51f, cx, cz));
        if (poolRng.chance(biome === "mire" ? 0.72 : 0.4)) {
          root.add(makePool(biome, center.x + poolRng.range(-8, 8), center.z + poolRng.range(-8, 8), poolRng.range(2.2, 4.2)));
        }
      });
    }

    if (biome === "meadow") this.planMeadow(job, rng, spot);
    else if (biome === "woods") this.planWoods(job, rng, spot);
    else this.planHostile(job, rng, spot);
    this.planResources(job, rng, spot);
    return job;
  }

  private planResources(job: LoadJob, rng: Rng, spot: () => { x: number; z: number }): void {
    const defs = nodesFor(job.chunk.biome);
    for (const def of defs) {
      const count = def.id === "pumpkin" ? 2 : rng.chance(0.35) ? 2 : 1;
      for (let i = 0; i < count; i++) {
        job.steps.push(() => {
          const p = spot();
          this.track(job.chunk, this.builder.spawnStreamResource(this.world, job.chunk.root, def, p.x, p.z));
        });
      }
    }
    const veins = rng.chance(0.45) ? 2 : 1;
    for (let i = 0; i < veins; i++) {
      job.steps.push(() => {
        const p = spot();
        this.track(job.chunk, this.builder.spawnStreamOre(this.world, job.chunk.root, job.chunk.biome, p.x, p.z));
      });
    }
  }

  private track(chunk: LoadedChunk, ent: TaggedEntity): void {
    chunk.entityIds.add(ent.id);
    ent.mesh.userData.chunkKey = chunk.key;
    this.streamLights.absorb(ent.mesh, ent.id);
  }

  private planMeadow(job: LoadJob, rng: Rng, spot: () => { x: number; z: number }): void {
    for (let i = 0; i < 3; i++) {
      job.steps.push(() => {
        const p = spot();
        const boulder = makeBoulder(this.textures, rng);
        this.track(job.chunk, this.builder.spawnStreamProp(this.world, job.chunk.root, boulder, "Meadow Boulder", "stone", ["stone"], p.x, p.z, "meadow", 0.42, 0.28, 0.38));
      });
    }
    job.steps.push(() => {
      if (!rng.chance(0.7)) return;
      const p = spot();
      const log = makeFallenLog(0x6a5340);
      this.track(job.chunk, this.builder.spawnStreamProp(this.world, job.chunk.root, log, "Fallen Meadow Log", "crate", ["light"], p.x, p.z, "meadow", 0.85, 0.18, 0.22));
    });
    job.steps.push(() => {
      if (!rng.chance(0.45)) return;
      const p = spot();
      const fence = makeFence();
      fence.rotation.y = rng.range(0, Math.PI);
      job.chunk.root.add(fence);
      fence.position.set(p.x, 0, p.z);
    });
    const trees = rng.int(2, 4);
    for (let i = 0; i < trees; i++) {
      job.steps.push(() => {
        const p = spot();
        const birch = rng.chance(0.45);
        const mesh = makeEzTree("meadow", birch ? 1 : 0, chunkRngSeed(this.world.seed, job.cx, job.cz) + i);
        this.track(job.chunk, this.builder.spawnStreamTree(this.world, job.chunk.root, mesh, birch ? "Meadow Birch" : "Meadow Oak", ["light"], p.x, p.z, "meadow", 28));
      });
    }
    for (let i = 0; i < 3; i++) {
      job.steps.push(() => {
        const p = spot();
        this.track(job.chunk, this.builder.spawnStreamGather(this.world, job.chunk.root, i === 2 ? "stick" : "stone", p.x, p.z, "meadow"));
      });
    }
  }

  private planWoods(job: LoadJob, rng: Rng, spot: () => { x: number; z: number }): void {
    for (let i = 0; i < 8; i++) {
      job.steps.push(() => {
        const p = spot();
        const pine = makeEzTree("woods", 1, chunkRngSeed(this.world.seed, job.cx, job.cz) + i * 3);
        this.track(job.chunk, this.builder.spawnStreamTree(this.world, job.chunk.root, pine, "Tall Forest Pine", ["light"], p.x, p.z, "woods", 36));
      });
    }
    for (let i = 0; i < 3; i++) {
      job.steps.push(() => {
        const p = spot();
        this.track(job.chunk, this.builder.spawnStreamTree(this.world, job.chunk.root, makeEzTree("woods", 0, chunkRngSeed(this.world.seed, job.cx + 3, job.cz) + i), "Mossy Forest Oak", ["light"], p.x, p.z, "woods", 34));
      });
    }
    for (let i = 0; i < 2; i++) {
      job.steps.push(() => {
        const p = spot();
        const mist = makeMistRibbon(this.textures);
        mist.position.set(p.x, 1.1, p.z);
        job.chunk.root.add(mist);
      });
    }
    job.steps.push(() => {
      const logSpot = spot();
      this.track(job.chunk, this.builder.spawnStreamProp(this.world, job.chunk.root, makeFallenLog(0x3a3024), "Fallen Forest Trunk", "crate", ["light"], logSpot.x, logSpot.z, "woods", 0.9, 0.2, 0.24));
    });
    job.steps.push(() => {
      if (!rng.chance(0.55)) return;
      const p = spot();
      this.track(job.chunk, this.builder.spawnStreamProp(this.world, job.chunk.root, makeBiomeRuin("woods"), "Moss-Draped Forest Arch", "stone", ["stone"], p.x, p.z, "woods", 0.28, 1.05, 0.28));
      if (rng.chance(0.7)) {
        this.track(job.chunk, this.builder.spawnStreamChest(this.world, job.chunk.root, "woods", p.x + 1.6, p.z + 0.8, rng.chance(0.25) ? "uncommon" : "common", ["stone", "light"]));
      }
    });
    const boars = rng.int(1, 2);
    for (let i = 0; i < boars; i++) {
      job.steps.push(() => {
        const p = spot();
        this.track(job.chunk, this.builder.spawnStreamEnemy(this.world, job.chunk.root, "boar", p.x, p.z, "woods", ["heavy"], { name: "Forest Boar" }));
      });
    }
    job.steps.push(() => {
      if (!rng.chance(0.55)) return;
      const p = spot();
      this.track(job.chunk, this.builder.spawnStreamEnemy(this.world, job.chunk.root, "ent", p.x, p.z, "woods", ["heavy", "stone"], { name: "Ancient Ent" }));
    });
    const plants = rng.int(1, 2);
    for (let i = 0; i < plants; i++) {
      job.steps.push(() => {
        const p = spot();
        this.track(job.chunk, this.builder.spawnStreamEnemy(this.world, job.chunk.root, "plant", p.x, p.z, "woods", ["venom", "poison"], { name: "Thorny Sporebloom" }));
      });
    }
  }

  private planHostile(job: LoadJob, rng: Rng, spot: () => { x: number; z: number }): void {
    const biome = job.chunk.biome;
    const tier = dangerTier(job.cx, job.cz);
    const hpScale = dangerHpScale(job.cx, job.cz);
    const damageScale = dangerDamageScale(job.cx, job.cz);
    const trees = hostileTrees(biome);
    for (let i = 0; i < 6; i++) {
      job.steps.push(() => {
        const p = spot();
        const spec = trees[i % trees.length]!;
        this.track(job.chunk, this.builder.spawnStreamTree(this.world, job.chunk.root, makeEzTree(biome, i, chunkRngSeed(this.world.seed, job.cx, job.cz) + i * 5), spec.name, spec.tags, p.x, p.z, biome, 40));
      });
    }
    job.steps.push(() => {
      const prop = spot();
      const color = biome === "crypt" ? 0x8aa0b4 : biome === "mire" ? 0x3a4a30 : biome === "void" ? 0x2a2038 : 0x4a3028;
      this.track(job.chunk, this.builder.spawnStreamProp(this.world, job.chunk.root, makeStandingStone(color), "Biome Standing Stone", "stone", hostileTags(biome), prop.x, prop.z, biome, 0.32, 0.85, 0.32));
    });
    job.steps.push(() => {
      if (!rng.chance(0.7)) return;
      const ruinSpot = spot();
      const ruinName = biome === "crypt" ? "Broken Crypt Pillar" : biome === "forest" ? "Charred Wooden Fence" : biome === "void" ? "Shattered Void Arch" : "Moss-Draped Mire Arch";
      this.track(job.chunk, this.builder.spawnStreamProp(this.world, job.chunk.root, makeBiomeRuin(biome), ruinName, "stone", hostileTags(biome), ruinSpot.x, ruinSpot.z, biome, 0.28, 0.9, 0.28));
    });
    job.steps.push(() => {
      if (!rng.chance(0.65)) return;
      const p = spot();
      const rarity = tier >= 2.6 ? "rare" : tier >= 1.8 ? "uncommon" : "common";
      this.track(job.chunk, this.builder.spawnStreamChest(this.world, job.chunk.root, biome, p.x, p.z, rarity, hostileTags(biome)));
    });
    const roster = hostileRoster(biome, rng, tier);
    for (const spawn of roster) {
      job.steps.push(() => {
        const p = spot();
        this.track(
          job.chunk,
          this.builder.spawnStreamEnemy(this.world, job.chunk.root, spawn.archetype, p.x, p.z, biome, spawn.tags, {
            variant: spawn.variant,
            name: spawn.name,
            hpScale,
            damageScale,
            rarity: rollEnemyRarityAt(tier, rng.next() * 100),
          }),
        );
      });
    }
  }

  private beginUnload(chunk: LoadedChunk): UnloadJob {
    const ids = chunk.entityIds;
    this.world.enemies = this.world.enemies.filter((brain) => !ids.has(brain.entity.id));
    const remain: TaggedEntity[] = [];
    const bodies: Array<NonNullable<TaggedEntity["body"]>> = [];
    for (const ent of this.world.entities) {
      if (!ids.has(ent.id)) {
        remain.push(ent);
        continue;
      }
      if (ent.body) bodies.push(ent.body);
      this.streamLights.release(ent.id);
      ent.mesh.parent?.remove(ent.mesh);
    }
    this.world.entities = remain;
    const meshes: THREE.Object3D[] = [];
    chunk.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) meshes.push(obj);
    });
    chunk.root.visible = false;
    return { kind: "unload", key: chunk.key, chunk, bodies, meshes, bodyIndex: 0, meshIndex: 0, detached: false };
  }

  private queueMeshDispose(obj: THREE.Object3D): void {
    if (obj instanceof THREE.InstancedMesh) {
      this.disposeQueue.push(obj);
      return;
    }
    if (obj instanceof THREE.Mesh && !obj.geometry.userData.shared) this.disposeQueue.push(obj.geometry);
  }

  private drainDispose(limit: number): void {
    let n = 0;
    while (this.disposeQueue.length && n < limit) {
      const item = this.disposeQueue.shift()!;
      item.dispose();
      n += 1;
    }
  }

  private cancelActiveLoad(): void {
    const job = this.active;
    if (!job || job.kind !== "load") return;
    this.active = null;
    this.loaded.delete(job.key);
    this.active = this.beginUnload(job.chunk);
  }

  private unloadNow(key: string): void {
    const chunk = this.loaded.get(key);
    if (!chunk) return;
    const job = this.beginUnload(chunk);
    for (const body of job.bodies) this.physics.remove(body);
    for (const mesh of job.meshes) this.queueMeshDispose(mesh);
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
