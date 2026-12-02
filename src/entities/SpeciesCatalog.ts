import type { SeededRandom } from '../engine/Random';
import type { BiomeId } from '../types/world';

export type HerbivoreKind =
  | 'meadow_gazelle'
  | 'moss_tapir'
  | 'frost_elk'
  | 'sand_oryx';

export type CarnivoreKind =
  | 'crimson_wolf'
  | 'shadow_panther'
  | 'amber_jackal'
  | 'frost_lynx';

export type SpeciesKind = HerbivoreKind | CarnivoreKind;

export interface SpeciesProfile {
  id: SpeciesKind;
  name: string;
  trophic: 'herbivore' | 'carnivore';
  bodyColor: number;
  accentColor: number;
  badgeColor: string;
  speedMult: number;
  sizeMult: number;
  visionMult: number;
  efficiencyMult: number;
}

export const SPECIES_PROFILES: Record<SpeciesKind, SpeciesProfile> = {
  meadow_gazelle: {
    id: 'meadow_gazelle',
    name: 'Meadow Gazelle',
    trophic: 'herbivore',
    bodyColor: 0xe6a84c,
    accentColor: 0xfff1c9,
    badgeColor: '#e6a84c',
    speedMult: 1.07,
    sizeMult: 0.96,
    visionMult: 1.04,
    efficiencyMult: 1.0,
  },
  moss_tapir: {
    id: 'moss_tapir',
    name: 'Moss Tapir',
    trophic: 'herbivore',
    bodyColor: 0x4ca66b,
    accentColor: 0xd0f5dc,
    badgeColor: '#4ca66b',
    speedMult: 0.96,
    sizeMult: 1.06,
    visionMult: 0.98,
    efficiencyMult: 1.09,
  },
  frost_elk: {
    id: 'frost_elk',
    name: 'Frost Elk',
    trophic: 'herbivore',
    bodyColor: 0xdbe9f6,
    accentColor: 0x89aecf,
    badgeColor: '#b7d4ee',
    speedMult: 0.99,
    sizeMult: 1.12,
    visionMult: 1.0,
    efficiencyMult: 1.04,
  },
  sand_oryx: {
    id: 'sand_oryx',
    name: 'Sand Oryx',
    trophic: 'herbivore',
    bodyColor: 0xde7a59,
    accentColor: 0xfde2d2,
    badgeColor: '#de7a59',
    speedMult: 1.04,
    sizeMult: 0.98,
    visionMult: 1.1,
    efficiencyMult: 1.02,
  },
  crimson_wolf: {
    id: 'crimson_wolf',
    name: 'Crimson Wolf',
    trophic: 'carnivore',
    bodyColor: 0xc93b32,
    accentColor: 0x2b1d1d,
    badgeColor: '#e05348',
    speedMult: 1.02,
    sizeMult: 1.02,
    visionMult: 1.02,
    efficiencyMult: 1.0,
  },
  shadow_panther: {
    id: 'shadow_panther',
    name: 'Shadow Panther',
    trophic: 'carnivore',
    bodyColor: 0x3b426b,
    accentColor: 0x16192b,
    badgeColor: '#6f79b8',
    speedMult: 1.08,
    sizeMult: 0.96,
    visionMult: 1.06,
    efficiencyMult: 0.98,
  },
  amber_jackal: {
    id: 'amber_jackal',
    name: 'Amber Jackal',
    trophic: 'carnivore',
    bodyColor: 0xd99226,
    accentColor: 0x573412,
    badgeColor: '#e5a43b',
    speedMult: 1.04,
    sizeMult: 0.94,
    visionMult: 1.1,
    efficiencyMult: 1.06,
  },
  frost_lynx: {
    id: 'frost_lynx',
    name: 'Frost Lynx',
    trophic: 'carnivore',
    bodyColor: 0x76a2cc,
    accentColor: 0x2b394d,
    badgeColor: '#8ab8e3',
    speedMult: 0.98,
    sizeMult: 1.1,
    visionMult: 1.04,
    efficiencyMult: 1.05,
  },
};

const HERBIVORE_KINDS: HerbivoreKind[] = [
  'meadow_gazelle',
  'moss_tapir',
  'frost_elk',
  'sand_oryx',
];

const CARNIVORE_KINDS: CarnivoreKind[] = [
  'crimson_wolf',
  'shadow_panther',
  'amber_jackal',
  'frost_lynx',
];

const BIOME_PREFERRED_HERBIVORE: Record<BiomeId, HerbivoreKind> = {
  temperate_meadow: 'meadow_gazelle',
  temperate_forest: 'moss_tapir',
  rainforest: 'moss_tapir',
  tundra: 'frost_elk',
  alpine: 'frost_elk',
  taiga: 'frost_elk',
  savanna: 'sand_oryx',
  desert: 'sand_oryx',
};

const BIOME_PREFERRED_CARNIVORE: Record<BiomeId, CarnivoreKind> = {
  temperate_meadow: 'crimson_wolf',
  temperate_forest: 'crimson_wolf',
  rainforest: 'shadow_panther',
  tundra: 'frost_lynx',
  alpine: 'frost_lynx',
  taiga: 'frost_lynx',
  savanna: 'amber_jackal',
  desert: 'amber_jackal',
};

/**
 * Picks a distinct named animal kind—45% native to the spawn biome and 55% mixed
 * across all kinds so multiple differently colored species inhabit the world.
 */
export function pickSpeciesKind(
  type: 'herbivore' | 'carnivore',
  biome: BiomeId,
  rng: SeededRandom
): SpeciesKind {
  if (type === 'herbivore') {
    if (rng.next() < 0.45) return BIOME_PREFERRED_HERBIVORE[biome];
    return HERBIVORE_KINDS[rng.int(0, HERBIVORE_KINDS.length - 1)];
  }
  if (rng.next() < 0.45) return BIOME_PREFERRED_CARNIVORE[biome];
  return CARNIVORE_KINDS[rng.int(0, CARNIVORE_KINDS.length - 1)];
}
