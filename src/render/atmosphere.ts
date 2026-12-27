import * as THREE from "three";
import {
  BatchedRenderer,
  ConstantColor,
  ConstantValue,
  IntervalValue,
  ParticleSystem,
  SphereEmitter,
} from "three.quarks";
import { Vector4 } from "quarks.core";
import type { BiomeId } from "../world/World";

const SKY: Record<BiomeId, { top: number; horizon: number; cloud: number; glow: number }> = {
  town: { top: 0x2a3458, horizon: 0xd49262, cloud: 0xf0d2b0, glow: 0xffc888 },
  meadow: { top: 0x3a5680, horizon: 0xe8b878, cloud: 0xf6e0c0, glow: 0xffd8a0 },
  woods: { top: 0x1a2834, horizon: 0x7a8a74, cloud: 0xa8b8a4, glow: 0xc8d8b0 },
  forest: { top: 0x2a1014, horizon: 0xc44828, cloud: 0x6a2818, glow: 0xff7a32 },
  crypt: { top: 0x0c1c30, horizon: 0x8eb8d0, cloud: 0xd8ecf6, glow: 0xb8e8ff },
  mire: { top: 0x0c1814, horizon: 0x3a6a48, cloud: 0x6a8a58, glow: 0x8ed86a },
  void: { top: 0x06040e, horizon: 0x2a1848, cloud: 0x6a48a0, glow: 0xc8b0ff },
};

function softSprite(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const sprite = { tex: null as THREE.CanvasTexture | null };
const skyScratch = {
  top: new THREE.Color(),
  horizon: new THREE.Color(),
  cloud: new THREE.Color(),
  glow: new THREE.Color(),
};

export function makeBiomeSky(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(SKY.town.top) },
      uHorizon: { value: new THREE.Color(SKY.town.horizon) },
      uCloud: { value: new THREE.Color(SKY.town.cloud) },
      uGlow: { value: new THREE.Color(SKY.town.glow) },
      uTime: { value: 0 },
      uStars: { value: 0.15 },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uCloud;
      uniform vec3 uGlow;
      uniform float uTime;
      uniform float uStars;
      varying vec3 vPos;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }
      void main() {
        vec3 dir = normalize(vPos);
        float h = dir.y;
        vec3 col = mix(uHorizon, uTop, smoothstep(-0.05, 0.72, h));
        vec2 uv = dir.xz / max(0.18, h + 0.35);
        float n = noise(uv * 2.4 + uTime * 0.015) * 0.55 + noise(uv * 5.5 - uTime * 0.01) * 0.3 + noise(uv * 11.0) * 0.15;
        float clouds = smoothstep(0.42, 0.72, n) * smoothstep(-0.02, 0.28, h) * smoothstep(0.85, 0.25, h);
        col = mix(col, uCloud, clouds * 0.72);
        float sun = pow(max(dot(dir, normalize(vec3(0.35, 0.18, -0.55))), 0.0), 28.0);
        col += uGlow * sun * 0.85;
        float star = step(0.992, hash(floor(dir.xz * 180.0 + dir.y * 90.0)));
        col += vec3(star) * uStars * smoothstep(0.05, 0.4, h);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), mat);
  mesh.name = "biome-sky";
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

export function setSkyBiome(sky: THREE.Mesh, biome: BiomeId, blend: number): void {
  const mat = sky.material;
  if (!(mat instanceof THREE.ShaderMaterial)) return;
  const look = SKY[biome];
  const k = Math.max(0, Math.min(1, blend));
  (mat.uniforms.uTop!.value as THREE.Color).lerp(skyScratch.top.setHex(look.top), k);
  (mat.uniforms.uHorizon!.value as THREE.Color).lerp(skyScratch.horizon.setHex(look.horizon), k);
  (mat.uniforms.uCloud!.value as THREE.Color).lerp(skyScratch.cloud.setHex(look.cloud), k);
  (mat.uniforms.uGlow!.value as THREE.Color).lerp(skyScratch.glow.setHex(look.glow), k);
  const stars = biome === "void" ? 0.85 : biome === "crypt" ? 0.45 : biome === "town" ? 0.2 : 0.08;
  mat.uniforms.uStars!.value += (stars - mat.uniforms.uStars!.value) * k;
  mat.uniforms.uTime!.value = performance.now() * 0.001;
}

const PARTICLE: Record<BiomeId, { color: Vector4; speed: number; size: number; rate: number }> = {
  town: { color: new Vector4(1, 0.86, 0.55, 0.7), speed: 0.18, size: 0.16, rate: 14 },
  meadow: { color: new Vector4(0.98, 0.92, 0.5, 0.65), speed: 0.16, size: 0.14, rate: 16 },
  woods: { color: new Vector4(0.75, 0.9, 0.5, 0.5), speed: 0.12, size: 0.18, rate: 12 },
  forest: { color: new Vector4(1, 0.48, 0.14, 0.85), speed: 0.42, size: 0.16, rate: 28 },
  crypt: { color: new Vector4(0.88, 0.95, 1, 0.8), speed: 0.28, size: 0.12, rate: 26 },
  mire: { color: new Vector4(0.5, 0.9, 0.38, 0.6), speed: 0.12, size: 0.2, rate: 18 },
  void: { color: new Vector4(0.68, 0.46, 1, 0.75), speed: 0.16, size: 0.14, rate: 18 },
};

export class BiomeParticles {
  readonly batch = new BatchedRenderer();
  private readonly systems = new Map<BiomeId, ParticleSystem>();
  private active: BiomeId | null = null;
  private outgoing: BiomeId | null = null;
  private fade = 1;

  constructor(scene: THREE.Scene) {
    scene.add(this.batch);
    if (!sprite.tex) sprite.tex = softSprite();
    for (const biome of Object.keys(PARTICLE) as BiomeId[]) {
      const look = PARTICLE[biome];
      const system = new ParticleSystem({
        duration: 4,
        looping: true,
        worldSpace: false,
        shape: new SphereEmitter({ radius: 11, thickness: 1 }),
        startLife: new IntervalValue(1.8, 3.6),
        startSpeed: new ConstantValue(look.speed),
        startSize: new ConstantValue(look.size),
        startColor: new ConstantColor(look.color),
        emissionOverTime: new ConstantValue(look.rate),
        material: new THREE.MeshBasicMaterial({
          map: sprite.tex,
          color: 0xffffff,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      });
      system.emitter.visible = false;
      scene.add(system.emitter);
      this.batch.addSystem(system);
      this.systems.set(biome, system);
      this.setOpacity(system, 0);
    }
  }

  update(dt: number, biome: BiomeId, x: number, y: number, z: number): void {
    if (this.active !== biome) {
      if (this.outgoing && this.outgoing !== biome) {
        const stale = this.systems.get(this.outgoing);
        if (stale) {
          stale.emitter.visible = false;
          this.setOpacity(stale, 0);
        }
      }
      this.outgoing = this.active;
      this.active = biome;
      this.fade = this.outgoing ? 0 : 1;
      const next = this.systems.get(biome);
      if (next) {
        next.emitter.visible = true;
        this.setOpacity(next, this.fade);
      }
    }
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + Math.max(0, dt) * 1.35);
      if (this.active) {
        const current = this.systems.get(this.active);
        if (current) this.setOpacity(current, this.fade);
      }
      if (this.outgoing) {
        const prev = this.systems.get(this.outgoing);
        if (prev) {
          prev.emitter.visible = true;
          prev.emitter.position.set(x, y + 1.4, z);
          this.setOpacity(prev, 1 - this.fade);
          if (this.fade >= 1) {
            prev.emitter.visible = false;
            this.setOpacity(prev, 0);
            this.outgoing = null;
          }
        }
      }
    }
    const current = this.systems.get(biome);
    if (current) current.emitter.position.set(x, y + 1.4, z);
    this.batch.update(dt);
  }

  private setOpacity(system: ParticleSystem, opacity: number): void {
    const mat = system.material;
    if ("opacity" in mat) {
      mat.transparent = true;
      mat.opacity = opacity;
    }
  }
}
