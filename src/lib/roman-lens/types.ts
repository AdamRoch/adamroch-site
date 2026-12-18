export type LensMode = 'single' | 'binary';

export type FilterBandId = 'composite' | 'f062' | 'f158' | 'f213';

export interface PlateBookmark {
  id: string;
  label: string;
  x: number;
  y: number;
  zoom: number;
  note: string;
}

export interface PlateMetadata {
  id: string;
  name: string;
  shortLabel: string;
  constellation: string;
  distanceLightYears: number;
  exposureDates: string;
  releaseDate: string;
  proposal: string;
  instrument: string;
  centerRaDeg: number;
  centerDecDeg: number;
  fovDeg: { width: number; height: number };
  filters: {
    composite: string;
    blue: { code: string; wavelengthUm: string; role: string };
    green: { code: string; wavelengthUm: string; role: string };
    red: { code: string; wavelengthUm: string; role: string };
  };
  credits: {
    image: string;
    processing: string;
    sourceUrl: string;
    dziManifest: string;
  };
  textures: {
    hero: string;
    full: string;
    aspect: number;
  };
  bookmarks: PlateBookmark[];
}

export interface TelemetrySnapshot {
  raFormatted: string;
  decFormatted: string;
  thetaE: number;
  magnification: number;
  mode: LensMode;
  band: FilterBandId;
  zoom: number;
  quality: 'loading' | 'hero' | 'full';
  fluxHistory: readonly number[];
}

export interface RomanLensOptions {
  canvas: HTMLCanvasElement;
  heroTextureUrl: string;
  fullTextureUrl?: string;
  metadata?: Partial<PlateMetadata>;
  initialMode?: LensMode;
  initialBand?: FilterBandId;
  initialThetaE?: number;
  initialZoom?: number;
  reducedMotion?: boolean;
  interactivePanZoom?: boolean;
  onTelemetry?: (snapshot: TelemetrySnapshot) => void;
  onReady?: (tier: 'hero' | 'full') => void;
}
