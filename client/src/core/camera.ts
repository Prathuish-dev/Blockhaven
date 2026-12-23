import { type AABB, castRay } from "../game/collision.js";
import { type Mat4, type Vec3, lookAtInto, multiplyInto, perspectiveInto } from "./math.js";

const FOV_RADIANS = (60 * Math.PI) / 180;
const TAN_HALF_FOV = Math.tan(FOV_RADIANS * 0.5);
const NEAR_PLANE = 0.1;
const FAR_PLANE = 150;
const MIN_PITCH = 0.1;
const MAX_PITCH = 1.4;
const MIN_DISTANCE = 3.0;
const MAX_DISTANCE = 18.0;
const CAMERA_WALL_MARGIN = 0.25;
const MIN_COLLIDED_DISTANCE = 0.4;
const ROTATE_SENSITIVITY = 0.006;
const ZOOM_SENSITIVITY = 0.008;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export class OrbitCamera {
  readonly tanHalfFov = TAN_HALF_FOV;
  readonly eye: [number, number, number] = [0, 0, 0];
  readonly forward: [number, number, number] = [0, 0, -1];
  readonly right: [number, number, number] = [1, 0, 0];
  readonly up: [number, number, number] = [0, 1, 0];
  readonly viewProjection: Mat4 = new Float32Array(16);

  private readonly view: Mat4 = new Float32Array(16);
  private readonly projection: Mat4 = new Float32Array(16);
  private readonly worldUp: Vec3 = [0, 1, 0];

  private yaw = 0;
  private pitch = 0.42;
  private distance = 7.0;
  private dragging = false;
  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private readonly onPointerDown: (event: PointerEvent) => void;
  private readonly onPointerMove: (event: PointerEvent) => void;
  private readonly onPointerUp: (event: PointerEvent) => void;
  private readonly onWheel: (event: WheelEvent) => void;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.onPointerDown = (event: PointerEvent): void => {
      if (event.button !== 0) {
        return;
      }
      this.dragging = true;
      this.activePointerId = event.pointerId;
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
      this.canvas.setPointerCapture(event.pointerId);
    };

    this.onPointerMove = (event: PointerEvent): void => {
      if (!this.dragging || event.pointerId !== this.activePointerId) {
        return;
      }
      const dx = event.clientX - this.lastPointerX;
      const dy = event.clientY - this.lastPointerY;
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;

      this.yaw -= dx * ROTATE_SENSITIVITY;
      this.pitch = clamp(this.pitch + dy * ROTATE_SENSITIVITY, MIN_PITCH, MAX_PITCH);
    };

    this.onPointerUp = (event: PointerEvent): void => {
      if (event.pointerId !== this.activePointerId) {
        return;
      }
      this.dragging = false;
      this.activePointerId = null;
      if (this.canvas.hasPointerCapture(event.pointerId)) {
        this.canvas.releasePointerCapture(event.pointerId);
      }
    };

    this.onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      this.distance = clamp(
        this.distance + event.deltaY * ZOOM_SENSITIVITY,
        MIN_DISTANCE,
        MAX_DISTANCE,
      );
    };

    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    this.canvas.addEventListener("pointermove", this.onPointerMove);
    this.canvas.addEventListener("pointerup", this.onPointerUp);
    this.canvas.addEventListener("pointercancel", this.onPointerUp);
    this.canvas.addEventListener("wheel", this.onWheel, { passive: false });
  }

  getYaw(): number {
    return this.yaw;
  }

  getForwardXZ(): readonly [number, number] {
    return [-Math.sin(this.yaw), -Math.cos(this.yaw)];
  }

  getRightXZ(): readonly [number, number] {
    return [Math.cos(this.yaw), -Math.sin(this.yaw)];
  }

  update(target: Vec3, aspect: number, occluders: readonly AABB[]): void {
    const cosPitch = Math.cos(this.pitch);
    const dirX = Math.sin(this.yaw) * cosPitch;
    const dirY = Math.sin(this.pitch);
    const dirZ = Math.cos(this.yaw) * cosPitch;

    let effectiveDistance = this.distance;
    if (occluders.length > 0) {
      const hitDistance = castRay(
        target[0],
        target[1],
        target[2],
        dirX,
        dirY,
        dirZ,
        this.distance,
        occluders,
      );
      if (hitDistance !== null) {
        effectiveDistance = Math.max(MIN_COLLIDED_DISTANCE, hitDistance - CAMERA_WALL_MARGIN);
      }
    }

    this.eye[0] = target[0] + dirX * effectiveDistance;
    this.eye[1] = target[1] + dirY * effectiveDistance;
    this.eye[2] = target[2] + dirZ * effectiveDistance;

    lookAtInto(this.view, this.eye, target, this.worldUp);
    perspectiveInto(this.projection, FOV_RADIANS, aspect, NEAR_PLANE, FAR_PLANE);
    multiplyInto(this.viewProjection, this.projection, this.view);

    // Extract orthonormal camera basis from view matrix rows (no allocations).
    this.right[0] = this.view[0];
    this.right[1] = this.view[4];
    this.right[2] = this.view[8];

    this.up[0] = this.view[1];
    this.up[1] = this.view[5];
    this.up[2] = this.view[9];

    this.forward[0] = -this.view[2];
    this.forward[1] = -this.view[6];
    this.forward[2] = -this.view[10];
  }

  dispose(): void {
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerUp);
    this.canvas.removeEventListener("wheel", this.onWheel);
  }
}
