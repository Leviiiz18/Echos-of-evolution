import * as THREE from 'three';
import type { PlantEntity } from '../types/organism';
import type { EnvironmentSystem } from '../world/EnvironmentSystem';

/**
 * Renders trees, rocks, decorative grass tufts, and edible plant organisms
 * using InstancedMesh batches for minimal draw calls.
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

  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  buildStatic(env: EnvironmentSystem): void {
    this.dispose();

    // 1. Trees (trunk + 2-tier low-poly canopy)
    if (env.trees.length > 0) {
      const count = env.trees.length;
      const trunkGeom = new THREE.CylinderGeometry(0.22, 0.36, 2.2, 7);
      trunkGeom.translate(0, 1.1, 0);
      const trunkMat = new THREE.MeshStandardMaterial({
        color: 0x5c4028,
        roughness: 0.95,
      });
      this.trunkMesh = new THREE.InstancedMesh(trunkGeom, trunkMat, count);
      this.trunkMesh.castShadow = true;
      this.trunkMesh.receiveShadow = true;

      const lowGeom = new THREE.ConeGeometry(1.65, 2.8, 7);
      lowGeom.translate(0, 3.1, 0);
      const lowMat = new THREE.MeshStandardMaterial({
        color: 0x2d6a36,
        roughness: 0.85,
        flatShading: true,
      });
      this.canopyLowMesh = new THREE.InstancedMesh(lowGeom, lowMat, count);
      this.canopyLowMesh.castShadow = true;
      this.canopyLowMesh.receiveShadow = true;

      const highGeom = new THREE.ConeGeometry(1.2, 2.3, 7);
      highGeom.translate(0, 4.5, 0);
      const highMat = new THREE.MeshStandardMaterial({
        color: 0x3b8044,
        roughness: 0.82,
        flatShading: true,
      });
      this.canopyHighMesh = new THREE.InstancedMesh(highGeom, highMat, count);
      this.canopyHighMesh.castShadow = true;
      this.canopyHighMesh.receiveShadow = true;

      for (let i = 0; i < count; i++) {
        const t = env.trees[i];
        this.dummy.position.set(t.x, t.y - 0.1, t.z);
        this.dummy.rotation.set(0, t.rotationY, 0);
        this.dummy.scale.setScalar(t.scale);
        this.dummy.updateMatrix();
        this.trunkMesh.setMatrixAt(i, this.dummy.matrix);
        this.canopyLowMesh.setMatrixAt(i, this.dummy.matrix);
        this.canopyHighMesh.setMatrixAt(i, this.dummy.matrix);
      }

      this.trunkMesh.instanceMatrix.needsUpdate = true;
      this.canopyLowMesh.instanceMatrix.needsUpdate = true;
      this.canopyHighMesh.instanceMatrix.needsUpdate = true;

      this.group.add(this.trunkMesh, this.canopyLowMesh, this.canopyHighMesh);
    }

    // 2. Rocks
    if (env.rocks.length > 0) {
      const count = env.rocks.length;
      const rockGeom = new THREE.DodecahedronGeometry(0.65, 0);
      const rockMat = new THREE.MeshStandardMaterial({
        color: 0x6f7378,
        roughness: 0.92,
        flatShading: true,
      });
      this.rockMesh = new THREE.InstancedMesh(rockGeom, rockMat, count);
      this.rockMesh.castShadow = true;
      this.rockMesh.receiveShadow = true;

      for (let i = 0; i < count; i++) {
        const r = env.rocks[i];
        this.dummy.position.set(r.x, r.y + r.scaleY * 0.25, r.z);
        this.dummy.rotation.set(0.15, r.rotationY, 0.1);
        this.dummy.scale.set(r.scaleX, r.scaleY, r.scaleZ);
        this.dummy.updateMatrix();
        this.rockMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.rockMesh.instanceMatrix.needsUpdate = true;
      this.group.add(this.rockMesh);
    }

    // 3. Decorative grass tufts (no shadow casting for high FPS)
    if (env.grass.length > 0) {
      const count = env.grass.length;
      const grassGeom = new THREE.ConeGeometry(0.14, 0.62, 4);
      grassGeom.translate(0, 0.28, 0);
      const grassMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.9,
      });
      this.grassMesh = new THREE.InstancedMesh(grassGeom, grassMat, count);
      this.grassMesh.castShadow = false;
      this.grassMesh.receiveShadow = true;

      for (let i = 0; i < count; i++) {
        const g = env.grass[i];
        this.dummy.position.set(g.x, g.y - 0.04, g.z);
        this.dummy.rotation.set(0, g.rotationY, 0);
        this.dummy.scale.set(g.scale, g.scale, g.scale);
        this.dummy.updateMatrix();
        this.grassMesh.setMatrixAt(i, this.dummy.matrix);

        this.color.setRGB(0.28 * g.tint, 0.58 * g.tint, 0.22 * g.tint);
        this.grassMesh.setColorAt(i, this.color);
      }
      this.grassMesh.instanceMatrix.needsUpdate = true;
      if (this.grassMesh.instanceColor) {
        this.grassMesh.instanceColor.needsUpdate = true;
      }
      this.group.add(this.grassMesh);
    }

    // 4. Edible Plant Organisms (lush bush + vibrant berry cluster)
    if (env.plants.length > 0) {
      const count = env.plants.length;
      const leafGeom = new THREE.IcosahedronGeometry(0.55, 0);
      leafGeom.translate(0, 0.35, 0);
      const leafMat = new THREE.MeshStandardMaterial({
        color: 0x3eb049,
        roughness: 0.78,
        flatShading: true,
      });
      this.plantLeafMesh = new THREE.InstancedMesh(leafGeom, leafMat, count);
      this.plantLeafMesh.castShadow = true;
      this.plantLeafMesh.receiveShadow = true;

      const berryGeom = new THREE.OctahedronGeometry(0.24, 0);
      berryGeom.translate(0, 0.68, 0);
      const berryMat = new THREE.MeshStandardMaterial({
        color: 0xf4c430,
        emissive: 0x453200,
        roughness: 0.45,
        flatShading: true,
      });
      this.plantBerryMesh = new THREE.InstancedMesh(berryGeom, berryMat, count);
      this.plantBerryMesh.castShadow = false;

      this.group.add(this.plantLeafMesh, this.plantBerryMesh);
      this.syncPlants(env.plants);
    }
  }

  /**
   * Updates edible plant instances so depleted plants shrink into small sprouts
   * and regrow visually as their timer counts down.
   */
  syncPlants(plants: PlantEntity[]): void {
    if (!this.plantLeafMesh || !this.plantBerryMesh) return;

    for (let i = 0; i < plants.length; i++) {
      const p = plants[i];
      if (p.available) {
        this.dummy.position.set(p.x, p.y - 0.05, p.z);
        this.dummy.rotation.set(0, p.rotationY, 0);
        this.dummy.scale.setScalar(p.scale);
        this.dummy.updateMatrix();
        this.plantLeafMesh.setMatrixAt(i, this.dummy.matrix);
        this.plantBerryMesh.setMatrixAt(i, this.dummy.matrix);
      } else {
        // Sprout scale indicates regrowth progress
        const progress =
          p.regrowDuration > 0
            ? Math.max(0.15, 1 - p.regrowTimer / p.regrowDuration)
            : 0.15;
        this.dummy.position.set(p.x, p.y - 0.05, p.z);
        this.dummy.rotation.set(0, p.rotationY, 0);
        this.dummy.scale.setScalar(p.scale * 0.35 * progress);
        this.dummy.updateMatrix();
        this.plantLeafMesh.setMatrixAt(i, this.dummy.matrix);

        // Hide berry until fully regrown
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
