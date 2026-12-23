import { createSeededRandom } from "../../game/random.js";
import { type BranchTip, buildLeafCards } from "./leaves.js";
import { MeshBuilder, type MeshData } from "./types.js";

export interface BushVariantData {
  readonly variantIndex: number;
  readonly wood: MeshData;
  readonly leaves: MeshData;
  readonly totalTriangles: number;
}

export function generateBushVariant(variantIndex: number, seed: number): BushVariantData {
  const rand = createSeededRandom(seed + variantIndex * 541);
  const wood = new MeshBuilder();
  const tips: BranchTip[] = [];

  const stemCount = 4 + Math.floor(rand() * 2);
  for (let i = 0; i < stemCount; i += 1) {
    const az = (i / stemCount) * Math.PI * 2 + (rand() - 0.5) * 0.5;
    const tilt = 0.4 + rand() * 0.45;
    const len = 0.45 + rand() * 0.35;

    const ex = Math.cos(az) * Math.sin(tilt) * len;
    const ey = Math.cos(tilt) * len;
    const ez = Math.sin(az) * Math.sin(tilt) * len;

    // Short 3-sided twig stem
    const r0 = 0.04;
    const r1 = 0.02;
    const b0 = wood.addVertex(-r0, 0, 0, -1, 0, 0, 0, 0, 0.45, 0);
    const b1 = wood.addVertex(r0, 0, -r0, 1, 0, -1, 0.5, 0, 0.45, 0);
    const b2 = wood.addVertex(0, 0, r0, 0, 0, 1, 1, 0, 0.45, 0);
    const t0 = wood.addVertex(ex - r1, ey, ez, -1, 0, 0, 0, 1, 0.7, 0.35);
    const t1 = wood.addVertex(ex + r1, ey, ez - r1, 1, 0, -1, 0.5, 1, 0.7, 0.35);
    const t2 = wood.addVertex(ex, ey, ez + r1, 0, 0, 1, 1, 1, 0.7, 0.35);
    wood.addQuad(b0, b1, t1, t0);
    wood.addQuad(b1, b2, t2, t1);
    wood.addQuad(b2, b0, t0, t2);

    tips.push({
      x: ex,
      y: ey + 0.08,
      z: ez,
      dirX: Math.cos(az),
      dirY: 0.6,
      dirZ: Math.sin(az),
      radius: 0.04,
      windWeight: 0.85,
    });
  }

  const leaves = buildLeafCards(
    tips,
    {
      cardsPerTip: 6,
      cardSize: 0.68,
      spread: 0.48,
      canopyCenterY: 0.38,
      canopyRadius: 0.85,
      droop: 0.05,
    },
    rand,
  );

  const woodData = wood.build();
  return {
    variantIndex,
    wood: woodData,
    leaves,
    totalTriangles: woodData.triangleCount + leaves.triangleCount,
  };
}
