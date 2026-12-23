import { type AABB, createMoveResult, resolveMovement3D } from "./collision.js";
import {
  AIR_ACCEL_FACTOR,
  COYOTE_TIME_SECONDS,
  GRAVITY,
  GROUND_ACCEL,
  GROUND_DECEL,
  JUMP_BUFFER_SECONDS,
  JUMP_CUT_MULTIPLIER,
  JUMP_VELOCITY,
  PLAYER_HALF_WIDTH,
  PLAYER_HEIGHT,
  RESPAWN_Y,
  SPAWN_X,
  SPAWN_Y,
  SPAWN_Z,
  SPRINT_SPEED,
  SWING_BLEND_SPEED,
  SWING_FREQUENCY,
  TERMINAL_FALL_SPEED,
  TURN_SPEED,
  WALK_SPEED,
} from "./constants.js";
import { type Intent } from "./intent.js";
import { type MovementStateName, type PlayerState, copyPlayerState } from "./state.js";

// Pure deterministic movement simulation:
// No rendering imports, no DOM, no Math.random, no Date.now, no performance.now.
const moveScratch = createMoveResult();

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function classifyState(vx: number, vy: number, vz: number, grounded: boolean, sprinting: boolean): MovementStateName {
  if (!grounded) {
    return vy > 0.05 ? "rising" : "falling";
  }
  const horizSpeed = Math.hypot(vx, vz);
  if (horizSpeed < 0.1) {
    return "idle";
  }
  return sprinting && horizSpeed > WALK_SPEED + 0.25 ? "sprinting" : "walking";
}

export function step(
  prev: PlayerState,
  intent: Intent,
  solids: readonly AABB[],
  dt: number,
  out: PlayerState,
): PlayerState {
  copyPlayerState(out, prev);

  // Normalize desired horizontal direction (defensive guarantee: diagonal never faster)
  const rawLen = Math.hypot(intent.moveX, intent.moveZ);
  const dirX = rawLen > 0 ? intent.moveX / rawLen : 0;
  const dirZ = rawLen > 0 ? intent.moveZ / rawLen : 0;
  const hasMove = rawLen > 0.001;

  const targetSpeed = hasMove ? (intent.sprintHeld ? SPRINT_SPEED : WALK_SPEED) : 0;
  const targetVx = dirX * targetSpeed;
  const targetVz = dirZ * targetSpeed;

  // Horizontal acceleration / deceleration
  if (out.grounded) {
    const accel = hasMove ? GROUND_ACCEL : GROUND_DECEL;
    const dvx = targetVx - out.vx;
    const dvz = targetVz - out.vz;
    const dvLen = Math.hypot(dvx, dvz);
    const maxDelta = accel * dt;
    if (dvLen <= maxDelta || dvLen === 0) {
      out.vx = targetVx;
      out.vz = targetVz;
    } else {
      out.vx += (dvx / dvLen) * maxDelta;
      out.vz += (dvz / dvLen) * maxDelta;
    }
  } else if (hasMove) {
    // Reduced air control while preserving existing horizontal speed
    const prevSpeed = Math.hypot(out.vx, out.vz);
    const airAccel = GROUND_ACCEL * AIR_ACCEL_FACTOR * dt;
    out.vx += dirX * airAccel;
    out.vz += dirZ * airAccel;
    const newSpeed = Math.hypot(out.vx, out.vz);
    const maxAllowed = Math.max(prevSpeed, targetSpeed);
    if (newSpeed > maxAllowed && newSpeed > 0) {
      const clampScale = maxAllowed / newSpeed;
      out.vx *= clampScale;
      out.vz *= clampScale;
    }
  }

  // Coyote time & jump buffer timers
  if (out.grounded) {
    out.coyoteTimer = COYOTE_TIME_SECONDS;
  } else {
    out.coyoteTimer = Math.max(0, out.coyoteTimer - dt);
  }

  if (intent.jumpPressed) {
    out.jumpBufferTimer = JUMP_BUFFER_SECONDS;
  } else {
    out.jumpBufferTimer = Math.max(0, out.jumpBufferTimer - dt);
  }

  // Execute buffered jump if grounded or within coyote window
  if (out.jumpBufferTimer > 0 && out.coyoteTimer > 0) {
    out.vy = JUMP_VELOCITY;
    out.grounded = false;
    out.coyoteTimer = 0;
    out.jumpBufferTimer = 0;
  }

  // Variable jump height: releasing jump while rising cuts upward velocity
  if (!intent.jumpHeld && out.vy > 0) {
    out.vy *= Math.pow(JUMP_CUT_MULTIPLIER, Math.min(1, dt * 60));
  }

  // Gravity + terminal fall speed
  out.vy = Math.max(-TERMINAL_FALL_SPEED, out.vy - GRAVITY * dt);

  // 3-axis swept/substepped collision resolution
  resolveMovement3D(
    moveScratch,
    out.x,
    out.y,
    out.z,
    out.vx * dt,
    out.vy * dt,
    out.vz * dt,
    out.vy,
    prev.grounded,
    PLAYER_HALF_WIDTH,
    PLAYER_HEIGHT,
    solids,
  );

  out.x = moveScratch.x;
  out.y = moveScratch.y;
  out.z = moveScratch.z;
  out.vy = moveScratch.vy;
  out.grounded = moveScratch.grounded;

  // Respawn if fallen far below the world
  if (out.y < RESPAWN_Y) {
    out.x = SPAWN_X;
    out.y = SPAWN_Y;
    out.z = SPAWN_Z;
    out.vx = 0;
    out.vy = 0;
    out.vz = 0;
    out.grounded = true;
    out.coyoteTimer = COYOTE_TIME_SECONDS;
    out.jumpBufferTimer = 0;
  }

  // Smooth facing toward move direction
  if (hasMove) {
    const targetYaw = Math.atan2(dirX, dirZ);
    const angleDiff = wrapAngle(targetYaw - out.yaw);
    const maxStep = TURN_SPEED * dt;
    if (Math.abs(angleDiff) <= maxStep) {
      out.yaw = targetYaw;
    } else {
      out.yaw = wrapAngle(out.yaw + Math.sign(angleDiff) * maxStep);
    }
  }

  // Limb swing animation phase
  const horizSpeed = Math.hypot(out.vx, out.vz);
  if (out.grounded && horizSpeed > 0.25) {
    const speedRatio = horizSpeed / WALK_SPEED;
    out.walkPhase += SWING_FREQUENCY * speedRatio * dt;
    out.swingAmount = Math.min(1, out.swingAmount + SWING_BLEND_SPEED * dt);
  } else {
    out.swingAmount = Math.max(0, out.swingAmount - SWING_BLEND_SPEED * dt);
  }

  out.movementState = classifyState(out.vx, out.vy, out.vz, out.grounded, intent.sprintHeld);
  return out;
}
