import { KEEPER_TOOL_COSTS } from '../engine/SimulationEngine';
import type { KeeperTool, SimSpeed, SimStatus } from '../types/simulation';

interface ControlBarProps {
  status: SimStatus;
  speed: SimSpeed;
  dayNightEnabled: boolean;
  bioEnergy: number;
  maxBioEnergy: number;
  activeTool: KeeperTool;
  isPossessing: boolean;
  onSelectTool: (tool: KeeperTool) => void;
  onToggleRun: () => void;
  onResetSameSeed: () => void;
  onNewWorld: () => void;
  onChangeSpeed: (speed: SimSpeed) => void;
  onToggleDayNight: () => void;
  onResetCamera: () => void;
}

const SPEEDS: SimSpeed[] = [1, 2, 4];

const TOOLS: { id: KeeperTool; label: string; hotkey: string }[] = [
  { id: 'observe', label: 'Observe', hotkey: '1' },
  { id: 'plantFood', label: 'Plant Bush', hotkey: '2' },
  { id: 'spawnHerbivore', label: '+Herbivore', hotkey: '3' },
  { id: 'spawnCarnivore', label: '+Carnivore', hotkey: '4' },
  { id: 'ping', label: 'Lure Ping', hotkey: '5' },
];

export function ControlBar({
  status,
  speed,
  dayNightEnabled,
  bioEnergy,
  maxBioEnergy,
  activeTool,
  isPossessing,
  onSelectTool,
  onToggleRun,
  onResetSameSeed,
  onNewWorld,
  onChangeSpeed,
  onToggleDayNight,
  onResetCamera,
}: ControlBarProps) {
  const primaryLabel =
    status === 'running' ? 'Pause' : status === 'paused' ? 'Resume' : 'Start';

  const primaryClass =
    status === 'running' ? 'btn btn-paused' : 'btn btn-primary';

  const hintText = isPossessing
    ? 'WASD / Arrows: Move · Shift: Sprint · Space: Pounce / Swift Dash · Drag: Look · Esc: Keeper'
    : activeTool === 'observe'
      ? 'Click Play Random Creature to spawn into life · [2-5] Keeper Tools · Drag: Orbit · Right-Drag: Pan'
      : 'Click anywhere on terrain to use tool · [1] or Esc to return to Observe';

  return (
    <div className="hud-bottom">
      <div className="keeper-dock">
        <div className="bio-meter">
          <div className="bar-label-row">
            <span>Bio-Energy</span>
            <span>
              {Math.floor(bioEnergy)} / {maxBioEnergy}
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
              title={`Hotkey [${t.hotkey}]`}
            >
              [{t.hotkey}] {t.label}
              {cost > 0 ? ` (${cost})` : ''}
            </button>
          );
        })}
      </div>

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
          onClick={onResetSameSeed}
          data-testid="reset-btn"
        >
          Reset
        </button>

        <button
          type="button"
          className="btn"
          onClick={onNewWorld}
          data-testid="new-world-btn"
        >
          New Seed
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
          className={`btn ${dayNightEnabled ? 'btn-active' : ''}`}
          onClick={onToggleDayNight}
        >
          Day/Night: {dayNightEnabled ? 'On' : 'Off'}
        </button>

        <button type="button" className="btn" onClick={onResetCamera}>
          Reset Camera
        </button>
      </div>

      <div className="camera-hint">{hintText}</div>
    </div>
  );
}
