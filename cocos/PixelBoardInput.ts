import { _decorator, Component, EventTouch, Node } from 'cc';
import { PixelBoardRenderer } from './PixelBoardRenderer';
import { PixelGameController } from './PixelGameController';
import { PixelTrayController } from './PixelTrayController';

const { ccclass, property } = _decorator;

@ccclass('PixelBoardInput')
export class PixelBoardInput extends Component {
  public static readonly EVENT_CELL_TAPPED = 'pixel-cell-tapped';

  @property({ type: PixelGameController })
  public gameController: PixelGameController | null = null;

  @property({ type: PixelBoardRenderer })
  public boardRenderer: PixelBoardRenderer | null = null;

  @property({ type: PixelTrayController })
  public trayController: PixelTrayController | null = null;

  @property({ tooltip: '不使用暂存槽时，点击格子直接填入答案颜色' })
  public debugAutoFill = false;

  private inputNode: Node | null = null;

  protected onEnable(): void {
    this.gameController?.node.on(
      PixelGameController.EVENT_READY,
      this.bindInput,
      this,
    );
  }

  protected start(): void {
    this.bindInput();
  }

  protected onDisable(): void {
    this.unbindInput();
    this.gameController?.node.off(
      PixelGameController.EVENT_READY,
      this.bindInput,
      this,
    );
  }

  private bindInput(): void {
    this.unbindInput();
    const target = this.boardRenderer?.cellRoot;
    if (!target) return;
    this.inputNode = target;
    target.on(Node.EventType.TOUCH_END, this.onTouchEnd, this);
  }

  private unbindInput(): void {
    this.inputNode?.off(Node.EventType.TOUCH_END, this.onTouchEnd, this);
    this.inputNode = null;
  }

  private onTouchEnd(event: EventTouch): void {
    if (!this.boardRenderer) return;
    const cellIndex = this.boardRenderer.uiPointToCellIndex(
      event.getUILocation(),
    );
    if (cellIndex < 0) return;
    this.node.emit(PixelBoardInput.EVENT_CELL_TAPPED, cellIndex);
    if (this.trayController?.placeSelectedAt(cellIndex)) return;
    if (this.debugAutoFill && this.gameController) {
      const colorIndex = this.gameController.getTargetColor(cellIndex);
      if (colorIndex > 0) {
        this.gameController.placeColorAt(cellIndex, colorIndex);
      }
    }
  }
}
