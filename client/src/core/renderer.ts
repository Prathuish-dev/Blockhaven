import { FOG_END, FOG_START, SHADOW_MAP_SIZE, WORLD_SEED } from "../game/environment.js";
import { type DayCycleState } from "../game/time.js";
import { type WindState } from "../game/wind.js";
import { type Mat4, type Vec3 } from "./math.js";
import { type Mesh } from "./mesh.js";
import { createProgram } from "./shader.js";
import { ShadowMap } from "./shadow.js";
import { Sky } from "./sky.js";
import { type TextureSet, createTextures } from "./textures.js";

const VERTEX_SHADER_SOURCE = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aInstCol0;
layout(location = 4) in vec4 aInstCol1;
layout(location = 5) in vec4 aInstCol2;
layout(location = 6) in vec4 aInstCol3;
layout(location = 7) in vec3 aInstColor;
layout(location = 8) in vec2 aInstSway; // x = swayWeight, y = phase

uniform mat4 uModel;
uniform mat4 uViewProjection;
uniform mat4 uLightSpaceMatrix;
uniform float uUseInstancing;
uniform vec2 uWindDir;
uniform float uWindStrength;
uniform float uWindPhase;

out vec3 vWorldPos;
out vec3 vWorldNormal;
out vec3 vLocalNormal;
out vec2 vUv;
out vec3 vInstanceColor;
out vec4 vLightSpacePos;

void main() {
  mat4 model = uUseInstancing > 0.5
    ? mat4(aInstCol0, aInstCol1, aInstCol2, aInstCol3)
    : uModel;

  vec3 localPos = aPosition;
  vec4 worldPos = model * vec4(localPos, 1.0);

  if (uUseInstancing > 0.5 && aInstSway.x > 0.0) {
    float topFactor = clamp(aPosition.y + 0.5, 0.0, 1.0);
    float gust = sin(uWindPhase * 2.1 + aInstSway.y) + 0.35 * sin(uWindPhase * 4.3 + aInstSway.y * 1.7);
    float sway = aInstSway.x * uWindStrength * 0.22 * topFactor * gust;
    worldPos.x += uWindDir.x * sway;
    worldPos.z += uWindDir.y * sway;
  }

  vWorldPos = worldPos.xyz;
  vWorldNormal = mat3(transpose(inverse(model))) * aNormal;
  vLocalNormal = aNormal;
  vUv = aUv;
  vInstanceColor = uUseInstancing > 0.5 ? aInstColor : vec3(1.0);
  vLightSpacePos = uLightSpaceMatrix * worldPos;
  gl_Position = uViewProjection * worldPos;
}
`;

const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vWorldNormal;
in vec3 vLocalNormal;
in vec2 vUv;
in vec3 vInstanceColor;
in vec4 vLightSpacePos;

uniform sampler2D uTexture;
uniform sampler2D uSecondaryTexture;
uniform sampler2D uShadowMap;
uniform vec3 uBaseColor;
uniform vec3 uLightDirection;
uniform vec3 uLightColor;
uniform float uLightIntensity;
uniform float uShadowStrength;
uniform float uAmbientStrength;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uFogColor;
uniform vec3 uCameraPos;
uniform float uFogStart;
uniform float uFogEnd;
uniform float uWorldUvScale;
uniform float uFaceOnlyFront;
uniform float uUseGroundBlend;
uniform float uIsCloud;
uniform float uShadowTexelSize;
uniform float uWorldSeed;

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

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21) + uWorldSeed * 0.001);
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

vec2 computeWorldUv(vec3 worldPos, vec3 normal, float uvScale) {
  vec3 absN = abs(normal);
  if (absN.y > absN.x && absN.y > absN.z) {
    return worldPos.xz * uvScale;
  }
  if (absN.x > absN.z) {
    return vec2(worldPos.z, worldPos.y) * uvScale;
  }
  return vec2(worldPos.x, worldPos.y) * uvScale;
}

float computeShadow(vec4 lightSpacePos, vec3 normal, vec3 lightDir) {
  if (uShadowStrength <= 0.001) {
    return 0.0;
  }

  vec3 projCoords = lightSpacePos.xyz / lightSpacePos.w;
  projCoords = projCoords * 0.5 + 0.5;

  if (
    projCoords.z > 1.0 ||
    projCoords.x < 0.0 || projCoords.x > 1.0 ||
    projCoords.y < 0.0 || projCoords.y > 1.0
  ) {
    return 0.0;
  }

  float bias = max(0.003 * (1.0 - max(dot(normal, lightDir), 0.0)), 0.0009);
  float shadow = 0.0;

  for (int x = -1; x <= 1; x += 1) {
    for (int y = -1; y <= 1; y += 1) {
      vec2 sampleUv = projCoords.xy + vec2(float(x), float(y)) * uShadowTexelSize;
      float closestDepth = texture(uShadowMap, sampleUv).r;
      shadow += projCoords.z - bias > closestDepth ? 1.0 : 0.0;
    }
  }

  return (shadow / 9.0) * uShadowStrength;
}

float computeSoilMask(vec2 xz) {
  // Soil patches from deterministic multi-octave noise
  float n1 = valueNoise(xz * 0.14);
  float n2 = valueNoise(xz * 0.36 + vec2(17.3, -9.1));
  float patchMask = smoothstep(0.56, 0.72, n1 * 0.72 + n2 * 0.28);

  // Dirt path leading straight to the house front door
  float pathEdgeX = abs(xz.x) + (n2 - 0.5) * 0.45;
  float onPathZ = smoothstep(-4.4, -3.7, xz.y) * (1.0 - smoothstep(4.2, 6.2, xz.y));
  float pathMask = (1.0 - smoothstep(0.85, 1.35, pathEdgeX)) * onPathZ;

  // Bare soil perimeter around the house (centered at 0, -8, footprint 8x8)
  vec2 houseDist = abs(xz - vec2(0.0, -8.0)) - vec2(4.15, 4.15);
  float distToHouse = length(max(houseDist, vec2(0.0)));
  float ringMask = 1.0 - smoothstep(0.55, 1.45, distToHouse);

  return clamp(max(patchMask * 0.85, max(pathMask, ringMask)), 0.0, 1.0);
}

void main() {
  vec3 normal = normalize(vWorldNormal);
  vec3 lightDir = normalize(uLightDirection);

  vec3 color;
  if (uIsCloud > 0.5) {
    float shade = 0.82 + 0.18 * (normal.y * 0.5 + 0.5);
    color = srgbToLinear(uBaseColor) * shade;
  } else {
    vec3 albedo;
    if (uUseGroundBlend > 0.5) {
      vec2 uv = computeWorldUv(vWorldPos, normal, uWorldUvScale);
      vec3 grassTex = srgbToLinear(texture(uTexture, uv).rgb);
      vec3 soilTex = srgbToLinear(texture(uSecondaryTexture, uv).rgb);
      vec3 grassColor = srgbToLinear(vec3(0.4, 0.64, 0.32)) * grassTex;
      vec3 soilColor = srgbToLinear(vec3(0.68, 0.54, 0.38)) * soilTex;
      float soilMask = computeSoilMask(vWorldPos.xz);
      albedo = mix(grassColor, soilColor, soilMask);
    } else {
      vec3 texSample;
      if (uFaceOnlyFront > 0.5 && vLocalNormal.z <= 0.5) {
        texSample = vec3(1.0);
      } else {
        vec2 uv = uWorldUvScale > 0.0 ? computeWorldUv(vWorldPos, normal, uWorldUvScale) : vUv;
        texSample = srgbToLinear(texture(uTexture, uv).rgb);
      }
      albedo = srgbToLinear(uBaseColor * vInstanceColor) * texSample;
    }

    // Hemisphere ambient light (sky color from above, ground color from below)
    float hemi = normal.y * 0.5 + 0.5;
    vec3 ambient = mix(srgbToLinear(uGroundColor), srgbToLinear(uSkyColor), hemi) * uAmbientStrength;

    // Direct light (sun by day, moon by night) with soft PCF shadows
    float ndotl = max(dot(normal, lightDir), 0.0);
    float shadow = ndotl > 0.0 ? computeShadow(vLightSpacePos, normal, lightDir) : 0.0;
    vec3 direct = srgbToLinear(uLightColor) * uLightIntensity * ndotl * (1.0 - shadow);

    color = albedo * (ambient + direct);
  }

  // Distance fog matching sky horizon (hides chunk pop-in)
  float dist = length(vWorldPos - uCameraPos);
  float fogFactor = clamp((dist - uFogStart) / (uFogEnd - uFogStart), 0.0, 1.0);
  fogFactor = fogFactor * fogFactor;
  color = mix(color, srgbToLinear(uFogColor), fogFactor);

  // Tone mapping and gamma correction
  vec3 mapped = toneMapACES(color);
  vec3 srgb = pow(mapped, vec3(1.0 / 2.2));
  fragColor = vec4(srgb, 1.0);
}
`;

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  readonly textures: TextureSet;

  private readonly program: WebGLProgram;
  private readonly sky: Sky;
  private readonly shadowMap: ShadowMap;

  private readonly modelLoc: WebGLUniformLocation;
  private readonly viewProjectionLoc: WebGLUniformLocation;
  private readonly lightSpaceLoc: WebGLUniformLocation;
  private readonly useInstancingLoc: WebGLUniformLocation;
  private readonly windDirLoc: WebGLUniformLocation;
  private readonly windStrengthLoc: WebGLUniformLocation;
  private readonly windPhaseLoc: WebGLUniformLocation;
  private readonly baseColorLoc: WebGLUniformLocation;
  private readonly lightDirLoc: WebGLUniformLocation;
  private readonly lightColorLoc: WebGLUniformLocation;
  private readonly lightIntensityLoc: WebGLUniformLocation;
  private readonly shadowStrengthLoc: WebGLUniformLocation;
  private readonly ambientStrengthLoc: WebGLUniformLocation;
  private readonly skyColorLoc: WebGLUniformLocation;
  private readonly groundColorLoc: WebGLUniformLocation;
  private readonly fogColorLoc: WebGLUniformLocation;
  private readonly cameraPosLoc: WebGLUniformLocation;
  private readonly worldUvScaleLoc: WebGLUniformLocation;
  private readonly faceOnlyFrontLoc: WebGLUniformLocation;
  private readonly useGroundBlendLoc: WebGLUniformLocation;
  private readonly isCloudLoc: WebGLUniformLocation;

  private currentWidth = 1;
  private currentHeight = 1;
  private currentAspect = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { antialias: true });
    if (gl === null) {
      throw new Error("WebGL2 is unavailable in this browser or device.");
    }

    this.gl = gl;
    this.textures = createTextures(gl);
    this.shadowMap = new ShadowMap(gl);
    this.sky = new Sky(gl);
    this.program = createProgram(gl, VERTEX_SHADER_SOURCE, FRAGMENT_SHADER_SOURCE);

    const loc = (name: string): WebGLUniformLocation => {
      const value = gl.getUniformLocation(this.program, name);
      if (value === null) {
        throw new Error(`Failed to locate shader uniform: ${name}`);
      }
      return value;
    };

    this.modelLoc = loc("uModel");
    this.viewProjectionLoc = loc("uViewProjection");
    this.lightSpaceLoc = loc("uLightSpaceMatrix");
    this.useInstancingLoc = loc("uUseInstancing");
    this.windDirLoc = loc("uWindDir");
    this.windStrengthLoc = loc("uWindStrength");
    this.windPhaseLoc = loc("uWindPhase");
    this.baseColorLoc = loc("uBaseColor");
    this.lightDirLoc = loc("uLightDirection");
    this.lightColorLoc = loc("uLightColor");
    this.lightIntensityLoc = loc("uLightIntensity");
    this.shadowStrengthLoc = loc("uShadowStrength");
    this.ambientStrengthLoc = loc("uAmbientStrength");
    this.skyColorLoc = loc("uSkyColor");
    this.groundColorLoc = loc("uGroundColor");
    this.fogColorLoc = loc("uFogColor");
    this.cameraPosLoc = loc("uCameraPos");
    this.worldUvScaleLoc = loc("uWorldUvScale");
    this.faceOnlyFrontLoc = loc("uFaceOnlyFront");
    this.useGroundBlendLoc = loc("uUseGroundBlend");
    this.isCloudLoc = loc("uIsCloud");

    const textureLoc = loc("uTexture");
    const secondaryTextureLoc = loc("uSecondaryTexture");
    const shadowMapLoc = loc("uShadowMap");
    const fogStartLoc = loc("uFogStart");
    const fogEndLoc = loc("uFogEnd");
    const shadowTexelSizeLoc = loc("uShadowTexelSize");
    const worldSeedLoc = loc("uWorldSeed");

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);

    gl.useProgram(this.program);
    gl.uniform1i(textureLoc, 0);
    gl.uniform1i(secondaryTextureLoc, 2);
    gl.uniform1i(shadowMapLoc, 1);
    gl.uniform1f(fogStartLoc, FOG_START);
    gl.uniform1f(fogEndLoc, FOG_END);
    gl.uniform1f(shadowTexelSizeLoc, 1 / SHADOW_MAP_SIZE);
    gl.uniform1f(worldSeedLoc, WORLD_SEED % 10000);
  }

  get aspect(): number {
    return this.currentAspect;
  }

  resize(width: number, height: number): void {
    const safeWidth = Math.max(1, Math.round(width));
    const safeHeight = Math.max(1, Math.round(height));

    this.currentWidth = safeWidth;
    this.currentHeight = safeHeight;
    this.canvas.width = safeWidth;
    this.canvas.height = safeHeight;
    this.gl.viewport(0, 0, safeWidth, safeHeight);
    this.currentAspect = safeWidth / safeHeight;
  }

  beginShadowPass(lightDir: Vec3, centerX: number, centerZ: number): void {
    this.shadowMap.begin(this.gl, lightDir, centerX, centerZ);
  }

  drawShadow(mesh: Mesh, model: Mat4): void {
    this.shadowMap.draw(this.gl, mesh, model);
  }

  drawShadowInstanced(
    vao: WebGLVertexArrayObject,
    indexCount: number,
    instanceCount: number,
  ): void {
    this.shadowMap.drawInstanced(this.gl, vao, indexCount, instanceCount);
  }

  endShadowPass(): void {
    this.shadowMap.end(this.gl);
  }

  beginMainPass(
    viewProjection: Mat4,
    cameraPos: Vec3,
    cameraRight: Vec3,
    cameraUp: Vec3,
    cameraForward: Vec3,
    tanHalfFov: number,
    dayCycle: DayCycleState,
    wind: WindState,
  ): void {
    const gl = this.gl;
    gl.viewport(0, 0, this.currentWidth, this.currentHeight);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    this.sky.draw(
      gl,
      cameraRight,
      cameraUp,
      cameraForward,
      tanHalfFov,
      this.currentAspect,
      dayCycle.sunDir,
      dayCycle.moonDir,
      dayCycle.zenithColor,
      dayCycle.horizonColor,
      dayCycle.groundColor,
      dayCycle.starVisibility,
    );

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.viewProjectionLoc, false, viewProjection);
    gl.uniformMatrix4fv(this.lightSpaceLoc, false, this.shadowMap.lightSpaceMatrix);
    gl.uniform2f(this.windDirLoc, wind.dirX, wind.dirZ);
    gl.uniform1f(this.windStrengthLoc, wind.strength);
    gl.uniform1f(this.windPhaseLoc, wind.phase);
    gl.uniform3f(this.lightDirLoc, dayCycle.lightDir[0], dayCycle.lightDir[1], dayCycle.lightDir[2]);
    gl.uniform3f(this.lightColorLoc, dayCycle.lightColor[0], dayCycle.lightColor[1], dayCycle.lightColor[2]);
    gl.uniform1f(this.lightIntensityLoc, dayCycle.lightIntensity);
    gl.uniform1f(this.shadowStrengthLoc, dayCycle.shadowStrength);
    gl.uniform1f(this.ambientStrengthLoc, dayCycle.ambientStrength);
    gl.uniform3f(this.skyColorLoc, dayCycle.zenithColor[0], dayCycle.zenithColor[1], dayCycle.zenithColor[2]);
    gl.uniform3f(this.groundColorLoc, dayCycle.groundColor[0], dayCycle.groundColor[1], dayCycle.groundColor[2]);
    gl.uniform3f(this.fogColorLoc, dayCycle.horizonColor[0], dayCycle.horizonColor[1], dayCycle.horizonColor[2]);
    gl.uniform3f(this.cameraPosLoc, cameraPos[0], cameraPos[1], cameraPos[2]);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMap.texture);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.textures.soil);
    gl.activeTexture(gl.TEXTURE0);
  }

  draw(
    mesh: Mesh,
    model: Mat4,
    color: Vec3,
    texture: WebGLTexture,
    worldUvScale: number,
    faceOnlyFront = false,
    useGroundBlend = false,
  ): void {
    const gl = this.gl;
    gl.uniform1f(this.useInstancingLoc, 0);
    gl.uniform1f(this.isCloudLoc, 0);
    gl.uniformMatrix4fv(this.modelLoc, false, model);
    gl.uniform3f(this.baseColorLoc, color[0], color[1], color[2]);
    gl.uniform1f(this.worldUvScaleLoc, worldUvScale);
    gl.uniform1f(this.faceOnlyFrontLoc, faceOnlyFront ? 1 : 0);
    gl.uniform1f(this.useGroundBlendLoc, useGroundBlend ? 1 : 0);

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  drawInstanced(
    vao: WebGLVertexArrayObject,
    indexCount: number,
    instanceCount: number,
    color: Vec3,
    texture: WebGLTexture,
    worldUvScale: number,
    isCloud = false,
  ): void {
    if (instanceCount === 0) {
      return;
    }
    const gl = this.gl;
    gl.uniform1f(this.useInstancingLoc, 1);
    gl.uniform1f(this.isCloudLoc, isCloud ? 1 : 0);
    gl.uniform3f(this.baseColorLoc, color[0], color[1], color[2]);
    gl.uniform1f(this.worldUvScaleLoc, worldUvScale);
    gl.uniform1f(this.faceOnlyFrontLoc, 0);
    gl.uniform1f(this.useGroundBlendLoc, 0);

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.bindVertexArray(vao);
    gl.drawElementsInstanced(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0, instanceCount);
  }
}
