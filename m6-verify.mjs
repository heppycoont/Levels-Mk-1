import { chromium } from "playwright-core";
import fs from "node:fs";

const outDir = "/opt/cursor/artifacts";
fs.mkdirSync(outDir, { recursive: true });

const errors = [];
const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
});

await page.goto("http://127.0.0.1:5173/?v=m6", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__LEVELS__?.ready === true, null, { timeout: 30000 });

const woodsPass = await page.evaluate(async () => {
  const g = window.__game;
  const api = window.__LEVELS__;
  const canvas = document.getElementById("game-canvas");
  window.requestAnimationFrame = () => 0;
  const realRender = g.renderer.render.bind(g.renderer);
  g.renderer.render = () => {};
  await api.start();
  await new Promise((r) => setTimeout(r, 50));

  const step = (n) => {
    for (let i = 0; i < n; i++) g.frame(1 / 30);
  };
  const walkTo = (x, z) => {
    const p = g.playerBody.position;
    const steps = Math.max(8, Math.ceil(Math.hypot(x - p.x, z - p.z) / 0.7));
    const x0 = p.x;
    const z0 = p.z;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      g.playerBody.position.set(x0 + (x - x0) * t, 1.1, z0 + (z - z0) * t);
      g.playerBody.velocity.set(0, 0, 0);
      g.frame(1 / 30);
    }
  };

  step(8);
  const town = { biome: api.biome, pos: api.pos(), stream: api.stream() };

  walkTo(0, -12);
  const southGate = { biome: api.biome, pos: api.pos(), y: api.pos().y, stuck: api.stuck() };
  walkTo(0, -48);
  step(12);
  const meadow = {
    biome: api.biome,
    pos: api.pos(),
    label: document.getElementById("biome-name")?.textContent,
    meta: document.getElementById("biome-meta")?.textContent,
    hostiles: g.world.enemies.filter((b) => b.entity.hp > 0 && !b.neutral).length,
    stream: api.stream(),
    y: api.pos().y,
  };

  walkTo(0, -140);
  step(20);
  const neutrals = g.world.enemies.filter((b) => b.neutral && b.entity.hp > 0);
  const kinds = [...new Set(neutrals.map((b) => b.entity.archetype))];
  const hpBefore = api.hp;
  const provokedBefore = neutrals.some((b) => b.provoked);
  step(70);
  const hpAfterWait = api.hp;
  const stillCalm = neutrals.every((b) => !b.provoked && b.entity.hp > 0);

  const target = neutrals.find((b) => b.entity.archetype === "boar") ?? neutrals[0];
  if (target?.entity.body) {
    g.playerBody.position.set(target.entity.body.position.x + 1.2, 1.1, target.entity.body.position.z);
    g.applyHit(target.entity, target, null, 6, true, ["stone"], "melee");
  }
  step(40);
  const woods = {
    biome: api.biome,
    label: document.getElementById("biome-name")?.textContent,
    kinds,
    count: neutrals.length,
    hpBefore,
    hpAfterWait,
    provokedBefore,
    stillCalm,
    provokedAfter: !!target?.provoked,
    chasing: target?.state,
    y: api.pos().y,
    stuck: api.stuck(),
  };

  const focus = ["boar", "ent", "plant"]
    .map((kind) => neutrals.find((b) => b.entity.archetype === kind && b.entity.hp > 0))
    .filter(Boolean);
  const anchor = focus[0]?.entity.body?.position ?? g.playerBody.position;
  for (const brain of focus) {
    if (!brain.entity.body) continue;
    brain.entity.body.position.x = anchor.x + (brain.entity.archetype === "ent" ? 2.4 : brain.entity.archetype === "plant" ? -2.2 : 0);
    brain.entity.body.position.z = anchor.z + (brain.entity.archetype === "boar" ? 0 : 1.6);
  }
  g.playerBody.position.set(anchor.x, 1.1, anchor.z + 5.5);
  g.cameraRig.debugCam = { x: anchor.x - 4.5, y: 3.2, z: anchor.z + 7.5, lx: anchor.x, ly: 1.0, lz: anchor.z + 0.6 };
  g.renderer.render = realRender;
  g.frame(1 / 30);
  g.renderer.render(g.cameraRig.camera);
  return { town, southGate, meadow, woods };
});

await page.screenshot({ path: `${outDir}/m6_meadow_forest.png`, timeout: 15000 });

const report = await page.evaluate(async () => {
  const g = window.__game;
  const api = window.__LEVELS__;
  const canvas = document.getElementById("game-canvas");
  const realRender = g.renderer.render.bind(g.renderer);
  g.renderer.render = () => {};
  const step = (n) => {
    for (let i = 0; i < n; i++) g.frame(1 / 30);
  };
  const walkTo = (x, z) => {
    const p = g.playerBody.position;
    const steps = Math.max(8, Math.ceil(Math.hypot(x - p.x, z - p.z) / 0.7));
    const x0 = p.x;
    const z0 = p.z;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      g.playerBody.position.set(x0 + (x - x0) * t, 1.1, z0 + (z - z0) * t);
      g.playerBody.velocity.set(0, 0, 0);
      g.frame(1 / 30);
    }
  };

  api.teleportForest();
  step(24);
  const hostile = {
    biome: api.biome,
    label: document.getElementById("biome-name")?.textContent,
    meta: document.getElementById("biome-meta")?.textContent,
    compass: !!document.getElementById("compass-needle"),
    enemies: g.world.enemies.filter((b) => b.entity.hp > 0 && !b.neutral).map((b) => b.entity.archetype),
    stream: api.stream(),
    y: api.pos().y,
    stuck: api.stuck(),
    pos: api.pos(),
  };

  walkTo(hostile.pos.x + 6, hostile.pos.z + 4);
  step(10);

  const foe = g.world.enemies.find((b) => b.entity.hp > 0 && !b.neutral && b.entity.body);
  const fx = foe?.entity.body?.position.x ?? g.playerBody.position.x;
  const fz = foe?.entity.body?.position.z ?? g.playerBody.position.z;
  const px = g.playerBody.position.x;
  const pz = g.playerBody.position.z;
  g.cameraRig.debugCam = { x: px - 6, y: 4.2, z: pz - 8, lx: fx, ly: 1.0, lz: fz };
  g.renderer.render = realRender;
  g.frame(1 / 30);
  g.renderer.render(g.cameraRig.camera);

  const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
  return {
    hostile,
    afterWalk: { pos: api.pos(), y: api.pos().y, stuck: api.stuck(), biome: api.biome },
    webgl: !!gl && !gl.isContextLost(),
    hud: {
      banner: document.getElementById("biome-name")?.textContent,
      meta: document.getElementById("biome-meta")?.textContent,
      compass: document.getElementById("compass-needle")?.style.transform ?? "",
      hudHidden: document.getElementById("hud")?.classList.contains("hidden") ?? true,
    },
  };
});

await page.screenshot({ path: `${outDir}/m6_hostile_grid.png` });

const gl = await page.evaluate(() => {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas instanceof HTMLCanvasElement ? canvas.getContext("webgl2") || canvas.getContext("webgl") : null;
  return { webgl: !!ctx, lost: ctx ? ctx.isContextLost() : true };
});

const full = { ...woodsPass, ...report };
console.log(JSON.stringify({ errors, gl, report: full }, null, 2));
await browser.close();

const fail =
  errors.length > 0 ||
  !gl.webgl ||
  gl.lost ||
  full.meadow.biome !== "meadow" ||
  full.meadow.hostiles !== 0 ||
  full.woods.biome !== "woods" ||
  full.woods.count < 1 ||
  full.woods.hpAfterWait !== full.woods.hpBefore ||
  !full.woods.stillCalm ||
  !full.woods.provokedAfter ||
  !["forest", "crypt", "mire", "void"].includes(full.hostile.biome) ||
  full.hostile.enemies.length < 1 ||
  full.southGate.y < 0.2 ||
  full.woods.y < 0.2 ||
  full.hostile.y < 0.2 ||
  full.meadow.y < 0.2 ||
  full.hud.hudHidden;
if (fail) process.exit(2);
