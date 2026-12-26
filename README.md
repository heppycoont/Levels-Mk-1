# Levels (Mk 1)

**Levels** is a real-time, third-person, procedurally generated, physics-based dark-fantasy 3D roguelike built for the web (and structured to wrap cleanly for mobile/APK later via Capacitor).

- **Live build:** https://levels.apps.grok.bot
- **Public mirror:** https://github.com/heppycoont/Levels-Mk-1 (`main`)
- **Stack:** Vite 8, TypeScript 7, Three.js `0.187.0`, `cannon-es` `0.20.0`, `@dgreenheck/ez-tree`, `n8ao`, `postprocessing`, `three.quarks`

> **For collaborating agents & bots:** Read the [Design Direction](#design-direction), [Environment & 3D Asset Spec](#environment--3d-asset-spec), and [Warnings & Guardrails](#warnings--guardrails) sections before making changes or authoring assets.

---

## Design Direction

### Core Pillars
1. **Real-time physics combat (never turn-based):** Every swing, throw, stagger, knockback, rock toss, and destructible prop is driven by real-time 3D physics (`cannon-es`). No cutscenes or menu-locked animations.
2. **Effort-based skill leveling (`src/player/skills.ts`):** Stats grow from doing the thing:
   - Sprinting levels **Speed**
   - Repeatedly draining stamina levels **Endurance**
   - Swinging heavy weapons, wearing heavy armor, and lifting/throwing boulders levels **Strength**, jump height, swing power, and carry/lift weight
3. **Every playstyle viable:** Stealth, heavy brute, rock-thrower, elemental caster, alchemist, nimble skirmisher, or hybrid should feel rewarding relative to time invested.
4. **Unified Keyword System (`src/keywords/registry.ts`):** Keywords (and double-keyword combos) drive *everything*—abilities, weapon/loot affixes, enemy variants, visual/material variants, trees/props, and biomes (e.g., `Fire` powers flame abilities, fire-variant enemies, scorched/ember trees, and Ever-Burning Forest biomes).
5. **Extreme variety:** Alternate variants of enemies, trees, weapons, stones (marble, basalt, cobblestone, ore-veined rock), and biomes.
6. **Heavy destructibility & locational damage (`src/player/body.ts`, `src/ui/silhouette.ts`):**
   - Sharp weapons dismember lightly armored enemies; heavy blunt weapons and thrown rocks crush heavy armor.
   - Body-part hitboxes matter: a well-placed rock headshot knocks out humanoids/goblins while only staggering or damaging a skeleton.
   - Player uses a Tarkov-style **2D body-part HP silhouette** (Green → Yellow → Orange → Red → Black) matched to the active player model, with real injury penalties: head/neck crit + blunt concussion, blacked-out leg causes limping, blacked-out arm reduces lifting/swing strength.
7. **Minimal, natural HUD (`src/ui/hud.ts`):** Keep the screen clean and atmospheric. Do **not** permanently clutter the HUD with danger ratings or distance counters. Press `M` to toggle the overworld map.
8. **Rarity, HP-weighted loot & jackpot drops (`src/game/rarity.ts`):**
   - Weapon rarity and enemy rarity are distinct systems.
   - Drop rates scale with **enemy max HP** as well as rarity, so fighting one huge Normal Ogre feels as rewarding as clearing a swarm of low-HP spiders/goblins without forcing Ogres to be Champions by default.
   - Even basic Normal enemies retain a tiny jackpot chance for high-tier loot (Epic ~0.4%, Legendary ~0.05%).
   - Loot chests are **destructible, hinged physics objects** with rarity-dependent creaking audio and real physics loot spilling out (no cutscene).
9. **Seamless chunk-grid overworld (`src/world/overworld.ts`, `src/world/ChunkStreamer.ts`):**
   - Replaces portal hubs with a continuous generated world surrounding the **Starter Town / Home Base**.
   - **Ring 1 (2–3 chunks):** Peaceful Meadow border.
   - **Ring 2 (2–3 chunks):** Mostly peaceful Neutral Forest with retaliatory wildlife (Boars, Ents, Exotic Plants) that only fight back if provoked.
   - **Outer World:** Hostile biomes scaling in difficulty with distance from town, shaped at world-gen by a **finite** Conway's Game of Life / Risk-style territorial war (must terminate cleanly during generation—never run infinitely) so biomes form organic, contiguous regions.
10. **Living Home Base Settlement (`src/persist/settlement.ts`, `src/render/settlement.ts`):**
    - Persistent town with friendly NPCs (Gnome Merchant, Builder, Potion Seller) and a 3-tier buildable/upgradeable **Alchemy Station**.
    - Designed to grow over time for run support and eventual **raids on the settlement**.
11. **Farmable biome resources & stone-cased ores (`src/game/resources.ts`, `src/render/resources.ts`):**
    - Every biome must have at least one non-mob farmable resource (berries, pumpkins, beehives/honey, herbs, obsidian, alchemy reagents).
    - Relevant biomes spawn **ore/gem boulders** where players physically smash away the surrounding stone (faster with a Pickaxe) to drop collectable ore/gems onto the ground.

---

## Visual Style & Inspirations

- **Primary aesthetic:** **World of Warcraft Classic** (early-2000s curved, stylized, readable low-poly dark fantasy) blended with **Valheim** (moody biome atmosphere, dense atmospheric fog, grounded natural palettes, dramatic silhouettes) and **PS2-era dark lighting**.
- **Literally dark fantasy:** Torches, embers, glowing foliage, moonlit fog, and firelight should pop against genuinely dark, moody environments—not flat daytime brightness.
- **Silhouette & polygon efficiency:** Favor curved, expressive low-poly silhouettes (WoW Classic proportions) over rigid Minecraft-like boxes, and rely on darker, rustic, hand-painted / painterly textures to get maximum visual richness out of every polygon.

---

## Environment & 3D Asset Spec (For Graphics Bots)

If you are authoring environment assets, props, trees, terrain textures, architecture, or character `.glb` models:

### 1. Blender `.glb` Export Conventions
- **Units:** Real-world meters (`1 unit = 1 meter`).
  - Standard humanoid: `~1.8m–2.0m` tall (e.g., `nordic_draugr.glb` is `2.01m`).
  - Large enemies: Valheim scale (e.g., `ogre.glb` is `3.42m`).
  - Props/trees/buildings: Match player scale (`~1.8m` eye height) so doorways, chests, boulders, and tree canopies feel grounded.
- **Origin / Pivot:** Place the model's feet or ground contact base cleanly at `Z = 0` in Blender (exports to `Y = 0` in glTF/Three.js). Never float above or sink below origin.
- **Facing direction:** Front of the character/directional prop faces `-Y` in Blender (matching `nordic_draugr.glb` and `ogre.glb`).
- **Location:** Ship exported `.glb` files into `public/models/` (or deliver them to the main coordinator bot for wiring if you are an art-only bot).
- **Geometry budget:** Keep individual environment props lean (~300–2,500 tris) and hero structures/creatures ~3,000–7,000 tris so chunk streaming and instancing stay smooth at 60 FPS in WebGL.
- **Materials & Textures:** Embed textures inside `.glb` (or use painterly procedural/canvas textures in `src/render/textures.ts`). Keep textures darker and rustic—avoid bright plastic or overly saturated albedo.

### 2. Lighting, Bloom & Material Guardrails (Critical)
To preserve the moody WoW Classic + Valheim dark-fantasy look and prevent blown-out WebGL frames:
- **Material `roughness`:** Keep `>= 0.52` on terrain, stone, wood, bark, cloth, and weathered metal. Never use mirror-glossy low roughness unless it is wet water/ice/crystal.
- **Bloom (`src/render/Renderer.ts`):** Keep bloom threshold `>= 1.15` and bloom strength `<= 0.24`. Only deliberate emissive accents (lava sap, embers, rune glow, frost cores, firelight) should exceed threshold.
- **No flat "sunlit plastic" look:** Rely on hemisphere/moonlight fill + localized warm/cool point lights + atmospheric distance fog (`src/render/atmosphere.ts`).

### 3. Biome Visual Identity Targets
- **Starter Town & Peaceful Meadow:** Warm timber/cobblestone settlement, weathered wooden fences, lantern glow, muted grassy meadow, wildflowers, farmable berry bushes & pumpkins.
- **Neutral Forest:** Tall curved conifers/broadleafs (`@dgreenheck/ez-tree` + instanced foliage), mossy stones, dappled canopy shadow, beehives, neutral wildlife clearings.
- **Ever-Burning Forest:** Hardened black charred bark, glowing boiling lava/amber sap seams, luminous orange/yellow/red leaves, drifting ember particles (`three.quarks`), basalt and scorched earth.
- **Frozen Crypt / Frost Biomes:** Jagged ice formations, destructible grab-able icicles/ice blocks, pale cyan frost fog, weathered Nordic stonework, snow-dusted rock.
- **Blighted Mire:** Twisted swamp roots, murky water, sickly green/amber bioluminescent fungi, heavy ground mist.
- **Shattered Void Ruin:** Fractured obsidian/marble monoliths, floating ruin shards, deep violet/indigo rim accents, ancient stonework.

### 4. World-Space Texture & Chunk Rules (Avoid Known Bugs!)
- **NEVER attach a ground/terrain mesh to the player's X/Z position with local UVs.** That causes the infamous "sliding flat woods texture following the player" bug. Always anchor terrain geometry to chunks (`src/world/ChunkStreamer.ts`, `src/render/terrain.ts`) or compute world-space UVs.
- **Instancing first:** For grass, rocks, ferns, mushrooms, pebbles, and biome scatter, prefer `THREE.InstancedMesh` per chunk to keep draw calls low.
- **Physics alignment:** Every solid environment prop (boulders, trees, walls, destructible ore nodes, chests) must match its `cannon-es` collider bounds in `src/world/World.ts` / `src/physics/PhysicsWorld.ts`.

---

## Repository Structure

```text
public/models/           # Blender-authored .glb models (characters, NPCs, enemies)
scripts/build_models.py  # Model build helper script
src/
  main.ts                # Entry point
  style.css              # Minimal HUD & canvas styling
  audio/Audio.ts         # Procedural audio & rarity-based chest creaks
  camera/CameraRig.ts    # Third-person over-the-shoulder rig with wheel zoom
  entities/types.ts      # Shared entity, enemy, item, and prop types
  game/
    Game.ts              # Core loop, combat, AI, spawning, interactions
    modelLoader.ts       # GLB loader, normalization, weapon attachment
    rarity.ts            # Weapon/enemy rarity, HP-weighted drop tables, jackpots
    resources.ts         # Farmable biome resources, ore boulders, alchemy logic
    textures.ts          # Game-side procedural texture helpers
  input/Input.ts         # Gamepad (primary) + Keyboard/Mouse input
  keywords/registry.ts   # Unified keyword & double-keyword combo registry
  persist/
    settlement.ts        # Home base upgrades & Alchemy Station persistence
    stash.ts             # Inter-run stash & progression persistence
  physics/
    PhysicsWorld.ts      # cannon-es world setup & stepping
    characterCollision.ts# Character controller collision handling
  player/
    body.ts              # Locational body-part HP & injury debuffs
    skills.ts            # Effort-based skill leveling
  render/
    Renderer.ts          # Three.js renderer, N8AO, postprocessing/bloom
    atmosphere.ts        # Valheim-inspired biome sky domes, fog, lighting
    eztree.ts            # @dgreenheck/ez-tree integration & biome trees
    terrain.ts           # Painterly chunk terrain & ground shading
    settlement.ts        # Home base buildings, Alchemy Station, props
    resources.ts         # Visuals for farmable nodes & stone-cased ore boulders
    meshes.ts            # Core procedural & model-backed entity meshes
    m4meshes.ts          # Milestone 4 chests, variants, biome props
    m5meshes.ts          # Milestone 5 ogres, swarms, atmosphere props
    m6meshes.ts          # Milestone 6 neutral mobs & overworld props
    textures.ts          # Painterly procedural textures
  ui/
    hud.ts               # Minimal HUD & toggleable overworld map (M)
    silhouette.ts        # Tarkov-style character-matched 2D body HP silhouette
  world/
    overworld.ts         # Seamless chunk grid & finite biome-war generator
    ChunkStreamer.ts     # Dynamic chunk loading/unloading around player
    World.ts             # World orchestration, terrain + physics + spawns
    rng.ts               # Seeded deterministic RNG
```

---

## Warnings & Guardrails (How to Add Things Safely)

1. **Dependency Pinning (DO NOT BREAK THE BUILD):**
   - `three` and `@types/three` are pinned to `0.187.0` and `.npmrc` sets `legacy-peer-deps=true` so `n8ao`, `@dgreenheck/ez-tree`, `postprocessing`, and `three.quarks` install cleanly on hosted builds. Do **not** remove `.npmrc` or bump `three` casually without verifying `npm ci` / `npm install` and `npm run build`.
2. **Always run typecheck + production build before pushing:**
   ```bash
   npx tsc --noEmit && npm run build
   ```
   Never push broken TypeScript or Vite builds to `main`.
3. **Single-writer discipline for multi-bot workflows:**
   - Graphics/art bots should focus strictly on `.glb` assets, textures, shader/atmosphere prototypes, and visual specs—avoid editing core gameplay or git history concurrently with the code-building agent to prevent merge conflicts.
4. **Keep `main` synced with live publishes:**
   - Whenever an update is published to https://levels.apps.grok.bot, sync the exact build to `heppycoont/Levels-Mk-1` (`main`) and log the change in [`CHANGELOG.md`](./CHANGELOG.md).
5. **No permanent HUD bloat & no cutscenes:**
   - Any new mechanic (alchemy, mining, injuries, chests, biomes) must communicate visually in-world or through diegetic audio/effects rather than cluttering the HUD or locking the camera into cutscenes.
6. **Check GitHub for proven open-source MIT/CC0 tools first:**
   - Before hand-rolling heavy systems (foliage, CSG destructibles, BVH collision, particles, navmesh, audio), check proven MIT/CC0 Three.js libraries (e.g., `three-mesh-bvh`, `three-bvh-csg`, `three-pinata`, `recast-navigation-js`, `ZzFX`, `KayKit`).

---

## Running Locally

```bash
npm install
npm run dev
```

Production build & typecheck:

```bash
npx tsc --noEmit
npm run build
```

## Controls

- **Gamepad (primary):** Left stick move, right stick camera, `RT/R2` attack, `LT/L2` lift/throw, `A/Cross` jump, `B/Circle` sprint/dodge, `LB/RB` swap weapon, `Y/Triangle` interact, `X/Square` armor, `Start` pause.
- **Keyboard & Mouse:** `WASD` move, mouse look, **mouse wheel** camera zoom, `LMB` attack, `F` lift/throw, `Space` jump, `Shift` sprint/dodge, `E`/`Y` interact, `Q` armor, `1`/`2` weapons, `R` swap, `M` toggle map, `Esc` pause.
