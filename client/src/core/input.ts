export class Input {
  private readonly heldKeys = new Set<string>();
  private readonly pressedKeys = new Set<string>();
  private readonly onKeyDown: (event: KeyboardEvent) => void;
  private readonly onKeyUp: (event: KeyboardEvent) => void;
  private readonly onBlur: () => void;

  constructor() {
    this.onKeyDown = (event: KeyboardEvent): void => {
      if (!event.repeat && !this.heldKeys.has(event.code)) {
        this.pressedKeys.add(event.code);
      }
      this.heldKeys.add(event.code);
    };

    this.onKeyUp = (event: KeyboardEvent): void => {
      this.heldKeys.delete(event.code);
    };

    this.onBlur = (): void => {
      this.heldKeys.clear();
      this.pressedKeys.clear();
    };

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
  }

  isHeld(code: string): boolean {
    return this.heldKeys.has(code);
  }

  consumePress(code: string): boolean {
    return this.pressedKeys.delete(code);
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    this.heldKeys.clear();
    this.pressedKeys.clear();
  }
}
