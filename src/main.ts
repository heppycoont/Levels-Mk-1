import { Game } from "./game/Game";
import { preloadCharacterModels } from "./game/modelLoader";

const canvas = document.getElementById("game-canvas");
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error("Missing game canvas");
}

await preloadCharacterModels();
const game = new Game(canvas);
game.startLoop();
