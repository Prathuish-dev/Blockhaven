import { hashToUnitFloat } from "./random.js";
import { type JointName } from "./rig.js";

export interface JointPose {
  rx: number;
  ry: number;
  rz: number;
  oy: number;
  ox: number;
}

export type Pose = Record<JointName, JointPose>;

export interface AnimationInput {
  horizSpeed: number;
  vy: number;
  grounded: boolean;
  sprinting: boolean;
  turnRate: number;
  timeSinceLanding: number;
  landingSpeed: number;
  distanceTravelled: number;
  animClock: number;
  targetHeadYaw: number;
  targetHeadPitch: number;
  dt: number;
}

const JOINT_NAMES: readonly JointName[] = [
  "root",
  "hips",
  "torso",
  "neck",
  "head",
  "leftUpperArm",
  "leftForearm",
  "leftHand",
  "rightUpperArm",
  "rightForearm",
  "rightHand",
  "leftThigh",
  "leftShin",
  "leftFoot",
  "rightThigh",
  "rightShin",
  "rightFoot",
];

const LANDING_DURATION = 0.26;
const STRIDE_RADIANS_PER_UNIT = 2.4;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function emptyJoint(): JointPose {
  return { rx: 0, ry: 0, rz: 0, ox: 0, oy: 0 };
}

export function createPose(): Pose {
  return {
    root: emptyJoint(),
    hips: emptyJoint(),
    torso: emptyJoint(),
    neck: emptyJoint(),
    head: emptyJoint(),
    leftUpperArm: emptyJoint(),
    leftForearm: emptyJoint(),
    leftHand: emptyJoint(),
    rightUpperArm: emptyJoint(),
    rightForearm: emptyJoint(),
    rightHand: emptyJoint(),
    leftThigh: emptyJoint(),
    leftShin: emptyJoint(),
    leftFoot: emptyJoint(),
    rightThigh: emptyJoint(),
    rightShin: emptyJoint(),
    rightFoot: emptyJoint(),
  };
}

function resetPose(pose: Pose): void {
  for (let i = 0; i < JOINT_NAMES.length; i += 1) {
    const j = pose[JOINT_NAMES[i]];
    j.rx = 0;
    j.ry = 0;
    j.rz = 0;
    j.ox = 0;
    j.oy = 0;
  }
}

// Seeded blink state (true for ~0.13s every 2.8–4.8s).
export function isEyeBlinking(animClock: number, seed: number): boolean {
  const bucket = Math.floor(animClock / 3.4);
  const localT = animClock - bucket * 3.4;
  const trigger = 0.9 + hashToUnitFloat(seed, bucket, 11, 5) * 2.1;
  return localT >= trigger && localT <= trigger + 0.13;
}

const targetScratch = createPose();

export function evaluateAnimation(out: Pose, input: AnimationInput): void {
  resetPose(targetScratch);

  const speedNorm = clamp(input.horizSpeed / 5.0, 0, 1.7);
  const runBlend = input.sprinting ? clamp((input.horizSpeed - 4.0) / 3.5, 0, 1) : 0;

  // Breathing & idle weight shift
  const breath = Math.sin(input.animClock * 2.1);
  const idleWeight = 1 - clamp(speedNorm, 0, 1);

  targetScratch.hips.oy += breath * 0.012 * idleWeight;
  targetScratch.hips.ox += Math.sin(input.animClock * 0.85) * 0.028 * idleWeight;
  targetScratch.torso.rx += breath * 0.025 * idleWeight;
  targetScratch.leftUpperArm.rz += (0.06 + breath * 0.02) * idleWeight;
  targetScratch.rightUpperArm.rz -= (0.06 + breath * 0.02) * idleWeight;

  // Occasional idle look-around mixed with smooth camera look
  const idleLookBucket = Math.floor(input.animClock / 4.2);
  const idleLookYaw =
    (hashToUnitFloat(77, idleLookBucket, 3, 9) - 0.5) * 0.65 * idleWeight;
  const clampedHeadYaw = clamp(input.targetHeadYaw + idleLookYaw, -0.95, 0.95);
  const clampedHeadPitch = clamp(input.targetHeadPitch, -0.45, 0.45);
  targetScratch.head.ry = clampedHeadYaw;
  targetScratch.head.rx = clampedHeadPitch;
  targetScratch.neck.ry = clampedHeadYaw * 0.25;

  // Turn lean (torso tilts slightly into fast turns)
  targetScratch.torso.rz += clamp(-input.turnRate * 0.045, -0.22, 0.22);

  if (input.grounded) {
    // Walk / run driven strictly by distance travelled (prevents foot sliding)
    const phase = input.distanceTravelled * STRIDE_RADIANS_PER_UNIT;
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const swingFactor = clamp(speedNorm, 0, 1.35);
    const legAmp = (0.58 + runBlend * 0.34) * swingFactor;
    const armAmp = (0.52 + runBlend * 0.4) * swingFactor;

    // Subtle stride bounce
    targetScratch.hips.oy += Math.abs(s) * (0.045 + runBlend * 0.045) * Math.min(1, swingFactor);
    targetScratch.torso.rx += (0.06 + runBlend * 0.22) * Math.min(1, swingFactor);

    // Legs (thigh swings forward/back; knee bends backward)
    targetScratch.leftThigh.rx = -s * legAmp;
    targetScratch.rightThigh.rx = s * legAmp;
    targetScratch.leftShin.rx = Math.max(0, c) * (0.52 + runBlend * 0.45) * Math.min(1, swingFactor);
    targetScratch.rightShin.rx = Math.max(0, -c) * (0.52 + runBlend * 0.45) * Math.min(1, swingFactor);
    targetScratch.leftFoot.rx = -targetScratch.leftShin.rx * 0.35;
    targetScratch.rightFoot.rx = -targetScratch.rightShin.rx * 0.35;

    // Arms (opposite phase to legs; elbows flex forward)
    targetScratch.leftUpperArm.rx = s * armAmp;
    targetScratch.rightUpperArm.rx = -s * armAmp;
    const baseElbow = -(0.22 + runBlend * 0.85) * Math.min(1, swingFactor);
    targetScratch.leftForearm.rx = baseElbow - Math.max(0, -s) * 0.32 * Math.min(1, swingFactor);
    targetScratch.rightForearm.rx = baseElbow - Math.max(0, s) * 0.32 * Math.min(1, swingFactor);

    // Landing crouch recovery scaled by fall speed
    if (input.timeSinceLanding < LANDING_DURATION) {
      const t = input.timeSinceLanding / LANDING_DURATION;
      const crouch = Math.sin(t * Math.PI) * clamp(input.landingSpeed / 16, 0.08, 0.34);
      targetScratch.hips.oy -= crouch * 0.55;
      targetScratch.torso.rx += crouch * 0.7;
      targetScratch.leftThigh.rx -= crouch * 1.1;
      targetScratch.rightThigh.rx -= crouch * 1.1;
      targetScratch.leftShin.rx += crouch * 1.9;
      targetScratch.rightShin.rx += crouch * 1.9;
    }
  } else if (input.vy > 0.25) {
    // Jump rise: arms up, legs tucked
    targetScratch.torso.rx = 0.08;
    targetScratch.leftUpperArm.rx = -2.2;
    targetScratch.rightUpperArm.rx = -2.2;
    targetScratch.leftForearm.rx = -0.5;
    targetScratch.rightForearm.rx = -0.5;
    targetScratch.leftThigh.rx = -0.65;
    targetScratch.leftShin.rx = 1.05;
    targetScratch.rightThigh.rx = -0.25;
    targetScratch.rightShin.rx = 0.55;
  } else {
    // Falling: arms out for balance, legs extended
    targetScratch.torso.rx = -0.06;
    targetScratch.leftUpperArm.rz = 0.68;
    targetScratch.rightUpperArm.rz = -0.68;
    targetScratch.leftUpperArm.rx = -0.35;
    targetScratch.rightUpperArm.rx = -0.35;
    targetScratch.leftForearm.rx = -0.35;
    targetScratch.rightForearm.rx = -0.35;
    targetScratch.leftThigh.rx = -0.18;
    targetScratch.leftShin.rx = 0.25;
    targetScratch.rightThigh.rx = 0.14;
    targetScratch.rightShin.rx = 0.15;
  }

  // Smooth exponential blend between states (eliminates pops)
  const blend = 1 - Math.exp(-14 * Math.min(0.05, input.dt));
  for (let i = 0; i < JOINT_NAMES.length; i += 1) {
    const dst = out[JOINT_NAMES[i]];
    const src = targetScratch[JOINT_NAMES[i]];
    dst.rx += (src.rx - dst.rx) * blend;
    dst.ry += (src.ry - dst.ry) * blend;
    dst.rz += (src.rz - dst.rz) * blend;
    dst.ox += (src.ox - dst.ox) * blend;
    dst.oy += (src.oy - dst.oy) * blend;
  }
}
