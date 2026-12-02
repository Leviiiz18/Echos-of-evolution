import type { SimStats } from '../types/simulation';
import { BIOME_DEFINITIONS } from '../world/BiomeSystem';

interface HudOverlayProps {
  stats: SimStats;
  onPlayRandom: () => void;
  onExitPossession: () => void;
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

const ESCAPE_LABELS: Record<string, string> = {
  swift_dash: 'Swift Dash',
  zigzag_sprint: 'Zig-Zag Sprint',
  gallop_boost: 'Gallop Boost',
  evasive_veer: 'Evasive Veer',
};

export function HudOverlay({
  stats,
  onPlayRandom,
  onExitPossession,
}: HudOverlayProps) {
  const possessed = stats.possessed;
  const biomeDef = BIOME_DEFINITIONS[stats.biome.id];

  return (
    <div className="hud-top">
      <div className="hud-card">
        <div className="brand-title">Echoes of Evolution</div>
        <div className="brand-subtitle">
          Phase 1 · Open-World Biomes, Weather &amp; Hybrid Play
        </div>
        <div className="meta-row">
          <span className="meta-item">
            Status: <strong>{stats.status.toUpperCase()}</strong>
          </span>
          <span className="meta-item">
            Day <strong>{stats.dayNumber}</strong> ·{' '}
            <strong>{formatClock(stats.timeOfDay)}</strong> ({stats.dayPhase})
          </span>
          <span className="meta-item">
            Sim: <strong>{formatElapsed(stats.elapsedTime)}</strong>
          </span>
          <span className="meta-item">
            FPS: <strong>{stats.fps}</strong>
          </span>
          <span className="meta-item">
            Seed: <strong>{stats.seed}</strong>
          </span>
        </div>

        <div className="climate-row">
          <span className="climate-pill">
            <span
              className="dot"
              style={{ background: biomeDef.badgeColor }}
            />
            <span>{stats.biome.name}</span>
            <strong>{stats.biome.temperatureC}°C</strong>
          </span>
          <span className="climate-pill">
            <span>Weather:</span>
            <strong>{stats.weather.label}</strong>
          </span>
        </div>

        <div
          className={`balance-badge ${stats.ecosystemExtinct ? 'balance-badge-warn' : ''}`}
        >
          {stats.ecosystemExtinct
            ? `Species Extinct! Balance Survived: ${formatElapsed(stats.ecosystemAliveSeconds)}`
            : `Ecosystem Balance: ${formatElapsed(stats.ecosystemAliveSeconds)}`}
        </div>
      </div>

      {possessed && (
        <div className="hud-card possess-card">
          <div className="possess-header">
            <span className="possess-title">
              Playing as{' '}
              {possessed.type === 'herbivore' ? 'Herbivore' : 'Carnivore'}
            </span>
            <button
              type="button"
              className="btn"
              style={{ padding: '3px 8px', fontSize: '11px' }}
              onClick={onExitPossession}
            >
              Exit (Esc)
            </button>
          </div>

          <div className="bar-wrap">
            <div className="bar-label-row">
              <span>
                Health{possessed.injured ? ' (Injured — Limping)' : ''}
              </span>
              <span>
                {Math.round(possessed.health)} / {possessed.maxHealth}
              </span>
            </div>
            <div className="bar-track">
              <div
                className="bar-fill bar-health"
                style={{
                  width: `${Math.max(0, Math.min(100, (possessed.health / possessed.maxHealth) * 100))}%`,
                }}
              />
            </div>
          </div>

          <div className="bar-wrap">
            <div className="bar-label-row">
              <span>Energy</span>
              <span>
                {Math.round(possessed.energy)} / {possessed.maxEnergy}
              </span>
            </div>
            <div className="bar-track">
              <div
                className="bar-fill bar-energy"
                style={{
                  width: `${Math.max(0, Math.min(100, (possessed.energy / possessed.maxEnergy) * 100))}%`,
                }}
              />
            </div>
          </div>

          <div className="bar-wrap">
            <div className="bar-label-row">
              <span>Hunger</span>
              <span>{Math.round(possessed.hunger)}%</span>
            </div>
            <div className="bar-track">
              <div
                className="bar-fill bar-hunger"
                style={{
                  width: `${Math.max(0, Math.min(100, possessed.hunger))}%`,
                }}
              />
            </div>
          </div>

          <div className="stat-line" style={{ fontSize: '12px', marginTop: '4px' }}>
            <span className="stat-label">
              {possessed.type === 'herbivore' ? 'Plants Grazed' : 'Prey Caught'}
            </span>
            <span className="stat-value">{possessed.score}</span>
          </div>

          <div className="stat-line" style={{ fontSize: '12px' }}>
            <span className="stat-label">
              {possessed.type === 'herbivore'
                ? `Dash (${ESCAPE_LABELS[possessed.escapeStyle] ?? 'Swift Dash'})`
                : 'Pounce Jump [Space]'}
            </span>
            <span className="stat-value">
              {possessed.dashActive
                ? 'Active!'
                : possessed.dashCooldown > 0
                  ? `${possessed.dashCooldown.toFixed(1)}s`
                  : 'Ready'}
            </span>
          </div>

          {!possessed.alive && (
            <div className="possess-dead">
              <span>Perished!</span>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ padding: '4px 8px', fontSize: '11px' }}
                  disabled={stats.herbivoreCount + stats.carnivoreCount === 0}
                  onClick={onPlayRandom}
                >
                  Respawn Random
                </button>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '4px 8px', fontSize: '11px' }}
                  onClick={onExitPossession}
                >
                  Keeper
                </button>
              </div>
            </div>
          )}
        </div>
      )}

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

        <div className="stat-divider" />

        <div className="stats-heading">Creature Survival Mode</div>
        <div className="quick-play-row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={stats.herbivoreCount + stats.carnivoreCount === 0}
            onClick={onPlayRandom}
          >
            Play Random Creature
          </button>
        </div>
      </div>
    </div>
  );
}
