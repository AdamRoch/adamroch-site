export type TrackSlug = 'lora' | 'skywatch-lake' | 'ann';
export type WildlifeKind = 'murmuration' | 'stag' | 'cranes';

export interface Track {
  slug: TrackSlug;
  numeral: string;
  name: string;
  tag: string;
  footTag: string;
  wildlife: WildlifeKind;
  summary: string;
}

export const TRACKS: Track[] = [
  {
    slug: 'lora',
    numeral: 'I',
    name: 'LoRA Runs',
    tag: 'FINE-TUNING · EVALS',
    footTag: 'SFT · DPO',
    wildlife: 'murmuration',
    summary:
      'Image, video, and small-model adapters. Sweeps, checkpoint grids, and blind evals.',
  },
  {
    slug: 'skywatch-lake',
    numeral: 'II',
    name: 'Skywatch Lake',
    tag: 'METAL 3 · C++23 · SWIFT',
    footTag: 'METAL 3',
    wildlife: 'stag',
    summary:
      'Apple Silicon 3D game and engine. Meshlet visibility buffer, ray-traced water, 4K MetalFX.',
  },
  {
    slug: 'ann',
    numeral: 'III',
    name: 'Ann',
    tag: 'AI SYSTEMS · CINEMA',
    footTag: 'WORKERS · METAL 4',
    wildlife: 'cranes',
    summary:
      'Autonomous media stack on Cloudflare Workers, blind taste benchmarks, and M4 Metal 4.',
  },
];

export const TRACK_LABELS: Record<string, string> = {
  lora: 'LoRA Runs',
  'skywatch-lake': 'Skywatch Lake',
  ann: 'Ann',
  engineering: 'Engineering',
};
