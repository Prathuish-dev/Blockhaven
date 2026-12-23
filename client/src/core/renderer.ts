import { type Mat4, type Vec3 } from "./math.js";
import { type Mesh } from "./mesh.js";
import { createProgram } from "./shader.js";

const VERTEX_SHADER_SOURCE = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;

uniform mat4 uModel;
uniform mat4 uViewProjection;

out vec3 vNormal;

void main() {
  vNormal = mat3(transpose(inverse(uModel))) * aNormal;
  gl_Position = uViewProjection * uModel * vec4(aPosition, 1.0);
}
`;

const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec3 vNormal;

uniform vec3 uLightDirection;
uniform vec3 uBaseColor;

out vec4 fragColor;

void main() {
  vec3 normal = normalize(vNormal);
  vec3 lightDir = normalize(uLightDirection);
  float ambient = 0.28;
  float diffuse = max(dot(normal, lightDir), 0.0) * 0.72;
  vec3 litColor = uBaseColor * (ambient + diffuse);
  fragColor = vec4(litColor, 1.0);
}
`;

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly modelLoc: WebGLUniformLocation;
  private readonly viewProjectionLoc: WebGLUniformLocation;
  private readonly baseColorLoc: WebGLUniformLocation;
  private currentAspect = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2");
    if (gl === null) {
      throw new Error("WebGL2 is unavailable in this browser or device.");
    }

    this.gl = gl;
    this.program = createProgram(gl, VERTEX_SHADER_SOURCE, FRAGMENT_SHADER_SOURCE);

    const modelLoc = gl.getUniformLocation(this.program, "uModel");
    const viewProjectionLoc = gl.getUniformLocation(this.program, "uViewProjection");
    const lightDirLoc = gl.getUniformLocation(this.program, "uLightDirection");
    const baseColorLoc = gl.getUniformLocation(this.program, "uBaseColor");

    if (
      modelLoc === null ||
      viewProjectionLoc === null ||
      lightDirLoc === null ||
      baseColorLoc === null
    ) {
      throw new Error("Failed to locate required shader uniforms.");
    }

    this.modelLoc = modelLoc;
    this.viewProjectionLoc = viewProjectionLoc;
    this.baseColorLoc = baseColorLoc;

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    gl.clearColor(0.52, 0.72, 0.92, 1.0);

    gl.useProgram(this.program);
    gl.uniform3f(lightDirLoc, 0.55, 0.85, 0.45);
  }

  get aspect(): number {
    return this.currentAspect;
  }

  resize(width: number, height: number): void {
    const safeWidth = Math.max(1, Math.round(width));
    const safeHeight = Math.max(1, Math.round(height));

    this.canvas.width = safeWidth;
    this.canvas.height = safeHeight;
    this.gl.viewport(0, 0, safeWidth, safeHeight);
    this.currentAspect = safeWidth / safeHeight;
  }

  beginFrame(viewProjection: Mat4): void {
    const gl = this.gl;
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.viewProjectionLoc, false, viewProjection);
  }

  draw(mesh: Mesh, model: Mat4, color: Vec3): void {
    const gl = this.gl;
    gl.uniformMatrix4fv(this.modelLoc, false, model);
    gl.uniform3f(this.baseColorLoc, color[0], color[1], color[2]);

    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
  }
}
