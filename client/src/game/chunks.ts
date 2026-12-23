import { type TreeSpecies } from "../core/meshgen/tree.js";
import { type AABB, boxFromCenterSize, containsPointXZ } from "./collision.js";
import {
  BUSHES_PER_CHUNK_MAX,
  BUSHES_PER_CHUNK_MIN,
  BUSH_VARIANTS,
  CHUNK_SIZE,
  GRASS_TUFTS_PER_CHUNK,
  HOUSE_CLEAR_ZONE,
  MAX_CHUNKS_BUILT_PER_FRAME,
  PATH_CLEAR_ZONE,
  ROCKS_PER_CHUNK_MAX,
  ROCKS_PER_CHUNK_MIN,
  ROCK_COLLISION_SHRINK,
  ROCK_VARIANTS,
  SPAWN_CLEAR_ZONE,
  TREES_PER_CHUNK_MAX,
  TREES_PER_CHUNK_MIN,
  TREE_VARIANTS_PER_SPECIES,
  VIEW_DISTANCE_CHUNKS,
  WORLD_SEED,
} from "./environment.js";
import { createSeededRandom, hashCoords } from "./random.js";

export interface TreeInstance {
  readonly x: number;
  readonly z: number;
  readonly species: TreeSpecies;
  readonly variantIndex: number;
  readonly scale: number;
  readonly rotationY: number;
  readonly phase: number;
  readonly leafTint: readonly [number, number, number];
  isFar: boolean;
}

export interface BushInstance {
  readonly x: number;
  readonly z: number;
  readonly variantIndex: number;
  readonly scale: number;
  readonly rotationY: number;
  readonly phase: number;
  readonly leafTint: readonly [number, number, number];
}

export interface RockInstance {
  readonly x: number;
  readonly z: number;
  readonly variantIndex: number;
  readonly scale: number;
  readonly rotationY: number;
  readonly tint: readonly [number, number, number];
}

export interface GrassTuft {
  readonly x: number;
  readonly z: number;
  readonly height: number;
  readonly width: number;
  readonly rotationY: number;
  readonly phase: number;
  readonly color: readonly [number, number, number];
}

export interface ChunkData {
  readonly cx: number;
  readonly cz: number;
  readonly key: string;
  readonly trees: readonly TreeInstance[];
  readonly bushes: readonly BushInstance[];
  readonly rocks: readonly RockInstance[];
  readonly grass: readonly GrassTuft[];
  readonly solids: readonly AABB[];
}

const SPECIES_LIST: readonly TreeSpecies[] = ["oak", "conifer", "birch"];

const OAK_TINTS: readonly (readonly [number, number, number])[] = [
  [0.72, 0.92, 0.56],
  [0.64, 0.86, 0.52],
  [0.82, 0.95, 0.54],
];

const CONIFER_TINTS: readonly (readonly [number, number, number])[] = [
  [0.42, 0.68, 0.44],
  [0.36, 0.62, 0.4],
  [0.48, 0.72, 0.46],
];

const BIRCH_TINTS: readonly (readonly [number, number, number])[] = [
  [0.84, 0.96, 0.54],
  [0.76, 0.92, 0.56],
  [0.92, 0.94, 0.52],
];

const BUSH_TINTS: readonly (readonly [number, number, number])[] = [
  [0.66, 0.88, 0.5],
  [0.58, 0.82, 0.46],
  [0.76, 0.9, 0.48],
];

const ROCK_TINTS: readonly (readonly [number, number, number])[] = [
  [0.92, 0.91, 0.88],
  [0.82, 0.84, 0.86],
  [0.98, 0.95, 0.89],
];

const GRASS_COLORS: readonly (readonly [number, number, number])[] = [
  [0.56, 0.82, 0.3],
  [0.44, 0.72, 0.26],
  [0.34, 0.62, 0.24],
  [0.64, 0.84, 0.34],
];

function isInClearZone(x: number, z: number, pad: number): boolean {
  const zones: readonly AABB[] = [HOUSE_CLEAR_ZONE, PATH_CLEAR_ZONE, SPAWN_CLEAR_ZONE];
  for (const zone of zones) {
    if (
      x >= zone.minX - pad &&
      x <= zone.maxX + pad &&
      z >= zone.minZ - pad &&
      z <= zone.maxZ + pad
    ) {
      return true;
    }
  }
  return false;
}

function isOnSoilOrHouse(x: number, z: number): boolean {
  return (
    containsPointXZ(HOUSE_CLEAR_ZONE, x, z) ||
    (x >= -1.2 && x <= 1.2 && z >= -4.4 && z <= 4.2)
  );
}

function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function generateChunk(cx: number, cz: number): ChunkData {
  const seed = hashCoords(WORLD_SEED, cx, cz, 77);
  const rand = createSeededRandom(seed);
  const minX = cx * CHUNK_SIZE;
  const minZ = cz * CHUNK_SIZE;

  const trees: TreeInstance[] = [];
  const bushes: BushInstance[] = [];
  const rocks: RockInstance[] = [];
  const grass: GrassTuft[] = [];
  const solids: AABB[] = [];

  const treeCount =
    TREES_PER_CHUNK_MIN +
    Math.floor(rand() * (TREES_PER_CHUNK_MAX - TREES_PER_CHUNK_MIN + 1));
  for (let i = 0; i < treeCount; i += 1) {
    const x = minX + 1.4 + rand() * (CHUNK_SIZE - 2.8);
    const z = minZ + 1.4 + rand() * (CHUNK_SIZE - 2.8);
    if (isInClearZone(x, z, 1.2)) {
      continue;
    }
    const species = SPECIES_LIST[Math.floor(rand() * SPECIES_LIST.length)];
    const variantIndex = Math.floor(rand() * TREE_VARIANTS_PER_SPECIES);
    const scale = 0.82 + rand() * 0.42;
    const rotationY = rand() * Math.PI * 2;
    const phase = rand() * Math.PI * 2;

    const palette =
      species === "oak" ? OAK_TINTS : species === "conifer" ? CONIFER_TINTS : BIRCH_TINTS;
    const leafTint = palette[Math.floor(rand() * palette.length)];

    trees.push({ x, z, species, variantIndex, scale, rotationY, phase, leafTint, isFar: false });

    // Solid collision box fitted to trunk base
    const trunkBaseWidth =
      (species === "oak" ? 0.62 : species === "conifer" ? 0.5 : 0.34) * scale;
    solids.push(boxFromCenterSize(x, 1.2, z, trunkBaseWidth, 2.4, trunkBaseWidth));
  }

  const bushCount =
    BUSHES_PER_CHUNK_MIN +
    Math.floor(rand() * (BUSHES_PER_CHUNK_MAX - BUSHES_PER_CHUNK_MIN + 1));
  for (let i = 0; i < bushCount; i += 1) {
    const x = minX + 0.9 + rand() * (CHUNK_SIZE - 1.8);
    const z = minZ + 0.9 + rand() * (CHUNK_SIZE - 1.8);
    if (isInClearZone(x, z, 0.35)) {
      continue;
    }
    bushes.push({
      x,
      z,
      variantIndex: Math.floor(rand() * BUSH_VARIANTS),
      scale: 0.8 + rand() * 0.5,
      rotationY: rand() * Math.PI * 2,
      phase: rand() * Math.PI * 2,
      leafTint: BUSH_TINTS[Math.floor(rand() * BUSH_TINTS.length)],
    });
  }

  const rockCount =
    ROCKS_PER_CHUNK_MIN +
    Math.floor(rand() * (ROCKS_PER_CHUNK_MAX - ROCKS_PER_CHUNK_MIN + 1));
  for (let i = 0; i < rockCount; i += 1) {
    const x = minX + 1.1 + rand() * (CHUNK_SIZE - 2.2);
    const z = minZ + 1.1 + rand() * (CHUNK_SIZE - 2.2);
    if (isInClearZone(x, z, 0.55)) {
      continue;
    }
    const scale = 0.55 + rand() * 0.65;
    rocks.push({
      x,
      z,
      variantIndex: Math.floor(rand() * ROCK_VARIANTS),
      scale,
      rotationY: rand() * Math.PI * 2,
      tint: ROCK_TINTS[Math.floor(rand() * ROCK_TINTS.length)],
    });

    // Shrunk ~70% collision box so players don't hit invisible corners
    const boxSize = 1.6 * scale * ROCK_COLLISION_SHRINK;
    solids.push(boxFromCenterSize(x, 0.5 * scale, z, boxSize, 1.0 * scale, boxSize));
  }

  // Denser organic grass blades per chunk
  const bladeCount = GRASS_TUFTS_PER_CHUNK * 3;
  for (let i = 0; i < bladeCount; i += 1) {
    const x = minX + rand() * CHUNK_SIZE;
    const z = minZ + rand() * CHUNK_SIZE;
    if (isOnSoilOrHouse(x, z)) {
      continue;
    }
    grass.push({
      x,
      z,
      height: 0.34 + rand() * 0.34,
      width: 0.8 + rand() * 0.7,
      rotationY: rand() * Math.PI * 2,
      phase: rand() * Math.PI * 2,
      color: GRASS_COLORS[Math.floor(rand() * GRASS_COLORS.length)],
    });
  }

  return {
    cx,
    cz,
    key: chunkKey(cx, cz),
    trees,
    bushes,
    rocks,
    grass,
    solids,
  };
}

export class ChunkManager {
  readonly loaded = new Map<string, ChunkData>();
  private readonly pendingQueue: Array<{ cx: number; cz: number; key: string }> = [];
  private readonly pendingKeys = new Set<string>();
  private lastCenterCx: number | null = null;
  private lastCenterCz: number | null = null;
  private dirty = false;

  consumeDirty(): boolean {
    const wasDirty = this.dirty;
    this.dirty = false;
    return wasDirty;
  }

  seedAround(playerX: number, playerZ: number): void {
    const pcx = Math.floor(playerX / CHUNK_SIZE);
    const pcz = Math.floor(playerZ / CHUNK_SIZE);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = chunkKey(cx, cz);
        if (!this.loaded.has(key)) {
          this.loaded.set(key, generateChunk(cx, cz));
          this.dirty = true;
        }
      }
    }
    this.update(playerX, playerZ);
  }

  update(playerX: number, playerZ: number): void {
    const pcx = Math.floor(playerX / CHUNK_SIZE);
    const pcz = Math.floor(playerZ / CHUNK_SIZE);

    if (pcx !== this.lastCenterCx || pcz !== this.lastCenterCz) {
      this.lastCenterCx = pcx;
      this.lastCenterCz = pcz;

      const unloadDist = VIEW_DISTANCE_CHUNKS + 1;
      for (const [key, chunk] of this.loaded) {
        if (Math.abs(chunk.cx - pcx) > unloadDist || Math.abs(chunk.cz - pcz) > unloadDist) {
          this.loaded.delete(key);
          this.dirty = true;
        }
      }

      const candidates: Array<{ cx: number; cz: number; key: string; distSq: number }> = [];
      for (let dx = -VIEW_DISTANCE_CHUNKS; dx <= VIEW_DISTANCE_CHUNKS; dx += 1) {
        for (let dz = -VIEW_DISTANCE_CHUNKS; dz <= VIEW_DISTANCE_CHUNKS; dz += 1) {
          const cx = pcx + dx;
          const cz = pcz + dz;
          const key = chunkKey(cx, cz);
          if (!this.loaded.has(key) && !this.pendingKeys.has(key)) {
            candidates.push({ cx, cz, key, distSq: dx * dx + dz * dz });
          }
        }
      }

      candidates.sort((a, b) => a.distSq - b.distSq);
      for (const cand of candidates) {
        this.pendingQueue.push({ cx: cand.cx, cz: cand.cz, key: cand.key });
        this.pendingKeys.add(cand.key);
      }
    }

    let built = 0;
    while (built < MAX_CHUNKS_BUILT_PER_FRAME && this.pendingQueue.length > 0) {
      const next = this.pendingQueue.shift();
      if (next === undefined) {
        break;
      }
      this.pendingKeys.delete(next.key);
      if (
        Math.abs(next.cx - pcx) > VIEW_DISTANCE_CHUNKS + 1 ||
        Math.abs(next.cz - pcz) > VIEW_DISTANCE_CHUNKS + 1 ||
        this.loaded.has(next.key)
      ) {
        continue;
      }
      this.loaded.set(next.key, generateChunk(next.cx, next.cz));
      this.dirty = true;
      built += 1;
    }
  }

  collectNearbySolids(out: AABB[], x: number, z: number, radius: number): void {
    const minCx = Math.floor((x - radius) / CHUNK_SIZE);
    const maxCx = Math.floor((x + radius) / CHUNK_SIZE);
    const minCz = Math.floor((z - radius) / CHUNK_SIZE);
    const maxCz = Math.floor((z + radius) / CHUNK_SIZE);

    for (let cx = minCx; cx <= maxCx; cx += 1) {
      for (let cz = minCz; cz <= maxCz; cz += 1) {
        const chunk = this.loaded.get(chunkKey(cx, cz));
        if (chunk === undefined) {
          continue;
        }
        for (let i = 0; i < chunk.solids.length; i += 1) {
          out.push(chunk.solids[i]);
        }
      }
    }
  }
}
