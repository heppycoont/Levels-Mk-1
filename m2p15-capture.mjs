import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire("/agent/repos/tmp-a7970cfc7bbc9531/package.json");
const { chromium: chromiumFromRepo } = require("playwright-core");

const outDir = process.argv[2] ?? "/opt/cursor/artifacts";
const url = process.argv[3] ?? "http://127.0.0.1:5173/?v=m2p15";
fs.mkdirSync(outDir, { recursive: true });

const errors = [];
const browser = await chromiumFromRepo.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
});

await page.goto(url, { waitUntil: "networkidle" });
await page.waitForFunction(() => window.__LEVELS__?.ready === true, null, { timeout: 30000 });
await page.evaluate(() => window.__LEVELS__.start());
await page.waitForTimeout(900);

const shots = [
  ["m2p15_player_front", "m2p15_player_front.png"],
  ["m2p15_player_back_portal", "m2p15_player_back_portal.png"],
  ["m2p15_merchant_gnome", "m2p15_merchant_gnome.png"],
  ["m2p15_enemies_combat", "m2p15_enemies_combat.png"],
  ["m2p15_frozen_crypt", "m2p15_frozen_crypt.png"],
];

for (const [shot, file] of shots) {
  await page.evaluate((name) => window.__LEVELS__.shot(name), shot);
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(outDir, file) });
}

const gl = await page.evaluate(() => {
  const canvas = document.getElementById("game-canvas");
  const gl = canvas instanceof HTMLCanvasElement ? canvas.getContext("webgl2") || canvas.getContext("webgl") : null;
  const names = [];
  window.__game?.playerMesh?.traverse((obj) => {
    if (obj.name) names.push(obj.name);
  });
  return {
    canvas: !!canvas,
    webgl: !!gl,
    lost: gl ? gl.isContextLost() : true,
    playerNames: names.filter((n) =>
      ["Torso", "Head", "ArmL", "ArmR", "LegL", "LegR", "WeaponSocket", "LanternSocket", "weapon-light", "lantern"].includes(n),
    ),
  };
});

console.log(JSON.stringify({ errors, gl }, null, 2));
await browser.close();
if (errors.length || !gl.webgl || gl.lost) process.exit(2);
