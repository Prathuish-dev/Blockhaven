import { type AABB, boxFromCenterSize } from "./collision.js";

export interface PropBox {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly color: readonly [number, number, number];
  readonly rotationY: number;
  readonly swayWeight: number; // 0 = rigid (trunk), > 0 = leaves sway with wind
  readonly phase: number;
  readonly isTrunk: boolean;
}

export interface TreePlacement {
  readonly boxes: readonly PropBox[];
  readonly solid: AABB;
}

const TRUNK_COLORS: readonly (readonly [number, number, number])[] = [
  [0.38, 0.25, 0.14],
  [0.34, 0.22, 0.13],
  [0.42, 0.28, 0.16],
];

const LEAF_COLORS: readonly (readonly [number, number, number])[] = [
  [0.24, 0.52, 0.22],
  [0.28, 0.58, 0.24],
  [0.2, 0.46, 0.2],
  [0.34, 0.6, 0.22],
];

export function generateTree(x: number, z: number, rand: () => number): TreePlacement {
  const variant = Math.floor(rand() * 3);
  const scaleFactor = 0.82 + rand() * 0.46;
  const rotY = rand() * Math.PI * 2;
  const phase = rand() * Math.PI * 2;
  const trunkColor = TRUNK_COLORS[Math.floor(rand() * TRUNK_COLORS.length)];
  const leafColor = LEAF_COLORS[Math.floor(rand() * LEAF_COLORS.length)];

  const trunkW = 0.52 * scaleFactor;
  const trunkH = (variant === 1 ? 3.2 : 2.3) * scaleFactor;
  const boxes: PropBox[] = [
    {
      cx: x,
      cy: trunkH * 0.5,
      cz: z,
      sx: trunkW,
      sy: trunkH,
      sz: trunkW,
      color: trunkColor,
      rotationY: rotY,
      swayWeight: 0,
      phase,
      isTrunk: true,
    },
  ];

  if (variant === 0) {
    // Broad oak-style canopy
    const w1 = 2.4 * scaleFactor;
    const h1 = 1.2 * scaleFactor;
    boxes.push({
      cx: x,
      cy: trunkH + h1 * 0.35,
      cz: z,
      sx: w1,
      sy: h1,
      sz: w1,
      color: leafColor,
      rotationY: rotY,
      swayWeight: 1,
      phase,
      isTrunk: false,
    });
    const w2 = 1.5 * scaleFactor;
    const h2 = 0.9 * scaleFactor;
    boxes.push({
      cx: x,
      cy: trunkH + h1 * 0.35 + h1 * 0.5 + h2 * 0.4,
      cz: z,
      sx: w2,
      sy: h2,
      sz: w2,
      color: leafColor,
      rotationY: rotY + 0.35,
      swayWeight: 1.25,
      phase: phase + 0.5,
      isTrunk: false,
    });
  } else if (variant === 1) {
    // Tall tiered pine-style tree
    const baseY = trunkH * 0.6;
    const tiers = 3;
    for (let t = 0; t < tiers; t += 1) {
      const tw = (2.3 - t * 0.58) * scaleFactor;
      const th = 0.95 * scaleFactor;
      boxes.push({
        cx: x,
        cy: baseY + t * th * 0.85,
        cz: z,
        sx: tw,
        sy: th,
        sz: tw,
        color: leafColor,
        rotationY: rotY + t * 0.4,
        swayWeight: 0.7 + t * 0.3,
        phase: phase + t * 0.35,
        isTrunk: false,
      });
    }
  } else {
    // Clustered asymmetric canopy
    const mainW = 2.0 * scaleFactor;
    const mainH = 1.4 * scaleFactor;
    boxes.push({
      cx: x,
      cy: trunkH + mainH * 0.3,
      cz: z,
      sx: mainW,
      sy: mainH,
      sz: mainW,
      color: leafColor,
      rotationY: rotY,
      swayWeight: 1,
      phase,
      isTrunk: false,
    });
    const ox = Math.cos(rotY) * 0.75 * scaleFactor;
    const oz = Math.sin(rotY) * 0.75 * scaleFactor;
    boxes.push({
      cx: x + ox,
      cy: trunkH + mainH * 0.1,
      cz: z + oz,
      sx: 1.25 * scaleFactor,
      sy: 1.0 * scaleFactor,
      sz: 1.25 * scaleFactor,
      color: leafColor,
      rotationY: rotY + 0.5,
      swayWeight: 1.2,
      phase: phase + 0.8,
      isTrunk: false,
    });
  }

  return {
    boxes,
    solid: boxFromCenterSize(x, trunkH * 0.5, z, trunkW, trunkH, trunkW),
  };
}
