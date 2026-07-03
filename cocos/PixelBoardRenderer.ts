import {
  _decorator,
  Color,
  Component,
  Node,
  Sprite,
  SpriteFrame,
  UITransform,
  Vec2,
  Vec3,
} from 'cc';
import type { PixelLevelData } from './PixelLevelTypes';
import { PixelCellPool } from './PixelCellPool';

const { ccclass, property } = _decorator;

@ccclass('PixelBoardRenderer')
export class PixelBoardRenderer extends Component {
  @property({ type: Node, tooltip: '用于承载全部像素格子的 UI 节点' })
  public cellRoot: Node | null = null;

  @property({ type: SpriteFrame, tooltip: '建议使用一张白色圆角方块 SpriteFrame' })
  public cellSprite: SpriteFrame | null = null;

  @property({ min: 2, max: 128 })
  public cellSize = 18;

  @property({ min: 0, max: 16 })
  public gap = 1;

  private cellPool: PixelCellPool | null = null;
  private readonly cellNodes = new Map<number, Node>();
  private currentPalette: Record<string, string | null> = {};
  private currentLevel: PixelLevelData | null = null;

  @property({ type: Color, tooltip: '尚未填充时显示的颜色' })
  public pendingColor = new Color(224, 226, 232, 255);

  public renderLevel(
    level: PixelLevelData,
    palette: Record<string, string | null>,
    revealSolution = false,
  ): void {
    this.ensurePool();
    this.cellPool!.releaseAll();
    this.cellNodes.clear();
    this.currentLevel = level;
    this.currentPalette = palette;

    const { columns, rows, cells } = level.board;
    const step = this.cellSize + this.gap;
    const width = columns * step - this.gap;
    const height = rows * step - this.gap;
    this.cellRoot!.getComponent(UITransform)!.setContentSize(width, height);

    for (let index = 0; index < cells.length; index++) {
      const colorIndex = cells[index];
      if (colorIndex === 0) continue;

      const x = index % columns;
      const y = Math.floor(index / columns);
      const localX = (x - (columns - 1) / 2) * step;
      // Exported data uses a top-left origin. Cocos local UI coordinates grow upward.
      const localY = ((rows - 1) / 2 - y) * step;
      const color = revealSolution
        ? this.parseColor(palette[String(colorIndex)])
        : this.pendingColor;

      const node = this.cellPool!.acquire(
        new Vec3(localX, localY, 0),
        this.cellSize,
        color,
        index,
      );
      this.cellNodes.set(index, node);
    }
  }

  public fillCell(cellIndex: number, colorIndex?: number): boolean {
    const node = this.cellNodes.get(cellIndex);
    if (!node || !this.currentLevel) return false;
    const targetColor = colorIndex ?? this.currentLevel.board.cells[cellIndex];
    const sprite = node.getComponent(Sprite);
    if (!sprite) return false;
    sprite.color = this.parseColor(this.currentPalette[String(targetColor)]);
    return true;
  }

  public resetCell(cellIndex: number): boolean {
    const node = this.cellNodes.get(cellIndex);
    if (!node) return false;
    const sprite = node.getComponent(Sprite);
    if (!sprite) return false;
    sprite.color = this.pendingColor;
    return true;
  }

  public uiPointToCellIndex(uiPoint: Readonly<Vec2>): number {
    if (!this.cellRoot || !this.currentLevel) return -1;
    const transform = this.cellRoot.getComponent(UITransform);
    if (!transform) return -1;
    const local = transform.convertToNodeSpaceAR(
      new Vec3(uiPoint.x, uiPoint.y, 0),
    );
    const { columns, rows, cells } = this.currentLevel.board;
    const step = this.cellSize + this.gap;
    const x = Math.round(local.x / step + (columns - 1) / 2);
    const y = Math.round((rows - 1) / 2 - local.y / step);
    if (x < 0 || y < 0 || x >= columns || y >= rows) return -1;
    const centerX = (x - (columns - 1) / 2) * step;
    const centerY = ((rows - 1) / 2 - y) * step;
    if (
      Math.abs(local.x - centerX) > this.cellSize / 2
      || Math.abs(local.y - centerY) > this.cellSize / 2
    ) {
      return -1;
    }
    const index = y * columns + x;
    return cells[index] === 0 ? -1 : index;
  }

  public clearBoard(): void {
    this.cellPool?.releaseAll();
    this.cellNodes.clear();
    this.currentLevel = null;
    this.currentPalette = {};
  }

  protected onDestroy(): void {
    this.cellPool?.clear();
    this.cellPool = null;
  }

  private ensurePool(): void {
    if (!this.cellRoot) {
      this.cellRoot = new Node('pixel-cell-root');
      this.cellRoot.addComponent(UITransform);
      this.cellRoot.parent = this.node;
    } else if (!this.cellRoot.getComponent(UITransform)) {
      this.cellRoot.addComponent(UITransform);
    }
    if (!this.cellSprite) {
      throw new Error('PixelBoardRenderer.cellSprite is required');
    }
    if (!this.cellPool) {
      this.cellPool = new PixelCellPool(this.cellSprite, this.cellRoot);
    }
  }

  private parseColor(hex: string | null | undefined): Color {
    if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return Color.MAGENTA;
    return new Color(
      Number.parseInt(hex.slice(1, 3), 16),
      Number.parseInt(hex.slice(3, 5), 16),
      Number.parseInt(hex.slice(5, 7), 16),
      255,
    );
  }
}
