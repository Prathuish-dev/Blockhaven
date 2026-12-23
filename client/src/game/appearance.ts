// Plain-data character appearance (no WebGL types).

export type HairStyleId = "short" | "long" | "spiky";
export type AccessoryId = "none" | "backpack" | "cap";
export type FaceId = "neutral" | "smile" | "surprised";

export const HAIR_STYLES: readonly HairStyleId[] = ["short", "long", "spiky"];
export const ACCESSORIES: readonly AccessoryId[] = ["none", "backpack", "cap"];
export const FACE_IDS: readonly FaceId[] = ["neutral", "smile", "surprised"];

export interface AppearanceData {
  skinTone: string;
  hairStyle: HairStyleId;
  hairColor: string;
  shirtColor: string;
  pantsColor: string;
  shoeColor: string;
  accessory: AccessoryId;
  face: FaceId;
}

export const DEFAULT_APPEARANCE: AppearanceData = {
  skinTone: "#ebbf99",
  hairStyle: "short",
  hairColor: "#4a3222",
  shirtColor: "#388cd9",
  pantsColor: "#2f3d66",
  shoeColor: "#3b2c24",
  accessory: "backpack",
  face: "smile",
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function validHex(value: unknown, fallback: string): string {
  if (typeof value === "string" && HEX_COLOR_RE.test(value)) {
    return value.toLowerCase();
  }
  return fallback;
}

function validEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  if (typeof value === "string") {
    for (let i = 0; i < allowed.length; i += 1) {
      if (allowed[i] === value) {
        return allowed[i];
      }
    }
  }
  return fallback;
}

export function validateAppearance(raw: unknown): AppearanceData {
  if (typeof raw !== "object" || raw === null) {
    return { ...DEFAULT_APPEARANCE };
  }
  const obj = raw as Record<string, unknown>;
  return {
    skinTone: validHex(obj.skinTone, DEFAULT_APPEARANCE.skinTone),
    hairStyle: validEnum(obj.hairStyle, HAIR_STYLES, DEFAULT_APPEARANCE.hairStyle),
    hairColor: validHex(obj.hairColor, DEFAULT_APPEARANCE.hairColor),
    shirtColor: validHex(obj.shirtColor, DEFAULT_APPEARANCE.shirtColor),
    pantsColor: validHex(obj.pantsColor, DEFAULT_APPEARANCE.pantsColor),
    shoeColor: validHex(obj.shoeColor, DEFAULT_APPEARANCE.shoeColor),
    accessory: validEnum(obj.accessory, ACCESSORIES, DEFAULT_APPEARANCE.accessory),
    face: validEnum(obj.face, FACE_IDS, DEFAULT_APPEARANCE.face),
  };
}

export function serializeAppearance(appearance: AppearanceData): string {
  return JSON.stringify(validateAppearance(appearance));
}

export function deserializeAppearance(json: string): AppearanceData {
  try {
    const parsed: unknown = JSON.parse(json);
    return validateAppearance(parsed);
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

export function hexToRgb(hex: string): readonly [number, number, number] {
  const safe = HEX_COLOR_RE.test(hex) ? hex : "#ffffff";
  const r = parseInt(safe.slice(1, 3), 16) / 255;
  const g = parseInt(safe.slice(3, 5), 16) / 255;
  const b = parseInt(safe.slice(5, 7), 16) / 255;
  return [r, g, b];
}
