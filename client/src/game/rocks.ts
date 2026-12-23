import { type AABB, boxFromCenterSize } from "./collision.js";

export interface RockBox {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly color: readonly [number, number, number];
  readonly rotationY: number;
}

export interface RockPlacement {
  readonly boxes: readonly RockBox[];
  readonly solid: AABB;
}

const ROCK_COLORS: readonly (readonly [number, number, number])[] = [
  [0.52, 0.52, 0.5],
  [0.46, 0.47, 0.48],
  [0.58, 0.56, 0.52],
];

export function generateRock(x: number, z: number, rand: () => number): RockPlacement {
  const color = ROCK_COLORS[Math.floor(rand() * ROCK_COLORS.length)];
  const mainW = 0.75 + rand() * 0.65;
  const mainH = 0.45 + rand() * 0.5;
  const mainD = 0.75 + rand() * 0.65;
  const rotY = rand() * Math.PI * 2;

  const boxes: RockBox[] = [
    {
      cx: x,
      cy: mainH * 0.45,
      cz: z,
      sx: mainW,
      sy: mainH,
      sz: mainD,
      color,
      rotationY: rotY,
    },
  ];

  if (rand() > 0.35) {
    const sw = mainW * (0.48 + rand() * 0.25);
    const sh = mainH * (0.55 + rand() * 0.3);
    const sd = mainD * (0.48 + rand() * 0.25);
    const ox = (rand() - 0.5) * mainW * 0.65;
    const oz = (rand() - 0.5) * mainD * 0.65;
    boxes.push({
      cx: x + ox,
      cy: sh * 0.45,
      cz: z + oz,
      sx: sw,
      sy: sh,
      sz: sd,
      color,
      rotationY: rotY + 0.7,
    });
  }

  return {
    boxes,
    solid: boxFromCenterSize(x, mainH * 0.45, z, mainW, mainH, mainD),
  };
}
