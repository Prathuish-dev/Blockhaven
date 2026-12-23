import { type Mat4, type Vec3 } from "./math.js";
import { type Mesh } from "./mesh.js";
import { createProgram } from "./shader.js";
import { SHADOW_MAP_SIZE, ShadowMap } from "./shadow.js";
import { SKY_GROUND_COLOR, SKY_HORIZON_COLOR, SKY_ZENITH_COLOR, Sky } from "./sky.js";
import { type TextureSet, createTextures } from "./textures.js";

const SUN_DIRECTION: Vec3 = [0.55, 0.85, 0.45];

const VERTEX_SHADER_SOURCE = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;

uniform mat4 uModel;
uniform mat4 uViewProjection;
uniform mat4 uLightSpaceMatrix;

out vec3 vWorldPos;
out vec3 vWorldNormal;
out vec3 vLocalNormal;
out vec2 vUv;
out vec4 vLightSpacePos;

void main() {
  vec4 worldPos = uModel * vec4(aPosition, 1.0);
  vWorldPos = worldPos.xyz;
  vWorldNormal = mat3(transpose(inverse(uModel))) * aNormal;
  vLocalNormal = aNormal;
  vUv = aUv;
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
in vec4 vLightSpacePos;

uniform sampler2D uTexture;
uniform sampler2D uShadowMap;
uniform vec3 uBaseColor;
uniform vec3 uSunDirection;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uFogColor;
uniform vec3 uCameraPos;
uniform float uWorldUvScale;
uniform float uFaceOnlyFront;
uniform float uShadowTexelSize;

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
  vec3 projCoords = lightSpacePos.xyz / lightSpacePos.w;
  projCoords = projCoords * 0.5 + 0.5;

  if (
    projCoords.z > 1.0 ||
    projCoords.x < 0.0 || projCoords.x > 1.0 ||
    projCoords.y < 0.0 || projCoords.y > 1.0
  ) {
    return 0.0;
  }

  float bias = max(0.0028 * (1.0 - max(dot(normal, lightDir), 0.0)), 0.0008);
  float shadow = 0.0;

  // 3x3 PCF soft edges
  for (int x = -1; x <= 1; x += 1) {
    for (int y = -1; y <= 1; y += 1) {
      vec2 sampleUv = projCoords.xy + vec2(float(x), float(y)) * uShadowTexelSize;
      float closestDepth = texture(uShadowMap, sampleUv).r;
      shadow += projCoords.z - bias > closestDepth ? 1.0 : 0.0;
    }
  }

  return shadow / 9.0;
}

void main() {
  vec3 normal = normalize(vWorldNormal);
  vec3 lightDir = normalize(uSunDirection);

  vec3 texSample;
  if (uFaceOnlyFront > 0.5 && vLocalNormal.z <= 0.5) {
    texSample = vec3(1.0);
  } else {
    vec2 uv = uWorldUvScale > 0.0 ? computeWorldUv(vWorldPos, normal, uWorldUvScale) : vUv;
    texSample = srgbToLinear(texture(uTexture, uv).rgb);
  }

  vec3 albedo = srgbToLinear(uBaseColor) * texSample;

  // Hemisphere ambient light (sky from above, ground from below)
  float hemi = normal.y * 0.5 + 0.5;
  vec3 ambient = mix(srgbToLinear(uGroundColor), srgbToLinear(uSkyColor), hemi) * 0.42;

  // Direct sunlight with PCF shadow
  float ndotl = max(dot(normal, lightDir), 0.0);
  float shadow = ndotl > 0.0 ? computeShadow(vLightSpacePos, normal, lightDir) : 0.0;
  vec3 sunColor = vec3(1.0, 0.96, 0.88) * 1.15;
  vec3 direct = sunColor * ndotl * (1.0 - shadow);

  vec3 color = albedo * (ambient + direct);

  // Distance fog matching sky horizon
  float dist = length(vWorldPos - uCameraPos);
  float fogFactor = clamp((dist - 16.0) / 42.0, 0.0, 1.0);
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
  private readonly baseColorLoc: WebGLUniformLocation;
  private readonly cameraPosLoc: WebGLUniformLocation;
  private readonly worldUvScaleLoc: WebGLUniformLocation;
  private readonly faceOnlyFrontLoc: WebGLUniformLocation;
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
    this.shadowMap = new ShadowMap(gl, SUN_DIRECTION);
    this.sky = new Sky(gl, SUN_DIRECTION);
    this.program = createProgram(gl, VERTEX_SHADER_SOURCE, FRAGMENT_SHADER_SOURCE);

    const modelLoc = gl.getUniformLocation(this.program, "uModel");
    const viewProjectionLoc = gl.getUniformLocation(this.program, "uViewProjection");
    const lightSpaceLoc = gl.getUniformLocation(this.program, "uLightSpaceMatrix");
    const textureLoc = gl.getUniformLocation(this.program, "uTexture");
    const shadowMapLoc = gl.getUniformLocation(this.program, "uShadowMap");
    const baseColorLoc = gl.getUniformLocation(this.program, "uBaseColor");
    const sunDirLoc = gl.getUniformLocation(this.program, "uSunDirection");
    const skyColorLoc = gl.getUniformLocation(this.program, "uSkyColor");
    const groundColorLoc = gl.getUniformLocation(this.program, "uGroundColor");
    const fogColorLoc = gl.getUniformLocation(this.program, "uFogColor");
    const cameraPosLoc = gl.getUniformLocation(this.program, "uCameraPos");
    const worldUvScaleLoc = gl.getUniformLocation(this.program, "uWorldUvScale");
    const faceOnlyFrontLoc = gl.getUniformLocation(this.program, "uFaceOnlyFront");
    const shadowTexelSizeLoc = gl.getUniformLocation(this.program, "uShadowTexelSize");

    if (
      modelLoc === null ||
      viewProjectionLoc === null ||
      lightSpaceLoc === null ||
      textureLoc === null ||
      shadowMapLoc === null ||
      baseColorLoc === null ||
      sunDirLoc === null ||
      skyColorLoc === null ||
      groundColorLoc === null ||
      fogColorLoc === null ||
      cameraPosLoc === null ||
      worldUvScaleLoc === null ||
      faceOnlyFrontLoc === null ||
      shadowTexelSizeLoc === null
    ) {
      throw new Error("Failed to locate required shader uniforms.");
    }

    this.modelLoc = modelLoc;
    this.viewProjectionLoc = viewProjectionLoc;
    this.lightSpaceLoc = lightSpaceLoc;
    this.baseColorLoc = baseColorLoc;
    this.cameraPosLoc = cameraPosLoc;
    this.worldUvScaleLoc = worldUvScaleLoc;
    this.faceOnlyFrontLoc = faceOnlyFrontLoc;

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);

    gl.useProgram(this.program);
    gl.uniform1i(textureLoc, 0);
    gl.uniform1i(shadowMapLoc, 1);
    gl.uniform3f(sunDirLoc, SUN_DIRECTION[0], SUN_DIRECTION[1], SUN_DIRECTION[2]);
    gl.uniform3f(skyColorLoc, SKY_ZENITH_COLOR[0], SKY_ZENITH_COLOR[1], SKY_ZENITH_COLOR[2]);
    gl.uniform3f(groundColorLoc, SKY_GROUND_COLOR[0], SKY_GROUND_COLOR[1], SKY_GROUND_COLOR[2]);
    gl.uniform3f(fogColorLoc, SKY_HORIZON_COLOR[0], SKY_HORIZON_COLOR[1], SKY_HORIZON_COLOR[2]);
    gl.uniform1f(shadowTexelSizeLoc, 1 / SHADOW_MAP_SIZE);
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

  beginShadowPass(centerX: number, centerZ: number): void {
    this.shadowMap.begin(this.gl, centerX, centerZ);
  }

  drawShadow(mesh: Mesh, model: Mat4): void {
    this.shadowMap.draw(this.gl, mesh, model);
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
  ): void {
    const gl = this.gl;
    gl.viewport(0, 0, this.currentWidth, this.currentHeight);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    this.sky.draw(gl, cameraRight, cameraUp, cameraForward, tanHalfFov, this.currentAspect);

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.viewProjectionLoc, false, viewProjection);
    gl.uniformMatrix4fv(this.lightSpaceLoc, false, this.shadowMap.lightSpaceMatrix);
    gl.uniform3f(this.cameraPosLoc, cameraPos[0], cameraPos[1], cameraPos[2]);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMap.texture);
    gl.activeTexture(gl.TEXTURE0);
  }

  draw(
    mesh: Mesh,
    model: Mat4,
    color: Vec3,
    texture: WebGLTexture,
    worldUvScale: number,
    faceOnlyFront = false,
  ): void {
    const gl = this.gl;
    gl.uniformMatrix4fv(this.modelLoc, false, model);
    gl.uniform3f(this.baseColorLoc, color[0], color[1], color[2]);
    gl.uniform1f(this.worldUvScaleLoc, worldUvScale);
    gl.uniform1f(this.faceOnlyFrontLoc, faceOnlyFront ? 1 : 0);

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
  }
}
