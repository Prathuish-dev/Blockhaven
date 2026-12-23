import { type Vec3 } from "./math.js";
import { createProgram } from "./shader.js";

// Shared sky horizon color (sRGB); renderer distance fog matches this exactly.
export const SKY_HORIZON_COLOR: Vec3 = [0.76, 0.85, 0.95];
export const SKY_ZENITH_COLOR: Vec3 = [0.24, 0.5, 0.86];
export const SKY_GROUND_COLOR: Vec3 = [0.46, 0.44, 0.38];

const SKY_VERTEX_SHADER = `#version 300 es
out vec2 vNdc;

void main() {
  // Fullscreen triangle from gl_VertexID (no vertex buffer needed).
  vec2 pos = vec2(
    gl_VertexID == 1 ? 3.0 : -1.0,
    gl_VertexID == 2 ? 3.0 : -1.0
  );
  vNdc = pos;
  gl_Position = vec4(pos, 1.0, 1.0);
}
`;

const SKY_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 vNdc;

uniform vec3 uCameraRight;
uniform vec3 uCameraUp;
uniform vec3 uCameraForward;
uniform float uTanHalfFov;
uniform float uAspect;
uniform vec3 uSunDirection;
uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform vec3 uGroundColor;

out vec4 fragColor;

vec3 srgbToLinear(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(2.2));
}

vec3 toneMapACES(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec3 dir = normalize(
    uCameraForward +
    uCameraRight * (vNdc.x * uAspect * uTanHalfFov) +
    uCameraUp * (vNdc.y * uTanHalfFov)
  );

  vec3 zenith = srgbToLinear(uZenithColor);
  vec3 horizon = srgbToLinear(uHorizonColor);
  vec3 ground = srgbToLinear(uGroundColor);

  vec3 skyColor;
  if (dir.y >= 0.0) {
    float t = pow(dir.y, 0.55);
    skyColor = mix(horizon, zenith, t);
  } else {
    float t = clamp(-dir.y * 4.0, 0.0, 1.0);
    skyColor = mix(horizon, ground, t);
  }

  // Sun disc + subtle halo
  vec3 sunDir = normalize(uSunDirection);
  float sunCos = max(dot(dir, sunDir), 0.0);
  float halo = pow(sunCos, 64.0) * 0.45;
  float disc = smoothstep(0.9985, 0.9993, sunCos);
  skyColor += vec3(1.0, 0.92, 0.75) * halo + vec3(3.0, 2.7, 2.1) * disc;

  vec3 mapped = toneMapACES(skyColor);
  vec3 srgb = pow(mapped, vec3(1.0 / 2.2));
  fragColor = vec4(srgb, 1.0);
}
`;

export class Sky {
  private readonly program: WebGLProgram;
  private readonly rightLoc: WebGLUniformLocation;
  private readonly upLoc: WebGLUniformLocation;
  private readonly forwardLoc: WebGLUniformLocation;
  private readonly tanHalfFovLoc: WebGLUniformLocation;
  private readonly aspectLoc: WebGLUniformLocation;

  constructor(gl: WebGL2RenderingContext, sunDirection: Vec3) {
    this.program = createProgram(gl, SKY_VERTEX_SHADER, SKY_FRAGMENT_SHADER);

    const rightLoc = gl.getUniformLocation(this.program, "uCameraRight");
    const upLoc = gl.getUniformLocation(this.program, "uCameraUp");
    const forwardLoc = gl.getUniformLocation(this.program, "uCameraForward");
    const tanHalfFovLoc = gl.getUniformLocation(this.program, "uTanHalfFov");
    const aspectLoc = gl.getUniformLocation(this.program, "uAspect");
    const sunDirLoc = gl.getUniformLocation(this.program, "uSunDirection");
    const zenithLoc = gl.getUniformLocation(this.program, "uZenithColor");
    const horizonLoc = gl.getUniformLocation(this.program, "uHorizonColor");
    const groundLoc = gl.getUniformLocation(this.program, "uGroundColor");

    if (
      rightLoc === null ||
      upLoc === null ||
      forwardLoc === null ||
      tanHalfFovLoc === null ||
      aspectLoc === null ||
      sunDirLoc === null ||
      zenithLoc === null ||
      horizonLoc === null ||
      groundLoc === null
    ) {
      throw new Error("Failed to locate sky shader uniforms.");
    }

    this.rightLoc = rightLoc;
    this.upLoc = upLoc;
    this.forwardLoc = forwardLoc;
    this.tanHalfFovLoc = tanHalfFovLoc;
    this.aspectLoc = aspectLoc;

    gl.useProgram(this.program);
    gl.uniform3f(sunDirLoc, sunDirection[0], sunDirection[1], sunDirection[2]);
    gl.uniform3f(zenithLoc, SKY_ZENITH_COLOR[0], SKY_ZENITH_COLOR[1], SKY_ZENITH_COLOR[2]);
    gl.uniform3f(horizonLoc, SKY_HORIZON_COLOR[0], SKY_HORIZON_COLOR[1], SKY_HORIZON_COLOR[2]);
    gl.uniform3f(groundLoc, SKY_GROUND_COLOR[0], SKY_GROUND_COLOR[1], SKY_GROUND_COLOR[2]);
  }

  draw(
    gl: WebGL2RenderingContext,
    cameraRight: Vec3,
    cameraUp: Vec3,
    cameraForward: Vec3,
    tanHalfFov: number,
    aspect: number,
  ): void {
    gl.depthMask(false);
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(this.program);
    gl.uniform3f(this.rightLoc, cameraRight[0], cameraRight[1], cameraRight[2]);
    gl.uniform3f(this.upLoc, cameraUp[0], cameraUp[1], cameraUp[2]);
    gl.uniform3f(this.forwardLoc, cameraForward[0], cameraForward[1], cameraForward[2]);
    gl.uniform1f(this.tanHalfFovLoc, tanHalfFov);
    gl.uniform1f(this.aspectLoc, aspect);

    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
  }
}
