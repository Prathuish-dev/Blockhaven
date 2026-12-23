import { type DoorState } from "./door.js";
import { type LayoutBox, type WorldLayout, createLayoutBox } from "./layout.js";

const HOUSE_CENTER_X = 0;
const HOUSE_CENTER_Z = -8;
const HOUSE_WIDTH = 8.0;
const HOUSE_DEPTH = 8.0;
const WALL_THICKNESS = 0.3;
const WALL_HEIGHT = 3.0;
const DOOR_WIDTH = 1.2;
const DOOR_HEIGHT = 2.2;
const DOOR_THICKNESS = 0.12;
const ROOF_THICKNESS = 0.25;
const ROOF_OVERHANG = 0.15;
const FLOOR_THICKNESS = 0.03;

const WALL_COLOR: readonly [number, number, number] = [0.78, 0.72, 0.62];
const FLOOR_COLOR: readonly [number, number, number] = [0.58, 0.42, 0.28];
const ROOF_COLOR: readonly [number, number, number] = [0.54, 0.28, 0.22];
const DOOR_COLOR: readonly [number, number, number] = [0.42, 0.26, 0.14];

export function buildHouseLayout(): WorldLayout {
  const halfW = HOUSE_WIDTH * 0.5;
  const halfD = HOUSE_DEPTH * 0.5;
  const halfDoorW = DOOR_WIDTH * 0.5;

  const frontZ = HOUSE_CENTER_Z + halfD - WALL_THICKNESS * 0.5;
  const backZ = HOUSE_CENTER_Z - halfD + WALL_THICKNESS * 0.5;
  const leftX = HOUSE_CENTER_X - halfW + WALL_THICKNESS * 0.5;
  const rightX = HOUSE_CENTER_X + halfW - WALL_THICKNESS * 0.5;

  const innerWidth = HOUSE_WIDTH - WALL_THICKNESS * 2;
  const innerDepth = HOUSE_DEPTH - WALL_THICKNESS * 2;
  const sideWallWidth = (HOUSE_WIDTH - DOOR_WIDTH) * 0.5;
  const lintelHeight = WALL_HEIGHT - DOOR_HEIGHT;

  const boxes: LayoutBox[] = [
    // Back wall (-Z)
    createLayoutBox(
      "wall-back",
      HOUSE_CENTER_X,
      WALL_HEIGHT * 0.5,
      backZ,
      HOUSE_WIDTH,
      WALL_HEIGHT,
      WALL_THICKNESS,
      WALL_COLOR,
      true,
      "wall",
    ),
    // Left wall (-X)
    createLayoutBox(
      "wall-left",
      leftX,
      WALL_HEIGHT * 0.5,
      HOUSE_CENTER_Z,
      WALL_THICKNESS,
      WALL_HEIGHT,
      innerDepth,
      WALL_COLOR,
      true,
      "wall",
    ),
    // Right wall (+X)
    createLayoutBox(
      "wall-right",
      rightX,
      WALL_HEIGHT * 0.5,
      HOUSE_CENTER_Z,
      WALL_THICKNESS,
      WALL_HEIGHT,
      innerDepth,
      WALL_COLOR,
      true,
      "wall",
    ),
    // Front wall left section (+Z)
    createLayoutBox(
      "wall-front-left",
      HOUSE_CENTER_X - halfDoorW - sideWallWidth * 0.5,
      WALL_HEIGHT * 0.5,
      frontZ,
      sideWallWidth,
      WALL_HEIGHT,
      WALL_THICKNESS,
      WALL_COLOR,
      true,
      "wall",
    ),
    // Front wall right section (+Z)
    createLayoutBox(
      "wall-front-right",
      HOUSE_CENTER_X + halfDoorW + sideWallWidth * 0.5,
      WALL_HEIGHT * 0.5,
      frontZ,
      sideWallWidth,
      WALL_HEIGHT,
      WALL_THICKNESS,
      WALL_COLOR,
      true,
      "wall",
    ),
    // Solid lintel above doorway
    createLayoutBox(
      "wall-front-lintel",
      HOUSE_CENTER_X,
      DOOR_HEIGHT + lintelHeight * 0.5,
      frontZ,
      DOOR_WIDTH,
      lintelHeight,
      WALL_THICKNESS,
      WALL_COLOR,
      true,
      "wall",
    ),
    // Solid walkable floor slab slightly above ground (crossed via step-up)
    createLayoutBox(
      "house-floor",
      HOUSE_CENTER_X,
      0.005 + FLOOR_THICKNESS * 0.5,
      HOUSE_CENTER_Z,
      innerWidth,
      FLOOR_THICKNESS,
      innerDepth,
      FLOOR_COLOR,
      true,
      "floor",
    ),
    // Flat roof
    createLayoutBox(
      "house-roof",
      HOUSE_CENTER_X,
      WALL_HEIGHT + ROOF_THICKNESS * 0.5,
      HOUSE_CENTER_Z,
      HOUSE_WIDTH + ROOF_OVERHANG * 2,
      ROOF_THICKNESS,
      HOUSE_DEPTH + ROOF_OVERHANG * 2,
      ROOF_COLOR,
      true,
      "roof",
    ),
  ];

  // Hinge sits at the left edge of the doorway; local door extends +X [0, width]
  // and -Z [-thickness, 0] so rotating +90 deg around +Y swings it strictly beside
  // the doorway without protruding into the opening.
  const hingeX = HOUSE_CENTER_X - halfDoorW;
  const hingeZ = HOUSE_CENTER_Z + halfD - WALL_THICKNESS + DOOR_THICKNESS;

  const frontDoor: DoorState = {
    id: "front-door",
    hingeX,
    hingeY: 0,
    hingeZ,
    width: DOOR_WIDTH,
    height: DOOR_HEIGHT,
    thickness: DOOR_THICKNESS,
    color: DOOR_COLOR,
    interactX: HOUSE_CENTER_X,
    interactZ: frontZ,
    interactRadius: 1.5,
    closedBox: {
      minX: hingeX,
      minY: 0,
      minZ: hingeZ - DOOR_THICKNESS,
      maxX: hingeX + DOOR_WIDTH,
      maxY: DOOR_HEIGHT,
      maxZ: hingeZ,
    },
    openBox: {
      minX: hingeX - DOOR_THICKNESS,
      minY: 0,
      minZ: hingeZ - DOOR_WIDTH,
      maxX: hingeX,
      maxY: DOOR_HEIGHT,
      maxZ: hingeZ,
    },
    status: "closed",
    progress: 0,
  };

  return {
    boxes,
    doors: [frontDoor],
    interiorBounds: {
      minX: HOUSE_CENTER_X - innerWidth * 0.5,
      minY: 0,
      minZ: HOUSE_CENTER_Z - innerDepth * 0.5,
      maxX: HOUSE_CENTER_X + innerWidth * 0.5,
      maxY: WALL_HEIGHT,
      maxZ: HOUSE_CENTER_Z + innerDepth * 0.5,
    },
  };
}
