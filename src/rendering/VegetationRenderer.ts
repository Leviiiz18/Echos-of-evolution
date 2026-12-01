import * as THREE from 'three';
import type { PlantEntity } from '../types/organism';
import type { SimConfig } from '../types/simulation';
import { MAX_PLANTS_CAPACITY, type EnvironmentSystem } from '../world/EnvironmentSystem';
import type { TerrainGenerator } from '../world/TerrainGenerator';

/**
 * Renders streamed chunk trees, rocks, and grass tufts using fixed-capacity
 * InstancedMesh batches (updated only on chunk boundary crossings), plus
 * regenerating edible plant organisms.
 */
export class VegetationRenderer {
  readonly group = new THREE.Group();

  private trunkMesh: THREE.InstancedMesh | null = null;
  private canopyLowMesh: THREE.InstancedMesh | null = null;
  private canopyHighMesh: THREE.InstancedMesh | null = null;
  private rockMesh: THREE.InstancedMesh | null = null;
  private grassMesh: THREE.InstancedMesh | null = null;
  private plantLeafMesh: THREE.InstancedMesh | null = null;
  private plantBerryMesh: THREE.InstancedMesh | null = null;

  private lastCenterCx = Number.NaN;
  private lastCenterCz = Number.NaN;

  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  initWorld(env: EnvironmentSystem, config: SimConfig): void {
    this.dispose();
    this.lastCenterCx = Number.NaN;
    this.lastCenterCz = Number.NaN;

    const totalChunks = (config.viewChunkRadius * 2 + 1) ** 2;
    const maxTrees = totalChunks * config.treesPerChunk;
    const maxRocks = totalChunks * config.rocksPerChunk;
    const maxGrass = totalChunks * config.grassPerChunk;

    // 1. Trees (trunk + 2-tier low-poly canopy)
    if (maxTrees > 0) {
      const trunkGeom = new THREE.CylinderGeometry(0.22, 0.36, 2.2, 7);
      trunkGeom.translate(0, 1.1, 0);
      const trunkMat = new THREE.MeshStandardMaterial({
        color: 0x5c4028,
        roughness: 0.95,
      });
      this.trunkMesh = new THREE.InstancedMesh(trunkGeom, trunkMat, maxTrees);
      this.trunkMesh.castShadow = true;
      this.trunkMesh.receiveShadow = true;
      this.trunkMesh.frustumCulled = false;
      this.trunkMesh.count = 0;

      const lowGeom = new THREE.ConeGeometry(1.65, 2.8, 7);
      lowGeom.translate(0, 3.1, 0);
      const lowMat = new THREE.MeshStandardMaterial({
        color: 0x2d6a36,
        roughness: 0.85,
        flatShading: true,
      });
      this.canopyLowMesh = new THREE.InstancedMesh(lowGeom, lowMat, maxTrees);
      this.canopyLowMesh.castShadow = true;
      this.canopyLowMesh.receiveShadow = true;
      this.canopyLowMesh.frustumCulled = false;
      this.canopyLowMesh.count = 0;

      const highGeom = new THREE.ConeGeometry(1.2, 2.3, 7);
      highGeom.translate(0, 4.5, 0);
      const highMat = new THREE.MeshStandardMaterial({
        color: 0x3b8044,
        roughness: 0.82,
        flatShading: true,
      });
      this.canopyHighMesh = new THREE.InstancedMesh(highGeom, highMat, maxTrees);
      this.canopyHighMesh.castShadow = true;
      this.canopyHighMesh.receiveShadow = true;
      this.canopyHighMesh.frustumCulled = false;
      this.canopyHighMesh.count = 0;

      this.group.add(this.trunkMesh, this.canopyLowMesh, this.canopyHighMesh);
    }

    // 2. Rocks
    if (maxRocks > 0) {
      const rockGeom = new THREE.DodecahedronGeometry(0.65, 0);
      const rockMat = new THREE.MeshStandardMaterial({
        color: 0x6f7378,
        roughness: 0.92,
        flatShading: true,
      });
      this.rockMesh = new THREE.InstancedMesh(rockGeom, rockMat, maxRocks);
      this.rockMesh.castShadow = true;
      this.rockMesh.receiveShadow = true;
      this.rockMesh.frustumCulled = false;
      this.rockMesh.count = 0;
      this.group.add(this.rockMesh);
    }

    // 3. Decorative grass tufts
    if (maxGrass > 0) {
      const grassGeom = new THREE.ConeGeometry(0.14, 0.62, 4);
      grassGeom.translate(0, 0.28, 0);
      const grassMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.9,
      });
      this.grassMesh = new THREE.InstancedMesh(grassGeom, grassMat, maxGrass);
      this.grassMesh.castShadow = false;
      this.grassMesh.receiveShadow = true;
      this.grassMesh.frustumCulled = false;
      this.grassMesh.count = 0;
      this.group.add(this.grassMesh);
    }

    // 4. Edible Plant Organisms (fixed max capacity for dynamic Keeper planting)
    const plantCap = Math.max(MAX_PLANTS_CAPACITY, env.plants.length);
    const leafGeom = new THREE.IcosahedronGeometry(0.55, 0);
    leafGeom.translate(0, 0.35, 0);
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x3eb049,
      roughness: 0.78,
      flatShading: true,
    });
    this.plantLeafMesh = new THREE.InstancedMesh(leafGeom, leafMat, plantCap);
    this.plantLeafMesh.castShadow = true;
    this.plantLeafMesh.receiveShadow = true;
    this.plantLeafMesh.frustumCulled = false;

    const berryGeom = new THREE.OctahedronGeometry(0.24, 0);
    berryGeom.translate(0, 0.68, 0);
    const berryMat = new THREE.MeshStandardMaterial({
      color: 0xf4c430,
      emissive: 0x453200,
      roughness: 0.45,
      flatShading: true,
    });
    this.plantBerryMesh = new THREE.InstancedMesh(berryGeom, berryMat, plantCap);
    this.plantBerryMesh.castShadow = false;
    this.plantBerryMesh.frustumCulled = false;

    this.group.add(this.plantLeafMesh, this.plantBerryMesh);
    this.syncPlants(env.plants);
  }

  /**
   * Streams trees, rocks, and grass for chunks around (targetX, targetZ).
   */
  updateAround(
    targetX: number,
    targetZ: number,
    terrain: TerrainGenerator,
    env: EnvironmentSystem,
    config: SimConfig
  ): void {
    const centerCx = Math.floor(targetX / config.chunkSize);
    const centerCz = Math.floor(targetZ / config.chunkSize);
    if (centerCx === this.lastCenterCx && centerCz === this.lastCenterCz) {
      return;
    }

    this.lastCenterCx = centerCx;
    this.lastCenterCz = centerCz;

    const r = config.viewChunkRadius;
    let treeIdx = 0;
    let rockIdx = 0;
    let grassIdx = 0;

    for (let cz = centerCz - r; cz <= centerCz + r; cz++) {
      for (let cx = centerCx - r; cx <= centerCx + r; cx++) {
        const props = env.getChunkProps(terrain, config, cx, cz);

        if (this.trunkMesh && this.canopyLowMesh && this.canopyHighMesh) {
          for (let i = 0; i < props.trees.length; i++) {
            const t = props.trees[i];
            this.dummy.position.set(t.x, t.y - 0.1, t.z);
            this.dummy.rotation.set(0, t.rotationY, 0);
            this.dummy.scale.setScalar(t.scale);
            this.dummy.updateMatrix();
            this.trunkMesh.setMatrixAt(treeIdx, this.dummy.matrix);
            this.canopyLowMesh.setMatrixAt(treeIdx, this.dummy.matrix);
            this.canopyHighMesh.setMatrixAt(treeIdx, this.dummy.matrix);
            treeIdx++;
          }
        }

        if (this.rockMesh) {
          for (let i = 0; i < props.rocks.length; i++) {
            const rk = props.rocks[i];
            this.dummy.position.set(rk.x, rk.y + rk.scaleY * 0.22, rk.z);
            this.dummy.rotation.set(0.15, rk.rotationY, 0.1);
            this.dummy.scale.set(rk.scaleX, rk.scaleY, rk.scaleZ);
            this.dummy.updateMatrix();
            this.rockMesh.setMatrixAt(rockIdx, this.dummy.matrix);
            rockIdx++;
          }
        }

        if (this.grassMesh) {
          for (let i = 0; i < props.grass.length; i++) {
            const g = props.grass[i];
            this.dummy.position.set(g.x, g.y - 0.04, g.z);
            this.dummy.rotation.set(0, g.rotationY, 0);
            this.dummy.scale.setScalar(g.scale);
            this.dummy.updateMatrix();
            this.grassMesh.setMatrixAt(grassIdx, this.dummy.matrix);

            this.color.setRGB(0.28 * g.tint, 0.58 * g.tint, 0.22 * g.tint);
            this.grassMesh.setColorAt(grassIdx, this.color);
            grassIdx++;
          }
        }
      }
    }

    if (this.trunkMesh && this.canopyLowMesh && this.canopyHighMesh) {
      this.trunkMesh.count = treeIdx;
      this.canopyLowMesh.count = treeIdx;
      this.canopyHighMesh.count = treeIdx;
      this.trunkMesh.instanceMatrix.needsUpdate = true;
      this.canopyLowMesh.instanceMatrix.needsUpdate = true;
      this.canopyHighMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.rockMesh) {
      this.rockMesh.count = rockIdx;
      this.rockMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.grassMesh) {
      this.grassMesh.count = grassIdx;
      this.grassMesh.instanceMatrix.needsUpdate = true;
      if (this.grassMesh.instanceColor) {
        this.grassMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  /**
   * Updates edible plant instances so depleted plants shrink into sprouts
   * and regrow visually over time.
   */
  syncPlants(plants: PlantEntity[]): void {
    if (!this.plantLeafMesh || !this.plantBerryMesh) return;

    const count = Math.min(plants.length, this.plantLeafMesh.instanceMatrix.count);
    this.plantLeafMesh.count = count;
    this.plantBerryMesh.count = count;

    for (let i = 0; i < count; i++) {
      const p = plants[i];
      if (p.available) {
        this.dummy.position.set(p.x, p.y - 0.05, p.z);
        this.dummy.rotation.set(0, p.rotationY, 0);
        this.dummy.scale.setScalar(p.scale);
        this.dummy.updateMatrix();
        this.plantLeafMesh.setMatrixAt(i, this.dummy.matrix);
        this.plantBerryMesh.setMatrixAt(i, this.dummy.matrix);
      } else {
        const progress =
          p.regrowDuration > 0
            ? Math.max(0.15, 1 - p.regrowTimer / p.regrowDuration)
            : 0.15;
        this.dummy.position.set(p.x, p.y - 0.05, p.z);
        this.dummy.rotation.set(0, p.rotationY, 0);
        this.dummy.scale.setScalar(p.scale * 0.35 * progress);
        this.dummy.updateMatrix();
        this.plantLeafMesh.setMatrixAt(i, this.dummy.matrix);

        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.plantBerryMesh.setMatrixAt(i, this.dummy.matrix);
      }
    }

    this.plantLeafMesh.instanceMatrix.needsUpdate = true;
    this.plantBerryMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    const meshes = [
      this.trunkMesh,
      this.canopyLowMesh,
      this.canopyHighMesh,
      this.rockMesh,
      this.grassMesh,
      this.plantLeafMesh,
      this.plantBerryMesh,
    ];

    for (const mesh of meshes) {
      if (mesh) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        this.group.remove(mesh);
      }
    }

    this.trunkMesh = null;
    this.canopyLowMesh = null;
    this.canopyHighMesh = null;
    this.rockMesh = null;
    this.grassMesh = null;
    this.plantLeafMesh = null;
    this.plantBerryMesh = null;
  }
}
