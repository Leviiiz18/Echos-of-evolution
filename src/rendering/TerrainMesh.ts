import * as THREE from 'three';
import type { SimConfig } from '../types/simulation';
import type { DayNightState } from '../world/DayNightCycle';
import { WATER_LEVEL, type TerrainGenerator } from '../world/TerrainGenerator';
import type { AtmosphereModifiers } from '../world/WeatherSystem';

/**
 * Streams a grid of seamless procedural terrain chunks centered on the camera
 * target using a pooled set of PlaneGeometry meshes (zero runtime allocations),
 * paired with a dynamic Fresnel valley-water plane.
 */
export class TerrainMesh {
  readonly group = new THREE.Group();
  readonly waterGroup = new THREE.Group();

  private readonly activeChunks = new Map<string, THREE.Mesh>();
  private readonly freePool: THREE.Mesh[] = [];
  private sharedMaterial: THREE.MeshStandardMaterial | null = null;

  private terrain: TerrainGenerator | null = null;
  private chunkSize = 64;
  private chunkSegments = 24;
  private viewRadius = 4;
  private lastCenterCx = Number.NaN;
  private lastCenterCz = Number.NaN;

  initWorld(terrain: TerrainGenerator, config: SimConfig): void {
    this.dispose();

    this.terrain = terrain;
    this.chunkSize = config.chunkSize;
    this.chunkSegments = config.chunkSegments;
    this.viewRadius = config.viewChunkRadius;
    this.lastCenterCx = Number.NaN;
    this.lastCenterCz = Number.NaN;

    this.sharedMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: false,
    });
    this.sharedMaterial.customProgramCacheKey = () => 'terrain-micro-detail-v2';
    this.sharedMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uTerrainTime = this.terrainUniforms.uTime;
      shader.uniforms.uRainWetness = this.terrainUniforms.uRainWetness;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vTerrainWorldPos;
varying vec3 vTerrainWorldNormal;`
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vTerrainWorldPos;
varying vec3 vTerrainWorldNormal;
uniform float uTerrainTime;
uniform float uRainWetness;

vec3 tMod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 tMod289_2(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 tPermute(vec3 x) { return tMod289(((x * 34.0) + 1.0) * x); }

float terrainSnoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = tMod289_2(i);
  vec3 p = tPermute(tPermute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x  = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

float terrainHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
vec2 wp = vTerrainWorldPos.xz;
float camDist = length(cameraPosition - vTerrainWorldPos);
float nearFade = 1.0 - smoothstep(14.0, 72.0, camDist);

float sBroad = terrainSnoise(wp * 0.09);
float sMed = terrainSnoise(wp * 0.42 + vec2(13.7, -7.1));
float sFine = terrainSnoise(wp * 2.6 + vec2(-5.2, 9.4));
float sMicro = terrainSnoise(wp * 9.5);

float snowMask = smoothstep(0.62, 0.84, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)));
float sandMask = smoothstep(0.08, 0.22, diffuseColor.r - diffuseColor.b) * (1.0 - snowMask);
float slope = clamp(1.0 - normalize(vTerrainWorldNormal).y, 0.0, 1.0);
float cliffMask = smoothstep(0.48, 0.84, slope);

// Geological stratified cliff rock on steeper slopes
float strataWave = sin(vTerrainWorldPos.y * 2.8 + sMed * 2.4 + sFine * 0.5);
vec3 rockTint = vec3(0.42, 0.41, 0.43) * (0.86 + 0.2 * strataWave + sFine * 0.09);
diffuseColor.rgb = mix(diffuseColor.rgb, rockTint, cliffMask * 0.68);

// Wind-carved snow sastrugi ripples (clean icy shadows, never dark spots)
float windProj = wp.x * 0.72 + wp.y * 0.54;
float snowRipple = sin(windProj * 1.15 + sBroad * 3.1 + sMed * 0.9);
vec3 snowCool = vec3(-0.045, -0.02, 0.025) * (0.5 - 0.5 * snowRipple);
diffuseColor.rgb += snowCool * snowMask * (0.55 + 0.45 * nearFade);

// Crisp sand wind-ripples in warm deserts
float sandRipple = sin(windProj * 2.3 + sMed * 2.1);
diffuseColor.rgb *= 1.0 + sandRipple * 0.045 * sandMask * nearFade;

// Organic multi-shade green & brown soil/loam mottling on vegetated terrain
float vegMask = clamp((diffuseColor.g - diffuseColor.r * 0.82) * 4.5, 0.0, 1.0) * (1.0 - snowMask) * (1.0 - sandMask) * (1.0 - cliffMask);
float soilPatch = smoothstep(0.08, 0.58, -sBroad * 0.62 - sMed * 0.38);
float olivePatch = smoothstep(0.12, 0.56, sBroad * 0.68 - sMed * 0.32);
float mossPatch = smoothstep(0.1, 0.55, sMed * 0.65 + sFine * 0.35);

vec3 oliveGreen = diffuseColor.rgb * vec3(1.18, 1.05, 0.66);
vec3 deepMoss = diffuseColor.rgb * vec3(0.72, 0.95, 0.7);
vec3 richLoam = vec3(0.36, 0.25, 0.14) * (0.86 + 0.22 * sFine + 0.1 * sMicro);

vec3 mottledVeg = mix(diffuseColor.rgb, oliveGreen, olivePatch * 0.62);
mottledVeg = mix(mottledVeg, deepMoss, mossPatch * 0.52);
mottledVeg = mix(mottledVeg, richLoam, soilPatch * 0.58);
diffuseColor.rgb = mix(diffuseColor.rgb, mottledVeg, vegMask);

// Organic soil / grass micro-grain (multi-scale texture)
float organicGrain = sBroad * 0.055 + (sFine * 0.055 + sMicro * 0.036) * nearFade;
diffuseColor.rgb *= 1.0 + organicGrain * (1.0 - snowMask * 0.72);

// Shore & rain wetness
float shoreWet = smoothstep(${(WATER_LEVEL + 0.5).toFixed(2)}, ${(WATER_LEVEL - 0.2).toFixed(2)}, vTerrainWorldPos.y);
float surfaceWet = clamp(uRainWetness * 0.85 + shoreWet * 0.72, 0.0, 1.0);
diffuseColor.rgb *= mix(1.0, 0.76, surfaceWet * 0.55);

// Delicate snow crystal sparkle in bright daylight
float glint = pow(terrainHash(floor(wp * 9.0) + floor(uTerrainTime * 0.4)), 24.0);
diffuseColor.rgb += vec3(0.22, 0.26, 0.32) * snowMask * glint * nearFade;`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor + sFine * 0.08 - surfaceWet * 0.56 - snowMask * 0.1, 0.18, 1.0);`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
float eps = 0.18;
float nFreq = mix(2.2, 0.85, snowMask);
float hX = terrainSnoise((wp + vec2(eps, 0.0)) * nFreq) - terrainSnoise((wp - vec2(eps, 0.0)) * nFreq);
float hZ = terrainSnoise((wp + vec2(0.0, eps)) * nFreq) - terrainSnoise((wp - vec2(0.0, eps)) * nFreq);
float bumpAmp = mix(0.16, 0.055, snowMask) * (0.25 + 0.75 * nearFade) * (1.0 - surfaceWet * 0.6);
vec3 bumpView = (viewMatrix * vec4(-hX * bumpAmp, 0.0, -hZ * bumpAmp, 0.0)).xyz;
normal = normalize(normal + bumpView);`
        );
    };

    const totalChunks = (this.viewRadius * 2 + 1) ** 2;
    for (let i = 0; i < totalChunks; i++) {
      const geom = new THREE.PlaneGeometry(
        this.chunkSize,
        this.chunkSize,
        this.chunkSegments,
        this.chunkSegments
      );
      geom.rotateX(-Math.PI / 2);

      const count = geom.attributes.position.count;
      geom.setAttribute(
        'color',
        new THREE.BufferAttribute(new Float32Array(count * 3), 3)
      );

      const mesh = new THREE.Mesh(geom, this.sharedMaterial);
      mesh.receiveShadow = true;
      mesh.visible = false;
      this.group.add(mesh);
      this.freePool.push(mesh);
    }

    this.updateAround(0, 0);

    // Valley water shader plane covering the streamed chunk span with per-biome/river coloring
    const span = (this.viewRadius * 2 + 1) * this.chunkSize;
    const waterGeom = new THREE.PlaneGeometry(span, span, 160, 160);
    waterGeom.rotateX(-Math.PI / 2);
    const wCount = waterGeom.attributes.position.count;
    waterGeom.setAttribute(
      'aWaterTint',
      new THREE.BufferAttribute(new Float32Array(wCount * 3), 3)
    );
    waterGeom.setAttribute(
      'aWaterDepth',
      new THREE.BufferAttribute(new Float32Array(wCount), 1)
    );
    const waterMat = new THREE.ShaderMaterial({
      uniforms: this.waterUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec3 aWaterTint;
        attribute float aWaterDepth;
        varying vec3 vWaterWorldPos;
        varying vec3 vWaterTint;
        varying float vWaterDepth;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWaterWorldPos = wp.xyz;
          vWaterTint = aWaterTint;
          vWaterDepth = aWaterDepth;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uRainAgitation;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uNightFactor;

        varying vec3 vWaterWorldPos;
        varying vec3 vWaterTint;
        varying float vWaterDepth;

        void main() {
          vec2 p = vWaterWorldPos.xz;
          float amp = 0.032 + uRainAgitation * 0.035;
          float t = uTime * (1.25 + uRainAgitation * 0.9);

          float w1 = sin(p.x * 0.55 + t * 1.3 + cos(p.y * 0.42 - t * 0.7));
          float w2 = cos(p.y * 0.72 - t * 1.1 + sin(p.x * 0.38 + t * 0.5));
          float w3 = sin((p.x + p.y) * 1.35 + t * 2.1);
          vec3 n = normalize(vec3((w1 + w3 * 0.45) * amp, 1.0, (w2 - w3 * 0.45) * amp));

          vec3 viewDir = normalize(cameraPosition - vWaterWorldPos);
          float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.6);
          fresnel = clamp(0.14 + fresnel * 0.86, 0.0, 1.0);

          vec3 biomeTint = max(vWaterTint, vec3(0.02));
          float deepFactor = smoothstep(0.15, 1.85, vWaterDepth);
          vec3 shallowTint = biomeTint * 1.65 + vec3(0.05, 0.1, 0.08);
          vec3 baseWater = mix(shallowTint, biomeTint * (1.0 - 0.35 * deepFactor), deepFactor);
          vec3 deepTint = mix(baseWater, vec3(0.015, 0.05, 0.09), uNightFactor * 0.85);
          vec3 skyReflect = mix(uSkyColor * 0.92, uSunColor * 0.62 + uSkyColor * 0.4, 0.22);
          vec3 waterCol = mix(deepTint, skyReflect, fresnel * (0.78 - 0.2 * (1.0 - deepFactor)));

          // Subtle shimmering shoreline foam where shallow edge meets dry bank
          float shoreEdge = 1.0 - smoothstep(0.02, 0.35, vWaterDepth);
          float foamRipple = smoothstep(0.35, 0.92, sin(vWaterDepth * 14.0 - uTime * 2.4 + w1 * 1.8) * 0.5 + 0.5);
          waterCol += vec3(0.22, 0.26, 0.24) * shoreEdge * foamRipple * (1.0 - uNightFactor * 0.75);

          vec3 sunDir = normalize(uSunDir);
          vec3 halfVec = normalize(sunDir + viewDir);
          float spec = pow(max(dot(n, halfVec), 0.0), 96.0);
          waterCol += uSunColor * spec * (0.9 - uRainAgitation * 0.5);

          float dist = length(cameraPosition - vWaterWorldPos);
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
          waterCol = mix(waterCol, uFogColor, clamp(fogFactor, 0.0, 1.0));

          float alpha = mix(0.48 + 0.24 * deepFactor, 0.94, fresnel);
          gl_FragColor = vec4(waterCol, alpha);
        }
      `,
    });

    this.waterMesh = new THREE.Mesh(waterGeom, waterMat);
    this.waterMesh.position.set(0, WATER_LEVEL, 0);
    this.waterMesh.renderOrder = 2;
    this.waterGroup.add(this.waterMesh);
    this.updateWaterAttributes(0, 0);
  }

  private updateWaterAttributes(centerCx: number, centerCz: number): void {
    if (!this.waterMesh || !this.terrain) return;
    const ox = centerCx * this.chunkSize + this.chunkSize * 0.5;
    const oz = centerCz * this.chunkSize + this.chunkSize * 0.5;
    this.waterMesh.position.set(ox, WATER_LEVEL, oz);

    const geom = this.waterMesh.geometry;
    const pos = geom.attributes.position as THREE.BufferAttribute;
    const tint = geom.attributes.aWaterTint as THREE.BufferAttribute;
    const depth = geom.attributes.aWaterDepth as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      const wx = ox + pos.getX(i);
      const wz = oz + pos.getZ(i);
      const h = this.terrain.getHeightAt(wx, wz);
      const river = this.terrain.getRiverFactor(wx, wz);
      const biome = this.terrain.getBiomeAt(wx, wz, h);
      const isForest =
        biome === 'temperate_forest' ||
        biome === 'rainforest' ||
        biome === 'taiga';
      const isSwamp = biome === 'swamp';

      // Swamps take a dark peat-moss murky olive tint; forest rivers turn lush jade/emerald-teal; alpine/open lakes stay clear cerulean blue
      let r = 0.05;
      let g = 0.23;
      let b = 0.38;
      if (isSwamp) {
        r = 0.09;
        g = 0.2;
        b = 0.11;
      } else {
        const forestBlend = Math.min(1, river * 0.88 + (isForest ? 0.72 : 0));
        r = 0.05 * (1 - forestBlend) + 0.04 * forestBlend;
        g = 0.23 * (1 - forestBlend) + 0.34 * forestBlend;
        b = 0.38 * (1 - forestBlend) + 0.22 * forestBlend;
      }

      tint.setXYZ(i, r, g, b);
      depth.setX(i, Math.max(0, WATER_LEVEL - h));
    }

    tint.needsUpdate = true;
    depth.needsUpdate = true;
  }

  /**
   * Streams chunks around world (targetX, targetZ). Only updates buffers
   * when the camera target crosses a chunk boundary.
   */
  updateAround(targetX: number, targetZ: number): boolean {
    if (!this.terrain) return false;

    const centerCx = Math.floor(targetX / this.chunkSize);
    const centerCz = Math.floor(targetZ / this.chunkSize);
    if (centerCx === this.lastCenterCx && centerCz === this.lastCenterCz) {
      return false;
    }

    this.lastCenterCx = centerCx;
    this.lastCenterCz = centerCz;

    const minCx = centerCx - this.viewRadius;
    const maxCx = centerCx + this.viewRadius;
    const minCz = centerCz - this.viewRadius;
    const maxCz = centerCz + this.viewRadius;

    // Recycle out-of-range chunks into freePool
    for (const [key, mesh] of this.activeChunks.entries()) {
      const comma = key.indexOf(',');
      const cx = Number(key.slice(0, comma));
      const cz = Number(key.slice(comma + 1));
      if (cx < minCx || cx > maxCx || cz < minCz || cz > maxCz) {
        mesh.visible = false;
        this.activeChunks.delete(key);
        this.freePool.push(mesh);
      }
    }

    // Build newly entered chunks
    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = `${cx},${cz}`;
        if (this.activeChunks.has(key)) continue;

        const mesh = this.freePool.pop();
        if (!mesh) continue;

        this.populateChunkMesh(mesh, cx, cz, this.terrain);
        mesh.visible = true;
        this.activeChunks.set(key, mesh);
      }
    }

    this.updateWaterAttributes(centerCx, centerCz);
    return true;
  }

  private populateChunkMesh(
    mesh: THREE.Mesh,
    cx: number,
    cz: number,
    terrain: TerrainGenerator
  ): void {
    const worldOffsetX = cx * this.chunkSize + this.chunkSize * 0.5;
    const worldOffsetZ = cz * this.chunkSize + this.chunkSize * 0.5;
    mesh.position.set(worldOffsetX, 0, worldOffsetZ);

    const geom = mesh.geometry;
    const pos = geom.attributes.position as THREE.BufferAttribute;
    const norm = geom.attributes.normal as THREE.BufferAttribute;
    const col = geom.attributes.color as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      const wx = worldOffsetX + pos.getX(i);
      const wz = worldOffsetZ + pos.getZ(i);
      const wy = terrain.getHeightAt(wx, wz);

      pos.setY(i, wy);

      const [nx, ny, nz] = terrain.getNormalAt(wx, wz);
      norm.setXYZ(i, nx, ny, nz);

      const slope = terrain.getSlopeAt(wx, wz);
      const [r, g, b] = terrain.getColorAt(wx, wz, wy, slope);
      col.setXYZ(i, r, g, b);
    }

    pos.needsUpdate = true;
    norm.needsUpdate = true;
    col.needsUpdate = true;
    geom.computeBoundingSphere();
  }

  private readonly terrainUniforms = {
    uTime: { value: 0 },
    uRainWetness: { value: 0 },
  };
  private readonly waterUniforms = {
    uTime: { value: 0 },
    uRainAgitation: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
    uSunColor: { value: new THREE.Color(0xfff4d6) },
    uSkyColor: { value: new THREE.Color(0x78b7e8) },
    uFogColor: { value: new THREE.Color(0x9bc4e2) },
    uFogDensity: { value: 0.0028 },
    uNightFactor: { value: 0 },
  };
  private waterMesh: THREE.Mesh | null = null;
  private wetnessCurrent = 0;

  updateAtmosphere(
    dt: number,
    _focusX: number,
    _focusZ: number,
    dayNight: DayNightState,
    weather: AtmosphereModifiers,
    fogColor: THREE.Color,
    fogDensity: number
  ): void {
    this.terrainUniforms.uTime.value += dt;
    const targetWet = Math.min(1, weather.rainIntensity * 1.25);
    const rate = targetWet > this.wetnessCurrent ? 0.25 : 0.06;
    this.wetnessCurrent += (targetWet - this.wetnessCurrent) * Math.min(1, dt * rate);
    this.terrainUniforms.uRainWetness.value = this.wetnessCurrent;

    this.waterUniforms.uTime.value += dt;
    this.waterUniforms.uRainAgitation.value = weather.rainIntensity;
    this.waterUniforms.uSunDir.value.set(
      dayNight.sunDir[0],
      Math.max(0.06, dayNight.sunDir[1]),
      dayNight.sunDir[2]
    );
    this.waterUniforms.uSunColor.value.setRGB(
      dayNight.sunColor[0],
      dayNight.sunColor[1],
      dayNight.sunColor[2]
    );
    this.waterUniforms.uSkyColor.value.setRGB(
      dayNight.skyColor[0],
      dayNight.skyColor[1],
      dayNight.skyColor[2]
    );
    this.waterUniforms.uFogColor.value.copy(fogColor);
    this.waterUniforms.uFogDensity.value = fogDensity;
    this.waterUniforms.uNightFactor.value = dayNight.nightFactor;
  }

  dispose(): void {
    if (this.waterMesh) {
      this.waterMesh.geometry.dispose();
      (this.waterMesh.material as THREE.Material).dispose();
      this.waterGroup.remove(this.waterMesh);
      this.waterMesh = null;
    }
    for (const mesh of this.activeChunks.values()) {
      mesh.geometry.dispose();
      this.group.remove(mesh);
    }
    for (const mesh of this.freePool) {
      mesh.geometry.dispose();
      this.group.remove(mesh);
    }
    this.activeChunks.clear();
    this.freePool.length = 0;

    if (this.sharedMaterial) {
      this.sharedMaterial.dispose();
      this.sharedMaterial = null;
    }
    this.terrain = null;
  }
}
