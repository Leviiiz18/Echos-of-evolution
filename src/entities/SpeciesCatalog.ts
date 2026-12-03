import type { SeededRandom } from '../engine/Random';
import type { CourtshipKind } from '../types/organism';
import type { BiomeId } from '../types/world';

export type HerbivoreKind =
  | 'meadow_gazelle'
  | 'moss_tapir'
  | 'frost_elk'
  | 'sand_oryx'
  | 'steppe_rodent'
  | 'river_trout'
  | 'rock_pigeon'
  | 'coastal_gull';

export type CarnivoreKind =
  | 'crimson_wolf'
  | 'shadow_panther'
  | 'amber_jackal'
  | 'frost_lynx'
  | 'swamp_croc'
  | 'golden_eagle';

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
  courtshipKind: CourtshipKind;
  courtshipLabel: string;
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
    courtshipKind: 'prance_display',
    courtshipLabel: 'Prance & Stot',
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
    courtshipKind: 'whistle_trail',
    courtshipLabel: 'Whistle & Scent',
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
    courtshipKind: 'bugle_rut',
    courtshipLabel: 'Bugle & Antler',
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
    courtshipKind: 'horn_strut',
    courtshipLabel: 'Horn Strut',
  },
  steppe_rodent: {
    id: 'steppe_rodent',
    name: 'Steppe Rodent',
    trophic: 'herbivore',
    bodyColor: 0xdaa04b,
    accentColor: 0xfff0d1,
    badgeColor: '#f2b949',
    speedMult: 0.96,
    sizeMult: 0.48,
    visionMult: 1.08,
    efficiencyMult: 1.12,
    courtshipKind: 'duet_trot',
    courtshipLabel: 'Chirp & Nose-Touch',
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
    courtshipKind: 'howl_playbow',
    courtshipLabel: 'Howl & Play-Bow',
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
    courtshipKind: 'call_roll',
    courtshipLabel: 'Vocal Call & Roll',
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
    courtshipKind: 'duet_trot',
    courtshipLabel: 'Yip & Pair Trot',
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
    courtshipKind: 'yowl_scrape',
    courtshipLabel: 'Yowl & Scrape',
  },
  swamp_croc: {
    id: 'swamp_croc',
    name: 'Swamp Crocodile',
    trophic: 'carnivore',
    bodyColor: 0x3f5e32,
    accentColor: 0x23331c,
    badgeColor: '#5c8a47',
    speedMult: 0.95,
    sizeMult: 1.24,
    visionMult: 1.02,
    efficiencyMult: 1.12,
    courtshipKind: 'whistle_trail',
    courtshipLabel: 'Water-Slap & Bellow',
  },
  golden_eagle: {
    id: 'golden_eagle',
    name: 'Golden Eagle',
    trophic: 'carnivore',
    bodyColor: 0x5c3e26,
    accentColor: 0xd9a441,
    badgeColor: '#d99b38',
    speedMult: 1.38,
    sizeMult: 0.88,
    visionMult: 1.35,
    efficiencyMult: 1.08,
    courtshipKind: 'prance_display',
    courtshipLabel: 'Sky Spiral Dive',
  },
  river_trout: {
    id: 'river_trout',
    name: 'Silver River Fish',
    trophic: 'herbivore',
    bodyColor: 0x62a8bd,
    accentColor: 0xdcf4fa,
    badgeColor: '#67c8e0',
    speedMult: 0.88,
    sizeMult: 0.56,
    visionMult: 0.85,
    efficiencyMult: 1.15,
    courtshipKind: 'duet_trot',
    courtshipLabel: 'Fin Shimmer',
  },
  rock_pigeon: {
    id: 'rock_pigeon',
    name: 'Forest Pigeon',
    trophic: 'herbivore',
    bodyColor: 0x7b899e,
    accentColor: 0x90d1b0,
    badgeColor: '#98adc4',
    speedMult: 1.15,
    sizeMult: 0.55,
    visionMult: 1.08,
    efficiencyMult: 1.08,
    courtshipKind: 'prance_display',
    courtshipLabel: 'Coo & Tail Fan',
  },
  coastal_gull: {
    id: 'coastal_gull',
    name: 'River Gull',
    trophic: 'herbivore',
    bodyColor: 0xf1f5f9,
    accentColor: 0x64748b,
    badgeColor: '#e2e8f0',
    speedMult: 1.22,
    sizeMult: 0.62,
    visionMult: 1.16,
    efficiencyMult: 1.1,
    courtshipKind: 'call_roll',
    courtshipLabel: 'Head-Toss Call',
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
  swamp: 'moss_tapir',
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
  swamp: 'crimson_wolf',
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
