import { MeshBuilder, type MeshData } from "./types.js";

export interface BranchTip {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly dirZ: number;
  readonly radius: number;
  readonly windWeight: number;
}

export interface LeafClusterOptions {
  readonly cardsPerTip: number;
  readonly cardSize: number;
  readonly spread: number;
  readonly canopyCenterY: number;
  readonly canopyRadius: number;
  readonly droop: number;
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

export function buildLeafCards(
  tips: readonly BranchTip[],
  options: LeafClusterOptions,
  rand: () => number,
): MeshData {
  const builder = new MeshBuilder();

  for (let t = 0; t < tips.length; t += 1) {
    const tip = tips[t];
    for (let i = 0; i < options.cardsPerTip; i += 1) {
      // Cluster offset around branch tip
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const dist = Math.pow(rand(), 0.65) * options.spread;

      const cx = tip.x + Math.sin(phi) * Math.cos(theta) * dist;
      const cy = tip.y + Math.cos(phi) * dist * 0.72;
      const cz = tip.z + Math.sin(phi) * Math.sin(theta) * dist;

      // Card orientation with gentle outward droop
      const ox = cx;
      const oy = cy - options.canopyCenterY;
      const oz = cz;
      const [outX, outY, outZ] = normalize3(
        ox + (rand() - 0.5) * 1.4,
        oy + (rand() - 0.5) * 1.1 - options.droop,
        oz + (rand() - 0.5) * 1.4,
      );

      // Build tangent frame for card quad
      const upRefX = Math.abs(outY) < 0.9 ? 0 : 1;
      const upRefY = Math.abs(outY) < 0.9 ? 1 : 0;
      const [r0x, r0y, r0z] = cross3(upRefX, upRefY, 0, outX, outY, outZ);
      const [rightX, rightY, rightZ] = normalize3(r0x, r0y, r0z);
      const [u0x, u0y, u0z] = cross3(outX, outY, outZ, rightX, rightY, rightZ);
      const [upX, upY, upZ] = normalize3(u0x, u0y, u0z);

      // Random roll in card plane
      const roll = rand() * Math.PI * 2;
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      const rx = rightX * cr + upX * sr;
      const ry = rightY * cr + upY * sr;
      const rz = rightZ * cr + upZ * sr;
      const ux = -rightX * sr + upX * cr;
      const uy = -rightY * sr + upY * cr;
      const uz = -rightZ * sr + upZ * cr;

      const size = options.cardSize * (0.78 + rand() * 0.44);
      const hs = size * 0.5;

      // Canopy AO: darker inside canopy core, brighter toward top/outer shell
      const distFromCore = Math.hypot(ox, oy, oz);
      const radialAo = Math.min(1, 0.38 + (distFromCore / Math.max(0.25, options.canopyRadius)) * 0.62);
      const heightAo = Math.max(0.45, Math.min(1, 0.72 + oy * 0.22));
      const ao = radialAo * heightAo;

      // Leaves add fluttering on top of branch sway (weight >= 1.5 triggers leaf flutter)
      const windWeight = Math.max(1.5, tip.windWeight + 0.65);

      const v0 = builder.addVertex(
        cx - rx * hs - ux * hs, cy - ry * hs - uy * hs, cz - rz * hs - uz * hs,
        outX, outY, outZ, 0, 0, ao * 0.9, windWeight,
      );
      const v1 = builder.addVertex(
        cx + rx * hs - ux * hs, cy + ry * hs - uy * hs, cz + rz * hs - uz * hs,
        outX, outY, outZ, 1, 0, ao * 0.9, windWeight,
      );
      const v2 = builder.addVertex(
        cx + rx * hs + ux * hs, cy + ry * hs + uy * hs, cz + rz * hs + uz * hs,
        outX, outY, outZ, 1, 1, ao, windWeight,
      );
      const v3 = builder.addVertex(
        cx - rx * hs + ux * hs, cy - ry * hs + uy * hs, cz - rz * hs + uz * hs,
        outX, outY, outZ, 0, 1, ao, windWeight,
      );

      builder.addQuad(v0, v1, v2, v3);
    }
  }

  return builder.build();
}
