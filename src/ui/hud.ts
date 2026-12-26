import { formatTags, type KeywordId } from "../keywords/registry";
import { ENEMY_RARITY_COLOR } from "../game/rarity";
import type { TaggedEntity } from "../entities/types";
import type { SkillState } from "../player/skills";
import { liftCapKg } from "../player/skills";
import { WAR_HALF, WAR_SIZE, warMapSnapshot } from "../world/overworld";
import type { BiomeId } from "../world/World";
import { BODY_PARTS, PART_MAX, partColor, type BodyState, type PlayerRace } from "../player/body";
import { paintSilhouette, silhouetteSvg } from "./silhouette";

const MAP_COLOR: Record<BiomeId, string> = {
  town: "#e0b15a",
  meadow: "#8fbf55",
  woods: "#3d6b42",
  forest: "#c45a28",
  crypt: "#8ec4e0",
  mire: "#6a8a3a",
  void: "#8a62d0",
};

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
}

export class Hud {
  readonly title = el<HTMLDivElement>("title-screen");
  readonly pause = el<HTMLDivElement>("pause-screen");
  readonly death = el<HTMLDivElement>("death-screen");
  readonly merchant = el<HTMLDivElement>("merchant-panel");
  readonly shrine = el<HTMLDivElement>("shrine-panel");
  readonly builder = el<HTMLDivElement>("builder-panel");
  readonly alchemy = el<HTMLDivElement>("alchemy-panel");
  readonly station = el<HTMLDivElement>("station-panel");
  readonly hud = el<HTMLDivElement>("hud");
  private readonly staFill = el<HTMLDivElement>("sta-fill");
  private readonly staText = el<HTMLSpanElement>("sta-text");
  private readonly biome = el<HTMLDivElement>("biome-chip");
  private readonly biomeBanner = el<HTMLDivElement>("biome-banner");
  private readonly biomeName = el<HTMLDivElement>("biome-name");
  private readonly bodyMap = el<HTMLDivElement>("body-map");
  private race: PlayerRace = "knight";
  private biomeFade = 0;
  private readonly compassNeedle = el<HTMLDivElement>("compass-needle");
  private readonly badge = el<HTMLDivElement>("controller-badge");
  private readonly weapon = el<HTMLDivElement>("weapon-name");
  private readonly armor = el<HTMLDivElement>("armor-name");
  private readonly held = el<HTMLDivElement>("held-name");
  private readonly belt = el<HTMLDivElement>("belt-name");
  private readonly inspector = el<HTMLDivElement>("keyword-inspector");
  private readonly inspName = el<HTMLDivElement>("insp-name");
  private readonly inspTags = el<HTMLDivElement>("insp-tags");
  private readonly inspMeta = el<HTMLDivElement>("insp-meta");
  private readonly prompt = el<HTMLDivElement>("prompt");
  private readonly notes = el<HTMLDivElement>("float-notes");
  private readonly worldMap = el<HTMLDivElement>("world-map");
  private readonly worldMapCanvas = el<HTMLCanvasElement>("world-map-canvas");
  private mapSeed = 0;
  private mapChunkX = 0;
  private mapChunkZ = 0;
  mapOpen = false;
  private readonly skSpeed = el<HTMLSpanElement>("sk-speed");
  private readonly skEnd = el<HTMLSpanElement>("sk-endurance");
  private readonly skStr = el<HTMLSpanElement>("sk-strength");
  private readonly skLift = el<HTMLSpanElement>("sk-lift");

  showHud(show: boolean): void {
    this.hud.classList.toggle("hidden", !show);
  }

  setTitleSeed(seed: number): void {
    el<HTMLSpanElement>("title-seed").textContent = String(seed);
  }

  setRace(race: PlayerRace): void {
    this.race = race;
    this.bodyMap.innerHTML = silhouetteSvg(race);
    this.bodyMap.dataset.race = race;
  }

  updateBody(body: BodyState, sta: number, maxSta: number): void {
    if (!this.bodyMap.querySelector("svg")) this.setRace(this.race);
    const colors = {} as Record<(typeof BODY_PARTS)[number], string>;
    for (const id of BODY_PARTS) colors[id] = partColor(Math.max(0, body[id]) / PART_MAX[id]);
    paintSilhouette(this.bodyMap, colors);
    this.staFill.style.width = `${Math.max(0, (sta / maxSta) * 100)}%`;
    this.staText.textContent = String(Math.round(sta));
  }

  setInjuryFx(concussed: boolean, vitalLow: boolean): void {
    const fx = document.getElementById("injury-fx");
    const canvas = document.getElementById("game-canvas");
    fx?.classList.toggle("concussed", concussed);
    fx?.classList.toggle("vital-low", vitalLow && !concussed);
    canvas?.classList.toggle("concussed", concussed);
  }

  tickBiome(dt: number): void {
    if (this.biomeFade <= 0) return;
    this.biomeFade = Math.max(0, this.biomeFade - dt);
    if (this.biomeFade <= 0) this.biomeBanner.classList.add("faded");
  }

  updateSkills(skills: SkillState, liftKg = liftCapKg(skills)): void {
    this.skSpeed.textContent = String(skills.speed);
    this.skEnd.textContent = String(skills.endurance);
    this.skStr.textContent = String(skills.strength);
    this.skLift.textContent = String(Math.round(liftKg));
  }

  setBiome(name: string): void {
    this.biome.textContent = name;
  }

  flashBiome(name: string): void {
    this.biome.textContent = name;
    this.biomeName.textContent = name;
    this.biomeBanner.classList.remove("faded");
    this.biomeFade = 2.1;
  }

  setCompass(homeAngle: number): void {
    this.compassNeedle.style.transform = `rotate(${homeAngle}rad)`;
  }

  toggleWorldMap(): void {
    this.mapOpen = !this.mapOpen;
    this.worldMap.classList.toggle("hidden", !this.mapOpen);
    if (this.mapOpen) this.paintMap(this.worldMapCanvas, 12);
  }

  drawWorldMap(seed: number, chunkX: number, chunkZ: number): void {
    this.mapSeed = seed;
    this.mapChunkX = chunkX;
    this.mapChunkZ = chunkZ;
    if (this.mapOpen) this.paintMap(this.worldMapCanvas, 12);
  }

  private paintMap(canvas: HTMLCanvasElement, cell: number): void {
    const snap = warMapSnapshot(this.mapSeed);
    const size = WAR_SIZE * cell;
    if (canvas.width !== size) {
      canvas.width = size;
      canvas.height = size;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    for (let i = 0; i < snap.biomes.length; i++) {
      const biome = snap.biomes[i]!;
      const x = (i % WAR_SIZE) * cell;
      const y = Math.floor(i / WAR_SIZE) * cell;
      ctx.fillStyle = MAP_COLOR[biome];
      ctx.fillRect(x, y, cell, cell);
    }
    const px = (this.mapChunkX + WAR_HALF) * cell + cell * 0.5;
    const py = (this.mapChunkZ + WAR_HALF) * cell + cell * 0.5;
    ctx.fillStyle = "#fff8e8";
    ctx.beginPath();
    ctx.arc(px, py, Math.max(2, cell * 0.38), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#1a1208";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  setGamepad(on: boolean): void {
    this.badge.classList.toggle("hidden", !on);
  }

  setWeaponTone(color: string): void {
    this.weapon.style.color = color;
  }

  setLoadout(weapon: string, armor: string, held: string, belt = ""): void {
    this.weapon.textContent = weapon;
    this.armor.textContent = armor;
    this.held.textContent = held;
    this.belt.textContent = belt;
  }

  inspect(entity: TaggedEntity | null): void {
    if (!entity) {
      this.inspector.classList.add("hidden");
      return;
    }
    this.inspector.classList.remove("hidden");
    this.inspName.textContent = entity.name;
    this.inspTags.innerHTML = entity.keywords
      .map((k: KeywordId) => `<span class="tag-pill">${k}</span>`)
      .join("");
    const rarity = entity.mesh.userData.enemyRarity ?? entity.mesh.userData.chestRarity;
    this.inspMeta.textContent = `${rarity ? `${String(rarity)} · ` : ""}${formatTags(entity.keywords)} · ${entity.massKg.toFixed(1)} kg · ${entity.kind}`;
    if (typeof rarity === "string" && rarity in { normal: 1, champion: 1, elite: 1, boss: 1 }) {
      this.inspName.style.color = ENEMY_RARITY_COLOR[rarity as keyof typeof ENEMY_RARITY_COLOR];
    } else {
      this.inspName.style.color = "";
    }
  }

  setPrompt(text: string | null): void {
    if (!text) {
      this.prompt.classList.add("hidden");
      return;
    }
    this.prompt.classList.remove("hidden");
    this.prompt.textContent = text;
  }

  note(text: string): void {
    const n = document.createElement("div");
    n.className = "float-note";
    n.textContent = text;
    this.notes.appendChild(n);
    window.setTimeout(() => n.remove(), 1400);
  }

  fillShop(
    buyId: string,
    sellId: string,
    gold: number,
    buyRows: { id: string; label: string }[],
    sellRows: { id: string; label: string }[],
    onBuy: (id: string) => void,
    onSell: (id: string) => void,
  ): void {
    el<HTMLParagraphElement>("merchant-gold").textContent = `Gold ${gold}`;
    const buy = el<HTMLDivElement>(buyId);
    const sell = el<HTMLDivElement>(sellId);
    buy.innerHTML = "";
    sell.innerHTML = "";
    for (const row of buyRows) {
      const div = document.createElement("div");
      div.className = "shop-row";
      div.innerHTML = `<span>${row.label}</span>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Buy";
      btn.addEventListener("click", () => onBuy(row.id));
      div.appendChild(btn);
      buy.appendChild(div);
    }
    for (const row of sellRows) {
      const div = document.createElement("div");
      div.className = "shop-row";
      div.innerHTML = `<span>${row.label}</span>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Sell";
      btn.addEventListener("click", () => onSell(row.id));
      div.appendChild(btn);
      sell.appendChild(div);
    }
  }

  fillShrine(
    pack: { id: string; label: string }[],
    stash: { id: string; label: string }[],
    onExtract: (id: string) => void,
    onWithdraw: (index: number) => void,
  ): void {
    const packEl = el<HTMLDivElement>("shrine-pack");
    const stashEl = el<HTMLDivElement>("shrine-stash");
    packEl.innerHTML = "";
    stashEl.innerHTML = "";
    if (pack.length === 0) packEl.innerHTML = `<p class="muted">Pack is empty.</p>`;
    if (stash.length === 0) stashEl.innerHTML = `<p class="muted">Stash is empty.</p>`;
    for (const row of pack) {
      const div = document.createElement("div");
      div.className = "shop-row";
      div.innerHTML = `<span>${row.label}</span>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Extract";
      btn.addEventListener("click", () => onExtract(row.id));
      div.appendChild(btn);
      packEl.appendChild(div);
    }
    const slots = document.getElementById("shrine-slots");
    if (slots) slots.textContent = `Chapel Vault holds chosen loot across death and New Run.`;
    stash.forEach((row, i) => {
      const div = document.createElement("div");
      div.className = "shop-row";
      div.innerHTML = `<span>${row.label}</span>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Take";
      btn.addEventListener("click", () => onWithdraw(i));
      div.appendChild(btn);
      stashEl.appendChild(div);
    });
  }

  fillBuilder(
    gold: number,
    def: number,
    rows: { id: string; title: string; detail: string; action: string; disabled: boolean }[],
    onBuy: (id: string) => void,
  ): void {
    el<HTMLParagraphElement>("builder-gold").textContent = `Gold ${gold}`;
    el<HTMLParagraphElement>("builder-def").textContent = `Settlement DEF ${def} · upgrades persist and change the village.`;
    const root = el<HTMLDivElement>("builder-upgrades");
    root.innerHTML = "";
    for (const row of rows) {
      const div = document.createElement("div");
      div.className = "upgrade-row";
      div.innerHTML = `<h3>${row.title}</h3><p>${row.detail}</p>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = row.action;
      btn.disabled = row.disabled;
      btn.addEventListener("click", () => onBuy(row.id));
      div.appendChild(btn);
      root.appendChild(div);
    }
  }

  fillStation(
    title: string,
    tierLine: string,
    pouch: { label: string }[],
    recipes: { id: string; label: string; disabled: boolean }[],
    upgrade: { label: string; action: string; disabled: boolean } | null,
    onCraft: (id: string) => void,
    onUpgrade: () => void,
  ): void {
    el<HTMLHeadingElement>("station-title").textContent = title;
    el<HTMLParagraphElement>("station-tier").textContent = tierLine;
    const pouchRoot = el<HTMLDivElement>("station-pouch");
    const recipeRoot = el<HTMLDivElement>("station-recipes");
    const upgradeRoot = el<HTMLDivElement>("station-upgrade");
    pouchRoot.innerHTML = "";
    recipeRoot.innerHTML = "";
    upgradeRoot.innerHTML = "";
    if (pouch.length === 0) pouchRoot.innerHTML = `<p class="muted">Pouch is empty. Harvest biome nodes with E, a swing, or a thrown rock.</p>`;
    for (const row of pouch) {
      const div = document.createElement("div");
      div.className = "shop-row";
      div.innerHTML = `<span>${row.label}</span>`;
      pouchRoot.appendChild(div);
    }
    for (const row of recipes) {
      const div = document.createElement("div");
      div.className = "shop-row";
      div.innerHTML = `<span>${row.label}</span>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Craft";
      btn.disabled = row.disabled;
      btn.addEventListener("click", () => onCraft(row.id));
      div.appendChild(btn);
      recipeRoot.appendChild(div);
    }
    if (upgrade) {
      const div = document.createElement("div");
      div.className = "upgrade-row";
      div.innerHTML = `<h3>Next tier</h3><p>${upgrade.label}</p>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = upgrade.action;
      btn.disabled = upgrade.disabled;
      btn.addEventListener("click", () => onUpgrade());
      div.appendChild(btn);
      upgradeRoot.appendChild(div);
    }
  }

  fillAlchemy(gold: number, rows: { id: string; label: string }[], onBuy: (id: string) => void): void {
    el<HTMLParagraphElement>("alchemy-gold").textContent = `Gold ${gold}`;
    const root = el<HTMLDivElement>("alchemy-buy");
    root.innerHTML = "";
    for (const row of rows) {
      const div = document.createElement("div");
      div.className = "shop-row";
      div.innerHTML = `<span>${row.label}</span>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Buy";
      btn.addEventListener("click", () => onBuy(row.id));
      div.appendChild(btn);
      root.appendChild(div);
    }
  }
}
