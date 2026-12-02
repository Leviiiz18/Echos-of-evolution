import * as THREE from 'three';
import {
  SPECIES_PROFILES,
  type SpeciesKind,
} from '../entities/SpeciesCatalog';
import type { CreatureEntity } from '../types/organism';

interface CreatureRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  legs: THREE.Mesh[];
  healthBar: THREE.Group;
  healthFill: THREE.Mesh;
  nameSprite: THREE.Sprite;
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
  private readonly speciesMaterials = new Map<
    string,
    { body: THREE.MeshStandardMaterial; accent: THREE.MeshStandardMaterial }
  >();
  private readonly nameLabelMaterials = new Map<
    SpeciesKind,
    THREE.SpriteMaterial
  >();
  private readonly nameLabelTextures: THREE.CanvasTexture[] = [];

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

  private readonly healthBgGeom: THREE.BufferGeometry;
  private readonly healthFillGeom: THREE.BufferGeometry;
  private readonly healthBgMat: THREE.MeshBasicMaterial;
  private readonly healthGreenMat: THREE.MeshBasicMaterial;
  private readonly healthAmberMat: THREE.MeshBasicMaterial;
  private readonly healthRedMat: THREE.MeshBasicMaterial;
  private readonly activePreyIds = new Set<number>();
  private readonly invQuat = new THREE.Quaternion();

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

    // Combat-only 3D health bar assets
    this.healthBgGeom = new THREE.PlaneGeometry(1.24, 0.17);
    this.healthFillGeom = new THREE.PlaneGeometry(1.16, 0.11);
    this.healthFillGeom.translate(0.58, 0, 0);

    this.healthBgMat = new THREE.MeshBasicMaterial({
      color: 0x0b1117,
      transparent: true,
      opacity: 0.78,
      depthTest: true,
    });
    this.healthGreenMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
    this.healthAmberMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    this.healthRedMat = new THREE.MeshBasicMaterial({ color: 0xf87171 });

    this.sharedGeometries.push(this.healthBgGeom, this.healthFillGeom);
    this.sharedMaterials.push(
      this.healthBgMat,
      this.healthGreenMat,
      this.healthAmberMat,
      this.healthRedMat
    );
  }

  clearRigs(): void {
    for (const rig of this.rigs.values()) {
      this.group.remove(rig.root);
    }
    this.rigs.clear();
  }

  sync(
    herbivores: CreatureEntity[],
    carnivores: CreatureEntity[],
    cameraQuaternion?: THREE.Quaternion,
    possessedCreature?: CreatureEntity | null,
    hoveredCreatureId: number | null = null
  ): void {
    this.playerRing.visible = false;
    this.activePreyIds.clear();

    for (let i = 0; i < carnivores.length; i++) {
      const c = carnivores[i];
      if (c.alive && c.state === 'hunt' && c.targetId !== null) {
        this.activePreyIds.add(c.targetId);
      }
    }

    this.syncList(
      herbivores,
      herbivores,
      carnivores,
      cameraQuaternion,
      possessedCreature,
      hoveredCreatureId
    );
    this.syncList(
      carnivores,
      herbivores,
      carnivores,
      cameraQuaternion,
      possessedCreature,
      hoveredCreatureId
    );
  }

  private syncList(
    creatures: CreatureEntity[],
    herbivores: CreatureEntity[],
    carnivores: CreatureEntity[],
    cameraQuaternion?: THREE.Quaternion,
    possessedCreature?: CreatureEntity | null,
    hoveredCreatureId: number | null = null
  ): void {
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
            ? this.createHerbivoreRig(c.speciesKind, c.genome.coatHueShift)
            : this.createCarnivoreRig(c.speciesKind, c.genome.coatHueShift);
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
      rig.root.scale.setScalar(c.genome.sizeGene * c.growthScale);

      // Stride, hunter pounce jump, and herbivore swift dash animations
      const speedNorm = c.maxSpeed > 0 ? Math.min(1.6, c.speed / c.maxSpeed) : 0;
      const swing = Math.sin(c.stridePhase) * 0.55 * Math.min(1.2, speedNorm);
      const bob = Math.abs(Math.cos(c.stridePhase)) * 0.08 * Math.min(1.2, speedNorm);

      let jumpArc = 0;
      let pitch = 0;
      let roll = 0;
      let stretchZ = 1;
      let legSwingScale = 1;

      if (c.dashTimer > 0) {
        if (c.type === 'carnivore') {
          // Fox-style high pounce jump arc with upward takeoff -> nose-dive landing
          const progress = Math.max(0, Math.min(1, 1 - c.dashTimer / 0.68));
          jumpArc = Math.sin(progress * Math.PI) * 1.15;
          pitch = (progress - 0.45) * 0.65;
          stretchZ = 1.08;
          legSwingScale = 0.25;
        } else {
          // Herbivore grounded swift dash / speed boost
          jumpArc = 0;
          pitch = 0.14;
          stretchZ = 1.1;
          legSwingScale = 1.25;
        }
      } else if (c.injuredTimer > 0) {
        // Wounded slow limp wobble
        pitch = 0.15;
        roll = Math.sin(c.stridePhase * 1.4) * 0.15;
        legSwingScale = 0.6;
      } else if (c.state === 'graze' && c.grazingProgress > 0) {
        // Grazing nibble bobbing head down toward bush
        pitch = 0.26 + Math.sin(c.age * 9) * 0.08;
        legSwingScale = 0.15;
      } else if (c.recoveryTimer > 0 && c.type === 'carnivore') {
        jumpArc = -0.07;
        pitch = 0.08;
      }

      rig.bodyGroup.position.y = bob + jumpArc;
      rig.bodyGroup.rotation.x = pitch;
      rig.bodyGroup.rotation.z = roll;
      rig.bodyGroup.scale.set(1, 1, stretchZ);
      rig.legs[0].rotation.x = swing * legSwingScale;
      rig.legs[1].rotation.x = -swing * legSwingScale;
      rig.legs[2].rotation.x = -swing * legSwingScale;
      rig.legs[3].rotation.x = swing * legSwingScale;

      // Show health bar ONLY during active hunting / combat
      let showHealth = false;
      if (c.type === 'carnivore') {
        if (!c.playerControlled) {
          showHealth =
            c.state === 'hunt' ||
            this.activePreyIds.has(c.id) ||
            c.injuredTimer > 0;
        } else {
          showHealth =
            c.biteCooldown > 0 ||
            c.dashTimer > 0 ||
            c.injuredTimer > 0 ||
            this.activePreyIds.has(c.id);
          if (!showHealth) {
            for (let j = 0; j < herbivores.length; j++) {
              const h = herbivores[j];
              if (!h.alive) continue;
              const dx = h.x - c.x;
              const dz = h.z - c.z;
              if (dx * dx + dz * dz < 26 * 26) {
                showHealth = true;
                break;
              }
            }
          }
          if (!showHealth) {
            for (let j = 0; j < carnivores.length; j++) {
              const other = carnivores[j];
              if (!other.alive || other.id === c.id) continue;
              const dx = other.x - c.x;
              const dz = other.z - c.z;
              if (dx * dx + dz * dz < 26 * 26) {
                showHealth = true;
                break;
              }
            }
          }
        }
      } else {
        showHealth =
          this.activePreyIds.has(c.id) ||
          c.state === 'flee' ||
          c.injuredTimer > 0;
      }

      rig.healthBar.visible = showHealth;
      if (showHealth) {
        const ratio =
          c.maxHealth > 0
            ? Math.max(0.02, Math.min(1, c.health / c.maxHealth))
            : 0;
        rig.healthFill.scale.x = ratio;
        rig.healthFill.material =
          ratio > 0.6
            ? this.healthGreenMat
            : ratio > 0.3
              ? this.healthAmberMat
              : this.healthRedMat;

        if (cameraQuaternion) {
          this.invQuat.copy(rig.root.quaternion).invert();
          rig.healthBar.quaternion.copy(this.invQuat).multiply(cameraQuaternion);
        }
      }

      // Show floating animal name when encountered nearby, hovered, or in combat
      let showName = hoveredCreatureId === c.id || showHealth;
      if (
        !showName &&
        possessedCreature &&
        possessedCreature.alive &&
        c.id !== possessedCreature.id
      ) {
        const dx = c.x - possessedCreature.x;
        const dz = c.z - possessedCreature.z;
        if (dx * dx + dz * dz <= 36 * 36) {
          showName = true;
        }
      }
      rig.nameSprite.visible = showName;
    }
  }

  private getNameLabelMaterial(speciesKind: SpeciesKind): THREE.SpriteMaterial {
    const existing = this.nameLabelMaterials.get(speciesKind);
    if (existing) return existing;

    const profile = SPECIES_PROFILES[speciesKind];
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 56;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Pill background
      const padX = 12;
      const w = canvas.width - padX * 2;
      const h = 40;
      const y = 8;
      ctx.fillStyle = 'rgba(10, 16, 24, 0.84)';
      ctx.strokeStyle = profile.badgeColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(padX, y, w, h, 20);
      ctx.fill();
      ctx.stroke();

      // Colored species dot
      ctx.fillStyle = profile.badgeColor;
      ctx.beginPath();
      ctx.arc(padX + 20, y + h * 0.5, 6, 0, Math.PI * 2);
      ctx.fill();

      // Species Name
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 20px Inter, Segoe UI, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(profile.name, padX + 34, y + h * 0.5 + 1);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    this.nameLabelTextures.push(texture);

    const mat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: true,
    });
    this.nameLabelMaterials.set(speciesKind, mat);
    this.sharedMaterials.push(mat);
    return mat;
  }

  private createNameSprite(speciesKind: SpeciesKind): THREE.Sprite {
    const sprite = new THREE.Sprite(this.getNameLabelMaterial(speciesKind));
    sprite.position.set(0, 2.34, 0);
    sprite.scale.set(2.55, 0.56, 1);
    sprite.visible = false;
    sprite.raycast = () => {};
    return sprite;
  }

  private createHealthBar(): { healthBar: THREE.Group; healthFill: THREE.Mesh } {
    const healthBar = new THREE.Group();
    healthBar.position.set(0, 1.95, 0);
    healthBar.visible = false;

    const bg = new THREE.Mesh(this.healthBgGeom, this.healthBgMat);
    const healthFill = new THREE.Mesh(this.healthFillGeom, this.healthGreenMat);
    healthFill.position.set(-0.58, 0, 0.005);

    healthBar.add(bg, healthFill);
    return { healthBar, healthFill };
  }

  private getSpeciesMaterials(
    speciesKind: SpeciesKind,
    coatHueShift: number
  ): { body: THREE.MeshStandardMaterial; accent: THREE.MeshStandardMaterial } {
    const hueBucket = Math.max(-3, Math.min(3, Math.round(coatHueShift * 20)));
    const key = `${speciesKind}:${hueBucket}`;
    const existing = this.speciesMaterials.get(key);
    if (existing) return existing;

    const profile = SPECIES_PROFILES[speciesKind];
    const bodyColor = new THREE.Color(profile.bodyColor);
    bodyColor.offsetHSL(hueBucket * 0.012, 0, hueBucket * 0.015);

    const accentColor = new THREE.Color(profile.accentColor);
    accentColor.offsetHSL(hueBucket * 0.008, 0, hueBucket * 0.01);

    const body = new THREE.MeshStandardMaterial({
      color: bodyColor,
      roughness: profile.trophic === 'herbivore' ? 0.78 : 0.7,
    });
    const accent = new THREE.MeshStandardMaterial({
      color: accentColor,
      roughness: profile.trophic === 'herbivore' ? 0.8 : 0.75,
    });
    this.sharedMaterials.push(body, accent);
    const pair = { body, accent };
    this.speciesMaterials.set(key, pair);
    return pair;
  }

  private createHerbivoreRig(
    speciesKind: SpeciesKind,
    coatHueShift: number
  ): CreatureRig {
    const { body: bodyMat, accent: accentMat } = this.getSpeciesMaterials(
      speciesKind,
      coatHueShift
    );
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const torso = new THREE.Mesh(this.herbBodyGeom, bodyMat);
    torso.position.set(0, 0.74, 0);
    torso.castShadow = true;
    torso.receiveShadow = true;
    bodyGroup.add(torso);

    const head = new THREE.Mesh(this.herbHeadGeom, accentMat);
    head.position.set(0, 1.15, 0.56);
    head.castShadow = true;
    bodyGroup.add(head);

    const earL = new THREE.Mesh(this.herbEarGeom, bodyMat);
    earL.position.set(-0.15, 1.44, 0.45);
    earL.rotation.z = 0.25;
    const earR = new THREE.Mesh(this.herbEarGeom, bodyMat);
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
      const leg = new THREE.Mesh(this.herbLegGeom, accentMat);
      leg.position.set(lx, ly, lz);
      leg.castShadow = true;
      bodyGroup.add(leg);
      legs.push(leg);
    }

    const { healthBar, healthFill } = this.createHealthBar();
    const nameSprite = this.createNameSprite(speciesKind);
    root.add(healthBar, nameSprite);

    return { root, bodyGroup, legs, healthBar, healthFill, nameSprite };
  }

  private createCarnivoreRig(
    speciesKind: SpeciesKind,
    coatHueShift: number
  ): CreatureRig {
    const { body: bodyMat, accent: accentMat } = this.getSpeciesMaterials(
      speciesKind,
      coatHueShift
    );
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const torso = new THREE.Mesh(this.carnBodyGeom, bodyMat);
    torso.position.set(0, 0.82, 0);
    torso.castShadow = true;
    torso.receiveShadow = true;
    bodyGroup.add(torso);

    const head = new THREE.Mesh(this.carnHeadGeom, bodyMat);
    head.position.set(0, 1.12, 0.74);
    head.castShadow = true;
    bodyGroup.add(head);

    const snout = new THREE.Mesh(this.carnSnoutGeom, accentMat);
    snout.position.set(0, 1.04, 1.12);
    snout.castShadow = true;
    bodyGroup.add(snout);

    const earL = new THREE.Mesh(this.carnEarGeom, accentMat);
    earL.position.set(-0.17, 1.44, 0.65);
    const earR = new THREE.Mesh(this.carnEarGeom, accentMat);
    earR.position.set(0.17, 1.44, 0.65);
    bodyGroup.add(earL, earR);

    const tail = new THREE.Mesh(this.carnTailGeom, accentMat);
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
      const leg = new THREE.Mesh(this.carnLegGeom, accentMat);
      leg.position.set(lx, ly, lz);
      leg.castShadow = true;
      bodyGroup.add(leg);
      legs.push(leg);
    }

    const { healthBar, healthFill } = this.createHealthBar();
    const nameSprite = this.createNameSprite(speciesKind);
    root.add(healthBar, nameSprite);

    return { root, bodyGroup, legs, healthBar, healthFill, nameSprite };
  }

  dispose(): void {
    this.clearRigs();
    this.speciesMaterials.clear();
    this.nameLabelMaterials.clear();
    for (const t of this.nameLabelTextures) t.dispose();
    for (const g of this.sharedGeometries) g.dispose();
    for (const m of this.sharedMaterials) m.dispose();
  }
}
