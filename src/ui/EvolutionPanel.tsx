import { useState } from 'react';
import type { EvolutionReport } from '../types/simulation';

interface EvolutionPanelProps {
  evolution: EvolutionReport;
}

type EvoTab = 'adaptation' | 'brains' | 'traits' | 'species' | 'extinctions';

function fmtPctDelta(curr: number, base: number): string {
  if (base <= 0) return '0.0%';
  const pct = ((curr - base) / base) * 100;
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}

function fmtSigned(val: number): string {
  const sign = val >= 0 ? '+' : '';
  return `${sign}${val.toFixed(1)}%`;
}

export function EvolutionPanel({ evolution }: EvolutionPanelProps) {
  const [tab, setTab] = useState<EvoTab>('adaptation');

  const base = evolution.baselineGen;
  const latest = evolution.latestGen;
  const dist = evolution.traitDistribution;
  const totalSpeed = dist.speedLow + dist.speedMid + dist.speedHigh || 1;
  const totalSize = dist.sizeSmall + dist.sizeMid + dist.sizeLarge || 1;
  const totalEff = dist.effLow + dist.effMid + dist.effHigh || 1;

  return (
    <div className="evo-panel">
      <div className="evo-header">
        <span className="evo-title">Natural Selection &amp; Evolution</span>
        <div className="evo-tabs">
          {(
            [
              ['adaptation', 'Adaptation'],
              ['brains', 'Brains'],
              ['traits', 'Traits'],
              ['species', 'Species'],
              ['extinctions', `Extinct (${evolution.extinctions.length})`],
            ] as [EvoTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`evo-tab ${tab === id ? 'evo-tab-active' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'adaptation' && (
        <div className="evo-body">
          <div className="evo-pressure-pill">{evolution.environmentalPressure}</div>
          <div className="evo-metrics-row">
            <div>
              <span>Diversity</span>
              <strong>{Math.round(evolution.geneticDiversity * 100)}%</strong>
            </div>
            <div>
              <span>Avg Fitness</span>
              <strong>{evolution.avgFitness.toFixed(1)}</strong>
            </div>
            <div>
              <span>Active Species</span>
              <strong>{evolution.activeSpeciesCount} / 8</strong>
            </div>
            <div>
              <span>Lineages</span>
              <strong>{evolution.activeLineageCount}</strong>
            </div>
          </div>

          {base && latest && (
            <div className="evo-compare-box">
              <div className="evo-subhead">
                Generation Drift (G{base.generation} → G{latest.generation})
              </div>
              <div className="evo-compare-grid">
                <span>
                  Speed:{' '}
                  <strong>
                    {fmtPctDelta(latest.avgSpeedGene, base.avgSpeedGene)}
                  </strong>
                </span>
                <span>
                  Size:{' '}
                  <strong>
                    {fmtPctDelta(latest.avgSizeGene, base.avgSizeGene)}
                  </strong>
                </span>
                <span>
                  Vision:{' '}
                  <strong>
                    {fmtPctDelta(latest.avgVisionGene, base.avgVisionGene)}
                  </strong>
                </span>
                <span>
                  Efficiency:{' '}
                  <strong>
                    {fmtPctDelta(
                      latest.avgEfficiencyGene,
                      base.avgEfficiencyGene
                    )}
                  </strong>
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'brains' && (
        <div className="evo-body evo-scroll">
          <div className="evo-pressure-pill">
            Neural Net: 8 Sensory Inputs → 6 Hidden (tanh) → 4 Decisions (82 Synapses)
          </div>
          <div className="evo-compare-grid">
            <span>
              Forage Bias:{' '}
              <strong>
                {evolution.neuralStats.avgForageBias >= 0 ? '+' : ''}
                {evolution.neuralStats.avgForageBias.toFixed(2)}
              </strong>
            </span>
            <span>
              Caution Bias:{' '}
              <strong>
                {evolution.neuralStats.avgCautionBias >= 0 ? '+' : ''}
                {evolution.neuralStats.avgCautionBias.toFixed(2)}
              </strong>
            </span>
            <span>
              Effort Bias:{' '}
              <strong>
                {evolution.neuralStats.avgEffortBias >= 0 ? '+' : ''}
                {evolution.neuralStats.avgEffortBias.toFixed(2)}
              </strong>
            </span>
            <span>
              Synaptic Wt:{' '}
              <strong>{evolution.neuralStats.avgSynapticStrength.toFixed(2)}</strong>
            </span>
          </div>
          <div className="evo-subhead" style={{ marginTop: '6px' }}>
            Active Neural Decisions
          </div>
          {Object.entries(evolution.neuralStats.decisionBreakdown)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 6)
            .map(([label, count]) => (
              <div key={label} className="evo-list-row">
                <span>{label}</span>
                <strong>{count}</strong>
              </div>
            ))}
        </div>
      )}

      {tab === 'traits' && (
        <div className="evo-body">
          <div className="freq-row">
            <span>Speed (Slow / Mid / Fast)</span>
            <strong>
              {Math.round((dist.speedLow / totalSpeed) * 100)}% /{' '}
              {Math.round((dist.speedMid / totalSpeed) * 100)}% /{' '}
              {Math.round((dist.speedHigh / totalSpeed) * 100)}%
            </strong>
          </div>
          <div className="freq-row">
            <span>Size (Small / Med / Large)</span>
            <strong>
              {Math.round((dist.sizeSmall / totalSize) * 100)}% /{' '}
              {Math.round((dist.sizeMid / totalSize) * 100)}% /{' '}
              {Math.round((dist.sizeLarge / totalSize) * 100)}%
            </strong>
          </div>
          <div className="freq-row">
            <span>Efficiency (Low / Norm / High)</span>
            <strong>
              {Math.round((dist.effLow / totalEff) * 100)}% /{' '}
              {Math.round((dist.effMid / totalEff) * 100)}% /{' '}
              {Math.round((dist.effHigh / totalEff) * 100)}%
            </strong>
          </div>
          <div className="evo-subhead" style={{ marginTop: '6px' }}>
            Escape Tactics (Herbivores)
          </div>
          <div className="evo-compare-grid">
            <span>
              Dash: <strong>{dist.escapeCounts.swift_dash}</strong>
            </span>
            <span>
              Zig-Zag: <strong>{dist.escapeCounts.zigzag_sprint}</strong>
            </span>
            <span>
              Gallop: <strong>{dist.escapeCounts.gallop_boost}</strong>
            </span>
            <span>
              Veer: <strong>{dist.escapeCounts.evasive_veer}</strong>
            </span>
          </div>
        </div>
      )}

      {tab === 'species' && (
        <div className="evo-body evo-scroll">
          {evolution.speciesBreakdown.map((sp) => (
            <div key={sp.speciesKind} className="evo-list-row">
              <span className="pill-item">
                <span
                  className="dot"
                  style={{ background: sp.badgeColor }}
                />
                <strong>{sp.name}</strong>
              </span>
              {sp.extinct ? (
                <span className="evo-extinct-tag">EXTINCT</span>
              ) : (
                <span>
                  {sp.aliveCount} · G{sp.maxGeneration} · Spd{' '}
                  {fmtSigned(sp.speedDeltaPct)} · Sz {fmtSigned(sp.sizeDeltaPct)}
                </span>
              )}
            </div>
          ))}
          {evolution.topLineages.length > 0 && (
            <>
              <div className="evo-subhead" style={{ marginTop: '6px' }}>
                Top Active Lineages
              </div>
              {evolution.topLineages.slice(0, 4).map((lin) => (
                <div key={lin.lineageId} className="evo-list-row">
                  <span className="pill-item">
                    <span
                      className="dot"
                      style={{ background: lin.badgeColor }}
                    />
                    <span>
                      #{lin.lineageId} {lin.speciesName}
                    </span>
                  </span>
                  <span>
                    {lin.livingCount} alive · G{lin.maxGeneration} · Fit{' '}
                    {lin.avgFitness.toFixed(1)}
                  </span>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {tab === 'extinctions' && (
        <div className="evo-body evo-scroll">
          {evolution.extinctions.length === 0 ? (
            <div style={{ color: '#9cb3c9', textAlign: 'center', padding: '12px 0' }}>
              No species extinctions recorded yet.
            </div>
          ) : (
            evolution.extinctions.map((ext) => (
              <div key={ext.id} className="evo-list-row">
                <span className="pill-item">
                  <span
                    className="dot"
                    style={{ background: ext.badgeColor }}
                  />
                  <strong>{ext.name}</strong>
                </span>
                <span>
                  Day {ext.dayNumber} ({Math.round(ext.elapsedTime)}s) · Peak{' '}
                  {ext.peakCount} · G{ext.maxGeneration}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
