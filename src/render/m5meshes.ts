import * as THREE from "three";
import type { KeywordId } from "../keywords/registry";
import type { BodyPart, BodyPartId } from "../entities/types";

function skinMat(color: number, emissive = 0x000000, intensity = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: intensity,
    roughness: 0.78,
    metalness: 0.02,
    flatShading: false,
  });
}

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function ogrePalette(tags: readonly KeywordId[]): { skin: number; hide: number; glow: number; accent: number } {
  if (tags.includes("frost")) return { skin: 0x8eafc0, hide: 0x4a6270, glow: 0x9fe7ff, accent: 0xd7f2ff };
  if (tags.includes("venom") || tags.includes("poison")) return { skin: 0x4f6a38, hide: 0x2a3824, glow: 0x6dcc3a, accent: 0x8ed85a };
  if (tags.includes("void") || tags.includes("storm")) return { skin: 0x3a3148, hide: 0x1c1824, glow: 0x8a5cff, accent: 0xc8b0ff };
  if (tags.includes("fire")) return { skin: 0x6a5340, hide: 0x2c221c, glow: 0xff6a22, accent: 0xffc078 };
  return { skin: 0x6d7a48, hide: 0x3e3428, glow: 0x000000, accent: 0x8a8478 };
}

export function makeOgre(tags: readonly KeywordId[]): { group: THREE.Group; parts: BodyPart[] } {
  const g = new THREE.Group();
  g.name = "ogre";
  const pal = ogrePalette(tags);
  const skin = skinMat(pal.skin, pal.glow, pal.glow ? 0.08 : 0);
  const hide = skinMat(pal.hide);
  const iron = new THREE.MeshStandardMaterial({ color: 0x6a6660, roughness: 0.58, metalness: 0.42 });
  const tooth = skinMat(0xe8dcc0);

  const parts: BodyPart[] = [];
  const bind = (id: BodyPartId, mesh: THREE.Object3D, hp: number) => {
    if (!mesh.name) mesh.name = id;
    g.add(mesh);
    parts.push({ id, mesh, hp, maxHp: hp, severed: false });
  };

  const torso = new THREE.Group();
  const chest = addMesh(torso, new THREE.SphereGeometry(0.78, 14, 12), skin, 0, 0.15, 0.04);
  chest.scale.set(1.42, 1.08, 0.98);
  const belly = addMesh(torso, new THREE.SphereGeometry(0.62, 12, 10), skin, 0, -0.42, 0.12);
  belly.scale.set(1.22, 0.95, 1.08);
  const shoulderL = addMesh(torso, new THREE.SphereGeometry(0.46, 10, 8), skin, -0.92, 0.48, -0.04);
  const shoulderR = addMesh(torso, new THREE.SphereGeometry(0.46, 10, 8), skin, 0.92, 0.48, -0.04);
  shoulderL.scale.set(1.2, 0.82, 1.05);
  shoulderR.scale.set(1.2, 0.82, 1.05);
  const hump = addMesh(torso, new THREE.SphereGeometry(0.42, 10, 8), skin, 0, 0.38, -0.42);
  hump.scale.set(1.3, 0.7, 0.9);
  addMesh(torso, new THREE.CylinderGeometry(0.52, 0.62, 0.28, 12), hide, 0, -0.78, 0.02);
  const cloth = addMesh(torso, new THREE.SphereGeometry(0.42, 10, 8), hide, 0, -0.95, 0.16);
  cloth.scale.set(1.15, 0.7, 0.55);
  torso.position.set(0, 2.35, 0.08);
  torso.rotation.x = 0.22;
  bind("torso", torso, 120);

  const head = new THREE.Group();
  const skull = addMesh(head, new THREE.SphereGeometry(0.5, 14, 12), skin, 0, 0.04, 0.04);
  skull.scale.set(1.08, 0.9, 1.16);
  const brow = addMesh(head, new THREE.SphereGeometry(0.38, 10, 8), skin, 0, 0.18, 0.3);
  brow.scale.set(1.45, 0.38, 0.72);
  const jaw = addMesh(head, new THREE.SphereGeometry(0.34, 10, 8), skin, 0, -0.26, 0.24);
  jaw.scale.set(1.22, 0.58, 0.95);
  addMesh(head, new THREE.ConeGeometry(0.035, 0.16, 6), tooth, -0.1, -0.28, 0.42).rotation.x = 0.5;
  addMesh(head, new THREE.ConeGeometry(0.035, 0.16, 6), tooth, 0.1, -0.28, 0.42).rotation.x = 0.5;
  const eyeL = addMesh(head, new THREE.SphereGeometry(0.055, 8, 6), skinMat(pal.accent, pal.glow || 0xffcc88, 0.45), -0.14, 0.06, 0.4);
  const eyeR = addMesh(head, new THREE.SphereGeometry(0.055, 8, 6), skinMat(pal.accent, pal.glow || 0xffcc88, 0.45), 0.14, 0.06, 0.4);
  void eyeL;
  void eyeR;
  head.position.set(0, 3.42, 0.42);
  head.rotation.x = 0.18;
  bind("head", head, 48);

  const armL = new THREE.Group();
  const upperL = addMesh(armL, new THREE.CapsuleGeometry(0.2, 0.72, 6, 10), skin, 0, -0.42, 0);
  upperL.rotation.z = 0.18;
  addMesh(armL, new THREE.SphereGeometry(0.2, 10, 8), skin, -0.04, -0.95, 0.04);
    armL.position.set(-1.18, 2.78, 0.08);
    armL.rotation.z = 0.42;
    armL.userData.restX = 0.15;
    armL.name = "ArmL";
    bind("leftArm", armL, 36);

  const armR = new THREE.Group();
  addMesh(armR, new THREE.CapsuleGeometry(0.22, 0.78, 6, 10), skin, 0, -0.46, 0);
  addMesh(armR, new THREE.SphereGeometry(0.22, 10, 8), skin, 0.02, -1.02, 0.05);
  const club = new THREE.Group();
  club.name = "ogre-club";
  const haft = addMesh(club, new THREE.CylinderGeometry(0.09, 0.14, 1.85, 8), hide, 0, 0.7, 0);
  haft.rotation.z = 0.08;
  const headClub = addMesh(club, new THREE.SphereGeometry(0.38, 10, 8), hide, 0.04, 1.68, 0);
  headClub.scale.set(1.2, 0.9, 1.1);
  addMesh(club, new THREE.TorusGeometry(0.16, 0.035, 6, 12), iron, 0, 1.12, 0).rotation.x = Math.PI / 2;
  addMesh(club, new THREE.TorusGeometry(0.13, 0.03, 6, 12), iron, 0, 0.42, 0).rotation.x = Math.PI / 2;
  club.position.set(0.08, -1.05, 0.35);
  club.rotation.x = 1.15;
  club.rotation.z = -0.2;
  armR.add(club);
    armR.position.set(1.22, 2.78, 0.12);
    armR.rotation.z = -0.55;
    armR.rotation.x = -0.35;
    armR.userData.restX = -0.35;
    armR.name = "ArmR";
    bind("rightArm", armR, 36);

  const legL = new THREE.Group();
  addMesh(legL, new THREE.CapsuleGeometry(0.24, 0.85, 6, 10), skin, 0, -0.55, 0);
  addMesh(legL, new THREE.SphereGeometry(0.26, 10, 8), skin, 0, -1.15, 0.08).scale.set(1.1, 0.55, 1.35);
    legL.position.set(-0.38, 1.42, 0);
    legL.name = "LegL";
    bind("leftLeg", legL, 40);

  const legR = new THREE.Group();
  addMesh(legR, new THREE.CapsuleGeometry(0.24, 0.85, 6, 10), skin, 0, -0.55, 0);
  addMesh(legR, new THREE.SphereGeometry(0.26, 10, 8), skin, 0, -1.15, 0.08).scale.set(1.1, 0.55, 1.35);
    legR.position.set(0.38, 1.42, 0);
    legR.name = "LegR";
    bind("rightLeg", legR, 40);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.15, 16),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  g.add(shadow);
  g.scale.setScalar(1.12);
  g.userData.ogreHeight = 4.2;
  return { group: g, parts };
}

export function makeSpider(tags: readonly KeywordId[]): { group: THREE.Group; parts: BodyPart[] } {
  const g = new THREE.Group();
  const venom = tags.includes("venom") || tags.includes("poison");
  const frost = tags.includes("frost");
  const color = frost ? 0x8eb4c4 : venom ? 0x3d5a28 : 0x3a3030;
  const mat = skinMat(color, venom ? 0x6dcc3a : frost ? 0x9fe7ff : 0x000000, venom || frost ? 0.12 : 0);
  const body = addMesh(g, new THREE.SphereGeometry(0.22, 10, 8), mat, 0, 0.28, 0);
  body.scale.set(1.15, 0.7, 1.35);
  const head = addMesh(g, new THREE.SphereGeometry(0.12, 8, 6), mat, 0, 0.26, 0.24);
  for (let i = 0; i < 8; i++) {
    const side = i < 4 ? -1 : 1;
    const row = i % 4;
    const leg = addMesh(g, new THREE.CapsuleGeometry(0.025, 0.28, 3, 6), mat, side * 0.22, 0.2, -0.12 + row * 0.1);
    leg.rotation.z = side * 0.9;
    leg.rotation.x = (row - 1.5) * 0.18;
  }
  const parts: BodyPart[] = [
    { id: "torso", mesh: body, hp: 8, maxHp: 8, severed: false },
    { id: "head", mesh: head, hp: 4, maxHp: 4, severed: false },
  ];
  body.name = "torso";
  head.name = "head";
  return { group: g, parts };
}

export function makeThrall(tags: readonly KeywordId[]): { group: THREE.Group; parts: BodyPart[] } {
  const g = new THREE.Group();
  const frost = tags.includes("frost");
  const skin = skinMat(frost ? 0x8aa0a8 : 0x6a7060, frost ? 0x9fe7ff : 0x000000, frost ? 0.08 : 0);
  const rag = skinMat(0x3a342c);
  const torso = new THREE.Group();
  addMesh(torso, new THREE.CapsuleGeometry(0.16, 0.28, 4, 8), rag, 0, 0, 0);
  torso.position.set(0, 0.78, 0);
  torso.rotation.x = 0.25;
  const head = addMesh(g, new THREE.SphereGeometry(0.14, 8, 6), skin, 0, 1.12, 0.06);
  const armL = addMesh(g, new THREE.CapsuleGeometry(0.05, 0.32, 3, 6), skin, -0.22, 0.78, 0.04);
  const armR = addMesh(g, new THREE.CapsuleGeometry(0.05, 0.32, 3, 6), skin, 0.22, 0.78, 0.04);
  const legL = addMesh(g, new THREE.CapsuleGeometry(0.06, 0.34, 3, 6), rag, -0.1, 0.32, 0);
  const legR = addMesh(g, new THREE.CapsuleGeometry(0.06, 0.34, 3, 6), rag, 0.1, 0.32, 0);
  g.add(torso);
  const parts: BodyPart[] = [
    { id: "torso", mesh: torso, hp: 8, maxHp: 8, severed: false },
    { id: "head", mesh: head, hp: 4, maxHp: 4, severed: false },
    { id: "leftArm", mesh: armL, hp: 3, maxHp: 3, severed: false },
    { id: "rightArm", mesh: armR, hp: 3, maxHp: 3, severed: false },
    { id: "leftLeg", mesh: legL, hp: 3, maxHp: 3, severed: false },
    { id: "rightLeg", mesh: legR, hp: 3, maxHp: 3, severed: false },
  ];
  torso.name = "torso";
  head.name = "head";
  armL.name = "leftArm";
  armR.name = "rightArm";
  legL.name = "leftLeg";
  legR.name = "rightLeg";
  return { group: g, parts };
}

export function makeStandingStone(color: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0.02 });
  const stone = addMesh(g, new THREE.CylinderGeometry(0.28, 0.38, 1.7, 7), mat, 0, 0.85, 0);
  stone.rotation.z = 0.06;
  addMesh(g, new THREE.SphereGeometry(0.22, 7, 6), mat, 0.04, 1.72, 0).scale.y = 0.55;
  return g;
}

export function makeRuinArch(color: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.84, metalness: 0.03 });
  addMesh(g, new THREE.CylinderGeometry(0.18, 0.22, 2.1, 7), mat, -0.85, 1.05, 0);
  addMesh(g, new THREE.CylinderGeometry(0.18, 0.22, 1.7, 7), mat, 0.85, 0.85, 0);
  const lintel = addMesh(g, new THREE.CylinderGeometry(0.16, 0.16, 1.9, 7), mat, -0.05, 2.15, 0);
  lintel.rotation.z = Math.PI / 2;
  lintel.rotation.y = 0.08;
  return g;
}

export function makeFallenLog(color: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0.01 });
  const log = addMesh(g, new THREE.CylinderGeometry(0.16, 0.2, 1.8, 8), mat, 0, 0.18, 0);
  log.rotation.z = Math.PI / 2;
  log.rotation.y = 0.3;
  return g;
}
