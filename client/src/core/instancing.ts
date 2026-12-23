import { type Mat4, type Vec3 } from "./math.js";

// Per-instance layout: mat4 model (16 floats) + vec3 color (3) + float swayWeight (1) + float phase (1)
export const INSTANCE_FLOATS = 21;
const INSTANCE_STRIDE_BYTES = INSTANCE_FLOATS * Float32Array.BYTES_PER_ELEMENT;

export class InstanceBuffer {
  readonly buffer: WebGLBuffer;
  data: Float32Array;
  count = 0;
  private capacity: number;

  constructor(private readonly gl: WebGL2RenderingContext, initialCapacity: number) {
    const buffer = gl.createBuffer();
    if (buffer === null) {
      throw new Error("Failed to create GPU instance buffer.");
    }
    this.buffer = buffer;
    this.capacity = Math.max(1, initialCapacity);
    this.data = new Float32Array(this.capacity * INSTANCE_FLOATS);

    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  reset(): void {
    this.count = 0;
  }

  private ensureCapacity(requiredCount: number): void {
    if (requiredCount <= this.capacity) {
      return;
    }
    let nextCapacity = this.capacity;
    while (nextCapacity < requiredCount) {
      nextCapacity *= 2;
    }
    const nextData = new Float32Array(nextCapacity * INSTANCE_FLOATS);
    nextData.set(this.data);
    this.data = nextData;
    this.capacity = nextCapacity;
  }

  push(model: Mat4, color: Vec3, swayWeight: number, phase: number): void {
    this.ensureCapacity(this.count + 1);
    const offset = this.count * INSTANCE_FLOATS;
    this.data.set(model, offset);
    this.data[offset + 16] = color[0];
    this.data[offset + 17] = color[1];
    this.data[offset + 18] = color[2];
    this.data[offset + 19] = swayWeight;
    this.data[offset + 20] = phase;
    this.count += 1;
  }

  upload(): void {
    if (this.count === 0) {
      return;
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      this.data.subarray(0, this.count * INSTANCE_FLOATS),
      gl.DYNAMIC_DRAW,
    );
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }
}

export function attachInstanceAttributes(
  gl: WebGL2RenderingContext,
  vao: WebGLVertexArrayObject,
  instanceBuffer: InstanceBuffer,
): void {
  const bytesPerFloat = Float32Array.BYTES_PER_ELEMENT;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer.buffer);

  // Locations 3..6: mat4 instance model
  for (let col = 0; col < 4; col += 1) {
    const loc = 3 + col;
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, INSTANCE_STRIDE_BYTES, col * 4 * bytesPerFloat);
    gl.vertexAttribDivisor(loc, 1);
  }

  // Location 7: vec3 instance color
  gl.enableVertexAttribArray(7);
  gl.vertexAttribPointer(7, 3, gl.FLOAT, false, INSTANCE_STRIDE_BYTES, 16 * bytesPerFloat);
  gl.vertexAttribDivisor(7, 1);

  // Location 8: vec2 (swayWeight, phase)
  gl.enableVertexAttribArray(8);
  gl.vertexAttribPointer(8, 2, gl.FLOAT, false, INSTANCE_STRIDE_BYTES, 19 * bytesPerFloat);
  gl.vertexAttribDivisor(8, 1);

  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
}
