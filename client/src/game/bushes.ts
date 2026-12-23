import { type PropBox } from "./trees.js";

const BUSH_COLORS: readonly (readonly [number, number, number])[] = [
  [0.24, 0.5, 0.2],
  [0.28, 0.56, 0.22],
  [0.32, 0.54, 0.18],
];

export function generateBush(x: number, z: number, rand: () => number): PropBox[] {
  const boxes: PropBox[] = [];
  const count = 2 + Math.floor(rand() * 2);
  const color = BUSH_COLORS[Math.floor(rand() * BUSH_COLORS.length)];
  const basePhase = rand() * Math.PI * 2;
  const rotY = rand() * Math.PI * 2;

  for (let i = 0; i < count; i += 1) {
    const ox = i === 0 ? 0 : (rand() - 0.5) * 0.7;
    const oz = i === 0 ? 0 : (rand() - 0.5) * 0.7;
    const w = 0.65 + rand() * 0.45;
    const h = 0.45 + rand() * 0.38;
    const d = 0.65 + rand() * 0.45;

    boxes.push({
      cx: x + ox,
      cy: h * 0.5,
      cz: z + oz,
      sx: w,
      sy: h,
      sz: d,
      color,
      rotationY: rotY + rand() * 0.6,
      swayWeight: 0.75,
      phase: basePhase + i * 0.4,
      isTrunk: false,
    });
  }

  return boxes;
}
