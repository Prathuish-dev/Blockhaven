import { generateBush } from "./bushes.js";
import { type AABB, containsPointXZ } from "./collision.js";
import {
  BUSHES_PER_CHUNK_MAX,
  BUSHES_PER_CHUNK_MIN,
  CHUNK_SIZE,
  GRASS_TUFTS_PER_CHUNK,
  HOUSE_CLEAR_ZONE,
  MAX_CHUNKS_BUILT_PER_FRAME,
  PATH_CLEAR_ZONE,
  ROCKS_PER_CHUNK_MAX,
  ROCKS_PER_CHUNK_MIN,
  SPAWN_CLEAR_ZONE,
  TREES_PER_CHUNK_MAX,
  TREES_PER_CHUNK_MIN,
  VIEW_DISTANCE_CHUNKS,
  WORLD_SEED,
} from "./environment.js";
import { createSeededRandom, hashCoords } from "./random.js";
import { type RockBox, generateRock } from "./rocks.js";
import { type PropBox, generateTree } from "./trees.js";

export interface GrassTuft {
  readonly x: number;
  readonly z: number;
  readonly height: number;
  readonly rotationY: number;
  readonly phase: number;
  readonly color: readonly [number, number, number];
}

export interface ChunkData {
  readonly cx: number;
  readonly cz: number;
  readonly key: string;
  readonly trunks: readonly PropBox[];
  readonly foliage: readonly PropBox[];
  readonly rocks: readonly RockBox[];
  readonly grass: readonly GrassTuft[];
  readonly solids: readonly AABB[];
}

const GRASS_COLORS: readonly (readonly [number, number, number])[] = [
  [0.38, 0.62, 0.28],
  [0.44, 0.68, 0.3],
  [0.32, 0.56, 0.24],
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

  const trunks: PropBox[] = [];
  const foliage: PropBox[] = [];
  const rocks: RockBox[] = [];
  const grass: GrassTuft[] = [];
  const solids: AABB[] = [];

  const treeCount =
    TREES_PER_CHUNK_MIN +
    Math.floor(rand() * (TREES_PER_CHUNK_MAX - TREES_PER_CHUNK_MIN + 1));
  for (let i = 0; i < treeCount; i += 1) {
    const x = minX + 1.2 + rand() * (CHUNK_SIZE - 2.4);
    const z = minZ + 1.2 + rand() * (CHUNK_SIZE - 2.4);
    if (isInClearZone(x, z, 1.0)) {
      continue;
    }
    const tree = generateTree(x, z, rand);
    for (const box of tree.boxes) {
      if (box.isTrunk) {
        trunks.push(box);
      } else {
        foliage.push(box);
      }
    }
    solids.push(tree.solid);
  }

  const bushCount =
    BUSHES_PER_CHUNK_MIN +
    Math.floor(rand() * (BUSHES_PER_CHUNK_MAX - BUSHES_PER_CHUNK_MIN + 1));
  for (let i = 0; i < bushCount; i += 1) {
    const x = minX + 0.8 + rand() * (CHUNK_SIZE - 1.6);
    const z = minZ + 0.8 + rand() * (CHUNK_SIZE - 1.6);
    if (isInClearZone(x, z, 0.3)) {
      continue;
    }
    const bushBoxes = generateBush(x, z, rand);
    for (const box of bushBoxes) {
      foliage.push(box);
    }
  }

  const rockCount =
    ROCKS_PER_CHUNK_MIN +
    Math.floor(rand() * (ROCKS_PER_CHUNK_MAX - ROCKS_PER_CHUNK_MIN + 1));
  for (let i = 0; i < rockCount; i += 1) {
    const x = minX + 1.0 + rand() * (CHUNK_SIZE - 2.0);
    const z = minZ + 1.0 + rand() * (CHUNK_SIZE - 2.0);
    if (isInClearZone(x, z, 0.5)) {
      continue;
    }
    const rock = generateRock(x, z, rand);
    for (const box of rock.boxes) {
      rocks.push(box);
    }
    solids.push(rock.solid);
  }

  for (let i = 0; i < GRASS_TUFTS_PER_CHUNK; i += 1) {
    const x = minX + rand() * CHUNK_SIZE;
    const z = minZ + rand() * CHUNK_SIZE;
    if (isOnSoilOrHouse(x, z)) {
      continue;
    }
    grass.push({
      x,
      z,
      height: 0.32 + rand() * 0.28,
      rotationY: rand() * Math.PI,
      phase: rand() * Math.PI * 2,
      color: GRASS_COLORS[Math.floor(rand() * GRASS_COLORS.length)],
    });
  }

  return {
    cx,
    cz,
    key: chunkKey(cx, cz),
    trunks,
    foliage,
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
    // Load the immediate 3x3 ring synchronously at startup so the player never spawns in an empty void.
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

      // Unload far chunks
      const unloadDist = VIEW_DISTANCE_CHUNKS + 1;
      for (const [key, chunk] of this.loaded) {
        if (Math.abs(chunk.cx - pcx) > unloadDist || Math.abs(chunk.cz - pcz) > unloadDist) {
          this.loaded.delete(key);
          this.dirty = true;
        }
      }

      // Queue missing chunks within view distance (nearest first)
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

    // Spread chunk generation across frames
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
