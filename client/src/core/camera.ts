import { type Mat4, type Vec3, lookAt, multiply, perspective } from "./math.js";

const FOV_RADIANS = (60 * Math.PI) / 180;
const NEAR_PLANE = 0.1;
const FAR_PLANE = 150;
const MIN_PITCH = 0.1;
const MAX_PITCH = 1.4;
const MIN_DISTANCE = 3.0;
const MAX_DISTANCE = 18.0;
const ROTATE_SENSITIVITY = 0.006;
const ZOOM_SENSITIVITY = 0.008;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export class OrbitCamera {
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

  getForwardXZ(): readonly [number, number] {
    return [-Math.sin(this.yaw), -Math.cos(this.yaw)];
  }

  getRightXZ(): readonly [number, number] {
    return [Math.cos(this.yaw), -Math.sin(this.yaw)];
  }

  getViewMatrix(target: Vec3): Mat4 {
    const cosPitch = Math.cos(this.pitch);
    const eye: Vec3 = [
      target[0] + Math.sin(this.yaw) * cosPitch * this.distance,
      target[1] + Math.sin(this.pitch) * this.distance,
      target[2] + Math.cos(this.yaw) * cosPitch * this.distance,
    ];
    return lookAt(eye, target, [0, 1, 0]);
  }

  getProjectionMatrix(aspect: number): Mat4 {
    return perspective(FOV_RADIANS, aspect, NEAR_PLANE, FAR_PLANE);
  }

  getViewProjectionMatrix(target: Vec3, aspect: number): Mat4 {
    return multiply(this.getProjectionMatrix(aspect), this.getViewMatrix(target));
  }

  dispose(): void {
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerUp);
    this.canvas.removeEventListener("wheel", this.onWheel);
  }
}
