import * as THREE from "three";
import { bodyMeta, type PhysicsWorld } from "../physics/PhysicsWorld";
import type { TextureSet } from "../render/textures";
import {
  makeBasalt,
  makeCampfire,
  makeCobble,
  addEnemyRarityAura,
  enemyBodyHeight,
  makeEnemy,
  makeGrassTuft,
  makeGround,
  makeLog,
  makeLootOrb,
  makeMarble,
  makeMerchant,
  makeOre,
  makePathStrip,
  makeShrine,
} from "../render/meshes";
import { applyPainterlyTown } from "../render/terrain";
import {
  combinedTint,
  keywordMassMultiplier,
  lootFromTags,
  type KeywordId,
} from "../keywords/registry";
import type { EnemyArchetype, SurfaceKind, TaggedEntity } from "../entities/types";
import { itemById } from "../entities/types";
import { loadAlchemy } from "../game/resources";
import { makeAlchemyStation, makeOreBoulder, makeResourceNode, makeResourcePickup, oreSpecFor } from "../render/resources";
import type { ResourceNodeDef } from "../game/resources";
import {
  ENEMY_RARITY_COLOR,
  enemyRarityHp,
  enemyRarityScale,
  legendaryPrefix,
  rarityTitle,
  rollEnemyRarity,
  type EnemyRarity,
  type WeaponRarity,
} from "../game/rarity";
import {
  dressGoblin,
  makeChest,
  makeLootChunk,
  makeNameplate,
  makeWeaponModel,
  type GoblinVariant,
} from "../render/m4meshes";
import { findCombo, formatTags } from "../keywords/registry";
import { Rng } from "./rng";
import { loadSettlement } from "../persist/settlement";
import {
  applySettlementVisuals,
  makeAlchemyCottage,
  makeBuilderNpc,
  makeBuilderWorkshop,
  makeLanternPost,
  makePotionSeller,
  VILLAGE,
  weatherSettlement,
} from "../render/settlement";

export type BiomeId = "town" | "meadow" | "woods" | "forest" | "crypt" | "mire" | "void";

export interface EnemyBrain {
  entity: TaggedEntity;
  state: "idle" | "chase" | "attack" | "stagger" | "down" | "dead" | "getup";
  timer: number;
  attackCd: number;
  knockT: number;
  home: THREE.Vector3;
  neutral: boolean;
  provoked: boolean;
  wanderT: number;
}

export interface WorldState {
  seed: number;
  biome: BiomeId;
  entities: TaggedEntity[];
  enemies: EnemyBrain[];
  lights: THREE.PointLight[];
  forestRoot: THREE.Group;
  cryptRoot: THREE.Group;
  mireRoot: THREE.Group;
  voidRoot: THREE.Group;
  forestGround: THREE.Mesh;
  cryptGround: THREE.Mesh;
  spawn: THREE.Vector3;
  portalForest: THREE.Vector3;
  portalCrypt: THREE.Vector3;
  portalMire: THREE.Vector3;
  portalVoid: THREE.Vector3;
  portalMireReturn: THREE.Vector3;
  portalVoidReturn: THREE.Vector3;
  merchantPos: THREE.Vector3;
  shrinePos: THREE.Vector3;
  builderPos: THREE.Vector3;
  alchemyPos: THREE.Vector3;
  stationPos: THREE.Vector3;
  settlementRoot: THREE.Group;
  chunkRoot: THREE.Group;
}

let idSeq = 1;

function nextId(prefix: string): string {
  idSeq += 1;
  return `${prefix}-${idSeq}`;
}

function massOf(base: number, tags: KeywordId[]): number {
  return Math.max(0.4, base * keywordMassMultiplier(tags));
}

export function createEntity( partial: Omit<TaggedEntity, "id" | "lootTable" | "fractured" | "held" | "archetype" | "parts"> & {
  id?: string;
  lootTable?: string[];
  parts?: TaggedEntity["parts"];
  archetype?: EnemyArchetype | null;
}): TaggedEntity {
  return {
    id: partial.id ?? nextId(partial.kind),
    name: partial.name,
    kind: partial.kind,
    keywords: partial.keywords,
    massKg: partial.massKg,
    hp: partial.hp,
    maxHp: partial.maxHp,
    mesh: partial.mesh,
    body: partial.body,
    biomeId: partial.biomeId,
    parts: partial.parts ?? null,
    liftable: partial.liftable,
    destructible: partial.destructible,
    interactable: partial.interactable,
    lootTable: partial.lootTable ?? lootFromTags(partial.keywords),
    surface: partial.surface,
    archetype: partial.archetype ?? null,
    fractured: false,
    held: false,
  };
}

export class WorldBuilder {
  constructor(
    private readonly scene: THREE.Scene,
    private readonly physics: PhysicsWorld,
    private readonly textures: TextureSet,
  ) {}

  build(seed: number): WorldState {
    idSeq = 1;
    const rng = new Rng(seed);
    const entities: TaggedEntity[] = [];
    const enemies: EnemyBrain[] = [];
    const lights: THREE.PointLight[] = [];

    const forestRoot = new THREE.Group();
    const cryptRoot = new THREE.Group();
    const mireRoot = new THREE.Group();
    const voidRoot = new THREE.Group();
    const chunkRoot = new THREE.Group();
    chunkRoot.name = "chunk-root";
    this.scene.add(forestRoot);
    this.scene.add(cryptRoot);
    this.scene.add(mireRoot);
    this.scene.add(voidRoot);
    this.scene.add(chunkRoot);

    const forestGround = makeGround(this.textures.dirt, false);
    applyPainterlyTown(forestGround);
    forestRoot.add(forestGround);
    forestRoot.add(makePathStrip(this.textures));
    this.physics.addGround(140, 0, false);

    const cryptGround = makeGround(this.textures.flagstone, true);
    cryptGround.visible = false;
    cryptRoot.add(cryptGround);

    const collectLights = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if (obj instanceof THREE.PointLight) lights.push(obj);
      });
    };

    for (let i = 0; i < 10; i++) {
      const grass = makeGrassTuft(this.textures, rng);
      grass.position.set(rng.range(-8, 8), 0, rng.range(-6, 6));
      if (Math.hypot(grass.position.x, grass.position.z - 7.5) < 3) continue;
      forestRoot.add(grass);
    }
    const addStone = (
      kindName: string,
      tags: KeywordId[],
      meshObj: THREE.Object3D,
      baseMass: number,
      hx: number,
      hy: number,
      hz: number,
      x: number,
      z: number,
      hp: number,
    ) => {
      const mass = massOf(baseMass, tags);
      meshObj.position.set(x, hy + 0.05, z);
      forestRoot.add(meshObj);
      const body = this.physics.addDynamicBox(hx, hy, hz, mass, x, hy + 0.05, z, true);
      const ent = createEntity({
        name: kindName,
        kind: "stone",
        keywords: tags,
        massKg: mass,
        hp,
        maxHp: hp,
        mesh: meshObj,
        body,
        biomeId: "forest",
        liftable: true,
        destructible: true,
        interactable: false,
        surface: "stone",
      });
      bodyMeta(body).entityId = ent.id;
      entities.push(ent);
    };

    addStone("Marble Block", ["stone", "light"], makeMarble(this.textures, 1), 14, 0.35, 0.25, 0.28, -3.8, 6.1, 18);
    addStone("Cobblestone Cluster", ["stone"], makeCobble(this.textures, 1), 9, 0.32, 0.22, 0.3, 3.9, 5.8, 10);
    addStone("Basalt Column", ["stone", "heavy"], makeBasalt(this.textures, 1.15), 38, 0.37, 0.52, 0.37, 4.8, 1.1, 40);
    addStone("Ember Ore Chunk", ["stone", "fire"], makeOre(this.textures, 1), 16, 0.32, 0.24, 0.3, -6.3, 6.2, 16);
    addStone("Frost Ore Chunk", ["stone", "frost"], makeOre(this.textures, 0.9), 15, 0.3, 0.22, 0.28, 6.4, 6.0, 16);

    const camp = makeCampfire(this.textures);
    camp.position.set(-4.2, 0, 3.4);
    forestRoot.add(camp);
    collectLights(camp);

    const merchant = makeMerchant(this.textures);
    merchant.position.set(-5.4, 0, 3.8);
    forestRoot.add(merchant);
    collectLights(merchant);
    const merchantBody = this.physics.addStaticBox(0.35, 0.9, 0.35, -5.4, 0.9, 3.8);
    merchantBody.collisionResponse = false;
    // One flush stall covering the gnome, potion table, and stall lantern so no pinch gap remains.
    this.physics.addStaticBox(1.28, 0.85, 0.82, -4.58, 0.85, 4.12);
    entities.push(
      createEntity({
        name: "Wandering Merchant",
        kind: "merchant",
        keywords: ["light"],
        massKg: 70,
        hp: 80,
        maxHp: 80,
        mesh: merchant,
        body: merchantBody,
        biomeId: "forest",
        liftable: false,
        destructible: false,
        interactable: true,
        surface: "dirt",
      }),
    );

    const shrine = makeShrine(this.textures);
    shrine.position.set(4.4, 0, 3.6);
    forestRoot.add(shrine);
    collectLights(shrine);
    entities.push(
      createEntity({
        name: "Chapel Vault",
        kind: "shrine",
        keywords: ["arcane", "stone"],
        massKg: 180,
        hp: 999,
        maxHp: 999,
        mesh: shrine,
        body: this.physics.addStaticBox(1.2, 1.15, 1.05, 4.4, 1.15, 3.6),
        biomeId: "forest",
        liftable: false,
        destructible: false,
        interactable: true,
        surface: "stone",
      }),
    );

    const settlement = loadSettlement();
    const settlementRoot = new THREE.Group();
    settlementRoot.name = "settlement";
    forestRoot.add(settlementRoot);

    const workshop = makeBuilderWorkshop(this.textures);
    workshop.position.set(VILLAGE.builder.x, 0, VILLAGE.builder.z);
    settlementRoot.add(workshop);
    collectLights(workshop);
    this.physics.addStaticBox(1.28, 1.2, 1.32, VILLAGE.builder.x, 1.2, VILLAGE.builder.z);

    const builder = makeBuilderNpc(this.textures);
    builder.position.set(VILLAGE.builder.x - 0.15, 0, VILLAGE.builder.z + 3.2);
    builder.rotation.y = 0.2;
    settlementRoot.add(builder);
    entities.push(
      createEntity({
        name: "Builder Foreman",
        kind: "builder",
        keywords: ["heavy"],
        massKg: 82,
        hp: 90,
        maxHp: 90,
        mesh: builder,
        body: this.physics.addStaticBox(0.35, 0.9, 0.35, builder.position.x, 0.9, builder.position.z),
        biomeId: "forest",
        liftable: false,
        destructible: false,
        interactable: true,
        surface: "dirt",
      }),
    );

    const cottage = makeAlchemyCottage(this.textures);
    cottage.position.set(VILLAGE.alchemy.x, 0, VILLAGE.alchemy.z);
    settlementRoot.add(cottage);
    collectLights(cottage);
    this.physics.addStaticBox(1.32, 1.2, 1.12, VILLAGE.alchemy.x, 1.2, VILLAGE.alchemy.z);

    const seller = makePotionSeller(this.textures);
    seller.position.set(VILLAGE.alchemy.x - 0.2, 0, VILLAGE.alchemy.z + 3.05);
    seller.rotation.y = -0.15;
    settlementRoot.add(seller);
    entities.push(
      createEntity({
        name: "Potion Seller",
        kind: "apothecary",
        keywords: ["light"],
        massKg: 64,
        hp: 70,
        maxHp: 70,
        mesh: seller,
        body: this.physics.addStaticBox(0.32, 0.85, 0.32, seller.position.x, 0.85, seller.position.z),
        biomeId: "forest",
        liftable: false,
        destructible: false,
        interactable: true,
        surface: "dirt",
      }),
    );

    const station = makeAlchemyStation(loadAlchemy().tier);
    station.position.set(VILLAGE.station.x, 0, VILLAGE.station.z);
    settlementRoot.add(station);
    this.physics.addStaticBox(0.46, 0.18, 0.34, VILLAGE.station.x, 0.18, VILLAGE.station.z);

    const starterPick = makeWeaponModel(itemById("iron-pickaxe")!);
    starterPick.position.set(VILLAGE.builder.x + 1.35, 0.15, VILLAGE.builder.z + 2.4);
    starterPick.rotation.z = 0.4;
    settlementRoot.add(starterPick);
    const pickBody = this.physics.addDynamicBox(0.12, 0.08, 0.28, 4.6, starterPick.position.x, 0.28, starterPick.position.z);
    const pickEnt = createEntity({
      name: "Iron Pickaxe",
      kind: "loot",
      keywords: ["stone"],
      massKg: 4.6,
      hp: 1,
      maxHp: 1,
      mesh: starterPick,
      body: pickBody,
      biomeId: "town",
      liftable: true,
      destructible: false,
      interactable: true,
      lootTable: ["iron-pickaxe"],
      surface: "wood",
    });
    starterPick.userData.physical = true;
    bodyMeta(pickBody).entityId = pickEnt.id;
    entities.push(pickEnt);

    for (const [lx, lz] of [
      [-2.2, 5.4],
      [2.4, 5.2],
      [-2.4, -3.2],
      [2.5, -3.4],
      [3.2, 5.1],
      [-6.6, 5.3],
    ] as const) {
      const post = makeLanternPost(this.textures);
      post.position.set(lx, 0, lz);
      settlementRoot.add(post);
      collectLights(post);
    }
    const chapelLamp = makeLanternPost(this.textures);
    chapelLamp.position.set(2.7, 0, 4.7);
    settlementRoot.add(chapelLamp);
    collectLights(chapelLamp);

    applySettlementVisuals(settlementRoot, this.textures, settlement);
    weatherSettlement(settlementRoot);
    this.physics.addStaticBox(4.2, 0.7, 0.28, -7.1, 0.7, 8.7);
    this.physics.addStaticBox(4.2, 0.7, 0.28, 7.1, 0.7, 8.7);
    this.physics.addStaticBox(0.28, 0.7, 2.55, -11.4, 0.7, 6.15);
    this.physics.addStaticBox(0.28, 0.7, 2.55, -11.4, 0.7, -5.95);
    this.physics.addStaticBox(0.28, 0.7, 2.55, 11.4, 0.7, 6.15);
    this.physics.addStaticBox(0.28, 0.7, 2.55, 11.4, 0.7, -5.95);
    this.physics.addStaticBox(3.7, 0.7, 0.28, -6.8, 0.7, -8.55);
    this.physics.addStaticBox(3.7, 0.7, 0.28, 6.8, 0.7, -8.55);
    this.physics.addStaticBox(0.38, 1.3, 0.38, -2.7, 1.3, -8.55);
    this.physics.addStaticBox(0.38, 1.3, 0.38, 2.7, 1.3, -8.55);
    this.physics.addStaticBox(0.38, 1.3, 0.38, -2.7, 1.3, 8.7);
    this.physics.addStaticBox(0.38, 1.3, 0.38, 2.7, 1.3, 8.7);
    this.physics.addStaticBox(0.38, 1.3, 0.38, 11.4, 1.3, -2.6);
    this.physics.addStaticBox(0.38, 1.3, 0.38, 11.4, 1.3, 2.8);
    this.physics.addStaticBox(0.38, 1.3, 0.38, -11.4, 1.3, -2.6);
    this.physics.addStaticBox(0.38, 1.3, 0.38, -11.4, 1.3, 2.8);

    const biomeTown = createEntity({
      name: "Home Base",
      kind: "biome",
      keywords: ["light"],
      massKg: 0,
      hp: 1,
      maxHp: 1,
      mesh: forestRoot,
      body: null,
      biomeId: "town",
      liftable: false,
      destructible: false,
      interactable: false,
      surface: "dirt",
    });
    entities.push(biomeTown);
    this.spawnChest(entities, forestRoot, "town", 3.4, 5.1, "common", ["stone"]);
    this.spawnChest(entities, forestRoot, "town", -3.6, 5.0, "uncommon", ["light"]);

    cryptRoot.visible = false;
    mireRoot.visible = false;
    voidRoot.visible = false;

    return {
      seed,
      biome: "town",
      entities,
      enemies,
      lights,
      forestRoot,
      cryptRoot,
      mireRoot,
      voidRoot,
      forestGround,
      cryptGround,
      spawn: new THREE.Vector3(0, 1.1, 7.5),
      portalForest: new THREE.Vector3(0, 0, -12),
      portalCrypt: new THREE.Vector3(0, 0, -64),
      portalMire: new THREE.Vector3(8.4, 0, 6.4),
      portalVoid: new THREE.Vector3(-8.4, 0, 6.4),
      portalMireReturn: new THREE.Vector3(72, 0, -16),
      portalVoidReturn: new THREE.Vector3(-72, 0, -16),
      merchantPos: new THREE.Vector3(-5.4, 0, 3.8),
      shrinePos: new THREE.Vector3(4.4, 0, 3.6),
      builderPos: new THREE.Vector3(VILLAGE.builder.x - 0.15, 0, VILLAGE.builder.z + 3.2),
      alchemyPos: new THREE.Vector3(VILLAGE.alchemy.x - 0.2, 0, VILLAGE.alchemy.z + 3.05),
      stationPos: new THREE.Vector3(VILLAGE.station.x, 0, VILLAGE.station.z),
      settlementRoot,
      chunkRoot,
    };

  }

  spawnMiningDebris(world: WorldState, origin: THREE.Vector3, count: number, color = 0x8a8478): void {
    for (let i = 0; i < count; i++) {
      const meshObj = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.1 + Math.random() * 0.06, 0),
        new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0.04 }),
      );
      const x = origin.x + (Math.random() - 0.5) * 0.7;
      const z = origin.z + (Math.random() - 0.5) * 0.7;
      meshObj.position.set(x, 0.28, z);
      meshObj.castShadow = true;
      meshObj.userData.miningDebris = true;
      world.forestRoot.add(meshObj);
      const body = this.physics.addDynamicBox(0.1, 0.08, 0.1, 1.4, x, 0.32, z, true);
      body.velocity.set((Math.random() - 0.5) * 3.4, 2.4 + Math.random() * 1.4, (Math.random() - 0.5) * 3.4);
      body.angularVelocity.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
      const ent = createEntity({
        name: "Chipped Rock",
        kind: "stone",
        keywords: ["stone"],
        massKg: 1.4,
        hp: 1,
        maxHp: 1,
        mesh: meshObj,
        body,
        biomeId: world.biome,
        liftable: true,
        destructible: false,
        interactable: false,
        surface: "stone",
      });
      bodyMeta(body).entityId = ent.id;
      world.entities.push(ent);
    }
  }

  spawnFractureStones(world: WorldState, origin: THREE.Vector3, count: number): void {
    for (let i = 0; i < count; i++) {
      const meshObj = makeCobble(this.textures, 0.55);
      const x = origin.x + (Math.random() - 0.5) * 0.8;
      const z = origin.z + (Math.random() - 0.5) * 0.8;
      meshObj.position.set(x, 0.3, z);
      world.forestRoot.add(meshObj);
      const mass = massOf(3.2, ["stone"]);
      const body = this.physics.addDynamicBox(0.16, 0.12, 0.16, mass, x, 0.35, z);
      body.velocity.set((Math.random() - 0.5) * 3, 2.2, (Math.random() - 0.5) * 3);
      const ent = createEntity({
        name: "Fractured Cobble",
        kind: "stone",
        keywords: ["stone"],
        massKg: mass,
        hp: 6,
        maxHp: 6,
        mesh: meshObj,
        body,
        biomeId: world.biome,
        liftable: true,
        destructible: true,
        interactable: false,
        surface: "stone",
      });
      bodyMeta(body).entityId = ent.id;
      world.entities.push(ent);
    }
  }

  rootFor(world: WorldState, biome: BiomeId = world.biome): THREE.Group {
    void biome;
    return world.forestRoot;
  }

  spawnLoot(world: WorldState, itemId: string, pos: THREE.Vector3, tags: KeywordId[]): TaggedEntity {
    const item = itemById(itemId);
    const meshObj = item?.kind === "weapon" ? makeWeaponModel(item) : makeLootOrb(combinedTint(tags, 0xffcc88));
    meshObj.position.copy(pos);
    meshObj.position.y = Math.max(0.3, pos.y);
    this.rootFor(world).add(meshObj);
    const ent = createEntity({
      name: item ? this.lootName(itemId, tags) : itemId,
      kind: "loot",
      keywords: tags,
      massKg: item?.massKg ?? 0.4,
      hp: 1,
      maxHp: 1,
      mesh: meshObj,
      body: null,
      biomeId: world.biome,
      liftable: false,
      destructible: false,
      interactable: true,
      lootTable: [itemId],
      surface: world.biome === "crypt" ? "ice" : "dirt",
    });
    world.entities.push(ent);
    return ent;
  }

  spawnPhysicalLoot(
    world: WorldState,
    itemId: string,
    pos: THREE.Vector3,
    tags: KeywordId[],
    impulse?: THREE.Vector3,
  ): TaggedEntity {
    const item = itemById(itemId);
    const meshObj: THREE.Object3D = makeResourcePickup(itemId)
      ?? (item?.kind === "weapon"
        ? makeWeaponModel(item)
        : item?.kind === "consumable"
          ? makeLootChunk("potion", combinedTint(tags, 0x66cc88))
          : itemId === "gold-chunk"
            ? makeLootChunk("gold", 0xe0b84a)
            : makeLootChunk("ore", combinedTint(tags, 0xc8b48a)));
    meshObj.position.copy(pos);
    this.rootFor(world).add(meshObj);
    const mass = Math.max(0.35, item?.massKg ?? 0.6);
    const body = this.physics.addDynamicBox(0.12, 0.1, 0.12, mass, pos.x, Math.max(0.35, pos.y), pos.z);
    if (impulse) body.velocity.set(impulse.x, impulse.y, impulse.z);
    body.angularVelocity.set((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 6);
    meshObj.userData.physical = true;
    const ent = createEntity({
      name: this.lootName(itemId, tags),
      kind: "loot",
      keywords: tags,
      massKg: mass,
      hp: 1,
      maxHp: 1,
      mesh: meshObj,
      body,
      biomeId: world.biome,
      liftable: true,
      destructible: false,
      interactable: true,
      lootTable: [itemId],
      surface: "wood",
    });
    bodyMeta(body).entityId = ent.id;
    world.entities.push(ent);
    return ent;
  }

  spawnDebris(world: WorldState, origin: THREE.Vector3, rarity: WeaponRarity): void {
    const metal = rarity !== "common";
    for (let i = 0; i < 7; i++) {
      const meshObj = new THREE.Mesh(
        new THREE.BoxGeometry(0.16 + Math.random() * 0.12, 0.05, 0.08),
        new THREE.MeshStandardMaterial({
          color: metal && i % 2 === 0 ? 0x8a9098 : 0x6a4a2c,
          metalness: metal && i % 2 === 0 ? 0.7 : 0.05,
          roughness: 0.7,
        }),
      );
      const x = origin.x + (Math.random() - 0.5) * 0.4;
      const z = origin.z + (Math.random() - 0.5) * 0.4;
      meshObj.position.set(x, 0.4, z);
      this.rootFor(world).add(meshObj);
      const body = this.physics.addDynamicBox(0.08, 0.03, 0.05, 0.5, x, 0.45, z);
      body.velocity.set((Math.random() - 0.5) * 4.5, 2.4 + Math.random() * 2, (Math.random() - 0.5) * 4.5);
      body.angularVelocity.set(Math.random() * 8, Math.random() * 8, Math.random() * 8);
      const ent = createEntity({
        name: metal ? "Iron Chest Splinter" : "Wooden Chest Splinter",
        kind: "crate",
        keywords: metal ? ["stone"] : ["light"],
        massKg: 0.5,
        hp: 1,
        maxHp: 1,
        mesh: meshObj,
        body,
        biomeId: world.biome,
        liftable: false,
        destructible: false,
        interactable: false,
        surface: metal ? "stone" : "wood",
      });
      bodyMeta(body).entityId = ent.id;
      world.entities.push(ent);
    }
  }

  lootName(itemId: string, tags: KeywordId[]): string {
    const item = itemById(itemId);
    if (!item) return itemId === "gold-chunk" ? "Gold Chunk" : itemId;
    const combo = findCombo(tags.length ? tags : item.keywords);
    const prefix = item.rarity === "legendary" ? `${legendaryPrefix(item.keywords)} ` : "";
    const rarity = item.rarity ? `${item.rarity[0]!.toUpperCase()}${item.rarity.slice(1)} ` : "";
    const arch = item.archetype ? ` · ${item.archetype}` : "";
    const keys = formatTags(tags.length ? tags : item.keywords);
    return `${prefix}${rarity}${item.name}${arch}${keys ? ` · ${keys}` : ""}${combo && !keys.includes(combo.name) ? ` · ${combo.name}` : ""}`;
  }

  private spawnChest(
    entities: TaggedEntity[],
    root: THREE.Group,
    biome: BiomeId,
    x: number,
    z: number,
    rarity: WeaponRarity,
    tags: KeywordId[],
  ): void {
    const mesh = makeChest(rarity);
    mesh.position.set(x, 0, z);
    root.add(mesh);
    const body = this.physics.addStaticBox(0.48, 0.32, 0.34, x, 0.32, z);
    const loot = this.chestLoot(rarity, biome);
    mesh.userData.chestRarity = rarity;
    mesh.userData.chestOpen = false;
    mesh.userData.lootIds = loot;
    const ent = createEntity({
      name: `${rarity[0]!.toUpperCase()}${rarity.slice(1)} Loot Chest`,
      kind: "chest",
      keywords: tags,
      massKg: 40,
      hp: 18,
      maxHp: 18,
      mesh,
      body,
      biomeId: biome,
      liftable: false,
      destructible: true,
      interactable: true,
      lootTable: loot,
      surface: "wood",
    });
    bodyMeta(body).entityId = ent.id;
    entities.push(ent);
  }

  private chestLoot(rarity: WeaponRarity, biome: BiomeId): string[] {
    const weapon =
      rarity === "legendary" ? (biome === "void" ? "obsidian-cleaver" : "mythic-flamberge") :
      rarity === "epic" ? (biome === "mire" ? "executioner-greataxe" : "flamberge") :
      rarity === "rare" ? (biome === "crypt" ? "bearded-axe" : "runed-claymore") :
      rarity === "uncommon" ? "curved-scimitar" :
      "iron-broadsword";
    const potion = biome === "crypt" ? "frost-tonic" : biome === "mire" ? "healing-draft" : "ember-draught";
    const pick =
      rarity === "epic" || rarity === "legendary" ? "void-pickaxe" :
      rarity === "rare" ? (biome === "crypt" ? "frost-pickaxe" : "ember-pickaxe") :
      rarity === "uncommon" ? "copper-pickaxe" :
      "iron-pickaxe";
    return [weapon, potion, "gold-chunk", pick];
  }

  spawnStreamOre(world: WorldState, root: THREE.Group, biome: BiomeId, x: number, z: number): TaggedEntity {
    const spec = oreSpecFor(biome);
    const meshObj = makeOreBoulder(spec);
    meshObj.position.set(x, 0, z);
    root.add(meshObj);
    const body = this.physics.addStaticBox(0.46, 0.4, 0.44, x, 0.4, z);
    const ent = createEntity({
      name: spec.name,
      kind: "outcrop",
      keywords: spec.keywords,
      massKg: 80,
      hp: 90,
      maxHp: 90,
      mesh: meshObj,
      body,
      biomeId: biome,
      liftable: false,
      destructible: true,
      interactable: false,
      lootTable: [spec.ore, spec.gem],
      surface: biome === "crypt" ? "stone" : "stone",
    });
    meshObj.userData.oreBoulder = spec.id;
    bodyMeta(body).entityId = ent.id;
    world.entities.push(ent);
    return ent;
  }

  spawnStreamEnemy(
    world: WorldState,
    root: THREE.Group,
    archetype: EnemyArchetype,
    x: number,
    z: number,
    biome: BiomeId,
    tags: KeywordId[],
    opts?: { variant?: GoblinVariant; rarity?: EnemyRarity; name?: string; hpScale?: number; damageScale?: number },
  ): TaggedEntity {
    const built = makeEnemy(archetype, this.textures, tags);
    const rarity = opts?.rarity ?? (archetype === "ogre" || archetype === "ent" ? rollEnemyRarity() : "normal");
    built.group.userData.damageScale = opts?.damageScale ?? 1;
    built.group.userData.hpScale = opts?.hpScale ?? 1;
    const variant = opts?.variant;
    if (archetype === "goblin" && variant) dressGoblin(built.group, variant, rarity);
    const scale = enemyRarityScale(rarity) * (archetype === "ent" ? 1.15 : archetype === "boar" ? 1.05 : 1);
    built.group.scale.multiplyScalar(scale);
    if (archetype === "draugr" || archetype === "ogre") {
      addEnemyRarityAura(built.group, rarity, archetype === "ogre" ? 1.35 : 0.78);
    }
    const title = rarityTitle(rarity);
    const baseName =
      opts?.name ??
      (archetype === "boar" ? "Forest Boar" :
      archetype === "ent" ? "Ancient Ent" :
      archetype === "plant" ? "Thorny Sporebloom" :
      variant === "ember" ? "Ember Pyro" :
      variant === "frost" ? "Frost-Tusk" :
      variant === "blight" ? "Blight Stalker" :
      variant === "void" ? "Void Tinker" :
      variant === "scrap" ? "Scrap Raider" :
      archetype === "brute" ? "Armored Brute" :
      archetype === "skeleton" ? "Crypt Skeleton" :
      archetype === "goblin" ? "Goblin Raider" :
      archetype === "ice_skeleton" ? "Ice Skeleton" :
      archetype === "draugr" ? "Nordic Draugr" :
      archetype === "ogre" ? "Huge Ogre" :
      archetype === "spider" ? "Swarm Spider" :
      archetype === "thrall" ? "Risen Thrall" :
      "Frost Lich");
    const display = title ? `${title} ${baseName}` : baseName;
    const plateY = archetype === "ogre" ? 4.55 : archetype === "ent" ? 3.4 : archetype === "spider" || archetype === "boar" || archetype === "plant" ? 0.95 : 1.55;
    built.group.add(makeNameplate(display, ENEMY_RARITY_COLOR[rarity], plateY));
    built.group.userData.enemyRarity = rarity;
    built.group.userData.goblinVariant = variant ?? null;
    const y = enemyBodyHeight(archetype) * built.group.scale.y;
    built.group.position.set(x, 0, z);
    root.add(built.group);
    const massKg =
      archetype === "ent" ? 180 :
      archetype === "boar" ? 64 :
      archetype === "plant" ? 22 :
      archetype === "ogre" ? 240 :
      archetype === "spider" ? 14 :
      archetype === "thrall" ? 28 :
      archetype === "brute" ? 110 : archetype === "draugr" ? 86 : archetype === "lich" ? 54 : archetype === "skeleton" || archetype === "ice_skeleton" ? 48 : 42;
    const mass = massOf(massKg, tags) * scale;
    const radius =
      (archetype === "ent" ? 0.7 : archetype === "boar" ? 0.42 : archetype === "plant" ? 0.32 : archetype === "ogre" ? 0.92 : archetype === "spider" ? 0.28 : archetype === "brute" || archetype === "draugr" ? 0.5 : archetype === "lich" ? 0.42 : 0.36) * scale;
    const body = this.physics.addEnemyBody(mass, radius, x, y, z);
    const baseHp =
      archetype === "ent" ? 148 :
      archetype === "boar" ? 36 :
      archetype === "plant" ? 22 :
      archetype === "ogre" ? 192 :
      archetype === "spider" ? 12 :
      archetype === "thrall" ? 14 :
      archetype === "brute" ? 90 : archetype === "draugr" ? 58 : archetype === "lich" ? 72 : archetype === "skeleton" || archetype === "ice_skeleton" ? 36 : 32;
    const hp = Math.round(baseHp * enemyRarityHp(rarity) * (opts?.hpScale ?? 1));
    const ent = createEntity({
      name: display,
      kind: "enemy",
      keywords: tags,
      massKg: mass,
      hp,
      maxHp: hp,
      mesh: built.group,
      body,
      biomeId: biome,
      parts: built.parts,
      liftable: false,
      destructible: true,
      interactable: false,
      surface: biome === "crypt" ? "ice" : biome === "mire" || biome === "meadow" || biome === "woods" ? "grass" : "dirt",
      archetype,
    });
    bodyMeta(body).entityId = ent.id;
    world.entities.push(ent);
    world.enemies.push({
      entity: ent,
      state: "idle",
      timer: 0,
      attackCd: 0,
      knockT: 0,
      home: new THREE.Vector3(x, 0, z),
      neutral: archetype === "boar" || archetype === "ent" || archetype === "plant",
      provoked: false,
      wanderT: 0,
    });
    return ent;
  }

  spawnStreamChest(
    world: WorldState,
    root: THREE.Group,
    biome: BiomeId,
    x: number,
    z: number,
    rarity: WeaponRarity,
    tags: KeywordId[],
  ): TaggedEntity {
    const before = world.entities.length;
    this.spawnChest(world.entities, root, biome, x, z, rarity, tags);
    return world.entities[before]!;
  }

  spawnStreamTree(
    world: WorldState,
    root: THREE.Group,
    mesh: THREE.Group,
    name: string,
    tags: KeywordId[],
    x: number,
    z: number,
    biome: BiomeId,
    hp: number,
  ): TaggedEntity {
    mesh.position.set(x, 0, z);
    root.add(mesh);
    const body = this.physics.addStaticBox(0.34, 1.5, 0.34, x, 1.5, z);
    const ent = createEntity({
      name,
      kind: "tree",
      keywords: tags,
      massKg: massOf(70, tags),
      hp,
      maxHp: hp,
      mesh,
      body,
      biomeId: biome,
      liftable: false,
      destructible: true,
      interactable: false,
      surface: "wood",
    });
    bodyMeta(body).entityId = ent.id;
    world.entities.push(ent);
    mesh.traverse((obj) => {
      if (obj instanceof THREE.PointLight) world.lights.push(obj);
    });
    return ent;
  }

  spawnStreamResource(
    world: WorldState,
    root: THREE.Group,
    def: ResourceNodeDef,
    x: number,
    z: number,
  ): TaggedEntity {
    const meshObj = makeResourceNode(def.id);
    const hy = def.id === "meadow-hive" || def.id === "tree-hive" ? 0.7 : def.liftable ? 0.22 : 0.28;
    meshObj.position.set(x, 0, z);
    root.add(meshObj);
    const mass = def.liftable ? 4.2 : 40;
    const body = def.liftable
      ? this.physics.addDynamicBox(0.26, hy, 0.24, mass, x, hy + 0.04, z)
      : this.physics.addStaticBox(def.id.includes("hive") ? 0.16 : 0.28, hy, def.id.includes("hive") ? 0.16 : 0.28, x, hy, z);
    if (def.liftable) meshObj.position.y = hy + 0.04;
    const ent = createEntity({
      name: def.name,
      kind: def.liftable ? "crate" : "prop",
      keywords: def.keywords,
      massKg: mass,
      hp: def.hp,
      maxHp: def.hp,
      mesh: meshObj,
      body,
      biomeId: def.biome,
      liftable: def.liftable,
      destructible: true,
      interactable: true,
      lootTable: [...def.drops],
      surface: def.biome === "crypt" ? "ice" : "grass",
    });
    meshObj.userData.resourceNode = def.id;
    meshObj.userData.resourceBuzz = def.buzz;
    bodyMeta(body).entityId = ent.id;
    world.entities.push(ent);
    return ent;
  }

  spawnStreamGather(
    world: WorldState,
    root: THREE.Group,
    kind: "stone" | "stick",
    x: number,
    z: number,
    biome: BiomeId,
  ): TaggedEntity {
    const meshObj = kind === "stone" ? makeCobble(this.textures, 0.85) : makeLog(this.textures, new Rng((Math.abs(x * 13 + z * 7) | 0) + 3));
    const hy = kind === "stone" ? 0.18 : 0.12;
    meshObj.position.set(x, hy + 0.04, z);
    root.add(meshObj);
    const mass = massOf(kind === "stone" ? 6 : 3.4, kind === "stone" ? ["stone"] : ["light"]);
    const body = this.physics.addDynamicBox(kind === "stone" ? 0.22 : 0.28, hy, kind === "stone" ? 0.22 : 0.12, mass, x, hy + 0.04, z, kind === "stone");
    const ent = createEntity({
      name: kind === "stone" ? "Loose Stone" : "Fallen Stick",
      kind: kind === "stone" ? "stone" : "crate",
      keywords: kind === "stone" ? ["stone"] : ["light"],
      massKg: mass,
      hp: 8,
      maxHp: 8,
      mesh: meshObj,
      body,
      biomeId: biome,
      liftable: true,
      destructible: true,
      interactable: false,
      surface: kind === "stone" ? "stone" : "wood",
    });
    bodyMeta(body).entityId = ent.id;
    world.entities.push(ent);
    return ent;
  }

  spawnStreamProp(
    world: WorldState,
    root: THREE.Group,
    mesh: THREE.Object3D,
    name: string,
    kind: TaggedEntity["kind"],
    tags: KeywordId[],
    x: number,
    z: number,
    biome: BiomeId,
    hx: number,
    hy: number,
    hz: number,
  ): TaggedEntity {
    mesh.position.set(x, 0, z);
    root.add(mesh);
    const body = this.physics.addStaticBox(hx, hy, hz, x, hy, z);
    const ent = createEntity({
      name,
      kind,
      keywords: tags,
      massKg: 120,
      hp: 70,
      maxHp: 70,
      mesh,
      body,
      biomeId: biome,
      liftable: false,
      destructible: false,
      interactable: false,
      surface: "stone",
    });
    bodyMeta(body).entityId = ent.id;
    world.entities.push(ent);
    return ent;
  }

  dispose(world: WorldState): void {
    for (const ent of world.entities) {
      if (ent.body) this.physics.remove(ent.body);
    }
    this.scene.remove(world.forestRoot);
    this.scene.remove(world.cryptRoot);
    this.scene.remove(world.mireRoot);
    this.scene.remove(world.voidRoot);
    this.scene.remove(world.chunkRoot);
    const leftover = this.physics.world.bodies.slice();
    for (const body of leftover) {
      this.physics.remove(body);
    }
  }
}

export function syncEntityMesh(ent: TaggedEntity): void {
  if (!ent.body || ent.held) return;
  ent.mesh.position.set(ent.body.position.x, ent.body.position.y - meshYOffset(ent), ent.body.position.z);
  if (ent.kind === "stone" || ent.kind === "crate" || ent.kind === "icicle" || ent.kind === "iceblock" || (ent.kind === "loot" && ent.body)) {
    ent.mesh.quaternion.set(
      ent.body.quaternion.x,
      ent.body.quaternion.y,
      ent.body.quaternion.z,
      ent.body.quaternion.w,
    );
  } else if (ent.kind === "enemy") {
    ent.mesh.position.y = ent.body.position.y - enemyBodyHeight(ent.archetype) * ent.mesh.scale.y;
  }
}

function meshYOffset(ent: TaggedEntity): number {
  if (ent.kind === "stone" || ent.kind === "crate" || ent.kind === "icicle" || ent.kind === "iceblock") return 0;
  return 0;
}

export function surfaceAt(biome: BiomeId): SurfaceKind {
  if (biome === "crypt") return "ice";
  if (biome === "mire" || biome === "meadow" || biome === "woods") return "grass";
  if (biome === "void") return "stone";
  return "dirt";
}
