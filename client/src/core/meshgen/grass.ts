import { MeshBuilder, type MeshData } from "./types.js";

// Single curved, tapered grass blade: 7 vertices, 5 triangles (budget <= 10).
// Two-sided rendering is enabled during grass draw.
export function generateGrassBlade(): MeshData {
  const builder = new MeshBuilder();
  const segments = 3;
  const baseWidth = 0.085;
  const height = 1.0;
  const curveLean = 0.22;

  const rowLeft: number[] = [];
  const rowRight: number[] = [];

  for (let s = 0; s < segments; s += 1) {
    const t = s / segments;
    const y = t * height;
    const z = t * t * curveLean;
    const halfW = baseWidth * (1 - t * 0.78) * 0.5;
    const ao = 0.45 + t * 0.55; // Darker at root, brighter at tip
    const windWeight = t * t; // Bends more toward the tip

    // Slight upward-tilted normal for soft blade lighting
    const ny = 0.45 + t * 0.35;
    const nz = Math.sqrt(Math.max(0.01, 1 - ny * ny));

    rowLeft.push(builder.addVertex(-halfW, y, z, 0, ny, nz, 0, t, ao, windWeight));
    rowRight.push(builder.addVertex(halfW, y, z, 0, ny, nz, 1, t, ao, windWeight));
  }

  // Tip vertex
  const tipIdx = builder.addVertex(0, height, curveLean * 1.15, 0, 0.85, 0.52, 0.5, 1, 1.0, 1.0);

  for (let s = 0; s < segments - 1; s += 1) {
    builder.addQuad(rowLeft[s], rowRight[s], rowRight[s + 1], rowLeft[s + 1]);
  }
  builder.addTriangle(rowLeft[segments - 1], rowRight[segments - 1], tipIdx);

  return builder.build();
}
