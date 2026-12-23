import { type AABB } from "./collision.js";

export type DoorStatus = "closed" | "opening" | "open" | "closing";

export interface DoorState {
  readonly id: string;
  readonly hingeX: number;
  readonly hingeY: number;
  readonly hingeZ: number;
  readonly width: number;
  readonly height: number;
  readonly thickness: number;
  readonly color: readonly [number, number, number];
  readonly interactX: number;
  readonly interactZ: number;
  readonly interactRadius: number;
  readonly closedBox: AABB;
  readonly openBox: AABB;
  status: DoorStatus;
  progress: number;
}

const DOOR_SWING_DURATION_SECONDS = 0.4;
const DOOR_OPEN_ANGLE_RADIANS = Math.PI * 0.5;

export function getDoorCollisionBox(door: DoorState): AABB {
  return door.status === "open" ? door.openBox : door.closedBox;
}

export function getDoorAngle(door: DoorState): number {
  return door.progress * DOOR_OPEN_ANGLE_RADIANS;
}

export function isPlayerInDoorRange(door: DoorState, px: number, pz: number): boolean {
  return Math.hypot(px - door.interactX, pz - door.interactZ) <= door.interactRadius;
}

export function getDoorPrompt(door: DoorState): string | null {
  if (door.status === "closed") {
    return "Press E to open";
  }
  if (door.status === "open") {
    return "Press E to close";
  }
  return null;
}

export function tryToggleDoor(door: DoorState): boolean {
  if (door.status === "closed") {
    door.status = "opening";
    return true;
  }
  if (door.status === "open") {
    door.status = "closing";
    return true;
  }
  return false;
}

export function updateDoor(door: DoorState, dt: number): void {
  const step = dt / DOOR_SWING_DURATION_SECONDS;

  if (door.status === "opening") {
    door.progress = Math.min(1, door.progress + step);
    if (door.progress >= 1) {
      door.status = "open";
    }
  } else if (door.status === "closing") {
    door.progress = Math.max(0, door.progress - step);
    if (door.progress <= 0) {
      door.status = "closed";
    }
  }
}
