declare module "n8ao" {
  import type { Camera, Scene } from "three";
  import { Pass } from "three/examples/jsm/postprocessing/Pass.js";

  export class N8AOPass extends Pass {
    camera: Camera;
    configuration: {
      aoRadius: number;
      distanceFalloff: number;
      intensity: number;
      gammaCorrection: boolean;
      color: unknown;
    };
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    setSize(width: number, height: number): void;
  }
}
