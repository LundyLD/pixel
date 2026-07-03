export type PixelOrigin = 'top-left';
export type PixelIndexing = 'row-major';

export interface PixelBoardData {
  columns: number;
  rows: number;
  origin: PixelOrigin;
  indexing: PixelIndexing;
  /** Flat array. Cell index = y * columns + x. 0 means empty. */
  cells: number[];
}

export interface PixelGameplayData {
  winCondition: 'fill-all';
  spawnMode: 'weighted-random' | 'shuffle' | 'fixed-order';
  maxActiveCarriers: number;
  carrierSpeed: number;
  traySlots: number;
  targetCounts: Record<string, number>;
}

export interface PixelLevelData {
  schemaVersion: 2;
  levelId: string;
  order: number;
  name: string;
  difficulty: number;
  paletteId: string;
  palette?: Record<string, string | null>;
  board: PixelBoardData;
  gameplay: PixelGameplayData;
  metadata?: {
    source?: string;
    updatedAt?: string;
  };
  contentHash: string;
}

export interface PixelLevelManifestItem {
  levelId: string;
  order: number;
  name: string;
  difficulty: number;
  contentHash: string;
}

export interface PixelLevelPackage {
  schemaVersion: 2;
  contentVersion: string;
  manifest: {
    paletteId: string;
    origin: PixelOrigin;
    indexing: PixelIndexing;
    levels: PixelLevelManifestItem[];
  };
  palettes: Record<string, Record<string, string | null>>;
  levels: PixelLevelData[];
  contentHash: string;
}
