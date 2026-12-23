import { type AppearanceData, type FaceId } from "../game/appearance.js";
import { createSeededRandom } from "../game/random.js";

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx === null) {
    throw new Error("Failed to create 2D canvas for character textures.");
  }
  return [canvas, ctx];
}

function addFabricNoise(ctx: CanvasRenderingContext2D, size: number, seed: number, alpha: number): void {
  const rand = createSeededRandom(seed);
  for (let i = 0; i < 420; i += 1) {
    const shade = rand() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, ${alpha})`;
    ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 4, 2 + rand() * 4);
  }
}

function drawFace(
  ctx: CanvasRenderingContext2D,
  size: number,
  face: FaceId,
  blink: boolean,
): void {
  // White base tinted by skinTone in shader
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);
  addFabricNoise(ctx, size, 901, 0.03);

  // Eyebrows
  ctx.fillStyle = "#3a281d";
  if (face === "surprised") {
    ctx.fillRect(22, 26, 26, 6);
    ctx.fillRect(80, 26, 26, 6);
  } else if (face === "smile") {
    ctx.fillRect(22, 32, 26, 6);
    ctx.fillRect(80, 32, 26, 6);
  } else {
    ctx.fillRect(22, 36, 26, 6);
    ctx.fillRect(80, 36, 26, 6);
  }

  // Eyes (with pupils & highlights when open, or closed line when blinking)
  if (blink) {
    ctx.fillStyle = "#1c2029";
    ctx.fillRect(24, 54, 22, 5);
    ctx.fillRect(82, 54, 22, 5);
  } else {
    // Sclera
    ctx.fillStyle = "#f4f6fa";
    ctx.fillRect(22, 44, 26, 24);
    ctx.fillRect(80, 44, 26, 24);
    // Pupils
    ctx.fillStyle = "#1b202b";
    ctx.fillRect(30, 48, 14, 18);
    ctx.fillRect(84, 48, 14, 18);
    // Highlights
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(32, 50, 5, 5);
    ctx.fillRect(86, 50, 5, 5);
  }

  // Mouth
  ctx.fillStyle = "#5c3329";
  if (face === "smile") {
    ctx.fillRect(42, 86, 44, 7);
    ctx.fillRect(36, 80, 8, 8);
    ctx.fillRect(84, 80, 8, 8);
  } else if (face === "surprised") {
    ctx.fillStyle = "#3c1f1a";
    ctx.fillRect(50, 82, 28, 22);
    ctx.fillStyle = "#8a4840";
    ctx.fillRect(56, 94, 16, 6);
  } else {
    ctx.fillRect(46, 88, 36, 6);
  }
}

function drawShirt(ctx: CanvasRenderingContext2D, size: number): void {
  // Neutral bright base tinted by shirtColor in shader
  ctx.fillStyle = "#ececec";
  ctx.fillRect(0, 0, size, size);
  addFabricNoise(ctx, size, 902, 0.06);

  // Subtle weave stripes
  ctx.fillStyle = "rgba(0, 0, 0, 0.04)";
  for (let y = 0; y < size; y += 8) {
    ctx.fillRect(0, y, size, 2);
  }

  // Collar band at top
  ctx.fillStyle = "#c8c8c8";
  ctx.fillRect(0, 0, size, 12);
  ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
  ctx.fillRect(size * 0.36, 0, size * 0.28, 18);

  // Bottom hem seam
  ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
  ctx.fillRect(0, size - 12, size, 12);
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.fillRect(0, size - 15, size, 3);
}

function drawPants(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.fillStyle = "#e4e4e4";
  ctx.fillRect(0, 0, size, size);
  addFabricNoise(ctx, size, 903, 0.07);

  // Belt at top
  ctx.fillStyle = "#3f3834";
  ctx.fillRect(0, 0, size, 14);
  ctx.fillStyle = "#d8b85a";
  ctx.fillRect(size * 0.42, 2, size * 0.16, 10);

  // Cuff hem at bottom
  ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
  ctx.fillRect(0, size - 10, size, 10);
}

function drawShoe(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.fillStyle = "#eaeaea";
  ctx.fillRect(0, 0, size, size);
  addFabricNoise(ctx, size, 904, 0.06);

  // Distinct lighter sole band along the bottom
  ctx.fillStyle = "#f2f2ee";
  ctx.fillRect(0, size - 24, size, 24);
  ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
  ctx.fillRect(0, size - 26, size, 4);

  // Subtle laces hint near top
  ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
  ctx.fillRect(size * 0.28, 18, size * 0.44, 6);
  ctx.fillRect(size * 0.3, 32, size * 0.4, 6);
}

function upload(gl: WebGL2RenderingContext, tex: WebGLTexture, canvas: HTMLCanvasElement): void {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.bindTexture(gl.TEXTURE_2D, null);
}

function createTex(gl: WebGL2RenderingContext): WebGLTexture {
  const tex = gl.createTexture();
  if (tex === null) {
    throw new Error("Failed to create character WebGL texture.");
  }
  return tex;
}

export class CharacterTextures {
  readonly faceOpen: WebGLTexture;
  readonly faceBlink: WebGLTexture;
  readonly shirt: WebGLTexture;
  readonly pants: WebGLTexture;
  readonly shoe: WebGLTexture;

  private readonly faceCanvas: HTMLCanvasElement;
  private readonly faceCtx: CanvasRenderingContext2D;
  private readonly blinkCanvas: HTMLCanvasElement;
  private readonly blinkCtx: CanvasRenderingContext2D;

  constructor(private readonly gl: WebGL2RenderingContext, initial: AppearanceData) {
    this.faceOpen = createTex(gl);
    this.faceBlink = createTex(gl);
    this.shirt = createTex(gl);
    this.pants = createTex(gl);
    this.shoe = createTex(gl);

    [this.faceCanvas, this.faceCtx] = makeCanvas(128);
    [this.blinkCanvas, this.blinkCtx] = makeCanvas(128);

    const [shirtCanvas, shirtCtx] = makeCanvas(128);
    drawShirt(shirtCtx, 128);
    upload(gl, this.shirt, shirtCanvas);

    const [pantsCanvas, pantsCtx] = makeCanvas(128);
    drawPants(pantsCtx, 128);
    upload(gl, this.pants, pantsCanvas);

    const [shoeCanvas, shoeCtx] = makeCanvas(128);
    drawShoe(shoeCtx, 128);
    upload(gl, this.shoe, shoeCanvas);

    this.updateFace(initial.face);
  }

  updateFace(face: FaceId): void {
    drawFace(this.faceCtx, 128, face, false);
    upload(this.gl, this.faceOpen, this.faceCanvas);

    drawFace(this.blinkCtx, 128, face, true);
    upload(this.gl, this.faceBlink, this.blinkCanvas);
  }
}
