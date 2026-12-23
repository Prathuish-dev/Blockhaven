// All player movement and physics tuning constants in one place.

export const PLAYER_WIDTH = 0.6;
export const PLAYER_HALF_WIDTH = PLAYER_WIDTH * 0.5;
export const PLAYER_HEIGHT = 1.8;

export const WALK_SPEED = 5.0; // units / s
export const SPRINT_SPEED = 8.5; // units / s

// Reach full walk speed in ~0.10 s, stop in ~0.08 s
export const GROUND_ACCEL = WALK_SPEED / 0.1; // 50 units / s^2
export const GROUND_DECEL = WALK_SPEED / 0.08; // 62.5 units / s^2
export const AIR_ACCEL_FACTOR = 0.35; // 35% of ground acceleration

export const GRAVITY = 30.0; // units / s^2
export const TERMINAL_FALL_SPEED = 40.0; // units / s

// Initial jump velocity derived from desired jump height: v = sqrt(2 * g * h)
export const JUMP_HEIGHT = 1.4; // units
export const JUMP_VELOCITY = Math.sqrt(2 * GRAVITY * JUMP_HEIGHT);
export const JUMP_CUT_MULTIPLIER = 0.5; // variable jump height when releasing Space while rising

export const COYOTE_TIME_SECONDS = 0.1;
export const JUMP_BUFFER_SECONDS = 0.1;

export const STEP_HEIGHT = 0.35; // automatic step-up & ground snap height
export const RESPAWN_Y = -50.0;
export const SPAWN_X = 0.0;
export const SPAWN_Y = 0.0;
export const SPAWN_Z = 0.0;

export const TURN_SPEED = 12.0; // rad / s
export const SWING_FREQUENCY = 10.0; // rad / s
export const SWING_AMPLITUDE = 0.65; // rad
export const SWING_BLEND_SPEED = 10.0;

// Half the smallest box dimension (floor slab thickness 0.03 -> min practical substep 0.05)
export const MAX_COLLISION_SUBSTEP = 0.05;
export const GROUND_PLANE_Y = 0.0;
export const FIXED_DT_SECONDS = 1 / 60;
