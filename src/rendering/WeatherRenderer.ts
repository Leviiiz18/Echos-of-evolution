import * as THREE from 'three';
import type { AtmosphereModifiers } from '../world/WeatherSystem';

const RAIN_COUNT = 1600;
const SNOW_COUNT = 1800;
const SAND_COUNT = 1700;
const STAR_COUNT = 440;

const BOX_XZ = 145;
const BOX_Y = 54;

function createSoftParticleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.85)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function wrapCoord(v: number, center: number, span: number): number {
  const half = span * 0.5;
  let rel = v - center;
  rel = (((rel + half) % span) + span) % span - half;
  return center + rel;
}

/**
 * Renders 3D precipitation (rain streaks, snow/blizzard flakes, sandstorm dust)
 * and clear-night stars around the active camera focus with zero frame allocations.
 */
export class WeatherRenderer {
  readonly group = new THREE.Group();

  private readonly softTex: THREE.CanvasTexture;

  private readonly rainLines: THREE.LineSegments;
  private readonly rainMat: THREE.LineBasicMaterial;
  private readonly rainSeeds = new Float32Array(RAIN_COUNT * 3);

  private readonly snowPoints: THREE.Points;
  private readonly snowMat: THREE.PointsMaterial;
  private readonly snowPositions = new Float32Array(SNOW_COUNT * 3);
  private readonly snowPhase = new Float32Array(SNOW_COUNT);

  private readonly sandPoints: THREE.Points;
  private readonly sandMat: THREE.PointsMaterial;
  private readonly sandPositions = new Float32Array(SAND_COUNT * 3);
  private readonly sandPhase = new Float32Array(SAND_COUNT);

  private readonly starPoints: THREE.Points;
  private readonly starMat: THREE.PointsMaterial;

  private clock = 0;

  constructor() {
    this.softTex = createSoftParticleTexture();

    // 1. Rain streaks
    const rainPos = new Float32Array(RAIN_COUNT * 6);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const x = (Math.random() - 0.5) * BOX_XZ;
      const y = Math.random() * BOX_Y;
      const z = (Math.random() - 0.5) * BOX_XZ;
      this.rainSeeds[i * 3] = x;
      this.rainSeeds[i * 3 + 1] = y;
      this.rainSeeds[i * 3 + 2] = z;
      rainPos[i * 6] = x;
      rainPos[i * 6 + 1] = y;
      rainPos[i * 6 + 2] = z;
      rainPos[i * 6 + 3] = x;
      rainPos[i * 6 + 4] = y + 2.2;
      rainPos[i * 6 + 5] = z;
    }
    const rainGeom = new THREE.BufferGeometry();
    rainGeom.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xd8ecff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeom, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;

    // 2. Snow / Blizzard flakes
    for (let i = 0; i < SNOW_COUNT; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * BOX_XZ;
      this.snowPositions[i * 3 + 1] = Math.random() * BOX_Y;
      this.snowPositions[i * 3 + 2] = (Math.random() - 0.5) * BOX_XZ;
      this.snowPhase[i] = Math.random() * Math.PI * 2;
    }
    const snowGeom = new THREE.BufferGeometry();
    snowGeom.setAttribute(
      'position',
      new THREE.BufferAttribute(this.snowPositions, 3)
    );
    this.snowMat = new THREE.PointsMaterial({
      color: 0xf6faff,
      map: this.softTex,
      size: 1.25,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(snowGeom, this.snowMat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;

    // 3. Sandstorm particles
    for (let i = 0; i < SAND_COUNT; i++) {
      this.sandPositions[i * 3] = (Math.random() - 0.5) * BOX_XZ;
      this.sandPositions[i * 3 + 1] = Math.random() * (BOX_Y * 0.65);
      this.sandPositions[i * 3 + 2] = (Math.random() - 0.5) * BOX_XZ;
      this.sandPhase[i] = Math.random() * Math.PI * 2;
    }
    const sandGeom = new THREE.BufferGeometry();
    sandGeom.setAttribute(
      'position',
      new THREE.BufferAttribute(this.sandPositions, 3)
    );
    this.sandMat = new THREE.PointsMaterial({
      color: 0xeac388,
      map: this.softTex,
      size: 1.5,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.sandPoints = new THREE.Points(sandGeom, this.sandMat);
    this.sandPoints.frustumCulled = false;
    this.sandPoints.visible = false;

    // 4. Night starfield dome
    const starPos = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.15 + Math.random() * 0.85);
      const radius = 340;
      starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
      starPos[i * 3 + 1] = Math.cos(phi) * radius;
      starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * radius;
    }
    const starGeom = new THREE.BufferGeometry();
    starGeom.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xe6f0ff,
      map: this.softTex,
      size: 2.5,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.starPoints = new THREE.Points(starGeom, this.starMat);
    this.starPoints.frustumCulled = false;
    this.starPoints.visible = false;

    this.group.add(
      this.starPoints,
      this.rainLines,
      this.snowPoints,
      this.sandPoints
    );
  }

  update(
    dt: number,
    focusX: number,
    focusY: number,
    focusZ: number,
    mods: AtmosphereModifiers,
    nightFactor: number
  ): void {
    this.clock += dt;
    const centerY = focusY + BOX_Y * 0.38;

    // Stars
    const starOpacity = nightFactor * mods.starVisibility * 0.9;
    if (starOpacity > 0.02) {
      this.starPoints.visible = true;
      this.starPoints.position.set(focusX, 0, focusZ);
      this.starMat.opacity = starOpacity;
    } else {
      this.starPoints.visible = false;
    }

    // Rain / Thunderstorm
    if (mods.rainIntensity > 0.008) {
      const fade = Math.pow(mods.rainIntensity, 1.35);
      this.rainLines.visible = true;
      this.rainMat.opacity = Math.min(0.75, fade * 0.72);

      const posAttr = this.rainLines.geometry.attributes
        .position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const fallSpeed = 44 + mods.rainIntensity * 18;
      const windVx = mods.windX * 10;
      const windVz = mods.windZ * 10;
      const streakDx = windVx * 0.042;
      const streakDy = 2.1 + mods.rainIntensity * 0.9;
      const streakDz = windVz * 0.042;

      const activeCount = Math.max(
        40,
        Math.floor(RAIN_COUNT * Math.min(1, fade * 1.15))
      );
      this.rainLines.geometry.setDrawRange(0, activeCount * 2);

      for (let i = 0; i < activeCount; i++) {
        const s = i * 3;
        const x = wrapCoord(this.rainSeeds[s] + windVx * dt, focusX, BOX_XZ);
        const y = wrapCoord(this.rainSeeds[s + 1] - fallSpeed * dt, centerY, BOX_Y);
        const z = wrapCoord(this.rainSeeds[s + 2] + windVz * dt, focusZ, BOX_XZ);

        this.rainSeeds[s] = x;
        this.rainSeeds[s + 1] = y;
        this.rainSeeds[s + 2] = z;

        const v = i * 6;
        arr[v] = x;
        arr[v + 1] = y;
        arr[v + 2] = z;
        arr[v + 3] = x - streakDx;
        arr[v + 4] = y + streakDy;
        arr[v + 5] = z - streakDz;
      }
      posAttr.needsUpdate = true;
    } else {
      this.rainLines.visible = false;
    }

    // Snow / Blizzard
    if (mods.snowIntensity > 0.008) {
      const fade = Math.pow(mods.snowIntensity, 1.35);
      this.snowPoints.visible = true;
      this.snowMat.opacity = Math.min(0.92, fade * 0.88);
      this.snowMat.size = 1.0 + mods.snowIntensity * 0.55;

      const posAttr = this.snowPoints.geometry.attributes
        .position as THREE.BufferAttribute;
      const fallSpeed = 4.6 + mods.snowIntensity * 6.0;
      const windVx = mods.windX * (6 + mods.snowIntensity * 11);
      const windVz = mods.windZ * (6 + mods.snowIntensity * 11);

      const activeCount = Math.max(
        60,
        Math.floor(SNOW_COUNT * Math.min(1, fade * 1.15))
      );
      this.snowPoints.geometry.setDrawRange(0, activeCount);

      for (let i = 0; i < activeCount; i++) {
        const s = i * 3;
        const phase = this.snowPhase[i];
        const swayX = Math.sin(this.clock * 1.8 + phase) * 2.1 * dt;
        const swayZ = Math.cos(this.clock * 1.5 + phase) * 2.1 * dt;

        this.snowPositions[s] = wrapCoord(
          this.snowPositions[s] + windVx * dt + swayX,
          focusX,
          BOX_XZ
        );
        this.snowPositions[s + 1] = wrapCoord(
          this.snowPositions[s + 1] - fallSpeed * dt,
          centerY,
          BOX_Y
        );
        this.snowPositions[s + 2] = wrapCoord(
          this.snowPositions[s + 2] + windVz * dt + swayZ,
          focusZ,
          BOX_XZ
        );
      }
      posAttr.needsUpdate = true;
    } else {
      this.snowPoints.visible = false;
    }

    // Sandstorm
    if (mods.sandIntensity > 0.008) {
      const fade = Math.pow(mods.sandIntensity, 1.35);
      this.sandPoints.visible = true;
      this.sandMat.opacity = Math.min(0.8, fade * 0.74);

      const posAttr = this.sandPoints.geometry.attributes
        .position as THREE.BufferAttribute;
      const windVx = mods.windX * 24;
      const windVz = mods.windZ * 24;
      const sandSpanY = BOX_Y * 0.6;
      const sandCenterY = focusY + sandSpanY * 0.35;

      const activeCount = Math.max(
        60,
        Math.floor(SAND_COUNT * Math.min(1, fade * 1.15))
      );
      this.sandPoints.geometry.setDrawRange(0, activeCount);

      for (let i = 0; i < activeCount; i++) {
        const s = i * 3;
        const phase = this.sandPhase[i];
        const lift = Math.sin(this.clock * 3.1 + phase) * 2.8 * dt;

        this.sandPositions[s] = wrapCoord(
          this.sandPositions[s] + windVx * dt,
          focusX,
          BOX_XZ
        );
        this.sandPositions[s + 1] = wrapCoord(
          this.sandPositions[s + 1] + lift,
          sandCenterY,
          sandSpanY
        );
        this.sandPositions[s + 2] = wrapCoord(
          this.sandPositions[s + 2] + windVz * dt,
          focusZ,
          BOX_XZ
        );
      }
      posAttr.needsUpdate = true;
    } else {
      this.sandPoints.visible = false;
    }
  }

  dispose(): void {
    this.rainLines.geometry.dispose();
    this.rainMat.dispose();
    this.snowPoints.geometry.dispose();
    this.snowMat.dispose();
    this.sandPoints.geometry.dispose();
    this.sandMat.dispose();
    this.starPoints.geometry.dispose();
    this.starMat.dispose();
    this.softTex.dispose();
  }
}
