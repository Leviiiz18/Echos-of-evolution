import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { SimulationEngine } from '../engine/SimulationEngine';
import type { KeeperTool } from '../types/simulation';
import { BirdFlockRenderer } from './BirdFlockRenderer';
import { LightingManager } from './LightingManager';
import { OrganismRenderer } from './OrganismRenderer';
import { SkyRenderer } from './SkyRenderer';
import { TerrainMesh } from './TerrainMesh';
import { VegetationRenderer } from './VegetationRenderer';
import { WeatherRenderer } from './WeatherRenderer';

const TOOL_HOTKEYS: Record<string, KeeperTool> = {
  '1': 'observe',
  '2': 'plantFood',
  '3': 'spawnHerbivore',
  '4': 'spawnCarnivore',
  '5': 'ping',
};

/**
 * Coordinates Three.js WebGL rendering, unclamped open-world camera controls,
 * 3rd-person creature follow camera, raycasted Keeper tool placement, and
 * chunked world streaming synchronized with SimulationEngine.
 */
export class SceneManager {
  private readonly container: HTMLElement;
  private readonly engine: SimulationEngine;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;

  private readonly lighting: LightingManager;
  private readonly skyRenderer = new SkyRenderer();
  private readonly birdRenderer = new BirdFlockRenderer();
  private readonly terrainMesh = new TerrainMesh();
  private readonly vegetationRenderer = new VegetationRenderer();
  private readonly organismRenderer = new OrganismRenderer();
  private readonly weatherRenderer = new WeatherRenderer();
  private readonly pingMesh: THREE.Mesh;

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private hoverAccum = 0;
  private readonly keysPressed = new Set<string>();

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private syncedWorldVersion = -1;

  // 3rd-person follow tracking
  private lastPossessedId: number | null = null;
  private lastPossessedPos = { x: 0, y: 0, z: 0 };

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

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.5, 1200);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 240;

    this.lighting = new LightingManager(this.scene);
    this.scene.add(this.skyRenderer.group);
    this.scene.add(this.birdRenderer.group);
    this.scene.add(this.terrainMesh.group);
    this.scene.add(this.terrainMesh.waterGroup);
    this.scene.add(this.vegetationRenderer.group);
    this.scene.add(this.organismRenderer.group);
    this.scene.add(this.weatherRenderer.group);

    // Lure Ping VFX ring
    const pingGeom = new THREE.RingGeometry(1.4, 2.0, 32);
    pingGeom.rotateX(-Math.PI / 2);
    const pingMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    this.pingMesh = new THREE.Mesh(pingGeom, pingMat);
    this.pingMesh.visible = false;
    this.scene.add(this.pingMesh);

    this.resetCamera();
    this.syncWorldIfNeeded();

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);

    this.lastTimestamp = performance.now();
    this.loop(this.lastTimestamp);
  }

  getFps(): number {
    return this.currentFps;
  }

  resetCamera(): void {
    const groundY = this.engine.terrain.getHeightAt(0, 0);
    this.camera.position.set(0, groundY + 68, 108);
    this.controls.target.set(0, groundY + 2, 0);
    this.controls.update();
  }

  private syncWorldIfNeeded(): void {
    const version = this.engine.getWorldVersion();
    if (version === this.syncedWorldVersion) return;

    this.syncedWorldVersion = version;
    this.lastPossessedId = null;
    this.terrainMesh.initWorld(this.engine.terrain, this.engine.config);
    this.vegetationRenderer.initWorld(this.engine.environment, this.engine.config);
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

    this.pushKeyboardInput();
    this.engine.update(dt);
    this.syncWorldIfNeeded();

    // Camera handling: 3rd-person follow when possessing, free terrain-tracking otherwise
    const possessed = this.engine.getPossessedEntity();
    if (possessed && possessed.alive) {
      if (this.lastPossessedId !== possessed.id) {
        // Snap camera into a clean 3rd-person chase view behind the creature
        this.lastPossessedId = possessed.id;
        this.lastPossessedPos = {
          x: possessed.x,
          y: possessed.y,
          z: possessed.z,
        };
        const behindX = -Math.sin(possessed.heading) * 14;
        const behindZ = -Math.cos(possessed.heading) * 14;
        this.controls.target.set(possessed.x, possessed.y + 1.4, possessed.z);
        this.camera.position.set(
          possessed.x + behindX,
          possessed.y + 7.0,
          possessed.z + behindZ
        );
      } else {
        const dx = possessed.x - this.lastPossessedPos.x;
        const dy = possessed.y - this.lastPossessedPos.y;
        const dz = possessed.z - this.lastPossessedPos.z;
        this.camera.position.x += dx;
        this.camera.position.y += dy;
        this.camera.position.z += dz;
        this.controls.target.set(possessed.x, possessed.y + 1.4, possessed.z);
        this.lastPossessedPos = {
          x: possessed.x,
          y: possessed.y,
          z: possessed.z,
        };
      }
      this.controls.update();
    } else {
      if (!possessed) {
        this.lastPossessedId = null;
      }
      this.applyObserverWasd(dt);
      this.controls.update();
      const desiredTargetY =
        this.engine.terrain.getHeightAt(
          this.controls.target.x,
          this.controls.target.z
        ) + 2;
      const prevTargetY = this.controls.target.y;
      this.controls.target.y += (desiredTargetY - prevTargetY) * 0.12;
      if (this.controls.target.y < desiredTargetY - 1) {
        this.controls.target.y = desiredTargetY - 1;
      }
      this.camera.position.y += this.controls.target.y - prevTargetY;
    }

    // Stream endless terrain & vegetation chunks around camera target
    const tx = this.controls.target.x;
    const ty = this.controls.target.y;
    const tz = this.controls.target.z;
    this.engine.setFocusPosition(tx, tz);
    this.terrainMesh.updateAround(tx, tz);
    this.vegetationRenderer.updateAround(
      tx,
      tz,
      this.engine.terrain,
      this.engine.environment,
      this.engine.config
    );

    // Update dynamic lighting, weather particles, plants, creatures, and ping beacon
    this.engine.weather.advanceVisualTransition(dt);
    const dayNightState = this.engine.dayNight.evaluate();
    const weatherMods = this.engine.weather.getAtmosphereModifiers();
    this.lighting.applyAtmosphere(dayNightState, weatherMods, tx, tz);
    const weatherDt =
      this.engine.getStatus() === 'running' ? dt * this.engine.getSpeed() : dt;
    this.terrainMesh.updateAtmosphere(
      weatherDt,
      tx,
      tz,
      dayNightState,
      weatherMods,
      this.lighting.getFogColor(),
      weatherMods.fogDensity
    );
    this.skyRenderer.update(
      weatherDt,
      tx,
      tz,
      dayNightState,
      weatherMods,
      this.lighting.getFogColor()
    );
    this.birdRenderer.update(
      weatherDt,
      tx,
      tz,
      this.engine.terrain,
      weatherMods,
      dayNightState.nightFactor
    );
    this.weatherRenderer.update(
      weatherDt,
      tx,
      ty,
      tz,
      weatherMods,
      dayNightState.nightFactor
    );
    this.vegetationRenderer.updateWind(weatherDt, weatherMods);
    this.vegetationRenderer.syncPlants(this.engine.environment.plants);
    this.vegetationRenderer.syncSleepSites(
      this.engine.environment.sleepSites,
      this.engine.terrain
    );
    this.organismRenderer.sync(
      this.engine.herbivores,
      this.engine.carnivores,
      this.camera.quaternion,
      possessed,
      this.engine.getHoveredCreatureId(),
      this.engine.carcasses,
      this.engine.bloodDroplets
    );

    const ping = this.engine.activePing;
    if (ping && ping.remaining > 0) {
      this.pingMesh.visible = true;
      this.pingMesh.position.set(ping.x, ping.y + 0.18, ping.z);
      const pulse = 1 + ((performance.now() * 0.002) % 1) * 2.4;
      this.pingMesh.scale.setScalar(pulse);
      (this.pingMesh.material as THREE.MeshBasicMaterial).opacity =
        Math.max(0.15, (1 - (pulse - 1) / 2.4) * 0.9);
    } else {
      this.pingMesh.visible = false;
    }

    this.renderer.render(this.scene, this.camera);

    // Throttled HUD update (~5 Hz)
    this.statsAccum += dt;
    if (this.statsAccum >= 0.2) {
      this.statsAccum = 0;
      this.onStatsUpdate?.();
    }
  };

  private applyObserverWasd(dt: number): void {
    let fwd = 0;
    let strafe = 0;
    if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')) fwd += 1;
    if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')) fwd -= 1;
    if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) strafe += 1;
    if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) strafe -= 1;

    if (fwd === 0 && strafe === 0) return;

    let fx = this.controls.target.x - this.camera.position.x;
    let fz = this.controls.target.z - this.camera.position.z;
    const fLen = Math.hypot(fx, fz);
    if (fLen < 0.001) {
      fx = 0;
      fz = -1;
    } else {
      fx /= fLen;
      fz /= fLen;
    }
    const rx = -fz;
    const rz = fx;

    let moveX = fx * fwd + rx * strafe;
    let moveZ = fz * fwd + rz * strafe;
    const mLen = Math.hypot(moveX, moveZ) || 1;
    moveX /= mLen;
    moveZ /= mLen;

    const camDist = this.camera.position.distanceTo(this.controls.target);
    const sprint =
      this.keysPressed.has('ShiftLeft') || this.keysPressed.has('ShiftRight');
    const panSpeed = Math.max(30, camDist * 0.7) * (sprint ? 2.1 : 1.0);

    const dx = moveX * panSpeed * dt;
    const dz = moveZ * panSpeed * dt;
    this.controls.target.x += dx;
    this.controls.target.z += dz;
    this.camera.position.x += dx;
    this.camera.position.z += dz;
  }

  private pushKeyboardInput(): void {
    let forward = 0;
    let turn = 0;
    if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')) forward += 1;
    if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')) forward -= 1;
    if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) turn += 1;
    if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) turn -= 1;

    const sprint =
      this.keysPressed.has('ShiftLeft') || this.keysPressed.has('ShiftRight');
    const dash = this.keysPressed.has('Space');
    const court = this.keysPressed.has('KeyE');
    const mate = this.keysPressed.has('KeyM');
    const makeDen =
      this.keysPressed.has('KeyB') || this.keysPressed.has('KeyN');
    const eat = this.keysPressed.has('KeyF');
    const carry = this.keysPressed.has('KeyG');
    const ascend =
      this.keysPressed.has('Space') || this.keysPressed.has('KeyR');
    const descend = this.keysPressed.has('KeyC');

    this.engine.setPlayerInput({
      forward,
      turn,
      sprint,
      dash,
      court,
      mate,
      makeDen,
      eat,
      carry,
      ascend,
      descend,
    });
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keysPressed.add(e.code);

    if (
      (e.code === 'Space' ||
        e.code === 'KeyE' ||
        e.code === 'KeyM' ||
        e.code === 'KeyB' ||
        e.code === 'KeyN' ||
        e.code === 'KeyF' ||
        e.code === 'KeyG' ||
        e.code === 'KeyR' ||
        e.code === 'KeyC') &&
      this.engine.getPossessedEntity()
    ) {
      e.preventDefault();
    }

    if (e.code === 'Escape') {
      if (!this.engine.getPossessedEntity()) {
        this.engine.setActiveTool('observe');
        this.onStatsUpdate?.();
      }
      return;
    }

    const hotkeyTool = TOOL_HOTKEYS[e.key];
    if (hotkeyTool) {
      this.engine.setActiveTool(hotkeyTool);
      this.onStatsUpdate?.();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysPressed.delete(e.code);
  };

  private handleWindowBlur = (): void => {
    this.keysPressed.clear();
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const now = performance.now();
    if (now - this.hoverAccum < 90) return;
    this.hoverAccum = now;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);

    const hits = this.raycaster.intersectObjects(
      this.organismRenderer.group.children,
      true
    );
    const hitId =
      hits.length > 0 && typeof hits[0].object.userData.creatureId === 'number'
        ? (hits[0].object.userData.creatureId as number)
        : null;

    if (hitId !== this.engine.getHoveredCreatureId()) {
      this.engine.setHoveredCreature(hitId);
      this.onStatsUpdate?.();
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 36) return; // Ignore camera orbit drags

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);

    const tool = this.engine.getActiveTool();
    if (tool === 'observe') {
      const hits = this.raycaster.intersectObjects(
        this.organismRenderer.group.children,
        true
      );
      const hitId =
        hits.length > 0 && typeof hits[0].object.userData.creatureId === 'number'
          ? (hits[0].object.userData.creatureId as number)
          : null;
      if (hitId !== null && this.engine.possessById(hitId)) {
        this.onStatsUpdate?.();
      }
    } else {
      const hits = this.raycaster.intersectObjects(
        this.terrainMesh.group.children,
        false
      );
      if (hits.length > 0) {
        const p = hits[0].point;
        if (this.engine.applyKeeperTool(p.x, p.z)) {
          this.onStatsUpdate?.();
        }
      }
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
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);

    this.pingMesh.geometry.dispose();
    (this.pingMesh.material as THREE.Material).dispose();
    this.controls.dispose();
    this.skyRenderer.dispose();
    this.birdRenderer.dispose();
    this.terrainMesh.dispose();
    this.vegetationRenderer.dispose();
    this.organismRenderer.dispose();
    this.weatherRenderer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
