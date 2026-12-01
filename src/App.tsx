import { useEffect, useRef, useState } from 'react';
import { SimulationEngine } from './engine/SimulationEngine';
import { SceneManager } from './rendering/SceneManager';
import type { KeeperTool, SimSpeed, SimStats } from './types/simulation';
import { ControlBar } from './ui/ControlBar';
import { HudOverlay } from './ui/HudOverlay';
import './ui/hud.css';

export function App() {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SimulationEngine | null>(null);
  const sceneRef = useRef<SceneManager | null>(null);

  if (!engineRef.current) {
    engineRef.current = new SimulationEngine();
  }

  const [stats, setStats] = useState<SimStats>(() =>
    engineRef.current!.getStats(60)
  );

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
  }, []);

  const syncStatsNow = () => {
    const engine = engineRef.current;
    const scene = sceneRef.current;
    if (!engine) return;
    setStats(engine.getStats(scene ? scene.getFps() : 60));
  };

  const handleToggleRun = () => {
    engineRef.current?.toggleRun();
    syncStatsNow();
  };

  const handleResetSameSeed = () => {
    engineRef.current?.reset(undefined, false);
    syncStatsNow();
  };

  const handleNewWorld = () => {
    const randomSeed = Math.floor(1000 + Math.random() * 900000);
    engineRef.current?.reset(randomSeed, false);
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

  const handlePlayRandom = () => {
    engineRef.current?.possessRandom();
    syncStatsNow();
  };

  const handleExitPossession = () => {
    engineRef.current?.releasePossession();
    syncStatsNow();
  };

  return (
    <div className="app-root">
      <div ref={viewportRef} className="viewport-canvas" />
      <div className="hud-layer">
        <HudOverlay
          stats={stats}
          onPlayRandom={handlePlayRandom}
          onExitPossession={handleExitPossession}
        />
        <ControlBar
          status={stats.status}
          speed={stats.speed}
          dayNightEnabled={stats.enableDayNight}
          bioEnergy={stats.bioEnergy}
          maxBioEnergy={stats.maxBioEnergy}
          activeTool={stats.activeTool}
          isPossessing={Boolean(stats.possessed)}
          onSelectTool={handleSelectTool}
          onToggleRun={handleToggleRun}
          onResetSameSeed={handleResetSameSeed}
          onNewWorld={handleNewWorld}
          onChangeSpeed={handleChangeSpeed}
          onToggleDayNight={handleToggleDayNight}
          onResetCamera={handleResetCamera}
        />
      </div>
    </div>
  );
}

export default App;
