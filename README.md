# Echoes of Evolution

A browser-based 3D artificial-life ecosystem simulation and survival game built with **Three.js**, **React**, **TypeScript**, and **Vite**.

## Current Phase
**Phase 2 — Genetic System and Reproduction**

---

## Implemented Features (Phases 1 & 2)

### Endless Open World, Biomes & Atmosphere
- **Endless Procedural Terrain (`TerrainGenerator`, `TerrainMesh`):** Streams a `9×9` grid of `64×64` terrain chunks (`576×576` visible units around the camera) with seamless analytical normals across **8 IRL Biomes** (*Arctic Tundra, Boreal Taiga, Alpine Peaks, Temperate Meadow, Temperate Forest, Tropical Rainforest, Savanna, Arid Desert*).
- **Automatic Per-Session Random Seeds:** Every new session and **Reset** automatically rolls a fresh random world seed with different terrain relief, starting biome, climate-appropriate weather, and time of day.
- **Sky, Sunshine, Clouds & Birds (`SkyRenderer`, `BirdFlockRenderer`):** Gradient atmospheric scattering sky dome with solar aureole, orbiting sun and moon discs, wind-drifting 3D cloud clusters, and `32` soaring/flapping birds across 5 flocks.
- **Dynamic Weather & Wind Physics (`WeatherSystem`, `WeatherRenderer`, `WindShader`):** Biome-valid weather (*Clear, Overcast, Mist & Fog, Rain, Thunderstorm, Snowfall, Blizzard, Sandstorm*) driving 3D precipitation particles and GPU vertex-shader wind sway on grass, trees, and berry bushes.
- **5-Minute Day/Night Cycle (`DayNightCycle`, `LightingManager`):** Smooth lighting, camera-following shadows, and night starfield.

### Gameplay Modes & Controls
- **Pre-Game Mode Selector:** Choose **Play as Observer** or **Play as Animal** before entering the world:
  - **Observer Mode:** Fly freely across biomes with `WASD` / Arrow keys (`Shift` fast glide) or mouse `OrbitControls`, inspect animals on hover, and open **Tools** (`Plant`, `+Herbivore`, `+Carnivore`, `Ping`, `Day/Night`, `Reset Cam`).
  - **Play as Animal (Random Assignment):** Fate assigns you a random living creature (`WASD` move, `Shift` sprint, `Space` Dash/Pounce). Breed with eligible mates to raise offspring.
  - **After Death (Legacy, Recap & Ghost Spectate):** View your **Life Ended** recap (*Cause of Death, Time Survived, Grazed/Kills, Offspring*), fly freely in **Ghost Mode (`WASD`)**, and **Continue as Offspring** (inheriting your evolved DNA into `G2 → G3 → ...`) or **Reincarnate Random**.
- **Compact HUD & Combat Visibility:** Slim edge HUD strips, floating 3D encounter/hover nameplates, and **combat-only** 3D health bars that appear only during active hunting or fights.

### Genetics & Reproduction (Phase 2)
- **Heritable DNA (`Genome`):** Encodes `speedGene`, `sizeGene`, `visionGene`, `efficiencyGene`, `reproDriveGene`, `coatHueShift`, and `escapeStyle` with realistic metabolic trade-offs.
- **Sexual Crossover & Mutations (`ReproductionSystem`):** Mature, well-fed adults seek mates, invest `28%` energy, and spawn offspring with mixed parent DNA and bounded random mutations (`30%` per gene, `5%` escape style).
- **Juvenile Growth & Live Telemetry:** Babies spawn at `0.58×` scale and grow to `1.0×` adult size; click **DNA** in the bottom bar for live generation, birth, mutation, and average trait readouts.

---

## Animal & Organism Types in the Game

### Herbivores *(Grazers · 4 Distinct Named & Colored Kinds)*
| Name | Color Palette | Trait Specialty | Escape Styles |
| :--- | :--- | :--- | :--- |
| **Meadow Gazelle** | Golden Amber / Cream | `+7%` speed, `+4%` vision | `swift_dash`, `zigzag_sprint`, `gallop_boost`, `evasive_veer` |
| **Moss Tapir** | Emerald Sage / Mint | `+9%` metabolic efficiency, `+6%` size | Same 4 heritable styles |
| **Frost Elk** | Ice Ivory / Slate-Blue | `+12%` size & stamina | Same 4 heritable styles |
| **Sand Oryx** | Terracotta Coral / Ivory | `+10%` vision, `+4%` speed | Same 4 heritable styles |

### Carnivores *(Predators · 4 Distinct Named & Colored Kinds)*
Can hunt **Herbivores** and **rival Carnivores** (different species or rival pack) with pack flanking, pounce jumps, and multi-bite combat:
| Name | Color Palette | Trait Specialty | Hunting Style |
| :--- | :--- | :--- | :--- |
| **Crimson Wolf** | Deep Crimson / Charcoal | Balanced pack hunter (`+2%` speed/size/vision) | Pack hunting in open/wooded biomes; solitary in rainforest/desert |
| **Shadow Panther** | Midnight Indigo / Obsidian | `+8%` speed, `+6%` vision | Pack or solitary ambush predator |
| **Amber Jackal** | Burnt Gold / Russet | `+10%` vision, `+6%` efficiency, `+4%` speed | Keen tracker |
| **Frost Lynx** | Arctic Steel-Blue / Slate | `+10%` size & stamina, `+5%` efficiency | Hardy cold-climate predator |

### Other Organisms & Wildlife
- **Edible Berry Bushes *(Plants)*:** `420` initial producers (`MAX_PLANTS_CAPACITY = 800`), biome-colored foliage, shrink when grazed and regrow faster in rain.
- **Soaring Bird Flocks *(Ambient Sky Wildlife)*:** `32` 3D birds across 5 flocks with wing-flapping, gliding, turn banking, and wind drift.

---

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
