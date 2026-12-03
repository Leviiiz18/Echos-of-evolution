import { useEffect, useState } from 'react';
import type { SimStats } from '../types/simulation';
import { BIOME_DEFINITIONS } from '../world/BiomeSystem';

interface HudOverlayProps {
  stats: SimStats;
  onReincarnate: () => void;
  onNewWorld: () => void;
}

function formatClock(timeOfDay: number): string {
  const totalMinutes = Math.floor(timeOfDay * 24 * 60);
  const hours = Math.floor(totalMinutes / 60) % 24;
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function HudOverlay({
  stats,
  onReincarnate,
  onNewWorld,
}: HudOverlayProps) {
  const possessed = stats.possessed;
  const hovered = stats.hoveredAnimal;
  const biomeDef = BIOME_DEFINITIONS[stats.biome.id];

  const [recapDismissedId, setRecapDismissedId] = useState<number | null>(null);

  useEffect(() => {
    if (possessed && possessed.alive && recapDismissedId !== null) {
      setRecapDismissedId(null);
    }
  }, [possessed, recapDismissedId]);

  const showRecap =
    Boolean(possessed && !possessed.alive && recapDismissedId !== possessed.id);

  return (
    <>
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
                  style={{ background: possessed.badgeColor || '#58e6ff' }}
                />
                <span className="possess-title">
                  {possessed.speciesName ||
                    (possessed.type === 'herbivore'
                      ? 'Herbivore'
                      : 'Carnivore')}{' '}
                  <span
                    style={{
                      color: possessed.sex === 'male' ? '#67c8ff' : '#ff9ad2',
                      fontWeight: 800,
                    }}
                  >
                    {possessed.sex === 'male' ? '♂' : '♀'}
                  </span>{' '}
                  · G{possessed.generation}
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

              <div className="mini-stat" title="Thirst">
                <span>TH</span>
                <div className="mini-track">
                  <div
                    className="bar-fill bar-energy"
                    style={{
                      width: `${Math.max(0, Math.min(100, possessed.thirst))}%`,
                      background: '#38bdf8',
                    }}
                  />
                </div>
                <strong>{Math.round(possessed.thirst)}%</strong>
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

              {possessed.alive && possessed.camouflaged && (
                <>
                  <span className="pill-sep" />
                  <span style={{ color: '#9be9a8', fontWeight: 700 }}>
                    Camouflaged
                  </span>
                </>
              )}

              {possessed.alive && possessed.sleeping && (
                <>
                  <span className="pill-sep" />
                  <span style={{ color: '#8ecae6', fontWeight: 700 }}>
                    Sleeping (+HP)
                  </span>
                </>
              )}

              {possessed.alive && possessed.drinking && (
                <>
                  <span className="pill-sep" />
                  <span style={{ color: '#38bdf8', fontWeight: 700 }}>
                    Drinking
                  </span>
                </>
              )}

              {possessed.alive && possessed.courtshipActive && (
                <>
                  <span className="pill-sep" />
                  <span style={{ color: '#ff9ad2', fontWeight: 700 }}>
                    ♥ {possessed.courtshipLabel}
                  </span>
                </>
              )}

              {possessed.alive && possessed.pregnantPct > 0 && (
                <>
                  <span className="pill-sep" />
                  <span style={{ color: '#ffb3d9', fontWeight: 700 }}>
                    Pregnant {possessed.pregnantPct}%
                  </span>
                </>
              )}

              {possessed.alive && possessed.partnerPregnantPct > 0 && (
                <>
                  <span className="pill-sep" />
                  <span style={{ color: '#ffb3d9', fontWeight: 700 }}>
                    Partner Pregnant {possessed.partnerPregnantPct}%
                  </span>
                </>
              )}

              {possessed.alive && (
                <>
                  <span className="pill-sep" />
                  <span style={{ color: '#9fb3c8', fontSize: '11px' }}>
                    {possessed.locomotion === 'bird'
                      ? '[Space/R] Ascend · [C] Descend · [N/B] Nest · [E] Court · [M] Mate'
                      : `[E] Court${possessed.mateAttracted ? ' · [M] Mate ♥' : ''} · [B] Shelter · [F] Drink`}
                    {possessed.locomotion !== 'bird' &&
                      possessed.type === 'carnivore' &&
                      (possessed.carryingKill
                        ? possessed.hasFamilyNearby
                          ? ' · [G] Feed Family · [F] Eat'
                          : ' · [G] Drop Kill · [F] Eat'
                        : possessed.nearCarcass
                          ? ' · [F] Eat Kill · [G] Carry'
                          : '')}
                  </span>
                </>
              )}

              {!possessed.alive && (
                <>
                  <span className="pill-sep" />
                  <span style={{ color: '#ff9c8a', fontWeight: 700 }}>
                    Ghost Mode
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: '3px 8px', fontSize: '11px' }}
                    disabled={stats.herbivoreCount + stats.carnivoreCount === 0}
                    onClick={onReincarnate}
                  >
                    {possessed.livingOffspringCount > 0
                      ? 'Play Offspring'
                      : 'Reincarnate'}
                  </button>
                </>
              )}
            </div>

            {stats.recentBirth && (
              <div
                className="hud-pill-bar spotted-strip"
                style={{
                  borderColor: stats.recentBirth.isPlayerOffspring
                    ? '#ff9ad2'
                    : stats.recentBirth.badgeColor,
                  background: stats.recentBirth.isPlayerOffspring
                    ? 'rgba(56, 20, 44, 0.88)'
                    : undefined,
                }}
              >
                <span style={{ color: '#ff9ad2', fontWeight: 700 }}>
                  {stats.recentBirth.isPlayerOffspring
                    ? 'Newborn Offspring!'
                    : 'Newborn:'}
                </span>
                <span
                  className="dot"
                  style={{ background: stats.recentBirth.badgeColor }}
                />
                <strong>
                  {stats.recentBirth.speciesName}{' '}
                  <span
                    style={{
                      color:
                        stats.recentBirth.sex === 'male'
                          ? '#67c8ff'
                          : '#ff9ad2',
                    }}
                  >
                    {stats.recentBirth.sex === 'male' ? '♂' : '♀'}
                  </span>
                </strong>
                <span>· G{stats.recentBirth.generation}</span>
              </div>
            )}

            {possessed.alive && possessed.nearbyAnimal && (
              <div className="hud-pill-bar spotted-strip">
                <span>
                  {possessed.locomotion === 'bird' && possessed.nearbyAnimal.exposed
                    ? 'Aerial Sight:'
                    : 'Spotted:'}
                </span>
                <span
                  className="dot"
                  style={{ background: possessed.nearbyAnimal.badgeColor }}
                />
                <strong>
                  {possessed.nearbyAnimal.name}{' '}
                  <span
                    style={{
                      color:
                        possessed.nearbyAnimal.sex === 'male'
                          ? '#67c8ff'
                          : '#ff9ad2',
                    }}
                  >
                    {possessed.nearbyAnimal.sex === 'male' ? '♂' : '♀'}
                  </span>
                </strong>
                <span>
                  · G{possessed.nearbyAnimal.generation} ·{' '}
                  {possessed.nearbyAnimal.distance}m
                </span>
                {possessed.locomotion === 'bird' &&
                  possessed.nearbyAnimal.exposed && (
                    <>
                      <span className="pill-sep" />
                      <span style={{ color: '#fbbf24', fontWeight: 700 }}>
                        OUT · Exposed! [C] Stoop Dive
                      </span>
                    </>
                  )}
                {possessed.nearbyAnimal.canMateWith && (
                  <>
                    <span className="pill-sep" />
                    <span
                      style={{
                        color: possessed.nearbyAnimal.readyToMate
                          ? '#7ef7b0'
                          : '#ff9ad2',
                        fontWeight: 700,
                      }}
                    >
                      {possessed.nearbyAnimal.readyToMate
                        ? '♥ Scent Bonded! Press [M] to Mate (100%)'
                        : `♥ [E] ${possessed.courtshipLabel} (${possessed.nearbyAnimal.attraction}%)`}
                    </span>
                  </>
                )}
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
              <strong>
                {hovered.name}{' '}
                <span
                  style={{
                    color: hovered.sex === 'male' ? '#67c8ff' : '#ff9ad2',
                  }}
                >
                  {hovered.sex === 'male' ? '♂' : '♀'}
                </span>
              </strong>
              <span>
                ({hovered.type === 'herbivore' ? 'Herbivore' : 'Carnivore'}) · G
                {hovered.generation} · HP {Math.round(hovered.health)}/
                {hovered.maxHealth} · 🧠 {hovered.brainDecision}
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

      {showRecap && possessed && (
        <div className="death-recap-wrap">
          <div className="hud-card death-recap-card">
            <div className="death-recap-title">Life Ended</div>
            <div className="death-recap-sub">
              <span
                className="dot"
                style={{ background: possessed.badgeColor || '#58e6ff' }}
              />
              <strong>
                {possessed.speciesName ||
                  (possessed.type === 'herbivore' ? 'Herbivore' : 'Carnivore')}
              </strong>
              <span>· Gen {possessed.generation}</span>
            </div>

            <div className="death-recap-grid">
              <div>
                <span>Cause</span>
                <strong>{possessed.deathCause ?? 'Perished'}</strong>
              </div>
              <div>
                <span>Survived</span>
                <strong>{Math.round(possessed.age)}s</strong>
              </div>
              <div>
                <span>{possessed.type === 'herbivore' ? 'Grazed' : 'Kills'}</span>
                <strong>{possessed.score}</strong>
              </div>
              <div>
                <span>Offspring</span>
                <strong>
                  {possessed.offspringCount} ({possessed.livingOffspringCount}{' '}
                  alive)
                </strong>
              </div>
            </div>

            <div className="death-recap-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={stats.herbivoreCount + stats.carnivoreCount === 0}
                onClick={onReincarnate}
              >
                {possessed.livingOffspringCount > 0
                  ? 'Continue as Offspring'
                  : 'Reincarnate Random'}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => setRecapDismissedId(possessed.id)}
              >
                Spectate (WASD)
              </button>
              <button type="button" className="btn" onClick={onNewWorld}>
                New World
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
