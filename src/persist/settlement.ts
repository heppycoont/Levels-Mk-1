export type UpgradeId = "palisade" | "vault" | "market" | "alchemy" | "forge";

export interface SettlementState {
  palisade: number;
  vault: number;
  market: number;
  alchemy: number;
  forge: number;
  potions: string[];
}

const KEY = "levels.homeBase.settlement.v1";

export const UPGRADE_MAX = 3;

export const UPGRADE_COSTS: Record<UpgradeId, number[]> = {
  palisade: [10, 18, 28],
  vault: [8, 16, 24],
  market: [9, 16, 26],
  alchemy: [9, 17, 27],
  forge: [10, 18, 28],
};

function clampTier(n: unknown): number {
  return typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(UPGRADE_MAX, Math.floor(n))) : 0;
}

export function defaultSettlement(): SettlementState {
  return { palisade: 0, vault: 0, market: 0, alchemy: 0, forge: 0, potions: [] };
}

export function loadSettlement(): SettlementState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSettlement();
    const parsed = JSON.parse(raw) as Partial<SettlementState>;
    return {
      palisade: clampTier(parsed.palisade),
      vault: clampTier(parsed.vault),
      market: clampTier(parsed.market),
      alchemy: clampTier(parsed.alchemy),
      forge: clampTier(parsed.forge),
      potions: Array.isArray(parsed.potions) ? parsed.potions.filter((id) => typeof id === "string") : [],
    };
  } catch {
    return defaultSettlement();
  }
}

export function saveSettlement(state: SettlementState): void {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function settlementDef(state: SettlementState): number {
  return 4 + state.palisade * 6;
}

export function stashCapacity(state: SettlementState): number {
  return 8 + state.vault * 4;
}

export function shopDiscount(state: SettlementState): number {
  return state.market * 0.08;
}

export function forgeDamageBonus(state: SettlementState): number {
  return state.forge * 2;
}

export function upgradeCost(id: UpgradeId, tier: number): number | null {
  if (tier >= UPGRADE_MAX) return null;
  return UPGRADE_COSTS[id][tier] ?? null;
}
