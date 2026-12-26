import * as THREE from "three";
import type { BodyPart } from "../entities/types";

function mat(color: number, emissive = 0x000000, intensity = 0, roughness = 0.82): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: intensity,
    roughness,
    metalness: 0.02,
    flatShading: false,
  });
}

function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function makeBoar(): { group: THREE.Group; parts: BodyPart[] } {
  const g = new THREE.Group();
  const hide = mat(0x6a4630);
  const dark = mat(0x3a281c);
  const tusk = mat(0xe6d7b4, 0x000000, 0, 0.55);
  const torso = new THREE.Group();
  const body = add(torso, new THREE.SphereGeometry(0.38, 12, 10), hide, 0, 0, 0);
  body.scale.set(1.15, 0.78, 1.45);
  add(torso, new THREE.SphereGeometry(0.22, 10, 8), hide, 0, 0.02, 0.42).scale.set(0.9, 0.75, 1.1);
  torso.position.set(0, 0.42, 0);
  const head = add(g, new THREE.SphereGeometry(0.2, 10, 8), hide, 0, 0.4, 0.52);
  head.scale.set(0.9, 0.75, 1.15);
  add(g, new THREE.ConeGeometry(0.035, 0.22, 6), tusk, -0.1, 0.32, 0.68).rotation.x = 1.1;
  add(g, new THREE.ConeGeometry(0.035, 0.22, 6), tusk, 0.1, 0.32, 0.68).rotation.x = 1.1;
  const leg = (x: number, z: number) => add(g, new THREE.CapsuleGeometry(0.06, 0.22, 4, 6), dark, x, 0.18, z);
  leg(-0.16, 0.22);
  leg(0.16, 0.22);
  leg(-0.16, -0.22);
  leg(0.16, -0.22);
  g.add(torso);
  const parts: BodyPart[] = [
    { id: "torso", mesh: torso, hp: 18, maxHp: 18, severed: false },
    { id: "head", mesh: head, hp: 8, maxHp: 8, severed: false },
  ];
  torso.name = "torso";
  head.name = "head";
  return { group: g, parts };
}

export function makeEnt(): { group: THREE.Group; parts: BodyPart[] } {
  const g = new THREE.Group();
  const bark = mat(0x4a3828, 0x000000, 0, 0.9);
  const moss = mat(0x3d5a32, 0x6dcc4a, 0.08, 0.88);
  const sap = mat(0xd8f0a0, 0xb6ff6a, 0.55, 0.5);
  const torso = new THREE.Group();
  const trunk = add(torso, new THREE.CylinderGeometry(0.28, 0.42, 2.2, 8), bark, 0, 0, 0);
  trunk.rotation.z = 0.06;
  add(torso, new THREE.SphereGeometry(0.38, 10, 8), moss, 0.05, 0.85, 0).scale.set(1.2, 0.55, 1);
  torso.position.set(0, 1.35, 0);
  const head = add(g, new THREE.SphereGeometry(0.32, 10, 8), bark, 0, 2.55, 0.08);
  head.scale.set(1.05, 0.85, 1);
  add(g, new THREE.SphereGeometry(0.06, 8, 6), sap, -0.1, 2.58, 0.28);
  add(g, new THREE.SphereGeometry(0.06, 8, 6), sap, 0.1, 2.58, 0.28);
  const armL = add(g, new THREE.CapsuleGeometry(0.1, 0.9, 4, 6), bark, -0.55, 1.7, 0);
  armL.rotation.z = 0.7;
  const armR = add(g, new THREE.CapsuleGeometry(0.1, 0.9, 4, 6), bark, 0.55, 1.7, 0);
  armR.rotation.z = -0.7;
  add(g, new THREE.CapsuleGeometry(0.12, 0.7, 4, 6), bark, -0.22, 0.45, 0);
  add(g, new THREE.CapsuleGeometry(0.12, 0.7, 4, 6), bark, 0.22, 0.45, 0);
  g.add(torso);
  const parts: BodyPart[] = [
    { id: "torso", mesh: torso, hp: 70, maxHp: 70, severed: false },
    { id: "head", mesh: head, hp: 24, maxHp: 24, severed: false },
    { id: "leftArm", mesh: armL, hp: 16, maxHp: 16, severed: false },
    { id: "rightArm", mesh: armR, hp: 16, maxHp: 16, severed: false },
  ];
  torso.name = "torso";
  head.name = "head";
  armL.name = "leftArm";
  armR.name = "rightArm";
  return { group: g, parts };
}

export function makePlant(): { group: THREE.Group; parts: BodyPart[] } {
  const g = new THREE.Group();
  const stem = mat(0x2f4a28);
  const petal = mat(0x7a3a68, 0xc45cff, 0.28, 0.7);
  const bulb = add(g, new THREE.SphereGeometry(0.28, 12, 10), petal, 0, 0.55, 0);
  bulb.scale.set(1.05, 0.85, 1.05);
  add(g, new THREE.CylinderGeometry(0.06, 0.1, 0.4, 7), stem, 0, 0.22, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leaf = add(g, new THREE.SphereGeometry(0.12, 8, 6), petal, Math.cos(a) * 0.28, 0.62, Math.sin(a) * 0.28);
    leaf.scale.set(1.3, 0.35, 0.7);
    leaf.rotation.y = a;
  }
  const parts: BodyPart[] = [{ id: "torso", mesh: bulb, hp: 16, maxHp: 16, severed: false }];
  bulb.name = "torso";
  g.userData.sway = true;
  return { group: g, parts };
}

export function makeMeadowOak(): THREE.Group {
  const g = new THREE.Group();
  const bark = mat(0x6a5340, 0x000000, 0, 0.9);
  const leaf = mat(0x6f8a3a, 0x000000, 0, 0.86);
  add(g, new THREE.CylinderGeometry(0.16, 0.26, 2.6, 7), bark, 0, 1.3, 0);
  add(g, new THREE.SphereGeometry(1.15, 8, 6), leaf, 0, 3.1, 0).scale.y = 0.72;
  add(g, new THREE.SphereGeometry(0.7, 7, 5), leaf, 0.55, 2.7, 0.2);
  return g;
}

export function makeBirch(): THREE.Group {
  const g = new THREE.Group();
  const bark = mat(0xd8d2c4, 0x000000, 0, 0.78);
  const leaf = mat(0x8aaa4a, 0x000000, 0, 0.84);
  add(g, new THREE.CylinderGeometry(0.08, 0.12, 3.4, 6), bark, 0, 1.7, 0);
  add(g, new THREE.SphereGeometry(0.85, 8, 6), leaf, 0, 3.5, 0).scale.y = 0.8;
  return g;
}

export function makeWoodPine(): THREE.Group {
  const g = new THREE.Group();
  const bark = mat(0x3a2c22, 0x000000, 0, 0.9);
  const leaf = mat(0x1e3a28, 0x000000, 0, 0.88);
  add(g, new THREE.CylinderGeometry(0.14, 0.24, 5.2, 7), bark, 0, 2.6, 0);
  for (let i = 0; i < 4; i++) {
    add(g, new THREE.ConeGeometry(1.35 - i * 0.22, 1.3, 7), leaf, 0, 2.2 + i * 0.95, 0);
  }
  return g;
}

export function makeFlower(color: number): THREE.Group {
  const g = new THREE.Group();
  add(g, new THREE.CylinderGeometry(0.015, 0.02, 0.28, 4), mat(0x3d6a32), 0, 0.14, 0);
  add(g, new THREE.SphereGeometry(0.06, 6, 5), mat(color, color, 0.12, 0.7), 0, 0.3, 0);
  return g;
}

export function makeFence(): THREE.Group {
  const g = new THREE.Group();
  const wood = mat(0x6a4a2c, 0x000000, 0, 0.86);
  add(g, new THREE.BoxGeometry(1.8, 0.08, 0.08), wood, 0, 0.55, 0);
  add(g, new THREE.BoxGeometry(1.8, 0.08, 0.08), wood, 0, 0.28, 0);
  add(g, new THREE.BoxGeometry(0.08, 0.7, 0.08), wood, -0.8, 0.35, 0);
  add(g, new THREE.BoxGeometry(0.08, 0.7, 0.08), wood, 0.8, 0.35, 0);
  return g;
}

