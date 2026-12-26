import type * as THREE from "three";
import type * as CANNON from "cannon-es";
import type { KeywordId } from "../keywords/registry";

export type EntityKind =
  | "player"
  | "weapon"
  | "enemy"
  | "prop"
  | "stone"
  | "outcrop"
  | "biome"
  | "merchant"
  | "shrine"
  | "builder"
  | "apothecary"
  | "loot"
  | "crate"
  | "pillar"
  | "tree"
  | "crystal"
  | "portal"
  | "icicle"
  | "iceblock"
  | "chest";

export type BodyPartId = "head" | "torso" | "leftArm" | "rightArm" | "leftLeg" | "rightLeg";

export type SurfaceKind = "dirt" | "wood" | "stone" | "ice" | "grass";

export type EnemyArchetype = "goblin" | "skeleton" | "brute" | "ice_skeleton" | "draugr" | "lich" | "ogre" | "spider" | "thrall" | "boar" | "ent" | "plant";

export interface BodyPart {
  id: BodyPartId;
  mesh: THREE.Object3D;
  hp: number;
  maxHp: number;
  severed: boolean;
}

export interface TaggedEntity {
  id: string;
  name: string;
  kind: EntityKind;
  keywords: KeywordId[];
  massKg: number;
  hp: number;
  maxHp: number;
  mesh: THREE.Object3D;
  body: CANNON.Body | null;
  biomeId: string;
  parts: BodyPart[] | null;
  liftable: boolean;
  destructible: boolean;
  interactable: boolean;
  lootTable: string[];
  surface: SurfaceKind;
  archetype: EnemyArchetype | null;
  fractured: boolean;
  held: boolean;
}

export interface ItemDef {
  id: string;
  name: string;
  keywords: KeywordId[];
  kind: "weapon" | "armor" | "loot" | "consumable";
  massKg: number;
  value: number;
  damage: number;
  blunt: boolean;
  rarity?: "common" | "uncommon" | "rare" | "epic" | "legendary";
  archetype?: "sword" | "axe" | "mace" | "pickaxe";
}

export const ITEMS: Record<string, ItemDef> = {
  "light-blade": {
    id: "light-blade",
    name: "Light Blade",
    keywords: ["light"],
    kind: "weapon",
    massKg: 2.2,
    value: 18,
    damage: 14,
    blunt: false,
    rarity: "common",
    archetype: "sword",
  },
  "heavy-mace": {
    id: "heavy-mace",
    name: "Heavy Iron Mace",
    keywords: ["heavy"],
    kind: "weapon",
    massKg: 9.5,
    value: 28,
    damage: 20,
    blunt: true,
    rarity: "uncommon",
    archetype: "mace",
  },
  "iron-broadsword": {
    id: "iron-broadsword",
    name: "Iron Broadsword",
    keywords: ["stone"],
    kind: "weapon",
    massKg: 4.2,
    value: 22,
    damage: 16,
    blunt: false,
    rarity: "common",
    archetype: "sword",
  },
  "curved-scimitar": {
    id: "curved-scimitar",
    name: "Curved Scimitar",
    keywords: ["storm"],
    kind: "weapon",
    massKg: 3.1,
    value: 34,
    damage: 15,
    blunt: false,
    rarity: "uncommon",
    archetype: "sword",
  },
  "runed-claymore": {
    id: "runed-claymore",
    name: "Runed Claymore",
    keywords: ["void", "storm"],
    kind: "weapon",
    massKg: 7.4,
    value: 62,
    damage: 22,
    blunt: false,
    rarity: "rare",
    archetype: "sword",
  },
  flamberge: {
    id: "flamberge",
    name: "Flamberge",
    keywords: ["fire", "storm"],
    kind: "weapon",
    massKg: 5.6,
    value: 88,
    damage: 24,
    blunt: false,
    rarity: "epic",
    archetype: "sword",
  },
  "notched-hatchet": {
    id: "notched-hatchet",
    name: "Notched Hatchet",
    keywords: ["stone"],
    kind: "weapon",
    massKg: 3.4,
    value: 18,
    damage: 15,
    blunt: true,
    rarity: "common",
    archetype: "axe",
  },
  "bearded-axe": {
    id: "bearded-axe",
    name: "Bearded Nordic Axe",
    keywords: ["frost", "stone"],
    kind: "weapon",
    massKg: 5.1,
    value: 40,
    damage: 19,
    blunt: true,
    rarity: "rare",
    archetype: "axe",
  },
  "executioner-greataxe": {
    id: "executioner-greataxe",
    name: "Executioner Greataxe",
    keywords: ["blood", "stone"],
    kind: "weapon",
    massKg: 8.8,
    value: 74,
    damage: 26,
    blunt: true,
    rarity: "epic",
    archetype: "axe",
  },
  "obsidian-cleaver": {
    id: "obsidian-cleaver",
    name: "Obsidian Cleaver",
    keywords: ["void", "shadow"],
    kind: "weapon",
    massKg: 6.2,
    value: 120,
    damage: 28,
    blunt: true,
    rarity: "legendary",
    archetype: "axe",
  },
  "mythic-flamberge": {
    id: "mythic-flamberge",
    name: "Mythic Flamberge",
    keywords: ["fire", "storm"],
    kind: "weapon",
    massKg: 5.8,
    value: 140,
    damage: 30,
    blunt: false,
    rarity: "legendary",
    archetype: "sword",
  },
  "iron-pickaxe": {
    id: "iron-pickaxe",
    name: "Iron Pickaxe",
    keywords: ["stone"],
    kind: "weapon",
    massKg: 4.6,
    value: 24,
    damage: 14,
    blunt: false,
    rarity: "common",
    archetype: "pickaxe",
  },
  "copper-pickaxe": {
    id: "copper-pickaxe",
    name: "Copper-Bound Pickaxe",
    keywords: ["stone", "heavy"],
    kind: "weapon",
    massKg: 5.1,
    value: 38,
    damage: 16,
    blunt: false,
    rarity: "uncommon",
    archetype: "pickaxe",
  },
  "ember-pickaxe": {
    id: "ember-pickaxe",
    name: "Ember Pickaxe",
    keywords: ["fire", "stone"],
    kind: "weapon",
    massKg: 5.4,
    value: 64,
    damage: 18,
    blunt: false,
    rarity: "rare",
    archetype: "pickaxe",
  },
  "frost-pickaxe": {
    id: "frost-pickaxe",
    name: "Frostbite Pickaxe",
    keywords: ["frost", "stone"],
    kind: "weapon",
    massKg: 5.2,
    value: 66,
    damage: 18,
    blunt: false,
    rarity: "rare",
    archetype: "pickaxe",
  },
  "void-pickaxe": {
    id: "void-pickaxe",
    name: "Voidglass Pickaxe",
    keywords: ["void", "stone"],
    kind: "weapon",
    massKg: 5.6,
    value: 110,
    damage: 22,
    blunt: false,
    rarity: "epic",
    archetype: "pickaxe",
  },
  "light-tunic": {
    id: "light-tunic",
    name: "Light Tunic",
    keywords: ["light"],
    kind: "armor",
    massKg: 3,
    value: 10,
    damage: 0,
    blunt: false,
  },
  "heavy-plates": {
    id: "heavy-plates",
    name: "Heavy Plates",
    keywords: ["heavy"],
    kind: "armor",
    massKg: 22,
    value: 34,
    damage: 0,
    blunt: false,
  },
  "ember-sap": {
    id: "ember-sap",
    name: "Ember Sap",
    keywords: ["fire"],
    kind: "loot",
    massKg: 0.4,
    value: 7,
    damage: 0,
    blunt: false,
  },
  charcoal: {
    id: "charcoal",
    name: "Charcoal",
    keywords: ["fire"],
    kind: "loot",
    massKg: 0.3,
    value: 3,
    damage: 0,
    blunt: false,
  },
  "frost-shard": {
    id: "frost-shard",
    name: "Frost Shard",
    keywords: ["frost"],
    kind: "loot",
    massKg: 0.5,
    value: 8,
    damage: 0,
    blunt: false,
  },
  "rime-dust": {
    id: "rime-dust",
    name: "Rime Dust",
    keywords: ["frost"],
    kind: "loot",
    massKg: 0.2,
    value: 4,
    damage: 0,
    blunt: false,
  },
  "iron-scrap": {
    id: "iron-scrap",
    name: "Iron Scrap",
    keywords: ["heavy"],
    kind: "loot",
    massKg: 1.2,
    value: 6,
    damage: 0,
    blunt: false,
  },
  "dense-core": {
    id: "dense-core",
    name: "Dense Core",
    keywords: ["heavy", "stone"],
    kind: "loot",
    massKg: 2.4,
    value: 12,
    damage: 0,
    blunt: false,
  },
  "cloth-scrap": {
    id: "cloth-scrap",
    name: "Cloth Scrap",
    keywords: ["light"],
    kind: "loot",
    massKg: 0.2,
    value: 2,
    damage: 0,
    blunt: false,
  },
  "keen-edge": {
    id: "keen-edge",
    name: "Keen Edge",
    keywords: ["light"],
    kind: "loot",
    massKg: 0.6,
    value: 9,
    damage: 0,
    blunt: false,
  },
  "grave-dust": {
    id: "grave-dust",
    name: "Grave Dust",
    keywords: ["undead"],
    kind: "loot",
    massKg: 0.2,
    value: 5,
    damage: 0,
    blunt: false,
  },
  "bone-chip": {
    id: "bone-chip",
    name: "Bone Chip",
    keywords: ["undead"],
    kind: "loot",
    massKg: 0.3,
    value: 4,
    damage: 0,
    blunt: false,
  },
  "stone-chunk": {
    id: "stone-chunk",
    name: "Stone Chunk",
    keywords: ["stone"],
    kind: "loot",
    massKg: 1.5,
    value: 3,
    damage: 0,
    blunt: false,
  },
  "ore-fleck": {
    id: "ore-fleck",
    name: "Ore Fleck",
    keywords: ["stone"],
    kind: "loot",
    massKg: 0.4,
    value: 6,
    damage: 0,
    blunt: false,
  },
  "rune-flake": {
    id: "rune-flake",
    name: "Rune Flake",
    keywords: ["arcane"],
    kind: "loot",
    massKg: 0.2,
    value: 11,
    damage: 0,
    blunt: false,
  },
  "void-salt": {
    id: "void-salt",
    name: "Void Salt",
    keywords: ["arcane"],
    kind: "loot",
    massKg: 0.3,
    value: 8,
    damage: 0,
    blunt: false,
  },
  "spore-sac": {
    id: "spore-sac",
    name: "Spore Sac",
    keywords: ["poison"],
    kind: "loot",
    massKg: 0.4,
    value: 7,
    damage: 0,
    blunt: false,
  },
  "storm-glass": {
    id: "storm-glass",
    name: "Storm Glass",
    keywords: ["storm"],
    kind: "loot",
    massKg: 0.3,
    value: 12,
    damage: 0,
    blunt: false,
  },
  "charged-filament": {
    id: "charged-filament",
    name: "Charged Filament",
    keywords: ["storm"],
    kind: "loot",
    massKg: 0.2,
    value: 9,
    damage: 0,
    blunt: false,
  },
  "blood-vial": {
    id: "blood-vial",
    name: "Blood Vial",
    keywords: ["blood"],
    kind: "loot",
    massKg: 0.4,
    value: 11,
    damage: 0,
    blunt: false,
  },
  "crimson-salt": {
    id: "crimson-salt",
    name: "Crimson Salt",
    keywords: ["blood"],
    kind: "loot",
    massKg: 0.2,
    value: 8,
    damage: 0,
    blunt: false,
  },
  "umbra-silk": {
    id: "umbra-silk",
    name: "Umbra Silk",
    keywords: ["shadow"],
    kind: "loot",
    massKg: 0.2,
    value: 10,
    damage: 0,
    blunt: false,
  },
  "toxic-resin": {
    id: "toxic-resin",
    name: "Toxic Resin",
    keywords: ["poison", "fire"],
    kind: "loot",
    massKg: 0.5,
    value: 10,
    damage: 0,
    blunt: false,
  },
  "ember-draught": {
    id: "ember-draught",
    name: "Ember Draught",
    keywords: ["fire"],
    kind: "consumable",
    massKg: 0.5,
    value: 14,
    damage: 0,
    blunt: false,
  },
  "frost-tonic": {
    id: "frost-tonic",
    name: "Frost Tonic",
    keywords: ["frost"],
    kind: "consumable",
    massKg: 0.5,
    value: 14,
    damage: 0,
    blunt: false,
  },
  "healing-draft": {
    id: "healing-draft",
    name: "Healing Draft",
    keywords: ["light"],
    kind: "consumable",
    massKg: 0.4,
    value: 10,
    damage: 0,
    blunt: false,
  },
  "ember-oil": {
    id: "ember-oil",
    name: "Ember Oil",
    keywords: ["fire"],
    kind: "consumable",
    massKg: 0.5,
    value: 16,
    damage: 0,
    blunt: false,
  },
  "ironbark-elixir": {
    id: "ironbark-elixir",
    name: "Ironbark Elixir",
    keywords: ["stone"],
    kind: "consumable",
    massKg: 0.6,
    value: 18,
    damage: 0,
    blunt: false,
  },
  "wild-berries": { id: "wild-berries", name: "Wild Berries", keywords: ["light"], kind: "consumable", massKg: 0.2, value: 3, damage: 0, blunt: false },
  "field-pumpkin": { id: "field-pumpkin", name: "Field Pumpkin", keywords: ["heavy"], kind: "consumable", massKg: 2.4, value: 5, damage: 0, blunt: true },
  "raw-honey": { id: "raw-honey", name: "Raw Honey", keywords: ["light"], kind: "consumable", massKg: 0.3, value: 6, damage: 0, blunt: false },
  "forest-herb": { id: "forest-herb", name: "Forest Herb", keywords: ["light"], kind: "loot", massKg: 0.15, value: 4, damage: 0, blunt: false },
  "glow-cap": { id: "glow-cap", name: "Glow-Cap", keywords: ["light"], kind: "loot", massKg: 0.2, value: 5, damage: 0, blunt: false },
  "golden-sap": { id: "golden-sap", name: "Golden Sap", keywords: ["light"], kind: "loot", massKg: 0.25, value: 7, damage: 0, blunt: false },
  "ember-root": { id: "ember-root", name: "Ember-Root", keywords: ["fire"], kind: "loot", massKg: 0.4, value: 8, damage: 0, blunt: false },
  "lava-sap": { id: "lava-sap", name: "Lava Sap", keywords: ["fire"], kind: "loot", massKg: 0.3, value: 9, damage: 0, blunt: false },
  "frost-lotus": { id: "frost-lotus", name: "Frost-Lotus", keywords: ["frost"], kind: "loot", massKg: 0.2, value: 8, damage: 0, blunt: false },
  "rime-shard": { id: "rime-shard", name: "Rime Shard", keywords: ["frost", "stone"], kind: "loot", massKg: 0.5, value: 9, damage: 0, blunt: false },
  "venom-cap": { id: "venom-cap", name: "Venom-Cap", keywords: ["venom"], kind: "loot", massKg: 0.2, value: 8, damage: 0, blunt: false },
  "mire-spore": { id: "mire-spore", name: "Mire Spore", keywords: ["venom", "poison"], kind: "loot", massKg: 0.15, value: 8, damage: 0, blunt: false },
  "obsidian-shard": { id: "obsidian-shard", name: "Obsidian Shard", keywords: ["void", "stone"], kind: "loot", massKg: 0.7, value: 12, damage: 0, blunt: false },
  "void-essence": { id: "void-essence", name: "Void Essence", keywords: ["void"], kind: "loot", massKg: 0.2, value: 14, damage: 0, blunt: false },
  "honeyed-draught": { id: "honeyed-draught", name: "Honeyed Healing Draught", keywords: ["light"], kind: "consumable", massKg: 0.4, value: 12, damage: 0, blunt: false },
  "stamina-tonic": { id: "stamina-tonic", name: "Stamina Tonic", keywords: ["light"], kind: "consumable", massKg: 0.4, value: 10, damage: 0, blunt: false },
  "herb-salve": { id: "herb-salve", name: "Splint & Herb Salve", keywords: ["light"], kind: "consumable", massKg: 0.35, value: 11, damage: 0, blunt: false },
  "brawn-elixir": { id: "brawn-elixir", name: "Brawn Elixir", keywords: ["heavy"], kind: "consumable", massKg: 0.45, value: 16, damage: 0, blunt: false },
  "fire-ward": { id: "fire-ward", name: "Fire Ward Flask", keywords: ["fire"], kind: "consumable", massKg: 0.4, value: 16, damage: 0, blunt: false },
  "frost-ward": { id: "frost-ward", name: "Frost Ward Flask", keywords: ["frost"], kind: "consumable", massKg: 0.4, value: 16, damage: 0, blunt: false },
  "venom-ward": { id: "venom-ward", name: "Venom Ward Flask", keywords: ["venom"], kind: "consumable", massKg: 0.4, value: 16, damage: 0, blunt: false },
  "limb-poultice": { id: "limb-poultice", name: "Greater Limb-Mending Poultice", keywords: ["light"], kind: "consumable", massKg: 0.4, value: 18, damage: 0, blunt: false },
  "void-oil": { id: "void-oil", name: "Void-Infused Weapon Oil", keywords: ["void"], kind: "consumable", massKg: 0.35, value: 22, damage: 0, blunt: false },
  "vitality-elixir": { id: "vitality-elixir", name: "Elixir of Vitality", keywords: ["light"], kind: "consumable", massKg: 0.5, value: 26, damage: 0, blunt: false },
  "master-brew": { id: "master-brew", name: "Master Keyword Brew", keywords: ["void"], kind: "consumable", massKg: 0.45, value: 24, damage: 0, blunt: false },
  "copper-ore": { id: "copper-ore", name: "Copper Ore", keywords: ["stone"], kind: "loot", massKg: 1.1, value: 7, damage: 0, blunt: false },
  "iron-ore": { id: "iron-ore", name: "Iron Ore", keywords: ["stone", "heavy"], kind: "loot", massKg: 1.4, value: 9, damage: 0, blunt: false },
  "ember-iron": { id: "ember-iron", name: "Ember-Iron", keywords: ["fire", "stone"], kind: "loot", massKg: 1.5, value: 12, damage: 0, blunt: false },
  "silver-ore": { id: "silver-ore", name: "Silver Ore", keywords: ["frost", "stone"], kind: "loot", massKg: 1.2, value: 12, damage: 0, blunt: false },
  "bog-iron": { id: "bog-iron", name: "Bog-Iron", keywords: ["venom", "stone"], kind: "loot", massKg: 1.5, value: 11, damage: 0, blunt: false },
  "obsidian-ore": { id: "obsidian-ore", name: "Obsidian Ore", keywords: ["void", "stone"], kind: "loot", massKg: 1.6, value: 14, damage: 0, blunt: false },
  ruby: { id: "ruby", name: "Ruby", keywords: ["fire"], kind: "loot", massKg: 0.2, value: 16, damage: 0, blunt: false },
  "frost-sapphire": { id: "frost-sapphire", name: "Frost-Sapphire", keywords: ["frost"], kind: "loot", massKg: 0.2, value: 16, damage: 0, blunt: false },
  emerald: { id: "emerald", name: "Emerald", keywords: ["venom"], kind: "loot", massKg: 0.2, value: 16, damage: 0, blunt: false },
  "void-amethyst": { id: "void-amethyst", name: "Void-Amethyst", keywords: ["void"], kind: "loot", massKg: 0.22, value: 20, damage: 0, blunt: false },
};

export function itemById(id: string): ItemDef | undefined {
  return ITEMS[id];
}
