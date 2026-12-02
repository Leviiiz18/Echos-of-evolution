import * as THREE from 'three';
import type { PlantEntity } from '../types/organism';
import type { SimConfig } from '../types/simulation';
import { BIOME_DEFINITIONS } from '../world/BiomeSystem';
import {
  MAX_PLANTS_CAPACITY,
  type EnvironmentSystem,
} from '../world/EnvironmentSystem';
import type { TerrainGenerator } from '../world/TerrainGenerator';
import type { AtmosphereModifiers } from '../world/WeatherSystem';
import { applyWindSway, createWindUniforms } from './WindShader';

/**
 * Renders streamed chunk trees (conifers, broadleafs, savannas acacias,
 * and desert cacti), rocks, and grass tufts using fixed-capacity InstancedMesh
 * batches with per-instance biome coloring, plus regenerating edible plants.
 */
function createGrassClusterGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const blades = [
    { angle: 0.1, height: 0.72, tilt: 0.22, width: 0.135, offset: 0.05 },
    { angle: 1.35, height: 0.58, tilt: 0.18, width: 0.12, offset: 0.06 },
    { angle: 2.6, height: 0.68, tilt: 0.2, width: 0.13, offset: 0.055 },
    { angle: 3.9, height: 0.54, tilt: 0.17, width: 0.115, offset: 0.05 },
    { angle: 5.1, height: 0.64, tilt: 0.21, width: 0.125, offset: 0.06 },
  ];

  for (const b of blades) {
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    // Blade tangent (width axis) & radial outward tilt vector
    const tx = -sin;
    const tz = cos;
    const ox = cos * b.offset;
    const oz = sin * b.offset;

    const hw0 = b.width * 0.5;
    const hw1 = b.width * 0.3;
    const midY = b.height * 0.48;
    const midTilt = b.tilt * 0.36;

    const bLx = ox - tx * hw0;
    const bLz = oz - tz * hw0;
    const bRx = ox + tx * hw0;
    const bRz = oz + tz * hw0;

    const mLx = ox + cos * midTilt - tx * hw1;
    const mLz = oz + sin * midTilt - tz * hw1;
    const mRx = ox + cos * midTilt + tx * hw1;
    const mRz = oz + sin * midTilt + tz * hw1;

    const tipX = ox + cos * b.tilt;
    const tipZ = oz + sin * b.tilt;

    // Lower quad (2 tris)
    positions.push(bLx, 0, bLz, bRx, 0, bRz, mRx, midY, mRz);
    positions.push(bLx, 0, bLz, mRx, midY, mRz, mLx, midY, mLz);
    // Upper tapered tip (1 tri)
    positions.push(mLx, midY, mLz, mRx, midY, mRz, tipX, b.height, tipZ);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  return geom;
}

export class VegetationRenderer {
  readonly group = new THREE.Group();

  // Conifer pines (taiga, tundra, alpine)
  private coniferTrunkMesh: THREE.InstancedMesh | null = null;
  private coniferLowMesh: THREE.InstancedMesh | null = null;
  private coniferHighMesh: THREE.InstancedMesh | null = null;
  private coniferTopMesh: THREE.InstancedMesh | null = null;

  // Broadleaf & acacia trees (meadow, temperate forest, rainforest, savanna)
  private broadTrunkMesh: THREE.InstancedMesh | null = null;
  private broadLowMesh: THREE.InstancedMesh | null = null;
  private broadHighMesh: THREE.InstancedMesh | null = null;

  // Desert cacti
  private cactusStemMesh: THREE.InstancedMesh | null = null;
  private cactusArmLMesh: THREE.InstancedMesh | null = null;
  private cactusArmRMesh: THREE.InstancedMesh | null = null;

  private rockMesh: THREE.InstancedMesh | null = null;
  private grassMesh: THREE.InstancedMesh | null = null;
  private plantLeafMesh: THREE.InstancedMesh | null = null;
  private plantBerryMesh: THREE.InstancedMesh | null = null;

  private lastCenterCx = Number.NaN;
  private lastCenterCz = Number.NaN;
  private lastColoredPlantCount = -1;

  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly windUniforms = createWindUniforms();

  updateWind(dt: number, weather: AtmosphereModifiers): void {
    const speed = Math.hypot(weather.windX, weather.windZ);
    if (speed > 0.001) {
      this.windUniforms.uWindDir.value.set(
        weather.windX / speed,
        weather.windZ / speed
      );
    }
    const targetStrength = 0.25 + speed * 0.85;
    this.windUniforms.uWindStrength.value +=
      (targetStrength - this.windUniforms.uWindStrength.value) * Math.min(1, dt * 3);
    this.windUniforms.uWindTime.value += dt * (0.9 + speed * 0.65);
  }

  private initInstanceColors(mesh: THREE.InstancedMesh): void {
    this.color.setHex(0xffffff);
    mesh.setColorAt(0, this.color);
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }

  private createInstanced(
    geom: THREE.BufferGeometry,
    mat: THREE.Material,
    capacity: number,
    castShadow = true
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geom, mat, capacity);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.initInstanceColors(mesh);
    return mesh;
  }

  initWorld(env: EnvironmentSystem, config: SimConfig): void {
    this.dispose();
    this.lastCenterCx = Number.NaN;
    this.lastCenterCz = Number.NaN;
    this.lastColoredPlantCount = -1;

    const totalChunks = (config.viewChunkRadius * 2 + 1) ** 2;
    const maxTrees = totalChunks * config.treesPerChunk;
    const maxRocks = totalChunks * config.rocksPerChunk;
    const maxGrass = totalChunks * config.grassPerChunk;

    const treeWind = {
      anchorY: 0,
      amplitude: 0.032,
      frequency: 1.45,
      spatialScale: 0.055,
      heightPower: 1.35,
    };

    if (maxTrees > 0) {
      // 1a. Conifer pines
      const cTrunkGeom = new THREE.CylinderGeometry(0.22, 0.36, 2.2, 7);
      cTrunkGeom.translate(0, 1.1, 0);
      const cTrunkMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.95,
      });
      applyWindSway(cTrunkMat, this.windUniforms, treeWind);
      this.coniferTrunkMesh = this.createInstanced(cTrunkGeom, cTrunkMat, maxTrees);

      const cLowGeom = new THREE.ConeGeometry(1.72, 2.5, 8);
      cLowGeom.translate(0, 2.75, 0);
      const cLowMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.85,
        flatShading: true,
      });
      applyWindSway(cLowMat, this.windUniforms, treeWind);
      this.coniferLowMesh = this.createInstanced(cLowGeom, cLowMat, maxTrees);

      const cHighGeom = new THREE.ConeGeometry(1.32, 2.3, 8);
      cHighGeom.translate(0, 4.15, 0);
      const cHighMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.82,
        flatShading: true,
      });
      applyWindSway(cHighMat, this.windUniforms, treeWind);
      this.coniferHighMesh = this.createInstanced(cHighGeom, cHighMat, maxTrees);

      const cTopGeom = new THREE.ConeGeometry(0.84, 1.9, 8);
      cTopGeom.translate(0, 5.45, 0);
      const cTopMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.8,
        flatShading: true,
      });
      applyWindSway(cTopMat, this.windUniforms, treeWind);
      this.coniferTopMesh = this.createInstanced(cTopGeom, cTopMat, maxTrees);

      // 1b. Broadleaf & Acacia trees
      const bTrunkGeom = new THREE.CylinderGeometry(0.24, 0.42, 2.6, 8);
      bTrunkGeom.translate(0, 1.3, 0);
      const bTrunkMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.95,
      });
      applyWindSway(bTrunkMat, this.windUniforms, treeWind);
      this.broadTrunkMesh = this.createInstanced(bTrunkGeom, bTrunkMat, maxTrees);

      const bLowGeom = new THREE.DodecahedronGeometry(1.75, 1);
      bLowGeom.scale(1.06, 0.82, 1.06);
      bLowGeom.translate(0, 3.45, 0);
      const bLowMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.85,
        flatShading: true,
      });
      applyWindSway(bLowMat, this.windUniforms, treeWind);
      this.broadLowMesh = this.createInstanced(bLowGeom, bLowMat, maxTrees);

      const bHighGeom = new THREE.DodecahedronGeometry(1.28, 1);
      bHighGeom.scale(1.04, 0.84, 1.04);
      bHighGeom.translate(0.28, 4.45, 0.16);
      const bHighMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.82,
        flatShading: true,
      });
      applyWindSway(bHighMat, this.windUniforms, treeWind);
      this.broadHighMesh = this.createInstanced(bHighGeom, bHighMat, maxTrees);

      // 1c. Desert Cacti
      const cactusStemGeom = new THREE.CylinderGeometry(0.28, 0.34, 2.8, 7);
      cactusStemGeom.translate(0, 1.4, 0);
      const cactusMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        flatShading: true,
      });
      this.cactusStemMesh = this.createInstanced(
        cactusStemGeom,
        cactusMat,
        maxTrees
      );

      const armLGeom = new THREE.CylinderGeometry(0.18, 0.2, 1.15, 6);
      armLGeom.translate(-0.48, 1.85, 0);
      const armLMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        flatShading: true,
      });
      this.cactusArmLMesh = this.createInstanced(armLGeom, armLMat, maxTrees);

      const armRGeom = new THREE.CylinderGeometry(0.17, 0.19, 0.95, 6);
      armRGeom.translate(0.46, 1.55, 0);
      const armRMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        flatShading: true,
      });
      this.cactusArmRMesh = this.createInstanced(armRGeom, armRMat, maxTrees);

      this.group.add(
        this.coniferTrunkMesh,
        this.coniferLowMesh,
        this.coniferHighMesh,
        this.coniferTopMesh,
        this.broadTrunkMesh,
        this.broadLowMesh,
        this.broadHighMesh,
        this.cactusStemMesh,
        this.cactusArmLMesh,
        this.cactusArmRMesh
      );
    }

    // 2. Rocks
    if (maxRocks > 0) {
      const rockGeom = new THREE.DodecahedronGeometry(0.65, 0);
      const rockMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.92,
        flatShading: true,
      });
      this.rockMesh = this.createInstanced(rockGeom, rockMat, maxRocks);
      this.group.add(this.rockMesh);
    }

    // 3. Decorative grass tufts with crossed tapered blades and wind wave deformation
    if (maxGrass > 0) {
      const grassGeom = createGrassClusterGeometry();
      const grassMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.85,
        metalness: 0.02,
        side: THREE.DoubleSide,
      });
      applyWindSway(grassMat, this.windUniforms, {
        anchorY: 0,
        amplitude: 0.38,
        frequency: 3.1,
        spatialScale: 0.14,
        heightPower: 1.65,
      });
      this.grassMesh = this.createInstanced(grassGeom, grassMat, maxGrass, false);
      this.group.add(this.grassMesh);
    }

    // 4. Edible Plant Organisms (matching wind sway on bushes & berries)
    const plantWind = {
      anchorY: 0,
      amplitude: 0.16,
      frequency: 2.3,
      spatialScale: 0.11,
      heightPower: 1.4,
    };
    const plantCap = Math.max(MAX_PLANTS_CAPACITY, env.plants.length);
    const leafGeom = new THREE.IcosahedronGeometry(0.56, 1);
    leafGeom.scale(1.12, 0.84, 1.12);
    leafGeom.translate(0, 0.36, 0);
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      flatShading: true,
    });
    applyWindSway(leafMat, this.windUniforms, plantWind);
    this.plantLeafMesh = this.createInstanced(leafGeom, leafMat, plantCap);

    const berryGeom = new THREE.SphereGeometry(0.19, 8, 6);
    berryGeom.translate(0, 0.68, 0);
    const berryMat = new THREE.MeshStandardMaterial({
      color: 0xf4c430,
      emissive: 0x453200,
      roughness: 0.45,
      flatShading: true,
    });
    applyWindSway(berryMat, this.windUniforms, plantWind);
    this.plantBerryMesh = new THREE.InstancedMesh(berryGeom, berryMat, plantCap);
    this.plantBerryMesh.castShadow = false;
    this.plantBerryMesh.frustumCulled = false;

    this.group.add(this.plantLeafMesh, this.plantBerryMesh);
    this.syncPlants(env.plants);
  }

  /**
   * Streams trees, cacti, rocks, and grass for chunks around (targetX, targetZ).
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
    let coniferIdx = 0;
    let broadIdx = 0;
    let cactusIdx = 0;
    let rockIdx = 0;
    let grassIdx = 0;

    for (let cz = centerCz - r; cz <= centerCz + r; cz++) {
      for (let cx = centerCx - r; cx <= centerCx + r; cx++) {
        const props = env.getChunkProps(terrain, config, cx, cz);

        for (let i = 0; i < props.trees.length; i++) {
          const t = props.trees[i];
          const def = BIOME_DEFINITIONS[t.biome];
          const v = t.colorVariation;

          if (
            def.treeStyle === 'cactus' &&
            this.cactusStemMesh &&
            this.cactusArmLMesh &&
            this.cactusArmRMesh
          ) {
            this.dummy.position.set(t.x, t.y - 0.1, t.z);
            this.dummy.rotation.set(0, t.rotationY, 0);
            this.dummy.scale.setScalar(t.scale);
            this.dummy.updateMatrix();
            this.cactusStemMesh.setMatrixAt(cactusIdx, this.dummy.matrix);
            this.cactusArmLMesh.setMatrixAt(cactusIdx, this.dummy.matrix);
            this.cactusArmRMesh.setMatrixAt(cactusIdx, this.dummy.matrix);

            this.color.setRGB(
              def.trunkColor[0] * v,
              def.trunkColor[1] * v,
              def.trunkColor[2] * v
            );
            this.cactusStemMesh.setColorAt(cactusIdx, this.color);

            this.color.setRGB(
              def.canopyLowColor[0] * v,
              def.canopyLowColor[1] * v,
              def.canopyLowColor[2] * v
            );
            this.cactusArmLMesh.setColorAt(cactusIdx, this.color);
            this.cactusArmRMesh.setColorAt(cactusIdx, this.color);
            cactusIdx++;
          } else if (
            (def.treeStyle === 'broadleaf' || def.treeStyle === 'acacia') &&
            this.broadTrunkMesh &&
            this.broadLowMesh &&
            this.broadHighMesh
          ) {
            this.dummy.position.set(t.x, t.y - 0.1, t.z);
            this.dummy.rotation.set(0, t.rotationY, 0);
            this.dummy.scale.setScalar(t.scale);
            this.dummy.updateMatrix();
            this.broadTrunkMesh.setMatrixAt(broadIdx, this.dummy.matrix);

            if (def.treeStyle === 'acacia') {
              // Flat, wide umbrella crown for Savanna acacia
              this.dummy.scale.set(t.scale * 1.4, t.scale * 0.45, t.scale * 1.4);
              this.dummy.position.set(t.x, t.y + 1.6 * t.scale, t.z);
              this.dummy.updateMatrix();
            }
            this.broadLowMesh.setMatrixAt(broadIdx, this.dummy.matrix);
            this.broadHighMesh.setMatrixAt(broadIdx, this.dummy.matrix);

            this.color.setRGB(
              def.trunkColor[0] * v,
              def.trunkColor[1] * v,
              def.trunkColor[2] * v
            );
            this.broadTrunkMesh.setColorAt(broadIdx, this.color);

            this.color.setRGB(
              def.canopyLowColor[0] * v,
              def.canopyLowColor[1] * v,
              def.canopyLowColor[2] * v
            );
            this.broadLowMesh.setColorAt(broadIdx, this.color);

            this.color.setRGB(
              def.canopyHighColor[0] * v,
              def.canopyHighColor[1] * v,
              def.canopyHighColor[2] * v
            );
            this.broadHighMesh.setColorAt(broadIdx, this.color);
            broadIdx++;
          } else if (
            this.coniferTrunkMesh &&
            this.coniferLowMesh &&
            this.coniferHighMesh &&
            this.coniferTopMesh
          ) {
            this.dummy.position.set(t.x, t.y - 0.1, t.z);
            this.dummy.rotation.set(0, t.rotationY, 0);
            this.dummy.scale.setScalar(t.scale);
            this.dummy.updateMatrix();

            this.coniferTrunkMesh.setMatrixAt(coniferIdx, this.dummy.matrix);
            this.coniferLowMesh.setMatrixAt(coniferIdx, this.dummy.matrix);
            this.coniferHighMesh.setMatrixAt(coniferIdx, this.dummy.matrix);
            this.coniferTopMesh.setMatrixAt(coniferIdx, this.dummy.matrix);

            this.color.setRGB(
              def.trunkColor[0] * v,
              def.trunkColor[1] * v,
              def.trunkColor[2] * v
            );
            this.coniferTrunkMesh.setColorAt(coniferIdx, this.color);

            this.color.setRGB(
              def.canopyLowColor[0] * v,
              def.canopyLowColor[1] * v,
              def.canopyLowColor[2] * v
            );
            this.coniferLowMesh.setColorAt(coniferIdx, this.color);

            this.color.setRGB(
              def.canopyHighColor[0] * v,
              def.canopyHighColor[1] * v,
              def.canopyHighColor[2] * v
            );
            this.coniferHighMesh.setColorAt(coniferIdx, this.color);
            this.coniferTopMesh.setColorAt(coniferIdx, this.color);
            coniferIdx++;
          }
        }

        if (this.rockMesh) {
          for (let i = 0; i < props.rocks.length; i++) {
            const rk = props.rocks[i];
            const def = BIOME_DEFINITIONS[rk.biome];
            this.dummy.position.set(rk.x, rk.y + rk.scaleY * 0.22, rk.z);
            this.dummy.rotation.set(0.15, rk.rotationY, 0.1);
            this.dummy.scale.set(rk.scaleX, rk.scaleY, rk.scaleZ);
            this.dummy.updateMatrix();
            this.rockMesh.setMatrixAt(rockIdx, this.dummy.matrix);

            this.color.setRGB(
              def.rockColor[0] * rk.tint,
              def.rockColor[1] * rk.tint,
              def.rockColor[2] * rk.tint
            );
            this.rockMesh.setColorAt(rockIdx, this.color);
            rockIdx++;
          }
        }

        if (this.grassMesh) {
          for (let i = 0; i < props.grass.length; i++) {
            const g = props.grass[i];
            const def = BIOME_DEFINITIONS[g.biome];
            this.dummy.position.set(g.x, g.y - 0.04, g.z);
            this.dummy.rotation.set(0, g.rotationY, 0);
            this.dummy.scale.setScalar(g.scale);
            this.dummy.updateMatrix();
            this.grassMesh.setMatrixAt(grassIdx, this.dummy.matrix);

            this.color.setRGB(
              def.grassColor[0] * g.tint,
              def.grassColor[1] * g.tint,
              def.grassColor[2] * g.tint
            );
            this.grassMesh.setColorAt(grassIdx, this.color);
            grassIdx++;
          }
        }
      }
    }

    this.commitGroup(
      [
        this.coniferTrunkMesh,
        this.coniferLowMesh,
        this.coniferHighMesh,
        this.coniferTopMesh,
      ],
      coniferIdx
    );
    this.commitGroup(
      [this.broadTrunkMesh, this.broadLowMesh, this.broadHighMesh],
      broadIdx
    );
    this.commitGroup(
      [this.cactusStemMesh, this.cactusArmLMesh, this.cactusArmRMesh],
      cactusIdx
    );
    this.commitGroup([this.rockMesh], rockIdx);
    this.commitGroup([this.grassMesh], grassIdx);
  }

  private commitGroup(
    meshes: (THREE.InstancedMesh | null)[],
    count: number
  ): void {
    for (const m of meshes) {
      if (!m) continue;
      m.count = count;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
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

    const updateColors = count !== this.lastColoredPlantCount;

    for (let i = 0; i < count; i++) {
      const p = plants[i];
      if (updateColors) {
        const c = BIOME_DEFINITIONS[p.biome].plantLeafColor;
        this.color.setRGB(c[0], c[1], c[2]);
        this.plantLeafMesh.setColorAt(i, this.color);
      }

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

    if (updateColors && this.plantLeafMesh.instanceColor) {
      this.plantLeafMesh.instanceColor.needsUpdate = true;
      this.lastColoredPlantCount = count;
    }

    this.plantLeafMesh.instanceMatrix.needsUpdate = true;
    this.plantBerryMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    const meshes = [
      this.coniferTrunkMesh,
      this.coniferLowMesh,
      this.coniferHighMesh,
      this.coniferTopMesh,
      this.broadTrunkMesh,
      this.broadLowMesh,
      this.broadHighMesh,
      this.cactusStemMesh,
      this.cactusArmLMesh,
      this.cactusArmRMesh,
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

    this.coniferTrunkMesh = null;
    this.coniferLowMesh = null;
    this.coniferHighMesh = null;
    this.coniferTopMesh = null;
    this.broadTrunkMesh = null;
    this.broadLowMesh = null;
    this.broadHighMesh = null;
    this.cactusStemMesh = null;
    this.cactusArmLMesh = null;
    this.cactusArmRMesh = null;
    this.rockMesh = null;
    this.grassMesh = null;
    this.plantLeafMesh = null;
    this.plantBerryMesh = null;
  }
}
