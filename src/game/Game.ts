import * as THREE from "three";
import * as CANNON from "cannon-es";
import { GameRenderer } from "../render/Renderer";
import { CameraRig } from "../camera/CameraRig";
import { Input, type InputFrame } from "../input/Input";
import { bodyMeta, PhysicsWorld } from "../physics/PhysicsWorld";
import { depenetratePlayer, findClearPosition, playerOverlapsSolid } from "../physics/characterCollision";
import { createTextures, type TextureSet } from "../render/textures";
import { enemyBodyHeight, makePlayer } from "../render/meshes";
import { setCharacterHands } from "./modelLoader";
import { Rng, randomSeed } from "../world/rng";
import { WorldBuilder, syncEntityMesh, type BiomeId, type WorldState } from "../world/World";
import { ChunkStreamer } from "../world/ChunkStreamer";
import { biomeAt, biomeLabel, chunkCoord, dangerTier, findBiomeChunk, warMapSnapshot } from "../world/overworld";
import {
  armBlackCount,
  attackPenalty,
  createBody,
  healBody,
  hurtBody,
  isVitalDown,
  jumpPenalty,
  legBlackCount,
  liftPenalty,
  movePenalty,
  swingSpeedPenalty,
  throwPenalty,
  totalHp,
  vitalRatio,
  zoneMultiplier,
  type BodyPartId,
  type BodyState,
  type PlayerRace,
} from "../player/body";
import { Hud } from "../ui/hud";
import { GameAudio } from "../audio/Audio";
import {
  createSkills,
  jumpSpeed,
  liftCapKg,
  maxStamina,
  sprintSpeed,
  staminaRegen,
  trainAffinity,
  trainEndurance,
  trainSpeed,
  trainStrength,
  walkSpeed,
  swingImpulse,
  type SkillState,
} from "../player/skills";
import { itemById, type BodyPart, type TaggedEntity } from "../entities/types";
import { damageMultiplier, findCombo, formatTags, KEYWORDS, type KeywordId } from "../keywords/registry";
import {
  enemyRarityDamage,
  legendaryPrefix,
  pickWeaponId,
  rarityDamageScale,
  rarityKnockScale,
  bonusWeaponRolls,
  lootProfile,
  rollWeaponRarityFor,
  weaponDropChance,
  WEAPON_RARITY_COLOR,
  type EnemyRarity,
} from "./rarity";
import { makeWeaponModel } from "../render/m4meshes";
import { loadGold, loadStash, saveGold, saveStash, stashItemFromId, type StashItem } from "../persist/stash";
import {
  forgeDamageBonus,
  loadSettlement,
  saveSettlement,
  settlementDef,
  shopDiscount,
  stashCapacity,
  upgradeCost,
  type SettlementState,
  type UpgradeId,
} from "../persist/settlement";
import { applySettlementVisuals, VILLAGE } from "../render/settlement";
import { makeAlchemyStation, setOreShellStage } from "../render/resources";
import {
  EDIBLE,
  RECIPES,
  STATION_COSTS,
  addPouch,
  canAfford,
  isPouchItem,
  loadAlchemy,
  needsLabel,
  saveAlchemy,
  takePouch,
  type AlchemySave,
} from "./resources";
import { BODY_PARTS, PART_MAX } from "../player/body";

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  float?: boolean;
  bounce?: boolean;
  fade?: boolean;
  maxLife?: number;
  spin?: THREE.Vector3;
}

interface Frostbolt {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  damageScale: number;
}

export class Game {
  private readonly renderer: GameRenderer;
  private readonly cameraRig: CameraRig;
  private readonly input: Input;
  private readonly physics = new PhysicsWorld();
  private readonly hud = new Hud();
  private readonly audio = new GameAudio();
  private textures: TextureSet;
  private worldBuilder: WorldBuilder;
  private world: WorldState | null = null;
  private streamer: ChunkStreamer | null = null;
  private playerBody: CANNON.Body | null = null;
  private playerMesh: THREE.Group | null = null;
  private seed = randomSeed();
  private paused = false;
  private dead = false;
  private started = false;
  private lastT = 0;
  private body: BodyState = createBody();
  private hp = 100;
  private race: PlayerRace = "knight";
  private stamina = 100;
  private skills: SkillState = createSkills();
  private gold = loadGold();
  private pack: string[] = [];
  private stash: StashItem[] = loadStash();
  private settlement: SettlementState = loadSettlement();
  private alchemy: AlchemySave = loadAlchemy();
  private brawnT = 0;
  private wardT = 0;
  private oilT = 0;
  private vitalityT = 0;
  private weaponId = "light-blade";
  private ownedWeapons = ["light-blade", "heavy-mace"];
  private playerSlowT = 0;
  private concussionT = 0;
  private playerPoisonT = 0;
  private chestLidT = new Map<string, number>();
  private armored = false;
  private held: TaggedEntity | null = null;
  private readonly heldGrace = new Map<CANNON.Body, number>();
  private stuck = false;
  private stuckT = 0;
  private stuckWindowT = 0;
  private stuckWindowDist = 0;
  private lastMoveX = 0;
  private lastMoveZ = 7.5;
  private blockSwap = false;
  private attackCd = 0;
  private dodgeCd = 0;
  private hitstop = 0;
  private invuln = 0;
  private footT = 0;
  private coyoteT = 0;
  private jumpBuf = 0;
  private wasGrounded = true;
  private landSquash = 0;
  private throwWind = 0;
  private readonly propSpeed = new Map<CANNON.Body, number>();
  private sprintAcc = 0;
  private staminaWasLow = false;
  private uiOpen: "none" | "merchant" | "shrine" | "builder" | "alchemy" | "station" | "pause" | "death" = "none";
  private particles: Particle[] = [];
  private frostbolts: Frostbolt[] = [];
  private lookTarget: TaggedEntity | null = null;
  private slashT = 0;
  private shotLock = false;
  private shotName = "";
  private shotFill: THREE.PointLight | null = null;
  private readonly tmp = new THREE.Vector3();
  private readonly playerPos = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new GameRenderer(canvas);
    this.cameraRig = new CameraRig(window.innerWidth / window.innerHeight);
    this.input = new Input(canvas);
    this.textures = createTextures(new Rng(this.seed));
    this.renderer.attachSky(this.textures);
    this.worldBuilder = new WorldBuilder(this.renderer.scene, this.physics, this.textures);
    this.hud.setTitleSeed(this.seed);
    this.bindUi(canvas);
    this.rebuildWorld();
    this.exposeDebug();
    window.addEventListener("resize", () => this.cameraRig.setAspect(window.innerWidth / window.innerHeight));
  }

  startLoop(): void {
    this.lastT = performance.now();
    const tick = (t: number) => {
      const raw = (t - this.lastT) / 1000;
      const dt = Number.isFinite(raw) ? Math.min(0.05, Math.max(0, raw)) : 0;
      this.lastT = t;
      try {
        this.frame(dt);
      } catch (err) {
        console.error("Levels frame failed", err);
        this.recoverFromFault();
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  private bindUi(canvas: HTMLCanvasElement): void {
    const start = document.getElementById("btn-start");
    start?.addEventListener("click", () => void this.beginPlay());
    document.getElementById("btn-resume")?.addEventListener("click", () => this.setPaused(false));
    document.getElementById("btn-unstuck")?.addEventListener("click", () => this.unstuckPlayer());
    document.getElementById("btn-return-town")?.addEventListener("click", () => this.returnToTown());
    document.getElementById("btn-new-run")?.addEventListener("click", () => this.newRun());
    document.getElementById("btn-roll-seed")?.addEventListener("click", () => this.rollTitleSeed());
    for (const race of ["knight", "goblin", "elf"] as const) {
      document.getElementById(`btn-race-${race}`)?.addEventListener("click", () => this.setRace(race));
    }
    document.getElementById("btn-res-toggle")?.addEventListener("click", () => this.renderer.toggleCrisp());
    document.getElementById("btn-close-merchant")?.addEventListener("click", () => this.closeUi());
    document.getElementById("btn-close-shrine")?.addEventListener("click", () => this.closeUi());
    document.getElementById("btn-close-builder")?.addEventListener("click", () => this.closeUi());
    document.getElementById("btn-close-alchemy")?.addEventListener("click", () => this.closeUi());
    document.getElementById("btn-close-station")?.addEventListener("click", () => this.closeUi());
    document.getElementById("btn-respawn")?.addEventListener("click", () => this.respawn());
    canvas.addEventListener("click", () => {
      if (this.started && this.uiOpen === "none" && !this.paused && !this.dead) this.input.requestLock();
    });
    window.addEventListener(
      "wheel",
      (event) => {
        if (!this.started || this.dead) return;
        const node = event.target instanceof Element ? event.target : null;
        if (node?.closest(".panel.wide, .panel-overlay, #pause-screen, #title-screen")) return;
        event.preventDefault();
        this.cameraRig.zoomBy(event.deltaY);
      },
      { passive: false },
    );
  }

  private async beginPlay(): Promise<void> {
    await this.audio.unlock();
    this.started = true;
    this.hud.title.classList.add("hidden");
    this.hud.setRace(this.race);
    this.hud.showHud(true);
    this.input.requestLock();
  }

  private rebuildWorld(): void {
    this.streamer?.disposeAll();
    this.streamer = null;
    if (this.world) this.worldBuilder.dispose(this.world);
    if (this.playerBody) this.physics.remove(this.playerBody);
    if (this.playerMesh) this.renderer.scene.remove(this.playerMesh);
    for (const bolt of this.frostbolts) this.renderer.scene.remove(bolt.mesh);
    this.frostbolts = [];
    this.textures = createTextures(new Rng(this.seed));
    this.renderer.attachSky(this.textures);
    this.worldBuilder = new WorldBuilder(this.renderer.scene, this.physics, this.textures);
    this.settlement = loadSettlement();
    this.world = this.worldBuilder.build(this.seed);
    this.streamer = new ChunkStreamer(this.worldBuilder, this.world, this.physics, this.textures);
    this.streamer.update(this.world.spawn.x, this.world.spawn.z, null);
    this.streamer.flush();
    this.playerBody = this.physics.addPlayer(this.world.spawn.x, this.world.spawn.y, this.world.spawn.z);
    this.playerMesh = makePlayer(this.textures, this.armored);
    this.renderer.scene.add(this.playerMesh);
    this.syncOverworld(1);
    this.renderer.compileScene(this.cameraRig.camera);
    this.renderer.render(this.cameraRig.camera);
    this.streamer.hideWarmup();
    this.held = null;
    this.heldGrace.clear();
    this.stuck = false;
    this.stuckT = 0;
    this.body = createBody();
    this.concussionT = 0;
    this.hp = totalHp(this.body);
    this.hud.setRace(this.race);
    this.stamina = maxStamina(this.skills);
    this.dead = false;
  }

  private setRace(race: PlayerRace): void {
    this.race = race;
    this.hud.setRace(race);
    for (const id of ["knight", "goblin", "elf"] as const) {
      document.getElementById(`btn-race-${id}`)?.classList.toggle("active", id === race);
    }
  }

  private rollTitleSeed(): void {
    this.seed = randomSeed();
    this.hud.setTitleSeed(this.seed);
    this.rebuildWorld();
  }

  private returnToTown(): void {
    if (!this.playerBody || !this.world) return;
    this.playerBody.position.set(this.world.spawn.x, 1.1, this.world.spawn.z);
    this.playerBody.velocity.set(0, 0, 0);
    this.playerPos.copy(this.world.spawn);
    this.cameraRig.snapTo(this.playerPos);
    this.streamer?.update(this.world.spawn.x, this.world.spawn.z, this.held?.id ?? null);
    this.streamer?.flush();
    this.syncOverworld(1);
    this.setPaused(false);
    this.hud.note("Returned to Home Base");
  }

  private newRun(): void {
    this.seed = randomSeed();
    this.hud.setTitleSeed(this.seed);
    this.pack = [];
    this.settlement = loadSettlement();
    this.gold = Math.max(loadGold(), 40 + this.settlement.vault * 8);
    saveGold(this.gold);
    this.alchemy = loadAlchemy();
    this.skills = createSkills();
    this.rebuildWorld();
    this.setPaused(false);
    this.hud.note(`New seed ${this.seed}`);
  }

  private respawn(): void {
    this.pack = [];
    this.alchemy = loadAlchemy();
    this.rebuildWorld();
    this.dead = false;
    this.hud.death.classList.add("hidden");
    this.uiOpen = "none";
    this.hud.showHud(true);
    this.input.requestLock();
  }

  private setPaused(p: boolean): void {
    this.paused = p;
    this.uiOpen = p ? "pause" : "none";
    this.hud.pause.classList.toggle("hidden", !p);
    const seedEl = document.getElementById("pause-seed");
    if (seedEl) seedEl.textContent = `Seed ${this.seed}`;
    if (p) document.exitPointerLock();
    else if (this.started) this.input.requestLock();
  }

  private closeUi(): void {
    this.hud.merchant.classList.add("hidden");
    this.hud.shrine.classList.add("hidden");
    this.hud.builder.classList.add("hidden");
    this.hud.alchemy.classList.add("hidden");
    this.hud.station.classList.add("hidden");
    this.uiOpen = "none";
    if (this.started && !this.paused && !this.dead) this.input.requestLock();
  }

  private lookFor(biome: BiomeId) {
    if (biome === "town") {
      return { fogColor: 0x1c1824, fogDensity: 0.012, ambient: 0.78, bg: 0x100e18, moon: 1.35, moonColor: 0xffe0c0, rim: 0.5, rimColor: 0xffc090, hemi: 1.12, hemiSky: 0xffd2b0, hemiGround: 0x3a3024, ambientColor: 0x7a6a58, sky: true };
    }
    if (biome === "meadow") {
      return { fogColor: 0x8aaa70, fogDensity: 0.008, ambient: 0.98, bg: 0x1c2814, moon: 1.7, moonColor: 0xfff0c8, rim: 0.42, rimColor: 0xd8e8a0, hemi: 1.28, hemiSky: 0xd8ecc0, hemiGround: 0x4a6230, ambientColor: 0x8aaa68, sky: true };
    }
    if (biome === "woods") {
      return { fogColor: 0x243828, fogDensity: 0.016, ambient: 0.74, bg: 0x10180e, moon: 1.28, moonColor: 0xe4f4d0, rim: 0.46, rimColor: 0xa8dc88, hemi: 1.08, hemiSky: 0xc4e0b0, hemiGround: 0x243820, ambientColor: 0x5a7a52, sky: true };
    }
    if (biome === "crypt") {
      return { fogColor: 0x163044, fogDensity: 0.016, ambient: 0.9, bg: 0x101c28, moon: 1.15, moonColor: 0xc8e4ff, rim: 0.42, rimColor: 0x9fd8ff, hemi: 1.15, hemiSky: 0xb4d4ee, hemiGround: 0x243848, ambientColor: 0x7a9ab8, sky: true };
    }
    if (biome === "mire") {
      return { fogColor: 0x0c1810, fogDensity: 0.026, ambient: 0.78, bg: 0x07110c, moon: 0.82, moonColor: 0xc8e0b0, rim: 0.34, rimColor: 0x6dcc7a, hemi: 0.88, hemiSky: 0x6dcc7a, hemiGround: 0x1a2818, ambientColor: 0x3d6a48, sky: true };
    }
    if (biome === "void") {
      return { fogColor: 0x12081c, fogDensity: 0.022, ambient: 0.74, bg: 0x0a0714, moon: 0.95, moonColor: 0xd0c4ff, rim: 0.48, rimColor: 0x9a6cff, hemi: 0.92, hemiSky: 0xb9a0ff, hemiGround: 0x1a1028, ambientColor: 0x6a58a0, sky: true };
    }
    return { fogColor: 0x4a2018, fogDensity: 0.014, ambient: 0.62, bg: 0x1a0c0c, moon: 1.45, moonColor: 0xffc090, rim: 0.7, rimColor: 0xff8a4a, hemi: 1.12, hemiSky: 0xffb080, hemiGround: 0x3a2018, ambientColor: 0x8a5840, sky: true };
  }

  private syncOverworld(dt: number): void {
    if (!this.world || !this.playerBody) return;
    const biome = biomeAt(this.world.seed, this.playerBody.position.x, this.playerBody.position.z);
    if (biome !== this.world.biome) {
      this.world.biome = biome;
      this.hud.flashBiome(biomeLabel(biome));
      this.audio.setFireLevel(biome === "forest" ? 1 : biome === "crypt" ? 0.15 : biome === "mire" ? 0.2 : biome === "void" ? 0.05 : 0.08);
    }
    this.physics.setIce(biome === "crypt");
    this.physics.recenterGround(this.playerBody.position.x, this.playerBody.position.z);
    this.world.forestGround.position.set(0, 0, 0);
    this.world.forestGround.scale.set(1, 1, 1);
    this.world.forestGround.frustumCulled = false;
    this.world.forestGround.visible = biome === "town";
    this.streamer?.update(this.playerBody.position.x, this.playerBody.position.z, this.held?.id ?? null);
    const look = this.lookFor(biome);
    if (dt >= 0.99) this.renderer.setBiomeLook(look);
    else this.renderer.lerpBiomeLook(look, 1 - Math.exp(-dt * 1.6));
    this.renderer.setAtmosphere(biome, this.playerBody.position.x, this.playerBody.position.y, this.playerBody.position.z, dt, dt >= 0.99 ? 1 : 1 - Math.exp(-dt * 1.6));
  }

  private inPlay(ent: TaggedEntity): boolean {
    if (!this.playerBody) return false;
    const pos = ent.body?.position ?? ent.mesh.position;
    return Math.hypot(pos.x - this.playerBody.position.x, pos.z - this.playerBody.position.z) < 72;
  }

  private frame(dt: number): void {
    const input = this.input.consume();
    this.hud.setGamepad(input.gamepadConnected);

    if (!this.started) {
      this.idleCamera(dt);
      if (this.streamer && this.world) {
        const p = this.playerBody?.position ?? this.world.spawn;
        this.streamer.update(p.x, p.z, null);
      }
      this.renderer.render(this.cameraRig.camera);
      return;
    }

    const panelOpen = this.uiOpen === "merchant" || this.uiOpen === "shrine" || this.uiOpen === "builder" || this.uiOpen === "alchemy" || this.uiOpen === "station";
    if (input.pausePressed && !this.dead) {
      if (panelOpen) this.closeUi();
      else this.setPaused(!this.paused);
    }
    if (input.cancelPressed && !this.dead) {
      if (panelOpen) this.closeUi();
      else if (this.paused) this.setPaused(false);
    }
    this.blockSwap = false;
    if (input.mapPressed && !this.dead) this.hud.toggleWorldMap();
    if (input.unstuckPressed && !this.dead) {
      this.unstuckPlayer();
      this.blockSwap = true;
    } else if ((this.paused || this.stuck) && input.swapWeapon && !this.dead) {
      this.unstuckPlayer();
      this.blockSwap = true;
    }

    const blockedUi = this.uiOpen === "merchant" || this.uiOpen === "shrine" || this.uiOpen === "builder" || this.uiOpen === "alchemy" || this.uiOpen === "station";
    if (this.paused || this.dead || blockedUi || this.shotLock) {
      this.updateHeld();
      this.syncVisuals(dt);
      this.renderer.render(this.cameraRig.camera);
      return;
    }

    if (this.hitstop > 0) {
      this.hitstop -= dt;
      this.syncVisuals(dt);
      this.renderer.render(this.cameraRig.camera);
      return;
    }

    this.cameraRig.addLook(input.lookX, input.lookY);
    if (this.playerBody) this.physics.recenterGround(this.playerBody.position.x, this.playerBody.position.z);
    this.updatePlayer(input, dt);
    this.updateHeld();
    this.updateCombat(input, dt);
    if (!this.shotLock) this.updateEnemies(dt);
    this.updateFrostbolts(dt);
    this.physics.step(dt);
    this.resolvePlayerCollision();
    this.restoreHeldGrace();
    this.updatePropFeel();
    this.recoverPlayer(dt, input);
    this.checkThrows();
    this.checkIceProps();
    this.syncOverworld(dt);
    this.hud.tickBiome(dt);
    this.pickupLoot();
    this.updateInteract(input);
    this.updateSkillsTick(input, dt);
    this.syncVisuals(dt);
    this.updateHud();
    this.renderer.render(this.cameraRig.camera);
  }

  private idleCamera(dt: number): void {
    this.playerPos.set(0, 1.1, 8);
    this.cameraRig.yaw += dt * 0.08;
    this.cameraRig.update(this.playerPos, dt);
    this.flicker(dt);
  }

  private updatePlayer(input: InputFrame, dt: number): void {
    if (!this.playerBody || !this.playerMesh || !this.world) return;
    this.playerBody.wakeUp();
    const grounded = this.isGrounded();
    const ice = this.world.biome === "crypt";
    const speed = Math.max(
      1.15,
      (input.sprint && this.stamina > 1 ? sprintSpeed(this.skills, this.armored) : walkSpeed(this.skills, this.armored)) *
        movePenalty(this.body) *
        (this.playerSlowT > 0 ? 0.72 : 1),
    );
    const forward = this.cameraRig.forwardFlat();
    const right = this.cameraRig.rightFlat();
    const wishX = right.x * input.moveX + forward.x * -input.moveZ;
    const wishZ = right.z * input.moveX + forward.z * -input.moveZ;
    const wishLen = Math.hypot(wishX, wishZ);

    if (wishLen > 0.05) {
      const nx = wishX / wishLen;
      const nz = wishZ / wishLen;
      const accel = ice ? 11 : 34;
      this.playerBody.velocity.x += (nx * speed - this.playerBody.velocity.x) * Math.min(1, accel * dt);
      this.playerBody.velocity.z += (nz * speed - this.playerBody.velocity.z) * Math.min(1, accel * dt);
      this.playerMesh.rotation.y = Math.atan2(nx, nz);
      this.footT += dt * (input.sprint ? 2.4 : 1.6);
      if (this.footT > 0.38) {
        this.footT = 0;
        this.audio.footstep(ice ? "ice" : "dirt", this.armored ? 1.4 : 1);
      }
      if (input.sprint && this.stamina > 1) {
        this.stamina = Math.max(0, this.stamina - 18 * dt);
        this.sprintAcc += dt;
      }
    } else if (!ice) {
      this.playerBody.velocity.x *= Math.max(0, 1 - 18 * dt);
      this.playerBody.velocity.z *= Math.max(0, 1 - 18 * dt);
    }

    if (grounded) this.coyoteT = 0.1;
    else this.coyoteT = Math.max(0, this.coyoteT - dt);
    if (input.jumpPressed) this.jumpBuf = 0.1;
    else this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    if (this.jumpBuf > 0 && this.coyoteT > 0 && this.stamina > 8) {
      this.playerBody.velocity.y = jumpSpeed(this.skills, this.armored) * jumpPenalty(this.body);
      this.stamina -= 8;
      this.jumpBuf = 0;
      this.coyoteT = 0;
    }
    if (!this.wasGrounded && grounded && this.playerBody.velocity.y <= 0.4) {
      this.landSquash = 0.16;
      this.audio.footstep(ice ? "ice" : "dirt", this.armored ? 1.6 : 1.15);
      this.spawnDust(this.playerBody.position.x, 0.08, this.playerBody.position.z, 0.7);
    }
    this.wasGrounded = grounded;

    this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    if (input.dodgePressed && this.dodgeCd <= 0 && this.stamina > 12) {
      const dirX = wishLen > 0.05 ? wishX / wishLen : forward.x;
      const dirZ = wishLen > 0.05 ? wishZ / wishLen : forward.z;
      this.playerBody.velocity.x = dirX * (11 + this.skills.speed * 0.4);
      this.playerBody.velocity.z = dirZ * (11 + this.skills.speed * 0.4);
      this.stamina -= 12;
      this.dodgeCd = 0.55;
      this.invuln = 0.28;
    }

    if (input.weapon1) this.equipWeapon("light-blade");
    if (input.weapon2) this.equipWeapon("heavy-mace");
    if (input.quickEat) this.usePouchItem("eat");
    if (input.quickBrew) this.usePouchItem("brew");
    if (input.swapWeapon && !this.stuck && !this.blockSwap) this.cycleWeapon();
    if (input.armorPressed) this.toggleArmor();

    const maxSta = maxStamina(this.skills);
    if (this.stamina <= maxSta * 0.1) this.staminaWasLow = true;
    if (!input.sprint) {
      this.stamina = Math.min(maxSta, this.stamina + staminaRegen(this.skills) * dt);
    }
    if (this.staminaWasLow && this.stamina >= maxSta * 0.95) {
      this.staminaWasLow = false;
      const note = trainEndurance(this.skills, 10);
      if (note) this.levelNote(note.text);
    }

    this.invuln = Math.max(0, this.invuln - dt);
    this.attackCd = Math.max(0, this.attackCd - dt);

    if (this.playerBody.position.y < -8) {
      this.playerBody.position.set(this.world.spawn.x, this.world.spawn.y, this.world.spawn.z);
      this.playerBody.velocity.set(0, 0, 0);
    }
    this.playerSlowT = Math.max(0, this.playerSlowT - dt);
    this.concussionT = Math.max(0, this.concussionT - dt);
    this.brawnT = Math.max(0, this.brawnT - dt);
    this.wardT = Math.max(0, this.wardT - dt);
    this.oilT = Math.max(0, this.oilT - dt);
    this.vitalityT = Math.max(0, this.vitalityT - dt);
    if (this.playerPoisonT > 0) {
      this.playerPoisonT -= dt;
      this.hurtPlayer(2.2 * dt, ["torso"]);
    }
    if (this.world.biome === "town" && !this.dead) {
      healBody(this.body, 5 * dt);
      this.hp = totalHp(this.body);
    }
    if (this.playerSlowT > 0) {
      this.playerBody.velocity.x *= 0.92;
      this.playerBody.velocity.z *= 0.92;
    }
  }

  private toggleArmor(): void {
    this.armored = !this.armored;
    if (!this.playerMesh) return;
    const pos = this.playerMesh.position.clone();
    const rot = this.playerMesh.rotation.y;
    this.renderer.scene.remove(this.playerMesh);
    this.playerMesh = makePlayer(this.textures, this.armored);
    this.playerMesh.position.copy(pos);
    this.playerMesh.rotation.y = rot;
    this.renderer.scene.add(this.playerMesh);
    this.hud.note(this.armored ? "Heavy Plates" : "Light Tunic");
    if (this.armored) {
      const note = trainStrength(this.skills, 4);
      if (note) this.levelNote(note.text);
    }
  }

  private collisionSkip(): { held: CANNON.Body | null; ignore: Set<CANNON.Body> } {
    const ignore = new Set<CANNON.Body>();
    const now = performance.now();
    for (const [body, until] of this.heldGrace) {
      if (now < until) ignore.add(body);
    }
    if (this.held?.body) ignore.add(this.held.body);
    return { held: this.held?.body ?? null, ignore };
  }

  private resolvePlayerCollision(): void {
    if (!this.playerBody) return;
    depenetratePlayer(this.playerBody, this.physics.world.bodies, this.collisionSkip());
  }

  private restoreHeldGrace(): void {
    const now = performance.now();
    for (const [body, until] of this.heldGrace) {
      if (now < until) continue;
      this.physics.setHeldCollision(body, false);
      this.heldGrace.delete(body);
    }
  }

  private safeSpots(): Array<{ x: number; z: number }> {
    const px = this.playerBody?.position.x ?? 0;
    const pz = this.playerBody?.position.z ?? 0;
    return [
      { x: px, z: pz },
      { x: px + 1.6, z: pz },
      { x: px - 1.6, z: pz },
      { x: px, z: pz + 1.6 },
      { x: px, z: pz - 1.6 },
      { x: 0, z: 7.5 },
      { x: 0, z: 2.0 },
      { x: 0, z: 7.5 },
      { x: 0, z: -6.2 },
      { x: 0, z: 0 },
    ];
  }

  private nudgePlayerClear(): void {
    if (!this.playerBody) return;
    this.resolvePlayerCollision();
    if (!playerOverlapsSolid(this.playerBody, this.physics.world.bodies, this.collisionSkip(), 0.02)) return;
    const clear = findClearPosition(this.playerBody, this.physics.world.bodies, this.collisionSkip(), this.safeSpots());
    if (!clear) return;
    this.playerBody.position.x = clear.x;
    this.playerBody.position.z = clear.z;
    this.playerBody.velocity.set(0, 0, 0);
  }

  private dropHeldClear(): void {
    if (!this.held?.body || !this.playerBody) {
      this.held = null;
      return;
    }
    const body = this.held.body;
    const side = this.cameraRig.rightFlat();
    body.type = CANNON.Body.DYNAMIC;
    body.wakeUp();
    body.position.set(this.playerBody.position.x + side.x * 2.1, 0.7, this.playerBody.position.z + side.z * 2.1);
    body.velocity.set(0, 0, 0);
    body.angularVelocity.set(0, 0, 0);
    this.physics.setHeldCollision(body, false);
    this.heldGrace.delete(body);
    this.held.held = false;
    this.held = null;
    if (this.playerMesh) setCharacterHands(this.playerMesh, "lantern", "weapon");
  }

  private spotIsClear(x: number, z: number): boolean {
    if (!this.playerBody) return false;
    const ox = this.playerBody.position.x;
    const oz = this.playerBody.position.z;
    this.playerBody.position.x = x;
    this.playerBody.position.z = z;
    const clear = !playerOverlapsSolid(this.playerBody, this.physics.world.bodies, this.collisionSkip(), 0.02);
    this.playerBody.position.x = ox;
    this.playerBody.position.z = oz;
    return clear;
  }

  private unstuckPlayer(): void {
    if (!this.playerBody || !this.world) return;
    this.dropHeldClear();
    if (this.uiOpen === "merchant" || this.uiOpen === "shrine" || this.uiOpen === "builder" || this.uiOpen === "alchemy") {
      this.closeUi();
    }
    if (this.paused) this.setPaused(false);

    if (!Number.isFinite(this.cameraRig.yaw)) this.cameraRig.yaw = 0;
    if (!Number.isFinite(this.cameraRig.pitch)) this.cameraRig.pitch = 0.12;

    const open = { x: this.playerBody.position.x, z: this.playerBody.position.z };
    let dest = open;
    if (!this.spotIsClear(open.x, open.z)) {
      const spots = this.safeSpots();
      dest = spots.find((spot) => this.spotIsClear(spot.x, spot.z)) ?? { x: this.world.spawn.x, z: this.world.spawn.z };
    }

    this.playerBody.position.set(dest.x, 1.1, dest.z);
    this.playerBody.velocity.set(0, 0, 0);
    this.playerBody.angularVelocity.set(0, 0, 0);
    this.playerBody.force.set(0, 0, 0);
    this.playerBody.torque.set(0, 0, 0);
    this.stuck = false;
    this.stuckT = 0;
    this.stuckWindowT = 0;
    this.stuckWindowDist = 0;
    this.lastMoveX = dest.x;
    this.lastMoveZ = dest.z;
    this.hitstop = 0;
    this.attackCd = 0;
    this.dodgeCd = 0;
    this.invuln = Math.max(this.invuln, 0.2);
    this.playerPos.set(dest.x, 1.1, dest.z);
    this.cameraRig.snapTo(this.playerPos);
    this.hud.note("Unstuck");
    if (this.started && !this.dead) this.input.requestLock();
  }

  private recoverFromFault(): void {
    if (!this.playerBody || !this.world) return;
    this.unstuckPlayer();
  }

  private recoverPlayer(dt: number, input: InputFrame): void {
    if (!this.playerBody || !this.world) return;
    const p = this.playerBody.position;
    const v = this.playerBody.velocity;
    const bad =
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      !Number.isFinite(p.z) ||
      !Number.isFinite(v.x) ||
      !Number.isFinite(v.y) ||
      !Number.isFinite(v.z) ||
      !Number.isFinite(this.cameraRig.yaw) ||
      !Number.isFinite(this.cameraRig.pitch);
    if (bad || p.y < -8) {
      this.unstuckPlayer();
      return;
    }
    this.resolvePlayerCollision();
    const overlapping = playerOverlapsSolid(this.playerBody, this.physics.world.bodies, this.collisionSkip(), 0.08);
    const moved = Math.hypot(p.x - this.lastMoveX, p.z - this.lastMoveZ);
    const trying = Math.hypot(input.moveX, input.moveZ) > 0.2;
    this.stuckWindowT += dt;
    this.stuckWindowDist += Number.isFinite(moved) ? moved : 0;
    if (trying) this.stuckT += dt;
    else this.stuckT = Math.max(0, this.stuckT - dt * 1.5);
    if (this.stuckWindowT >= 0.45) {
      const pinned = trying && this.stuckWindowDist < 0.08;
      this.stuck = overlapping || pinned;
      if (!pinned) this.stuckT = overlapping ? this.stuckT : 0;
      this.stuckWindowT = 0;
      this.stuckWindowDist = 0;
    } else if (overlapping) {
      this.stuck = true;
    }
    this.lastMoveX = p.x;
    this.lastMoveZ = p.z;
    if (overlapping && playerOverlapsSolid(this.playerBody, this.physics.world.bodies, this.collisionSkip(), 0.16)) {
      this.nudgePlayerClear();
    }
  }

  private isGrounded(): boolean {
    if (!this.playerBody) return false;
    const hit = this.physics.raycastDown(
      this.playerBody.position.x,
      this.playerBody.position.y,
      this.playerBody.position.z,
      0.62,
    );
    return !!hit || this.playerBody.position.y < 0.55;
  }

  private updateHeld(): void {
    if (!this.held || !this.playerBody || !this.held.body) return;
    const aim = this.cameraRig.aimDir();
    const iceHold = this.held.kind === "icicle" || this.held.kind === "iceblock";
    const hold = new THREE.Vector3(
      this.playerBody.position.x + aim.x * (iceHold ? 0.62 : 1.15),
      this.playerBody.position.y + (iceHold ? 0.12 : 0.55),
      this.playerBody.position.z + aim.z * (iceHold ? 0.62 : 1.15),
    );
    if (iceHold && this.playerMesh) {
      const grip =
        this.playerMesh.getObjectByName("WeaponSocket") ??
        this.playerMesh.getObjectByName("HandR") ??
        this.playerMesh.getObjectByName("HandL");
      if (grip) grip.getWorldPosition(hold);
    }
    const cap = Math.max(1, this.liftCapNow());
    const heft = Math.min(1.45, this.held.massKg / cap);
    const body = this.held.body;
    const dt = 1 / 60;
    const follow = (1 - Math.exp(-(16 - heft * 7.5) * dt)) * (0.45 + liftPenalty(this.body) * 0.55);
    const bob = Math.sin(performance.now() * 0.0075) * (0.012 + heft * 0.028);
    body.position.x += (hold.x - body.position.x) * follow;
    body.position.y += (hold.y + bob - body.position.y) * follow;
    body.position.z += (hold.z - body.position.z) * follow;
    body.velocity.set(0, 0, 0);
    body.angularVelocity.set(0, 0, 0);
    this.held.mesh.position.set(body.position.x, body.position.y, body.position.z);
    if (this.held.kind === "icicle") {
      const tip = new THREE.Vector3(aim.x, aim.y, aim.z).normalize();
      this.held.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), tip);
      this.held.body.quaternion.set(
        this.held.mesh.quaternion.x,
        this.held.mesh.quaternion.y,
        this.held.mesh.quaternion.z,
        this.held.mesh.quaternion.w,
      );
    } else {
      this.held.mesh.quaternion.set(
        this.held.body.quaternion.x,
        this.held.body.quaternion.y,
        this.held.body.quaternion.z,
        this.held.body.quaternion.w,
      );
    }
  }

  private updateCombat(input: InputFrame, dt: number): void {
    if (!this.world || !this.playerBody) return;
    if (input.liftPressed) this.tryLift();
    if (input.liftReleased && this.held) this.throwHeld();

    if (input.attackPressed && this.attackCd <= 0 && this.stamina > 6) {
      const weapon = itemById(this.weaponId);
      if (!weapon) return;
      this.stamina -= weapon.blunt ? 12 : 8;
      this.attackCd = (weapon.blunt ? 0.55 : 0.34) * swingSpeedPenalty(this.body);
      this.audio.slash();
      if (weapon.blunt) {
        const note = trainStrength(this.skills, 3);
        if (note) this.levelNote(note.text);
      }
      const combo = findCombo(weapon.keywords);
      let dmg = (weapon.damage + forgeDamageBonus(this.settlement)) * rarityDamageScale(weapon.rarity) * attackPenalty(this.body) * (this.oilT > 0 ? 1.28 : 1) * (this.brawnT > 0 ? 1.18 : 1);
      if (combo) dmg *= combo.bonus * (weapon.rarity === "legendary" ? 1.18 : 1);
      if (combo) this.hud.note(combo.name);
      this.meleeHit(dmg, weapon.blunt, weapon.keywords);
      this.cameraRig.shake = 0.08;
      this.slashT = 0.18;
    }
    void dt;
  }

  private tryLift(): void {
    if (!this.world || !this.playerBody || this.held) return;
    let best: TaggedEntity | null = null;
    let bestD = 2.3;
    for (const ent of this.world.entities) {
      if (!ent.liftable || ent.held || !ent.body) continue;
      const dx = ent.body.position.x - this.playerBody.position.x;
      const dz = ent.body.position.z - this.playerBody.position.z;
      const d = Math.hypot(dx, dz);
      if (d < bestD) {
        bestD = d;
        best = ent;
      }
    }
    if (!best) return;
    const cap = this.liftCapNow();
    if (armBlackCount(this.body) >= 2 && best.massKg > 6) {
      this.hud.note("Both arms are ruined");
      return;
    }
    if (best.massKg > cap) {
      this.hud.note(`Too heavy (${best.massKg.toFixed(0)} kg)`);
      return;
    }
    this.held = best;
    best.held = true;
    best.body!.type = CANNON.Body.KINEMATIC;
    best.body!.wakeUp();
    this.physics.setHeldCollision(best.body!, true);
    this.heldGrace.delete(best.body!);
    if (this.playerMesh) setCharacterHands(this.playerMesh, "grab", "grab");
    const note = trainStrength(this.skills, best.keywords.includes("heavy") || best.massKg > 20 ? 5 : 2);
    if (note) this.levelNote(note.text);
    this.hud.note(`Lifted ${best.name}`);
  }

  private throwHeld(): void {
    if (!this.held || !this.held.body || !this.playerBody) return;
    const body = this.held.body;
    body.type = CANNON.Body.DYNAMIC;
    body.wakeUp();
    const aim = this.crosshairAim(body.position);
    const cap = Math.max(1, this.liftCapNow());
    const heft = Math.min(1.4, this.held.massKg / cap);
    const speed = (13.2 + this.skills.strength * 1.2) * (1.1 - heft * 0.28) * throwPenalty(this.body);
    const pitch = Math.max(-0.35, Math.min(0.9, aim.y));
    const pv = this.playerBody.velocity;
    body.velocity.set(
      aim.x * speed + pv.x * 0.7,
      pitch * speed * 0.78 + 3.7 + Math.max(0, pitch) * 2.1 + Math.max(0, pv.y) * 0.3,
      aim.z * speed + pv.z * 0.7,
    );
    if (this.held.kind === "icicle") {
      const spin = new THREE.Vector3(aim.z, 0.15, -aim.x).normalize().multiplyScalar(7.5);
      body.angularVelocity.set(spin.x, spin.y, spin.z);
    } else {
      body.angularVelocity.set((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 7);
    }
    const spin = body.angularVelocity.length();
    if (spin > 11) body.angularVelocity.scale(11 / spin, body.angularVelocity);
    this.throwWind = 0.16;
    const meta = bodyMeta(body);
    meta.entityId = this.held.id;
    meta.thrown = true;
    meta.thrower = "player";
    this.physics.setHeldCollision(body, true);
    this.heldGrace.set(body, performance.now() + 250);
    this.held.held = false;
    this.audio.thud(this.held.massKg > 20);
    this.held = null;
    if (this.playerMesh) setCharacterHands(this.playerMesh, "lantern", "weapon");
  }

  private meleeHit(damage: number, blunt: boolean, tags: KeywordId[]): void {
    if (!this.world || !this.playerBody || !this.playerMesh) return;
    const facing = new THREE.Vector3(Math.sin(this.playerMesh.rotation.y), 0, Math.cos(this.playerMesh.rotation.y));
    for (const brain of this.world.enemies) {
      const ent = brain.entity;
      if (ent.hp <= 0 || brain.state === "dead" || !ent.body) continue;
      if (!this.inPlay(ent)) continue;
      const dx = ent.body.position.x - this.playerBody.position.x;
      const dz = ent.body.position.z - this.playerBody.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2.15) continue;
      const dir = new THREE.Vector3(dx, 0, dz).normalize();
      if (dir.dot(facing) < 0.25) continue;
      const part = this.pickPart(ent, this.cameraRig.pitch);
      this.applyHit(ent, brain, part, damage, blunt, tags, "melee");
    }
    this.hitDestructibles(damage, blunt, tags);
  }

  private pickPart(ent: TaggedEntity, pitch: number): BodyPart | null {
    if (!ent.parts) return null;
    const live = ent.parts.filter((p) => !p.severed);
    if (live.length === 0) return null;
    let id: BodyPart["id"] = "torso";
    if (pitch > 0.28) id = "head";
    else if (pitch < -0.18) id = Math.random() > 0.5 ? "leftLeg" : "rightLeg";
    else if (Math.random() > 0.72) id = Math.random() > 0.5 ? "leftArm" : "rightArm";
    return live.find((p) => p.id === id) ?? live.find((p) => p.id === "torso") ?? live[0] ?? null;
  }

  private applyHit(
    ent: TaggedEntity,
    brain: WorldState["enemies"][number],
    part: BodyPart | null,
    damage: number,
    blunt: boolean,
    tags: KeywordId[],
    source: "melee" | "throw",
  ): void {
    const mult = damageMultiplier(tags, ent.keywords);
    let dmg = damage * mult;
    const armored = ent.keywords.includes("heavy");
    const pickaxe = itemById(this.weaponId)?.archetype === "pickaxe" && source === "melee";
    if (armored && !blunt && part?.id === "torso" && !pickaxe) {
      dmg *= 0.28;
      this.hud.note("Glanced off plate");
    }
    if (pickaxe) dmg *= 1.22;
    if (armored && blunt) dmg *= 1.35;
    if (ent.keywords.includes("undead") && blunt) dmg *= 1.3;

    if (part) {
      part.hp -= dmg;
      this.flashPart(part.mesh);
      if (!blunt && (part.id === "leftArm" || part.id === "rightArm" || part.id === "leftLeg" || part.id === "rightLeg") && part.hp <= 0) {
        part.severed = true;
        part.mesh.visible = false;
        this.audio.shatter();
        this.hud.note(`${part.id} severed`);
        this.spawnBurst(ent.mesh.position, 0xaa3333);
      }
    } else {
      this.flashPart(ent.mesh);
    }
    ent.hp -= dmg;
    const heavyBlow = blunt && (source === "throw" || this.weaponId === "heavy-mace");
    this.hitstop = heavyBlow ? 0.05 : 0.038;
    this.cameraRig.shake = Math.min(0.22, (heavyBlow ? 0.12 : 0.07) + dmg * 0.004);

    if (ent.body && this.playerBody) {
      const weapon = itemById(this.weaponId);
      const impulse = swingImpulse(this.skills, blunt) * (source === "throw" ? 1.15 : 1) * rarityKnockScale(weapon?.rarity);
      const dx = ent.body.position.x - this.playerBody.position.x;
      const dz = ent.body.position.z - this.playerBody.position.z;
      const len = Math.hypot(dx, dz) || 1;
      ent.body.wakeUp();
      ent.body.velocity.x += (dx / len) * impulse * (source === "throw" ? 0.72 : 0.48);
      ent.body.velocity.z += (dz / len) * impulse * (source === "throw" ? 0.72 : 0.48);
      ent.body.velocity.y += blunt ? 2.8 : 1.2;
      brain.knockT = source === "throw" ? 0.42 : 0.22;
    }

    const headshot = part?.id === "head" && (source === "throw" || blunt);
    if (headshot) this.audio.crunch();
    if (headshot && (ent.archetype === "goblin" || ent.archetype === "brute")) {
      brain.state = "down";
      brain.timer = 6;
      this.audio.koBell();
      this.hud.note("Knockout!");
      this.spawnStars(ent);
      this.hitstop = 0.055;
      return;
    }
    if (headshot && (ent.archetype === "skeleton" || ent.archetype === "ice_skeleton" || ent.archetype === "draugr")) {
      brain.state = "down";
      brain.timer = 2.4;
      ent.hp -= 8;
      this.hud.note(ent.archetype === "draugr" ? "Draugr staggered" : "Skeleton cracked — it will rise");
      this.audio.thud(true);
      return;
    }
    if (blunt && armored) {
      brain.state = "stagger";
      brain.timer = 0.9;
      this.hud.note("Armor crushed");
    } else {
      brain.state = "stagger";
      brain.timer = 0.35;
    }

    if (brain.neutral) this.provoke(brain);
    if (ent.hp <= 0) this.killEnemy(ent, brain);
    for (const tag of tags) {
      const note = trainAffinity(this.skills, tag, 2);
      if (note) this.levelNote(note.text);
    }
  }

  private killEnemy(ent: TaggedEntity, brain: WorldState["enemies"][number]): void {
    brain.state = "dead";
    ent.hp = 0;
    if (ent.archetype === "ice_skeleton") {
      this.audio.iceShatter();
      this.hud.note("Ice Skeleton shattered");
      this.spawnIceShatter(ent.mesh.position.clone());
    } else {
      this.audio.shatter();
      this.hud.note(`${ent.name} shattered`);
    }
    const light = ent.archetype === "goblin" || ent.archetype === "skeleton" || ent.archetype === "ice_skeleton" || ent.archetype === "spider" || ent.archetype === "thrall";
    if (light) {
      ent.mesh.rotation.x = Math.PI / 2;
      ent.mesh.position.y = 0.28;
    } else if (ent.parts) {
      for (const p of ent.parts) p.mesh.visible = false;
      ent.mesh.visible = false;
    } else {
      ent.mesh.visible = false;
    }
    if (ent.body) {
      ent.body.collisionResponse = false;
      ent.body.velocity.set(0, 0, 0);
    }
    if (this.world) {
      const rarity = (ent.mesh.userData.enemyRarity as EnemyRarity | undefined) ?? "normal";
      const origin = ent.mesh.position.clone();
      const chance = weaponDropChance(ent.maxHp, rarity);
      const rolls = bonusWeaponRolls(ent.maxHp, rarity);
      let dropped = 0;
      if (Math.random() < chance) {
        for (let i = 0; i < rolls; i++) {
          const weaponRarity = rollWeaponRarityFor(ent.maxHp, rarity);
          const weaponId = pickWeaponId(weaponRarity);
          const weapon = itemById(weaponId);
          this.worldBuilder.spawnPhysicalLoot(
            this.world,
            weaponId,
            origin.clone().setY(0.55),
            weapon?.keywords ?? ent.keywords,
            new THREE.Vector3((Math.random() - 0.5) * 2.2, 3.2, (Math.random() - 0.5) * 2.2),
          );
          dropped += 1;
          this.hud.note(`${weapon?.rarity ?? weaponRarity} drop`);
        }
      }
      const extra = ent.lootTable[0];
      if (extra) {
        this.worldBuilder.spawnPhysicalLoot(
          this.world,
          extra,
          origin.clone().setY(0.5),
          ent.keywords,
          new THREE.Vector3((Math.random() - 0.5) * 1.6, 2.6, (Math.random() - 0.5) * 1.6),
        );
      }
      if (dropped === 0) this.hud.note("No weapon drop");
    }
  }

  private hitDestructibles(damage: number, blunt: boolean, tags: KeywordId[]): void {
    if (!this.world || !this.playerBody || !this.playerMesh) return;
    const facing = new THREE.Vector3(Math.sin(this.playerMesh.rotation.y), 0, Math.cos(this.playerMesh.rotation.y));
    for (const ent of this.world.entities) {
      if (!ent.destructible || ent.kind === "enemy" || ent.hp <= 0) continue;
      if (!this.inPlay(ent)) continue;
      const pos = ent.body ? ent.body.position : ent.mesh.position;
      const dx = pos.x - this.playerBody.position.x;
      const dz = pos.z - this.playerBody.position.z;
      const dist = Math.hypot(dx, dz);
      const hanging = ent.kind === "icicle" && !!ent.mesh.userData.hanging;
      const jumping = this.playerBody.position.y > 1.55;
      if (hanging) {
        if (dist > 2.6) continue;
        if (pos.y > 4.7 && !jumping) continue;
      } else if (dist > 2.2) continue;
      const dir = new THREE.Vector3(dx, 0, dz).normalize();
      if (dir.dot(facing) < 0.2) continue;
      if (hanging) {
        this.knockIcicle(ent);
        continue;
      }
      if (ent.kind === "chest") {
        this.smashChest(ent);
        continue;
      }
      let dmg = damage * damageMultiplier(tags, ent.keywords);
      const pickaxe = itemById(this.weaponId)?.archetype === "pickaxe";
      if (ent.mesh.userData.oreBoulder) {
        if (pickaxe) dmg *= 2.75;
        else if (blunt) dmg *= 1.15;
        else dmg *= 0.28;
      } else {
        if (ent.keywords.includes("heavy") && !blunt) dmg *= 0.4;
        if (ent.keywords.includes("stone") && !blunt) dmg *= 0.45;
      }
      if (ent.kind === "iceblock" || ent.kind === "icicle") dmg *= blunt ? 1.15 : 1.05;
      ent.hp -= dmg;
      if (ent.mesh.userData.oreBoulder && ent.hp > 0) this.chipOreBoulder(ent, pickaxe);
      if (ent.body && ent.body.mass > 0) {
        ent.body.wakeUp();
        const slide = ent.kind === "iceblock" ? 6.4 : 3;
        ent.body.velocity.x += dir.x * slide;
        ent.body.velocity.z += dir.z * slide;
      }
      if (ent.hp <= 0) {
        if (ent.mesh.userData.oreBoulder) this.breakOreBoulder(ent);
        else if (ent.mesh.userData.resourceNode) this.harvestNode(ent, true);
        else this.breakEntity(ent);
      }
    }
  }

  private breakEntity(ent: TaggedEntity): void {
    if (!this.world) return;
    if (ent.mesh.userData.oreBoulder) {
      this.breakOreBoulder(ent);
      return;
    }
    if (ent.mesh.userData.resourceNode) {
      this.harvestNode(ent, true);
      return;
    }
    if (ent.kind === "chest") {
      this.smashChest(ent);
      return;
    }
    if (ent.kind === "icicle" || ent.kind === "iceblock") {
      this.shatterIceProp(ent);
      return;
    }
    this.audio.shatter();
    const pos = ent.mesh.position.clone();
    if (ent.kind === "stone" && ent.name.includes("Cobble") && !ent.fractured) {
      ent.fractured = true;
      this.worldBuilder.spawnFractureStones(this.world, pos, 3);
    }
    if (ent.kind === "pillar" || ent.kind === "stone") {
      this.worldBuilder.spawnFractureStones(this.world, pos, 2);
    }
    const drop = ent.lootTable[0];
    if (drop) this.worldBuilder.spawnLoot(this.world, drop, pos.setY(0.4), ent.keywords);
    ent.mesh.visible = false;
    ent.hp = 0;
    if (ent.body) {
      this.physics.remove(ent.body);
      ent.body = null;
    }
    this.hud.note(`${ent.name} broke`);
  }

  private spawnDust(x: number, y: number, z: number, energy: number): void {
    const count = energy > 1 ? 7 : 4;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.05 + Math.random() * 0.04, 4, 4),
        new THREE.MeshBasicMaterial({ color: 0xcbb892, transparent: true, opacity: 0.55 }),
      );
      mesh.position.set(x + (Math.random() - 0.5) * 0.3, y, z + (Math.random() - 0.5) * 0.3);
      this.renderer.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.6 + Math.random() * energy, (Math.random() - 0.5) * 1.4),
        life: 0.35 + Math.random() * 0.2,
        fade: true,
        maxLife: 0.5,
      });
    }
  }

  private updatePropFeel(): void {
    if (!this.world) return;
    for (const ent of this.world.entities) {
      if (!ent.body || ent.held || ent.hp <= 0) continue;
      if (ent.kind !== "stone" && ent.kind !== "crate" && ent.kind !== "icicle" && ent.kind !== "iceblock") continue;
      const speed = ent.body.velocity.length();
      const prev = this.propSpeed.get(ent.body) ?? speed;
      this.propSpeed.set(ent.body, speed);
      if (ent.kind === "icicle" && speed > 2.2 && !ent.mesh.userData.hanging) {
        const v = ent.body.velocity;
        const dir = new THREE.Vector3(v.x, v.y, v.z);
        if (dir.lengthSq() > 0.2) {
          dir.normalize();
          ent.body.quaternion.setFromVectors(new CANNON.Vec3(0, -1, 0), new CANNON.Vec3(dir.x, dir.y, dir.z));
        }
      }
      const impact = prev - speed;
      if (impact < 2.4 || prev < 3.2) continue;
      const ice = ent.kind === "icicle" || ent.kind === "iceblock";
      this.audio.impact(ice ? "ice" : ent.kind === "crate" ? "wood" : "stone", prev);
      if (!ice && ent.body.position.y < 0.7) this.spawnDust(ent.body.position.x, 0.1, ent.body.position.z, Math.min(1.6, prev / 6));
      if (ice && prev > 4.2) this.spawnIceShatter(new THREE.Vector3(ent.body.position.x, ent.body.position.y, ent.body.position.z));
      if (ice && prev > 7.2 && ent.body.position.y < 0.55) this.shatterIceProp(ent);
      else if (!ice && prev > 6.5 && this.playerBody) {
        const near = Math.hypot(ent.body.position.x - this.playerBody.position.x, ent.body.position.z - this.playerBody.position.z) < 9;
        if (near && this.hitstop <= 0) this.hitstop = 0.042;
        if (near) this.cameraRig.shake = Math.min(0.18, Math.max(this.cameraRig.shake, 0.06 + prev * 0.008));
      }
    }
  }

  private checkThrows(): void {
    if (!this.world) return;
    for (const ent of this.world.entities) {
      if (!ent.body || ent.held) continue;
      const thrown = bodyMeta(ent.body).thrown;
      if (!thrown) continue;
      const speed = ent.body.velocity.length();
      if (speed < 2.5) {
        bodyMeta(ent.body).thrown = false;
        continue;
      }
      this.knockNearbyIcicles(ent.body.position.x, ent.body.position.y, ent.body.position.z, 1.2);
      this.smashChestsNear(ent.body.position.x, ent.body.position.z, speed);
      this.smashNodesNear(ent.body.position.x, ent.body.position.z, speed);
      this.crackOreNear(ent.body.position.x, ent.body.position.z, speed, ent.massKg);
      if (ent.mesh.userData.resourceNode && speed > 3.2 && ent.body.position.y < 0.9) this.harvestNode(ent, true);
      for (const brain of this.world.enemies) {
        const foe = brain.entity;
        if (foe.hp <= 0 || !foe.body || !this.inPlay(foe)) continue;
        const d = ent.body.position.distanceTo(foe.body.position);
        if (d < 1.15) {
          const part =
            ent.body.position.y > foe.body.position.y + 0.35
              ? foe.parts?.find((p) => p.id === "head") ?? null
              : foe.parts?.find((p) => p.id === "torso") ?? null;
          const iceHit = ent.kind === "icicle" || ent.kind === "iceblock";
          const dmg = iceHit ? 16 + ent.massKg * 0.42 : 10 + ent.massKg * 0.35;
          this.applyHit(foe, brain, part, dmg, ent.kind !== "icicle", ent.keywords, "throw");
          const push = Math.min(1.15, 0.28 + speed * 0.045);
          foe.body.wakeUp();
          foe.body.velocity.x += ent.body.velocity.x * push;
          foe.body.velocity.z += ent.body.velocity.z * push;
          foe.body.velocity.y += Math.min(3.4, 1.1 + speed * 0.12);
          brain.knockT = Math.max(brain.knockT, 0.48);
          bodyMeta(ent.body).thrown = false;
          this.audio.thud(ent.massKg > 20);
          if (ent.name.includes("Cobble") && !ent.fractured) {
            ent.fractured = true;
            this.worldBuilder.spawnFractureStones(this.world, ent.mesh.position.clone(), 3);
            this.breakEntity(ent);
          } else if (ent.kind === "icicle") {
            this.shatterIceProp(ent);
          } else if (ent.kind === "iceblock" && ent.body.velocity.length() > 6.2) {
            this.shatterIceProp(ent);
          }
          break;
        }
      }
      if (this.playerBody && this.invuln <= 0 && speed > 4.5) {
        const pd = Math.hypot(ent.body.position.x - this.playerBody.position.x, ent.body.position.z - this.playerBody.position.z);
        if (pd < 0.85) {
          const head = ent.body.position.y > this.playerBody.position.y + 0.45;
          const blunt = ent.kind === "stone" || ent.kind === "crate" || ent.kind === "iceblock";
          this.hurtPlayer(6 + ent.massKg * 0.22, head ? ["head"] : ["torso"], blunt && head);
          this.invuln = 0.4;
          bodyMeta(ent.body).thrown = false;
        }
      }
      if (ent.hp > 0 && speed > 8 && ent.name.includes("Cobble") && !ent.fractured) {
        const hit = this.physics.raycastDown(ent.body.position.x, ent.body.position.y, ent.body.position.z, 0.4);
        if (hit) {
          ent.fractured = true;
          this.worldBuilder.spawnFractureStones(this.world, ent.mesh.position.clone(), 3);
          this.breakEntity(ent);
        }
      }
      if (ent.hp > 0 && (ent.kind === "icicle" || ent.kind === "iceblock")) {
        this.knockNearbyIcicles(ent.body.position.x, ent.body.position.y, ent.body.position.z, 1.15);
        const wall =
          Math.abs(ent.body.position.x) > 14.4 || ent.body.position.z < -92.4 || ent.body.position.z > -63.6;
        if (ent.kind === "iceblock" && speed > 7.4 && wall) this.shatterIceProp(ent);
        if (ent.kind === "icicle" && speed > 8.2) {
          const hit = this.physics.raycastDown(ent.body.position.x, ent.body.position.y, ent.body.position.z, 0.55);
          if (hit || wall) this.shatterIceProp(ent);
        }
      }
    }
  }

  private knockIcicle(ent: TaggedEntity): void {
    if (!ent.body || ent.kind !== "icicle" || !ent.mesh.userData.hanging) return;
    ent.mesh.userData.hanging = false;
    ent.name = "Loose Icicle";
    ent.liftable = true;
    this.physics.releaseHanging(ent.body, ent.massKg);
    ent.body.velocity.set((Math.random() - 0.5) * 0.6, -1.4, (Math.random() - 0.5) * 0.6);
    ent.body.angularVelocity.set((Math.random() - 0.5) * 2.2, 0.4, (Math.random() - 0.5) * 2.2);
    this.hud.note("Icicle knocked loose");
    this.audio.thud(false);
  }

  private knockNearbyIcicles(x: number, y: number, z: number, radius: number): void {
    if (!this.world) return;
    for (const ent of this.world.entities) {
      if (ent.kind !== "icicle" || !ent.mesh.userData.hanging || !ent.body || ent.hp <= 0) continue;
      const d = Math.hypot(ent.body.position.x - x, ent.body.position.y - y, ent.body.position.z - z);
      if (d < radius) this.knockIcicle(ent);
    }
  }

  private shatterIceProp(ent: TaggedEntity): void {
    if (!this.world || ent.hp <= 0) return;
    const pos = ent.body
      ? new THREE.Vector3(ent.body.position.x, ent.body.position.y, ent.body.position.z)
      : ent.mesh.position.clone();
    this.audio.iceShatter();
    this.spawnIceShatter(pos);
    this.hitstop = Math.max(this.hitstop, 0.048);
    this.cameraRig.shake = Math.min(0.2, Math.max(this.cameraRig.shake, 0.14));
    this.hud.note(`${ent.name} shattered`);
    if (this.held === ent) {
      this.held = null;
      if (ent.body) this.heldGrace.delete(ent.body);
      if (this.playerMesh) setCharacterHands(this.playerMesh, "lantern", "weapon");
    }
    ent.hp = 0;
    ent.held = false;
    ent.mesh.visible = false;
    ent.mesh.userData.hanging = false;
    if (ent.body) {
      this.physics.remove(ent.body);
      ent.body = null;
    }
    for (const brain of this.world.enemies) {
      const foe = brain.entity;
      if (foe.hp <= 0 || !foe.body || !this.inPlay(foe)) continue;
      if (Math.hypot(foe.body.position.x - pos.x, foe.body.position.y - pos.y, foe.body.position.z - pos.z) < 1.7) {
        const part = foe.parts?.find((p) => p.id === "torso") ?? null;
        this.applyHit(foe, brain, part, 12 + ent.massKg * 0.28, true, ["frost"], "throw");
      }
    }
    if (ent.kind === "iceblock") {
      for (const other of this.world.entities) {
        if (other === ent || other.kind !== "iceblock" || other.hp <= 0 || !other.body) continue;
        if (Math.hypot(other.body.position.x - pos.x, other.body.position.y - pos.y, other.body.position.z - pos.z) < 1.55) {
          other.hp -= 18;
          if (other.hp <= 0) this.shatterIceProp(other);
        }
      }
    }
  }

  private checkIceProps(): void {
    if (!this.world || !this.playerBody) return;
    const px = this.playerBody.position.x;
    const pz = this.playerBody.position.z;
    for (const ent of this.world.entities) {
      if ((ent.kind !== "icicle" && ent.kind !== "iceblock") || ent.hp <= 0) continue;
      if (ent.kind === "icicle" && ent.mesh.userData.hanging) {
        const near =
          Math.hypot(ent.mesh.position.x - px, ent.mesh.position.z - pz) < 3.4 && ent.mesh.position.y < 4.8;
        ent.mesh.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
            const base = (ent.mesh.userData.baseEmissive as number | undefined) ?? 0.48;
            mat.emissiveIntensity = near ? base + 0.28 + Math.sin(performance.now() * 0.008) * 0.12 : base;
          }
        });
        continue;
      }
      if (!ent.body || ent.held) continue;
      const speed = ent.body.velocity.length();
      if (ent.kind === "icicle" && bodyMeta(ent.body).falling) {
        for (const brain of this.world.enemies) {
          const foe = brain.entity;
          if (foe.hp <= 0 || !foe.body || !this.inPlay(foe)) continue;
          if (
            Math.hypot(
              ent.body.position.x - foe.body.position.x,
              ent.body.position.y - foe.body.position.y,
              ent.body.position.z - foe.body.position.z,
            ) < 1.05 &&
            ent.body.velocity.y < -2.2
          ) {
            const part = foe.parts?.find((p) => p.id === "head") ?? foe.parts?.find((p) => p.id === "torso") ?? null;
            this.applyHit(foe, brain, part, 18 + ent.massKg * 0.5, false, ["frost", "light"], "throw");
            this.hud.note("Icicle impaled");
            if (speed > 7.5) this.shatterIceProp(ent);
            else bodyMeta(ent.body).falling = false;
            break;
          }
        }
        if (ent.hp <= 0 || !ent.body) continue;
        if (ent.body.position.y < 0.28) {
          if (speed > 7.2) this.shatterIceProp(ent);
          else {
            bodyMeta(ent.body).falling = false;
            ent.liftable = true;
          }
        }
      }
      if (ent.kind === "iceblock" && speed > 3.4 && !bodyMeta(ent.body).thrown) {
        for (const brain of this.world.enemies) {
          const foe = brain.entity;
          if (foe.hp <= 0 || !foe.body || !this.inPlay(foe)) continue;
          if (ent.body.position.distanceTo(foe.body.position) > 1.2) continue;
          const part = foe.parts?.find((p) => p.id === "torso") ?? null;
          this.applyHit(foe, brain, part, 8 + ent.massKg * 0.28, true, ent.keywords, "throw");
          foe.body.wakeUp();
          foe.body.velocity.x += ent.body.velocity.x * 0.55;
          foe.body.velocity.z += ent.body.velocity.z * 0.55;
          foe.body.velocity.y += 1.4;
          brain.knockT = Math.max(brain.knockT, 0.4);
          this.audio.impact("ice", speed);
          if (speed > 7.4) this.shatterIceProp(ent);
          break;
        }
      }
      if (ent.kind === "iceblock" && speed > 6.8) {
        for (const other of this.world.entities) {
          if (other === ent || other.kind !== "iceblock" || other.hp <= 0 || !other.body || other.held) continue;
          const rel = ent.body.velocity.vsub(other.body.velocity).length();
          if (
            Math.hypot(
              ent.body.position.x - other.body.position.x,
              ent.body.position.y - other.body.position.y,
              ent.body.position.z - other.body.position.z,
            ) < 1.05 &&
            rel > 6.4
          ) {
            this.shatterIceProp(ent);
            if (other.hp > 0) {
              other.hp -= 20;
              if (other.hp <= 0) this.shatterIceProp(other);
            }
            break;
          }
        }
      }
    }
  }

  private provoke(brain: WorldState["enemies"][number]): void {
    if (!this.world) return;
    brain.provoked = true;
    brain.state = "chase";
    const origin = brain.entity.body?.position ?? brain.entity.mesh.position;
    for (const other of this.world.enemies) {
      if (other === brain || other.entity.hp <= 0 || other.entity.archetype !== brain.entity.archetype) continue;
      const pos = other.entity.body?.position ?? other.entity.mesh.position;
      if (Math.hypot(pos.x - origin.x, pos.z - origin.z) < 10) {
        other.provoked = true;
        other.state = "chase";
      }
    }
  }

  private updateNeutral(brain: WorldState["enemies"][number], dt: number): void {
    const ent = brain.entity;
    if (!ent.body) return;
    brain.wanderT -= dt;
    if (ent.archetype === "plant") {
      ent.body.velocity.x = 0;
      ent.body.velocity.z = 0;
      ent.mesh.rotation.z = Math.sin(performance.now() * 0.002 + ent.mesh.id) * 0.08;
      return;
    }
    if (brain.wanderT <= 0) {
      brain.wanderT = ent.archetype === "ent" ? 2.8 : 1.6;
      const ang = Math.random() * Math.PI * 2;
      ent.mesh.userData.wanderX = Math.cos(ang);
      ent.mesh.userData.wanderZ = Math.sin(ang);
    }
    const wx = (ent.mesh.userData.wanderX as number | undefined) ?? 0;
    const wz = (ent.mesh.userData.wanderZ as number | undefined) ?? 1;
    const spd = ent.archetype === "ent" ? 0.45 : 0.85;
    const homeDx = brain.home.x - ent.body.position.x;
    const homeDz = brain.home.z - ent.body.position.z;
    if (Math.hypot(homeDx, homeDz) > 7) {
      const len = Math.hypot(homeDx, homeDz) || 1;
      ent.body.velocity.x = (homeDx / len) * spd;
      ent.body.velocity.z = (homeDz / len) * spd;
    } else {
      ent.body.velocity.x = wx * spd;
      ent.body.velocity.z = wz * spd;
    }
    ent.mesh.rotation.y = Math.atan2(ent.body.velocity.x, ent.body.velocity.z);
  }

  private updateEnemies(dt: number): void {
    if (!this.world || !this.playerBody) return;
    for (const brain of this.world.enemies) {
      const ent = brain.entity;
      if (!ent.body) continue;
      if (ent.body.position.y < -1.5) {
        ent.body.position.y = enemyBodyHeight(ent.archetype) * ent.mesh.scale.y;
        ent.body.velocity.set(0, 0, 0);
      }
      if (!this.inPlay(ent)) {
        ent.body.velocity.x = 0;
        ent.body.velocity.z = 0;
        continue;
      }
      brain.timer = Math.max(0, brain.timer - dt);
      brain.attackCd = Math.max(0, brain.attackCd - dt);

      if (brain.state === "dead") continue;
      if (brain.state === "down") {
        ent.mesh.rotation.x = Math.PI / 2;
        ent.body.velocity.x *= 0.8;
        ent.body.velocity.z *= 0.8;
        if (brain.timer <= 0) {
          if (ent.archetype === "goblin") {
            this.killEnemy(ent, brain);
          } else {
            brain.state = "getup";
            brain.timer = 0.6;
          }
        }
        continue;
      }
      if (brain.state === "getup") {
        ent.mesh.rotation.x = 0;
        if (brain.timer <= 0) brain.state = "chase";
        continue;
      }
      if (brain.state === "stagger") {
        if (brain.timer <= 0) brain.state = "chase";
        continue;
      }

      const dx = this.playerBody.position.x - ent.body.position.x;
      const dz = this.playerBody.position.z - ent.body.position.z;
      const dist = Math.hypot(dx, dz);
      if (ent.archetype === "ogre") {
        this.updateOgre(brain, dx, dz, dist, dt);
        continue;
      }
      if (brain.neutral && !brain.provoked) {
        this.updateNeutral(brain, dt);
        continue;
      }
      const aggro = ent.archetype === "spider" ? 8 : ent.archetype === "brute" || ent.archetype === "draugr" || ent.archetype === "ent" ? 11 : ent.archetype === "lich" ? 12 : ent.archetype === "boar" ? 10 : 9;
      if (dist < aggro || brain.provoked) brain.state = "chase";
      else brain.state = "idle";

      if (ent.archetype === "lich") {
        this.updateLich(brain, dx, dz, dist, dt);
        continue;
      }

      brain.knockT = Math.max(0, brain.knockT - dt);
      if (brain.knockT > 0) {
        ent.mesh.rotation.y = Math.atan2(dx, dz);
      } else if (brain.state === "chase" && dist > 0.2) {
        const variant = ent.mesh.userData.goblinVariant as string | null;
        let spd =
          ent.archetype === "spider" ? 4.1 : ent.archetype === "boar" ? 4.6 : ent.archetype === "ent" ? 1.35 : ent.archetype === "plant" ? 0.15 : ent.archetype === "thrall" ? 2.1 : ent.archetype === "brute" ? 2.3 : ent.archetype === "draugr" ? 2.5 : ent.archetype === "skeleton" || ent.archetype === "ice_skeleton" ? 2.8 : 3.3;
        if (variant === "ember") spd *= 1.18;
        if (variant === "blight") spd *= 1.22;
        if (variant === "void") spd *= 0.92 + Math.random() * 0.35;
        ent.body.velocity.x = (dx / dist) * spd;
        ent.body.velocity.z = (dz / dist) * spd;
        if (variant === "void" && Math.random() < 0.02) {
          ent.body.velocity.x += (dx / dist) * 4.5;
          ent.body.velocity.z += (dz / dist) * 4.5;
        }
        ent.mesh.rotation.y = Math.atan2(dx, dz);
      } else {
        ent.body.velocity.x *= 0.8;
        ent.body.velocity.z *= 0.8;
      }

      const reach = ent.archetype === "spider" ? 1.15 : ent.archetype === "ent" ? 2.4 : ent.archetype === "plant" ? 2.1 : ent.archetype === "boar" ? 1.45 : 1.55;
      if (dist < reach && brain.attackCd <= 0 && this.invuln <= 0) {
        const variant = ent.mesh.userData.goblinVariant as string | null;
        brain.attackCd = ent.archetype === "spider" ? 0.7 : ent.archetype === "ent" ? 1.8 : ent.archetype === "boar" ? 1.15 : ent.archetype === "plant" ? 1.35 : ent.archetype === "brute" || ent.archetype === "draugr" ? 1.4 : variant === "ember" || variant === "blight" ? 0.78 : 1.05;
        const raw = ent.archetype === "spider" ? 3 : ent.archetype === "thrall" ? 5 : ent.archetype === "boar" ? 9 : ent.archetype === "ent" ? 16 : ent.archetype === "plant" ? 6 : ent.archetype === "brute" ? 14 : ent.archetype === "draugr" ? 12 : ent.archetype === "skeleton" || ent.archetype === "ice_skeleton" ? 8 : 7;
        const rarity = (ent.mesh.userData.enemyRarity as EnemyRarity | undefined) ?? "normal";
        const danger = (ent.mesh.userData.damageScale as number | undefined) ?? 1;
        const combo = findCombo(ent.keywords);
        let dmg = Math.max(1, Math.round(raw * enemyRarityDamage(rarity) * danger * (1 - this.settlement.palisade * 0.04)));
        if (combo) dmg = Math.round(dmg * combo.bonus);
        const blunt = ent.archetype === "boar" || ent.archetype === "ent" || ent.archetype === "brute";
        this.hurtPlayer(dmg, hitZones(ent.archetype ?? "goblin", false, ent.mesh.position.y), blunt);
        if (ent.keywords.includes("frost")) this.playerSlowT = 1.4;
        if (ent.keywords.includes("venom") || ent.keywords.includes("poison")) this.playerPoisonT = 2.4;
        if (ent.keywords.includes("fire")) this.hurtPlayer(2, ["torso"]);
        if (combo) this.hud.note(`${ent.name}: ${combo.name}`);
        this.invuln = 0.45;
        this.cameraRig.shake = 0.18;
        this.audio.thud(ent.archetype === "brute" || ent.archetype === "draugr");
        const len = dist || 1;
        const knock = ent.archetype === "boar" ? 7.2 : ent.archetype === "ent" ? 6.4 : 4;
        this.playerBody.velocity.x += (dx / len) * -knock;
        this.playerBody.velocity.z += (dz / len) * -knock;
      }
    }
  }

  private updateOgre(brain: WorldState["enemies"][number], dx: number, dz: number, dist: number, dt: number): void {
    const ent = brain.entity;
    if (!ent.body || !this.playerBody) return;
    const arm = ent.mesh.getObjectByName("ArmR");
    const club = ent.mesh.getObjectByName("ogre-club") ?? ent.mesh.getObjectByName("WeaponSocket");
    ent.mesh.rotation.y = Math.atan2(dx, dz);
    brain.knockT = Math.max(0, brain.knockT - dt);
    if (brain.state === "attack") {
      ent.body.velocity.x *= 0.4;
      ent.body.velocity.z *= 0.4;
      const wind = 1 - Math.max(0, brain.timer) / 0.95;
      const slam = ent.mesh.userData.ogreMove === "slam";
      if (arm) arm.rotation.x = slam ? -1.35 + wind * 2.4 : -0.2;
      if (arm) arm.rotation.z = slam ? -0.22 : -0.22 - wind * 1.4;
      if (club) club.rotation.x = slam ? 0.1 : 0.8;
      if (brain.timer <= 0) {
        const hit = dist < (slam ? 3.1 : 3.4);
        if (hit && this.invuln <= 0) {
          const rarity = (ent.mesh.userData.enemyRarity as EnemyRarity | undefined) ?? "normal";
          const danger = (ent.mesh.userData.damageScale as number | undefined) ?? 1;
          const raw = slam ? 22 : 16;
          const dmg = Math.max(1, Math.round(raw * (rarity === "boss" ? 1.8 : rarity === "elite" ? 1.45 : rarity === "champion" ? 1.2 : 1) * danger));
          this.hurtPlayer(dmg, hitZones("ogre", slam, ent.mesh.position.y), slam);
          this.invuln = 0.55;
          this.cameraRig.shake = slam ? 0.42 : 0.3;
          this.audio.ogreSlam(slam);
          const len = dist || 1;
          const knock = slam ? 9.5 : 7.2;
          this.playerBody.velocity.x += (dx / len) * -knock;
          this.playerBody.velocity.z += (dz / len) * -knock;
          this.playerBody.velocity.y += slam ? 3.2 : 1.4;
          this.spawnDust(this.playerBody.position.x, 0.12, this.playerBody.position.z, 1.8);
          this.spawnBurst(ent.mesh.position.clone().setY(0.2), slam ? 0x6a5340 : 0x8a7a62);
        } else {
          this.audio.ogreSlam(slam);
          this.spawnDust(ent.body.position.x + (dx / (dist || 1)) * 1.6, 0.1, ent.body.position.z + (dz / (dist || 1)) * 1.6, 1.4);
        }
        if (arm) {
          arm.rotation.x = (arm.userData.restX as number | undefined) ?? 0.1;
          arm.rotation.z = -0.22;
        }
        brain.state = "chase";
        brain.attackCd = slam ? 2.4 : 1.9;
      }
      void dt;
      return;
    }
    if (brain.state === "chase" && dist > 0.4 && brain.knockT <= 0) {
      const spd = 1.85;
      ent.body.velocity.x = (dx / dist) * spd;
      ent.body.velocity.z = (dz / dist) * spd;
    } else {
      ent.body.velocity.x *= 0.75;
      ent.body.velocity.z *= 0.75;
    }
    if (dist < 11) brain.state = "chase";
    if (dist < 2.9 && brain.attackCd <= 0 && brain.state === "chase") {
      brain.state = "attack";
      brain.timer = 0.95;
      ent.mesh.userData.ogreMove = Math.random() < 0.55 ? "slam" : "sweep";
      this.hud.note(ent.mesh.userData.ogreMove === "slam" ? `${ent.name} winds up a slam` : `${ent.name} winds up a sweep`);
    }
  }

  private updateLich(brain: WorldState["enemies"][number], dx: number, dz: number, dist: number, dt: number): void {
    const ent = brain.entity;
    if (!ent.body || !this.playerBody) return;
    ent.mesh.rotation.y = Math.atan2(dx, dz);
    const prefer = 5.4;
    if (brain.state === "chase") {
      if (dist > prefer + 0.6) {
        ent.body.velocity.x = (dx / dist) * 2.1;
        ent.body.velocity.z = (dz / dist) * 2.1;
      } else if (dist < prefer - 1.1) {
        ent.body.velocity.x = (-dx / dist) * 2.0;
        ent.body.velocity.z = (-dz / dist) * 2.0;
      } else {
        ent.body.velocity.x *= 0.7;
        ent.body.velocity.z *= 0.7;
      }
    } else {
      ent.body.velocity.x *= 0.8;
      ent.body.velocity.z *= 0.8;
    }
    ent.body.velocity.y = 0;
    ent.body.position.y = enemyBodyHeight("lich");
    if (brain.state === "chase" && dist < 10 && brain.attackCd <= 0) {
      brain.attackCd = 2.35;
      this.castFrostbolt(ent);
    }
    void dt;
  }

  private castFrostbolt(ent: TaggedEntity): void {
    if (!this.playerBody) return;
    const origin = ent.mesh.position.clone();
    origin.y += 1.55;
    const target = new THREE.Vector3(this.playerBody.position.x, this.playerBody.position.y + 0.4, this.playerBody.position.z);
    const dir = target.sub(origin).normalize();
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 6),
      new THREE.MeshStandardMaterial({
        color: 0x7fd8ff,
        emissive: 0x36a6e8,
        emissiveIntensity: 0.7,
        roughness: 0.32,
        transparent: true,
        opacity: 0.9,
      }),
    );
    mesh.position.copy(origin);
    this.renderer.scene.add(mesh);
    this.frostbolts.push({
      mesh,
      vel: dir.multiplyScalar(4.4),
      life: 3.2,
      damageScale: (ent.mesh.userData.damageScale as number | undefined) ?? 1,
    });
    this.audio.frostbolt();
    setCharacterHands(ent.mesh, "cast", "weapon");
  }

  private updateFrostbolts(dt: number): void {
    if (!this.playerBody) return;
    for (const bolt of this.frostbolts) {
      bolt.life -= dt;
      bolt.mesh.position.addScaledVector(bolt.vel, dt);
      bolt.mesh.rotation.y += dt * 6;
      this.knockNearbyIcicles(bolt.mesh.position.x, bolt.mesh.position.y, bolt.mesh.position.z, 0.85);
      const hit =
        Math.hypot(bolt.mesh.position.x - this.playerBody.position.x, bolt.mesh.position.z - this.playerBody.position.z) < 0.72 &&
        Math.abs(bolt.mesh.position.y - this.playerBody.position.y) < 1.3;
      if (hit && this.invuln <= 0) {
        const dmg = Math.max(1, Math.round(9 * bolt.damageScale * (1 - this.settlement.palisade * 0.04)));
        const zone: BodyPartId = bolt.mesh.position.y > (this.playerBody.position.y + 0.55) ? "head" : "torso";
        this.hurtPlayer(dmg, [zone]);
        this.invuln = 0.4;
        this.cameraRig.shake = 0.14;
        this.spawnBurst(bolt.mesh.position.clone(), 0x7fd8ff);
        bolt.life = 0;
      } else if (bolt.mesh.position.y < 0.12 || bolt.life <= 0) {
        this.spawnBurst(bolt.mesh.position.clone(), 0x9fe7ff);
        bolt.life = 0;
      }
    }
    this.frostbolts = this.frostbolts.filter((bolt) => {
      if (bolt.life > 0) return true;
      this.renderer.scene.remove(bolt.mesh);
      return false;
    });
  }

  private spawnIceShatter(pos: THREE.Vector3): void {
    const count = 18 + Math.floor(Math.random() * 9);
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11 + Math.random() * 0.10, 0),
        new THREE.MeshStandardMaterial({
          color: 0x7fd8ff,
          emissive: 0x36a6e8,
          emissiveIntensity: 0.45,
          roughness: 0.32,
          metalness: 0.12,
          transparent: true,
          opacity: 0.9,
          flatShading: true,
        }),
      );
      mesh.position.copy(pos);
      mesh.position.x += (Math.random() - 0.5) * 0.18;
      mesh.position.y += 0.55 + Math.random() * 0.9;
      mesh.position.z += (Math.random() - 0.5) * 0.18;
      this.renderer.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 9.2, 2.4 + Math.random() * 4.2, (Math.random() - 0.5) * 9.2),
        life: 1.15 + Math.random() * 0.45,
        maxLife: 1.5,
        bounce: true,
        fade: true,
        spin: new THREE.Vector3((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8),
      });
    }
    for (let i = 0; i < 10; i++) {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.08 + Math.random() * 0.06, 5, 4),
        new THREE.MeshBasicMaterial({ color: 0xb8f0ff, transparent: true, opacity: 0.55 }),
      );
      puff.position.copy(pos);
      puff.position.y += 0.9;
      this.renderer.scene.add(puff);
      this.particles.push({
        mesh: puff,
        vel: new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.6 + Math.random() * 0.8, (Math.random() - 0.5) * 1.4),
        life: 0.7,
        maxLife: 0.7,
        float: true,
        fade: true,
      });
    }
  }

  private hurtPlayer(amount: number, parts: BodyPartId[], blunt = false): void {
    if (this.dead || amount <= 0 || parts.length === 0) return;
    if (this.wardT > 0) amount *= 0.62;
    if (this.vitalityT > 0) amount *= 0.82;
    const share = amount / parts.length;
    let headHit = false;
    for (const id of parts) {
      hurtBody(this.body, id, share * zoneMultiplier(id));
      if (id === "head") headHit = true;
    }
    this.hp = totalHp(this.body);
    if (blunt && headHit) this.startConcussion();
    if (isVitalDown(this.body) || this.hp <= 0) this.die();
  }

  private startConcussion(): void {
    if (this.dead) return;
    this.concussionT = 3.6;
    this.audio.concussionRing();
  }

  private healPlayer(amount: number): void {
    healBody(this.body, amount);
    this.hp = totalHp(this.body);
  }

  private die(): void {
    this.dead = true;
    this.concussionT = 0;
    this.hp = 0;
    this.uiOpen = "death";
    this.hud.death.classList.remove("hidden");
    document.exitPointerLock();
    this.audio.koBell();
  }

  private pickupLoot(): void {
    if (!this.world || !this.playerBody) return;
    for (const ent of this.world.entities) {
      if (ent.kind !== "loot" || ent.hp <= 0) continue;
      if (ent.mesh.userData.physical) continue;
      const dx = ent.mesh.position.x - this.playerBody.position.x;
      const dz = ent.mesh.position.z - this.playerBody.position.z;
      if (Math.hypot(dx, dz) < 1.3) {
        const id = ent.lootTable[0];
        if (id) {
          this.pack.push(id);
          this.hud.note(`Picked up ${itemById(id)?.name ?? id}`);
        }
        ent.hp = 0;
        ent.mesh.visible = false;
      }
    }
    for (const ent of this.world.entities) {
      if (ent.kind !== "loot" || ent.hp <= 0 || !ent.mesh.userData.physical) continue;
      const id = ent.lootTable[0];
      if (!id || !isPouchItem(id)) continue;
      const pos = ent.body?.position ?? ent.mesh.position;
      if (Math.hypot(pos.x - this.playerBody.position.x, pos.z - this.playerBody.position.z) < 1.25) this.collectPhysicalLoot(ent);
    }
  }

  private updateInteract(input: InputFrame): void {
    if (!this.world || !this.playerBody) return;
    const p = this.playerBody.position;
    const near = (pos: THREE.Vector3, r = 2.5) => Math.hypot(p.x - pos.x, p.z - pos.z) < r;
    const nearMerchant = near(this.world.merchantPos);
    const nearShrine = near(this.world.shrinePos);
    const nearBuilder = near(this.world.builderPos);
    const nearAlchemy = near(this.world.alchemyPos, 2.15);
    const nearStation = near(this.world.stationPos, 2.2);
    const hint = "Y / E";
    const chest = this.nearestChest(2.2);
    const loot = this.nearestPhysicalLoot(1.9);
    const node = this.nearestResource(2.15);
    const stationCloser = nearStation && (!nearAlchemy || Math.hypot(p.x - this.world.stationPos.x, p.z - this.world.stationPos.z) <= Math.hypot(p.x - this.world.alchemyPos.x, p.z - this.world.alchemyPos.z));
    if (nearMerchant) this.hud.setPrompt(`[${hint}] Talk to Merchant`);
    else if (nearBuilder) this.hud.setPrompt(`[${hint}] Talk to Builder`);
    else if (stationCloser) this.hud.setPrompt(`[${hint}] Use Alchemy Station`);
    else if (nearAlchemy) this.hud.setPrompt(`[${hint}] Talk to Potion Seller`);
    else if (nearShrine) this.hud.setPrompt(`[${hint}] Open Chapel Vault`);
    else if (chest && !chest.mesh.userData.chestOpen) this.hud.setPrompt(`[${hint}] Open ${chest.name}`);
    else if (node) this.hud.setPrompt(`[${hint}] Harvest ${node.name}`);
    else if (loot) this.hud.setPrompt(`[${hint}] Pick up ${loot.name}`);
    else this.hud.setPrompt(null);

    this.lookTarget = this.findLookTarget();
    if (!this.shotLock) this.hud.inspect(this.lookTarget);
    else this.hud.inspect(null);

    if (input.potionPressed) this.drinkPotion();
    if (!input.interactPressed) return;
    if (nearMerchant) this.openMerchant();
    else if (nearBuilder) this.openBuilder();
    else if (stationCloser) this.openStation();
    else if (nearAlchemy) this.openAlchemy();
    else if (nearShrine) this.openShrine();
    else if (chest && !chest.mesh.userData.chestOpen) this.openChest(chest);
    else if (node) this.harvestNode(node, false);
    else if (loot) this.collectPhysicalLoot(loot);
  }

  private crosshairAim(origin: { x: number; y: number; z: number }): THREE.Vector3 {
    const aim = this.cameraRig.aimDir();
    const focus = this.cameraRig.camera.position.clone().addScaledVector(aim, 28);
    return focus.sub(new THREE.Vector3(origin.x, origin.y, origin.z)).normalize();
  }

  private cameraBlockDistance(): number | null {
    if (!this.playerBody) return null;
    const target = new THREE.Vector3(this.playerPos.x, this.playerPos.y + 1.35, this.playerPos.z);
    const dist = this.cameraRig.followDistance();
    const shoulder = this.cameraRig.shoulderOffset();
    const height = 0.82 + this.cameraRig.pitch * 1.45;
    const forward = this.cameraRig.forwardFlat();
    const right = this.cameraRig.rightFlat();
    const desired = target
      .clone()
      .addScaledVector(forward, -dist)
      .addScaledVector(right, shoulder);
    desired.y = target.y + height;
    const physicsHit = this.physics.raycastSegment(target, desired, this.playerBody);
    const visualHit = this.cameraVisualHit(target, desired);
    const hit = physicsHit === null ? visualHit : visualHit === null ? physicsHit : Math.min(physicsHit, visualHit);
    if (hit === null) return null;
    return Math.max(1.15, hit - 0.28);
  }

  private cameraVisualHit(from: THREE.Vector3, to: THREE.Vector3): number | null {
    const delta = to.clone().sub(from);
    const length = delta.length();
    if (length < 0.2) return null;
    const ray = new THREE.Raycaster(from, delta.multiplyScalar(1 / length), 0.15, length);
    ray.camera = this.cameraRig.camera;
    const hits = ray.intersectObjects(this.renderer.scene.children, true);
    for (const hit of hits) {
      if (this.ignoreCameraHit(hit.object)) continue;
      return hit.distance;
    }
    return null;
  }

  private ignoreCameraHit(obj: THREE.Object3D): boolean {
    if (!obj.visible) return true;
    if (obj === this.playerMesh || (this.playerMesh && this.isDescendant(obj, this.playerMesh))) return true;
    let node: THREE.Object3D | null = obj;
    while (node) {
      if (node.name === "biome-sky" || node.userData.painterly || node.userData.clutter || node.userData.pool) return true;
      if (node === this.world?.forestGround) return true;
      node = node.parent;
    }
    if (obj instanceof THREE.Mesh) {
      const mat = obj.material;
      if (!Array.isArray(mat) && mat.transparent && mat.depthWrite === false) return true;
    }
    return false;
  }

  private isDescendant(obj: THREE.Object3D, root: THREE.Object3D): boolean {
    let node: THREE.Object3D | null = obj;
    while (node) {
      if (node === root) return true;
      node = node.parent;
    }
    return false;
  }

  private findLookTarget(): TaggedEntity | null {
    if (!this.world || !this.playerBody) return null;
    const aim = this.cameraRig.aimDir();
    let best: TaggedEntity | null = null;
    let bestScore = 0.82;
    for (const ent of this.world.entities) {
      if (ent.kind === "biome" || ent.hp <= 0) continue;
      if (!this.inPlay(ent) && ent.kind !== "merchant" && ent.kind !== "shrine") continue;
      const pos = ent.body
        ? new THREE.Vector3(ent.body.position.x, ent.body.position.y, ent.body.position.z)
        : ent.mesh.position;
      this.tmp.copy(pos).sub(this.cameraRig.camera.position).normalize();
      const dot = this.tmp.dot(aim);
      const dist = pos.distanceTo(this.playerPos);
      if (dot > bestScore && dist < 10) {
        bestScore = dot;
        best = ent;
      }
    }
    return best;
  }

  private openMerchant(): void {
    this.uiOpen = "merchant";
    document.exitPointerLock();
    this.hud.merchant.classList.remove("hidden");
    this.refreshMerchant();
  }

  private refreshMerchant(): void {
    const price = (id: string) => Math.max(1, Math.ceil((itemById(id)?.value ?? 1) * (1 - shopDiscount(this.settlement))));
    const buy = [
      { id: "ember-draught", label: `Ember Draught · ${price("ember-draught")}g · fire` },
      { id: "frost-tonic", label: `Frost Tonic · ${price("frost-tonic")}g · frost` },
      { id: "heavy-mace", label: `Heavy Iron Mace · ${price("heavy-mace")}g · heavy` },
      { id: "iron-pickaxe", label: `Iron Pickaxe · ${price("iron-pickaxe")}g · mining` },
    ];
    if (this.settlement.market >= 2) buy.push({ id: "healing-draft", label: `Healing Draft · ${price("healing-draft")}g` });
    const sell = [
      ...this.pack.map((id) => ({
        id,
        label: `${itemById(id)?.name ?? id} · ${itemById(id)?.value ?? 2}g`,
      })),
      ...Object.entries(this.alchemy.pouch)
        .filter(([id, n]) => n > 0 && this.isSellableOre(id))
        .map(([id, n]) => ({
          id: `pouch:${id}`,
          label: `${itemById(id)?.name ?? id} ×${n} · ${itemById(id)?.value ?? 2}g`,
        })),
    ];
    this.hud.fillShop(
      "merchant-buy",
      "merchant-sell",
      this.gold,
      buy,
      sell,
      (id) => this.buy(id),
      (id) => this.sell(id),
    );
  }

  private buy(id: string): void {
    const item = itemById(id);
    const cost = Math.max(1, Math.ceil((item?.value ?? 1) * (1 - shopDiscount(this.settlement))));
    if (!item || this.gold < cost) {
      this.hud.note("Not enough gold");
      return;
    }
    this.gold -= cost;
    saveGold(this.gold);
    if (item.kind === "consumable") {
      this.healPlayer(28);
      const tag = item.keywords[0];
      if (tag) {
        const note = trainAffinity(this.skills, tag, 6);
        if (note) this.levelNote(note.text);
      }
      this.hud.note(`Drank ${item.name}`);
    } else {
      this.pack.push(id);
      if (item.kind === "weapon") this.equipWeapon(id);
      this.hud.note(`Bought ${item.name}`);
    }
    this.refreshMerchant();
  }

  private isSellableOre(id: string): boolean {
    return id.endsWith("-ore") || id === "ember-iron" || id === "bog-iron" || id === "ruby" || id === "frost-sapphire" || id === "emerald" || id === "void-amethyst";
  }

  private sell(id: string): void {
    if (id.startsWith("pouch:")) {
      const itemId = id.slice(6);
      const count = this.alchemy.pouch[itemId] ?? 0;
      if (count <= 0) return;
      this.alchemy.pouch[itemId] = count - 1;
      if (this.alchemy.pouch[itemId]! <= 0) delete this.alchemy.pouch[itemId];
      saveAlchemy(this.alchemy);
      this.gold += itemById(itemId)?.value ?? 2;
      saveGold(this.gold);
      this.refreshMerchant();
      return;
    }
    const idx = this.pack.indexOf(id);
    if (idx < 0) return;
    this.pack.splice(idx, 1);
    this.gold += itemById(id)?.value ?? 2;
    saveGold(this.gold);
    this.refreshMerchant();
  }

  private openBuilder(): void {
    this.uiOpen = "builder";
    document.exitPointerLock();
    this.hud.builder.classList.remove("hidden");
    this.refreshBuilder();
  }

  private refreshBuilder(): void {
    const specs: { id: UpgradeId; title: string; perk: string }[] = [
      { id: "palisade", title: "Palisade & Gate Defenses", perk: "Raises walls, watch braziers, and settlement DEF." },
      { id: "vault", title: "Chapel Vault", perk: "Adds stash slots and a higher starting gold floor." },
      { id: "market", title: "Market Stall", perk: "Adds lanterns, banners, crates, and a shop discount." },
      { id: "alchemy", title: "Alchemy Shop", perk: "Brightens the cauldron and unlocks stronger potions." },
      { id: "forge", title: "Forge & Anvil", perk: "Grants a starting weapon damage bonus." },
    ];
    this.hud.fillBuilder(
      this.gold,
      settlementDef(this.settlement),
      specs.map((spec) => {
        const tier = this.settlement[spec.id];
        const cost = upgradeCost(spec.id, tier);
        return {
          id: spec.id,
          title: `${spec.title} · Tier ${tier}/3`,
          detail: spec.perk,
          action: cost === null ? "Maxed" : `Upgrade · ${cost}g`,
          disabled: cost === null || this.gold < cost,
        };
      }).map((row) => ({ ...row, id: row.id as string })).concat([
        {
          id: "iron-pickaxe",
          title: "Iron Pickaxe",
          detail: "A mining pick for ore boulders. Also pierces armor in a fight.",
          action: this.ownedWeapons.includes("iron-pickaxe") ? "Owned" : "Buy · 24g",
          disabled: this.ownedWeapons.includes("iron-pickaxe") || this.gold < 24,
        },
      ]),
      (id) => {
        if (id === "iron-pickaxe") this.buyPickaxe();
        else this.buyUpgrade(id as UpgradeId);
      },
    );
  }

  private buyPickaxe(): void {
    if (this.ownedWeapons.includes("iron-pickaxe")) return;
    if (this.gold < 24) {
      this.hud.note("Not enough gold");
      return;
    }
    this.gold -= 24;
    saveGold(this.gold);
    this.equipWeapon("iron-pickaxe");
    this.hud.note("Bought Iron Pickaxe");
    this.refreshBuilder();
  }

  private buyUpgrade(id: UpgradeId): void {
    const tier = this.settlement[id];
    const cost = upgradeCost(id, tier);
    if (cost === null) return;
    if (this.gold < cost) {
      this.hud.note("Not enough gold");
      return;
    }
    this.gold -= cost;
    saveGold(this.gold);
    this.settlement[id] = tier + 1;
    saveSettlement(this.settlement);
    if (this.world) applySettlementVisuals(this.world.settlementRoot, this.textures, this.settlement);
    this.nudgePlayerClear();
    this.hud.note(`${id} upgraded to tier ${this.settlement[id]}`);
    this.refreshBuilder();
  }

  private openAlchemy(): void {
    this.uiOpen = "alchemy";
    document.exitPointerLock();
    this.hud.alchemy.classList.remove("hidden");
    this.refreshAlchemy();
  }

  private refreshAlchemy(): void {
    const stock = [{ id: "healing-draft", label: "Healing Draft · 10g" }];
    if (this.settlement.alchemy >= 1) {
      stock.push({ id: "ember-oil", label: "Ember Oil [Fire] · 16g" });
      stock.push({ id: "frost-tonic", label: "Frost Tonic [Ice] · 14g" });
    }
    if (this.settlement.alchemy >= 2) stock.push({ id: "ironbark-elixir", label: "Ironbark Elixir [Stone] · 18g" });
    this.hud.fillAlchemy(this.gold, stock, (id) => this.buyPotion(id));
  }

  private buyPotion(id: string): void {
    const item = itemById(id);
    if (!item || this.gold < item.value) {
      this.hud.note("Not enough gold");
      return;
    }
    this.gold -= item.value;
    saveGold(this.gold);
    this.settlement.potions.push(id);
    saveSettlement(this.settlement);
    this.hud.note(`Bottled ${item.name}`);
    this.refreshAlchemy();
  }

  private drinkPotion(): void {
    const id = this.settlement.potions.shift();
    if (!id) {
      this.hud.note("Belt is empty");
      return;
    }
    saveSettlement(this.settlement);
    const item = itemById(id);
    const heal = 22 + this.settlement.alchemy * 6 + (id === "healing-draft" ? 8 : 0);
    this.healPlayer(heal);
    const tag = item?.keywords[0];
    if (tag) {
      const note = trainAffinity(this.skills, tag, 5);
      if (note) this.levelNote(note.text);
    }
    this.hud.note(`Drank ${item?.name ?? id}`);
  }

  private liftCapNow(): number {
    return liftCapKg(this.skills) * liftPenalty(this.body) * (this.brawnT > 0 ? 1.35 : 1);
  }

  private nearestResource(radius: number): TaggedEntity | null {
    if (!this.world || !this.playerBody) return null;
    let best: TaggedEntity | null = null;
    let bestD = radius;
    for (const ent of this.world.entities) {
      if (!ent.mesh.userData.resourceNode || ent.hp <= 0 || ent.held) continue;
      const pos = ent.body?.position ?? ent.mesh.position;
      const d = Math.hypot(pos.x - this.playerBody.position.x, pos.z - this.playerBody.position.z);
      if (d < bestD) {
        bestD = d;
        best = ent;
      }
    }
    return best;
  }

  private harvestNode(ent: TaggedEntity, smashed: boolean): void {
    if (!this.world || ent.hp <= 0 || !ent.mesh.userData.resourceNode) return;
    if (this.held === ent) this.held = null;
    const pos = (ent.body?.position ?? ent.mesh.position).clone();
    const buzz = !!ent.mesh.userData.resourceBuzz;
    const crystal = ent.keywords.includes("stone") || ent.keywords.includes("frost") || ent.keywords.includes("void");
    this.audio.harvest(buzz ? "hive" : crystal ? "crystal" : "plant");
    ent.lootTable.forEach((id, i) => {
      const item = itemById(id);
      this.worldBuilder.spawnPhysicalLoot(
        this.world!,
        id,
        new THREE.Vector3(pos.x + (i - 0.5) * 0.16, Math.max(0.45, pos.y + 0.2), pos.z + 0.1),
        item?.keywords ?? ent.keywords,
        new THREE.Vector3((Math.random() - 0.5) * 2.4, smashed ? 3.1 : 2.2, (Math.random() - 0.5) * 2.4),
      );
    });
    ent.hp = 0;
    ent.mesh.visible = false;
    if (ent.body) {
      this.physics.remove(ent.body);
      ent.body = null;
    }
    this.hud.note(`${smashed ? "Smashed" : "Harvested"} ${ent.name}`);
  }

  private chipOreBoulder(ent: TaggedEntity, spark: boolean): void {
    if (!this.world) return;
    const ratio = Math.max(0, ent.hp / ent.maxHp);
    setOreShellStage(ent.mesh, ratio);
    const pos = ent.body?.position ?? ent.mesh.position;
    this.worldBuilder.spawnMiningDebris(this.world, new THREE.Vector3(pos.x, 0.35, pos.z), spark ? 3 : 2);
    this.spawnDust(pos.x, 0.35, pos.z, spark ? 1.4 : 0.9);
    if (spark) this.spawnBurst(new THREE.Vector3(pos.x, 0.55, pos.z), 0xffe08a);
    this.audio.clinkCrack(spark);
    this.hud.note(`${ent.name} cracked`);
  }

  private breakOreBoulder(ent: TaggedEntity): void {
    if (!this.world || ent.hp <= 0 && !ent.mesh.visible) return;
    if (!ent.mesh.userData.oreBoulder || ent.mesh.userData.oreBroken) return;
    ent.mesh.userData.oreBroken = true;
    const pos = new THREE.Vector3().copy(ent.body?.position ?? ent.mesh.position);
    setOreShellStage(ent.mesh, 0);
    this.worldBuilder.spawnMiningDebris(this.world, pos.clone().setY(0.4), 5);
    this.spawnDust(pos.x, 0.4, pos.z, 1.8);
    this.spawnBurst(pos.clone().setY(0.6), 0xffe08a);
    this.audio.clinkCrack(true);
    ent.lootTable.forEach((id, i) => {
      const item = itemById(id);
      this.worldBuilder.spawnPhysicalLoot(
        this.world!,
        id,
        new THREE.Vector3(pos.x + (i - 0.5) * 0.22, 0.55, pos.z + 0.12),
        item?.keywords ?? ent.keywords,
        new THREE.Vector3((i - 0.5) * 1.6, 2.8, 1.2 + Math.random()),
      );
    });
    ent.hp = 0;
    ent.mesh.visible = false;
    if (ent.body) {
      this.physics.remove(ent.body);
      ent.body = null;
    }
    this.hud.note(`${ent.name} broke open`);
  }

  private crackOreNear(x: number, z: number, speed: number, massKg: number): void {
    if (!this.world || speed < 3.4) return;
    for (const ent of this.world.entities) {
      if (!ent.mesh.userData.oreBoulder || ent.hp <= 0 || !this.inPlay(ent)) continue;
      const pos = ent.body?.position ?? ent.mesh.position;
      if (Math.hypot(pos.x - x, pos.z - z) > 1.35) continue;
      const dmg = 10 + massKg * 0.45 + speed * 1.4;
      ent.hp -= dmg;
      if (ent.hp <= 0) this.breakOreBoulder(ent);
      else this.chipOreBoulder(ent, false);
    }
  }

  private smashNodesNear(x: number, z: number, speed: number): void {
    if (!this.world || speed < 3.2) return;
    for (const ent of this.world.entities) {
      if (!ent.mesh.userData.resourceNode || ent.hp <= 0 || ent.held || !this.inPlay(ent)) continue;
      const pos = ent.body?.position ?? ent.mesh.position;
      if (Math.hypot(pos.x - x, pos.z - z) < 1.25) this.harvestNode(ent, true);
    }
  }

  private stashPouch(id: string): void {
    addPouch(this.alchemy.pouch, id);
    saveAlchemy(this.alchemy);
  }

  private usePouchItem(mode: "eat" | "brew"): void {
    const ids = Object.keys(this.alchemy.pouch).filter((id) => (this.alchemy.pouch[id] ?? 0) > 0);
    const id = ids.find((item) => (mode === "eat" ? EDIBLE.has(item) : RECIPES.some((recipe) => recipe.id === item)));
    if (!id) {
      this.hud.note(mode === "eat" ? "No food in the pouch" : "No brew in the pouch");
      return;
    }
    this.alchemy.pouch[id] = (this.alchemy.pouch[id] ?? 1) - 1;
    if ((this.alchemy.pouch[id] ?? 0) <= 0) delete this.alchemy.pouch[id];
    saveAlchemy(this.alchemy);
    this.applyConsumable(id);
  }

  private applyConsumable(id: string): void {
    const item = itemById(id);
    if (id === "wild-berries") {
      this.healPlayer(7);
      this.stamina = Math.min(maxStamina(this.skills), this.stamina + 10);
    } else if (id === "raw-honey") {
      this.healPlayer(9);
      this.stamina = Math.min(maxStamina(this.skills), this.stamina + 8);
    } else if (id === "field-pumpkin") {
      this.healPlayer(11);
      this.stamina = Math.min(maxStamina(this.skills), this.stamina + 22);
    } else if (id === "honeyed-draught") {
      this.healPlayer(30);
    } else if (id === "stamina-tonic") {
      this.stamina = maxStamina(this.skills);
    } else if (id === "herb-salve" || id === "limb-poultice") {
      const floor = id === "limb-poultice" ? 1 : 0.55;
      for (const part of ["leftArm", "rightArm", "leftLeg", "rightLeg"] as const) {
        this.body[part] = Math.max(this.body[part], PART_MAX[part] * floor);
      }
      this.concussionT = 0;
      this.healPlayer(id === "limb-poultice" ? 18 : 8);
    } else if (id === "brawn-elixir") {
      this.brawnT = 28;
    } else if (id === "fire-ward" || id === "frost-ward" || id === "venom-ward") {
      this.wardT = 26;
      if (id === "venom-ward") this.playerPoisonT = 0;
    } else if (id === "void-oil" || id === "master-brew") {
      this.oilT = 28;
      if (id === "master-brew") this.healPlayer(16);
    } else if (id === "vitality-elixir") {
      for (const part of BODY_PARTS) this.body[part] = PART_MAX[part];
      this.hp = totalHp(this.body);
      this.concussionT = 0;
      this.vitalityT = 24;
      this.stamina = maxStamina(this.skills);
    } else {
      this.healPlayer(12);
    }
    this.hud.note(`Used ${item?.name ?? id}`);
  }

  private openStation(): void {
    this.uiOpen = "station";
    document.exitPointerLock();
    this.hud.station.classList.remove("hidden");
    this.refreshStation();
  }

  private refreshStation(): void {
    const tier = this.alchemy.tier;
    const title = tier <= 0 ? "Alchemy Plot" : tier === 1 ? "Mortar & Kettle" : tier === 2 ? "Alembic & Retort" : "Arcane Crucible";
    const pouch = Object.entries(this.alchemy.pouch)
      .filter(([, n]) => n > 0)
      .map(([id, n]) => ({ label: `${itemById(id)?.name ?? id} ×${n}` }));
    const recipes = RECIPES.filter((recipe) => recipe.tier <= Math.max(1, tier) && (tier > 0 || recipe.tier === 1)).map((recipe) => ({
      id: recipe.id,
      label: `${recipe.name} · ${needsLabel(recipe.needs)}`,
      disabled: tier < recipe.tier || !canAfford(this.alchemy.pouch, recipe.needs),
    }));
    const next = STATION_COSTS.find((cost) => cost.tier === tier + 1) ?? null;
    const upgrade = next
      ? {
          label: `${needsLabel(next.needs)}${next.gold ? ` or ${next.gold} gold` : ""}`,
          action: tier <= 0 ? "Build Tier 1" : `Upgrade to Tier ${next.tier}`,
          disabled: !(canAfford(this.alchemy.pouch, next.needs) || (next.gold > 0 && this.gold >= next.gold)),
        }
      : null;
    this.hud.fillStation(
      title,
      tier <= 0 ? "Unbuilt plot beside the Potion Seller. Build a Mortar & Kettle to brew." : `Tier ${tier} station. 3 eats food, 4 uses a brew.`,
      pouch,
      tier <= 0 ? [] : recipes,
      upgrade,
      (id) => this.craftRecipe(id),
      () => this.upgradeStation(),
    );
  }

  private craftRecipe(id: string): void {
    const recipe = RECIPES.find((row) => row.id === id);
    if (!recipe || this.alchemy.tier < recipe.tier) return;
    if (!takePouch(this.alchemy.pouch, recipe.needs)) {
      this.hud.note("Missing ingredients");
      return;
    }
    addPouch(this.alchemy.pouch, recipe.id);
    saveAlchemy(this.alchemy);
    this.hud.note(`Brewed ${recipe.name}`);
    this.refreshStation();
  }

  private upgradeStation(): void {
    const next = STATION_COSTS.find((cost) => cost.tier === this.alchemy.tier + 1);
    if (!next) return;
    const paidItems = canAfford(this.alchemy.pouch, next.needs);
    if (paidItems) takePouch(this.alchemy.pouch, next.needs);
    else if (next.gold > 0 && this.gold >= next.gold) {
      this.gold -= next.gold;
      saveGold(this.gold);
    } else {
      this.hud.note("Need biome reagents or gold");
      return;
    }
    this.alchemy.tier = next.tier;
    saveAlchemy(this.alchemy);
    this.refreshStationVisual();
    this.hud.note(next.tier === 1 ? "Alchemy Station built" : `Alchemy Station upgraded to tier ${next.tier}`);
    this.refreshStation();
  }

  private refreshStationVisual(): void {
    if (!this.world) return;
    const old = this.world.settlementRoot.getObjectByName("alchemy-station");
    old?.parent?.remove(old);
    const next = makeAlchemyStation(this.alchemy.tier);
    next.position.set(VILLAGE.station.x, 0, VILLAGE.station.z);
    this.world.settlementRoot.add(next);
  }

  private openShrine(): void {
    this.uiOpen = "shrine";
    document.exitPointerLock();
    this.hud.shrine.classList.remove("hidden");
    this.refreshShrine();
  }

  private refreshShrine(): void {
    this.hud.fillShrine(
      this.pack.map((id) => ({ id, label: itemById(id)?.name ?? id })),
      this.stash.map((s) => ({ id: s.id, label: s.name })),
      (id) => {
        const idx = this.pack.indexOf(id);
        if (idx < 0) return;
        if (this.stash.length >= stashCapacity(this.settlement)) {
          this.hud.note("Chapel Vault is full");
          return;
        }
        this.pack.splice(idx, 1);
        this.stash.push(stashItemFromId(id));
        saveStash(this.stash);
        this.refreshShrine();
      },
      (index) => {
        const item = this.stash[index];
        if (!item) return;
        this.stash.splice(index, 1);
        this.pack.push(item.id);
        saveStash(this.stash);
        this.refreshShrine();
      },
    );
  }

  private updateSkillsTick(input: InputFrame, dt: number): void {
    if (this.sprintAcc > 1.2) {
      this.sprintAcc = 0;
      const note = trainSpeed(this.skills, 6);
      if (note) this.levelNote(note.text);
    }
    if (this.armored) {
      const note = trainStrength(this.skills, 0.4 * dt);
      if (note) this.levelNote(note.text);
    }
    void input;
  }

  private levelNote(text: string): void {
    this.hud.note(text);
    this.audio.chime();
  }

  private syncVisuals(dt: number): void {
    if (!this.world || !this.playerBody || !this.playerMesh) return;
    this.playerPos.set(this.playerBody.position.x, this.playerBody.position.y, this.playerBody.position.z);
    this.playerMesh.position.set(this.playerBody.position.x, this.playerBody.position.y - 0.38, this.playerBody.position.z);
    if (this.shotLock) {
      if (this.shotName === "player" || this.shotName === "player_front" || this.shotName === "knight_helm_grip" || this.shotName === "knight_helm_hands") {
        const cam = this.cameraRig.debugCam;
        this.playerMesh.rotation.y = cam
          ? Math.atan2(cam.x - this.playerMesh.position.x, cam.z - this.playerMesh.position.z) + (this.shotName === "knight_helm_grip" || this.shotName === "knight_helm_hands" ? 0.08 : 0.28)
          : 0.2;
      }
      if (this.shotName === "player_back" || this.shotName === "playerback") this.playerMesh.rotation.y = Math.PI;
      if (this.shotName === "enemies" || this.shotName === "enemies_combat") {
        for (const brain of this.world.enemies) {
          if (brain.entity.biomeId === "forest" && brain.entity.hp > 0) brain.entity.mesh.rotation.y = 0.12;
        }
      }
      if (this.shotName === "crypt" || this.shotName === "frozen_crypt" || this.shotName === "crypt_roster" || this.shotName === "draugr_lich_closeup" || this.shotName === "lich_closeup" || this.shotName === "draugr_skeleton_grips" || this.shotName === "ice_shatter") {
        for (const brain of this.world.enemies) {
          if (brain.entity.biomeId === "crypt" && brain.entity.hp > 0) {
            const cam = this.cameraRig.debugCam;
            brain.entity.mesh.rotation.y = cam
              ? Math.atan2(cam.x - brain.entity.mesh.position.x, cam.z - brain.entity.mesh.position.z)
              : 0.2;
          }
        }
      }
      if (this.shotName === "merchant" || this.shotName === "merchant_gnome") {
        const merchant = this.world.entities.find((e) => e.kind === "merchant");
        if (merchant) merchant.mesh.rotation.y = 0.18;
      }
    }
    const lightW = this.playerMesh.getObjectByName("weapon-light");
    const heavyW = this.playerMesh.getObjectByName("weapon-heavy");
    const lantern = this.playerMesh.getObjectByName("lantern");
    const holdingIce = !!this.held && (this.held.kind === "icicle" || this.held.kind === "iceblock");
    const custom = this.weaponId !== "light-blade" && this.weaponId !== "heavy-mace";
    if (lightW) lightW.visible = !holdingIce && this.weaponId === "light-blade";
    if (heavyW) heavyW.visible = !holdingIce && this.weaponId === "heavy-mace";
    this.syncHeldWeaponMesh(!holdingIce && custom);
    if (lantern) lantern.visible = !holdingIce;
    const cloak = this.playerMesh.getObjectByName("cloak");
    if (cloak) cloak.rotation.x = 0.12 + Math.sin(performance.now() * 0.004) * 0.08;
    if (!this.shotLock) {
      const moving = Math.hypot(this.playerBody.velocity.x, this.playerBody.velocity.z) > 0.35;
      this.poseLimbs(this.playerMesh, performance.now() * 0.008, moving ? 1 : 0.12);
      if (this.throwWind > 0) {
        this.throwWind = Math.max(0, this.throwWind - dt);
        const arm = this.playerMesh.getObjectByName("ArmR");
        if (arm) arm.rotation.x = ((arm.userData.restX as number | undefined) ?? 0) - this.throwWind * 4.2;
      }
      this.landSquash = Math.max(0, this.landSquash - dt);
      const squash = this.landSquash > 0 ? 1 - this.landSquash * 0.7 : 1;
      this.playerMesh.scale.set(1, squash, 1);
      for (const brain of this.world.enemies) {
        if (brain.entity.hp <= 0 || brain.state === "dead" || brain.state === "down") continue;
        const chasing = brain.state === "chase";
        this.poseLimbs(brain.entity.mesh, performance.now() * 0.007 + brain.entity.mesh.id, chasing ? 1 : 0.1);
      }
    }
    const slash = this.playerMesh.getObjectByName("slash-arc");
    if (slash) {
      this.slashT = Math.max(0, this.slashT - dt);
      slash.visible = this.slashT > 0;
      slash.rotation.z = (0.18 - this.slashT) * 6;
    }
    const animateRoot = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if (obj.userData.spin) obj.rotation.z += dt * 0.6;
        if (obj.userData.vortex) obj.rotation.z += dt * 0.85;
        if (obj.userData.flame) {
          obj.scale.y = 0.92 + Math.sin(performance.now() * 0.01 + obj.id) * 0.14;
          obj.rotation.y += dt * 1.6;
        }
        if (obj.userData.smoke && obj instanceof THREE.Sprite) {
          obj.position.y += dt * 0.16;
          if (obj.position.y > 2.5) obj.position.y = 1.55;
        }
        if (obj.userData.mist && obj instanceof THREE.Sprite) {
          obj.material.opacity = 0.2 + Math.sin(performance.now() * 0.0015 + obj.id) * 0.08;
        }
        if (obj.userData.banner) {
          obj.rotation.z = Math.sin(performance.now() * 0.002 + obj.id) * 0.07;
        }
      });
    };
    animateRoot(this.world.forestRoot);
    animateRoot(this.world.chunkRoot);
    animateRoot(this.world.cryptRoot);
    animateRoot(this.world.mireRoot);
    animateRoot(this.world.voidRoot);
    this.spawnAmbient(dt);
    for (const ent of this.world.entities) {
      if (ent.kind === "enemy" || ent.kind === "stone" || ent.kind === "crate" || ent.kind === "icicle" || ent.kind === "iceblock" || (ent.kind === "loot" && ent.body)) {
        syncEntityMesh(ent);
      }
      if (ent.kind === "loot" && ent.hp > 0 && !ent.body) {
        ent.mesh.rotation.y += dt * 1.6;
        ent.mesh.position.y = 0.4 + Math.sin(performance.now() * 0.004) * 0.08;
      }
      if (ent.kind === "chest" && ent.hp > 0 && ent.mesh.userData.chestOpen) {
        const lid = ent.mesh.getObjectByName("chest-lid");
        const cur = this.chestLidT.get(ent.id) ?? 0;
        const next = Math.min(1, cur + dt * 2.4);
        this.chestLidT.set(ent.id, next);
        if (lid) lid.rotation.x = -1.85 * next;
      }
    }
    const tNow = performance.now() * 0.001;
    for (const brain of this.world.enemies) {
      if (brain.entity.archetype !== "lich" || brain.entity.hp <= 0) continue;
      brain.entity.mesh.position.y += 0.28 + Math.sin(tNow * 2.1 + brain.entity.mesh.id) * 0.08;
      const orb = brain.entity.mesh.getObjectByName("LichOrb");
      // Blender Frost Lich already carries its sculpted orb on HandL and staff on HandR.
      if (orb) orb.rotation.y += dt * 2.4;
    }
    const moving = this.playerBody ? Math.hypot(this.playerBody.velocity.x, this.playerBody.velocity.z) > 0.4 : false;
    this.cameraRig.concussion = this.concussionT / 3.6;
    this.cameraRig.limp = legBlackCount(this.body) > 0 ? (moving ? 1 : 0.28) * legBlackCount(this.body) : 0;
    this.cameraRig.limpPhase = this.footT * Math.PI * 2.2;
    this.cameraRig.update(this.playerPos, dt, this.cameraBlockDistance());
    this.flicker(dt);
    this.updateParticles(dt);
  }

  private flicker(dt: number): void {
    if (!this.world) return;
    const t = performance.now() * 0.001;
    for (const light of this.world.lights) {
      const base = (light.userData.base as number | undefined) ?? light.intensity;
      light.userData.base = base;
      light.intensity = base * (0.78 + Math.sin(t * 11 + light.id) * 0.16 + Math.sin(t * 23 + light.id * 0.3) * 0.08);
    }
    void dt;
  }

  private ambientT = 0;

  private spawnAmbient(dt: number): void {
    if (!this.world || !this.playerBody) return;
    this.ambientT += dt;
    if (this.ambientT < 0.12) return;
    this.ambientT = 0;
    const biome = this.world.biome;
    const color = biome === "crypt" ? 0xd7f2ff : biome === "mire" ? 0x8ed86a : biome === "void" ? 0xb08cff : biome === "meadow" ? 0xf0e2a0 : biome === "woods" ? 0xb7d8a0 : biome === "town" ? 0xffd2a0 : 0xff9944;
    const mesh = new THREE.Mesh(
      biome === "void" ? new THREE.OctahedronGeometry(0.035, 0) : new THREE.SphereGeometry(biome === "crypt" ? 0.02 : 0.026, 4, 4),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: biome === "mire" ? 0.28 : 0.4,
      }),
    );
    mesh.position.set(
      this.playerBody.position.x + (Math.random() - 0.5) * 10,
      biome === "crypt" ? 1.4 + Math.random() * 1.6 : biome === "void" ? 0.8 + Math.random() : 0.5 + Math.random() * 0.8,
      this.playerBody.position.z + (Math.random() - 0.5) * 10,
    );
    this.renderer.scene.add(mesh);
    const drift = biome === "crypt" ? 0.55 : biome === "mire" ? 0.18 : biome === "void" ? 0.12 : 0.7;
    this.particles.push({
      mesh,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * (biome === "crypt" ? 0.8 : 0.35),
        biome === "mire" ? 0.08 : biome === "void" ? 0.16 : drift,
        (Math.random() - 0.5) * (biome === "crypt" ? 0.8 : 0.35),
      ),
      life: biome === "crypt" ? 2.8 : 2.1,
      float: true,
    });
  }

  private flashPart(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!(mat instanceof THREE.MeshStandardMaterial) && !(mat instanceof THREE.MeshLambertMaterial)) continue;
        const prevEmissive = mat.emissive.getHex();
        const prevIntensity = mat.emissiveIntensity;
        mat.emissive.setHex(0xff6633);
        mat.emissiveIntensity = Math.max(prevIntensity, 0.55);
        window.setTimeout(() => {
          mat.emissive.setHex(prevEmissive);
          mat.emissiveIntensity = prevIntensity;
        }, 90);
      }
    });
  }

  private poseLimbs(root: THREE.Object3D, phase: number, amount: number): void {
    const swing = Math.sin(phase) * 0.32 * amount;
    const apply = (name: string, sign: number, scale = 1) => {
      const node = root.getObjectByName(name);
      if (!node) return;
      const rest = (node.userData.restX as number | undefined) ?? node.rotation.x;
      node.rotation.x = rest + swing * sign * scale;
    };
    apply("ArmL", 1);
    apply("ArmR", -1, root.getObjectByName("WeaponSocket") && root.getObjectByName("ArmR")?.rotation.z ? 0.25 : 1);
    apply("LegL", -1);
    apply("LegR", 1);
  }

  private spawnBurst(pos: THREE.Vector3, color: number): void {
    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.08, 0.08),
        new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.5, flatShading: true }),
      );
      mesh.position.copy(pos);
      this.renderer.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3),
        life: 0.6,
      });
    }
  }

  private spawnStars(ent: TaggedEntity): void {
    this.spawnBurst(ent.mesh.position.clone().setY(1.4), 0xffee88);
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      p.life -= dt;
      if (!p.float) p.vel.y -= 9.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.spin) {
        p.mesh.rotation.x += p.spin.x * dt;
        p.mesh.rotation.y += p.spin.y * dt;
        p.mesh.rotation.z += p.spin.z * dt;
      }
      if (p.bounce && p.mesh.position.y < 0.08) {
        p.mesh.position.y = 0.08;
        p.vel.y = Math.abs(p.vel.y) * 0.38;
        p.vel.x *= 0.72;
        p.vel.z *= 0.72;
      }
      if (p.fade && p.mesh.material instanceof THREE.Material && "opacity" in p.mesh.material) {
        const maxLife = p.maxLife ?? 1;
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p.life / maxLife) * 0.9;
      }
      p.mesh.visible = p.life > 0;
    }
    this.particles = this.particles.filter((p) => {
      if (p.life > 0) return true;
      this.renderer.scene.remove(p.mesh);
      return false;
    });
  }

  private updateHud(): void {
    this.hud.updateBody(this.body, this.stamina, maxStamina(this.skills));
    this.hud.updateSkills(this.skills, this.liftCapNow());
    this.hud.setInjuryFx(this.concussionT > 0, vitalRatio(this.body) < 0.4);
    if (this.playerBody && this.world) {
      const px = this.playerBody.position.x;
      const pz = this.playerBody.position.z;
      const homeAngle = Math.atan2(-px, -pz) - this.cameraRig.yaw;
      this.hud.setCompass(homeAngle);
      this.hud.drawWorldMap(this.world.seed, chunkCoord(px), chunkCoord(pz));
    }
    const heldWeapon = itemById(this.weaponId);
    const weaponLabel = heldWeapon
      ? `${heldWeapon.rarity ? heldWeapon.rarity[0]!.toUpperCase() + heldWeapon.rarity.slice(1) : "Common"} ${heldWeapon.rarity === "legendary" ? legendaryPrefix(heldWeapon.keywords) + " " : ""}${heldWeapon.name} · ${heldWeapon.archetype ?? "weapon"} · ${formatTags(heldWeapon.keywords)}`
      : this.weaponId;
    this.hud.setWeaponTone(WEAPON_RARITY_COLOR[heldWeapon?.rarity ?? "common"]);
    this.hud.setLoadout(
      weaponLabel,
      this.armored ? "Heavy Plates" : "Light Tunic",
      this.held ? `Holding ${this.held.name} (${this.held.massKg.toFixed(0)} kg)` : "",
      `${this.settlement.potions.length ? `Belt ${this.settlement.potions.map((id) => itemById(id)?.name ?? id).join(", ")} · H drink` : "Belt empty · H drink"} · 3 eat · 4 brew`,
    );
  }

  private exposeDebug(): void {
    const api = {
      ready: true,
      get seed() {
        return (window as unknown as { __game: Game }).__game.seed;
      },
      get biome() {
        return (window as unknown as { __game: Game }).__game.world?.biome ?? "town";
      },
      get hp() {
        return (window as unknown as { __game: Game }).__game.hp;
      },
      get body() {
        return { ...(window as unknown as { __game: Game }).__game.body };
      },
      get race() {
        return (window as unknown as { __game: Game }).__game.race;
      },
      setRace: (race: PlayerRace) => this.setRace(race),
      hurtPart: (part: BodyPartId, amount: number, blunt = false) => this.hurtPlayer(amount, [part], blunt),
      injury: () => ({
        concussion: this.concussionT,
        limp: legBlackCount(this.body),
        move: movePenalty(this.body),
        jump: jumpPenalty(this.body),
        attack: attackPenalty(this.body),
        swing: swingSpeedPenalty(this.body),
        lift: this.liftCapNow(),
        throw: throwPenalty(this.body),
        vital: vitalRatio(this.body),
        armsBlack: armBlackCount(this.body),
      }),
      get stamina() {
        return (window as unknown as { __game: Game }).__game.stamina;
      },
      get entityCount() {
        return (window as unknown as { __game: Game }).__game.world?.entities.length ?? 0;
      },
      get skills() {
        return (window as unknown as { __game: Game }).__game.skills;
      },
      start: () => void this.beginPlay(),
      teleportCrypt: () => this.debugTeleport("crypt"),
      teleportForest: () => this.debugTeleport("forest"),
      teleportMire: () => this.debugTeleport("mire"),
      teleportVoid: () => this.debugTeleport("void"),
      teleportMeadow: () => this.debugTeleport("meadow"),
      teleportWoods: () => this.debugTeleport("woods"),
      returnToTown: () => this.returnToTown(),
      stream: () => ({
        loaded: this.streamer?.loadedCount ?? 0,
        biomes: this.streamer?.loadedBiomes() ?? [],
      }),
      worldMap: () => warMapSnapshot(this.seed),
      danger: () => {
        const p = this.playerBody?.position;
        const cx = p ? chunkCoord(p.x) : 0;
        const cz = p ? chunkCoord(p.z) : 0;
        return { chunkX: cx, chunkZ: cz, tier: dangerTier(cx, cz), biome: this.world?.biome ?? "town" };
      },
      toggleMap: () => this.hud.toggleWorldMap(),
      openNearestChest: () => {
        const chest = this.nearestChest(8);
        if (chest) this.openChest(chest);
        return chest?.name ?? null;
      },
      smashNearestChest: () => {
        const chest = this.nearestChest(8);
        if (chest) this.smashChest(chest);
        return chest?.name ?? null;
      },
      snapshot: () => this.debugSnapshot(),
      lootProfile: (maxHp: number, rarity: EnemyRarity) => lootProfile(maxHp, rarity),
      slay: (archetype: string) => this.debugSlay(archetype),
      openMerchant: () => this.openMerchant(),
      openShrine: () => this.openShrine(),
      openBuilder: () => this.openBuilder(),
      openAlchemy: () => this.openAlchemy(),
      openStation: () => this.openStation(),
      harvestNearest: () => {
        const node = this.nearestResource(8);
        if (node) this.harvestNode(node, false);
        return node?.name ?? null;
      },
      smashNearestNode: () => {
        const node = this.nearestResource(8);
        if (node) this.harvestNode(node, true);
        return node?.name ?? null;
      },
      resources: () =>
        (this.world?.entities ?? [])
          .filter((ent) => ent.mesh.userData.resourceNode && ent.hp > 0)
          .map((ent) => ({
            name: ent.name,
            id: ent.mesh.userData.resourceNode,
            biome: ent.biomeId,
            x: ent.body?.position.x ?? ent.mesh.position.x,
            z: ent.body?.position.z ?? ent.mesh.position.z,
            liftable: ent.liftable,
          })),
      pouch: () => ({ ...this.alchemy.pouch }),
      station: () => ({
        tier: this.alchemy.tier,
        x: this.world?.stationPos.x ?? 0,
        z: this.world?.stationPos.z ?? 0,
        sellerX: this.world?.alchemyPos.x ?? 0,
        sellerZ: this.world?.alchemyPos.z ?? 0,
      }),
      ores: () =>
        (this.world?.entities ?? [])
          .filter((ent) => ent.mesh.userData.oreBoulder && ent.hp > 0)
          .map((ent) => ({
            name: ent.name,
            biome: ent.biomeId,
            hp: ent.hp,
            maxHp: ent.maxHp,
            x: ent.body?.position.x ?? ent.mesh.position.x,
            z: ent.body?.position.z ?? ent.mesh.position.z,
            ore: ent.lootTable[0],
            gem: ent.lootTable[1],
          })),
      equipPickaxe: () => this.equipWeapon("iron-pickaxe"),
      swing: () => {
        const weapon = itemById(this.weaponId);
        if (!weapon) return;
        this.meleeHit(weapon.damage, weapon.blunt, weapon.keywords);
      },
      grantPouch: (id: string, n = 1) => {
        addPouch(this.alchemy.pouch, id, n);
        saveAlchemy(this.alchemy);
      },
      buildStation: () => this.upgradeStation(),
      craft: (id: string) => this.craftRecipe(id),
      usePouch: (mode: "eat" | "brew") => this.usePouchItem(mode),
      inspectNearest: () => {
        this.lookTarget = this.findLookTarget();
        this.hud.inspect(this.lookTarget ?? this.world?.entities.find((e) => e.kind === "tree") ?? null);
      },
      newRun: () => this.newRun(),
      shot: (name: string) => this.debugShot(name),
      shatterIce: () => this.debugShatterIce(),
      pos: () => {
        const p = this.playerBody?.position;
        return p ? { x: p.x, y: p.y, z: p.z } : { x: 0, y: 0, z: 0 };
      },
      vel: () => {
        const v = this.playerBody?.velocity;
        return v ? { x: v.x, y: v.y, z: v.z } : { x: 0, y: 0, z: 0 };
      },
      holding: () => this.held?.name ?? null,
      stuck: () => this.stuck,
      setPos: (x: number, y: number, z: number) => {
        if (!this.playerBody) return;
        this.playerBody.position.set(x, y, z);
        this.playerBody.velocity.set(0, 0, 0);
      },
      face: (x: number, z: number) => {
        if (!this.playerBody) return;
        const dx = x - this.playerBody.position.x;
        const dz = z - this.playerBody.position.z;
        this.cameraRig.yaw = Math.atan2(-dx, -dz);
        if (this.playerMesh) this.playerMesh.rotation.y = Math.atan2(dx, dz);
      },
      liftNearest: () => this.tryLift(),
      throwHeld: () => this.throwHeld(),
      closeUi: () => this.closeUi(),
      unstuck: () => this.unstuckPlayer(),
      liftableNear: () => {
        if (!this.world || !this.playerBody) return null;
        let best: { name: string; x: number; z: number; massKg: number } | null = null;
        let bestD = 99;
        for (const ent of this.world.entities) {
          if (!ent.liftable || !ent.body || ent.held || ent.hp <= 0) continue;
          const d = Math.hypot(ent.body.position.x - this.playerBody.position.x, ent.body.position.z - this.playerBody.position.z);
          if (d < bestD) {
            bestD = d;
            best = { name: ent.name, x: ent.body.position.x, z: ent.body.position.z, massKg: ent.massKg };
          }
        }
        return best;
      },
    };
    (window as unknown as { __LEVELS__: typeof api; __game: Game }).__LEVELS__ = api;
    (window as unknown as { __game: Game }).__game = this;
    void KEYWORDS;
  }

  private placeEnemy(archetype: string, x: number, z: number, index = 0): void {
    if (!this.world) return;
    const matches = this.world.enemies.filter((e) => e.entity.archetype === archetype && e.entity.hp > 0);
    const brain = matches[index] ?? matches[0];
    if (!brain?.entity.body) return;
    brain.entity.body.position.set(x, enemyBodyHeight(brain.entity.archetype) * brain.entity.mesh.scale.y, z);
    brain.entity.body.velocity.set(0, 0, 0);
    brain.home.set(x, 0, z);
  }

  private hideCryptExtras(keep: Array<[string, number]>): void {
    if (!this.world) return;
    const seen = new Map<string, number>();
    for (const brain of this.world.enemies) {
      if (brain.entity.biomeId !== "crypt") continue;
      const n = seen.get(brain.entity.archetype ?? "") ?? 0;
      seen.set(brain.entity.archetype ?? "", n + 1);
      const allowed = keep.find(([archetype]) => archetype === brain.entity.archetype)?.[1] ?? 0;
      brain.entity.mesh.visible = n < allowed && brain.entity.hp > 0;
    }
  }

  private clearShotParticles(): void {
    for (const p of this.particles) this.renderer.scene.remove(p.mesh);
    this.particles = [];
  }

  private advanceParticles(seconds: number): void {
    const steps = 10;
    const dt = seconds / steps;
    for (let i = 0; i < steps; i++) this.updateParticles(dt);
  }

  private restoreCryptEnemies(): void {
    if (!this.world) return;
    for (const brain of this.world.enemies) {
      if (brain.entity.biomeId !== "crypt") continue;
      brain.state = "idle";
      brain.entity.hp = brain.entity.maxHp;
      brain.entity.mesh.visible = true;
      if (brain.entity.parts) {
        for (const part of brain.entity.parts) {
          part.mesh.visible = true;
          part.severed = false;
          part.hp = part.maxHp;
        }
      }
      if (brain.entity.body) {
        brain.entity.body.collisionResponse = true;
        brain.entity.body.velocity.set(0, 0, 0);
      }
    }
  }

  private syncEnemyMeshes(): void {
    if (!this.world) return;
    for (const brain of this.world.enemies) syncEntityMesh(brain.entity);
  }

  private debugSlay(archetype: string): string | null {
    if (!this.world) return null;
    const brain = this.world.enemies.find((e) => e.entity.archetype === archetype && e.entity.hp > 0);
    if (!brain) return null;
    syncEntityMesh(brain.entity);
    this.killEnemy(brain.entity, brain);
    return brain.entity.name;
  }

  private debugShatterIce(): void {
    if (!this.world) return;
    const brain = this.world.enemies.find((e) => e.entity.archetype === "ice_skeleton" && e.entity.hp > 0);
    if (!brain) return;
    syncEntityMesh(brain.entity);
    this.killEnemy(brain.entity, brain);
  }

  private debugShot(name: string): void {
    if (!this.playerBody) return;
    this.closeUi();
    this.renderer.forceCrisp(true);
    this.shotLock = true;
    const shot = name
      .replace(/^pass[234]_/, "")
      .replace(/^m2p1_/, "")
      .replace(/^m2p15_/, "")
      .replace(/^m2p2_/, "")
      .replace(/^m36_/, "")
      .replace(/^m35_/, "")
      .replace(/^m3_/, "")
      .replace(/_portal$/, "")
      .replace(/\.png$/, "");
    this.shotName = shot;
    const m2Close = name.startsWith("m2p1_") || name.startsWith("m2p15_");
    const villageShot = name.startsWith("m2p2_") || shot === "settlement_polish";
    const m3Shot = name.startsWith("m3_") || name.startsWith("m35_") || name.startsWith("m36_");
    const showHud = shot === "forest" || shot === "forest_overview" || shot === "player_back" || shot === "playerback" || shot === "enemies" || shot === "enemies_combat" || shot === "upgrade_panel";
    this.hud.showHud(showHud);
    this.hud.inspect(null);
    const cam = this.cameraRig;
    cam.debugDist = null;
    cam.debugCam = null;
    const playerShot = shot === "player" || shot === "player_front" || shot === "player_back" || shot === "playerback" || shot === "forest" || shot === "forest_overview" || shot === "knight_helm_grip" || shot === "knight_helm_hands" || shot === "knight_grab_ice" || shot === "knight_grab_icicle" || shot === "crypt_combat_physics";
    if (this.playerMesh) this.playerMesh.visible = playerShot;
    if (shot === "forest" || shot === "forest_overview") {
      this.debugTeleport("forest");
      if (!this.armored) this.toggleArmor();
      this.playerBody.position.set(0.2, 1.1, 8.2);
      cam.debugCam = { x: 8.6, y: 5.8, z: 19.4, lx: 0.2, ly: 2.4, lz: -2.6 };
    } else if (shot === "player" || shot === "player_front") {
      this.debugTeleport("forest");
      if (!this.armored) this.toggleArmor();
      this.weaponId = "light-blade";
      this.playerBody.position.set(0.0, 1.1, 6.05);
      cam.debugCam = { x: 1.72, y: 1.48, z: 8.55, lx: 0.0, ly: 1.08, lz: 6.05 };
      if (this.playerMesh) {
        this.playerMesh.visible = true;
        this.playerMesh.rotation.y = Math.atan2(1.42, 2.5) + 0.28;
      }
    } else if (shot === "player_back" || shot === "playerback") {
      this.debugTeleport("forest");
      if (!this.armored) this.toggleArmor();
      this.weaponId = "light-blade";
      this.playerBody.position.set(0.02, 1.1, 4.85);
      if (this.playerMesh) {
        this.playerMesh.visible = true;
        this.playerMesh.rotation.y = Math.PI;
      }
      cam.yaw = 0;
      cam.debugCam = { x: 0.95, y: 1.78, z: 7.55, lx: 0.02, ly: 1.18, lz: 1.6 };
    } else if (shot === "enemies" || shot === "enemies_combat") {
      this.debugTeleport("forest");
      this.playerBody.position.set(-8.2, 1.1, 11.2);
      this.placeEnemy("goblin", -1.15, 4.45);
      this.placeEnemy("brute", 1.25, 4.05);
      for (const brain of this.world?.enemies ?? []) {
        if (brain.entity.biomeId === "forest" && brain.entity.hp > 0) {
          brain.entity.mesh.rotation.y = 0.12;
          brain.entity.body?.velocity.set(0, 0, 0);
        }
      }
      cam.debugCam = { x: 0.35, y: 1.55, z: 7.55, lx: 0.05, ly: 1.18, lz: 4.15 };
    } else if (shot === "merchant" || shot === "merchant_gnome") {
      this.debugTeleport("forest");
      this.playerBody.position.set(-1.2, 1.1, 8.2);
      const merchant = this.world?.entities.find((e) => e.kind === "merchant");
      if (merchant) merchant.mesh.rotation.y = 0.18;
      cam.debugCam = { x: -6.45, y: 1.18, z: 6.45, lx: -4.95, ly: 0.92, lz: 3.85 };
    } else if (shot === "crypt" || shot === "frozen_crypt") {
      this.debugTeleport("crypt");
      this.playerBody.position.set(-8.4, 1.1, -66.4);
      this.placeEnemy("skeleton", 0.35, -76.1);
      const skel = this.world?.enemies.find((e) => e.entity.archetype === "skeleton" && e.entity.hp > 0);
      if (skel) {
        skel.entity.mesh.rotation.y = 0.22;
        skel.entity.body?.velocity.set(0, 0, 0);
      }
      cam.debugCam = { x: 4.6, y: 2.55, z: -68.6, lx: -0.4, ly: 1.85, lz: -80.4 };
    } else if (shot === "shrine" || shot === "home_base") {
      this.debugTeleport("forest");
      this.playerBody.position.set(0.4, 1.1, 8.4);
      cam.debugCam = { x: 7.15, y: 2.05, z: 6.55, lx: 4.4, ly: 1.55, lz: 3.6 };
    } else if (shot === "village_overview") {
      this.debugTeleport("forest");
      this.playerBody.position.set(0.2, 1.1, 6.4);
      cam.debugCam = { x: 13.6, y: 11.4, z: 15.2, lx: -0.2, ly: 1.0, lz: -1.4 };
    } else if (shot === "builder_workshop") {
      this.debugTeleport("forest");
      this.playerBody.position.set(-4.2, 1.1, 1.2);
      cam.debugCam = { x: -7.55, y: 1.62, z: 1.85, lx: -8.25, ly: 1.05, lz: -0.85 };
      const builder = this.world?.entities.find((e) => e.kind === "builder");
      if (builder && cam.debugCam) {
        builder.mesh.rotation.y = Math.atan2(cam.debugCam.x - builder.mesh.position.x, cam.debugCam.z - builder.mesh.position.z);
      }
    } else if (shot === "alchemy_shop") {
      this.debugTeleport("forest");
      this.playerBody.position.set(4.6, 1.1, 3.4);
      cam.debugCam = { x: 6.55, y: 1.78, z: 5.85, lx: 8.15, ly: 1.05, lz: 2.85 };
      const seller = this.world?.entities.find((e) => e.kind === "apothecary");
      if (seller && cam.debugCam) {
        seller.mesh.rotation.y = Math.atan2(cam.debugCam.x - seller.mesh.position.x, cam.debugCam.z - seller.mesh.position.z);
      }
    } else if (shot === "merchant_square") {
      this.debugTeleport("forest");
      this.playerBody.position.set(-1.4, 1.1, 6.6);
      cam.debugCam = { x: -2.55, y: 1.72, z: 6.65, lx: -5.15, ly: 0.98, lz: 3.72 };
      const merchant = this.world?.entities.find((e) => e.kind === "merchant");
      if (merchant && cam.debugCam) {
        merchant.mesh.rotation.y = Math.atan2(cam.debugCam.x - merchant.mesh.position.x, cam.debugCam.z - merchant.mesh.position.z);
      }
    } else if (shot === "upgrade_panel") {
      this.debugTeleport("forest");
      this.playerBody.position.set(-7.4, 1.1, 0.4);
      cam.debugCam = { x: -6.3, y: 1.8, z: 1.4, lx: -8.2, ly: 1.15, lz: -0.7 };
      this.openBuilder();
    } else if (shot === "knight_helm_grip" || shot === "knight_helm_hands") {
      this.debugTeleport("forest");
      if (!this.armored) this.toggleArmor();
      this.weaponId = "light-blade";
      this.playerBody.position.set(0.0, 1.1, 6.05);
      this.playerBody.velocity.set(0, 0, 0);
      cam.debugCam = shot === "knight_helm_hands"
        ? { x: 0.92, y: 2.18, z: 7.55, lx: 0.04, ly: 1.92, lz: 6.08 }
        : { x: 0.78, y: 2.02, z: 7.62, lx: 0.04, ly: 1.92, lz: 6.08 };
      if (this.playerMesh) {
        this.playerMesh.visible = true;
        this.playerMesh.position.set(0.0, 0.72, 6.05);
        this.playerMesh.rotation.y = Math.atan2(0.22, 1.13) + 0.08;
        setCharacterHands(this.playerMesh, "lantern", "weapon");
      }
    } else if (shot === "crypt_roster") {
      this.debugTeleport("crypt");
      this.restoreCryptEnemies();
      this.playerBody.position.set(-8.2, 1.1, -68.2);
      this.placeEnemy("ice_skeleton", -1.55, -76.05, 0);
      this.placeEnemy("draugr", 1.55, -76.15, 0);
      this.placeEnemy("lich", 0.02, -77.85, 0);
      this.hideCryptExtras([["ice_skeleton", 1], ["draugr", 1], ["lich", 1]]);
      this.syncEnemyMeshes();
      cam.debugCam = { x: 0.08, y: 1.92, z: -73.15, lx: 0.02, ly: 1.28, lz: -76.7 };
    } else if (shot === "draugr_lich_closeup") {
      this.debugTeleport("crypt");
      this.restoreCryptEnemies();
      this.playerBody.position.set(-7.6, 1.1, -70.4);
      this.placeEnemy("draugr", -0.85, -76.05, 0);
      this.placeEnemy("lich", 0.95, -76.25, 0);
      this.hideCryptExtras([["draugr", 1], ["lich", 1]]);
      this.syncEnemyMeshes();
      cam.debugCam = { x: 0.18, y: 1.78, z: -73.55, lx: 0.04, ly: 1.52, lz: -76.15 };
    } else if (shot === "lich_closeup") {
      this.debugTeleport("crypt");
      this.restoreCryptEnemies();
      this.playerBody.position.set(-7.6, 1.1, -70.4);
      this.placeEnemy("lich", 0.02, -76.15, 0);
      this.hideCryptExtras([["lich", 1]]);
      this.syncEnemyMeshes();
      cam.debugCam = { x: 0.72, y: 2.12, z: -74.15, lx: 0.04, ly: 1.88, lz: -76.12 };
    } else if (shot === "draugr_skeleton_grips") {
      this.debugTeleport("crypt");
      this.restoreCryptEnemies();
      this.playerBody.position.set(-7.6, 1.1, -70.4);
      this.placeEnemy("draugr", -0.72, -76.05, 0);
      this.placeEnemy("ice_skeleton", 0.78, -76.12, 0);
      this.hideCryptExtras([["draugr", 1], ["ice_skeleton", 1]]);
      this.syncEnemyMeshes();
      cam.debugCam = { x: 1.15, y: 1.58, z: -74.35, lx: 0.02, ly: 1.32, lz: -76.08 };
    } else if (shot === "ice_shatter") {
      this.debugTeleport("crypt");
      this.restoreCryptEnemies();
      this.clearShotParticles();
      this.playerBody.position.set(-7.8, 1.1, -70.2);
      this.placeEnemy("ice_skeleton", 0.02, -76.15, 0);
      this.hideCryptExtras([["ice_skeleton", 1]]);
      this.syncEnemyMeshes();
      cam.debugCam = { x: 1.45, y: 1.62, z: -73.55, lx: 0.02, ly: 1.05, lz: -76.15 };
      this.debugShatterIce();
      this.advanceParticles(0.34);
    } else if (shot === "crypt_icicles_blocks") {
      this.debugTeleport("crypt");
      this.restoreCryptEnemies();
      this.playerBody.position.set(-7.4, 1.1, -70.6);
      this.hideCryptExtras([["ice_skeleton", 1], ["draugr", 1], ["lich", 1]]);
      this.syncEnemyMeshes();
      cam.debugCam = { x: 0.15, y: 3.35, z: -70.4, lx: 0.05, ly: 2.55, lz: -80.2 };
    } else if (shot === "knight_grab_ice" || shot === "knight_grab_icicle") {
      this.debugTeleport("crypt");
      this.restoreCryptEnemies();
      this.hideCryptExtras([]);
      if (!this.armored) this.toggleArmor();
      this.cameraRig.yaw = 0;
      this.cameraRig.pitch = -0.08;
      const icicle = this.world?.entities.find((e) => e.kind === "icicle" && e.liftable && e.hp > 0 && !e.mesh.userData.hanging);
      const ix = icicle?.body?.position.x ?? -2.8;
      const iz = icicle?.body?.position.z ?? -76.2;
      this.playerBody.position.set(ix, 1.1, iz + 1.05);
      this.playerBody.velocity.set(0, 0, 0);
      if (this.playerMesh) {
        this.playerMesh.visible = true;
        this.playerMesh.position.set(ix, 0.72, iz + 1.05);
        this.playerMesh.rotation.y = Math.PI;
        setCharacterHands(this.playerMesh, "grab", "grab");
      }
      this.tryLift();
      if (this.playerMesh) this.playerMesh.position.set(ix, 0.72, iz + 1.05);
      this.updateHeld();
      cam.debugCam = shot === "knight_grab_icicle"
        ? { x: ix + 1.15, y: 1.78, z: iz - 0.15, lx: ix - 0.08, ly: 1.42, lz: iz + 0.55 }
        : { x: ix + 1.35, y: 1.72, z: iz - 1.55, lx: ix + 0.04, ly: 1.22, lz: iz + 0.55 };
    } else if (shot === "icicle_block_shatter") {
      this.debugTeleport("crypt");
      this.restoreCryptEnemies();
      this.clearShotParticles();
      this.hideCryptExtras([]);
      const block = this.world?.entities.find((e) => e.kind === "iceblock" && e.hp > 0);
      if (block?.body) {
        block.body.position.set(0.05, 0.42, -76.15);
        block.mesh.position.set(0.05, 0.42, -76.15);
        this.shatterIceProp(block);
      }
      this.advanceParticles(0.26);
      cam.debugCam = { x: 1.85, y: 1.42, z: -74.05, lx: 0.05, ly: 0.72, lz: -76.15 };
    } else if (shot === "crypt_combat_physics") {
      this.debugTeleport("crypt");
      this.restoreCryptEnemies();
      this.clearShotParticles();
      if (!this.armored) this.toggleArmor();
      this.playerBody.position.set(-1.85, 1.1, -74.15);
      this.placeEnemy("draugr", 0.55, -76.55, 0);
      this.hideCryptExtras([["draugr", 1]]);
      this.syncEnemyMeshes();
      const draugr = this.world?.enemies.find((e) => e.entity.archetype === "draugr" && e.entity.hp > 0);
      if (draugr) draugr.entity.mesh.rotation.y = 0.35;
      const block = this.world?.entities.find((e) => e.kind === "iceblock" && e.hp > 0 && e.massKg < 24);
      if (block?.body && this.playerMesh) {
        this.playerMesh.visible = true;
        this.playerMesh.position.set(-1.85, 0.72, -74.15);
        this.playerMesh.rotation.y = Math.atan2(0.55 - -1.85, -76.55 - -74.15);
        block.body.wakeUp();
        block.body.position.set(0.18, 1.08, -76.18);
        block.body.velocity.set(0.6, 0.05, -2.8);
        bodyMeta(block.body).thrown = true;
        this.checkThrows();
        this.syncEnemyMeshes();
        if (block.body) {
          block.body.position.set(0.22, 1.02, -76.22);
          syncEntityMesh(block);
        }
      }
      cam.debugCam = { x: 2.15, y: 1.58, z: -73.95, lx: 0.15, ly: 1.12, lz: -76.35 };
    } else if (shot === "settlement_polish") {
      this.debugTeleport("forest");
      this.playerBody.position.set(0.4, 1.1, 6.2);
      const merchant = this.world?.entities.find((e) => e.kind === "merchant");
      if (merchant) merchant.mesh.rotation.y = 0.35;
      cam.debugCam = { x: 0.35, y: 3.55, z: 11.15, lx: -0.85, ly: 1.55, lz: 1.85 };
    }
    if (m2Close && cam.debugCam) {
      if (shot === "player_front") {
        cam.debugCam = { x: 1.35, y: 1.42, z: 8.05, lx: 0.0, ly: 1.12, lz: 6.05 };
      } else if (shot === "player_back") {
        cam.debugCam = { x: 0.72, y: 1.7, z: 6.85, lx: 0.02, ly: 1.2, lz: 2.4 };
      } else if (shot === "merchant_gnome") {
        cam.debugCam = { x: -6.15, y: 1.22, z: 5.85, lx: -5.15, ly: 0.95, lz: 3.85 };
      } else if (shot === "enemies_combat") {
        cam.debugCam = { x: 0.45, y: 1.58, z: 7.65, lx: 0.2, ly: 1.18, lz: 4.15 };
      } else if (shot === "frozen_crypt") {
        cam.debugCam = { x: 2.4, y: 2.15, z: -72.4, lx: 0.1, ly: 1.55, lz: -76.4 };
      }
    }
    this.playerBody.velocity.set(0, 0, 0);
    if (this.playerMesh) this.playerMesh.visible = playerShot && !villageShot;
    if (this.world) {
      const inCrypt = shot === "crypt" || shot === "frozen_crypt" || shot === "crypt_roster" || shot === "draugr_lich_closeup" || shot === "lich_closeup" || shot === "draugr_skeleton_grips" || shot === "ice_shatter" || shot === "crypt_icicles_blocks" || shot === "knight_grab_ice" || shot === "knight_grab_icicle" || shot === "icicle_block_shatter" || shot === "crypt_combat_physics";
      this.world.forestRoot.visible = !inCrypt;
      this.world.cryptRoot.visible = inCrypt;
      if (!inCrypt) {
        for (const child of this.world.forestRoot.children) child.visible = true;
      }
    }
    const closeupEarly = shot === "player" || shot === "player_front" || shot === "player_back" || shot === "playerback" || shot === "enemies" || shot === "enemies_combat" || shot === "merchant" || shot === "merchant_gnome" || shot === "shrine" || shot === "home_base" || shot === "knight_helm_grip" || shot === "knight_helm_hands";
    if (cam.debugCam && this.world && !villageShot && shot !== "settlement_polish") {
      const cx = cam.debugCam.x;
      const cz = cam.debugCam.z;
      for (const child of this.world.forestRoot.children) {
        if (child === this.world.forestGround || child.name === "cobble-paths" || child.name === "settlement") continue;
        const px = child.position.x;
        const pz = child.position.z;
        const keepStructure =
          Math.hypot(px - 4.4, pz - 3.6) < 1.7 ||
          Math.hypot(px + 5.4, pz - 3.8) < 2.1 ||
          Math.hypot(px, pz + 12) < 2.2;
        if (keepStructure) continue;
        if (closeupEarly && shot !== "enemies" && shot !== "enemies_combat" && Math.hypot(px - cx, pz - cz) < 5.4) child.visible = false;
        else if (Math.hypot(px - cx, pz - cz) < 2.2) child.visible = false;
      }
      if (this.shotName === "crypt" || this.shotName === "frozen_crypt" || this.shotName === "crypt_roster" || this.shotName === "draugr_lich_closeup" || this.shotName === "lich_closeup" || this.shotName === "draugr_skeleton_grips" || this.shotName === "ice_shatter" || this.shotName === "icicle_block_shatter" || this.shotName === "crypt_combat_physics" || this.shotName === "knight_grab_ice" || this.shotName === "knight_grab_icicle") {
        for (const ent of this.world.entities) {
          if (ent.kind !== "crystal") continue;
          ent.mesh.visible = false;
        }
      } else {
        for (const ent of this.world.entities) {
          if (ent.kind === "crystal") ent.mesh.visible = true;
        }
      }
      if (closeupEarly) {
        for (const ent of this.world.entities) {
          if (ent.kind !== "stone" && ent.kind !== "crate") continue;
          const hide = shot !== "enemies" && shot !== "enemies_combat" && Math.hypot(ent.mesh.position.x - cx, ent.mesh.position.z - cz) < 5.4;
          ent.mesh.visible = !hide;
        }
      } else {
        for (const ent of this.world.entities) {
          if (ent.kind === "stone" || ent.kind === "crate") ent.mesh.visible = ent.hp > 0;
        }
      }
    }
    if (!this.shotFill) {
      this.shotFill = new THREE.PointLight(0xe4f0ff, 2.4, 10, 2);
      this.renderer.scene.add(this.shotFill);
    }
    const closeup = shot === "player" || shot === "player_front" || shot === "player_back" || shot === "playerback" || shot === "enemies" || shot === "enemies_combat" || shot === "merchant" || shot === "merchant_gnome" || shot === "crypt" || shot === "frozen_crypt" || shot === "shrine" || shot === "home_base" || villageShot || m3Shot;
    if (cam.debugCam) {
      this.shotFill.visible = closeup && shot !== "village_overview" && shot !== "upgrade_panel";
      const hero = shot === "player" || shot === "player_front" || shot === "player_back" || shot === "playerback" || shot === "knight_helm_grip" || shot === "knight_helm_hands";
      this.shotFill.intensity = hero ? 0.88 : shot === "settlement_polish" ? 1.25 : shot === "merchant" || shot === "merchant_gnome" ? 0.46 : shot === "crypt" || shot === "frozen_crypt" || shot === "crypt_roster" || shot === "draugr_lich_closeup" || shot === "lich_closeup" || shot === "draugr_skeleton_grips" || shot === "ice_shatter" || shot === "crypt_icicles_blocks" || shot === "knight_grab_ice" || shot === "knight_grab_icicle" || shot === "icicle_block_shatter" || shot === "crypt_combat_physics" ? 0.82 : shot === "enemies" || shot === "enemies_combat" ? 0.68 : 0.52;
      this.shotFill.position.set(cam.debugCam.x + 0.35, cam.debugCam.y + 0.55, cam.debugCam.z);
    }
  }

  private debugTeleport(biome: "forest" | "crypt" | "mire" | "void" | "meadow" | "woods"): void {
    if (!this.playerBody || !this.world) return;
    if (this.playerMesh) this.playerMesh.visible = true;
    let x = 0;
    let z = 7.5;
    if (biome === "meadow") {
      z = -48;
    } else if (biome === "woods") {
      z = -140;
    } else if (biome === "crypt" || biome === "mire" || biome === "void" || biome === "forest") {
      const found = findBiomeChunk(this.world.seed, biome, 6);
      if (found) {
        x = found.cx * 40;
        z = found.cz * 40;
      } else {
        z = -260;
      }
    }
    this.playerBody.position.set(x, 1.1, z);
    this.playerBody.velocity.set(0, 0, 0);
    this.streamer?.update(x, z, this.held?.id ?? null);
    this.streamer?.flush();
    this.syncOverworld(1);
  }

  private equipWeapon(id: string): void {
    if (!itemById(id)) return;
    this.weaponId = id;
    if (!this.ownedWeapons.includes(id)) this.ownedWeapons.push(id);
  }

  private cycleWeapon(): void {
    if (this.ownedWeapons.length === 0) return;
    const i = Math.max(0, this.ownedWeapons.indexOf(this.weaponId));
    this.equipWeapon(this.ownedWeapons[(i + 1) % this.ownedWeapons.length]!);
  }

  private syncHeldWeaponMesh(show: boolean): void {
    if (!this.playerMesh) return;
    const socket = this.playerMesh.getObjectByName("WeaponSocket") ?? this.playerMesh;
    let held = socket.getObjectByName("weapon-held");
    const item = itemById(this.weaponId);
    if (!show || !item || this.weaponId === "light-blade" || this.weaponId === "heavy-mace") {
      if (held) held.visible = false;
      return;
    }
    if (!held || held.userData.weaponId !== item.id) {
      if (held) held.removeFromParent();
      held = makeWeaponModel(item);
      held.name = "weapon-held";
      held.userData.weaponId = item.id;
      held.position.set(0, 0.08, 0);
      held.scale.setScalar(0.85);
      socket.add(held);
    }
    held.visible = true;
  }

  private nearestChest(radius: number): TaggedEntity | null {
    if (!this.world || !this.playerBody) return null;
    let best: TaggedEntity | null = null;
    let bestD = radius;
    for (const ent of this.world.entities) {
      if (ent.kind !== "chest" || ent.hp <= 0 || !this.inPlay(ent)) continue;
      const pos = ent.body ?? ent.mesh;
      const d = Math.hypot(pos.position.x - this.playerBody.position.x, pos.position.z - this.playerBody.position.z);
      if (d < bestD) {
        bestD = d;
        best = ent;
      }
    }
    return best;
  }

  private nearestPhysicalLoot(radius: number): TaggedEntity | null {
    if (!this.world || !this.playerBody) return null;
    let best: TaggedEntity | null = null;
    let bestD = radius;
    for (const ent of this.world.entities) {
      if (ent.kind !== "loot" || ent.hp <= 0 || !ent.mesh.userData.physical) continue;
      const pos = ent.body?.position ?? ent.mesh.position;
      const d = Math.hypot(pos.x - this.playerBody.position.x, pos.z - this.playerBody.position.z);
      if (d < bestD) {
        bestD = d;
        best = ent;
      }
    }
    return best;
  }

  private openChest(ent: TaggedEntity): void {
    if (!this.world || ent.kind !== "chest" || ent.hp <= 0 || ent.mesh.userData.chestOpen) return;
    ent.mesh.userData.chestOpen = true;
    this.chestLidT.set(ent.id, 0);
    const rarity = (ent.mesh.userData.chestRarity as "common" | "uncommon" | "rare" | "epic" | "legendary") ?? "common";
    this.audio.chestCreak(rarity);
    this.spillChestLoot(ent, 2.4);
    this.hud.note(`${ent.name} opened`);
  }

  private smashChest(ent: TaggedEntity): void {
    if (!this.world || ent.kind !== "chest" || ent.hp <= 0) return;
    const rarity = (ent.mesh.userData.chestRarity as "common" | "uncommon" | "rare" | "epic" | "legendary") ?? "common";
    this.audio.chestSmash(rarity !== "common");
    this.worldBuilder.spawnDebris(this.world, ent.mesh.position.clone(), rarity);
    if (!ent.mesh.userData.chestOpen) this.spillChestLoot(ent, 3.6);
    ent.mesh.userData.chestOpen = true;
    ent.mesh.visible = false;
    ent.hp = 0;
    if (ent.body) {
      this.physics.remove(ent.body);
      ent.body = null;
    }
    this.hud.note(`${ent.name} smashed`);
  }

  private smashChestsNear(x: number, z: number, speed: number): void {
    if (!this.world || speed < 3.2) return;
    for (const ent of this.world.entities) {
      if (ent.kind !== "chest" || ent.hp <= 0 || !this.inPlay(ent)) continue;
      const pos = ent.body?.position ?? ent.mesh.position;
      if (Math.hypot(pos.x - x, pos.z - z) < 1.35) this.smashChest(ent);
    }
  }

  private spillChestLoot(ent: TaggedEntity, lift: number): void {
    if (!this.world) return;
    const ids = (ent.mesh.userData.lootIds as string[] | undefined) ?? ent.lootTable;
    ids.forEach((id, i) => {
      const item = itemById(id);
      const tags = item?.keywords ?? ent.keywords;
      this.worldBuilder.spawnPhysicalLoot(
        this.world!,
        id,
        new THREE.Vector3(ent.mesh.position.x + (i - 1) * 0.18, 0.7, ent.mesh.position.z + 0.15),
        tags,
        new THREE.Vector3((i - 1) * 0.8, lift, 1.1 + Math.random()),
      );
    });
  }

  private collectPhysicalLoot(ent: TaggedEntity): void {
    const id = ent.lootTable[0];
    if (id === "gold-chunk") {
      this.gold += 8;
      this.hud.note("Picked up Gold Chunk");
    } else if (id && isPouchItem(id)) {
      this.stashPouch(id);
      this.hud.note(`Pouched ${itemById(id)?.name ?? id}`);
    } else if (id) {
      const item = itemById(id);
      this.pack.push(id);
      if (item?.kind === "weapon") this.equipWeapon(id);
      this.hud.note(`Picked up ${ent.name}`);
    }
    ent.hp = 0;
    ent.mesh.visible = false;
    if (ent.body) {
      this.physics.remove(ent.body);
      ent.body = null;
    }
  }

  private debugSnapshot(): Record<string, unknown> {
    if (!this.world) return {};
    const trees = this.world.entities.filter((e) => e.kind === "tree").map((e) => e.name);
    const enemies = this.world.enemies
      .filter((b) => b.entity.hp > 0)
      .map((b) => ({
        name: b.entity.name,
        archetype: b.entity.archetype,
        variant: b.entity.mesh.userData.goblinVariant ?? null,
        rarity: b.entity.mesh.userData.enemyRarity ?? "normal",
        scale: b.entity.mesh.scale.x,
        maxHp: b.entity.maxHp,
        hp: b.entity.hp,
        hpScale: b.entity.mesh.userData.hpScale ?? 1,
        damageScale: b.entity.mesh.userData.damageScale ?? 1,
        x: b.entity.body?.position.x ?? b.entity.mesh.position.x,
        z: b.entity.body?.position.z ?? b.entity.mesh.position.z,
        height: b.entity.archetype === "ogre" ? 4.2 : null,
        neutral: b.neutral,
        provoked: b.provoked,
        state: b.state,
      }));
    const chests = this.world.entities
      .filter((e) => e.kind === "chest")
      .map((e) => ({
        name: e.name,
        hp: e.hp,
        open: !!e.mesh.userData.chestOpen,
        lid: e.mesh.getObjectByName("chest-lid")?.rotation.x ?? 0,
        visible: e.mesh.visible,
      }));
    const loot = this.world.entities
      .filter((e) => e.kind === "loot" && e.hp > 0)
      .map((e) => ({ name: e.name, physical: !!e.mesh.userData.physical, y: e.body?.position.y ?? e.mesh.position.y }));
    const resources = this.world.entities
      .filter((e) => e.mesh.userData.resourceNode && e.hp > 0)
      .map((e) => e.name);
    return {
      biome: this.world.biome,
      trees,
      enemies,
      chests,
      loot,
      resources,
      pouch: { ...this.alchemy.pouch },
      stationTier: this.alchemy.tier,
      weapon: document.getElementById("weapon-name")?.textContent ?? "",
      weaponColor: document.getElementById("weapon-name")?.style.color ?? "",
      paused: this.paused,
      uiOpen: this.uiOpen,
      pos: this.playerBody ? { x: this.playerBody.position.x, z: this.playerBody.position.z } : null,
    };
  }
}

function hitZones(archetype: string, slam: boolean, hitY: number): BodyPartId[] {
  if (archetype === "ogre") return slam ? ["head", "torso"] : ["leftArm", "rightArm", "torso"];
  if (archetype === "boar") return ["leftLeg", "rightLeg", "head"];
  if (archetype === "spider" || archetype === "plant") return ["leftLeg", "rightLeg"];
  if (archetype === "ent") return ["torso", "head"];
  if (archetype === "brute" || archetype === "draugr") return ["torso", hitY > 1.4 ? "head" : "leftArm"];
  if (archetype === "lich") return hitY > 1.5 ? ["head"] : ["torso"];
  if (hitY > 1.55) return ["head", "torso"];
  if (hitY < 0.7) return ["leftLeg", "rightLeg"];
  return ["torso", "rightArm"];
}
