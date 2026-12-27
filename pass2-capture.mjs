import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const outDir = process.argv[2] ?? "/tmp/pass2-shots";
const mode = process.argv[3] ?? "all";
fs.mkdirSync(outDir, { recursive: true });

const errors = [];
const logs = [];

const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--disable-web-security",
  ],
});

const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
page.on("console", (msg) => {
  const line = `${msg.type()}: ${msg.text()}`;
  logs.push(line);
  if (msg.type() === "error") errors.push(line);
});

await page.goto("http://127.0.0.1:5173/", { waitUntil: "networkidle" });
await page.waitForFunction(() => window.__LEVELS__?.ready === true, null, { timeout: 20000 });
await page.waitForTimeout(800);
await page.click("#btn-start");
await page.waitForTimeout(1200);

const afterStart = await page.evaluate(() => ({
  titleHidden: document.getElementById("title-screen")?.classList.contains("hidden"),
  hudVisible: !document.getElementById("hud")?.classList.contains("hidden"),
  ready: window.__LEVELS__?.ready ?? false,
  biome: window.__LEVELS__?.biome ?? null,
  entityCount: window.__LEVELS__?.entityCount ?? 0,
  hp: window.__LEVELS__?.hp ?? null,
}));

let gameplay = null;
if (mode !== "shots") {
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(800);
  await page.keyboard.up("KeyW");
  await page.keyboard.press("Space");
  await page.waitForTimeout(250);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
  await page.waitForTimeout(300);
  await page.keyboard.press("KeyQ");
  await page.waitForTimeout(250);
  await page.keyboard.press("Digit2");
  await page.waitForFunction(() => document.getElementById("weapon-name")?.textContent === "Heavy Iron Mace", null, { timeout: 10000 });
  const heavy = await page.evaluate(() => document.getElementById("weapon-name")?.textContent);
  await page.keyboard.press("Digit1");
  await page.waitForFunction(() => document.getElementById("weapon-name")?.textContent === "Light Blade", null, { timeout: 10000 });
  const light = await page.evaluate(() => document.getElementById("weapon-name")?.textContent);

  await page.evaluate(() => {
    const g = window.__game;
    const stones = (g?.world?.entities ?? []).filter((e) => e.kind === "stone" && e.liftable && e.body && e.hp > 0 && e.massKg < 20);
    const stone = stones.sort((a, b) => a.massKg - b.massKg)[0];
    if (g?.playerBody && stone?.body) {
      g.playerBody.position.set(stone.body.position.x + 0.45, 1.1, stone.body.position.z + 0.3);
      g.playerBody.velocity.set(0, 0, 0);
    }
  });
  await page.waitForTimeout(350);
  await page.keyboard.down("KeyF");
  await page.waitForFunction(() => (document.getElementById("held-name")?.textContent ?? "").startsWith("Holding "), null, { timeout: 5000 }).catch(() => {});
  let afterLift = await page.evaluate(() => document.getElementById("held-name")?.textContent ?? "");
  if (!afterLift) {
    await page.keyboard.up("KeyF");
    await page.evaluate(() => {
      const g = window.__game;
      const stone = (g?.world?.entities ?? []).find((e) => e.kind === "stone" && e.liftable && e.body && e.hp > 0 && e.massKg < 20);
      if (g?.playerBody && stone?.body) {
        g.playerBody.position.set(stone.body.position.x + 0.35, 1.1, stone.body.position.z + 0.2);
        g.playerBody.velocity.set(0, 0, 0);
      }
    });
    await page.waitForTimeout(250);
    await page.keyboard.down("KeyF");
    await page.waitForTimeout(220);
    afterLift = await page.evaluate(() => document.getElementById("held-name")?.textContent ?? "");
  }
  await page.keyboard.up("KeyF");
  await page.waitForTimeout(350);

  await page.evaluate(() => window.__LEVELS__?.openMerchant());
  await page.waitForTimeout(300);
  const merchantVisible = await page.locator("#merchant-panel").isVisible();
  if (merchantVisible) await page.click("#btn-close-merchant");
  await page.waitForTimeout(200);

  await page.evaluate(() => window.__LEVELS__?.openShrine());
  await page.waitForTimeout(300);
  const shrineVisible = await page.locator("#shrine-panel").isVisible();
  if (shrineVisible) await page.click("#btn-close-shrine");
  await page.waitForTimeout(200);

  await page.evaluate(() => window.__LEVELS__?.teleportCrypt());
  await page.waitForTimeout(800);
  const cryptBiome = await page.evaluate(() => window.__LEVELS__?.biome);
  await page.evaluate(() => window.__LEVELS__?.teleportForest());
  await page.waitForTimeout(500);

  gameplay = {
    hp: await page.evaluate(() => window.__LEVELS__?.hp),
    stamina: await page.evaluate(() => window.__LEVELS__?.stamina),
    heavy,
    light,
    afterLift,
    merchantVisible,
    shrineVisible,
    cryptBiome,
    armor: await page.evaluate(() => document.getElementById("armor-name")?.textContent),
  };
}

const shots = [
  ["forest_overview", "pass3_forest_overview.png"],
  ["player_front", "pass3_player_front.png"],
  ["player_back", "pass3_player_back.png"],
  ["enemies_combat", "pass3_enemies_combat.png"],
  ["merchant_gnome", "pass3_merchant_gnome.png"],
  ["frozen_crypt", "pass3_frozen_crypt.png"],
  ["home_base", "pass3_home_base.png"],
];

for (const [shot, file] of shots) {
  await page.evaluate((name) => window.__LEVELS__?.shot(name), shot);
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(outDir, file), timeout: 90000 });
}

const report = {
  afterStart,
  gameplay,
  errors,
  logs: logs.filter((l) => /error|warn|webgl|THREE/i.test(l)).slice(0, 40),
};
fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
