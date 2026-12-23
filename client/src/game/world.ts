import { InstanceBuffer, attachInstanceAttributes } from "../core/instancing.js";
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
import { type Mesh, createCubeVao } from "../core/mesh.js";
import { type Renderer } from "../core/renderer.js";
import { type TextureSet } from "../core/textures.js";
import { type ChunkManager } from "./chunks.js";
import { type CloudCluster } from "./clouds.js";
import { type DoorState, getDoorAngle } from "./door.js";
import { GRASS_FADE_START, GRASS_RADIUS } from "./environment.js";
import { type BoxRole, type WorldLayout } from "./layout.js";

interface RenderBox {
  readonly model: Mat4;
  readonly color: Vec3;
  readonly role: BoxRole;
}

const WHITE_COLOR: Vec3 = [1, 1, 1];
const GRASS_UV_SCALE = 0.5;
const BRICK_UV_SCALE = 0.5;
const WOOD_UV_SCALE = 0.5;
const GROUND_SIZE = 220;
const GROUND_THICKNESS = 0.4;

export class World {
  private readonly layoutBoxes: readonly RenderBox[];
  private readonly groundModel: Mat4 = new Float32Array(16);

  private readonly trunkBuffer: InstanceBuffer;
  private readonly trunkVao: WebGLVertexArrayObject;
  private readonly foliageBuffer: InstanceBuffer;
  private readonly foliageVao: WebGLVertexArrayObject;
  private readonly rockBuffer: InstanceBuffer;
  private readonly rockVao: WebGLVertexArrayObject;
  private readonly grassBuffer: InstanceBuffer;
  private readonly grassVao: WebGLVertexArrayObject;
  private readonly cloudBuffer: InstanceBuffer;
  private readonly cloudVao: WebGLVertexArrayObject;

  // Scratch matrices for zero-allocation transforms.
  private readonly tmpTranslate: Mat4 = new Float32Array(16);
  private readonly tmpRotate: Mat4 = new Float32Array(16);
  private readonly tmpScale: Mat4 = new Float32Array(16);
  private readonly tmpHinge: Mat4 = new Float32Array(16);
  private readonly tmpOffset: Mat4 = new Float32Array(16);
  private readonly tmpModel: Mat4 = new Float32Array(16);

  constructor(
    gl: WebGL2RenderingContext,
    private readonly layout: WorldLayout,
    private readonly cubeMesh: Mesh,
  ) {
    this.layoutBoxes = layout.boxes.map((box) => ({
      model: multiply(translate(box.cx, box.cy, box.cz), scale(box.sx, box.sy, box.sz)),
      color: box.color,
      role: box.role,
    }));

    this.trunkBuffer = new InstanceBuffer(gl, 256);
    this.trunkVao = createCubeVao(gl, cubeMesh);
    attachInstanceAttributes(gl, this.trunkVao, this.trunkBuffer);

    this.foliageBuffer = new InstanceBuffer(gl, 1024);
    this.foliageVao = createCubeVao(gl, cubeMesh);
    attachInstanceAttributes(gl, this.foliageVao, this.foliageBuffer);

    this.rockBuffer = new InstanceBuffer(gl, 256);
    this.rockVao = createCubeVao(gl, cubeMesh);
    attachInstanceAttributes(gl, this.rockVao, this.rockBuffer);

    this.grassBuffer = new InstanceBuffer(gl, 1536);
    this.grassVao = createCubeVao(gl, cubeMesh);
    attachInstanceAttributes(gl, this.grassVao, this.grassBuffer);

    this.cloudBuffer = new InstanceBuffer(gl, 128);
    this.cloudVao = createCubeVao(gl, cubeMesh);
    attachInstanceAttributes(gl, this.cloudVao, this.cloudBuffer);
  }

  private composeTRS(
    cx: number,
    cy: number,
    cz: number,
    rotY: number,
    sx: number,
    sy: number,
    sz: number,
  ): Mat4 {
    translateInto(this.tmpTranslate, cx, cy, cz);
    rotateYInto(this.tmpRotate, rotY);
    multiplyInto(this.tmpHinge, this.tmpTranslate, this.tmpRotate);
    scaleInto(this.tmpScale, sx, sy, sz);
    multiplyInto(this.tmpModel, this.tmpHinge, this.tmpScale);
    return this.tmpModel;
  }

  private computeDoorModel(door: DoorState): Mat4 {
    translateInto(this.tmpTranslate, door.hingeX, door.hingeY, door.hingeZ);
    rotateYInto(this.tmpRotate, getDoorAngle(door));
    multiplyInto(this.tmpHinge, this.tmpTranslate, this.tmpRotate);

    translateInto(this.tmpTranslate, door.width * 0.5, door.height * 0.5, -door.thickness * 0.5);
    multiplyInto(this.tmpOffset, this.tmpHinge, this.tmpTranslate);

    scaleInto(this.tmpScale, door.width, door.height, door.thickness);
    multiplyInto(this.tmpModel, this.tmpOffset, this.tmpScale);
    return this.tmpModel;
  }

  rebuildChunkBatches(chunks: ChunkManager): void {
    this.trunkBuffer.reset();
    this.foliageBuffer.reset();
    this.rockBuffer.reset();

    for (const chunk of chunks.loaded.values()) {
      for (const box of chunk.trunks) {
        const m = this.composeTRS(box.cx, box.cy, box.cz, box.rotationY, box.sx, box.sy, box.sz);
        this.trunkBuffer.push(m, box.color, 0, box.phase);
      }

      for (const box of chunk.foliage) {
        const m = this.composeTRS(box.cx, box.cy, box.cz, box.rotationY, box.sx, box.sy, box.sz);
        this.foliageBuffer.push(m, box.color, box.swayWeight, box.phase);
      }

      for (const box of chunk.rocks) {
        const m = this.composeTRS(box.cx, box.cy, box.cz, box.rotationY, box.sx, box.sy, box.sz);
        this.rockBuffer.push(m, box.color, 0, 0);
      }
    }

    this.trunkBuffer.upload();
    this.foliageBuffer.upload();
    this.rockBuffer.upload();
  }

  updateGrassBatch(chunks: ChunkManager, playerX: number, playerZ: number): void {
    this.grassBuffer.reset();
    const radiusSq = GRASS_RADIUS * GRASS_RADIUS;

    for (const chunk of chunks.loaded.values()) {
      for (const tuft of chunk.grass) {
        const dx = tuft.x - playerX;
        const dz = tuft.z - playerZ;
        const distSq = dx * dx + dz * dz;
        if (distSq > radiusSq) {
          continue;
        }
        const dist = Math.sqrt(distSq);
        const fade =
          dist <= GRASS_FADE_START
            ? 1
            : Math.max(0, 1 - (dist - GRASS_FADE_START) / (GRASS_RADIUS - GRASS_FADE_START));
        const h = tuft.height * fade;
        if (h < 0.03) {
          continue;
        }
        const w = 0.42 * fade;
        const m1 = this.composeTRS(tuft.x, h * 0.5, tuft.z, tuft.rotationY, w, h, 0.045);
        this.grassBuffer.push(m1, tuft.color, 1.3, tuft.phase);
        const m2 = this.composeTRS(tuft.x, h * 0.5, tuft.z, tuft.rotationY + Math.PI * 0.5, w, h, 0.045);
        this.grassBuffer.push(m2, tuft.color, 1.3, tuft.phase);
      }
    }

    this.grassBuffer.upload();
  }

  updateCloudBatch(clouds: readonly CloudCluster[]): void {
    this.cloudBuffer.reset();
    for (let i = 0; i < clouds.length; i += 1) {
      const cloud = clouds[i];
      for (let p = 0; p < cloud.parts.length; p += 1) {
        const part = cloud.parts[p];
        const m = this.composeTRS(
          cloud.x + part.offsetX,
          cloud.y + part.offsetY,
          cloud.z + part.offsetZ,
          0,
          part.width,
          part.height,
          part.depth,
        );
        this.cloudBuffer.push(m, WHITE_COLOR, 0, 0);
      }
    }
    this.cloudBuffer.upload();
  }

  drawShadow(renderer: Renderer, hideRoof: boolean): void {
    for (const box of this.layoutBoxes) {
      if (hideRoof && box.role === "roof") {
        continue;
      }
      if (box.role === "floor") {
        continue;
      }
      renderer.drawShadow(this.cubeMesh, box.model);
    }

    for (const door of this.layout.doors) {
      renderer.drawShadow(this.cubeMesh, this.computeDoorModel(door));
    }

    renderer.drawShadowInstanced(this.trunkVao, this.cubeMesh.indexCount, this.trunkBuffer.count);
    renderer.drawShadowInstanced(this.foliageVao, this.cubeMesh.indexCount, this.foliageBuffer.count);
    renderer.drawShadowInstanced(this.rockVao, this.cubeMesh.indexCount, this.rockBuffer.count);
  }

  draw(
    renderer: Renderer,
    textures: TextureSet,
    hideRoof: boolean,
    playerX: number,
    playerZ: number,
    cloudColor: Vec3,
  ): void {
    // Large flat ground slab centered under player (world-space UVs keep soil/path locked in place)
    translateInto(this.tmpTranslate, playerX, -GROUND_THICKNESS * 0.5, playerZ);
    scaleInto(this.tmpScale, GROUND_SIZE, GROUND_THICKNESS, GROUND_SIZE);
    multiplyInto(this.groundModel, this.tmpTranslate, this.tmpScale);
    renderer.draw(this.cubeMesh, this.groundModel, WHITE_COLOR, textures.grass, GRASS_UV_SCALE, false, true);

    // House walls, floor slab, and roof
    for (const box of this.layoutBoxes) {
      if (hideRoof && box.role === "roof") {
        continue;
      }
      const texture = box.role === "floor" ? textures.wood : textures.brick;
      const uvScale = box.role === "floor" ? WOOD_UV_SCALE : BRICK_UV_SCALE;
      renderer.draw(this.cubeMesh, box.model, box.color, texture, uvScale);
    }

    // Doors
    for (const door of this.layout.doors) {
      renderer.draw(
        this.cubeMesh,
        this.computeDoorModel(door),
        door.color,
        textures.wood,
        WOOD_UV_SCALE,
      );
    }

    // Instanced environment props
    renderer.drawInstanced(this.trunkVao, this.cubeMesh.indexCount, this.trunkBuffer.count, WHITE_COLOR, textures.wood, WOOD_UV_SCALE);
    renderer.drawInstanced(this.foliageVao, this.cubeMesh.indexCount, this.foliageBuffer.count, WHITE_COLOR, textures.grass, 1.0);
    renderer.drawInstanced(this.rockVao, this.cubeMesh.indexCount, this.rockBuffer.count, WHITE_COLOR, textures.brick, 0.7);
    renderer.drawInstanced(this.grassVao, this.cubeMesh.indexCount, this.grassBuffer.count, WHITE_COLOR, textures.white, 0);

    // Instanced drifting blocky clouds
    renderer.drawInstanced(this.cloudVao, this.cubeMesh.indexCount, this.cloudBuffer.count, cloudColor, textures.white, 0, true);
  }
}
