export interface TextureSet {
  readonly white: WebGLTexture;
  readonly grass: WebGLTexture;
  readonly soil: WebGLTexture;
  readonly wood: WebGLTexture;
  readonly brick: WebGLTexture;
  readonly face: WebGLTexture;
}

interface AnisotropyExtension {
  readonly MAX_TEXTURE_MAX_ANISOTROPY_EXT: number;
  readonly TEXTURE_MAX_ANISOTROPY_EXT: number;
}

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return (): number => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function uploadCanvasTexture(
  gl: WebGL2RenderingContext,
  canvas: HTMLCanvasElement,
  repeat: boolean,
  anisoExt: AnisotropyExtension | null,
  maxAniso: number,
): WebGLTexture {
  const texture = gl.createTexture();
  if (texture === null) {
    throw new Error("Failed to create WebGL texture.");
  }

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.generateMipmap(gl.TEXTURE_2D);

  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  if (anisoExt !== null && maxAniso > 1) {
    gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
  }

  gl.bindTexture(gl.TEXTURE_2D, null);
  return texture;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx === null) {
    throw new Error("Failed to create 2D canvas context for procedural textures.");
  }
  return [canvas, ctx];
}

function buildWhiteCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(2);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 2, 2);
  return canvas;
}

function buildGrassCanvas(): HTMLCanvasElement {
  const size = 256;
  const rand = createSeededRandom(101);
  const [canvas, ctx] = makeCanvas(size);

  ctx.fillStyle = "#dcdcdc";
  ctx.fillRect(0, 0, size, size);

  // Subtle soil/turf patches (grayscale so object tint supplies the grass hue)
  for (let i = 0; i < 600; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 4 + rand() * 14;
    const shade = Math.round(188 + rand() * 54);
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.25)`;
    ctx.fillRect(x, y, r, r);
  }

  // Crisp blade strokes
  for (let i = 0; i < 1800; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 3 + rand() * 6;
    const shade = Math.round(150 + rand() * 98);
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.55)`;
    ctx.fillRect(x, y, 2, len);
  }

  return canvas;
}

function buildWoodCanvas(): HTMLCanvasElement {
  const size = 256;
  const rand = createSeededRandom(202);
  const [canvas, ctx] = makeCanvas(size);

  const plankCount = 4;
  const plankHeight = size / plankCount;

  for (let p = 0; p < plankCount; p += 1) {
    const y0 = p * plankHeight;
    const base = Math.round(205 + (rand() - 0.5) * 40);
    ctx.fillStyle = `rgb(${base}, ${base}, ${base})`;
    ctx.fillRect(0, y0, size, plankHeight);

    // Subtle horizontal grain lines
    for (let g = 0; g < 26; g += 1) {
      const gy = y0 + rand() * plankHeight;
      const gShade = Math.round(base + (rand() - 0.5) * 48);
      ctx.fillStyle = `rgba(${gShade}, ${gShade}, ${gShade}, 0.35)`;
      ctx.fillRect(0, gy, size, 1 + Math.floor(rand() * 2));
    }

    // Plank seam
    ctx.fillStyle = "rgba(70, 65, 60, 0.85)";
    ctx.fillRect(0, y0, size, 3);

    // Staggered vertical plank joint
    const jointX = Math.floor(((p * 0.5 + 0.25) % 1) * size);
    ctx.fillRect(jointX, y0, 3, plankHeight);
  }

  return canvas;
}

function buildBrickCanvas(): HTMLCanvasElement {
  const size = 256;
  const rand = createSeededRandom(303);
  const [canvas, ctx] = makeCanvas(size);

  // Mortar background
  ctx.fillStyle = "#b8b4ac";
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;
  const mortar = 4;

  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      const bx = c * colW + offset + mortar * 0.5;
      const by = r * rowH + mortar * 0.5;
      const bw = colW - mortar;
      const bh = rowH - mortar;

      const base = Math.round(200 + (rand() - 0.5) * 52);
      ctx.fillStyle = `rgb(${base}, ${base}, ${base})`;
      ctx.fillRect(bx, by, bw, bh);

      // Subtle speckling inside each brick
      for (let s = 0; s < 10; s += 1) {
        const sx = bx + rand() * bw;
        const sy = by + rand() * bh;
        const shade = Math.round(base + (rand() - 0.5) * 44);
        ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.45)`;
        ctx.fillRect(sx, sy, 3 + rand() * 5, 2 + rand() * 4);
      }
    }
  }

  return canvas;
}

function buildSoilCanvas(): HTMLCanvasElement {
  const size = 256;
  const rand = createSeededRandom(404);
  const [canvas, ctx] = makeCanvas(size);

  ctx.fillStyle = "#b89f82";
  ctx.fillRect(0, 0, size, size);

  // Soft earth clods
  for (let i = 0; i < 650; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 4 + rand() * 14;
    const warm = Math.round(145 + rand() * 60);
    const green = Math.round(warm * 0.8);
    const blue = Math.round(warm * 0.62);
    ctx.fillStyle = `rgba(${warm}, ${green}, ${blue}, 0.35)`;
    ctx.fillRect(x, y, r, r);
  }

  // Tiny pebbles
  for (let i = 0; i < 450; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 2 + rand() * 4;
    const shade = Math.round(115 + rand() * 85);
    ctx.fillStyle = `rgba(${shade}, ${Math.round(shade * 0.92)}, ${Math.round(shade * 0.82)}, 0.55)`;
    ctx.fillRect(x, y, s, s);
  }

  return canvas;
}

function buildFaceCanvas(): HTMLCanvasElement {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);

  // White base so the player's skin tint shows through cleanly
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);

  // Two eyes
  ctx.fillStyle = "#1c2029";
  ctx.fillRect(26, 44, 20, 22);
  ctx.fillRect(82, 44, 20, 22);

  // Small eye highlights
  ctx.fillStyle = "#e8eef5";
  ctx.fillRect(29, 47, 6, 6);
  ctx.fillRect(85, 47, 6, 6);

  // Simple mouth
  ctx.fillStyle = "#5a3a2e";
  ctx.fillRect(42, 86, 44, 10);

  return canvas;
}

export function createTextures(gl: WebGL2RenderingContext): TextureSet {
  const rawExt = gl.getExtension("EXT_texture_filter_anisotropic") as AnisotropyExtension | null;
  let maxAniso = 1;
  if (rawExt !== null) {
    const hwMax = Number(gl.getParameter(rawExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT));
    if (Number.isFinite(hwMax) && hwMax > 1) {
      maxAniso = Math.min(hwMax, 8);
    }
  }

  return {
    white: uploadCanvasTexture(gl, buildWhiteCanvas(), false, null, 1),
    grass: uploadCanvasTexture(gl, buildGrassCanvas(), true, rawExt, maxAniso),
    soil: uploadCanvasTexture(gl, buildSoilCanvas(), true, rawExt, maxAniso),
    wood: uploadCanvasTexture(gl, buildWoodCanvas(), true, rawExt, maxAniso),
    brick: uploadCanvasTexture(gl, buildBrickCanvas(), true, rawExt, maxAniso),
    face: uploadCanvasTexture(gl, buildFaceCanvas(), false, null, 1),
  };
}
