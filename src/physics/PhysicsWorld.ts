import * as CANNON from "cannon-es";

export const GROUP_WORLD = 1;
export const GROUP_PLAYER = 2;
export const GROUP_ENEMY = 4;
export const GROUP_PROP = 8;
export const GROUP_HELD = 16;

export interface BodyMeta {
  ground?: boolean;
  crypt?: boolean;
  entityId?: string;
  thrown?: boolean;
  thrower?: string;
  falling?: boolean;
  hanging?: boolean;
}

export function bodyMeta(body: CANNON.Body): BodyMeta {
  const tagged = body as CANNON.Body & { userData?: BodyMeta };
  if (!tagged.userData) tagged.userData = {};
  return tagged.userData;
}

export class PhysicsWorld {
  readonly world: CANNON.World;
  readonly defaultMat: CANNON.Material;
  readonly iceMat: CANNON.Material;
  readonly icePropMat: CANNON.Material;
  readonly playerMat: CANNON.Material;
  readonly stoneMat: CANNON.Material;
  groundFriction = 0.55;

  constructor() {
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -22, 0),
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;
    this.world.defaultContactMaterial.friction = 0.45;
    this.world.defaultContactMaterial.restitution = 0.08;
    (this.world.solver as CANNON.GSSolver).iterations = 12;

    this.defaultMat = new CANNON.Material("default");
    this.iceMat = new CANNON.Material("ice");
    this.icePropMat = new CANNON.Material("iceProp");
    this.playerMat = new CANNON.Material("player");
    this.stoneMat = new CANNON.Material("stone");

    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.defaultMat, this.defaultMat, {
        friction: 0.5,
        restitution: 0.06,
      }),
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.iceMat, this.iceMat, {
        friction: 0.04,
        restitution: 0.02,
      }),
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.playerMat, this.defaultMat, {
        friction: 0.0,
        restitution: 0.0,
      }),
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.playerMat, this.iceMat, {
        friction: 0.0,
        restitution: 0.0,
      }),
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.icePropMat, this.iceMat, {
        friction: 0.1,
        restitution: 0.08,
      }),
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.icePropMat, this.icePropMat, {
        friction: 0.09,
        restitution: 0.16,
      }),
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.icePropMat, this.defaultMat, {
        friction: 0.11,
        restitution: 0.1,
      }),
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.stoneMat, this.defaultMat, {
        friction: 0.74,
        restitution: 0.27,
      }),
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.stoneMat, this.stoneMat, {
        friction: 0.55,
        restitution: 0.24,
      }),
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.stoneMat, this.iceMat, {
        friction: 0.28,
        restitution: 0.22,
      }),
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.playerMat, this.stoneMat, {
        friction: 0.0,
        restitution: 0.0,
      }),
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.playerMat, this.icePropMat, {
        friction: 0.0,
        restitution: 0.0,
      }),
    );
  }

  setIce(ice: boolean): void {
    this.groundFriction = ice ? 0.08 : 0.55;
    const ground = this.world.bodies.find((b) => bodyMeta(b).ground && !bodyMeta(b).crypt);
    if (ground) {
      ground.material = ice ? this.iceMat : this.defaultMat;
    }
  }

  recenterGround(x: number, z: number): void {
    const ground = this.world.bodies.find((b) => bodyMeta(b).ground && !bodyMeta(b).crypt);
    if (!ground) return;
    ground.position.x = x;
    ground.position.z = z;
    ground.aabbNeedsUpdate = true;
    ground.updateAABB();
  }

  addGround(size: number, y: number, ice: boolean): CANNON.Body {
    const body = new CANNON.Body({
      mass: 0,
      material: ice ? this.iceMat : this.defaultMat,
      shape: new CANNON.Box(new CANNON.Vec3(size, 0.5, size)),
    });
    body.position.set(0, y - 0.5, 0);
    body.collisionFilterGroup = GROUP_WORLD;
    body.collisionFilterMask = -1;
    bodyMeta(body).ground = true;
    this.world.addBody(body);
    return body;
  }

  addStaticBox(
    hx: number,
    hy: number,
    hz: number,
    x: number,
    y: number,
    z: number,
    yaw = 0,
  ): CANNON.Body {
    const body = new CANNON.Body({
      mass: 0,
      material: this.defaultMat,
      shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)),
    });
    body.position.set(x, y, z);
    body.quaternion.setFromEuler(0, yaw, 0);
    body.collisionFilterGroup = GROUP_WORLD;
    body.collisionFilterMask = -1;
    this.world.addBody(body);
    return body;
  }

  addDynamicBox(
    hx: number,
    hy: number,
    hz: number,
    mass: number,
    x: number,
    y: number,
    z: number,
    stone = false,
  ): CANNON.Body {
    const body = new CANNON.Body({
      mass,
      material: stone ? this.stoneMat : this.defaultMat,
      shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)),
      linearDamping: stone ? 0.16 : 0.12,
      angularDamping: stone ? 0.08 : 0.18,
    });
    body.position.set(x, y, z);
    body.allowSleep = true;
    body.sleepSpeedLimit = 0.15;
    body.collisionFilterGroup = GROUP_PROP;
    body.collisionFilterMask = GROUP_WORLD | GROUP_PLAYER | GROUP_ENEMY | GROUP_PROP;
    this.world.addBody(body);
    return body;
  }

  addIceBox(
    hx: number,
    hy: number,
    hz: number,
    mass: number,
    x: number,
    y: number,
    z: number,
    hanging = false,
  ): CANNON.Body {
    const body = new CANNON.Body({
      mass: hanging ? 0 : mass,
      material: this.icePropMat,
      shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)),
      linearDamping: hanging ? 0.02 : 0.02,
      angularDamping: hanging ? 0.04 : 0.045,
    });
    body.position.set(x, y, z);
    body.allowSleep = !hanging;
    body.sleepSpeedLimit = 0.12;
    body.collisionFilterGroup = GROUP_PROP;
    body.collisionFilterMask = GROUP_WORLD | GROUP_PLAYER | GROUP_ENEMY | GROUP_PROP;
    bodyMeta(body).hanging = hanging;
    this.world.addBody(body);
    return body;
  }

  releaseHanging(body: CANNON.Body, mass: number): void {
    body.mass = mass;
    body.type = CANNON.Body.DYNAMIC;
    body.material = this.icePropMat;
    body.linearDamping = 0.02;
    body.angularDamping = 0.06;
    body.allowSleep = true;
    body.updateMassProperties();
    body.wakeUp();
    bodyMeta(body).hanging = false;
    bodyMeta(body).falling = true;
  }

  addPlayer(x: number, y: number, z: number): CANNON.Body {
    const body = new CANNON.Body({
      mass: 72,
      material: this.playerMat,
      shape: new CANNON.Sphere(0.38),
      linearDamping: 0.02,
      angularDamping: 1,
      fixedRotation: true,
    });
    body.position.set(x, y, z);
    body.updateMassProperties();
    body.allowSleep = false;
    body.collisionFilterGroup = GROUP_PLAYER;
    body.collisionFilterMask = GROUP_WORLD | GROUP_ENEMY | GROUP_PROP;
    this.world.addBody(body);
    return body;
  }

  addEnemyBody(mass: number, radius: number, x: number, y: number, z: number): CANNON.Body {
    const body = new CANNON.Body({
      mass,
      material: this.defaultMat,
      shape: new CANNON.Sphere(radius),
      linearDamping: 0.2,
      angularDamping: 0.6,
      fixedRotation: true,
    });
    body.position.set(x, y, z);
    body.collisionFilterGroup = GROUP_ENEMY;
    body.collisionFilterMask = GROUP_WORLD | GROUP_PLAYER | GROUP_ENEMY | GROUP_PROP;
    this.world.addBody(body);
    return body;
  }

  setHeldCollision(body: CANNON.Body, held: boolean): void {
    if (held) {
      body.collisionFilterGroup = GROUP_HELD;
      body.collisionFilterMask = GROUP_WORLD | GROUP_PROP | GROUP_ENEMY;
      body.collisionResponse = true;
    } else {
      body.collisionFilterGroup = GROUP_PROP;
      body.collisionFilterMask = GROUP_WORLD | GROUP_PLAYER | GROUP_ENEMY | GROUP_PROP;
      body.collisionResponse = true;
    }
  }

  remove(body: CANNON.Body): void {
    this.world.removeBody(body);
  }

  raycastDown(x: number, y: number, z: number, dist: number): CANNON.RaycastResult | null {
    const from = new CANNON.Vec3(x, y, z);
    const to = new CANNON.Vec3(x, y - dist, z);
    const result = new CANNON.RaycastResult();
    const hit = this.world.raycastClosest(from, to, { skipBackfaces: true }, result);
    return hit ? result : null;
  }

  raycastSegment(
    from: { x: number; y: number; z: number },
    to: { x: number; y: number; z: number },
    ignore: CANNON.Body | null,
  ): number | null {
    const start = new CANNON.Vec3(from.x, from.y, from.z);
    const end = new CANNON.Vec3(to.x, to.y, to.z);
    let best = Infinity;
    this.world.raycastAll(start, end, { skipBackfaces: false }, (result) => {
      if (!result.hasHit || result.body === ignore) return;
      if (result.distance < best) best = result.distance;
    });
    return Number.isFinite(best) ? best : null;
  }

  step(dt: number): void {
    this.world.step(1 / 60, dt, 3);
  }
}
