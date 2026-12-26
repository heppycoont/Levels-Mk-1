import * as THREE from "three";

export type CameraMode = "third" | "first";

const MIN_DIST = 2.2;
const MAX_DIST = 11;
const DEFAULT_DIST = 4.7;

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  mode: CameraMode = "third";
  yaw = 0;
  pitch = 0.12;
  debugDist: number | null = null;
  debugCam: { x: number; y: number; z: number; lx: number; ly: number; lz: number } | null = null;
  private readonly target = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private targetDist = DEFAULT_DIST;
  private zoomDist = DEFAULT_DIST;
  private dist = DEFAULT_DIST;
  shake = 0;
  concussion = 0;
  limp = 0;
  limpPhase = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.08, 420);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  addLook(dx: number, dy: number): void {
    if (!Number.isFinite(this.yaw)) this.yaw = 0;
    if (!Number.isFinite(this.pitch)) this.pitch = 0.12;
    if (Number.isFinite(dx)) this.yaw -= dx;
    if (Number.isFinite(dy)) this.pitch -= dy;
    this.pitch = Math.max(-0.7, Math.min(0.85, this.pitch));
  }

  zoomBy(deltaY: number): void {
    if (!Number.isFinite(deltaY) || deltaY === 0) return;
    const step = Math.max(-1.4, Math.min(1.4, deltaY * 0.012));
    this.targetDist = Math.max(MIN_DIST, Math.min(MAX_DIST, this.targetDist + step));
  }

  followDistance(): number {
    return this.zoomDist;
  }

  shoulderOffset(): number {
    return this.shoulderFor(this.dist);
  }

  snapTo(playerPos: THREE.Vector3): void {
    this.target.copy(playerPos);
    this.target.y += 1.35;
    this.zoomDist = this.debugDist ?? this.targetDist;
    this.dist = this.zoomDist;
    this.place(this.dist);
    this.aimCamera();
  }

  forwardFlat(): THREE.Vector3 {
    return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  rightFlat(): THREE.Vector3 {
    return new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  aimDir(): THREE.Vector3 {
    const cp = Math.cos(this.pitch);
    return new THREE.Vector3(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp).normalize();
  }

  update(playerPos: THREE.Vector3, dt: number, blockDistance: number | null = null): void {
    this.target.copy(playerPos);
    this.target.y += 1.35;

    if (this.debugCam) {
      this.camera.position.set(this.debugCam.x, this.debugCam.y, this.debugCam.z);
      this.look.set(this.debugCam.lx, this.debugCam.ly, this.debugCam.lz);
      this.camera.lookAt(this.look);
      return;
    }

    if (this.mode === "first") {
      this.camera.position.copy(this.target);
      this.look.copy(this.target).add(this.aimDir());
      this.camera.lookAt(this.look);
      return;
    }

    const step = Number.isFinite(dt) ? Math.max(0, Math.min(0.05, dt)) : 0;
    const wanted = this.debugDist ?? this.targetDist;
    const zoomFollow = 1 - Math.exp(-7.5 * step);
    this.zoomDist += (wanted - this.zoomDist) * zoomFollow;
    this.dist = this.zoomDist;
    if (blockDistance !== null && blockDistance < this.dist) this.dist = blockDistance;
    this.dist = Math.max(MIN_DIST * 0.55, Math.min(MAX_DIST, this.dist));

    this.place(this.debugDist ?? this.dist);
    const cam = this.camera.position;
    if (!Number.isFinite(cam.x) || !Number.isFinite(cam.y) || !Number.isFinite(cam.z) || cam.distanceTo(this.desired) > 28) {
      cam.copy(this.desired);
    } else {
      const follow = 1 - Math.exp(-10 * step);
      cam.lerp(this.desired, follow);
    }
    if (blockDistance !== null) {
      const allowed = this.target.distanceTo(cam);
      if (allowed > blockDistance + 0.02) {
        const pull = this.desired.clone().sub(this.target).normalize();
        cam.copy(this.target).addScaledVector(pull, blockDistance);
      }
    }
    if (cam.y < 0.42) cam.y = 0.42;
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dt * 2.4);
    }
    if (this.concussion > 0) {
      const sway = this.concussion;
      this.camera.position.x += Math.sin(performance.now() * 0.0042) * 0.045 * sway;
      this.camera.position.y += Math.sin(performance.now() * 0.0031) * 0.028 * sway;
    }
    if (this.limp > 0) {
      this.camera.position.y += Math.abs(Math.sin(this.limpPhase)) * 0.07 * this.limp;
      this.camera.position.x += Math.sin(this.limpPhase) * 0.035 * this.limp;
    }
    this.aimCamera();
  }

  private shoulderFor(dist: number): number {
    if (this.debugDist) return 0.2;
    return 0.98 + dist * 0.04;
  }

  private place(dist: number): void {
    const shoulder = this.shoulderFor(dist);
    const height = (this.debugDist ? 0.55 : 0.82) + this.pitch * 1.45;
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    this.desired.set(
      this.target.x - fx * dist + rx * shoulder,
      this.target.y + height,
      this.target.z - fz * dist + rz * shoulder,
    );
  }

  private aimCamera(): void {
    this.look.copy(this.camera.position).addScaledVector(this.aimDir(), 8);
    this.camera.lookAt(this.look);
  }
}
