import {
  type Mat4,
  type Vec3,
  multiplyInto,
  rotateXInto,
  rotateYInto,
  scaleInto,
  translateInto,
} from "../core/math.js";
import { type Mesh } from "../core/mesh.js";
import { type Renderer } from "../core/renderer.js";
import { type TextureSet } from "../core/textures.js";
import { type AABB, moveAndSlideXZ } from "./collision.js";
import { type PlayerState } from "./state.js";

export interface MovementInput {
  readonly forward: number;
  readonly right: number;
  readonly cameraForwardXZ: readonly [number, number];
  readonly cameraRightXZ: readonly [number, number];
}

const MOVE_SPEED = 5.0;
const TURN_SPEED = 12.0;
const SWING_FREQUENCY = 10.0;
const SWING_AMPLITUDE = 0.65;
const SWING_BLEND_SPEED = 10.0;
const PLAYER_HALF_WIDTH = 0.3;
const PLAYER_HEIGHT = 1.8;

const SKIN_COLOR: Vec3 = [0.92, 0.76, 0.62];
const SHIRT_COLOR: Vec3 = [0.22, 0.55, 0.85];
const PANTS_COLOR: Vec3 = [0.2, 0.25, 0.4];

// Scratch matrices for zero-allocation per-frame player drawing.
const tmpTranslate: Mat4 = new Float32Array(16);
const tmpRotate: Mat4 = new Float32Array(16);
const tmpScale: Mat4 = new Float32Array(16);
const tmpRoot: Mat4 = new Float32Array(16);
const tmpPivot: Mat4 = new Float32Array(16);
const tmpRotated: Mat4 = new Float32Array(16);
const tmpOffset: Mat4 = new Float32Array(16);
const tmpPart: Mat4 = new Float32Array(16);

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export function updatePlayer(
  player: PlayerState,
  input: MovementInput,
  solids: readonly AABB[],
  dt: number,
): void {
  const moveX =
    input.cameraForwardXZ[0] * input.forward + input.cameraRightXZ[0] * input.right;
  const moveZ =
    input.cameraForwardXZ[1] * input.forward + input.cameraRightXZ[1] * input.right;
  const moveLen = Math.hypot(moveX, moveZ);

  if (moveLen > 0) {
    const dirX = moveX / moveLen;
    const dirZ = moveZ / moveLen;

    player.vx = dirX * MOVE_SPEED;
    player.vz = dirZ * MOVE_SPEED;

    const resolved = moveAndSlideXZ(
      player.x,
      player.z,
      player.vx * dt,
      player.vz * dt,
      PLAYER_HALF_WIDTH,
      PLAYER_HEIGHT,
      solids,
    );
    player.x = resolved.x;
    player.z = resolved.z;

    const targetYaw = Math.atan2(dirX, dirZ);
    const angleDiff = wrapAngle(targetYaw - player.yaw);
    const maxStep = TURN_SPEED * dt;
    if (Math.abs(angleDiff) <= maxStep) {
      player.yaw = targetYaw;
    } else {
      player.yaw = wrapAngle(player.yaw + Math.sign(angleDiff) * maxStep);
    }

    player.walkPhase += SWING_FREQUENCY * dt;
    player.swingAmount = Math.min(1, player.swingAmount + SWING_BLEND_SPEED * dt);
  } else {
    player.vx = 0;
    player.vz = 0;
    player.swingAmount = Math.max(0, player.swingAmount - SWING_BLEND_SPEED * dt);
  }
}

function computeRoot(player: PlayerState): void {
  translateInto(tmpTranslate, player.x, player.y, player.z);
  rotateYInto(tmpRotate, player.yaw);
  multiplyInto(tmpRoot, tmpTranslate, tmpRotate);
}

function computeLimbModel(
  pivotX: number,
  pivotY: number,
  swingAngle: number,
  width: number,
  height: number,
  depth: number,
): Mat4 {
  translateInto(tmpTranslate, pivotX, pivotY, 0);
  multiplyInto(tmpPivot, tmpRoot, tmpTranslate);

  rotateXInto(tmpRotate, swingAngle);
  multiplyInto(tmpRotated, tmpPivot, tmpRotate);

  translateInto(tmpTranslate, 0, -height * 0.5, 0);
  multiplyInto(tmpOffset, tmpRotated, tmpTranslate);

  scaleInto(tmpScale, width, height, depth);
  multiplyInto(tmpPart, tmpOffset, tmpScale);
  return tmpPart;
}

function computeBoxModel(
  offsetY: number,
  width: number,
  height: number,
  depth: number,
): Mat4 {
  translateInto(tmpTranslate, 0, offsetY, 0);
  multiplyInto(tmpOffset, tmpRoot, tmpTranslate);

  scaleInto(tmpScale, width, height, depth);
  multiplyInto(tmpPart, tmpOffset, tmpScale);
  return tmpPart;
}

export function drawPlayerShadow(renderer: Renderer, cubeMesh: Mesh, player: PlayerState): void {
  computeRoot(player);
  const swing = Math.sin(player.walkPhase) * SWING_AMPLITUDE * player.swingAmount;

  renderer.drawShadow(cubeMesh, computeLimbModel(-0.14, 0.7, swing, 0.24, 0.7, 0.24));
  renderer.drawShadow(cubeMesh, computeLimbModel(0.14, 0.7, -swing, 0.24, 0.7, 0.24));
  renderer.drawShadow(cubeMesh, computeBoxModel(1.06, 0.52, 0.72, 0.28));
  renderer.drawShadow(cubeMesh, computeLimbModel(-0.38, 1.38, -swing, 0.2, 0.66, 0.2));
  renderer.drawShadow(cubeMesh, computeLimbModel(0.38, 1.38, swing, 0.2, 0.66, 0.2));
  renderer.drawShadow(cubeMesh, computeBoxModel(1.66, 0.48, 0.48, 0.48));
}

export function drawPlayer(
  renderer: Renderer,
  cubeMesh: Mesh,
  textures: TextureSet,
  player: PlayerState,
): void {
  computeRoot(player);
  const swing = Math.sin(player.walkPhase) * SWING_AMPLITUDE * player.swingAmount;

  // Legs (hips at y = 0.70, feet touch y = 0)
  renderer.draw(cubeMesh, computeLimbModel(-0.14, 0.7, swing, 0.24, 0.7, 0.24), PANTS_COLOR, textures.white, 0);
  renderer.draw(cubeMesh, computeLimbModel(0.14, 0.7, -swing, 0.24, 0.7, 0.24), PANTS_COLOR, textures.white, 0);

  // Torso
  renderer.draw(cubeMesh, computeBoxModel(1.06, 0.52, 0.72, 0.28), SHIRT_COLOR, textures.white, 0);

  // Arms (shoulders at y = 1.38)
  renderer.draw(cubeMesh, computeLimbModel(-0.38, 1.38, -swing, 0.2, 0.66, 0.2), SKIN_COLOR, textures.white, 0);
  renderer.draw(cubeMesh, computeLimbModel(0.38, 1.38, swing, 0.2, 0.66, 0.2), SKIN_COLOR, textures.white, 0);

  // Head with face texture on front (+Z) face only (no extra geometry)
  renderer.draw(cubeMesh, computeBoxModel(1.66, 0.48, 0.48, 0.48), SKIN_COLOR, textures.face, 0, true);
}
