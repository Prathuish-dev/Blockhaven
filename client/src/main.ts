import { OrbitCamera } from "./core/camera.js";
import { CharacterTextures } from "./core/charactertex.js";
import { Input } from "./core/input.js";
import { GameLoop } from "./core/loop.js";
import { createCubeMesh } from "./core/mesh.js";
import { Renderer } from "./core/renderer.js";
import { createPose, evaluateAnimation, isEyeBlinking } from "./game/animation.js";
import { AppearanceUI, loadAppearance } from "./game/appearance-ui.js";
import { ChunkManager } from "./game/chunks.js";
import { createClouds, updateClouds } from "./game/clouds.js";
import { type AABB, containsPointXZ } from "./game/collision.js";
import { FIXED_DT_SECONDS } from "./game/constants.js";
import {
  getDoorCollisionBox,
  getDoorPrompt,
  isPlayerInDoorRange,
  tryToggleDoor,
  updateDoor,
} from "./game/door.js";
import { buildHouseLayout } from "./game/house.js";
import { type Intent, buildIntentFromInput, createIntent } from "./game/intent.js";
import { step } from "./game/movement.js";
import { drawPlayer, drawPlayerShadow } from "./game/player.js";
import { createSeededRandom } from "./game/random.js";
import {
  type PlayerState,
  copyPlayerState,
  createInitialState,
  createPlayerState,
} from "./game/state.js";
import {
  createDayCycleState,
  createWorldTime,
  updateDayCycleState,
  updateWorldTime,
} from "./game/time.js";
import { createWindState, updateWind } from "./game/wind.js";
import { World } from "./game/world.js";

declare global {
  interface Window {
    runDeterminismCheck?: () => boolean;
  }
}

function showError(message: string): void {
  const canvas = document.getElementById("viewport");
  if (canvas instanceof HTMLCanvasElement) canvas.hidden = true;
  const promptEl = document.getElementById("prompt");
  if (promptEl !== null) promptEl.hidden = true;
  const debugEl = document.getElementById("debug");
  if (debugEl !== null) debugEl.hidden = true;

  const errorEl = document.getElementById("error");
  if (errorEl !== null) {
    errorEl.textContent = message;
    errorEl.hidden = false;
  } else {
    document.body.textContent = message;
  }
}

function setPrompt(promptEl: HTMLElement | null, text: string | null): void {
  if (promptEl === null) return;
  if (text === null) {
    promptEl.hidden = true;
  } else {
    promptEl.textContent = text;
    promptEl.hidden = false;
  }
}

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function lerpAngle(a: number, b: number, t: number): number {
  return a + wrapAngle(b - a) * t;
}

function fillSolids(
  out: AABB[],
  staticBoxes: readonly AABB[],
  doors: readonly { readonly status: "closed" | "opening" | "open" | "closing" }[],
  getDoorBox: (index: number) => AABB,
): void {
  out.length = 0;
  for (let i = 0; i < staticBoxes.length; i += 1) out.push(staticBoxes[i]);
  for (let i = 0; i < doors.length; i += 1) out.push(getDoorBox(i));
}

function statesMatchExactly(a: PlayerState, b: PlayerState): boolean {
  return (
    a.x === b.x && a.y === b.y && a.z === b.z &&
    a.vx === b.vx && a.vy === b.vy && a.vz === b.vz &&
    a.yaw === b.yaw && a.grounded === b.grounded &&
    a.coyoteTimer === b.coyoteTimer && a.jumpBufferTimer === b.jumpBufferTimer &&
    a.walkPhase === b.walkPhase && a.swingAmount === b.swingAmount &&
    a.movementState === b.movementState
  );
}

function runDeterminismReplay(solids: readonly AABB[]): boolean {
  const stepCount = 300;
  const rand = createSeededRandom(424242);
  const inputs: Intent[] = [];
  for (let i = 0; i < stepCount; i += 1) {
    const angle = rand() * Math.PI * 2;
    const moving = rand() > 0.15;
    inputs.push({
      moveX: moving ? Math.cos(angle) : 0,
      moveZ: moving ? Math.sin(angle) : 0,
      jumpPressed: rand() < 0.06,
      jumpHeld: rand() < 0.35,
      sprintHeld: rand() < 0.4,
    });
  }
  const runOnce = (): PlayerState => {
    let curr = createPlayerState();
    let next = createPlayerState();
    for (let i = 0; i < stepCount; i += 1) {
      step(curr, inputs[i], solids, FIXED_DT_SECONDS, next);
      const swap = curr;
      curr = next;
      next = swap;
    }
    return curr;
  };
  const first = runOnce();
  const second = runOnce();
  const matched = statesMatchExactly(first, second);
  console.info(
    `Determinism replay (${stepCount} steps): ${matched ? "MATCH" : "MISMATCH"}`,
    { x: first.x, y: first.y, z: first.z, vy: first.vy, state: first.movementState },
  );
  return matched;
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
  const debugEl = document.getElementById("debug");
  let debugVisible = false;

  const cubeMesh = createCubeMesh(renderer.gl);
  const input = new Input();
  const camera = new OrbitCamera(canvas);
  const state = createInitialState();
  const prevPlayer = createPlayerState();
  const nextPlayer = createPlayerState();
  const renderPlayer = createPlayerState();
  const intent = createIntent();
  const pose = createPose();

  const appearance = loadAppearance();
  const charTextures = new CharacterTextures(renderer.gl, appearance);
  let lastFace = appearance.face;
  const appearanceUI = new AppearanceUI(document.body, appearance, (next) => {
    if (next.face !== lastFace) {
      lastFace = next.face;
      charTextures.updateFace(next.face);
    }
  });

  // Animation tracking (purely derived from movement state)
  let animClock = 0;
  let distanceTravelled = 0;
  let timeSinceLanding = 10;
  let landingSpeed = 0;
  let wasGrounded = true;
  let prevYaw = state.player.yaw;
  let prevVy = 0;
  let turnRate = 0;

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

  window.runDeterminismCheck = (): boolean => runDeterminismReplay(staticSolids);

  const solidScratch: AABB[] = [];
  const cameraTarget: [number, number, number] = [0, 0, 0];
  let smoothCameraY = state.player.y + 1.55;

  const resize = (): void => {
    const dpr = window.devicePixelRatio || 1;
    renderer.resize(window.innerWidth * dpr, window.innerHeight * dpr);
  };

  window.addEventListener("resize", resize);
  window.addEventListener("keydown", (event: KeyboardEvent): void => {
    if (event.code === "F3") {
      event.preventDefault();
      debugVisible = !debugVisible;
      if (debugEl !== null) debugEl.hidden = !debugVisible;
    } else if (event.code === "KeyC" && !event.repeat) {
      appearanceUI.toggle();
    }
  });
  resize();

  const loop = new GameLoop(
    (fixedDtSeconds: number): void => {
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
          if (interactPressed) tryToggleDoor(door);
          if (promptText === null) promptText = getDoorPrompt(door);
        }
      }
      setPrompt(promptEl, promptText);

      fillSolids(
        solidScratch,
        staticSolids,
        layout.doors,
        (index: number) => getDoorCollisionBox(layout.doors[index]),
      );
      chunks.collectNearbySolids(solidScratch, state.player.x, state.player.z, 2.5);

      const forward = (input.isHeld("KeyW") ? 1 : 0) - (input.isHeld("KeyS") ? 1 : 0);
      const right = (input.isHeld("KeyD") ? 1 : 0) - (input.isHeld("KeyA") ? 1 : 0);
      const jumpPressed = input.consumePress("Space");
      const jumpHeld = input.isHeld("Space");
      const sprintHeld = input.isHeld("ShiftLeft") || input.isHeld("ShiftRight");

      buildIntentFromInput(
        intent,
        forward,
        right,
        camera.getYaw(),
        jumpPressed,
        jumpHeld,
        sprintHeld,
      );

      copyPlayerState(prevPlayer, state.player);
      step(state.player, intent, solidScratch, fixedDtSeconds, nextPlayer);
      copyPlayerState(state.player, nextPlayer);

      // Update animation metrics strictly from movement data
      animClock += fixedDtSeconds;
      const stepDx = state.player.x - prevPlayer.x;
      const stepDz = state.player.z - prevPlayer.z;
      if (state.player.grounded) {
        distanceTravelled += Math.hypot(stepDx, stepDz);
      }

      if (!wasGrounded && state.player.grounded) {
        timeSinceLanding = 0;
        landingSpeed = Math.abs(prevVy);
      } else {
        timeSinceLanding += fixedDtSeconds;
      }
      wasGrounded = state.player.grounded;
      prevVy = state.player.vy;
      turnRate = wrapAngle(state.player.yaw - prevYaw) / fixedDtSeconds;
      prevYaw = state.player.yaw;

      const camLookYaw = wrapAngle(camera.getYaw() + Math.PI - state.player.yaw);
      const horizSpeed = Math.hypot(state.player.vx, state.player.vz);
      evaluateAnimation(pose, {
        horizSpeed,
        vy: state.player.vy,
        grounded: state.player.grounded,
        sprinting: state.player.movementState === "sprinting",
        turnRate,
        timeSinceLanding,
        landingSpeed,
        distanceTravelled,
        animClock,
        targetHeadYaw: camLookYaw,
        targetHeadPitch: 0,
        dt: fixedDtSeconds,
      });

      chunks.update(state.player.x, state.player.z);
    },
    (alpha: number): void => {
      renderPlayer.x = prevPlayer.x + (state.player.x - prevPlayer.x) * alpha;
      renderPlayer.y = prevPlayer.y + (state.player.y - prevPlayer.y) * alpha;
      renderPlayer.z = prevPlayer.z + (state.player.z - prevPlayer.z) * alpha;
      renderPlayer.yaw = lerpAngle(prevPlayer.yaw, state.player.yaw, alpha);

      const movedSinceLodSq =
        (renderPlayer.x - lastLodUpdateX) * (renderPlayer.x - lastLodUpdateX) +
        (renderPlayer.z - lastLodUpdateZ) * (renderPlayer.z - lastLodUpdateZ);
      if (chunks.consumeDirty() || movedSinceLodSq > 4.0) {
        lastLodUpdateX = renderPlayer.x;
        lastLodUpdateZ = renderPlayer.z;
        world.rebuildChunkBatches(chunks, renderPlayer.x, renderPlayer.z);
      }
      world.updateGrassBatch(chunks, renderPlayer.x, renderPlayer.z);
      world.updateCloudBatch(clouds);

      const isInsideHouse = containsPointXZ(
        layout.interiorBounds,
        renderPlayer.x,
        renderPlayer.z,
      );
      const blinking = isEyeBlinking(animClock, 31415);

      renderer.beginShadowPass(dayCycle.lightDir, renderPlayer.x, renderPlayer.z);
      world.drawShadow(renderer, renderer.textures, isInsideHouse);
      drawPlayerShadow(renderer, cubeMesh, renderPlayer, pose, appearance);
      renderer.endShadowPass();

      fillSolids(
        solidScratch,
        isInsideHouse ? staticSolidsWithoutRoof : staticSolids,
        layout.doors,
        (index: number) => getDoorCollisionBox(layout.doors[index]),
      );

      const desiredCameraY = renderPlayer.y + 1.55;
      smoothCameraY += (desiredCameraY - smoothCameraY) * 0.2;
      cameraTarget[0] = renderPlayer.x;
      cameraTarget[1] = smoothCameraY;
      cameraTarget[2] = renderPlayer.z;
      camera.update(cameraTarget, renderer.aspect, solidScratch);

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
        renderPlayer.x,
        renderPlayer.z,
        dayCycle.cloudColor,
      );
      drawPlayer(renderer, cubeMesh, charTextures, renderPlayer, pose, appearance, blinking);

      if (debugVisible && debugEl !== null) {
        const speed = Math.hypot(state.player.vx, state.player.vz);
        debugEl.textContent =
          `speed:    ${speed.toFixed(2)} u/s\n` +
          `velY:     ${state.player.vy.toFixed(2)} u/s\n` +
          `grounded: ${state.player.grounded}\n` +
          `state:    ${state.player.movementState}\n` +
          `pos:      ${state.player.x.toFixed(2)}, ${state.player.y.toFixed(2)}, ${state.player.z.toFixed(2)}`;
      }
    },
  );

  loop.start();
}

start();
