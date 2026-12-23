import { fbm2D } from "./noise.js";

export interface TextureSet {
  readonly white: WebGLTexture;
  readonly grass: WebGLTexture;
  readonly soil: WebGLTexture;
  readonly wood: WebGLTexture;
  readonly brick: WebGLTexture;
  readonly face: WebGLTexture;
  readonly bark: WebGLTexture;
  readonly birchBark: WebGLTexture;
  readonly barkNormal: WebGLTexture;
  readonly leaf: WebGLTexture;
  readonly rock: WebGLTexture;
  readonly rockNormal: WebGLTexture;
  readonly flatNormal: WebGLTexture;
}

interface AnisotropyExtension {
  readonly MAX_TEXTURE_MAX_ANISOTROPY_EXT: number;
  readonly TEXTURE_MAX_ANISOTROPY_EXT: number;
}

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function setupSampling(
  gl: WebGL2RenderingContext,
  repeat: boolean,
  anisoExt: AnisotropyExtension | null,
  maxAniso: number,
): void {
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  if (anisoExt !== null && maxAniso > 1) {
    gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
  }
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
  setupSampling(gl, repeat, anisoExt, maxAniso);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return texture;
}

// Custom alpha-preserving mipmap chain so cutout leaves never disappear at a distance.
function uploadAlphaCutoutTexture(
  gl: WebGL2RenderingContext,
  canvas: HTMLCanvasElement,
  anisoExt: AnisotropyExtension | null,
  maxAniso: number,
): WebGLTexture {
  const texture = gl.createTexture();
  if (texture === null) {
    throw new Error("Failed to create WebGL cutout texture.");
  }

  const ctx = canvas.getContext("2d");
  if (ctx === null) {
    throw new Error("Failed to read cutout texture pixels.");
  }

  let w = canvas.width;
  let h = canvas.height;
  let data = new Uint8Array(ctx.getImageData(0, 0, w, h).data);

  // Measure target opaque coverage at mip 0
  let opaqueCount = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] >= 110) opaqueCount += 1;
  }
  const targetCoverage = opaqueCount / (w * h);

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);

  let level = 0;
  while (true) {
    gl.texImage2D(gl.TEXTURE_2D, level, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    if (w === 1 && h === 1) {
      break;
    }

    const nw = Math.max(1, w >> 1);
    const nh = Math.max(1, h >> 1);
    const next = new Uint8Array(nw * nh * 4);

    for (let y = 0; y < nh; y += 1) {
      for (let x = 0; x < nw; x += 1) {
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        let weightSum = 0;
        for (let dy = 0; dy < 2; dy += 1) {
          for (let dx = 0; dx < 2; dx += 1) {
            const sx = Math.min(w - 1, x * 2 + dx);
            const sy = Math.min(h - 1, y * 2 + dy);
            const si = (sy * w + sx) * 4;
            const sa = data[si + 3];
            const wt = sa > 16 ? sa : 1;
            r += data[si] * wt;
            g += data[si + 1] * wt;
            b += data[si + 2] * wt;
            a += sa;
            weightSum += wt;
          }
        }
        const di = (y * nw + x) * 4;
        next[di] = Math.round(r / weightSum);
        next[di + 1] = Math.round(g / weightSum);
        next[di + 2] = Math.round(b / weightSum);
        next[di + 3] = Math.min(255, Math.round(a * 0.25));
      }
    }

    // Boost alpha slightly per mip level to preserve cutout coverage at distance
    if (targetCoverage > 0.05) {
      let cov = 0;
      for (let i = 3; i < next.length; i += 4) {
        if (next[i] >= 110) cov += 1;
      }
      const curCoverage = cov / (nw * nh);
      if (curCoverage > 0.01 && curCoverage < targetCoverage) {
        const boost = Math.min(1.65, 1 + (targetCoverage - curCoverage) * 2.2);
        for (let i = 3; i < next.length; i += 4) {
          next[i] = Math.min(255, Math.round(next[i] * boost));
        }
      }
    }

    w = nw;
    h = nh;
    data = next;
    level += 1;
  }

  setupSampling(gl, false, anisoExt, maxAniso);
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

function buildNormalCanvasFromHeight(heightData: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const out = img.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heightData[wy * size + wx];
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nx = -dx;
      const ny = dy;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      const i = (y * size + x) * 4;
      out[i] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

function buildSolidColorCanvas(color: string): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(2);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 2, 2);
  return canvas;
}

function buildGrassCanvas(): HTMLCanvasElement {
  const size = 256;
  const rand = createSeededRandom(101);
  const [canvas, ctx] = makeCanvas(size);
  ctx.fillStyle = "#dcdcdc";
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 600; i += 1) {
    const shade = Math.round(188 + rand() * 54);
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.25)`;
    ctx.fillRect(rand() * size, rand() * size, 4 + rand() * 14, 4 + rand() * 14);
  }
  for (let i = 0; i < 1800; i += 1) {
    const shade = Math.round(150 + rand() * 98);
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.55)`;
    ctx.fillRect(rand() * size, rand() * size, 2, 3 + rand() * 6);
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

    for (let g = 0; g < 26; g += 1) {
      const gShade = Math.round(base + (rand() - 0.5) * 48);
      ctx.fillStyle = `rgba(${gShade}, ${gShade}, ${gShade}, 0.35)`;
      ctx.fillRect(0, y0 + rand() * plankHeight, size, 1 + Math.floor(rand() * 2));
    }

    ctx.fillStyle = "rgba(70, 65, 60, 0.85)";
    ctx.fillRect(0, y0, size, 3);
    ctx.fillRect(Math.floor(((p * 0.5 + 0.25) % 1) * size), y0, 3, plankHeight);
  }
  return canvas;
}

function buildBrickCanvas(): HTMLCanvasElement {
  const size = 256;
  const rand = createSeededRandom(303);
  const [canvas, ctx] = makeCanvas(size);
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

      for (let s = 0; s < 10; s += 1) {
        const shade = Math.round(base + (rand() - 0.5) * 44);
        ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.45)`;
        ctx.fillRect(bx + rand() * bw, by + rand() * bh, 3 + rand() * 5, 2 + rand() * 4);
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

  for (let i = 0; i < 650; i += 1) {
    const warm = Math.round(145 + rand() * 60);
    ctx.fillStyle = `rgba(${warm}, ${Math.round(warm * 0.8)}, ${Math.round(warm * 0.62)}, 0.35)`;
    ctx.fillRect(rand() * size, rand() * size, 4 + rand() * 14, 4 + rand() * 14);
  }
  for (let i = 0; i < 450; i += 1) {
    const shade = Math.round(115 + rand() * 85);
    ctx.fillStyle = `rgba(${shade}, ${Math.round(shade * 0.92)}, ${Math.round(shade * 0.82)}, 0.55)`;
    ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 4, 2 + rand() * 4);
  }
  return canvas;
}

function buildBarkPair(): { albedo: HTMLCanvasElement; normal: HTMLCanvasElement } {
  const size = 256;
  const height = new Float32Array(size * size);
  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const out = img.data;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      const ridge = Math.abs(fbm2D(505, u * 16, v * 3.5, 4));
      const detail = fbm2D(509, u * 28, v * 12, 3) * 0.25;
      const h = Math.max(0, Math.min(1, ridge * 0.95 + detail + 0.15));
      height[y * size + x] = h;

      const c = Math.round(110 + h * 115);
      const i = (y * size + x) * 4;
      out[i] = c;
      out[i + 1] = Math.round(c * 0.88);
      out[i + 2] = Math.round(c * 0.74);
      out[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { albedo: canvas, normal: buildNormalCanvasFromHeight(height, size, 3.2) };
}

function buildBirchBarkCanvas(): HTMLCanvasElement {
  const size = 256;
  const rand = createSeededRandom(606);
  const [canvas, ctx] = makeCanvas(size);
  ctx.fillStyle = "#e6e2da";
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 120; i += 1) {
    const shade = Math.round(205 + rand() * 38);
    ctx.fillStyle = `rgba(${shade}, ${shade - 4}, ${shade - 10}, 0.35)`;
    ctx.fillRect(0, rand() * size, size, 2 + rand() * 6);
  }
  // Characteristic dark horizontal lenticel dashes
  for (let i = 0; i < 85; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 10 + rand() * 44;
    const h = 2 + rand() * 5;
    const dark = Math.round(42 + rand() * 55);
    ctx.fillStyle = `rgba(${dark}, ${dark - 4}, ${dark - 6}, 0.85)`;
    ctx.fillRect(x, y, w, h);
  }
  return canvas;
}

function buildRockPair(): { albedo: HTMLCanvasElement; normal: HTMLCanvasElement } {
  const size = 256;
  const height = new Float32Array(size * size);
  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const out = img.data;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      const n1 = fbm2D(707, u * 6, v * 6, 4);
      const n2 = fbm2D(719, u * 18, v * 18, 3) * 0.3;
      const h = Math.max(0, Math.min(1, 0.5 + n1 * 0.6 + n2));
      height[y * size + x] = h;

      const c = Math.round(135 + h * 95);
      const i = (y * size + x) * 4;
      out[i] = c;
      out[i + 1] = c;
      out[i + 2] = Math.round(c * 0.96);
      out[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { albedo: canvas, normal: buildNormalCanvasFromHeight(height, size, 3.6) };
}

function buildLeafCutoutCanvas(): HTMLCanvasElement {
  const size = 128;
  const rand = createSeededRandom(808);
  const [canvas, ctx] = makeCanvas(size);

  // Draw leaf cluster into an offscreen mask
  const [maskCanvas, mctx] = makeCanvas(size);
  mctx.clearRect(0, 0, size, size);

  const leafCount = 9;
  for (let i = 0; i < leafCount; i += 1) {
    const angle = (i / leafCount) * Math.PI * 2 + (rand() - 0.5) * 0.45;
    const dist = 16 + rand() * 24;
    const cx = size * 0.5 + Math.cos(angle) * dist;
    const cy = size * 0.5 + Math.sin(angle) * dist;
    const rx = 14 + rand() * 10;
    const ry = 22 + rand() * 12;

    mctx.save();
    mctx.translate(cx, cy);
    mctx.rotate(angle + Math.PI * 0.5 + (rand() - 0.5) * 0.5);

    const g = Math.round(180 + rand() * 68);
    const r = Math.round(g * (0.72 + rand() * 0.16));
    const b = Math.round(g * (0.58 + rand() * 0.14));
    mctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    mctx.beginPath();
    mctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    mctx.fill();

    // Central vein
    mctx.strokeStyle = `rgb(${Math.round(r * 0.65)}, ${Math.round(g * 0.7)}, ${Math.round(b * 0.62)})`;
    mctx.lineWidth = 2;
    mctx.beginPath();
    mctx.moveTo(0, -ry * 0.85);
    mctx.lineTo(0, ry * 0.85);
    mctx.stroke();

    mctx.restore();
  }

  // Copy pixels, filling transparent texels with leaf green to eliminate pale halos!
  const maskImg = mctx.getImageData(0, 0, size, size);
  const px = maskImg.data;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 20) {
      px[i] = 145;
      px[i + 1] = 195;
      px[i + 2] = 120;
      px[i + 3] = 0;
    }
  }
  ctx.putImageData(maskImg, 0, 0);
  return canvas;
}

function buildFaceCanvas(): HTMLCanvasElement {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = "#1c2029";
  ctx.fillRect(26, 44, 20, 22);
  ctx.fillRect(82, 44, 20, 22);

  ctx.fillStyle = "#e8eef5";
  ctx.fillRect(29, 47, 6, 6);
  ctx.fillRect(85, 47, 6, 6);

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

  const barkPair = buildBarkPair();
  const rockPair = buildRockPair();

  return {
    white: uploadCanvasTexture(gl, buildSolidColorCanvas("#ffffff"), false, null, 1),
    grass: uploadCanvasTexture(gl, buildGrassCanvas(), true, rawExt, maxAniso),
    soil: uploadCanvasTexture(gl, buildSoilCanvas(), true, rawExt, maxAniso),
    wood: uploadCanvasTexture(gl, buildWoodCanvas(), true, rawExt, maxAniso),
    brick: uploadCanvasTexture(gl, buildBrickCanvas(), true, rawExt, maxAniso),
    face: uploadCanvasTexture(gl, buildFaceCanvas(), false, null, 1),
    bark: uploadCanvasTexture(gl, barkPair.albedo, true, rawExt, maxAniso),
    birchBark: uploadCanvasTexture(gl, buildBirchBarkCanvas(), true, rawExt, maxAniso),
    barkNormal: uploadCanvasTexture(gl, barkPair.normal, true, rawExt, maxAniso),
    leaf: uploadAlphaCutoutTexture(gl, buildLeafCutoutCanvas(), rawExt, maxAniso),
    rock: uploadCanvasTexture(gl, rockPair.albedo, true, rawExt, maxAniso),
    rockNormal: uploadCanvasTexture(gl, rockPair.normal, true, rawExt, maxAniso),
    flatNormal: uploadCanvasTexture(gl, buildSolidColorCanvas("#8080ff"), false, null, 1),
  };
}
