import { SPAWN_X, SPAWN_Y, SPAWN_Z } from "./constants.js";

export type MovementStateName = "idle" | "walking" | "sprinting" | "rising" | "falling";

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  grounded: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  walkPhase: number;
  swingAmount: number;
  movementState: MovementStateName;
}

export interface GameState {
  readonly player: PlayerState;
}

export function createPlayerState(): PlayerState {
  return {
    x: SPAWN_X,
    y: SPAWN_Y,
    z: SPAWN_Z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    grounded: true,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    walkPhase: 0,
    swingAmount: 0,
    movementState: "idle",
  };
}

export function copyPlayerState(dst: PlayerState, src: PlayerState): void {
  dst.x = src.x;
  dst.y = src.y;
  dst.z = src.z;
  dst.vx = src.vx;
  dst.vy = src.vy;
  dst.vz = src.vz;
  dst.yaw = src.yaw;
  dst.grounded = src.grounded;
  dst.coyoteTimer = src.coyoteTimer;
  dst.jumpBufferTimer = src.jumpBufferTimer;
  dst.walkPhase = src.walkPhase;
  dst.swingAmount = src.swingAmount;
  dst.movementState = src.movementState;
}

export function createInitialState(): GameState {
  return {
    player: createPlayerState(),
  };
}
