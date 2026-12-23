import {
  ACCESSORIES,
  type AccessoryId,
  type AppearanceData,
  DEFAULT_APPEARANCE,
  FACE_IDS,
  type FaceId,
  HAIR_STYLES,
  type HairStyleId,
  deserializeAppearance,
  serializeAppearance,
} from "./appearance.js";

const STORAGE_KEY = "blockhaven_appearance_v1";

export function loadAppearance(): AppearanceData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      return { ...DEFAULT_APPEARANCE };
    }
    return deserializeAppearance(raw);
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

export function saveAppearance(appearance: AppearanceData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeAppearance(appearance));
  } catch {
    // Ignore storage quota or privacy errors gracefully.
  }
}

function makeRow(labelText: string, control: HTMLElement): HTMLDivElement {
  const row = document.createElement("div");
  row.className = "ap-row";
  const label = document.createElement("label");
  label.textContent = labelText;
  row.appendChild(label);
  row.appendChild(control);
  return row;
}

function makeColorInput(initial: string, onInput: (value: string) => void): HTMLInputElement {
  const input = document.createElement("input");
  input.type = "color";
  input.value = initial;
  input.addEventListener("input", () => onInput(input.value));
  return input;
}

function makeSelect<T extends string>(
  options: readonly T[],
  initial: T,
  onChange: (value: T) => void,
): HTMLSelectElement {
  const select = document.createElement("select");
  for (const opt of options) {
    const el = document.createElement("option");
    el.value = opt;
    el.textContent = opt;
    if (opt === initial) el.selected = true;
    select.appendChild(el);
  }
  select.addEventListener("change", () => onChange(select.value as T));
  return select;
}

export class AppearanceUI {
  private readonly panel: HTMLDivElement;
  private visible = false;

  constructor(
    container: HTMLElement,
    private readonly appearance: AppearanceData,
    private readonly onChange: (next: AppearanceData) => void,
  ) {
    this.panel = document.createElement("div");
    this.panel.id = "appearance-panel";
    this.panel.hidden = true;

    const title = document.createElement("h2");
    title.textContent = "Character (C)";
    this.panel.appendChild(title);

    const emit = (): void => {
      saveAppearance(this.appearance);
      this.onChange(this.appearance);
    };

    this.panel.appendChild(makeRow("Face", makeSelect<FaceId>(FACE_IDS, appearance.face, (v) => {
      this.appearance.face = v;
      emit();
    })));
    this.panel.appendChild(makeRow("Hair style", makeSelect<HairStyleId>(HAIR_STYLES, appearance.hairStyle, (v) => {
      this.appearance.hairStyle = v;
      emit();
    })));
    this.panel.appendChild(makeRow("Accessory", makeSelect<AccessoryId>(ACCESSORIES, appearance.accessory, (v) => {
      this.appearance.accessory = v;
      emit();
    })));
    this.panel.appendChild(makeRow("Skin", makeColorInput(appearance.skinTone, (v) => {
      this.appearance.skinTone = v;
      emit();
    })));
    this.panel.appendChild(makeRow("Hair color", makeColorInput(appearance.hairColor, (v) => {
      this.appearance.hairColor = v;
      emit();
    })));
    this.panel.appendChild(makeRow("Shirt", makeColorInput(appearance.shirtColor, (v) => {
      this.appearance.shirtColor = v;
      emit();
    })));
    this.panel.appendChild(makeRow("Pants", makeColorInput(appearance.pantsColor, (v) => {
      this.appearance.pantsColor = v;
      emit();
    })));
    this.panel.appendChild(makeRow("Shoes", makeColorInput(appearance.shoeColor, (v) => {
      this.appearance.shoeColor = v;
      emit();
    })));

    container.appendChild(this.panel);
  }

  toggle(): void {
    this.visible = !this.visible;
    this.panel.hidden = !this.visible;
  }
}
