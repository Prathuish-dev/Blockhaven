import { OrbitCamera } from "./core/camera.js";
import { Input } from "./core/input.js";
import { GameLoop } from "./core/loop.js";
import { createCubeMesh } from "./core/mesh.js";
import { Renderer } from "./core/renderer.js";
import { drawPlayer, updatePlayer } from "./game/player.js";
import { createInitialState } from "./game/state.js";
import { World } from "./game/world.js";

function showError(message: string): void {
  const canvas = document.getElementById("viewport");
  if (canvas instanceof HTMLCanvasElement) {
    canvas.hidden = true;
  }

  const errorEl = document.getElementById("error");
  if (errorEl !== null) {
    errorEl.textContent = message;
    errorEl.hidden = false;
  } else {
    document.body.textContent = message;
  }
}

function start(): void {
  const canvas = document.getElementById("viewport");
  if (!(canvas instanceof HTMLCanvasElement)) {
    showError("Missing canvas element (#viewport).");
    return;
  }

  let renderer: Renderer;
  try {
    renderer = new Renderer(canvas);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to initialize WebGL2.";
    showError(message);
    return;
  }

  const cubeMesh = createCubeMesh(renderer.gl);
  const input = new Input();
  const camera = new OrbitCamera(canvas);
  const state = createInitialState();
  const world = new World();

  const resize = (): void => {
    const dpr = window.devicePixelRatio || 1;
    renderer.resize(window.innerWidth * dpr, window.innerHeight * dpr);
  };

  window.addEventListener("resize", resize);
  resize();

  const loop = new GameLoop(
    (fixedDtSeconds: number): void => {
      const forward = (input.isHeld("KeyW") ? 1 : 0) - (input.isHeld("KeyS") ? 1 : 0);
      const right = (input.isHeld("KeyD") ? 1 : 0) - (input.isHeld("KeyA") ? 1 : 0);

      updatePlayer(
        state.player,
        {
          forward,
          right,
          cameraForwardXZ: camera.getForwardXZ(),
          cameraRightXZ: camera.getRightXZ(),
        },
        fixedDtSeconds,
      );
    },
    (): void => {
      const target = [state.player.x, state.player.y + 1.15, state.player.z] as const;
      const viewProjection = camera.getViewProjectionMatrix(target, renderer.aspect);

      renderer.beginFrame(viewProjection);
      world.draw(renderer, cubeMesh);
      drawPlayer(renderer, cubeMesh, state.player);
    },
  );

  loop.start();
}

start();
