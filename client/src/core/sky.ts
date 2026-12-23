import { type Vec3 } from "./math.js";
import { createProgram } from "./shader.js";

const SKY_VERTEX_SHADER = `#version 300 es
out vec2 vNdc;

void main() {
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
uniform vec3 uMoonDirection;
uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform vec3 uGroundColor;
uniform float uStarVisibility;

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

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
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

  // Stars (fade in at night, above horizon only)
  if (uStarVisibility > 0.01 && dir.y > 0.02) {
    vec3 cell = floor(dir * 160.0);
    float starRand = hash31(cell);
    if (starRand > 0.994) {
      float brightness = (starRand - 0.994) / 0.006;
      float horizonFade = smoothstep(0.02, 0.25, dir.y);
      skyColor += vec3(0.88, 0.92, 1.0) * brightness * uStarVisibility * horizonFade * 1.4;
    }
  }

  // Sun disc + warm halo
  vec3 sunDir = normalize(uSunDirection);
  if (sunDir.y > -0.15) {
    float sunVis = smoothstep(-0.15, 0.05, sunDir.y);
    float sunCos = max(dot(dir, sunDir), 0.0);
    float sunHalo = pow(sunCos, 64.0) * 0.45 * sunVis;
    float sunDisc = smoothstep(0.9985, 0.9993, sunCos) * sunVis;
    skyColor += vec3(1.0, 0.92, 0.72) * sunHalo + vec3(3.2, 2.7, 2.0) * sunDisc;
  }

  // Moon disc + cool halo (opposite the sun)
  vec3 moonDir = normalize(uMoonDirection);
  if (moonDir.y > -0.15) {
    float moonVis = smoothstep(-0.15, 0.05, moonDir.y);
    float moonCos = max(dot(dir, moonDir), 0.0);
    float moonHalo = pow(moonCos, 96.0) * 0.2 * moonVis;
    float moonDisc = smoothstep(0.9988, 0.9994, moonCos) * moonVis;
    skyColor += vec3(0.6, 0.74, 1.0) * moonHalo + vec3(1.6, 1.75, 2.1) * moonDisc;
  }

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
  private readonly sunDirLoc: WebGLUniformLocation;
  private readonly moonDirLoc: WebGLUniformLocation;
  private readonly zenithLoc: WebGLUniformLocation;
  private readonly horizonLoc: WebGLUniformLocation;
  private readonly groundLoc: WebGLUniformLocation;
  private readonly starVisLoc: WebGLUniformLocation;

  constructor(gl: WebGL2RenderingContext) {
    this.program = createProgram(gl, SKY_VERTEX_SHADER, SKY_FRAGMENT_SHADER);

    const rightLoc = gl.getUniformLocation(this.program, "uCameraRight");
    const upLoc = gl.getUniformLocation(this.program, "uCameraUp");
    const forwardLoc = gl.getUniformLocation(this.program, "uCameraForward");
    const tanHalfFovLoc = gl.getUniformLocation(this.program, "uTanHalfFov");
    const aspectLoc = gl.getUniformLocation(this.program, "uAspect");
    const sunDirLoc = gl.getUniformLocation(this.program, "uSunDirection");
    const moonDirLoc = gl.getUniformLocation(this.program, "uMoonDirection");
    const zenithLoc = gl.getUniformLocation(this.program, "uZenithColor");
    const horizonLoc = gl.getUniformLocation(this.program, "uHorizonColor");
    const groundLoc = gl.getUniformLocation(this.program, "uGroundColor");
    const starVisLoc = gl.getUniformLocation(this.program, "uStarVisibility");

    if (
      rightLoc === null ||
      upLoc === null ||
      forwardLoc === null ||
      tanHalfFovLoc === null ||
      aspectLoc === null ||
      sunDirLoc === null ||
      moonDirLoc === null ||
      zenithLoc === null ||
      horizonLoc === null ||
      groundLoc === null ||
      starVisLoc === null
    ) {
      throw new Error("Failed to locate sky shader uniforms.");
    }

    this.rightLoc = rightLoc;
    this.upLoc = upLoc;
    this.forwardLoc = forwardLoc;
    this.tanHalfFovLoc = tanHalfFovLoc;
    this.aspectLoc = aspectLoc;
    this.sunDirLoc = sunDirLoc;
    this.moonDirLoc = moonDirLoc;
    this.zenithLoc = zenithLoc;
    this.horizonLoc = horizonLoc;
    this.groundLoc = groundLoc;
    this.starVisLoc = starVisLoc;
  }

  draw(
    gl: WebGL2RenderingContext,
    cameraRight: Vec3,
    cameraUp: Vec3,
    cameraForward: Vec3,
    tanHalfFov: number,
    aspect: number,
    sunDir: Vec3,
    moonDir: Vec3,
    zenithColor: Vec3,
    horizonColor: Vec3,
    groundColor: Vec3,
    starVisibility: number,
  ): void {
    gl.depthMask(false);
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(this.program);
    gl.uniform3f(this.rightLoc, cameraRight[0], cameraRight[1], cameraRight[2]);
    gl.uniform3f(this.upLoc, cameraUp[0], cameraUp[1], cameraUp[2]);
    gl.uniform3f(this.forwardLoc, cameraForward[0], cameraForward[1], cameraForward[2]);
    gl.uniform1f(this.tanHalfFovLoc, tanHalfFov);
    gl.uniform1f(this.aspectLoc, aspect);
    gl.uniform3f(this.sunDirLoc, sunDir[0], sunDir[1], sunDir[2]);
    gl.uniform3f(this.moonDirLoc, moonDir[0], moonDir[1], moonDir[2]);
    gl.uniform3f(this.zenithLoc, zenithColor[0], zenithColor[1], zenithColor[2]);
    gl.uniform3f(this.horizonLoc, horizonColor[0], horizonColor[1], horizonColor[2]);
    gl.uniform3f(this.groundLoc, groundColor[0], groundColor[1], groundColor[2]);
    gl.uniform1f(this.starVisLoc, starVisibility);

    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
  }
}
