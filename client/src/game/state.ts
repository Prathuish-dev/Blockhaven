export interface PlayerState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  walkPhase: number;
  swingAmount: number;
}

export interface GameState {
  readonly player: PlayerState;
}

export function createInitialState(): GameState {
  return {
    player: {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      walkPhase: 0,
      swingAmount: 0,
    },
  };
}
