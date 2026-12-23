import { DAY_LENGTH_SECONDS, INITIAL_TIME_OF_DAY, TIME_FAST_MULTIPLIER } from "./environment.js";

export interface WorldTime {
  timeOfDay: number; // [0, 1): 0 = midnight, 0.25 = dawn, 0.5 = noon, 0.75 = dusk
  day: number;
  elapsedSeconds: number;
  fastForward: boolean;
}

export interface DayCycleState {
  readonly sunDir: [number, number, number];
  readonly moonDir: [number, number, number];
  readonly lightDir: [number, number, number];
  readonly lightColor: [number, number, number];
  lightIntensity: number;
  shadowStrength: number;
  readonly zenithColor: [number, number, number];
  readonly horizonColor: [number, number, number];
  readonly groundColor: [number, number, number];
  readonly cloudColor: [number, number, number];
  starVisibility: number;
  ambientStrength: number;
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp3(
  out: [number, number, number],
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): void {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
}

// Color palettes (sRGB)
const NIGHT_ZENITH: readonly [number, number, number] = [0.04, 0.06, 0.14];
const NIGHT_HORIZON: readonly [number, number, number] = [0.08, 0.12, 0.22];
const NIGHT_GROUND: readonly [number, number, number] = [0.09, 0.11, 0.16];
const NIGHT_CLOUD: readonly [number, number, number] = [0.18, 0.24, 0.38];

const TWILIGHT_ZENITH: readonly [number, number, number] = [0.24, 0.28, 0.56];
const TWILIGHT_HORIZON: readonly [number, number, number] = [0.95, 0.56, 0.34];
const TWILIGHT_GROUND: readonly [number, number, number] = [0.32, 0.24, 0.2];
const TWILIGHT_CLOUD: readonly [number, number, number] = [0.98, 0.72, 0.54];

const DAY_ZENITH: readonly [number, number, number] = [0.24, 0.52, 0.88];
const DAY_HORIZON: readonly [number, number, number] = [0.74, 0.84, 0.96];
const DAY_GROUND: readonly [number, number, number] = [0.42, 0.41, 0.34];
const DAY_CLOUD: readonly [number, number, number] = [0.97, 0.98, 1.0];

const SUN_COLOR_DAY: readonly [number, number, number] = [1.0, 0.96, 0.88];
const SUN_COLOR_LOW: readonly [number, number, number] = [1.0, 0.62, 0.36];
const MOON_COLOR: readonly [number, number, number] = [0.64, 0.76, 1.0];

export function createWorldTime(): WorldTime {
  return {
    timeOfDay: INITIAL_TIME_OF_DAY,
    day: 1,
    elapsedSeconds: INITIAL_TIME_OF_DAY * DAY_LENGTH_SECONDS,
    fastForward: false,
  };
}

export function createDayCycleState(): DayCycleState {
  return {
    sunDir: [0, 1, 0],
    moonDir: [0, -1, 0],
    lightDir: [0, 1, 0],
    lightColor: [1, 1, 1],
    lightIntensity: 1,
    shadowStrength: 1,
    zenithColor: [0.24, 0.52, 0.88],
    horizonColor: [0.74, 0.84, 0.96],
    groundColor: [0.42, 0.41, 0.34],
    cloudColor: [1, 1, 1],
    starVisibility: 0,
    ambientStrength: 0.42,
  };
}

export function updateWorldTime(time: WorldTime, dt: number): void {
  const scaledDt = time.fastForward ? dt * TIME_FAST_MULTIPLIER : dt;
  time.elapsedSeconds += scaledDt;
  time.timeOfDay += scaledDt / DAY_LENGTH_SECONDS;
  while (time.timeOfDay >= 1) {
    time.timeOfDay -= 1;
    time.day += 1;
  }
}

export function updateDayCycleState(out: DayCycleState, time: WorldTime): void {
  // Angle: 0 at midnight (sun straight down), PI/2 dawn, PI noon (sun high), 3*PI/2 dusk
  const angle = time.timeOfDay * Math.PI * 2;
  const sunY = -Math.cos(angle);
  const sunX = Math.sin(angle);
  const sunZ = 0.28; // Slight tilt so front/back faces always have distinct shading
  const sunLen = Math.hypot(sunX, sunY, sunZ) || 1;

  out.sunDir[0] = sunX / sunLen;
  out.sunDir[1] = sunY / sunLen;
  out.sunDir[2] = sunZ / sunLen;

  out.moonDir[0] = -out.sunDir[0];
  out.moonDir[1] = -out.sunDir[1];
  out.moonDir[2] = -out.sunDir[2];

  // Blend factors
  const dayFactor = smoothstep(-0.08, 0.25, out.sunDir[1]);
  const twilightFactor =
    smoothstep(-0.22, 0.04, out.sunDir[1]) * (1 - smoothstep(0.06, 0.36, out.sunDir[1]));
  const nightFactor = 1 - smoothstep(-0.18, 0.08, out.sunDir[1]);

  // Sky, fog, ground ambient, clouds
  lerp3(out.zenithColor, NIGHT_ZENITH, DAY_ZENITH, dayFactor);
  lerp3(out.zenithColor, out.zenithColor, TWILIGHT_ZENITH, twilightFactor * 0.7);

  lerp3(out.horizonColor, NIGHT_HORIZON, DAY_HORIZON, dayFactor);
  lerp3(out.horizonColor, out.horizonColor, TWILIGHT_HORIZON, twilightFactor * 0.85);

  lerp3(out.groundColor, NIGHT_GROUND, DAY_GROUND, dayFactor);
  lerp3(out.groundColor, out.groundColor, TWILIGHT_GROUND, twilightFactor * 0.65);

  lerp3(out.cloudColor, NIGHT_CLOUD, DAY_CLOUD, dayFactor);
  lerp3(out.cloudColor, out.cloudColor, TWILIGHT_CLOUD, twilightFactor * 0.85);

  out.starVisibility = nightFactor;

  // Choose active light & shadow source (sun by day, moon by night)
  // Shadow fades smoothly to 0 near horizon so there is never a sudden flip.
  if (out.sunDir[1] >= 0) {
    out.lightDir[0] = out.sunDir[0];
    out.lightDir[1] = out.sunDir[1];
    out.lightDir[2] = out.sunDir[2];

    const warmth = 1 - smoothstep(0.05, 0.38, out.sunDir[1]);
    lerp3(out.lightColor, SUN_COLOR_DAY, SUN_COLOR_LOW, warmth);

    const sunFade = smoothstep(0.02, 0.22, out.sunDir[1]);
    out.lightIntensity = 1.15 * sunFade;
    out.shadowStrength = sunFade;
  } else {
    out.lightDir[0] = out.moonDir[0];
    out.lightDir[1] = out.moonDir[1];
    out.lightDir[2] = out.moonDir[2];

    out.lightColor[0] = MOON_COLOR[0];
    out.lightColor[1] = MOON_COLOR[1];
    out.lightColor[2] = MOON_COLOR[2];

    const moonFade = smoothstep(0.02, 0.22, out.moonDir[1]);
    out.lightIntensity = 0.34 * moonFade;
    out.shadowStrength = moonFade * 0.72;
  }

  // Keep night dark but clearly playable
  out.ambientStrength = 0.26 + dayFactor * 0.2;
}
