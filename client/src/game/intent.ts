export interface Intent {
  moveX: number; // Normalized world-space X direction (or 0)
  moveZ: number; // Normalized world-space Z direction (or 0)
  jumpPressed: boolean;
  jumpHeld: boolean;
  sprintHeld: boolean;
}

export function createIntent(): Intent {
  return {
    moveX: 0,
    moveZ: 0,
    jumpPressed: false,
    jumpHeld: false,
    sprintHeld: false,
  };
}

export function buildIntentFromInput(
  out: Intent,
  forwardInput: number,
  rightInput: number,
  cameraYaw: number,
  jumpPressed: boolean,
  jumpHeld: boolean,
  sprintHeld: boolean,
): Intent {
  const fwdX = -Math.sin(cameraYaw);
  const fwdZ = -Math.cos(cameraYaw);
  const rightX = Math.cos(cameraYaw);
  const rightZ = -Math.sin(cameraYaw);

  const rawX = fwdX * forwardInput + rightX * rightInput;
  const rawZ = fwdZ * forwardInput + rightZ * rightInput;
  const len = Math.hypot(rawX, rawZ);

  if (len > 0) {
    out.moveX = rawX / len;
    out.moveZ = rawZ / len;
  } else {
    out.moveX = 0;
    out.moveZ = 0;
  }

  out.jumpPressed = jumpPressed;
  out.jumpHeld = jumpHeld;
  out.sprintHeld = sprintHeld;
  return out;
}
