import { itemById, type ItemDef } from "../entities/types";

const STASH_KEY = "levels.homeBase.stash.v1";
const GOLD_KEY = "levels.homeBase.gold.v1";

export interface StashItem {
  id: string;
  name: string;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadStash(): StashItem[] {
  const items = readJson<StashItem[]>(STASH_KEY, []);
  return Array.isArray(items) ? items.filter((it) => typeof it?.id === "string") : [];
}

export function saveStash(items: StashItem[]): void {
  localStorage.setItem(STASH_KEY, JSON.stringify(items));
}

export function loadGold(): number {
  const n = readJson<number>(GOLD_KEY, 24);
  return typeof n === "number" && Number.isFinite(n) ? n : 40;
}

export function saveGold(gold: number): void {
  localStorage.setItem(GOLD_KEY, JSON.stringify(Math.max(0, Math.floor(gold))));
}

export function stashItemFromId(id: string): StashItem {
  const def: ItemDef | undefined = itemById(id);
  return { id, name: def?.name ?? id };
}
