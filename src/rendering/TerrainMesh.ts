import * as THREE from 'three';
import type { TerrainGenerator } from '../world/TerrainGenerator';

/**
 * Builds the procedural terrain mesh and surrounding coastal water plane.
 */
export class TerrainMesh {
  readonly group = new THREE.Group();
  private terrainMesh: THREE.Mesh | null = null;
  private waterMesh: THREE.Mesh | null = null;

  build(terrain: TerrainGenerator): void {
    this.dispose();

    const size = terrain.halfSize * 2;
    const geom = new THREE.PlaneGeometry(
      size,
      size,
      terrain.segments,
      terrain.segments
    );
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = terrain.getHeightAt(x, z);
      pos.setY(i, y);

      const slope = terrain.getSlopeAt(x, z);
      const [r, g, b] = terrain.getColorAt(y, slope);
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
      flatShading: false,
    });

    this.terrainMesh = new THREE.Mesh(geom, terrainMat);
    this.terrainMesh.receiveShadow = true;
    this.group.add(this.terrainMesh);

    // Surrounding ocean / lake plane around the island shore
    const waterGeom = new THREE.CircleGeometry(terrain.halfSize * 3.2, 48);
    waterGeom.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x246a82,
      roughness: 0.25,
      metalness: 0.15,
      transparent: true,
      opacity: 0.88,
    });
    this.waterMesh = new THREE.Mesh(waterGeom, waterMat);
    this.waterMesh.position.y = -0.15;
    this.waterMesh.receiveShadow = true;
    this.group.add(this.waterMesh);
  }

  dispose(): void {
    if (this.terrainMesh) {
      this.terrainMesh.geometry.dispose();
      (this.terrainMesh.material as THREE.Material).dispose();
      this.group.remove(this.terrainMesh);
      this.terrainMesh = null;
    }
    if (this.waterMesh) {
      this.waterMesh.geometry.dispose();
      (this.waterMesh.material as THREE.Material).dispose();
      this.group.remove(this.waterMesh);
      this.waterMesh = null;
    }
  }
}
