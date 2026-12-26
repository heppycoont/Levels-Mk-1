import type { KeywordId } from "../keywords/registry";

export type WeaponRarity = "common" | "uncommon" | "rare" | "epic" | "legendary";
export type EnemyRarity = "normal" | "champion" | "elite" | "boss";

export const WEAPON_RARITY_COLOR: Record<WeaponRarity, string> = {
  common: "#cbd5e1",
  uncommon: "#4ade80",
  rare: "#60a5fa",
  epic: "#c084fc",
  legendary: "#fbbf24",
};

export const ENEMY_RARITY_COLOR: Record<EnemyRarity, string> = {
  normal: "#e7e5e4",
  champion: "#4ade80",
  elite: "#c084fc",
  boss: "#fbbf24",
};

export const WEAPON_RARITY_HEX: Record<WeaponRarity, number> = {
  common: 0xcbd5e1,
  uncommon: 0x4ade80,
  rare: 0x60a5fa,
  epic: 0xc084fc,
  legendary: 0xfbbf24,
};

export function rarityDamageScale(rarity: WeaponRarity | undefined): number {
  if (rarity === "uncommon") return 1.12;
  if (rarity === "rare") return 1.28;
  if (rarity === "epic") return 1.48;
  if (rarity === "legendary") return 1.72;
  return 1;
}

export function rarityKnockScale(rarity: WeaponRarity | undefined): number {
  if (rarity === "uncommon") return 1.08;
  if (rarity === "rare") return 1.18;
  if (rarity === "epic") return 1.32;
  if (rarity === "legendary") return 1.5;
  return 1;
}

export function rarityValueScale(rarity: WeaponRarity | undefined): number {
  if (rarity === "uncommon") return 1.6;
  if (rarity === "rare") return 2.4;
  if (rarity === "epic") return 3.6;
  if (rarity === "legendary") return 5.5;
  return 1;
}

export function enemyRarityScale(rarity: EnemyRarity): number {
  if (rarity === "champion") return 1.15;
  if (rarity === "elite") return 1.3;
  if (rarity === "boss") return 1.55;
  return 1;
}

export function enemyRarityHp(rarity: EnemyRarity): number {
  if (rarity === "champion") return 1.35;
  if (rarity === "elite") return 1.8;
  if (rarity === "boss") return 2.6;
  return 1;
}

export function enemyRarityDamage(rarity: EnemyRarity): number {
  if (rarity === "champion") return 1.2;
  if (rarity === "elite") return 1.45;
  if (rarity === "boss") return 1.8;
  return 1;
}

export function rarityTitle(rarity: EnemyRarity): string {
  if (rarity === "champion") return "Champion";
  if (rarity === "elite") return "Elite";
  if (rarity === "boss") return "Boss";
  return "";
}

/** Percent chance, summing to 100. Normal jackpots stay tiny; higher tiers scale them up. */
export const WEAPON_DROP_RATES: Record<EnemyRarity, Record<WeaponRarity, number>> = {
  normal: { common: 71.55, uncommon: 24.5, rare: 3.5, epic: 0.4, legendary: 0.05 },
  champion: { common: 18, uncommon: 46, rare: 27, epic: 7.2, legendary: 1.8 },
  elite: { common: 3, uncommon: 12, rare: 40, epic: 33, legendary: 12 },
  boss: { common: 0, uncommon: 0, rare: 24, epic: 46, legendary: 30 },
};

export function rollWeaponRarity(enemy: EnemyRarity, roll = Math.random() * 100): WeaponRarity {
  return rollWeightedRarity(WEAPON_DROP_RATES[enemy], roll);
}

/** Baseline is a Normal goblin. Sublinear so huge HP helps without exploding. */
export const LOOT_BASELINE_HP = 32;

export function hpLootFactor(maxHp: number): number {
  const ratio = Math.max(0.2, maxHp / LOOT_BASELINE_HP);
  return Math.pow(ratio, 0.58);
}

const SWARM_WEIGHTS: Record<WeaponRarity, number> = {
  common: 82.4,
  uncommon: 15.6,
  rare: 1.7,
  epic: 0.26,
  legendary: 0.04,
};

const GOBLIN_WEIGHTS: Record<WeaponRarity, number> = {
  common: 71.55,
  uncommon: 24.5,
  rare: 3.5,
  epic: 0.4,
  legendary: 0.05,
};

const OGRE_WEIGHTS: Record<WeaponRarity, number> = {
  common: 38,
  uncommon: 36,
  rare: 18,
  epic: 6.4,
  legendary: 1.6,
};

const RARITY_ORDER: WeaponRarity[] = ["common", "uncommon", "rare", "epic", "legendary"];

function lerpWeights(
  a: Record<WeaponRarity, number>,
  b: Record<WeaponRarity, number>,
  t: number,
): Record<WeaponRarity, number> {
  const out = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 };
  for (const key of RARITY_ORDER) out[key] = a[key] + (b[key] - a[key]) * t;
  return out;
}

function normalizeWeights(weights: Record<WeaponRarity, number>): Record<WeaponRarity, number> {
  let sum = 0;
  for (const key of RARITY_ORDER) sum += weights[key];
  const out = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 };
  for (const key of RARITY_ORDER) out[key] = (weights[key] / sum) * 100;
  return out;
}

export function weaponDropChance(maxHp: number, rarity: EnemyRarity): number {
  const factor = hpLootFactor(maxHp);
  const base = 1 - Math.exp(-0.55 * factor * factor);
  const tier = rarity === "boss" ? 1.16 : rarity === "elite" ? 1.1 : rarity === "champion" ? 1.06 : 1;
  return Math.min(0.995, base * tier);
}

export function bonusWeaponRolls(maxHp: number, rarity: EnemyRarity): number {
  const factor = hpLootFactor(maxHp);
  let rolls = 1;
  if (factor >= 2.15) rolls += 1;
  if (rarity === "champion" && factor >= 2.15) rolls += 1;
  if (rarity === "elite") rolls += 1;
  if (rarity === "boss") rolls += 2;
  return rolls;
}

export function rarityWeightsFor(maxHp: number, rarity: EnemyRarity): Record<WeaponRarity, number> {
  const factor = hpLootFactor(maxHp);
  let hpWeights: Record<WeaponRarity, number>;
  if (factor <= 1) {
    const t = Math.max(0, Math.min(1, (factor - 0.52) / (1 - 0.52)));
    hpWeights = lerpWeights(SWARM_WEIGHTS, GOBLIN_WEIGHTS, t);
  } else {
    const t = Math.max(0, Math.min(1, (factor - 1) / (2.83 - 1)));
    hpWeights = lerpWeights(GOBLIN_WEIGHTS, OGRE_WEIGHTS, t);
  }
  if (rarity === "normal") return normalizeWeights(hpWeights);
  const tier = WEAPON_DROP_RATES[rarity];
  const hpT = Math.max(0, Math.min(1, (factor - 0.8) / 2.2));
  return normalizeWeights({
    common: tier.common * (1 - 0.45 * hpT),
    uncommon: tier.uncommon * (1 - 0.12 * hpT),
    rare: tier.rare * (1 + 0.12 * hpT),
    epic: tier.epic * (1 + 0.28 * hpT),
    legendary: tier.legendary * (1 + 0.45 * hpT),
  });
}

export function rollWeaponRarityFor(maxHp: number, rarity: EnemyRarity, roll = Math.random() * 100): WeaponRarity {
  return rollWeightedRarity(rarityWeightsFor(maxHp, rarity), roll);
}

export function lootProfile(maxHp: number, rarity: EnemyRarity): {
  maxHp: number;
  rarity: EnemyRarity;
  hpLootFactor: number;
  dropChance: number;
  rolls: number;
  weights: Record<WeaponRarity, number>;
} {
  return {
    maxHp,
    rarity,
    hpLootFactor: hpLootFactor(maxHp),
    dropChance: weaponDropChance(maxHp, rarity),
    rolls: bonusWeaponRolls(maxHp, rarity),
    weights: rarityWeightsFor(maxHp, rarity),
  };
}

function rollWeightedRarity(weights: Record<WeaponRarity, number>, roll: number): WeaponRarity {
  let acc = 0;
  for (const rarity of RARITY_ORDER) {
    acc += weights[rarity];
    if (roll <= acc) return rarity;
  }
  return "common";
}

export function rollEnemyRarity(roll = Math.random() * 100): EnemyRarity {
  return rollEnemyRarityAt(1, roll);
}

export function rollEnemyRarityAt(dangerTier: number, roll = Math.random() * 100): EnemyRarity {
  const depth = Math.max(0, dangerTier - 1);
  const boss = Math.min(12, 2 + depth * 1.15);
  const elite = Math.min(28, 8 + depth * 2.1);
  const champion = Math.min(62, 22 + depth * 3.4);
  if (roll < boss) return "boss";
  if (roll < elite) return "elite";
  if (roll < champion) return "champion";
  return "normal";
}

export function keywordSlots(rarity: WeaponRarity, roll = Math.random()): number {
  if (rarity === "common") return roll < 0.45 ? 0 : 1;
  if (rarity === "uncommon") return 1;
  if (rarity === "rare") return roll < 0.4 ? 1 : 2;
  return 2;
}

export const WEAPONS_BY_RARITY: Record<WeaponRarity, string[]> = {
  common: ["iron-broadsword", "notched-hatchet", "light-blade", "iron-pickaxe"],
  uncommon: ["curved-scimitar", "heavy-mace", "copper-pickaxe"],
  rare: ["runed-claymore", "bearded-axe", "ember-pickaxe", "frost-pickaxe"],
  epic: ["flamberge", "executioner-greataxe", "void-pickaxe"],
  legendary: ["mythic-flamberge", "obsidian-cleaver"],
};

export function pickWeaponId(rarity: WeaponRarity, roll = Math.random()): string {
  const list = WEAPONS_BY_RARITY[rarity];
  return list[Math.floor(roll * list.length) % list.length] ?? list[0]!;
}

export function legendaryPrefix(keywords: readonly KeywordId[]): string {
  if (keywords.includes("fire") && keywords.includes("storm")) return "Plasma";
  if (keywords.includes("fire") && keywords.includes("frost")) return "Rimeshard";
  if (keywords.includes("void") || keywords.includes("arcane")) return "Riftborn";
  if (keywords.includes("venom") || keywords.includes("poison")) return "Blighted";
  if (keywords.includes("blood")) return "Blooded";
  return "Mythic";
}
