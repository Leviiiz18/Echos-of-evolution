import * as THREE from 'three';
import {
  SPECIES_PROFILES,
  type SpeciesKind,
} from '../entities/SpeciesCatalog';
import type {
  BloodDroplet,
  CarcassEntity,
  CreatureEntity,
  CreatureSex,
} from '../types/organism';

interface CreatureRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  legs: THREE.Mesh[];
  healthBar: THREE.Group;
  healthFill: THREE.Mesh;
  nameSprite: THREE.Sprite;
  sleepSprite: THREE.Sprite;
  birthSprite: THREE.Sprite;
  scentSprite: THREE.Sprite;
  scentRing: THREE.Mesh;
  sightRing: THREE.Mesh;
  bodyMeshes: THREE.Mesh[];
  accentMeshes: THREE.Mesh[];
  speciesKind: SpeciesKind;
  coatHueShift: number;
  isCamouflaged: boolean;
}

/**
 * Renders Herbivores and Carnivores with distinct low-poly 3D models,
 * shared geometries/materials, and stride animations.
 */
export class OrganismRenderer {
  readonly group = new THREE.Group();

  private readonly rigs = new Map<number, CreatureRig>();
  private readonly carcassRigs = new Map<number, CreatureRig>();

  // Shared geometries & materials across all creatures
  private readonly sharedGeometries: THREE.BufferGeometry[] = [];
  private readonly sharedMaterials: THREE.Material[] = [];
  private readonly speciesMaterials = new Map<
    string,
    {
      body: THREE.MeshStandardMaterial;
      accent: THREE.MeshStandardMaterial;
      camoBody: THREE.MeshStandardMaterial;
      camoAccent: THREE.MeshStandardMaterial;
    }
  >();
  private readonly nameLabelMaterials = new Map<
    SpeciesKind,
    THREE.SpriteMaterial
  >();
  private readonly nameLabelTextures: THREE.CanvasTexture[] = [];

  private readonly herbBodyGeom: THREE.BufferGeometry;
  private readonly herbBellyGeom: THREE.BufferGeometry;
  private readonly herbNeckGeom: THREE.BufferGeometry;
  private readonly herbHeadGeom: THREE.BufferGeometry;
  private readonly herbMuzzleGeom: THREE.BufferGeometry;
  private readonly herbEarGeom: THREE.BufferGeometry;
  private readonly herbTailGeom: THREE.BufferGeometry;
  private readonly herbLegGeom: THREE.BufferGeometry;
  private readonly herbHornBaseGeom: THREE.BufferGeometry;
  private readonly herbHornTipGeom: THREE.BufferGeometry;

  private readonly carnBodyGeom: THREE.BufferGeometry;
  private readonly carnChestGeom: THREE.BufferGeometry;
  private readonly carnNeckGeom: THREE.BufferGeometry;
  private readonly carnHeadGeom: THREE.BufferGeometry;
  private readonly carnSnoutGeom: THREE.BufferGeometry;
  private readonly carnEarGeom: THREE.BufferGeometry;
  private readonly carnTailGeom: THREE.BufferGeometry;
  private readonly carnLegGeom: THREE.BufferGeometry;

  private readonly eyeGeom: THREE.BufferGeometry;
  private readonly noseGeom: THREE.BufferGeometry;
  private readonly ruffGeom: THREE.BufferGeometry;
  private readonly eyeMat: THREE.MeshStandardMaterial;
  private readonly hornMat: THREE.MeshStandardMaterial;
  private readonly noseMat: THREE.MeshStandardMaterial;

  private readonly playerRing: THREE.Mesh;

  private readonly healthBgGeom: THREE.BufferGeometry;
  private readonly healthFillGeom: THREE.BufferGeometry;
  private readonly healthBgMat: THREE.MeshBasicMaterial;
  private readonly healthGreenMat: THREE.MeshBasicMaterial;
  private readonly healthAmberMat: THREE.MeshBasicMaterial;
  private readonly healthRedMat: THREE.MeshBasicMaterial;
  private readonly activePreyIds = new Set<number>();
  private readonly activeCarcassIds = new Set<number>();
  private readonly invQuat = new THREE.Quaternion();
  private readonly sleepLabelMat: THREE.SpriteMaterial;
  private readonly birthLabelMat: THREE.SpriteMaterial;
  private readonly scentLabelMat: THREE.SpriteMaterial;
  private readonly scentRingGeom: THREE.BufferGeometry;
  private readonly scentRingMat: THREE.MeshBasicMaterial;
  private readonly sightRingMat: THREE.MeshBasicMaterial;
  private readonly bloodMesh: THREE.InstancedMesh;
  private readonly bloodDummy = new THREE.Object3D();

  constructor() {
    // Organic sculpted herbivore geometries (rounded torso, tapered limbs, neck & muzzle)
    this.herbBodyGeom = new THREE.CapsuleGeometry(0.29, 0.62, 6, 12);
    this.herbBodyGeom.rotateX(Math.PI / 2);

    this.herbBellyGeom = new THREE.CapsuleGeometry(0.22, 0.44, 4, 10);
    this.herbBellyGeom.rotateX(Math.PI / 2);

    this.herbNeckGeom = new THREE.CylinderGeometry(0.14, 0.21, 0.48, 10);

    this.herbHeadGeom = new THREE.CapsuleGeometry(0.17, 0.2, 5, 10);
    this.herbHeadGeom.rotateX(Math.PI / 2.25);

    this.herbMuzzleGeom = new THREE.CylinderGeometry(0.085, 0.135, 0.24, 8);
    this.herbMuzzleGeom.rotateX(Math.PI / 2);

    this.herbEarGeom = new THREE.ConeGeometry(0.085, 0.25, 6);
    this.herbEarGeom.scale(0.85, 1, 0.45);

    this.herbTailGeom = new THREE.CapsuleGeometry(0.055, 0.16, 4, 8);

    this.herbLegGeom = new THREE.CylinderGeometry(0.07, 0.044, 0.58, 8);
    this.herbLegGeom.translate(0, -0.29, 0);

    this.herbHornBaseGeom = new THREE.CylinderGeometry(0.022, 0.036, 0.34, 6);
    this.herbHornBaseGeom.translate(0, 0.17, 0);
    this.herbHornTipGeom = new THREE.ConeGeometry(0.022, 0.22, 6);
    this.herbHornTipGeom.translate(0, 0.11, 0);

    // Organic sculpted carnivore geometries (deep muscular chest, sleek torso, sculpted snout)
    this.carnBodyGeom = new THREE.CapsuleGeometry(0.3, 0.78, 6, 12);
    this.carnBodyGeom.rotateX(Math.PI / 2);

    this.carnChestGeom = new THREE.SphereGeometry(0.33, 10, 8);
    this.carnChestGeom.scale(0.92, 0.96, 1.08);

    this.carnNeckGeom = new THREE.CylinderGeometry(0.17, 0.24, 0.38, 10);

    this.carnHeadGeom = new THREE.SphereGeometry(0.24, 10, 8);
    this.carnHeadGeom.scale(0.94, 0.88, 1.08);

    this.carnSnoutGeom = new THREE.CylinderGeometry(0.09, 0.155, 0.3, 8);
    this.carnSnoutGeom.rotateX(Math.PI / 2);

    this.carnEarGeom = new THREE.ConeGeometry(0.095, 0.26, 6);
    this.carnEarGeom.scale(0.85, 1, 0.48);

    this.carnTailGeom = new THREE.CapsuleGeometry(0.075, 0.58, 5, 10);
    this.carnTailGeom.rotateX(Math.PI / 2);

    this.carnLegGeom = new THREE.CylinderGeometry(0.092, 0.056, 0.62, 8);
    this.carnLegGeom.translate(0, -0.31, 0);

    this.eyeGeom = new THREE.SphereGeometry(0.048, 8, 6);
    this.noseGeom = new THREE.SphereGeometry(0.055, 7, 6);
    this.ruffGeom = new THREE.SphereGeometry(0.24, 10, 8);
    this.ruffGeom.scale(1.05, 0.85, 0.95);

    this.eyeMat = new THREE.MeshStandardMaterial({
      color: 0x101214,
      roughness: 0.16,
      metalness: 0.12,
    });
    this.hornMat = new THREE.MeshStandardMaterial({
      color: 0x2e251f,
      roughness: 0.62,
      metalness: 0.08,
    });
    this.noseMat = new THREE.MeshStandardMaterial({
      color: 0x1a1514,
      roughness: 0.32,
    });

    this.sharedGeometries.push(
      this.herbBodyGeom,
      this.herbBellyGeom,
      this.herbNeckGeom,
      this.herbHeadGeom,
      this.herbMuzzleGeom,
      this.herbEarGeom,
      this.herbTailGeom,
      this.herbLegGeom,
      this.herbHornBaseGeom,
      this.herbHornTipGeom,
      this.carnBodyGeom,
      this.carnChestGeom,
      this.carnNeckGeom,
      this.carnHeadGeom,
      this.carnSnoutGeom,
      this.carnEarGeom,
      this.carnTailGeom,
      this.carnLegGeom,
      this.eyeGeom,
      this.noseGeom,
      this.ruffGeom
    );
    this.sharedMaterials.push(this.eyeMat, this.hornMat, this.noseMat);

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

    // Floating Zzz sleep bubble sprite material
    const zCanvas = document.createElement('canvas');
    zCanvas.width = 128;
    zCanvas.height = 64;
    const zCtx = zCanvas.getContext('2d');
    if (zCtx) {
      zCtx.clearRect(0, 0, 128, 64);
      zCtx.font = 'bold 34px Inter, Segoe UI, sans-serif';
      zCtx.textAlign = 'center';
      zCtx.textBaseline = 'middle';
      zCtx.strokeStyle = 'rgba(10, 18, 28, 0.9)';
      zCtx.lineWidth = 5;
      zCtx.strokeText('Zzz', 64, 34);
      zCtx.fillStyle = '#9ad8ff';
      zCtx.fillText('Zzz', 64, 34);
    }
    const zTex = new THREE.CanvasTexture(zCanvas);
    zTex.needsUpdate = true;
    this.nameLabelTextures.push(zTex);
    this.sleepLabelMat = new THREE.SpriteMaterial({
      map: zTex,
      transparent: true,
      depthTest: true,
    });
    this.sharedMaterials.push(this.sleepLabelMat);

    // Newborn birth alert sprite material
    const bCanvas = document.createElement('canvas');
    bCanvas.width = 192;
    bCanvas.height = 56;
    const bCtx = bCanvas.getContext('2d');
    if (bCtx) {
      bCtx.clearRect(0, 0, 192, 56);
      bCtx.fillStyle = 'rgba(24, 14, 28, 0.88)';
      bCtx.strokeStyle = '#ff9ad2';
      bCtx.lineWidth = 3;
      bCtx.beginPath();
      bCtx.roundRect(8, 8, 176, 40, 20);
      bCtx.fill();
      bCtx.stroke();
      bCtx.font = 'bold 21px Inter, Segoe UI, sans-serif';
      bCtx.textAlign = 'center';
      bCtx.textBaseline = 'middle';
      bCtx.fillStyle = '#ffe1f2';
      bCtx.fillText('♥ Newborn!', 96, 29);
    }
    const bTex = new THREE.CanvasTexture(bCanvas);
    bTex.needsUpdate = true;
    this.nameLabelTextures.push(bTex);
    this.birthLabelMat = new THREE.SpriteMaterial({
      map: bTex,
      transparent: true,
      depthTest: true,
    });
    this.sharedMaterials.push(this.birthLabelMat);

    // Scent / Attracted "[M] Mate" floating sprite + scent halo ring
    const sCanvas = document.createElement('canvas');
    sCanvas.width = 216;
    sCanvas.height = 56;
    const sCtx = sCanvas.getContext('2d');
    if (sCtx) {
      sCtx.clearRect(0, 0, 216, 56);
      sCtx.fillStyle = 'rgba(18, 42, 34, 0.9)';
      sCtx.strokeStyle = '#7ef7b0';
      sCtx.lineWidth = 3;
      sCtx.beginPath();
      sCtx.roundRect(8, 8, 200, 40, 20);
      sCtx.fill();
      sCtx.stroke();
      sCtx.font = 'bold 20px Inter, Segoe UI, sans-serif';
      sCtx.textAlign = 'center';
      sCtx.textBaseline = 'middle';
      sCtx.fillStyle = '#c8ffe0';
      sCtx.fillText('♥ Scent [M] Mate', 108, 29);
    }
    const sTex = new THREE.CanvasTexture(sCanvas);
    sTex.needsUpdate = true;
    this.nameLabelTextures.push(sTex);
    this.scentLabelMat = new THREE.SpriteMaterial({
      map: sTex,
      transparent: true,
      depthTest: true,
    });
    this.scentRingGeom = new THREE.RingGeometry(0.8, 1.08, 24);
    this.scentRingGeom.rotateX(-Math.PI / 2);
    this.scentRingMat = new THREE.MeshBasicMaterial({
      color: 0xff8ad4,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    });
    this.sightRingMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
    });
    this.sharedGeometries.push(this.scentRingGeom);
    this.sharedMaterials.push(
      this.scentLabelMat,
      this.scentRingMat,
      this.sightRingMat
    );

    // Combat blood splatter instanced droplets
    const bloodGeom = new THREE.SphereGeometry(1, 5, 4);
    const bloodMat = new THREE.MeshStandardMaterial({
      color: 0x990b17,
      roughness: 0.28,
      metalness: 0.1,
    });
    this.bloodMesh = new THREE.InstancedMesh(bloodGeom, bloodMat, 220);
    this.bloodMesh.frustumCulled = false;
    this.bloodMesh.count = 0;
    this.sharedGeometries.push(bloodGeom);
    this.sharedMaterials.push(bloodMat);
    this.group.add(this.bloodMesh);
  }

  clearRigs(): void {
    for (const rig of this.rigs.values()) {
      this.group.remove(rig.root);
    }
    this.rigs.clear();
    for (const rig of this.carcassRigs.values()) {
      this.group.remove(rig.root);
    }
    this.carcassRigs.clear();
  }

  sync(
    herbivores: CreatureEntity[],
    carnivores: CreatureEntity[],
    cameraQuaternion?: THREE.Quaternion,
    possessedCreature?: CreatureEntity | null,
    hoveredCreatureId: number | null = null,
    carcasses: CarcassEntity[] = [],
    bloodDroplets: BloodDroplet[] = []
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
    this.syncCarcasses(carcasses);
    this.syncBlood(bloodDroplets);
  }

  private syncBlood(droplets: BloodDroplet[]): void {
    const count = Math.min(220, droplets.length);
    for (let i = 0; i < count; i++) {
      const b = droplets[i];
      const fade = Math.max(0.25, b.life / Math.max(0.1, b.maxLife));
      const grounded = b.vy === 0;
      this.bloodDummy.position.set(b.x, b.y, b.z);
      this.bloodDummy.rotation.set(0, i * 0.7, 0);
      this.bloodDummy.scale.set(
        b.scale * (grounded ? 1.55 : 0.85) * fade,
        b.scale * (grounded ? 0.25 : 1.05) * fade,
        b.scale * (grounded ? 1.55 : 0.85) * fade
      );
      this.bloodDummy.updateMatrix();
      this.bloodMesh.setMatrixAt(i, this.bloodDummy.matrix);
    }
    this.bloodMesh.count = count;
    this.bloodMesh.instanceMatrix.needsUpdate = true;
  }

  private createRigForSpecies(
    speciesKind: SpeciesKind,
    coatHueShift: number,
    sex: CreatureSex,
    trophic: 'herbivore' | 'carnivore'
  ): CreatureRig {
    if (speciesKind === 'swamp_croc') {
      return this.createCrocodileRig(speciesKind, coatHueShift);
    }
    if (speciesKind === 'river_trout') {
      return this.createFishRig(speciesKind, coatHueShift);
    }
    if (speciesKind === 'steppe_rodent') {
      return this.createRodentRig(speciesKind, coatHueShift);
    }
    if (
      speciesKind === 'golden_eagle' ||
      speciesKind === 'rock_pigeon' ||
      speciesKind === 'coastal_gull'
    ) {
      return this.createBirdRig(speciesKind, coatHueShift);
    }
    return trophic === 'herbivore'
      ? this.createHerbivoreRig(speciesKind, coatHueShift, sex)
      : this.createCarnivoreRig(speciesKind, coatHueShift);
  }

  private syncCarcasses(carcasses: CarcassEntity[]): void {
    this.activeCarcassIds.clear();
    for (let i = 0; i < carcasses.length; i++) {
      const car = carcasses[i];
      this.activeCarcassIds.add(car.id);
      let rig = this.carcassRigs.get(car.id);
      if (!rig) {
        rig = this.createRigForSpecies(
          car.speciesKind,
          car.coatHueShift,
          'female',
          car.type
        );
        rig.healthBar.visible = false;
        rig.nameSprite.visible = false;
        rig.sleepSprite.visible = false;
        rig.birthSprite.visible = false;
        rig.scentSprite.visible = false;
        rig.scentRing.visible = false;
        rig.sightRing.visible = false;
        this.carcassRigs.set(car.id, rig);
        this.group.add(rig.root);
      }

      const nutritionRatio =
        car.maxNutrition > 0 ? Math.max(0.1, car.nutrition / car.maxNutrition) : 1;
      const scaleMult =
        car.carrierId !== null ? 0.68 : 0.62 + 0.38 * nutritionRatio;

      rig.root.position.set(car.x, car.y, car.z);
      rig.root.rotation.y = car.heading;
      rig.root.scale.setScalar(car.scale * scaleMult);

      // Fallen animal lying motionless on its side on the terrain or carried in jaws
      rig.bodyGroup.position.y = car.carrierId !== null ? 0.16 : 0.25;
      rig.bodyGroup.rotation.x = 0.06;
      rig.bodyGroup.rotation.z = Math.PI * 0.48;
      rig.legs[0].rotation.x = 0.28;
      rig.legs[1].rotation.x = 0.48;
      rig.legs[2].rotation.x = -0.22;
      rig.legs[3].rotation.x = -0.38;
    }

    for (const [id, rig] of this.carcassRigs.entries()) {
      if (!this.activeCarcassIds.has(id)) {
        this.group.remove(rig.root);
        this.carcassRigs.delete(id);
      }
    }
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
        rig = this.createRigForSpecies(
          c.speciesKind,
          c.genome.coatHueShift,
          c.sex,
          c.type
        );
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

      const renderY = c.burrowed ? c.y - 0.34 : c.y;
      rig.root.position.set(c.x, renderY, c.z);
      rig.root.rotation.y = c.heading;
      rig.root.scale.setScalar(
        c.burrowed ? c.genome.sizeGene * 0.45 : c.genome.sizeGene * c.growthScale
      );

      // Stride, hunter pounce jump, and herbivore swift dash animations
      const speedNorm = c.maxSpeed > 0 ? Math.min(1.6, c.speed / c.maxSpeed) : 0;
      const swing = Math.sin(c.stridePhase) * 0.55 * Math.min(1.2, speedNorm);
      const bob = Math.abs(Math.cos(c.stridePhase)) * 0.08 * Math.min(1.2, speedNorm);

      let jumpArc = 0;
      let pitch = 0;
      let roll = 0;
      let stretchZ = 1;
      let stretchY = 1;
      let legSwingScale = 1;
      let sleeping = false;

      if (c.state === 'sleep') {
        // Curled up sleeping posture with gentle breathing
        sleeping = true;
        jumpArc = -0.34;
        roll = 0.22;
        stretchY = 0.92 + Math.sin(c.age * 2.4) * 0.035;
        stretchZ = 0.96;
        legSwingScale = 0;
      } else if (c.dashTimer > 0) {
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
      } else if (c.camouflaged) {
        // Hunter crouched low & hidden inside tall grass
        jumpArc = -0.25;
        pitch = 0.12;
        stretchZ = 1.06;
        legSwingScale = 0.72;
      } else if (c.courtshipTimer > 0) {
        // Authentic IRL courtship display animations per species
        const kind = SPECIES_PROFILES[c.speciesKind].courtshipKind;
        const t = c.age * 1.4 + c.id;
        if (kind === 'prance_display' || kind === 'horn_strut') {
          jumpArc = Math.abs(Math.sin(t * 7.2)) * 0.26;
          pitch = -0.22 + Math.sin(t * 7.2) * 0.1;
          legSwingScale = 1.1;
        } else if (
          kind === 'bugle_rut' ||
          kind === 'howl_playbow' ||
          kind === 'yowl_scrape'
        ) {
          const wave = Math.sin(t * 5.0);
          pitch = wave > 0 ? -0.32 : 0.24;
          jumpArc = wave > 0 ? 0.08 : -0.08;
        } else {
          roll = Math.sin(t * 6.4) * 0.22;
          pitch = Math.sin(t * 12.8) * 0.08;
          stretchZ = 1.05;
        }
      } else if (c.state === 'drink') {
        // Head bowed forward toward water edge lapping water
        pitch = 0.34 + Math.sin(c.age * 11) * 0.06;
        legSwingScale = 0.08;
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

      // Swap translucent tall-grass camouflage materials when stealth toggles
      if (rig.isCamouflaged !== c.camouflaged) {
        rig.isCamouflaged = c.camouflaged;
        const mats = this.getSpeciesMaterials(
          rig.speciesKind,
          rig.coatHueShift
        );
        const targetBody = c.camouflaged ? mats.camoBody : mats.body;
        const targetAccent = c.camouflaged ? mats.camoAccent : mats.accent;
        for (let m = 0; m < rig.bodyMeshes.length; m++) {
          rig.bodyMeshes[m].material = targetBody;
        }
        for (let m = 0; m < rig.accentMeshes.length; m++) {
          rig.accentMeshes[m].material = targetAccent;
        }
      }

      rig.bodyGroup.position.y = (sleeping ? 0 : bob) + jumpArc;
      rig.bodyGroup.rotation.x = pitch;
      rig.bodyGroup.rotation.z = roll;
      rig.bodyGroup.scale.set(1, stretchY, stretchZ);
      rig.sleepSprite.visible = sleeping || c.state === 'perch';
      if (c.locomotion === 'bird') {
        const perched = sleeping || c.state === 'perch';
        const diving = c.state === 'dive';
        rig.bodyGroup.position.y = perched ? 0.16 : 0.4;
        rig.bodyGroup.rotation.x = perched
          ? -0.24
          : diving
            ? 0.56
            : c.altVelY > 1
              ? -0.22
              : 0.04;
        rig.bodyGroup.rotation.z = perched ? 0 : -c.turnRate * 0.05;
        if (perched) {
          rig.legs[0].rotation.z = 1.05;
          rig.legs[1].rotation.z = -1.05;
        } else if (diving) {
          rig.legs[0].rotation.z = 0.75;
          rig.legs[1].rotation.z = -0.75;
        } else {
          const flap = Math.sin(c.age * 11 + c.id) * 0.65;
          rig.legs[0].rotation.z = -flap;
          rig.legs[1].rotation.z = flap;
        }
      } else if (c.locomotion === 'fish') {
        rig.bodyGroup.position.y = 0;
        rig.bodyGroup.rotation.x = 0;
        rig.bodyGroup.rotation.z = 0;
        rig.legs[0].rotation.y = Math.sin(c.stridePhase * 2.2) * 0.42;
      } else if (c.locomotion === 'amphibious') {
        rig.bodyGroup.position.y = sleeping ? -0.05 : 0.05;
        rig.bodyGroup.rotation.x = 0;
        rig.bodyGroup.rotation.z = 0;
        for (let l = 0; l < 4; l++) {
          rig.legs[l].rotation.x = sleeping ? 0 : (l % 2 === 0 ? 1 : -1) * swing * 0.65;
        }
        if (rig.legs[4]) {
          rig.legs[4].rotation.y = sleeping ? 0 : Math.sin(c.stridePhase * 1.3) * 0.36;
        }
      } else if (sleeping) {
        rig.sleepSprite.position.set(0, 1.55 + Math.sin(c.age * 2.2) * 0.14, 0.25);
        rig.legs[0].rotation.x = -1.15;
        rig.legs[1].rotation.x = -1.15;
        rig.legs[2].rotation.x = 1.15;
        rig.legs[3].rotation.x = 1.15;
      } else {
        rig.legs[0].rotation.x = swing * legSwingScale;
        rig.legs[1].rotation.x = -swing * legSwingScale;
        rig.legs[2].rotation.x = -swing * legSwingScale;
        rig.legs[3].rotation.x = swing * legSwingScale;
      }

      const showScent =
        c.attractionProgress >= 100 && c.attractedById !== null && c.mateId === null;
      rig.scentSprite.visible = showScent;
      rig.scentRing.visible = showScent;
      if (showScent) {
        const pulse = 1 + Math.sin(c.age * 4.5) * 0.14;
        rig.scentRing.scale.setScalar(pulse);
        rig.scentSprite.position.set(0, 2.75 + Math.sin(c.age * 3.5) * 0.1, 0);
      }

      // Bird Aerial Clear-Sight: clearly highlights emerged rodents, fish & exposed small prey
      const viewerIsBird =
        Boolean(possessedCreature && possessedCreature.alive && possessedCreature.locomotion === 'bird');
      const isAerialExposedPrey =
        c.alive &&
        !c.burrowed &&
        c.locomotion !== 'bird' &&
        (c.speciesKind === 'steppe_rodent' ||
          c.locomotion === 'fish' ||
          (!c.camouflaged && c.growthScale <= 0.92));
      const showSight =
        viewerIsBird &&
        possessedCreature!.id !== c.id &&
        isAerialExposedPrey;
      rig.sightRing.visible = showSight;
      if (showSight) {
        const altScale = c.speciesKind === 'steppe_rodent' ? 2.6 : 1.75;
        const sightPulse = altScale + Math.sin(c.age * 6.5 + c.id) * 0.25;
        rig.sightRing.scale.setScalar(sightPulse);
      }

      // Show health bar ONLY during active hunting / combat (hidden while camouflaged in tall grass)
      let showHealth = false;
      if (c.type === 'carnivore') {
        if (!c.playerControlled) {
          showHealth =
            !c.camouflaged &&
            (c.state === 'hunt' ||
              this.activePreyIds.has(c.id) ||
              c.injuredTimer > 0);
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

      // Show floating animal name when hovered, near land player, or exposed below a possessed bird
      let showName = hoveredCreatureId === c.id;
      if (
        !showName &&
        possessedCreature &&
        possessedCreature.alive &&
        c.id !== possessedCreature.id &&
        !c.burrowed
      ) {
        const dx = c.x - possessedCreature.x;
        const dz = c.z - possessedCreature.z;
        const maxNameDist =
          possessedCreature.locomotion === 'bird' && isAerialExposedPrey ? 52 : 14;
        if (dx * dx + dz * dz <= maxNameDist * maxNameDist) {
          showName = true;
        }
      }
      rig.nameSprite.visible = showName;
      const showNewborn = c.parentIds !== null && c.age < 7.5;
      rig.birthSprite.visible = showNewborn;
      if (showNewborn) {
        rig.birthSprite.position.set(
          0,
          2.6 + Math.sin(c.age * 4.5) * 0.14,
          0
        );
      }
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

  private createSleepSprite(): THREE.Sprite {
    const sprite = new THREE.Sprite(this.sleepLabelMat);
    sprite.position.set(0, 1.55, 0.25);
    sprite.scale.set(1.25, 0.62, 1);
    sprite.visible = false;
    sprite.raycast = () => {};
    return sprite;
  }

  private createBirthSprite(): THREE.Sprite {
    const sprite = new THREE.Sprite(this.birthLabelMat);
    sprite.position.set(0, 2.6, 0);
    sprite.scale.set(2.1, 0.62, 1);
    sprite.visible = false;
    sprite.raycast = () => {};
    return sprite;
  }

  private createScentIndicators(): {
    scentSprite: THREE.Sprite;
    scentRing: THREE.Mesh;
    sightRing: THREE.Mesh;
  } {
    const scentSprite = new THREE.Sprite(this.scentLabelMat);
    scentSprite.position.set(0, 2.75, 0);
    scentSprite.scale.set(2.3, 0.6, 1);
    scentSprite.visible = false;
    scentSprite.raycast = () => {};

    const scentRing = new THREE.Mesh(this.scentRingGeom, this.scentRingMat);
    scentRing.position.set(0, 0.12, 0);
    scentRing.visible = false;
    scentRing.raycast = () => {};

    const sightRing = new THREE.Mesh(this.scentRingGeom, this.sightRingMat);
    sightRing.position.set(0, 0.2, 0);
    sightRing.visible = false;
    sightRing.raycast = () => {};
    return { scentSprite, scentRing, sightRing };
  }

  private createRodentRig(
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
    torso.position.set(0, 0.3, 0);
    torso.scale.set(0.65, 0.62, 0.72);
    torso.castShadow = true;
    bodyGroup.add(torso);

    const belly = new THREE.Mesh(this.herbBellyGeom, accentMat);
    belly.position.set(0, 0.24, 0.02);
    belly.scale.set(0.55, 0.45, 0.62);
    bodyGroup.add(belly);

    const head = new THREE.Mesh(this.herbHeadGeom, bodyMat);
    head.position.set(0, 0.39, 0.34);
    head.scale.set(0.75, 0.72, 0.85);
    bodyGroup.add(head);

    const earL = new THREE.Mesh(this.herbEarGeom, accentMat);
    earL.position.set(0.11, 0.54, 0.26);
    earL.scale.set(1.25, 0.9, 1.0);
    const earR = new THREE.Mesh(this.herbEarGeom, accentMat);
    earR.position.set(-0.11, 0.54, 0.26);
    earR.scale.set(1.25, 0.9, 1.0);
    bodyGroup.add(earL, earR);

    const eyeL = new THREE.Mesh(this.eyeGeom, this.eyeMat);
    eyeL.position.set(0.09, 0.43, 0.42);
    const eyeR = new THREE.Mesh(this.eyeGeom, this.eyeMat);
    eyeR.position.set(-0.09, 0.43, 0.42);
    bodyGroup.add(eyeL, eyeR);

    const legs: THREE.Mesh[] = [];
    for (const [lx, lz] of [
      [-0.14, 0.2],
      [0.14, 0.2],
      [-0.15, -0.22],
      [0.15, -0.22],
    ] as const) {
      const leg = new THREE.Mesh(this.herbLegGeom, bodyMat);
      leg.position.set(lx, 0.16, lz);
      leg.scale.set(0.7, 0.42, 0.7);
      bodyGroup.add(leg);
      legs.push(leg);
    }

    const tail = new THREE.Mesh(this.herbTailGeom, accentMat);
    tail.position.set(0, 0.28, -0.44);
    tail.rotation.x = 1.1;
    tail.scale.set(0.55, 2.2, 0.55);
    bodyGroup.add(tail);

    const { healthBar, healthFill } = this.createHealthBar();
    const nameSprite = this.createNameSprite(speciesKind);
    const sleepSprite = this.createSleepSprite();
    const birthSprite = this.createBirthSprite();
    const { scentSprite, scentRing, sightRing } = this.createScentIndicators();
    root.add(
      healthBar,
      nameSprite,
      sleepSprite,
      birthSprite,
      scentSprite,
      scentRing,
      sightRing
    );

    return {
      root,
      bodyGroup,
      legs,
      healthBar,
      healthFill,
      nameSprite,
      sleepSprite,
      birthSprite,
      scentSprite,
      scentRing,
      sightRing,
      bodyMeshes: [torso, head, ...legs],
      accentMeshes: [belly, earL, earR, tail],
      speciesKind,
      coatHueShift,
      isCamouflaged: false,
    };
  }

  private createCrocodileRig(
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
    torso.position.set(0, 0.34, 0);
    torso.scale.set(1.22, 0.62, 1.5);
    torso.castShadow = true;
    bodyGroup.add(torso);

    // Armored dorsal scutes down spine
    for (let s = -2; s <= 2; s++) {
      const scute = new THREE.Mesh(this.herbHornTipGeom, accentMat);
      scute.position.set(0, 0.56, s * 0.28);
      scute.scale.set(1.6, 0.52, 1.4);
      bodyGroup.add(scute);
    }

    const head = new THREE.Mesh(this.carnHeadGeom, bodyMat);
    head.position.set(0, 0.36, 0.92);
    head.scale.set(1.05, 0.58, 1.2);
    bodyGroup.add(head);

    const jaw = new THREE.Mesh(this.carnSnoutGeom, bodyMat);
    jaw.position.set(0, 0.34, 1.38);
    jaw.scale.set(1.05, 0.52, 1.85);
    bodyGroup.add(jaw);

    const eyeL = new THREE.Mesh(this.eyeGeom, this.eyeMat);
    eyeL.position.set(-0.16, 0.49, 1.02);
    const eyeR = new THREE.Mesh(this.eyeGeom, this.eyeMat);
    eyeR.position.set(0.16, 0.49, 1.02);
    bodyGroup.add(eyeL, eyeR);

    const legs: THREE.Mesh[] = [];
    for (const [lx, lz] of [
      [-0.44, 0.55],
      [0.44, 0.55],
      [-0.44, -0.52],
      [0.44, -0.52],
    ] as const) {
      const leg = new THREE.Mesh(this.carnLegGeom, accentMat);
      leg.position.set(lx, 0.32, lz);
      leg.scale.set(1.2, 0.48, 1.2);
      leg.rotation.z = Math.sign(lx) * 0.55;
      bodyGroup.add(leg);
      legs.push(leg);
    }

    const tail = new THREE.Mesh(this.carnTailGeom, accentMat);
    tail.position.set(0, 0.3, -1.35);
    tail.scale.set(1.3, 0.65, 1.7);
    bodyGroup.add(tail);
    legs.push(tail);

    const { healthBar, healthFill } = this.createHealthBar();
    const nameSprite = this.createNameSprite(speciesKind);
    const sleepSprite = this.createSleepSprite();
    const birthSprite = this.createBirthSprite();
    const { scentSprite, scentRing, sightRing } = this.createScentIndicators();
    root.add(
      healthBar,
      nameSprite,
      sleepSprite,
      birthSprite,
      scentSprite,
      scentRing,
      sightRing
    );

    return {
      root,
      bodyGroup,
      legs,
      healthBar,
      healthFill,
      nameSprite,
      sleepSprite,
      birthSprite,
      scentSprite,
      scentRing,
      sightRing,
      bodyMeshes: [torso, head, jaw],
      accentMeshes: [tail],
      speciesKind,
      coatHueShift,
      isCamouflaged: false,
    };
  }

  private createFishRig(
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

    const body = new THREE.Mesh(this.herbBodyGeom, bodyMat);
    body.scale.set(0.42, 0.62, 0.92);
    bodyGroup.add(body);

    const belly = new THREE.Mesh(this.herbBellyGeom, accentMat);
    belly.position.set(0, -0.06, 0);
    belly.scale.set(0.38, 0.45, 0.86);
    bodyGroup.add(belly);

    const dorsal = new THREE.Mesh(this.herbEarGeom, accentMat);
    dorsal.position.set(0, 0.22, -0.04);
    dorsal.rotation.x = -0.35;
    bodyGroup.add(dorsal);

    const tailFin = new THREE.Mesh(this.herbEarGeom, accentMat);
    tailFin.position.set(0, 0, -0.58);
    tailFin.rotation.x = -Math.PI / 2;
    tailFin.scale.set(0.5, 1.35, 1.35);
    bodyGroup.add(tailFin);

    const { healthBar, healthFill } = this.createHealthBar();
    const nameSprite = this.createNameSprite(speciesKind);
    const sleepSprite = this.createSleepSprite();
    const birthSprite = this.createBirthSprite();
    const { scentSprite, scentRing, sightRing } = this.createScentIndicators();
    root.add(
      healthBar,
      nameSprite,
      sleepSprite,
      birthSprite,
      scentSprite,
      scentRing,
      sightRing
    );

    return {
      root,
      bodyGroup,
      legs: [tailFin, tailFin, tailFin, tailFin],
      healthBar,
      healthFill,
      nameSprite,
      sleepSprite,
      birthSprite,
      scentSprite,
      scentRing,
      sightRing,
      bodyMeshes: [body],
      accentMeshes: [belly, dorsal, tailFin],
      speciesKind,
      coatHueShift,
      isCamouflaged: false,
    };
  }

  private createBirdRig(
    speciesKind: SpeciesKind,
    coatHueShift: number
  ): CreatureRig {
    const { body: bodyMat, accent: accentMat } = this.getSpeciesMaterials(
      speciesKind,
      coatHueShift
    );
    const isEagle = speciesKind === 'golden_eagle';
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const body = new THREE.Mesh(this.herbBodyGeom, bodyMat);
    body.scale.set(isEagle ? 0.65 : 0.5, isEagle ? 0.62 : 0.5, 0.78);
    body.castShadow = true;
    bodyGroup.add(body);

    const head = new THREE.Mesh(this.carnHeadGeom, isEagle ? accentMat : bodyMat);
    head.position.set(0, 0.16, 0.44);
    head.scale.setScalar(isEagle ? 0.68 : 0.56);
    bodyGroup.add(head);

    const beak = new THREE.Mesh(this.herbHornTipGeom, this.hornMat);
    beak.position.set(0, 0.12, 0.64);
    beak.rotation.x = Math.PI * 0.55;
    beak.scale.set(1.25, isEagle ? 1.05 : 0.8, 1.25);
    bodyGroup.add(beak);

    const tailFan = new THREE.Mesh(this.carnTailGeom, accentMat);
    tailFan.position.set(0, 0.04, -0.58);
    tailFan.scale.set(1.4, 0.25, 0.75);
    bodyGroup.add(tailFan);

    const wingGeom = new THREE.BoxGeometry(isEagle ? 1.15 : 0.8, 0.05, 0.36);
    this.sharedGeometries.push(wingGeom);
    const wingL = new THREE.Mesh(wingGeom, accentMat);
    wingL.position.set(-0.55, 0.08, 0.05);
    const wingR = new THREE.Mesh(wingGeom, bodyMat);
    wingR.position.set(0.55, 0.08, 0.05);
    wingL.castShadow = true;
    wingR.castShadow = true;
    bodyGroup.add(wingL, wingR);

    const { healthBar, healthFill } = this.createHealthBar();
    const nameSprite = this.createNameSprite(speciesKind);
    const sleepSprite = this.createSleepSprite();
    const birthSprite = this.createBirthSprite();
    const { scentSprite, scentRing, sightRing } = this.createScentIndicators();
    root.add(
      healthBar,
      nameSprite,
      sleepSprite,
      birthSprite,
      scentSprite,
      scentRing,
      sightRing
    );

    return {
      root,
      bodyGroup,
      legs: [wingL, wingR, tailFan, tailFan],
      healthBar,
      healthFill,
      nameSprite,
      sleepSprite,
      birthSprite,
      scentSprite,
      scentRing,
      sightRing,
      bodyMeshes: [body, wingR],
      accentMeshes: [wingL, tailFan],
      speciesKind,
      coatHueShift,
      isCamouflaged: false,
    };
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
  ): {
    body: THREE.MeshStandardMaterial;
    accent: THREE.MeshStandardMaterial;
    camoBody: THREE.MeshStandardMaterial;
    camoAccent: THREE.MeshStandardMaterial;
  } {
    const hueBucket = Math.max(-3, Math.min(3, Math.round(coatHueShift * 20)));
    const key = `${speciesKind}:${hueBucket}`;
    const existing = this.speciesMaterials.get(key);
    if (existing) return existing;

    const profile = SPECIES_PROFILES[speciesKind];
    const bodyColor = new THREE.Color(profile.bodyColor);
    bodyColor.offsetHSL(hueBucket * 0.012, 0, hueBucket * 0.015);

    const accentColor = new THREE.Color(profile.accentColor);
    accentColor.offsetHSL(hueBucket * 0.008, 0, hueBucket * 0.01);

    const roughness = profile.trophic === 'herbivore' ? 0.78 : 0.7;
    const accentRoughness = profile.trophic === 'herbivore' ? 0.8 : 0.75;

    const body = new THREE.MeshStandardMaterial({
      color: bodyColor,
      roughness,
    });
    const accent = new THREE.MeshStandardMaterial({
      color: accentColor,
      roughness: accentRoughness,
    });

    // Grass-blended translucent camouflage material for tall grass stealth
    const grassTint = new THREE.Color(0x557a3c);
    const camoBody = new THREE.MeshStandardMaterial({
      color: bodyColor.clone().lerp(grassTint, 0.55),
      roughness: 0.88,
      transparent: true,
      opacity: 0.54,
    });
    const camoAccent = new THREE.MeshStandardMaterial({
      color: accentColor.clone().lerp(grassTint, 0.5),
      roughness: 0.88,
      transparent: true,
      opacity: 0.54,
    });

    this.sharedMaterials.push(body, accent, camoBody, camoAccent);
    const pair = { body, accent, camoBody, camoAccent };
    this.speciesMaterials.set(key, pair);
    return pair;
  }

  private createHerbivoreRig(
    speciesKind: SpeciesKind,
    coatHueShift: number,
    sex: CreatureSex
  ): CreatureRig {
    const { body: bodyMat, accent: accentMat } = this.getSpeciesMaterials(
      speciesKind,
      coatHueShift
    );
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const torso = new THREE.Mesh(this.herbBodyGeom, bodyMat);
    torso.position.set(0, 0.76, 0);
    if (speciesKind === 'moss_tapir') {
      torso.scale.set(1.14, 1.08, 0.94);
    } else if (speciesKind === 'frost_elk') {
      torso.scale.set(1.06, 1.06, 1.08);
    }
    torso.castShadow = true;
    torso.receiveShadow = true;
    bodyGroup.add(torso);

    const belly = new THREE.Mesh(this.herbBellyGeom, accentMat);
    belly.position.set(0, 0.64, 0);
    bodyGroup.add(belly);

    const isTapir = speciesKind === 'moss_tapir';
    const neck = new THREE.Mesh(this.herbNeckGeom, bodyMat);
    neck.position.set(0, isTapir ? 0.94 : 1.05, isTapir ? 0.44 : 0.42);
    neck.rotation.x = isTapir ? 0.68 : 0.42;
    if (isTapir) neck.scale.set(1.18, 0.76, 1.15);
    neck.castShadow = true;
    bodyGroup.add(neck);

    if (speciesKind === 'frost_elk') {
      const frostMane = new THREE.Mesh(this.ruffGeom, accentMat);
      frostMane.position.set(0, 0.96, 0.38);
      frostMane.scale.set(1.12, 1.05, 1.15);
      bodyGroup.add(frostMane);
    }

    const headY = isTapir ? 1.03 : 1.28;
    const headZ = isTapir ? 0.62 : 0.56;
    const head = new THREE.Mesh(this.herbHeadGeom, bodyMat);
    head.position.set(0, headY, headZ);
    head.castShadow = true;
    bodyGroup.add(head);

    const muzzle = new THREE.Mesh(this.herbMuzzleGeom, accentMat);
    muzzle.position.set(0, headY - (isTapir ? 0.08 : 0.05), headZ + 0.22);
    if (isTapir) {
      muzzle.rotation.x = 0.42;
      muzzle.scale.set(0.95, 0.95, 1.45);
    }
    muzzle.castShadow = true;
    bodyGroup.add(muzzle);

    const nose = new THREE.Mesh(this.noseGeom, this.noseMat);
    nose.position.set(0, headY - (isTapir ? 0.14 : 0.04), headZ + (isTapir ? 0.39 : 0.34));
    nose.scale.setScalar(0.85);
    bodyGroup.add(nose);

    const earL = new THREE.Mesh(this.herbEarGeom, accentMat);
    earL.position.set(-0.15, headY + 0.16, headZ - 0.08);
    earL.rotation.z = 0.38;
    earL.rotation.x = -0.15;
    const earR = new THREE.Mesh(this.herbEarGeom, accentMat);
    earR.position.set(0.15, headY + 0.16, headZ - 0.08);
    earR.rotation.z = -0.38;
    earR.rotation.x = -0.15;
    bodyGroup.add(earL, earR);

    // Species-specific antlers / horns / tail silhouettes
    const tail = new THREE.Mesh(this.herbTailGeom, accentMat);
    tail.position.set(0, 0.8, -0.58);
    tail.rotation.x = -0.55;
    bodyGroup.add(tail);

    const hornScale = sex === 'male' ? 1.18 : 0.62;
    if (speciesKind === 'meadow_gazelle') {
      for (const side of [-1, 1]) {
        const h1 = new THREE.Mesh(this.herbHornBaseGeom, this.hornMat);
        h1.position.set(side * 0.08, headY + 0.14, headZ - 0.05);
        h1.scale.setScalar(hornScale);
        h1.rotation.set(-0.42, 0, -side * 0.22);
        const h2 = new THREE.Mesh(this.herbHornTipGeom, this.hornMat);
        h2.position.set(side * 0.14, headY + 0.41, headZ - 0.19);
        h2.scale.setScalar(hornScale);
        h2.rotation.set(0.28, 0, side * 0.14);
        bodyGroup.add(h1, h2);
      }
    } else if (speciesKind === 'sand_oryx') {
      for (const side of [-1, 1]) {
        const spear = new THREE.Mesh(this.herbHornBaseGeom, this.hornMat);
        spear.position.set(side * 0.075, headY + 0.16, headZ - 0.04);
        spear.scale.set(0.9 * hornScale, 1.75 * hornScale, 0.9 * hornScale);
        spear.rotation.set(-0.62, 0, -side * 0.08);
        bodyGroup.add(spear);
      }
    } else if (speciesKind === 'frost_elk' && sex === 'male') {
      for (const side of [-1, 1]) {
        const beam = new THREE.Mesh(this.herbHornBaseGeom, this.hornMat);
        beam.position.set(side * 0.1, headY + 0.15, headZ - 0.06);
        beam.scale.set(1.15, 1.28, 1.15);
        beam.rotation.set(-0.35, 0, -side * 0.58);
        const tineA = new THREE.Mesh(this.herbHornTipGeom, this.hornMat);
        tineA.position.set(side * 0.24, headY + 0.34, headZ - 0.12);
        tineA.rotation.set(0.32, 0, -side * 0.2);
        const tineB = new THREE.Mesh(this.herbHornTipGeom, this.hornMat);
        tineB.position.set(side * 0.34, headY + 0.45, headZ - 0.2);
        tineB.rotation.set(-0.15, 0, -side * 0.45);
        bodyGroup.add(beam, tineA, tineB);
      }
    }

    const eyeL = new THREE.Mesh(this.eyeGeom, this.eyeMat);
    eyeL.position.set(-0.16, headY + 0.04, headZ + 0.09);
    const eyeR = new THREE.Mesh(this.eyeGeom, this.eyeMat);
    eyeR.position.set(0.16, headY + 0.04, headZ + 0.09);
    bodyGroup.add(eyeL, eyeR);

    const legPositions: [number, number, number][] = [
      [-0.2, 0.58, 0.38],  // FL
      [0.2, 0.58, 0.38],   // FR
      [-0.2, 0.58, -0.38], // BL
      [0.2, 0.58, -0.38],  // BR
    ];

    const legs: THREE.Mesh[] = [];
    for (const [lx, ly, lz] of legPositions) {
      const leg = new THREE.Mesh(this.herbLegGeom, accentMat);
      leg.position.set(lx, ly, lz);
      if (isTapir) leg.scale.set(1.22, 0.92, 1.22);
      leg.castShadow = true;
      bodyGroup.add(leg);
      legs.push(leg);
    }

    const { healthBar, healthFill } = this.createHealthBar();
    const nameSprite = this.createNameSprite(speciesKind);
    const sleepSprite = this.createSleepSprite();
    const birthSprite = this.createBirthSprite();
    const { scentSprite, scentRing, sightRing } = this.createScentIndicators();
    root.add(
      healthBar,
      nameSprite,
      sleepSprite,
      birthSprite,
      scentSprite,
      scentRing,
      sightRing
    );

    const bodyMeshes: THREE.Mesh[] = [];
    const accentMeshes: THREE.Mesh[] = [];
    bodyGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.material === bodyMat) bodyMeshes.push(obj);
        else if (obj.material === accentMat) accentMeshes.push(obj);
      }
    });

    return {
      root,
      bodyGroup,
      legs,
      healthBar,
      healthFill,
      nameSprite,
      sleepSprite,
      birthSprite,
      scentSprite,
      scentRing,
      sightRing,
      bodyMeshes,
      accentMeshes,
      speciesKind,
      coatHueShift,
      isCamouflaged: false,
    };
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

    const isPanther = speciesKind === 'shadow_panther';
    const isLynx = speciesKind === 'frost_lynx';
    const isJackal = speciesKind === 'amber_jackal';

    const torso = new THREE.Mesh(this.carnBodyGeom, bodyMat);
    torso.position.set(0, 0.82, -0.04);
    if (isPanther) torso.scale.set(0.95, 0.95, 1.08);
    torso.castShadow = true;
    torso.receiveShadow = true;
    bodyGroup.add(torso);

    const chest = new THREE.Mesh(this.carnChestGeom, bodyMat);
    chest.position.set(0, 0.84, 0.34);
    chest.castShadow = true;
    bodyGroup.add(chest);

    const neck = new THREE.Mesh(this.carnNeckGeom, bodyMat);
    neck.position.set(0, 0.98, 0.54);
    neck.rotation.x = 0.62;
    neck.castShadow = true;
    bodyGroup.add(neck);

    if (speciesKind === 'crimson_wolf' || isLynx) {
      const ruff = new THREE.Mesh(this.ruffGeom, accentMat);
      ruff.position.set(0, 0.95, 0.44);
      ruff.scale.set(1.18, 1.04, 1.08);
      bodyGroup.add(ruff);
    }

    const headY = isPanther ? 1.08 : 1.12;
    const headZ = isPanther ? 0.78 : 0.74;
    const head = new THREE.Mesh(this.carnHeadGeom, bodyMat);
    head.position.set(0, headY, headZ);
    if (isJackal) head.scale.set(0.86, 0.9, 1.04);
    if (isLynx) head.scale.set(1.08, 0.94, 0.96);
    head.castShadow = true;
    bodyGroup.add(head);

    if (isLynx) {
      const cheekL = new THREE.Mesh(this.herbEarGeom, accentMat);
      cheekL.position.set(-0.22, headY - 0.06, headZ + 0.02);
      cheekL.rotation.z = 1.9;
      const cheekR = new THREE.Mesh(this.herbEarGeom, accentMat);
      cheekR.position.set(0.22, headY - 0.06, headZ + 0.02);
      cheekR.rotation.z = -1.9;
      bodyGroup.add(cheekL, cheekR);
    }

    const snout = new THREE.Mesh(this.carnSnoutGeom, accentMat);
    snout.position.set(0, headY - 0.05, headZ + (isPanther ? 0.25 : 0.3));
    if (isJackal) snout.scale.set(0.82, 0.85, 1.22);
    if (isPanther) snout.scale.set(1.06, 0.96, 0.82);
    snout.castShadow = true;
    bodyGroup.add(snout);

    const nose = new THREE.Mesh(this.noseGeom, this.noseMat);
    nose.position.set(0, headY - 0.03, headZ + (isJackal ? 0.5 : 0.44));
    bodyGroup.add(nose);

    const earL = new THREE.Mesh(this.carnEarGeom, accentMat);
    earL.position.set(-0.15, headY + 0.24, headZ - 0.06);
    earL.rotation.z = 0.16;
    const earR = new THREE.Mesh(this.carnEarGeom, accentMat);
    earR.position.set(0.15, headY + 0.24, headZ - 0.06);
    earR.rotation.z = -0.16;
    if (isJackal) {
      earL.scale.set(1.1, 1.35, 1.0);
      earR.scale.set(1.1, 1.35, 1.0);
    } else if (isPanther) {
      earL.scale.set(0.95, 0.72, 0.9);
      earR.scale.set(0.95, 0.72, 0.9);
    }
    bodyGroup.add(earL, earR);

    if (isLynx) {
      const tuftL = new THREE.Mesh(this.herbHornTipGeom, this.hornMat);
      tuftL.position.set(-0.16, headY + 0.34, headZ - 0.06);
      tuftL.scale.set(0.8, 0.65, 0.8);
      const tuftR = new THREE.Mesh(this.herbHornTipGeom, this.hornMat);
      tuftR.position.set(0.16, headY + 0.34, headZ - 0.06);
      tuftR.scale.set(0.8, 0.65, 0.8);
      bodyGroup.add(tuftL, tuftR);
    }

    const tail = new THREE.Mesh(this.carnTailGeom, accentMat);
    if (isLynx) {
      tail.position.set(0, 0.88, -0.7);
      tail.scale.set(0.95, 0.95, 0.38);
      tail.rotation.x = 0.5;
    } else if (isPanther) {
      tail.position.set(0, 0.78, -1.04);
      tail.scale.set(0.76, 0.76, 1.35);
      tail.rotation.x = 0.25;
    } else {
      tail.position.set(0, 0.84, -0.92);
      tail.rotation.x = 0.42;
    }
    tail.castShadow = true;
    bodyGroup.add(tail);

    const eyeL = new THREE.Mesh(this.eyeGeom, this.eyeMat);
    eyeL.position.set(-0.15, headY + 0.05, headZ + 0.16);
    const eyeR = new THREE.Mesh(this.eyeGeom, this.eyeMat);
    eyeR.position.set(0.15, headY + 0.05, headZ + 0.16);
    bodyGroup.add(eyeL, eyeR);

    const legPositions: [number, number, number][] = [
      [-0.22, 0.6, 0.44],
      [0.22, 0.6, 0.44],
      [-0.22, 0.6, -0.46],
      [0.22, 0.6, -0.46],
    ];

    const legs: THREE.Mesh[] = [];
    for (const [lx, ly, lz] of legPositions) {
      const leg = new THREE.Mesh(this.carnLegGeom, accentMat);
      leg.position.set(lx, ly, lz);
      if (isLynx) leg.scale.set(1.18, 1.0, 1.18);
      leg.castShadow = true;
      bodyGroup.add(leg);
      legs.push(leg);
    }

    const { healthBar, healthFill } = this.createHealthBar();
    const nameSprite = this.createNameSprite(speciesKind);
    const sleepSprite = this.createSleepSprite();
    const birthSprite = this.createBirthSprite();
    const { scentSprite, scentRing, sightRing } = this.createScentIndicators();
    root.add(
      healthBar,
      nameSprite,
      sleepSprite,
      birthSprite,
      scentSprite,
      scentRing,
      sightRing
    );

    const bodyMeshes: THREE.Mesh[] = [];
    const accentMeshes: THREE.Mesh[] = [];
    bodyGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.material === bodyMat) bodyMeshes.push(obj);
        else if (obj.material === accentMat) accentMeshes.push(obj);
      }
    });

    return {
      root,
      bodyGroup,
      legs,
      healthBar,
      healthFill,
      nameSprite,
      sleepSprite,
      birthSprite,
      scentSprite,
      scentRing,
      sightRing,
      bodyMeshes,
      accentMeshes,
      speciesKind,
      coatHueShift,
      isCamouflaged: false,
    };
  }

  dispose(): void {
    this.clearRigs();
    this.bloodMesh.geometry.dispose();
    (this.bloodMesh.material as THREE.Material).dispose();
    this.speciesMaterials.clear();
    this.nameLabelMaterials.clear();
    for (const t of this.nameLabelTextures) t.dispose();
    for (const g of this.sharedGeometries) g.dispose();
    for (const m of this.sharedMaterials) m.dispose();
  }
}
