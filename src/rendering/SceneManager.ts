import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { SimulationEngine } from '../engine/SimulationEngine';
import { LightingManager } from './LightingManager';
import { OrganismRenderer } from './OrganismRenderer';
import { TerrainMesh } from './TerrainMesh';
import { VegetationRenderer } from './VegetationRenderer';

/**
 * Coordinates Three.js WebGL rendering, camera controls, and scene synchronization
 * with the decoupled SimulationEngine.
 */
export class SceneManager {
  private readonly container: HTMLElement;
  private readonly engine: SimulationEngine;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;

  private readonly lighting: LightingManager;
  private readonly terrainMesh = new TerrainMesh();
  private readonly vegetationRenderer = new VegetationRenderer();
  private readonly organismRenderer = new OrganismRenderer();

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private syncedWorldVersion = -1;

  // FPS & HUD callback throttling
  private frameCounter = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private statsAccum = 0;
  private onStatsUpdate?: () => void;

  constructor(
    container: HTMLElement,
    engine: SimulationEngine,
    onStatsUpdate?: () => void
  ) {
    this.container = container;
    this.engine = engine;
    this.onStatsUpdate = onStatsUpdate;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.5, 600);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minDistance = 12;
    this.controls.maxDistance = 210;

    this.lighting = new LightingManager(this.scene, engine.config.worldHalfSize);
    this.scene.add(this.terrainMesh.group);
    this.scene.add(this.vegetationRenderer.group);
    this.scene.add(this.organismRenderer.group);

    this.resetCamera();
    this.syncWorldIfNeeded();

    window.addEventListener('resize', this.handleResize);
    this.lastTimestamp = performance.now();
    this.loop(this.lastTimestamp);
  }

  getFps(): number {
    return this.currentFps;
  }

  resetCamera(): void {
    this.camera.position.set(0, 62, 92);
    this.controls.target.set(0, 3, 0);
    this.controls.update();
  }

  private syncWorldIfNeeded(): void {
    const version = this.engine.getWorldVersion();
    if (version === this.syncedWorldVersion) return;

    this.syncedWorldVersion = version;
    this.terrainMesh.build(this.engine.terrain);
    this.vegetationRenderer.buildStatic(this.engine.environment);
    this.organismRenderer.clearRigs();
  }

  private loop = (timestamp: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min(0.1, Math.max(0, (timestamp - this.lastTimestamp) / 1000));
    this.lastTimestamp = timestamp;

    // FPS tracking
    this.frameCounter++;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.frameCounter / this.fpsAccum);
      this.frameCounter = 0;
      this.fpsAccum = 0;
    }

    // Advance simulation
    this.engine.update(dt);
    this.syncWorldIfNeeded();

    // Clamp pan target inside terrain bounds
    const maxPan = this.engine.config.worldHalfSize * 0.9;
    this.controls.target.x = Math.max(-maxPan, Math.min(maxPan, this.controls.target.x));
    this.controls.target.z = Math.max(-maxPan, Math.min(maxPan, this.controls.target.z));
    this.controls.update();

    // Update dynamic visuals
    const dayNightState = this.engine.dayNight.evaluate();
    this.lighting.applyDayNight(dayNightState);
    this.vegetationRenderer.syncPlants(this.engine.environment.plants);
    this.organismRenderer.sync(this.engine.herbivores, this.engine.carnivores);

    this.renderer.render(this.scene, this.camera);

    // Throttled HUD update (~5 Hz)
    this.statsAccum += dt;
    if (this.statsAccum >= 0.2) {
      this.statsAccum = 0;
      this.onStatsUpdate?.();
    }
  };

  private handleResize = (): void => {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.handleResize);
    this.controls.dispose();
    this.terrainMesh.dispose();
    this.vegetationRenderer.dispose();
    this.organismRenderer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
