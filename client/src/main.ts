import { multiply, rotateX, rotateY } from "./core/math.js";
import { Renderer } from "./core/renderer.js";

function showError(message: string): void {
  const canvas = document.getElementById("viewport");
  if (canvas instanceof HTMLCanvasElement) {
    canvas.hidden = true;
  }

  const errorEl = document.getElementById("error");
  if (errorEl !== null) {
    errorEl.textContent = message;
    errorEl.hidden = false;
  } else {
    document.body.textContent = message;
  }
}

function start(): void {
  const canvas = document.getElementById("viewport");
  if (!(canvas instanceof HTMLCanvasElement)) {
    showError("Missing canvas element (#viewport).");
    return;
  }

  let renderer: Renderer;
  try {
    renderer = new Renderer(canvas);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to initialize WebGL2.";
    showError(message);
    return;
  }

  const resize = (): void => {
    const dpr = window.devicePixelRatio || 1;
    renderer.resize(window.innerWidth * dpr, window.innerHeight * dpr);
  };

  window.addEventListener("resize", resize);
  resize();

  let startTimeMs: number | null = null;

  const frame = (timestampMs: number): void => {
    if (startTimeMs === null) {
      startTimeMs = timestampMs;
    }

    const elapsedSeconds = (timestampMs - startTimeMs) * 0.001;
    const model = multiply(
      rotateY(elapsedSeconds * 0.9),
      rotateX(elapsedSeconds * 0.55),
    );

    renderer.draw(model);
    window.requestAnimationFrame(frame);
  };

  window.requestAnimationFrame(frame);
}

start();
