import { type Mat4, type Vec3, lookAtInto, multiplyInto, orthoInto } from "./math.js";
import { type Mesh } from "./mesh.js";
import { createProgram } from "./shader.js";

// Centralized shadow quality constants (easy to lower on weak devices).
export const SHADOW_MAP_SIZE = 2048;
export const SHADOW_HALF_EXTENT = 16.0;
const SHADOW_NEAR = 1.0;
const SHADOW_FAR = 72.0;
const SUN_DISTANCE = 32.0;

const SHADOW_VERTEX_SHADER = `#version 300 es
layout(location = 0) in vec3 aPosition;

uniform mat4 uLightSpaceMatrix;
uniform mat4 uModel;

void main() {
  gl_Position = uLightSpaceMatrix * uModel * vec4(aPosition, 1.0);
}
`;

const SHADOW_FRAGMENT_SHADER = `#version 300 es
precision mediump float;
void main() {
  // Depth is written automatically.
}
`;

export class ShadowMap {
  readonly texture: WebGLTexture;
  readonly lightSpaceMatrix: Mat4 = new Float32Array(16);

  private readonly framebuffer: WebGLFramebuffer;
  private readonly program: WebGLProgram;
  private readonly lightSpaceLoc: WebGLUniformLocation;
  private readonly modelLoc: WebGLUniformLocation;
  private readonly sunDir: readonly [number, number, number];
  private readonly lightView: Mat4 = new Float32Array(16);
  private readonly lightProj: Mat4 = new Float32Array(16);
  private readonly tempEye: [number, number, number] = [0, 0, 0];
  private readonly tempTarget: [number, number, number] = [0, 0, 0];
  private readonly worldUp: Vec3 = [0, 1, 0];

  constructor(gl: WebGL2RenderingContext, sunDirection: Vec3) {
    const len = Math.hypot(sunDirection[0], sunDirection[1], sunDirection[2]) || 1;
    this.sunDir = [sunDirection[0] / len, sunDirection[1] / len, sunDirection[2] / len];

    this.program = createProgram(gl, SHADOW_VERTEX_SHADER, SHADOW_FRAGMENT_SHADER);
    const lightSpaceLoc = gl.getUniformLocation(this.program, "uLightSpaceMatrix");
    const modelLoc = gl.getUniformLocation(this.program, "uModel");
    if (lightSpaceLoc === null || modelLoc === null) {
      throw new Error("Failed to locate shadow shader uniforms.");
    }
    this.lightSpaceLoc = lightSpaceLoc;
    this.modelLoc = modelLoc;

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

  begin(gl: WebGL2RenderingContext, centerX: number, centerZ: number): void {
    // Build initial light view centered on player.
    this.tempTarget[0] = centerX;
    this.tempTarget[1] = 0;
    this.tempTarget[2] = centerZ;
    this.tempEye[0] = centerX + this.sunDir[0] * SUN_DISTANCE;
    this.tempEye[1] = this.sunDir[1] * SUN_DISTANCE;
    this.tempEye[2] = centerZ + this.sunDir[2] * SUN_DISTANCE;
    lookAtInto(this.lightView, this.tempEye, this.tempTarget, this.worldUp);

    // Snap orthographic window to shadow-map texel grid to prevent shimmering.
    const texelSize = (SHADOW_HALF_EXTENT * 2) / SHADOW_MAP_SIZE;
    const tx = this.lightView[12];
    const ty = this.lightView[13];
    this.lightView[12] = Math.round(tx / texelSize) * texelSize;
    this.lightView[13] = Math.round(ty / texelSize) * texelSize;

    multiplyInto(this.lightSpaceMatrix, this.lightProj, this.lightView);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.viewport(0, 0, SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.cullFace(gl.BACK);

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.lightSpaceLoc, false, this.lightSpaceMatrix);
  }

  draw(gl: WebGL2RenderingContext, mesh: Mesh, model: Mat4): void {
    gl.uniformMatrix4fv(this.modelLoc, false, model);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  end(gl: WebGL2RenderingContext): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}
