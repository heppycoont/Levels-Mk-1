export type BodyPartId = "head" | "torso" | "leftArm" | "rightArm" | "leftLeg" | "rightLeg";
export type PlayerRace = "knight" | "goblin" | "elf";

export const BODY_PARTS: BodyPartId[] = ["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"];

export const PART_MAX: Record<BodyPartId, number> = {
  head: 20,
  torso: 36,
  leftArm: 11,
  rightArm: 11,
  leftLeg: 11,
  rightLeg: 11,
};

export type BodyState = Record<BodyPartId, number>;

export function createBody(): BodyState {
  return {
    head: PART_MAX.head,
    torso: PART_MAX.torso,
    leftArm: PART_MAX.leftArm,
    rightArm: PART_MAX.rightArm,
    leftLeg: PART_MAX.leftLeg,
    rightLeg: PART_MAX.rightLeg,
  };
}

export function totalHp(body: BodyState): number {
  return BODY_PARTS.reduce((sum, id) => sum + Math.max(0, body[id]), 0);
}

export function maxBodyHp(): number {
  return BODY_PARTS.reduce((sum, id) => sum + PART_MAX[id], 0);
}

export function isVitalDown(body: BodyState): boolean {
  return body.head <= 0 || body.torso <= 0;
}

export function partRatio(body: BodyState, id: BodyPartId): number {
  return Math.max(0, body[id]) / PART_MAX[id];
}

export function partColor(ratio: number): string {
  if (ratio <= 0) return "#0b0b0b";
  const stops: Array<[number, [number, number, number]]> = [
    [1, [62, 196, 84]],
    [0.72, [214, 206, 64]],
    [0.42, [222, 132, 42]],
    [0.16, [188, 48, 40]],
    [0.001, [92, 22, 20]],
  ];
  const t = Math.max(0, Math.min(1, ratio));
  for (let i = 0; i < stops.length - 1; i++) {
    const [hi, hiRgb] = stops[i]!;
    const [lo, loRgb] = stops[i + 1]!;
    if (t <= hi && t >= lo) {
      const u = (t - lo) / (hi - lo || 1);
      const rgb = hiRgb.map((c, idx) => Math.round(loRgb[idx]! + (c - loRgb[idx]!) * u));
      return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    }
  }
  return "rgb(62, 196, 84)";
}

export function hurtBody(body: BodyState, id: BodyPartId, amount: number): void {
  if (amount <= 0) return;
  const limb = id === "leftArm" || id === "rightArm" || id === "leftLeg" || id === "rightLeg";
  const before = body[id];
  body[id] = Math.max(0, before - amount);
  const overflow = amount - before;
  if (limb && overflow > 0) body.torso = Math.max(0, body.torso - overflow);
  if (limb && before > 0 && body[id] <= 0 && overflow <= 0) {
    body.torso = Math.max(0, body.torso - Math.min(2, amount * 0.15));
  }
}

export function healBody(body: BodyState, amount: number): void {
  let left = amount;
  const order: BodyPartId[] = ["head", "torso", "leftLeg", "rightLeg", "leftArm", "rightArm"];
  for (const id of order) {
    if (left <= 0) break;
    const missing = PART_MAX[id] - body[id];
    if (missing <= 0) continue;
    const give = Math.min(missing, left);
    body[id] += give;
    left -= give;
  }
}

export function zoneMultiplier(id: BodyPartId): number {
  if (id === "head") return 1.8;
  if (id === "torso") return 1.15;
  return 1;
}

export function legBlackCount(body: BodyState): number {
  return (body.leftLeg <= 0 ? 1 : 0) + (body.rightLeg <= 0 ? 1 : 0);
}

export function armBlackCount(body: BodyState): number {
  return (body.leftArm <= 0 ? 1 : 0) + (body.rightArm <= 0 ? 1 : 0);
}

export function movePenalty(body: BodyState): number {
  const black = legBlackCount(body);
  if (black >= 2) return 0.4;
  if (black === 1) return 0.65;
  if (partRatio(body, "leftLeg") < 0.4 || partRatio(body, "rightLeg") < 0.4) return 0.88;
  return 1;
}

export function jumpPenalty(body: BodyState): number {
  const black = legBlackCount(body);
  if (black >= 2) return 0.38;
  if (black === 1) return 0.62;
  if (partRatio(body, "leftLeg") < 0.4 || partRatio(body, "rightLeg") < 0.4) return 0.9;
  return 1;
}

export function attackPenalty(body: BodyState): number {
  const black = armBlackCount(body);
  if (black >= 2) return 0.42;
  if (black === 1) return 0.7;
  if (partRatio(body, "leftArm") < 0.4 || partRatio(body, "rightArm") < 0.4) return 0.88;
  return 1;
}

export function swingSpeedPenalty(body: BodyState): number {
  const black = armBlackCount(body);
  if (black >= 2) return 1.55;
  if (black === 1) return 1.28;
  if (partRatio(body, "leftArm") < 0.4 || partRatio(body, "rightArm") < 0.4) return 1.1;
  return 1;
}

export function liftPenalty(body: BodyState): number {
  const black = armBlackCount(body);
  if (black >= 2) return 0.22;
  if (black === 1) return 0.55;
  if (partRatio(body, "leftArm") < 0.4 || partRatio(body, "rightArm") < 0.4) return 0.84;
  return 1;
}

export function throwPenalty(body: BodyState): number {
  const black = armBlackCount(body);
  if (black >= 2) return 0.38;
  if (black === 1) return 0.62;
  if (partRatio(body, "leftArm") < 0.4 || partRatio(body, "rightArm") < 0.4) return 0.86;
  return 1;
}

export function vitalRatio(body: BodyState): number {
  return Math.min(partRatio(body, "head"), partRatio(body, "torso"));
}
