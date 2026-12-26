import * as THREE from "three";
import type { Rng } from "../world/rng";
import { Rng as SeedRng } from "../world/rng";

export interface TextureSet {
  dirt: THREE.CanvasTexture;
  path: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  lavaBark: THREE.CanvasTexture;
  char: THREE.CanvasTexture;
  foliageFire: THREE.CanvasTexture;
  foliagePine: THREE.CanvasTexture;
  foliageArcane: THREE.CanvasTexture;
  foliagePoison: THREE.CanvasTexture;
  marble: THREE.CanvasTexture;
  basalt: THREE.CanvasTexture;
  cobble: THREE.CanvasTexture;
  ore: THREE.CanvasTexture;
  ice: THREE.CanvasTexture;
  masonry: THREE.CanvasTexture;
  flagstone: THREE.CanvasTexture;
  cloth: THREE.CanvasTexture;
  leather: THREE.CanvasTexture;
  chain: THREE.CanvasTexture;
  bone: THREE.CanvasTexture;
  plate: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  goblin: THREE.CanvasTexture;
  beard: THREE.CanvasTexture;
  rune: THREE.CanvasTexture;
  crystal: THREE.CanvasTexture;
  sky: THREE.CanvasTexture;
  glow: THREE.CanvasTexture;
  roughnessStone: THREE.CanvasTexture;
  roughnessMetal: THREE.CanvasTexture;
  slate: THREE.CanvasTexture;
  vortex: THREE.CanvasTexture;
  flame: THREE.CanvasTexture;
  banner: THREE.CanvasTexture;
  mist: THREE.CanvasTexture;
  pine: THREE.CanvasTexture;
  glass: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  skull: THREE.CanvasTexture;
  goblinFace: THREE.CanvasTexture;
  orcFace: THREE.CanvasTexture;
  gnomeFace: THREE.CanvasTexture;
  skullFace: THREE.CanvasTexture;
  awning: THREE.CanvasTexture;
}

let cached: TextureSet | null = null;

function canvasOf(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d context unavailable");
  return { canvas, ctx };
}

function toTexture(canvas: HTMLCanvasElement, nearest = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = nearest ? THREE.NearestFilter : THREE.LinearFilter;
  tex.minFilter = nearest ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function clamp(v: number): number {
  return Math.max(0, Math.min(255, v));
}

function noiseFill(
  ctx: CanvasRenderingContext2D,
  size: number,
  rng: Rng,
  base: [number, number, number],
  variance: number,
): void {
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = (rng.next() - 0.5) * variance;
      const blot = Math.sin(x * 0.11 + y * 0.07) * variance * 0.18;
      const o = (y * size + x) * 4;
      img.data[o] = clamp(base[0] + n + blot);
      img.data[o + 1] = clamp(base[1] + n * 0.9 + blot * 0.6);
      img.data[o + 2] = clamp(base[2] + n * 0.75);
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function brush(
  ctx: CanvasRenderingContext2D,
  rng: Rng,
  size: number,
  color: string,
  count: number,
  len: number,
): void {
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  for (let i = 0; i < count; i++) {
    ctx.lineWidth = rng.range(1.2, 4.5);
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + rng.range(-len, len), y + rng.range(-len, len), x + rng.range(-len, len), y + rng.range(-len, len));
    ctx.stroke();
  }
}

function paintDirt(rng: Rng): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [46, 68, 58], 28);
  brush(ctx, rng, size, "rgba(18, 40, 36, 0.5)", 220, 34);
  brush(ctx, rng, size, "rgba(28, 52, 62, 0.36)", 140, 24);
  brush(ctx, rng, size, "rgba(72, 54, 28, 0.32)", 90, 28);
  brush(ctx, rng, size, "rgba(36, 78, 58, 0.42)", 130, 22);
  brush(ctx, rng, size, "rgba(24, 20, 16, 0.28)", 50, 32);
  for (let i = 0; i < 40; i++) {
    ctx.strokeStyle = "rgba(36, 28, 18, 0.45)";
    ctx.lineWidth = rng.range(1, 2.4);
    ctx.beginPath();
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + rng.range(-30, 30), y + rng.range(-18, 18), x + rng.range(-40, 40), y + rng.range(-24, 24));
    ctx.stroke();
  }
  for (let i = 0; i < 70; i++) {
    const amber = rng.chance(0.55);
    ctx.fillStyle = amber ? "rgba(120, 62, 24, 0.55)" : "rgba(92, 28, 22, 0.5)";
    ctx.beginPath();
    ctx.ellipse(rng.range(0, size), rng.range(0, size), rng.range(3, 8), rng.range(2, 5), rng.range(0, Math.PI), 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 50; i++) {
    const s = 70 + rng.int(-12, 18);
    ctx.fillStyle = `rgba(${s},${s - 4},${s - 10},0.55)`;
    ctx.beginPath();
    ctx.ellipse(rng.range(0, size), rng.range(0, size), rng.range(2, 5), rng.range(1.5, 3.5), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(canvas);
}

function paintPath(rng: Rng): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [78, 66, 50], 8);
  const cols = 7;
  const cell = size / cols;
  for (let y = 0; y < cols; y++) {
    for (let x = 0; x < cols; x++) {
      const ox = x * cell + rng.range(2, 5);
      const oy = y * cell + rng.range(2, 5);
      const w = cell - rng.range(5, 10);
      const h = cell - rng.range(5, 10);
      const shade = 86 + rng.int(-6, 8);
      ctx.fillStyle = `rgb(${shade + 10},${shade + 2},${shade - 12})`;
      ctx.beginPath();
      ctx.moveTo(ox + 4, oy);
      ctx.lineTo(ox + w - 3, oy + 2);
      ctx.lineTo(ox + w, oy + h - 4);
      ctx.lineTo(ox + 2, oy + h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(72, 58, 42, 0.16)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = "rgba(168, 154, 128, 0.08)";
      ctx.fillRect(ox + 4, oy + 3, w * 0.45, 3);
      if (rng.chance(0.7)) {
        ctx.fillStyle = "rgba(62, 88, 46, 0.28)";
        ctx.fillRect(ox + w * 0.16, oy + h * 0.48, w * 0.42, 7);
      }
    }
  }
  return toTexture(canvas);
}

function paintBark(rng: Rng, lava: boolean, charred: boolean): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  const base: [number, number, number] = charred ? [22, 18, 16] : lava ? [36, 22, 14] : [58, 38, 24];
  noiseFill(ctx, size, rng, base, 28);
  for (let x = 0; x < size; x += 10) {
    ctx.strokeStyle = charred ? "rgba(8, 6, 6, 0.7)" : "rgba(18, 10, 6, 0.65)";
    ctx.lineWidth = rng.range(1.5, 3.5);
    ctx.beginPath();
    ctx.moveTo(x + rng.range(-2, 2), 0);
    for (let y = 0; y < size; y += 16) ctx.lineTo(x + Math.sin(y * 0.08 + x) * 4, y);
    ctx.stroke();
  }
  if (lava) {
    for (let i = 0; i < 9; i++) {
      ctx.strokeStyle = i % 2 === 0 ? "rgba(255, 120, 30, 0.95)" : "rgba(255, 70, 12, 0.85)";
      ctx.lineWidth = rng.range(2, 5);
      ctx.beginPath();
      let x = rng.range(10, size - 10);
      ctx.moveTo(x, 0);
      for (let y = 0; y < size; y += 12) {
        x += rng.range(-8, 8);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.strokeStyle = "rgba(255, 210, 90, 0.45)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
  if (charred) {
    ctx.strokeStyle = "rgba(70, 48, 32, 0.55)";
    for (let i = 0; i < 18; i++) {
      ctx.beginPath();
      ctx.moveTo(rng.range(0, size), rng.range(0, size));
      ctx.lineTo(rng.range(0, size), rng.range(0, size));
      ctx.stroke();
    }
  }
  return toTexture(canvas);
}

function paintFoliage(rng: Rng, palette: [number, number, number][], glow: boolean): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  ctx.clearRect(0, 0, size, size);
  const clumps = 11;
  for (let c = 0; c < clumps; c++) {
    const cx = rng.range(40, size - 40);
    const cy = rng.range(44, size - 38);
    const cr = rng.range(26, 46);
    for (let i = 0; i < 36; i++) {
      const col = palette[rng.int(0, palette.length - 1)] ?? palette[0]!;
      const x = cx + rng.range(-cr, cr);
      const y = cy + rng.range(-cr * 0.85, cr * 0.8);
      if (Math.hypot(x - cx, (y - cy) * 1.15) > cr) continue;
      const rx = rng.range(5, 11);
      const ry = rng.range(9, 18);
      const underside = y > cy + cr * 0.08;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rng.range(-1.2, 1.2));
      const shade = underside ? 0.55 : 1.05;
      ctx.fillStyle = `rgba(${Math.min(255, Math.round(col[0] * shade))},${Math.min(255, Math.round(col[1] * shade))},${Math.min(255, Math.round(col[2] * shade))},${glow ? 0.96 : 0.95})`;
      ctx.beginPath();
      ctx.moveTo(0, -ry);
      ctx.quadraticCurveTo(rx, -ry * 0.15, rx * 0.28, ry * 0.8);
      ctx.quadraticCurveTo(0, ry * 1.08, -rx * 0.3, ry * 0.72);
      ctx.quadraticCurveTo(-rx, -ry * 0.08, 0, -ry);
      ctx.fill();
      if (!underside) {
        ctx.fillStyle = `rgba(${Math.min(255, col[0] + 70)},${Math.min(255, col[1] + 42)},${Math.min(255, col[2] + 16)},0.62)`;
        ctx.beginPath();
        ctx.ellipse(-rx * 0.1, -ry * 0.32, rx * 0.28, ry * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 28; i++) {
    ctx.beginPath();
    ctx.ellipse(rng.range(18, size - 18), rng.range(18, size - 18), rng.range(4, 10), rng.range(3, 8), rng.range(0, 2), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
  const tex = toTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function paintPine(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = "rgba(12, 38, 46, 0.96)";
  ctx.beginPath();
  ctx.moveTo(128, 10);
  ctx.lineTo(168, 48);
  ctx.lineTo(150, 52);
  ctx.lineTo(198, 96);
  ctx.lineTo(172, 102);
  ctx.lineTo(220, 150);
  ctx.lineTo(186, 156);
  ctx.lineTo(214, 206);
  ctx.quadraticCurveTo(128, 246, 42, 206);
  ctx.lineTo(70, 156);
  ctx.lineTo(36, 150);
  ctx.lineTo(84, 102);
  ctx.lineTo(58, 96);
  ctx.lineTo(106, 52);
  ctx.lineTo(88, 48);
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < 180; i++) {
    const x = rng.range(36, size - 36);
    const y = rng.range(18, size - 18);
    const half = 18 + (y / size) * 78;
    if (Math.abs(x - 128) > half) continue;
    const teal = rng.chance(0.5);
    ctx.fillStyle = teal ? "rgba(62, 138, 132, 0.96)" : "rgba(28, 86, 96, 0.96)";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + rng.range(-12, 12), y + 12, x + rng.range(-6, 6), y + rng.range(18, 32));
    ctx.quadraticCurveTo(x + rng.range(-8, 8), y + 10, x, y);
    ctx.fill();
    if (rng.chance(0.35)) {
      ctx.strokeStyle = "rgba(176, 220, 210, 0.5)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y + 2);
      ctx.lineTo(x + rng.range(-7, 7), y + rng.range(10, 22));
      ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 22; i++) {
    ctx.beginPath();
    ctx.ellipse(rng.range(40, size - 40), rng.range(40, size - 30), rng.range(4, 9), rng.range(6, 12), rng.range(0, 2), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
  const tex = toTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function paintGrass(rng: Rng): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = canvasOf(size);
  ctx.clearRect(0, 0, size, size);
  for (let i = 0; i < 18; i++) {
    const x = 18 + i * 5.4 + rng.range(-2, 2);
    ctx.strokeStyle = rng.chance(0.5) ? "rgba(42, 78, 52, 0.95)" : "rgba(28, 54, 40, 0.92)";
    ctx.lineWidth = rng.range(1.4, 2.6);
    ctx.beginPath();
    ctx.moveTo(x, 124);
    ctx.quadraticCurveTo(x + rng.range(-8, 8), 70, x + rng.range(-14, 14), rng.range(8, 36));
    ctx.stroke();
  }
  const tex = toTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function paintSkull(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [228, 220, 198], 12);
  ctx.fillStyle = "rgba(40, 28, 24, 0.92)";
  ctx.beginPath();
  ctx.ellipse(88, 108, 28, 34, 0, 0, Math.PI * 2);
  ctx.ellipse(168, 108, 28, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(90, 220, 255, 0.95)";
  ctx.beginPath();
  ctx.ellipse(88, 110, 10, 12, 0, 0, Math.PI * 2);
  ctx.ellipse(168, 110, 10, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(48, 36, 30, 0.9)";
  ctx.beginPath();
  ctx.moveTo(128, 132);
  ctx.lineTo(112, 168);
  ctx.lineTo(144, 168);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(70, 58, 48, 0.8)";
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(86 + i * 16, 188);
    ctx.lineTo(90 + i * 16, 214);
    ctx.stroke();
  }
  return toTexture(canvas);
}

function paintMarble(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [214, 210, 204], 14);
  brush(ctx, rng, size, "rgba(150, 158, 172, 0.55)", 18, 70);
  brush(ctx, rng, size, "rgba(230, 236, 242, 0.4)", 12, 50);
  brush(ctx, rng, size, "rgba(180, 190, 200, 0.35)", 8, 40);
  return toTexture(canvas);
}

function paintBasalt(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [32, 30, 36], 18);
  brush(ctx, rng, size, "rgba(12, 10, 14, 0.5)", 30, 24);
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = "rgba(210, 90, 28, 0.7)";
    ctx.fillRect(rng.int(20, 200), rng.int(20, 200), rng.int(8, 22), rng.int(4, 10));
    ctx.fillStyle = "rgba(255, 180, 70, 0.45)";
    ctx.fillRect(rng.int(20, 200), rng.int(20, 200), 6, 3);
  }
  return toTexture(canvas);
}

function paintCobble(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [70, 64, 56], 20);
  for (let i = 0; i < 18; i++) {
    const x = rng.range(8, size - 40);
    const y = rng.range(8, size - 36);
    const w = rng.range(28, 52);
    const h = rng.range(22, 44);
    const s = 88 + rng.int(-16, 20);
    ctx.fillStyle = `rgb(${s},${s - 6},${s - 14})`;
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, rng.range(-0.3, 0.3), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(28, 24, 20, 0.7)";
    ctx.stroke();
    ctx.fillStyle = "rgba(50, 84, 40, 0.4)";
    ctx.fillRect(x + 6, y + h * 0.55, w * 0.4, 4);
  }
  return toTexture(canvas);
}

function paintOre(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [54, 50, 48], 16);
  const veins: [string, number][] = [
    ["rgba(210, 214, 220, 0.9)", 8],
    ["rgba(220, 180, 60, 0.85)", 6],
    ["rgba(255, 110, 30, 0.85)", 6],
    ["rgba(120, 210, 240, 0.85)", 6],
  ];
  for (const [color, count] of veins) {
    ctx.strokeStyle = color;
    for (let i = 0; i < count; i++) {
      ctx.lineWidth = rng.range(1.5, 3.5);
      ctx.beginPath();
      ctx.moveTo(rng.range(0, size), rng.range(0, size));
      ctx.lineTo(rng.range(0, size), rng.range(0, size));
      ctx.stroke();
    }
  }
  return toTexture(canvas);
}

function paintIce(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [132, 176, 198], 20);
  brush(ctx, rng, size, "rgba(230, 248, 255, 0.45)", 24, 40);
  brush(ctx, rng, size, "rgba(70, 110, 140, 0.3)", 16, 30);
  return toTexture(canvas);
}

function paintMasonry(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [62, 66, 74], 14);
  const rows = 8;
  const h = size / rows;
  for (let y = 0; y < rows; y++) {
    const offset = y % 2 === 0 ? 0 : 16;
    for (let x = -1; x < 6; x++) {
      const px = x * 48 + offset;
      const py = y * h;
      ctx.strokeStyle = "rgba(12, 14, 18, 0.78)";
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 1, py + 1, 46, h - 2);
      ctx.fillStyle = "rgba(150, 160, 172, 0.1)";
      ctx.fillRect(px + 3, py + 3, 20, 3);
    }
  }
  brush(ctx, rng, size, "rgba(40, 56, 36, 0.28)", 20, 16);
  return toTexture(canvas);
}

function paintFlagstone(rng: Rng): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [28, 32, 34], 12);
  ctx.fillStyle = "rgb(22, 26, 28)";
  ctx.fillRect(0, 0, size, size);
  const cols = 5;
  const rows = 6;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cellW = size / cols;
      const cellH = size / rows;
      const ox = col * cellW + rng.range(-8, 10) + (row % 2) * 22;
      const oy = row * cellH + rng.range(-6, 8);
      const w = cellW - rng.range(10, 22);
      const h = cellH - rng.range(8, 18);
      const shade = 54 + rng.int(-8, 10);
      const cool = rng.int(-6, 8);
      ctx.fillStyle = `rgb(${shade - 6},${shade + cool},${shade + 6})`;
      ctx.beginPath();
      ctx.moveTo(ox + rng.range(6, 16), oy + rng.range(3, 10));
      ctx.lineTo(ox + w * 0.46, oy + rng.range(0, 8));
      ctx.lineTo(ox + w - rng.range(4, 14), oy + rng.range(2, 12));
      ctx.lineTo(ox + w - rng.range(2, 10), oy + h - rng.range(4, 12));
      ctx.lineTo(ox + w * 0.38, oy + h - rng.range(0, 8));
      ctx.lineTo(ox + rng.range(2, 12), oy + h - rng.range(2, 10));
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(16, 18, 20, 0.55)";
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.fillStyle = `rgba(${shade + 16},${shade + 18},${shade + 20},0.12)`;
      ctx.fillRect(ox + 10, oy + 8, w * 0.28, 2);
      if (rng.chance(0.7)) {
        ctx.strokeStyle = "rgba(8, 10, 12, 0.5)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(ox + rng.range(10, 24), oy + rng.range(12, 28));
        ctx.quadraticCurveTo(ox + w * 0.42, oy + h * 0.5, ox + w * 0.72, oy + h * 0.68);
        ctx.stroke();
      }
      if (rng.chance(0.22)) {
        ctx.fillStyle = "rgba(150, 196, 210, 0.14)";
        ctx.beginPath();
        ctx.ellipse(ox + w * 0.52, oy + h * 0.62, w * 0.14, 3.5, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      if (rng.chance(0.55)) {
        ctx.fillStyle = "rgba(18, 36, 28, 0.62)";
        ctx.fillRect(ox + 3, oy + h - 7, w * 0.42, 4);
      }
    }
  }
  ctx.strokeStyle = "rgba(150, 196, 210, 0.16)";
  ctx.lineWidth = 1.3;
  for (let i = 0; i < 22; i++) {
    ctx.beginPath();
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    ctx.moveTo(x, y);
    ctx.lineTo(x + rng.range(-28, 28), y + rng.range(-18, 18));
    ctx.stroke();
  }
  brush(ctx, rng, size, "rgba(14, 24, 22, 0.42)", 56, 28);
  return toTexture(canvas);
}

function paintCloth(rng: Rng, base: [number, number, number]): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, base, 18);
  for (let y = 0; y < size; y += 4) {
    ctx.fillStyle = "rgba(0, 0, 0, 0.08)";
    ctx.fillRect(0, y, size, 1);
  }
  brush(ctx, rng, size, "rgba(20, 12, 8, 0.25)", 24, 18);
  return toTexture(canvas);
}

function paintLeather(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [92, 58, 32], 20);
  brush(ctx, rng, size, "rgba(50, 28, 14, 0.35)", 30, 16);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = "rgba(196, 150, 60, 0.85)";
    ctx.beginPath();
    ctx.arc(rng.range(8, size - 8), rng.range(8, size - 8), 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(canvas);
}

function paintChain(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [70, 74, 82], 10);
  for (let y = 6; y < size; y += 10) {
    for (let x = 6; x < size; x += 10) {
      ctx.strokeStyle = "rgba(180, 186, 196, 0.7)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x + ((y / 10) % 2) * 5, y, 3.4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  return toTexture(canvas);
}

function paintBone(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [214, 206, 184], 14);
  ctx.strokeStyle = "rgba(90, 80, 64, 0.55)";
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    const y = 28 + i * 36;
    ctx.beginPath();
    ctx.moveTo(30, y);
    ctx.quadraticCurveTo(128, y + 16, 226, y);
    ctx.stroke();
  }
  return toTexture(canvas);
}

function paintPlate(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [168, 176, 188], 16);
  brush(ctx, rng, size, "rgba(70, 74, 82, 0.35)", 28, 20);
  brush(ctx, rng, size, "rgba(210, 216, 224, 0.22)", 16, 18);
  for (let i = 0; i < 36; i++) {
    const x = rng.range(10, size - 10);
    const y = rng.range(10, size - 10);
    ctx.fillStyle = "rgba(40, 42, 48, 0.8)";
    ctx.beginPath();
    ctx.arc(x, y, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(200, 206, 214, 0.7)";
    ctx.beginPath();
    ctx.arc(x - 0.6, y - 0.6, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(canvas);
}

function paintWood(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [104, 68, 34], 18);
  for (let y = 0; y < size; y += 14) {
    ctx.fillStyle = "rgba(60, 34, 14, 0.35)";
    ctx.fillRect(0, y, size, 2);
  }
  brush(ctx, rng, size, "rgba(40, 22, 10, 0.3)", 20, 24);
  return toTexture(canvas);
}

function paintGoblin(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [108, 156, 68], 24);
  brush(ctx, rng, size, "rgba(48, 84, 32, 0.4)", 36, 16);
  brush(ctx, rng, size, "rgba(120, 150, 60, 0.25)", 20, 12);
  return toTexture(canvas);
}

function paintBeard(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [214, 210, 200], 14);
  for (let i = 0; i < 110; i++) {
    ctx.strokeStyle = `rgba(${180 + rng.int(0, 50)},${176 + rng.int(0, 46)},${168 + rng.int(0, 40)},0.6)`;
    ctx.beginPath();
    const x = rng.range(0, size);
    ctx.moveTo(x, 0);
    ctx.lineTo(x + rng.range(-6, 6), size);
    ctx.stroke();
  }
  return toTexture(canvas);
}

function paintRune(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [36, 24, 48], 12);
  ctx.strokeStyle = "rgba(190, 140, 255, 0.9)";
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const x = 24 + (i % 4) * 58;
    const y = 30 + Math.floor(i / 4) * 110;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 28, y + 18);
    ctx.lineTo(x + 8, y + 48);
    ctx.stroke();
  }
  return toTexture(canvas);
}

function paintCrystal(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  const g = ctx.createLinearGradient(0, 0, size, size);
  g.addColorStop(0, "#d8f6ff");
  g.addColorStop(0.45, "#6ec8ea");
  g.addColorStop(1, "#1a4a68");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  brush(ctx, rng, size, "rgba(255, 255, 255, 0.35)", 18, 30);
  return toTexture(canvas);
}

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(x0, y0);
  const b = hash2(x0 + 1, y0);
  const c = hash2(x0, y0 + 1);
  const d = hash2(x0 + 1, y0 + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(x: number, y: number): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 5; i++) {
    v += valueNoise(x * freq, y * freq) * amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return v;
}

function paintSky(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d context unavailable");
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const ny = y / h;
      const n = fbm(nx * 4.2, ny * 3.1);
      const n2 = fbm(nx * 7.5 + 8, ny * 5.2);
      const swirl = fbm(nx * 3.1 + n * 1.4, ny * 2.4 + n2);
      const zenith = 1 - ny;
      const band = Math.sin((nx * 6.2 + swirl * 2.4) * Math.PI) * 0.5 + 0.5;
      const r = 10 + swirl * 68 + n2 * 26 + band * 12;
      const g = 12 + swirl * 40 + zenith * 20 + n * 10;
      const b = 52 + swirl * 118 + n * 46 + zenith * 34 + band * 18;
      const o = (y * w + x) * 4;
      img.data[o] = clamp(r);
      img.data[o + 1] = clamp(g);
      img.data[o + 2] = clamp(b);
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const rng = new SeedRng(91);
  for (let i = 0; i < 46; i++) {
    const cx = rng.range(-40, w + 40);
    const cy = rng.range(16, h * 0.7);
    const rx = rng.range(70, 190);
    const ry = rng.range(18, 54);
    const cloud = ctx.createRadialGradient(cx, cy, 6, cx, cy, rx);
    const violet = rng.chance(0.48);
    cloud.addColorStop(0, violet ? "rgba(132, 86, 190, 0.55)" : "rgba(74, 108, 196, 0.52)");
    cloud.addColorStop(0.55, violet ? "rgba(64, 42, 120, 0.18)" : "rgba(28, 48, 110, 0.16)");
    cloud.addColorStop(1, "rgba(16, 20, 52, 0)");
    ctx.fillStyle = cloud;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, rng.range(-0.55, 0.55), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineCap = "round";
  for (let i = 0; i < 18; i++) {
    const y = rng.range(30, h * 0.58);
    ctx.strokeStyle = rng.chance(0.5) ? "rgba(96, 70, 160, 0.22)" : "rgba(70, 100, 180, 0.2)";
    ctx.lineWidth = rng.range(10, 26);
    ctx.beginPath();
    ctx.moveTo(-20, y);
    ctx.bezierCurveTo(w * 0.28, y + rng.range(-40, 40), w * 0.62, y + rng.range(-50, 36), w + 20, y + rng.range(-24, 24));
    ctx.stroke();
  }
  // Pinpoint stars are drawn as a 3D point field on the sky dome so they stay crisp.
  const mx = w * 0.58;
  const my = h * 0.22;
  const halo = ctx.createRadialGradient(mx, my, 28, mx, my, 118);
  halo.addColorStop(0, "rgba(210, 236, 255, 0.42)");
  halo.addColorStop(0.35, "rgba(140, 180, 230, 0.16)");
  halo.addColorStop(1, "rgba(40, 70, 140, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(mx, my, 118, 0, Math.PI * 2);
  ctx.fill();
  const moon = ctx.createRadialGradient(mx - 12, my - 12, 6, mx, my, 52);
  moon.addColorStop(0, "#f4fbff");
  moon.addColorStop(0.7, "#d5e8f6");
  moon.addColorStop(1, "#9eb8d0");
  ctx.fillStyle = moon;
  ctx.beginPath();
  ctx.arc(mx, my, 52, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = `rgba(120, 140, 160, ${rng.range(0.18, 0.38)})`;
    ctx.beginPath();
    ctx.arc(mx + rng.range(-26, 26), my + rng.range(-26, 26), rng.range(3, 9), 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = toTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

function paintSlate(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [36, 34, 42], 14);
  for (let y = 0; y < 10; y++) {
    const offset = y % 2 === 0 ? 0 : 12;
    for (let x = -1; x < 8; x++) {
      const px = x * 36 + offset;
      const py = y * 26;
      ctx.fillStyle = `rgb(${42 + rng.int(-6, 8)},${40 + rng.int(-6, 8)},${50 + rng.int(-6, 10)})`;
      ctx.fillRect(px, py, 34, 24);
      ctx.strokeStyle = "rgba(12, 10, 16, 0.7)";
      ctx.strokeRect(px, py, 34, 24);
      ctx.fillStyle = "rgba(160, 170, 190, 0.08)";
      ctx.fillRect(px + 2, py + 2, 14, 3);
    }
  }
  return toTexture(canvas);
}

function paintVortex(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - 128) / 128;
      const dy = (y - 128) / 128;
      const r = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      const swirl = Math.sin(a * 4 + r * 14) * 0.5 + 0.5;
      const o = (y * size + x) * 4;
      img.data[o] = clamp(20 + swirl * 40);
      img.data[o + 1] = clamp(70 + swirl * 90 + (1 - r) * 40);
      img.data[o + 2] = clamp(120 + swirl * 110);
      img.data[o + 3] = clamp((1 - Math.min(1, r)) * 210);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = toTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function paintFlame(): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = canvasOf(size);
  ctx.clearRect(0, 0, size, size);
  const tongues: [number, number, number, number, string][] = [
    [64, 118, 18, 92, "rgba(255, 92, 18, 0.88)"],
    [48, 116, 12, 70, "rgba(255, 120, 28, 0.8)"],
    [80, 116, 12, 74, "rgba(255, 108, 22, 0.82)"],
    [64, 114, 10, 78, "rgba(255, 196, 72, 0.92)"],
    [64, 108, 6, 48, "rgba(255, 244, 190, 0.95)"],
  ];
  for (const [cx, base, half, height, color] of tongues) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, base - height);
    ctx.quadraticCurveTo(cx + half, base - height * 0.45, cx + half * 0.45, base);
    ctx.quadraticCurveTo(cx, base + 4, cx - half * 0.45, base);
    ctx.quadraticCurveTo(cx - half, base - height * 0.45, cx, base - height);
    ctx.fill();
  }
  const tex = toTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function paintBanner(rng: Rng): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, [48, 28, 36], 16);
  ctx.fillStyle = "rgba(160, 120, 50, 0.7)";
  ctx.fillRect(0, 0, size, 10);
  ctx.fillRect(0, size - 18, size, 18);
  ctx.strokeStyle = "rgba(190, 150, 70, 0.8)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(128, 40);
  ctx.lineTo(168, 110);
  ctx.lineTo(128, 180);
  ctx.lineTo(88, 110);
  ctx.closePath();
  ctx.stroke();
  return toTexture(canvas);
}

function paintMist(): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = canvasOf(size);
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  g.addColorStop(0, "rgba(180, 200, 220, 0.35)");
  g.addColorStop(1, "rgba(80, 100, 120, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = toTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function paintGlass(): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = canvasOf(size);
  const g = ctx.createLinearGradient(0, 0, size, size);
  g.addColorStop(0, "#ffcc66");
  g.addColorStop(0.5, "#ff9933");
  g.addColorStop(1, "#c45a18");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = "rgba(30, 22, 16, 0.85)";
  ctx.lineWidth = 4;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo((i * size) / 4, 0);
    ctx.lineTo((i * size) / 4, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, (i * size) / 4);
    ctx.lineTo(size, (i * size) / 4);
    ctx.stroke();
  }
  return toTexture(canvas);
}

function paintGlow(): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = canvasOf(size);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, "rgba(255, 255, 255, 1)");
  g.addColorStop(0.25, "rgba(255, 220, 160, 0.55)");
  g.addColorStop(1, "rgba(255, 180, 80, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = toTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function faceCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d context unavailable");
  ctx.clearRect(0, 0, 256, 256);
  return { canvas, ctx };
}

function finishFace(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = toTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function paintGoblinFace(): THREE.CanvasTexture {
  const { canvas, ctx } = faceCanvas();
  ctx.fillStyle = "#6f9a3c";
  ctx.beginPath();
  ctx.ellipse(128, 132, 92, 104, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#4e7428";
  ctx.beginPath();
  ctx.ellipse(128, 168, 70, 48, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#3d5c20";
  ctx.beginPath();
  ctx.moveTo(48, 108);
  ctx.quadraticCurveTo(128, 78, 208, 108);
  ctx.quadraticCurveTo(128, 128, 48, 108);
  ctx.fill();
  ctx.fillStyle = "#f0c24a";
  ctx.beginPath();
  ctx.ellipse(92, 124, 16, 12, 0, 0, Math.PI * 2);
  ctx.ellipse(164, 124, 16, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1a1008";
  ctx.beginPath();
  ctx.ellipse(94, 125, 6, 8, 0, 0, Math.PI * 2);
  ctx.ellipse(166, 125, 6, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#5a3a22";
  ctx.beginPath();
  ctx.ellipse(128, 156, 14, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2a1810";
  ctx.beginPath();
  ctx.ellipse(128, 188, 36, 16, 0, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = "#f3e6c4";
  for (const x of [108, 122, 136, 150]) {
    ctx.beginPath();
    ctx.moveTo(x, 180);
    ctx.lineTo(x + 6, 198);
    ctx.lineTo(x - 5, 198);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(40, 28, 16, 0.7)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(78, 112);
  ctx.lineTo(108, 118);
  ctx.moveTo(178, 112);
  ctx.lineTo(148, 118);
  ctx.stroke();
  return finishFace(canvas);
}

function paintOrcFace(): THREE.CanvasTexture {
  const { canvas, ctx } = faceCanvas();
  ctx.fillStyle = "#5f8f3e";
  ctx.beginPath();
  ctx.ellipse(128, 128, 96, 100, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#3f6828";
  ctx.beginPath();
  ctx.moveTo(40, 104);
  ctx.quadraticCurveTo(128, 70, 216, 104);
  ctx.lineTo(200, 124);
  ctx.quadraticCurveTo(128, 108, 56, 124);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#e0b85a";
  ctx.beginPath();
  ctx.ellipse(94, 122, 13, 9, 0, 0, Math.PI * 2);
  ctx.ellipse(162, 122, 13, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1a1208";
  ctx.beginPath();
  ctx.arc(96, 123, 4.5, 0, Math.PI * 2);
  ctx.arc(164, 123, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#4a3424";
  ctx.beginPath();
  ctx.ellipse(128, 150, 16, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2a1c14";
  ctx.fillRect(96, 172, 64, 10);
  ctx.fillStyle = "#f0e4c4";
  ctx.beginPath();
  ctx.moveTo(78, 168);
  ctx.quadraticCurveTo(70, 214, 92, 228);
  ctx.quadraticCurveTo(100, 196, 96, 168);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(178, 168);
  ctx.quadraticCurveTo(186, 214, 164, 228);
  ctx.quadraticCurveTo(156, 196, 160, 168);
  ctx.fill();
  return finishFace(canvas);
}

function paintGnomeFace(): THREE.CanvasTexture {
  const { canvas, ctx } = faceCanvas();
  ctx.fillStyle = "#d2ae86";
  ctx.beginPath();
  ctx.ellipse(128, 118, 78, 72, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f4efe6";
  ctx.beginPath();
  ctx.ellipse(128, 168, 70, 52, 0, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = "#efe8dc";
  ctx.beginPath();
  ctx.ellipse(96, 150, 22, 28, 0.2, 0, Math.PI * 2);
  ctx.ellipse(160, 150, 22, 28, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f7f2ea";
  ctx.beginPath();
  ctx.ellipse(92, 128, 14, 10, 0, 0, Math.PI * 2);
  ctx.ellipse(164, 128, 14, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#3a2a1c";
  ctx.beginPath();
  ctx.arc(94, 129, 4, 0, Math.PI * 2);
  ctx.arc(166, 129, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#c48a68";
  ctx.beginPath();
  ctx.ellipse(128, 142, 12, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(90, 60, 40, 0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(128, 168, 16, 0.15, Math.PI - 0.15);
  ctx.stroke();
  return finishFace(canvas);
}

function paintSkullFace(): THREE.CanvasTexture {
  const { canvas, ctx } = faceCanvas();
  ctx.fillStyle = "#f3ead4";
  ctx.beginPath();
  ctx.ellipse(128, 118, 84, 92, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#e4d8bc";
  ctx.beginPath();
  ctx.ellipse(128, 168, 48, 36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1a1210";
  ctx.beginPath();
  ctx.ellipse(94, 112, 22, 28, 0, 0, Math.PI * 2);
  ctx.ellipse(162, 112, 22, 28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7af0ff";
  ctx.beginPath();
  ctx.ellipse(94, 114, 8, 10, 0, 0, Math.PI * 2);
  ctx.ellipse(162, 114, 8, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2a2018";
  ctx.beginPath();
  ctx.moveTo(128, 138);
  ctx.lineTo(112, 168);
  ctx.lineTo(144, 168);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#5a4a3c";
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(100 + i * 11, 186);
    ctx.lineTo(102 + i * 11, 208);
    ctx.stroke();
  }
  return finishFace(canvas);
}

function paintAwning(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  for (let x = 0; x < size; x += 32) {
    ctx.fillStyle = x % 64 === 0 ? "#8a3e32" : "#c4a06a";
    ctx.fillRect(x, 0, 32, size);
  }
  ctx.fillStyle = "rgba(40, 20, 12, 0.18)";
  for (let y = 0; y < size; y += 8) ctx.fillRect(0, y, size, 2);
  return toTexture(canvas);
}

function paintRoughness(rng: Rng, metal: boolean): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = canvasOf(size);
  noiseFill(ctx, size, rng, metal ? [70, 70, 70] : [150, 150, 150], metal ? 30 : 40);
  const tex = toTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

export function createTextures(rng: Rng = new SeedRng(7)): TextureSet {
  if (cached) return cached;
  cached = {
    dirt: paintDirt(rng),
    path: paintPath(rng),
    bark: paintBark(rng, false, false),
    lavaBark: paintBark(rng, true, false),
    char: paintBark(rng, false, true),
    foliageFire: paintFoliage(rng, [[132, 24, 14], [168, 52, 16], [96, 18, 12], [196, 112, 32], [78, 14, 10], [214, 148, 48]], true),
    foliagePine: paintFoliage(rng, [[22, 48, 52], [18, 36, 54], [28, 58, 56], [16, 32, 44]], false),
    foliageArcane: paintFoliage(rng, [[92, 48, 140], [70, 32, 110], [130, 70, 160]], true),
    foliagePoison: paintFoliage(rng, [[48, 110, 42], [32, 84, 36], [70, 130, 48]], true),
    marble: paintMarble(rng),
    basalt: paintBasalt(rng),
    cobble: paintCobble(rng),
    ore: paintOre(rng),
    ice: paintIce(rng),
    masonry: paintMasonry(rng),
    flagstone: paintFlagstone(rng),
    cloth: paintCloth(rng, [62, 42, 34]),
    leather: paintLeather(rng),
    chain: paintChain(rng),
    bone: paintBone(rng),
    plate: paintPlate(rng),
    wood: paintWood(rng),
    goblin: paintGoblin(rng),
    beard: paintBeard(rng),
    rune: paintRune(rng),
    crystal: paintCrystal(rng),
    sky: paintSky(),
    glow: paintGlow(),
    roughnessStone: paintRoughness(rng, false),
    roughnessMetal: paintRoughness(rng, true),
    slate: paintSlate(rng),
    vortex: paintVortex(),
    flame: paintFlame(),
    banner: paintBanner(rng),
    mist: paintMist(),
    pine: paintPine(rng),
    glass: paintGlass(),
    grass: paintGrass(rng),
    skull: paintSkull(rng),
    goblinFace: paintGoblinFace(),
    orcFace: paintOrcFace(),
    gnomeFace: paintGnomeFace(),
    skullFace: paintSkullFace(),
    awning: paintAwning(),
  };
  return cached;
}

export function painted(opts: {
  color: number;
  map?: THREE.Texture;
  roughnessMap?: THREE.Texture;
  emissive?: number;
  emissiveIntensity?: number;
  metalness?: number;
  roughness?: number;
  transparent?: boolean;
  alphaTest?: number;
  side?: THREE.Side;
  flat?: boolean;
}): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    metalness: opts.metalness ?? 0.08,
    roughness: opts.roughness ?? 0.78,
    flatShading: opts.flat ?? false,
    transparent: opts.transparent ?? false,
    alphaTest: opts.alphaTest ?? 0,
    side: opts.side ?? THREE.FrontSide,
  });
  if (opts.map) mat.map = opts.map;
  if (opts.roughnessMap) mat.roughnessMap = opts.roughnessMap;
  return mat;
}

export function lambert(opts: {
  color: number;
  map?: THREE.Texture;
  emissive?: number;
  emissiveIntensity?: number;
  flat?: boolean;
}): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    color: opts.color,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    flatShading: opts.flat ?? false,
  });
  if (opts.map) mat.map = opts.map;
  return mat;
}

export function glowSprite(tex: THREE.Texture, color: number, scale: number): THREE.Sprite {
  const mat = new THREE.SpriteMaterial({
    map: tex,
    color,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.08,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.setScalar(scale);
  return sprite;
}
