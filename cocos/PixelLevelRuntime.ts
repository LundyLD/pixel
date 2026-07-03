import type { PixelLevelData } from './PixelLevelTypes';

export interface PixelProgressSnapshot {
  levelId: string;
  contentHash: string;
  filledIndices: number[];
}

export interface PixelFillResult {
  accepted: boolean;
  reason?: 'out-of-range' | 'empty-cell' | 'already-filled' | 'wrong-color';
  remaining: number;
  progress: number;
  complete: boolean;
}

export class PixelLevelRuntime {
  private readonly filled: Uint8Array;
  private readonly remaining = new Map<number, number>();
  private spawnQueue: number[];
  private filledCount = 0;
  private readonly targetCount: number;

  constructor(public readonly level: PixelLevelData) {
    this.filled = new Uint8Array(level.board.cells.length);
    this.targetCount = level.board.cells.filter((color) => color !== 0).length;
    Object.entries(level.gameplay.targetCounts).forEach(([color, count]) => {
      this.remaining.set(Number(color), count);
    });
    this.spawnQueue = this.createSpawnQueue();
  }

  public tryFill(cellIndex: number, colorIndex: number): PixelFillResult {
    const target = this.level.board.cells[cellIndex];
    let reason: PixelFillResult['reason'];
    if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= this.filled.length) {
      reason = 'out-of-range';
    } else if (target === 0) {
      reason = 'empty-cell';
    } else if (this.filled[cellIndex] === 1) {
      reason = 'already-filled';
    } else if (target !== colorIndex) {
      reason = 'wrong-color';
    }

    if (reason) {
      return {
        accepted: false,
        reason,
        remaining: this.getRemaining(colorIndex),
        progress: this.progress,
        complete: this.complete,
      };
    }

    this.filled[cellIndex] = 1;
    this.filledCount++;
    this.remaining.set(colorIndex, Math.max(0, this.getRemaining(colorIndex) - 1));
    return {
      accepted: true,
      remaining: this.getRemaining(colorIndex),
      progress: this.progress,
      complete: this.complete,
    };
  }

  public isFilled(cellIndex: number): boolean {
    return this.filled[cellIndex] === 1;
  }

  public getTargetColor(cellIndex: number): number {
    return this.level.board.cells[cellIndex] ?? 0;
  }

  public getRemaining(colorIndex: number): number {
    return this.remaining.get(colorIndex) ?? 0;
  }

  public getRemainingCounts(): Record<string, number> {
    return Object.fromEntries(
      [...this.remaining.entries()].map(([color, count]) => [String(color), count]),
    );
  }

  public nextCarrierColors(
    count = this.level.gameplay.maxActiveCarriers,
  ): number[] {
    return this.spawnQueue.splice(0, Math.max(0, count));
  }

  public get progress(): number {
    return this.targetCount === 0 ? 1 : this.filledCount / this.targetCount;
  }

  public get complete(): boolean {
    return this.targetCount > 0 && this.filledCount === this.targetCount;
  }

  public snapshot(): PixelProgressSnapshot {
    const filledIndices: number[] = [];
    this.filled.forEach((value, index) => {
      if (value === 1) filledIndices.push(index);
    });
    return {
      levelId: this.level.levelId,
      contentHash: this.level.contentHash,
      filledIndices,
    };
  }

  public restore(snapshot: PixelProgressSnapshot): boolean {
    if (
      snapshot.levelId !== this.level.levelId
      || snapshot.contentHash !== this.level.contentHash
      || !Array.isArray(snapshot.filledIndices)
    ) {
      return false;
    }

    snapshot.filledIndices.forEach((index) => {
      if (!Number.isInteger(index) || index < 0 || index >= this.filled.length) return;
      const color = this.getTargetColor(index);
      if (color > 0 && !this.isFilled(index)) {
        this.filled[index] = 1;
        this.filledCount++;
        this.remaining.set(color, Math.max(0, this.getRemaining(color) - 1));
      }
    });
    this.spawnQueue = this.createSpawnQueue();
    return true;
  }

  private createSpawnQueue(): number[] {
    const queue: number[] = [];
    this.remaining.forEach((count, color) => {
      for (let index = 0; index < count; index++) queue.push(color);
    });
    if (this.level.gameplay.spawnMode === 'fixed-order') {
      return queue.sort((a, b) => a - b);
    }
    for (let index = queue.length - 1; index > 0; index--) {
      const target = Math.floor(Math.random() * (index + 1));
      [queue[index], queue[target]] = [queue[target], queue[index]];
    }
    return queue;
  }
}
