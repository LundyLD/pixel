import { sys } from 'cc';
import type { PixelProgressSnapshot } from './PixelLevelRuntime';

export class PixelProgressStore {
  constructor(private readonly prefix = 'pixel-level-progress') {}

  public load(levelId: string): PixelProgressSnapshot | null {
    try {
      const raw = sys.localStorage.getItem(this.key(levelId));
      return raw ? JSON.parse(raw) as PixelProgressSnapshot : null;
    } catch {
      return null;
    }
  }

  public save(snapshot: PixelProgressSnapshot): void {
    sys.localStorage.setItem(
      this.key(snapshot.levelId),
      JSON.stringify(snapshot),
    );
  }

  public clear(levelId: string): void {
    sys.localStorage.removeItem(this.key(levelId));
  }

  private key(levelId: string): string {
    return `${this.prefix}:${levelId}`;
  }
}
