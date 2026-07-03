import {
  _decorator,
  Color,
  Component,
  Node,
  Sprite,
  SpriteFrame,
  UITransform,
  Vec3,
} from 'cc';
import { PixelGameController } from './PixelGameController';

const { ccclass, property } = _decorator;

@ccclass('PixelTrayController')
export class PixelTrayController extends Component {
  public static readonly EVENT_CHANGED = 'pixel-tray-changed';
  public static readonly EVENT_SELECTED = 'pixel-tray-selected';
  public static readonly EVENT_FULL = 'pixel-tray-full';

  @property({ type: PixelGameController })
  public gameController: PixelGameController | null = null;

  @property({ type: Node })
  public slotRoot: Node | null = null;

  @property({ type: SpriteFrame, tooltip: '白色槽位/方块 SpriteFrame' })
  public slotSprite: SpriteFrame | null = null;

  @property({ min: 20, max: 160 })
  public slotSize = 72;

  @property({ min: 0, max: 40 })
  public gap = 10;

  @property({ type: Color })
  public emptyColor = new Color(66, 70, 82, 255);

  private colors: number[] = [];
  private slotNodes: Node[] = [];
  private selectedIndex = -1;

  protected onEnable(): void {
    this.gameController?.node.on(
      PixelGameController.EVENT_READY,
      this.onLevelReady,
      this,
    );
  }

  protected start(): void {
    const level = this.gameController?.getCurrentLevel();
    if (level) this.configure(level.gameplay.traySlots);
  }

  protected onDisable(): void {
    this.gameController?.node.off(
      PixelGameController.EVENT_READY,
      this.onLevelReady,
      this,
    );
  }

  public configure(capacity: number): void {
    this.colors = new Array(Math.max(1, capacity)).fill(0);
    this.selectedIndex = -1;
    this.rebuildSlots();
    this.emitChanged();
  }

  public addColor(colorIndex: number): boolean {
    const index = this.colors.indexOf(0);
    if (index < 0) {
      this.node.emit(PixelTrayController.EVENT_FULL, colorIndex);
      return false;
    }
    this.colors[index] = colorIndex;
    this.refreshSlot(index);
    if (this.selectedIndex < 0) this.selectSlot(index);
    this.emitChanged();
    return true;
  }

  public selectSlot(index: number): boolean {
    if (index < 0 || index >= this.colors.length || this.colors[index] === 0) {
      return false;
    }
    this.selectedIndex = index;
    this.refreshAllSlots();
    this.node.emit(
      PixelTrayController.EVENT_SELECTED,
      index,
      this.colors[index],
    );
    return true;
  }

  public placeSelectedAt(cellIndex: number): boolean {
    if (!this.gameController || this.selectedIndex < 0) return false;
    const colorIndex = this.colors[this.selectedIndex];
    if (!colorIndex) return false;
    const result = this.gameController.placeColorAt(cellIndex, colorIndex);
    if (!result.accepted) return false;
    this.colors[this.selectedIndex] = 0;
    this.selectedIndex = this.colors.findIndex((value) => value > 0);
    this.refreshAllSlots();
    this.emitChanged();
    return true;
  }

  public get freeSlots(): number {
    return this.colors.filter((value) => value === 0).length;
  }

  public get snapshot(): readonly number[] {
    return this.colors;
  }

  private onLevelReady(): void {
    const level = this.gameController?.getCurrentLevel();
    if (level) this.configure(level.gameplay.traySlots);
  }

  private rebuildSlots(): void {
    if (!this.slotRoot) {
      this.slotRoot = new Node('pixel-tray-slots');
      this.slotRoot.addComponent(UITransform);
      this.slotRoot.parent = this.node;
    } else if (!this.slotRoot.getComponent(UITransform)) {
      this.slotRoot.addComponent(UITransform);
    }
    this.slotNodes.forEach((node) => node.destroy());
    this.slotNodes = [];

    const step = this.slotSize + this.gap;
    const width = this.colors.length * step - this.gap;
    this.slotRoot.getComponent(UITransform)!.setContentSize(width, this.slotSize);
    this.colors.forEach((_, index) => {
      const node = new Node(`tray-slot-${index}`);
      node.parent = this.slotRoot!;
      node.setPosition(
        new Vec3((index - (this.colors.length - 1) / 2) * step, 0, 0),
      );
      node.addComponent(UITransform).setContentSize(this.slotSize, this.slotSize);
      const sprite = node.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.spriteFrame = this.slotSprite;
      node.on(Node.EventType.TOUCH_END, () => this.selectSlot(index), this);
      this.slotNodes.push(node);
      this.refreshSlot(index);
    });
  }

  private refreshAllSlots(): void {
    this.slotNodes.forEach((_, index) => this.refreshSlot(index));
  }

  private refreshSlot(index: number): void {
    const node = this.slotNodes[index];
    if (!node) return;
    const colorIndex = this.colors[index];
    const sprite = node.getComponent(Sprite);
    if (sprite) {
      sprite.color = colorIndex
        ? this.parseColor(
          this.gameController?.getCurrentPalette()[String(colorIndex)],
        )
        : this.emptyColor;
    }
    const scale = index === this.selectedIndex ? 1.12 : 1;
    node.setScale(scale, scale, 1);
  }

  private emitChanged(): void {
    this.node.emit(
      PixelTrayController.EVENT_CHANGED,
      [...this.colors],
      this.selectedIndex,
    );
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
