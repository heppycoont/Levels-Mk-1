import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const outDir = process.argv[2] ?? "/opt/cursor/artifacts";
const url = process.argv[3] ?? "http://127.0.0.1:5173/?v=m36";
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
  ["m36_knight_helm_hands", "m36_knight_helm_hands.png", 900],
  ["m36_lich_closeup", "m36_lich_closeup.png", 800],
  ["m36_draugr_skeleton_grips", "m36_draugr_skeleton_grips.png", 800],
  ["m36_knight_grab_icicle", "m36_knight_grab_icicle.png", 800],
];

for (const [shot, file, wait] of shots) {
  await page.evaluate((name) => window.__LEVELS__.shot(name), shot);
  await page.waitForTimeout(wait);
  await page.screenshot({ path: path.join(outDir, file) });
}

const gl = await page.evaluate(() => {
  const canvas = document.getElementById("game-canvas");
  const gl = canvas instanceof HTMLCanvasElement ? canvas.getContext("webgl2") || canvas.getContext("webgl") : null;
  return {
    canvas: !!canvas,
    webgl: !!gl,
    lost: gl ? gl.isContextLost() : true,
  };
});

console.log(JSON.stringify({ errors, gl }, null, 2));
await browser.close();
if (errors.length || !gl.webgl || gl.lost) process.exit(2);
