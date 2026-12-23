export interface AABB {
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
}

const MAX_SUBSTEP_DISTANCE = 0.08;
const CONTACT_EPSILON = 1e-4;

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

function playerFootprintBox(
  x: number,
  z: number,
  halfWidth: number,
  height: number,
): AABB {
  return {
    minX: x - halfWidth,
    minY: 0,
    minZ: z - halfWidth,
    maxX: x + halfWidth,
    maxY: height,
    maxZ: z + halfWidth,
  };
}

export function moveAndSlideXZ(
  startX: number,
  startZ: number,
  deltaX: number,
  deltaZ: number,
  halfWidth: number,
  height: number,
  solids: readonly AABB[],
): { readonly x: number; readonly z: number } {
  const maxDelta = Math.max(Math.abs(deltaX), Math.abs(deltaZ));
  const steps = Math.max(1, Math.ceil(maxDelta / MAX_SUBSTEP_DISTANCE));
  const stepX = deltaX / steps;
  const stepZ = deltaZ / steps;

  let x = startX;
  let z = startZ;

  for (let i = 0; i < steps; i += 1) {
    // Resolve X axis
    if (stepX !== 0) {
      let nextX = x + stepX;
      const boxX = playerFootprintBox(nextX, z, halfWidth, height);
      for (const solid of solids) {
        if (overlapsAABB(boxX, solid)) {
          if (stepX > 0) {
            nextX = Math.min(nextX, solid.minX - halfWidth - CONTACT_EPSILON);
          } else {
            nextX = Math.max(nextX, solid.maxX + halfWidth + CONTACT_EPSILON);
          }
        }
      }
      x = nextX;
    }

    // Resolve Z axis
    if (stepZ !== 0) {
      let nextZ = z + stepZ;
      const boxZ = playerFootprintBox(x, nextZ, halfWidth, height);
      for (const solid of solids) {
        if (overlapsAABB(boxZ, solid)) {
          if (stepZ > 0) {
            nextZ = Math.min(nextZ, solid.minZ - halfWidth - CONTACT_EPSILON);
          } else {
            nextZ = Math.max(nextZ, solid.maxZ + halfWidth + CONTACT_EPSILON);
          }
        }
      }
      z = nextZ;
    }
  }

  return { x, z };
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
  for (const box of boxes) {
    const hit = rayIntersectAABB(ox, oy, oz, dx, dy, dz, maxDistance, box);
    if (hit !== null && (closest === null || hit < closest)) {
      closest = hit;
    }
  }
  return closest;
}
