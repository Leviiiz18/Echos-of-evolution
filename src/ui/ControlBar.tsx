import { useState } from 'react';
import { KEEPER_TOOL_COSTS } from '../engine/SimulationEngine';
import type {
  EvolutionReport,
  GeneticsSummary,
  KeeperTool,
  SimSpeed,
  SimStatus,
} from '../types/simulation';
import { EvolutionPanel } from './EvolutionPanel';

interface ControlBarProps {
  status: SimStatus;
  speed: SimSpeed;
  dayNightEnabled: boolean;
  bioEnergy: number;
  maxBioEnergy: number;
  activeTool: KeeperTool;
  isPossessing: boolean;
  genetics: GeneticsSummary;
  evolution: EvolutionReport;
  onSelectTool: (tool: KeeperTool) => void;
  onToggleRun: () => void;
  onResetWorld: () => void;
  onChangeSpeed: (speed: SimSpeed) => void;
  onToggleDayNight: () => void;
  onResetCamera: () => void;
}

const SPEEDS: SimSpeed[] = [1, 2, 4];

const TOOLS: { id: KeeperTool; label: string; hotkey: string }[] = [
  { id: 'observe', label: 'Observe', hotkey: '1' },
  { id: 'plantFood', label: 'Plant', hotkey: '2' },
  { id: 'spawnHerbivore', label: '+Herbivore', hotkey: '3' },
  { id: 'spawnCarnivore', label: '+Carnivore', hotkey: '4' },
  { id: 'ping', label: 'Ping', hotkey: '5' },
];

export function ControlBar({
  status,
  speed,
  dayNightEnabled,
  bioEnergy,
  maxBioEnergy,
  activeTool,
  isPossessing,
  genetics,
  evolution,
  onSelectTool,
  onToggleRun,
  onResetWorld,
  onChangeSpeed,
  onToggleDayNight,
  onResetCamera,
}: ControlBarProps) {
  const [toolsOpen, setToolsOpen] = useState(false);
  const [dnaOpen, setDnaOpen] = useState(false);
  const [evoOpen, setEvoOpen] = useState(false);

  const primaryLabel =
    status === 'running' ? 'Pause' : status === 'paused' ? 'Resume' : 'Start';

  const primaryClass =
    status === 'running' ? 'btn btn-paused' : 'btn btn-primary';

  return (
    <div className="hud-bottom">
      {evoOpen && <EvolutionPanel evolution={evolution} />}

      {dnaOpen && (
        <div className="keeper-dock" style={{ fontSize: '11px', color: '#d0d7de' }}>
          <span>
            Gen Max/Avg:{' '}
            <strong>
              {genetics.maxGeneration} / {genetics.avgGeneration.toFixed(1)}
            </strong>
          </span>
          <span className="dock-sep" />
          <span>
            Births: <strong>{genetics.totalBirths}</strong> · Mutations:{' '}
            <strong>{genetics.totalMutations}</strong>
          </span>
          <span className="dock-sep" />
          <span>
            Herb Avg: <strong>{genetics.avgHerbivoreSpeed.toFixed(1)}</strong> spd ·{' '}
            <strong>{genetics.avgHerbivoreSize.toFixed(2)}x</strong> size ·{' '}
            <strong>{genetics.avgHerbivoreVision.toFixed(0)}</strong> vis
          </span>
          <span className="dock-sep" />
          <span>
            Carn Avg: <strong>{genetics.avgCarnivoreSpeed.toFixed(1)}</strong> spd ·{' '}
            <strong>{genetics.avgCarnivoreSize.toFixed(2)}x</strong> size ·{' '}
            <strong>{genetics.avgCarnivoreVision.toFixed(0)}</strong> vis
          </span>
        </div>
      )}

      {toolsOpen && !isPossessing && (
        <div className="keeper-dock">
          <div className="bio-meter">
            <div className="bar-label-row">
              <span>Bio-Energy</span>
              <span>
                {Math.floor(bioEnergy)}/{maxBioEnergy}
              </span>
            </div>
            <div className="bar-track">
              <div
                className="bar-fill bar-bio"
                style={{
                  width: `${Math.max(0, Math.min(100, (bioEnergy / maxBioEnergy) * 100))}%`,
                }}
              />
            </div>
          </div>

          <div className="dock-sep" />

          {TOOLS.map((t) => {
            const cost = KEEPER_TOOL_COSTS[t.id];
            const affordable = bioEnergy >= cost;
            const isActive = !isPossessing && activeTool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                className={`btn ${isActive ? 'btn-tool-active' : ''}`}
                disabled={cost > 0 && !affordable}
                onClick={() => onSelectTool(t.id)}
              >
                {t.label}
                {cost > 0 ? ` (${cost})` : ''}
              </button>
            );
          })}

          <div className="dock-sep" />

          <button
            type="button"
            className={`btn ${dayNightEnabled ? 'btn-active' : ''}`}
            onClick={onToggleDayNight}
          >
            Day/Night
          </button>

          <button type="button" className="btn" onClick={onResetCamera}>
            Reset Cam
          </button>
        </div>
      )}

      <div className="control-dock">
        <button
          type="button"
          className={primaryClass}
          onClick={onToggleRun}
          data-testid="toggle-run-btn"
        >
          {primaryLabel}
        </button>

        <button
          type="button"
          className="btn"
          onClick={onResetWorld}
          data-testid="reset-btn"
        >
          Reset
        </button>

        <div className="dock-sep" />

        <div className="speed-group">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              className={`btn ${speed === s ? 'btn-active' : ''}`}
              onClick={() => onChangeSpeed(s)}
            >
              {s}x
            </button>
          ))}
        </div>

        <div className="dock-sep" />

        <button
          type="button"
          className={`btn ${dnaOpen ? 'btn-active' : ''}`}
          onClick={() => setDnaOpen((prev) => !prev)}
        >
          DNA
        </button>

        <button
          type="button"
          className={`btn ${evoOpen ? 'btn-active' : ''}`}
          onClick={() => setEvoOpen((prev) => !prev)}
        >
          Evolution
        </button>

        {!isPossessing && (
          <button
            type="button"
            className={`btn ${toolsOpen ? 'btn-active' : ''}`}
            onClick={() => setToolsOpen((prev) => !prev)}
          >
            Tools
          </button>
        )}
      </div>
    </div>
  );
}
