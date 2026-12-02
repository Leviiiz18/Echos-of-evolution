import * as THREE from 'three';
import type { DayNightState } from '../world/DayNightCycle';
import type { AtmosphereModifiers } from '../world/WeatherSystem';

const CLOUD_CLUSTERS = 34;
const PUFFS_PER_CLUSTER = 4;
const TOTAL_PUFFS = CLOUD_CLUSTERS * PUFFS_PER_CLUSTER;
const CLOUD_SPAN = 560;

interface CloudCluster {
  x: number;
  y: number;
  z: number;
  speedFactor: number;
  baseScale: number;
  offsets: { dx: number; dy: number; dz: number; sx: number; sy: number; sz: number }[];
}

function wrapCoord(v: number, center: number, span: number): number {
  const half = span * 0.5;
  let rel = v - center;
  rel = (((rel + half) % span) + span) % span - half;
  return center + rel;
}

/**
 * Renders a physically inspired atmospheric sky dome with solar aureole/sunshine,
 * visible sun and moon discs, and wind-driven drifting 3D cloud formations.
 */
export class SkyRenderer {
  readonly group = new THREE.Group();

  private readonly skyUniforms: {
    uSunDir: { value: THREE.Vector3 };
    uZenithColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunGlowColor: { value: THREE.Color };
    uSunStrength: { value: number };
  };

  private readonly skyMesh: THREE.Mesh;
  private readonly sunMesh: THREE.Mesh;
  private readonly sunHaloMesh: THREE.Mesh;
  private readonly moonMesh: THREE.Mesh;
  private readonly cloudMesh: THREE.InstancedMesh;
  private readonly cloudMat: THREE.MeshStandardMaterial;

  private readonly clusters: CloudCluster[] = [];
  private readonly dummy = new THREE.Object3D();

  constructor() {
    // 1. Atmospheric gradient sky dome
    this.skyUniforms = {
      uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
      uZenithColor: { value: new THREE.Color(0x2867a8) },
      uHorizonColor: { value: new THREE.Color(0x8ec8ef) },
      uSunGlowColor: { value: new THREE.Color(0xffe4a8) },
      uSunStrength: { value: 1.0 },
    };

    const skyGeom = new THREE.SphereGeometry(520, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunGlowColor;
        uniform float uSunStrength;
        varying vec3 vWorldDir;

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          float horizonCurve = pow(1.0 - h, 2.35);
          vec3 col = mix(uZenithColor, uHorizonColor, horizonCurve);

          // Sunshine atmospheric Mie forward scattering
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float aureole = pow(sunDot, 12.0) * 0.42 * uSunStrength;
          float wideBloom = pow(sunDot, 3.0) * 0.16 * uSunStrength;
          col += uSunGlowColor * (aureole + wideBloom);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeom, skyMat);
    this.skyMesh.frustumCulled = false;
    this.group.add(this.skyMesh);

    // 2. Sun disc + soft sunshine halo
    const sunGeom = new THREE.SphereGeometry(14, 16, 12);
    const sunMat = new THREE.MeshBasicMaterial({
      color: 0xfff5d6,
      fog: false,
      transparent: true,
      opacity: 1.0,
    });
    this.sunMesh = new THREE.Mesh(sunGeom, sunMat);
    this.group.add(this.sunMesh);

    const haloGeom = new THREE.SphereGeometry(28, 16, 12);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffdc96,
      fog: false,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sunHaloMesh = new THREE.Mesh(haloGeom, haloMat);
    this.group.add(this.sunHaloMesh);

    // 3. Moon disc
    const moonGeom = new THREE.SphereGeometry(10, 14, 10);
    const moonMat = new THREE.MeshBasicMaterial({
      color: 0xdce8ff,
      fog: false,
      transparent: true,
      opacity: 0.9,
    });
    this.moonMesh = new THREE.Mesh(moonGeom, moonMat);
    this.group.add(this.moonMesh);

    // 4. Drifting 3D clouds (multi-puff low-poly clusters)
    const cloudGeom = new THREE.IcosahedronGeometry(1, 1);
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: 0xf8fbff,
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: 0.88,
      flatShading: true,
      fog: true,
    });
    this.cloudMesh = new THREE.InstancedMesh(cloudGeom, this.cloudMat, TOTAL_PUFFS);
    this.cloudMesh.castShadow = false;
    this.cloudMesh.receiveShadow = false;
    this.cloudMesh.frustumCulled = false;

    for (let i = 0; i < CLOUD_CLUSTERS; i++) {
      const offsets = [];
      for (let p = 0; p < PUFFS_PER_CLUSTER; p++) {
        offsets.push({
          dx: (p - 1.5) * (4.5 + Math.random() * 3.5),
          dy: (Math.random() - 0.3) * 2.4,
          dz: (Math.random() - 0.5) * 6.5,
          sx: 6.5 + Math.random() * 5.5,
          sy: 3.0 + Math.random() * 2.2,
          sz: 5.5 + Math.random() * 4.5,
        });
      }
      this.clusters.push({
        x: (Math.random() - 0.5) * CLOUD_SPAN,
        y: 84 + Math.random() * 42,
        z: (Math.random() - 0.5) * CLOUD_SPAN,
        speedFactor: 0.75 + Math.random() * 0.55,
        baseScale: 0.85 + Math.random() * 0.75,
        offsets,
      });
    }

    this.group.add(this.cloudMesh);
  }

  update(
    dt: number,
    focusX: number,
    focusZ: number,
    dayNight: DayNightState,
    weather: AtmosphereModifiers,
    fogColor: THREE.Color
  ): void {
    // Anchor sky dome around camera focus so you never reach the edge
    this.skyMesh.position.set(focusX, 0, focusZ);

    // True solar orbit vector from timeOfDay
    const sunAngle = (dayNight.timeOfDay - 0.25) * Math.PI * 2;
    const rawSunY = Math.sin(sunAngle);
    const rawSunX = Math.cos(sunAngle);
    const rawSunZ = 0.35;
    const sLen = Math.hypot(rawSunX, rawSunY, rawSunZ) || 1;
    const sx = rawSunX / sLen;
    const sy = rawSunY / sLen;
    const sz = rawSunZ / sLen;

    this.skyUniforms.uSunDir.value.set(sx, sy, sz);

    // Zenith color shifts from deep night blue to clear azure or overcast slate
    const dayZenith = new THREE.Color(0x2764a6);
    const nightZenith = new THREE.Color(0x050b16);
    const zenith = nightZenith.lerp(dayZenith, dayNight.dayFactor);
    const stormShade = new THREE.Color(
      weather.skyTint[0] * (0.2 + 0.8 * dayNight.dayFactor),
      weather.skyTint[1] * (0.2 + 0.8 * dayNight.dayFactor),
      weather.skyTint[2] * (0.2 + 0.8 * dayNight.dayFactor)
    );
    zenith.lerp(stormShade, weather.skyTintWeight * 0.9);

    this.skyUniforms.uZenithColor.value.copy(zenith);
    this.skyUniforms.uHorizonColor.value.copy(fogColor);
    this.skyUniforms.uSunGlowColor.value.setRGB(
      dayNight.sunColor[0],
      dayNight.sunColor[1],
      dayNight.sunColor[2]
    );
    const visibility = Math.max(0, 1 - weather.skyTintWeight * 0.92);
    this.skyUniforms.uSunStrength.value = dayNight.dayFactor * visibility;

    // Position Sun & Halo with smooth horizon fade
    const orbitDist = 420;
    const sunHorizonFade = Math.max(0, Math.min(1, (rawSunY + 0.14) / 0.24));
    const sunVisible = sunHorizonFade > 0.01 && visibility > 0.02;
    this.sunMesh.visible = sunVisible;
    this.sunHaloMesh.visible = sunVisible;
    if (sunVisible) {
      this.sunMesh.position.set(
        focusX + sx * orbitDist,
        sy * orbitDist,
        focusZ + sz * orbitDist
      );
      this.sunHaloMesh.position.copy(this.sunMesh.position);
      const sunMat = this.sunMesh.material as THREE.MeshBasicMaterial;
      sunMat.color.setRGB(
        dayNight.sunColor[0],
        dayNight.sunColor[1],
        dayNight.sunColor[2]
      );
      sunMat.opacity = Math.min(1, visibility * 1.15) * sunHorizonFade;
      (this.sunHaloMesh.material as THREE.MeshBasicMaterial).opacity =
        0.34 * visibility * sunHorizonFade;
    }

    // Position Moon opposite the sun with smooth horizon fade
    const moonHorizonFade = Math.max(0, Math.min(1, (-rawSunY + 0.1) / 0.24));
    const moonVisible = moonHorizonFade > 0.01 && visibility > 0.02;
    this.moonMesh.visible = moonVisible;
    if (moonVisible) {
      this.moonMesh.position.set(
        focusX - sx * orbitDist,
        -sy * orbitDist,
        focusZ - sz * orbitDist
      );
      (this.moonMesh.material as THREE.MeshBasicMaterial).opacity =
        (0.88 * dayNight.nightFactor + 0.12) * visibility * moonHorizonFade;
    }

    // Drift clouds with real wind vector
    const cloudBaseSpeed = 3.2;
    const windVx = weather.windX * cloudBaseSpeed;
    const windVz = weather.windZ * cloudBaseSpeed;

    // Tint clouds by daylight and storm darkness
    const cloudBrightness = (0.28 + 0.72 * dayNight.dayFactor) * (1 - weather.skyTintWeight * 0.42);
    this.cloudMat.color.setRGB(
      cloudBrightness * (0.92 + 0.08 * dayNight.sunColor[0]),
      cloudBrightness * (0.93 + 0.07 * dayNight.sunColor[1]),
      cloudBrightness * (0.96 + 0.04 * dayNight.sunColor[2])
    );
    this.cloudMat.opacity = Math.min(0.95, 0.72 + weather.skyTintWeight * 0.24);

    let idx = 0;
    for (let i = 0; i < this.clusters.length; i++) {
      const c = this.clusters[i];
      c.x = wrapCoord(c.x + windVx * c.speedFactor * dt, focusX, CLOUD_SPAN);
      c.z = wrapCoord(c.z + windVz * c.speedFactor * dt, focusZ, CLOUD_SPAN);

      for (let p = 0; p < c.offsets.length; p++) {
        const off = c.offsets[p];
        this.dummy.position.set(
          c.x + off.dx * c.baseScale,
          c.y + off.dy * c.baseScale,
          c.z + off.dz * c.baseScale
        );
        this.dummy.rotation.set(0, (i + p) * 0.7, 0);
        this.dummy.scale.set(
          off.sx * c.baseScale,
          off.sy * c.baseScale,
          off.sz * c.baseScale
        );
        this.dummy.updateMatrix();
        this.cloudMesh.setMatrixAt(idx++, this.dummy.matrix);
      }
    }
    this.cloudMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.skyMesh.geometry.dispose();
    (this.skyMesh.material as THREE.Material).dispose();
    this.sunMesh.geometry.dispose();
    (this.sunMesh.material as THREE.Material).dispose();
    this.sunHaloMesh.geometry.dispose();
    (this.sunHaloMesh.material as THREE.Material).dispose();
    this.moonMesh.geometry.dispose();
    (this.moonMesh.material as THREE.Material).dispose();
    this.cloudMesh.geometry.dispose();
    this.cloudMat.dispose();
  }
}
