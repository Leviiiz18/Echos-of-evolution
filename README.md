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
- **Hybrid Playable Modes (Phase 1 Interactive Layer):**
  - **3rd-Person Creature Possession:** Click **Play Random Creature** to be randomly assigned a living Herbivore or Carnivore, control it with `WASD`/Arrow keys + `Shift` sprint, graze plants or hunt prey, and survive with a smooth 3rd-person follow camera (`Esc` to exit).
  - **Ecosystem Keeper Tools:** Use regenerating **Bio-Energy** (`[2]` Plant Bush, `[3]` +Herbivore, `[4]` +Carnivore, `[5]` Lure Ping) by clicking anywhere on the 3D terrain, and track your **Ecosystem Balance** survival timer.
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
