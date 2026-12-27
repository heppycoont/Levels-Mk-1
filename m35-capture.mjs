import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const outDir = process.argv[2] ?? "/opt/cursor/artifacts";
const url = process.argv[3] ?? "http://127.0.0.1:5173/?v=m35";
fs.mkdirSync(outDir, { recursive: true });

const errors = [];
const browser = await chromium.launch({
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
  ["m35_crypt_icicles_blocks", "m35_crypt_icicles_blocks.png", 900],
  ["m35_knight_grab_ice", "m35_knight_grab_ice.png", 800],
  ["m35_icicle_block_shatter", "m35_icicle_block_shatter.png", 700],
  ["m35_crypt_combat_physics", "m35_crypt_combat_physics.png", 800],
];

for (const [shot, file, wait] of shots) {
  await page.evaluate((name) => window.__LEVELS__.shot(name), shot);
  await page.waitForTimeout(wait);
  await page.screenshot({ path: path.join(outDir, file) });
}

const gl = await page.evaluate(() => {
  const canvas = document.getElementById("game-canvas");
  const gl = canvas instanceof HTMLCanvasElement ? canvas.getContext("webgl2") || canvas.getContext("webgl") : null;
  const ice = (window.__game?.world?.entities ?? [])
    .filter((e) => e.kind === "icicle" || e.kind === "iceblock")
    .map((e) => ({ name: e.name, kind: e.kind, hp: e.hp, hanging: !!e.mesh?.userData?.hanging, liftable: e.liftable, massKg: e.massKg }));
  return {
    canvas: !!canvas,
    webgl: !!gl,
    lost: gl ? gl.isContextLost() : true,
    hanging: ice.filter((e) => e.hanging).length,
    loose: ice.filter((e) => e.kind === "icicle" && !e.hanging).length,
    blocks: ice.filter((e) => e.kind === "iceblock").length,
    ice,
  };
});

console.log(JSON.stringify({ errors, gl }, null, 2));
await browser.close();
if (errors.length || !gl.webgl || gl.lost) process.exit(2);
