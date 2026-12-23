import { type Mat4, type Vec3, multiply, scale, translate } from "../core/math.js";
import { type Mesh } from "../core/mesh.js";
import { type Renderer } from "../core/renderer.js";

interface FloorTile {
  readonly model: Mat4;
  readonly color: Vec3;
}

const GRID_HALF_COUNT = 12;
const TILE_SIZE = 2.0;
const FLOOR_THICKNESS = 0.2;
const COLOR_A: Vec3 = [0.42, 0.65, 0.34];
const COLOR_B: Vec3 = [0.34, 0.56, 0.28];

export class World {
  private readonly tiles: readonly FloorTile[];

  constructor() {
    const tiles: FloorTile[] = [];
    const tileScale = scale(TILE_SIZE, FLOOR_THICKNESS, TILE_SIZE);

    for (let gx = -GRID_HALF_COUNT; gx < GRID_HALF_COUNT; gx += 1) {
      for (let gz = -GRID_HALF_COUNT; gz < GRID_HALF_COUNT; gz += 1) {
        const x = (gx + 0.5) * TILE_SIZE;
        const z = (gz + 0.5) * TILE_SIZE;
        const isEven = Math.abs(gx + gz) % 2 === 0;
        tiles.push({
          model: multiply(translate(x, -FLOOR_THICKNESS * 0.5, z), tileScale),
          color: isEven ? COLOR_A : COLOR_B,
        });
      }
    }

    this.tiles = tiles;
  }

  draw(renderer: Renderer, cubeMesh: Mesh): void {
    for (const tile of this.tiles) {
      renderer.draw(cubeMesh, tile.model, tile.color);
    }
  }
}
