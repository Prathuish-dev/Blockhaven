import {
  type Mat4,
  type Vec3,
  multiply,
  multiplyInto,
  rotateYInto,
  scale,
  scaleInto,
  translate,
  translateInto,
} from "../core/math.js";
import { type Mesh } from "../core/mesh.js";
import { type Renderer } from "../core/renderer.js";
import { type TextureSet } from "../core/textures.js";
import { type DoorState, getDoorAngle } from "./door.js";
import { type BoxRole, type WorldLayout } from "./layout.js";

interface RenderBox {
  readonly model: Mat4;
  readonly color: Vec3;
  readonly role: BoxRole;
}

const GRID_HALF_COUNT = 16;
const TILE_SIZE = 2.0;
const FLOOR_THICKNESS = 0.2;
const GRASS_UV_SCALE = 0.5;
const BRICK_UV_SCALE = 0.5;
const WOOD_UV_SCALE = 0.5;
const COLOR_A: Vec3 = [0.42, 0.65, 0.34];
const COLOR_B: Vec3 = [0.36, 0.58, 0.29];

export class World {
  private readonly groundTiles: readonly RenderBox[];
  private readonly layoutBoxes: readonly RenderBox[];

  // Scratch matrices for zero-allocation door rendering.
  private readonly tmpTranslate: Mat4 = new Float32Array(16);
  private readonly tmpRotate: Mat4 = new Float32Array(16);
  private readonly tmpScale: Mat4 = new Float32Array(16);
  private readonly tmpHinge: Mat4 = new Float32Array(16);
  private readonly tmpOffset: Mat4 = new Float32Array(16);
  private readonly tmpDoorModel: Mat4 = new Float32Array(16);

  constructor(private readonly layout: WorldLayout) {
    const tiles: RenderBox[] = [];
    const tileScale = scale(TILE_SIZE, FLOOR_THICKNESS, TILE_SIZE);

    for (let gx = -GRID_HALF_COUNT; gx < GRID_HALF_COUNT; gx += 1) {
      for (let gz = -GRID_HALF_COUNT; gz < GRID_HALF_COUNT; gz += 1) {
        const x = (gx + 0.5) * TILE_SIZE;
        const z = (gz + 0.5) * TILE_SIZE;
        const isEven = Math.abs(gx + gz) % 2 === 0;
        tiles.push({
          model: multiply(translate(x, -FLOOR_THICKNESS * 0.5, z), tileScale),
          color: isEven ? COLOR_A : COLOR_B,
          role: "floor",
        });
      }
    }

    this.groundTiles = tiles;
    this.layoutBoxes = layout.boxes.map((box) => ({
      model: multiply(translate(box.cx, box.cy, box.cz), scale(box.sx, box.sy, box.sz)),
      color: box.color,
      role: box.role,
    }));
  }

  private computeDoorModel(door: DoorState): Mat4 {
    translateInto(this.tmpTranslate, door.hingeX, door.hingeY, door.hingeZ);
    rotateYInto(this.tmpRotate, getDoorAngle(door));
    multiplyInto(this.tmpHinge, this.tmpTranslate, this.tmpRotate);

    translateInto(this.tmpTranslate, door.width * 0.5, door.height * 0.5, -door.thickness * 0.5);
    multiplyInto(this.tmpOffset, this.tmpHinge, this.tmpTranslate);

    scaleInto(this.tmpScale, door.width, door.height, door.thickness);
    multiplyInto(this.tmpDoorModel, this.tmpOffset, this.tmpScale);
    return this.tmpDoorModel;
  }

  drawShadow(renderer: Renderer, cubeMesh: Mesh, hideRoof: boolean): void {
    for (const box of this.layoutBoxes) {
      if (hideRoof && box.role === "roof") {
        continue;
      }
      if (box.role === "floor") {
        continue;
      }
      renderer.drawShadow(cubeMesh, box.model);
    }

    for (const door of this.layout.doors) {
      renderer.drawShadow(cubeMesh, this.computeDoorModel(door));
    }
  }

  draw(
    renderer: Renderer,
    cubeMesh: Mesh,
    textures: TextureSet,
    hideRoof: boolean,
  ): void {
    for (const tile of this.groundTiles) {
      renderer.draw(cubeMesh, tile.model, tile.color, textures.grass, GRASS_UV_SCALE);
    }

    for (const box of this.layoutBoxes) {
      if (hideRoof && box.role === "roof") {
        continue;
      }
      const texture = box.role === "floor" ? textures.wood : textures.brick;
      const uvScale = box.role === "floor" ? WOOD_UV_SCALE : BRICK_UV_SCALE;
      renderer.draw(cubeMesh, box.model, box.color, texture, uvScale);
    }

    for (const door of this.layout.doors) {
      renderer.draw(
        cubeMesh,
        this.computeDoorModel(door),
        door.color,
        textures.wood,
        WOOD_UV_SCALE,
      );
    }
  }
}
