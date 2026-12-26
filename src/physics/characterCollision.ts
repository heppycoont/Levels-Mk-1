import * as CANNON from "cannon-es";
import { bodyMeta } from "./PhysicsWorld";

export const PLAYER_RADIUS = 0.38;
export const STEP_UP = 0.25;
const SOLVER_ITERS = 4;

export interface CollisionSkip {
  held?: CANNON.Body | null;
  ignore?: Set<CANNON.Body>;
}

function isGround(body: CANNON.Body): boolean {
  return !!bodyMeta(body).ground;
}

function yawAxes(body: CANNON.Body): { cx: number; cz: number; ax: number; az: number; hx: number; hz: number } {
  const shape = body.shapes[0];
  const hx = shape instanceof CANNON.Box ? shape.halfExtents.x : 0.4;
  const hz = shape instanceof CANNON.Box ? shape.halfExtents.z : 0.4;
  const yaw = 2 * Math.atan2(body.quaternion.y, body.quaternion.w);
  return {
    cx: body.position.x,
    cz: body.position.z,
    ax: Math.cos(yaw),
    az: Math.sin(yaw),
    hx,
    hz,
  };
}

function boxTop(body: CANNON.Body): number {
  const shape = body.shapes[0];
  const hy = shape instanceof CANNON.Box ? shape.halfExtents.y : 0.4;
  return body.position.y + hy;
}

function overlapsVertically(player: CANNON.Body, body: CANNON.Body): boolean {
  const shape = body.shapes[0];
  if (shape instanceof CANNON.Sphere) {
    return Math.abs(player.position.y - body.position.y) < PLAYER_RADIUS + shape.radius + 0.05;
  }
  const hy = shape instanceof CANNON.Box ? shape.halfExtents.y : 0.5;
  const top = body.position.y + hy;
  const bot = body.position.y - hy;
  const pTop = player.position.y + PLAYER_RADIUS;
  const pBot = player.position.y - PLAYER_RADIUS;
  return pTop > bot + 0.02 && pBot < top - 0.01;
}

function resolveCircleAabb(player: CANNON.Body, body: CANNON.Body): number {
  const box = yawAxes(body);
  const dx = player.position.x - box.cx;
  const dz = player.position.z - box.cz;
  const lx = dx * box.ax + dz * box.az;
  const lz = -dx * box.az + dz * box.ax;
  const qx = Math.max(-box.hx, Math.min(box.hx, lx));
  const qz = Math.max(-box.hz, Math.min(box.hz, lz));
  let nx = lx - qx;
  let nz = lz - qz;
  const dist = Math.hypot(nx, nz);
  const feet = player.position.y - PLAYER_RADIUS;
  const top = boxTop(body);
  const step = top - feet;

  if (dist < 1e-5) {
    const penX = box.hx - Math.abs(lx);
    const penZ = box.hz - Math.abs(lz);
    if (penX < penZ) {
      nx = lx >= 0 ? 1 : -1;
      nz = 0;
      const push = penX + PLAYER_RADIUS;
      player.position.x += (nx * box.ax - nz * box.az) * push;
      player.position.z += (nx * box.az + nz * box.ax) * push;
      return push;
    }
    nx = 0;
    nz = lz >= 0 ? 1 : -1;
    const push = penZ + PLAYER_RADIUS;
    player.position.x += (nx * box.ax - nz * box.az) * push;
    player.position.z += (nx * box.az + nz * box.ax) * push;
    return push;
  }

  if (dist >= PLAYER_RADIUS) return 0;
  if (step > 0.02 && step <= STEP_UP && feet < top) {
    player.position.y = top + PLAYER_RADIUS;
    return 0;
  }
  const push = PLAYER_RADIUS - dist;
  const wx = (nx / dist) * box.ax - (nz / dist) * box.az;
  const wz = (nx / dist) * box.az + (nz / dist) * box.ax;
  player.position.x += wx * push;
  player.position.z += wz * push;
  const vn = player.velocity.x * wx + player.velocity.z * wz;
  if (vn < 0) {
    player.velocity.x -= vn * wx;
    player.velocity.z -= vn * wz;
  }
  return push;
}

function resolveCircleCircle(player: CANNON.Body, body: CANNON.Body, radius: number, pushBody: boolean): number {
  let dx = player.position.x - body.position.x;
  let dz = player.position.z - body.position.z;
  let dist = Math.hypot(dx, dz);
  const minDist = PLAYER_RADIUS + radius;
  if (dist >= minDist) return 0;
  if (dist < 1e-4) {
    dx = 1;
    dz = 0;
    dist = 1;
  }
  const push = minDist - dist;
  const nx = dx / dist;
  const nz = dz / dist;
  const playerShare = pushBody ? 0.62 : 1;
  player.position.x += nx * push * playerShare;
  player.position.z += nz * push * playerShare;
  if (pushBody && body.mass > 0 && body.type === CANNON.Body.DYNAMIC) {
    body.position.x -= nx * push * (1 - playerShare);
    body.position.z -= nz * push * (1 - playerShare);
    body.velocity.x -= nx * 1.4;
    body.velocity.z -= nz * 1.4;
    body.wakeUp();
  }
  const vn = player.velocity.x * nx + player.velocity.z * nz;
  if (vn < 0) {
    player.velocity.x -= vn * nx;
    player.velocity.z -= vn * nz;
  }
  return push;
}

function shouldSkip(body: CANNON.Body, player: CANNON.Body, skip: CollisionSkip): boolean {
  if (body === player) return true;
  if (isGround(body)) return true;
  if (skip.held && body === skip.held) return true;
  if (skip.ignore?.has(body)) return true;
  if (body.collisionResponse === false) return true;
  return false;
}

export function depenetratePlayer(player: CANNON.Body, bodies: CANNON.Body[], skip: CollisionSkip = {}): number {
  let worst = 0;
  for (let iter = 0; iter < SOLVER_ITERS; iter++) {
    for (const body of bodies) {
      if (shouldSkip(body, player, skip)) continue;
      if (!overlapsVertically(player, body)) continue;
      const shape = body.shapes[0];
      if (shape instanceof CANNON.Sphere) {
        worst = Math.max(worst, resolveCircleCircle(player, body, shape.radius, body.mass > 0));
      } else if (shape instanceof CANNON.Box) {
        const dynamic = body.mass > 0 && body.type === CANNON.Body.DYNAMIC;
        if (dynamic) {
          const radius = Math.max(shape.halfExtents.x, shape.halfExtents.z);
          worst = Math.max(worst, resolveCircleCircle(player, body, radius, true));
        } else {
          worst = Math.max(worst, resolveCircleAabb(player, body));
        }
      }
    }
  }
  return worst;
}

export function playerOverlapsSolid(player: CANNON.Body, bodies: CANNON.Body[], skip: CollisionSkip = {}, slack = 0.04): boolean {
  for (const body of bodies) {
    if (shouldSkip(body, player, skip)) continue;
    if (!overlapsVertically(player, body)) continue;
    const shape = body.shapes[0];
    if (shape instanceof CANNON.Sphere) {
      const d = Math.hypot(player.position.x - body.position.x, player.position.z - body.position.z);
      if (d < PLAYER_RADIUS + shape.radius - slack) return true;
    } else if (shape instanceof CANNON.Box) {
      if (body.mass > 0 && body.type === CANNON.Body.DYNAMIC) {
        const radius = Math.max(shape.halfExtents.x, shape.halfExtents.z);
        const d = Math.hypot(player.position.x - body.position.x, player.position.z - body.position.z);
        if (d < PLAYER_RADIUS + radius - slack) return true;
      } else {
        const box = yawAxes(body);
        const dx = player.position.x - box.cx;
        const dz = player.position.z - box.cz;
        const lx = dx * box.ax + dz * box.az;
        const lz = -dx * box.az + dz * box.ax;
        const qx = Math.max(-box.hx, Math.min(box.hx, lx));
        const qz = Math.max(-box.hz, Math.min(box.hz, lz));
        const dist = Math.hypot(lx - qx, lz - qz);
        const inside = Math.abs(lx) < box.hx && Math.abs(lz) < box.hz;
        if (inside || dist < PLAYER_RADIUS - slack) return true;
      }
    }
  }
  return false;
}

export function findClearPosition(
  player: CANNON.Body,
  bodies: CANNON.Body[],
  skip: CollisionSkip,
  prefer: Array<{ x: number; z: number }>,
): { x: number; z: number } | null {
  const ox = player.position.x;
  const oz = player.position.z;
  const tryAt = (x: number, z: number) => {
    player.position.x = x;
    player.position.z = z;
    return !playerOverlapsSolid(player, bodies, skip, 0.02);
  };
  for (let r = 0.35; r <= 6; r += 0.35) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const x = ox + Math.cos(a) * r;
      const z = oz + Math.sin(a) * r;
      if (tryAt(x, z)) {
        player.position.x = ox;
        player.position.z = oz;
        return { x, z };
      }
    }
  }
  const ordered = prefer
    .slice()
    .sort((a, b) => Math.hypot(a.x - ox, a.z - oz) - Math.hypot(b.x - ox, b.z - oz));
  for (const spot of ordered) {
    if (tryAt(spot.x, spot.z)) {
      player.position.x = ox;
      player.position.z = oz;
      return spot;
    }
  }
  player.position.x = ox;
  player.position.z = oz;
  return null;
}
