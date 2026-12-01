# Echoes of Evolution

A browser-based 3D artificial-life ecosystem simulation built with **Three.js**, **React**, **TypeScript**, and **Vite**.

## Current Phase
**Phase 1 — Project Foundation and Living Ecosystem**

### Implemented Features (Phase 1)
- Endless procedural open-world terrain (`TerrainGenerator`, `TerrainMesh`) streaming a `9x9` grid of `64x64` chunks (`576x576` visible units around the camera) with seamless analytical normals and elevation/slope coloring.
- Deterministic chunk-streamed `InstancedMesh` props (trees, rocks, and grass tufts everywhere you pan) plus 420 regenerating edible plant organisms across a `420`-unit diameter ecosystem valley.
- Camera-following directional sun shadows, hemisphere ambient lighting, exponential horizon fog, and an optional lightweight Day/Night cycle.
- Unclamped open-world `OrbitControls` camera (orbit, pan infinitely, zoom, terrain-following elevation, camera reset).
- Three initial organism types:
  - **Plants:** Nutritional food nodes that deplete when grazed and regrow over time.
  - **Herbivores:** Wander, detect and flee nearby predators, seek and graze plants, and manage hunger/energy.
  - **Carnivores:** Patrol, hunt nearby herbivores when hungry, rest when satiated, and manage hunger/energy.
- Fixed-timestep simulation engine decoupled from Three.js rendering, using an unbounded 2D `SpatialGrid` hash.
- Live HUD telemetry and Start / Pause / Resume / Reset / New Seed / Speed (`1x`, `2x`, `4x`) / Day-Night controls.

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
