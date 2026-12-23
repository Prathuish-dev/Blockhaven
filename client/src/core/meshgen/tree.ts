import { createSeededRandom } from "../../game/random.js";
import { type BranchTip, buildLeafCards } from "./leaves.js";
import { MeshBuilder, type MeshData } from "./types.js";

export type TreeSpecies = "oak" | "conifer" | "birch";

export interface GeneratedTreeLod {
  readonly wood: MeshData;
  readonly leaves: MeshData;
  readonly totalTriangles: number;
}

export interface TreeVariantData {
  readonly species: TreeSpecies;
  readonly variantIndex: number;
  readonly near: GeneratedTreeLod;
  readonly far: GeneratedTreeLod;
  readonly trunkBaseRadius: number;
}

function normalize3(x: number, y: number, z: number): [number, number, number] {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function cross3(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): [number, number, number] {
  return [
    ay * bz - az * by,
    az * bx - ax * bz,
    ax * by - ay * bx,
  ];
}

function buildBasis(dx: number, dy: number, dz: number): {
  readonly rx: number; readonly ry: number; readonly rz: number;
  readonly ux: number; readonly uy: number; readonly uz: number;
} {
  const refX = Math.abs(dy) < 0.9 ? 0 : 1;
  const refY = Math.abs(dy) < 0.9 ? 1 : 0;
  const [r0x, r0y, r0z] = cross3(refX, refY, 0, dx, dy, dz);
  const [rx, ry, rz] = normalize3(r0x, r0y, r0z);
  const [u0x, u0y, u0z] = cross3(dx, dy, dz, rx, ry, rz);
  const [ux, uy, uz] = normalize3(u0x, u0y, u0z);
  return { rx, ry, rz, ux, uy, uz };
}

function addTaperedSegment(
  builder: MeshBuilder,
  x0: number, y0: number, z0: number, r0: number, v0: number, ao0: number, w0: number,
  x1: number, y1: number, z1: number, r1: number, v1: number, ao1: number, w1: number,
  sides: number,
): void {
  const [dx, dy, dz] = normalize3(x1 - x0, y1 - y0, z1 - z0);
  const { rx, ry, rz, ux, uy, uz } = buildBasis(dx, dy, dz);

  const ring0: number[] = [];
  const ring1: number[] = [];

  for (let i = 0; i <= sides; i += 1) {
    const u = i / sides;
    const angle = u * Math.PI * 2;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);

    const nx = rx * ca + ux * sa;
    const ny = ry * ca + uy * sa;
    const nz = rz * ca + uz * sa;

    ring0.push(builder.addVertex(x0 + nx * r0, y0 + ny * r0, z0 + nz * r0, nx, ny, nz, u, v0, ao0, w0));
    ring1.push(builder.addVertex(x1 + nx * r1, y1 + ny * r1, z1 + nz * r1, nx, ny, nz, u, v1, ao1, w1));
  }

  for (let i = 0; i < sides; i += 1) {
    builder.addQuad(ring0[i], ring0[i + 1], ring1[i + 1], ring1[i]);
  }
}

interface BranchContext {
  readonly wood: MeshBuilder;
  readonly tips: BranchTip[];
  readonly rand: () => number;
  readonly sides: number;
  readonly maxDepth: number;
  readonly species: TreeSpecies;
  readonly barkUvScale: number;
}

function growBranch(
  ctx: BranchContext,
  x: number, y: number, z: number,
  dirX: number, dirY: number, dirZ: number,
  length: number,
  radius: number,
  depth: number,
  vCoord: number,
  windWeight: number,
): void {
  const sides = depth === 0 ? ctx.sides : Math.max(4, ctx.sides - 2);
  const segments = depth === 0 ? (ctx.sides >= 6 ? 4 : 2) : 1;

  let cx = x;
  let cy = y;
  let cz = z;
  let cdx = dirX;
  let cdy = dirY;
  let cdz = dirZ;
  let cr = radius;
  let cv = vCoord;
  let cw = windWeight;

  const segLen = length / segments;
  for (let s = 0; s < segments; s += 1) {
    const t0 = s / segments;
    const t1 = (s + 1) / segments;
    const flare = depth === 0 && s === 0 ? 1.32 : 1.0;
    const rStart = cr * flare;
    const nextR = radius * (1 - 0.34 * t1);

    // Slight natural curve along trunk/branches
    const curveAmp = ctx.species === "birch" ? 0.1 : 0.07;
    if (s > 0 || depth > 0) {
      [cdx, cdy, cdz] = normalize3(
        cdx + (ctx.rand() - 0.5) * curveAmp,
        cdy + (ctx.species === "oak" ? 0.04 : 0.01),
        cdz + (ctx.rand() - 0.5) * curveAmp,
      );
    }

    const nx = cx + cdx * segLen;
    const ny = cy + cdy * segLen;
    const nz = cz + cdz * segLen;

    const nv = cv + segLen * ctx.barkUvScale;
    const ao0 = depth === 0 ? 0.45 + t0 * 0.45 : Math.max(0.45, 0.72 - depth * 0.08);
    const ao1 = depth === 0 ? 0.45 + t1 * 0.45 : Math.max(0.48, 0.76 - depth * 0.08);
    const nextW = depth === 0 ? t1 * 0.05 : windWeight + (0.28 * (depth + t1)) / Math.max(1, ctx.maxDepth);

    addTaperedSegment(
      ctx.wood,
      cx, cy, cz, rStart, cv, ao0, cw,
      nx, ny, nz, nextR, nv, ao1, nextW,
      sides,
    );

    cx = nx;
    cy = ny;
    cz = nz;
    cr = nextR;
    cv = nv;
    cw = nextW;
  }

  if (depth >= ctx.maxDepth) {
    ctx.tips.push({ x: cx, y: cy, z: cz, dirX: cdx, dirY: cdy, dirZ: cdz, radius: cr, windWeight: cw });
    return;
  }

  const childCount =
    ctx.species === "conifer"
      ? 3
      : depth === 0
        ? ctx.species === "oak" ? 3 + Math.floor(ctx.rand() * 2) : 3
        : 2;

  const baseAngle = ctx.rand() * Math.PI * 2;
  const { rx, ry, rz, ux, uy, uz } = buildBasis(cdx, cdy, cdz);

  for (let i = 0; i < childCount; i += 1) {
    const az = baseAngle + (i / childCount) * Math.PI * 2 + (ctx.rand() - 0.5) * 0.5;
    const spreadAngle =
      ctx.species === "oak"
        ? 0.52 + ctx.rand() * 0.42
        : ctx.species === "birch"
          ? 0.36 + ctx.rand() * 0.35
          : 0.95 + ctx.rand() * 0.25;

    const ca = Math.cos(az);
    const sa = Math.sin(az);
    const cs = Math.cos(spreadAngle);
    const ss = Math.sin(spreadAngle);

    const sideX = rx * ca + ux * sa;
    const sideY = ry * ca + uy * sa;
    const sideZ = rz * ca + uz * sa;

    const [childDX, childDY, childDZ] = normalize3(
      cdx * cs + sideX * ss,
      cdy * cs + sideY * ss,
      cdz * cs + sideZ * ss,
    );

    const childLen = length * (0.62 + ctx.rand() * 0.22);
    const childRad = cr * (0.62 + ctx.rand() * 0.14);

    growBranch(ctx, cx, cy, cz, childDX, childDY, childDZ, childLen, childRad, depth + 1, cv, cw);
  }
}

function generateConiferLod(rand: () => number, far: boolean): GeneratedTreeLod {
  const wood = new MeshBuilder();
  const tips: BranchTip[] = [];
  const sides = far ? 4 : 7;
  const height = 6.2 + rand() * 1.8;
  const baseRadius = 0.24 + rand() * 0.06;
  const segs = far ? 3 : 6;
  const barkUvScale = 0.45;

  let cx = 0;
  let cy = 0;
  let cz = 0;
  let v = 0;

  for (let s = 0; s < segs; s += 1) {
    const t0 = s / segs;
    const t1 = (s + 1) / segs;
    const y0 = t0 * height;
    const y1 = t1 * height;
    const flare = s === 0 ? 1.35 : 1.0;
    const r0 = baseRadius * (1 - 0.85 * t0) * flare;
    const r1 = baseRadius * (1 - 0.85 * t1);
    const nx = cx + (rand() - 0.5) * 0.08;
    const nz = cz + (rand() - 0.5) * 0.08;
    const nv = v + (y1 - y0) * barkUvScale;

    addTaperedSegment(
      wood,
      cx, y0, cz, r0, v, 0.42 + t0 * 0.45, 0,
      nx, y1, nz, Math.max(0.03, r1), nv, 0.42 + t1 * 0.45, 0,
      sides,
    );
    cx = nx;
    cy = y1;
    cz = nz;
    v = nv;
  }

  // Whorls of downward-angled branches forming a classic conical silhouette
  const whorlCount = far ? 4 : 8;
  for (let w = 0; w < whorlCount; w += 1) {
    const frac = w / Math.max(1, whorlCount - 1);
    const wy = height * (0.24 + frac * 0.7);
    const branchLen = (1 - frac * 0.72) * 2.15 + 0.35;
    const branchesInWhorl = far ? 4 : 5;
    const baseAz = rand() * Math.PI * 2;
    const windWeight = 0.25 + frac * 0.55;

    for (let b = 0; b < branchesInWhorl; b += 1) {
      const az = baseAz + (b / branchesInWhorl) * Math.PI * 2 + (rand() - 0.5) * 0.3;
      const dx = Math.cos(az);
      const dz = Math.sin(az);
      const dy = -0.28 + frac * 0.22;
      const [ndx, ndy, ndz] = normalize3(dx, dy, dz);
      const bx1 = ndx * branchLen;
      const by1 = wy + ndy * branchLen;
      const bz1 = ndz * branchLen;

      if (!far) {
        addTaperedSegment(
          wood,
          0, wy, 0, 0.055 * (1 - frac * 0.4), 0, 0.55, 0.05,
          bx1, by1, bz1, 0.02, branchLen * barkUvScale, 0.75, windWeight,
          4,
        );
      }

      tips.push({
        x: bx1 * 0.85,
        y: wy + (by1 - wy) * 0.85,
        z: bz1 * 0.85,
        dirX: ndx,
        dirY: ndy,
        dirZ: ndz,
        radius: 0.03,
        windWeight,
      });
    }
  }
  tips.push({ x: cx, y: cy + 0.15, z: cz, dirX: 0, dirY: 1, dirZ: 0, radius: 0.02, windWeight: 0.85 });

  const leafData = buildLeafCards(
    tips,
    {
      cardsPerTip: far ? 2 : 5,
      cardSize: far ? 1.5 : 1.05,
      spread: far ? 0.5 : 0.65,
      canopyCenterY: height * 0.55,
      canopyRadius: 2.2,
      droop: 0.4,
    },
    rand,
  );

  const woodData = wood.build();
  return {
    wood: woodData,
    leaves: leafData,
    totalTriangles: woodData.triangleCount + leafData.triangleCount,
  };
}

function generateBranchingTreeLod(
  species: "oak" | "birch",
  rand: () => number,
  far: boolean,
): GeneratedTreeLod {
  const wood = new MeshBuilder();
  const tips: BranchTip[] = [];
  const ctx: BranchContext = {
    wood,
    tips,
    rand,
    sides: far ? 4 : species === "oak" ? 8 : 6,
    maxDepth: far ? 1 : species === "oak" ? 2 : 2,
    species,
    barkUvScale: 0.5,
  };

  const trunkLength = species === "oak" ? 2.4 + rand() * 0.7 : 3.2 + rand() * 0.9;
  const trunkRadius = species === "oak" ? 0.3 + rand() * 0.06 : 0.15 + rand() * 0.04;
  growBranch(ctx, 0, 0, 0, (rand() - 0.5) * 0.08, 1, (rand() - 0.5) * 0.08, trunkLength, trunkRadius, 0, 0, 0);

  const leafData = buildLeafCards(
    tips,
    {
      cardsPerTip: far ? 2 : species === "oak" ? 8 : 7,
      cardSize: far ? 1.9 : species === "oak" ? 1.2 : 0.95,
      spread: far ? 0.85 : species === "oak" ? 1.1 : 0.85,
      canopyCenterY: trunkLength * 1.4,
      canopyRadius: species === "oak" ? 2.6 : 1.9,
      droop: species === "birch" ? 0.35 : 0.12,
    },
    rand,
  );

  const woodData = wood.build();
  return {
    wood: woodData,
    leaves: leafData,
    totalTriangles: woodData.triangleCount + leafData.triangleCount,
  };
}

export function generateTreeVariant(
  species: TreeSpecies,
  variantIndex: number,
  seed: number,
): TreeVariantData {
  const nearRand = createSeededRandom(seed + variantIndex * 997);
  const farRand = createSeededRandom(seed + variantIndex * 997);

  const near =
    species === "conifer"
      ? generateConiferLod(nearRand, false)
      : generateBranchingTreeLod(species, nearRand, false);
  const far =
    species === "conifer"
      ? generateConiferLod(farRand, true)
      : generateBranchingTreeLod(species, farRand, true);

  const trunkBaseRadius = species === "oak" ? 0.32 : species === "conifer" ? 0.26 : 0.17;
  return { species, variantIndex, near, far, trunkBaseRadius };
}
