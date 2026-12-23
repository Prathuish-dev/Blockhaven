import { OrbitCamera } from "./core/camera.js";
import { Input } from "./core/input.js";
import { GameLoop } from "./core/loop.js";
import { createCubeMesh } from "./core/mesh.js";
import { Renderer } from "./core/renderer.js";
import { ChunkManager } from "./game/chunks.js";
import { createClouds, updateClouds } from "./game/clouds.js";
import { type AABB, containsPointXZ } from "./game/collision.js";
import {
  getDoorCollisionBox,
  getDoorPrompt,
  isPlayerInDoorRange,
  tryToggleDoor,
  updateDoor,
} from "./game/door.js";
import { buildHouseLayout } from "./game/house.js";
import { drawPlayer, drawPlayerShadow, updatePlayer } from "./game/player.js";
import { createInitialState } from "./game/state.js";
import {
  createDayCycleState,
  createWorldTime,
  updateDayCycleState,
  updateWorldTime,
} from "./game/time.js";
import { createWindState, updateWind } from "./game/wind.js";
import { World } from "./game/world.js";

function showError(message: string): void {
  const canvas = document.getElementById("viewport");
  if (canvas instanceof HTMLCanvasElement) {
    canvas.hidden = true;
  }

  const promptEl = document.getElementById("prompt");
  if (promptEl !== null) {
    promptEl.hidden = true;
  }

  const errorEl = document.getElementById("error");
  if (errorEl !== null) {
    errorEl.textContent = message;
    errorEl.hidden = false;
  } else {
    document.body.textContent = message;
  }
}

function setPrompt(promptEl: HTMLElement | null, text: string | null): void {
  if (promptEl === null) {
    return;
  }
  if (text === null) {
    promptEl.hidden = true;
  } else {
    promptEl.textContent = text;
    promptEl.hidden = false;
  }
}

function fillSolids(
  out: AABB[],
  staticBoxes: readonly AABB[],
  doors: readonly { readonly status: "closed" | "opening" | "open" | "closing" }[],
  getDoorBox: (index: number) => AABB,
): void {
  out.length = 0;
  for (let i = 0; i < staticBoxes.length; i += 1) {
    out.push(staticBoxes[i]);
  }
  for (let i = 0; i < doors.length; i += 1) {
    out.push(getDoorBox(i));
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

  const promptEl = document.getElementById("prompt");
  const cubeMesh = createCubeMesh(renderer.gl);
  const input = new Input();
  const camera = new OrbitCamera(canvas);
  const state = createInitialState();
  const layout = buildHouseLayout();
  const chunks = new ChunkManager();
  const world = new World(renderer.gl, layout, cubeMesh);
  const worldTime = createWorldTime();
  const dayCycle = createDayCycleState();
  const wind = createWindState();
  const clouds = createClouds();

  chunks.seedAround(state.player.x, state.player.z);
  world.rebuildChunkBatches(chunks, state.player.x, state.player.z);
  chunks.consumeDirty();
  let lastLodUpdateX = state.player.x;
  let lastLodUpdateZ = state.player.z;

  const staticSolids: readonly AABB[] = layout.boxes
    .filter((box) => box.solid)
    .map((box) => box.bounds);
  const staticSolidsWithoutRoof: readonly AABB[] = layout.boxes
    .filter((box) => box.solid && box.role !== "roof")
    .map((box) => box.bounds);

  // Preallocated scratch buffers to avoid per-frame allocations.
  const solidScratch: AABB[] = [];
  const cameraTarget: [number, number, number] = [0, 0, 0];

  const resize = (): void => {
    const dpr = window.devicePixelRatio || 1;
    renderer.resize(window.innerWidth * dpr, window.innerHeight * dpr);
  };

  window.addEventListener("resize", resize);
  resize();

  const loop = new GameLoop(
    (fixedDtSeconds: number): void => {
      // Debug key T toggles fast-forward day-night cycle
      if (input.consumePress("KeyT")) {
        worldTime.fastForward = !worldTime.fastForward;
      }

      updateWorldTime(worldTime, fixedDtSeconds);
      updateDayCycleState(dayCycle, worldTime);
      updateWind(wind, worldTime.elapsedSeconds);
      updateClouds(clouds, wind, state.player.x, state.player.z, fixedDtSeconds);

      const interactPressed = input.consumePress("KeyE");
      let promptText: string | null = null;

      for (const door of layout.doors) {
        updateDoor(door, fixedDtSeconds);
        if (isPlayerInDoorRange(door, state.player.x, state.player.z)) {
          if (interactPressed) {
            tryToggleDoor(door);
          }
          if (promptText === null) {
            promptText = getDoorPrompt(door);
          }
        }
      }

      setPrompt(promptEl, promptText);

      // Spatial collision lookup: house solids + door + nearby chunk trunks/rocks
      fillSolids(
        solidScratch,
        staticSolids,
        layout.doors,
        (index: number) => getDoorCollisionBox(layout.doors[index]),
      );
      chunks.collectNearbySolids(solidScratch, state.player.x, state.player.z, 2.5);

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
        solidScratch,
        fixedDtSeconds,
      );

      chunks.update(state.player.x, state.player.z);
    },
    (): void => {
      const movedSinceLodSq =
        (state.player.x - lastLodUpdateX) * (state.player.x - lastLodUpdateX) +
        (state.player.z - lastLodUpdateZ) * (state.player.z - lastLodUpdateZ);
      if (chunks.consumeDirty() || movedSinceLodSq > 4.0) {
        lastLodUpdateX = state.player.x;
        lastLodUpdateZ = state.player.z;
        world.rebuildChunkBatches(chunks, state.player.x, state.player.z);
      }
      world.updateGrassBatch(chunks, state.player.x, state.player.z);
      world.updateCloudBatch(clouds);

      const isInsideHouse = containsPointXZ(
        layout.interiorBounds,
        state.player.x,
        state.player.z,
      );

      // 1. Shadow map pass (follows sun by day, moon by night; roof excluded when hidden)
      renderer.beginShadowPass(dayCycle.lightDir, state.player.x, state.player.z);
      world.drawShadow(renderer, renderer.textures, isInsideHouse);
      drawPlayerShadow(renderer, cubeMesh, state.player);
      renderer.endShadowPass();

      // 2. Camera update with wall raycast
      fillSolids(
        solidScratch,
        isInsideHouse ? staticSolidsWithoutRoof : staticSolids,
        layout.doors,
        (index: number) => getDoorCollisionBox(layout.doors[index]),
      );

      cameraTarget[0] = state.player.x;
      cameraTarget[1] = state.player.y + 1.55;
      cameraTarget[2] = state.player.z;
      camera.update(cameraTarget, renderer.aspect, solidScratch);

      // 3. Sky (sun, moon, stars) + main lit pass (ground blend, house, instanced nature, clouds)
      renderer.beginMainPass(
        camera.viewProjection,
        camera.eye,
        camera.right,
        camera.up,
        camera.forward,
        camera.tanHalfFov,
        dayCycle,
        wind,
      );
      world.draw(
        renderer,
        renderer.textures,
        isInsideHouse,
        state.player.x,
        state.player.z,
        dayCycle.cloudColor,
      );
      drawPlayer(renderer, cubeMesh, renderer.textures, state.player);
    },
  );

  loop.start();
}

start();
