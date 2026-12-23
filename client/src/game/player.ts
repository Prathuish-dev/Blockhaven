import { type CharacterTextures } from "../core/charactertex.js";
import {
  type Mat4,
  type Vec3,
  multiplyInto,
  rotateXInto,
  rotateYInto,
  rotateZInto,
  scaleInto,
  translateInto,
} from "../core/math.js";
import { type Mesh } from "../core/mesh.js";
import { type Renderer } from "../core/renderer.js";
import { type Pose } from "./animation.js";
import { type AppearanceData, hexToRgb } from "./appearance.js";
import { type JointName, RIG_JOINTS } from "./rig.js";
import { type PlayerState } from "./state.js";

const CAP_VISOR_COLOR: Vec3 = [0.16, 0.18, 0.22];
const PACK_COLOR: Vec3 = [0.58, 0.36, 0.18];
const STRAP_COLOR: Vec3 = [0.28, 0.2, 0.14];

// Preallocated world matrices per joint + scratch buffers (zero per-frame allocations).
const jointWorld: Record<JointName, Mat4> = {
  root: new Float32Array(16),
  hips: new Float32Array(16),
  torso: new Float32Array(16),
  neck: new Float32Array(16),
  head: new Float32Array(16),
  leftUpperArm: new Float32Array(16),
  leftForearm: new Float32Array(16),
  leftHand: new Float32Array(16),
  rightUpperArm: new Float32Array(16),
  rightForearm: new Float32Array(16),
  rightHand: new Float32Array(16),
  leftThigh: new Float32Array(16),
  leftShin: new Float32Array(16),
  leftFoot: new Float32Array(16),
  rightThigh: new Float32Array(16),
  rightShin: new Float32Array(16),
  rightFoot: new Float32Array(16),
};

const tmpT: Mat4 = new Float32Array(16);
const tmpR: Mat4 = new Float32Array(16);
const tmpS: Mat4 = new Float32Array(16);
const tmpA: Mat4 = new Float32Array(16);
const tmpB: Mat4 = new Float32Array(16);
const tmpBox: Mat4 = new Float32Array(16);

function computeRigWorldMatrices(player: PlayerState, pose: Pose): void {
  for (let i = 0; i < RIG_JOINTS.length; i += 1) {
    const joint = RIG_JOINTS[i];
    const jp = pose[joint.name];

    if (joint.parent === null) {
      // Root placed at player world position with facing yaw
      translateInto(tmpT, player.x, player.y, player.z);
      rotateYInto(tmpR, player.yaw);
      multiplyInto(jointWorld[joint.name], tmpT, tmpR);
      continue;
    }

    // Pivot offset + animated joint offset
    translateInto(tmpT, joint.pivotX + jp.ox, joint.pivotY + jp.oy, joint.pivotZ);
    multiplyInto(tmpA, jointWorld[joint.parent], tmpT);

    // Local rotation Y -> X -> Z
    rotateYInto(tmpR, jp.ry);
    multiplyInto(tmpB, tmpA, tmpR);
    rotateXInto(tmpR, jp.rx);
    multiplyInto(tmpA, tmpB, tmpR);
    rotateZInto(tmpR, jp.rz);
    multiplyInto(jointWorld[joint.name], tmpA, tmpR);
  }
}

function boxOnJoint(
  jointName: JointName,
  ox: number, oy: number, oz: number,
  w: number, h: number, d: number,
): Mat4 {
  translateInto(tmpT, ox, oy, oz);
  multiplyInto(tmpA, jointWorld[jointName], tmpT);
  scaleInto(tmpS, w, h, d);
  multiplyInto(tmpBox, tmpA, tmpS);
  return tmpBox;
}

function drawHair(
  renderer: Renderer,
  cubeMesh: Mesh,
  whiteTex: WebGLTexture,
  appearance: AppearanceData,
  hairColor: Vec3,
  shadowOnly: boolean,
): void {
  const drawBox = (ox: number, oy: number, oz: number, w: number, h: number, d: number): void => {
    const m = boxOnJoint("head", ox, oy, oz, w, h, d);
    if (shadowOnly) {
      renderer.drawShadow(cubeMesh, m);
    } else {
      renderer.draw(cubeMesh, m, hairColor, whiteTex, 0);
    }
  };

  if (appearance.hairStyle === "short") {
    drawBox(0, 0.42, -0.01, 0.46, 0.1, 0.46); // Top cap
    drawBox(0, 0.25, -0.2, 0.45, 0.34, 0.08); // Back
    drawBox(0, 0.38, 0.2, 0.44, 0.08, 0.08); // Bangs
  } else if (appearance.hairStyle === "long") {
    drawBox(0, 0.42, -0.01, 0.46, 0.1, 0.46); // Top
    drawBox(0, 0.12, -0.21, 0.46, 0.58, 0.09); // Long back
    drawBox(0.21, 0.18, -0.02, 0.07, 0.44, 0.34); // Left side
    drawBox(-0.21, 0.18, -0.02, 0.07, 0.44, 0.34); // Right side
    drawBox(0, 0.37, 0.2, 0.44, 0.09, 0.08); // Bangs
  } else {
    // Spiky hair
    drawBox(0, 0.41, 0, 0.45, 0.09, 0.45);
    drawBox(0, 0.5, 0.06, 0.14, 0.16, 0.14);
    drawBox(-0.14, 0.49, -0.02, 0.12, 0.15, 0.14);
    drawBox(0.14, 0.49, -0.02, 0.12, 0.15, 0.14);
    drawBox(0, 0.47, -0.14, 0.18, 0.14, 0.14);
  }
}

function drawAccessory(
  renderer: Renderer,
  cubeMesh: Mesh,
  whiteTex: WebGLTexture,
  appearance: AppearanceData,
  shadowOnly: boolean,
): void {
  const drawBox = (
    joint: JointName,
    ox: number, oy: number, oz: number,
    w: number, h: number, d: number,
    color: Vec3,
  ): void => {
    const m = boxOnJoint(joint, ox, oy, oz, w, h, d);
    if (shadowOnly) {
      renderer.drawShadow(cubeMesh, m);
    } else {
      renderer.draw(cubeMesh, m, color, whiteTex, 0);
    }
  };

  if (appearance.accessory === "backpack") {
    drawBox("torso", 0, 0.26, -0.22, 0.38, 0.42, 0.18, PACK_COLOR);
    drawBox("torso", 0.14, 0.28, 0.14, 0.06, 0.46, 0.05, STRAP_COLOR);
    drawBox("torso", -0.14, 0.28, 0.14, 0.06, 0.46, 0.05, STRAP_COLOR);
  } else if (appearance.accessory === "cap") {
    drawBox("head", 0, 0.44, 0, 0.46, 0.14, 0.46, CAP_VISOR_COLOR);
    drawBox("head", 0, 0.38, 0.28, 0.44, 0.04, 0.22, CAP_VISOR_COLOR);
  }
}

export function drawPlayerShadow(
  renderer: Renderer,
  cubeMesh: Mesh,
  player: PlayerState,
  pose: Pose,
  appearance: AppearanceData,
): void {
  computeRigWorldMatrices(player, pose);
  for (let i = 0; i < RIG_JOINTS.length; i += 1) {
    const joint = RIG_JOINTS[i];
    if (joint.box === null) continue;
    const b = joint.box;
    renderer.drawShadow(cubeMesh, boxOnJoint(joint.name, b.offsetX, b.offsetY, b.offsetZ, b.width, b.height, b.depth));
  }
  const hairColor = hexToRgb(appearance.hairColor);
  drawHair(renderer, cubeMesh, renderer.textures.white, appearance, hairColor, true);
  drawAccessory(renderer, cubeMesh, renderer.textures.white, appearance, true);
}

export function drawPlayer(
  renderer: Renderer,
  cubeMesh: Mesh,
  charTextures: CharacterTextures,
  player: PlayerState,
  pose: Pose,
  appearance: AppearanceData,
  blinking: boolean,
): void {
  computeRigWorldMatrices(player, pose);

  const skin = hexToRgb(appearance.skinTone);
  const shirt = hexToRgb(appearance.shirtColor);
  const pants = hexToRgb(appearance.pantsColor);
  const shoe = hexToRgb(appearance.shoeColor);
  const hair = hexToRgb(appearance.hairColor);

  for (let i = 0; i < RIG_JOINTS.length; i += 1) {
    const joint = RIG_JOINTS[i];
    if (joint.box === null) continue;
    const b = joint.box;
    const model = boxOnJoint(joint.name, b.offsetX, b.offsetY, b.offsetZ, b.width, b.height, b.depth);

    if (b.material === "face") {
      const faceTex = blinking ? charTextures.faceBlink : charTextures.faceOpen;
      renderer.draw(cubeMesh, model, skin, faceTex, 0, true);
    } else if (b.material === "shirt") {
      renderer.draw(cubeMesh, model, shirt, charTextures.shirt, 0);
    } else if (b.material === "pants") {
      renderer.draw(cubeMesh, model, pants, charTextures.pants, 0);
    } else if (b.material === "shoe") {
      renderer.draw(cubeMesh, model, shoe, charTextures.shoe, 0);
    } else {
      renderer.draw(cubeMesh, model, skin, renderer.textures.white, 0);
    }
  }

  drawHair(renderer, cubeMesh, renderer.textures.white, appearance, hair, false);
  drawAccessory(renderer, cubeMesh, renderer.textures.white, appearance, false);
}
