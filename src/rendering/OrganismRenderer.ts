import * as THREE from 'three';
import type { CreatureEntity } from '../types/organism';

interface CreatureRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  legs: THREE.Mesh[];
}

/**
 * Renders Herbivores and Carnivores with distinct low-poly 3D models,
 * shared geometries/materials, and stride animations.
 */
export class OrganismRenderer {
  readonly group = new THREE.Group();

  private readonly rigs = new Map<number, CreatureRig>();

  // Shared geometries & materials across all creatures
  private readonly sharedGeometries: THREE.BufferGeometry[] = [];
  private readonly sharedMaterials: THREE.Material[] = [];

  private readonly herbBodyGeom: THREE.BufferGeometry;
  private readonly herbHeadGeom: THREE.BufferGeometry;
  private readonly herbEarGeom: THREE.BufferGeometry;
  private readonly herbLegGeom: THREE.BufferGeometry;
  private readonly herbBodyMat: THREE.MeshStandardMaterial;
  private readonly herbAccentMat: THREE.MeshStandardMaterial;

  private readonly carnBodyGeom: THREE.BufferGeometry;
  private readonly carnHeadGeom: THREE.BufferGeometry;
  private readonly carnSnoutGeom: THREE.BufferGeometry;
  private readonly carnEarGeom: THREE.BufferGeometry;
  private readonly carnTailGeom: THREE.BufferGeometry;
  private readonly carnLegGeom: THREE.BufferGeometry;
  private readonly carnBodyMat: THREE.MeshStandardMaterial;
  private readonly carnAccentMat: THREE.MeshStandardMaterial;

  private readonly eyeGeom: THREE.BufferGeometry;
  private readonly eyeMat: THREE.MeshStandardMaterial;

  private readonly playerRing: THREE.Mesh;

  constructor() {
    // Herbivore shared assets (graceful tan/cream grazer)
    this.herbBodyGeom = new THREE.BoxGeometry(0.68, 0.55, 1.18);
    this.herbHeadGeom = new THREE.BoxGeometry(0.42, 0.42, 0.56);
    this.herbEarGeom = new THREE.ConeGeometry(0.11, 0.28, 4);
    this.herbLegGeom = new THREE.BoxGeometry(0.14, 0.52, 0.14);
    this.herbLegGeom.translate(0, -0.26, 0);

    this.herbBodyMat = new THREE.MeshStandardMaterial({
      color: 0xd9b382,
      roughness: 0.78,
    });
    this.herbAccentMat = new THREE.MeshStandardMaterial({
      color: 0xf4e4c1,
      roughness: 0.8,
    });

    // Carnivore shared assets (sleek crimson-rust predator)
    this.carnBodyGeom = new THREE.BoxGeometry(0.76, 0.62, 1.48);
    this.carnHeadGeom = new THREE.BoxGeometry(0.5, 0.46, 0.55);
    this.carnSnoutGeom = new THREE.BoxGeometry(0.32, 0.26, 0.42);
    this.carnEarGeom = new THREE.ConeGeometry(0.12, 0.3, 4);
    this.carnTailGeom = new THREE.BoxGeometry(0.18, 0.18, 0.68);
    this.carnLegGeom = new THREE.BoxGeometry(0.17, 0.56, 0.17);
    this.carnLegGeom.translate(0, -0.28, 0);

    this.carnBodyMat = new THREE.MeshStandardMaterial({
      color: 0xb83b2e,
      roughness: 0.7,
    });
    this.carnAccentMat = new THREE.MeshStandardMaterial({
      color: 0x3b2322,
      roughness: 0.75,
    });

    this.eyeGeom = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    this.eyeMat = new THREE.MeshStandardMaterial({ color: 0x111111 });

    this.sharedGeometries.push(
      this.herbBodyGeom,
      this.herbHeadGeom,
      this.herbEarGeom,
      this.herbLegGeom,
      this.carnBodyGeom,
      this.carnHeadGeom,
      this.carnSnoutGeom,
      this.carnEarGeom,
      this.carnTailGeom,
      this.carnLegGeom,
      this.eyeGeom
    );
    this.sharedMaterials.push(
      this.herbBodyMat,
      this.herbAccentMat,
      this.carnBodyMat,
      this.carnAccentMat,
      this.eyeMat
    );

    const ringGeom = new THREE.RingGeometry(0.95, 1.3, 28);
    ringGeom.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x58e6ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    this.playerRing = new THREE.Mesh(ringGeom, ringMat);
    this.playerRing.visible = false;
    this.sharedGeometries.push(ringGeom);
    this.sharedMaterials.push(ringMat);
    this.group.add(this.playerRing);
  }

  clearRigs(): void {
    for (const rig of this.rigs.values()) {
      this.group.remove(rig.root);
    }
    this.rigs.clear();
  }

  sync(herbivores: CreatureEntity[], carnivores: CreatureEntity[]): void {
    this.playerRing.visible = false;
    this.syncList(herbivores);
    this.syncList(carnivores);
  }

  private syncList(creatures: CreatureEntity[]): void {
    for (let i = 0; i < creatures.length; i++) {
      const c = creatures[i];
      let rig = this.rigs.get(c.id);

      if (!c.alive) {
        if (rig) {
          this.group.remove(rig.root);
          this.rigs.delete(c.id);
        }
        continue;
      }

      if (!rig) {
        rig =
          c.type === 'herbivore'
            ? this.createHerbivoreRig()
            : this.createCarnivoreRig();
        rig.root.traverse((obj) => {
          obj.userData.creatureId = c.id;
        });
        this.rigs.set(c.id, rig);
        this.group.add(rig.root);
      }

      if (c.playerControlled) {
        this.playerRing.visible = true;
        this.playerRing.position.set(c.x, c.y + 0.1, c.z);
      }

      rig.root.position.set(c.x, c.y, c.z);
      rig.root.rotation.y = c.heading;

      // Stride animation
      const speedNorm = c.maxSpeed > 0 ? Math.min(1, c.speed / c.maxSpeed) : 0;
      const swing = Math.sin(c.stridePhase) * 0.55 * speedNorm;
      const bob = Math.abs(Math.cos(c.stridePhase)) * 0.08 * speedNorm;

      rig.bodyGroup.position.y = bob;
      rig.legs[0].rotation.x = swing;
      rig.legs[1].rotation.x = -swing;
      rig.legs[2].rotation.x = -swing;
      rig.legs[3].rotation.x = swing;
    }
  }

  private createHerbivoreRig(): CreatureRig {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const torso = new THREE.Mesh(this.herbBodyGeom, this.herbBodyMat);
    torso.position.set(0, 0.74, 0);
    torso.castShadow = true;
    torso.receiveShadow = true;
    bodyGroup.add(torso);

    const head = new THREE.Mesh(this.herbHeadGeom, this.herbAccentMat);
    head.position.set(0, 1.15, 0.56);
    head.castShadow = true;
    bodyGroup.add(head);

    const earL = new THREE.Mesh(this.herbEarGeom, this.herbBodyMat);
    earL.position.set(-0.15, 1.44, 0.45);
    earL.rotation.z = 0.25;
    const earR = new THREE.Mesh(this.herbEarGeom, this.herbBodyMat);
    earR.position.set(0.15, 1.44, 0.45);
    earR.rotation.z = -0.25;
    bodyGroup.add(earL, earR);

    const eyeL = new THREE.Mesh(this.eyeGeom, this.eyeMat);
    eyeL.position.set(-0.2, 1.2, 0.76);
    const eyeR = new THREE.Mesh(this.eyeGeom, this.eyeMat);
    eyeR.position.set(0.2, 1.2, 0.76);
    bodyGroup.add(eyeL, eyeR);

    const legPositions: [number, number, number][] = [
      [-0.22, 0.52, 0.42], // FL
      [0.22, 0.52, 0.42],  // FR
      [-0.22, 0.52, -0.42], // BL
      [0.22, 0.52, -0.42],  // BR
    ];

    const legs: THREE.Mesh[] = [];
    for (const [lx, ly, lz] of legPositions) {
      const leg = new THREE.Mesh(this.herbLegGeom, this.herbAccentMat);
      leg.position.set(lx, ly, lz);
      leg.castShadow = true;
      bodyGroup.add(leg);
      legs.push(leg);
    }

    return { root, bodyGroup, legs };
  }

  private createCarnivoreRig(): CreatureRig {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const torso = new THREE.Mesh(this.carnBodyGeom, this.carnBodyMat);
    torso.position.set(0, 0.82, 0);
    torso.castShadow = true;
    torso.receiveShadow = true;
    bodyGroup.add(torso);

    const head = new THREE.Mesh(this.carnHeadGeom, this.carnBodyMat);
    head.position.set(0, 1.12, 0.74);
    head.castShadow = true;
    bodyGroup.add(head);

    const snout = new THREE.Mesh(this.carnSnoutGeom, this.carnAccentMat);
    snout.position.set(0, 1.04, 1.12);
    snout.castShadow = true;
    bodyGroup.add(snout);

    const earL = new THREE.Mesh(this.carnEarGeom, this.carnAccentMat);
    earL.position.set(-0.17, 1.44, 0.65);
    const earR = new THREE.Mesh(this.carnEarGeom, this.carnAccentMat);
    earR.position.set(0.17, 1.44, 0.65);
    bodyGroup.add(earL, earR);

    const tail = new THREE.Mesh(this.carnTailGeom, this.carnAccentMat);
    tail.position.set(0, 0.92, -0.95);
    tail.rotation.x = 0.45;
    tail.castShadow = true;
    bodyGroup.add(tail);

    const eyeL = new THREE.Mesh(this.eyeGeom, this.eyeMat);
    eyeL.position.set(-0.22, 1.18, 0.98);
    const eyeR = new THREE.Mesh(this.eyeGeom, this.eyeMat);
    eyeR.position.set(0.22, 1.18, 0.98);
    bodyGroup.add(eyeL, eyeR);

    const legPositions: [number, number, number][] = [
      [-0.26, 0.56, 0.52],
      [0.26, 0.56, 0.52],
      [-0.26, 0.56, -0.52],
      [0.26, 0.56, -0.52],
    ];

    const legs: THREE.Mesh[] = [];
    for (const [lx, ly, lz] of legPositions) {
      const leg = new THREE.Mesh(this.carnLegGeom, this.carnAccentMat);
      leg.position.set(lx, ly, lz);
      leg.castShadow = true;
      bodyGroup.add(leg);
      legs.push(leg);
    }

    return { root, bodyGroup, legs };
  }

  dispose(): void {
    this.clearRigs();
    for (const g of this.sharedGeometries) g.dispose();
    for (const m of this.sharedMaterials) m.dispose();
  }
}
