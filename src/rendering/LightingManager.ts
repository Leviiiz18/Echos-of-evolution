import * as THREE from 'three';
import type { DayNightState } from '../world/DayNightCycle';
import type { AtmosphereModifiers } from '../world/WeatherSystem';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Manages camera-following directional sun shadows, hemisphere ambient lighting,
 * weather-responsive atmospheric fog, and lightning flashes.
 */
export class LightingManager {
  readonly sunLight: THREE.DirectionalLight;
  readonly rimLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  private readonly fog: THREE.FogExp2;
  private readonly bgColor = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.fog = new THREE.FogExp2(0x87c7f0, 0.0036);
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

    // Subtle shadowless opposite bounce/rim fill light for 3D silhouette depth
    this.rimLight = new THREE.DirectionalLight(0x9bc4f2, 0.32);
    scene.add(this.rimLight);
    scene.add(this.rimLight.target);
  }

  applyAtmosphere(
    state: DayNightState,
    weather: AtmosphereModifiers,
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

    this.rimLight.target.position.set(snapX, 0, snapZ);
    this.rimLight.target.updateMatrixWorld();
    this.rimLight.position.set(
      snapX - state.sunDir[0] * 90,
      38,
      snapZ - state.sunDir[2] * 90
    );
    this.rimLight.color.setRGB(
      lerp(state.hemiSkyColor[0], state.sunColor[0], 0.35),
      lerp(state.hemiSkyColor[1], state.sunColor[1], 0.35),
      lerp(state.hemiSkyColor[2], state.sunColor[2], 0.35)
    );
    this.rimLight.intensity =
      (0.14 + 0.3 * state.dayFactor) * weather.hemiMultiplier;

    const flash = weather.lightningFlash;
    this.sunLight.color.setRGB(
      lerp(state.sunColor[0], 0.85, flash * 0.8),
      lerp(state.sunColor[1], 0.92, flash * 0.8),
      lerp(state.sunColor[2], 1.0, flash * 0.8)
    );
    this.sunLight.intensity =
      state.sunIntensity * weather.sunMultiplier + flash * 2.4;

    this.hemiLight.color.setRGB(
      lerp(state.hemiSkyColor[0], 0.78, flash * 0.65),
      lerp(state.hemiSkyColor[1], 0.86, flash * 0.65),
      lerp(state.hemiSkyColor[2], 1.0, flash * 0.65)
    );
    this.hemiLight.groundColor.setRGB(
      state.hemiGroundColor[0],
      state.hemiGroundColor[1],
      state.hemiGroundColor[2]
    );
    this.hemiLight.intensity =
      state.hemiIntensity * weather.hemiMultiplier + flash * 0.7;

    // Scale weather sky/fog brightness by dayFactor so storms/snow remain dark at night
    const daylightScale = 0.2 + 0.8 * state.dayFactor;
    const skyR = lerp(
      state.skyColor[0],
      weather.skyTint[0] * daylightScale,
      weather.skyTintWeight
    );
    const skyG = lerp(
      state.skyColor[1],
      weather.skyTint[1] * daylightScale,
      weather.skyTintWeight
    );
    const skyB = lerp(
      state.skyColor[2],
      weather.skyTint[2] * daylightScale,
      weather.skyTintWeight
    );

    this.bgColor.setRGB(
      Math.min(1, skyR + flash * 0.45),
      Math.min(1, skyG + flash * 0.48),
      Math.min(1, skyB + flash * 0.56)
    );

    const fogR = lerp(
      skyR,
      weather.fogTint[0] * daylightScale,
      weather.fogTintWeight
    );
    const fogG = lerp(
      skyG,
      weather.fogTint[1] * daylightScale,
      weather.fogTintWeight
    );
    const fogB = lerp(
      skyB,
      weather.fogTint[2] * daylightScale,
      weather.fogTintWeight
    );

    this.fog.color.setRGB(
      Math.min(1, fogR + flash * 0.4),
      Math.min(1, fogG + flash * 0.44),
      Math.min(1, fogB + flash * 0.52)
    );
    this.fog.density = weather.fogDensity;
  }

  getFogColor(): THREE.Color {
    return this.fog.color;
  }
}
