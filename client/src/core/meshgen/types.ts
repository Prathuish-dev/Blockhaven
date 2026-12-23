// Interleaved vertex format for procedural organic meshes:
// pos (3) + normal (3) + uv (2) + vertexInfo (ao, windWeight) (2) = 10 floats (40 bytes)
export const ORGANIC_VERTEX_FLOATS = 10;
export const ORGANIC_VERTEX_STRIDE = ORGANIC_VERTEX_FLOATS * Float32Array.BYTES_PER_ELEMENT;

export interface MeshData {
  readonly vertices: Float32Array;
  readonly indices: Uint16Array;
  readonly triangleCount: number;
}

export interface GpuMesh {
  readonly vao: WebGLVertexArrayObject;
  readonly vertexBuffer: WebGLBuffer;
  readonly indexBuffer: WebGLBuffer;
  readonly indexCount: number;
  readonly triangleCount: number;
}

export class MeshBuilder {
  private readonly verts: number[] = [];
  private readonly inds: number[] = [];

  get vertexCount(): number {
    return this.verts.length / ORGANIC_VERTEX_FLOATS;
  }

  addVertex(
    px: number,
    py: number,
    pz: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    ao: number,
    windWeight: number,
  ): number {
    const idx = this.vertexCount;
    this.verts.push(px, py, pz, nx, ny, nz, u, v, ao, windWeight);
    return idx;
  }

  addTriangle(a: number, b: number, c: number): void {
    this.inds.push(a, b, c);
  }

  addQuad(a: number, b: number, c: number, d: number): void {
    this.inds.push(a, b, c, a, c, d);
  }

  build(): MeshData {
    return {
      vertices: new Float32Array(this.verts),
      indices: new Uint16Array(this.inds),
      triangleCount: this.inds.length / 3,
    };
  }
}

function bindOrganicAttributes(gl: WebGL2RenderingContext, vertexBuffer: WebGLBuffer): void {
  const bytesPerFloat = Float32Array.BYTES_PER_ELEMENT;
  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);

  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, ORGANIC_VERTEX_STRIDE, 0);

  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, ORGANIC_VERTEX_STRIDE, 3 * bytesPerFloat);

  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, ORGANIC_VERTEX_STRIDE, 6 * bytesPerFloat);

  gl.enableVertexAttribArray(9);
  gl.vertexAttribPointer(9, 2, gl.FLOAT, false, ORGANIC_VERTEX_STRIDE, 8 * bytesPerFloat);
}

export function uploadMeshData(gl: WebGL2RenderingContext, data: MeshData): GpuMesh {
  const vao = gl.createVertexArray();
  const vertexBuffer = gl.createBuffer();
  const indexBuffer = gl.createBuffer();
  if (vao === null || vertexBuffer === null || indexBuffer === null) {
    if (vao !== null) gl.deleteVertexArray(vao);
    if (vertexBuffer !== null) gl.deleteBuffer(vertexBuffer);
    if (indexBuffer !== null) gl.deleteBuffer(indexBuffer);
    throw new Error("Failed to allocate GPU buffers for procedural mesh.");
  }

  gl.bindVertexArray(vao);
  bindOrganicAttributes(gl, vertexBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, data.vertices, gl.STATIC_DRAW);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);

  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  return {
    vao,
    vertexBuffer,
    indexBuffer,
    indexCount: data.indices.length,
    triangleCount: data.triangleCount,
  };
}

export function createInstancedVaoForGpuMesh(
  gl: WebGL2RenderingContext,
  mesh: GpuMesh,
): WebGLVertexArrayObject {
  const vao = gl.createVertexArray();
  if (vao === null) {
    throw new Error("Failed to create instanced VAO for procedural mesh.");
  }

  gl.bindVertexArray(vao);
  bindOrganicAttributes(gl, mesh.vertexBuffer);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);

  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  return vao;
}
