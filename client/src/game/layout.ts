import { type AABB, boxFromCenterSize } from "./collision.js";
import { type DoorState } from "./door.js";

export type BoxRole = "wall" | "floor" | "roof";

export interface LayoutBox {
  readonly id: string;
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly color: readonly [number, number, number];
  readonly solid: boolean;
  readonly role: BoxRole;
  readonly bounds: AABB;
}

export interface WorldLayout {
  readonly boxes: readonly LayoutBox[];
  readonly doors: readonly DoorState[];
  readonly interiorBounds: AABB;
}

export function createLayoutBox(
  id: string,
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  color: readonly [number, number, number],
  solid: boolean,
  role: BoxRole,
): LayoutBox {
  return {
    id,
    cx,
    cy,
    cz,
    sx,
    sy,
    sz,
    color,
    solid,
    role,
    bounds: boxFromCenterSize(cx, cy, cz, sx, sy, sz),
  };
}
