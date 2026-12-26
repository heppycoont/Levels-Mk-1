import type { BodyPartId, PlayerRace } from "../player/body";

const PARTS: BodyPartId[] = ["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"];

function path(id: BodyPartId, d: string): string {
  return `<path data-part="${id}" d="${d}" fill="#3ec454"></path>`;
}

export function silhouetteSvg(race: PlayerRace): string {
  if (race === "goblin") {
    return `<svg viewBox="0 0 80 120" width="72" height="108" aria-label="Goblin body">
      ${path("head", "M28 28c0-10 6-16 12-16s12 6 12 16c0 7-4 12-12 12s-12-5-12-12zm-10-6c-6 2-8 8-4 12 3-4 6-7 8-8zm44 0c6 2 8 8 4 12-3-4-6-7-8-8z")}
      ${path("torso", "M28 42h24c3 8 4 16 2 26H26c-2-10-1-18 2-26z")}
      ${path("leftArm", "M26 44c-8 2-14 10-16 20 4 2 8 1 10-2 2-6 5-12 8-16z")}
      ${path("rightArm", "M54 44c8 2 14 10 16 20-4 2-8 1-10-2-2-6-5-12-8-16z")}
      ${path("leftLeg", "M28 68h10c0 14-1 26-3 40H24c1-14 3-26 4-40z")}
      ${path("rightLeg", "M42 68h10c1 14 3 26 4 40H45c-2-14-3-26-3-40z")}
    </svg>`;
  }
  if (race === "elf") {
    return `<svg viewBox="0 0 80 120" width="72" height="108" aria-label="Elf body">
      ${path("head", "M32 26c0-9 4-15 8-15s8 6 8 15-3 12-8 12-8-4-8-12zm-8-8c-7-2-10 4-8 10 3-3 6-6 8-7zm32 0c7-2 10 4 8 10-3-3-6-6-8-7z")}
      ${path("torso", "M30 40h20c2 8 2 16 1 26H29c-1-10-1-18 1-26z")}
      ${path("leftArm", "M30 42c-6 4-10 14-11 26 3 1 6 0 8-3 1-8 3-16 5-21z")}
      ${path("rightArm", "M50 42c6 4 10 14 11 26-3 1-6 0-8-3-1-8-3-16-5-21z")}
      ${path("leftLeg", "M30 66h9c0 16 0 28-1 42h-9c0-14 1-28 1-42z")}
      ${path("rightLeg", "M41 66h9c0 14 1 28 1 42h-9c-1-14-1-26-1-42z")}
    </svg>`;
  }
  return `<svg viewBox="0 0 80 120" width="72" height="108" aria-label="Knight body">
    ${path("head", "M30 24c0-8 4-14 10-14s10 6 10 14v6c0 4-4 7-10 7s-10-3-10-7zm-2 2h24v4H28z")}
    ${path("torso", "M24 40h32c2 6 3 14 2 26H22c-1-12 0-20 2-26z")}
    ${path("leftArm", "M24 42c-8 3-13 12-14 24 4 2 8 1 10-2 1-8 3-15 6-20z")}
    ${path("rightArm", "M56 42c8 3 13 12 14 24-4 2-8 1-10-2-1-8-3-15-6-20z")}
    ${path("leftLeg", "M24 66h14c0 14-1 28-2 42H22c1-14 2-28 2-42z")}
    ${path("rightLeg", "M42 66h14c0 14 1 28 2 42H44c-1-14-2-28-2-42z")}
  </svg>`;
}

export function paintSilhouette(root: HTMLElement, colors: Record<BodyPartId, string>): void {
  for (const id of PARTS) {
    const node = root.querySelector(`[data-part="${id}"]`);
    if (node) node.setAttribute("fill", colors[id]);
  }
}
