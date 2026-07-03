import { JsonAsset, resources } from 'cc';
import type { PixelLevelData, PixelLevelPackage } from './PixelLevelTypes';

function loadJson<T>(resourcePath: string): Promise<T> {
  return new Promise((resolve, reject) => {
    resources.load(resourcePath, JsonAsset, (error, asset) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(asset.json as T);
    });
  });
}

export function assertPixelLevel(level: PixelLevelData): void {
  if (level.schemaVersion !== 2) {
    throw new Error(`Unsupported pixel level schema: ${level.schemaVersion}`);
  }
  if (!level.levelId || !Number.isInteger(level.order)) {
    throw new Error('Pixel level id/order is invalid');
  }
  const { columns, rows, cells, origin, indexing } = level.board;
  if (origin !== 'top-left' || indexing !== 'row-major') {
    throw new Error(`Unsupported pixel board coordinates: ${origin}/${indexing}`);
  }
  if (cells.length !== columns * rows) {
    throw new Error(`Pixel level ${level.levelId} has an invalid cell count`);
  }
  if (level.gameplay.maxActiveCarriers < 1 || level.gameplay.traySlots < 1) {
    throw new Error(`Pixel level ${level.levelId} has invalid gameplay limits`);
  }
}

export function assertPixelPackage(data: PixelLevelPackage): void {
  if (data.schemaVersion !== 2) {
    throw new Error(`Unsupported pixel package schema: ${data.schemaVersion}`);
  }
  if (!data.palettes[data.manifest.paletteId]) {
    throw new Error(`Missing palette: ${data.manifest.paletteId}`);
  }
  data.levels.forEach(assertPixelLevel);
}

/**
 * Put pixel-levels.cocos.json at:
 * assets/resources/pixel-levels/pixel-levels.cocos.json
 */
export async function loadPixelLevelPackage(
  resourcePath = 'pixel-levels/pixel-levels.cocos',
): Promise<PixelLevelPackage> {
  const data = await loadJson<PixelLevelPackage>(resourcePath);
  assertPixelPackage(data);
  data.levels.sort((a, b) => a.order - b.order);
  return data;
}

export function findPixelLevel(
  data: PixelLevelPackage,
  levelId: string,
): PixelLevelData {
  const level = data.levels.find((item) => item.levelId === levelId);
  if (!level) throw new Error(`Pixel level not found: ${levelId}`);
  return level;
}
