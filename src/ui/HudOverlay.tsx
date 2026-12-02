import type { SimStats } from '../types/simulation';
import { BIOME_DEFINITIONS } from '../world/BiomeSystem';

interface HudOverlayProps {
  stats: SimStats;
  onPlayRandom: () => void;
}

function formatClock(timeOfDay: number): string {
  const totalMinutes = Math.floor(timeOfDay * 24 * 60);
  const hours = Math.floor(totalMinutes / 60) % 24;
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function HudOverlay({ stats, onPlayRandom }: HudOverlayProps) {
  const possessed = stats.possessed;
  const hovered = stats.hoveredAnimal;
  const biomeDef = BIOME_DEFINITIONS[stats.biome.id];

  return (
    <div className="hud-top">
      <div className="hud-left-stack">
        <div className="hud-pill-bar">
          <span>
            Day <strong>{stats.dayNumber}</strong> ·{' '}
            <strong>{formatClock(stats.timeOfDay)}</strong>
          </span>
          <span className="pill-sep" />
          <span className="pill-item">
            <span
              className="dot"
              style={{ background: biomeDef.badgeColor }}
            />
            <span>{stats.biome.name}</span>
            <strong>{stats.biome.temperatureC}°C</strong>
          </span>
          <span className="pill-sep" />
          <strong>{stats.weather.label}</strong>
        </div>

        {stats.ecosystemExtinct && (
          <div className="balance-badge balance-badge-warn">
            Species Extinct!
          </div>
        )}
      </div>

      {possessed ? (
        <div className="hud-center-stack">
          <div className="hud-pill-bar possess-strip">
            <span className="pill-item">
              <span
                className="dot"
                style={{ background: possessed.badgeColor }}
              />
              <span className="possess-title">
                {possessed.speciesName} · G{possessed.generation}
              </span>
            </span>
            <span className="pill-sep" />

            <div className="mini-stat" title="Health">
              <span>HP</span>
              <div className="mini-track">
                <div
                  className="bar-fill bar-health"
                  style={{
                    width: `${Math.max(0, Math.min(100, (possessed.health / possessed.maxHealth) * 100))}%`,
                  }}
                />
              </div>
              <strong>{Math.round(possessed.health)}</strong>
            </div>

            <div className="mini-stat" title="Energy">
              <span>EN</span>
              <div className="mini-track">
                <div
                  className="bar-fill bar-energy"
                  style={{
                    width: `${Math.max(0, Math.min(100, (possessed.energy / possessed.maxEnergy) * 100))}%`,
                  }}
                />
              </div>
              <strong>{Math.round(possessed.energy)}</strong>
            </div>

            <div className="mini-stat" title="Hunger">
              <span>HG</span>
              <div className="mini-track">
                <div
                  className="bar-fill bar-hunger"
                  style={{
                    width: `${Math.max(0, Math.min(100, possessed.hunger))}%`,
                  }}
                />
              </div>
              <strong>{Math.round(possessed.hunger)}%</strong>
            </div>

            <span className="pill-sep" />
            <span>
              {possessed.type === 'herbivore' ? 'Eaten' : 'Kills'}:{' '}
              <strong>{possessed.score}</strong>
            </span>
            <span className="pill-sep" />
            <span>
              {possessed.type === 'herbivore' ? 'Dash' : 'Pounce'}:{' '}
              <strong>
                {possessed.dashActive
                  ? 'Active'
                  : possessed.dashCooldown > 0
                    ? `${possessed.dashCooldown.toFixed(1)}s`
                    : 'Ready'}
              </strong>
            </span>

            {!possessed.alive && (
              <>
                <span className="pill-sep" />
                <span style={{ color: '#ff9c8a', fontWeight: 700 }}>Dead!</span>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ padding: '3px 8px', fontSize: '11px' }}
                  disabled={stats.herbivoreCount + stats.carnivoreCount === 0}
                  onClick={onPlayRandom}
                >
                  Respawn
                </button>
              </>
            )}
          </div>

          {possessed.nearbyAnimal && (
            <div className="hud-pill-bar spotted-strip">
              <span>Spotted:</span>
              <span
                className="dot"
                style={{ background: possessed.nearbyAnimal.badgeColor }}
              />
              <strong>{possessed.nearbyAnimal.name}</strong>
              <span>
                · G{possessed.nearbyAnimal.generation} ·{' '}
                {possessed.nearbyAnimal.distance}m
              </span>
            </div>
          )}
        </div>
      ) : (
        hovered && (
          <div className="hud-pill-bar spotted-strip">
            <span
              className="dot"
              style={{ background: hovered.badgeColor }}
            />
            <strong>{hovered.name}</strong>
            <span>
              ({hovered.type === 'herbivore' ? 'Herbivore' : 'Carnivore'}) · G
              {hovered.generation} · HP {Math.round(hovered.health)}/
              {hovered.maxHealth}
            </span>
          </div>
        )
      )}

      <div className="hud-pill-bar pop-strip">
        <span className="pill-item" title="Available Plants">
          <span className="dot dot-plant" />
          <strong>{stats.availablePlantCount}</strong>
        </span>
        <span className="pill-sep" />
        <span className="pill-item" title="Herbivores">
          <span className="dot dot-herbivore" />
          <strong>{stats.herbivoreCount}</strong>
        </span>
        <span className="pill-sep" />
        <span className="pill-item" title="Carnivores">
          <span className="dot dot-carnivore" />
          <strong>{stats.carnivoreCount}</strong>
        </span>
        <span className="pill-sep" />
        <span className="pill-item" title="Highest Generation">
          <span>Gen</span>
          <strong>{stats.genetics.maxGeneration}</strong>
        </span>
      </div>
    </div>
  );
}
