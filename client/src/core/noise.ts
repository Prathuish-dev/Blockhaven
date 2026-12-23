// Seeded 2D and 3D gradient noise + fractal Brownian motion (fbm).
// Fully deterministic — never uses Math.random().

function hash2(seed: number, x: number, y: number): number {
  let h = (seed ^ 0x27d4eb2d) >>> 0;
  h = Math.imul(h ^ (x | 0), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (y | 0), 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  return h >>> 0;
}

function hash3(seed: number, x: number, y: number, z: number): number {
  let h = (seed ^ 0x165667b1) >>> 0;
  h = Math.imul(h ^ (x | 0), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (y | 0), 0xc2b2ae35) >>> 0;
  h = Math.imul(h ^ (z | 0), 0x27d4eb2f) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  return h >>> 0;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

const GRAD2: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.70710678, 0.70710678],
  [-0.70710678, 0.70710678],
  [0.70710678, -0.70710678],
  [-0.70710678, -0.70710678],
];

const GRAD3: readonly (readonly [number, number, number])[] = [
  [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
  [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
  [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
];

export function noise2D(seed: number, x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const u = fade(xf);
  const v = fade(yf);

  const g00 = GRAD2[hash2(seed, xi, yi) & 7];
  const g10 = GRAD2[hash2(seed, xi + 1, yi) & 7];
  const g01 = GRAD2[hash2(seed, xi, yi + 1) & 7];
  const g11 = GRAD2[hash2(seed, xi + 1, yi + 1) & 7];

  const d00 = g00[0] * xf + g00[1] * yf;
  const d10 = g10[0] * (xf - 1) + g10[1] * yf;
  const d01 = g01[0] * xf + g01[1] * (yf - 1);
  const d11 = g11[0] * (xf - 1) + g11[1] * (yf - 1);

  return lerp(lerp(d00, d10, u), lerp(d01, d11, u), v);
}

export function noise3D(seed: number, x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = x - xi;
  const yf = y - yi;
  const zf = z - zi;

  const u = fade(xf);
  const v = fade(yf);
  const w = fade(zf);

  const dotAt = (ox: number, oy: number, oz: number): number => {
    const g = GRAD3[hash3(seed, xi + ox, yi + oy, zi + oz) % 12];
    return g[0] * (xf - ox) + g[1] * (yf - oy) + g[2] * (zf - oz);
  };

  const x00 = lerp(dotAt(0, 0, 0), dotAt(1, 0, 0), u);
  const x10 = lerp(dotAt(0, 1, 0), dotAt(1, 1, 0), u);
  const x01 = lerp(dotAt(0, 0, 1), dotAt(1, 0, 1), u);
  const x11 = lerp(dotAt(0, 1, 1), dotAt(1, 1, 1), u);

  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}

export function fbm2D(seed: number, x: number, y: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += noise2D(seed + i * 31, x * freq, y * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return norm > 0 ? sum / norm : 0;
}

export function fbm3D(seed: number, x: number, y: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += noise3D(seed + i * 37, x * freq, y * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return norm > 0 ? sum / norm : 0;
}
