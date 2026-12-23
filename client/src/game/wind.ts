export interface WindState {
  dirX: number;
  dirZ: number;
  strength: number;
  phase: number;
}

export function createWindState(): WindState {
  return {
    dirX: 1,
    dirZ: 0,
    strength: 0.4,
    phase: 0,
  };
}

export function updateWind(wind: WindState, elapsedSeconds: number): void {
  // Deterministic slow direction shift + gentle gusts
  const angle =
    Math.sin(elapsedSeconds * 0.035) * 0.9 +
    Math.sin(elapsedSeconds * 0.013 + 1.4) * 0.6;
  wind.dirX = Math.cos(angle);
  wind.dirZ = Math.sin(angle);

  const base = 0.32;
  const wave = 0.16 * Math.sin(elapsedSeconds * 0.22);
  const gust = 0.26 * Math.pow(Math.max(0, Math.sin(elapsedSeconds * 0.11 + 0.7)), 3);
  wind.strength = Math.max(0.12, base + wave + gust);
  wind.phase = elapsedSeconds;
}
