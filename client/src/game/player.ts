import { type Mat4, type Vec3, multiply, rotateX, rotateY, scale, translate } from "../core/math.js";
import { type Mesh } from "../core/mesh.js";
import { type Renderer } from "../core/renderer.js";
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
const EYE_COLOR: Vec3 = [0.1, 0.12, 0.16];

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

function drawLimb(
  renderer: Renderer,
  cubeMesh: Mesh,
  root: Mat4,
  pivotX: number,
  pivotY: number,
  swingAngle: number,
  width: number,
  height: number,
  depth: number,
  color: Vec3,
): void {
  const pivot = multiply(root, translate(pivotX, pivotY, 0));
  const rotated = multiply(pivot, rotateX(swingAngle));
  const offset = multiply(rotated, translate(0, -height * 0.5, 0));
  const model = multiply(offset, scale(width, height, depth));
  renderer.draw(cubeMesh, model, color);
}

export function drawPlayer(renderer: Renderer, cubeMesh: Mesh, player: PlayerState): void {
  const root = multiply(translate(player.x, player.y, player.z), rotateY(player.yaw));
  const swing = Math.sin(player.walkPhase) * SWING_AMPLITUDE * player.swingAmount;

  // Legs (hips at y = 0.70, feet touch y = 0)
  drawLimb(renderer, cubeMesh, root, -0.14, 0.7, swing, 0.24, 0.7, 0.24, PANTS_COLOR);
  drawLimb(renderer, cubeMesh, root, 0.14, 0.7, -swing, 0.24, 0.7, 0.24, PANTS_COLOR);

  // Torso
  const torsoModel = multiply(root, multiply(translate(0, 1.06, 0), scale(0.52, 0.72, 0.28)));
  renderer.draw(cubeMesh, torsoModel, SHIRT_COLOR);

  // Arms (shoulders at y = 1.38)
  drawLimb(renderer, cubeMesh, root, -0.38, 1.38, -swing, 0.2, 0.66, 0.2, SKIN_COLOR);
  drawLimb(renderer, cubeMesh, root, 0.38, 1.38, swing, 0.2, 0.66, 0.2, SKIN_COLOR);

  // Head
  const headModel = multiply(root, multiply(translate(0, 1.66, 0), scale(0.48, 0.48, 0.48)));
  renderer.draw(cubeMesh, headModel, SKIN_COLOR);

  // Eyes bar on local +Z face to show facing direction clearly
  const eyesModel = multiply(root, multiply(translate(0, 1.7, 0.245), scale(0.32, 0.08, 0.03)));
  renderer.draw(cubeMesh, eyesModel, EYE_COLOR);
}
