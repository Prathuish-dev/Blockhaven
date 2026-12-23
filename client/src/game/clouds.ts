import {
  CLOUD_AREA_HALF_SIZE,
  CLOUD_COUNT,
  CLOUD_MAX_HEIGHT,
  CLOUD_MIN_HEIGHT,
  WORLD_SEED,
} from "./environment.js";
import { createSeededRandom } from "./random.js";
import { type WindState } from "./wind.js";

export interface CloudPart {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly offsetZ: number;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
}

export interface CloudCluster {
  x: number;
  y: number;
  z: number;
  readonly parts: readonly CloudPart[];
}

export function createClouds(): CloudCluster[] {
  const rand = createSeededRandom(WORLD_SEED ^ 0x4c10ad);
  const clouds: CloudCluster[] = [];
  const span = CLOUD_AREA_HALF_SIZE * 2;

  for (let i = 0; i < CLOUD_COUNT; i += 1) {
    const x = (rand() - 0.5) * span;
    const z = (rand() - 0.5) * span;
    const y = CLOUD_MIN_HEIGHT + rand() * (CLOUD_MAX_HEIGHT - CLOUD_MIN_HEIGHT);

    const partCount = 3 + Math.floor(rand() * 4);
    const parts: CloudPart[] = [];
    for (let p = 0; p < partCount; p += 1) {
      parts.push({
        offsetX: (rand() - 0.5) * 6.5,
        offsetY: (rand() - 0.5) * 0.65,
        offsetZ: (rand() - 0.5) * 4.5,
        width: 3.4 + rand() * 4.2,
        height: 0.9 + rand() * 0.7,
        depth: 2.8 + rand() * 3.6,
      });
    }

    clouds.push({ x, y, z, parts });
  }

  return clouds;
}

function wrapAround(value: number, center: number, halfSpan: number): number {
  const span = halfSpan * 2;
  let offset = value - center;
  while (offset > halfSpan) {
    offset -= span;
  }
  while (offset < -halfSpan) {
    offset += span;
  }
  return center + offset;
}

export function updateClouds(
  clouds: CloudCluster[],
  wind: WindState,
  centerX: number,
  centerZ: number,
  dt: number,
): void {
  const speed = 1.6 + wind.strength * 3.6;
  const dx = wind.dirX * speed * dt;
  const dz = wind.dirZ * speed * dt;

  for (let i = 0; i < clouds.length; i += 1) {
    const cloud = clouds[i];
    cloud.x = wrapAround(cloud.x + dx, centerX, CLOUD_AREA_HALF_SIZE);
    cloud.z = wrapAround(cloud.z + dz, centerZ, CLOUD_AREA_HALF_SIZE);
  }
}
