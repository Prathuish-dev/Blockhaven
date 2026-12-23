import { createSeededRandom } from "../../game/random.js";
import { fbm3D } from "../noise.js";
import { type MeshData } from "./types.js";

export interface RockVariantData {
  readonly variantIndex: number;
  readonly mesh: MeshData;
  readonly boundsRadiusX: number;
  readonly boundsRadiusZ: number;
  readonly boundsHeight: number;
}

function buildIcosphere(subdivisions: number): { verts: number[]; tris: number[] } {
  const t = (1 + Math.sqrt(5)) * 0.5;
  const verts: number[] = [
    -1,  t,  0,   1,  t,  0,  -1, -t,  0,   1, -t,  0,
     0, -1,  t,   0,  1,  t,   0, -1, -t,   0,  1, -t,
     t,  0, -1,   t,  0,  1,  -t,  0, -1,  -t,  0,  1,
  ];

  // Normalize initial vertices
  for (let i = 0; i < verts.length; i += 3) {
    const len = Math.hypot(verts[i], verts[i + 1], verts[i + 2]);
    verts[i] /= len;
    verts[i + 1] /= len;
    verts[i + 2] /= len;
  }

  let tris: number[] = [
    0, 11, 5,  0, 5, 1,   0, 1, 7,   0, 7, 10,  0, 10, 11,
    1, 5, 9,   5, 11, 4,  11, 10, 2, 10, 7, 6,  7, 1, 8,
    3, 9, 4,   3, 4, 2,   3, 2, 6,   3, 6, 8,   3, 8, 9,
    4, 9, 5,   2, 4, 11,  6, 2, 10,  8, 6, 7,   9, 8, 1,
  ];

  for (let s = 0; s < subdivisions; s += 1) {
    const cache = new Map<string, number>();
    const nextTris: number[] = [];

    const midpoint = (a: number, b: number): number => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      const existing = cache.get(key);
      if (existing !== undefined) {
        return existing;
      }
      const mx = (verts[a * 3] + verts[b * 3]) * 0.5;
      const my = (verts[a * 3 + 1] + verts[b * 3 + 1]) * 0.5;
      const mz = (verts[a * 3 + 2] + verts[b * 3 + 2]) * 0.5;
      const len = Math.hypot(mx, my, mz) || 1;
      const idx = verts.length / 3;
      verts.push(mx / len, my / len, mz / len);
      cache.set(key, idx);
      return idx;
    };

    for (let i = 0; i < tris.length; i += 3) {
      const a = tris[i];
      const b = tris[i + 1];
      const c = tris[i + 2];
      const ab = midpoint(a, b);
      const bc = midpoint(b, c);
      const ca = midpoint(c, a);
      nextTris.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
    }

    tris = nextTris;
  }

  return { verts, tris };
}

export function generateRockVariant(variantIndex: number, seed: number): RockVariantData {
  const rand = createSeededRandom(seed + variantIndex * 709);
  // 3 subdivisions = 1280 triangles (within <= 1500 budget)
  const { verts, tris } = buildIcosphere(3);
  const vCount = verts.length / 3;

  const stretchX = 0.8 + rand() * 0.65;
  const stretchY = 0.55 + rand() * 0.4;
  const stretchZ = 0.8 + rand() * 0.65;
  const offsetX = rand() * 100;
  const offsetY = rand() * 100;
  const offsetZ = rand() * 100;

  // Angular facet planes to make broken-stone silhouette
  const planeCount = 3;
  const planes: Array<{ nx: number; ny: number; nz: number; dist: number }> = [];
  for (let p = 0; p < planeCount; p += 1) {
    const px = rand() - 0.5;
    const py = 0.25 + rand() * 0.75;
    const pz = rand() - 0.5;
    const len = Math.hypot(px, py, pz) || 1;
    planes.push({ nx: px / len, ny: py / len, nz: pz / len, dist: 0.62 + rand() * 0.22 });
  }

  const pos = new Float32Array(vCount * 3);
  let minY = Infinity;
  let maxY = -Infinity;
  let maxX = 0;
  let maxZ = 0;

  for (let i = 0; i < vCount; i += 1) {
    const nx = verts[i * 3];
    const ny = verts[i * 3 + 1];
    const nz = verts[i * 3 + 2];

    const n = fbm3D(seed + variantIndex * 19, nx * 1.45 + offsetX, ny * 1.45 + offsetY, nz * 1.45 + offsetZ, 4);
    const ridge = 1 - Math.abs(fbm3D(seed + variantIndex * 43, nx * 2.1 + offsetZ, ny * 2.1 + offsetX, nz * 2.1 + offsetY, 2));
    let disp = 0.82 + n * 0.28 + ridge * 0.12;

    // Flatten slightly underneath so rocks sit naturally into the ground
    let px = nx * disp * stretchX;
    let py = ny * disp * stretchY;
    let pz = nz * disp * stretchZ;

    for (const plane of planes) {
      const d = px * plane.nx + py * plane.ny + pz * plane.nz;
      if (d > plane.dist) {
        const push = (d - plane.dist) * 0.72;
        px -= plane.nx * push;
        py -= plane.ny * push;
        pz -= plane.nz * push;
      }
    }

    pos[i * 3] = px;
    pos[i * 3 + 1] = py;
    pos[i * 3 + 2] = pz;

    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
    if (Math.abs(px) > maxX) maxX = Math.abs(px);
    if (Math.abs(pz) > maxZ) maxZ = Math.abs(pz);
  }

  // Recompute smooth vertex normals from displaced triangles
  const normals = new Float32Array(vCount * 3);
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i] * 3;
    const b = tris[i + 1] * 3;
    const c = tris[i + 2] * 3;

    const e1x = pos[b] - pos[a];
    const e1y = pos[b + 1] - pos[a + 1];
    const e1z = pos[b + 2] - pos[a + 2];
    const e2x = pos[c] - pos[a];
    const e2y = pos[c + 1] - pos[a + 1];
    const e2z = pos[c + 2] - pos[a + 2];

    const fnx = e1y * e2z - e1z * e2y;
    const fny = e1z * e2x - e1x * e2z;
    const fnz = e1x * e2y - e1y * e2x;

    normals[a] += fnx; normals[a + 1] += fny; normals[a + 2] += fnz;
    normals[b] += fnx; normals[b + 1] += fny; normals[b + 2] += fnz;
    normals[c] += fnx; normals[c + 1] += fny; normals[c + 2] += fnz;
  }

  const height = Math.max(0.01, maxY - minY);
  const packed = new Float32Array(vCount * 10);
  // Sink base slightly below y = 0 so rocks sit naturally grounded
  const yShift = -minY - height * 0.24;

  for (let i = 0; i < vCount; i += 1) {
    const px = pos[i * 3];
    const py = pos[i * 3 + 1] + yShift;
    const pz = pos[i * 3 + 2];

    const nLen = Math.hypot(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]) || 1;
    const nx = normals[i * 3] / nLen;
    const ny = normals[i * 3 + 1] / nLen;
    const nz = normals[i * 3 + 2] / nLen;

    const hFrac = Math.max(0, Math.min(1, (pos[i * 3 + 1] - minY) / height));
    const ao = 0.5 + hFrac * 0.5;

    const o = i * 10;
    packed[o] = px;
    packed[o + 1] = py;
    packed[o + 2] = pz;
    packed[o + 3] = nx;
    packed[o + 4] = ny;
    packed[o + 5] = nz;
    packed[o + 6] = px;
    packed[o + 7] = pz;
    packed[o + 8] = ao;
    packed[o + 9] = 0; // Rocks do not sway
  }

  return {
    variantIndex,
    mesh: {
      vertices: packed,
      indices: new Uint16Array(tris),
      triangleCount: tris.length / 3,
    },
    boundsRadiusX: maxX,
    boundsRadiusZ: maxZ,
    boundsHeight: maxY + yShift,
  };
}
