import type { KeywordId } from "../keywords/registry";
import { KEYWORD_IDS } from "../keywords/registry";

export interface SkillState {
  speed: number;
  endurance: number;
  strength: number;
  speedXp: number;
  enduranceXp: number;
  strengthXp: number;
  affinity: Record<KeywordId, number>;
  affinityXp: Record<KeywordId, number>;
}

export interface SkillNote {
  text: string;
}

const XP_PER_LEVEL = 28;

function emptyAffinity(fill: number): Record<KeywordId, number> {
  return {
    fire: fill,
    frost: fill,
    heavy: fill,
    light: fill,
    undead: fill,
    stone: fill,
    arcane: fill,
    poison: fill,
    venom: fill,
    void: fill,
    storm: fill,
    blood: fill,
    shadow: fill,
  };
}

export function createSkills(): SkillState {
  return {
    speed: 1,
    endurance: 1,
    strength: 1,
    speedXp: 0,
    enduranceXp: 0,
    strengthXp: 0,
    affinity: emptyAffinity(1),
    affinityXp: emptyAffinity(0),
  };
}

function bump(
  level: number,
  xp: number,
  amount: number,
): { level: number; xp: number; leveled: boolean } {
  let nextXp = xp + amount;
  let nextLevel = level;
  let leveled = false;
  while (nextXp >= XP_PER_LEVEL) {
    nextXp -= XP_PER_LEVEL;
    nextLevel += 1;
    leveled = true;
  }
  return { level: nextLevel, xp: nextXp, leveled };
}

export function trainSpeed(skills: SkillState, amount: number): SkillNote | null {
  const r = bump(skills.speed, skills.speedXp, amount);
  skills.speed = r.level;
  skills.speedXp = r.xp;
  return r.leveled ? { text: `Speed ${skills.speed}` } : null;
}

export function trainEndurance(skills: SkillState, amount: number): SkillNote | null {
  const r = bump(skills.endurance, skills.enduranceXp, amount);
  skills.endurance = r.level;
  skills.enduranceXp = r.xp;
  return r.leveled ? { text: `Endurance ${skills.endurance}` } : null;
}

export function trainStrength(skills: SkillState, amount: number): SkillNote | null {
  const r = bump(skills.strength, skills.strengthXp, amount);
  skills.strength = r.level;
  skills.strengthXp = r.xp;
  return r.leveled ? { text: `Strength ${skills.strength}` } : null;
}

export function trainAffinity(skills: SkillState, tag: KeywordId, amount: number): SkillNote | null {
  const r = bump(skills.affinity[tag], skills.affinityXp[tag], amount);
  skills.affinity[tag] = r.level;
  skills.affinityXp[tag] = r.xp;
  return r.leveled ? { text: `${tag} affinity ${skills.affinity[tag]}` } : null;
}

export function liftCapKg(skills: SkillState): number {
  return 16 + skills.strength * 6;
}

export function maxStamina(skills: SkillState): number {
  return 80 + skills.endurance * 20;
}

export function staminaRegen(skills: SkillState): number {
  return 16 + skills.endurance * 4;
}

export function sprintSpeed(skills: SkillState, armored: boolean): number {
  const base = 6.4 + skills.speed * 0.45;
  return armored ? base * 0.72 : base;
}

export function walkSpeed(skills: SkillState, armored: boolean): number {
  const base = 3.6 + skills.speed * 0.18;
  return armored ? base * 0.7 : base;
}

export function jumpSpeed(skills: SkillState, armored: boolean): number {
  const base = 6.2 + skills.strength * 0.28;
  return armored ? base * 0.78 : base;
}

export function swingImpulse(skills: SkillState, heavy: boolean): number {
  const base = 7 + skills.strength * 1.1;
  return heavy ? base * 1.45 : base * 0.85;
}

export function affinityList(skills: SkillState): string {
  return KEYWORD_IDS.map((id) => `${id[0]?.toUpperCase() ?? ""}${skills.affinity[id]}`).join(" ");
}
