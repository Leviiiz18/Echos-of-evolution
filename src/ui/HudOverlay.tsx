import type { SimStats } from '../types/simulation';

interface HudOverlayProps {
  stats: SimStats;
}

function formatClock(timeOfDay: number): string {
  const totalMinutes = Math.floor(timeOfDay * 24 * 60);
  const hours = Math.floor(totalMinutes / 60) % 24;
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function HudOverlay({ stats }: HudOverlayProps) {
  return (
    <div className="hud-top">
      <div className="hud-card">
        <div className="brand-title">Echoes of Evolution</div>
        <div className="brand-subtitle">
          Phase 1 · Foundation &amp; Living Ecosystem
        </div>
        <div className="meta-row">
          <span className="meta-item">
            Status: <strong>{stats.status.toUpperCase()}</strong>
          </span>
          <span className="meta-item">
            Day <strong>{stats.dayNumber}</strong> ·{' '}
            <strong>{formatClock(stats.timeOfDay)}</strong>
          </span>
          <span className="meta-item">
            Sim Time: <strong>{formatElapsed(stats.elapsedTime)}</strong>
          </span>
          <span className="meta-item">
            FPS: <strong>{stats.fps}</strong>
          </span>
          <span className="meta-item">
            Seed: <strong>{stats.seed}</strong>
          </span>
        </div>
      </div>

      <div className="hud-card stats-card">
        <div className="stats-heading">Ecosystem Population</div>
        <div className="stat-line">
          <span className="stat-label">
            <span className="dot dot-plant" />
            Plants (Ready / Total)
          </span>
          <span className="stat-value">
            {stats.availablePlantCount} / {stats.plantCount}
          </span>
        </div>
        <div className="stat-line">
          <span className="stat-label">
            <span className="dot dot-herbivore" />
            Herbivores
          </span>
          <span className="stat-value">{stats.herbivoreCount}</span>
        </div>
        <div className="stat-line">
          <span className="stat-label">
            <span className="dot dot-carnivore" />
            Carnivores
          </span>
          <span className="stat-value">{stats.carnivoreCount}</span>
        </div>

        <div className="stat-divider" />

        <div className="stats-heading">Observed Events</div>
        <div className="stat-line">
          <span className="stat-label">Plants Grazed</span>
          <span className="stat-value">{stats.totalEatenPlants}</span>
        </div>
        <div className="stat-line">
          <span className="stat-label">Prey Caught</span>
          <span className="stat-value">{stats.totalPreyCaught}</span>
        </div>
        <div className="stat-line">
          <span className="stat-label">Starvations</span>
          <span className="stat-value">{stats.starvedCount}</span>
        </div>
      </div>
    </div>
  );
}
