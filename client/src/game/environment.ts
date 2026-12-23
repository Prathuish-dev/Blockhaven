import { type AABB } from "./collision.js";

// World seed and chunk streaming
export const WORLD_SEED = 20261223;
export const CHUNK_SIZE = 16;
export const VIEW_DISTANCE_CHUNKS = 3;
export const MAX_CHUNKS_BUILT_PER_FRAME = 1;

// Placement densities (average count per chunk)
export const TREES_PER_CHUNK_MIN = 2;
export const TREES_PER_CHUNK_MAX = 4;
export const BUSHES_PER_CHUNK_MIN = 2;
export const BUSHES_PER_CHUNK_MAX = 5;
export const ROCKS_PER_CHUNK_MIN = 1;
export const ROCKS_PER_CHUNK_MAX = 3;

// Grass instancing
export const GRASS_TUFTS_PER_CHUNK = 24;
export const GRASS_RADIUS = 22.0;
export const GRASS_FADE_START = 14.0;

// Clear zones (no trees, bushes, or rocks may spawn inside)
export const HOUSE_CLEAR_ZONE: AABB = {
  minX: -5.8,
  minY: 0,
  minZ: -13.8,
  maxX: 5.8,
  maxY: 10,
  maxZ: -2.2,
};

export const PATH_CLEAR_ZONE: AABB = {
  minX: -1.8,
  minY: 0,
  minZ: -4.4,
  maxX: 1.8,
  maxY: 10,
  maxZ: 6.0,
};

export const SPAWN_CLEAR_ZONE: AABB = {
  minX: -2.4,
  minY: 0,
  minZ: -2.4,
  maxX: 2.4,
  maxY: 10,
  maxZ: 2.4,
};

// Day-night cycle (full day length in real seconds; 180s = 3 minutes)
export const DAY_LENGTH_SECONDS = 180.0;
export const INITIAL_TIME_OF_DAY = 0.28; // Mid-morning
export const TIME_FAST_MULTIPLIER = 40.0;

// Clouds
export const CLOUD_COUNT = 16;
export const CLOUD_AREA_HALF_SIZE = 72.0;
export const CLOUD_MIN_HEIGHT = 20.0;
export const CLOUD_MAX_HEIGHT = 27.0;

// Fog hides chunk pop-in at the edge of VIEW_DISTANCE_CHUNKS
export const FOG_START = 24.0;
export const FOG_END = VIEW_DISTANCE_CHUNKS * CHUNK_SIZE - 2.0;

// Shadow quality constants (centralized for easy tuning on weak devices)
export const SHADOW_MAP_SIZE = 2048;
export const SHADOW_HALF_EXTENT = 18.0;

// Organic mesh counts, LOD distances, and triangle budgets
export const TREE_VARIANTS_PER_SPECIES = 4;
export const BUSH_VARIANTS = 3;
export const ROCK_VARIANTS = 5;
export const TREE_LOD_DISTANCE = 22.0;
export const TREE_LOD_HYSTERESIS = 2.5;
export const ROCK_COLLISION_SHRINK = 0.7;

export const BUDGET_TREE_NEAR_TRIS = 4000;
export const BUDGET_TREE_FAR_TRIS = 500;
export const BUDGET_ROCK_TRIS = 1500;
export const BUDGET_GRASS_BLADE_TRIS = 10;
