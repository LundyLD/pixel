import {
  _decorator,
  Color,
  Component,
  Node,
  NodePool,
  Sprite,
  SpriteFrame,
  tween,
  Tween,
  UITransform,
  Vec3,
} from 'cc';
import { PixelGameController } from './PixelGameController';
import { PixelTrayController } from './PixelTrayController';

const { ccclass, property } = _decorator;

@ccclass('PixelCarrierSpawner')
export class PixelCarrierSpawner extends Component {
  public static readonly EVENT_ARRIVED = 'pixel-carrier-arrived';
  public static readonly EVENT_BLOCKED = 'pixel-carrier-blocked';

  @property({ type: PixelGameController })
  public gameController: PixelGameController | null = null;

  @property({ type: PixelTrayController })
  public trayController: PixelTrayController | null = null;

  @property({ type: Node })
  public carrierRoot: Node | null = null;

  @property({ type: Node })
  public spawnPoint: Node | null = null;

  @property({ type: Node })
  public destination: Node | null = null;

  @property({ type: SpriteFrame, tooltip: '白色搬运单位 SpriteFrame' })
  public carrierSprite: SpriteFrame | null = null;

  @property({ min: 12, max: 160 })
  public carrierSize = 48;

  @property({ min: 0.1, max: 5 })
  public moveDuration = 0.8;

  @property({ min: 0, max: 1 })
  public stagger = 0.08;

  @property
  public autoSpawn = true;

  private readonly pool = new NodePool();
  private readonly active = new Set<Node>();
  private inFlight = 0;
  private ready = false;

  protected onEnable(): void {
    this.gameController?.node.on(
      PixelGameController.EVENT_READY,
      this.onLevelReady,
      this,
    );
    this.trayController?.node.on(
      PixelTrayController.EVENT_CHANGED,
      this.onTrayChanged,
      this,
    );
  }

  protected onDisable(): void {
    this.gameController?.node.off(
      PixelGameController.EVENT_READY,
      this.onLevelReady,
      this,
    );
    this.trayController?.node.off(
      PixelTrayController.EVENT_CHANGED,
      this.onTrayChanged,
      this,
    );
    this.unscheduleAllCallbacks();
    this.ready = false;
    this.inFlight = 0;
    this.recycleAll();
  }

  protected onDestroy(): void {
    this.recycleAll();
    this.pool.clear();
  }

  public spawnNextBatch(requested?: number): number {
    if (
      !this.gameController
      || !this.trayController
      || !this.carrierSprite
    ) {
      return 0;
    }
    const available = Math.max(
      0,
      this.trayController.freeSlots - this.inFlight,
    );
    const count = Math.min(
      requested ?? available,
      available,
    );
    const colors = this.gameController.nextCarrierColors(count);
    this.inFlight += colors.length;
    colors.forEach((colorIndex, index) => {
      this.scheduleOnce(
        () => this.spawnCarrier(colorIndex),
        index * this.stagger,
      );
    });
    return colors.length;
  }

  private onLevelReady(): void {
    this.unscheduleAllCallbacks();
    this.recycleAll();
    this.inFlight = 0;
    this.ready = true;
    if (this.autoSpawn) {
      // Wait one frame for the tray to rebuild its slots.
      this.scheduleOnce(() => this.spawnNextBatch(), 0);
    }
  }

  private onTrayChanged(): void {
    if (!this.ready || !this.autoSpawn) return;
    this.scheduleOnce(() => this.spawnNextBatch(1), 0);
  }

  private spawnCarrier(colorIndex: number): void {
    if (
      !this.gameController
      || !this.trayController
      || !this.carrierSprite
    ) {
      this.inFlight = Math.max(0, this.inFlight - 1);
      return;
    }
    const root = this.ensureRoot();
    const node = this.pool.size() > 0 ? this.pool.get()! : this.createCarrier();
    node.parent = root;
    node.active = true;
    node.setPosition(this.toRootPosition(this.spawnPoint ?? this.node));
    node.getComponent(Sprite)!.color = this.parseColor(
      this.gameController.getCurrentPalette()[String(colorIndex)],
    );
    this.active.add(node);

    const target = this.toRootPosition(
      this.destination ?? this.trayController.node,
    );
    tween(node)
      .to(
        this.moveDuration,
        { position: target },
        { easing: 'quadInOut' },
      )
      .call(() => {
        this.inFlight = Math.max(0, this.inFlight - 1);
        const accepted = this.trayController!.addColor(colorIndex);
        this.node.emit(
          accepted
            ? PixelCarrierSpawner.EVENT_ARRIVED
            : PixelCarrierSpawner.EVENT_BLOCKED,
          colorIndex,
        );
        this.recycle(node);
      })
      .start();
  }

  private ensureRoot(): Node {
    if (!this.carrierRoot) {
      this.carrierRoot = new Node('pixel-carriers');
      this.carrierRoot.addComponent(UITransform);
      this.carrierRoot.parent = this.node;
    } else if (!this.carrierRoot.getComponent(UITransform)) {
      this.carrierRoot.addComponent(UITransform);
    }
    return this.carrierRoot;
  }

  private createCarrier(): Node {
    const node = new Node('pixel-carrier');
    node.addComponent(UITransform).setContentSize(
      this.carrierSize,
      this.carrierSize,
    );
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.spriteFrame = this.carrierSprite;
    return node;
  }

  private toRootPosition(target: Node): Vec3 {
    const root = this.ensureRoot();
    return root.getComponent(UITransform)!.convertToNodeSpaceAR(
      target.worldPosition,
    );
  }

  private recycle(node: Node): void {
    Tween.stopAllByTarget(node);
    this.active.delete(node);
    node.removeFromParent();
    node.active = false;
    this.pool.put(node);
  }

  private recycleAll(): void {
    [...this.active].forEach((node) => this.recycle(node));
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
