// Plain-data hierarchical blocky character skeleton (~1.8 units tall, feet at y = 0).

export type JointName =
  | "root"
  | "hips"
  | "torso"
  | "neck"
  | "head"
  | "leftUpperArm"
  | "leftForearm"
  | "leftHand"
  | "rightUpperArm"
  | "rightForearm"
  | "rightHand"
  | "leftThigh"
  | "leftShin"
  | "leftFoot"
  | "rightThigh"
  | "rightShin"
  | "rightFoot";

export type JointMaterial = "none" | "skin" | "shirt" | "pants" | "shoe" | "face";

export interface JointBox {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly offsetZ: number;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly material: JointMaterial;
}

export interface JointDef {
  readonly name: JointName;
  readonly parent: JointName | null;
  readonly pivotX: number;
  readonly pivotY: number;
  readonly pivotZ: number;
  readonly box: JointBox | null;
}

// Standing rest pose: feet rest at y = 0, knees at y = 0.44, hips at y = 0.74,
// shoulders at y = 1.32, neck at y = 1.36, head top at y = 1.82.
export const RIG_JOINTS: readonly JointDef[] = [
  { name: "root", parent: null, pivotX: 0, pivotY: 0, pivotZ: 0, box: null },
  {
    name: "hips",
    parent: "root",
    pivotX: 0,
    pivotY: 0.74,
    pivotZ: 0,
    box: { offsetX: 0, offsetY: 0.04, offsetZ: 0, width: 0.46, height: 0.16, depth: 0.24, material: "pants" },
  },
  {
    name: "torso",
    parent: "hips",
    pivotX: 0,
    pivotY: 0.12,
    pivotZ: 0,
    box: { offsetX: 0, offsetY: 0.25, offsetZ: 0, width: 0.48, height: 0.5, depth: 0.26, material: "shirt" },
  },
  {
    name: "neck",
    parent: "torso",
    pivotX: 0,
    pivotY: 0.5,
    pivotZ: 0,
    box: { offsetX: 0, offsetY: 0.03, offsetZ: 0, width: 0.16, height: 0.08, depth: 0.16, material: "skin" },
  },
  {
    name: "head",
    parent: "neck",
    pivotX: 0,
    pivotY: 0.04,
    pivotZ: 0,
    box: { offsetX: 0, offsetY: 0.21, offsetZ: 0, width: 0.42, height: 0.42, depth: 0.42, material: "face" },
  },
  // Left arm (+X side)
  {
    name: "leftUpperArm",
    parent: "torso",
    pivotX: 0.32,
    pivotY: 0.44,
    pivotZ: 0,
    box: { offsetX: 0, offsetY: -0.14, offsetZ: 0, width: 0.16, height: 0.28, depth: 0.16, material: "shirt" },
  },
  {
    name: "leftForearm",
    parent: "leftUpperArm",
    pivotX: 0,
    pivotY: -0.28,
    pivotZ: 0,
    box: { offsetX: 0, offsetY: -0.13, offsetZ: 0, width: 0.14, height: 0.26, depth: 0.14, material: "skin" },
  },
  {
    name: "leftHand",
    parent: "leftForearm",
    pivotX: 0,
    pivotY: -0.26,
    pivotZ: 0,
    box: { offsetX: 0, offsetY: -0.05, offsetZ: 0, width: 0.14, height: 0.1, depth: 0.14, material: "skin" },
  },
  // Right arm (-X side)
  {
    name: "rightUpperArm",
    parent: "torso",
    pivotX: -0.32,
    pivotY: 0.44,
    pivotZ: 0,
    box: { offsetX: 0, offsetY: -0.14, offsetZ: 0, width: 0.16, height: 0.28, depth: 0.16, material: "shirt" },
  },
  {
    name: "rightForearm",
    parent: "rightUpperArm",
    pivotX: 0,
    pivotY: -0.28,
    pivotZ: 0,
    box: { offsetX: 0, offsetY: -0.13, offsetZ: 0, width: 0.14, height: 0.26, depth: 0.14, material: "skin" },
  },
  {
    name: "rightHand",
    parent: "rightForearm",
    pivotX: 0,
    pivotY: -0.26,
    pivotZ: 0,
    box: { offsetX: 0, offsetY: -0.05, offsetZ: 0, width: 0.14, height: 0.1, depth: 0.14, material: "skin" },
  },
  // Left leg (+X side)
  {
    name: "leftThigh",
    parent: "hips",
    pivotX: 0.12,
    pivotY: 0,
    pivotZ: 0,
    box: { offsetX: 0, offsetY: -0.15, offsetZ: 0, width: 0.2, height: 0.3, depth: 0.2, material: "pants" },
  },
  {
    name: "leftShin",
    parent: "leftThigh",
    pivotX: 0,
    pivotY: -0.3,
    pivotZ: 0,
    box: { offsetX: 0, offsetY: -0.15, offsetZ: 0, width: 0.18, height: 0.3, depth: 0.18, material: "pants" },
  },
  {
    name: "leftFoot",
    parent: "leftShin",
    pivotX: 0,
    pivotY: -0.3,
    pivotZ: 0,
    box: { offsetX: 0, offsetY: -0.07, offsetZ: 0.04, width: 0.19, height: 0.14, depth: 0.27, material: "shoe" },
  },
  // Right leg (-X side)
  {
    name: "rightThigh",
    parent: "hips",
    pivotX: -0.12,
    pivotY: 0,
    pivotZ: 0,
    box: { offsetX: 0, offsetY: -0.15, offsetZ: 0, width: 0.2, height: 0.3, depth: 0.2, material: "pants" },
  },
  {
    name: "rightShin",
    parent: "rightThigh",
    pivotX: 0,
    pivotY: -0.3,
    pivotZ: 0,
    box: { offsetX: 0, offsetY: -0.15, offsetZ: 0, width: 0.18, height: 0.3, depth: 0.18, material: "pants" },
  },
  {
    name: "rightFoot",
    parent: "rightShin",
    pivotX: 0,
    pivotY: -0.3,
    pivotZ: 0,
    box: { offsetX: 0, offsetY: -0.07, offsetZ: 0.04, width: 0.19, height: 0.14, depth: 0.27, material: "shoe" },
  },
];
