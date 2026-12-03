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
    uMidSkyColor: { value: THREE.Color };
    uScatterColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunGlowColor: { value: THREE.Color };
    uSunStrength: { value: number };
    uTwilight: { value: number };
    uNightFactor: { value: number };
    uSkyTime: { value: number };
    uWindOffset: { value: THREE.Vector2 };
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
    // 1. Multi-band textured atmospheric gradient sky dome
    this.skyUniforms = {
      uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
      uZenithColor: { value: new THREE.Color(0x1f5399) },
      uMidSkyColor: { value: new THREE.Color(0x4b93d2) },
      uScatterColor: { value: new THREE.Color(0x88c7ec) },
      uHorizonColor: { value: new THREE.Color(0xbce2f7) },
      uSunGlowColor: { value: new THREE.Color(0xffe4a8) },
      uSunStrength: { value: 1.0 },
      uTwilight: { value: 0.0 },
      uNightFactor: { value: 0.0 },
      uSkyTime: { value: 0.0 },
      uWindOffset: { value: new THREE.Vector2(0, 0) },
    };

    const skyGeom = new THREE.SphereGeometry(520, 32, 24);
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
        uniform vec3 uMidSkyColor;
        uniform vec3 uScatterColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunGlowColor;
        uniform float uSunStrength;
        uniform float uTwilight;
        uniform float uNightFactor;
        uniform float uSkyTime;
        uniform vec2 uWindOffset;
        varying vec3 vWorldDir;

        float skyHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float skyNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = skyHash(i);
          float b = skyHash(i + vec2(1.0, 0.0));
          float c = skyHash(i + vec2(0.0, 1.0));
          float d = skyHash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float skyFbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * skyNoise(p);
            p = rot * p * 2.04 + vec2(11.3, 7.1);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 sDir = normalize(uSunDir);
          float sunDot = max(dot(dir, sDir), 0.0);

          // Multi-stop vertical + solar-azimuth atmospheric gradient
          vec3 col = mix(uHorizonColor, uScatterColor, smoothstep(0.0, 0.16, h));
          col = mix(col, uMidSkyColor, smoothstep(0.12, 0.45, h));
          col = mix(col, uZenithColor, smoothstep(0.38, 0.92, h));

          // Warm rose-gold twilight belt near horizon around the sun side
          float horizonBand = exp(-h * 7.5);
          vec3 twilightWarm = mix(vec3(0.95, 0.48, 0.34), vec3(0.76, 0.45, 0.72), 1.0 - pow(sunDot, 1.6));
          col = mix(col, twilightWarm, clamp(uTwilight * horizonBand * (0.45 + 0.55 * sunDot), 0.0, 0.88));

          // Procedural high-altitude wispy cirrus & sky texture
          vec2 skyUv = dir.xz / (h + 0.22);
          float warp = skyFbm(skyUv * 0.65 + uWindOffset * 0.015);
          float cirrus = skyFbm(vec2(skyUv.x * 1.15 + warp * 0.85, skyUv.y * 2.1 - warp * 0.45) + uWindOffset * 0.028);
          float fineStreaks = skyFbm(skyUv * 3.4 + vec2(warp * 1.3, uSkyTime * 0.008));
          float wispMask = smoothstep(0.46, 0.78, cirrus * 0.72 + fineStreaks * 0.28) * smoothstep(0.03, 0.28, h);

          vec3 dayCirrusCol = mix(vec3(0.92, 0.96, 1.0), uSunGlowColor * 1.05, 0.32 + 0.45 * uTwilight + 0.25 * pow(sunDot, 2.0));
          vec3 nightNebulaCol = vec3(0.11, 0.18, 0.34);
          vec3 wispCol = mix(dayCirrusCol, nightNebulaCol, uNightFactor);
          float wispAlpha = wispMask * mix(0.36, 0.24, uNightFactor) * (0.45 + 0.55 * uSunStrength + 0.45 * uNightFactor);
          col = mix(col, wispCol, clamp(wispAlpha, 0.0, 0.55));

          // Subtle night galactic dust band
          float bandCoord = dir.x * 0.62 + dir.z * 0.55 - dir.y * 0.42;
          float milkyBand = exp(-bandCoord * bandCoord * 9.0) * smoothstep(0.08, 0.4, h);
          float milkyTex = skyFbm(skyUv * 2.4 + vec2(3.7, -9.2));
          col += vec3(0.08, 0.12, 0.24) * milkyBand * milkyTex * uNightFactor;

          // Sunshine atmospheric Mie forward scattering
          float aureole = pow(sunDot, 12.0) * 0.44 * uSunStrength;
          float wideBloom = pow(sunDot, 3.0) * 0.18 * uSunStrength;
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
    this.skyUniforms.uSkyTime.value += dt;
    this.skyUniforms.uWindOffset.value.x += weather.windX * dt * 2.2;
    this.skyUniforms.uWindOffset.value.y += weather.windZ * dt * 2.2;

    const twilightFactor = Math.max(0, 1 - Math.abs(rawSunY) / 0.28);
    this.skyUniforms.uTwilight.value =
      twilightFactor * Math.max(0.15, 1 - weather.skyTintWeight * 0.7);
    this.skyUniforms.uNightFactor.value = dayNight.nightFactor;

    // Multi-band sky colors shifting from deep night indigo to rich azure & twilight hues
    const dayZenith = new THREE.Color(0x1b4f96);
    const nightZenith = new THREE.Color(0x040814);
    const zenith = nightZenith.clone().lerp(dayZenith, dayNight.dayFactor);

    const dayMid = new THREE.Color(0x4690d4);
    const nightMid = new THREE.Color(0x0b162c);
    const twilightMid = new THREE.Color(0x524c82);
    const midSky = nightMid
      .clone()
      .lerp(dayMid, dayNight.dayFactor)
      .lerp(twilightMid, twilightFactor * 0.48);

    const dayScatter = new THREE.Color(0x88c9ed);
    const nightScatter = new THREE.Color(0x142442);
    const twilightScatter = new THREE.Color(0xd97d6a);
    const scatter = nightScatter
      .clone()
      .lerp(dayScatter, dayNight.dayFactor)
      .lerp(twilightScatter, twilightFactor * 0.55);

    const stormShade = new THREE.Color(
      weather.skyTint[0] * (0.2 + 0.8 * dayNight.dayFactor),
      weather.skyTint[1] * (0.2 + 0.8 * dayNight.dayFactor),
      weather.skyTint[2] * (0.2 + 0.8 * dayNight.dayFactor)
    );
    zenith.lerp(stormShade, weather.skyTintWeight * 0.9);
    midSky.lerp(stormShade, weather.skyTintWeight * 0.88);
    scatter.lerp(stormShade, weather.skyTintWeight * 0.85);

    this.skyUniforms.uZenithColor.value.copy(zenith);
    this.skyUniforms.uMidSkyColor.value.copy(midSky);
    this.skyUniforms.uScatterColor.value.copy(scatter);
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
