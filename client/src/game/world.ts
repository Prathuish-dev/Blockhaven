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
import { generateBushVariant } from "../core/meshgen/bush.js";
import { generateGrassBlade } from "../core/meshgen/grass.js";
import { generateRockVariant } from "../core/meshgen/rock.js";
import { type TreeSpecies, generateTreeVariant } from "../core/meshgen/tree.js";
import {
  type GpuMesh,
  createInstancedVaoForGpuMesh,
  uploadMeshData,
} from "../core/meshgen/types.js";
import { type Renderer } from "../core/renderer.js";
import { type TextureSet } from "../core/textures.js";
import { type ChunkManager } from "./chunks.js";
import { type CloudCluster } from "./clouds.js";
import { type DoorState, getDoorAngle } from "./door.js";
import {
  BUDGET_GRASS_BLADE_TRIS,
  BUDGET_ROCK_TRIS,
  BUDGET_TREE_FAR_TRIS,
  BUDGET_TREE_NEAR_TRIS,
  BUSH_VARIANTS,
  GRASS_FADE_START,
  GRASS_RADIUS,
  ROCK_VARIANTS,
  TREE_LOD_DISTANCE,
  TREE_LOD_HYSTERESIS,
  TREE_VARIANTS_PER_SPECIES,
  WORLD_SEED,
} from "./environment.js";
import { type BoxRole, type WorldLayout } from "./layout.js";

interface RenderBox {
  readonly model: Mat4;
  readonly color: Vec3;
  readonly role: BoxRole;
}

interface InstancedBatch {
  readonly mesh: GpuMesh;
  readonly buffer: InstanceBuffer;
  readonly vao: WebGLVertexArrayObject;
}

interface TreeVariantGpu {
  readonly species: TreeSpecies;
  readonly nearWood: InstancedBatch;
  readonly nearLeaves: InstancedBatch;
  readonly farWood: InstancedBatch;
  readonly farLeaves: InstancedBatch;
}

interface BushVariantGpu {
  readonly wood: InstancedBatch;
  readonly leaves: InstancedBatch;
}

const WHITE_COLOR: Vec3 = [1, 1, 1];
const GRASS_UV_SCALE = 0.5;
const BRICK_UV_SCALE = 0.5;
const WOOD_UV_SCALE = 0.5;
const GROUND_SIZE = 220;
const GROUND_THICKNESS = 0.4;

function makeBatch(gl: WebGL2RenderingContext, mesh: GpuMesh, capacity: number): InstancedBatch {
  const buffer = new InstanceBuffer(gl, capacity);
  const vao = createInstancedVaoForGpuMesh(gl, mesh);
  attachInstanceAttributes(gl, vao, buffer);
  return { mesh, buffer, vao };
}

export class World {
  private readonly layoutBoxes: readonly RenderBox[];
  private readonly groundModel: Mat4 = new Float32Array(16);

  private readonly treeVariants = new Map<string, TreeVariantGpu>();
  private readonly bushVariants: BushVariantGpu[] = [];
  private readonly rockVariants: InstancedBatch[] = [];
  private readonly grassBatch: InstancedBatch;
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

    // Generate all organic variant meshes once at startup and report triangle counts
    const speciesList: readonly TreeSpecies[] = ["oak", "conifer", "birch"];
    const report: string[] = ["Procedural mesh triangle counts:"];

    for (const species of speciesList) {
      for (let v = 0; v < TREE_VARIANTS_PER_SPECIES; v += 1) {
        const data = generateTreeVariant(species, v, WORLD_SEED + 1000);
        const nearWood = makeBatch(gl, uploadMeshData(gl, data.near.wood), 32);
        const nearLeaves = makeBatch(gl, uploadMeshData(gl, data.near.leaves), 32);
        const farWood = makeBatch(gl, uploadMeshData(gl, data.far.wood), 64);
        const farLeaves = makeBatch(gl, uploadMeshData(gl, data.far.leaves), 64);

        this.treeVariants.set(`${species}_${v}`, { species, nearWood, nearLeaves, farWood, farLeaves });
        report.push(
          `  tree/${species}#${v}: near=${data.near.totalTriangles} (<= ${BUDGET_TREE_NEAR_TRIS}), far=${data.far.totalTriangles} (<= ${BUDGET_TREE_FAR_TRIS})`,
        );
      }
    }

    for (let v = 0; v < BUSH_VARIANTS; v += 1) {
      const data = generateBushVariant(v, WORLD_SEED + 2000);
      this.bushVariants.push({
        wood: makeBatch(gl, uploadMeshData(gl, data.wood), 64),
        leaves: makeBatch(gl, uploadMeshData(gl, data.leaves), 64),
      });
      report.push(`  bush#${v}: ${data.totalTriangles} tris`);
    }

    for (let v = 0; v < ROCK_VARIANTS; v += 1) {
      const data = generateRockVariant(v, WORLD_SEED + 3000);
      this.rockVariants.push(makeBatch(gl, uploadMeshData(gl, data.mesh), 48));
      report.push(`  rock#${v}: ${data.mesh.triangleCount} tris (<= ${BUDGET_ROCK_TRIS})`);
    }

    const grassData = generateGrassBlade();
    this.grassBatch = makeBatch(gl, uploadMeshData(gl, grassData), 2048);
    report.push(`  grass-blade: ${grassData.triangleCount} tris (<= ${BUDGET_GRASS_BLADE_TRIS})`);

    this.cloudBuffer = new InstanceBuffer(gl, 128);
    this.cloudVao = createCubeVao(gl, cubeMesh);
    attachInstanceAttributes(gl, this.cloudVao, this.cloudBuffer);

    console.info(report.join("\n"));
  }

  private composeTRS(
    cx: number, cy: number, cz: number,
    rotY: number,
    sx: number, sy: number, sz: number,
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

  rebuildChunkBatches(chunks: ChunkManager, playerX: number, playerZ: number): void {
    for (const tv of this.treeVariants.values()) {
      tv.nearWood.buffer.reset();
      tv.nearLeaves.buffer.reset();
      tv.farWood.buffer.reset();
      tv.farLeaves.buffer.reset();
    }
    for (const bv of this.bushVariants) {
      bv.wood.buffer.reset();
      bv.leaves.buffer.reset();
    }
    for (const rv of this.rockVariants) {
      rv.buffer.reset();
    }

    for (const chunk of chunks.loaded.values()) {
      for (const tree of chunk.trees) {
        const dist = Math.hypot(tree.x - playerX, tree.z - playerZ);
        if (tree.isFar && dist < TREE_LOD_DISTANCE - TREE_LOD_HYSTERESIS) {
          tree.isFar = false;
        } else if (!tree.isFar && dist > TREE_LOD_DISTANCE + TREE_LOD_HYSTERESIS) {
          tree.isFar = true;
        }

        const tv = this.treeVariants.get(`${tree.species}_${tree.variantIndex}`);
        if (tv === undefined) continue;

        const m = this.composeTRS(tree.x, 0, tree.z, tree.rotationY, tree.scale, tree.scale, tree.scale);
        if (tree.isFar) {
          tv.farWood.buffer.push(m, WHITE_COLOR, 1, tree.phase);
          tv.farLeaves.buffer.push(m, tree.leafTint, 1, tree.phase);
        } else {
          tv.nearWood.buffer.push(m, WHITE_COLOR, 1, tree.phase);
          tv.nearLeaves.buffer.push(m, tree.leafTint, 1, tree.phase);
        }
      }

      for (const bush of chunk.bushes) {
        const bv = this.bushVariants[bush.variantIndex];
        if (bv === undefined) continue;
        const m = this.composeTRS(bush.x, 0, bush.z, bush.rotationY, bush.scale, bush.scale, bush.scale);
        bv.wood.buffer.push(m, WHITE_COLOR, 1, bush.phase);
        bv.leaves.buffer.push(m, bush.leafTint, 1, bush.phase);
      }

      for (const rock of chunk.rocks) {
        const rv = this.rockVariants[rock.variantIndex];
        if (rv === undefined) continue;
        const m = this.composeTRS(rock.x, 0, rock.z, rock.rotationY, rock.scale, rock.scale, rock.scale);
        rv.buffer.push(m, rock.tint, 0, 0);
      }
    }

    for (const tv of this.treeVariants.values()) {
      tv.nearWood.buffer.upload();
      tv.nearLeaves.buffer.upload();
      tv.farWood.buffer.upload();
      tv.farLeaves.buffer.upload();
    }
    for (const bv of this.bushVariants) {
      bv.wood.buffer.upload();
      bv.leaves.buffer.upload();
    }
    for (const rv of this.rockVariants) {
      rv.buffer.upload();
    }
  }

  updateGrassBatch(chunks: ChunkManager, playerX: number, playerZ: number): void {
    this.grassBatch.buffer.reset();
    const radiusSq = GRASS_RADIUS * GRASS_RADIUS;

    for (const chunk of chunks.loaded.values()) {
      for (const tuft of chunk.grass) {
        const dx = tuft.x - playerX;
        const dz = tuft.z - playerZ;
        const distSq = dx * dx + dz * dz;
        if (distSq > radiusSq) continue;

        const dist = Math.sqrt(distSq);
        const fade =
          dist <= GRASS_FADE_START
            ? 1
            : Math.max(0, 1 - (dist - GRASS_FADE_START) / (GRASS_RADIUS - GRASS_FADE_START));
        const h = tuft.height * fade;
        if (h < 0.04) continue;

        const m = this.composeTRS(tuft.x, 0, tuft.z, tuft.rotationY, tuft.width * fade, h, tuft.width * fade);
        this.grassBatch.buffer.push(m, tuft.color, 1, tuft.phase);
      }
    }

    this.grassBatch.buffer.upload();
  }

  updateCloudBatch(clouds: readonly CloudCluster[]): void {
    this.cloudBuffer.reset();
    for (let i = 0; i < clouds.length; i += 1) {
      const cloud = clouds[i];
      for (let p = 0; p < cloud.parts.length; p += 1) {
        const part = cloud.parts[p];
        const m = this.composeTRS(
          cloud.x + part.offsetX, cloud.y + part.offsetY, cloud.z + part.offsetZ,
          0, part.width, part.height, part.depth,
        );
        this.cloudBuffer.push(m, WHITE_COLOR, 0, 0);
      }
    }
    this.cloudBuffer.upload();
  }

  drawShadow(renderer: Renderer, textures: TextureSet, hideRoof: boolean): void {
    for (const box of this.layoutBoxes) {
      if (hideRoof && box.role === "roof") continue;
      if (box.role === "floor") continue;
      renderer.drawShadow(this.cubeMesh, box.model);
    }

    for (const door of this.layout.doors) {
      renderer.drawShadow(this.cubeMesh, this.computeDoorModel(door));
    }

    for (const tv of this.treeVariants.values()) {
      renderer.drawShadowInstanced(tv.nearWood.vao, tv.nearWood.mesh.indexCount, tv.nearWood.buffer.count);
      renderer.drawShadowInstanced(tv.farWood.vao, tv.farWood.mesh.indexCount, tv.farWood.buffer.count);
      renderer.drawShadowInstanced(tv.nearLeaves.vao, tv.nearLeaves.mesh.indexCount, tv.nearLeaves.buffer.count, textures.leaf);
      renderer.drawShadowInstanced(tv.farLeaves.vao, tv.farLeaves.mesh.indexCount, tv.farLeaves.buffer.count, textures.leaf);
    }

    for (const rv of this.rockVariants) {
      renderer.drawShadowInstanced(rv.vao, rv.mesh.indexCount, rv.buffer.count);
    }
  }

  draw(
    renderer: Renderer,
    textures: TextureSet,
    hideRoof: boolean,
    playerX: number,
    playerZ: number,
    cloudColor: Vec3,
  ): void {
    // Large flat ground slab centered under player (world-space UVs keep soil/path locked)
    translateInto(this.tmpTranslate, playerX, -GROUND_THICKNESS * 0.5, playerZ);
    scaleInto(this.tmpScale, GROUND_SIZE, GROUND_THICKNESS, GROUND_SIZE);
    multiplyInto(this.groundModel, this.tmpTranslate, this.tmpScale);
    renderer.draw(this.cubeMesh, this.groundModel, WHITE_COLOR, textures.grass, GRASS_UV_SCALE, false, true);

    // Blocky house & door
    for (const box of this.layoutBoxes) {
      if (hideRoof && box.role === "roof") continue;
      const texture = box.role === "floor" ? textures.wood : textures.brick;
      const uvScale = box.role === "floor" ? WOOD_UV_SCALE : BRICK_UV_SCALE;
      renderer.draw(this.cubeMesh, box.model, box.color, texture, uvScale);
    }
    for (const door of this.layout.doors) {
      renderer.draw(this.cubeMesh, this.computeDoorModel(door), door.color, textures.wood, WOOD_UV_SCALE);
    }

    // Organic trees (wood + cutout leaves with two-sided lighting & translucency)
    for (const tv of this.treeVariants.values()) {
      const barkTex = tv.species === "birch" ? textures.birchBark : textures.bark;
      const barkNormal = tv.species === "birch" ? undefined : textures.barkNormal;

      renderer.drawInstancedBatch(tv.nearWood.vao, tv.nearWood.mesh.indexCount, tv.nearWood.buffer.count, {
        color: WHITE_COLOR, texture: barkTex, normalMap: barkNormal, worldUvScale: 0,
      });
      renderer.drawInstancedBatch(tv.farWood.vao, tv.farWood.mesh.indexCount, tv.farWood.buffer.count, {
        color: WHITE_COLOR, texture: barkTex, worldUvScale: 0,
      });
      renderer.drawInstancedBatch(tv.nearLeaves.vao, tv.nearLeaves.mesh.indexCount, tv.nearLeaves.buffer.count, {
        color: WHITE_COLOR, texture: textures.leaf, worldUvScale: 0, isLeaf: true, twoSided: true,
      });
      renderer.drawInstancedBatch(tv.farLeaves.vao, tv.farLeaves.mesh.indexCount, tv.farLeaves.buffer.count, {
        color: WHITE_COLOR, texture: textures.leaf, worldUvScale: 0, isLeaf: true, twoSided: true,
      });
    }

    // Bushes
    for (const bv of this.bushVariants) {
      renderer.drawInstancedBatch(bv.wood.vao, bv.wood.mesh.indexCount, bv.wood.buffer.count, {
        color: WHITE_COLOR, texture: textures.bark, worldUvScale: 0,
      });
      renderer.drawInstancedBatch(bv.leaves.vao, bv.leaves.mesh.indexCount, bv.leaves.buffer.count, {
        color: WHITE_COLOR, texture: textures.leaf, worldUvScale: 0, isLeaf: true, twoSided: true,
      });
    }

    // Rocks (triplanar + normal map + moss + wet lower band)
    for (const rv of this.rockVariants) {
      renderer.drawInstancedBatch(rv.vao, rv.mesh.indexCount, rv.buffer.count, {
        color: WHITE_COLOR, texture: textures.rock, normalMap: textures.rockNormal, worldUvScale: 0, isRock: true,
      });
    }

    // Instanced grass blades (two-sided, traveling wind gusts)
    renderer.drawInstancedBatch(this.grassBatch.vao, this.grassBatch.mesh.indexCount, this.grassBatch.buffer.count, {
      color: WHITE_COLOR, texture: textures.white, worldUvScale: 0, isGrass: true, twoSided: true,
    });

    // Blocky clouds
    renderer.drawInstancedBatch(this.cloudVao, this.cubeMesh.indexCount, this.cloudBuffer.count, {
      color: cloudColor, texture: textures.white, worldUvScale: 0, isCloud: true,
    });
  }
}
