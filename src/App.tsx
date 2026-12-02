import { useEffect, useRef, useState } from 'react';
import { SimulationEngine } from './engine/SimulationEngine';
import { SceneManager } from './rendering/SceneManager';
import type { KeeperTool, SimSpeed, SimStats } from './types/simulation';
import { ControlBar } from './ui/ControlBar';
import { HudOverlay } from './ui/HudOverlay';
import { BIOME_DEFINITIONS } from './world/BiomeSystem';
import './ui/hud.css';

export function App() {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SimulationEngine | null>(null);
  const sceneRef = useRef<SceneManager | null>(null);

  if (
    !engineRef.current ||
    (engineRef.current.herbivores[0] &&
      !engineRef.current.herbivores[0].speciesName)
  ) {
    engineRef.current = new SimulationEngine();
  }

  const [stats, setStats] = useState<SimStats>(() =>
    engineRef.current!.getStats(60)
  );
  const [modeSelected, setModeSelected] = useState(false);

  useEffect(() => {
    const container = viewportRef.current;
    const engine = engineRef.current;
    if (!container || !engine) return;

    const scene = new SceneManager(container, engine, () => {
      setStats(engine.getStats(scene.getFps()));
    });
    sceneRef.current = scene;
    setStats(engine.getStats(scene.getFps()));

    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, [engineRef.current]);

  const syncStatsNow = () => {
    const engine = engineRef.current;
    const scene = sceneRef.current;
    if (!engine) return;
    setStats(engine.getStats(scene ? scene.getFps() : 60));
  };

  const handleStartObserver = () => {
    engineRef.current?.releasePossession();
    engineRef.current?.start();
    setModeSelected(true);
    syncStatsNow();
  };

  const handleStartAnimal = () => {
    engineRef.current?.possessRandom();
    setModeSelected(true);
    syncStatsNow();
  };

  const handleToggleRun = () => {
    engineRef.current?.toggleRun();
    syncStatsNow();
  };

  const handleResetWorld = () => {
    engineRef.current?.reset(undefined, false);
    sceneRef.current?.resetCamera();
    setModeSelected(false);
    syncStatsNow();
  };

  const handleChangeSpeed = (speed: SimSpeed) => {
    engineRef.current?.setSpeed(speed);
    syncStatsNow();
  };

  const handleToggleDayNight = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setDayNightEnabled(!engine.dayNight.enabled);
    syncStatsNow();
  };

  const handleResetCamera = () => {
    engineRef.current?.releasePossession();
    sceneRef.current?.resetCamera();
    syncStatsNow();
  };

  const handleSelectTool = (tool: KeeperTool) => {
    engineRef.current?.setActiveTool(tool);
    syncStatsNow();
  };

  const handleReincarnate = () => {
    engineRef.current?.reincarnateLegacyOrRandom();
    syncStatsNow();
  };

  const biomeDef = BIOME_DEFINITIONS[stats.biome.id];

  return (
    <div className="app-root">
      <div ref={viewportRef} className="viewport-canvas" />

      {!modeSelected ? (
        <div className="start-backdrop">
          <div className="start-modal">
            <div className="start-title">Echoes of Evolution</div>
            <div className="start-subtitle">
              Choose how you want to enter this world
            </div>

            <div className="start-world-pill">
              <span
                className="dot"
                style={{ background: biomeDef.badgeColor }}
              />
              <span>
                {stats.biome.name} ({stats.biome.temperatureC}°C)
              </span>
              <span>·</span>
              <strong>{stats.weather.label}</strong>
            </div>

            <div className="start-actions">
              <button
                type="button"
                className="start-choice-btn"
                onClick={handleStartObserver}
              >
                <span className="start-choice-title">Play as Observer</span>
                <span className="start-choice-desc">
                  Roam the endless world, watch herds &amp; use Keeper tools
                </span>
              </button>

              <button
                type="button"
                className="start-choice-btn start-choice-primary"
                onClick={handleStartAnimal}
              >
                <span className="start-choice-title">Play as Animal</span>
                <span className="start-choice-desc">
                  Spawn randomly as a Herbivore or Carnivore and survive
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="hud-layer">
          <HudOverlay
            stats={stats}
            onReincarnate={handleReincarnate}
            onNewWorld={handleResetWorld}
          />
          <ControlBar
            status={stats.status}
            speed={stats.speed}
            dayNightEnabled={stats.enableDayNight}
            bioEnergy={stats.bioEnergy}
            maxBioEnergy={stats.maxBioEnergy}
            activeTool={stats.activeTool}
            isPossessing={Boolean(stats.possessed)}
            genetics={stats.genetics}
            evolution={stats.evolution}
            onSelectTool={handleSelectTool}
            onToggleRun={handleToggleRun}
            onResetWorld={handleResetWorld}
            onChangeSpeed={handleChangeSpeed}
            onToggleDayNight={handleToggleDayNight}
            onResetCamera={handleResetCamera}
          />
        </div>
      )}
    </div>
  );
}

export default App;
