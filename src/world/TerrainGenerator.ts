import { SeededRandom } from '../engine/Random';

/**
 * Generates procedural 2D FBM terrain heightmaps and provides fast bilinear
 * height/slope lookups aligned 1:1 with the rendered terrain mesh.
 */
export class TerrainGenerator {
  readonly halfSize: number;
  readonly segments: number;
  readonly maxHeight: number;
  readonly walkableRadius: number;

  private readonly gridSize: number;
  private readonly heights: Float32Array;
  private readonly perm: Uint8Array;

  constructor(
    seed: number,
    halfSize: number,
    segments: number,
    maxHeight: number
  ) {
    this.halfSize = halfSize;
    this.segments = segments;
    this.maxHeight = maxHeight;
    this.walkableRadius = halfSize * 0.82;
    this.gridSize = segments + 1;
    this.heights = new Float32Array(this.gridSize * this.gridSize);
    this.perm = this.buildPermutation(seed);

    this.generateHeightmap();
  }

  /**
   * Returns interpolated terrain height at world (x, z).
   */
  getHeightAt(x: number, z: number): number {
    const size = this.halfSize * 2;
    const u = ((x + this.halfSize) / size) * this.segments;
    const v = ((z + this.halfSize) / size) * this.segments;

    const ix = Math.max(0, Math.min(this.segments - 1, Math.floor(u)));
    const iz = Math.max(0, Math.min(this.segments - 1, Math.floor(v)));
    const fx = Math.max(0, Math.min(1, u - ix));
    const fz = Math.max(0, Math.min(1, v - iz));

    const idx00 = iz * this.gridSize + ix;
    const idx10 = idx00 + 1;
    const idx01 = idx00 + this.gridSize;
    const idx11 = idx01 + 1;

    const h00 = this.heights[idx00];
    const h10 = this.heights[idx10];
    const h01 = this.heights[idx01];
    const h11 = this.heights[idx11];

    const h0 = h00 + (h10 - h00) * fx;
    const h1 = h01 + (h11 - h01) * fx;
    return h0 + (h1 - h0) * fz;
  }

  /**
   * Estimates terrain slope magnitude (0 = flat, > 0.5 = steep) at world (x, z).
   */
  getSlopeAt(x: number, z: number): number {
    const eps = 1.2;
    const hx1 = this.getHeightAt(x + eps, z);
    const hx0 = this.getHeightAt(x - eps, z);
    const hz1 = this.getHeightAt(x, z + eps);
    const hz0 = this.getHeightAt(x, z - eps);
    const dx = (hx1 - hx0) / (2 * eps);
    const dz = (hz1 - hz0) / (2 * eps);
    return Math.sqrt(dx * dx + dz * dz);
  }

  getHeightGrid(): Float32Array {
    return this.heights;
  }

  /**
   * Computes RGB [0..1] vertex color from elevation and slope.
   */
  getColorAt(height: number, slope: number): [number, number, number] {
    if (height < 0.25) {
      // Sandy shoreline / riverbed
      return [0.76, 0.71, 0.54];
    }
    if (slope > 0.42 || height > this.maxHeight * 0.78) {
      // Earthy / rocky ridge
      const t = Math.min(1, (height - this.maxHeight * 0.55) / (this.maxHeight * 0.45));
      return [
        0.38 + t * 0.14,
        0.36 + t * 0.12,
        0.31 + t * 0.11,
      ];
    }
    // Lush meadow gradient
    const norm = Math.max(0, Math.min(1, height / this.maxHeight));
    const r = 0.22 + norm * 0.12;
    const g = 0.48 + (1 - norm * 0.35) * 0.14;
    const b = 0.18 + norm * 0.06;
    return [r, g, b];
  }

  private generateHeightmap(): void {
    const size = this.halfSize * 2;
    for (let iz = 0; iz < this.gridSize; iz++) {
      const z = -this.halfSize + (iz / this.segments) * size;
      for (let ix = 0; ix < this.gridSize; ix++) {
        const x = -this.halfSize + (ix / this.segments) * size;

        // Multi-octave smooth terrain noise
        const n1 = this.fbm(x * 0.018, z * 0.018, 4);
        const ridge = Math.abs(this.fbm(x * 0.032 + 31.7, z * 0.032 - 17.3, 2));
        let h = 0.9 + n1 * this.maxHeight * 0.75 + ridge * this.maxHeight * 0.22;

        // Smooth coastal island falloff near outer edge so the world sits cleanly in water
        const dist = Math.sqrt(x * x + z * z);
        const edgeStart = this.halfSize * 0.78;
        const edgeEnd = this.halfSize * 0.98;
        if (dist > edgeStart) {
          const t = Math.min(1, (dist - edgeStart) / (edgeEnd - edgeStart));
          const smooth = t * t * (3 - 2 * t);
          h = h * (1 - smooth) + -2.2 * smooth;
        }

        this.heights[iz * this.gridSize + ix] = h;
      }
    }
  }

  private buildPermutation(seed: number): Uint8Array {
    const rng = new SeededRandom(seed);
    const p = new Uint8Array(512);
    const base = new Uint8Array(256);
    for (let i = 0; i < 256; i++) base[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = rng.int(0, i);
      const tmp = base[i];
      base[i] = base[j];
      base[j] = tmp;
    }
    for (let i = 0; i < 512; i++) p[i] = base[i & 255];
    return p;
  }

  private fbm(x: number, y: number, octaves: number): number {
    let value = 0;
    let amplitude = 0.5;
    let frequency = 1.0;
    let norm = 0;

    for (let i = 0; i < octaves; i++) {
      value += amplitude * this.valueNoise(x * frequency, y * frequency);
      norm += amplitude;
      amplitude *= 0.5;
      frequency *= 2.05;
    }

    return norm > 0 ? value / norm : 0;
  }

  private valueNoise(x: number, y: number): number {
    const xi = Math.floor(x) & 255;
    const yi = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);

    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);

    const aa = this.perm[this.perm[xi] + yi] / 255;
    const ab = this.perm[this.perm[xi] + yi + 1] / 255;
    const ba = this.perm[this.perm[xi + 1] + yi] / 255;
    const bb = this.perm[this.perm[xi + 1] + yi + 1] / 255;

    const x1 = aa + u * (ba - aa);
    const x2 = ab + u * (bb - ab);
    return x1 + v * (x2 - x1);
  }
}
