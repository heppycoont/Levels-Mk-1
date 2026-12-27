import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import type { TextureSet } from "./textures";
import { N8AOPass } from "n8ao";
import { makeBiomeSky, setSkyBiome, BiomeParticles } from "./atmosphere";
import { tickWind } from "./terrain";
import { updateEzTrees } from "./eztree";
import type { BiomeId } from "../world/World";

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  crisp = false;
  internalW = 640;
  internalH = 360;
  readonly ambient: THREE.AmbientLight;
  readonly hemi: THREE.HemisphereLight;
  readonly moon: THREE.DirectionalLight;
  readonly rim: THREE.DirectionalLight;
  fog: THREE.FogExp2;
  private readonly lookScratch = {
    fog: new THREE.Color(),
    ambient: new THREE.Color(),
    bg: new THREE.Color(),
    moon: new THREE.Color(),
    rim: new THREE.Color(),
    hemi: new THREE.Color(),
    hemiGround: new THREE.Color(),
  };
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private ao: N8AOPass | null = null;
  private sky: THREE.Mesh | null = null;
  private particles: BiomeParticles | null = null;
  bloomEnabled = true;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(1);
    this.renderer.setClearColor(0x07061a, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(0x14122c, 0.012);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0x07061a);

    this.ambient = new THREE.AmbientLight(0x7380b0, 0.7);
    this.hemi = new THREE.HemisphereLight(0xa8b8f0, 0x4a6254, 1.28);
    this.moon = new THREE.DirectionalLight(0xe4f0ff, 1.72);
    this.moon.position.set(16, 9, -18);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(1024, 1024);
    this.moon.shadow.camera.near = 1;
    this.moon.shadow.camera.far = 70;
    this.moon.shadow.camera.left = -28;
    this.moon.shadow.camera.right = 28;
    this.moon.shadow.camera.top = 28;
    this.moon.shadow.camera.bottom = -28;
    this.moon.shadow.bias = -0.0008;
    this.rim = new THREE.DirectionalLight(0xffc8a0, 0.55);
    this.rim.position.set(-14, 6, 12);
    this.renderer.toneMappingExposure = 1.08;
    this.scene.add(this.ambient);
    this.scene.add(this.hemi);
    this.scene.add(this.moon);
    this.scene.add(this.rim);
    this.scene.add(this.moon.target);

    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  attachSky(tex: TextureSet): void {
    if (this.sky) this.scene.remove(this.sky);
    this.sky = makeBiomeSky();
    this.scene.add(this.sky);
    if (!this.particles) this.particles = new BiomeParticles(this.scene);
    void tex;
  }

  compileScene(camera: THREE.Camera): void {
    this.renderer.compile(this.scene, camera);
  }

  setAtmosphere(biome: BiomeId, x: number, y: number, z: number, dt: number, blend: number): void {
    if (this.sky) setSkyBiome(this.sky, biome, blend);
    this.particles?.update(dt, biome, x, y, z);
    tickWind(performance.now() * 0.001);
    updateEzTrees(performance.now() * 0.001);
  }

  setBiomeLook(opts: {
    fogColor: number;
    fogDensity: number;
    ambient: number;
    bg: number;
    moon?: number;
    moonColor?: number;
    rim?: number;
    rimColor?: number;
    hemi?: number;
    hemiSky?: number;
    hemiGround?: number;
    ambientColor?: number;
    sky?: boolean;
  }): void {
    this.fog.color.setHex(opts.fogColor);
    this.fog.density = opts.fogDensity;
    this.ambient.intensity = opts.ambient;
    this.scene.background = new THREE.Color(opts.bg);
    this.renderer.setClearColor(opts.bg, 1);
    const crypt = opts.fogColor === 0x163044 || opts.fogColor === 0x0a1824;
    const mire = opts.fogColor === 0x0c1810;
    const rift = opts.fogColor === 0x12081c;
    if (this.sky) this.sky.visible = true;
    this.moon.intensity = opts.moon ?? (crypt ? 1.15 : mire ? 0.82 : rift ? 0.95 : 1.55);
    this.moon.color.setHex(opts.moonColor ?? (crypt ? 0xc8e4ff : mire ? 0xc8e0b0 : rift ? 0xd0c4ff : 0xffd2b0));
    this.rim.intensity = opts.rim ?? (crypt ? 0.42 : mire ? 0.34 : rift ? 0.48 : 0.62);
    this.rim.color.setHex(opts.rimColor ?? (crypt ? 0x9fd8ff : mire ? 0x6dcc7a : rift ? 0x9a6cff : 0xff8a4a));
    this.hemi.intensity = opts.hemi ?? (crypt ? 1.15 : mire ? 0.88 : rift ? 0.92 : 1.05);
    this.hemi.color.setHex(opts.hemiSky ?? (crypt ? 0xb4d4ee : mire ? 0x6dcc7a : rift ? 0xb9a0ff : 0xffc8a0));
    this.hemi.groundColor.setHex(opts.hemiGround ?? (crypt ? 0x243848 : mire ? 0x1a2818 : rift ? 0x1a1028 : 0x3a2418));
    this.ambient.color.setHex(opts.ambientColor ?? (crypt ? 0x7a9ab8 : mire ? 0x3d6a48 : rift ? 0x6a58a0 : 0x6a5848));
  }

  lerpBiomeLook(
    opts: {
      fogColor: number;
      fogDensity: number;
      ambient: number;
      bg: number;
      moon: number;
      moonColor: number;
      rim: number;
      rimColor: number;
      hemi: number;
      hemiSky: number;
      hemiGround: number;
      ambientColor: number;
      sky: boolean;
    },
    t: number,
  ): void {
    const k = Math.max(0, Math.min(1, t));
    this.fog.color.lerp(this.lookScratch.fog.setHex(opts.fogColor), k);
    this.fog.density += (opts.fogDensity - this.fog.density) * k;
    this.ambient.intensity += (opts.ambient - this.ambient.intensity) * k;
    this.ambient.color.lerp(this.lookScratch.ambient.setHex(opts.ambientColor), k);
    if (!(this.scene.background instanceof THREE.Color)) this.scene.background = new THREE.Color(opts.bg);
    this.scene.background.lerp(this.lookScratch.bg.setHex(opts.bg), k);
    const bg = this.scene.background;
    this.renderer.setClearColor(bg, 1);
    this.moon.intensity += (opts.moon - this.moon.intensity) * k;
    this.moon.color.lerp(this.lookScratch.moon.setHex(opts.moonColor), k);
    this.rim.intensity += (opts.rim - this.rim.intensity) * k;
    this.rim.color.lerp(this.lookScratch.rim.setHex(opts.rimColor), k);
    this.hemi.intensity += (opts.hemi - this.hemi.intensity) * k;
    this.hemi.color.lerp(this.lookScratch.hemi.setHex(opts.hemiSky), k);
    this.hemi.groundColor.lerp(this.lookScratch.hemiGround.setHex(opts.hemiGround), k);
    if (this.sky) this.sky.visible = true;
  }

  toggleCrisp(): boolean {
    this.crisp = !this.crisp;
    this.renderer.domElement.classList.toggle("crisp", this.crisp);
    this.resize();
    return this.crisp;
  }

  forceCrisp(on: boolean): void {
    this.crisp = on;
    this.renderer.domElement.classList.toggle("crisp", this.crisp);
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (this.crisp) {
      this.renderer.setSize(w, h, false);
      this.internalW = w;
      this.internalH = h;
    } else {
      const targetH = 720;
      const targetW = Math.round((w / h) * targetH);
      this.internalW = Math.max(960, Math.min(1280, targetW));
      this.internalH = targetH;
      this.renderer.setSize(this.internalW, this.internalH, false);
    }
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.rebuildComposer();
  }

  private rebuildComposer(): void {
    this.composer?.dispose();
    const composer = new EffectComposer(this.renderer);
    composer.setSize(this.internalW, this.internalH);
    const camera = this.cameraFallback();
    this.ao = new N8AOPass(this.scene, camera, this.internalW, this.internalH);
    this.ao.configuration.aoRadius = 2.2;
    this.ao.configuration.distanceFalloff = 1.0;
    this.ao.configuration.intensity = 1.7;
    this.ao.configuration.gammaCorrection = false;
    composer.addPass(this.ao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(this.internalW, this.internalH), 0.22, 0.32, 1.15);
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  private cameraRef: THREE.Camera | null = null;

  private cameraFallback(): THREE.Camera {
    return this.cameraRef ?? new THREE.PerspectiveCamera();
  }

  render(camera: THREE.Camera): void {
    this.cameraRef = camera;
    this.moon.target.position.set(camera.position.x, 0, camera.position.z);
    this.moon.position.set(camera.position.x + 16, 8, camera.position.z - 18);
    this.rim.position.set(camera.position.x - 12, 5.5, camera.position.z + 10);
    if (this.sky) this.sky.position.copy(camera.position);
    if (this.ao) this.ao.camera = camera;
    if (this.bloomEnabled && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, camera);
    }
  }
}
