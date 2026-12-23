import { type Mat4, lookAt, multiply, perspective } from "./math.js";
import { type Mesh, createCubeMesh } from "./mesh.js";
import { createProgram } from "./shader.js";

const VERTEX_SHADER_SOURCE = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;

uniform mat4 uModel;
uniform mat4 uViewProjection;

out vec3 vNormal;

void main() {
  vNormal = mat3(uModel) * aNormal;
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
  float ambient = 0.22;
  float diffuse = max(dot(normal, lightDir), 0.0) * 0.78;
  vec3 litColor = uBaseColor * (ambient + diffuse);
  fragColor = vec4(litColor, 1.0);
}
`;

const FOV_RADIANS = (60 * Math.PI) / 180;
const NEAR_PLANE = 0.1;
const FAR_PLANE = 100;

export class Renderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly mesh: Mesh;
  private readonly modelLoc: WebGLUniformLocation;
  private readonly viewProjectionLoc: WebGLUniformLocation;
  private readonly view: Mat4;
  private viewProjection: Mat4;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2");
    if (gl === null) {
      throw new Error("WebGL2 is unavailable in this browser or device.");
    }

    this.gl = gl;
    this.program = createProgram(gl, VERTEX_SHADER_SOURCE, FRAGMENT_SHADER_SOURCE);
    this.mesh = createCubeMesh(gl);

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

    this.view = lookAt([0, 0.8, 3.0], [0, 0, 0], [0, 1, 0]);
    this.viewProjection = multiply(perspective(FOV_RADIANS, 1, NEAR_PLANE, FAR_PLANE), this.view);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    gl.clearColor(0.08, 0.1, 0.14, 1.0);

    gl.useProgram(this.program);
    gl.uniform3f(lightDirLoc, 0.55, 0.8, 0.65);
    gl.uniform3f(baseColorLoc, 0.42, 0.72, 0.92);
  }

  resize(width: number, height: number): void {
    const safeWidth = Math.max(1, Math.round(width));
    const safeHeight = Math.max(1, Math.round(height));

    this.canvas.width = safeWidth;
    this.canvas.height = safeHeight;
    this.gl.viewport(0, 0, safeWidth, safeHeight);

    const aspect = safeWidth / safeHeight;
    const projection = perspective(FOV_RADIANS, aspect, NEAR_PLANE, FAR_PLANE);
    this.viewProjection = multiply(projection, this.view);
  }

  draw(model: Mat4): void {
    const gl = this.gl;
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.modelLoc, false, model);
    gl.uniformMatrix4fv(this.viewProjectionLoc, false, this.viewProjection);

    gl.bindVertexArray(this.mesh.vao);
    gl.drawElements(gl.TRIANGLES, this.mesh.indexCount, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
  }
}
