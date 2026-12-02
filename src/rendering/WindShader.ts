import * as THREE from 'three';

export interface WindUniforms {
  uWindTime: { value: number };
  uWindDir: { value: THREE.Vector2 };
  uWindStrength: { value: number };
}

export interface WindSwayOptions {
  anchorY: number;
  amplitude: number;
  frequency: number;
  spatialScale: number;
  heightPower: number;
}

export function createWindUniforms(): WindUniforms {
  return {
    uWindTime: { value: 0 },
    uWindDir: { value: new THREE.Vector2(0.8, 0.6) },
    uWindStrength: { value: 0.35 },
  };
}

/**
 * Injects world-space travelling wind gust deformation into a MeshStandardMaterial
 * while preserving PBR lighting, instancing, and exact root anchoring.
 */
export function applyWindSway(
  material: THREE.MeshStandardMaterial,
  uniforms: WindUniforms,
  options: WindSwayOptions
): void {
  material.customProgramCacheKey = () =>
    `wind_${options.anchorY}_${options.amplitude}_${options.frequency}_${options.spatialScale}_${options.heightPower}`;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uniforms.uWindTime;
    shader.uniforms.uWindDir = uniforms.uWindDir;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
uniform float uWindTime;
uniform vec2 uWindDir;
uniform float uWindStrength;`
    );

    const anchorStr = options.anchorY.toFixed(4);
    const ampStr = options.amplitude.toFixed(4);
    const freqStr = options.frequency.toFixed(4);
    const spatialStr = options.spatialScale.toFixed(4);
    const powerStr = options.heightPower.toFixed(4);

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
{
  float windH = max(0.0, transformed.y - ${anchorStr});
  if (windH > 0.001) {
    #ifdef USE_INSTANCING
      vec3 instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
    #else
      vec3 instOrigin = vec3(0.0);
    #endif
    float phase = dot(instOrigin.xz, uWindDir) * ${spatialStr} - uWindTime * ${freqStr};
    float gust = sin(phase) * 0.65 + sin(phase * 2.13 + instOrigin.x * 0.17) * 0.35;
    float flutter = sin(uWindTime * ${(options.frequency * 2.4).toFixed(4)} + instOrigin.z * 0.43 + transformed.x * 3.1) * 0.22;
    float sway = (gust + 0.35 + flutter) * pow(windH, ${powerStr}) * ${ampStr} * uWindStrength;
    vec3 worldDelta = vec3(uWindDir.x * sway, -abs(sway) * 0.14, uWindDir.y * sway);
    #ifdef USE_INSTANCING
      vec3 axX = instanceMatrix[0].xyz;
      vec3 axY = instanceMatrix[1].xyz;
      vec3 axZ = instanceMatrix[2].xyz;
      transformed.x += dot(worldDelta, axX) / max(0.0001, dot(axX, axX));
      transformed.y += dot(worldDelta, axY) / max(0.0001, dot(axY, axY));
      transformed.z += dot(worldDelta, axZ) / max(0.0001, dot(axZ, axZ));
    #else
      transformed += worldDelta;
    #endif
  }
}`
    );
  };
}
