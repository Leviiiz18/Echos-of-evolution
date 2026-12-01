import type { SimSpeed, SimStatus } from '../types/simulation';

interface ControlBarProps {
  status: SimStatus;
  speed: SimSpeed;
  dayNightEnabled: boolean;
  onToggleRun: () => void;
  onResetSameSeed: () => void;
  onNewWorld: () => void;
  onChangeSpeed: (speed: SimSpeed) => void;
  onToggleDayNight: () => void;
  onResetCamera: () => void;
}

const SPEEDS: SimSpeed[] = [1, 2, 4];

export function ControlBar({
  status,
  speed,
  dayNightEnabled,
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

  return (
    <div className="hud-bottom">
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

      <div className="camera-hint">
        Left Drag: Orbit · Right Drag: Pan · Scroll: Zoom
      </div>
    </div>
  );
}
