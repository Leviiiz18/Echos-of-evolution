import { SPECIES_PROFILES, type SpeciesKind } from '../entities/SpeciesCatalog';
import { summarizeBrainPersonality } from './NeuralBrain';
import type { CreatureEntity, EscapeStyle } from '../types/organism';
import type {
  EvolutionReport,
  ExtinctionRecord,
  GenerationMetrics,
  LineageSummary,
  SpeciesEvolutionStats,
  TraitDistribution,
} from '../types/simulation';
import type { BiomeInfo, WeatherType } from '../types/world';

interface SpeciesAccum {
  speciesKind: SpeciesKind;
  aliveCount: number;
  peakCount: number;
  maxGeneration: number;
  fitnessSum: number;
  speedGeneSum: number;
  sizeGeneSum: number;
  wasAlive: boolean;
  extinctLogged: boolean;
}

interface LineageMeta {
  lineageId: number;
  speciesName: string;
  badgeColor: string;
  seenIds: Set<number>;
  maxGeneration: number;
}

interface GenAccum {
  seenIds: Set<number>;
  speedSum: number;
  sizeSum: number;
  visionSum: number;
  effSum: number;
  fitnessSum: number;
}

function emptyDistribution(): TraitDistribution {
  return {
    speedLow: 0,
    speedMid: 0,
    speedHigh: 0,
    sizeSmall: 0,
    sizeMid: 0,
    sizeLarge: 0,
    effLow: 0,
    effMid: 0,
    effHigh: 0,
    escapeCounts: {
      swift_dash: 0,
      zigzag_sprint: 0,
      gallop_boost: 0,
      evasive_veer: 0,
    },
  };
}

/**
 * Tracks real-time natural selection metrics: genetic diversity, generation-by-generation
 * trait drift, trait frequency distributions, evolutionary lineages, species
 * differentiation, and species extinction events.
 */
export class EvolutionTracker {
  private readonly speciesAccum = new Map<SpeciesKind, SpeciesAccum>();
  private readonly lineageMeta = new Map<number, LineageMeta>();
  private readonly genAccum = new Map<number, GenAccum>();
  private readonly extinctions: ExtinctionRecord[] = [];
  private cachedReport: EvolutionReport | null = null;

  reset(herbivores: CreatureEntity[], carnivores: CreatureEntity[]): void {
    this.speciesAccum.clear();
    this.lineageMeta.clear();
    this.genAccum.clear();
    this.extinctions.length = 0;

    for (const key of Object.keys(SPECIES_PROFILES) as SpeciesKind[]) {
      this.speciesAccum.set(key, {
        speciesKind: key,
        aliveCount: 0,
        peakCount: 0,
        maxGeneration: 1,
        fitnessSum: 0,
        speedGeneSum: 0,
        sizeGeneSum: 0,
        wasAlive: false,
        extinctLogged: false,
      });
    }

    this.recordCohort(herbivores);
    this.recordCohort(carnivores);
    this.cachedReport = null;
  }

  /**
   * Registers newly spawned organisms into generation & lineage accumulators.
   */
  recordCreature(c: CreatureEntity): void {
    let genEntry = this.genAccum.get(c.generation);
    if (!genEntry) {
      genEntry = {
        seenIds: new Set<number>(),
        speedSum: 0,
        sizeSum: 0,
        visionSum: 0,
        effSum: 0,
        fitnessSum: 0,
      };
      this.genAccum.set(c.generation, genEntry);
    }

    if (!genEntry.seenIds.has(c.id)) {
      genEntry.seenIds.add(c.id);
      genEntry.speedSum += c.genome.speedGene;
      genEntry.sizeSum += c.genome.sizeGene;
      genEntry.visionSum += c.genome.visionGene;
      genEntry.effSum += c.genome.efficiencyGene;
      genEntry.fitnessSum += c.fitness;
    }

    let lin = this.lineageMeta.get(c.lineageId);
    if (!lin) {
      const profile = SPECIES_PROFILES[c.speciesKind];
      lin = {
        lineageId: c.lineageId,
        speciesName: profile.name,
        badgeColor: profile.badgeColor,
        seenIds: new Set<number>(),
        maxGeneration: c.generation,
      };
      this.lineageMeta.set(c.lineageId, lin);
    }
    lin.seenIds.add(c.id);
    if (c.generation > lin.maxGeneration) {
      lin.maxGeneration = c.generation;
    }
  }

  recordCohort(list: CreatureEntity[]): void {
    for (let i = 0; i < list.length; i++) {
      this.recordCreature(list[i]);
    }
  }

  /**
   * Recomputes live evolutionary metrics, trait frequencies, diversity, and extinctions.
   */
  sample(
    herbivores: CreatureEntity[],
    carnivores: CreatureEntity[],
    elapsedTime: number,
    dayNumber: number,
    biome: BiomeInfo,
    activeWeather: WeatherType
  ): EvolutionReport {
    for (const acc of this.speciesAccum.values()) {
      acc.aliveCount = 0;
      acc.fitnessSum = 0;
      acc.speedGeneSum = 0;
      acc.sizeGeneSum = 0;
    }

    const dist = emptyDistribution();
    const lineageLiving = new Map<number, { count: number; fitnessSum: number }>();
    const liveGenFitness = new Map<number, { sum: number; count: number }>();

    // Sums for population trait variance (genetic diversity)
    let n = 0;
    let fitnessTotal = 0;
    let sumSpd = 0;
    let sumSpdSq = 0;
    let sumSize = 0;
    let sumSizeSq = 0;
    let sumVis = 0;
    let sumVisSq = 0;
    let sumEff = 0;
    let sumEffSq = 0;
    let sumRep = 0;
    let sumRepSq = 0;
    let sumCautionBias = 0;
    let sumForageBias = 0;
    let sumEffortBias = 0;
    let sumSynaptic = 0;
    const decisionBreakdown: Record<string, number> = {};

    const visitAlive = (c: CreatureEntity) => {
      if (!c.alive) return;
      this.recordCreature(c);
      n += 1;
      fitnessTotal += c.fitness;

      const lg = liveGenFitness.get(c.generation) ?? { sum: 0, count: 0 };
      lg.sum += c.fitness;
      lg.count += 1;
      liveGenFitness.set(c.generation, lg);

      const g = c.genome;
      sumSpd += g.speedGene;
      sumSpdSq += g.speedGene * g.speedGene;
      sumSize += g.sizeGene;
      sumSizeSq += g.sizeGene * g.sizeGene;
      sumVis += g.visionGene;
      sumVisSq += g.visionGene * g.visionGene;
      sumEff += g.efficiencyGene;
      sumEffSq += g.efficiencyGene * g.efficiencyGene;
      sumRep += g.reproDriveGene;
      sumRepSq += g.reproDriveGene * g.reproDriveGene;

      // Trait frequency buckets
      if (g.speedGene < 0.94) dist.speedLow += 1;
      else if (g.speedGene > 1.06) dist.speedHigh += 1;
      else dist.speedMid += 1;

      if (g.sizeGene < 0.94) dist.sizeSmall += 1;
      else if (g.sizeGene > 1.06) dist.sizeLarge += 1;
      else dist.sizeMid += 1;

      if (g.efficiencyGene < 0.96) dist.effLow += 1;
      else if (g.efficiencyGene > 1.04) dist.effHigh += 1;
      else dist.effMid += 1;

      if (c.type === 'herbivore') {
        const style: EscapeStyle = c.escapeStyle;
        dist.escapeCounts[style] += 1;
      }

      const brainInfo = summarizeBrainPersonality(g.brainWeights);
      sumCautionBias += brainInfo.cautionBias;
      sumForageBias += brainInfo.forageBias;
      sumEffortBias += brainInfo.effortBias;
      sumSynaptic += brainInfo.synapticEnergy;
      decisionBreakdown[c.brainDecision] =
        (decisionBreakdown[c.brainDecision] ?? 0) + 1;

      // Species accumulators
      const sp = this.speciesAccum.get(c.speciesKind);
      if (sp) {
        sp.aliveCount += 1;
        sp.wasAlive = true;
        sp.extinctLogged = false;
        if (sp.aliveCount > sp.peakCount) sp.peakCount = sp.aliveCount;
        if (c.generation > sp.maxGeneration) sp.maxGeneration = c.generation;
        sp.fitnessSum += c.fitness;
        sp.speedGeneSum += g.speedGene;
        sp.sizeGeneSum += g.sizeGene;
      }

      // Lineage living counts
      const linStat = lineageLiving.get(c.lineageId) ?? {
        count: 0,
        fitnessSum: 0,
      };
      linStat.count += 1;
      linStat.fitnessSum += c.fitness;
      lineageLiving.set(c.lineageId, linStat);
    };

    for (let i = 0; i < herbivores.length; i++) visitAlive(herbivores[i]);
    for (let i = 0; i < carnivores.length; i++) visitAlive(carnivores[i]);

    // Check species extinction transitions
    const speciesBreakdown: SpeciesEvolutionStats[] = [];
    let activeSpeciesCount = 0;
    for (const acc of this.speciesAccum.values()) {
      const profile = SPECIES_PROFILES[acc.speciesKind];
      if (acc.aliveCount > 0) {
        activeSpeciesCount += 1;
      } else if (acc.wasAlive && !acc.extinctLogged) {
        acc.extinctLogged = true;
        this.extinctions.unshift({
          id: `${acc.speciesKind}_${Math.round(elapsedTime)}`,
          name: profile.name,
          kind: 'species',
          badgeColor: profile.badgeColor,
          elapsedTime,
          dayNumber,
          peakCount: acc.peakCount,
          maxGeneration: acc.maxGeneration,
        });
        if (this.extinctions.length > 20) this.extinctions.pop();
      }

      if (acc.wasAlive || acc.aliveCount > 0) {
        const count = acc.aliveCount;
        speciesBreakdown.push({
          speciesKind: acc.speciesKind,
          name: profile.name,
          trophic: profile.trophic,
          badgeColor: profile.badgeColor,
          aliveCount: count,
          peakCount: acc.peakCount,
          maxGeneration: acc.maxGeneration,
          avgFitness: count > 0 ? acc.fitnessSum / count : 0,
          speedDeltaPct:
            count > 0 ? (acc.speedGeneSum / count - 1) * 100 : 0,
          sizeDeltaPct: count > 0 ? (acc.sizeGeneSum / count - 1) * 100 : 0,
          extinct: acc.wasAlive && count === 0,
        });
      }
    }

    speciesBreakdown.sort((a, b) => b.aliveCount - a.aliveCount);

    // Genetic diversity from real mean standard deviation across the 5 quantitative loci
    const std = (sum: number, sumSq: number): number => {
      if (n <= 1) return 0;
      const mean = sum / n;
      return Math.sqrt(Math.max(0, sumSq / n - mean * mean));
    };
    const meanStd =
      (std(sumSpd, sumSpdSq) +
        std(sumSize, sumSizeSq) +
        std(sumVis, sumVisSq) +
        std(sumEff, sumEffSq) +
        std(sumRep, sumRepSq)) /
      5;
    const geneticDiversity = Math.max(0, Math.min(1, meanStd / 0.12));

    // Generation history (G1..Gn)
    const generationHistory: GenerationMetrics[] = [];
    const sortedGens = Array.from(this.genAccum.keys()).sort((a, b) => a - b);
    for (const gen of sortedGens) {
      const gAcc = this.genAccum.get(gen)!;
      const count = gAcc.seenIds.size;
      if (count === 0) continue;
      const liveFit = liveGenFitness.get(gen);
      generationHistory.push({
        generation: gen,
        sampleCount: count,
        avgSpeedGene: gAcc.speedSum / count,
        avgSizeGene: gAcc.sizeSum / count,
        avgVisionGene: gAcc.visionSum / count,
        avgEfficiencyGene: gAcc.effSum / count,
        avgFitness: liveFit && liveFit.count > 0 ? liveFit.sum / liveFit.count : 0,
      });
    }

    // Top active lineages
    const topLineages: LineageSummary[] = [];
    for (const [lineageId, linStat] of lineageLiving.entries()) {
      const meta = this.lineageMeta.get(lineageId);
      if (!meta) continue;
      topLineages.push({
        lineageId,
        speciesName: meta.speciesName,
        badgeColor: meta.badgeColor,
        livingCount: linStat.count,
        totalMembers: meta.seenIds.size,
        maxGeneration: meta.maxGeneration,
        avgFitness: linStat.fitnessSum / linStat.count,
      });
    }
    topLineages.sort(
      (a, b) => b.livingCount - a.livingCount || b.maxGeneration - a.maxGeneration
    );

    const environmentalPressure = this.describePressure(biome, activeWeather);

    this.cachedReport = {
      geneticDiversity,
      avgFitness: n > 0 ? fitnessTotal / n : 0,
      activeSpeciesCount,
      activeLineageCount: lineageLiving.size,
      environmentalPressure,
      baselineGen: generationHistory[0] ?? null,
      latestGen:
        generationHistory.length > 0
          ? generationHistory[generationHistory.length - 1]
          : null,
      generationHistory,
      traitDistribution: dist,
      speciesBreakdown,
      topLineages: topLineages.slice(0, 6),
      extinctions: [...this.extinctions],
      neuralStats: {
        avgCautionBias: n > 0 ? sumCautionBias / n : 0,
        avgForageBias: n > 0 ? sumForageBias / n : 0,
        avgEffortBias: n > 0 ? sumEffortBias / n : 0,
        avgSynapticStrength: n > 0 ? sumSynaptic / n : 0,
        decisionBreakdown,
      },
    };

    return this.cachedReport;
  }

  getCachedReport(): EvolutionReport | null {
    return this.cachedReport;
  }

  private describePressure(biome: BiomeInfo, weather: WeatherType): string {
    if (biome.temperatureC < 10) {
      return `Cold (${biome.temperatureC}°C) · Favors Larger Size & Efficiency`;
    }
    if (biome.temperatureC > 27) {
      return `Heat (${biome.temperatureC}°C) · Favors Lean Efficiency & Speed`;
    }
    if (
      weather === 'blizzard' ||
      weather === 'sandstorm' ||
      weather === 'thunderstorm'
    ) {
      return `Storm Pressure · Favors High Efficiency`;
    }
    return `Balanced Climate (${biome.temperatureC}°C) · Predation & Foraging Selection`;
  }
}
