const FIXED_DT_SECONDS = 1 / 60;
const MAX_FRAME_DT_SECONDS = 0.25;
const MAX_STEPS_PER_FRAME = 5;

export class GameLoop {
  private rafId: number | null = null;
  private lastTimeMs: number | null = null;
  private accumulatorSeconds = 0;

  constructor(
    private readonly update: (fixedDtSeconds: number) => void,
    private readonly render: () => void,
  ) {}

  start(): void {
    if (this.rafId !== null) {
      return;
    }

    const tick = (timestampMs: number): void => {
      if (this.lastTimeMs === null) {
        this.lastTimeMs = timestampMs;
      }

      const rawDtSeconds = (timestampMs - this.lastTimeMs) * 0.001;
      this.lastTimeMs = timestampMs;
      const clampedDtSeconds = Math.max(0, Math.min(rawDtSeconds, MAX_FRAME_DT_SECONDS));

      this.accumulatorSeconds += clampedDtSeconds;

      let steps = 0;
      while (this.accumulatorSeconds >= FIXED_DT_SECONDS && steps < MAX_STEPS_PER_FRAME) {
        this.update(FIXED_DT_SECONDS);
        this.accumulatorSeconds -= FIXED_DT_SECONDS;
        steps += 1;
      }

      if (steps === MAX_STEPS_PER_FRAME && this.accumulatorSeconds >= FIXED_DT_SECONDS) {
        this.accumulatorSeconds = 0;
      }

      this.render();
      this.rafId = window.requestAnimationFrame(tick);
    };

    this.rafId = window.requestAnimationFrame(tick);
  }

  stop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.lastTimeMs = null;
    this.accumulatorSeconds = 0;
  }
}
