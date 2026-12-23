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
layout(location = 8) in vec2 aInstSway; // x = instSwayScale, y = instPhase
layout(location = 9) in vec2 aVertexInfo; // x = ao, y = vertexWindWeight

uniform mat4 uModel;
uniform mat4 uViewProjection;
uniform mat4 uLightSpaceMatrix;
uniform float uUseInstancing;
uniform vec2 uWindDir;
uniform float uWindStrength;
uniform float uWindPhase;
uniform float uIsGrass;

out vec3 vWorldPos;
out vec3 vWorldNormal;
out vec3 vLocalNormal;
out vec2 vUv;
out vec3 vInstanceColor;
out float vAo;
out float vHeight;
out vec4 vLightSpacePos;

void main() {
  mat4 model = uUseInstancing > 0.5
    ? mat4(aInstCol0, aInstCol1, aInstCol2, aInstCol3)
    : uModel;

  vec4 worldPos = model * vec4(aPosition, 1.0);
  float windW = uUseInstancing > 0.5 ? aVertexInfo.y * aInstSway.x : 0.0;

  if (windW > 0.0) {
    if (uIsGrass > 0.5) {
      // Traveling gust ripple across the grass field
      float ripple = sin(dot(worldPos.xz, uWindDir) * 0.45 - uWindPhase * 2.6 + aInstSway.y * 0.35);
      float sway = windW * uWindStrength * (0.28 + 0.16 * ripple);
      worldPos.x += uWindDir.x * sway;
      worldPos.z += uWindDir.y * sway;
      worldPos.y -= abs(sway) * 0.18;
    } else {
      // Slow branch sway + faster small flutter on leaves (windWeight >= 1.5)
      float branchWave = sin(uWindPhase * 1.4 + aInstSway.y);
      float branchSway = min(windW, 1.2) * uWindStrength * 0.18 * branchWave;
      worldPos.x += uWindDir.x * branchSway;
      worldPos.z += uWindDir.y * branchSway;

      if (aVertexInfo.y >= 1.4) {
        float flutter = sin(uWindPhase * 5.2 + aPosition.x * 3.1 + aPosition.z * 2.7 + aInstSway.y) * 0.045 * uWindStrength;
        worldPos.x += uWindDir.x * flutter;
        worldPos.y += flutter * 0.5;
        worldPos.z += uWindDir.y * flutter;
      }
    }
  }

  vWorldPos = worldPos.xyz;
  vWorldNormal = mat3(transpose(inverse(model))) * aNormal;
  vLocalNormal = aNormal;
  vUv = aUv;
  vInstanceColor = uUseInstancing > 0.5 ? aInstColor : vec3(1.0);
  vAo = uUseInstancing > 0.5 ? aVertexInfo.x : 1.0;
  vHeight = aPosition.y;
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
in float vAo;
in float vHeight;
in vec4 vLightSpacePos;

uniform sampler2D uTexture;
uniform sampler2D uSecondaryTexture;
uniform sampler2D uNormalMap;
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
uniform float uIsLeaf;
uniform float uIsRock;
uniform float uUseNormalMap;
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
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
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

vec3 perturbNormal(vec3 N, vec3 worldPos, vec2 uv, float strength) {
  vec3 mapN = texture(uNormalMap, uv).xyz * 2.0 - 1.0;
  mapN.xy *= strength;
  vec3 q0 = dFdx(worldPos);
  vec3 q1 = dFdy(worldPos);
  vec2 st0 = dFdx(uv);
  vec2 st1 = dFdy(uv);
  vec3 S = normalize(q0 * st1.t - q1 * st0.t + 1e-6);
  vec3 T = normalize(-q0 * st1.s + q1 * st0.s + 1e-6);
  vec3 Nperp = normalize(N);
  return normalize(mat3(S, T, Nperp) * mapN);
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
  float n1 = valueNoise(xz * 0.14);
  float n2 = valueNoise(xz * 0.36 + vec2(17.3, -9.1));
  float patchMask = smoothstep(0.56, 0.72, n1 * 0.72 + n2 * 0.28);

  float pathEdgeX = abs(xz.x) + (n2 - 0.5) * 0.45;
  float onPathZ = smoothstep(-4.4, -3.7, xz.y) * (1.0 - smoothstep(4.2, 6.2, xz.y));
  float pathMask = (1.0 - smoothstep(0.85, 1.35, pathEdgeX)) * onPathZ;

  vec2 houseDist = abs(xz - vec2(0.0, -8.0)) - vec2(4.15, 4.15);
  float distToHouse = length(max(houseDist, vec2(0.0)));
  float ringMask = 1.0 - smoothstep(0.55, 1.45, distToHouse);

  return clamp(max(patchMask * 0.85, max(pathMask, ringMask)), 0.0, 1.0);
}

void main() {
  vec3 normal = normalize(vWorldNormal);
  vec3 lightDir = normalize(uLightDirection);
  vec3 viewDir = normalize(uCameraPos - vWorldPos);

  if (uIsLeaf > 0.5) {
    vec4 leafTex = texture(uTexture, vUv);
    if (leafTex.a < 0.42) {
      discard;
    }
    if (!gl_FrontFacing) {
      normal = -normal;
    }
  }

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
      albedo = mix(grassColor, soilColor, computeSoilMask(vWorldPos.xz));
    } else if (uIsRock > 0.5) {
      // Triplanar rock texture + normal map + moss on top + darker wet base
      vec3 w = abs(normal);
      w = pow(w, vec3(4.0));
      w /= max(w.x + w.y + w.z, 1e-5);
      float s = 0.55;
      vec3 cx = texture(uTexture, vWorldPos.zy * s).rgb;
      vec3 cy = texture(uTexture, vWorldPos.xz * s).rgb;
      vec3 cz = texture(uTexture, vWorldPos.xy * s).rgb;
      vec3 triAlbedo = srgbToLinear(cx * w.x + cy * w.y + cz * w.z);

      vec3 nx = texture(uNormalMap, vWorldPos.zy * s).xyz * 2.0 - 1.0;
      vec3 ny = texture(uNormalMap, vWorldPos.xz * s).xyz * 2.0 - 1.0;
      vec3 nz = texture(uNormalMap, vWorldPos.xy * s).xyz * 2.0 - 1.0;
      normal = normalize(normal + (nx * w.x + ny * w.y + nz * w.z) * 0.45);

      albedo = triAlbedo * srgbToLinear(uBaseColor * vInstanceColor);
      float mossMask = smoothstep(0.58, 0.85, normal.y) * smoothstep(0.05, 0.4, vWorldPos.y);
      albedo = mix(albedo, srgbToLinear(vec3(0.32, 0.48, 0.24)), mossMask * 0.65);
      float wetness = 1.0 - smoothstep(0.0, 0.26, vWorldPos.y);
      albedo *= (1.0 - wetness * 0.32);
    } else {
      vec2 uv = uWorldUvScale > 0.0 ? computeWorldUv(vWorldPos, normal, uWorldUvScale) : vUv;
      vec3 texSample;
      if (uFaceOnlyFront > 0.5 && vLocalNormal.z <= 0.5) {
        texSample = vec3(1.0);
      } else {
        texSample = srgbToLinear(texture(uTexture, uv).rgb);
      }
      if (uUseNormalMap > 0.5) {
        normal = perturbNormal(normal, vWorldPos, uv, 0.55);
      }
      albedo = srgbToLinear(uBaseColor * vInstanceColor) * texSample;
    }

    float hemi = normal.y * 0.5 + 0.5;
    vec3 ambient = mix(srgbToLinear(uGroundColor), srgbToLinear(uSkyColor), hemi) * uAmbientStrength * vAo;

    float ndotl = uIsLeaf > 0.5 ? abs(dot(normal, lightDir)) : max(dot(normal, lightDir), 0.0);
    float shadow = ndotl > 0.0 ? computeShadow(vLightSpacePos, normal, lightDir) : 0.0;
    vec3 direct = srgbToLinear(uLightColor) * uLightIntensity * ndotl * (1.0 - shadow);

    // Subtle sun-backlit translucency for cutout leaves
    if (uIsLeaf > 0.5) {
      float backLight = pow(max(dot(viewDir, -lightDir), 0.0), 3.0);
      direct += srgbToLinear(uLightColor) * uLightIntensity * backLight * 0.35 * vAo;
    }

    color = albedo * (ambient + direct);
  }

  float dist = length(vWorldPos - uCameraPos);
  float fogFactor = clamp((dist - uFogStart) / (uFogEnd - uFogStart), 0.0, 1.0);
  fogFactor = fogFactor * fogFactor;
  color = mix(color, srgbToLinear(uFogColor), fogFactor);

  vec3 mapped = toneMapACES(color);
  vec3 srgb = pow(mapped, vec3(1.0 / 2.2));
  fragColor = vec4(srgb, 1.0);
}
`;

export interface DrawInstancedOptions {
  readonly color: Vec3;
  readonly texture: WebGLTexture;
  readonly normalMap?: WebGLTexture;
  readonly worldUvScale: number;
  readonly isCloud?: boolean;
  readonly isLeaf?: boolean;
  readonly isRock?: boolean;
  readonly isGrass?: boolean;
  readonly twoSided?: boolean;
}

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
  private readonly isGrassLoc: WebGLUniformLocation;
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
  private readonly isLeafLoc: WebGLUniformLocation;
  private readonly isRockLoc: WebGLUniformLocation;
  private readonly useNormalMapLoc: WebGLUniformLocation;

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
    this.isGrassLoc = loc("uIsGrass");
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
    this.isLeafLoc = loc("uIsLeaf");
    this.isRockLoc = loc("uIsRock");
    this.useNormalMapLoc = loc("uUseNormalMap");

    const textureLoc = loc("uTexture");
    const secondaryTextureLoc = loc("uSecondaryTexture");
    const shadowMapLoc = loc("uShadowMap");
    const normalMapLoc = loc("uNormalMap");
    const fogStartLoc = loc("uFogStart");
    const fogEndLoc = loc("uFogEnd");
    const shadowTexelSizeLoc = loc("uShadowTexelSize");
    const worldSeedLoc = loc("uWorldSeed");

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);

    // Default vertex attribute 9 (ao=1, windWeight=0) for cube meshes without it
    gl.vertexAttrib2f(9, 1.0, 0.0);

    gl.useProgram(this.program);
    gl.uniform1i(textureLoc, 0);
    gl.uniform1i(shadowMapLoc, 1);
    gl.uniform1i(secondaryTextureLoc, 2);
    gl.uniform1i(normalMapLoc, 3);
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
    cutoutTexture: WebGLTexture | null = null,
  ): void {
    this.shadowMap.drawInstanced(this.gl, vao, indexCount, instanceCount, cutoutTexture);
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
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.textures.flatNormal);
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
    gl.uniform1f(this.isLeafLoc, 0);
    gl.uniform1f(this.isRockLoc, 0);
    gl.uniform1f(this.isGrassLoc, 0);
    gl.uniform1f(this.useNormalMapLoc, 0);
    gl.uniformMatrix4fv(this.modelLoc, false, model);
    gl.uniform3f(this.baseColorLoc, color[0], color[1], color[2]);
    gl.uniform1f(this.worldUvScaleLoc, worldUvScale);
    gl.uniform1f(this.faceOnlyFrontLoc, faceOnlyFront ? 1 : 0);
    gl.uniform1f(this.useGroundBlendLoc, useGroundBlend ? 1 : 0);

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  drawInstancedBatch(
    vao: WebGLVertexArrayObject,
    indexCount: number,
    instanceCount: number,
    opts: DrawInstancedOptions,
  ): void {
    if (instanceCount === 0) {
      return;
    }
    const gl = this.gl;
    gl.uniform1f(this.useInstancingLoc, 1);
    gl.uniform1f(this.isCloudLoc, opts.isCloud ? 1 : 0);
    gl.uniform1f(this.isLeafLoc, opts.isLeaf ? 1 : 0);
    gl.uniform1f(this.isRockLoc, opts.isRock ? 1 : 0);
    gl.uniform1f(this.isGrassLoc, opts.isGrass ? 1 : 0);
    gl.uniform1f(this.useNormalMapLoc, opts.normalMap !== undefined ? 1 : 0);
    gl.uniform3f(this.baseColorLoc, opts.color[0], opts.color[1], opts.color[2]);
    gl.uniform1f(this.worldUvScaleLoc, opts.worldUvScale);
    gl.uniform1f(this.faceOnlyFrontLoc, 0);
    gl.uniform1f(this.useGroundBlendLoc, 0);

    if (opts.normalMap !== undefined) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, opts.normalMap);
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.bindTexture(gl.TEXTURE_2D, opts.texture);

    if (opts.twoSided) {
      gl.disable(gl.CULL_FACE);
    }

    gl.bindVertexArray(vao);
    gl.drawElementsInstanced(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0, instanceCount);

    if (opts.twoSided) {
      gl.enable(gl.CULL_FACE);
    }
  }
}
