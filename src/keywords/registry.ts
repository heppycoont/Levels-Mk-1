export const KEYWORD_IDS = [
  "fire",
  "frost",
  "heavy",
  "light",
  "undead",
  "stone",
  "arcane",
  "poison",
  "venom",
  "void",
  "storm",
  "blood",
  "shadow",
] as const;

export type KeywordId = (typeof KEYWORD_IDS)[number];

export type ParticleKind =
  | "embers"
  | "frost"
  | "dust"
  | "sparks"
  | "souls"
  | "grit"
  | "runes"
  | "spores";

export type DamageKind = "fire" | "frost" | "slash" | "blunt" | "necrotic" | "impact" | "arcane" | "poison" | "storm" | "blood" | "void" | "shadow";

export interface KeywordLight {
  color: number;
  intensity: number;
  distance: number;
  flicker: number;
}

export interface KeywordBiomeOverride {
  fogColor: number;
  fogDensity: number;
  friction: number;
  ambient: number;
}

export interface KeywordDef {
  id: KeywordId;
  name: string;
  color: number;
  massMultiplier: number;
  light: KeywordLight | null;
  tint: number;
  particles: ParticleKind;
  damageKind: DamageKind;
  vs: Partial<Record<KeywordId, number>>;
  biome: KeywordBiomeOverride | null;
  loot: string[];
  skillXp: string;
}

export const KEYWORDS: Record<KeywordId, KeywordDef> = {
  fire: {
    id: "fire",
    name: "Fire",
    color: 0xff6a22,
    massMultiplier: 0.92,
    light: { color: 0xff6a22, intensity: 2.4, distance: 14, flicker: 0.35 },
    tint: 0xff7a33,
    particles: "embers",
    damageKind: "fire",
    vs: { frost: 1.45, undead: 1.2, light: 1.1, stone: 0.7 },
    biome: { fogColor: 0x1a0a04, fogDensity: 0.048, friction: 0.55, ambient: 0.035 },
    loot: ["ember-sap", "charcoal"],
    skillXp: "fire",
  },
  frost: {
    id: "frost",
    name: "Frost",
    color: 0x9fe7ff,
    massMultiplier: 1.05,
    light: { color: 0x9fe7ff, intensity: 1.6, distance: 11, flicker: 0.08 },
    tint: 0xb8f0ff,
    particles: "frost",
    damageKind: "frost",
    vs: { fire: 1.4, light: 1.15 },
    biome: { fogColor: 0x07141c, fogDensity: 0.062, friction: 0.08, ambient: 0.05 },
    loot: ["frost-shard", "rime-dust"],
    skillXp: "frost",
  },
  heavy: {
    id: "heavy",
    name: "Heavy",
    color: 0x8a8478,
    massMultiplier: 1.85,
    light: null,
    tint: 0x6e675c,
    particles: "dust",
    damageKind: "blunt",
    vs: { stone: 1.35, heavy: 1.25, light: 1.2, undead: 1.4 },
    biome: null,
    loot: ["iron-scrap", "dense-core"],
    skillXp: "strength",
  },
  light: {
    id: "light",
    name: "Light",
    color: 0xe8d8a8,
    massMultiplier: 0.55,
    light: null,
    tint: 0xf0e2b8,
    particles: "sparks",
    damageKind: "slash",
    vs: { light: 1.2, poison: 1.1, heavy: 0.45, stone: 0.4 },
    biome: null,
    loot: ["cloth-scrap", "keen-edge"],
    skillXp: "speed",
  },
  undead: {
    id: "undead",
    name: "Undead",
    color: 0xb7c4a4,
    massMultiplier: 0.8,
    light: { color: 0x88aa77, intensity: 0.7, distance: 6, flicker: 0.12 },
    tint: 0xc5d0b0,
    particles: "souls",
    damageKind: "necrotic",
    vs: { fire: 0.7, heavy: 1.3, light: 1.15 },
    biome: null,
    loot: ["grave-dust", "bone-chip"],
    skillXp: "undead",
  },
  stone: {
    id: "stone",
    name: "Stone",
    color: 0x9a9184,
    massMultiplier: 1.55,
    light: null,
    tint: 0x8d8578,
    particles: "grit",
    damageKind: "impact",
    vs: { undead: 1.25, heavy: 1.15, light: 1.3 },
    biome: null,
    loot: ["stone-chunk", "ore-fleck"],
    skillXp: "strength",
  },
  arcane: {
    id: "arcane",
    name: "Arcane",
    color: 0xb07cff,
    massMultiplier: 0.9,
    light: { color: 0xb07cff, intensity: 1.8, distance: 10, flicker: 0.22 },
    tint: 0xc49bff,
    particles: "runes",
    damageKind: "arcane",
    vs: { undead: 1.5, stone: 1.1, fire: 1.05 },
    biome: null,
    loot: ["rune-flake", "void-salt"],
    skillXp: "arcane",
  },
  venom: {
    id: "venom",
    name: "Venom",
    color: 0x6dcc3a,
    massMultiplier: 0.86,
    light: { color: 0x5dbe32, intensity: 1.15, distance: 8, flicker: 0.2 },
    tint: 0x7ad84a,
    particles: "spores",
    damageKind: "poison",
    vs: { light: 1.2, heavy: 0.85, undead: 0.55, shadow: 0.7 },
    biome: { fogColor: 0x0c1810, fogDensity: 0.04, friction: 0.42, ambient: 0.04 },
    loot: ["spore-sac", "toxic-resin"],
    skillXp: "poison",
  },
  void: {
    id: "void",
    name: "Void",
    color: 0x8a5cff,
    massMultiplier: 0.9,
    light: { color: 0x8a5cff, intensity: 1.7, distance: 10, flicker: 0.24 },
    tint: 0xa888ff,
    particles: "runes",
    damageKind: "void",
    vs: { undead: 1.35, shadow: 1.2, stone: 1.1, fire: 1.05 },
    biome: { fogColor: 0x12081c, fogDensity: 0.036, friction: 0.5, ambient: 0.03 },
    loot: ["rune-flake", "void-salt"],
    skillXp: "arcane",
  },
  storm: {
    id: "storm",
    name: "Storm",
    color: 0x9ad7ff,
    massMultiplier: 0.84,
    light: { color: 0xb8e7ff, intensity: 1.9, distance: 11, flicker: 0.55 },
    tint: 0xc8eeff,
    particles: "sparks",
    damageKind: "storm",
    vs: { frost: 1.15, stone: 0.8, heavy: 0.9 },
    biome: null,
    loot: ["storm-glass", "charged-filament"],
    skillXp: "speed",
  },
  blood: {
    id: "blood",
    name: "Blood",
    color: 0xc4283a,
    massMultiplier: 1.02,
    light: { color: 0xc4283a, intensity: 1.05, distance: 7, flicker: 0.16 },
    tint: 0xd44552,
    particles: "embers",
    damageKind: "blood",
    vs: { light: 1.15, undead: 0.75 },
    biome: null,
    loot: ["blood-vial", "crimson-salt"],
    skillXp: "strength",
  },
  shadow: {
    id: "shadow",
    name: "Shadow",
    color: 0x6d6288,
    massMultiplier: 0.78,
    light: { color: 0x7a6aa0, intensity: 0.85, distance: 7, flicker: 0.14 },
    tint: 0x8d82a8,
    particles: "souls",
    damageKind: "shadow",
    vs: { light: 1.2, fire: 0.75, storm: 0.85 },
    biome: null,
    loot: ["grave-dust", "umbra-silk"],
    skillXp: "undead",
  },
  poison: {
    id: "poison",
    name: "Venom",
    color: 0x7dcc4a,
    massMultiplier: 0.88,
    light: { color: 0x6fbf3a, intensity: 1.1, distance: 8, flicker: 0.18 },
    tint: 0x8ed85a,
    particles: "spores",
    damageKind: "poison",
    vs: { light: 1.2, heavy: 0.85, undead: 0.4 },
    biome: null,
    loot: ["spore-sac", "toxic-resin"],
    skillXp: "poison",
  },
};

export function isKeywordId(value: string): value is KeywordId {
  return (KEYWORD_IDS as readonly string[]).includes(value);
}

export function keywordMassMultiplier(tags: readonly KeywordId[]): number {
  let m = 1;
  for (const tag of tags) {
    m *= KEYWORDS[tag].massMultiplier;
  }
  return m;
}

export function combinedTint(tags: readonly KeywordId[], fallback: number): number {
  if (tags.length === 0) return fallback;
  let r = 0;
  let g = 0;
  let b = 0;
  for (const tag of tags) {
    const c = KEYWORDS[tag].tint;
    r += (c >> 16) & 255;
    g += (c >> 8) & 255;
    b += c & 255;
  }
  r = Math.round(r / tags.length);
  g = Math.round(g / tags.length);
  b = Math.round(b / tags.length);
  return (r << 16) | (g << 8) | b;
}

export function strongestLight(tags: readonly KeywordId[]): KeywordLight | null {
  let best: KeywordLight | null = null;
  for (const tag of tags) {
    const light = KEYWORDS[tag].light;
    if (!light) continue;
    if (!best || light.intensity > best.intensity) best = light;
  }
  return best;
}

export function biomeOverride(tags: readonly KeywordId[]): KeywordBiomeOverride | null {
  for (const tag of tags) {
    const biome = KEYWORDS[tag].biome;
    if (biome) return biome;
  }
  return null;
}

export function lootFromTags(tags: readonly KeywordId[]): string[] {
  const out: string[] = [];
  for (const tag of tags) {
    for (const item of KEYWORDS[tag].loot) {
      if (!out.includes(item)) out.push(item);
    }
  }
  return out;
}

export function damageMultiplier(attackTags: readonly KeywordId[], defendTags: readonly KeywordId[]): number {
  let mult = 1;
  for (const atk of attackTags) {
    const table = KEYWORDS[atk].vs;
    for (const def of defendTags) {
      const v = table[def];
      if (typeof v === "number") mult *= v;
    }
  }
  return mult;
}

export function formatTags(tags: readonly KeywordId[]): string {
  const base = tags.map((t) => KEYWORDS[t].name).join(" · ");
  const combo = findCombo(tags);
  return combo ? `${base} · ${combo.name}` : base;
}

export interface KeywordCombo {
  id: string;
  name: string;
  keys: [KeywordId, KeywordId];
  color: number;
  bonus: number;
}

export const KEYWORD_COMBOS: KeywordCombo[] = [
  { id: "thermal-shatter", name: "Thermal Shatter", keys: ["fire", "frost"], color: 0xffd2a8, bonus: 1.35 },
  { id: "volatile-ignition", name: "Volatile Ignition", keys: ["fire", "venom"], color: 0xd6ff62, bonus: 1.32 },
  { id: "conductive-freeze", name: "Conductive Freeze", keys: ["frost", "storm"], color: 0xb8f4ff, bonus: 1.3 },
  { id: "gravity-rend", name: "Gravity Rend", keys: ["void", "shadow"], color: 0x9a78ff, bonus: 1.34 },
  { id: "crushing-leech", name: "Crushing Leech", keys: ["blood", "stone"], color: 0xc45a62, bonus: 1.28 },
  { id: "plasma-arc", name: "Plasma Arc", keys: ["storm", "fire"], color: 0xffc46a, bonus: 1.36 },
];

function comboKey(id: KeywordId): KeywordId {
  if (id === "poison") return "venom";
  if (id === "arcane") return "void";
  if (id === "undead") return "shadow";
  if (id === "heavy") return "stone";
  return id;
}

export function findCombo(tags: readonly KeywordId[]): KeywordCombo | null {
  const set = new Set(tags.map(comboKey));
  for (const combo of KEYWORD_COMBOS) {
    if (set.has(combo.keys[0]) && set.has(combo.keys[1])) return combo;
  }
  return null;
}
