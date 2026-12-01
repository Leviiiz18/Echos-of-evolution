import * as THREE from 'three';
import type { SimConfig } from '../types/simulation';
import type { TerrainGenerator } from '../world/TerrainGenerator';

/**
 * Streams a grid of seamless procedural terrain chunks centered on the camera
 * target using a pooled set of PlaneGeometry meshes (zero runtime allocations).
 */
export class TerrainMesh {
  readonly group = new THREE.Group();

  private readonly activeChunks = new Map<string, THREE.Mesh>();
  private readonly freePool: THREE.Mesh[] = [];
  private sharedMaterial: THREE.MeshStandardMaterial | null = null;

  private terrain: TerrainGenerator | null = null;
  private chunkSize = 64;
  private chunkSegments = 24;
  private viewRadius = 4;
  private lastCenterCx = Number.NaN;
  private lastCenterCz = Number.NaN;

  initWorld(terrain: TerrainGenerator, config: SimConfig): void {
    this.dispose();

    this.terrain = terrain;
    this.chunkSize = config.chunkSize;
    this.chunkSegments = config.chunkSegments;
    this.viewRadius = config.viewChunkRadius;
    this.lastCenterCx = Number.NaN;
    this.lastCenterCz = Number.NaN;

    this.sharedMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
      flatShading: false,
    });

    const totalChunks = (this.viewRadius * 2 + 1) ** 2;
    for (let i = 0; i < totalChunks; i++) {
      const geom = new THREE.PlaneGeometry(
        this.chunkSize,
        this.chunkSize,
        this.chunkSegments,
        this.chunkSegments
      );
      geom.rotateX(-Math.PI / 2);

      const count = geom.attributes.position.count;
      geom.setAttribute(
        'color',
        new THREE.BufferAttribute(new Float32Array(count * 3), 3)
      );

      const mesh = new THREE.Mesh(geom, this.sharedMaterial);
      mesh.receiveShadow = true;
      mesh.visible = false;
      this.group.add(mesh);
      this.freePool.push(mesh);
    }

    this.updateAround(0, 0);
  }

  /**
   * Streams chunks around world (targetX, targetZ). Only updates buffers
   * when the camera target crosses a chunk boundary.
   */
  updateAround(targetX: number, targetZ: number): boolean {
    if (!this.terrain) return false;

    const centerCx = Math.floor(targetX / this.chunkSize);
    const centerCz = Math.floor(targetZ / this.chunkSize);
    if (centerCx === this.lastCenterCx && centerCz === this.lastCenterCz) {
      return false;
    }

    this.lastCenterCx = centerCx;
    this.lastCenterCz = centerCz;

    const minCx = centerCx - this.viewRadius;
    const maxCx = centerCx + this.viewRadius;
    const minCz = centerCz - this.viewRadius;
    const maxCz = centerCz + this.viewRadius;

    // Recycle out-of-range chunks into freePool
    for (const [key, mesh] of this.activeChunks.entries()) {
      const comma = key.indexOf(',');
      const cx = Number(key.slice(0, comma));
      const cz = Number(key.slice(comma + 1));
      if (cx < minCx || cx > maxCx || cz < minCz || cz > maxCz) {
        mesh.visible = false;
        this.activeChunks.delete(key);
        this.freePool.push(mesh);
      }
    }

    // Build newly entered chunks
    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = `${cx},${cz}`;
        if (this.activeChunks.has(key)) continue;

        const mesh = this.freePool.pop();
        if (!mesh) continue;

        this.populateChunkMesh(mesh, cx, cz, this.terrain);
        mesh.visible = true;
        this.activeChunks.set(key, mesh);
      }
    }

    return true;
  }

  private populateChunkMesh(
    mesh: THREE.Mesh,
    cx: number,
    cz: number,
    terrain: TerrainGenerator
  ): void {
    const worldOffsetX = cx * this.chunkSize + this.chunkSize * 0.5;
    const worldOffsetZ = cz * this.chunkSize + this.chunkSize * 0.5;
    mesh.position.set(worldOffsetX, 0, worldOffsetZ);

    const geom = mesh.geometry;
    const pos = geom.attributes.position as THREE.BufferAttribute;
    const norm = geom.attributes.normal as THREE.BufferAttribute;
    const col = geom.attributes.color as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      const wx = worldOffsetX + pos.getX(i);
      const wz = worldOffsetZ + pos.getZ(i);
      const wy = terrain.getHeightAt(wx, wz);

      pos.setY(i, wy);

      const [nx, ny, nz] = terrain.getNormalAt(wx, wz);
      norm.setXYZ(i, nx, ny, nz);

      const slope = terrain.getSlopeAt(wx, wz);
      const [r, g, b] = terrain.getColorAt(wx, wz, wy, slope);
      col.setXYZ(i, r, g, b);
    }

    pos.needsUpdate = true;
    norm.needsUpdate = true;
    col.needsUpdate = true;
    geom.computeBoundingSphere();
  }

  dispose(): void {
    for (const mesh of this.activeChunks.values()) {
      mesh.geometry.dispose();
      this.group.remove(mesh);
    }
    for (const mesh of this.freePool) {
      mesh.geometry.dispose();
      this.group.remove(mesh);
    }
    this.activeChunks.clear();
    this.freePool.length = 0;

    if (this.sharedMaterial) {
      this.sharedMaterial.dispose();
      this.sharedMaterial = null;
    }
    this.terrain = null;
  }
}
