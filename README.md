# Echoes of Evolution

A browser-based 3D artificial-life ecosystem simulation built with **Three.js**, **React**, **TypeScript**, and **Vite**.

## Current Phase
**Phase 2 — Genetic System and Reproduction**

### Implemented Features (Phases 1 & 2)
- Endless procedural open-world terrain (`TerrainGenerator`, `BiomeSystem`, `TerrainMesh`) streaming a `9x9` grid of `64x64` chunks (`576x576` visible units) with IRL biomes, seamless analytical normals, and automatic per-session random seeds.
- Atmospheric sky dome with solar aureole, sun/moon discs, wind-drifting 3D clouds (`SkyRenderer`), soaring/flapping bird flocks (`BirdFlockRenderer`), dynamic biome weather (`WeatherSystem`, `WeatherRenderer`), and GPU wind sway on grass, trees, and plants (`WindShader`).
- Three organism types (Plants, Herbivores, Carnivores) with pack hunting, escape tactics, combat-only 3D health bars, and pre-game **Play as Observer** (`WASD` camera + Keeper `Tools`) vs. **Play as Animal** (random creature assignment, `WASD` + `Shift` + `Space`) modes.
- **Biological Genetics & Reproduction (`Genome`, `ReproductionSystem`):**
  - Heritable DNA traits (`speedGene`, `sizeGene`, `visionGene`, `efficiencyGene`, `reproDriveGene`, `coatHueShift`, `escapeStyle`) with metabolic trade-offs.
  - Sexual mate-seeking, crossover, bounded random mutations, and energy-gated offspring spawning.
  - Juvenile-to-adult 3D growth (`0.58x -> 1.0x`), visible coat shade variation, generation tracking, reproductive fitness, and a compact **DNA** stats readout.

## Setup & Execution

### Prerequisites
- Node.js 18+ and npm

### Install Dependencies
```bash
npm install
```

### Run Development Server
```bash
npm run dev
```
Open the local URL printed by Vite (default: `http://localhost:5173`).

### Typecheck & Production Build
```bash
npm run typecheck
npm run build
```
