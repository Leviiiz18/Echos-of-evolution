import * as THREE from 'three';
import type { TerrainGenerator } from '../world/TerrainGenerator';
import type { AtmosphereModifiers } from '../world/WeatherSystem';

const BIRD_COUNT = 32;
const SKY_SPAN = 320;

interface BirdAgent {
  x: number;
  y: number;
  z: number;
  targetAlt: number;
  heading: number;
  turnRate: number;
  baseSpeed: number;
  flapPhase: number;
  flapFreq: number;
  glideTimer: number;
  isGliding: boolean;
  scale: number;
  root: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
}

function wrapCoord(v: number, center: number, span: number): number {
  const half = span * 0.5;
  let rel = v - center;
  rel = (((rel + half) % span) + span) % span - half;
  return center + rel;
}

/**
 * Renders flocks of animated 3D birds soaring, flapping, gliding, and banking
 * across the open sky with realistic wind drift and terrain-clearance physics.
 */
export class BirdFlockRenderer {
  readonly group = new THREE.Group();

  private readonly birds: BirdAgent[] = [];
  private readonly sharedGeoms: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];

  constructor() {
    const bodyGeom = new THREE.ConeGeometry(0.14, 0.75, 5);
    bodyGeom.rotateX(Math.PI / 2);

    const wingGeom = new THREE.BoxGeometry(0.75, 0.04, 0.28);
    // Pivot wing right at the shoulder
    const leftWingGeom = wingGeom.clone();
    leftWingGeom.translate(-0.375, 0, 0);
    const rightWingGeom = wingGeom.clone();
    rightWingGeom.translate(0.375, 0, 0);
    wingGeom.dispose();

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x3b4252,
      roughness: 0.75,
      flatShading: true,
    });
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.72,
      flatShading: true,
    });

    this.sharedGeoms.push(bodyGeom, leftWingGeom, rightWingGeom);
    this.sharedMats.push(bodyMat, wingMat);

    const flockCenters = [
      { x: -40, z: -30, heading: 0.6, alt: 34 },
      { x: 55, z: 25, heading: 2.2, alt: 44 },
      { x: -75, z: 60, heading: -1.1, alt: 52 },
      { x: 20, z: -85, heading: 3.0, alt: 38 },
      { x: 90, z: -40, heading: -2.4, alt: 48 },
    ];

    for (let i = 0; i < BIRD_COUNT; i++) {
      const flock = flockCenters[i % flockCenters.length];
      const root = new THREE.Group();

      const body = new THREE.Mesh(bodyGeom, bodyMat);
      body.castShadow = true;
      root.add(body);

      const leftWing = new THREE.Mesh(leftWingGeom, wingMat);
      leftWing.castShadow = true;
      leftWing.position.set(-0.08, 0.03, 0.04);

      const rightWing = new THREE.Mesh(rightWingGeom, wingMat);
      rightWing.castShadow = true;
      rightWing.position.set(0.08, 0.03, 0.04);

      root.add(leftWing, rightWing);

      const scale = 0.85 + Math.random() * 0.45;
      root.scale.setScalar(scale);
      this.group.add(root);

      const targetAlt = flock.alt + (Math.random() - 0.5) * 10;
      this.birds.push({
        x: flock.x + (Math.random() - 0.5) * 28,
        y: targetAlt,
        z: flock.z + (Math.random() - 0.5) * 28,
        targetAlt,
        heading: flock.heading + (Math.random() - 0.5) * 0.4,
        turnRate: (Math.random() < 0.5 ? 1 : -1) * (0.14 + Math.random() * 0.24),
        baseSpeed: 10.5 + Math.random() * 4.5,
        flapPhase: Math.random() * Math.PI * 2,
        flapFreq: 7.5 + Math.random() * 2.5,
        glideTimer: 1.5 + Math.random() * 4.5,
        isGliding: Math.random() < 0.45,
        scale,
        root,
        leftWing,
        rightWing,
      });
    }
  }

  update(
    dt: number,
    focusX: number,
    focusZ: number,
    terrain: TerrainGenerator,
    weather: AtmosphereModifiers,
    nightFactor: number
  ): void {
    const windSpeed = Math.hypot(weather.windX, weather.windZ);
    // Birds roost/thin out slightly at deep night or intense blizzards, soar actively by day
    const activeFactor = Math.max(0.25, 1 - nightFactor * 0.6);

    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];

      // Circular soaring + gentle wandering turns
      b.heading += b.turnRate * dt;
      if (Math.random() < 0.3 * dt) {
        b.turnRate = (Math.random() - 0.5) * 0.55;
      }

      // Alternate between wing-flapping and thermal gliding
      b.glideTimer -= dt;
      if (b.glideTimer <= 0) {
        b.isGliding = !b.isGliding;
        b.glideTimer = b.isGliding
          ? 2.0 + Math.random() * 4.0
          : 1.4 + Math.random() * 2.5;
      }

      const speed = b.baseSpeed * activeFactor;
      const vx = Math.sin(b.heading) * speed + weather.windX * 1.4;
      const vz = Math.cos(b.heading) * speed + weather.windZ * 1.4;

      b.x = wrapCoord(b.x + vx * dt, focusX, SKY_SPAN);
      b.z = wrapCoord(b.z + vz * dt, focusZ, SKY_SPAN);

      const groundY = terrain.getHeightAt(b.x, b.z);
      const minClearanceY = groundY + 14;
      const desiredY = Math.max(minClearanceY, b.targetAlt) + Math.sin(b.flapPhase * 0.15) * 1.2;
      b.y += (desiredY - b.y) * Math.min(1, dt * 1.8);

      // Wing-flap physics vs steady dihedral glide
      let wingAngle = 0.12;
      if (!b.isGliding || windSpeed > 0.9) {
        b.flapPhase += (b.flapFreq + windSpeed * 2.2) * dt;
        wingAngle = Math.sin(b.flapPhase) * 0.62;
      } else {
        b.flapPhase += dt * 1.2;
      }

      b.leftWing.rotation.z = -wingAngle;
      b.rightWing.rotation.z = wingAngle;

      // Bank into turns and face actual ground-track velocity
      const actualHeading = Math.atan2(vx, vz);
      b.root.position.set(b.x, b.y, b.z);
      b.root.rotation.set(
        b.isGliding ? 0.04 : -0.05,
        actualHeading,
        -b.turnRate * 0.85,
        'YXZ'
      );
    }
  }

  dispose(): void {
    for (const b of this.birds) {
      this.group.remove(b.root);
    }
    this.birds.length = 0;
    for (const g of this.sharedGeoms) g.dispose();
    for (const m of this.sharedMats) m.dispose();
  }
}
