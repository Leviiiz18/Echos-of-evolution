import * as THREE from 'three';
import type { DayNightState } from '../world/DayNightCycle';

/**
 * Manages camera-following directional sun shadows, hemisphere ambient lighting,
 * and atmospheric horizon fog for the endless open world.
 */
export class LightingManager {
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  private readonly fog: THREE.FogExp2;
  private readonly bgColor = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.fog = new THREE.FogExp2(0x87c7f0, 0.0042);
    scene.fog = this.fog;
    scene.background = this.bgColor;

    this.hemiLight = new THREE.HemisphereLight(0xc2e5ff, 0x475738, 0.8);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff7e6, 1.8);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);

    const shadowExtent = 105;
    const cam = this.sunLight.shadow.camera;
    cam.left = -shadowExtent;
    cam.right = shadowExtent;
    cam.top = shadowExtent;
    cam.bottom = -shadowExtent;
    cam.near = 10;
    cam.far = 420;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;

    scene.add(this.sunLight);
    scene.add(this.sunLight.target);
  }

  applyDayNight(
    state: DayNightState,
    focusX: number,
    focusZ: number,
    distance = 160
  ): void {
    // Snap shadow target to 2-unit grid to prevent shadow-edge shimmer during panning
    const snapX = Math.round(focusX * 0.5) * 2;
    const snapZ = Math.round(focusZ * 0.5) * 2;

    this.sunLight.target.position.set(snapX, 0, snapZ);
    this.sunLight.target.updateMatrixWorld();

    this.sunLight.position.set(
      snapX + state.sunDir[0] * distance,
      state.sunDir[1] * distance,
      snapZ + state.sunDir[2] * distance
    );
    this.sunLight.color.setRGB(
      state.sunColor[0],
      state.sunColor[1],
      state.sunColor[2]
    );
    this.sunLight.intensity = state.sunIntensity;

    this.hemiLight.color.setRGB(
      state.hemiSkyColor[0],
      state.hemiSkyColor[1],
      state.hemiSkyColor[2]
    );
    this.hemiLight.groundColor.setRGB(
      state.hemiGroundColor[0],
      state.hemiGroundColor[1],
      state.hemiGroundColor[2]
    );
    this.hemiLight.intensity = state.hemiIntensity;

    this.bgColor.setRGB(state.skyColor[0], state.skyColor[1], state.skyColor[2]);
    this.fog.color.copy(this.bgColor);
  }
}
