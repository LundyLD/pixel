import { _decorator, Component } from 'cc';
import { PixelBoardRenderer } from './PixelBoardRenderer';
import {
  findPixelLevel,
  loadPixelLevelPackage,
} from './PixelLevelLoader';
import { PixelLevelRuntime, type PixelFillResult } from './PixelLevelRuntime';
import { PixelProgressStore } from './PixelProgressStore';
import type { PixelLevelData, PixelLevelPackage } from './PixelLevelTypes';

const { ccclass, property } = _decorator;

@ccclass('PixelGameController')
export class PixelGameController extends Component {
  public static readonly EVENT_READY = 'pixel-level-ready';
  public static readonly EVENT_CELL_FILLED = 'pixel-cell-filled';
  public static readonly EVENT_REJECTED = 'pixel-fill-rejected';
  public static readonly EVENT_COMPLETE = 'pixel-level-complete';

  @property({ type: PixelBoardRenderer })
  public boardRenderer: PixelBoardRenderer | null = null;

  @property
  public packagePath = 'pixel-levels/pixel-levels.cocos';

  @property({ tooltip: '留空时加载关卡顺序中的第一关' })
  public startLevelId = '';

  @property({ tooltip: '调试模式下直接显示答案颜色' })
  public revealSolution = false;

  private packageData: PixelLevelPackage | null = null;
  private runtime: PixelLevelRuntime | null = null;
  private readonly progressStore = new PixelProgressStore();

  protected async start(): Promise<void> {
    try {
      await this.initialize();
    } catch (error) {
      console.error('[PixelGameController] initialize failed', error);
    }
  }

  public async initialize(): Promise<void> {
    this.packageData = await loadPixelLevelPackage(this.packagePath);
    const fallback = this.packageData.manifest.levels
      .slice()
      .sort((a, b) => a.order - b.order)[0];
    const levelId = this.startLevelId || fallback?.levelId;
    if (!levelId) throw new Error('Pixel level package is empty');
    this.startLevel(levelId);
  }

  public startLevel(levelId: string): PixelLevelData {
    if (!this.packageData) throw new Error('Pixel level package is not loaded');
    if (!this.boardRenderer) throw new Error('PixelGameController.boardRenderer is required');

    const level = findPixelLevel(this.packageData, levelId);
    const palette = this.packageData.palettes[level.paletteId];
    if (!palette) throw new Error(`Pixel palette not found: ${level.paletteId}`);

    this.runtime = new PixelLevelRuntime(level);
    const saved = this.progressStore.load(level.levelId);
    if (saved) this.runtime.restore(saved);

    this.boardRenderer.renderLevel(level, palette, this.revealSolution);
    if (!this.revealSolution) {
      this.runtime.snapshot().filledIndices.forEach((index) => {
        this.boardRenderer!.fillCell(index);
      });
    }
    this.node.emit(PixelGameController.EVENT_READY, level, this.runtime);
    return level;
  }

  public placeColorAt(cellIndex: number, colorIndex: number): PixelFillResult {
    if (!this.runtime || !this.boardRenderer) {
      throw new Error('Pixel game is not initialized');
    }

    const result = this.runtime.tryFill(cellIndex, colorIndex);
    if (!result.accepted) {
      this.node.emit(
        PixelGameController.EVENT_REJECTED,
        cellIndex,
        colorIndex,
        result,
      );
      return result;
    }

    this.boardRenderer.fillCell(cellIndex, colorIndex);
    this.progressStore.save(this.runtime.snapshot());
    this.node.emit(
      PixelGameController.EVENT_CELL_FILLED,
      cellIndex,
      colorIndex,
      result,
    );
    if (result.complete) {
      this.node.emit(
        PixelGameController.EVENT_COMPLETE,
        this.runtime.level,
      );
    }
    return result;
  }

  public nextCarrierColors(count?: number): number[] {
    if (!this.runtime) return [];
    return this.runtime.nextCarrierColors(count);
  }

  public getCurrentLevel(): PixelLevelData | null {
    return this.runtime?.level ?? null;
  }

  public getCurrentPalette(): Record<string, string | null> {
    if (!this.packageData || !this.runtime) return {};
    return this.packageData.palettes[this.runtime.level.paletteId] ?? {};
  }

  public getTargetColor(cellIndex: number): number {
    return this.runtime?.getTargetColor(cellIndex) ?? 0;
  }

  public getRemainingCounts(): Record<string, number> {
    return this.runtime?.getRemainingCounts() ?? {};
  }

  public resetCurrentLevel(): void {
    if (!this.runtime) return;
    const levelId = this.runtime.level.levelId;
    this.progressStore.clear(levelId);
    this.startLevel(levelId);
  }
}
