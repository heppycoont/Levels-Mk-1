import type { BiomeId } from "./World";

export const CHUNK_SIZE = 40;
export const CHUNK_RADIUS = 2;
export const WAR_HALF = 20;
export const WAR_SIZE = WAR_HALF * 2 + 1;

const HOSTILE: BiomeId[] = ["forest", "crypt", "mire", "void"];

interface WarCell {
  biome: BiomeId;
  strength: number;
  locked: boolean;
}

interface WarMap {
  seed: number;
  rounds: number;
  biomes: BiomeId[];
}

const warCache = new Map<number, WarMap>();

export function chunkCoord(value: number): number {
  return Math.floor((value + CHUNK_SIZE * 0.5) / CHUNK_SIZE);
}

export function chunkDistance(cx: number, cz: number): number {
  return Math.max(Math.abs(cx), Math.abs(cz));
}

export function radialChunkDistance(cx: number, cz: number): number {
  return Math.hypot(cx, cz);
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function chunkCenter(cx: number, cz: number): { x: number; z: number } {
  return { x: cx * CHUNK_SIZE, z: cz * CHUNK_SIZE };
}

function hash2(seed: number, x: number, z: number): number {
  let h = seed >>> 0;
  h = Math.imul(h ^ (x * 374761393), 668265263);
  h = Math.imul(h ^ (z * 1274126177), 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function warIndex(cx: number, cz: number): number {
  return (cz + WAR_HALF) * WAR_SIZE + (cx + WAR_HALF);
}

function lockedBiome(cx: number, cz: number): BiomeId | null {
  const d = chunkDistance(cx, cz);
  if (d === 0) return "town";
  if (d <= 2) return "meadow";
  if (d <= 5) return "woods";
  return null;
}

function neighborFriendly(cells: WarCell[], cx: number, cz: number, biome: BiomeId): number {
  let count = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dz === 0) continue;
      const nx = cx + dx;
      const nz = cz + dz;
      if (Math.abs(nx) > WAR_HALF || Math.abs(nz) > WAR_HALF) continue;
      if (cells[warIndex(nx, nz)]!.biome === biome) count += 1;
    }
  }
  return count;
}

function simulateWar(seed: number): WarMap {
  const rounds = 8 + (seed % 5);
  const cells: WarCell[] = new Array(WAR_SIZE * WAR_SIZE);
  for (let cz = -WAR_HALF; cz <= WAR_HALF; cz++) {
    for (let cx = -WAR_HALF; cx <= WAR_HALF; cx++) {
      const locked = lockedBiome(cx, cz);
      if (locked) {
        cells[warIndex(cx, cz)] = { biome: locked, strength: 99, locked: true };
        continue;
      }
      const roll = hash2(seed, cx, cz);
      const biome = HOSTILE[Math.floor(roll * HOSTILE.length) % HOSTILE.length]!;
      const strength = 1 + hash2(seed ^ 0x9e3779b9, cx, cz) * 2.4;
      cells[warIndex(cx, cz)] = { biome, strength, locked: false };
    }
  }

  for (let round = 0; round < rounds; round++) {
    const next = cells.map((cell) => ({ ...cell }));
    for (let cz = -WAR_HALF; cz <= WAR_HALF; cz++) {
      for (let cx = -WAR_HALF; cx <= WAR_HALF; cx++) {
        const cell = cells[warIndex(cx, cz)]!;
        if (cell.locked) continue;
        let bestBiome = cell.biome;
        let bestMargin = 0;
        let bestStrength = cell.strength;
        const defenseSupport = neighborFriendly(cells, cx, cz, cell.biome);
        const defenseRoll = hash2(seed ^ (round * 7919 + 17), cx, cz);
        const defense = cell.strength + defenseSupport * 0.42 + defenseRoll * 1.8;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dz === 0) continue;
            const nx = cx + dx;
            const nz = cz + dz;
            if (Math.abs(nx) > WAR_HALF || Math.abs(nz) > WAR_HALF) continue;
            const rival = cells[warIndex(nx, nz)]!;
            if (rival.locked || rival.biome === cell.biome) continue;
            const attackSupport = neighborFriendly(cells, nx, nz, rival.biome);
            const attackRoll = hash2(seed ^ (round * 104729 + 31), nx * 13 + cx, nz * 17 + cz);
            const attack = rival.strength + attackSupport * 0.48 + attackRoll * 2.1;
            const margin = attack - defense;
            if (margin > bestMargin) {
              bestMargin = margin;
              bestBiome = rival.biome;
              bestStrength = rival.strength * 0.74 + 0.35;
            }
          }
        }
        const slot = next[warIndex(cx, cz)]!;
        if (bestMargin > 0.12) {
          slot.biome = bestBiome;
          slot.strength = bestStrength;
        } else {
          slot.strength = Math.min(6, cell.strength + defenseSupport * 0.03);
        }
      }
    }
    for (let i = 0; i < cells.length; i++) cells[i] = next[i]!;
  }

  return {
    seed,
    rounds,
    biomes: cells.map((cell) => cell.biome),
  };
}

export function ensureWarMap(seed: number): WarMap {
  const key = seed >>> 0;
  const cached = warCache.get(key);
  if (cached) return cached;
  const built = simulateWar(key);
  warCache.set(key, built);
  if (warCache.size > 6) {
    const oldest = warCache.keys().next().value;
    if (oldest !== undefined) warCache.delete(oldest);
  }
  return built;
}

export function biomeForChunk(seed: number, cx: number, cz: number): BiomeId {
  const locked = lockedBiome(cx, cz);
  if (locked) return locked;
  const map = ensureWarMap(seed);
  const qx = Math.max(-WAR_HALF, Math.min(WAR_HALF, cx));
  const qz = Math.max(-WAR_HALF, Math.min(WAR_HALF, cz));
  return map.biomes[warIndex(qx, qz)] ?? "forest";
}

export function biomeAt(seed: number, x: number, z: number): BiomeId {
  return biomeForChunk(seed, chunkCoord(x), chunkCoord(z));
}

export function biomeLabel(biome: BiomeId): string {
  if (biome === "town") return "Home Base";
  if (biome === "meadow") return "Peaceful Meadow";
  if (biome === "woods") return "Mostly Peaceful Forest";
  if (biome === "forest") return "Ever-Burning Forest";
  if (biome === "crypt") return "Frozen Crypt";
  if (biome === "mire") return "Blighted Mire";
  return "Shattered Void Ruin";
}

export function dangerTier(cx: number, cz: number): number {
  const r = radialChunkDistance(cx, cz);
  if (r < 6) return 1;
  return 1 + (r - 6) * 0.18;
}

export function dangerHpScale(cx: number, cz: number): number {
  const r = radialChunkDistance(cx, cz);
  if (r < 6) return 1;
  return 1 + (r - 5) * 0.11;
}

export function dangerDamageScale(cx: number, cz: number): number {
  const r = radialChunkDistance(cx, cz);
  if (r < 6) return 1;
  return 1 + (r - 5) * 0.085;
}

export function findBiomeChunk(seed: number, biome: BiomeId, minD = 6): { cx: number; cz: number } | null {
  for (let d = minD; d <= WAR_HALF; d++) {
    for (let cx = -d; cx <= d; cx++) {
      for (const cz of [-d, d]) {
        if (biomeForChunk(seed, cx, cz) === biome) return { cx, cz };
      }
    }
    for (let cz = -d + 1; cz <= d - 1; cz++) {
      for (const cx of [-d, d]) {
        if (biomeForChunk(seed, cx, cz) === biome) return { cx, cz };
      }
    }
  }
  return null;
}

export function chunkRngSeed(seed: number, cx: number, cz: number): number {
  return (Math.imul(seed ^ (cx * 73856093), 19349663) ^ Math.imul(cz, 83492791)) >>> 0 || 1;
}

export function warMapSnapshot(seed: number): { size: number; rounds: number; biomes: BiomeId[]; largestRegion: number; sameNeighborRate: number } {
  const map = ensureWarMap(seed);
  const seen = new Uint8Array(map.biomes.length);
  let largest = 0;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
  for (let i = 0; i < map.biomes.length; i++) {
    if (seen[i]) continue;
    const biome = map.biomes[i]!;
    if (biome === "town" || biome === "meadow" || biome === "woods") {
      seen[i] = 1;
      continue;
    }
    let size = 0;
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const cur = stack.pop()!;
      size += 1;
      const cx = (cur % WAR_SIZE) - WAR_HALF;
      const cz = Math.floor(cur / WAR_SIZE) - WAR_HALF;
      for (const [dx, dz] of dirs) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (Math.abs(nx) > WAR_HALF || Math.abs(nz) > WAR_HALF) continue;
        const ni = warIndex(nx, nz);
        if (seen[ni] || map.biomes[ni] !== biome) continue;
        seen[ni] = 1;
        stack.push(ni);
      }
    }
    if (size > largest) largest = size;
  }

  let same = 0;
  let pairs = 0;
  for (let cz = -WAR_HALF; cz <= WAR_HALF; cz++) {
    for (let cx = -WAR_HALF; cx <= WAR_HALF; cx++) {
      if (chunkDistance(cx, cz) < 6) continue;
      const biome = map.biomes[warIndex(cx, cz)]!;
      for (const [dx, dz] of [[1, 0], [0, 1]] as const) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx > WAR_HALF || nz > WAR_HALF || chunkDistance(nx, nz) < 6) continue;
        pairs += 1;
        if (map.biomes[warIndex(nx, nz)] === biome) same += 1;
      }
    }
  }

  return {
    size: WAR_SIZE,
    rounds: map.rounds,
    biomes: map.biomes.slice(),
    largestRegion: largest,
    sameNeighborRate: pairs ? same / pairs : 0,
  };
}
