export interface Mesh {
  readonly vao: WebGLVertexArrayObject;
  readonly vertexBuffer: WebGLBuffer;
  readonly indexBuffer: WebGLBuffer;
  readonly indexCount: number;
}

// Interleaved position (x, y, z), face normal (nx, ny, nz), and UV (u, v).
// Each face uses counter-clockwise winding when viewed from outside.
const CUBE_VERTICES = new Float32Array([
  // Front (+Z)
  -0.5, -0.5,  0.5,  0,  0,  1,  0, 0,
   0.5, -0.5,  0.5,  0,  0,  1,  1, 0,
   0.5,  0.5,  0.5,  0,  0,  1,  1, 1,
  -0.5,  0.5,  0.5,  0,  0,  1,  0, 1,

  // Back (-Z)
   0.5, -0.5, -0.5,  0,  0, -1,  0, 0,
  -0.5, -0.5, -0.5,  0,  0, -1,  1, 0,
  -0.5,  0.5, -0.5,  0,  0, -1,  1, 1,
   0.5,  0.5, -0.5,  0,  0, -1,  0, 1,

  // Right (+X)
   0.5, -0.5,  0.5,  1,  0,  0,  0, 0,
   0.5, -0.5, -0.5,  1,  0,  0,  1, 0,
   0.5,  0.5, -0.5,  1,  0,  0,  1, 1,
   0.5,  0.5,  0.5,  1,  0,  0,  0, 1,

  // Left (-X)
  -0.5, -0.5, -0.5, -1,  0,  0,  0, 0,
  -0.5, -0.5,  0.5, -1,  0,  0,  1, 0,
  -0.5,  0.5,  0.5, -1,  0,  0,  1, 1,
  -0.5,  0.5, -0.5, -1,  0,  0,  0, 1,

  // Top (+Y)
  -0.5,  0.5,  0.5,  0,  1,  0,  0, 0,
   0.5,  0.5,  0.5,  0,  1,  0,  1, 0,
   0.5,  0.5, -0.5,  0,  1,  0,  1, 1,
  -0.5,  0.5, -0.5,  0,  1,  0,  0, 1,

  // Bottom (-Y)
  -0.5, -0.5, -0.5,  0, -1,  0,  0, 0,
   0.5, -0.5, -0.5,  0, -1,  0,  1, 0,
   0.5, -0.5,  0.5,  0, -1,  0,  1, 1,
  -0.5, -0.5,  0.5,  0, -1,  0,  0, 1,
]);

const CUBE_INDICES = new Uint16Array([
   0,  1,  2,   0,  2,  3, // Front
   4,  5,  6,   4,  6,  7, // Back
   8,  9, 10,   8, 10, 11, // Right
  12, 13, 14,  12, 14, 15, // Left
  16, 17, 18,  16, 18, 19, // Top
  20, 21, 22,  20, 22, 23, // Bottom
]);

const BYTES_PER_FLOAT = Float32Array.BYTES_PER_ELEMENT;
const STRIDE_BYTES = 8 * BYTES_PER_FLOAT;

export function createCubeMesh(gl: WebGL2RenderingContext): Mesh {
  const vao = gl.createVertexArray();
  if (vao === null) {
    throw new Error("Failed to create vertex array object.");
  }

  const vertexBuffer = gl.createBuffer();
  const indexBuffer = gl.createBuffer();
  if (vertexBuffer === null || indexBuffer === null) {
    gl.deleteVertexArray(vao);
    if (vertexBuffer !== null) gl.deleteBuffer(vertexBuffer);
    if (indexBuffer !== null) gl.deleteBuffer(indexBuffer);
    throw new Error("Failed to create GPU buffers for cube mesh.");
  }

  gl.bindVertexArray(vao);

  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, CUBE_VERTICES, gl.STATIC_DRAW);

  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE_BYTES, 0);

  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, STRIDE_BYTES, 3 * BYTES_PER_FLOAT);

  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, STRIDE_BYTES, 6 * BYTES_PER_FLOAT);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, CUBE_INDICES, gl.STATIC_DRAW);

  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  return {
    vao,
    vertexBuffer,
    indexBuffer,
    indexCount: CUBE_INDICES.length,
  };
}

export function createCubeVao(gl: WebGL2RenderingContext, base: Mesh): WebGLVertexArrayObject {
  const vao = gl.createVertexArray();
  if (vao === null) {
    throw new Error("Failed to create instanced vertex array object.");
  }

  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, base.vertexBuffer);

  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE_BYTES, 0);

  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, STRIDE_BYTES, 3 * BYTES_PER_FLOAT);

  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, STRIDE_BYTES, 6 * BYTES_PER_FLOAT);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, base.indexBuffer);
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  return vao;
}
