import type { BiomeId } from "../world/World";
import type { KeywordId } from "../keywords/registry";
import { itemById } from "../entities/types";

export interface ResourceNodeDef {
  id: string;
  name: string;
  biome: BiomeId;
  drops: string[];
  keywords: KeywordId[];
  hp: number;
  liftable: boolean;
  buzz: boolean;
}

export interface RecipeDef {
  id: string;
  name: string;
  tier: number;
  needs: Record<string, number>;
}

export interface AlchemySave {
  tier: number;
  pouch: Record<string, number>;
}

const KEY = "levels.homeBase.alchemy.v1";

export const NODES: ResourceNodeDef[] = [
  { id: "berry-bush", name: "Wild Berry Bush", biome: "meadow", drops: ["wild-berries", "wild-berries"], keywords: ["light"], hp: 10, liftable: false, buzz: false },
  { id: "pumpkin", name: "Field Pumpkin", biome: "meadow", drops: ["field-pumpkin"], keywords: ["heavy"], hp: 8, liftable: true, buzz: false },
  { id: "meadow-hive", name: "Meadow Beehive", biome: "meadow", drops: ["raw-honey"], keywords: ["light"], hp: 12, liftable: false, buzz: true },
  { id: "herb-cluster", name: "Woodland Herb Cluster", biome: "woods", drops: ["forest-herb", "forest-herb"], keywords: ["light"], hp: 8, liftable: false, buzz: false },
  { id: "glow-cap", name: "Glow-Cap Mushrooms", biome: "woods", drops: ["glow-cap"], keywords: ["light"], hp: 8, liftable: false, buzz: false },
  { id: "tree-hive", name: "Tree Beehive", biome: "woods", drops: ["raw-honey", "golden-sap"], keywords: ["light"], hp: 12, liftable: false, buzz: true },
  { id: "ember-root", name: "Ember-Root Node", biome: "forest", drops: ["ember-root"], keywords: ["fire"], hp: 14, liftable: false, buzz: false },
  { id: "lava-sap", name: "Boiling Sap Node", biome: "forest", drops: ["lava-sap"], keywords: ["fire"], hp: 14, liftable: false, buzz: false },
  { id: "frost-lotus", name: "Frost-Lotus", biome: "crypt", drops: ["frost-lotus"], keywords: ["frost"], hp: 12, liftable: false, buzz: false },
  { id: "rime-vein", name: "Rime-Crystal Vein", biome: "crypt", drops: ["rime-shard", "rime-shard"], keywords: ["frost", "stone"], hp: 16, liftable: false, buzz: false },
  { id: "venom-cap", name: "Venom-Cap Mushrooms", biome: "mire", drops: ["venom-cap"], keywords: ["venom"], hp: 10, liftable: false, buzz: false },
  { id: "spore-bulb", name: "Glow-Spore Bulb", biome: "mire", drops: ["mire-spore"], keywords: ["venom", "poison"], hp: 10, liftable: false, buzz: false },
  { id: "obsidian-vein", name: "Obsidian Vein", biome: "void", drops: ["obsidian-shard", "obsidian-shard"], keywords: ["void", "stone"], hp: 18, liftable: false, buzz: false },
  { id: "void-crystal", name: "Void-Crystal Cluster", biome: "void", drops: ["void-essence"], keywords: ["void"], hp: 16, liftable: false, buzz: false },
];

export const RECIPES: RecipeDef[] = [
  { id: "honeyed-draught", name: "Honeyed Healing Draught", tier: 1, needs: { "wild-berries": 2, "raw-honey": 1 } },
  { id: "stamina-tonic", name: "Stamina Tonic", tier: 1, needs: { "field-pumpkin": 1, "forest-herb": 1 } },
  { id: "herb-salve", name: "Splint & Herb Salve", tier: 1, needs: { "forest-herb": 2, "raw-honey": 1 } },
  { id: "brawn-elixir", name: "Brawn Elixir", tier: 2, needs: { "ember-root": 1, "forest-herb": 1, "iron-ore": 1 } },
  { id: "fire-ward", name: "Fire Ward Flask", tier: 2, needs: { "lava-sap": 1, "ember-root": 1, ruby: 1 } },
  { id: "frost-ward", name: "Frost Ward Flask", tier: 2, needs: { "frost-lotus": 1, "rime-shard": 1, "frost-sapphire": 1 } },
  { id: "venom-ward", name: "Venom Ward Flask", tier: 2, needs: { "venom-cap": 1, "mire-spore": 1, emerald: 1 } },
  { id: "limb-poultice", name: "Greater Limb-Mending Poultice", tier: 2, needs: { "glow-cap": 1, "raw-honey": 1, "forest-herb": 1 } },
  { id: "void-oil", name: "Void-Infused Weapon Oil", tier: 3, needs: { "obsidian-shard": 1, "void-essence": 1, "void-amethyst": 1 } },
  { id: "vitality-elixir", name: "Elixir of Vitality", tier: 3, needs: { "void-essence": 1, "raw-honey": 1, "wild-berries": 1 } },
  { id: "master-brew", name: "Master Keyword Brew", tier: 3, needs: { "obsidian-shard": 1, "lava-sap": 1, ruby: 1 } },
];

export const STATION_COSTS: { tier: number; gold: number; needs: Record<string, number> }[] = [
  { tier: 1, gold: 12, needs: { "wild-berries": 3, "raw-honey": 1, "forest-herb": 2 } },
  { tier: 2, gold: 0, needs: { "ember-root": 1, "frost-lotus": 1, "venom-cap": 1, "iron-ore": 1 } },
  { tier: 3, gold: 0, needs: { "obsidian-shard": 2, "void-essence": 1, "void-amethyst": 1 } },
];

export const EDIBLE = new Set(["wild-berries", "raw-honey", "field-pumpkin"]);

export function nodesFor(biome: BiomeId): ResourceNodeDef[] {
  return NODES.filter((node) => node.biome === biome);
}

export function loadAlchemy(): AlchemySave {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { tier: 0, pouch: {} };
    const parsed = JSON.parse(raw) as Partial<AlchemySave>;
    const pouch: Record<string, number> = {};
    if (parsed.pouch && typeof parsed.pouch === "object") {
      for (const [id, count] of Object.entries(parsed.pouch)) {
        if (typeof count === "number" && count > 0) pouch[id] = Math.floor(count);
      }
    }
    const tier = typeof parsed.tier === "number" ? Math.max(0, Math.min(3, Math.floor(parsed.tier))) : 0;
    return { tier, pouch };
  } catch {
    return { tier: 0, pouch: {} };
  }
}

export function saveAlchemy(state: AlchemySave): void {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function pouchCount(pouch: Record<string, number>, id: string): number {
  return pouch[id] ?? 0;
}

export function addPouch(pouch: Record<string, number>, id: string, n = 1): void {
  pouch[id] = pouchCount(pouch, id) + n;
}

export function takePouch(pouch: Record<string, number>, needs: Record<string, number>): boolean {
  for (const [id, n] of Object.entries(needs)) {
    if (pouchCount(pouch, id) < n) return false;
  }
  for (const [id, n] of Object.entries(needs)) {
    pouch[id] = pouchCount(pouch, id) - n;
    if (pouch[id]! <= 0) delete pouch[id];
  }
  return true;
}

export function needsLabel(needs: Record<string, number>): string {
  return Object.entries(needs)
    .map(([id, n]) => `${n} ${itemById(id)?.name ?? id}`)
    .join(", ");
}

export function isPouchItem(id: string): boolean {
  return (
    EDIBLE.has(id) ||
    id === "forest-herb" ||
    id === "glow-cap" ||
    id === "golden-sap" ||
    id === "ember-root" ||
    id === "lava-sap" ||
    id === "frost-lotus" ||
    id === "rime-shard" ||
    id === "venom-cap" ||
    id === "mire-spore" ||
    id === "obsidian-shard" ||
    id === "void-essence" ||
    id === "copper-ore" ||
    id === "iron-ore" ||
    id === "ember-iron" ||
    id === "silver-ore" ||
    id === "bog-iron" ||
    id === "obsidian-ore" ||
    id === "ruby" ||
    id === "frost-sapphire" ||
    id === "emerald" ||
    id === "void-amethyst" ||
    RECIPES.some((recipe) => recipe.id === id)
  );
}

export function canAfford(pouch: Record<string, number>, needs: Record<string, number>): boolean {
  return Object.entries(needs).every(([id, n]) => pouchCount(pouch, id) >= n);
}
