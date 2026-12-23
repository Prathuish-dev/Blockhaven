// Column-major 4x4 matrices matching WebGL (element at column c, row r is m[c * 4 + r]).
// Right-handed coordinate system: +X right, +Y up, +Z toward the viewer; angles in radians.
// Column-vector multiplication: multiply(a, b) applies b first, then a.

export type Vec3 = readonly [number, number, number];
export type Mat4 = Float32Array;

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len === 0) {
    return [0, 0, 0];
  }
  return [v[0] / len, v[1] / len, v[2] / len];
}

export function setIdentity(out: Mat4): Mat4 {
  out.fill(0);
  out[0] = 1;
  out[5] = 1;
  out[10] = 1;
  out[15] = 1;
  return out;
}

export function identity(): Mat4 {
  return setIdentity(new Float32Array(16));
}

export function multiplyInto(out: Mat4, a: Mat4, b: Mat4): Mat4 {
  for (let col = 0; col < 4; col += 1) {
    const b0 = b[col * 4];
    const b1 = b[col * 4 + 1];
    const b2 = b[col * 4 + 2];
    const b3 = b[col * 4 + 3];
    for (let row = 0; row < 4; row += 1) {
      out[col * 4 + row] =
        a[row] * b0 +
        a[4 + row] * b1 +
        a[8 + row] * b2 +
        a[12 + row] * b3;
    }
  }
  return out;
}

export function multiply(a: Mat4, b: Mat4): Mat4 {
  return multiplyInto(new Float32Array(16), a, b);
}

export function perspectiveInto(
  out: Mat4,
  fovRadians: number,
  aspect: number,
  near: number,
  far: number,
): Mat4 {
  out.fill(0);
  const f = 1 / Math.tan(fovRadians / 2);
  const invRange = 1 / (near - far);

  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * invRange;
  out[11] = -1;
  out[14] = 2 * far * near * invRange;
  return out;
}

export function perspective(
  fovRadians: number,
  aspect: number,
  near: number,
  far: number,
): Mat4 {
  return perspectiveInto(new Float32Array(16), fovRadians, aspect, near, far);
}

export function orthoInto(
  out: Mat4,
  left: number,
  right: number,
  bottom: number,
  top: number,
  near: number,
  far: number,
): Mat4 {
  out.fill(0);
  const lr = 1 / (left - right);
  const bt = 1 / (bottom - top);
  const nf = 1 / (near - far);

  out[0] = -2 * lr;
  out[5] = -2 * bt;
  out[10] = 2 * nf;
  out[12] = (left + right) * lr;
  out[13] = (top + bottom) * bt;
  out[14] = (far + near) * nf;
  out[15] = 1;
  return out;
}

export function lookAtInto(out: Mat4, eye: Vec3, target: Vec3, up: Vec3): Mat4 {
  const zAxis = normalize(subtract(eye, target));
  const xAxis = normalize(cross(up, zAxis));
  const yAxis = cross(zAxis, xAxis);

  out[0] = xAxis[0];
  out[1] = yAxis[0];
  out[2] = zAxis[0];
  out[3] = 0;
  out[4] = xAxis[1];
  out[5] = yAxis[1];
  out[6] = zAxis[1];
  out[7] = 0;
  out[8] = xAxis[2];
  out[9] = yAxis[2];
  out[10] = zAxis[2];
  out[11] = 0;
  out[12] = -dot(xAxis, eye);
  out[13] = -dot(yAxis, eye);
  out[14] = -dot(zAxis, eye);
  out[15] = 1;
  return out;
}

export function lookAt(eye: Vec3, target: Vec3, up: Vec3): Mat4 {
  return lookAtInto(new Float32Array(16), eye, target, up);
}

export function rotateXInto(out: Mat4, angleRadians: number): Mat4 {
  setIdentity(out);
  const c = Math.cos(angleRadians);
  const s = Math.sin(angleRadians);
  out[5] = c;
  out[6] = s;
  out[9] = -s;
  out[10] = c;
  return out;
}

export function rotateX(angleRadians: number): Mat4 {
  return rotateXInto(new Float32Array(16), angleRadians);
}

export function rotateYInto(out: Mat4, angleRadians: number): Mat4 {
  setIdentity(out);
  const c = Math.cos(angleRadians);
  const s = Math.sin(angleRadians);
  out[0] = c;
  out[2] = -s;
  out[8] = s;
  out[10] = c;
  return out;
}

export function rotateY(angleRadians: number): Mat4 {
  return rotateYInto(new Float32Array(16), angleRadians);
}

export function rotateZInto(out: Mat4, angleRadians: number): Mat4 {
  setIdentity(out);
  const c = Math.cos(angleRadians);
  const s = Math.sin(angleRadians);
  out[0] = c;
  out[1] = s;
  out[4] = -s;
  out[5] = c;
  return out;
}

export function translateInto(out: Mat4, tx: number, ty: number, tz: number): Mat4 {
  setIdentity(out);
  out[12] = tx;
  out[13] = ty;
  out[14] = tz;
  return out;
}

export function translate(tx: number, ty: number, tz: number): Mat4 {
  return translateInto(new Float32Array(16), tx, ty, tz);
}

export function scaleInto(out: Mat4, sx: number, sy: number, sz: number): Mat4 {
  setIdentity(out);
  out[0] = sx;
  out[5] = sy;
  out[10] = sz;
  return out;
}

export function scale(sx: number, sy: number, sz: number): Mat4 {
  return scaleInto(new Float32Array(16), sx, sy, sz);
}
