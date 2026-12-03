import * as THREE from 'three';
import type { PlantEntity, SleepSite } from '../types/organism';
import type { SimConfig } from '../types/simulation';
import { BIOME_DEFINITIONS } from '../world/BiomeSystem';
import {
  MAX_PLANTS_CAPACITY,
  MAX_SLEEP_SITES,
  type EnvironmentSystem,
} from '../world/EnvironmentSystem';
import type { TerrainGenerator } from '../world/TerrainGenerator';
import type { AtmosphereModifiers } from '../world/WeatherSystem';
import { applyWindSway, createWindUniforms } from './WindShader';

function createGrassBladeTexture(isTall: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 64, 128);
    // Draw a crisp multi-veined grass blade silhouette from bottom (y=128) to tip (y=0)
    const grad = ctx.createLinearGradient(0, 128, 0, 0);
    grad.addColorStop(0, isTall ? '#26441c' : '#2e5222');
    grad.addColorStop(0.45, isTall ? '#649e3a' : '#73b046');
    grad.addColorStop(0.85, isTall ? '#b5d66b' : '#aed466');
    grad.addColorStop(1, '#e4f09a');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(8, 128);
    ctx.quadraticCurveTo(12, 62, 32, 2);
    ctx.quadraticCurveTo(52, 62, 56, 128);
    ctx.closePath();
    ctx.fill();

    // Central leaf vein & subtle longitudinal ribs
    ctx.strokeStyle = 'rgba(255, 255, 210, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(32, 126);
    ctx.lineTo(32, 10);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(20, 45, 15, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(22, 126);
    ctx.quadraticCurveTo(24, 70, 30, 18);
    ctx.moveTo(42, 126);
    ctx.quadraticCurveTo(40, 70, 34, 18);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createFoliageTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#c8d6be';
    ctx.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 42; i++) {
      const x = ((i * 37) % 64);
      const y = ((i * 53) % 64);
      const r = 4 + (i % 5);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(40,70,30,0.22)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGrassClusterGeometry(isTall: boolean): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const blades = isTall
    ? [
        { angle: 0.0, height: 1.48, tilt: 0.42, width: 0.22, offset: 0.08 },
        { angle: 0.9, height: 1.24, tilt: 0.36, width: 0.19, offset: 0.1 },
        { angle: 1.8, height: 1.42, tilt: 0.44, width: 0.21, offset: 0.09 },
        { angle: 2.7, height: 1.18, tilt: 0.32, width: 0.18, offset: 0.11 },
        { angle: 3.6, height: 1.52, tilt: 0.48, width: 0.22, offset: 0.07 },
        { angle: 4.5, height: 1.3, tilt: 0.38, width: 0.19, offset: 0.1 },
        { angle: 5.4, height: 1.36, tilt: 0.4, width: 0.2, offset: 0.09 },
      ]
    : [
        { angle: 0.1, height: 0.48, tilt: 0.18, width: 0.14, offset: 0.045 },
        { angle: 1.35, height: 0.38, tilt: 0.15, width: 0.125, offset: 0.055 },
        { angle: 2.6, height: 0.45, tilt: 0.17, width: 0.135, offset: 0.05 },
        { angle: 3.9, height: 0.36, tilt: 0.14, width: 0.12, offset: 0.045 },
        { angle: 5.1, height: 0.43, tilt: 0.17, width: 0.13, offset: 0.055 },
      ];

  for (const b of blades) {
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    const tx = -sin;
    const tz = cos;
    const ox = cos * b.offset;
    const oz = sin * b.offset;

    const hw0 = b.width * 0.5;
    const hw1 = b.width * 0.36;
    const midY = b.height * 0.5;
    const midTilt = b.tilt * 0.34;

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

    // Lower quad with UVs (v: 0 -> 0.5)
    positions.push(bLx, 0, bLz, bRx, 0, bRz, mRx, midY, mRz);
    uvs.push(0, 0, 1, 0, 1, 0.5);
    positions.push(bLx, 0, bLz, mRx, midY, mRz, mLx, midY, mLz);
    uvs.push(0, 0, 1, 0.5, 0, 0.5);

    // Upper tapered quad/tip with UVs (v: 0.5 -> 1.0)
    positions.push(mLx, midY, mLz, mRx, midY, mRz, tipX, b.height, tipZ);
    uvs.push(0, 0.5, 1, 0.5, 0.5, 1);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Renders streamed chunk trees (conifers, broadleafs, savanna acacias,
 * desert cacti), rocks, textured short & tall grass, sleeping sites,
 * and regenerating edible berry bushes.
 */
export class VegetationRenderer {
  readonly group = new THREE.Group();

  private coniferTrunkMesh: THREE.InstancedMesh | null = null;
  private coniferLowMesh: THREE.InstancedMesh | null = null;
  private coniferHighMesh: THREE.InstancedMesh | null = null;
  private coniferTopMesh: THREE.InstancedMesh | null = null;

  private broadTrunkMesh: THREE.InstancedMesh | null = null;
  private broadLowMesh: THREE.InstancedMesh | null = null;
  private broadHighMesh: THREE.InstancedMesh | null = null;

  private cactusStemMesh: THREE.InstancedMesh | null = null;
  private cactusArmLMesh: THREE.InstancedMesh | null = null;
  private cactusArmRMesh: THREE.InstancedMesh | null = null;

  private rockMesh: THREE.InstancedMesh | null = null;
  private shortGrassMesh: THREE.InstancedMesh | null = null;
  private tallGrassMesh: THREE.InstancedMesh | null = null;
  private plantLeafMesh: THREE.InstancedMesh | null = null;
  private plantBerryMesh: THREE.InstancedMesh | null = null;
  private sleepBedMesh: THREE.InstancedMesh | null = null;
  private sleepRimMesh: THREE.InstancedMesh | null = null;
  private sleepRoofMesh: THREE.InstancedMesh | null = null;

  private shortGrassTex: THREE.CanvasTexture | null = null;
  private tallGrassTex: THREE.CanvasTexture | null = null;
  private foliageTex: THREE.CanvasTexture | null = null;

  private lastCenterCx = Number.NaN;
  private lastCenterCz = Number.NaN;
  private lastColoredPlantCount = -1;
  private lastSleepSiteCount = -1;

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
    this.lastSleepSiteCount = -1;

    this.shortGrassTex = createGrassBladeTexture(false);
    this.tallGrassTex = createGrassBladeTexture(true);
    this.foliageTex = createFoliageTexture();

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
        map: this.foliageTex,
        roughness: 0.85,
        flatShading: true,
      });
      applyWindSway(cLowMat, this.windUniforms, treeWind);
      this.coniferLowMesh = this.createInstanced(cLowGeom, cLowMat, maxTrees);

      const cHighGeom = new THREE.ConeGeometry(1.32, 2.3, 8);
      cHighGeom.translate(0, 4.15, 0);
      const cHighMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.foliageTex,
        roughness: 0.82,
        flatShading: true,
      });
      applyWindSway(cHighMat, this.windUniforms, treeWind);
      this.coniferHighMesh = this.createInstanced(cHighGeom, cHighMat, maxTrees);

      const cTopGeom = new THREE.ConeGeometry(0.84, 1.9, 8);
      cTopGeom.translate(0, 5.45, 0);
      const cTopMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.foliageTex,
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
        map: this.foliageTex,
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
        map: this.foliageTex,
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

    // 3. Textured Short Grass & Tall Ambush Grass with wind wave deformation
    if (maxGrass > 0) {
      const shortGeom = createGrassClusterGeometry(false);
      const shortMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.shortGrassTex,
        alphaTest: 0.32,
        roughness: 0.86,
        metalness: 0.02,
        side: THREE.DoubleSide,
      });
      applyWindSway(shortMat, this.windUniforms, {
        anchorY: 0,
        amplitude: 0.34,
        frequency: 3.1,
        spatialScale: 0.14,
        heightPower: 1.55,
      });
      this.shortGrassMesh = this.createInstanced(
        shortGeom,
        shortMat,
        maxGrass,
        false
      );

      const tallGeom = createGrassClusterGeometry(true);
      const tallMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.tallGrassTex,
        alphaTest: 0.32,
        roughness: 0.84,
        metalness: 0.02,
        side: THREE.DoubleSide,
      });
      applyWindSway(tallMat, this.windUniforms, {
        anchorY: 0,
        amplitude: 0.44,
        frequency: 2.6,
        spatialScale: 0.12,
        heightPower: 1.65,
      });
      this.tallGrassMesh = this.createInstanced(
        tallGeom,
        tallMat,
        maxGrass,
        false
      );

      this.group.add(this.shortGrassMesh, this.tallGrassMesh);
    }

    // 4. Edible Berry Bushes (distinct textured foliage + berries)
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
      map: this.foliageTex,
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

    // 5. Animal Sleeping Groves & 3D Sheltered Dens
    {
      const cap = Math.max(MAX_SLEEP_SITES, env.sleepSites.length);
      const bedGeom = new THREE.CylinderGeometry(2.2, 2.5, 0.14, 14);
      bedGeom.translate(0, 0.06, 0);
      const bedMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.foliageTex,
        roughness: 0.94,
      });
      this.sleepBedMesh = this.createInstanced(bedGeom, bedMat, cap, false);

      const rimGeom = new THREE.TorusGeometry(2.55, 0.28, 6, 16);
      rimGeom.rotateX(Math.PI / 2);
      rimGeom.translate(0, 0.14, 0);
      const rimMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.92,
        flatShading: true,
      });
      this.sleepRimMesh = this.createInstanced(rimGeom, rimMat, cap, true);

      // Rock/earth den overhang hood covering the rear half of a den
      const roofGeom = new THREE.SphereGeometry(
        2.65,
        10,
        7,
        0,
        Math.PI * 1.15,
        0,
        Math.PI * 0.52
      );
      roofGeom.scale(1.12, 0.72, 1.05);
      roofGeom.rotateY(Math.PI * 0.425);
      roofGeom.translate(0, 0.04, -0.35);
      const roofMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.9,
        flatShading: true,
      });
      this.sleepRoofMesh = this.createInstanced(roofGeom, roofMat, cap, true);

      this.group.add(this.sleepBedMesh, this.sleepRimMesh, this.sleepRoofMesh);
      this.syncSleepSites(env.sleepSites);
    }
  }

  syncSleepSites(sites: SleepSite[]): void {
    if (!this.sleepBedMesh || !this.sleepRimMesh || !this.sleepRoofMesh) return;
    if (sites.length === this.lastSleepSiteCount) return;
    this.lastSleepSiteCount = sites.length;

    for (let i = 0; i < sites.length; i++) {
      const s = sites[i];
      const baseScale = s.radius / 4.2;
      this.dummy.position.set(s.x, s.y - 0.02, s.z);
      this.dummy.rotation.set(0, s.id * 1.1, 0);
      this.dummy.scale.setScalar(baseScale);
      this.dummy.updateMatrix();
      this.sleepBedMesh.setMatrixAt(i, this.dummy.matrix);
      this.sleepRimMesh.setMatrixAt(i, this.dummy.matrix);

      if (s.kind === 'den') {
        this.dummy.scale.setScalar(baseScale * 1.04);
        this.dummy.updateMatrix();
        this.sleepRoofMesh.setMatrixAt(i, this.dummy.matrix);

        this.color.setHex(0x524535);
        this.sleepBedMesh.setColorAt(i, this.color);
        this.color.setHex(0x6c655c);
        this.sleepRimMesh.setColorAt(i, this.color);
        const def = BIOME_DEFINITIONS[s.biome];
        this.color.setRGB(
          def.rockColor[0] * 0.92,
          def.rockColor[1] * 0.92,
          def.rockColor[2] * 0.92
        );
        this.sleepRoofMesh.setColorAt(i, this.color);
      } else {
        // Open mossy sleeping grove (low shrubby/stone windbreak on the back rim)
        this.dummy.scale.set(baseScale * 0.72, baseScale * 0.32, baseScale * 0.72);
        this.dummy.updateMatrix();
        this.sleepRoofMesh.setMatrixAt(i, this.dummy.matrix);

        this.color.setHex(0x889948);
        this.sleepBedMesh.setColorAt(i, this.color);
        this.color.setHex(0x5d4a35);
        this.sleepRimMesh.setColorAt(i, this.color);
        this.color.setHex(0x4c6b36);
        this.sleepRoofMesh.setColorAt(i, this.color);
      }
    }
    this.commitGroup(
      [this.sleepBedMesh, this.sleepRimMesh, this.sleepRoofMesh],
      sites.length
    );
  }

  /**
   * Streams trees, cacti, rocks, short grass, and tall ambush grass for chunks around (targetX, targetZ).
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
    let shortGrassIdx = 0;
    let tallGrassIdx = 0;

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

        for (let i = 0; i < props.grass.length; i++) {
          const g = props.grass[i];
          const def = BIOME_DEFINITIONS[g.biome];
          this.dummy.position.set(g.x, g.y - 0.04, g.z);
          this.dummy.rotation.set(0, g.rotationY, 0);
          this.dummy.scale.setScalar(g.scale);
          this.dummy.updateMatrix();

          // Slight warm-olive / lush-emerald variation across blades
          const warmShift = (g.tint - 1) * 0.25;
          this.color.setRGB(
            Math.max(0, Math.min(1, def.grassColor[0] * g.tint + warmShift)),
            Math.max(0, Math.min(1, def.grassColor[1] * g.tint)),
            Math.max(0, Math.min(1, def.grassColor[2] * g.tint - warmShift * 0.5))
          );

          if (g.isTall && this.tallGrassMesh) {
            this.tallGrassMesh.setMatrixAt(tallGrassIdx, this.dummy.matrix);
            this.tallGrassMesh.setColorAt(tallGrassIdx, this.color);
            tallGrassIdx++;
          } else if (this.shortGrassMesh) {
            this.shortGrassMesh.setMatrixAt(shortGrassIdx, this.dummy.matrix);
            this.shortGrassMesh.setColorAt(shortGrassIdx, this.color);
            shortGrassIdx++;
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
    this.commitGroup([this.shortGrassMesh], shortGrassIdx);
    this.commitGroup([this.tallGrassMesh], tallGrassIdx);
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
      this.shortGrassMesh,
      this.tallGrassMesh,
      this.plantLeafMesh,
      this.plantBerryMesh,
      this.sleepBedMesh,
      this.sleepRimMesh,
      this.sleepRoofMesh,
    ];

    for (const mesh of meshes) {
      if (mesh) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        this.group.remove(mesh);
      }
    }

    if (this.shortGrassTex) {
      this.shortGrassTex.dispose();
      this.shortGrassTex = null;
    }
    if (this.tallGrassTex) {
      this.tallGrassTex.dispose();
      this.tallGrassTex = null;
    }
    if (this.foliageTex) {
      this.foliageTex.dispose();
      this.foliageTex = null;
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
    this.shortGrassMesh = null;
    this.tallGrassMesh = null;
    this.plantLeafMesh = null;
    this.plantBerryMesh = null;
    this.sleepBedMesh = null;
    this.sleepRimMesh = null;
    this.sleepRoofMesh = null;
  }
}
