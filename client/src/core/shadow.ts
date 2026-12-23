import { SHADOW_HALF_EXTENT, SHADOW_MAP_SIZE } from "../game/environment.js";
import { type Mat4, type Vec3, lookAtInto, multiplyInto, orthoInto } from "./math.js";
import { type Mesh } from "./mesh.js";
import { createProgram } from "./shader.js";

const SHADOW_NEAR = 1.0;
const SHADOW_FAR = 78.0;
const SUN_DISTANCE = 34.0;

const SHADOW_VERTEX_SHADER = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aInstCol0;
layout(location = 4) in vec4 aInstCol1;
layout(location = 5) in vec4 aInstCol2;
layout(location = 6) in vec4 aInstCol3;

uniform mat4 uLightSpaceMatrix;
uniform mat4 uModel;
uniform float uUseInstancing;

out vec2 vUv;

void main() {
  mat4 model = uUseInstancing > 0.5
    ? mat4(aInstCol0, aInstCol1, aInstCol2, aInstCol3)
    : uModel;
  vUv = aUv;
  gl_Position = uLightSpaceMatrix * model * vec4(aPosition, 1.0);
}
`;

const SHADOW_FRAGMENT_SHADER = `#version 300 es
precision mediump float;

in vec2 vUv;
uniform sampler2D uTexture;
uniform float uAlphaCutout;

void main() {
  if (uAlphaCutout > 0.5 && texture(uTexture, vUv).a < 0.42) {
    discard;
  }
}
`;

export class ShadowMap {
  readonly texture: WebGLTexture;
  readonly lightSpaceMatrix: Mat4 = new Float32Array(16);

  private readonly framebuffer: WebGLFramebuffer;
  private readonly program: WebGLProgram;
  private readonly lightSpaceLoc: WebGLUniformLocation;
  private readonly modelLoc: WebGLUniformLocation;
  private readonly useInstancingLoc: WebGLUniformLocation;
  private readonly alphaCutoutLoc: WebGLUniformLocation;
  private readonly lightView: Mat4 = new Float32Array(16);
  private readonly lightProj: Mat4 = new Float32Array(16);
  private readonly tempEye: [number, number, number] = [0, 0, 0];
  private readonly tempTarget: [number, number, number] = [0, 0, 0];
  private readonly worldUp: Vec3 = [0, 1, 0];

  constructor(gl: WebGL2RenderingContext) {
    this.program = createProgram(gl, SHADOW_VERTEX_SHADER, SHADOW_FRAGMENT_SHADER);
    const lightSpaceLoc = gl.getUniformLocation(this.program, "uLightSpaceMatrix");
    const modelLoc = gl.getUniformLocation(this.program, "uModel");
    const useInstancingLoc = gl.getUniformLocation(this.program, "uUseInstancing");
    const alphaCutoutLoc = gl.getUniformLocation(this.program, "uAlphaCutout");
    const textureLoc = gl.getUniformLocation(this.program, "uTexture");
    if (
      lightSpaceLoc === null ||
      modelLoc === null ||
      useInstancingLoc === null ||
      alphaCutoutLoc === null ||
      textureLoc === null
    ) {
      throw new Error("Failed to locate shadow shader uniforms.");
    }
    this.lightSpaceLoc = lightSpaceLoc;
    this.modelLoc = modelLoc;
    this.useInstancingLoc = useInstancingLoc;
    this.alphaCutoutLoc = alphaCutoutLoc;

    gl.useProgram(this.program);
    gl.uniform1i(textureLoc, 0);

    const texture = gl.createTexture();
    const framebuffer = gl.createFramebuffer();
    if (texture === null || framebuffer === null) {
      if (texture !== null) gl.deleteTexture(texture);
      if (framebuffer !== null) gl.deleteFramebuffer(framebuffer);
      throw new Error("Failed to create shadow map framebuffer or texture.");
    }

    this.texture = texture;
    this.framebuffer = framebuffer;

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.DEPTH_COMPONENT24,
      SHADOW_MAP_SIZE,
      SHADOW_MAP_SIZE,
      0,
      gl.DEPTH_COMPONENT,
      gl.UNSIGNED_INT,
      null,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.TEXTURE_2D,
      texture,
      0,
    );
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`Shadow framebuffer is incomplete (status ${status}).`);
    }

    orthoInto(
      this.lightProj,
      -SHADOW_HALF_EXTENT,
      SHADOW_HALF_EXTENT,
      -SHADOW_HALF_EXTENT,
      SHADOW_HALF_EXTENT,
      SHADOW_NEAR,
      SHADOW_FAR,
    );
  }

  begin(gl: WebGL2RenderingContext, lightDir: Vec3, centerX: number, centerZ: number): void {
    this.tempTarget[0] = centerX;
    this.tempTarget[1] = 0;
    this.tempTarget[2] = centerZ;
    this.tempEye[0] = centerX + lightDir[0] * SUN_DISTANCE;
    this.tempEye[1] = Math.max(0.5, lightDir[1]) * SUN_DISTANCE;
    this.tempEye[2] = centerZ + lightDir[2] * SUN_DISTANCE;
    lookAtInto(this.lightView, this.tempEye, this.tempTarget, this.worldUp);

    const texelSize = (SHADOW_HALF_EXTENT * 2) / SHADOW_MAP_SIZE;
    this.lightView[12] = Math.round(this.lightView[12] / texelSize) * texelSize;
    this.lightView[13] = Math.round(this.lightView[13] / texelSize) * texelSize;

    multiplyInto(this.lightSpaceMatrix, this.lightProj, this.lightView);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.viewport(0, 0, SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.cullFace(gl.BACK);

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.lightSpaceLoc, false, this.lightSpaceMatrix);
  }

  draw(gl: WebGL2RenderingContext, mesh: Mesh, model: Mat4): void {
    gl.uniform1f(this.useInstancingLoc, 0);
    gl.uniform1f(this.alphaCutoutLoc, 0);
    gl.uniformMatrix4fv(this.modelLoc, false, model);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  drawInstanced(
    gl: WebGL2RenderingContext,
    vao: WebGLVertexArrayObject,
    indexCount: number,
    instanceCount: number,
    cutoutTexture: WebGLTexture | null = null,
  ): void {
    if (instanceCount === 0) {
      return;
    }
    gl.uniform1f(this.useInstancingLoc, 1);
    if (cutoutTexture !== null) {
      gl.disable(gl.CULL_FACE);
      gl.uniform1f(this.alphaCutoutLoc, 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, cutoutTexture);
    } else {
      gl.uniform1f(this.alphaCutoutLoc, 0);
    }

    gl.bindVertexArray(vao);
    gl.drawElementsInstanced(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0, instanceCount);

    if (cutoutTexture !== null) {
      gl.enable(gl.CULL_FACE);
    }
  }

  end(gl: WebGL2RenderingContext): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}
