import {
  GROUND_PLANE_Y,
  MAX_COLLISION_SUBSTEP,
  STEP_HEIGHT,
} from "./constants.js";

export interface AABB {
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
}

export interface MoveResult {
  x: number;
  y: number;
  z: number;
  vy: number;
  grounded: boolean;
  hitCeiling: boolean;
}

const CONTACT_EPSILON = 1e-4;

export function createMoveResult(): MoveResult {
  return { x: 0, y: 0, z: 0, vy: 0, grounded: false, hitCeiling: false };
}

export function boxFromCenterSize(
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
): AABB {
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  return {
    minX: cx - hx,
    minY: cy - hy,
    minZ: cz - hz,
    maxX: cx + hx,
    maxY: cy + hy,
    maxZ: cz + hz,
  };
}

export function overlapsAABB(a: AABB, b: AABB): boolean {
  return (
    a.minX < b.maxX &&
    a.maxX > b.minX &&
    a.minY < b.maxY &&
    a.maxY > b.minY &&
    a.minZ < b.maxZ &&
    a.maxZ > b.minZ
  );
}

export function containsPointXZ(box: AABB, x: number, z: number): boolean {
  return x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ;
}

function overlapsPlayer(
  x: number,
  y: number,
  z: number,
  halfWidth: number,
  height: number,
  box: AABB,
): boolean {
  return (
    x - halfWidth < box.maxX &&
    x + halfWidth > box.minX &&
    y < box.maxY &&
    y + height > box.minY &&
    z - halfWidth < box.maxZ &&
    z + halfWidth > box.minZ
  );
}

function hasAnyOverlap(
  x: number,
  y: number,
  z: number,
  halfWidth: number,
  height: number,
  solids: readonly AABB[],
): boolean {
  for (let i = 0; i < solids.length; i += 1) {
    if (overlapsPlayer(x, y, z, halfWidth, height, solids[i])) {
      return true;
    }
  }
  return false;
}

export function resolveMovement3D(
  out: MoveResult,
  startX: number,
  startY: number,
  startZ: number,
  deltaX: number,
  deltaY: number,
  deltaZ: number,
  currentVy: number,
  wasGrounded: boolean,
  halfWidth: number,
  height: number,
  solids: readonly AABB[],
): MoveResult {
  const maxDelta = Math.max(Math.abs(deltaX), Math.abs(deltaY), Math.abs(deltaZ));
  const steps = Math.max(1, Math.ceil(maxDelta / MAX_COLLISION_SUBSTEP));
  const stepX = deltaX / steps;
  const stepY = deltaY / steps;
  const stepZ = deltaZ / steps;

  let x = startX;
  let y = startY;
  let z = startZ;
  let vy = currentVy;
  let grounded = false;
  let hitCeiling = false;

  for (let i = 0; i < steps; i += 1) {
    // 1. Resolve X axis (with automatic step-up when grounded)
    if (stepX !== 0) {
      let nextX = x + stepX;
      let blocked = false;
      let bestStepTop = -Infinity;

      for (let s = 0; s < solids.length; s += 1) {
        const solid = solids[s];
        if (!overlapsPlayer(nextX, y, z, halfWidth, height, solid)) continue;

        const rise = solid.maxY - y;
        if (wasGrounded && rise > 0 && rise <= STEP_HEIGHT) {
          if (solid.maxY > bestStepTop) bestStepTop = solid.maxY;
        } else {
          blocked = true;
          if (stepX > 0) {
            nextX = Math.min(nextX, solid.minX - halfWidth - CONTACT_EPSILON);
          } else {
            nextX = Math.max(nextX, solid.maxX + halfWidth + CONTACT_EPSILON);
          }
        }
      }

      if (!blocked && bestStepTop > y) {
        const stepYTarget = bestStepTop + CONTACT_EPSILON;
        if (!hasAnyOverlap(nextX, stepYTarget, z, halfWidth, height, solids)) {
          y = stepYTarget;
          grounded = true;
        } else {
          nextX = x;
        }
      }
      x = nextX;
    }

    // 2. Resolve Z axis (with automatic step-up when grounded)
    if (stepZ !== 0) {
      let nextZ = z + stepZ;
      let blocked = false;
      let bestStepTop = -Infinity;

      for (let s = 0; s < solids.length; s += 1) {
        const solid = solids[s];
        if (!overlapsPlayer(x, y, nextZ, halfWidth, height, solid)) continue;

        const rise = solid.maxY - y;
        if (wasGrounded && rise > 0 && rise <= STEP_HEIGHT) {
          if (solid.maxY > bestStepTop) bestStepTop = solid.maxY;
        } else {
          blocked = true;
          if (stepZ > 0) {
            nextZ = Math.min(nextZ, solid.minZ - halfWidth - CONTACT_EPSILON);
          } else {
            nextZ = Math.max(nextZ, solid.maxZ + halfWidth + CONTACT_EPSILON);
          }
        }
      }

      if (!blocked && bestStepTop > y) {
        const stepYTarget = bestStepTop + CONTACT_EPSILON;
        if (!hasAnyOverlap(x, stepYTarget, nextZ, halfWidth, height, solids)) {
          y = stepYTarget;
          grounded = true;
        } else {
          nextZ = z;
        }
      }
      z = nextZ;
    }

    // 3. Resolve Y axis (ceiling stop + ground landing)
    if (stepY !== 0) {
      let nextY = y + stepY;
      for (let s = 0; s < solids.length; s += 1) {
        const solid = solids[s];
        if (!overlapsPlayer(x, nextY, z, halfWidth, height, solid)) continue;

        if (stepY > 0) {
          nextY = Math.min(nextY, solid.minY - height - CONTACT_EPSILON);
          vy = 0;
          hitCeiling = true;
        } else {
          nextY = Math.max(nextY, solid.maxY);
          vy = 0;
          grounded = true;
        }
      }

      // Flat world ground plane at y = 0
      if (nextY <= GROUND_PLANE_Y) {
        nextY = GROUND_PLANE_Y;
        vy = 0;
        grounded = true;
      }
      y = nextY;
    }
  }

  // Final ground check (standing flush on ground plane or top of a solid box)
  if (!grounded) {
    if (y <= GROUND_PLANE_Y + CONTACT_EPSILON && vy <= 0) {
      y = GROUND_PLANE_Y;
      vy = 0;
      grounded = true;
    } else if (vy <= 0) {
      for (let s = 0; s < solids.length; s += 1) {
        if (overlapsPlayer(x, y - 0.01, z, halfWidth, height, solids[s])) {
          grounded = true;
          break;
        }
      }
    }
  }

  // Ground snap when walking down small ledges (up to STEP_HEIGHT)
  if (!grounded && wasGrounded && vy <= 0) {
    let bestSnapY: number | null = null;
    const distToPlane = y - GROUND_PLANE_Y;
    if (distToPlane > 0 && distToPlane <= STEP_HEIGHT) {
      bestSnapY = GROUND_PLANE_Y;
    }
    for (let s = 0; s < solids.length; s += 1) {
      const solid = solids[s];
      const drop = y - solid.maxY;
      if (drop >= 0 && drop <= STEP_HEIGHT) {
        if (
          x - halfWidth < solid.maxX &&
          x + halfWidth > solid.minX &&
          z - halfWidth < solid.maxZ &&
          z + halfWidth > solid.minZ
        ) {
          if (bestSnapY === null || solid.maxY > bestSnapY) {
            bestSnapY = solid.maxY;
          }
        }
      }
    }
    if (bestSnapY !== null) {
      y = bestSnapY;
      vy = 0;
      grounded = true;
    }
  }

  out.x = x;
  out.y = y;
  out.z = z;
  out.vy = vy;
  out.grounded = grounded;
  out.hitCeiling = hitCeiling;
  return out;
}

export function rayIntersectAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDistance: number,
  box: AABB,
): number | null {
  let tMin = 0;
  let tMax = maxDistance;

  const axes: readonly [number, number, number, number][] = [
    [ox, dx, box.minX, box.maxX],
    [oy, dy, box.minY, box.maxY],
    [oz, dz, box.minZ, box.maxZ],
  ];

  for (const [origin, dir, bMin, bMax] of axes) {
    if (Math.abs(dir) < 1e-8) {
      if (origin < bMin || origin > bMax) {
        return null;
      }
      continue;
    }

    let t1 = (bMin - origin) / dir;
    let t2 = (bMax - origin) / dir;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }

    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) {
      return null;
    }
  }

  return tMin >= 0 && tMin <= maxDistance ? tMin : null;
}

export function castRay(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDistance: number,
  boxes: readonly AABB[],
): number | null {
  let closest: number | null = null;
  for (let i = 0; i < boxes.length; i += 1) {
    const hit = rayIntersectAABB(ox, oy, oz, dx, dy, dz, maxDistance, boxes[i]);
    if (hit !== null && (closest === null || hit < closest)) {
      closest = hit;
    }
  }
  return closest;
}
