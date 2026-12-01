# Echoes of Evolution

A browser-based 3D artificial-life ecosystem simulation built with **Three.js**, **React**, **TypeScript**, and **Vite**.

## Current Phase
**Phase 1 — Project Foundation and Living Ecosystem**

### Implemented Features (Phase 1)
- Procedural 3D island/meadow terrain (`TerrainGenerator`) with vertex-colored elevation and surrounding water.
- `InstancedMesh` static environment props (trees, rocks, 1,600 grass tufts) and regenerating edible plant organisms.
- Directional sun shadows, hemisphere ambient lighting, exponential fog, and an optional lightweight Day/Night cycle.
- Smooth `OrbitControls` camera (orbit, pan, zoom, ground/bounds clamping, camera reset).
- Three initial organism types:
  - **Plants:** Nutritional food nodes that deplete when grazed and regrow over time.
  - **Herbivores:** Wander, detect and flee nearby predators, seek and graze plants, and manage hunger/energy.
  - **Carnivores:** Patrol, hunt nearby herbivores when hungry, rest when satiated, and manage hunger/energy.
- Fixed-timestep simulation engine decoupled from Three.js rendering, using 2D `SpatialGrid` neighbor queries.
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
